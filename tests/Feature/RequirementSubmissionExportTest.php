<?php

use App\Models\College;
use App\Models\Faculty;
use App\Models\Program;
use App\Models\Requirement;
use App\Models\Role;
use App\Models\ScopedRoleAssignment;
use App\Models\Submission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function makeComplianceAdminContext(): array
{
    $college = College::create([
        'code' => 'CIDS',
        'name' => 'College of Information and Digital Sciences',
        'type' => 'College',
        'dean_name' => 'Dr. Elena Santos',
    ]);

    $program = Program::create([
        'code' => 'BSIS',
        'name' => 'BS Information Systems',
        'college_id' => $college->id,
    ]);

    $user = User::factory()->create(['name' => 'Admin Coordinator']);
    $role = Role::firstOrCreate(
        ['name' => 'System Administrator'],
        ['hierarchy_level' => 2, 'portal_type' => 'college_admin']
    );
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

test('export-data returns all unpaginated requirement submissions with default columns and formal metadata', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Midterm TOS and Test Questionnaire',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'TOS & TQ',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(5),
        'status' => 'open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    // Create 12 faculty submissions (exceeding the default 10-per-page UI pagination)
    for ($i = 1; $i <= 12; $i++) {
        $faculty = Faculty::create([
            'faculty_id' => sprintf('CIDS-2026-%03d', $i),
            'first_name' => "Faculty{$i}",
            'last_name' => sprintf('Member%02d', $i),
            'email' => "faculty{$i}@dssc.edu.ph",
            'program_id' => $program->id,
            'status' => 'active',
        ]);

        Submission::create([
            'requirement_id' => $requirement->id,
            'faculty_id' => $faculty->id,
            'submitted_at' => $i <= 8 ? now()->subDay() : null,
            'status' => $i <= 8 ? 'submitted' : 'pending',
            'submission_state' => $i <= 8 ? 'submitted_on_time' : 'pending',
            'remarks' => $i <= 8 ? "Verified submission #{$i}" : null,
        ]);
    }

    $response = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->getJson(route('compliance.requirements.export-data', $requirement));

    $response->assertOk()
        ->assertJsonPath('requirement.title', 'Midterm TOS and Test Questionnaire')
        ->assertJsonPath('college.code', 'CIDS')
        ->assertJsonPath('college.dean_name', 'Dr. Elena Santos')
        ->assertJsonPath('default_columns', ['faculty_name', 'submitted_at', 'remarks'])
        ->assertJsonPath('kpis.assigned', 12)
        ->assertJsonPath('kpis.on_time', 8)
        ->assertJsonPath('kpis.pending', 4)
        ->assertJsonCount(12, 'rows');
});

test('export-docx generates a valid formal word document with default columns', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Course Syllabus Submission',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'Syllabus',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(3),
        'status' => 'open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $faculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-001',
        'first_name' => 'Maria',
        'last_name' => 'Dela Cruz',
        'email' => 'maria.delacruz@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $faculty->id,
        'submitted_at' => now()->subHours(5),
        'status' => 'submitted',
        'submission_state' => 'submitted_on_time',
        'remarks' => 'Complete syllabus with OBE alignment',
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->get(route('compliance.requirements.export-docx', $requirement));

    $response->assertOk();
    expect($response->headers->get('content-type'))
        ->toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    $binary = $response->getContent();
    expect(strlen($binary))->toBeGreaterThan(1000);

    $tmp = tempnam(sys_get_temp_dir(), 'test_req_docx_');
    file_put_contents($tmp, $binary);

    $zip = new ZipArchive;
    expect($zip->open($tmp))->toBeTrue();

    $docXml = $zip->getFromName('word/document.xml');
    $footerXml = $zip->getFromName('word/footer1.xml');
    $stylesXml = $zip->getFromName('word/styles.xml');
    $zip->close();
    @unlink($tmp);

    expect($docXml)->not->toBeFalse();
    expect($footerXml)->not->toBeFalse();
    expect($stylesXml)->not->toBeFalse();

    // Default column headers & content
    expect($docXml)->toContain('FACULTY NAME');
    expect($docXml)->toContain('DATE OF SUBMISSION');
    expect($docXml)->toContain('REMARKS');
    expect($docXml)->toContain('Dela Cruz, Maria');
    expect($docXml)->toContain('Complete syllabus with OBE alignment');
    expect($docXml)->toContain('Course Syllabus Submission');
    expect($docXml)->toContain('DR. ELENA SANTOS');
});

test('export-docx supports customizable columns, custom blank columns, and status filtering', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Grading Sheet Log',
        'category' => 'Assessment Records',
        'document_type' => 'Grading Sheet',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(2),
        'status' => 'open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $submittedFaculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-010',
        'first_name' => 'Juan',
        'last_name' => 'Reyes',
        'email' => 'juan.reyes@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $pendingFaculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-011',
        'first_name' => 'Pedro',
        'last_name' => 'Pending',
        'email' => 'pedro.pending@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $submittedFaculty->id,
        'submitted_at' => now()->subHour(),
        'status' => 'submitted',
        'submission_state' => 'submitted_on_time',
        'remarks' => 'Signed copy received',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $pendingFaculty->id,
        'submitted_at' => null,
        'status' => 'pending',
        'submission_state' => 'pending',
    ]);

    $url = route('compliance.requirements.export-docx', $requirement).'?'.http_build_query([
        'columns' => ['row_number', 'faculty_name', 'program_code', 'submitted_at', 'custom:Received By'],
        'status' => 'submitted',
        'paper_size' => 'letter',
        'orientation' => 'landscape',
        'include_summary' => '0',
        'document_title' => 'OFFICIAL GRADING SHEET RECEIVING LOG',
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->get($url);

    $response->assertOk();

    $tmp = tempnam(sys_get_temp_dir(), 'test_req_docx_custom_');
    file_put_contents($tmp, $response->getContent());

    $zip = new ZipArchive;
    expect($zip->open($tmp))->toBeTrue();
    $docXml = $zip->getFromName('word/document.xml');
    $zip->close();
    @unlink($tmp);

    expect($docXml)->toContain('OFFICIAL GRADING SHEET RECEIVING LOG');
    expect($docXml)->toContain('NO.');
    expect($docXml)->toContain('FACULTY NAME');
    expect($docXml)->toContain('PROGRAM');
    expect($docXml)->toContain('DATE OF SUBMISSION');
    expect($docXml)->toContain('RECEIVED BY');
    expect($docXml)->not->toContain('>REMARKS<');
    expect($docXml)->toContain('Reyes, Juan');
    expect($docXml)->not->toContain('Pending, Pedro');
    expect($docXml)->toContain('w:orient="landscape"');
});

test('requirement show and export format due countdown, grace period, and days early/late as whole numbers without decimals', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Whole Number Day Check',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'Syllabus',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(4)->addHours(7)->addMinutes(35),
        'grace_period_days' => 2,
        'status' => 'Open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $faculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-099',
        'first_name' => 'Ana',
        'last_name' => 'Cruz',
        'email' => 'ana.cruz@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $faculty->id,
        'submitted_at' => now()->subHours(5),
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
    ]);

    $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->get(route('compliance.requirements.show', $requirement))
        ->assertOk()
        ->assertInertia(function ($page): void {
            $props = $page->toArray()['props'];
            $countdown = (string) $props['requirement']['countdown_label'];
            $grace = $props['requirement']['grace_period_days'];
            $daysEarlyLate = (string) $props['submissions'][0]['days_early_late'];

            expect($countdown)->not->toContain('.')
                ->and($grace)->toBeInt()->toBe(2)
                ->and($daysEarlyLate)->not->toContain('.')
                ->and($daysEarlyLate)->toMatch('/^\d+ days? early$/');
        });

    $exportData = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->getJson(route('compliance.requirements.export-data', $requirement))
        ->assertOk();

    expect((string) $exportData->json('rows.0.days_early_late'))
        ->not->toContain('.')
        ->toMatch('/^\d+ days? early$/');
});

test('reviewer can approve a submission with custom submitted_at timestamp and physical or electronic delivery mode', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Hard Copy & Digital Syllabus',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'Syllabus',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => '2026-12-10 17:00:00',
        'status' => 'Open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $faculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-120',
        'first_name' => 'Carlo',
        'last_name' => 'Mendoza',
        'email' => 'carlo.mendoza@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $submission = Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $faculty->id,
        'status' => 'pending',
        'submission_state' => 'pending',
    ]);

    $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.verify', [$requirement, $submission]), [
            'submitted_at' => '2026-12-08T14:30',
            'delivery_mode' => 'Physical',
            'remarks' => 'Received signed printed copy at CIDS office.',
        ])
        ->assertRedirect();

    $submission->refresh();
    expect($submission->submitted_at?->format('Y-m-d H:i'))->toBe('2026-12-08 14:30')
        ->and($submission->delivery_mode)->toBe('Physical')
        ->and($submission->status)->toBe('approved')
        ->and($submission->submission_state)->toBe('submitted_on_time')
        ->and($submission->days_early)->toBe(2)
        ->and($submission->days_late)->toBe(0);

    // Re-approving with a late timestamp and Physical & Electronic mode updates timeliness accurately
    $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.verify', [$requirement, $submission]), [
            'submitted_at' => '2026-12-12T09:15',
            'delivery_mode' => 'Physical & Electronic',
            'remarks' => 'Both hard copy and portal copy verified.',
        ])
        ->assertRedirect();

    $submission->refresh();
    expect($submission->submitted_at?->format('Y-m-d H:i'))->toBe('2026-12-12 09:15')
        ->and($submission->delivery_mode)->toBe('Physical & Electronic')
        ->and($submission->submission_state)->toBe('submitted_late')
        ->and($submission->days_late)->toBe(2);

    $exportData = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->getJson(route('compliance.requirements.export-data', $requirement))
        ->assertOk();

    expect($exportData->json('rows.0.delivery_mode'))->toBe('Physical & Electronic')
        ->and($exportData->json('rows.0.submitted_at'))->toBe('Dec 12, 2026 09:15 AM');
});

test('requirement folder and export rank on-time submitters by earliest submission time', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'Timed Submission Ranking Check',
        'category' => 'Teaching and Learning Requirements',
        'document_type' => 'TOS',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => '2026-12-10 17:00:00',
        'status' => 'Open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $facSecond = Faculty::create([
        'faculty_id' => 'CIDS-2026-201',
        'first_name' => 'Second',
        'last_name' => 'Submitter',
        'email' => 'second@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);
    $facFirst = Faculty::create([
        'faculty_id' => 'CIDS-2026-202',
        'first_name' => 'First',
        'last_name' => 'Submitter',
        'email' => 'first@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $facSecond->id,
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
        'submitted_at' => '2026-12-03 11:00:00',
    ]);
    Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $facFirst->id,
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'reviewer_status' => 'Verified',
        'submitted_at' => '2026-12-03 08:05:00',
    ]);

    $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->get(route('compliance.requirements.show', [$requirement, 'sort' => 'rank']))
        ->assertOk()
        ->assertInertia(function ($page): void {
            $subs = $page->toArray()['props']['submissions'];
            expect($subs[0]['faculty_name'])->toBe('First Submitter')
                ->and($subs[0]['submission_rank'])->toBe(1)
                ->and($subs[1]['faculty_name'])->toBe('Second Submitter')
                ->and($subs[1]['submission_rank'])->toBe(2);
        });

    $exportRanked = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->getJson(route('compliance.requirements.export-data', [$requirement, 'sort' => 'rank']))
        ->assertOk();

    expect($exportRanked->json('rows.0.faculty_name'))->toBe('Submitter, First')
        ->and($exportRanked->json('rows.0.submission_rank'))->toBe(1)
        ->and($exportRanked->json('rows.1.faculty_name'))->toBe('Submitter, Second')
        ->and($exportRanked->json('rows.1.submission_rank'))->toBe(2);
});

test('export-docx applies inline cell overrides edited in the preview UI', function () {
    [$user, $assignment, $college, $program] = makeComplianceAdminContext();

    $requirement = Requirement::create([
        'title' => 'ROG',
        'category' => 'Grading and Assessment',
        'document_type' => 'ROG',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'due_date' => now()->addDays(4),
        'status' => 'open',
        'college_id' => $college->id,
        'program_id' => $program->id,
    ]);

    $faculty = Faculty::create([
        'faculty_id' => 'CIDS-2026-099',
        'first_name' => 'Adrian',
        'last_name' => 'Reyes',
        'email' => 'adrian.reyes@dssc.edu.ph',
        'program_id' => $program->id,
        'status' => 'active',
    ]);

    $submission = Submission::create([
        'requirement_id' => $requirement->id,
        'faculty_id' => $faculty->id,
        'submitted_at' => now()->subDay(),
        'status' => 'approved',
        'submission_state' => 'submitted_on_time',
        'remarks' => 'Original remark',
    ]);

    $url = route('compliance.requirements.export-docx', $requirement).'?'.http_build_query([
        'columns' => ['faculty_name', 'submitted_at', 'remarks'],
        'cell_overrides' => json_encode([
            "{$submission->id}:remarks" => 'Verified with signed hard copy',
        ]),
    ]);

    $response = $this->actingAs($user)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->get($url);

    $response->assertOk();

    $tmp = tempnam(sys_get_temp_dir(), 'test_req_override_');
    file_put_contents($tmp, $response->getContent());
    $zip = new ZipArchive;
    expect($zip->open($tmp))->toBeTrue();
    $docXml = $zip->getFromName('word/document.xml');
    $zip->close();
    @unlink($tmp);

    expect($docXml)->toContain('Verified with signed hard copy')
        ->and($docXml)->not->toContain('Original remark');
});
