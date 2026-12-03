<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Submission extends Model
{
    public const WORKFLOW_NOT_SUBMITTED = 'not_submitted';

    public const WORKFLOW_SUBMITTED = 'submitted';

    public const WORKFLOW_UNDER_REVIEW = 'under_review';

    public const WORKFLOW_RETURNED = 'returned_for_revision';

    public const WORKFLOW_APPROVED = 'approved';

    public const RECON_ACTIVE = 'active';

    public const RECON_FLAGGED_REMOVED = 'flagged_removed';

    public const RECON_FLAGGED_REASSIGNED = 'flagged_reassigned';

    public const RECON_ARCHIVED = 'archived';

    /**
     * @var array<string, string>
     */
    public const WORKFLOW_LABELS = [
        self::WORKFLOW_NOT_SUBMITTED => 'Not Submitted',
        self::WORKFLOW_SUBMITTED => 'Submitted',
        self::WORKFLOW_UNDER_REVIEW => 'Under Review',
        self::WORKFLOW_RETURNED => 'Returned for Revision',
        self::WORKFLOW_APPROVED => 'Approved',
    ];

    protected $fillable = [
        'requirement_id',
        'faculty_id',
        'obligation_key',
        'course_id',
        'course_offering_id',
        'section_id',
        'course_code',
        'course_title',
        'assigned_sections',
        'reviewer_id',
        'status',
        'submission_state',
        'workflow_status',
        'is_overdue',
        'is_late',
        'is_extended',
        'is_exempted',
        'reconciliation_status',
        'reconciliation_note',
        'file_path',
        'files_count',
        'submitted_at',
        'original_submitted_at',
        'last_revised_at',
        'approved_at',
        'current_version',
        'iso_document_code',
        'iso_revision_number',
        'iso_template_version',
        'days_late',
        'days_overdue',
        'days_early',
        'reviewer_status',
        'remarks',
        'faculty_remarks',
        'delivery_mode',
        'excuse_reason',
        'reviewer_comments',
        'revised_due_date',
    ];

    protected function casts(): array
    {
        return [
            'submitted_at' => 'datetime',
            'original_submitted_at' => 'datetime',
            'last_revised_at' => 'datetime',
            'approved_at' => 'datetime',
            'revised_due_date' => 'datetime',
            'assigned_sections' => 'array',
            'is_overdue' => 'boolean',
            'is_late' => 'boolean',
            'is_extended' => 'boolean',
            'is_exempted' => 'boolean',
            'current_version' => 'integer',
            'days_late' => 'integer',
            'days_overdue' => 'integer',
            'days_early' => 'integer',
            'files_count' => 'integer',
        ];
    }

    public function requirement(): BelongsTo
    {
        return $this->belongsTo(Requirement::class);
    }

    public function faculty(): BelongsTo
    {
        return $this->belongsTo(Faculty::class);
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function courseOffering(): BelongsTo
    {
        return $this->belongsTo(CourseOffering::class);
    }

    public function section(): BelongsTo
    {
        return $this->belongsTo(Section::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }

    public function files(): HasMany
    {
        return $this->hasMany(RequirementSubmissionFile::class)->orderBy('version', 'desc');
    }

    public function versions(): HasMany
    {
        return $this->hasMany(SubmissionVersion::class)->orderByDesc('version_number');
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(SubmissionReview::class)->orderByDesc('reviewed_at');
    }

    public function exemptions(): HasMany
    {
        return $this->hasMany(SubmissionExemption::class)->orderByDesc('granted_at');
    }

    public function extensions(): HasMany
    {
        return $this->hasMany(SubmissionExtension::class)->orderByDesc('granted_at');
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(SubmissionAuditLog::class)->orderBy('created_at', 'asc');
    }

    /**
     * Scope only active (non-archived) obligations.
     *
     * @param  Builder<Submission>  $query
     * @return Builder<Submission>
     */
    public function scopeActiveObligations(Builder $query): Builder
    {
        return $query->where(function (Builder $q): void {
            $q->whereNull('reconciliation_status')
                ->orWhere('reconciliation_status', 'active');
        });
    }

    /**
     * Scope applicable (active and non-exempted) obligations for denominator calculations.
     *
     * @param  Builder<Submission>  $query
     * @return Builder<Submission>
     */
    public function scopeApplicable(Builder $query): Builder
    {
        return $query->activeObligations()
            ->where(function (Builder $q): void {
                $q->where('is_exempted', false)->orWhereNull('is_exempted');
            })
            ->where(function (Builder $q): void {
                $q->whereNull('submission_state')->orWhere('submission_state', '!=', 'excused');
            });
    }

    /**
     * Scope submissions that count as complied/submitted (including admin-verified/approved ones).
     *
     * @param  Builder<Submission>  $query
     * @return Builder<Submission>
     */
    public function scopeComplied(Builder $query): Builder
    {
        return $query->where(function (Builder $sq): void {
            $sq->whereNotNull('submitted_at')
                ->orWhereIn('submission_state', ['submitted_on_time', 'submitted_late'])
                ->orWhereIn('workflow_status', [self::WORKFLOW_SUBMITTED, self::WORKFLOW_UNDER_REVIEW, self::WORKFLOW_APPROVED])
                ->orWhereIn('reviewer_status', ['Verified', 'Approved', 'verified', 'approved'])
                ->orWhereIn('status', ['approved', 'submitted', 'accepted', 'completed']);
        });
    }

    /**
     * Determine whether this obligation is exempted / excused.
     */
    public function isExempted(): bool
    {
        return (bool) $this->is_exempted || $this->submission_state === 'excused' || $this->status === 'excused';
    }

    /**
     * Determine whether this obligation is approved.
     */
    public function isApproved(): bool
    {
        if ($this->isExempted()) {
            return false;
        }

        return $this->workflow_status === self::WORKFLOW_APPROVED
            || in_array(strtolower((string) $this->reviewer_status), ['verified', 'approved'], true)
            || in_array(strtolower((string) $this->status), ['approved', 'accepted', 'completed'], true);
    }

    /**
     * Determine whether this submission counts as complied/submitted.
     */
    public function isComplied(): bool
    {
        if ($this->isExempted()) {
            return false;
        }

        if ($this->workflow_status === self::WORKFLOW_RETURNED) {
            return false;
        }

        if ($this->submitted_at !== null) {
            return true;
        }

        if (in_array($this->submission_state, ['submitted_on_time', 'submitted_late'], true)) {
            return true;
        }

        if (in_array($this->workflow_status, [self::WORKFLOW_SUBMITTED, self::WORKFLOW_UNDER_REVIEW, self::WORKFLOW_APPROVED], true)) {
            return true;
        }

        if (in_array(strtolower((string) $this->reviewer_status), ['verified', 'approved'], true)) {
            return true;
        }

        return in_array(strtolower((string) $this->status), ['approved', 'submitted', 'accepted', 'completed'], true);
    }

    /**
     * Resolve normalized workflow status cleanly for both legacy and new rows.
     */
    public function resolvedWorkflowStatus(): string
    {
        if ($this->workflow_status && isset(self::WORKFLOW_LABELS[$this->workflow_status])) {
            return $this->workflow_status;
        }

        if ($this->isApproved()) {
            return self::WORKFLOW_APPROVED;
        }

        if (strtolower((string) $this->reviewer_status) === 'for revision'
            || $this->submission_state === 'returned_for_revision'
            || in_array(strtolower((string) $this->status), ['returned', 'revision_requested'], true)) {
            return self::WORKFLOW_RETURNED;
        }

        if (strtolower((string) $this->status) === 'under_review') {
            return self::WORKFLOW_UNDER_REVIEW;
        }

        if ($this->isComplied()) {
            return self::WORKFLOW_SUBMITTED;
        }

        return self::WORKFLOW_NOT_SUBMITTED;
    }

    /**
     * Resolve the effective due date (accounting for individual deadline extensions).
     */
    public function effectiveDueDate(): ?Carbon
    {
        if ($this->revised_due_date !== null) {
            return Carbon::parse($this->revised_due_date);
        }

        if ($this->requirement && $this->requirement->due_date) {
            return Carbon::parse($this->requirement->due_date);
        }

        return null;
    }

    /**
     * Resolve the effective submission timestamp (falls back to updated_at for admin-verified records).
     */
    public function effectiveSubmittedAt(): ?Carbon
    {
        if ($this->submitted_at !== null) {
            return Carbon::parse($this->submitted_at);
        }

        if ($this->isComplied() && $this->updated_at !== null) {
            return Carbon::parse($this->updated_at);
        }

        return null;
    }

    public function getIsLateAttribute(): bool
    {
        if (array_key_exists('is_late', $this->attributes) && $this->attributes['is_late'] !== null) {
            return (bool) $this->attributes['is_late'];
        }

        $dueDate = $this->effectiveDueDate();
        if (! $dueDate) {
            return false;
        }

        if (! $this->submitted_at) {
            return now()->greaterThan($dueDate);
        }

        return Carbon::parse($this->submitted_at)->greaterThan($dueDate);
    }
}
