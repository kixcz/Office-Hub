<?php

namespace App\Console\Commands;

use App\Models\AcademicPeriod;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Curriculum;
use App\Models\Program;
use App\Models\RoomSchedule;
use App\Models\Section;
use Illuminate\Console\Command;

class SyncRoomSchedulesToCurriculum extends Command
{
    protected $signature = 'sync:room-schedules-to-curriculum';

    protected $description = 'Sync courses, sections, and faculty course offerings from spreadsheet-backed room_schedules into Courses, Sections, Course Offerings, and Programs & Curriculum.';

    public function handle(): int
    {
        $period = AcademicPeriod::current() ?? AcademicPeriod::latest('id')->first();
        if (! $period) {
            $this->error('No academic period found.');

            return self::FAILURE;
        }

        $programs = Program::all();
        $curriculaByProgram = Curriculum::orderByDesc('id')->get()->groupBy('program_id');
        $roomSchedules = RoomSchedule::with('faculty')->get();

        $coursesCreated = 0;
        $sectionsCreated = 0;
        $offeringsCreated = 0;
        $offeringsUpdated = 0;

        $grouped = $roomSchedules
            ->filter(fn (RoomSchedule $rs) => trim((string) $rs->course_code) !== '' && trim((string) $rs->section) !== '')
            ->groupBy(fn (RoomSchedule $rs) => strtolower(trim((string) $rs->course_code)).'||'.strtolower(trim((string) $rs->section)));

        foreach ($grouped as $rows) {
            /** @var RoomSchedule $first */
            $first = $rows->first();
            $courseCode = trim((string) $first->course_code);
            $sectionCode = trim((string) $first->section);
            $courseTitle = $rows
                ->pluck('course_title')
                ->map(fn ($t) => trim((string) $t))
                ->filter()
                ->sortByDesc(fn ($t) => strlen($t))
                ->first() ?: $courseCode;

            $linkedRow = $rows->first(fn (RoomSchedule $r) => ! empty($r->faculty_id));
            $facultyId = $linkedRow?->faculty_id;

            // Resolve program_id from section code first, then faculty's program_id
            $programId = null;
            $upperSection = strtoupper($sectionCode);
            foreach ($programs as $prog) {
                $pCode = strtoupper(trim((string) $prog->code));
                if ($pCode !== '' && str_contains($upperSection, $pCode)) {
                    $programId = $prog->id;
                    break;
                }
            }
            if (! $programId && $linkedRow?->faculty?->program_id) {
                $programId = $linkedRow->faculty->program_id;
            }

            $curriculumId = $programId ? $curriculaByProgram->get($programId)?->first()?->id : null;

            // Infer year level (1..4) from section code
            $yearLevel = 1;
            if (preg_match('/\b([1-4])\b|([1-4])[A-Z]\b/i', $sectionCode, $m)) {
                $yearLevel = (int) ($m[1] !== '' ? $m[1] : $m[2]);
            }

            // 1. Courses module
            $course = Course::whereRaw('LOWER(TRIM(code)) = ?', [strtolower($courseCode)])->first();
            if (! $course) {
                $course = Course::create([
                    'code' => $courseCode,
                    'title' => $courseTitle,
                    'program_id' => $programId,
                    'curriculum_id' => $curriculumId,
                    'year_level' => $yearLevel,
                    'semester_placement' => $period->semester ?: '1st Semester',
                    'room_type_required' => 'Laboratory',
                    'status' => 'Active',
                    'source' => 'Google Sheets Sync',
                ]);
                $coursesCreated++;
            } else {
                $courseUpdates = [];
                if (! $course->program_id && $programId) {
                    $courseUpdates['program_id'] = $programId;
                }
                if (! $course->curriculum_id && $curriculumId) {
                    $courseUpdates['curriculum_id'] = $curriculumId;
                }
                if (! empty($courseUpdates)) {
                    $course->update($courseUpdates);
                }
            }

            // 2. Sections module
            $section = Section::whereRaw('LOWER(TRIM(code)) = ?', [strtolower($sectionCode)])->first();
            if (! $section) {
                $section = Section::create([
                    'academic_period_id' => $period->id,
                    'program_id' => $programId,
                    'curriculum_id' => $curriculumId,
                    'code' => $sectionCode,
                    'year_level' => $yearLevel,
                    'status' => 'Active',
                    'source' => 'Google Sheets Sync',
                ]);
                $sectionsCreated++;
            } else {
                $secUpdates = [];
                if (! $section->program_id && $programId) {
                    $secUpdates['program_id'] = $programId;
                }
                if (! $section->curriculum_id && $curriculumId) {
                    $secUpdates['curriculum_id'] = $curriculumId;
                }
                if (! empty($secUpdates)) {
                    $section->update($secUpdates);
                }
            }

            // 3. Course Offerings module (powers Compliance Management faculty-course-section mapping)
            $offering = CourseOffering::where('academic_period_id', $period->id)
                ->whereRaw('LOWER(TRIM(course_code)) = ?', [strtolower($courseCode)])
                ->whereRaw('LOWER(TRIM(section_name)) = ?', [strtolower($sectionCode)])
                ->first();

            $offeringData = [
                'program_id' => $programId ?? $offering?->program_id,
                'curriculum_id' => $curriculumId ?? $offering?->curriculum_id,
                'course_id' => $course->id,
                'section_id' => $section->id,
                'faculty_id' => $facultyId ?? $offering?->faculty_id,
                'course_title' => $courseTitle,
                'year_level' => $yearLevel,
                'room_type_required' => 'Laboratory',
                'status' => ($facultyId ?? $offering?->faculty_id) ? 'Assigned' : 'Unassigned',
                'loading_status' => ($facultyId ?? $offering?->faculty_id) ? 'Assigned' : 'Unassigned',
                'publication_status' => 'Published',
            ];

            if (! $offering) {
                CourseOffering::create(array_merge($offeringData, [
                    'academic_period_id' => $period->id,
                    'course_code' => $courseCode,
                    'section_name' => $sectionCode,
                ]));
                $offeringsCreated++;
            } else {
                $offering->update($offeringData);
                $offeringsUpdated++;
            }
        }

        $this->info("Synced from room_schedules: {$coursesCreated} courses added, {$sectionsCreated} sections added, {$offeringsCreated} offerings added, {$offeringsUpdated} offerings updated.");

        return self::SUCCESS;
    }
}
