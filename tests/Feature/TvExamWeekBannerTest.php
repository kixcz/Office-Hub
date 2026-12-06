<?php

use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\ExamSchedule;
use App\Models\Faculty;
use App\Models\Program;
use App\Models\User;
use App\Services\Tv\ExamWeekBannerService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('automatic mode shows MIDTERM EXAM WEEK and FINAL EXAM WEEK inclusively in Asia/Manila and loads published exam schedules', function () {
    $college = College::create(['name' => 'College of Information and Digital Sciences', 'code' => 'CIDS', 'type' => 'College', 'status' => 'Active']);
    $program = Program::create(['college_id' => $college->id, 'code' => 'BSIT', 'name' => 'BS Information Technology', 'status' => 'Active']);
    $faculty = Faculty::create([
        'faculty_id' => 'CIDS-EX-01',
        'first_name' => 'Elena',
        'last_name' => 'Cruz',
        'email' => 'elena.cruz@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'Active',
    ]);

    $period = AcademicPeriod::create([
        'code' => 'AY2627-1',
        'academic_year' => 'AY 2026–2027',
        'semester' => '1st Semester',
        'start_date' => '2026-08-01',
        'end_date' => '2026-12-20',
        'class_start_date' => '2026-08-10',
        'class_end_date' => '2026-12-18',
        'midterm_start_date' => '2026-10-12',
        'midterm_end_date' => '2026-10-16',
        'final_start_date' => '2026-12-07',
        'final_end_date' => '2026-12-11',
        'is_current' => true,
        'status' => 'Active',
    ]);

    $service = app(ExamWeekBannerService::class);

    // Inclusive start date of Midterm -> active, but no published exam schedule yet
    $midStart = $service->resolveForDisplay($college->id, Carbon::parse('2026-10-12 08:00:00', 'Asia/Manila'));
    expect($midStart['is_active'])->toBeTrue()
        ->and($midStart['banner_text'])->toBe('MIDTERM EXAM WEEK')
        ->and($midStart['exam_type'])->toBe('Midterm')
        ->and($midStart['date_range_label'])->toBe('October 12 – 16, 2026')
        ->and($midStart['exam_schedule_published'])->toBeFalse()
        ->and($midStart['pending_message'])->toBe('Exam schedule has yet to be published.');

    // Publish a Midterm exam schedule -> now appears with date, time, course, section, room, and faculty
    ExamSchedule::create([
        'academic_period_id' => $period->id,
        'program_id' => $program->id,
        'faculty_id' => $faculty->id,
        'course_code' => 'ITEL 601',
        'course_title' => 'Artificial Intelligence',
        'section' => 'BSIT 3A',
        'exam_type' => 'Midterm',
        'exam_date' => '2026-10-13',
        'start_time' => '09:00:00',
        'end_time' => '11:00:00',
        'room_name' => 'Lab 101',
        'is_confirmed' => true,
        'status' => 'Published',
    ]);

    $midEnd = $service->resolveForDisplay($college->id, Carbon::parse('2026-10-16 23:00:00', 'Asia/Manila'));
    expect($midEnd['is_active'])->toBeTrue()
        ->and($midEnd['exam_schedule_published'])->toBeTrue()
        ->and($midEnd['exam_schedules'])->toHaveCount(1)
        ->and($midEnd['exam_schedules'][0]['course_code'])->toBe('ITEL 601')
        ->and($midEnd['exam_schedules'][0]['section'])->toBe('BSIT 3A')
        ->and($midEnd['exam_schedules'][0]['room_name'])->toBe('Lab 101')
        ->and($midEnd['exam_schedules'][0]['faculty_name'])->toBe('Elena Cruz');

    // Final exam week date -> FINAL EXAM WEEK
    $finalDay = $service->resolveForDisplay($college->id, Carbon::parse('2026-12-08 10:00:00', 'Asia/Manila'));
    expect($finalDay['is_active'])->toBeTrue()
        ->and($finalDay['banner_text'])->toBe('FINAL EXAM WEEK')
        ->and($finalDay['exam_type'])->toBe('Final');

    // Outside exam dates -> inactive
    $regularDay = $service->resolveForDisplay($college->id, Carbon::parse('2026-11-05 10:00:00', 'Asia/Manila'));
    expect($regularDay['is_active'])->toBeFalse();
});

test('custom and hidden modes are isolated per college, auto-expire back to automatic, and support reset', function () {
    $collegeA = College::create(['name' => 'College A', 'code' => 'CIDS', 'type' => 'College', 'status' => 'Active']);
    $collegeB = College::create(['name' => 'College B', 'code' => 'CBM', 'type' => 'College', 'status' => 'Active']);
    $admin = User::factory()->create(['name' => 'CIDS Admin']);

    AcademicPeriod::create([
        'code' => 'AY2627-1',
        'academic_year' => 'AY 2026–2027',
        'semester' => '1st Semester',
        'start_date' => '2026-08-01',
        'end_date' => '2026-12-20',
        'class_start_date' => '2026-08-10',
        'class_end_date' => '2026-12-18',
        'midterm_start_date' => '2026-10-12',
        'midterm_end_date' => '2026-10-16',
        'is_current' => true,
        'status' => 'Active',
    ]);

    $service = app(ExamWeekBannerService::class);

    // Custom override for College A only
    $service->saveConfig($collegeA->id, [
        'mode' => 'custom',
        'exam_type' => 'Midterm',
        'banner_text' => 'CIDS SPECIAL MIDTERM EXAM',
        'start_date' => '2026-10-20',
        'end_date' => '2026-10-22',
        'show_regular_schedule' => true,
    ], $admin);

    $resA = $service->resolveForDisplay($collegeA->id, Carbon::parse('2026-10-21', 'Asia/Manila'));
    $resB = $service->resolveForDisplay($collegeB->id, Carbon::parse('2026-10-21', 'Asia/Manila'));

    expect($resA['is_active'])->toBeTrue()
        ->and($resA['banner_text'])->toBe('CIDS SPECIAL MIDTERM EXAM')
        ->and($resA['show_regular_schedule'])->toBeTrue()
        ->and($resA['regular_schedule_label'])->toBe('Regular Faculty Schedule — for reference during exam week')
        ->and($resA['config']['updated_by_name'])->toBe('CIDS Admin')
        ->and($resB['is_active'])->toBeFalse();

    // Custom override expires after end_date -> returns to Automatic
    $expiredA = $service->resolveForDisplay($collegeA->id, Carbon::parse('2026-10-23', 'Asia/Manila'));
    expect($expiredA['effective_mode'])->toBe('automatic')
        ->and($service->getRawConfig($collegeA->id)['mode'])->toBe('automatic');

    // Hidden mode suppresses official Midterm Exam Week until hidden_until
    $service->saveConfig($collegeA->id, [
        'mode' => 'hidden',
        'hidden_until' => '2026-10-14',
    ], $admin);

    expect($service->resolveForDisplay($collegeA->id, Carbon::parse('2026-10-13', 'Asia/Manila'))['is_active'])->toBeFalse();

    // After hidden_until passes, returns to Automatic and shows Midterm Exam Week on Oct 15
    $afterHidden = $service->resolveForDisplay($collegeA->id, Carbon::parse('2026-10-15', 'Asia/Manila'));
    expect($afterHidden['effective_mode'])->toBe('automatic')
        ->and($afterHidden['is_active'])->toBeTrue()
        ->and($afterHidden['banner_text'])->toBe('MIDTERM EXAM WEEK');

    // Reset to Automatic works cleanly
    $service->resetToAutomatic($collegeA->id, $admin);
    expect($service->getRawConfig($collegeA->id)['mode'])->toBe('automatic');
});
