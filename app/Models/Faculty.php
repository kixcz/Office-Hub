<?php

namespace App\Models;

use Database\Factories\FacultyFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;

class Faculty extends Model
{
    /** @use HasFactory<FacultyFactory> */
    use HasFactory;

    protected $fillable = [
        'user_id',
        'first_name',
        'last_name',
        'spreadsheet_name',
        'spreadsheet_aliases',
        'faculty_id',
        'academic_rank',
        'employment_type',
        'status',
        'highest_qualification',
        'specialization',
        'email',
        'phone',
        'office_room',
        'employment_date',
        'employment_start_date',
        'employment_end_date',
        'teaching_assignment_effective_from',
        'teaching_assignment_effective_until',
        'appointment_status',
        'min_load_hours',
        'target_load_hours',
        'max_load_hours',
        'birth_date',
        'profile_picture',
        'bio',
        'quote',
        'program_id',
    ];

    protected function casts(): array
    {
        return [
            'spreadsheet_aliases' => 'array',
            'employment_date' => 'date',
            'employment_start_date' => 'date',
            'employment_end_date' => 'date',
            'teaching_assignment_effective_from' => 'date',
            'teaching_assignment_effective_until' => 'date',
            'birth_date' => 'date',
        ];
    }

    protected $appends = [
        'photo_url',
        'full_name',
        'title_name',
        'employee_id',
        'all_spreadsheet_aliases',
    ];

    /**
     * The "booted" method of the model.
     */
    protected static function booted(): void
    {
        static::saved(function (Faculty $faculty): void {
            $faculty->syncUserAccount();
        });
    }

    /**
     * Automatically ensure a User account exists for this faculty member if they have an email.
     */
    public function syncUserAccount(): ?User
    {
        $email = trim($this->email ?? '');
        if (empty($email)) {
            return null;
        }

        $fullName = trim("{$this->first_name} {$this->last_name}");
        $user = User::where('email', $email)->first();

        if (! $user) {
            $user = User::create([
                'name' => $fullName ?: 'Faculty Member',
                'email' => $email,
                'password' => Hash::make('password'),
            ]);
        } else {
            // Update user name if blank or changed
            if ($fullName && $user->name !== $fullName) {
                $user->name = $fullName;
                $user->save();
            }
        }

        // Assign Faculty Member role
        $facultyRole = Role::firstOrCreate(['name' => 'Faculty Member']);
        if ($facultyRole && ! $user->roles()->where('role_id', $facultyRole->id)->exists()) {
            $user->roles()->attach($facultyRole->id);
        }

        // Link faculty to user without triggering recursion
        if ($this->user_id !== $user->id) {
            $this->newQuery()->where('id', $this->id)->update(['user_id' => $user->id]);
            $this->user_id = $user->id;
        }

        return $user;
    }

    public function getFullNameAttribute(): string
    {
        return trim("{$this->first_name} {$this->last_name}");
    }

    public function getTitleNameAttribute(): string
    {
        $rank = $this->academic_rank ?? 'Assistant Professor';
        $prefix = str_contains($rank, 'Professor') ? 'Prof.' : 'Instr.';

        return "{$prefix} {$this->first_name} {$this->last_name}";
    }

    public function getEmployeeIdAttribute(): string
    {
        return $this->faculty_id ?: 'CIDS-2026-'.str_pad((string) $this->id, 3, '0', STR_PAD_LEFT);
    }

    /**
     * Get the accessible public URL of the faculty profile picture.
     */
    public function getPhotoUrlAttribute(): ?string
    {
        if (! $this->profile_picture) {
            return null;
        }

        if (str_starts_with($this->profile_picture, 'http://') || str_starts_with($this->profile_picture, 'https://')) {
            return $this->profile_picture;
        }

        // Return root-relative URL to prevent mixed content blocking (http vs https)
        return '/storage/'.ltrim($this->profile_picture, '/');
    }

    public function program()
    {
        return $this->belongsTo(Program::class);
    }

    public function submissions()
    {
        return $this->hasMany(Submission::class);
    }

    public function roomSchedules()
    {
        return $this->hasMany(RoomSchedule::class);
    }

    public function facilityMonitorings()
    {
        return $this->hasMany(FacilityMonitoring::class);
    }

    public function attendances()
    {
        return $this->hasMany(FacultyAttendance::class);
    }

    public function attendanceSummaries()
    {
        return $this->hasMany(FacultyAttendanceSummary::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function corrections()
    {
        return $this->hasMany(FacultyCorrection::class);
    }

    public function availabilities()
    {
        return $this->hasMany(FacultyAvailability::class);
    }

    public function specializations()
    {
        return $this->hasMany(FacultySpecialization::class);
    }

    public function preferences()
    {
        return $this->hasMany(FacultyPreference::class);
    }

    public function tasks()
    {
        return $this->belongsToMany(Task::class, 'faculty_task')->withTimestamps();
    }

    public function spotlightSlides()
    {
        return $this->hasMany(SpotlightSlide::class);
    }

    public function credits()
    {
        return $this->hasMany(FacultyCredit::class);
    }

    public function facultyCredits()
    {
        return $this->hasMany(FacultyCredit::class);
    }

    public function workloads()
    {
        return $this->hasMany(FacultyWorkload::class);
    }

    public function teachingAssignments()
    {
        return $this->hasMany(FacultyTeachingAssignment::class);
    }

    public function approvedLeaves()
    {
        return $this->hasMany(FacultyApprovedLeave::class);
    }

    public function locatorSlips()
    {
        return $this->hasMany(LocatorSlip::class);
    }

    public function travelOrders()
    {
        return $this->hasMany(TravelOrder::class);
    }

    /**
     * Normalize an array or semicolon/newline-delimited string into a unique list of trimmed aliases.
     *
     * @param  array<int, mixed>|string|null  $aliases
     * @return array<int, string>
     */
    public static function normalizeSpreadsheetAliases(array|string|null $aliases, ?string $primaryName = null): array
    {
        $rawList = [];

        if (is_string($aliases)) {
            $rawList = preg_split('/[\r\n;|]+/', $aliases) ?: [];
        } elseif (is_array($aliases)) {
            foreach ($aliases as $entry) {
                if (is_string($entry)) {
                    $split = preg_split('/[\r\n;|]+/', $entry) ?: [];
                    $rawList = array_merge($rawList, $split);
                }
            }
        }

        if ($primaryName !== null && trim($primaryName) !== '') {
            $primarySplit = preg_split('/[\r\n;|]+/', $primaryName) ?: [];
            $rawList = array_merge($primarySplit, $rawList);
        }

        $deduped = [];
        $seen = [];

        foreach ($rawList as $item) {
            $cleaned = trim((string) $item);
            if ($cleaned === '') {
                continue;
            }

            $key = strtolower($cleaned);
            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $deduped[] = $cleaned;
            }
        }

        return $deduped;
    }

    /**
     * Return all spreadsheet aliases mapped to this faculty (primary spreadsheet_name + spreadsheet_aliases).
     *
     * @return array<int, string>
     */
    public function getSpreadsheetAliasesList(): array
    {
        return self::normalizeSpreadsheetAliases($this->spreadsheet_aliases ?? [], $this->spreadsheet_name);
    }

    /**
     * Accessor for serialized all_spreadsheet_aliases attribute.
     *
     * @return array<int, string>
     */
    public function getAllSpreadsheetAliasesAttribute(): array
    {
        return $this->getSpreadsheetAliasesList();
    }

    /**
     * Check whether a raw spreadsheet instructor name matches any mapped alias on this faculty.
     */
    public function matchesSpreadsheetAlias(?string $raw): bool
    {
        $needle = strtolower(trim((string) $raw));
        if ($needle === '') {
            return false;
        }

        foreach ($this->getSpreadsheetAliasesList() as $alias) {
            if (strtolower(trim($alias)) === $needle) {
                return true;
            }
        }

        return false;
    }

    /**
     * Append a spreadsheet alias without overwriting existing mapped aliases.
     */
    public function addSpreadsheetAlias(?string $alias, bool $save = true): bool
    {
        $cleaned = trim((string) $alias);
        if ($cleaned === '') {
            return false;
        }

        $current = $this->getSpreadsheetAliasesList();
        $exists = collect($current)->contains(fn (string $existing) => strtolower($existing) === strtolower($cleaned));

        if (! $exists) {
            $current[] = $cleaned;
        }

        $this->spreadsheet_aliases = $current;
        if (empty($this->spreadsheet_name)) {
            $this->spreadsheet_name = $current[0] ?? $cleaned;
        }

        if ($save) {
            $this->save();
        }

        return ! $exists;
    }

    /**
     * Replace the faculty's spreadsheet aliases list and keep spreadsheet_name synced to the primary alias.
     *
     * @param  array<int, mixed>|string|null  $aliases
     */
    public function syncSpreadsheetAliases(array|string|null $aliases, ?string $primaryName = null, bool $save = true): array
    {
        $normalized = self::normalizeSpreadsheetAliases($aliases, $primaryName);

        $this->spreadsheet_aliases = $normalized !== [] ? $normalized : null;
        $this->spreadsheet_name = $normalized[0] ?? null;

        if ($save) {
            $this->save();
        }

        return $normalized;
    }

    /**
     * Auto-link unlinked schedules, monitoring snapshots, and attendance records matching any mapped alias.
     */
    public function linkRecordsForAliases(): void
    {
        $aliases = $this->getSpreadsheetAliasesList();
        if ($aliases === []) {
            return;
        }

        $normalizedLower = array_map(fn (string $a) => strtolower(trim($a)), $aliases);

        RoomSchedule::whereNull('faculty_id')
            ->where(function ($q) use ($aliases) {
                foreach ($aliases as $alias) {
                    $q->orWhere('instructor', 'like', "%{$alias}%");
                }
            })
            ->update(['faculty_id' => $this->id]);

        FacilityMonitoring::whereNull('faculty_id')
            ->where(function ($q) use ($aliases) {
                foreach ($aliases as $alias) {
                    $q->orWhere('instructor', 'like', "%{$alias}%");
                }
            })
            ->update(['faculty_id' => $this->id]);

        FacultyAttendance::where(function ($q) {
            $q->whereNull('faculty_id')->orWhere('faculty_id', $this->id);
        })
            ->where(function ($q) use ($normalizedLower) {
                foreach ($normalizedLower as $lowerAlias) {
                    $q->orWhereRaw('LOWER(TRIM(instructor_name)) = ?', [$lowerAlias]);
                }
            })
            ->update(['faculty_id' => $this->id]);

        FacultyAttendanceSummary::where(function ($q) {
            $q->whereNull('faculty_id')->orWhere('faculty_id', $this->id);
        })
            ->where(function ($q) use ($normalizedLower) {
                foreach ($normalizedLower as $lowerAlias) {
                    $q->orWhereRaw('LOWER(TRIM(instructor_name)) = ?', [$lowerAlias]);
                }
            })
            ->update(['faculty_id' => $this->id]);
    }
}
