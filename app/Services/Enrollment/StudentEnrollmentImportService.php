<?php

namespace App\Services\Enrollment;

use App\Http\Controllers\TvDisplayController;
use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\Program;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\StudentEnrollmentImport;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class StudentEnrollmentImportService
{
    public const CAMPUS_MAIN = 'Main Campus';

    public const CAMPUS_STA_CRUZ = 'Sta. Cruz Campus';

    public const CAMPUS_COMBINED = 'Combined';

    /**
     * Parse and validate a Registrar CSV upload and return a structured preview + token.
     *
     * @return array<string, mixed>
     */
    public function preview(UploadedFile $file, AcademicPeriod $period, string $selectedCampus): array
    {
        $rawContent = (string) file_get_contents($file->getRealPath());
        $rawContent = preg_replace('/^\xEF\xBB\xBF/', '', $rawContent) ?? $rawContent;
        $lines = preg_split('/\r\n|\r|\n/', $rawContent) ?: [];

        $headerRowIndex = null;
        $headers = [];
        $preambleLines = [];

        foreach ($lines as $idx => $line) {
            if (trim($line) === '') {
                continue;
            }
            $cols = str_getcsv($line);
            $firstCell = strtoupper(trim((string) ($cols[0] ?? '')));
            if ($firstCell === 'IDNO' || $firstCell === 'ID NO' || $firstCell === 'STUDENT ID') {
                $headerRowIndex = $idx;
                $headers = array_map(fn ($h) => $this->normalizeHeader((string) $h), $cols);
                break;
            }
            $preambleLines[] = trim($line);
        }

        if ($headerRowIndex === null) {
            return [
                'ok' => false,
                'fatal_error' => 'Could not detect a header row beginning with IDNO in the uploaded CSV file.',
            ];
        }

        $colIndex = array_flip($headers);
        $hasCampusCol = isset($colIndex['campus']);
        if ($selectedCampus === self::CAMPUS_COMBINED && ! $hasCampusCol) {
            return [
                'ok' => false,
                'fatal_error' => 'Combined campus import requires a Campus column on every student row.',
            ];
        }

        $preambleText = implode(' ', $preambleLines);
        $detectedPeriodLabel = $this->detectPeriodFromText($preambleText);
        $detectedCampusLabel = $this->detectCampusFromText($preambleText);

        $periodMismatch = false;
        if ($detectedPeriodLabel !== null) {
            $expectedYear = strtolower(trim((string) $period->academic_year));
            $expectedSem = strtolower(trim((string) $period->semester));
            $detLower = strtolower($detectedPeriodLabel);
            if ($expectedYear !== '' && ! str_contains($detLower, str_replace(['–', '—'], '-', $expectedYear)) && ! str_contains(str_replace(['–', '—'], '-', $detLower), str_replace(['–', '—'], '-', $expectedYear))) {
                $periodMismatch = true;
            }
            if ($expectedSem !== '') {
                $semDigit = str_contains($expectedSem, '1') ? '1' : (str_contains($expectedSem, '2') ? '2' : (str_contains($expectedSem, 'sum') ? 'sum' : ''));
                if ($semDigit !== '' && ! str_contains($detLower, $semDigit)) {
                    $periodMismatch = true;
                }
            }
        }

        $campusMismatch = false;
        if ($selectedCampus !== self::CAMPUS_COMBINED && $detectedCampusLabel !== null && $detectedCampusLabel !== $selectedCampus) {
            $campusMismatch = true;
        }

        $collegesByCode = College::all()->keyBy(fn (College $c) => strtoupper(trim((string) ($c->acronym ?: $c->code))));
        $collegesByCodeAlt = College::all()->keyBy(fn (College $c) => strtoupper(trim((string) $c->code)));
        $programsByCode = Program::all()->keyBy(fn (Program $p) => strtoupper(trim((string) $p->code)));

        $existingStudents = Student::all()->keyBy('idno');
        $existingTermEnrollments = StudentEnrollment::with('student')
            ->where('academic_period_id', $period->id)
            ->get();
        $existingByIdnoCampus = [];
        $existingByIdnoAnyCampus = [];
        foreach ($existingTermEnrollments as $en) {
            if (! $en->student) {
                continue;
            }
            $existingByIdnoCampus[$en->student->idno.'||'.$en->campus] = $en;
            $existingByIdnoAnyCampus[$en->student->idno][] = $en;
        }

        $seenInFile = [];
        $validRows = [];
        $errors = [];
        $duplicates = [];
        $changes = [];
        $crossCampusConflicts = [];
        $newStudentsCount = 0;
        $newEnrollmentsCount = 0;
        $updatedCount = 0;
        $totalDataRows = 0;

        for ($i = $headerRowIndex + 1; $i < count($lines); $i++) {
            $rawLine = $lines[$i];
            if (trim($rawLine) === '') {
                continue;
            }
            $cols = str_getcsv($rawLine);
            $idno = trim((string) ($cols[$colIndex['idno'] ?? 0] ?? ''));
            if ($idno === '') {
                continue;
            }
            $totalDataRows++;
            $rowNum = $i + 1;

            $genderRaw = strtoupper(trim((string) ($cols[$colIndex['gender'] ?? -1] ?? '')));
            $birthdateRaw = trim((string) ($cols[$colIndex['birthdate'] ?? -1] ?? ''));
            $ageRaw = trim((string) ($cols[$colIndex['age'] ?? -1] ?? ''));
            $yrRaw = trim((string) ($cols[$colIndex['yr_level'] ?? -1] ?? ''));
            $courseRaw = strtoupper(trim((string) ($cols[$colIndex['course'] ?? -1] ?? '')));
            $collegeRaw = strtoupper(trim((string) ($cols[$colIndex['college'] ?? -1] ?? '')));
            $rowCampusRaw = $hasCampusCol ? trim((string) ($cols[$colIndex['campus']] ?? '')) : '';

            $rowCampus = $selectedCampus === self::CAMPUS_COMBINED
                ? $this->normalizeCampusName($rowCampusRaw)
                : $selectedCampus;

            if ($rowCampus === null) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Missing or unrecognized campus '{$rowCampusRaw}'."];

                continue;
            }

            if ($genderRaw !== '' && ! in_array($genderRaw, ['M', 'F', 'MALE', 'FEMALE'], true)) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Unrecognized gender code '{$genderRaw}' (expected M or F)."];

                continue;
            }
            $gender = match ($genderRaw) {
                'M', 'MALE' => 'M',
                'F', 'FEMALE' => 'F',
                default => null,
            };

            $birthdate = null;
            if ($birthdateRaw !== '') {
                $birthdate = $this->parseDmyDate($birthdateRaw);
                if ($birthdate === null) {
                    $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Invalid birthdate '{$birthdateRaw}' (expected d/m/Y, e.g. 31/08/2008)."];

                    continue;
                }
            }

            $yearLevel = (int) preg_replace('/[^0-9]/', '', $yrRaw);
            if ($yearLevel < 1 || $yearLevel > 6) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Invalid year level '{$yrRaw}'."];

                continue;
            }

            // Map course label (e.g. BSIS, BSIT, BSIT-SC) to ASCEND Program
            $baseCourseCode = preg_replace('/-(SC|MAIN)$/i', '', $courseRaw) ?: $courseRaw;
            $program = $programsByCode->get($courseRaw) ?? $programsByCode->get($baseCourseCode);
            if (! $program) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Unknown program/course code '{$courseRaw}'."];

                continue;
            }

            $college = $collegesByCode->get($collegeRaw) ?? $collegesByCodeAlt->get($collegeRaw);
            if ($collegeRaw !== '' && ! $college) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Unknown college code '{$collegeRaw}'."];

                continue;
            }
            if ($college && $program->college_id && (int) $program->college_id !== (int) $college->id) {
                $errors[] = ['row' => $rowNum, 'idno' => $idno, 'reason' => "Program '{$courseRaw}' does not belong to college '{$collegeRaw}'."];

                continue;
            }

            $ageAtExport = is_numeric($ageRaw) ? (int) $ageRaw : null;

            // Duplicate check within same file
            if (isset($seenInFile[$idno])) {
                $prev = $seenInFile[$idno];
                if ($prev['course_label'] !== $courseRaw || $prev['year_level'] !== $yearLevel || $prev['campus'] !== $rowCampus) {
                    $errors[] = [
                        'row' => $rowNum,
                        'idno' => $idno,
                        'reason' => "Conflicting duplicate row for student {$idno} (first seen on row {$prev['row']} as {$prev['course_label']} Yr {$prev['year_level']}).",
                    ];
                } else {
                    $duplicates[] = [
                        'row' => $rowNum,
                        'idno' => $idno,
                        'reason' => "Duplicate row matching row {$prev['row']}.",
                    ];
                }

                continue;
            }

            $rowPayload = [
                'row' => $rowNum,
                'idno' => $idno,
                'gender' => $gender,
                'birthdate' => $birthdate?->toDateString(),
                'age_at_export' => $ageAtExport,
                'campus' => $rowCampus,
                'college_id' => $college?->id ?? $program->college_id,
                'college_code' => $collegeRaw ?: ($college?->acronym ?: $college?->code),
                'program_id' => $program->id,
                'program_code' => $program->code,
                'course_label' => $courseRaw,
                'year_level' => $yearLevel,
            ];

            $seenInFile[$idno] = $rowPayload;
            $validRows[] = $rowPayload;

            if (! $existingStudents->has($idno)) {
                $newStudentsCount++;
            }

            // Cross-campus conflict check for the same term
            $otherCampusRecords = collect($existingByIdnoAnyCampus[$idno] ?? [])
                ->filter(fn (StudentEnrollment $en) => $en->campus !== $rowCampus);
            if ($otherCampusRecords->isNotEmpty()) {
                $crossCampusConflicts[] = [
                    'row' => $rowNum,
                    'idno' => $idno,
                    'existing_campus' => $otherCampusRecords->first()->campus,
                    'incoming_campus' => $rowCampus,
                    'course_label' => $courseRaw,
                ];
            }

            $existingKey = $idno.'||'.$rowCampus;
            if (! isset($existingByIdnoCampus[$existingKey])) {
                $newEnrollmentsCount++;
            } else {
                $ex = $existingByIdnoCampus[$existingKey];
                $changedFields = [];
                if ((int) $ex->program_id !== (int) $program->id || $ex->course_label !== $courseRaw) {
                    $changedFields[] = "Program: {$ex->course_label} → {$courseRaw}";
                }
                if ((int) $ex->year_level !== $yearLevel) {
                    $changedFields[] = "Year: {$ex->year_level} → {$yearLevel}";
                }
                if (! empty($changedFields)) {
                    $updatedCount++;
                    $changes[] = [
                        'row' => $rowNum,
                        'idno' => $idno,
                        'summary' => implode(', ', $changedFields),
                    ];
                }
            }
        }

        // Check students currently enrolled for this period & campus who are absent from this file
        $incomingIdnosByCampus = [];
        foreach ($validRows as $r) {
            $incomingIdnosByCampus[$r['campus']][$r['idno']] = true;
        }
        $missingFromFile = [];
        foreach ($existingTermEnrollments as $ex) {
            if (! $ex->student) {
                continue;
            }
            if ($selectedCampus !== self::CAMPUS_COMBINED && $ex->campus !== $selectedCampus) {
                continue;
            }
            if (! isset($incomingIdnosByCampus[$ex->campus][$ex->student->idno])) {
                $missingFromFile[] = [
                    'idno' => $ex->student->idno,
                    'campus' => $ex->campus,
                    'course_label' => $ex->course_label ?: $ex->program_code,
                    'year_level' => $ex->year_level,
                ];
            }
        }

        $token = (string) Str::uuid();
        $cachePayload = [
            'academic_period_id' => $period->id,
            'campus' => $selectedCampus,
            'file_name' => $file->getClientOriginalName(),
            'total_rows' => $totalDataRows,
            'new_students_count' => $newStudentsCount,
            'new_enrollments_count' => $newEnrollmentsCount,
            'updated_count' => $updatedCount,
            'duplicate_count' => count($duplicates),
            'error_count' => count($errors),
            'missing_from_file_count' => count($missingFromFile),
            'cross_campus_conflict_count' => count($crossCampusConflicts),
            'detected_period_label' => $detectedPeriodLabel,
            'detected_campus_label' => $detectedCampusLabel,
            'period_mismatch' => $periodMismatch,
            'campus_mismatch' => $campusMismatch,
            'valid_rows' => $validRows,
            'missing_idnos' => array_column($missingFromFile, 'idno'),
        ];

        Cache::put("student_enrollment_preview:{$token}", $cachePayload, now()->addMinutes(30));

        return [
            'ok' => true,
            'preview_token' => $token,
            'file_name' => $file->getClientOriginalName(),
            'selected_period' => "{$period->academic_year} · {$period->semester}",
            'selected_campus' => $selectedCampus,
            'detected_period_label' => $detectedPeriodLabel,
            'detected_campus_label' => $detectedCampusLabel,
            'period_mismatch' => $periodMismatch,
            'campus_mismatch' => $campusMismatch,
            'counts' => [
                'total_rows' => $totalDataRows,
                'valid_rows' => count($validRows),
                'new_students' => $newStudentsCount,
                'new_term_records' => $newEnrollmentsCount,
                'updates' => $updatedCount,
                'duplicates' => count($duplicates),
                'errors' => count($errors),
                'missing_from_file' => count($missingFromFile),
                'cross_campus_conflicts' => count($crossCampusConflicts),
            ],
            'errors' => array_slice($errors, 0, 50),
            'duplicates' => array_slice($duplicates, 0, 25),
            'changes' => array_slice($changes, 0, 50),
            'cross_campus_conflicts' => array_slice($crossCampusConflicts, 0, 50),
            'missing_from_file' => array_slice($missingFromFile, 0, 25),
        ];
    }

    /**
     * Publish a previously previewed & validated CSV batch idempotently.
     */
    public function publish(string $previewToken, ?User $uploader): StudentEnrollmentImport
    {
        $payload = Cache::pull("student_enrollment_preview:{$previewToken}");
        if (! is_array($payload)) {
            throw new \RuntimeException('The preview session has expired. Please upload and preview the CSV again.');
        }

        $import = DB::transaction(function () use ($payload, $uploader): StudentEnrollmentImport {
            $importRecord = StudentEnrollmentImport::create([
                'academic_period_id' => $payload['academic_period_id'],
                'campus' => $payload['campus'],
                'file_name' => $payload['file_name'],
                'uploaded_by_user_id' => $uploader?->id,
                'status' => 'published',
                'total_rows' => $payload['total_rows'],
                'new_students_count' => $payload['new_students_count'],
                'new_enrollments_count' => $payload['new_enrollments_count'],
                'updated_count' => $payload['updated_count'],
                'duplicate_count' => $payload['duplicate_count'],
                'error_count' => $payload['error_count'],
                'missing_from_file_count' => $payload['missing_from_file_count'],
                'cross_campus_conflict_count' => $payload['cross_campus_conflict_count'],
                'detected_period_label' => $payload['detected_period_label'],
                'detected_campus_label' => $payload['detected_campus_label'],
                'period_mismatch' => $payload['period_mismatch'],
                'campus_mismatch' => $payload['campus_mismatch'],
                'published_at' => now(),
            ]);

            foreach ($payload['valid_rows'] as $row) {
                $student = Student::updateOrCreate(
                    ['idno' => $row['idno']],
                    [
                        'gender' => $row['gender'],
                        'birthdate' => $row['birthdate'],
                        'age_at_export' => $row['age_at_export'],
                    ]
                );

                $otherCampusExists = StudentEnrollment::where('student_id', $student->id)
                    ->where('academic_period_id', $payload['academic_period_id'])
                    ->where('campus', '!=', $row['campus'])
                    ->exists();

                StudentEnrollment::updateOrCreate(
                    [
                        'student_id' => $student->id,
                        'academic_period_id' => $payload['academic_period_id'],
                        'campus' => $row['campus'],
                    ],
                    [
                        'college_id' => $row['college_id'],
                        'college_code' => $row['college_code'],
                        'program_id' => $row['program_id'],
                        'program_code' => $row['program_code'],
                        'course_label' => $row['course_label'],
                        'year_level' => $row['year_level'],
                        'age_at_export' => $row['age_at_export'],
                        'last_import_id' => $importRecord->id,
                        'is_missing_in_latest_import' => false,
                        'has_cross_campus_conflict' => $otherCampusExists,
                    ]
                );

                if ($otherCampusExists) {
                    StudentEnrollment::where('student_id', $student->id)
                        ->where('academic_period_id', $payload['academic_period_id'])
                        ->update(['has_cross_campus_conflict' => true]);
                }
            }

            // Flag students absent from this later file without deleting their existing records
            if (! empty($payload['missing_idnos'])) {
                $missingStudentIds = Student::whereIn('idno', $payload['missing_idnos'])->pluck('id')->all();
                StudentEnrollment::where('academic_period_id', $payload['academic_period_id'])
                    ->when($payload['campus'] !== self::CAMPUS_COMBINED, fn ($q) => $q->where('campus', $payload['campus']))
                    ->whereIn('student_id', $missingStudentIds)
                    ->update(['is_missing_in_latest_import' => true]);
            }

            return $importRecord;
        });

        TvDisplayController::bustCache();

        return $import;
    }

    protected function normalizeHeader(string $header): string
    {
        $clean = strtolower(trim($header));
        $clean = str_replace(['-', ' '], '_', $clean);

        return match ($clean) {
            'id_no', 'student_id', 'idno' => 'idno',
            'yr_level', 'year_level', 'yrlevel' => 'yr_level',
            'birth_date', 'birthdate', 'dob' => 'birthdate',
            default => $clean,
        };
    }

    protected function parseDmyDate(string $value): ?Carbon
    {
        $normalized = str_replace('-', '/', trim($value));
        $parts = explode('/', $normalized);
        if (count($parts) !== 3) {
            return null;
        }
        $day = (int) $parts[0];
        $month = (int) $parts[1];
        $year = (int) $parts[2];
        if ($year < 1900 || $year > 2100 || ! checkdate($month, $day, $year)) {
            return null;
        }

        return Carbon::createFromDate($year, $month, $day)->startOfDay();
    }

    protected function normalizeCampusName(string $raw): ?string
    {
        $lower = strtolower(trim($raw));
        if ($lower === '') {
            return null;
        }
        if (str_contains($lower, 'sta') || str_contains($lower, 'cruz') || $lower === 'sc') {
            return self::CAMPUS_STA_CRUZ;
        }
        if (str_contains($lower, 'main') || str_contains($lower, 'digos')) {
            return self::CAMPUS_MAIN;
        }

        return null;
    }

    protected function detectPeriodFromText(string $text): ?string
    {
        if (preg_match('/((?:1st|2nd|first|second|summer)[^,\r\n]{0,30}20\d{2}\s*[-–]\s*20\d{2}|20\d{2}\s*[-–]\s*20\d{2}[^,\r\n]{0,30}(?:1st|2nd|first|second|summer))/i', $text, $m)) {
            return trim($m[1]);
        }

        return null;
    }

    protected function detectCampusFromText(string $text): ?string
    {
        $lower = strtolower($text);
        if (str_contains($lower, 'sta. cruz') || str_contains($lower, 'sta cruz')) {
            return self::CAMPUS_STA_CRUZ;
        }
        if (str_contains($lower, 'main campus')) {
            return self::CAMPUS_MAIN;
        }

        return null;
    }
}
