<?php

namespace App\Http\Controllers\Compliance;

use App\Http\Controllers\Controller;
use App\Http\Controllers\TvDisplayController;
use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\Course;
use App\Models\Faculty;
use App\Models\InstitutionSetting;
use App\Models\Program;
use App\Models\QmsDocument;
use App\Models\Requirement;
use App\Models\Submission;
use App\Models\SubmissionAuditLog;
use App\Models\User;
use App\Services\Compliance\RequirementObligationService;
use App\Services\Compliance\RequirementSubmissionDocxService;
use App\Services\Compliance\RequirementTemplateService;
use App\Services\ComplianceService;
use App\Services\PortalContextService;
use App\Services\ScopeBrandingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class RequirementController extends Controller
{
    public function index(Request $request): Response
    {
        ComplianceService::syncPendingSubmissions();

        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;

        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $scopeCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $scopeCollegeId = $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $scopeCollegeId = Program::find($activeScopeId)?->college_id;
        } elseif (! $isInstitutionSuperAdmin) {
            $scopeCollegeId = $user?->resolveActiveCollege()?->id;
        }

        // Additional safeguard: If user is a College Admin, strictly enforce their assigned college
        if (! $isInstitutionSuperAdmin && ! $scopeCollegeId) {
            $scopeCollegeId = $user?->resolveActiveCollege()?->id;
        }

        $selectedPeriod = $request->input('period', 'all');
        $selectedProgram = $request->input('program', 'all');
        $selectedFaculty = $request->input('faculty', 'all');
        $selectedCategory = $request->input('category', 'all');
        $selectedExamPeriod = $request->input('exam_period', 'all');
        $selectedScope = $request->input('scope', 'all');
        $selectedCourse = $request->input('course', 'all');

        $requirementsQuery = Requirement::with(['program', 'qmsDocument.currentRevision', 'academicPeriod', 'policy', 'reviewer', 'approver'])->latest();
        if ($selectedCategory !== 'all') {
            $requirementsQuery->where('category', $selectedCategory);
        }
        if ($selectedExamPeriod !== 'all') {
            $requirementsQuery->where('exam_period', $selectedExamPeriod);
        }
        if ($selectedScope !== 'all') {
            $requirementsQuery->where('submission_scope', $selectedScope);
        }
        if ($selectedPeriod !== 'all' && is_numeric($selectedPeriod)) {
            $requirementsQuery->where('academic_period_id', (int) $selectedPeriod);
        }
        if (! $isInstitutionSuperAdmin) {
            if ($activeScopeType === 'program' && $activeScopeId) {
                $requirementsQuery->where(function ($q) use ($activeScopeId, $scopeCollegeId) {
                    $q->where('program_id', $activeScopeId)
                        ->orWhere(function ($sub) use ($activeScopeId) {
                            $sub->whereJsonContains('applicable_programs', (int) $activeScopeId)
                                ->orWhereJsonContains('applicable_programs', (string) $activeScopeId);
                        })
                        ->orWhere(function ($sub) use ($scopeCollegeId) {
                            if ($scopeCollegeId) {
                                $sub->where('college_id', $scopeCollegeId)
                                    ->whereNull('program_id')
                                    ->where(function ($nested) {
                                        $nested->whereNull('applicable_programs')
                                            ->orWhere('applicable_programs', '[]')
                                            ->orWhere('applicable_programs', '');
                                    });
                            }
                        });
                });
            } elseif ($scopeCollegeId) {
                $requirementsQuery->where(function ($q) use ($scopeCollegeId) {
                    $q->where('college_id', $scopeCollegeId)
                        ->orWhereHas('program', fn ($pq) => $pq->where('college_id', $scopeCollegeId));
                });
            }
        }
        $requirements = $requirementsQuery->get();

        $programsQuery = Program::orderBy('code');
        if (! $isInstitutionSuperAdmin && $scopeCollegeId) {
            $programsQuery->where('college_id', $scopeCollegeId);
        }
        $programs = $programsQuery->get();

        $facultyQuery = Faculty::with(['program', 'user'])->where('status', 'Active');
        if (! $isInstitutionSuperAdmin) {
            if ($activeScopeType === 'program' && $activeScopeId) {
                $facultyQuery->where('program_id', $activeScopeId);
            } elseif ($scopeCollegeId) {
                $facultyQuery->whereHas('program', fn ($q) => $q->where('college_id', $scopeCollegeId));
            }
        }
        if ($selectedProgram !== 'all') {
            $facultyQuery->whereHas('program', fn ($q) => $q->where('code', $selectedProgram)->orWhere('id', $selectedProgram));
        }
        if ($selectedFaculty !== 'all') {
            $facultyQuery->where('id', $selectedFaculty);
        }
        $faculties = $facultyQuery->orderBy('last_name')->get();

        $requirementIds = $requirements->pluck('id')->all();

        $allSubmissions = Submission::with(['faculty.program', 'requirement', 'reviewer', 'versions'])
            ->whereIn('requirement_id', $requirementIds)
            ->activeObligations()
            ->when($scopeCollegeId && ! $isInstitutionSuperAdmin, function ($q) use ($scopeCollegeId) {
                $q->whereHas('faculty.program', fn ($pq) => $pq->where('college_id', $scopeCollegeId));
            })
            ->when($selectedCourse !== 'all', function ($q) use ($selectedCourse) {
                $q->where('course_code', $selectedCourse);
            })
            ->get();
        $now = Carbon::now();

        // Obligation-based KPI computation (total applicable non-exempted obligations as denominator)
        $activeRequirementsCount = $requirements->where('status', '!=', 'Archived')->count();
        $expectedFacultyCount = $faculties->count();

        $applicableSubmissions = $allSubmissions->reject(fn (Submission $s): bool => $s->isExempted());
        $totalObligations = $applicableSubmissions->count();

        $onTimeCount = $applicableSubmissions->filter(fn (Submission $s): bool => $s->isComplied() && ! $s->is_late && $s->submission_state !== 'submitted_late')->count();
        $lateCount = $applicableSubmissions->filter(fn (Submission $s): bool => $s->isComplied() && ($s->is_late || $s->submission_state === 'submitted_late'))->count();
        $approvedObligationsCount = $applicableSubmissions->filter(fn (Submission $s): bool => $s->isApproved())->count();
        $pendingReviewCount = $applicableSubmissions->filter(fn (Submission $s): bool => in_array($s->resolvedWorkflowStatus(), [Submission::WORKFLOW_SUBMITTED, Submission::WORKFLOW_UNDER_REVIEW], true))->count();
        $overdueCount = $applicableSubmissions->filter(function (Submission $s) use ($now): bool {
            if ($s->isComplied()) {
                return false;
            }
            $due = $s->effectiveDueDate();

            return $s->is_overdue || $s->submission_state === 'overdue' || ($due !== null && $now->greaterThan($due));
        })->count();
        $pendingCount = max(0, $totalObligations - ($onTimeCount + $lateCount) - $overdueCount);
        $excusedCount = $allSubmissions->filter(fn (Submission $s): bool => $s->isExempted())->count();

        $submittedObligations = $onTimeCount + $lateCount;
        $complianceRate = $totalObligations > 0 ? round(($submittedObligations / $totalObligations) * 100) : 0;
        $approvalRate = $totalObligations > 0 ? round(($approvedObligationsCount / $totalObligations) * 100) : 0;

        $lateSubmissions = $applicableSubmissions->where('days_late', '>', 0);
        $avgDaysLate = $lateSubmissions->count() > 0 ? (int) round((float) $lateSubmissions->avg('days_late')) : 0;

        // Build Matrix Data:
        // Rows = Faculty (with multi-obligation cell aggregation + expandable course-level rows)
        $matrixColumns = $requirements->map(fn ($r) => [
            'id' => $r->id,
            'title' => $r->title,
            'short_title' => $r->document_type ?: $r->title,
            'category' => $r->category,
            'exam_period' => $r->exam_period,
            'submission_scope' => $r->submission_scope ?: Requirement::SCOPE_PER_FACULTY,
            'scope_label' => $r->scopeLabel(),
            'due_date' => $r->due_date ? Carbon::parse($r->due_date)->format('M d') : 'N/A',
            'raw_due_date' => $r->due_date ? Carbon::parse($r->due_date)->format('Y-m-d') : null,
        ])->values()->toArray();

        // Group obligations by faculty_id + requirement_id so course-scoped requirements show "3/4" accurately
        $submissionsByFacultyReq = $allSubmissions->groupBy(fn (Submission $s): string => $s->faculty_id.'_'.$s->requirement_id);
        $submissionsByFaculty = $allSubmissions->groupBy('faculty_id');

        $fullySubmittedFacultyCount = 0;
        $fullyCompliantFacultyCount = 0;

        $matrixRows = $faculties->map(function (Faculty $fac, $index) use (
            $matrixColumns,
            $submissionsByFacultyReq,
            $submissionsByFaculty,
            $now,
            &$fullySubmittedFacultyCount,
            &$fullyCompliantFacultyCount
        ) {
            $cells = [];
            foreach ($matrixColumns as $col) {
                /** @var Collection<int, Submission> $cellSubs */
                $cellSubs = $submissionsByFacultyReq->get($fac->id.'_'.$col['id'], collect());
                $applicableCellSubs = $cellSubs->reject(fn (Submission $s): bool => $s->isExempted());

                $cellData = [
                    'requirement_id' => $col['id'],
                    'requirement_title' => $col['title'],
                    'status' => 'Pending',
                    'label' => 'Pending',
                    'color' => 'gray',
                    'submission_date' => null,
                    'days_info' => null,
                    'total_obligations' => $applicableCellSubs->count(),
                    'submitted_obligations' => 0,
                    'approved_obligations' => 0,
                ];

                if ($cellSubs->isNotEmpty()) {
                    if ($applicableCellSubs->isEmpty()) {
                        $cellData['status'] = 'Not Required';
                        $cellData['label'] = 'Exempted';
                        $cellData['color'] = 'muted';
                    } elseif ($applicableCellSubs->count() > 1) {
                        // Multi-obligation cell (e.g., per_course or per_section)
                        $tot = $applicableCellSubs->count();
                        $subCnt = $applicableCellSubs->filter(fn (Submission $s): bool => $s->isComplied())->count();
                        $appCnt = $applicableCellSubs->filter(fn (Submission $s): bool => $s->isApproved())->count();
                        $ovdCnt = $applicableCellSubs->filter(fn (Submission $s): bool => ! $s->isComplied() && ($s->is_overdue || ($s->effectiveDueDate() && $now->greaterThan($s->effectiveDueDate()))))->count();

                        $cellData['submitted_obligations'] = $subCnt;
                        $cellData['approved_obligations'] = $appCnt;

                        if ($subCnt === $tot) {
                            $cellData['status'] = $appCnt === $tot ? 'Approved' : 'Submitted';
                            $cellData['label'] = "{$subCnt}/{$tot} ".($appCnt === $tot ? 'Approved' : 'Submitted');
                            $cellData['color'] = 'green';
                        } elseif ($ovdCnt > 0) {
                            $cellData['status'] = 'Overdue';
                            $cellData['label'] = "{$subCnt}/{$tot} ({$ovdCnt} overdue)";
                            $cellData['color'] = 'red';
                        } elseif ($subCnt > 0) {
                            $cellData['status'] = 'In Progress';
                            $cellData['label'] = "{$subCnt}/{$tot} Submitted";
                            $cellData['color'] = 'amber';
                        } else {
                            $cellData['status'] = 'Pending';
                            $cellData['label'] = "0/{$tot} Pending";
                            $cellData['color'] = 'gray';
                        }
                    } else {
                        $sub = $applicableCellSubs->first();
                        $isComplied = $sub->isComplied();
                        $submittedAt = $sub->effectiveSubmittedAt();
                        $cellData['submitted_obligations'] = $isComplied ? 1 : 0;
                        $cellData['approved_obligations'] = $sub->isApproved() ? 1 : 0;

                        if ($sub->resolvedWorkflowStatus() === Submission::WORKFLOW_RETURNED) {
                            $cellData['status'] = 'Returned';
                            $cellData['label'] = 'For Revision';
                            $cellData['color'] = 'amber';
                        } elseif ($isComplied && ! $sub->is_late && $sub->submission_state !== 'submitted_late') {
                            $dateStr = $submittedAt ? $submittedAt->format('M d') : '';
                            $cellData['status'] = $sub->isApproved() ? 'Approved' : 'Submitted';
                            $cellData['label'] = ($sub->isApproved() ? 'Approved ' : 'Submitted ').$dateStr;
                            $cellData['color'] = 'green';
                            $cellData['submission_date'] = $dateStr;
                        } elseif ($isComplied) {
                            $dateStr = $submittedAt ? $submittedAt->format('M d') : '';
                            $d = max(1, (int) ($sub->days_late ?: 1));
                            $cellData['status'] = 'Late';
                            $cellData['label'] = "Late +{$d}d {$dateStr}";
                            $cellData['color'] = 'amber';
                            $cellData['submission_date'] = $dateStr;
                            $cellData['days_info'] = "+{$d}d";
                        } elseif ($sub->is_overdue || $sub->submission_state === 'overdue' || ($sub->effectiveDueDate() && $now->greaterThan($sub->effectiveDueDate()))) {
                            $due = $sub->effectiveDueDate();
                            $d = $due ? max(1, (int) abs($now->copy()->startOfDay()->diffInDays($due->copy()->startOfDay(), false))) : 1;
                            $cellData['status'] = 'Overdue';
                            $cellData['label'] = "Overdue {$d}d";
                            $cellData['color'] = 'red';
                            $cellData['days_info'] = "{$d}d overdue";
                        } else {
                            $cellData['status'] = 'Pending';
                            $cellData['label'] = 'Pending';
                            $cellData['color'] = 'gray';
                        }
                    }
                }

                $cells[$col['id']] = $cellData;
            }

            /** @var Collection<int, Submission> $facObligations */
            $facObligations = $submissionsByFaculty->get($fac->id, collect());
            $facApplicable = $facObligations->reject(fn (Submission $s): bool => $s->isExempted());

            $totOb = $facApplicable->count();
            $subOb = $facApplicable->filter(fn (Submission $s): bool => $s->isComplied())->count();
            $appOb = $facApplicable->filter(fn (Submission $s): bool => $s->isApproved())->count();
            $pendRevOb = $facApplicable->filter(fn (Submission $s): bool => in_array($s->resolvedWorkflowStatus(), [Submission::WORKFLOW_SUBMITTED, Submission::WORKFLOW_UNDER_REVIEW], true))->count();
            $ovdOb = $facApplicable->filter(fn (Submission $s): bool => ! $s->isComplied() && ($s->is_overdue || ($s->effectiveDueDate() && $now->greaterThan($s->effectiveDueDate()))))->count();
            $missOb = max(0, $totOb - $subOb);
            $compRate = $totOb > 0 ? (int) round(($subOb / $totOb) * 100) : 0;

            $isFullySubmitted = $totOb > 0 && $subOb === $totOb;
            $isFullyCompliant = $totOb > 0 && $facApplicable->every(function (Submission $s): bool {
                $requiresApproval = (bool) ($s->requirement?->requires_approval ?? true);

                return $requiresApproval ? $s->isApproved() : $s->isComplied();
            });

            if ($isFullySubmitted) {
                $fullySubmittedFacultyCount++;
            }
            if ($isFullyCompliant) {
                $fullyCompliantFacultyCount++;
            }

            return [
                'index' => $index + 1,
                'faculty_id' => $fac->id,
                'faculty_name' => "{$fac->first_name} {$fac->last_name}",
                'faculty_email' => $fac->email,
                'academic_rank' => $fac->academic_rank ?: 'Faculty',
                'employment_status' => $fac->employment_type ?: ($fac->appointment_status ?: 'Regular'),
                'program_code' => $fac->program ? $fac->program->code : 'General',
                'program_name' => $fac->program ? $fac->program->name : '',
                'avatar_url' => $fac->photo_url,
                'total_obligations' => $totOb,
                'submitted_count' => $subOb,
                'approved_count' => $appOb,
                'pending_review_count' => $pendRevOb,
                'missing_count' => $missOb,
                'overdue_count' => $ovdOb,
                'completion_rate' => $compRate,
                'is_fully_submitted' => $isFullySubmitted,
                'is_fully_compliant' => $isFullyCompliant,
                'cells' => $cells,
                'obligations' => $facObligations->map(function (Submission $s) use ($now): array {
                    $wf = $s->resolvedWorkflowStatus();
                    $due = $s->effectiveDueDate();
                    $isOvd = ! $s->isComplied() && ! $s->isExempted() && ($s->is_overdue || ($due !== null && $now->greaterThan($due)));

                    return [
                        'id' => $s->id,
                        'requirement_id' => $s->requirement_id,
                        'requirement_title' => $s->requirement?->title ?? 'Requirement',
                        'exam_period' => $s->requirement?->exam_period,
                        'submission_scope' => $s->requirement?->submission_scope ?? Requirement::SCOPE_PER_FACULTY,
                        'course_code' => $s->course_code,
                        'course_title' => $s->course_title,
                        'assigned_sections' => $s->assigned_sections ?? [],
                        'workflow_status' => $wf,
                        'workflow_label' => Submission::WORKFLOW_LABELS[$wf] ?? 'Not Submitted',
                        'is_overdue' => $isOvd,
                        'is_late' => (bool) $s->is_late,
                        'is_extended' => (bool) $s->is_extended,
                        'is_exempted' => $s->isExempted(),
                        'submitted_at' => $s->effectiveSubmittedAt()?->format('M d, Y h:i A') ?? '—',
                        'due_date' => $due ? $due->format('M d, Y') : '—',
                        'current_version' => (int) ($s->current_version ?? 0),
                        'iso_document_code' => $s->iso_document_code,
                        'remarks' => $s->remarks ?: '—',
                    ];
                })->values()->all(),
            ];
        })->values()->toArray();

        // Build By-Course compliance summary rows for interchangeable "By Course" view
        $courseViewRows = $allSubmissions
            ->filter(fn (Submission $s): bool => ! empty($s->course_code))
            ->groupBy(fn (Submission $s): string => strtoupper((string) $s->course_code).'|'.$s->faculty_id)
            ->map(function ($group) use ($now): array {
                /** @var Submission $first */
                $first = $group->first();
                $applicable = $group->reject(fn (Submission $s): bool => $s->isExempted());
                $tot = $applicable->count();
                $sub = $applicable->filter(fn (Submission $s): bool => $s->isComplied())->count();
                $app = $applicable->filter(fn (Submission $s): bool => $s->isApproved())->count();
                $ovd = $applicable->filter(fn (Submission $s): bool => ! $s->isComplied() && ($s->is_overdue || ($s->effectiveDueDate() && $now->greaterThan($s->effectiveDueDate()))))->count();

                $sections = $group->flatMap(fn (Submission $s) => $s->assigned_sections ?? [])->unique()->values()->all();

                return [
                    'course_code' => $first->course_code,
                    'course_title' => $first->course_title ?: $first->course_code,
                    'faculty_id' => $first->faculty_id,
                    'faculty_name' => $first->faculty ? "{$first->faculty->first_name} {$first->faculty->last_name}" : 'Unknown',
                    'faculty_avatar' => $first->faculty?->photo_url,
                    'program_code' => $first->faculty?->program?->code ?? 'General',
                    'assigned_sections' => $sections,
                    'total_obligations' => $tot,
                    'submitted_count' => $sub,
                    'approved_count' => $app,
                    'missing_count' => max(0, $tot - $sub),
                    'overdue_count' => $ovd,
                    'completion_rate' => $tot > 0 ? (int) round(($sub / $tot) * 100) : 0,
                    'obligations' => $group->map(fn (Submission $s): array => [
                        'id' => $s->id,
                        'requirement_id' => $s->requirement_id,
                        'requirement_title' => $s->requirement?->title ?? 'Requirement',
                        'exam_period' => $s->requirement?->exam_period,
                        'workflow_status' => $s->resolvedWorkflowStatus(),
                        'workflow_label' => Submission::WORKFLOW_LABELS[$s->resolvedWorkflowStatus()] ?? 'Not Submitted',
                        'submitted_at' => $s->effectiveSubmittedAt()?->format('M d, Y h:i A') ?? '—',
                        'due_date' => $s->effectiveDueDate()?->format('M d, Y') ?? '—',
                    ])->values()->all(),
                ];
            })
            ->sortBy('course_code')
            ->values()
            ->all();

        // Right side widgets:
        // 1. Compliance Rate by Requirement
        $chartRequirementRates = $requirements->map(function ($r) use ($allSubmissions) {
            $reqSubs = $allSubmissions->where('requirement_id', $r->id);
            $total = $reqSubs->count();
            $complied = $reqSubs->whereIn('submission_state', ['submitted_on_time', 'submitted_late'])->count();
            $pct = $total > 0 ? round(($complied / $total) * 100) : 0;

            return [
                'id' => $r->id,
                'name' => $r->title,
                'short_name' => $r->document_type ?: $r->title,
                'rate' => $pct,
            ];
        })->values()->toArray();

        // 2. Submission Status Distribution
        $distributionTotal = $onTimeCount + $lateCount + $pendingCount + $overdueCount + $excusedCount;
        $statusDistribution = [
            'total' => $distributionTotal,
            'on_time' => [
                'count' => $onTimeCount,
                'percentage' => $distributionTotal > 0 ? round(($onTimeCount / $distributionTotal) * 100) : 0,
            ],
            'late' => [
                'count' => $lateCount,
                'percentage' => $distributionTotal > 0 ? round(($lateCount / $distributionTotal) * 100) : 0,
            ],
            'pending' => [
                'count' => $pendingCount,
                'percentage' => $distributionTotal > 0 ? round(($pendingCount / $distributionTotal) * 100) : 0,
            ],
            'overdue' => [
                'count' => $overdueCount,
                'percentage' => $distributionTotal > 0 ? round(($overdueCount / $distributionTotal) * 100) : 0,
            ],
            'not_required' => [
                'count' => $excusedCount,
                'percentage' => $distributionTotal > 0 ? round(($excusedCount / $distributionTotal) * 100) : 0,
            ],
        ];

        // 3. Late Submission Trend
        $lateTrend = [
            ['month' => 'Aug', 'count' => 2],
            ['month' => 'Sep', 'count' => 7],
            ['month' => 'Oct', 'count' => 4],
        ];

        // 4. Attention Required Alerts matching screenshot
        $attentionAlerts = [
            [
                'id' => 1,
                'type' => 'overdue',
                'title' => 'TOS/TQ',
                'message' => '3 faculty overdue',
                'requirement_id' => $requirements->firstWhere('title', 'TOS/TQ')?->id ?? $requirements->first()?->id,
                'level' => 'critical',
            ],
            [
                'id' => 2,
                'type' => 'deadline',
                'title' => 'Grades',
                'message' => 'Deadline in 2 days',
                'requirement_id' => $requirements->firstWhere('title', 'Grades')?->id ?? $requirements->first()?->id,
                'level' => 'warning',
            ],
            [
                'id' => 3,
                'type' => 'faculty_pending',
                'title' => 'BSIT',
                'message' => '4 faculty with multiple pending requirements',
                'requirement_id' => null,
                'level' => 'info',
            ],
            [
                'id' => 4,
                'type' => 'pending',
                'title' => 'IPCR',
                'message' => '5 faculty pending',
                'requirement_id' => $requirements->firstWhere('title', 'IPCR')?->id ?? $requirements->first()?->id,
                'level' => 'warning',
            ],
            [
                'id' => 5,
                'type' => 'late',
                'title' => 'Research Output',
                'message' => '2 late submissions',
                'requirement_id' => $requirements->firstWhere('title', 'Research Output')?->id ?? $requirements->first()?->id,
                'level' => 'warning',
            ],
        ];

        // 5. Program Compliance Comparison progress bars (computed from applicable obligations)
        $programComparison = $programs->map(function (Program $prog) use ($applicableSubmissions): array {
            $progSubs = $applicableSubmissions->filter(fn (Submission $s): bool => (int) ($s->faculty?->program_id ?? 0) === (int) $prog->id);
            $tot = $progSubs->count();
            $done = $progSubs->filter(fn (Submission $s): bool => $s->isComplied())->count();

            return [
                'code' => $prog->code,
                'rate' => $tot > 0 ? (int) round(($done / $tot) * 100) : 0,
            ];
        })->values()->toArray();

        // Count flagged reconciliation records across displayed requirements
        $flaggedByReq = Submission::whereIn('requirement_id', $requirementIds)
            ->whereIn('reconciliation_status', [Submission::RECON_FLAGGED_REMOVED, Submission::RECON_FLAGGED_REASSIGNED])
            ->selectRaw('requirement_id, COUNT(*) as cnt')
            ->groupBy('requirement_id')
            ->pluck('cnt', 'requirement_id');

        // Requirements Folders list with obligation-based stats for Grid and List views
        $enhancedFolders = $requirements->map(function (Requirement $req) use ($allSubmissions, $flaggedByReq, $now): array {
            $reqSubs = $allSubmissions->where('requirement_id', $req->id);
            $applicable = $reqSubs->reject(fn (Submission $s): bool => $s->isExempted());
            $assigned = $applicable->count();
            $onTime = $applicable->filter(fn (Submission $s): bool => $s->isComplied() && ! $s->is_late && $s->submission_state !== 'submitted_late')->count();
            $late = $applicable->filter(fn (Submission $s): bool => $s->isComplied() && ($s->is_late || $s->submission_state === 'submitted_late'))->count();
            $approved = $applicable->filter(fn (Submission $s): bool => $s->isApproved())->count();
            $overdue = $applicable->filter(function (Submission $s) use ($now): bool {
                if ($s->isComplied()) {
                    return false;
                }
                $due = $s->effectiveDueDate();

                return $s->is_overdue || $s->submission_state === 'overdue' || ($due !== null && $now->greaterThan($due));
            })->count();
            $submitted = $onTime + $late;
            $pending = max(0, $assigned - $submitted - $overdue);
            $rate = $assigned > 0 ? (int) round(($submitted / $assigned) * 100) : 0;
            $reqApprovalRate = $assigned > 0 ? (int) round(($approved / $assigned) * 100) : 0;

            $health = $req->health_indicator ?: ($rate >= 75 ? 'On Track' : ($rate >= 60 ? 'Needs Attention' : 'Critical'));

            return [
                'id' => $req->id,
                'title' => $req->title,
                'description' => $req->description,
                'category' => $req->category ?: 'Teaching and Learning Requirements',
                'document_type' => $req->document_type,
                'submission_scope' => $req->submission_scope ?: Requirement::SCOPE_PER_FACULTY,
                'scope_label' => $req->scopeLabel(),
                'academic_period_id' => $req->academic_period_id,
                'exam_period' => $req->exam_period,
                'due_date' => $req->due_date ? Carbon::parse($req->due_date)->format('M d, Y') : 'No due date',
                'due_date_raw' => $req->due_date ? Carbon::parse($req->due_date)->format('Y-m-d') : null,
                'due_date_input' => $req->due_date ? Carbon::parse($req->due_date)->format('Y-m-d\TH:i') : '',
                'status' => $req->status ?: 'Open',
                'health_indicator' => $health,
                'academic_year' => $req->academic_year,
                'semester' => $req->semester,
                'program_id' => $req->program_id,
                'applicable_programs' => $req->applicable_programs ?: [],
                'target_faculty_ids' => $req->target_faculty_ids ?: [],
                'target_course_ids' => $req->target_course_ids ?: [],
                'college_id' => $req->college_id,
                'grace_period_days' => (int) ($req->grace_period_days ?? 0),
                'required_file_types' => $req->required_file_types ?: 'pdf,docx',
                'max_file_size_mb' => (int) ($req->max_file_size_mb ?? 25),
                'required_attachments' => $req->required_attachments ?: [],
                'requires_approval' => (bool) ($req->requires_approval ?? true),
                'submission_instructions' => $req->submission_instructions,
                'template_file_name' => $req->template_file_name,
                'template_url' => $req->template_file_path ? route('compliance.requirements.template', $req->id) : null,
                'qms_document_id' => $req->qms_document_id,
                'qms_document_code' => $req->qmsDocument?->document_code,
                'qms_revision_number' => $req->qms_revision_number ?? $req->qmsDocument?->currentRevision?->revision_number,
                'reviewer_id' => $req->reviewer_id,
                'approver_id' => $req->approver_id,
                'naming_convention' => $req->naming_convention,
                'open_date' => $req->open_date ? Carbon::parse($req->open_date)->format('Y-m-d\TH:i') : '',
                'classification' => (string) ((is_array($req->policy_config) ? ($req->policy_config['classification'] ?? null) : null) ?? 'mandatory'),
                'employment_classifications' => is_array($req->policy_config['employment_classifications'] ?? null) ? $req->policy_config['employment_classifications'] : [],
                'exclude_study_leave' => (bool) (is_array($req->policy_config) ? ($req->policy_config['exclude_study_leave'] ?? true) : true),
                'allow_late_submissions' => (bool) (is_array($req->policy_config) ? ($req->policy_config['allow_late_submissions'] ?? true) : true),
                'allow_revisions' => (bool) (is_array($req->policy_config) ? ($req->policy_config['allow_revisions'] ?? true) : true),
                'allow_bulk_submissions' => (bool) (is_array($req->policy_config) ? ($req->policy_config['allow_bulk_submissions'] ?? true) : true),
                'automated_reminders' => (bool) (is_array($req->policy_config) ? ($req->policy_config['automated_reminders'] ?? true) : true),
                'notify_days_before_due' => (int) (is_array($req->policy_config) ? ($req->policy_config['notify_days_before_due'] ?? 3) : 3),
                'loading_sync_enabled' => (bool) (is_array($req->policy_config) ? ($req->policy_config['loading_sync_enabled'] ?? true) : true),
                'approval_workflow' => (string) (is_array($req->policy_config) ? ($req->policy_config['approval_workflow'] ?? ($req->requires_approval ? 'single_program_head' : 'none')) : ($req->requires_approval ? 'single_program_head' : 'none')),
                'assigned_reviewer_ids' => is_array($req->policy_config['assigned_reviewer_ids'] ?? null)
                    ? array_values(array_map('intval', $req->policy_config['assigned_reviewer_ids']))
                    : ($req->reviewer_id ? [(int) $req->reviewer_id] : []),
                'assigned_count' => $assigned,
                'total_obligations' => $assigned,
                'submitted_count' => $submitted,
                'approved_count' => $approved,
                'on_time_count' => $onTime,
                'late_count' => $late,
                'pending_count' => $pending,
                'overdue_count' => $overdue,
                'flagged_count' => (int) ($flaggedByReq[$req->id] ?? 0),
                'compliance_rate' => $rate,
                'approval_rate' => $reqApprovalRate,
            ];
        })->values()->toArray();

        $academicPeriods = AcademicPeriod::orderByDesc('is_current')
            ->orderByDesc('id')
            ->get(['id', 'code', 'academic_year', 'semester', 'is_current']);

        $qmsDocuments = QmsDocument::with('currentRevision')
            ->orderBy('document_code')
            ->get()
            ->map(fn (QmsDocument $doc): array => [
                'id' => $doc->id,
                'document_code' => $doc->document_code,
                'title' => $doc->title,
                'revision_number' => $doc->currentRevision?->revision_number ?? 'Rev 00',
            ])
            ->values()
            ->all();

        $courses = Course::orderBy('code')
            ->get(['id', 'code', 'title'])
            ->map(fn (Course $c): array => [
                'id' => $c->id,
                'code' => $c->code,
                'title' => $c->title,
            ])
            ->values()
            ->all();

        $reviewers = $this->resolveCollegeReviewers($scopeCollegeId ? (int) $scopeCollegeId : null);
        $requirementTemplates = app(RequirementTemplateService::class)
            ->getTemplatesForCollege($scopeCollegeId ? (int) $scopeCollegeId : null)
            ->values()
            ->all();

        return Inertia::render('compliance/requirements/index', [
            'requirements' => $requirements,
            'requirementTemplates' => $requirementTemplates,
            'enhancedFolders' => $enhancedFolders,
            'courseViewRows' => $courseViewRows,
            'programs' => $programs,
            'faculties' => $faculties,
            'academicPeriods' => $academicPeriods,
            'qmsDocuments' => $qmsDocuments,
            'courses' => $courses,
            'reviewers' => $reviewers,
            'scopeOptions' => Requirement::SCOPE_LABELS,
            'filters' => [
                'period' => $selectedPeriod,
                'program' => $selectedProgram,
                'faculty' => $selectedFaculty,
                'category' => $selectedCategory,
                'exam_period' => $selectedExamPeriod,
                'scope' => $selectedScope,
                'course' => $selectedCourse,
            ],
            'kpiCards' => [
                'active_folders' => $activeRequirementsCount,
                'active_folders_trend' => 'Active cycles',
                'expected_faculty' => $expectedFacultyCount,
                'expected_faculty_trend' => "{$fullyCompliantFacultyCount} fully compliant",
                'total_obligations' => $totalObligations,
                'approved_obligations' => $approvedObligationsCount,
                'pending_review' => $pendingReviewCount,
                'approval_rate' => $approvalRate,
                'fully_submitted_faculty' => $fullySubmittedFacultyCount,
                'fully_compliant_faculty' => $fullyCompliantFacultyCount,
                'submitted_on_time' => $onTimeCount,
                'submitted_on_time_trend' => 'On-time obligations',
                'submitted_late' => $lateCount,
                'submitted_late_trend' => 'Late obligations',
                'pending' => $pendingCount,
                'pending_trend' => 'Remaining obligations',
                'overdue' => $overdueCount,
                'overdue_trend' => 'Overdue obligations',
                'overall_rate' => $complianceRate,
                'overall_rate_trend' => "{$submittedObligations}/{$totalObligations} obligations",
                'avg_days_late' => $avgDaysLate,
                'avg_days_late_trend' => 'Avg days late',
            ],
            'matrix' => [
                'columns' => $matrixColumns,
                'rows' => $matrixRows,
            ],
            'charts' => [
                'requirement_rates' => $chartRequirementRates,
                'status_distribution' => $statusDistribution,
                'late_trend' => $lateTrend,
                'program_comparison' => $programComparison,
            ],
            'attentionAlerts' => $attentionAlerts,
        ]);
    }

    public function show(Request $request, Requirement $requirement): Response
    {
        ComplianceService::syncPendingSubmissions();

        $requirement->load(['program', 'reviewer', 'approver', 'academicPeriod', 'qmsDocument.currentRevision', 'policy']);

        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $scopeCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $scopeCollegeId = $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $scopeCollegeId = Program::find($activeScopeId)?->college_id;
        } elseif (! $isInstitutionSuperAdmin) {
            $scopeCollegeId = $user?->resolveActiveCollege()?->id;
        }

        $programsQuery = Program::orderBy('code');
        if (! $isInstitutionSuperAdmin && $scopeCollegeId) {
            $programsQuery->where('college_id', $scopeCollegeId);
        }
        $programs = $programsQuery->get();

        $now = Carbon::now();
        $dueDate = $requirement->due_date ? Carbon::parse($requirement->due_date) : null;

        // Load all non-archived submissions for this requirement (active + flagged reconciliation)
        $rawSubmissions = Submission::with([
            'faculty.program',
            'faculty.user',
            'reviewer',
            'files',
            'auditLogs',
            'versions',
            'reviews.reviewer',
            'exemptions',
            'extensions',
        ])
            ->where('requirement_id', $requirement->id)
            ->where(function ($q) {
                $q->whereNull('reconciliation_status')
                    ->orWhere('reconciliation_status', '!=', Submission::RECON_ARCHIVED);
            })
            ->when(
                in_array($requirement->submission_scope, [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION], true),
                function ($q) {
                    $q->whereNotNull('course_code')
                        ->whereRaw("TRIM(course_code) != ''");
                }
            )
            ->get();

        $flaggedReconciliationCount = $rawSubmissions
            ->filter(fn (Submission $s): bool => in_array($s->reconciliation_status, [Submission::RECON_FLAGGED_REMOVED, Submission::RECON_FLAGGED_REASSIGNED], true))
            ->count();

        // Active obligations (non-flagged) are used for compliance KPIs
        $activeSubmissions = $rawSubmissions->filter(fn (Submission $s): bool => empty($s->reconciliation_status) || $s->reconciliation_status === Submission::RECON_ACTIVE);
        $applicableSubmissions = $activeSubmissions->reject(fn (Submission $s): bool => $s->isExempted());

        $assignedCount = $applicableSubmissions->count();
        $uniqueFacultyCount = $applicableSubmissions->pluck('faculty_id')->unique()->count();
        $onTimeCount = $applicableSubmissions->filter(function (Submission $s) use ($dueDate): bool {
            if (! $s->isComplied()) {
                return false;
            }
            $effDue = $s->effectiveDueDate() ?? $dueDate;
            $subAt = $s->effectiveSubmittedAt();

            return ! $s->is_late && $s->submission_state !== 'submitted_late' && ! ($effDue && $subAt && $subAt->greaterThan($effDue));
        })->count();
        $lateCount = $applicableSubmissions->filter(function (Submission $s) use ($dueDate): bool {
            if (! $s->isComplied()) {
                return false;
            }
            $effDue = $s->effectiveDueDate() ?? $dueDate;
            $subAt = $s->effectiveSubmittedAt();

            return $s->is_late || $s->submission_state === 'submitted_late' || ($effDue && $subAt && $subAt->greaterThan($effDue));
        })->count();
        $approvedCount = $applicableSubmissions->filter(fn (Submission $s): bool => $s->isApproved())->count();
        $pendingReviewCount = $applicableSubmissions->filter(fn (Submission $s): bool => in_array($s->resolvedWorkflowStatus(), [Submission::WORKFLOW_SUBMITTED, Submission::WORKFLOW_UNDER_REVIEW], true))->count();
        $overdueCount = $applicableSubmissions->filter(function (Submission $s) use ($dueDate, $now): bool {
            if ($s->isComplied()) {
                return false;
            }
            $effDue = $s->effectiveDueDate() ?? $dueDate;

            return $s->is_overdue || $s->submission_state === 'overdue' || ($effDue !== null && $now->greaterThan($effDue));
        })->count();
        $compliantCount = $onTimeCount + $lateCount;
        $pendingCount = max(0, $assignedCount - $compliantCount - $overdueCount);
        $complianceRate = $assignedCount > 0 ? (int) round(($compliantCount / $assignedCount) * 100) : 0;
        $approvalRate = $assignedCount > 0 ? (int) round(($approvedCount / $assignedCount) * 100) : 0;

        $allSubmissions = $rawSubmissions;

        // Due countdown label (whole calendar days, no decimals)
        $countdownLabel = '';
        if ($dueDate) {
            $dayDiff = (int) $now->copy()->startOfDay()->diffInDays($dueDate->copy()->startOfDay(), false);
            if ($dayDiff < 0) {
                $daysAgo = abs($dayDiff);
                $unit = $daysAgo === 1 ? 'day' : 'days';
                $countdownLabel = "({$daysAgo} {$unit} past)";
            } elseif ($dayDiff === 0) {
                $countdownLabel = '(Due today)';
            } else {
                $unit = $dayDiff === 1 ? 'day' : 'days';
                $countdownLabel = "({$dayDiff} {$unit} left)";
            }
        }

        // Compute exact On-Time Submission Rank (#1, #2, #3...) ordered by earliest submitted_at timestamp
        $onTimeRankMap = [];
        $onTimeRankedSubs = $activeSubmissions
            ->filter(function (Submission $sub) use ($dueDate): bool {
                if (! $sub->isComplied() || $sub->isExempted()) {
                    return false;
                }
                $submittedAt = $sub->effectiveSubmittedAt();
                if (! $submittedAt) {
                    return false;
                }
                $effDue = $sub->effectiveDueDate() ?? $dueDate;

                return ! ($effDue && $submittedAt->greaterThan($effDue));
            })
            ->sort(function (Submission $a, Submission $b): int {
                $tsA = $a->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
                $tsB = $b->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;

                return ($tsA <=> $tsB) ?: ($a->id <=> $b->id);
            })
            ->values();

        foreach ($onTimeRankedSubs as $rankIdx => $rankedSub) {
            $onTimeRankMap[$rankedSub->id] = $rankIdx + 1;
        }

        // Available courses in this requirement for dropdown filter
        $availableCourses = $allSubmissions
            ->filter(fn (Submission $s): bool => ! empty($s->course_code))
            ->unique('course_code')
            ->sortBy('course_code')
            ->map(fn (Submission $s): array => [
                'code' => $s->course_code,
                'title' => $s->course_title ?: $s->course_code,
            ])
            ->values()
            ->all();

        // Query parameters for search, filtering, sorting, and pagination
        $search = $request->input('search', '');
        $statusFilter = $request->input('status', 'all');
        $programFilter = $request->input('program', 'all');
        $courseFilter = $request->input('course', 'all');
        $reconciliationFilter = $request->input('reconciliation', 'all');
        $sortBy = (string) $request->input('sort', 'rank');
        if (! in_array($sortBy, ['rank', 'latest', 'name'], true)) {
            $sortBy = 'rank';
        }
        $perPage = (int) $request->input('per_page', 15);
        if ($perPage < 5 || $perPage > 100) {
            $perPage = 15;
        }

        $filteredCollection = $allSubmissions->filter(function (Submission $sub) use (
            $search,
            $statusFilter,
            $programFilter,
            $courseFilter,
            $reconciliationFilter,
            $dueDate,
            $now
        ): bool {
            // Reconciliation filter
            $reconStatus = $sub->reconciliation_status ?: Submission::RECON_ACTIVE;
            if ($reconciliationFilter === 'flagged') {
                if (! in_array($reconStatus, [Submission::RECON_FLAGGED_REMOVED, Submission::RECON_FLAGGED_REASSIGNED], true)) {
                    return false;
                }
            } elseif ($reconciliationFilter === 'active' && $reconStatus !== Submission::RECON_ACTIVE) {
                return false;
            }

            // Course filter
            if ($courseFilter !== 'all' && ($sub->course_code ?? '') !== $courseFilter) {
                return false;
            }

            // Determine display status key
            $hasSubmitted = $sub->isComplied();
            $submittedAt = $sub->effectiveSubmittedAt();
            $effDue = $sub->effectiveDueDate() ?? $dueDate;
            $wfStatus = $sub->resolvedWorkflowStatus();
            $statusKey = 'pending';

            if ($sub->isExempted()) {
                $statusKey = 'not_required';
            } elseif ($wfStatus === Submission::WORKFLOW_RETURNED) {
                $statusKey = 'returned';
            } elseif ($hasSubmitted) {
                if ($effDue && $submittedAt && $submittedAt->greaterThan($effDue)) {
                    $statusKey = 'late';
                } else {
                    $statusKey = 'on_time';
                }
            } else {
                if ($effDue && $now->greaterThan($effDue)) {
                    $statusKey = 'overdue';
                } else {
                    $statusKey = 'pending';
                }
            }

            // Match status
            if ($statusFilter !== 'all') {
                if ($statusFilter === 'approved') {
                    if (! $sub->isApproved()) {
                        return false;
                    }
                } elseif ($statusFilter === 'under_review') {
                    if (! in_array($wfStatus, [Submission::WORKFLOW_SUBMITTED, Submission::WORKFLOW_UNDER_REVIEW], true)) {
                        return false;
                    }
                } elseif ($statusFilter !== $statusKey) {
                    return false;
                }
            }

            // Match program
            $progCode = $sub->faculty && $sub->faculty->program ? $sub->faculty->program->code : 'General';
            if ($programFilter !== 'all' && $progCode !== $programFilter) {
                return false;
            }

            // Match search (faculty name, email, program, course code, course title)
            if (! empty($search)) {
                $q = strtolower((string) $search);
                $facName = strtolower($sub->faculty ? "{$sub->faculty->first_name} {$sub->faculty->last_name}" : '');
                $facEmail = strtolower($sub->faculty ? (string) $sub->faculty->email : '');
                $courseCode = strtolower((string) ($sub->course_code ?? ''));
                $courseTitle = strtolower((string) ($sub->course_title ?? ''));
                if (! str_contains($facName, $q)
                    && ! str_contains($facEmail, $q)
                    && ! str_contains(strtolower($progCode), $q)
                    && ! str_contains($courseCode, $q)
                    && ! str_contains($courseTitle, $q)) {
                    return false;
                }
            }

            return true;
        })->sort(function (Submission $a, Submission $b) use ($sortBy, $onTimeRankMap): int {
            if ($sortBy === 'name') {
                $nameA = strtolower(($a->faculty?->last_name ?? '').' '.($a->faculty?->first_name ?? '').' '.($a->course_code ?? ''));
                $nameB = strtolower(($b->faculty?->last_name ?? '').' '.($b->faculty?->first_name ?? '').' '.($b->course_code ?? ''));

                return strcmp($nameA, $nameB);
            }

            if ($sortBy === 'latest') {
                $tsA = $a->effectiveSubmittedAt()?->timestamp ?? -1;
                $tsB = $b->effectiveSubmittedAt()?->timestamp ?? -1;

                return ($tsB <=> $tsA) ?: ($a->id <=> $b->id);
            }

            // Default 'rank': On-time submitters ranked #1, #2, #3... by earliest timestamp first,
            // followed by late submitters (earliest first), then pending/overdue alphabetically
            $rankA = $onTimeRankMap[$a->id] ?? null;
            $rankB = $onTimeRankMap[$b->id] ?? null;

            if ($rankA !== null || $rankB !== null) {
                return ($rankA ?? PHP_INT_MAX) <=> ($rankB ?? PHP_INT_MAX);
            }

            $tsA = $a->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
            $tsB = $b->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
            if ($tsA !== $tsB) {
                return $tsA <=> $tsB;
            }

            $nameA = strtolower(($a->faculty?->last_name ?? '').' '.($a->faculty?->first_name ?? '').' '.($a->course_code ?? ''));
            $nameB = strtolower(($b->faculty?->last_name ?? '').' '.($b->faculty?->first_name ?? '').' '.($b->course_code ?? ''));

            return strcmp($nameA, $nameB);
        })->values();

        // Paginate manually on the filtered collection
        $currentPage = (int) $request->input('page', 1);
        $totalItems = $filteredCollection->count();
        $slice = $filteredCollection->slice(($currentPage - 1) * $perPage, $perPage)->values();

        $processedSubmissions = $slice->map(function (Submission $sub, int $idx) use ($dueDate, $now, $currentPage, $perPage, $onTimeRankMap): array {
            $hasSubmitted = $sub->isComplied();
            $submittedAt = $sub->effectiveSubmittedAt();
            $effDue = $sub->effectiveDueDate() ?? $dueDate;
            $wfStatus = $sub->resolvedWorkflowStatus();
            $isExempted = $sub->isExempted();

            $daysEarlyLate = '—';
            $daysOverdue = '—';
            $statusLabel = 'Pending';
            $state = $sub->submission_state;
            $isLate = false;
            $isOverdue = false;

            if ($isExempted) {
                $statusLabel = 'Not Required';
            } elseif ($wfStatus === Submission::WORKFLOW_RETURNED) {
                $statusLabel = 'Returned for Revision';
                $isLate = (bool) $sub->is_late;
            } elseif ($hasSubmitted) {
                if ($effDue && $submittedAt && $submittedAt->greaterThan($effDue)) {
                    $dLate = max(1, (int) abs($effDue->copy()->startOfDay()->diffInDays($submittedAt->copy()->startOfDay(), false)));
                    $unit = $dLate === 1 ? 'day' : 'days';
                    $daysEarlyLate = "{$dLate} {$unit} late";
                    $statusLabel = 'Submitted Late';
                    $isLate = true;
                } elseif ($effDue && $submittedAt) {
                    $dEarly = (int) abs($submittedAt->copy()->startOfDay()->diffInDays($effDue->copy()->startOfDay(), false));
                    $unit = $dEarly === 1 ? 'day' : 'days';
                    $daysEarlyLate = $dEarly > 0 ? "{$dEarly} {$unit} early" : 'On deadline';
                    $statusLabel = 'Submitted On Time';
                } else {
                    $statusLabel = 'Submitted';
                }
            } else {
                if ($effDue && $now->greaterThan($effDue)) {
                    $dOver = max(1, (int) abs($effDue->copy()->startOfDay()->diffInDays($now->copy()->startOfDay(), false)));
                    $unit = $dOver === 1 ? 'day' : 'days';
                    $daysOverdue = "{$dOver} {$unit}";
                    $statusLabel = 'Overdue';
                    $isOverdue = true;
                } else {
                    $statusLabel = 'Pending';
                }
            }

            return [
                'id' => $sub->id,
                'index' => (($currentPage - 1) * $perPage) + $idx + 1,
                'faculty_id' => $sub->faculty_id,
                'faculty_name' => $sub->faculty ? "{$sub->faculty->first_name} {$sub->faculty->last_name}" : 'Unknown',
                'faculty_email' => $sub->faculty ? $sub->faculty->email : '',
                'academic_rank' => $sub->faculty?->academic_rank ?: 'Faculty',
                'employment_status' => $sub->faculty?->employment_type ?: ($sub->faculty?->appointment_status ?: 'Regular'),
                'avatar_url' => $sub->faculty ? $sub->faculty->photo_url : null,
                'program_code' => $sub->faculty && $sub->faculty->program ? $sub->faculty->program->code : 'General',
                'course_code' => $sub->course_code,
                'course_title' => $sub->course_title,
                'assigned_sections' => $sub->assigned_sections ?? [],
                'obligation_key' => $sub->obligation_key,
                'status' => $statusLabel,
                'workflow_status' => $wfStatus,
                'workflow_label' => Submission::WORKFLOW_LABELS[$wfStatus] ?? 'Not Submitted',
                'is_overdue' => $isOverdue || (bool) $sub->is_overdue,
                'is_late' => $isLate || (bool) $sub->is_late,
                'is_extended' => (bool) $sub->is_extended || $sub->revised_due_date !== null,
                'is_exempted' => $isExempted,
                'reconciliation_status' => $sub->reconciliation_status ?: Submission::RECON_ACTIVE,
                'reconciliation_note' => $sub->reconciliation_note,
                'current_version' => (int) ($sub->current_version ?? 0),
                'iso_document_code' => $sub->iso_document_code,
                'iso_revision_number' => $sub->iso_revision_number,
                'iso_template_version' => $sub->iso_template_version,
                'submission_rank' => $onTimeRankMap[$sub->id] ?? null,
                'submission_state' => $state,
                'submitted_at' => $submittedAt ? $submittedAt->format('M d, Y h:i A') : '—',
                'submitted_at_raw' => $submittedAt ? $submittedAt->format('Y-m-d\TH:i') : null,
                'original_submitted_at' => $sub->original_submitted_at ? Carbon::parse($sub->original_submitted_at)->format('M d, Y h:i A') : null,
                'last_revised_at' => $sub->last_revised_at ? Carbon::parse($sub->last_revised_at)->format('M d, Y h:i A') : null,
                'approved_at' => $sub->approved_at ? Carbon::parse($sub->approved_at)->format('M d, Y h:i A') : null,
                'due_date' => $effDue ? $effDue->format('M d, Y') : '—',
                'days_early_late' => $daysEarlyLate,
                'days_overdue' => $daysOverdue,
                'files_count' => $sub->files ? $sub->files->count() : ($sub->files_count ?: ($hasSubmitted ? 1 : 0)),
                'reviewer_name' => $sub->reviewer ? $sub->reviewer->name : null,
                'reviewer_email' => $sub->reviewer ? $sub->reviewer->email : null,
                'reviewer_status' => $sub->reviewer_status ?: ($sub->isApproved() ? 'Verified' : null),
                'remarks' => $sub->remarks ?: $sub->excuse_reason ?: '—',
                'faculty_remarks' => $sub->faculty_remarks ?: '—',
                'delivery_mode' => $sub->delivery_mode ?: ($hasSubmitted ? 'Electronic' : null),
                'versions' => $sub->versions
                    ? $sub->versions->map(fn ($v): array => [
                        'id' => $v->id,
                        'version_number' => (int) $v->version_number,
                        'file_name' => $v->file_name,
                        'file_path' => $v->file_path,
                        'file_url' => $v->file_path ? Storage::url($v->file_path) : null,
                        'file_size' => $v->file_size_bytes ? round($v->file_size_bytes / 1024 / 1024, 2).' MB' : null,
                        'delivery_mode' => $v->delivery_mode,
                        'faculty_remarks' => $v->faculty_remarks,
                        'iso_document_code' => $v->iso_document_code,
                        'iso_revision_number' => $v->iso_revision_number,
                        'submitted_at' => $v->submitted_at ? Carbon::parse($v->submitted_at)->format('M d, Y h:i A') : '—',
                    ])->values()->all()
                    : [],
                'files' => ($sub->files && $sub->files->count() > 0)
                    ? $sub->files->map(fn ($f): array => [
                        'id' => $f->id,
                        'name' => $f->file_name,
                        'size' => $f->file_size_bytes ? round($f->file_size_bytes / 1024 / 1024, 2).' MB' : '—',
                        'version' => (int) ($f->version ?? 1),
                        'uploaded_at' => $f->created_at ? $f->created_at->format('M d, Y h:i A') : '—',
                        'url' => $f->file_path ? Storage::url($f->file_path) : '#',
                    ])->toArray()
                    : ($sub->file_path ? [[
                        'id' => $sub->id,
                        'name' => basename((string) $sub->file_path),
                        'size' => '—',
                        'version' => max(1, (int) ($sub->current_version ?? 1)),
                        'uploaded_at' => $submittedAt ? $submittedAt->format('M d, Y h:i A') : '—',
                        'url' => Storage::url((string) $sub->file_path),
                    ]] : []),
                'audit_logs' => ($sub->auditLogs && $sub->auditLogs->count() > 0)
                    ? $sub->auditLogs->map(fn ($l): array => [
                        'id' => $l->id,
                        'actor_name' => $l->actor_name,
                        'actor_role' => $l->actor_role,
                        'action' => $l->action,
                        'title' => $l->title,
                        'description' => $l->description,
                        'created_at' => $l->created_at ? $l->created_at->format('M d, Y h:i A') : '—',
                    ])->toArray()
                    : [],
                'last_action' => ($sub->auditLogs && $sub->auditLogs->count() > 0)
                    ? [
                        'action' => $sub->auditLogs->last()->action,
                        'title' => $sub->auditLogs->last()->title,
                        'created_at' => $sub->auditLogs->last()->created_at ? $sub->auditLogs->last()->created_at->format('M d, Y h:i A') : '—',
                    ]
                    : null,
            ];
        })->values()->toArray();

        // Build comprehensive folder activity logs across all assigned submissions
        $allActivityLogs = SubmissionAuditLog::where('requirement_id', $requirement->id)
            ->latest()
            ->take(25)
            ->get()
            ->map(fn ($l): array => [
                'id' => $l->id,
                'actor_name' => $l->actor_name,
                'actor_role' => $l->actor_role,
                'action' => $l->action,
                'title' => $l->title,
                'description' => $l->description,
                'created_at' => $l->created_at ? $l->created_at->format('M d, Y h:i A') : '—',
            ])->toArray();

        $lastPage = max(1, (int) ceil($totalItems / $perPage));

        $academicPeriods = AcademicPeriod::orderByDesc('is_current')->orderByDesc('id')->get(['id', 'code', 'academic_year', 'semester', 'is_current']);
        $qmsDocuments = QmsDocument::with('currentRevision')->orderBy('document_code')->get()->map(fn (QmsDocument $doc): array => [
            'id' => $doc->id,
            'document_code' => $doc->document_code,
            'title' => $doc->title,
            'revision_number' => $doc->currentRevision?->revision_number ?? 'Rev 00',
        ])->values()->all();

        $policyCfg = is_array($requirement->policy_config) ? $requirement->policy_config : [];
        $facultiesForWizard = Faculty::with('program:id,code,name')
            ->when($requirement->college_id, fn ($q) => $q->whereHas('program', fn ($pq) => $pq->where('college_id', $requirement->college_id)))
            ->orderBy('last_name')
            ->get(['id', 'first_name', 'last_name', 'email', 'employment_type', 'appointment_status', 'program_id'])
            ->map(fn (Faculty $f): array => [
                'id' => $f->id,
                'first_name' => $f->first_name,
                'last_name' => $f->last_name,
                'email' => $f->email,
                'employment_status' => $f->employment_type ?: ($f->appointment_status ?: 'Regular'),
                'program' => $f->program ? ['code' => $f->program->code, 'name' => $f->program->name] : null,
            ])
            ->values()
            ->all();

        return Inertia::render('compliance/requirements/show', [
            'requirement' => [
                'id' => $requirement->id,
                'title' => $requirement->title,
                'document_type' => $requirement->document_type,
                'category' => $requirement->category ?: 'Teaching and Learning Requirements',
                'description' => $requirement->description,
                'submission_scope' => $requirement->submission_scope ?: Requirement::SCOPE_PER_FACULTY,
                'scope_label' => $requirement->scopeLabel(),
                'academic_period_id' => $requirement->academic_period_id,
                'exam_period' => $requirement->exam_period,
                'academic_year' => $requirement->academic_year,
                'semester' => $requirement->semester,
                'due_date' => $dueDate ? $dueDate->format('M d, Y') : '—',
                'due_date_raw' => $requirement->due_date ? Carbon::parse($requirement->due_date)->format('Y-m-d') : null,
                'due_date_input' => $requirement->due_date ? Carbon::parse($requirement->due_date)->format('Y-m-d\TH:i') : '',
                'countdown_label' => $countdownLabel,
                'status' => $requirement->status ?: 'Open',
                'health_indicator' => $requirement->health_indicator ?: 'On Track',
                'reviewer_id' => $requirement->reviewer_id,
                'approver_id' => $requirement->approver_id,
                'reviewer_name' => $requirement->reviewer ? $requirement->reviewer->name : 'College Admin',
                'approver_name' => $requirement->approver ? $requirement->approver->name : ($requirement->reviewer?->name ?? 'College Admin'),
                'required_file_types' => $requirement->required_file_types ?: 'pdf,docx',
                'max_file_size_mb' => (int) ($requirement->max_file_size_mb ?? 25),
                'required_attachments' => $requirement->required_attachments ?: [],
                'requires_approval' => (bool) ($requirement->requires_approval ?? true),
                'submission_instructions' => $requirement->submission_instructions,
                'template_file_name' => $requirement->template_file_name,
                'template_url' => $requirement->template_file_path ? route('compliance.requirements.template', $requirement->id) : null,
                'qms_document_id' => $requirement->qms_document_id,
                'qms_document_code' => $requirement->qmsDocument?->document_code,
                'qms_revision_number' => $requirement->qms_revision_number ?? $requirement->qmsDocument?->currentRevision?->revision_number,
                'allow_multiple_files' => (bool) $requirement->allow_multiple_files,
                'naming_convention' => $requirement->naming_convention,
                'grace_period_days' => (int) ($requirement->grace_period_days ?? 0),
                'grace_period_until' => $dueDate
                    ? $dueDate->copy()->addDays((int) ($requirement->grace_period_days ?? 0))->format('M d, Y')
                    : '—',
                'open_date' => $requirement->open_date ? Carbon::parse($requirement->open_date)->format('Y-m-d\TH:i') : '',
                'program_id' => $requirement->program_id,
                'applicable_programs' => $requirement->applicable_programs ?: [],
                'target_faculty_ids' => $requirement->target_faculty_ids ?: [],
                'target_course_ids' => $requirement->target_course_ids ?: [],
                'college_id' => $requirement->college_id,
                'classification' => (string) ($policyCfg['classification'] ?? 'mandatory'),
                'employment_classifications' => is_array($policyCfg['employment_classifications'] ?? null) ? $policyCfg['employment_classifications'] : [],
                'exclude_study_leave' => (bool) ($policyCfg['exclude_study_leave'] ?? true),
                'allow_late_submissions' => (bool) ($policyCfg['allow_late_submissions'] ?? true),
                'allow_revisions' => (bool) ($policyCfg['allow_revisions'] ?? true),
                'allow_bulk_submissions' => (bool) ($policyCfg['allow_bulk_submissions'] ?? true),
                'automated_reminders' => (bool) ($policyCfg['automated_reminders'] ?? true),
                'notify_days_before_due' => (int) ($policyCfg['notify_days_before_due'] ?? 3),
                'loading_sync_enabled' => (bool) ($policyCfg['loading_sync_enabled'] ?? true),
                'approval_workflow' => (string) ($policyCfg['approval_workflow'] ?? ($requirement->requires_approval ? 'single_program_head' : 'none')),
                'assigned_reviewer_ids' => is_array($policyCfg['assigned_reviewer_ids'] ?? null)
                    ? array_values(array_map('intval', $policyCfg['assigned_reviewer_ids']))
                    : ($requirement->reviewer_id ? [(int) $requirement->reviewer_id] : []),
                'assigned_reviewer_names' => User::whereIn(
                    'id',
                    is_array($policyCfg['assigned_reviewer_ids'] ?? null) && ! empty($policyCfg['assigned_reviewer_ids'])
                        ? array_map('intval', $policyCfg['assigned_reviewer_ids'])
                        : ($requirement->reviewer_id ? [(int) $requirement->reviewer_id] : [])
                )->orderBy('name')->pluck('name')->values()->all(),
            ],
            'submissions' => $processedSubmissions,
            'pagination' => [
                'current_page' => $currentPage,
                'last_page' => $lastPage,
                'per_page' => $perPage,
                'total' => $totalItems,
                'from' => $totalItems > 0 ? (($currentPage - 1) * $perPage) + 1 : 0,
                'to' => min($totalItems, $currentPage * $perPage),
            ],
            'filters' => [
                'search' => $search,
                'status' => $statusFilter,
                'program' => $programFilter,
                'course' => $courseFilter,
                'reconciliation' => $reconciliationFilter,
                'sort' => $sortBy,
                'per_page' => $perPage,
            ],
            'kpis' => [
                'assigned' => $assignedCount,
                'unique_faculty' => $uniqueFacultyCount,
                'on_time' => $onTimeCount,
                'late' => $lateCount,
                'pending' => $pendingCount,
                'overdue' => $overdueCount,
                'approved' => $approvedCount,
                'pending_review' => $pendingReviewCount,
                'compliance_rate' => $complianceRate,
                'approval_rate' => $approvalRate,
            ],
            'flaggedReconciliationCount' => $flaggedReconciliationCount,
            'availableCourses' => $availableCourses,
            'academicPeriods' => $academicPeriods,
            'qmsDocuments' => $qmsDocuments,
            'scopeOptions' => Requirement::SCOPE_LABELS,
            'programs' => $programs,
            'faculties' => $facultiesForWizard,
            'activityLogs' => $allActivityLogs,
            'reviewers' => $this->resolveCollegeReviewers($requirement->college_id),
        ]);
    }

    /**
     * Resolve all eligible college faculty, employees, and administrators who can be tagged as reviewers/checkers.
     *
     * @return array<int, array{id: int, name: string, email: string, role_label: string}>
     */
    protected function resolveCollegeReviewers(?int $collegeId = null): array
    {
        $collegeFacultyUserIds = Faculty::query()
            ->whereNotNull('user_id')
            ->when($collegeId, fn ($q) => $q->whereHas('program', fn ($pq) => $pq->where('college_id', $collegeId)))
            ->pluck('user_id')
            ->map(fn ($id): int => (int) $id)
            ->all();

        $facultyByUserId = Faculty::with('program:id,code')
            ->whereIn('user_id', $collegeFacultyUserIds)
            ->get(['user_id', 'academic_rank', 'program_id'])
            ->keyBy('user_id');

        $users = User::with('roles:id,name')
            ->where(function ($q) use ($collegeFacultyUserIds) {
                $q->whereHas('roles', fn ($rq) => $rq->whereIn('name', [
                    'College Admin',
                    'Program Head',
                    'Program Chair',
                    'Dean',
                    'System Administrator',
                    'Faculty',
                    'Staff',
                    'Employee',
                ]));

                if (! empty($collegeFacultyUserIds)) {
                    $q->orWhereIn('id', $collegeFacultyUserIds);
                }
            })
            ->orderBy('name')
            ->get(['id', 'name', 'email']);

        return $users->map(function (User $u) use ($facultyByUserId): array {
            $fac = $facultyByUserId->get($u->id);
            $roleName = $u->roles->first()?->name;

            if ($fac) {
                $prog = $fac->program?->code;
                $rank = $fac->academic_rank ?: 'Faculty';
                $label = $prog ? "{$rank} · {$prog}" : $rank;
            } else {
                $label = $roleName ?: 'Employee';
            }

            return [
                'id' => (int) $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'role_label' => $label,
            ];
        })->values()->all();
    }

    /**
     * Real-time database-backed publication preview & scope simulator for the 4-step Create Requirement Wizard.
     */
    public function previewPublication(Request $request, RequirementObligationService $obligationService): JsonResponse
    {
        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $targetCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $targetCollegeId = (int) $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $targetCollegeId = Program::find($activeScopeId)?->college_id;
        } elseif (! $isInstitutionSuperAdmin) {
            $targetCollegeId = $user?->resolveActiveCollege()?->id;
        }

        $preview = $obligationService->previewPublication($request->all(), $targetCollegeId);

        return response()->json($preview);
    }

    /**
     * Publish an existing Draft requirement, generating submission obligations transactionally and notifying eligible faculty.
     */
    public function publish(Requirement $requirement, RequirementObligationService $obligationService): RedirectResponse
    {
        $cfg = is_array($requirement->policy_config) ? $requirement->policy_config : [];
        $cfg['published_at'] = now()->toDateTimeString();

        $requirement->update([
            'status' => 'Open',
            'policy_config' => $cfg,
        ]);

        $obligationService->syncPolicy($requirement);
        $stats = $obligationService->syncObligationsForRequirement($requirement, true);

        ComplianceService::flushSyncCache();
        TvDisplayController::bustCache();

        return redirect()->back()->with(
            'success',
            "Requirement \"{$requirement->title}\" published — {$stats['created']} submission obligations generated and eligible faculty notified."
        );
    }

    public function store(Request $request, RequirementObligationService $obligationService): RedirectResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'category' => 'nullable|string|max:255',
            'document_type' => 'required|string|max:255',
            'academic_period_id' => 'nullable|integer|exists:academic_periods,id',
            'academic_year' => 'required|string|max:255',
            'semester' => 'required|string|max:255',
            'exam_period' => 'nullable|string|max:80',
            'submission_scope' => 'nullable|string|in:per_faculty,per_course,per_section,course_shared,program,custom',
            'classification' => 'nullable|string|in:mandatory,optional',
            'due_date' => 'required|date',
            'open_date' => 'nullable|date',
            'grace_period_days' => 'nullable|integer|min:0',
            'required_file_types' => 'nullable|string|max:255',
            'max_file_size_mb' => 'nullable|integer|min:1|max:200',
            'allow_multiple_files' => 'nullable|boolean',
            'allow_late_submissions' => 'nullable|boolean',
            'allow_revisions' => 'nullable|boolean',
            'allow_bulk_submissions' => 'nullable|boolean',
            'automated_reminders' => 'nullable|boolean',
            'notify_days_before_due' => 'nullable|integer|min:0|max:30',
            'loading_sync_enabled' => 'nullable|boolean',
            'requires_approval' => 'nullable|boolean',
            'approval_workflow' => 'nullable|string|in:none,single_program_head,single_dean,sequential_ph_then_dean,custom',
            'employment_classifications' => 'nullable|array',
            'employment_classifications.*' => 'string|max:60',
            'exclude_study_leave' => 'nullable|boolean',
            'publish_action' => 'nullable|string|in:draft,publish',
            'required_attachments' => 'nullable|array',
            'required_attachments.*' => 'string|max:120',
            'submission_instructions' => 'nullable|string',
            'template_file' => 'nullable|file|max:25600',
            'qms_document_id' => 'nullable|integer|exists:qms_documents,id',
            'qms_revision_number' => 'nullable|string|max:50',
            'reviewer_id' => 'nullable|integer|exists:users,id',
            'approver_id' => 'nullable|integer|exists:users,id',
            'assigned_reviewer_ids' => 'nullable|array',
            'assigned_reviewer_ids.*' => 'integer|exists:users,id',
            'naming_convention' => 'nullable|string|max:255',
            'late_policy' => 'nullable|string|max:255',
            'status' => 'nullable|string|max:255',
            'program_id' => 'nullable',
            'applicable_programs' => 'nullable|array',
            'applicable_programs.*' => 'integer',
            'target_faculty_ids' => 'nullable|array',
            'target_faculty_ids.*' => 'integer|exists:faculties,id',
            'target_course_ids' => 'nullable|array',
            'target_course_ids.*' => 'integer|exists:courses,id',
        ]);

        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $targetCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $targetCollegeId = $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $targetCollegeId = Program::find($activeScopeId)?->college_id;
        } elseif (! $isInstitutionSuperAdmin) {
            $targetCollegeId = $user?->resolveActiveCollege()?->id;
        }

        if (! $isInstitutionSuperAdmin && ! $targetCollegeId) {
            $targetCollegeId = $user?->resolveActiveCollege()?->id;
        }

        $applicablePrograms = [];
        if (! empty($validated['applicable_programs'])) {
            $applicablePrograms = array_values(array_filter(array_map('intval', $validated['applicable_programs'])));
        }

        $programId = null;
        if (! empty($applicablePrograms)) {
            $programId = count($applicablePrograms) === 1 ? $applicablePrograms[0] : null;
        } elseif (! empty($validated['program_id']) && $validated['program_id'] !== 'all') {
            $programId = (int) $validated['program_id'];
            $applicablePrograms = [$programId];
        }

        if ($targetCollegeId && ! empty($applicablePrograms)) {
            $validProgramIds = Program::where('college_id', $targetCollegeId)->pluck('id')->toArray();
            $applicablePrograms = array_values(array_intersect($applicablePrograms, $validProgramIds));
            if (empty($applicablePrograms) && $programId && ! in_array($programId, $validProgramIds)) {
                $programId = null;
            }
        }

        // Resolve academic_period_id automatically if not provided
        $academicPeriodId = $validated['academic_period_id'] ?? null;
        if (! $academicPeriodId) {
            $matchedPeriod = AcademicPeriod::where('academic_year', $validated['academic_year'])
                ->where('semester', $validated['semester'])
                ->first()
                ?? AcademicPeriod::where('is_current', true)->first();
            $academicPeriodId = $matchedPeriod?->id;
        }

        // Handle optional template upload
        $templatePath = null;
        $templateName = null;
        if ($request->hasFile('template_file')) {
            $templateFile = $request->file('template_file');
            $templatePath = $templateFile->store('requirement-templates', 'public');
            $templateName = $templateFile->getClientOriginalName();
        }

        // Resolve ISO revision snapshot when qms_document_id is selected
        $qmsRevision = $validated['qms_revision_number'] ?? null;
        if (! empty($validated['qms_document_id']) && empty($qmsRevision)) {
            $qmsDoc = QmsDocument::with('currentRevision')->find($validated['qms_document_id']);
            $qmsRevision = $qmsDoc?->currentRevision?->revision_number;
        }

        $publishAction = (string) ($validated['publish_action'] ?? 'publish');
        $isDraft = $publishAction === 'draft' || strcasecmp((string) ($validated['status'] ?? ''), 'Draft') === 0;

        $allowLate = array_key_exists('allow_late_submissions', $validated)
            ? (bool) $validated['allow_late_submissions']
            : (($validated['late_policy'] ?? 'allowed_with_flag') !== 'blocked');
        $requiresApproval = array_key_exists('requires_approval', $validated)
            ? (bool) $validated['requires_approval']
            : true;
        $approvalWorkflow = $validated['approval_workflow'] ?? ($requiresApproval ? 'single_program_head' : 'none');

        $assignedReviewerIds = ! empty($validated['assigned_reviewer_ids'])
            ? array_values(array_unique(array_map('intval', $validated['assigned_reviewer_ids'])))
            : [];

        $policyConfig = [
            'classification' => $validated['classification'] ?? 'mandatory',
            'employment_classifications' => ! empty($validated['employment_classifications'])
                ? array_values(array_filter(array_map('trim', $validated['employment_classifications'])))
                : [],
            'exclude_study_leave' => array_key_exists('exclude_study_leave', $validated)
                ? (bool) $validated['exclude_study_leave']
                : true,
            'allow_late_submissions' => $allowLate,
            'allow_revisions' => array_key_exists('allow_revisions', $validated) ? (bool) $validated['allow_revisions'] : true,
            'allow_bulk_submissions' => array_key_exists('allow_bulk_submissions', $validated) ? (bool) $validated['allow_bulk_submissions'] : true,
            'automated_reminders' => array_key_exists('automated_reminders', $validated) ? (bool) $validated['automated_reminders'] : true,
            'notify_days_before_due' => (int) ($validated['notify_days_before_due'] ?? 3),
            'loading_sync_enabled' => array_key_exists('loading_sync_enabled', $validated) ? (bool) $validated['loading_sync_enabled'] : true,
            'approval_workflow' => $approvalWorkflow,
            'assigned_reviewer_ids' => $assignedReviewerIds,
            'published_at' => $isDraft ? null : now()->toDateTimeString(),
        ];

        unset(
            $validated['template_file'],
            $validated['classification'],
            $validated['employment_classifications'],
            $validated['exclude_study_leave'],
            $validated['allow_late_submissions'],
            $validated['allow_revisions'],
            $validated['allow_bulk_submissions'],
            $validated['automated_reminders'],
            $validated['notify_days_before_due'],
            $validated['loading_sync_enabled'],
            $validated['approval_workflow'],
            $validated['assigned_reviewer_ids'],
            $validated['publish_action']
        );

        if (empty($validated['reviewer_id']) && ! empty($assignedReviewerIds)) {
            $validated['reviewer_id'] = $assignedReviewerIds[0];
        }

        $validated['program_id'] = $programId;
        $validated['applicable_programs'] = ! empty($applicablePrograms) ? $applicablePrograms : null;
        $validated['college_id'] = $targetCollegeId;
        $validated['academic_period_id'] = $academicPeriodId;
        $validated['submission_scope'] = $validated['submission_scope'] ?? Requirement::SCOPE_PER_FACULTY;
        $validated['max_file_size_mb'] = (int) ($validated['max_file_size_mb'] ?? 25);
        $validated['requires_approval'] = $requiresApproval;
        $validated['late_policy'] = $allowLate ? 'allowed_with_flag' : 'blocked';
        $validated['allow_multiple_files'] = $policyConfig['allow_bulk_submissions'];
        $validated['policy_config'] = $policyConfig;
        $validated['required_attachments'] = ! empty($validated['required_attachments'])
            ? array_values(array_filter(array_map('trim', $validated['required_attachments'])))
            : null;
        $validated['target_faculty_ids'] = ! empty($validated['target_faculty_ids'])
            ? array_values(array_unique(array_map('intval', $validated['target_faculty_ids'])))
            : null;
        $validated['target_course_ids'] = ! empty($validated['target_course_ids'])
            ? array_values(array_unique(array_map('intval', $validated['target_course_ids'])))
            : null;
        $validated['template_file_path'] = $templatePath;
        $validated['template_file_name'] = $templateName;
        $validated['qms_revision_number'] = $qmsRevision;
        $validated['reviewer_id'] = $validated['reviewer_id'] ?? (Auth::id() ?: 1);
        $validated['approver_id'] = $validated['approver_id'] ?? $validated['reviewer_id'];
        $validated['status'] = $isDraft ? 'Draft' : ($validated['status'] ?? 'Open');
        $validated['category'] = $validated['category'] ?? 'Teaching and Learning Requirements';
        $validated['health_indicator'] = $isDraft ? 'Draft' : 'On Track';

        $requirement = Requirement::create($validated);
        $obligationService->syncPolicy($requirement);

        if ($isDraft) {
            return redirect()->back()->with(
                'success',
                "Requirement \"{$requirement->title}\" saved as Draft. No submission obligations or faculty notifications were generated yet."
            );
        }

        $stats = $obligationService->syncObligationsForRequirement($requirement, true);

        ComplianceService::flushSyncCache();
        TvDisplayController::bustCache();

        $scopeLabel = $requirement->scopeLabel();

        return redirect()->back()->with(
            'success',
            "Requirement published ({$scopeLabel}) — {$stats['created']} independent submission obligations generated and eligible faculty notified."
        );
    }

    public function update(Request $request, Requirement $requirement, RequirementObligationService $obligationService): RedirectResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'category' => 'nullable|string|max:255',
            'document_type' => 'required|string|max:255',
            'academic_period_id' => 'nullable|integer|exists:academic_periods,id',
            'academic_year' => 'required|string|max:255',
            'semester' => 'required|string|max:255',
            'exam_period' => 'nullable|string|max:80',
            'submission_scope' => 'nullable|string|in:per_faculty,per_course,per_section,course_shared,program,custom',
            'classification' => 'nullable|string|in:mandatory,optional',
            'due_date' => 'required|date',
            'open_date' => 'nullable|date',
            'grace_period_days' => 'nullable|integer|min:0',
            'required_file_types' => 'nullable|string|max:255',
            'max_file_size_mb' => 'nullable|integer|min:1|max:200',
            'allow_multiple_files' => 'nullable|boolean',
            'allow_late_submissions' => 'nullable|boolean',
            'allow_revisions' => 'nullable|boolean',
            'allow_bulk_submissions' => 'nullable|boolean',
            'automated_reminders' => 'nullable|boolean',
            'notify_days_before_due' => 'nullable|integer|min:0|max:30',
            'loading_sync_enabled' => 'nullable|boolean',
            'requires_approval' => 'nullable|boolean',
            'approval_workflow' => 'nullable|string|in:none,single_program_head,single_dean,sequential_ph_then_dean,custom',
            'employment_classifications' => 'nullable|array',
            'employment_classifications.*' => 'string|max:60',
            'exclude_study_leave' => 'nullable|boolean',
            'required_attachments' => 'nullable|array',
            'required_attachments.*' => 'string|max:120',
            'submission_instructions' => 'nullable|string',
            'template_file' => 'nullable|file|max:25600',
            'qms_document_id' => 'nullable|integer|exists:qms_documents,id',
            'qms_revision_number' => 'nullable|string|max:50',
            'reviewer_id' => 'nullable|integer|exists:users,id',
            'approver_id' => 'nullable|integer|exists:users,id',
            'assigned_reviewer_ids' => 'nullable|array',
            'assigned_reviewer_ids.*' => 'integer|exists:users,id',
            'naming_convention' => 'nullable|string|max:255',
            'status' => 'nullable|string|max:255',
            'program_id' => 'nullable',
            'applicable_programs' => 'nullable|array',
            'applicable_programs.*' => 'integer',
            'target_faculty_ids' => 'nullable|array',
            'target_faculty_ids.*' => 'integer|exists:faculties,id',
            'target_course_ids' => 'nullable|array',
            'target_course_ids.*' => 'integer|exists:courses,id',
        ]);

        $user = $request->user();
        $isInstitutionSuperAdmin = $user?->isInstitutionSuperAdmin() ?? false;
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $targetCollegeId = $requirement->college_id;
        if (! $targetCollegeId) {
            if ($activeScopeType === 'college' && $activeScopeId) {
                $targetCollegeId = $activeScopeId;
            } elseif (! $isInstitutionSuperAdmin) {
                $targetCollegeId = $user?->resolveActiveCollege()?->id;
            }
        }

        $applicablePrograms = [];
        if (! empty($validated['applicable_programs'])) {
            $applicablePrograms = array_values(array_filter(array_map('intval', $validated['applicable_programs'])));
        }

        $programId = null;
        if (! empty($applicablePrograms)) {
            $programId = count($applicablePrograms) === 1 ? $applicablePrograms[0] : null;
        } elseif (isset($validated['program_id']) && $validated['program_id'] !== 'all' && ! empty($validated['program_id'])) {
            $programId = (int) $validated['program_id'];
            $applicablePrograms = [$programId];
        }

        if ($targetCollegeId && ! empty($applicablePrograms)) {
            $validProgramIds = Program::where('college_id', $targetCollegeId)->pluck('id')->toArray();
            $applicablePrograms = array_values(array_intersect($applicablePrograms, $validProgramIds));
            if (empty($applicablePrograms) && $programId && ! in_array($programId, $validProgramIds)) {
                $programId = null;
            }
        }

        if ($request->hasFile('template_file')) {
            $templateFile = $request->file('template_file');
            $validated['template_file_path'] = $templateFile->store('requirement-templates', 'public');
            $validated['template_file_name'] = $templateFile->getClientOriginalName();
        }
        unset($validated['template_file']);

        if (! empty($validated['qms_document_id']) && empty($validated['qms_revision_number'])) {
            $qmsDoc = QmsDocument::with('currentRevision')->find($validated['qms_document_id']);
            $validated['qms_revision_number'] = $qmsDoc?->currentRevision?->revision_number;
        }

        $validated['program_id'] = $programId;
        $validated['applicable_programs'] = ! empty($applicablePrograms) ? $applicablePrograms : null;
        if (array_key_exists('target_faculty_ids', $validated)) {
            $validated['target_faculty_ids'] = ! empty($validated['target_faculty_ids'])
                ? array_values(array_unique(array_map('intval', $validated['target_faculty_ids'])))
                : null;
        }
        if (array_key_exists('target_course_ids', $validated)) {
            $validated['target_course_ids'] = ! empty($validated['target_course_ids'])
                ? array_values(array_unique(array_map('intval', $validated['target_course_ids'])))
                : null;
        }
        if (array_key_exists('required_attachments', $validated)) {
            $validated['required_attachments'] = ! empty($validated['required_attachments'])
                ? array_values(array_filter(array_map('trim', $validated['required_attachments'])))
                : null;
        }
        $existingCfg = is_array($requirement->policy_config) ? $requirement->policy_config : [];
        $policyConfig = array_merge($existingCfg, [
            'classification' => $validated['classification'] ?? ($existingCfg['classification'] ?? 'mandatory'),
            'employment_classifications' => array_key_exists('employment_classifications', $validated)
                ? array_values(array_filter(array_map('trim', $validated['employment_classifications'] ?? [])))
                : ($existingCfg['employment_classifications'] ?? []),
            'exclude_study_leave' => array_key_exists('exclude_study_leave', $validated)
                ? (bool) $validated['exclude_study_leave']
                : (bool) ($existingCfg['exclude_study_leave'] ?? true),
            'allow_late_submissions' => array_key_exists('allow_late_submissions', $validated)
                ? (bool) $validated['allow_late_submissions']
                : (bool) ($existingCfg['allow_late_submissions'] ?? true),
            'allow_revisions' => array_key_exists('allow_revisions', $validated)
                ? (bool) $validated['allow_revisions']
                : (bool) ($existingCfg['allow_revisions'] ?? true),
            'allow_bulk_submissions' => array_key_exists('allow_bulk_submissions', $validated)
                ? (bool) $validated['allow_bulk_submissions']
                : (bool) ($existingCfg['allow_bulk_submissions'] ?? true),
            'automated_reminders' => array_key_exists('automated_reminders', $validated)
                ? (bool) $validated['automated_reminders']
                : (bool) ($existingCfg['automated_reminders'] ?? true),
            'notify_days_before_due' => array_key_exists('notify_days_before_due', $validated)
                ? (int) $validated['notify_days_before_due']
                : (int) ($existingCfg['notify_days_before_due'] ?? 3),
            'loading_sync_enabled' => array_key_exists('loading_sync_enabled', $validated)
                ? (bool) $validated['loading_sync_enabled']
                : (bool) ($existingCfg['loading_sync_enabled'] ?? true),
            'approval_workflow' => $validated['approval_workflow'] ?? ($existingCfg['approval_workflow'] ?? (($validated['requires_approval'] ?? $requirement->requires_approval) ? 'single_program_head' : 'none')),
            'assigned_reviewer_ids' => array_key_exists('assigned_reviewer_ids', $validated)
                ? array_values(array_unique(array_map('intval', $validated['assigned_reviewer_ids'] ?? [])))
                : ($existingCfg['assigned_reviewer_ids'] ?? []),
        ]);

        if (empty($validated['reviewer_id']) && ! empty($policyConfig['assigned_reviewer_ids'])) {
            $validated['reviewer_id'] = $policyConfig['assigned_reviewer_ids'][0];
        }

        unset(
            $validated['classification'],
            $validated['employment_classifications'],
            $validated['exclude_study_leave'],
            $validated['allow_late_submissions'],
            $validated['allow_revisions'],
            $validated['allow_bulk_submissions'],
            $validated['automated_reminders'],
            $validated['notify_days_before_due'],
            $validated['loading_sync_enabled'],
            $validated['approval_workflow'],
            $validated['assigned_reviewer_ids']
        );

        $validated['policy_config'] = $policyConfig;
        if ($targetCollegeId && ! $requirement->college_id) {
            $validated['college_id'] = $targetCollegeId;
        }

        $requirement->update($validated);

        $obligationService->syncPolicy($requirement);
        if (strtolower((string) $requirement->status) !== 'draft') {
            $obligationService->syncObligationsForRequirement($requirement, false);
        }

        ComplianceService::flushSyncCache();
        TvDisplayController::bustCache();

        return redirect()->back()->with('success', 'Requirement Folder configuration updated and obligations synchronized.');
    }

    /**
     * Reconcile this requirement's submission obligations on-demand against finalized/published faculty loading.
     */
    public function syncLoading(Requirement $requirement, RequirementObligationService $obligationService): RedirectResponse
    {
        $stats = $obligationService->syncObligationsForRequirement($requirement, true);
        ComplianceService::flushSyncCache();
        TvDisplayController::bustCache();

        $updatedCount = (int) ($stats['updated_sections'] ?? 0) + (int) ($stats['reactivated'] ?? 0);
        $flaggedCount = (int) ($stats['flagged_removed'] ?? 0) + (int) ($stats['flagged_reassigned'] ?? 0);

        return redirect()->back()->with(
            'success',
            "Synchronized with Faculty Loading: {$stats['created']} new obligations added, {$updatedCount} updated, {$flaggedCount} flagged for administrative review."
        );
    }

    /**
     * Resolve a flagged obligation whose underlying course offering was removed or reassigned in faculty loading.
     */
    public function resolveReconciliation(Request $request, Requirement $requirement, Submission $submission): RedirectResponse
    {
        $validated = $request->validate([
            'resolution' => ['required', 'string', 'in:keep,exempt,archive'],
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $actor = $request->user();
        $reason = trim((string) ($validated['reason'] ?? ''));

        if ($validated['resolution'] === 'keep') {
            $submission->update([
                'reconciliation_status' => Submission::RECON_ACTIVE,
                'reconciliation_note' => $reason !== '' ? $reason : 'Retained by administrator after loading change.',
            ]);
            $title = 'Reconciliation Resolved (Retained)';
        } elseif ($validated['resolution'] === 'exempt') {
            app(RequirementObligationService::class)->grantExemption(
                $submission,
                $actor,
                $reason !== '' ? $reason : 'Exempted following faculty loading change.'
            );
            $submission->update([
                'reconciliation_status' => Submission::RECON_ACTIVE,
                'reconciliation_note' => 'Resolved via exemption.',
            ]);
            $title = 'Reconciliation Resolved (Exempted)';
        } else {
            // Archive without deleting historical submission data
            $submission->update([
                'reconciliation_status' => Submission::RECON_ARCHIVED,
                'reconciliation_note' => $reason !== '' ? $reason : 'Archived after course removal/reassignment (history preserved).',
            ]);
            $title = 'Reconciliation Resolved (Archived)';
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor?->name ?? 'College Admin',
            'actor_role' => 'College Admin',
            'action' => 'reconciliation_resolved',
            'title' => $title,
            'description' => $reason !== '' ? $reason : "Resolution action: {$validated['resolution']}",
            'metadata' => ['resolution' => $validated['resolution']],
        ]);

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "{$title} for {$submission->course_code}.");
    }

    /**
     * Download the controlled requirement template attached to this requirement.
     */
    public function downloadTemplate(Requirement $requirement): StreamedResponse|BinaryFileResponse|RedirectResponse
    {
        if (! $requirement->template_file_path || ! Storage::disk('public')->exists($requirement->template_file_path)) {
            return redirect()->back()->with('error', 'No downloadable template file is attached to this requirement.');
        }

        $fileName = $requirement->template_file_name ?: basename($requirement->template_file_path);

        return Storage::disk('public')->download($requirement->template_file_path, $fileName);
    }

    public function extendDeadline(Request $request, Requirement $requirement): RedirectResponse
    {
        $validated = $request->validate([
            'new_due_date' => 'required|date',
            'reason' => 'nullable|string',
        ]);

        $requirement->update([
            'due_date' => $validated['new_due_date'],
        ]);

        return redirect()->back()->with('success', "Deadline extended to {$validated['new_due_date']}.");
    }

    public function sendReminder(Request $request, Requirement $requirement, RequirementObligationService $obligationService): RedirectResponse
    {
        $pendingByFaculty = Submission::with('faculty.user')
            ->where('requirement_id', $requirement->id)
            ->activeObligations()
            ->get()
            ->reject(fn (Submission $s): bool => $s->isExempted() || $s->isComplied())
            ->groupBy('faculty_id');

        $sentCount = 0;
        foreach ($pendingByFaculty as $obligations) {
            $faculty = $obligations->first()?->faculty;
            if (! $faculty) {
                continue;
            }
            $count = $obligations->count();
            $courses = $obligations->pluck('course_code')->filter()->unique()->implode(', ');
            $dueLabel = $requirement->due_date ? Carbon::parse($requirement->due_date)->format('M d, Y') : 'TBD';
            $message = $courses !== ''
                ? "Reminder: You have {$count} pending obligation(s) for {$requirement->title} ({$courses}) due on {$dueLabel}."
                : "Reminder: {$requirement->title} is due on {$dueLabel}. Please submit your requirement.";

            $obligationService->notifyFaculty(
                faculty: $faculty,
                eventType: 'reminder',
                title: "Deadline Reminder: {$requirement->title}",
                message: $message,
                requirementId: $requirement->id,
                meta: ['pending_count' => $count]
            );
            $sentCount++;
        }

        return redirect()->back()->with('success', "Consolidated compliance reminders sent to {$sentCount} faculty member(s).");
    }

    public function closeRequirement(Requirement $requirement): RedirectResponse
    {
        $requirement->update([
            'status' => 'Closed',
        ]);

        return redirect()->back()->with('success', 'Requirement Folder has been closed for new submissions.');
    }

    public function bulkAction(Request $request, Requirement $requirement, RequirementObligationService $obligationService): RedirectResponse
    {
        $action = $request->input('action');
        $submissionIds = $request->input('submission_ids', []);

        if (empty($submissionIds)) {
            return redirect()->back()->with('error', 'No submission records selected.');
        }

        $submissions = Submission::with(['faculty.user', 'requirement'])
            ->where('requirement_id', $requirement->id)
            ->whereIn('id', $submissionIds)
            ->get();

        $actor = $request->user();
        $dueDate = $requirement->due_date ? Carbon::parse($requirement->due_date) : null;

        if ($action === 'mark_not_required') {
            $reason = (string) $request->input('reason', 'Authorized exemption by College Admin');
            foreach ($submissions as $sub) {
                $obligationService->grantExemption($sub, $actor, $reason);
            }
        } elseif ($action === 'verify') {
            $now = Carbon::now();
            $overrideSubmittedAt = $request->filled('submitted_at') ? Carbon::parse((string) $request->input('submitted_at')) : null;
            $overrideDeliveryMode = trim((string) $request->input('delivery_mode', '')) ?: null;
            $overrideRemarks = trim((string) $request->input('remarks', '')) ?: 'Approved and verified.';

            foreach ($submissions as $subToVerify) {
                $submittedAt = $overrideSubmittedAt ?? $subToVerify->effectiveSubmittedAt() ?? $now;
                $effDue = $subToVerify->effectiveDueDate() ?? $dueDate;
                $isLate = $effDue !== null && $submittedAt->greaterThan($effDue);

                $subToVerify->update([
                    'submitted_at' => $submittedAt,
                    'original_submitted_at' => $subToVerify->original_submitted_at ?? $submittedAt,
                    'approved_at' => $now,
                    'status' => 'approved',
                    'workflow_status' => Submission::WORKFLOW_APPROVED,
                    'submission_state' => $isLate ? 'submitted_late' : 'submitted_on_time',
                    'is_late' => $isLate,
                    'is_overdue' => false,
                    'reviewer_status' => 'Verified',
                    'reviewer_id' => $actor?->id,
                    'remarks' => $overrideRemarks,
                    'delivery_mode' => $overrideDeliveryMode ?: ($subToVerify->delivery_mode ?: 'Electronic'),
                ]);

                if ($actor) {
                    $obligationService->recordReview($subToVerify, $actor, 'approved', $overrideRemarks);
                }
            }
        } elseif ($action === 'return_for_revision') {
            $remarks = trim((string) $request->input('remarks', '')) ?: 'Returned for revision via bulk review.';
            foreach ($submissions as $subToReturn) {
                $subToReturn->update([
                    'reviewer_status' => 'For Revision',
                    'workflow_status' => Submission::WORKFLOW_RETURNED,
                    'submission_state' => 'returned_for_revision',
                    'status' => 'revision_requested',
                    'remarks' => $remarks,
                    'reviewer_comments' => $remarks,
                    'reviewer_id' => $actor?->id,
                ]);

                if ($actor) {
                    $obligationService->recordReview($subToReturn, $actor, 'returned', $remarks);
                }
            }
        } elseif ($action === 'remove') {
            Submission::where('requirement_id', $requirement->id)
                ->whereIn('id', $submissionIds)
                ->delete();
        } elseif ($action === 'send_reminder') {
            $byFaculty = $submissions->groupBy('faculty_id');
            foreach ($byFaculty as $obligations) {
                $faculty = $obligations->first()?->faculty;
                if (! $faculty) {
                    continue;
                }
                $courses = $obligations->pluck('course_code')->filter()->unique()->implode(', ');
                $obligationService->notifyFaculty(
                    faculty: $faculty,
                    eventType: 'reminder',
                    title: "Compliance Reminder: {$requirement->title}",
                    message: $courses !== ''
                        ? "Please submit your pending requirement(s) for {$requirement->title}: {$courses}."
                        : "Please submit your pending requirement for {$requirement->title}.",
                    requirementId: $requirement->id,
                    meta: ['count' => $obligations->count()]
                );
            }
        }

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', 'Bulk action completed successfully.');
    }

    public function verifySubmission(
        Request $request,
        Requirement $requirement,
        Submission $submission,
        RequirementObligationService $obligationService
    ): RedirectResponse {
        $validated = $request->validate([
            'submitted_at' => ['nullable', 'date'],
            'delivery_mode' => ['nullable', 'string', 'in:Electronic,Physical,Physical & Electronic,Digital Upload'],
            'remarks' => ['nullable', 'string', 'max:1000'],
        ]);

        $actor = $request->user();
        $now = Carbon::now();

        $submittedAt = ! empty($validated['submitted_at'])
            ? Carbon::parse($validated['submitted_at'])
            : ($submission->effectiveSubmittedAt() ?? $now);

        $effDue = $submission->effectiveDueDate() ?? ($requirement->due_date ? Carbon::parse($requirement->due_date) : null);
        $isLate = $effDue !== null && $submittedAt->greaterThan($effDue);
        $computedState = $isLate ? 'submitted_late' : 'submitted_on_time';

        $daysLate = $isLate
            ? max(1, (int) abs($effDue->copy()->startOfDay()->diffInDays($submittedAt->copy()->startOfDay(), false)))
            : 0;
        $daysEarly = ($effDue && ! $isLate)
            ? (int) abs($submittedAt->copy()->startOfDay()->diffInDays($effDue->copy()->startOfDay(), false))
            : 0;

        $deliveryMode = $validated['delivery_mode'] ?? $submission->delivery_mode ?? 'Electronic';
        if ($deliveryMode === 'Digital Upload') {
            $deliveryMode = 'Electronic';
        }

        $remarks = trim((string) ($validated['remarks'] ?? ''));
        if ($remarks === '') {
            $remarks = 'Approved and verified.';
        }

        $submission->update([
            'submitted_at' => $submittedAt,
            'original_submitted_at' => $submission->original_submitted_at ?? $submittedAt,
            'approved_at' => $now,
            'delivery_mode' => $deliveryMode,
            'status' => 'approved',
            'workflow_status' => Submission::WORKFLOW_APPROVED,
            'submission_state' => $computedState,
            'is_late' => $isLate,
            'is_overdue' => false,
            'days_late' => $daysLate,
            'days_early' => $daysEarly,
            'days_overdue' => 0,
            'reviewer_status' => 'Verified',
            'reviewer_id' => $actor?->id,
            'remarks' => $remarks,
        ]);

        if ($actor) {
            $obligationService->recordReview($submission, $actor, 'approved', $remarks);
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor?->name ?? 'Reviewer',
            'actor_role' => 'Reviewer',
            'action' => 'verified',
            'title' => 'Verified & Approved',
            'description' => "{$remarks} (Mode: {$deliveryMode} · Submitted: {$submittedAt->format('M d, Y h:i A')})",
            'metadata' => [
                'status' => 'Verified',
                'delivery_mode' => $deliveryMode,
                'submitted_at' => $submittedAt->toDateTimeString(),
                'reviewed_at' => $now->toDateTimeString(),
            ],
        ]);

        $submission->loadMissing('faculty.user');
        if ($submission->faculty) {
            $courseLabel = $submission->course_code ? " ({$submission->course_code})" : '';
            $obligationService->notifyFaculty(
                faculty: $submission->faculty,
                eventType: 'submission_approved',
                title: "Submission Approved: {$requirement->title}{$courseLabel}",
                message: "Your submission for {$requirement->title}{$courseLabel} has been approved. Remarks: {$remarks}",
                requirementId: $requirement->id,
                meta: ['submission_id' => $submission->id]
            );
        }

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "Submission for {$submission->faculty?->first_name} {$submission->faculty?->last_name} marked as Approved ({$deliveryMode}).");
    }

    public function returnSubmission(
        Request $request,
        Requirement $requirement,
        Submission $submission,
        RequirementObligationService $obligationService
    ): RedirectResponse {
        $validated = $request->validate([
            'remarks' => 'required|string',
            'requested_corrections' => 'nullable|string',
            'revised_due_date' => 'nullable|date',
            'notify_faculty' => 'nullable|boolean',
        ]);

        $actor = $request->user();
        $revisedDue = ! empty($validated['revised_due_date']) ? Carbon::parse($validated['revised_due_date']) : null;

        // Preserve original submitted_at and timeliness indicators; update independent workflow status
        $submission->update([
            'reviewer_status' => 'For Revision',
            'workflow_status' => Submission::WORKFLOW_RETURNED,
            'submission_state' => 'returned_for_revision',
            'status' => 'revision_requested',
            'remarks' => $validated['remarks'],
            'reviewer_comments' => $validated['requested_corrections'] ?? $validated['remarks'],
            'reviewer_id' => $actor?->id,
            'revised_due_date' => $revisedDue ?? $submission->revised_due_date,
            'is_extended' => $revisedDue !== null ? true : (bool) $submission->is_extended,
        ]);

        if ($actor) {
            $obligationService->recordReview(
                $submission,
                $actor,
                'returned_for_revision',
                $validated['remarks'],
                $validated['requested_corrections'] ?? null
            );
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor?->name ?? 'Reviewer',
            'actor_role' => 'Reviewer',
            'action' => 'returned_for_revision',
            'title' => 'Returned for Revision',
            'description' => $validated['remarks'],
            'metadata' => [
                'corrections' => $validated['requested_corrections'] ?? null,
                'revised_deadline' => $validated['revised_due_date'] ?? null,
                'notified' => $validated['notify_faculty'] ?? true,
            ],
        ]);

        $submission->loadMissing('faculty.user');
        if ($submission->faculty && ($validated['notify_faculty'] ?? true)) {
            $courseLabel = $submission->course_code ? " ({$submission->course_code})" : '';
            $obligationService->notifyFaculty(
                faculty: $submission->faculty,
                eventType: 'submission_returned',
                title: "Returned for Revision: {$requirement->title}{$courseLabel}",
                message: "Your submission for {$requirement->title}{$courseLabel} was returned for revision: {$validated['remarks']}",
                requirementId: $requirement->id,
                meta: ['submission_id' => $submission->id]
            );
        }

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "Submission returned for revision to {$submission->faculty?->first_name} {$submission->faculty?->last_name}.");
    }

    public function addRemark(Request $request, Requirement $requirement, Submission $submission): RedirectResponse
    {
        $validated = $request->validate([
            'remarks' => 'required|string',
        ]);

        $user = Auth::user();
        $submission->update([
            'remarks' => $validated['remarks'],
            'reviewer_id' => Auth::id(),
        ]);

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => Auth::id(),
            'actor_name' => $user ? $user->name : 'Reviewer',
            'actor_role' => 'Reviewer',
            'action' => 'remark_added',
            'title' => 'Review Remarks Added',
            'description' => $validated['remarks'],
        ]);

        return redirect()->back()->with('success', 'Review remarks recorded.');
    }

    public function extendSubmissionDeadline(
        Request $request,
        Requirement $requirement,
        Submission $submission,
        RequirementObligationService $obligationService
    ): RedirectResponse {
        $validated = $request->validate([
            'revised_due_date' => 'required|date',
            'reason' => 'nullable|string',
        ]);

        $actor = $request->user();
        $extendedDue = Carbon::parse($validated['revised_due_date']);

        if ($actor) {
            $obligationService->grantExtension(
                $submission,
                $actor,
                $extendedDue,
                $validated['reason'] ?? null
            );
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor?->name ?? 'College Admin',
            'actor_role' => 'College Admin',
            'action' => 'deadline_extended',
            'title' => 'Deadline Extended',
            'description' => "Deadline extended to {$extendedDue->format('M d, Y')}. Reason: ".($validated['reason'] ?? 'Authorized by College Admin.'),
        ]);

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', 'Individual deadline extended successfully.');
    }

    public function sendSubmissionReminder(
        Request $request,
        Requirement $requirement,
        Submission $submission,
        RequirementObligationService $obligationService
    ): RedirectResponse {
        $user = Auth::user();
        $submission->loadMissing('faculty.user');

        if ($submission->faculty) {
            $courseLabel = $submission->course_code ? " ({$submission->course_code})" : '';
            $obligationService->notifyFaculty(
                faculty: $submission->faculty,
                eventType: 'reminder',
                title: "Compliance Reminder: {$requirement->title}{$courseLabel}",
                message: "Please submit your requirement for {$requirement->title}{$courseLabel}.",
                requirementId: $requirement->id,
                meta: ['submission_id' => $submission->id]
            );
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => Auth::id(),
            'actor_name' => $user ? $user->name : 'College Admin',
            'actor_role' => 'College Admin',
            'action' => 'reminder_sent',
            'title' => 'Reminder Dispatched',
            'description' => 'Automated compliance reminder notification sent to faculty member.',
        ]);

        return redirect()->back()->with('success', "Compliance reminder sent to {$submission->faculty?->first_name} {$submission->faculty?->last_name}.");
    }

    public function markSubmissionNotRequired(
        Request $request,
        Requirement $requirement,
        Submission $submission,
        RequirementObligationService $obligationService
    ): RedirectResponse {
        $reason = (string) $request->input('reason', 'Authorized exemption by College Admin');
        $actor = $request->user();

        if ($actor) {
            $obligationService->grantExemption($submission, $actor, $reason);
        }

        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor?->name ?? 'College Admin',
            'actor_role' => 'College Admin',
            'action' => 'excused',
            'title' => 'Marked Exempted / Not Required',
            'description' => "Exemption granted. Reason: {$reason}",
        ]);

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "Requirement marked as Exempted / Not Required for {$submission->faculty?->first_name} {$submission->faculty?->last_name}.");
    }

    public function removeSubmission(Request $request, Requirement $requirement, Submission $submission): RedirectResponse
    {
        $user = Auth::user();
        $facultyName = trim(($submission->faculty?->first_name ?? '').' '.($submission->faculty?->last_name ?? ''));

        // Reset the submission fields back to pending
        $submission->update([
            'submitted_at' => null,
            'status' => 'pending',
            'submission_state' => 'pending',
            'file_path' => null,
            'files_count' => 0,
            'reviewer_status' => null,
            'reviewer_id' => null,
            'reviewer_comments' => null,
            'remarks' => null,
            'faculty_remarks' => null,
            'excuse_reason' => null,
            'days_late' => 0,
            'days_overdue' => 0,
            'days_early' => 0,
        ]);

        // Clean up attached uploaded files records if present
        $submission->files()->delete();

        // Record in audit log
        SubmissionAuditLog::create([
            'submission_id' => $submission->id,
            'requirement_id' => $requirement->id,
            'user_id' => Auth::id(),
            'actor_name' => $user ? $user->name : 'College Admin',
            'actor_role' => 'College Admin',
            'action' => 'submission_removed',
            'title' => 'Submission Removed',
            'description' => "Uploaded document/submission for {$facultyName} was removed by College Admin and reverted to Pending.",
        ]);

        TvDisplayController::bustCache();

        return redirect()->back()->with('success', "Submission for {$facultyName} has been removed and reverted to Pending.");
    }

    /**
     * Return full, unpaginated submission export data and formal letterhead metadata for PDF/Print generation.
     */
    public function exportData(Request $request, Requirement $requirement): JsonResponse
    {
        $payload = $this->buildExportPayload($request, $requirement);

        return response()->json($payload);
    }

    /**
     * Generate and download a formal, printable Word (.docx) document for a requirement's submissions.
     */
    public function exportDocx(
        Request $request,
        Requirement $requirement,
        RequirementSubmissionDocxService $docxService
    ): HttpResponse {
        $validated = $request->validate([
            'columns' => ['nullable', 'array'],
            'columns.*' => ['string', 'max:80'],
            'custom_columns' => ['nullable', 'array'],
            'custom_columns.*' => ['string', 'max:80'],
            'status' => ['nullable', 'string', 'in:all,submitted,on_time,late,pending,overdue,not_required'],
            'program' => ['nullable', 'string', 'max:50'],
            'sort' => ['nullable', 'string', 'in:name,rank'],
            'search' => ['nullable', 'string', 'max:120'],
            'paper_size' => ['nullable', 'string', 'in:a4,letter,legal'],
            'orientation' => ['nullable', 'string', 'in:portrait,landscape'],
            'include_summary' => ['nullable', 'boolean'],
            'include_signatories' => ['nullable', 'boolean'],
            'document_title' => ['nullable', 'string', 'max:150'],
            'prepared_by' => ['nullable', 'string', 'max:120'],
            'prepared_by_title' => ['nullable', 'string', 'max:120'],
            'noted_by' => ['nullable', 'string', 'max:120'],
            'noted_by_title' => ['nullable', 'string', 'max:120'],
            'approved_by' => ['nullable', 'string', 'max:120'],
            'approved_by_title' => ['nullable', 'string', 'max:120'],
            'cell_overrides' => ['nullable', 'string', 'max:65535'],
        ]);

        $payload = $this->buildExportPayload($request, $requirement);

        $columns = $validated['columns'] ?? ($payload['default_columns'] ?? RequirementSubmissionDocxService::DEFAULT_COLUMNS);
        $customColumns = $validated['custom_columns'] ?? [];

        $cellOverrides = [];
        if (! empty($validated['cell_overrides'])) {
            $decoded = json_decode((string) $validated['cell_overrides'], true);
            if (is_array($decoded)) {
                foreach ($decoded as $k => $v) {
                    if (is_string($k) && (is_string($v) || is_numeric($v))) {
                        $cellOverrides[$k] = (string) $v;
                    }
                }
            }
        }

        $options = [
            'columns' => $columns,
            'custom_columns' => $customColumns,
            'cell_overrides' => $cellOverrides,
            'paper_size' => $validated['paper_size'] ?? 'a4',
            'orientation' => $validated['orientation'] ?? 'portrait',
            'include_summary' => array_key_exists('include_summary', $validated)
                ? (bool) $validated['include_summary']
                : true,
            'include_signatories' => array_key_exists('include_signatories', $validated)
                ? (bool) $validated['include_signatories']
                : true,
            'document_title' => $validated['document_title'] ?? 'FACULTY REQUIREMENT SUBMISSION LOG',
            'prepared_by' => $validated['prepared_by'] ?? $payload['prepared_by'],
            'prepared_by_title' => $validated['prepared_by_title'] ?? 'Prepared by',
            'noted_by' => $validated['noted_by'] ?? ($payload['requirement']['reviewer_name'] ?? 'Program Head / Coordinator'),
            'noted_by_title' => $validated['noted_by_title'] ?? 'Noted by',
            'approved_by' => $validated['approved_by'] ?? ($payload['college']['dean_name'] ?? 'College Dean'),
            'approved_by_title' => $validated['approved_by_title'] ?? 'Approved by',
        ];

        $binary = $docxService->generate($payload, $options);

        $slug = Str::slug((string) $requirement->title) ?: 'requirement-submissions';
        $filename = "{$slug}-submissions-".now()->format('Y-m-d').'.docx';

        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'Content-Length' => (string) strlen($binary),
            'Cache-Control' => 'no-store, no-cache, must-revalidate',
        ]);
    }

    /**
     * Build a consistent, unpaginated dataset + official branding payload shared by PDF and DOCX exports.
     *
     * @return array<string, mixed>
     */
    protected function buildExportPayload(Request $request, Requirement $requirement): array
    {
        ComplianceService::syncPendingSubmissions();

        $requirement->load(['college', 'program.college', 'reviewer']);

        $now = Carbon::now();
        $dueDate = $requirement->due_date ? Carbon::parse($requirement->due_date) : null;

        $allSubmissions = Submission::with([
            'faculty.program',
            'faculty.user',
            'reviewer',
            'files',
        ])
            ->where('requirement_id', $requirement->id)
            ->activeObligations()
            ->get()
            ->sortBy(function (Submission $sub): string {
                $last = strtolower((string) ($sub->faculty?->last_name ?? 'zzz'));
                $first = strtolower((string) ($sub->faculty?->first_name ?? 'zzz'));
                $course = strtolower((string) ($sub->course_code ?? ''));

                return "{$last}|{$first}|{$course}";
            })
            ->values();

        $assignedCount = $allSubmissions->count();
        $onTimeCount = 0;
        $lateCount = 0;
        $pendingCount = 0;
        $overdueCount = 0;

        $statusFilter = (string) $request->input('status', 'all');
        $programFilter = (string) $request->input('program', 'all');
        $sortMode = (string) $request->input('sort', 'name');
        $search = trim((string) $request->input('search', ''));

        // Compute exact On-Time Submission Rank (#1, #2, #3...) ordered by earliest submitted_at timestamp
        $onTimeRankMap = [];
        $rankedSubs = $allSubmissions
            ->filter(function (Submission $sub) use ($dueDate): bool {
                if (! $sub->isComplied()) {
                    return false;
                }
                $submittedAt = $sub->effectiveSubmittedAt();
                if (! $submittedAt) {
                    return false;
                }

                return ! ($dueDate && $submittedAt->greaterThan($dueDate));
            })
            ->sort(function (Submission $a, Submission $b): int {
                $tsA = $a->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
                $tsB = $b->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;

                return ($tsA <=> $tsB) ?: ($a->id <=> $b->id);
            })
            ->values();

        foreach ($rankedSubs as $rankIdx => $rankedSub) {
            $onTimeRankMap[$rankedSub->id] = $rankIdx + 1;
        }

        if ($sortMode === 'rank') {
            $allSubmissions = $allSubmissions->sort(function (Submission $a, Submission $b) use ($onTimeRankMap): int {
                $rankA = $onTimeRankMap[$a->id] ?? null;
                $rankB = $onTimeRankMap[$b->id] ?? null;

                if ($rankA !== null || $rankB !== null) {
                    return ($rankA ?? PHP_INT_MAX) <=> ($rankB ?? PHP_INT_MAX);
                }

                $tsA = $a->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
                $tsB = $b->effectiveSubmittedAt()?->timestamp ?? PHP_INT_MAX;
                if ($tsA !== $tsB) {
                    return $tsA <=> $tsB;
                }

                $nameA = strtolower(($a->faculty?->last_name ?? 'zzz').'|'.($a->faculty?->first_name ?? 'zzz'));
                $nameB = strtolower(($b->faculty?->last_name ?? 'zzz').'|'.($b->faculty?->first_name ?? 'zzz'));

                return strcmp($nameA, $nameB);
            })->values();
        }

        $programsMap = [];
        $rows = [];

        foreach ($allSubmissions as $sub) {
            $hasSubmitted = $sub->isComplied();
            $submittedAt = $sub->effectiveSubmittedAt();
            $state = (string) ($sub->submission_state ?? '');

            $statusKey = 'pending';
            $statusLabel = 'Pending';
            $daysEarlyLate = '—';

            if ($state === 'excused') {
                $statusKey = 'not_required';
                $statusLabel = 'Not Required';
            } elseif ($hasSubmitted) {
                if ($dueDate && $submittedAt && $submittedAt->greaterThan($dueDate)) {
                    $statusKey = 'late';
                    $statusLabel = 'Submitted Late';
                    $dLate = max(1, (int) abs($dueDate->copy()->startOfDay()->diffInDays($submittedAt->copy()->startOfDay(), false)));
                    $unit = $dLate === 1 ? 'day' : 'days';
                    $daysEarlyLate = "{$dLate} {$unit} late";
                    $lateCount++;
                } elseif ($dueDate && $submittedAt) {
                    $statusKey = 'on_time';
                    $statusLabel = 'Submitted On Time';
                    $dEarly = (int) abs($submittedAt->copy()->startOfDay()->diffInDays($dueDate->copy()->startOfDay(), false));
                    $unit = $dEarly === 1 ? 'day' : 'days';
                    $daysEarlyLate = $dEarly > 0 ? "{$dEarly} {$unit} early" : 'On deadline';
                    $onTimeCount++;
                } else {
                    $statusKey = 'on_time';
                    $statusLabel = 'Submitted';
                    $onTimeCount++;
                }
            } else {
                if ($dueDate && $now->greaterThan($dueDate)) {
                    $statusKey = 'overdue';
                    $statusLabel = 'Overdue';
                    $overdueCount++;
                } else {
                    $statusKey = 'pending';
                    $statusLabel = 'Pending';
                    $pendingCount++;
                }
            }

            $progCode = ($sub->faculty && $sub->faculty->program) ? (string) $sub->faculty->program->code : 'General';
            $programsMap[$progCode] = $progCode;

            // Apply optional filters
            if ($statusFilter !== 'all') {
                if ($statusFilter === 'submitted') {
                    if (! in_array($statusKey, ['on_time', 'late'], true)) {
                        continue;
                    }
                } elseif ($statusFilter !== $statusKey) {
                    continue;
                }
            }

            if ($programFilter !== 'all' && $progCode !== $programFilter) {
                continue;
            }

            $facultyName = $sub->faculty
                ? trim("{$sub->faculty->last_name}, {$sub->faculty->first_name}")
                : 'Unknown Faculty';
            if ($facultyName === ',') {
                $facultyName = 'Unknown Faculty';
            }

            if ($search !== '') {
                $q = strtolower($search);
                $altName = $sub->faculty ? strtolower("{$sub->faculty->first_name} {$sub->faculty->last_name}") : '';
                $facEmail = strtolower((string) ($sub->faculty?->email ?? ''));
                if (! str_contains(strtolower($facultyName), $q)
                    && ! str_contains($altName, $q)
                    && ! str_contains($facEmail, $q)
                    && ! str_contains(strtolower($progCode), $q)) {
                    continue;
                }
            }

            $filesCount = ($sub->files && $sub->files->count() > 0)
                ? $sub->files->count()
                : ((int) ($sub->files_count ?? 0) ?: ($hasSubmitted ? 1 : 0));

            $remarkText = trim((string) ($sub->remarks ?: $sub->excuse_reason ?: ''));

            $rows[] = [
                'id' => $sub->id,
                'index' => count($rows) + 1,
                'faculty_id' => $sub->faculty_id,
                'faculty_id_code' => (string) ($sub->faculty?->faculty_id ?? '—'),
                'faculty_name' => $facultyName,
                'faculty_email' => (string) ($sub->faculty?->email ?? ''),
                'program_code' => $progCode,
                'academic_rank' => (string) ($sub->faculty?->academic_rank ?? '—'),
                'course_code' => (string) ($sub->course_code ?? '—'),
                'course_title' => (string) ($sub->course_title ?? '—'),
                'assigned_sections' => ! empty($sub->assigned_sections) ? implode(', ', $sub->assigned_sections) : '—',
                'iso_document_code' => (string) ($sub->iso_document_code ? trim($sub->iso_document_code.' '.($sub->iso_revision_number ?? '')) : '—'),
                'workflow_label' => Submission::WORKFLOW_LABELS[$sub->resolvedWorkflowStatus()] ?? 'Not Submitted',
                'status' => $statusLabel,
                'status_key' => $statusKey,
                'submission_rank' => $onTimeRankMap[$sub->id] ?? null,
                'submitted_ts' => $submittedAt ? $submittedAt->timestamp : null,
                'submission_state' => $state ?: $statusKey,
                'submitted_at' => $submittedAt ? $submittedAt->format('M d, Y h:i A') : '—',
                'delivery_mode' => $sub->delivery_mode ?: ($hasSubmitted ? 'Electronic' : '—'),
                'due_date' => $dueDate ? $dueDate->format('M d, Y') : '—',
                'days_early_late' => $daysEarlyLate,
                'files_count' => $filesCount,
                'reviewer_name' => $sub->reviewer ? (string) $sub->reviewer->name : ($requirement->reviewer ? (string) $requirement->reviewer->name : '—'),
                'reviewer_status' => (string) ($sub->reviewer_status ?: ($hasSubmitted ? 'Verified' : '—')),
                'remarks' => $remarkText !== '' ? $remarkText : '—',
            ];
        }

        $compliantCount = $onTimeCount + $lateCount;
        $complianceRate = $assignedCount > 0 ? (int) round(($compliantCount / $assignedCount) * 100) : 0;

        $brandingService = app(ScopeBrandingService::class);
        $institutionBranding = $brandingService->getInstitutionBranding();

        $user = $request->user();
        $college = $requirement->college
            ?? $requirement->program?->college
            ?? $user?->resolveActiveCollege()
            ?? College::where('code', 'CIDS')->first();

        $collegeBranding = $college ? $brandingService->resolveCollegeBranding($college, $institutionBranding) : null;

        $institutionAddress = (string) InstitutionSetting::getVal(
            'institution_address',
            $college?->address ?: 'Brgy. Matti, Digos City, Davao del Sur'
        );

        sort($programsMap);

        $instLogoUrl = (string) ($institutionBranding['logo_url'] ?? '');
        if ($instLogoUrl === '' || $instLogoUrl === '/Ascend.png') {
            $instLogoUrl = '/DSSC.jpg';
        }

        $collegeLogoUrl = (string) ($college?->logo_url ?: ($collegeBranding['logo_url'] ?? ''));
        if ($collegeLogoUrl === '' || $collegeLogoUrl === '/Ascend.png') {
            $collegeLogoUrl = '/CIDS_Logo.png';
        }

        return [
            'institution' => [
                'name' => (string) ($institutionBranding['scope_name'] ?? 'Davao Del Sur State College'),
                'short_name' => (string) ($institutionBranding['short_name'] ?? 'DSSC'),
                'address' => $institutionAddress,
                'logo_url' => $instLogoUrl,
                'report_footer' => (string) ($institutionBranding['report_footer'] ?? 'Generated via ASCEND Academic & Governance Platform'),
            ],
            'college' => [
                'name' => (string) ($college?->name ?? 'College of Information and Digital Sciences'),
                'code' => (string) ($college?->code ?? 'CIDS'),
                'dean_name' => (string) ($college?->dean_name ?: 'College Dean'),
                'logo_url' => $collegeLogoUrl,
            ],
            'requirement' => [
                'id' => $requirement->id,
                'title' => (string) $requirement->title,
                'description' => (string) ($requirement->description ?? ''),
                'category' => (string) ($requirement->category ?: 'Academic Requirement'),
                'document_type' => (string) ($requirement->document_type ?: 'General'),
                'academic_year' => (string) ($requirement->academic_year ?: 'AY 2026-2027'),
                'semester' => (string) ($requirement->semester ?: '1st Semester'),
                'due_date' => $dueDate ? $dueDate->format('F d, Y') : 'No Deadline Set',
                'status' => (string) ($requirement->status ?: 'open'),
                'reviewer_name' => (string) ($requirement->reviewer?->name ?: 'Program Head / Coordinator'),
            ],
            'kpis' => [
                'assigned' => $assignedCount,
                'on_time' => $onTimeCount,
                'late' => $lateCount,
                'pending' => $pendingCount,
                'overdue' => $overdueCount,
                'compliant' => $compliantCount,
                'compliance_rate' => $complianceRate,
            ],
            'programs' => array_values($programsMap),
            'prepared_by' => (string) ($user?->name ?: 'College Administrator'),
            'generated_at' => now()->format('F d, Y h:i A'),
            'default_columns' => match ($requirement->submission_scope) {
                Requirement::SCOPE_PER_COURSE => ['faculty_name', 'course_code', 'submitted_at', 'remarks'],
                Requirement::SCOPE_PER_SECTION => ['faculty_name', 'course_code', 'assigned_sections', 'submitted_at', 'remarks'],
                default => RequirementSubmissionDocxService::DEFAULT_COLUMNS,
            },
            'column_catalog' => collect(RequirementSubmissionDocxService::COLUMN_CATALOG)
                ->map(fn (array $meta, string $key): array => [
                    'key' => $key,
                    'label' => $meta['label'],
                    'weight' => $meta['weight'],
                    'align' => $meta['align'],
                ])
                ->values()
                ->toArray(),
            'rows' => $rows,
        ];
    }

    public function destroy(Requirement $requirement): RedirectResponse
    {
        $requirement->delete();

        return redirect()->back()->with('success', 'Requirement Folder deleted successfully.');
    }
}
