<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Student extends Model
{
    protected $fillable = [
        'idno',
        'gender',
        'birthdate',
        'age_at_export',
    ];

    protected function casts(): array
    {
        return [
            'birthdate' => 'date',
            'age_at_export' => 'integer',
        ];
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(StudentEnrollment::class);
    }
}
