<?php

namespace App\Http\Controllers;

use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\Program;
use App\Models\StudentEnrollment;
use App\Models\StudentEnrollmentImport;
use App\Services\Enrollment\StudentEnrollmentImportService;
use App\Services\PortalContextService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StudentEnrollmentController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $scopeType = strtolower((string) ($activeAssignment['scope_type'] ?? ''));
        $scopeId = $activeAssignment['scope_id'] ?? null;
        $isInstitutionSuperAdmin = $user && method_exists($user, 'isInstitutionSuperAdmin') && $user->isInstitutionSuperAdmin();

        $scopeCollegeId = null;
        $scopeProgramId = null;
        if (! $isInstitutionSuperAdmin) {
            if ($scopeType === 'program' && $scopeId) {
                $scopeProgramId = (int) $scopeId;
                $scopeCollegeId = Program::find($scopeProgramId)?->college_id;
            } elseif ($scopeType === 'college' && $scopeId) {
                $scopeCollegeId = (int) $scopeId;
            } else {
                $scopeCollegeId = $user?->resolveActiveCollege()?->id;
            }
        }

        // Birthdates restricted to privileged roles (Super Admin, College Admin, Dean, Registrar)
        $roleName = strtolower((string) ($activeAssignment['role_name'] ?? ''));
        $canViewBirthdates = $isInstitutionSuperAdmin
            || str_contains($roleName, 'admin')
            || str_contains($roleName, 'dean')
            || str_contains($roleName, 'registrar');
        $canImport = $canViewBirthdates || str_contains($roleName, 'program head');

        $academicPeriods = AcademicPeriod::orderByDesc('is_current')
            ->orderByDesc('id')
            ->get(['id', 'code', 'academic_year', 'semester', 'is_current']);

        $selectedPeriodId = $request->filled('academic_period_id')
            ? (int) $request->input('academic_period_id')
            : ($academicPeriods->firstWhere('is_current', true)?->id ?? $academicPeriods->first()?->id);

        $selectedCampus = (string) $request->input('campus', 'all');
        $selectedCollege = $request->filled('college_id') ? (string) $request->input('college_id') : ($scopeCollegeId ? (string) $scopeCollegeId : 'all');
        $selectedProgram = $request->filled('program_id') ? (string) $request->input('program_id') : ($scopeProgramId ? (string) $scopeProgramId : 'all');
        $selectedCourseLabel = (string) $request->input('course_label', 'all');
        $selectedYear = (string) $request->input('year_level', 'all');
        $search = trim((string) $request->input('search', ''));

        $baseQuery = StudentEnrollment::with(['student', 'college:id,code,acronym,name', 'program:id,code,name'])
            ->when($selectedPeriodId, fn ($q) => $q->where('academic_period_id', $selectedPeriodId))
            ->when($scopeCollegeId, fn ($q) => $q->where('college_id', $scopeCollegeId))
            ->when($scopeProgramId, fn ($q) => $q->where('program_id', $scopeProgramId));

        $allPeriodRows = (clone $baseQuery)->get();

        // Deduplicated DSSC-wide headcount (count each student_id once across campuses)
        $uniqueStudentCount = $allPeriodRows->pluck('student_id')->unique()->count();
        $effectiveCampus = fn (StudentEnrollment $e): string => $e->confirmed_campus ?: $e->campus;

        $mainCount = $allPeriodRows->filter(fn (StudentEnrollment $e) => $effectiveCampus($e) === StudentEnrollmentImportService::CAMPUS_MAIN)
            ->pluck('student_id')->unique()->count();
        $staCruzCount = $allPeriodRows->filter(fn (StudentEnrollment $e) => $effectiveCampus($e) === StudentEnrollmentImportService::CAMPUS_STA_CRUZ)
            ->pluck('student_id')->unique()->count();
        $conflictCount = $allPeriodRows->where('has_cross_campus_conflict', true)->whereNull('confirmed_campus')
            ->pluck('student_id')->unique()->count();
        $missingCount = $allPeriodRows->where('is_missing_in_latest_import', true)->count();

        // Apply UI filter bar (Academic Period -> Campus -> College -> Program -> Course Label -> Year Level)
        $filteredRows = $allPeriodRows->filter(function (StudentEnrollment $e) use ($selectedCampus, $selectedCollege, $selectedProgram, $selectedCourseLabel, $selectedYear, $search, $effectiveCampus): bool {
            if ($selectedCampus !== 'all' && $effectiveCampus($e) !== $selectedCampus) {
                return false;
            }
            if ($selectedCollege !== 'all' && (string) $e->college_id !== $selectedCollege) {
                return false;
            }
            if ($selectedProgram !== 'all' && (string) $e->program_id !== $selectedProgram) {
                return false;
            }
            if ($selectedCourseLabel !== 'all' && strtoupper((string) $e->course_label) !== strtoupper($selectedCourseLabel)) {
                return false;
            }
            if ($selectedYear !== 'all' && (string) $e->year_level !== $selectedYear) {
                return false;
            }
            if ($search !== '') {
                $q = strtolower($search);
                $haystack = strtolower(implode(' ', [
                    $e->student?->idno ?? '',
                    $e->course_label ?? '',
                    $e->program_code ?? '',
                    $e->college_code ?? '',
                    $e->campus ?? '',
                ]));
                if (! str_contains($haystack, $q)) {
                    return false;
                }
            }

            return true;
        })->values();

        // Breakdowns by Campus -> Course Label (BSIS, BSIT, BSIT-SC, etc.) -> Year Level
        $courseBreakdown = $filteredRows
            ->groupBy(fn (StudentEnrollment $e) => ($e->course_label ?: $e->program_code ?: 'Unknown').'||'.$effectiveCampus($e))
            ->map(function ($group) use ($effectiveCampus): array {
                /** @var StudentEnrollment $first */
                $first = $group->first();
                $byYear = [];
                for ($y = 1; $y <= 4; $y++) {
                    $byYear[$y] = $group->where('year_level', $y)->pluck('student_id')->unique()->count();
                }

                return [
                    'course_label' => $first->course_label ?: ($first->program_code ?: 'Unknown'),
                    'program_code' => $first->program_code ?: '—',
                    'campus' => $effectiveCampus($first),
                    'college_code' => $first->college_code ?: ($first->college?->acronym ?: $first->college?->code ?: '—'),
                    'by_year' => $byYear,
                    'total' => $group->pluck('student_id')->unique()->count(),
                ];
            })
            ->sortBy('course_label')
            ->values()
            ->all();

        $roster = $filteredRows->take(200)->map(function (StudentEnrollment $e) use ($canViewBirthdates, $effectiveCampus): array {
            return [
                'id' => $e->id,
                'idno' => $e->student?->idno ?? '—',
                'gender' => $e->student?->gender ?? '—',
                'birthdate' => $canViewBirthdates && $e->student?->birthdate ? $e->student->birthdate->format('M j, Y') : null,
                'age_at_export' => $e->age_at_export ?? $e->student?->age_at_export,
                'campus' => $e->campus,
                'effective_campus' => $effectiveCampus($e),
                'confirmed_campus' => $e->confirmed_campus,
                'college_code' => $e->college_code ?: ($e->college?->acronym ?: $e->college?->code ?: '—'),
                'program_code' => $e->program_code ?: ($e->program?->code ?: '—'),
                'course_label' => $e->course_label ?: ($e->program_code ?: '—'),
                'year_level' => $e->year_level,
                'is_missing_in_latest_import' => $e->is_missing_in_latest_import,
                'has_cross_campus_conflict' => $e->has_cross_campus_conflict,
            ];
        })->values()->all();

        $imports = StudentEnrollmentImport::with(['academicPeriod:id,academic_year,semester', 'uploader:id,name'])
            ->when($selectedPeriodId, fn ($q) => $q->where('academic_period_id', $selectedPeriodId))
            ->latest('id')
            ->take(30)
            ->get()
            ->map(fn (StudentEnrollmentImport $imp): array => [
                'id' => $imp->id,
                'file_name' => $imp->file_name,
                'campus' => $imp->campus,
                'period_label' => $imp->academicPeriod ? "{$imp->academicPeriod->academic_year} · {$imp->academicPeriod->semester}" : '—',
                'uploader_name' => $imp->uploader?->name ?? 'System',
                'published_at' => $imp->published_at?->format('M j, Y g:i A') ?? $imp->created_at?->format('M j, Y g:i A'),
                'total_rows' => $imp->total_rows,
                'new_students_count' => $imp->new_students_count,
                'new_enrollments_count' => $imp->new_enrollments_count,
                'updated_count' => $imp->updated_count,
                'duplicate_count' => $imp->duplicate_count,
                'error_count' => $imp->error_count,
                'missing_from_file_count' => $imp->missing_from_file_count,
                'cross_campus_conflict_count' => $imp->cross_campus_conflict_count,
                'period_mismatch' => $imp->period_mismatch,
                'campus_mismatch' => $imp->campus_mismatch,
            ])
            ->values()
            ->all();

        $colleges = College::query()
            ->when($scopeCollegeId, fn ($q) => $q->where('id', $scopeCollegeId))
            ->orderBy('code')
            ->get(['id', 'code', 'acronym', 'name']);

        $programs = Program::query()
            ->when($scopeCollegeId, fn ($q) => $q->where('college_id', $scopeCollegeId))
            ->when($scopeProgramId, fn ($q) => $q->where('id', $scopeProgramId))
            ->orderBy('code')
            ->get(['id', 'code', 'name', 'college_id']);

        $courseLabels = $allPeriodRows
            ->pluck('course_label')
            ->filter()
            ->unique()
            ->sort()
            ->values()
            ->all();

        return Inertia::render('student-enrollment/index', [
            'academicPeriods' => $academicPeriods,
            'colleges' => $colleges,
            'programs' => $programs,
            'courseLabels' => $courseLabels,
            'roster' => $roster,
            'totalFilteredCount' => $filteredRows->count(),
            'courseBreakdown' => $courseBreakdown,
            'imports' => $imports,
            'metrics' => [
                'dssc_total' => $uniqueStudentCount,
                'main_campus' => $mainCount,
                'sta_cruz_campus' => $staCruzCount,
                'cross_campus_conflicts' => $conflictCount,
                'missing_discrepancies' => $missingCount,
            ],
            'permissions' => [
                'can_import' => $canImport,
                'can_view_birthdates' => $canViewBirthdates,
            ],
            'filters' => [
                'academic_period_id' => $selectedPeriodId ? (string) $selectedPeriodId : '',
                'campus' => $selectedCampus,
                'college_id' => $selectedCollege,
                'program_id' => $selectedProgram,
                'course_label' => $selectedCourseLabel,
                'year_level' => $selectedYear,
                'search' => $search,
            ],
        ]);
    }

    public function previewCsv(Request $request, StudentEnrollmentImportService $service): JsonResponse
    {
        $validated = $request->validate([
            'academic_period_id' => 'required|exists:academic_periods,id',
            'campus' => 'required|string|in:Main Campus,Sta. Cruz Campus,Combined',
            'file' => 'required|file|mimes:csv,txt|max:20480',
        ]);

        $period = AcademicPeriod::findOrFail($validated['academic_period_id']);
        $preview = $service->preview($request->file('file'), $period, $validated['campus']);

        return response()->json($preview, ($preview['ok'] ?? false) ? 200 : 422);
    }

    public function publishImport(Request $request, StudentEnrollmentImportService $service): RedirectResponse
    {
        $validated = $request->validate([
            'preview_token' => 'required|string',
        ]);

        try {
            $import = $service->publish($validated['preview_token'], $request->user());
        } catch (\Throwable $e) {
            return redirect()->back()->with('error', $e->getMessage());
        }

        return redirect()->back()->with(
            'success',
            "Published {$import->file_name}: {$import->new_enrollments_count} new term record(s), {$import->updated_count} updated."
        );
    }

    public function confirmCampus(Request $request, StudentEnrollment $enrollment): RedirectResponse
    {
        $validated = $request->validate([
            'confirmed_campus' => 'required|string|in:Main Campus,Sta. Cruz Campus',
        ]);

        StudentEnrollment::where('student_id', $enrollment->student_id)
            ->where('academic_period_id', $enrollment->academic_period_id)
            ->update([
                'confirmed_campus' => $validated['confirmed_campus'],
                'has_cross_campus_conflict' => false,
            ]);

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "Confirmed campus as {$validated['confirmed_campus']}.");
    }
}
