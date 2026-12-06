<?php

namespace App\Services\Tv;

use App\Http\Controllers\TvDisplayController;
use App\Models\AcademicPeriod;
use App\Models\ExamSchedule;
use App\Models\Program;
use App\Models\TvSetting;
use App\Models\User;
use Carbon\Carbon;

class ExamWeekBannerService
{
    public const TIMEZONE = 'Asia/Manila';

    public const MODE_AUTOMATIC = 'automatic';

    public const MODE_CUSTOM = 'custom';

    public const MODE_HIDDEN = 'hidden';

    public const REGULAR_SCHEDULE_REFERENCE_LABEL = 'Regular Faculty Schedule — for reference during exam week';

    public const PENDING_EXAM_SCHEDULE_MESSAGE = 'Exam schedule has yet to be published.';

    public function settingKey(?int $collegeId): string
    {
        return 'exam_week_banner_college_'.($collegeId ?: 0);
    }

    /**
     * @return array{
     *     mode: string,
     *     exam_type: string,
     *     banner_text: string,
     *     start_date: string|null,
     *     end_date: string|null,
     *     hidden_until: string|null,
     *     show_regular_schedule: bool,
     *     updated_by_id: int|null,
     *     updated_by_name: string|null,
     *     updated_at: string|null
     * }
     */
    public function getRawConfig(?int $collegeId): array
    {
        $defaults = [
            'mode' => self::MODE_AUTOMATIC,
            'exam_type' => 'Midterm',
            'banner_text' => '',
            'start_date' => null,
            'end_date' => null,
            'hidden_until' => null,
            'show_regular_schedule' => false,
            'updated_by_id' => null,
            'updated_by_name' => null,
            'updated_at' => null,
        ];

        $row = TvSetting::where('key', $this->settingKey($collegeId))->first();
        if (! $row || ! is_string($row->value) || trim($row->value) === '') {
            return $defaults;
        }

        $decoded = json_decode($row->value, true);
        if (! is_array($decoded)) {
            return $defaults;
        }

        return array_merge($defaults, $decoded);
    }

    /**
     * Persist per-college Exam Week Banner settings and bust TV cache.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function saveConfig(?int $collegeId, array $input, ?User $actor = null): array
    {
        $mode = in_array($input['mode'] ?? '', [self::MODE_AUTOMATIC, self::MODE_CUSTOM, self::MODE_HIDDEN], true)
            ? (string) $input['mode']
            : self::MODE_AUTOMATIC;

        $examType = in_array($input['exam_type'] ?? '', ['Midterm', 'Final'], true)
            ? (string) $input['exam_type']
            : 'Midterm';

        $config = [
            'mode' => $mode,
            'exam_type' => $examType,
            'banner_text' => trim((string) ($input['banner_text'] ?? '')),
            'start_date' => $mode === self::MODE_CUSTOM && ! empty($input['start_date']) ? (string) $input['start_date'] : null,
            'end_date' => $mode === self::MODE_CUSTOM && ! empty($input['end_date']) ? (string) $input['end_date'] : null,
            'hidden_until' => $mode === self::MODE_HIDDEN && ! empty($input['hidden_until']) ? (string) $input['hidden_until'] : null,
            'show_regular_schedule' => (bool) ($input['show_regular_schedule'] ?? false),
            'updated_by_id' => $actor?->id,
            'updated_by_name' => $actor?->name ?? 'College Admin',
            'updated_at' => Carbon::now(self::TIMEZONE)->format('M j, Y g:i A'),
        ];

        TvSetting::updateOrCreate(
            ['key' => $this->settingKey($collegeId)],
            ['value' => json_encode($config)]
        );

        TvDisplayController::bustCache();

        return $config;
    }

    /**
     * Reset a college's Exam Week Banner setting back to Automatic mode.
     *
     * @return array<string, mixed>
     */
    public function resetToAutomatic(?int $collegeId, ?User $actor = null): array
    {
        $existing = $this->getRawConfig($collegeId);

        return $this->saveConfig($collegeId, [
            'mode' => self::MODE_AUTOMATIC,
            'exam_type' => 'Midterm',
            'banner_text' => '',
            'start_date' => null,
            'end_date' => null,
            'hidden_until' => null,
            'show_regular_schedule' => (bool) ($existing['show_regular_schedule'] ?? false),
        ], $actor);
    }

    /**
     * Resolve the live Exam Week Banner state & published exam schedule for a college on a Philippine date.
     *
     * @return array<string, mixed>
     */
    public function resolveForDisplay(?int $collegeId, ?Carbon $asOfManila = null): array
    {
        $today = ($asOfManila ? $asOfManila->copy()->setTimezone(self::TIMEZONE) : Carbon::now(self::TIMEZONE))->startOfDay();
        $config = $this->getRawConfig($collegeId);
        $effectiveMode = $config['mode'];
        $expiredOverride = false;

        // Auto-expire Custom or Hidden overrides once their end/until date has passed in Asia/Manila
        if ($effectiveMode === self::MODE_CUSTOM && ! empty($config['end_date'])) {
            $customEnd = Carbon::parse($config['end_date'], self::TIMEZONE)->startOfDay();
            if ($today->gt($customEnd)) {
                $effectiveMode = self::MODE_AUTOMATIC;
                $expiredOverride = true;
            }
        } elseif ($effectiveMode === self::MODE_HIDDEN && ! empty($config['hidden_until'])) {
            $hiddenUntil = Carbon::parse($config['hidden_until'], self::TIMEZONE)->startOfDay();
            if ($today->gt($hiddenUntil)) {
                $effectiveMode = self::MODE_AUTOMATIC;
                $expiredOverride = true;
            }
        }

        // Persist automatic fallback when an override has expired
        if ($expiredOverride) {
            $config['mode'] = self::MODE_AUTOMATIC;
            $config['start_date'] = null;
            $config['end_date'] = null;
            $config['hidden_until'] = null;
            $config['banner_text'] = '';
            TvSetting::updateOrCreate(
                ['key' => $this->settingKey($collegeId)],
                ['value' => json_encode($config)]
            );
        }

        $currentPeriod = AcademicPeriod::where('is_current', true)->first() ?? AcademicPeriod::latest('id')->first();

        $officialDates = [
            'academic_period_id' => $currentPeriod?->id,
            'academic_year' => $currentPeriod?->academic_year,
            'semester' => $currentPeriod?->semester,
            'midterm_start_date' => $currentPeriod?->midterm_start_date ? Carbon::parse($currentPeriod->midterm_start_date)->toDateString() : null,
            'midterm_end_date' => $currentPeriod?->midterm_end_date ? Carbon::parse($currentPeriod->midterm_end_date)->toDateString() : null,
            'final_start_date' => $currentPeriod?->final_start_date ? Carbon::parse($currentPeriod->final_start_date)->toDateString() : null,
            'final_end_date' => $currentPeriod?->final_end_date ? Carbon::parse($currentPeriod->final_end_date)->toDateString() : null,
        ];

        $isActive = false;
        $examType = null;
        $bannerText = null;
        $startDate = null;
        $endDate = null;

        if ($effectiveMode === self::MODE_CUSTOM) {
            if (! empty($config['start_date']) && ! empty($config['end_date'])) {
                $start = Carbon::parse($config['start_date'], self::TIMEZONE)->startOfDay();
                $end = Carbon::parse($config['end_date'], self::TIMEZONE)->startOfDay();
                if ($today->betweenIncluded($start, $end)) {
                    $isActive = true;
                    $examType = $config['exam_type'] ?: 'Midterm';
                    $bannerText = $config['banner_text'] !== ''
                        ? $config['banner_text']
                        : strtoupper($examType).' EXAM WEEK';
                    $startDate = $start->toDateString();
                    $endDate = $end->toDateString();
                }
            }
        } elseif ($effectiveMode === self::MODE_AUTOMATIC && $currentPeriod) {
            if ($officialDates['midterm_start_date'] && $officialDates['midterm_end_date']) {
                $mStart = Carbon::parse($officialDates['midterm_start_date'], self::TIMEZONE)->startOfDay();
                $mEnd = Carbon::parse($officialDates['midterm_end_date'], self::TIMEZONE)->startOfDay();
                if ($today->betweenIncluded($mStart, $mEnd)) {
                    $isActive = true;
                    $examType = 'Midterm';
                    $bannerText = 'MIDTERM EXAM WEEK';
                    $startDate = $mStart->toDateString();
                    $endDate = $mEnd->toDateString();
                }
            }

            if (! $isActive && $officialDates['final_start_date'] && $officialDates['final_end_date']) {
                $fStart = Carbon::parse($officialDates['final_start_date'], self::TIMEZONE)->startOfDay();
                $fEnd = Carbon::parse($officialDates['final_end_date'], self::TIMEZONE)->startOfDay();
                if ($today->betweenIncluded($fStart, $fEnd)) {
                    $isActive = true;
                    $examType = 'Final';
                    $bannerText = 'FINAL EXAM WEEK';
                    $startDate = $fStart->toDateString();
                    $endDate = $fEnd->toDateString();
                }
            }
        }

        $dateRangeLabel = ($startDate && $endDate) ? $this->formatDateRange($startDate, $endDate) : null;

        $examSchedules = [];
        if ($isActive && $examType) {
            $examSchedules = $this->getPublishedExamSchedules($collegeId, $currentPeriod?->id, $examType);
        }

        return [
            'is_active' => $isActive,
            'is_exam_week' => $isActive,
            'effective_mode' => $effectiveMode,
            'exam_type' => $examType,
            'banner_text' => $bannerText,
            'start_date' => $startDate,
            'end_date' => $endDate,
            'date_range_label' => $dateRangeLabel,
            'show_regular_schedule' => (bool) ($config['show_regular_schedule'] ?? false),
            'regular_schedule_label' => self::REGULAR_SCHEDULE_REFERENCE_LABEL,
            'exam_schedule_published' => count($examSchedules) > 0,
            'pending_message' => self::PENDING_EXAM_SCHEDULE_MESSAGE,
            'exam_schedules' => $examSchedules,
            'config' => $config,
            'official_dates' => $officialDates,
            'philippine_date' => $today->toDateString(),
        ];
    }

    /**
     * Fetch the latest published exam schedules for the college and exam period.
     *
     * @return array<int, array<string, mixed>>
     */
    protected function getPublishedExamSchedules(?int $collegeId, ?int $academicPeriodId, string $examType): array
    {
        $query = ExamSchedule::with(['faculty:id,first_name,last_name', 'program:id,code,college_id'])
            ->where(function ($q) use ($examType) {
                $q->whereRaw('LOWER(exam_type) = ?', [strtolower($examType)])
                    ->orWhereRaw('LOWER(exam_type) LIKE ?', ['%'.strtolower($examType).'%']);
            })
            ->where(function ($q) {
                $q->where('is_confirmed', true)
                    ->orWhereIn('status', ['Published', 'published', 'Confirmed', 'confirmed', 'Scheduled', 'scheduled', 'Conducted', 'conducted']);
            });

        if ($academicPeriodId) {
            $query->where(function ($q) use ($academicPeriodId) {
                $q->where('academic_period_id', $academicPeriodId)
                    ->orWhereNull('academic_period_id');
            });
        }

        if ($collegeId) {
            $programIds = Program::where('college_id', $collegeId)->pluck('id')->all();
            if (! empty($programIds)) {
                $query->where(function ($q) use ($programIds) {
                    $q->whereIn('program_id', $programIds)
                        ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $programIds));
                });
            }
        }

        return $query
            ->orderBy('exam_date')
            ->orderBy('start_time')
            ->get()
            ->map(function (ExamSchedule $es): array {
                $dateLabel = $es->exam_date ? Carbon::parse($es->exam_date)->format('M j, Y (D)') : 'TBD';
                $startLabel = $es->start_time ? Carbon::parse($es->start_time)->format('g:i A') : '';
                $endLabel = $es->end_time ? Carbon::parse($es->end_time)->format('g:i A') : '';
                $timeRange = ($startLabel && $endLabel) ? "{$startLabel} – {$endLabel}" : ($startLabel ?: 'TBD');
                $facultyName = $es->faculty
                    ? trim("{$es->faculty->first_name} {$es->faculty->last_name}")
                    : ($es->proctor_name ?: 'TBA');

                return [
                    'id' => $es->id,
                    'exam_date' => $es->exam_date ? Carbon::parse($es->exam_date)->toDateString() : null,
                    'exam_date_label' => $dateLabel,
                    'time_range' => $timeRange,
                    'course_code' => $es->course_code ?: 'COURSE',
                    'course_title' => $es->course_title ?: '',
                    'section' => $es->section ?: 'General',
                    'room_name' => $es->room_name ?: 'TBA',
                    'faculty_name' => $facultyName,
                    'program_code' => $es->program?->code,
                ];
            })
            ->values()
            ->all();
    }

    public function formatDateRange(string $startDate, string $endDate): string
    {
        $start = Carbon::parse($startDate, self::TIMEZONE);
        $end = Carbon::parse($endDate, self::TIMEZONE);

        if ($start->isSameDay($end)) {
            return $start->format('F j, Y');
        }
        if ($start->year === $end->year && $start->month === $end->month) {
            return $start->format('F j').' – '.$end->format('j, Y');
        }
        if ($start->year === $end->year) {
            return $start->format('M j').' – '.$end->format('M j, Y');
        }

        return $start->format('M j, Y').' – '.$end->format('M j, Y');
    }
}
