<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudentEnrollmentImport extends Model
{
    protected $fillable = [
        'academic_period_id',
        'campus',
        'file_name',
        'uploaded_by_user_id',
        'status',
        'total_rows',
        'new_students_count',
        'new_enrollments_count',
        'updated_count',
        'duplicate_count',
        'error_count',
        'missing_from_file_count',
        'cross_campus_conflict_count',
        'detected_period_label',
        'detected_campus_label',
        'period_mismatch',
        'campus_mismatch',
        'summary_json',
        'published_at',
    ];

    protected function casts(): array
    {
        return [
            'period_mismatch' => 'boolean',
            'campus_mismatch' => 'boolean',
            'summary_json' => 'array',
            'published_at' => 'datetime',
        ];
    }

    public function academicPeriod(): BelongsTo
    {
        return $this->belongsTo(AcademicPeriod::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by_user_id');
    }
}
