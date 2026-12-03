<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Announcement extends Model
{
    protected $fillable = [
        'title', 'message', 'category', 'priority', 'destination', 'college_code', 'college_id',
        'status', 'author_id', 'publish_at', 'expire_at', 'requirement_id',
    ];

    public function requirement(): BelongsTo
    {
        return $this->belongsTo(Requirement::class);
    }

    public function college(): BelongsTo
    {
        return $this->belongsTo(College::class, 'college_id');
    }

    protected function casts(): array
    {
        return [
            'publish_at' => 'datetime',
            'expire_at' => 'datetime',
        ];
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    /**
     * Scope announcements to a specific college (matching college_id or college_code),
     * optionally including truly institution-wide announcements.
     */
    public function scopeForCollege(
        Builder $query,
        ?int $collegeId,
        ?string $collegeCode = null,
        bool $includeInstitutionWide = false
    ): Builder {
        $normalizedCode = $collegeCode ? strtoupper(trim($collegeCode)) : null;

        if ($collegeId && ! $normalizedCode) {
            $resolvedCode = College::whereKey($collegeId)->value('code');
            $normalizedCode = $resolvedCode ? strtoupper(trim((string) $resolvedCode)) : null;
        }

        if (! $collegeId && ! $normalizedCode) {
            return $query;
        }

        return $query->where(function (Builder $q) use ($collegeId, $normalizedCode, $includeInstitutionWide) {
            $q->where(function (Builder $collegeQ) use ($collegeId, $normalizedCode) {
                if ($collegeId && $normalizedCode) {
                    $collegeQ->where('college_id', $collegeId)
                        ->orWhereRaw('UPPER(college_code) = ?', [$normalizedCode]);
                } elseif ($collegeId) {
                    $collegeQ->where('college_id', $collegeId);
                } elseif ($normalizedCode) {
                    $collegeQ->whereRaw('UPPER(college_code) = ?', [$normalizedCode]);
                }
            });

            if ($includeInstitutionWide) {
                $q->orWhere(function (Builder $allQ) {
                    $allQ->where(function (Builder $unassignedQ) {
                        $unassignedQ->whereNull('college_id')
                            ->where(function (Builder $emptyCodeQ) {
                                $emptyCodeQ->whereNull('college_code')
                                    ->orWhere('college_code', '');
                            });
                    })
                        ->orWhereRaw('UPPER(college_code) IN (?, ?)', ['ALL', 'INSTITUTION']);
                });
            }
        });
    }

    /**
     * Scope to strictly institution-wide announcements (no specific college assigned).
     */
    public function scopeInstitutionWide(Builder $query): Builder
    {
        return $query->where(function (Builder $allQ) {
            $allQ->where(function (Builder $unassignedQ) {
                $unassignedQ->whereNull('college_id')
                    ->where(function (Builder $emptyCodeQ) {
                        $emptyCodeQ->whereNull('college_code')
                            ->orWhere('college_code', '');
                    });
            })
                ->orWhereRaw('UPPER(college_code) IN (?, ?)', ['ALL', 'INSTITUTION']);
        });
    }

    /**
     * Determine whether this announcement belongs to the given college.
     */
    public function belongsToCollege(College $college): bool
    {
        if ($this->college_id !== null && (int) $this->college_id === (int) $college->id) {
            return true;
        }

        if (! empty($this->college_code) && ! empty($college->code)) {
            return strtoupper(trim($this->college_code)) === strtoupper(trim($college->code));
        }

        return false;
    }
}
