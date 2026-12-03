<?php

namespace App\Services;

use App\Jobs\SyncGoogleSheetsAttendanceJob;
use App\Models\AttendanceSourceSnapshot;
use App\Models\Faculty;
use App\Models\FacultyAttendance;
use App\Models\FacultyAttendanceSummary;
use Carbon\Carbon;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class GoogleSheetsAttendanceService
{
    public const DEFAULT_SPREADSHEET_ID = '15m7NI4joQRBi9X7gdpqkF7SRZFFn61wXMhv5EkfyBY0';

    public const DEFAULT_GID = '623072317';

    public const SYNC_STATUS_CACHE_KEY = 'officehub_gsheets_attendance_sync_status_v1';

    /**
     * Known faculty tab mapping for individual attendance pages.
     * Can also be dynamically discovered from sheet metadata.
     */
    public const FACULTY_TABS = [
        'Aguilar' => '2068465106',
        'Alba' => '636868907',
        'Arendain' => '2066902311',
        'Bacalso' => '1853306129',
        'Bahaya' => '1421370742',
        'Caniban' => '1212819527',
        'Estrebello' => '1360255923',
        'Menoza' => '1400613471',
        'Millan' => '673730953',
        'Montoya' => '1627176077',
        'Noval' => '1171254892',
        'Oriente' => '1211507713',
        'Origines' => '550505925',
        'Panaligan H.' => '807326386',
        'Panaligan K.' => '1571286000',
        'Pansacala' => '1079694552',
        'Perito' => '1697293234',
        'Rehang' => '64647300',
        'Restauro' => '595293812',
        'Robinos' => '1856665457',
        'Roxas' => '1540174239',
        'Surdella' => '1463653870',
        'Villegas' => '1653393116',
        'Sumandig' => '1445365301',
        'Tangob' => '604990796',
        'Vicente' => '888142096',
        'Sayadi' => '1520736945',
    ];

    /**
     * Get the synchronization status metadata for Google Sheets Attendance.
     *
     * @return array{last_synced_at: ?string, is_stale: bool, status: string, last_error: ?string, synced_records: int, synced_summaries: int}
     */
    public function getSyncStatus(): array
    {
        $cached = Cache::get(self::SYNC_STATUS_CACHE_KEY);
        $lastSync = Cache::get('faculty_attendance_last_sync');

        if (! is_array($cached)) {
            return [
                'last_synced_at' => $lastSync ? Carbon::parse($lastSync)->format('M d, Y h:i A') : null,
                'is_stale' => ! $lastSync || Carbon::parse($lastSync)->diffInMinutes(now()) > 15,
                'status' => $lastSync ? 'ok' : 'idle',
                'last_error' => null,
                'synced_records' => 0,
                'synced_summaries' => 0,
            ];
        }

        $timestamp = (int) ($cached['timestamp'] ?? 0);
        $isStale = (time() - $timestamp) > 900; // 15 minutes

        return [
            'last_synced_at' => $lastSync ? Carbon::parse($lastSync)->format('M d, Y h:i A') : ($cached['last_synced_at'] ?? null),
            'is_stale' => $isStale,
            'status' => $cached['status'] ?? 'ok',
            'last_error' => $cached['last_error'] ?? null,
            'synced_records' => (int) ($cached['synced_records'] ?? 0),
            'synced_summaries' => (int) ($cached['synced_summaries'] ?? 0),
        ];
    }

    /**
     * Queue a non-blocking background synchronization job if stale and not already queued.
     */
    public function queueSyncIfStale(): void
    {
        $status = $this->getSyncStatus();
        $isEmpty = FacultyAttendanceSummary::count() === 0 && FacultyAttendance::count() === 0;

        if (! $status['is_stale'] && ! $isEmpty) {
            return;
        }

        $dispatchGuardKey = 'officehub_gsheets_attendance_sync_queued';
        if (Cache::has($dispatchGuardKey)) {
            return;
        }

        Cache::put($dispatchGuardKey, true, 900);

        $previous = Cache::get(self::SYNC_STATUS_CACHE_KEY, []);
        Cache::put(self::SYNC_STATUS_CACHE_KEY, array_merge(is_array($previous) ? $previous : [], [
            'status' => $previous['status'] ?? 'syncing',
            'timestamp' => time(),
            'last_error' => $previous['last_error'] ?? null,
        ]), 3600);

        SyncGoogleSheetsAttendanceJob::dispatch();
    }

    /**
     * Synchronize faculty attendance from Google Sheets.
     *
     * @return array{success: bool, message: string, synced_records: int, synced_summaries: int}
     */
    public function sync(string $spreadsheetId = self::DEFAULT_SPREADSHEET_ID, string $gid = self::DEFAULT_GID): array
    {
        try {
            $facultyMap = Faculty::all()->mapWithKeys(function (Faculty $faculty) {
                $keys = [
                    strtolower(trim($faculty->last_name)) => $faculty->id,
                    strtolower(trim($faculty->first_name.' '.$faculty->last_name)) => $faculty->id,
                ];
                foreach ($faculty->getSpreadsheetAliasesList() as $alias) {
                    $keys[strtolower(trim($alias))] = $faculty->id;
                }

                return $keys;
            })->all();

            $parsedSessions = [];
            $syncBatchId = (string) Str::uuid();
            $stagingSnapshots = [];

            // 1. Fetch Primary Lab Sheet (sessions across rooms and schedules)
            $labUrl = "https://docs.google.com/spreadsheets/d/{$spreadsheetId}/export?format=csv&gid={$gid}";
            $labResponse = Http::withoutVerifying()->connectTimeout(4)->timeout(10)->get($labUrl);

            if ($labResponse->successful()) {
                $lines = explode("\n", $labResponse->body());
                $currentWeekLabel = 'August 10-14, 2026';

                foreach ($lines as $lineIndex => $line) {
                    $row = str_getcsv($line);
                    if (empty($row)) {
                        continue;
                    }

                    $cell1 = trim($row[1] ?? '');
                    if (preg_match('/(August|September|October|November|December|January|February)\s+\d+-\d+/i', $cell1)) {
                        $currentWeekLabel = $cell1.', 2026';
                    }

                    $dayOffsets = [
                        ['day' => 'Monday', 'date' => 2, 'time' => 3, 'instructor' => 4, 'status' => 5, 'late' => 6],
                        ['day' => 'Tuesday', 'date' => 10, 'time' => 11, 'instructor' => 12, 'status' => 13, 'late' => 14],
                        ['day' => 'Wednesday', 'date' => 18, 'time' => 19, 'instructor' => 20, 'status' => 21, 'late' => 22],
                        ['day' => 'Thursday', 'date' => 26, 'time' => 27, 'instructor' => 28, 'status' => 29, 'late' => 30],
                        ['day' => 'Friday', 'date' => 34, 'time' => 35, 'instructor' => 36, 'status' => 37, 'late' => 38],
                    ];

                    foreach ($dayOffsets as $offset) {
                        $dateStr = trim($row[$offset['date']] ?? '');
                        $timeStr = trim($row[$offset['time']] ?? '');
                        $instructorStr = trim($row[$offset['instructor']] ?? '');
                        $statusStr = trim($row[$offset['status']] ?? '');
                        $lateStr = trim($row[$offset['late']] ?? '');

                        if (preg_match('/^\d{1,2}\/\d{1,2}\/\d{2,4}$/', $dateStr) && $timeStr !== '' && $instructorStr !== '') {
                            try {
                                $parsedDate = Carbon::createFromFormat('m/d/y', $dateStr)->format('Y-m-d');
                            } catch (\Exception $e) {
                                try {
                                    $parsedDate = Carbon::parse($dateStr)->format('Y-m-d');
                                } catch (\Exception) {
                                    $parsedDate = '2026-08-10';
                                }
                            }

                            $cleanStatus = ucfirst(strtolower($statusStr ?: 'Present'));
                            if ($cleanStatus === 'Break' || $instructorStr === 'Break') {
                                continue;
                            }

                            $lateMins = is_numeric($lateStr) ? (int) $lateStr : 0;
                            if ($lateMins > 0 && $cleanStatus === 'Present') {
                                $cleanStatus = 'Late';
                            }

                            $facultyId = $this->resolveFacultyId($instructorStr, $facultyMap);
                            $durationMinutes = FacultyAttendanceComputationService::parseDurationMinutes($timeStr);
                            $primaryStatus = FacultyAttendanceComputationService::normalizePrimaryStatus($cleanStatus);

                            // Staging Snapshot Audit Entry
                            $rowHash = hash('sha256', "lab_{$parsedDate}_{$timeStr}_{$instructorStr}_{$cleanStatus}_{$lateMins}");
                            $stagingSnapshots[] = [
                                'source_sheet_id' => $spreadsheetId,
                                'source_tab' => 'Primary Lab Sheet',
                                'source_row_number' => $lineIndex + 1,
                                'row_hash' => $rowHash,
                                'raw_instructor_name' => $instructorStr,
                                'matched_faculty_id' => $facultyId,
                                'match_status' => $facultyId ? 'matched' : 'unmatched',
                                'raw_date' => $parsedDate,
                                'raw_time_slot' => $timeStr,
                                'raw_room' => 'CHS',
                                'raw_status' => $statusStr,
                                'raw_late_minutes' => $lateMins,
                                'raw_payload' => $row,
                                'sync_batch_id' => $syncBatchId,
                                'has_anomaly' => $lateMins > $durationMinutes,
                                'anomaly_reason' => $lateMins > $durationMinutes ? 'Late minutes exceed scheduled session duration' : null,
                                'synced_at' => Carbon::now(),
                            ];

                            $parsedSessions[] = [
                                'faculty_id' => $facultyId,
                                'instructor_name' => $instructorStr,
                                'session_date' => $parsedDate,
                                'day_of_week' => $offset['day'],
                                'time_slot' => $timeStr,
                                'scheduled_duration_minutes' => $durationMinutes,
                                'delivered_minutes' => in_array($primaryStatus, ['present', 'late']) ? max(0, $durationMinutes - $lateMins) : 0,
                                'primary_status' => $primaryStatus,
                                'room' => 'CHS',
                                'week_label' => $currentWeekLabel,
                                'status' => $cleanStatus,
                                'late_minutes' => $lateMins,
                                'academic_year' => 'AY 2026–2027',
                                'semester' => '1st Semester',
                                'source' => 'Google Sheets',
                            ];
                        }
                    }
                }
            }

            // 2. Discover faculty tabs if possible from workbook HTML or fall back to known tabs
            $facultyTabs = $this->discoverFacultyTabs($spreadsheetId);

            // 3. Parallel fetch all individual faculty tabs to extract all months (August, September, October, November, etc.)
            $tabContents = $this->fetchTabsInParallel($spreadsheetId, $facultyTabs);

            // Canonical tab-to-faculty fallback mapping
            $tabToFacultyId = [
                'Aguilar' => 35,
                'Alba' => 14,
                'Arendain' => 18,
                'Bacalso' => null,
                'Bahaya' => 36,
                'Caniban' => 9,
                'Estrebello' => 15,
                'Menoza' => 11,
                'Millan' => 6,
                'Montoya' => 23,
                'Noval' => 38,
                'Oriente' => 10,
                'Origines' => 1,
                'Panaligan H.' => 13,
                'Panaligan K.' => 12,
                'Pansacala' => 16,
                'Perito' => 3,
                'Rehang' => 22,
                'Restauro' => 37,
                'Robinos' => null,
                'Roxas' => 2,
                'Surdella' => 24,
                'Villegas' => 17,
                'Sumandig' => 20,
                'Tangob' => 5,
                'Vicente' => 46,
                'Sayadi' => 19,
            ];

            $allFacultyModels = Faculty::with('program')->get()->keyBy('id');

            foreach ($tabContents as $tabName => $csvContent) {
                if (empty($csvContent)) {
                    continue;
                }

                $tabLines = explode("\n", $csvContent);
                $row0 = str_getcsv($tabLines[0] ?? '');
                $rawInstructor = trim($row0[0] ?? '');

                // Resolve Faculty Model
                $facultyId = $tabToFacultyId[$tabName] ?? ($this->resolveFacultyId($rawInstructor, $facultyMap) ?? $this->resolveFacultyId($tabName, $facultyMap));
                $facultyModel = $facultyId && isset($allFacultyModels[$facultyId]) ? $allFacultyModels[$facultyId] : null;

                // Canonical instructor name: "Firstname Lastname" from Faculty table if linked, else rawInstructor or tabName
                if ($facultyModel) {
                    $instructorName = "{$facultyModel->first_name} {$facultyModel->last_name}";
                } elseif ($rawInstructor !== '' && ! str_contains(strtolower($rawInstructor), 'history') && ! str_contains(strtolower($rawInstructor), 'laboratory')) {
                    $instructorName = $rawInstructor;
                } else {
                    $instructorName = $tabName;
                }

                // Parse Statistics by Month (columns 17 - 26)
                for ($r = 1; $r < min(14, count($tabLines)); $r++) {
                    $row = str_getcsv($tabLines[$r]);
                    $monthName = trim($row[17] ?? '');

                    if (in_array(strtolower($monthName), ['august', 'september', 'october', 'november', 'december', 'january', 'february', 'march', 'april', 'may'])) {
                        $periodLabel = ucfirst(strtolower($monthName)).' 2026';

                        $present = (int) ($row[18] ?? 0);
                        $absent = (int) ($row[19] ?? 0);
                        $late = (int) ($row[20] ?? 0);
                        $online = (int) ($row[21] ?? 0);
                        $others = (int) ($row[22] ?? 0);
                        $onLeave = (int) ($row[23] ?? 0);
                        $subInsert = (int) ($row[24] ?? 0);
                        $totalLateMins = (int) ($row[26] ?? 0);

                        $totalScheduled = $present + $absent + $online + $others + $onLeave;
                        $rate = $totalScheduled > 0 ? round(($present / $totalScheduled) * 100, 2) : 100.0;

                        // Check Anomaly: e.g. impossible sum
                        $hasAnomaly = ($present + $absent + $late) > ($totalScheduled * 2);

                        $stagingSnapshots[] = [
                            'source_sheet_id' => $spreadsheetId,
                            'source_tab' => $tabName,
                            'source_row_number' => $r + 1,
                            'row_hash' => hash('sha256', "monthly_{$tabName}_{$periodLabel}_{$totalScheduled}_{$present}"),
                            'raw_instructor_name' => $instructorName,
                            'matched_faculty_id' => $facultyId,
                            'match_status' => $facultyId ? 'matched' : 'unmatched',
                            'raw_status' => 'Monthly Summary',
                            'raw_late_minutes' => $totalLateMins,
                            'raw_scheduled_count' => $totalScheduled,
                            'raw_present_count' => $present,
                            'raw_late_count' => $late,
                            'raw_absent_count' => $absent,
                            'raw_payload' => $row,
                            'sync_batch_id' => $syncBatchId,
                            'has_anomaly' => $hasAnomaly,
                            'anomaly_reason' => $hasAnomaly ? 'Discrepant totals in monthly sheet counts' : null,
                            'synced_at' => Carbon::now(),
                        ];

                        // Compute minute-based metrics as primary baseline (90 mins per standard session)
                        $scheduledMinutes = $totalScheduled * 90;
                        $leaveMinutes = $onLeave * 90;
                        $excludedMinutes = $leaveMinutes;
                        $eligibleMinutes = max(0, $scheduledMinutes - $excludedMinutes);
                        $attendedMinutes = $present * 90;
                        $unexcusedAbsentMinutes = $absent * 90;
                        $makeUpReqMinutes = $unexcusedAbsentMinutes + $leaveMinutes;
                        $makeUpCompMinutes = 0;

                        $scheduledHours = round($scheduledMinutes / 60, 2);
                        $leaveHours = round($leaveMinutes / 60, 2);
                        $eligibleHours = round($eligibleMinutes / 60, 2);
                        $attendedHours = round($attendedMinutes / 60, 2);
                        $unexcusedAbsentHours = round($unexcusedAbsentMinutes / 60, 2);

                        // Denominator-safe rates
                        $attendanceCoverage = $eligibleMinutes > 0
                            ? min(100.0, round(($attendedMinutes / $eligibleMinutes) * 100, 2))
                            : null;

                        $onTimeRate = $present > 0
                            ? min(100.0, round((($present - $late) / $present) * 100, 2))
                            : null;

                        $instructionalCompletion = $scheduledMinutes > 0
                            ? min(100.0, round((($attendedMinutes + $makeUpCompMinutes) / $scheduledMinutes) * 100, 2))
                            : null;

                        $makeUpCompletion = $makeUpReqMinutes > 0
                            ? min(100.0, round(($makeUpCompMinutes / $makeUpReqMinutes) * 100, 2))
                            : null;

                        // Key by tabName and periodLabel to avoid duplicates across months
                        $key = $tabName.'_'.$periodLabel;
                        $parsedMonthlySummaries[$key] = [
                            'faculty_id' => $facultyId,
                            'instructor_name' => $instructorName,
                            'period_type' => 'monthly',
                            'period_label' => $periodLabel,
                            'present_count' => $present,
                            'absent_count' => $absent,
                            'late_count' => $late,
                            'online_count' => $online,
                            'others_count' => $others,
                            'on_leave_count' => $onLeave,
                            'sub_insert_count' => $subInsert,
                            'total_late_minutes' => $totalLateMins,
                            'scheduled_sessions' => $totalScheduled,
                            'attendance_rate' => $rate,
                            'scheduled_minutes' => $scheduledMinutes,
                            'excluded_minutes' => $excludedMinutes,
                            'eligible_minutes' => $eligibleMinutes,
                            'attended_minutes' => $attendedMinutes,
                            'approved_leave_minutes' => $leaveMinutes,
                            'unexcused_absent_minutes' => $unexcusedAbsentMinutes,
                            'late_sessions_count' => $late,
                            'make_up_required_minutes' => $makeUpReqMinutes,
                            'make_up_completed_minutes' => $makeUpCompMinutes,
                            'total_scheduled_hours' => $scheduledHours,
                            'eligible_scheduled_hours' => $eligibleHours,
                            'attended_hours' => $attendedHours,
                            'approved_leave_hours' => $leaveHours,
                            'unexcused_absent_hours' => $unexcusedAbsentHours,
                            'make_up_required_hours' => round($makeUpReqMinutes / 60, 2),
                            'make_up_completed_hours' => 0,
                            'attendance_coverage_rate' => $attendanceCoverage,
                            'on_time_rate' => $onTimeRate,
                            'make_up_completion_rate' => $makeUpCompletion,
                            'instructional_completion_rate' => $instructionalCompletion,
                            'is_rank_eligible' => $eligibleMinutes >= 720,
                            'academic_year' => 'AY 2026–2027',
                            'semester' => '1st Semester',
                        ];
                    }

                    // Also check Weekly Breakdown on this tab (columns 31-41)
                    $weekName = trim($row[31] ?? '');
                    if ($weekName !== '' && ! in_array(strtolower($weekName), ['week', 'present'])) {
                        $wDate = trim($row[32] ?? '');
                        $weekLabel = $weekName;
                        if ($wDate !== '') {
                            $weekLabel = "{$weekName} ({$wDate})";
                        }

                        $wPresent = (int) ($row[33] ?? 0);
                        $wAbsent = (int) ($row[34] ?? 0);
                        $wLate = (int) ($row[35] ?? 0);
                        $wOnline = (int) ($row[36] ?? 0);
                        $wOthers = (int) ($row[37] ?? 0);
                        $wOnLeave = (int) ($row[38] ?? 0);
                        $wSubInsert = (int) ($row[39] ?? 0);
                        $wLateMins = (int) ($row[41] ?? 0);

                        $wScheduled = $wPresent + $wAbsent + $wOnline + $wOthers + $wOnLeave;
                        $wRate = $wScheduled > 0 ? round(($wPresent / $wScheduled) * 100, 2) : 100.0;

                        $wScheduledMins = $wScheduled * 90;
                        $wLeaveMins = $wOnLeave * 90;
                        $wExcludedMins = $wLeaveMins;
                        $wEligibleMins = max(0, $wScheduledMins - $wExcludedMins);
                        $wAttendedMins = $wPresent * 90;
                        $wAbsentMins = $wAbsent * 90;
                        $wMakeUpReqMins = $wAbsentMins + $wLeaveMins;
                        $wMakeUpCompMins = 0;

                        $wScheduledHours = round($wScheduledMins / 60, 2);
                        $wLeaveHours = round($wLeaveMins / 60, 2);
                        $wEligibleHours = round($wEligibleMins / 60, 2);
                        $wAttendedHours = round($wAttendedMins / 60, 2);
                        $wAbsentHours = round($wAbsentMins / 60, 2);

                        $wCoverage = $wEligibleMins > 0
                            ? min(100.0, round(($wAttendedMins / $wEligibleMins) * 100, 2))
                            : null;

                        $wOnTime = $wPresent > 0
                            ? min(100.0, round((($wPresent - $wLate) / $wPresent) * 100, 2))
                            : null;

                        $wCompletion = $wScheduledMins > 0
                            ? min(100.0, round((($wAttendedMins + $wMakeUpCompMins) / $wScheduledMins) * 100, 2))
                            : null;

                        $wMakeUpComp = $wMakeUpReqMins > 0
                            ? min(100.0, round(($wMakeUpCompMins / $wMakeUpReqMins) * 100, 2))
                            : null;

                        $wKey = $tabName.'_'.$weekLabel;
                        $parsedMonthlySummaries[$wKey] = [
                            'faculty_id' => $facultyId,
                            'instructor_name' => $instructorName,
                            'period_type' => 'weekly',
                            'period_label' => $weekLabel,
                            'present_count' => $wPresent,
                            'absent_count' => $wAbsent,
                            'late_count' => $wLate,
                            'online_count' => $wOnline,
                            'others_count' => $wOthers,
                            'on_leave_count' => $wOnLeave,
                            'sub_insert_count' => $wSubInsert,
                            'total_late_minutes' => $wLateMins,
                            'scheduled_sessions' => $wScheduled,
                            'attendance_rate' => $wRate,
                            'scheduled_minutes' => $wScheduledMins,
                            'excluded_minutes' => $wExcludedMins,
                            'eligible_minutes' => $wEligibleMins,
                            'attended_minutes' => $wAttendedMins,
                            'approved_leave_minutes' => $wLeaveMins,
                            'unexcused_absent_minutes' => $wAbsentMins,
                            'late_sessions_count' => $wLate,
                            'make_up_required_minutes' => $wMakeUpReqMins,
                            'make_up_completed_minutes' => $wMakeUpCompMins,
                            'total_scheduled_hours' => $wScheduledHours,
                            'eligible_scheduled_hours' => $wEligibleHours,
                            'attended_hours' => $wAttendedHours,
                            'approved_leave_hours' => $wLeaveHours,
                            'unexcused_absent_hours' => $wAbsentHours,
                            'make_up_required_hours' => round($wMakeUpReqMins / 60, 2),
                            'make_up_completed_hours' => 0,
                            'attendance_coverage_rate' => $wCoverage,
                            'on_time_rate' => $wOnTime,
                            'make_up_completion_rate' => $wMakeUpComp,
                            'instructional_completion_rate' => $wCompletion,
                            'is_rank_eligible' => $wEligibleMins >= 180,
                            'academic_year' => 'AY 2026–2027',
                            'semester' => '1st Semester',
                        ];
                    }
                }

                // 4. Parse History sessions from individual faculty tab (columns 3-9)
                for ($r = 2; $r < count($tabLines); $r++) {
                    $row = str_getcsv($tabLines[$r]);
                    $hRoom = trim($row[3] ?? '');
                    $hDateStr = trim($row[4] ?? '');
                    $hTime = trim($row[5] ?? '');
                    $hStatus = trim($row[6] ?? '');
                    $hSub = trim($row[7] ?? '');
                    $hLate = trim($row[8] ?? '');
                    $hDay = trim($row[9] ?? '');

                    if ($hDateStr !== '' && $hTime !== '' && preg_match('/^\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}$/', $hDateStr)) {
                        try {
                            $hDate = Carbon::parse(str_replace('-', '/', $hDateStr))->format('Y-m-d');
                        } catch (\Exception) {
                            continue;
                        }

                        $cleanStatus = ucfirst(strtolower($hStatus ?: 'Present'));
                        $lateM = is_numeric($hLate) ? (int) $hLate : 0;
                        if ($lateM > 0 && $cleanStatus === 'Present') {
                            $cleanStatus = 'Late';
                        }

                        $carbonDate = Carbon::parse($hDate);
                        $weekNumber = $carbonDate->weekOfMonth;
                        $monthName = $carbonDate->format('F');
                        $hWeekLabel = "{$monthName} Week {$weekNumber}";

                        $durationMinutes = FacultyAttendanceComputationService::parseDurationMinutes($hTime);
                        $primaryStatus = FacultyAttendanceComputationService::normalizePrimaryStatus($cleanStatus);

                        $stagingSnapshots[] = [
                            'source_sheet_id' => $spreadsheetId,
                            'source_tab' => $tabName,
                            'source_row_number' => $r + 1,
                            'row_hash' => hash('sha256', "history_{$tabName}_{$hDate}_{$hTime}_{$cleanStatus}_{$lateM}"),
                            'raw_instructor_name' => $instructorName,
                            'matched_faculty_id' => $facultyId,
                            'match_status' => $facultyId ? 'matched' : 'unmatched',
                            'raw_date' => $hDate,
                            'raw_time_slot' => $hTime,
                            'raw_room' => $hRoom,
                            'raw_status' => $hStatus,
                            'raw_late_minutes' => $lateM,
                            'raw_payload' => $row,
                            'sync_batch_id' => $syncBatchId,
                            'has_anomaly' => $lateM > $durationMinutes,
                            'anomaly_reason' => $lateM > $durationMinutes ? 'Late minutes exceed scheduled session duration' : null,
                            'synced_at' => Carbon::now(),
                        ];

                        $parsedSessions[] = [
                            'faculty_id' => $facultyId,
                            'instructor_name' => $instructorName,
                            'session_date' => $hDate,
                            'day_of_week' => $hDay ?: $carbonDate->format('l'),
                            'time_slot' => $hTime,
                            'scheduled_duration_minutes' => $durationMinutes,
                            'delivered_minutes' => in_array($primaryStatus, ['present', 'late']) ? max(0, $durationMinutes - $lateM) : 0,
                            'primary_status' => $primaryStatus,
                            'room' => $hRoom,
                            'week_label' => $hWeekLabel,
                            'status' => $cleanStatus,
                            'late_minutes' => $lateM,
                            'substitute_faculty' => $hSub,
                            'academic_year' => 'AY 2026–2027',
                            'semester' => '1st Semester',
                            'source' => "Google Sheets ({$tabName})",
                        ];
                    }
                }
            }

            // Database Upsert Transaction
            DB::transaction(function () use ($parsedSessions, $parsedMonthlySummaries, $stagingSnapshots) {
                // 1. Save immutable source snapshot staging records (in chunks)
                foreach (array_chunk($stagingSnapshots, 200) as $chunk) {
                    AttendanceSourceSnapshot::insert($chunk);
                }

                // 2. Upsert daily session records
                foreach ($parsedSessions as $session) {
                    FacultyAttendance::updateOrCreate(
                        [
                            'instructor_name' => $session['instructor_name'],
                            'session_date' => $session['session_date'],
                            'time_slot' => $session['time_slot'],
                        ],
                        $session
                    );
                }

                // 3. Clean and replace summaries ONLY if valid summaries were parsed (prevents wiping local snapshots on network failure)
                if (! empty($parsedMonthlySummaries)) {
                    FacultyAttendanceSummary::query()->delete();
                    foreach ($parsedMonthlySummaries as $summary) {
                        FacultyAttendanceSummary::create($summary);
                    }
                }
            });

            if (empty($parsedSessions) && empty($parsedMonthlySummaries)) {
                Cache::put(self::SYNC_STATUS_CACHE_KEY, [
                    'status' => 'offline_snapshot',
                    'last_error' => 'Google Sheets returned no reachable data; preserved existing local snapshot.',
                    'timestamp' => time(),
                ], 3600);

                return [
                    'success' => false,
                    'message' => 'Google Sheets was unreachable or returned empty data. Preserved existing local attendance snapshot.',
                    'synced_records' => 0,
                    'synced_summaries' => 0,
                ];
            }

            Cache::put('faculty_attendance_last_sync', Carbon::now()->toIso8601String(), 86400);
            Cache::put(self::SYNC_STATUS_CACHE_KEY, [
                'status' => 'ok',
                'last_error' => null,
                'timestamp' => time(),
                'synced_records' => count($parsedSessions),
                'synced_summaries' => count($parsedMonthlySummaries),
            ], 3600);

            return [
                'success' => true,
                'message' => 'Faculty attendance synchronized successfully across all months and tabs.',
                'synced_records' => count($parsedSessions),
                'synced_summaries' => count($parsedMonthlySummaries),
                'staged_snapshots' => count($stagingSnapshots),
                'batch_id' => $syncBatchId,
            ];
        } catch (\Throwable $e) {
            Log::error('GoogleSheetsAttendanceService sync error: '.$e->getMessage(), [
                'trace' => $e->getTraceAsString(),
            ]);

            return [
                'success' => false,
                'message' => 'Sync failed: '.$e->getMessage(),
                'synced_records' => 0,
                'synced_summaries' => 0,
            ];
        }
    }

    /**
     * Discover faculty tab names and GIDs from Google Sheets HTML (cached for 1 hour).
     *
     * @return array<string, string>
     */
    private function discoverFacultyTabs(string $spreadsheetId): array
    {
        return Cache::remember("officehub_gsheets_faculty_tabs_{$spreadsheetId}", 3600, function () use ($spreadsheetId): array {
            try {
                $url = "https://docs.google.com/spreadsheets/d/{$spreadsheetId}/edit";
                $response = Http::withoutVerifying()->connectTimeout(4)->timeout(8)->get($url);

                if ($response->successful()) {
                    $html = $response->body();
                    $pos = strpos($html, '"topsnapshot"');
                    if ($pos !== false) {
                        $snippet = substr($html, $pos, 45000);
                        preg_match_all('/\\\\\"(\d+)\\\\\",\[\{\\\\\"1\\\\\":\[\[\d+,\d+,\\\\\"([^\\\\\"]+)\\\\\"\]/', $snippet, $matches, PREG_SET_ORDER);

                        $tabs = [];
                        foreach ($matches as $m) {
                            $gid = $m[1];
                            $title = $m[2];

                            // Exclude summary and lab sheets, keep individual faculty sheets
                            if (! in_array(strtolower($title), ['summary', 'lab-chs', 'lab-com1', 'clr_1', 'clr_2', 'clr_3', 'clr_4', 'clr_5'])) {
                                $tabs[$title] = $gid;
                            }
                        }

                        if (! empty($tabs)) {
                            return $tabs;
                        }
                    }
                }
            } catch (\Throwable $e) {
                Log::warning('Could not dynamically discover Google Sheets tabs: '.$e->getMessage());
            }

            return self::FACULTY_TABS;
        });
    }

    /**
     * Fetch multiple CSV tabs concurrently using Http::pool in controlled batches.
     *
     * @param  array<string, string>  $tabs
     * @return array<string, string>
     */
    private function fetchTabsInParallel(string $spreadsheetId, array $tabs): array
    {
        $results = [];

        foreach (array_chunk($tabs, 15, true) as $batch) {
            try {
                $responses = Http::pool(function (Pool $pool) use ($spreadsheetId, $batch) {
                    $requests = [];
                    foreach ($batch as $name => $gid) {
                        $url = "https://docs.google.com/spreadsheets/d/{$spreadsheetId}/export?format=csv&gid={$gid}";
                        $requests[] = $pool->as($name)
                            ->withoutVerifying()
                            ->connectTimeout(3)
                            ->timeout(6)
                            ->retry(1, 200, throw: false)
                            ->get($url);
                    }

                    return $requests;
                });

                foreach ($batch as $name => $gid) {
                    $response = $responses[$name] ?? null;
                    if ($response instanceof Response && $response->successful() && strlen($response->body()) > 100) {
                        $results[$name] = $response->body();
                    } else {
                        $results[$name] = '';
                    }
                }
            } catch (\Throwable $e) {
                Log::warning('Batch fetch of Google Sheets attendance tabs failed: '.$e->getMessage());
                foreach ($batch as $name => $gid) {
                    $results[$name] = $results[$name] ?? '';
                }
            }
        }

        return $results;
    }

    private function resolveFacultyId(string $name, array $map): ?int
    {
        $clean = strtolower(trim($name));
        if (isset($map[$clean])) {
            return $map[$clean];
        }

        // Try extracting last name if "Lastname, Firstname" format
        if (str_contains($clean, ',')) {
            $parts = explode(',', $clean);
            $lastName = trim($parts[0]);
            if (isset($map[$lastName])) {
                return $map[$lastName];
            }
        }

        foreach ($map as $key => $id) {
            if (str_contains($key, $clean) || str_contains($clean, $key)) {
                return $id;
            }
        }

        return null;
    }
}
