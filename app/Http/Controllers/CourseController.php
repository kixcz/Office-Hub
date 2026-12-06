<?php

namespace App\Http\Controllers;

use App\Models\AcademicPeriod;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Faculty;
use App\Models\FacultyLoadAssignment;
use App\Models\FacultyTeachingAssignment;
use App\Models\Program;
use App\Models\Requirement;
use App\Models\Schedule;
use App\Models\Section;
use App\Services\Compliance\RequirementObligationService;
use App\Services\CourseAndSectionSyncService;
use App\Services\PortalContextService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class CourseController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;
        $isVpaa = $user?->isVpaa() ?? false;
        $isExecutive = $isInstitutionSuperAdmin || $isVpaa;

        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $scopeCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $scopeCollegeId = $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $scopeCollegeId = Program::find($activeScopeId)?->college_id;
        } elseif (! $isExecutive) {
            $scopeCollegeId = $user?->resolveActiveCollege()?->id;
        }

        $query = Course::with([
            'curriculumCourses.curriculum.program',
            'courseOfferings.academicPeriod',
            'courseOfferings.section',
            'courseOfferings.faculty',
        ]);

        if (! $isExecutive) {
            if ($activeScopeType === 'program' && $activeScopeId) {
                $query->where(function ($q) use ($activeScopeId) {
                    $q->where('program_id', $activeScopeId)
                        ->orWhereHas('curriculumCourses.curriculum', function ($cq) use ($activeScopeId) {
                            $cq->where('program_id', $activeScopeId);
                        });
                });
            } elseif ($scopeCollegeId) {
                $query->where(function ($q) use ($scopeCollegeId) {
                    $q->whereHas('curriculumCourses.curriculum.program', function ($cp) use ($scopeCollegeId) {
                        $cp->where('college_id', $scopeCollegeId);
                    })->orWhereHas('program', function ($p) use ($scopeCollegeId) {
                        $p->where('college_id', $scopeCollegeId);
                    });
                });
            }
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('code', 'like', "%{$search}%")
                    ->orWhere('title', 'like', "%{$search}%")
                    ->orWhere('category', 'like', "%{$search}%")
                    ->orWhere('specialization_tag', 'like', "%{$search}%")
                    ->orWhere('required_facility_type', 'like', "%{$search}%")
                    ->orWhere('source', 'like', "%{$search}%");
            });
        }

        if ($request->filled('facility_type') && $request->input('facility_type') !== 'all') {
            $query->where('required_facility_type', $request->input('facility_type'));
        }

        if ($request->filled('category') && $request->input('category') !== 'all') {
            $query->where('category', $request->input('category'));
        }

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('source') && $request->input('source') !== 'all') {
            $query->where('source', $request->input('source'));
        }

        if ($request->filled('program') && $request->input('program') !== 'all') {
            $programId = (int) $request->input('program');
            $query->where(function ($q) use ($programId) {
                $q->where('program_id', $programId)
                    ->orWhereHas('curriculumCourses.curriculum', fn ($cq) => $cq->where('program_id', $programId))
                    ->orWhereHas('courseOfferings', fn ($oq) => $oq->where('program_id', $programId));
            });
        }

        $perPage = (int) $request->input('per_page', 15);
        if ($perPage < 5 || $perPage > 100) {
            $perPage = 15;
        }

        $courses = $query->orderBy('code', 'asc')->paginate($perPage)->withQueryString();

        $facultyQuery = Faculty::where('status', 'Active');
        if (! $isInstitutionSuperAdmin && $scopeCollegeId) {
            $facultyQuery->whereHas('program', function ($p) use ($scopeCollegeId) {
                $p->where('college_id', $scopeCollegeId);
            });
        }
        $facultyMembers = $facultyQuery->orderBy('first_name', 'asc')
            ->orderBy('last_name', 'asc')
            ->get();

        $statsQuery = Course::query();
        if (! $isInstitutionSuperAdmin && $scopeCollegeId) {
            $statsQuery->where(function ($q) use ($scopeCollegeId) {
                $q->whereHas('curriculumCourses.curriculum.program', function ($cp) use ($scopeCollegeId) {
                    $cp->where('college_id', $scopeCollegeId);
                })->orWhereHas('program', function ($p) use ($scopeCollegeId) {
                    $p->where('college_id', $scopeCollegeId);
                });
            });
        }

        $totalCourses = (clone $statsQuery)->count();
        $lectureLabSplit = (clone $statsQuery)->where('lab_hours', '>', 0)->count();
        $pureLecture = (clone $statsQuery)->where('lab_hours', '<=', 0)->count();
        $activeCourses = (clone $statsQuery)->where('status', 'Active')->count();

        // Facility types, categories, and sources in catalog
        $facilityTypes = Course::distinct()->pluck('required_facility_type')->filter()->values();
        $categories = Course::distinct()->pluck('category')->filter()->values();
        $sources = Course::distinct()->pluck('source')->filter()->values();

        $academicPeriods = AcademicPeriod::orderByDesc('is_current')
            ->orderByDesc('id')
            ->get(['id', 'code', 'academic_year', 'semester', 'is_current']);

        $sections = Section::orderBy('code')
            ->get(['id', 'code', 'program_id', 'academic_period_id']);

        $programs = Program::query()
            ->when(! $isExecutive && $scopeCollegeId, fn ($q) => $q->where('college_id', $scopeCollegeId))
            ->orderBy('code')
            ->get(['id', 'code', 'name']);

        return Inertia::render('courses/index', [
            'courses' => $courses,
            'facultyMembers' => $facultyMembers,
            'academicPeriods' => $academicPeriods,
            'sections' => $sections,
            'programs' => $programs,
            'stats' => [
                'total_courses' => $totalCourses,
                'active_courses' => $activeCourses,
                'with_laboratory' => $lectureLabSplit,
                'pure_lecture' => $pureLecture,
            ],
            'facilityTypes' => $facilityTypes,
            'categories' => $categories,
            'sources' => $sources,
            'filters' => [
                'search' => $request->input('search', ''),
                'program' => (string) $request->input('program', 'all'),
                'facility_type' => $request->input('facility_type', 'all'),
                'category' => $request->input('category', 'all'),
                'status' => $request->input('status', 'all'),
                'source' => $request->input('source', 'all'),
                'per_page' => (string) $perPage,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'code' => 'required|string|max:50|unique:courses,code',
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'units' => 'required|numeric|min:0|max:12',
            'lecture_hours' => 'required|numeric|min:0|max:20',
            'lab_hours' => 'required|numeric|min:0|max:20',
            'required_facility_type' => 'required|string|max:100',
            'required_equipment' => 'nullable|string|max:255',
            'can_split_lab_hours' => 'boolean',
            'preferred_block_length' => 'nullable|numeric|min:1|max:6',
            'category' => 'required|string|max:100',
            'specialization_tag' => 'nullable|string|max:100',
            'prerequisites' => 'nullable|string|max:255',
            'corequisites' => 'nullable|string|max:255',
            'status' => 'required|string|in:Active,Inactive,Phased Out',
            'source' => 'nullable|string|max:100',
        ]);

        $validated['code'] = strtoupper(trim($validated['code']));
        $validated['room_type_required'] = $validated['required_facility_type'];
        $validated['can_split_lab_hours'] = $request->boolean('can_split_lab_hours', false);
        $validated['source'] = $validated['source'] ?? 'Manual Entry';

        Course::create($validated);

        return redirect()->back()->with('success', 'Canonical Course added to the academic catalog.');
    }

    public function update(Request $request, Course $course)
    {
        $validated = $request->validate([
            'code' => 'required|string|max:50|unique:courses,code,'.$course->id,
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'units' => 'required|numeric|min:0|max:12',
            'lecture_hours' => 'required|numeric|min:0|max:20',
            'lab_hours' => 'required|numeric|min:0|max:20',
            'required_facility_type' => 'required|string|max:100',
            'required_equipment' => 'nullable|string|max:255',
            'can_split_lab_hours' => 'boolean',
            'preferred_block_length' => 'nullable|numeric|min:1|max:6',
            'category' => 'required|string|max:100',
            'specialization_tag' => 'nullable|string|max:100',
            'prerequisites' => 'nullable|string|max:255',
            'corequisites' => 'nullable|string|max:255',
            'status' => 'required|string|in:Active,Inactive,Phased Out',
            'source' => 'nullable|string|max:100',
        ]);

        $validated['code'] = strtoupper(trim($validated['code']));
        $validated['room_type_required'] = $validated['required_facility_type'];
        $validated['can_split_lab_hours'] = $request->boolean('can_split_lab_hours', false);

        $course->update($validated);

        return redirect()->back()->with('success', 'Course catalog record updated successfully.');
    }

    public function destroy(Course $course)
    {
        // Check if used in active offerings
        if ($course->courseOfferings()->count() > 0) {
            return redirect()->back()->with('error', 'Cannot delete course: it is actively referenced in semester Course Offerings.');
        }

        $course->curriculumCourses()->delete();
        $course->delete();

        return redirect()->back()->with('success', 'Course removed from academic catalog.');
    }

    public function syncSheets(Request $request, CourseAndSectionSyncService $syncService)
    {
        $spreadsheetUrl = $request->input('spreadsheet_url');
        $spreadsheetId = null;

        if ($spreadsheetUrl && preg_match('/\/d\/([a-zA-Z0-9-_]+)/', $spreadsheetUrl, $matches)) {
            $spreadsheetId = $matches[1];
        }

        $result = $syncService->syncFromGoogleSheets($spreadsheetId);

        if (! empty($result['errors'])) {
            return redirect()->back()->with('warning', 'Synced with warnings: '.implode('; ', $result['errors']));
        }

        $msg = "Sync complete: {$result['courses_created']} courses added, {$result['courses_updated']} updated, {$result['sections_created']} sections added.";

        return redirect()->back()->with('success', $msg);
    }

    public function importCatalog(Request $request, CourseAndSectionSyncService $syncService)
    {
        if ($request->hasFile('file')) {
            $file = $request->file('file');
            $content = file_get_contents($file->getRealPath());
            $result = $syncService->importCustomCsv($content, 'CSV File Import', 'BSIT');

            return redirect()->back()->with('success', "Import complete: {$result['courses_created']} courses added, {$result['courses_updated']} updated.");
        }

        $validated = $request->validate([
            'courses' => 'required|array',
            'courses.*.code' => 'required|string|max:50',
            'courses.*.title' => 'required|string|max:255',
            'courses.*.units' => 'required|numeric',
            'courses.*.lecture_hours' => 'required|numeric',
            'courses.*.lab_hours' => 'required|numeric',
            'courses.*.required_facility_type' => 'nullable|string',
            'courses.*.category' => 'nullable|string',
            'source' => 'nullable|string',
        ]);

        $source = $request->input('source', 'Manual Import');
        $imported = 0;
        foreach ($validated['courses'] as $item) {
            $code = strtoupper(trim($item['code']));
            Course::updateOrCreate(
                ['code' => $code],
                [
                    'title' => $item['title'],
                    'units' => $item['units'],
                    'lecture_hours' => $item['lecture_hours'],
                    'lab_hours' => $item['lab_hours'],
                    'required_facility_type' => $item['required_facility_type'] ?? 'Lecture Room',
                    'room_type_required' => $item['required_facility_type'] ?? 'Lecture Room',
                    'category' => $item['category'] ?? 'Major',
                    'status' => 'Active',
                    'source' => $source,
                ]
            );
            $imported++;
        }

        return redirect()->back()->with('success', "Successfully imported {$imported} courses into catalog.");
    }

    /**
     * Manually assign a faculty member / instructor to a canonical course for an academic period & section.
     */
    public function assignInstructor(Request $request, Course $course, RequirementObligationService $obligationService): RedirectResponse
    {
        $validated = $request->validate([
            'faculty_id' => 'required|integer|exists:faculties,id',
            'academic_period_id' => 'nullable|integer|exists:academic_periods,id',
            'section_id' => 'nullable|integer|exists:sections,id',
            'section_name' => 'nullable|string|max:100',
        ]);

        $period = ! empty($validated['academic_period_id'])
            ? AcademicPeriod::find($validated['academic_period_id'])
            : (AcademicPeriod::where('is_current', true)->first() ?? AcademicPeriod::latest('id')->first());

        $section = ! empty($validated['section_id']) ? Section::find($validated['section_id']) : null;
        $sectionName = trim((string) ($validated['section_name'] ?? '')) ?: ($section?->code ?: $section?->name ?: 'General');
        $faculty = Faculty::findOrFail($validated['faculty_id']);

        $lookup = [
            'course_id' => $course->id,
            'academic_period_id' => $period?->id,
            'section_name' => $sectionName,
        ];

        CourseOffering::updateOrCreate(
            $lookup,
            [
                'offering_code' => strtoupper(preg_replace('/\s+/', '', $course->code.'-'.$sectionName.'-'.($period?->id ?? 0))),
                'course_code' => $course->code,
                'course_title' => $course->title,
                'section_id' => $section?->id,
                'program_id' => $section?->program_id ?? $course->program_id ?? $faculty->program_id,
                'faculty_id' => $faculty->id,
                'units' => $course->units ?? 3,
                'lecture_hours' => $course->lecture_hours ?? 3,
                'lab_hours' => $course->lab_hours ?? 0,
                'status' => 'Active',
            ]
        );

        $this->syncAffectedCourseRequirements($period?->id, $obligationService);

        return redirect()->back()->with(
            'success',
            "Assigned {$faculty->full_name} to {$course->code} ({$sectionName})."
        );
    }

    /**
     * Automatically align canonical courses to instructors using available spreadsheet loading, teaching assignments, and schedules.
     */
    public function autoAlignInstructors(Request $request, RequirementObligationService $obligationService): RedirectResponse
    {
        $period = $request->filled('academic_period_id')
            ? AcademicPeriod::find($request->integer('academic_period_id'))
            : (AcademicPeriod::where('is_current', true)->first() ?? AcademicPeriod::latest('id')->first());

        $coursesByNormCode = Course::all()->keyBy(fn (Course $c): string => strtoupper(preg_replace('/[^A-Z0-9]/i', '', $c->code)));

        $created = 0;
        $updated = 0;
        $seenKeys = [];

        $alignRow = function (?int $facultyId, ?string $rawCode, ?string $sectionName, ?int $sectionId, ?int $periodId) use (
            $coursesByNormCode,
            $period,
            &$created,
            &$updated,
            &$seenKeys
        ): void {
            if (! $facultyId || ! $rawCode) {
                return;
            }
            $norm = strtoupper(preg_replace('/[^A-Z0-9]/i', '', $rawCode));
            $course = $coursesByNormCode->get($norm);
            if (! $course) {
                return;
            }

            $effPeriodId = $periodId ?: $period?->id;
            $secLabel = trim((string) ($sectionName ?: 'General'));
            $dedupeKey = "{$course->id}|{$effPeriodId}|{$secLabel}|{$facultyId}";
            if (isset($seenKeys[$dedupeKey])) {
                return;
            }
            $seenKeys[$dedupeKey] = true;

            $existing = CourseOffering::where('course_id', $course->id)
                ->where('academic_period_id', $effPeriodId)
                ->where('section_name', $secLabel)
                ->first();

            if ($existing) {
                if ((int) $existing->faculty_id !== $facultyId) {
                    $existing->update(['faculty_id' => $facultyId]);
                    $updated++;
                }
            } else {
                CourseOffering::create([
                    'offering_code' => strtoupper(preg_replace('/\s+/', '', $course->code.'-'.$secLabel.'-'.($effPeriodId ?? 0).'-'.$facultyId)),
                    'academic_period_id' => $effPeriodId,
                    'course_id' => $course->id,
                    'course_code' => $course->code,
                    'course_title' => $course->title,
                    'section_id' => $sectionId,
                    'section_name' => $secLabel,
                    'program_id' => $course->program_id,
                    'faculty_id' => $facultyId,
                    'units' => $course->units ?? 3,
                    'lecture_hours' => $course->lecture_hours ?? 3,
                    'lab_hours' => $course->lab_hours ?? 0,
                    'status' => 'Active',
                ]);
                $created++;
            }
        };

        // 1. Primary source: FacultyLoadAssignment (synced from Faculty Loading Google Sheets / spreadsheet)
        FacultyLoadAssignment::whereNotNull('faculty_id')
            ->when($period, fn ($q) => $q->where(fn ($sq) => $sq->where('academic_period_id', $period->id)->orWhereNull('academic_period_id')))
            ->get()
            ->each(fn (FacultyLoadAssignment $la) => $alignRow((int) $la->faculty_id, $la->course_code, $la->section, null, $la->academic_period_id));

        // 2. Secondary source: FacultyTeachingAssignment
        FacultyTeachingAssignment::with(['course', 'section'])
            ->where('is_active', true)
            ->whereNotNull('faculty_id')
            ->when($period, fn ($q) => $q->where(fn ($sq) => $sq->where('academic_period_id', $period->id)->orWhereNull('academic_period_id')))
            ->get()
            ->each(fn (FacultyTeachingAssignment $ta) => $alignRow(
                (int) $ta->faculty_id,
                $ta->course?->code,
                $ta->section?->code ?: $ta->section?->name,
                $ta->section_id,
                $ta->academic_period_id
            ));

        // 3. Tertiary source: Schedule records
        Schedule::whereNotNull('faculty_id')
            ->get(['faculty_id', 'course_code', 'section'])
            ->each(fn (Schedule $sc) => $alignRow((int) $sc->faculty_id, $sc->course_code, $sc->section, null, $period?->id));

        $this->syncAffectedCourseRequirements($period?->id, $obligationService);

        $total = $created + $updated;
        if ($total === 0) {
            return redirect()->back()->with('success', 'All courses are already aligned with the available spreadsheet and schedule records.');
        }

        return redirect()->back()->with(
            'success',
            "Auto-aligned {$total} course-instructor assignments from spreadsheet & schedule data ({$created} created, {$updated} updated)."
        );
    }

    protected function syncAffectedCourseRequirements(?int $periodId, RequirementObligationService $obligationService): void
    {
        Requirement::whereIn('submission_scope', [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION])
            ->whereNotIn('status', ['Draft', 'draft', 'Archived', 'archived'])
            ->when($periodId, fn ($q) => $q->where(fn ($sq) => $sq->where('academic_period_id', $periodId)->orWhereNull('academic_period_id')))
            ->get()
            ->each(fn (Requirement $req) => $obligationService->syncObligationsForRequirement($req, false));
    }
}
