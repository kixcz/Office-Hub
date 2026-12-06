<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RequirementTemplate extends Model
{
    protected $fillable = [
        'college_id',
        'slug',
        'name',
        'title_default',
        'document_type',
        'category',
        'description',
        'instructions',
        'submission_scope',
        'allowed_scopes',
        'assignment_rule',
        'exam_period_default',
        'timing_rule',
        'required_files',
        'optional_files',
        'blank_forms',
        'allowed_file_formats',
        'max_file_size_mb',
        'reviewer_role',
        'late_submission_policy',
        'allow_late_submissions',
        'allow_revisions',
        'allow_bulk_submissions',
        'link_prior_submissions',
        'is_builtin',
        'is_active',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'allowed_scopes' => 'array',
            'required_files' => 'array',
            'optional_files' => 'array',
            'blank_forms' => 'array',
            'max_file_size_mb' => 'integer',
            'allow_late_submissions' => 'boolean',
            'allow_revisions' => 'boolean',
            'allow_bulk_submissions' => 'boolean',
            'link_prior_submissions' => 'boolean',
            'is_builtin' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    public function college(): BelongsTo
    {
        return $this->belongsTo(College::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
