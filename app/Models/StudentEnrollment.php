<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudentEnrollment extends Model
{
    protected $fillable = [
        'student_id',
        'academic_period_id',
        'campus',
        'college_id',
        'college_code',
        'program_id',
        'program_code',
        'course_label',
        'year_level',
        'age_at_export',
        'last_import_id',
        'is_missing_in_latest_import',
        'has_cross_campus_conflict',
        'confirmed_campus',
    ];

    protected function casts(): array
    {
        return [
            'year_level' => 'integer',
            'age_at_export' => 'integer',
            'is_missing_in_latest_import' => 'boolean',
            'has_cross_campus_conflict' => 'boolean',
        ];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function academicPeriod(): BelongsTo
    {
        return $this->belongsTo(AcademicPeriod::class);
    }

    public function college(): BelongsTo
    {
        return $this->belongsTo(College::class);
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(Program::class);
    }

    public function lastImport(): BelongsTo
    {
        return $this->belongsTo(StudentEnrollmentImport::class, 'last_import_id');
    }
}
