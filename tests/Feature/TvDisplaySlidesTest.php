<?php

use App\Http\Controllers\Schedule\CalendarController;
use App\Http\Controllers\TvDisplayController;
use App\Models\Announcement;
use App\Models\College;
use App\Models\Faculty;
use App\Models\FacultyAttendance;
use App\Models\Meeting;
use App\Models\Program;
use App\Models\Requirement;
use App\Models\Role;
use App\Models\ScopedRoleAssignment;
use App\Models\Submission;
use App\Models\TvDevice;
use App\Models\TvSlide;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('calendar data and meetings controller filter by college without querying users.college_id', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);

    $bsit = Program::create(['code' => 'BSIT', 'name' => 'BS Information Technology', 'college_id' => $cids->id]);
    $abComm = Program::create(['code' => 'ABCOMM', 'name' => 'AB Communication', 'college_id' => $cas->id]);

    $cidsUser = User::factory()->create();
    $casUser = User::factory()->create();
    $role = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);

    $cidsAssignment = ScopedRoleAssignment::create([
        'user_id' => $cidsUser->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    ScopedRoleAssignment::create([
        'user_id' => $casUser->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cas->id,
        'status' => 'Active',
    ]);

    Meeting::create([
        'title' => 'CIDS Department Meeting',
        'date' => now()->toDateString(),
        'start_time' => '09:00:00',
        'end_time' => '10:00:00',
        'venue' => 'CIDS Room 1',
        'status' => 'Scheduled',
        'program_id' => $bsit->id,
        'organizer_id' => $cidsUser->id,
    ]);

    Meeting::create([
        'title' => 'CIDS College-Wide Assembly',
        'date' => now()->toDateString(),
        'start_time' => '11:00:00',
        'end_time' => '12:00:00',
        'venue' => 'CIDS AVR',
        'status' => 'Scheduled',
        'program_id' => null,
        'organizer_id' => $cidsUser->id,
    ]);

    Meeting::create([
        'title' => 'CAS Faculty Meeting',
        'date' => now()->toDateString(),
        'start_time' => '13:00:00',
        'end_time' => '14:00:00',
        'venue' => 'CAS Hall',
        'status' => 'Scheduled',
        'program_id' => $abComm->id,
        'organizer_id' => $casUser->id,
    ]);

    CalendarController::clearCalendarCache();
    $calendar = CalendarController::getCalendarData($cids->id);
    $meetingTitles = collect($calendar['events'])->where('type', 'meeting')->pluck('title')->all();

    expect($meetingTitles)->toContain('CIDS Department Meeting')
        ->toContain('CIDS College-Wide Assembly')
        ->not->toContain('CAS Faculty Meeting');

    $this->actingAs($cidsUser)
        ->withSession(['active_role_assignment_id' => $cidsAssignment->id])
        ->get('/schedule/meetings')
        ->assertOk()
        ->assertInertia(function ($page) {
            $titles = collect($page->toArray()['props']['meetings'])->pluck('title')->all();

            expect($titles)->toContain('CIDS Department Meeting')
                ->toContain('CIDS College-Wide Assembly')
                ->not->toContain('CAS Faculty Meeting');
        });
});

test('tv display api returns all active slides instead of falling back to 2 slides', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);
    $user = User::factory()->create();

    TvDevice::create([
        'device_code' => 'CIDS-MAIN',
        'name' => 'CIDS Main TV',
        'college_code' => 'CIDS',
        'audience_mode' => 'internal',
    ]);

    foreach ([
        ['title' => 'Slide 1 - Daily Overview', 'type' => 'Slide 1 - Daily Overview', 'order' => 1],
        ['title' => 'Slide 2 - Schedule & Meetings', 'type' => 'Slide 2 - Schedule & Meetings', 'order' => 2],
        ['title' => 'Slide 3 - Compliance Monitoring', 'type' => 'Slide 3 - Compliance Monitoring', 'order' => 3],
        ['title' => 'Slide 4 - Performance & Recognition', 'type' => 'Slide 4 - Performance & Recognition', 'order' => 4],
        ['title' => 'Slide 5 - Classroom Monitoring', 'type' => 'Slide 5 - Classroom Monitoring', 'order' => 5],
        ['title' => 'Slide 6 - Class Monitoring', 'type' => 'Slide 6 - Class Monitoring', 'order' => 6],
        ['title' => 'Slide 7 - Faculty Schedule', 'type' => 'Slide 7 - Faculty Schedule', 'order' => 7],
    ] as $slide) {
        TvSlide::create(array_merge($slide, [
            'is_active' => true,
            'duration_seconds' => 15,
        ]));
    }

    Announcement::create([
        'title' => 'CIDS Only Notice',
        'message' => 'Visible on CIDS TV.',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'public',
        'college_id' => $cids->id,
        'college_code' => 'CIDS',
        'status' => 'active',
        'author_id' => $user->id,
    ]);

    Announcement::create([
        'title' => 'CAS Only Notice',
        'message' => 'Should not appear on CIDS TV.',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'public',
        'college_id' => $cas->id,
        'college_code' => 'CAS',
        'status' => 'active',
        'author_id' => $user->id,
    ]);

    $response = $this->getJson('/api/tv/data/CIDS-MAIN');

    $response->assertOk();
    $slides = $response->json('slides');
    $announcements = collect($response->json('data.slide1.announcements'))->pluck('title')->all();

    expect(count($slides))->toBe(7)
        ->and($announcements)->toContain('CIDS Only Notice')
        ->not->toContain('CAS Only Notice');
});

test('slide 4 recognition categories stay empty when no submissions or attendance records exist in db', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $bsit = Program::create(['code' => 'BSIT', 'name' => 'BS Information Technology', 'college_id' => $cids->id]);
    $faculty = Faculty::create([
        'first_name' => 'Alex',
        'last_name' => 'Rivera',
        'email' => 'alex.rivera@dssc.edu.ph',
        'program_id' => $bsit->id,
        'status' => 'active',
    ]);

    TvDevice::create([
        'device_code' => 'CIDS-MAIN',
        'name' => 'CIDS Main TV',
        'college_code' => 'CIDS',
        'audience_mode' => 'internal',
    ]);

    $req = Requirement::create([
        'title' => 'TOS | TQ',
        'document_type' => 'PDF',
        'category' => 'Teaching and Learning',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(5),
        'college_id' => $cids->id,
        'status' => 'Open',
    ]);

    // Pending (unsubmitted) row only
    Submission::create([
        'requirement_id' => $req->id,
        'faculty_id' => $faculty->id,
        'submission_state' => 'pending',
        'submitted_at' => null,
    ]);

    $response = $this->getJson('/api/tv/data/CIDS-MAIN');
    $response->assertOk();

    $slide4 = $response->json('data.slide4');
    $categoriesById = collect($slide4['recognition_categories'])->keyBy('id');

    expect($slide4['top_programs'])->toBeEmpty()
        ->and($slide4['top_faculty'])->toBeEmpty()
        ->and($slide4['weekly_highlights'])->toBeEmpty()
        ->and($slide4['kpis']['college_on_time_rate'])->toEqual(0)
        ->and($slide4['kpis']['zero_overdue_faculty'])->toBe(0)
        ->and($categoriesById['on_time']['leaders'])->toBeEmpty()
        ->and($categoriesById['compliance']['leaders'])->toBeEmpty()
        ->and($categoriesById['improvement']['leaders'])->toBeEmpty()
        ->and($categoriesById['attendance']['leaders'])->toBeEmpty()
        ->and($slide4['recent_outputs'])->toHaveCount(1)
        ->and($slide4['recent_outputs'][0]['title'])->toBe('TOS | TQ');
});

test('slide 4 populates recognition criteria strictly from db submissions and college-scoped attendance', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);
    $bsit = Program::create(['code' => 'BSIT', 'name' => 'BS Information Technology', 'college_id' => $cids->id]);
    $abComm = Program::create(['code' => 'ABCOMM', 'name' => 'AB Communication', 'college_id' => $cas->id]);

    $cidsFaculty = Faculty::create([
        'first_name' => 'Kaye',
        'last_name' => 'Panaligan',
        'email' => 'kaye@dssc.edu.ph',
        'program_id' => $bsit->id,
        'status' => 'active',
    ]);

    $casFaculty = Faculty::create([
        'first_name' => 'Other',
        'last_name' => 'College',
        'email' => 'other@dssc.edu.ph',
        'program_id' => $abComm->id,
        'status' => 'active',
    ]);

    TvDevice::create([
        'device_code' => 'CIDS-MAIN',
        'name' => 'CIDS Main TV',
        'college_code' => 'CIDS',
        'audience_mode' => 'internal',
    ]);

    $earlierReq = Requirement::create([
        'title' => 'Earlier Requirement',
        'document_type' => 'PDF',
        'category' => 'Teaching and Learning',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->subDays(10),
        'college_id' => $cids->id,
        'status' => 'Open',
    ]);

    $recentReq = Requirement::create([
        'title' => 'Recent Requirement',
        'document_type' => 'PDF',
        'category' => 'Teaching and Learning',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(5),
        'college_id' => $cids->id,
        'status' => 'Open',
    ]);

    // Missed earlier requirement, submitted recent requirement on time -> genuine positive improvement!
    Submission::create([
        'requirement_id' => $earlierReq->id,
        'faculty_id' => $cidsFaculty->id,
        'submission_state' => 'overdue',
        'submitted_at' => null,
    ]);

    Submission::create([
        'requirement_id' => $recentReq->id,
        'faculty_id' => $cidsFaculty->id,
        'submission_state' => 'submitted_on_time',
        'submitted_at' => now(),
    ]);

    // DB attendance records for both colleges (only CIDS should appear on CIDS-MAIN)
    FacultyAttendance::create([
        'faculty_id' => $cidsFaculty->id,
        'instructor_name' => 'Kaye Panaligan',
        'session_date' => now()->toDateString(),
        'day_of_week' => now()->format('l'),
        'time_slot' => '08:00-09:00',
        'week_label' => 'Week 1',
        'status' => 'Present',
    ]);

    FacultyAttendance::create([
        'faculty_id' => $casFaculty->id,
        'instructor_name' => 'Other College',
        'session_date' => now()->toDateString(),
        'day_of_week' => now()->format('l'),
        'time_slot' => '08:00-09:00',
        'week_label' => 'Week 1',
        'status' => 'Present',
    ]);

    $response = $this->getJson('/api/tv/data/CIDS-MAIN');
    $response->assertOk();

    $slide4 = $response->json('data.slide4');
    $categoriesById = collect($slide4['recognition_categories'])->keyBy('id');

    expect($slide4['top_programs'])->toHaveCount(1)
        ->and($slide4['top_programs'][0]['code'])->toBe('BSIT')
        ->and($categoriesById['on_time']['leaders'])->toHaveCount(1)
        ->and($categoriesById['on_time']['leaders'][0]['name'])->toBe('Kaye Panaligan')
        ->and($categoriesById['compliance']['leaders'])->toHaveCount(1)
        ->and($categoriesById['improvement']['leaders'])->toHaveCount(1)
        ->and($categoriesById['improvement']['leaders'][0]['value'])->toBe('+100%')
        ->and($categoriesById['attendance']['leaders'])->toHaveCount(1)
        ->and($categoriesById['attendance']['leaders'][0]['name'])->toBe('Kaye Panaligan');
});

test('verifying a pending faculty submission marks it complied and immediately appears on tv slides', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $bsis = Program::create(['code' => 'BSIS', 'name' => 'BS Information Systems', 'college_id' => $cids->id]);

    $admin = User::factory()->create(['name' => 'CIDS Admin']);
    $role = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);
    $admin->roles()->attach($role->id);
    $assignment = ScopedRoleAssignment::create([
        'user_id' => $admin->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    TvDevice::create([
        'device_code' => 'CIDS-MAIN',
        'name' => 'CIDS Main TV',
        'college_code' => 'CIDS',
        'audience_mode' => 'internal',
    ]);

    $faculty = Faculty::create([
        'first_name' => 'Kaye Antoinette',
        'last_name' => 'Panaligan',
        'email' => 'kaye.panaligan@dssc.edu.ph',
        'program_id' => $bsis->id,
        'status' => 'active',
    ]);

    $requirement = Requirement::create([
        'title' => 'TOS | TQ',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'TOS',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(4),
        'status' => 'Open',
        'college_id' => $cids->id,
    ]);

    $submission = Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $faculty->id,
        'status' => 'pending',
        'submission_state' => 'pending',
        'submitted_at' => null,
    ]);

    // Prime the TV cache while still pending
    $before = $this->getJson('/api/tv/data/CIDS-MAIN')->assertOk();
    expect($before->json('data.slide3.kpis.compliance_rate'))->toEqual(0);

    // Admin verifies / approves the pending submission directly
    $this->actingAs($admin)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.verify', [$requirement, $submission]), [
            'remarks' => 'Approved hard copy.',
        ])
        ->assertRedirect();

    $submission->refresh();
    expect($submission->submitted_at)->not->toBeNull()
        ->and($submission->status)->toBe('approved')
        ->and($submission->submission_state)->toBe('submitted_on_time')
        ->and($submission->reviewer_status)->toBe('Verified');

    // TV display must immediately reflect the approval (cache busted)
    $after = $this->getJson('/api/tv/data/CIDS-MAIN')->assertOk();

    $slide3 = $after->json('data.slide3');
    $slide4 = $after->json('data.slide4');
    $categoriesById = collect($slide4['recognition_categories'])->keyBy('id');

    expect($slide3['kpis']['compliance_rate'])->toEqual(100)
        ->and($slide3['kpis']['complied_submissions'])->toBe(1)
        ->and($slide3['compliance_summary'][0]['complied'])->toBe(1)
        ->and($slide3['compliance_summary'][0]['submitted_faculty'][0]['name'])->toBe('Kaye Antoinette Panaligan')
        ->and($categoriesById['on_time']['leaders'])->toHaveCount(1)
        ->and($categoriesById['on_time']['leaders'][0]['name'])->toBe('Kaye Antoinette Panaligan')
        ->and($categoriesById['compliance']['leaders'])->toHaveCount(1);
});

test('tv slides rank tied on-time faculty strictly by earliest exact submission timestamp', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $bsis = Program::create(['code' => 'BSIS', 'name' => 'BS Information Systems', 'college_id' => $cids->id]);

    TvDevice::create([
        'device_code' => 'CIDS-MAIN',
        'name' => 'CIDS Main TV',
        'college_code' => 'CIDS',
        'audience_mode' => 'internal',
    ]);

    // Created in reverse order so DB ID order does NOT accidentally match timestamp order
    $facLatest = Faculty::create([
        'first_name' => 'Alpha',
        'last_name' => 'LateMorning',
        'email' => 'alpha@dssc.edu.ph',
        'program_id' => $bsis->id,
        'status' => 'active',
    ]);
    $facMiddle = Faculty::create([
        'first_name' => 'Bravo',
        'last_name' => 'MidMorning',
        'email' => 'bravo@dssc.edu.ph',
        'program_id' => $bsis->id,
        'status' => 'active',
    ]);
    $facEarliest = Faculty::create([
        'first_name' => 'Charlie',
        'last_name' => 'EarlyBird',
        'email' => 'charlie@dssc.edu.ph',
        'program_id' => $bsis->id,
        'status' => 'active',
    ]);

    $requirement = Requirement::create([
        'title' => 'Syllabi Submission',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'Syllabus',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => '2026-12-10 17:00:00',
        'status' => 'Open',
        'college_id' => $cids->id,
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $facLatest->id,
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
        'submitted_at' => '2026-12-03 14:45:00',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $facMiddle->id,
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
        'submitted_at' => '2026-12-03 09:30:00',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $facEarliest->id,
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
        'submitted_at' => '2026-12-03 08:15:00',
    ]);

    TvDisplayController::bustCache();

    $response = $this->getJson('/api/tv/data/CIDS-MAIN')->assertOk();

    $slide3Top = collect($response->json('data.slide3.top_faculty'))->pluck('name')->all();
    $slide4Categories = collect($response->json('data.slide4.recognition_categories'))->keyBy('id');
    $onTimeNames = collect($slide4Categories['on_time']['leaders'])->pluck('name')->all();
    $complianceNames = collect($slide4Categories['compliance']['leaders'])->pluck('name')->all();

    expect($slide3Top)->toBe([
        'Charlie EarlyBird',
        'Bravo MidMorning',
        'Alpha LateMorning',
    ])->and($onTimeNames)->toBe([
        'Charlie EarlyBird',
        'Bravo MidMorning',
        'Alpha LateMorning',
    ])->and($complianceNames)->toBe([
        'Charlie EarlyBird',
        'Bravo MidMorning',
        'Alpha LateMorning',
    ])->and($slide4Categories['on_time']['leaders'][0]['subtext'])->toContain('Dec 03, 08:15 AM');
});
