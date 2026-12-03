<?php

use App\Models\College;
use App\Models\Faculty;
use App\Models\FacultyAttendance;
use App\Models\FacultyAttendanceSummary;
use App\Models\Program;
use App\Models\Role;
use App\Models\RoomSchedule;
use App\Models\ScopedRoleAssignment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function makeCollegeAdminUser(): array
{
    $college = College::create([
        'code' => 'CIDS',
        'name' => 'College of Information and Digital Sciences',
        'type' => 'College',
    ]);
    $program = Program::create([
        'code' => 'BSIS',
        'name' => 'BS Information Systems',
        'college_id' => $college->id,
    ]);
    $user = User::factory()->create();
    $role = Role::firstOrCreate(['name' => 'System Administrator'], ['hierarchy_level' => 2, 'portal_type' => 'college_admin']);
    $user->roles()->attach($role->id);

    $assignment = ScopedRoleAssignment::create([
        'user_id' => $user->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $college->id,
        'status' => 'Active',
    ]);

    return [$user, $assignment, $college, $program];
}

test('faculty can be mapped to multiple spreadsheet aliases and auto-links records across all aliases', function () {
    [$user, $assignment, , $program] = makeCollegeAdminUser();

    $faculty = Faculty::create([
        'first_name' => 'Kaye Antoinette',
        'last_name' => 'Panaligan',
        'email' => 'kaye.panaligan@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $sched1 = RoomSchedule::create([
        'room_name' => 'COM 1',
        'day_of_week' => 'Monday',
        'start_time' => '08:00:00',
        'end_time' => '09:30:00',
        'course_code' => 'IS-101',
        'instructor' => 'Panaligan, K.',
    ]);

    $sched2 = RoomSchedule::create([
        'room_name' => 'COM 2',
        'day_of_week' => 'Tuesday',
        'start_time' => '10:00:00',
        'end_time' => '11:30:00',
        'course_code' => 'IS-102',
        'instructor' => 'Panaligan, A.',
    ]);

    $att1 = FacultyAttendance::create([
        'instructor_name' => 'Panaligan, K.',
        'session_date' => '2026-12-01',
        'day_of_week' => 'Tuesday',
        'time_slot' => '08:00-09:30',
        'week_label' => 'Week 1',
        'status' => 'Present',
    ]);

    $att2 = FacultyAttendance::create([
        'instructor_name' => 'K. Panaligan',
        'session_date' => '2026-12-02',
        'day_of_week' => 'Wednesday',
        'time_slot' => '10:00-11:30',
        'week_label' => 'Week 1',
        'status' => 'Present',
    ]);

    $summary = FacultyAttendanceSummary::create([
        'instructor_name' => 'Panaligan, A.',
        'period_type' => 'month',
        'period_label' => 'December 2026',
        'present_count' => 5,
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->post("/faculties/{$faculty->id}/spreadsheet-aliases", [
            'spreadsheet_aliases' => [
                'Panaligan, K.',
                'Panaligan, A.',
                'K. Panaligan',
                'panaligan, k.', // case-insensitive duplicate should be ignored
            ],
        ]);

    $response->assertRedirect();

    $faculty->refresh();
    expect($faculty->spreadsheet_name)->toBe('Panaligan, K.')
        ->and($faculty->spreadsheet_aliases)->toBe(['Panaligan, K.', 'Panaligan, A.', 'K. Panaligan'])
        ->and($faculty->all_spreadsheet_aliases)->toBe(['Panaligan, K.', 'Panaligan, A.', 'K. Panaligan'])
        ->and($faculty->matchesSpreadsheetAlias('Panaligan, A.'))->toBeTrue()
        ->and($faculty->matchesSpreadsheetAlias('k. panaligan'))->toBeTrue()
        ->and($faculty->matchesSpreadsheetAlias('Someone Else'))->toBeFalse();

    expect($sched1->fresh()->faculty_id)->toBe($faculty->id)
        ->and($sched2->fresh()->faculty_id)->toBe($faculty->id)
        ->and($att1->fresh()->faculty_id)->toBe($faculty->id)
        ->and($att2->fresh()->faculty_id)->toBe($faculty->id)
        ->and($summary->fresh()->faculty_id)->toBe($faculty->id);
});

test('linking faculty from attendance appends new spreadsheet aliases instead of overwriting existing ones', function () {
    [$user, $assignment, , $program] = makeCollegeAdminUser();

    $faculty = Faculty::create([
        'first_name' => 'Domingo',
        'last_name' => 'Origines',
        'email' => 'domingo@dssc.edu.ph',
        'spreadsheet_name' => 'DVO',
        'spreadsheet_aliases' => ['DVO'],
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->post('/faculty-attendance/link-faculty', [
            'instructor_name' => 'Origines, D.',
            'faculty_id' => $faculty->id,
        ])
        ->assertRedirect();

    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->post('/faculty-attendance/link-faculty', [
            'instructor_name' => 'D. Origines',
            'faculty_id' => $faculty->id,
        ])
        ->assertRedirect();

    $faculty->refresh();
    expect($faculty->spreadsheet_name)->toBe('DVO')
        ->and($faculty->all_spreadsheet_aliases)->toBe(['DVO', 'Origines, D.', 'D. Origines']);
});

test('updating faculty profile with multiple aliases preserves all aliases and clears them when emptied', function () {
    [$user, $assignment, , $program] = makeCollegeAdminUser();

    $faculty = Faculty::create([
        'first_name' => 'Amzel',
        'last_name' => 'Menoza',
        'email' => 'amzel@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->put("/faculties/{$faculty->id}", [
            'first_name' => 'Amzel',
            'last_name' => 'Menoza',
            'program_id' => $program->id,
            'spreadsheet_name' => 'Menoza',
            'spreadsheet_aliases' => ['Menoza', 'Menoza, A.', 'A. Menoza'],
        ])
        ->assertRedirect();

    $faculty->refresh();
    expect($faculty->spreadsheet_name)->toBe('Menoza')
        ->and($faculty->all_spreadsheet_aliases)->toBe(['Menoza', 'Menoza, A.', 'A. Menoza']);

    // Clear all aliases (mirrors FormData omitting empty array while sending empty spreadsheet_name)
    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->put("/faculties/{$faculty->id}", [
            'first_name' => 'Amzel',
            'last_name' => 'Menoza',
            'program_id' => $program->id,
            'spreadsheet_name' => '',
        ])
        ->assertRedirect();

    $faculty->refresh();
    expect($faculty->spreadsheet_name)->toBeNull()
        ->and($faculty->all_spreadsheet_aliases)->toBe([]);
});
