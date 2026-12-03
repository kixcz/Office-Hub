<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RequirementDefinition extends Model
{
    protected $fillable = [
        'title',
        'document_type',
        'category',
        'description',
        'default_submission_scope',
        'default_required_attachments',
        'default_accepted_formats',
        'default_max_file_size_mb',
        'requires_approval',
        'qms_document_id',
        'college_id',
        'created_by',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'default_required_attachments' => 'array',
            'default_max_file_size_mb' => 'integer',
            'requires_approval' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    public function qmsDocument(): BelongsTo
    {
        return $this->belongsTo(QmsDocument::class);
    }

    public function college(): BelongsTo
    {
        return $this->belongsTo(College::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function requirements(): HasMany
    {
        return $this->hasMany(Requirement::class);
    }
}
