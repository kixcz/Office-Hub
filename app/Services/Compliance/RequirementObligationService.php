<?php

namespace App\Services\Compliance;

use App\Http\Controllers\TvDisplayController;
use App\Models\AcademicPeriod;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Faculty;
use App\Models\FacultyLoadAssignment;
use App\Models\FacultyLoadingPublication;
use App\Models\FacultyTeachingAssignment;
use App\Models\Requirement;
use App\Models\RequirementSubmissionFile;
use App\Models\RequirementSubmissionPolicy;
use App\Models\Submission;
use App\Models\SubmissionAuditLog;
use App\Models\SubmissionExemption;
use App\Models\SubmissionExtension;
use App\Models\SubmissionReview;
use App\Models\SubmissionVersion;
use App\Models\User;
use App\Notifications\RequirementComplianceNotification;
use Carbon\Carbon;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class RequirementObligationService
{
    /**
     * Create or update the separated Submission Policy record for a Requirement instance.
     *
     * @param  array<string, mixed>  $overrides
     */
    public function syncPolicy(Requirement $requirement, array $overrides = []): RequirementSubmissionPolicy
    {
        $cfg = is_array($requirement->policy_config) ? $requirement->policy_config : [];
        $acceptedFormats = $overrides['accepted_formats']
            ?? array_values(array_filter(array_map('trim', explode(',', (string) ($requirement->required_file_types ?: 'pdf,docx')))));

        $allowLate = array_key_exists('allow_late_submission', $overrides)
            ? (bool) $overrides['allow_late_submission']
            : (array_key_exists('allow_late_submissions', $cfg)
                ? (bool) $cfg['allow_late_submissions']
                : (($requirement->late_policy ?? 'allowed_with_flag') !== 'blocked'));

        return RequirementSubmissionPolicy::updateOrCreate(
            ['requirement_id' => $requirement->id],
            [
                'submission_scope' => $requirement->submission_scope ?: Requirement::SCOPE_PER_FACULTY,
                'requires_approval' => (bool) ($overrides['requires_approval'] ?? $requirement->requires_approval ?? true),
                'allow_late_submission' => $allowLate,
                'allow_multiple_files' => (bool) ($overrides['allow_multiple_files'] ?? $cfg['allow_bulk_submissions'] ?? $requirement->allow_multiple_files ?? false),
                'allow_replace_before_approval' => (bool) ($overrides['allow_replace_before_approval'] ?? $cfg['allow_revisions'] ?? true),
                'max_file_size_mb' => max(1, (int) ($overrides['max_file_size_mb'] ?? $requirement->max_file_size_mb ?? 25)),
                'accepted_formats' => $acceptedFormats,
                'required_attachments' => $overrides['required_attachments'] ?? $requirement->required_attachments ?? [],
                'grace_period_days' => max(0, (int) ($overrides['grace_period_days'] ?? $requirement->grace_period_days ?? 0)),
                'auto_reconcile_loading' => (bool) ($overrides['auto_reconcile_loading'] ?? $cfg['loading_sync_enabled'] ?? true),
                'notify_on_assign' => (bool) ($overrides['notify_on_assign'] ?? true),
                'notify_days_before_due' => (int) ($overrides['notify_days_before_due'] ?? $cfg['notify_days_before_due'] ?? 3),
            ]
        );
    }

    /**
     * Calculate a real-time, database-backed Publication Preview & Scope Simulator payload
     * without mutating any records or sending notifications.
     *
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     */
    public function previewPublication(array $config, ?int $collegeId = null): array
    {
        $scope = (string) ($config['submission_scope'] ?? Requirement::SCOPE_PER_FACULTY);
        if (! array_key_exists($scope, Requirement::SCOPE_LABELS)) {
            $scope = Requirement::SCOPE_PER_FACULTY;
        }

        $academicPeriodId = ! empty($config['academic_period_id']) ? (int) $config['academic_period_id'] : null;
        if (! $academicPeriodId && ! empty($config['academic_year']) && ! empty($config['semester'])) {
            $normAy = preg_replace('/[\s–—-]+/', '', (string) $config['academic_year']);
            $matched = AcademicPeriod::all()->first(function (AcademicPeriod $p) use ($normAy, $config): bool {
                $pAy = preg_replace('/[\s–—-]+/', '', (string) $p->academic_year);

                return $pAy === $normAy && strcasecmp((string) $p->semester, (string) $config['semester']) === 0;
            });
            $academicPeriodId = $matched?->id;
        }
        if (! $academicPeriodId) {
            $academicPeriodId = AcademicPeriod::where('is_current', true)->value('id');
        }

        $applicablePrograms = is_array($config['applicable_programs'] ?? null)
            ? array_values(array_filter(array_map('intval', $config['applicable_programs'])))
            : [];
        $targetFacultyIds = is_array($config['target_faculty_ids'] ?? null)
            ? array_values(array_filter(array_map('intval', $config['target_faculty_ids'])))
            : [];
        $targetCourseIds = is_array($config['target_course_ids'] ?? null)
            ? array_values(array_filter(array_map('intval', $config['target_course_ids'])))
            : [];
        $employmentClassifications = is_array($config['employment_classifications'] ?? null)
            ? array_values(array_filter(array_map('trim', $config['employment_classifications'])))
            : [];

        $virtualRequirement = new Requirement([
            'title' => (string) ($config['title'] ?? 'Untitled Requirement'),
            'academic_period_id' => $academicPeriodId,
            'academic_year' => (string) ($config['academic_year'] ?? ''),
            'semester' => (string) ($config['semester'] ?? ''),
            'submission_scope' => $scope,
            'college_id' => $collegeId,
            'program_id' => count($applicablePrograms) === 1 ? $applicablePrograms[0] : null,
            'applicable_programs' => ! empty($applicablePrograms) ? $applicablePrograms : null,
            'target_faculty_ids' => ! empty($targetFacultyIds) ? $targetFacultyIds : null,
            'target_course_ids' => ! empty($targetCourseIds) ? $targetCourseIds : null,
            'policy_config' => [
                'employment_classifications' => $employmentClassifications,
                'exclude_study_leave' => (bool) ($config['exclude_study_leave'] ?? true),
            ],
        ]);

        $eligibleFaculties = $this->resolveEligibleFaculties($virtualRequirement);
        $eligibleFacultyMap = $eligibleFaculties->keyBy('id');
        $eligibleIds = $eligibleFaculties->pluck('id')->all();

        $loadingRows = ! empty($eligibleIds)
            ? $this->resolveLoadingRows($virtualRequirement, $eligibleIds)
            : [];

        // Check published/locked faculty loading status
        $pubQuery = FacultyLoadingPublication::query()
            ->when($academicPeriodId, fn ($q) => $q->where('academic_period_id', $academicPeriodId))
            ->when($collegeId, fn ($q) => $q->where('college_id', $collegeId))
            ->whereIn('status', ['Published', 'Locked', 'Locked for Scheduling', 'Finalized', 'published', 'locked'])
            ->latest('published_at');

        $publication = $pubQuery->first();
        $hasPublishedLoading = $publication !== null || ! empty($loadingRows);
        $loadingStatus = $publication?->status ?? (! empty($loadingRows) ? 'Active Loading Records' : 'No Published Loading');

        // Build desired obligations for each scope so simulator + preview match exact publish behavior
        $obligationsPerFaculty = $this->buildDesiredObligations($virtualRequirement, Requirement::SCOPE_PER_FACULTY);
        $obligationsPerCourse = $this->buildDesiredObligations($virtualRequirement, Requirement::SCOPE_PER_COURSE);
        $obligationsPerSection = $this->buildDesiredObligations($virtualRequirement, Requirement::SCOPE_PER_SECTION);
        $desiredForSelectedScope = $this->buildDesiredObligations($virtualRequirement, $scope);

        // Duplicate requirement check (same title + academic period + scope in college)
        $titleTrim = trim((string) ($config['title'] ?? ''));
        $existingDuplicate = $titleTrim !== ''
            ? Requirement::query()
                ->whereRaw('LOWER(title) = ?', [strtolower($titleTrim)])
                ->where('submission_scope', $scope)
                ->whereNotIn('status', ['Archived', 'archived'])
                ->when($academicPeriodId, fn ($q) => $q->where('academic_period_id', $academicPeriodId))
                ->when($collegeId, fn ($q) => $q->where('college_id', $collegeId))
                ->first()
            : null;

        // Verify zero duplicate obligation keys inside desired set
        $uniqueKeys = [];
        $duplicateObligationCount = 0;
        foreach ($desiredForSelectedScope as $spec) {
            $k = $spec['faculty_id'].'|'.$spec['obligation_key'];
            if (isset($uniqueKeys[$k])) {
                $duplicateObligationCount++;
            }
            $uniqueKeys[$k] = true;
        }

        $isCourseOrSection = in_array($scope, [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION], true);

        $checks = [
            [
                'key' => 'published_loading',
                'passed' => ! $isCourseOrSection || ($hasPublishedLoading && count($loadingRows) > 0),
                'severity' => (! $isCourseOrSection || ($hasPublishedLoading && count($loadingRows) > 0)) ? 'ok' : 'warning',
                'label' => $hasPublishedLoading && count($loadingRows) > 0
                    ? 'Published loading available'
                    : ($isCourseOrSection ? 'No published faculty loading found for selected period' : 'Faculty loading not required for this scope'),
                'detail' => $publication
                    ? "Source: {$publication->title} ({$publication->status})"
                    : (count($loadingRows) > 0 ? count($loadingRows).' assigned course offering(s) detected' : 'Publish faculty loading first or switch to Per Faculty scope.'),
            ],
            [
                'key' => 'eligible_recipients',
                'passed' => $eligibleFaculties->count() > 0,
                'severity' => $eligibleFaculties->count() > 0 ? 'ok' : 'error',
                'label' => $eligibleFaculties->count() > 0
                    ? 'Eligible recipients identified'
                    : 'No eligible faculty recipients match the selected filters',
                'detail' => $eligibleFaculties->count().' eligible faculty member(s) matched.',
            ],
            [
                'key' => 'no_duplicates',
                'passed' => $duplicateObligationCount === 0 && $existingDuplicate === null,
                'severity' => ($duplicateObligationCount === 0 && $existingDuplicate === null) ? 'ok' : 'warning',
                'label' => $existingDuplicate
                    ? "Similar requirement \"{$existingDuplicate->title}\" already exists for this period"
                    : 'No duplicate obligations detected',
                'detail' => $existingDuplicate
                    ? 'Review existing folder before publishing to avoid duplicate tracking.'
                    : count($desiredForSelectedScope).' unique obligation key(s) verified.',
            ],
        ];

        // Build live Scope Simulator using the eligible faculty member with the richest course load
        $rowsByFaculty = collect($loadingRows)->groupBy('faculty_id');
        $sampleFacultyId = $rowsByFaculty
            ->sortByDesc(fn ($rows) => $rows->pluck('course_code')->unique()->count() * 10 + $rows->count())
            ->keys()
            ->first();

        $simulatorOfferings = [];
        $simulatorFacultyName = 'Sample Faculty Member';
        $simulatorIsLive = false;

        if ($sampleFacultyId && $rowsByFaculty->has($sampleFacultyId)) {
            $fac = $eligibleFacultyMap->get($sampleFacultyId);
            $simulatorFacultyName = $fac ? trim("{$fac->first_name} {$fac->last_name}") : 'Assigned Faculty';
            $simulatorIsLive = true;
            $simulatorOfferings = $rowsByFaculty->get($sampleFacultyId)
                ->map(fn (array $r): array => [
                    'course_code' => $r['course_code'],
                    'course_title' => $r['course_title'],
                    'section' => $r['section_name'] ?: 'General',
                ])
                ->values()
                ->all();
        } else {
            // Illustrative fallback when no offerings exist yet for the chosen period
            $simulatorOfferings = [
                ['course_code' => 'ITEL 601', 'course_title' => 'Artificial Intelligence', 'section' => 'DIT 3A'],
                ['course_code' => 'ITEL 601', 'course_title' => 'Artificial Intelligence', 'section' => 'DIT 3B'],
                ['course_code' => 'ITEL 604', 'course_title' => 'Integrative Programming II', 'section' => 'BSIT 3A'],
                ['course_code' => 'ISEL 601', 'course_title' => 'Data Analytics Programming', 'section' => 'BSIS 3A'],
                ['course_code' => 'CS 612', 'course_title' => 'Computer Programming II', 'section' => 'BSCS 2A'],
            ];
        }

        $shortTitle = trim((string) ($config['document_type'] ?: $config['title'] ?: 'Requirement'));
        $simByCourse = collect($simulatorOfferings)
            ->groupBy(fn (array $o): string => strtoupper($o['course_code']))
            ->map(function ($group) use ($shortTitle): array {
                $first = $group->first();
                $sections = $group->pluck('section')->filter()->unique()->values()->all();

                return [
                    'obligation' => "{$shortTitle} — {$first['course_code']} {$first['course_title']}",
                    'coverage' => implode(', ', $sections),
                ];
            })
            ->values()
            ->all();

        $simBySection = collect($simulatorOfferings)
            ->map(fn (array $o): array => [
                'obligation' => "{$shortTitle} — {$o['course_code']} ({$o['section']})",
                'coverage' => $o['section'],
            ])
            ->values()
            ->all();

        $simPerFaculty = [[
            'obligation' => "{$shortTitle} — {$simulatorFacultyName}",
            'coverage' => 'All assigned courses consolidated (1 submission)',
        ]];

        // Build first 15 real obligations for Step 4 expandable review list
        $sampleObligations = collect($desiredForSelectedScope)
            ->take(15)
            ->map(function (array $spec) use ($eligibleFacultyMap): array {
                $fac = $eligibleFacultyMap->get($spec['faculty_id']);

                return [
                    'faculty_name' => $fac ? trim("{$fac->first_name} {$fac->last_name}") : 'Faculty',
                    'program_code' => $fac?->program?->code ?? 'General',
                    'course_code' => $spec['course_code'],
                    'course_title' => $spec['course_title'],
                    'assigned_sections' => $spec['assigned_sections'] ?? [],
                ];
            })
            ->values()
            ->all();

        return [
            'eligible_faculty_count' => $eligibleFaculties->count(),
            'distinct_course_assignments_count' => count($obligationsPerCourse),
            'section_offerings_count' => count($obligationsPerSection),
            'required_submissions_count' => count($desiredForSelectedScope),
            'scope_counts' => [
                'per_faculty' => count($obligationsPerFaculty),
                'per_course' => count($obligationsPerCourse),
                'per_section' => count($obligationsPerSection),
                'custom' => count($desiredForSelectedScope),
            ],
            'has_published_loading' => $hasPublishedLoading,
            'loading_status' => $loadingStatus,
            'loading_source_label' => $publication
                ? 'Published faculty loading'
                : (count($loadingRows) > 0 ? 'Assigned course offerings' : 'No published loading'),
            'checks' => $checks,
            'sample_obligations' => $sampleObligations,
            'simulator' => [
                'faculty_name' => $simulatorFacultyName,
                'is_live_data' => $simulatorIsLive,
                'offerings' => $simulatorOfferings,
                'distinct_courses_count' => count($simByCourse),
                'sections_count' => count($simBySection),
                'preview_by_scope' => [
                    'per_faculty' => $simPerFaculty,
                    'per_course' => $simByCourse,
                    'per_section' => $simBySection,
                ],
            ],
        ];
    }

    /**
     * Generate and reconcile submission obligations for a Requirement based on its Submission Scope
     * and finalized/assigned Faculty Loading. Never permanently deletes historical submissions.
     *
     * @return array{created: int, reactivated: int, flagged_removed: int, flagged_reassigned: int, updated_sections: int}
     */
    public function syncObligationsForRequirement(Requirement $requirement, bool $notifyNew = false): array
    {
        $requirement->loadMissing(['qmsDocument.currentRevision', 'academicPeriod', 'policy']);

        $scope = $requirement->submission_scope ?: Requirement::SCOPE_PER_FACULTY;
        $desiredObligations = $this->buildDesiredObligations($requirement, $scope);

        $isoCode = $requirement->qmsDocument?->document_code;
        $isoRev = $requirement->qms_revision_number
            ?: ($requirement->qmsDocument?->currentRevision?->revision_number
                ? 'Rev. '.str_pad((string) $requirement->qmsDocument->currentRevision->revision_number, 2, '0', STR_PAD_LEFT)
                : null);
        $isoTemplateVersion = $requirement->qmsDocument?->currentRevision?->version_label
            ?: $isoRev;

        $stats = [
            'created' => 0,
            'reactivated' => 0,
            'flagged_removed' => 0,
            'flagged_reassigned' => 0,
            'updated_sections' => 0,
        ];

        $newlyAssignedByFaculty = [];

        DB::transaction(function () use (
            $requirement,
            $scope,
            $desiredObligations,
            $isoCode,
            $isoRev,
            $isoTemplateVersion,
            &$stats,
            &$newlyAssignedByFaculty
        ): void {
            $existing = Submission::where('requirement_id', $requirement->id)
                ->get()
                ->keyBy(fn (Submission $s): string => $s->faculty_id.'|'.($s->obligation_key ?: 'faculty:'.$s->faculty_id));

            $desiredKeys = [];

            foreach ($desiredObligations as $spec) {
                $compositeKey = $spec['faculty_id'].'|'.$spec['obligation_key'];
                $desiredKeys[$compositeKey] = $spec;

                /** @var Submission|null $record */
                $record = $existing->get($compositeKey);

                if (! $record) {
                    $created = Submission::create([
                        'requirement_id' => $requirement->id,
                        'faculty_id' => $spec['faculty_id'],
                        'obligation_key' => $spec['obligation_key'],
                        'course_id' => $spec['course_id'],
                        'course_offering_id' => $spec['course_offering_id'],
                        'section_id' => $spec['section_id'],
                        'course_code' => $spec['course_code'],
                        'course_title' => $spec['course_title'],
                        'assigned_sections' => $spec['assigned_sections'],
                        'status' => 'pending',
                        'submission_state' => 'pending',
                        'workflow_status' => Submission::WORKFLOW_NOT_SUBMITTED,
                        'reconciliation_status' => 'active',
                        'iso_document_code' => $isoCode,
                        'iso_revision_number' => $isoRev,
                        'iso_template_version' => $isoTemplateVersion,
                    ]);

                    $stats['created']++;
                    $newlyAssignedByFaculty[$spec['faculty_id']][] = $created;
                } else {
                    $updates = [];
                    if ($record->reconciliation_status !== 'active' && $record->reconciliation_status !== 'archived') {
                        $updates['reconciliation_status'] = 'active';
                        $updates['reconciliation_note'] = null;
                        $stats['reactivated']++;
                    }
                    if ($record->assigned_sections !== $spec['assigned_sections']) {
                        $updates['assigned_sections'] = $spec['assigned_sections'];
                        $stats['updated_sections']++;
                    }
                    if ($spec['course_code'] && $record->course_code !== $spec['course_code']) {
                        $updates['course_code'] = $spec['course_code'];
                    }
                    if ($spec['course_title'] && $record->course_title !== $spec['course_title']) {
                        $updates['course_title'] = $spec['course_title'];
                    }
                    if ($isoCode && ! $record->iso_document_code) {
                        $updates['iso_document_code'] = $isoCode;
                        $updates['iso_revision_number'] = $isoRev;
                        $updates['iso_template_version'] = $isoTemplateVersion;
                    }

                    if (! empty($updates)) {
                        $record->update($updates);
                    }
                }
            }

            // Reconcile existing obligations that are no longer in the desired loading set
            if (in_array($scope, [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION], true)) {
                // Build map of course_code/offering currently assigned to OTHER faculty to distinguish reassigned vs removed
                $activeCourseOwners = [];
                foreach ($desiredObligations as $spec) {
                    if ($spec['course_code']) {
                        $activeCourseOwners[strtoupper($spec['course_code'])][$spec['faculty_id']] = true;
                    }
                }

                foreach ($existing as $compositeKey => $record) {
                    if (isset($desiredKeys[$compositeKey])) {
                        continue;
                    }
                    if (in_array($record->reconciliation_status, ['archived', 'flagged_removed', 'flagged_reassigned'], true)) {
                        continue;
                    }
                    // Skip legacy faculty-level rows if scope was switched only when flagging course rows
                    if (! $record->course_code && $record->obligation_key === 'faculty:'.$record->faculty_id) {
                        continue;
                    }

                    $codeKey = strtoupper((string) ($record->course_code ?? ''));
                    $isReassigned = $codeKey !== '' && isset($activeCourseOwners[$codeKey]) && ! isset($activeCourseOwners[$codeKey][$record->faculty_id]);

                    $newStatus = $isReassigned ? 'flagged_reassigned' : 'flagged_removed';
                    $note = $isReassigned
                        ? "Course {$record->course_code} was reassigned in published faculty loading. Historical record preserved for administrative resolution."
                        : "Course {$record->course_code} was removed from faculty loading. Historical record preserved for administrative resolution.";

                    $record->update([
                        'reconciliation_status' => $newStatus,
                        'reconciliation_note' => $note,
                    ]);

                    if ($isReassigned) {
                        $stats['flagged_reassigned']++;
                    } else {
                        $stats['flagged_removed']++;
                    }
                }
            }
        });

        // Send consolidated notifications (1 notification per faculty member) when newly assigned
        if ($notifyNew && ! empty($newlyAssignedByFaculty)) {
            $this->dispatchConsolidatedAssignmentNotifications($requirement, $newlyAssignedByFaculty);
        }

        TvDisplayController::bustCache();

        return $stats;
    }

    /**
     * Reconcile all active course/section-scoped requirements for an academic period whenever loading changes.
     *
     * @return array<int, array{requirement_id: int, stats: array<string, int>}>
     */
    public function reconcileForAcademicPeriod(int $academicPeriodId, ?int $collegeId = null): array
    {
        $period = AcademicPeriod::find($academicPeriodId);
        if (! $period) {
            return [];
        }

        $requirements = Requirement::whereIn('submission_scope', [
            Requirement::SCOPE_PER_COURSE,
            Requirement::SCOPE_PER_SECTION,
        ])
            ->where(function ($q) use ($period): void {
                $q->where('academic_period_id', $period->id)
                    ->orWhere(function ($sub) use ($period): void {
                        $sub->whereNull('academic_period_id')
                            ->where('academic_year', $period->academic_year)
                            ->where('semester', $period->semester);
                    });
            })
            ->when($collegeId, fn ($q) => $q->where('college_id', $collegeId))
            ->whereNotIn('status', ['Archived', 'Closed'])
            ->get();

        $results = [];
        foreach ($requirements as $requirement) {
            $results[] = [
                'requirement_id' => $requirement->id,
                'stats' => $this->syncObligationsForRequirement($requirement, true),
            ];
        }

        return $results;
    }

    /**
     * Resolve the desired obligations list for a Requirement according to its scope and published loading.
     *
     * @return array<int, array{
     *     faculty_id: int,
     *     obligation_key: string,
     *     course_id: int|null,
     *     course_offering_id: int|null,
     *     section_id: int|null,
     *     course_code: string|null,
     *     course_title: string|null,
     *     assigned_sections: array<int, string>|null
     * }>
     */
    public function buildDesiredObligations(Requirement $requirement, string $scope): array
    {
        $eligibleFaculties = $this->resolveEligibleFaculties($requirement);
        $eligibleFacultyIds = $eligibleFaculties->pluck('id')->all();

        if (empty($eligibleFacultyIds)) {
            return [];
        }

        // 1. Per Faculty (default, backward-compatible single submission per faculty)
        if ($scope === Requirement::SCOPE_PER_FACULTY) {
            return $eligibleFaculties->map(fn (Faculty $f): array => [
                'faculty_id' => $f->id,
                'obligation_key' => 'faculty:'.$f->id,
                'course_id' => null,
                'course_offering_id' => null,
                'section_id' => null,
                'course_code' => null,
                'course_title' => null,
                'assigned_sections' => null,
            ])->values()->all();
        }

        // 2. Custom Assigned (explicit target faculty and optional specific courses)
        if ($scope === Requirement::SCOPE_CUSTOM) {
            $targetCourseIds = is_array($requirement->target_course_ids)
                ? array_values(array_filter(array_map('intval', $requirement->target_course_ids)))
                : [];

            if (! empty($targetCourseIds)) {
                $courses = Course::whereIn('id', $targetCourseIds)->get();
                $rows = [];
                foreach ($eligibleFaculties as $fac) {
                    foreach ($courses as $course) {
                        $rows[] = [
                            'faculty_id' => $fac->id,
                            'obligation_key' => 'course:'.$course->id,
                            'course_id' => $course->id,
                            'course_offering_id' => null,
                            'section_id' => null,
                            'course_code' => $course->code,
                            'course_title' => $course->title ?? $course->name ?? $course->code,
                            'assigned_sections' => [],
                        ];
                    }
                }

                return $rows;
            }

            return $eligibleFaculties->map(fn (Faculty $f): array => [
                'faculty_id' => $f->id,
                'obligation_key' => 'faculty:'.$f->id,
                'course_id' => null,
                'course_offering_id' => null,
                'section_id' => null,
                'course_code' => null,
                'course_title' => null,
                'assigned_sections' => null,
            ])->values()->all();
        }

        // 3. Course-based or Section-based — retrieve finalized/assigned Faculty Loading
        $loadItems = $this->resolveLoadingRows($requirement, $eligibleFacultyIds);

        if ($scope === Requirement::SCOPE_PER_SECTION) {
            $bySectionKey = [];
            foreach ($loadItems as $item) {
                $normSection = strtoupper(preg_replace('/[^A-Za-z0-9]+/', '', (string) ($item['section_name'] ?: 'SEC')) ?? 'SEC');
                $coursePart = $item['course_id'] ? 'c'.$item['course_id'] : strtoupper(preg_replace('/\s+/', '', (string) $item['course_code']) ?? 'COURSE');
                $obKey = $item['course_offering_id']
                    ? 'section:'.$coursePart.':'.$normSection
                    : 'section:'.$coursePart.':'.$normSection;

                $composite = $item['faculty_id'].'|'.$obKey;
                if (! isset($bySectionKey[$composite])) {
                    $bySectionKey[$composite] = [
                        'faculty_id' => $item['faculty_id'],
                        'obligation_key' => $obKey,
                        'course_id' => $item['course_id'],
                        'course_offering_id' => $item['course_offering_id'],
                        'section_id' => $item['section_id'],
                        'course_code' => $item['course_code'],
                        'course_title' => $item['course_title'],
                        'assigned_sections' => $item['section_name'] ? [$item['section_name']] : [],
                    ];
                }
            }

            return array_values($bySectionKey);
        }

        // Default course scope: SCOPE_PER_COURSE — 1 obligation per distinct course handled per faculty
        $grouped = [];
        foreach ($loadItems as $item) {
            $normCode = strtoupper(preg_replace('/\s+/', ' ', trim((string) $item['course_code'])) ?? '');
            $obKey = $item['course_id']
                ? 'course:'.$item['course_id']
                : 'course_code:'.str_replace(' ', '_', $normCode);

            $composite = $item['faculty_id'].'|'.$obKey;

            if (! isset($grouped[$composite])) {
                $grouped[$composite] = [
                    'faculty_id' => $item['faculty_id'],
                    'obligation_key' => $obKey,
                    'course_id' => $item['course_id'],
                    'course_offering_id' => $item['course_offering_id'],
                    'section_id' => null,
                    'course_code' => $normCode ?: $item['course_code'],
                    'course_title' => $item['course_title'],
                    'assigned_sections' => [],
                    '_seen_sections' => [],
                ];
            }

            // Prefer cleaner/longer descriptive title if multiple offerings exist
            if (strlen((string) $item['course_title']) > strlen((string) $grouped[$composite]['course_title'])) {
                $grouped[$composite]['course_title'] = $item['course_title'];
            }

            $secName = trim((string) ($item['section_name'] ?? ''));
            if ($secName !== '' && strtoupper($secName) !== 'TBA') {
                $normSec = strtoupper(preg_replace('/[^A-Za-z0-9]+/', '', $secName) ?? $secName);
                if (! isset($grouped[$composite]['_seen_sections'][$normSec])) {
                    $grouped[$composite]['_seen_sections'][$normSec] = true;
                    $grouped[$composite]['assigned_sections'][] = $secName;
                }
            }
        }

        return array_values(array_map(function (array $entry): array {
            sort($entry['assigned_sections']);
            unset($entry['_seen_sections']);

            return $entry;
        }, $grouped));
    }

    /**
     * Resolve eligible faculties for a requirement based on target_faculty_ids, applicable_programs, program_id, or college_id.
     *
     * @return Collection<int, Faculty>
     */
    public function resolveEligibleFaculties(Requirement $requirement): Collection
    {
        $query = Faculty::with('program');
        $cfg = is_array($requirement->policy_config) ? $requirement->policy_config : [];
        $excludeStudyLeave = (bool) ($cfg['exclude_study_leave'] ?? true);
        $employmentFilters = is_array($cfg['employment_classifications'] ?? null)
            ? array_values(array_filter(array_map('strtolower', array_map('trim', $cfg['employment_classifications']))))
            : [];

        $targetFacultyIds = is_array($requirement->target_faculty_ids)
            ? array_values(array_filter(array_map('intval', $requirement->target_faculty_ids)))
            : [];

        if (! empty($targetFacultyIds)) {
            $faculties = $query->whereIn('id', $targetFacultyIds)->get();
        } else {
            $applicablePrograms = is_array($requirement->applicable_programs)
                ? array_values(array_filter(array_map('intval', $requirement->applicable_programs)))
                : [];

            if (! empty($applicablePrograms)) {
                $faculties = $query->whereIn('program_id', $applicablePrograms)->get();
            } elseif ($requirement->program_id) {
                $faculties = $query->where('program_id', $requirement->program_id)->get();
            } elseif ($requirement->college_id) {
                $faculties = $query->whereHas('program', fn ($pq) => $pq->where('college_id', $requirement->college_id))->get();
            } else {
                $faculties = $query->get();
            }
        }

        return $faculties->filter(function (Faculty $f) use ($excludeStudyLeave, $employmentFilters): bool {
            $status = strtolower(trim((string) ($f->status ?? 'active')));
            if ($status !== '' && ! in_array($status, ['active'], true)) {
                if ($excludeStudyLeave || str_contains($status, 'inactive') || str_contains($status, 'resigned') || str_contains($status, 'retired')) {
                    return false;
                }
            }

            $empCombined = strtolower(trim(implode(' ', array_filter([
                (string) ($f->employment_type ?? ''),
                (string) ($f->appointment_status ?? ''),
                (string) ($f->status ?? ''),
            ]))));

            if ($excludeStudyLeave) {
                if (str_contains($empCombined, 'study leave') || str_contains($empCombined, 'on leave')) {
                    return false;
                }
            }

            if (! empty($employmentFilters)) {
                $empValue = $empCombined !== '' ? $empCombined : 'regular';
                $matched = false;
                foreach ($employmentFilters as $filter) {
                    if ($empValue === $filter || str_contains($empValue, $filter) || ($filter === 'permanent' && str_contains($empValue, 'regular'))) {
                        $matched = true;
                        break;
                    }
                }
                if (! $matched) {
                    return false;
                }
            }

            return true;
        })->values();
    }

    /**
     * Retrieve normalized faculty loading rows for an academic period from CourseOffering,
     * falling back to FacultyLoadAssignment / FacultyTeachingAssignment if CourseOffering is empty.
     *
     * @param  array<int, int>  $eligibleFacultyIds
     * @return array<int, array{
     *     faculty_id: int,
     *     course_id: int|null,
     *     course_offering_id: int|null,
     *     section_id: int|null,
     *     course_code: string,
     *     course_title: string,
     *     section_name: string|null
     * }>
     */
    protected function resolveLoadingRows(Requirement $requirement, array $eligibleFacultyIds): array
    {
        $periodId = $this->resolveAcademicPeriodId($requirement);

        $targetCourseIds = is_array($requirement->target_course_ids)
            ? array_values(array_filter(array_map('intval', $requirement->target_course_ids)))
            : [];

        // 1. Primary source: CourseOffering (live published/assigned faculty loading table)
        $offeringsQuery = CourseOffering::with(['course', 'section'])
            ->whereIn('faculty_id', $eligibleFacultyIds);

        if ($periodId) {
            $offeringsQuery->where('academic_period_id', $periodId);
        }
        if (! empty($targetCourseIds)) {
            $offeringsQuery->whereIn('course_id', $targetCourseIds);
        }

        $offerings = $offeringsQuery->get();

        if ($offerings->isNotEmpty()) {
            return $offerings->map(function (CourseOffering $off): array {
                $code = trim((string) ($off->course_code ?: $off->course?->code ?: 'COURSE'));
                $title = trim((string) ($off->course_title ?: $off->course?->title ?: $off->course?->name ?: $code));
                $section = trim((string) ($off->section_name ?: $off->section?->code ?: $off->section?->name ?: ''));

                return [
                    'faculty_id' => (int) $off->faculty_id,
                    'course_id' => $off->course_id ? (int) $off->course_id : null,
                    'course_offering_id' => (int) $off->id,
                    'section_id' => $off->section_id ? (int) $off->section_id : null,
                    'course_code' => $code,
                    'course_title' => $title,
                    'section_name' => $section !== '' ? $section : null,
                ];
            })->all();
        }

        // 2. Secondary source: FacultyLoadAssignment
        $loadAssignments = FacultyLoadAssignment::whereIn('faculty_id', $eligibleFacultyIds)
            ->when($periodId, fn ($q) => $q->where('academic_period_id', $periodId))
            ->get();

        if ($loadAssignments->isNotEmpty()) {
            return $loadAssignments->map(fn (FacultyLoadAssignment $la): array => [
                'faculty_id' => (int) $la->faculty_id,
                'course_id' => null,
                'course_offering_id' => null,
                'section_id' => null,
                'course_code' => trim((string) $la->course_code),
                'course_title' => trim((string) ($la->course_title ?: $la->course_code)),
                'section_name' => trim((string) ($la->section ?? '')) ?: null,
            ])->all();
        }

        // 3. Tertiary source: FacultyTeachingAssignment
        $teachingAssignments = FacultyTeachingAssignment::with(['course', 'section'])
            ->whereIn('faculty_id', $eligibleFacultyIds)
            ->where('is_active', true)
            ->when($periodId, fn ($q) => $q->where('academic_period_id', $periodId))
            ->when(! empty($targetCourseIds), fn ($q) => $q->whereIn('course_id', $targetCourseIds))
            ->get();

        return $teachingAssignments->map(fn (FacultyTeachingAssignment $ta): array => [
            'faculty_id' => (int) $ta->faculty_id,
            'course_id' => $ta->course_id ? (int) $ta->course_id : null,
            'course_offering_id' => null,
            'section_id' => $ta->section_id ? (int) $ta->section_id : null,
            'course_code' => trim((string) ($ta->course?->code ?: 'COURSE')),
            'course_title' => trim((string) ($ta->course?->title ?: $ta->course?->name ?: 'Course')),
            'section_name' => trim((string) ($ta->section?->code ?: $ta->section?->name ?: '')) ?: null,
        ])->all();
    }

    /**
     * Resolve AcademicPeriod ID matching a requirement's academic_period_id or academic_year + semester strings.
     */
    protected function resolveAcademicPeriodId(Requirement $requirement): ?int
    {
        if ($requirement->academic_period_id) {
            return (int) $requirement->academic_period_id;
        }

        if ($requirement->academic_year && $requirement->semester) {
            $normAy = preg_replace('/[\s–—-]+/', '', (string) $requirement->academic_year);
            $matched = AcademicPeriod::all()->first(function (AcademicPeriod $p) use ($normAy, $requirement): bool {
                $pAy = preg_replace('/[\s–—-]+/', '', (string) $p->academic_year);

                return $pAy === $normAy && strcasecmp((string) $p->semester, (string) $requirement->semester) === 0;
            });

            if ($matched) {
                return (int) $matched->id;
            }
        }

        return AcademicPeriod::where('is_current', true)->value('id');
    }

    /**
     * Record a versioned faculty document upload for a single submission obligation without overwriting history.
     *
     * @param  array<string, mixed>  $meta
     */
    public function recordFacultySubmission(
        Submission $obligation,
        UploadedFile $file,
        User $actor,
        array $meta = []
    ): SubmissionVersion {
        $obligation->loadMissing(['requirement.qmsDocument.currentRevision', 'requirement.policy', 'faculty']);
        $requirement = $obligation->requirement;

        if (! $requirement) {
            throw ValidationException::withMessages(['submission' => 'Associated requirement was not found.']);
        }

        // Enforce file format & max size policy
        $this->validateUploadedFile($requirement, $file);

        return DB::transaction(function () use ($obligation, $requirement, $file, $actor, $meta): SubmissionVersion {
            $now = Carbon::now();
            $nextVersion = ((int) $obligation->current_version) + 1;
            $isRevision = $nextVersion > 1 || $obligation->resolvedWorkflowStatus() === Submission::WORKFLOW_RETURNED;

            $courseFolder = $obligation->course_code
                ? preg_replace('/[^A-Za-z0-9_-]+/', '_', $obligation->course_code)
                : 'general';
            $storedPath = $file->store("submissions/req_{$requirement->id}/fac_{$obligation->faculty_id}/{$courseFolder}/v{$nextVersion}", 'public');

            $isoCode = $obligation->iso_document_code ?: $requirement->qmsDocument?->document_code;
            $isoRev = $obligation->iso_revision_number
                ?: ($requirement->qms_revision_number
                    ?: ($requirement->qmsDocument?->currentRevision?->revision_number
                        ? 'Rev. '.str_pad((string) $requirement->qmsDocument->currentRevision->revision_number, 2, '0', STR_PAD_LEFT)
                        : null));
            $isoTemplateVersion = $obligation->iso_template_version ?: $isoRev;

            $version = SubmissionVersion::create([
                'submission_id' => $obligation->id,
                'version_number' => $nextVersion,
                'submitted_by_user_id' => $actor->id,
                'file_path' => $storedPath,
                'file_name' => $file->getClientOriginalName(),
                'file_type' => strtolower((string) $file->getClientOriginalExtension()),
                'file_size_bytes' => (int) ($file->getSize() ?: 0),
                'delivery_mode' => (string) ($meta['delivery_mode'] ?? 'Electronic'),
                'faculty_notes' => $meta['notes'] ?? null,
                'iso_document_code' => $isoCode,
                'iso_revision_number' => $isoRev,
                'iso_template_version' => $isoTemplateVersion,
                'submitted_at' => $now,
            ]);

            RequirementSubmissionFile::create([
                'submission_id' => $obligation->id,
                'file_name' => $file->getClientOriginalName(),
                'file_path' => Storage::url($storedPath),
                'file_type' => strtolower((string) $file->getClientOriginalExtension()),
                'file_size_bytes' => (int) ($file->getSize() ?: 0),
                'version' => $nextVersion,
            ]);

            $dueDate = $obligation->effectiveDueDate();
            $isLate = $dueDate !== null && $now->greaterThan($dueDate);
            $daysLate = $isLate
                ? max(1, (int) abs($dueDate->copy()->startOfDay()->diffInDays($now->copy()->startOfDay(), false)))
                : 0;
            $daysEarly = ($dueDate && ! $isLate)
                ? (int) abs($now->copy()->startOfDay()->diffInDays($dueDate->copy()->startOfDay(), false))
                : 0;

            $newWorkflow = ($requirement->requires_approval ?? true)
                ? Submission::WORKFLOW_SUBMITTED
                : Submission::WORKFLOW_APPROVED;

            $obligation->update([
                'file_path' => $storedPath,
                'files_count' => $obligation->files()->count(),
                'submitted_at' => $now,
                'original_submitted_at' => $obligation->original_submitted_at ?? $now,
                'last_revised_at' => $isRevision ? $now : $obligation->last_revised_at,
                'approved_at' => $newWorkflow === Submission::WORKFLOW_APPROVED ? $now : null,
                'current_version' => $nextVersion,
                'status' => $newWorkflow === Submission::WORKFLOW_APPROVED ? 'approved' : 'submitted',
                'submission_state' => $isLate ? 'submitted_late' : 'submitted_on_time',
                'workflow_status' => $newWorkflow,
                'is_late' => $isLate,
                'is_overdue' => false,
                'days_late' => $daysLate,
                'days_early' => $daysEarly,
                'days_overdue' => 0,
                'delivery_mode' => (string) ($meta['delivery_mode'] ?? 'Electronic'),
                'faculty_remarks' => $meta['notes'] ?? $obligation->faculty_remarks,
                'reviewer_status' => $newWorkflow === Submission::WORKFLOW_APPROVED ? 'Verified' : 'For Review',
                'iso_document_code' => $isoCode,
                'iso_revision_number' => $isoRev,
                'iso_template_version' => $isoTemplateVersion,
            ]);

            $courseContext = $obligation->course_code ? " for {$obligation->course_code}" : '';
            SubmissionAuditLog::create([
                'submission_id' => $obligation->id,
                'requirement_id' => $requirement->id,
                'user_id' => $actor->id,
                'actor_name' => $actor->name,
                'actor_role' => 'Faculty',
                'action' => $isRevision ? 'resubmitted' : 'submitted',
                'title' => $isRevision ? "Revised Submission (v{$nextVersion})" : "Submitted (v{$nextVersion})",
                'description' => ($meta['notes'] ?? "Uploaded {$file->getClientOriginalName()}{$courseContext}."),
                'metadata' => [
                    'version' => $nextVersion,
                    'file_name' => $file->getClientOriginalName(),
                    'course_code' => $obligation->course_code,
                    'iso_document_code' => $isoCode,
                    'iso_revision_number' => $isoRev,
                ],
            ]);

            TvDisplayController::bustCache();

            return $version;
        });
    }

    /**
     * Bulk submit multiple files where each uploaded document is explicitly mapped to a unique obligation.
     *
     * @param  array<int, array{submission_id: int, file: UploadedFile, notes?: string|null}>  $mappings
     * @return array<int, SubmissionVersion>
     */
    public function bulkMapAndSubmit(
        Requirement $requirement,
        Faculty $faculty,
        array $mappings,
        User $actor
    ): array {
        if (empty($mappings)) {
            throw ValidationException::withMessages(['mappings' => 'Please attach and map at least one document to a course obligation.']);
        }

        // Prevent duplicate obligation mappings in the same bulk upload batch
        $seenObligationIds = [];
        foreach ($mappings as $idx => $item) {
            $subId = (int) ($item['submission_id'] ?? 0);
            if ($subId <= 0) {
                throw ValidationException::withMessages(["mappings.{$idx}.submission_id" => 'Every uploaded file must be explicitly mapped to a course obligation.']);
            }
            if (isset($seenObligationIds[$subId])) {
                throw ValidationException::withMessages(["mappings.{$idx}.submission_id" => 'Duplicate mapping detected: each course obligation can only be mapped once per upload batch.']);
            }
            $seenObligationIds[$subId] = true;
        }

        $obligations = Submission::where('requirement_id', $requirement->id)
            ->where('faculty_id', $faculty->id)
            ->whereIn('id', array_keys($seenObligationIds))
            ->get()
            ->keyBy('id');

        if ($obligations->count() !== count($seenObligationIds)) {
            throw ValidationException::withMessages(['mappings' => 'One or more mapped course obligations do not belong to your account for this requirement.']);
        }

        return DB::transaction(function () use ($mappings, $obligations, $actor): array {
            $versions = [];
            foreach ($mappings as $item) {
                $obligation = $obligations->get((int) $item['submission_id']);
                $versions[] = $this->recordFacultySubmission($obligation, $item['file'], $actor, [
                    'notes' => $item['notes'] ?? null,
                    'delivery_mode' => 'Electronic',
                ]);
            }

            return $versions;
        });
    }

    /**
     * Record a formal review action (approved / returned_for_revision / under_review) with audit & notification.
     */
    public function recordReview(
        Submission $obligation,
        User $reviewer,
        string $decision,
        string $remarks,
        ?string $requestedCorrections = null
    ): SubmissionReview {
        $latestVersion = $obligation->versions()->first();

        return SubmissionReview::create([
            'submission_id' => $obligation->id,
            'submission_version_id' => $latestVersion?->id,
            'reviewer_id' => $reviewer->id,
            'decision' => $decision,
            'remarks' => $remarks,
            'requested_corrections' => $requestedCorrections,
            'reviewed_at' => Carbon::now(),
        ]);
    }

    /**
     * Grant an exemption on a submission obligation (stored in separated submission_exemptions table).
     */
    public function grantExemption(Submission $obligation, User $actor, string $reason): SubmissionExemption
    {
        return DB::transaction(function () use ($obligation, $actor, $reason): SubmissionExemption {
            $exemption = SubmissionExemption::create([
                'submission_id' => $obligation->id,
                'granted_by' => $actor->id,
                'reason' => $reason,
                'status' => 'active',
                'granted_at' => Carbon::now(),
            ]);

            $obligation->update([
                'is_exempted' => true,
                'submission_state' => 'excused',
                'status' => 'excused',
                'excuse_reason' => $reason,
                'remarks' => "Exempted: {$reason}",
            ]);

            TvDisplayController::bustCache();

            return $exemption;
        });
    }

    /**
     * Grant a deadline extension on a submission obligation (stored in separated submission_extensions table).
     */
    public function grantExtension(
        Submission $obligation,
        User $actor,
        Carbon $extendedDueDate,
        ?string $reason = null
    ): SubmissionExtension {
        return DB::transaction(function () use ($obligation, $actor, $extendedDueDate, $reason): SubmissionExtension {
            $originalDue = $obligation->effectiveDueDate();

            $extension = SubmissionExtension::create([
                'submission_id' => $obligation->id,
                'granted_by' => $actor->id,
                'original_due_date' => $originalDue,
                'extended_due_date' => $extendedDueDate,
                'reason' => $reason,
                'granted_at' => Carbon::now(),
            ]);

            $obligation->update([
                'revised_due_date' => $extendedDueDate,
                'is_extended' => true,
                'is_overdue' => $obligation->isComplied() ? false : Carbon::now()->greaterThan($extendedDueDate),
                'remarks' => $reason ? "Extended to {$extendedDueDate->format('M d, Y')}: {$reason}" : $obligation->remarks,
            ]);

            TvDisplayController::bustCache();

            return $extension;
        });
    }

    /**
     * Send a single notification to a faculty member for review/approval/return/deadline events.
     *
     * @param  array<string, mixed>  $meta
     */
    public function notifyFaculty(
        Faculty $faculty,
        string $eventType,
        string $title,
        string $message,
        ?int $requirementId = null,
        array $meta = []
    ): void {
        $faculty->loadMissing('user');
        if (! $faculty->user) {
            return;
        }

        try {
            $faculty->user->notify(new RequirementComplianceNotification(
                eventType: $eventType,
                title: $title,
                message: $message,
                requirementId: $requirementId,
                actionUrl: '/faculty/requirements',
                meta: $meta
            ));
        } catch (\Throwable $e) {
            Log::warning('Failed to dispatch requirement compliance notification: '.$e->getMessage());
        }
    }

    /**
     * Validate uploaded file format and max size against the requirement's configured submission policy.
     */
    protected function validateUploadedFile(Requirement $requirement, UploadedFile $file): void
    {
        $maxMb = max(1, (int) ($requirement->policy?->max_file_size_mb ?? $requirement->max_file_size_mb ?? 10));
        $maxBytes = $maxMb * 1024 * 1024;
        if (($file->getSize() ?: 0) > $maxBytes) {
            throw ValidationException::withMessages([
                'file' => "File {$file->getClientOriginalName()} exceeds the maximum allowed size of {$maxMb} MB.",
            ]);
        }

        $rawFormats = $requirement->policy?->accepted_formats
            ?: array_values(array_filter(array_map('trim', explode(',', (string) ($requirement->required_file_types ?: '')))));

        if (! empty($rawFormats)) {
            $allowed = array_map(fn ($f) => ltrim(strtolower((string) $f), '.'), $rawFormats);
            $ext = strtolower((string) $file->getClientOriginalExtension());
            if ($ext !== '' && ! in_array($ext, $allowed, true)) {
                throw ValidationException::withMessages([
                    'file' => "File type .{$ext} is not accepted for this requirement. Allowed formats: ".implode(', ', $allowed).'.',
                ]);
            }
        }
    }

    /**
     * Dispatch 1 consolidated database notification per faculty member instead of per-course spam.
     *
     * @param  array<int, array<int, Submission>>  $newlyAssignedByFaculty
     */
    protected function dispatchConsolidatedAssignmentNotifications(Requirement $requirement, array $newlyAssignedByFaculty): void
    {
        $faculties = Faculty::with('user')
            ->whereIn('id', array_keys($newlyAssignedByFaculty))
            ->get()
            ->keyBy('id');

        $dueLabel = $requirement->due_date ? Carbon::parse($requirement->due_date)->format('M d, Y') : 'TBA';

        foreach ($newlyAssignedByFaculty as $facultyId => $obligations) {
            $faculty = $faculties->get($facultyId);
            if (! $faculty || ! $faculty->user) {
                continue;
            }

            $count = count($obligations);
            $courseCodes = collect($obligations)->pluck('course_code')->filter()->values()->all();

            $summary = $count > 1 && ! empty($courseCodes)
                ? "{$count} course obligations assigned (".implode(', ', array_slice($courseCodes, 0, 4)).($count > 4 ? '...' : '').") — due {$dueLabel}."
                : "New requirement assigned — due {$dueLabel}.";

            $this->notifyFaculty(
                faculty: $faculty,
                eventType: 'requirement_assigned',
                title: "New Requirement: {$requirement->title}",
                message: $summary,
                requirementId: $requirement->id,
                meta: [
                    'obligation_count' => $count,
                    'course_codes' => $courseCodes,
                    'exam_period' => $requirement->exam_period,
                    'due_date' => $dueLabel,
                ]
            );
        }
    }
}
