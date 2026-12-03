<?php

use App\Models\Announcement;
use App\Models\College;
use App\Models\Faculty;
use App\Models\Program;
use App\Models\Role;
use App\Models\ScopedRoleAssignment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('college admin only sees announcements for their assigned college', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);

    $user = User::factory()->create();
    $role = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);

    $assignment = ScopedRoleAssignment::create([
        'user_id' => $user->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    Announcement::create([
        'title' => 'CIDS Hackathon Notice',
        'message' => 'For CIDS students only.',
        'category' => 'Event',
        'priority' => 'normal',
        'destination' => 'public',
        'college_code' => 'CIDS',
        'status' => 'active',
        'author_id' => $user->id,
    ]);

    Announcement::create([
        'title' => 'CAS Media Literacy Week',
        'message' => 'For CAS students only.',
        'category' => 'Event',
        'priority' => 'normal',
        'destination' => 'public',
        'college_code' => 'CAS',
        'status' => 'active',
        'author_id' => $user->id,
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->get('/announcements');

    $response->assertOk();
    $response->assertInertia(fn ($page) => $page
        ->component('announcements/index')
        ->where('activeCollege.code', 'CIDS')
        ->where('stats.total', 1)
        ->has('announcements.data', 1)
        ->where('announcements.data.0.title', 'CIDS Hackathon Notice')
    );
});

test('college admin automatically tags created announcements with their assigned college', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);

    $user = User::factory()->create();
    $role = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);

    $assignment = ScopedRoleAssignment::create([
        'user_id' => $user->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->post('/announcements', [
            'title' => 'CIDS Computing Day',
            'message' => 'Two days of computing events.',
            'category' => 'Event',
            'priority' => 'high',
            'destination' => 'public',
            'college_code' => 'CAS', // attempted spoof should be ignored
            'status' => 'active',
        ]);

    $response->assertRedirect(route('announcements.index'));

    $created = Announcement::where('title', 'CIDS Computing Day')->first();
    expect($created)->not->toBeNull()
        ->and($created->college_id)->toBe($cids->id)
        ->and($created->college_code)->toBe('CIDS');
});

test('college admin cannot edit or delete another colleges announcement', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);

    $user = User::factory()->create();
    $role = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);

    $assignment = ScopedRoleAssignment::create([
        'user_id' => $user->id,
        'role_id' => $role->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    $casAnnouncement = Announcement::create([
        'title' => 'CAS Exclusive Update',
        'message' => 'Only for CAS.',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'public',
        'college_id' => $cas->id,
        'college_code' => 'CAS',
        'status' => 'active',
        'author_id' => $user->id,
    ]);

    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->get("/announcements/{$casAnnouncement->id}/edit")
        ->assertForbidden();

    $this->actingAs($user)
        ->withSession(['active_role_assignment_id' => $assignment->id])
        ->delete("/announcements/{$casAnnouncement->id}")
        ->assertForbidden();

    expect(Announcement::find($casAnnouncement->id))->not->toBeNull();
});

test('institution super admin can view all announcements, filter by college, and scope when switching to a college role', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $ced = College::create(['code' => 'CED', 'name' => 'College of Teacher Education', 'type' => 'College']);

    $superAdmin = User::factory()->create();
    $instRole = Role::firstOrCreate(['name' => 'Institution Super Admin'], ['hierarchy_level' => 1, 'portal_type' => 'institution_super_admin']);
    $collegeRole = Role::firstOrCreate(['name' => 'College Admin'], ['hierarchy_level' => 4, 'portal_type' => 'college_admin']);

    $instAssignment = ScopedRoleAssignment::create([
        'user_id' => $superAdmin->id,
        'role_id' => $instRole->id,
        'scope_level' => 'Institution',
        'status' => 'Active',
    ]);

    $cidsAssignment = ScopedRoleAssignment::create([
        'user_id' => $superAdmin->id,
        'role_id' => $collegeRole->id,
        'scope_level' => 'College',
        'college_id' => $cids->id,
        'status' => 'Active',
    ]);

    Announcement::create([
        'title' => 'CIDS Announcement',
        'message' => 'CIDS body',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'public',
        'college_id' => $cids->id,
        'college_code' => 'CIDS',
        'status' => 'active',
        'author_id' => $superAdmin->id,
    ]);

    Announcement::create([
        'title' => 'CED Announcement',
        'message' => 'CED body',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'public',
        'college_id' => $ced->id,
        'college_code' => 'CED',
        'status' => 'active',
        'author_id' => $superAdmin->id,
    ]);

    // 1. In Institution scope: sees both announcements
    $this->actingAs($superAdmin)
        ->withSession(['active_role_assignment_id' => $instAssignment->id])
        ->get('/announcements')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('activeCollege', null)
            ->where('stats.total', 2)
            ->has('announcements.data', 2)
        );

    // 2. Filtering by CED in Institution scope: sees only CED
    $this->actingAs($superAdmin)
        ->withSession(['active_role_assignment_id' => $instAssignment->id])
        ->get('/announcements?college_code=CED')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('stats.total', 1)
            ->has('announcements.data', 1)
            ->where('announcements.data.0.title', 'CED Announcement')
        );

    // 3. Switched into CIDS Admin workspace: automatically scoped to CIDS only
    $this->actingAs($superAdmin)
        ->withSession(['active_role_assignment_id' => $cidsAssignment->id])
        ->get('/announcements')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('activeCollege.code', 'CIDS')
            ->where('stats.total', 1)
            ->has('announcements.data', 1)
            ->where('announcements.data.0.title', 'CIDS Announcement')
        );
});

test('faculty notifications only include announcements for their college and institution-wide notices', function () {
    $cids = College::create(['code' => 'CIDS', 'name' => 'College of Information and Digital Sciences', 'type' => 'College']);
    $cas = College::create(['code' => 'CAS', 'name' => 'College of Arts and Sciences', 'type' => 'College']);
    $program = Program::create(['code' => 'BSIT', 'name' => 'BS Information Technology', 'college_id' => $cids->id]);

    $facultyUser = User::factory()->create();
    Faculty::create([
        'user_id' => $facultyUser->id,
        'first_name' => 'Jane',
        'last_name' => 'Doe',
        'email' => $facultyUser->email,
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    Announcement::create([
        'title' => 'CIDS Faculty Meeting',
        'message' => 'CIDS only.',
        'category' => 'General',
        'priority' => 'normal',
        'destination' => 'office',
        'college_code' => 'CIDS',
        'status' => 'active',
        'author_id' => $facultyUser->id,
    ]);

    Announcement::create([
        'title' => 'University-Wide Holiday',
        'message' => 'Applies to all colleges.',
        'category' => 'General',
        'priority' => 'high',
        'destination' => 'public',
        'college_code' => 'ALL',
        'status' => 'active',
        'author_id' => $facultyUser->id,
    ]);

    Announcement::create([
        'title' => 'CAS Only Event',
        'message' => 'Should not show for CIDS faculty.',
        'category' => 'Event',
        'priority' => 'normal',
        'destination' => 'public',
        'college_code' => 'CAS',
        'status' => 'active',
        'author_id' => $facultyUser->id,
    ]);

    $response = $this->actingAs($facultyUser)->get('/faculty/notifications');

    $response->assertOk();
    $response->assertInertia(function ($page) {
        $notifications = collect($page->toArray()['props']['notifications']);
        $titles = $notifications->pluck('title')->all();

        expect($titles)->toContain('CIDS Faculty Meeting')
            ->toContain('University-Wide Holiday')
            ->not->toContain('CAS Only Event');
    });
});
