<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Requirement extends Model
{
    public const SCOPE_PER_FACULTY = 'per_faculty';

    public const SCOPE_PER_COURSE = 'per_course';

    public const SCOPE_PER_SECTION = 'per_section';

    public const SCOPE_COURSE_SHARED = 'course_shared';

    public const SCOPE_PROGRAM = 'program';

    public const SCOPE_CUSTOM = 'custom';

    /**
     * @var array<string, string>
     */
    public const SCOPE_LABELS = [
        self::SCOPE_PER_FACULTY => 'Faculty (Per Faculty Member)',
        self::SCOPE_PER_COURSE => 'Faculty × Course (Per Distinct Course)',
        self::SCOPE_PER_SECTION => 'Faculty × Course × Section',
        self::SCOPE_COURSE_SHARED => 'Course — Shared (Course Coordinator)',
        self::SCOPE_PROGRAM => 'Program (Program Head / Owner)',
        self::SCOPE_CUSTOM => 'Custom Assigned',
    ];

    protected $fillable = [
        'requirement_definition_id',
        'title',
        'description',
        'submission_instructions',
        'template_file_path',
        'template_file_name',
        'document_type',
        'category',
        'academic_year',
        'semester',
        'academic_period_id',
        'exam_period',
        'submission_scope',
        'course_section',
        'due_date',
        'open_date',
        'grace_period_days',
        'accepted_format',
        'required_file_types',
        'max_file_size_mb',
        'required_attachments',
        'allow_multiple_files',
        'naming_convention',
        'late_policy',
        'requires_approval',
        'policy_config',
        'status',
        'health_indicator',
        'applicable_programs',
        'target_faculty_ids',
        'target_course_ids',
        'reviewer_id',
        'approver_id',
        'qms_document_id',
        'qms_revision_number',
        'college_id',
        'program_id',
    ];

    protected function casts(): array
    {
        return [
            'due_date' => 'datetime',
            'open_date' => 'datetime',
            'grace_period_days' => 'integer',
            'max_file_size_mb' => 'integer',
            'allow_multiple_files' => 'boolean',
            'requires_approval' => 'boolean',
            'applicable_programs' => 'array',
            'target_faculty_ids' => 'array',
            'target_course_ids' => 'array',
            'required_attachments' => 'array',
            'policy_config' => 'array',
        ];
    }

    public function definition(): BelongsTo
    {
        return $this->belongsTo(RequirementDefinition::class, 'requirement_definition_id');
    }

    public function academicPeriod(): BelongsTo
    {
        return $this->belongsTo(AcademicPeriod::class);
    }

    public function policy(): HasOne
    {
        return $this->hasOne(RequirementSubmissionPolicy::class);
    }

    public function college(): BelongsTo
    {
        return $this->belongsTo(College::class);
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(Program::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewer_id');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approver_id');
    }

    public function qmsDocument(): BelongsTo
    {
        return $this->belongsTo(QmsDocument::class);
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(Submission::class);
    }

    public function activeSubmissions(): HasMany
    {
        return $this->hasMany(Submission::class)->where('reconciliation_status', 'active');
    }

    public function isCourseScoped(): bool
    {
        return in_array($this->submission_scope ?? self::SCOPE_PER_FACULTY, [
            self::SCOPE_PER_COURSE,
            self::SCOPE_PER_SECTION,
        ], true);
    }

    public function scopeLabel(): string
    {
        return self::SCOPE_LABELS[$this->submission_scope ?? self::SCOPE_PER_FACULTY] ?? 'Per Faculty Member';
    }
}
