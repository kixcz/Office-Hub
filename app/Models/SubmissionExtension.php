<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SubmissionExtension extends Model
{
    protected $fillable = [
        'submission_id',
        'granted_by',
        'original_due_date',
        'extended_due_date',
        'reason',
        'granted_at',
    ];

    protected function casts(): array
    {
        return [
            'original_due_date' => 'datetime',
            'extended_due_date' => 'datetime',
            'granted_at' => 'datetime',
        ];
    }

    public function submission(): BelongsTo
    {
        return $this->belongsTo(Submission::class);
    }

    public function grantedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'granted_by');
    }
}
