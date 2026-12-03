<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RequirementSubmissionPolicy extends Model
{
    protected $fillable = [
        'requirement_id',
        'submission_scope',
        'requires_approval',
        'allow_late_submission',
        'allow_multiple_files',
        'allow_replace_before_approval',
        'max_file_size_mb',
        'accepted_formats',
        'required_attachments',
        'grace_period_days',
        'auto_reconcile_loading',
        'notify_on_assign',
        'notify_days_before_due',
    ];

    protected function casts(): array
    {
        return [
            'requires_approval' => 'boolean',
            'allow_late_submission' => 'boolean',
            'allow_multiple_files' => 'boolean',
            'allow_replace_before_approval' => 'boolean',
            'max_file_size_mb' => 'integer',
            'accepted_formats' => 'array',
            'required_attachments' => 'array',
            'grace_period_days' => 'integer',
            'auto_reconcile_loading' => 'boolean',
            'notify_on_assign' => 'boolean',
            'notify_days_before_due' => 'integer',
        ];
    }

    public function requirement(): BelongsTo
    {
        return $this->belongsTo(Requirement::class);
    }
}
