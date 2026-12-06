<?php

use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\Course;
use App\Models\CourseOffering;
use App\Models\Faculty;
use App\Models\FacultyLoadingPublication;
use App\Models\Program;
use App\Models\QmsDocument;
use App\Models\QmsDocumentRevision;
use App\Models\QmsDocumentType;
use App\Models\Requirement;
use App\Models\Role;
use App\Models\ScopedRoleAssignment;
use App\Models\Section;
use App\Models\Submission;
use App\Models\SubmissionExemption;
use App\Models\SubmissionExtension;
use App\Models\SubmissionReview;
use App\Models\SubmissionVersion;
use App\Models\User;
use App\Services\Compliance\RequirementObligationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

function makeScopeTestContext(): array
{
    $college = College::create([
        'code' => 'CIDS',
        'name' => 'College of Information and Digital Sciences',
        'type' => 'College',
        'dean_name' => 'Dr. Elena Santos',
    ]);

    $program = Program::create([
        'code' => 'BSIT',
        'name' => 'BS Information Technology',
        'college_id' => $college->id,
    ]);

    $period = AcademicPeriod::create([
        'code' => '2026-2027-1',
        'academic_year' => 'AY 2026-2027',
        'semester' => '1st Semester',
        'start_date' => now()->subMonth()->toDateString(),
        'end_date' => now()->addMonths(4)->toDateString(),
        'class_start_date' => now()->subWeeks(3)->toDateString(),
        'class_end_date' => now()->addMonths(3)->toDateString(),
        'is_current' => true,
    ]);

    $adminUser = User::factory()->create(['name' => 'CIDS Admin']);
    $adminRole = Role::firstOrCreate(
        ['name' => 'System Administrator'],
        ['hierarchy_level' => 2, 'portal_type' => 'college_admin']
    );
    $adminUser->roles()->attach($adminRole->id);

    $adminAssignment = ScopedRoleAssignment::create([
        'user_id' => $adminUser->id,
        'role_id' => $adminRole->id,
        'scope_level' => 'College',
        'college_id' => $college->id,
        'status' => 'Active',
    ]);

    $facultyRole = Role::firstOrCreate(
        ['name' => 'Faculty'],
        ['hierarchy_level' => 5, 'portal_type' => 'faculty']
    );

    $facultyUser = User::factory()->create([
        'name' => 'Jane Doe',
        'email' => 'jane.doe@dssc.edu.ph',
    ]);
    $facultyUser->roles()->attach($facultyRole->id);

    $faculty = Faculty::create([
        'user_id' => $facultyUser->id,
        'faculty_id' => 'CIDS-2026-001',
        'first_name' => 'Jane',
        'last_name' => 'Doe',
        'email' => 'jane.doe@dssc.edu.ph',
        'program_id' => $program->id,
        'academic_rank' => 'Assistant Professor I',
        'employment_status' => 'Regular',
        'status' => 'Active',
    ]);

    // Publish/lock faculty loading for this academic period and college
    FacultyLoadingPublication::create([
        'college_id' => $college->id,
        'academic_period_id' => $period->id,
        'title' => 'CIDS Published Faculty Loading',
        'version' => 1,
        'status' => 'Published',
        'published_by_id' => $adminUser->id,
        'published_at' => now(),
    ]);

    return [$adminUser, $adminAssignment, $college, $program, $period, $faculty, $facultyUser];
}

function makeTestOffering(AcademicPeriod $period, Program $program, Course $course, Section $section, Faculty $faculty): CourseOffering
{
    return CourseOffering::create([
        'academic_period_id' => $period->id,
        'program_id' => $program->id,
        'course_id' => $course->id,
        'section_id' => $section->id,
        'faculty_id' => $faculty->id,
        'course_code' => $course->code,
        'course_title' => $course->title,
        'section_name' => $section->code,
        'year_level' => $section->year_level,
        'units' => $course->units ?? 3,
    ]);
}

test('per_course scope generates 1 obligation per distinct course and deduplicates multiple sections of the same course', function () {
    [$admin, $assignment, $college, $program, $period, $faculty, $facultyUser] = makeScopeTestContext();

    // Create 4 distinct courses; IT 101 has 2 sections (BSIT 1A and BSIT 1B)
    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 1A', 'year_level' => 1]);
    $secB = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 1B', 'year_level' => 1]);

    $courses = [];
    for ($i = 1; $i <= 4; $i++) {
        $courses[] = Course::create([
            'code' => "IT 10{$i}",
            'title' => "Core Computing {$i}",
            'units' => 3,
            'program_id' => $program->id,
        ]);
    }

    // 5 offerings total across 4 distinct courses (IT 101 appears in 2 sections)
    makeTestOffering($period, $program, $courses[0], $secA, $faculty);
    makeTestOffering($period, $program, $courses[0], $secB, $faculty);
    for ($i = 1; $i < 4; $i++) {
        makeTestOffering($period, $program, $courses[$i], $secA, $faculty);
    }

    $response = $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.store'), [
            'title' => 'Midterm Table of Specifications (TOS)',
            'document_type' => 'TOS',
            'category' => 'Teaching and Learning Requirements',
            'academic_period_id' => $period->id,
            'academic_year' => $period->academic_year,
            'semester' => $period->semester,
            'exam_period' => 'Midterm',
            'submission_scope' => Requirement::SCOPE_PER_COURSE,
            'due_date' => now()->addDays(7)->toDateTimeString(),
            'requires_approval' => true,
        ]);

    $response->assertRedirect();

    $requirement = Requirement::where('title', 'Midterm Table of Specifications (TOS)')->firstOrFail();
    $obligations = Submission::where('requirement_id', $requirement->id)
        ->where('faculty_id', $faculty->id)
        ->orderBy('course_code')
        ->get();

    // 4 distinct courses => exactly 4 independent obligations (NOT 5!)
    expect($obligations)->toHaveCount(4);
    expect($obligations->pluck('course_code')->all())->toBe(['IT 101', 'IT 102', 'IT 103', 'IT 104']);

    // IT 101 consolidates both BSIT 1A and BSIT 1B into assigned_sections
    $it101 = $obligations->firstWhere('course_code', 'IT 101');
    expect($it101->assigned_sections)->toContain('BSIT 1A', 'BSIT 1B');

    // Consolidated notification: only 1 notification sent to faculty summarizing all 4 courses
    expect($facultyUser->fresh()->notifications)->toHaveCount(1);
    expect($facultyUser->fresh()->notifications->first()->data['meta']['obligation_count'])->toBe(4);
});

test('per_section scope generates 1 obligation per course section while per_faculty stays backward compatible', function () {
    [$admin, $assignment, $college, $program, $period, $faculty] = makeScopeTestContext();

    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 2A', 'year_level' => 2]);
    $secB = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 2B', 'year_level' => 2]);
    $course = Course::create(['code' => 'IT 201', 'title' => 'Database Systems', 'units' => 3, 'program_id' => $program->id]);

    makeTestOffering($period, $program, $course, $secA, $faculty);
    makeTestOffering($period, $program, $course, $secB, $faculty);

    $service = app(RequirementObligationService::class);

    // Per-section requirement => 2 obligations (one per section)
    $secReq = Requirement::create([
        'title' => 'Section Grading Sheet',
        'document_type' => 'GRADES',
        'academic_period_id' => $period->id,
        'academic_year' => $period->academic_year,
        'semester' => $period->semester,
        'submission_scope' => Requirement::SCOPE_PER_SECTION,
        'due_date' => now()->addDays(5),
        'college_id' => $college->id,
        'status' => 'Open',
    ]);
    $service->syncObligationsForRequirement($secReq, false);
    expect(Submission::where('requirement_id', $secReq->id)->where('faculty_id', $faculty->id)->count())->toBe(2);

    // Per-faculty requirement => 1 obligation (backward compatible)
    $facReq = Requirement::create([
        'title' => 'IPCR Form',
        'document_type' => 'IPCR',
        'academic_period_id' => $period->id,
        'academic_year' => $period->academic_year,
        'semester' => $period->semester,
        'submission_scope' => Requirement::SCOPE_PER_FACULTY,
        'due_date' => now()->addDays(5),
        'college_id' => $college->id,
        'status' => 'Open',
    ]);
    $service->syncObligationsForRequirement($facReq, false);
    expect(Submission::where('requirement_id', $facReq->id)->where('faculty_id', $faculty->id)->count())->toBe(1);
});

test('faculty submissions preserve immutable version history, ISO document control metadata, and support bulk course-mapped uploads', function () {
    Storage::fake('public');
    [$admin, $assignment, $college, $program, $period, $faculty, $facultyUser] = makeScopeTestContext();

    $qmsType = QmsDocumentType::create([
        'code' => 'QF',
        'name' => 'Quality Form',
        'code_prefix' => 'DSSC-QF',
    ]);
    $qmsDoc = QmsDocument::create([
        'document_code' => 'DSSC-QF-TOS-01',
        'title' => 'Table of Specifications Template',
        'document_type_id' => $qmsType->id,
        'owner_college_id' => $college->id,
        'status' => 'Active',
        'created_by' => $admin->id,
    ]);
    $qmsRev = QmsDocumentRevision::create([
        'document_id' => $qmsDoc->id,
        'revision_number' => 2,
        'effective_date' => now()->subMonth(),
        'status' => 'Approved',
    ]);
    $qmsDoc->update(['current_revision_id' => $qmsRev->id]);

    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 3A', 'year_level' => 3]);
    $course1 = Course::create(['code' => 'IT 301', 'title' => 'Web Systems', 'units' => 3, 'program_id' => $program->id]);
    $course2 = Course::create(['code' => 'IT 302', 'title' => 'Mobile Computing', 'units' => 3, 'program_id' => $program->id]);

    makeTestOffering($period, $program, $course1, $secA, $faculty);
    makeTestOffering($period, $program, $course2, $secA, $faculty);

    $requirement = Requirement::create([
        'title' => 'Final TOS',
        'document_type' => 'TOS',
        'academic_period_id' => $period->id,
        'academic_year' => $period->academic_year,
        'semester' => $period->semester,
        'exam_period' => 'Final',
        'submission_scope' => Requirement::SCOPE_PER_COURSE,
        'qms_document_id' => $qmsDoc->id,
        'qms_revision_number' => 'Rev 02',
        'due_date' => now()->addDays(4),
        'college_id' => $college->id,
        'status' => 'Open',
    ]);

    app(RequirementObligationService::class)->syncObligationsForRequirement($requirement, false);

    $ob1 = Submission::where('requirement_id', $requirement->id)->where('course_code', 'IT 301')->firstOrFail();
    $ob2 = Submission::where('requirement_id', $requirement->id)->where('course_code', 'IT 302')->firstOrFail();

    // 1. Individual v1 upload for IT 301
    $this->actingAs($facultyUser)
        ->post(route('faculty.requirements.submit', $requirement), [
            'submission_id' => $ob1->id,
            'file' => UploadedFile::fake()->create('IT301_TOS_v1.pdf', 120, 'application/pdf'),
            'notes' => 'Initial TOS draft',
        ])
        ->assertRedirect();

    $ob1->refresh();
    expect($ob1->current_version)->toBe(1);
    expect($ob1->workflow_status)->toBe(Submission::WORKFLOW_SUBMITTED);
    expect($ob1->iso_document_code)->toBe('DSSC-QF-TOS-01');
    expect($ob1->iso_revision_number)->toBe('Rev 02');
    $originalTs = $ob1->original_submitted_at;
    expect($originalTs)->not->toBeNull();

    // 2. Resubmission v2 for IT 301 preserves v1 & original_submitted_at
    $this->travel(2)->hours();
    $this->actingAs($facultyUser)
        ->post(route('faculty.requirements.submit', $requirement), [
            'submission_id' => $ob1->id,
            'file' => UploadedFile::fake()->create('IT301_TOS_v2.pdf', 150, 'application/pdf'),
            'notes' => 'Revised Bloom taxonomy table',
        ])
        ->assertRedirect();

    $ob1->refresh();
    expect($ob1->current_version)->toBe(2);
    expect(SubmissionVersion::where('submission_id', $ob1->id)->count())->toBe(2);
    expect($ob1->original_submitted_at->toDateTimeString())->toBe($originalTs->toDateTimeString());
    expect($ob1->last_revised_at)->not->toBeNull();

    // 3. Bulk upload rejects duplicate course mapping
    $this->actingAs($facultyUser)
        ->post(route('faculty.requirements.bulk-submit', $requirement), [
            'mappings' => [
                ['submission_id' => $ob2->id, 'file' => UploadedFile::fake()->create('a.pdf', 100)],
                ['submission_id' => $ob2->id, 'file' => UploadedFile::fake()->create('b.pdf', 100)],
            ],
        ])
        ->assertSessionHasErrors('mappings.0.submission_id');

    // 4. Bulk upload succeeds when mapped distinctly
    $this->actingAs($facultyUser)
        ->post(route('faculty.requirements.bulk-submit', $requirement), [
            'mappings' => [
                ['submission_id' => $ob2->id, 'file' => UploadedFile::fake()->create('IT302_TOS.pdf', 100)],
            ],
        ])
        ->assertRedirect();

    expect($ob2->fresh()->current_version)->toBe(1);
    expect($ob2->fresh()->workflow_status)->toBe(Submission::WORKFLOW_SUBMITTED);
});

test('loading changes reconcile obligations without deleting historical submissions and support review, extension, and exemption records', function () {
    Storage::fake('public');
    [$admin, $assignment, $college, $program, $period, $faculty, $facultyUser] = makeScopeTestContext();

    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 4A', 'year_level' => 4]);
    $course1 = Course::create(['code' => 'IT 401', 'title' => 'Capstone 1', 'units' => 3, 'program_id' => $program->id]);
    $course2 = Course::create(['code' => 'IT 402', 'title' => 'Information Assurance', 'units' => 3, 'program_id' => $program->id]);
    $course3 = Course::create(['code' => 'IT 403', 'title' => 'Cloud Architecture', 'units' => 3, 'program_id' => $program->id]);

    $off1 = makeTestOffering($period, $program, $course1, $secA, $faculty);
    $off2 = makeTestOffering($period, $program, $course2, $secA, $faculty);

    $requirement = Requirement::create([
        'title' => 'Course Syllabus',
        'document_type' => 'SYLLABUS',
        'academic_period_id' => $period->id,
        'academic_year' => $period->academic_year,
        'semester' => $period->semester,
        'submission_scope' => Requirement::SCOPE_PER_COURSE,
        'due_date' => now()->addDays(3),
        'college_id' => $college->id,
        'status' => 'Open',
    ]);

    $service = app(RequirementObligationService::class);
    $service->syncObligationsForRequirement($requirement, false);

    $ob1 = Submission::where('requirement_id', $requirement->id)->where('course_code', 'IT 401')->firstOrFail();
    $ob2 = Submission::where('requirement_id', $requirement->id)->where('course_code', 'IT 402')->firstOrFail();

    // Faculty submits IT 401
    $service->recordFacultySubmission($ob1, UploadedFile::fake()->create('IT401_Syllabus.pdf', 100), $facultyUser);

    // Admin approves IT 401, extends IT 402
    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.verify', [$requirement, $ob1]), [
            'delivery_mode' => 'Electronic',
            'remarks' => 'Verified complete.',
        ])
        ->assertRedirect();

    expect($ob1->fresh()->workflow_status)->toBe(Submission::WORKFLOW_APPROVED);
    expect(SubmissionReview::where('submission_id', $ob1->id)->where('decision', 'approved')->count())->toBe(1);

    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.extend', [$requirement, $ob2]), [
            'revised_due_date' => now()->addDays(10)->toDateString(),
            'reason' => 'Conference travel',
        ])
        ->assertRedirect();

    expect($ob2->fresh()->is_extended)->toBeTrue();
    expect(SubmissionExtension::where('submission_id', $ob2->id)->count())->toBe(1);

    // Simulate faculty loading change: IT 401 removed from faculty, IT 403 added!
    $off1->update(['faculty_id' => null]);
    makeTestOffering($period, $program, $course3, $secA, $faculty);

    $stats = $service->syncObligationsForRequirement($requirement, false);
    expect($stats['created'])->toBe(1); // IT 403 created
    expect($stats['flagged_removed'])->toBe(1); // IT 401 flagged rather than deleted!

    // Historical submission for IT 401 is preserved and flagged
    $ob1->refresh();
    expect($ob1->reconciliation_status)->toBe(Submission::RECON_FLAGGED_REMOVED);
    expect($ob1->workflow_status)->toBe(Submission::WORKFLOW_APPROVED);

    // Admin resolves IT 401 by exempting it (records SubmissionExemption)
    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.submissions.resolve-reconciliation', [$requirement, $ob1]), [
            'resolution' => 'exempt',
            'reason' => 'Course reassigned to another instructor.',
        ])
        ->assertRedirect();

    expect($ob1->fresh()->is_exempted)->toBeTrue();
    expect(SubmissionExemption::where('submission_id', $ob1->id)->count())->toBe(1);
    expect(Submission::where('requirement_id', $requirement->id)->where('course_code', 'IT 403')->exists())->toBeTrue();
});

test('wizard preview-publication calculates live DB obligations and draft save does not create obligations until published', function () {
    [$admin, $assignment, $college, $program, $period, $faculty, $facultyUser] = makeScopeTestContext();

    // Add a second faculty on Study Leave so exclude_study_leave filter is verified
    Faculty::create([
        'faculty_id' => 'CIDS-2026-002',
        'first_name' => 'Study',
        'last_name' => 'Leave',
        'email' => 'study.leave@dssc.edu.ph',
        'program_id' => $program->id,
        'employment_type' => 'Study Leave',
        'appointment_status' => 'Study Leave',
        'status' => 'Active',
    ]);

    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'DIT 3A', 'year_level' => 3]);
    $secB = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'DIT 3B', 'year_level' => 3]);
    $course1 = Course::create(['code' => 'ITEL 601', 'title' => 'Artificial Intelligence', 'units' => 3, 'program_id' => $program->id]);
    $course2 = Course::create(['code' => 'ITEL 604', 'title' => 'Integrative Programming II', 'units' => 3, 'program_id' => $program->id]);

    makeTestOffering($period, $program, $course1, $secA, $faculty);
    makeTestOffering($period, $program, $course1, $secB, $faculty);
    makeTestOffering($period, $program, $course2, $secA, $faculty);

    // 1. Live Publication Preview endpoint returns exact DB-calculated counts & simulator
    $preview = $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->postJson(route('compliance.requirements.preview-publication'), [
            'title' => 'Final Table of Specifications',
            'document_type' => 'TOS',
            'academic_period_id' => $period->id,
            'academic_year' => $period->academic_year,
            'semester' => $period->semester,
            'submission_scope' => Requirement::SCOPE_PER_COURSE,
            'exclude_study_leave' => true,
        ])
        ->assertOk();

    expect($preview->json('eligible_faculty_count'))->toBe(1)
        ->and($preview->json('distinct_course_assignments_count'))->toBe(2)
        ->and($preview->json('section_offerings_count'))->toBe(3)
        ->and($preview->json('required_submissions_count'))->toBe(2)
        ->and($preview->json('has_published_loading'))->toBeTrue()
        ->and($preview->json('simulator.is_live_data'))->toBeTrue()
        ->and($preview->json('simulator.distinct_courses_count'))->toBe(2);

    // Ensure preview created zero database records
    expect(Requirement::count())->toBe(0);
    expect(Submission::count())->toBe(0);

    // 2. Save as Draft: creates requirement & policy, but ZERO obligations and ZERO notifications
    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.store'), [
            'title' => 'Final Table of Specifications',
            'document_type' => 'TOS',
            'category' => 'Teaching and Learning Requirements',
            'academic_period_id' => $period->id,
            'academic_year' => $period->academic_year,
            'semester' => $period->semester,
            'exam_period' => 'Final',
            'submission_scope' => Requirement::SCOPE_PER_COURSE,
            'classification' => 'mandatory',
            'due_date' => now()->addDays(10)->toDateTimeString(),
            'exclude_study_leave' => true,
            'allow_late_submissions' => true,
            'allow_revisions' => true,
            'allow_bulk_submissions' => true,
            'requires_approval' => true,
            'approval_workflow' => 'sequential_ph_then_dean',
            'publish_action' => 'draft',
        ])
        ->assertRedirect();

    $draft = Requirement::where('title', 'Final Table of Specifications')->firstOrFail();
    expect($draft->status)->toBe('Draft')
        ->and($draft->policy_config['classification'])->toBe('mandatory')
        ->and($draft->policy_config['approval_workflow'])->toBe('sequential_ph_then_dean')
        ->and(Submission::where('requirement_id', $draft->id)->count())->toBe(0)
        ->and($facultyUser->fresh()->notifications)->toHaveCount(0);

    // 3. Explicit Publish triggers obligation generation & 1 consolidated notification
    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.publish', $draft))
        ->assertRedirect();

    expect($draft->fresh()->status)->toBe('Open')
        ->and(Submission::where('requirement_id', $draft->id)->count())->toBe(2)
        ->and($facultyUser->fresh()->notifications)->toHaveCount(1);
});

test('updating requirement configuration from wizard persists scope, policies, and assigned reviewers', function () {
    [$admin, $assignment, $college, $program, $period, $faculty, $facultyUser] = makeScopeTestContext();

    $secA = Section::create(['academic_period_id' => $period->id, 'program_id' => $program->id, 'code' => 'BSIT 3A', 'year_level' => 3]);
    $course1 = Course::create(['code' => 'IT 501', 'title' => 'Cloud Systems', 'units' => 3, 'program_id' => $program->id]);
    $course2 = Course::create(['code' => 'IT 502', 'title' => 'DevOps', 'units' => 3, 'program_id' => $program->id]);
    makeTestOffering($period, $program, $course1, $secA, $faculty);
    makeTestOffering($period, $program, $course2, $secA, $faculty);

    $requirement = Requirement::create([
        'title' => 'Original TOS',
        'document_type' => 'TOS',
        'category' => 'Teaching and Learning Requirements',
        'academic_period_id' => $period->id,
        'academic_year' => $period->academic_year,
        'semester' => $period->semester,
        'exam_period' => 'Midterm',
        'submission_scope' => Requirement::SCOPE_PER_FACULTY,
        'due_date' => now()->addDays(5),
        'college_id' => $college->id,
        'status' => 'Open',
    ]);

    // Simulate FormData POST with _method=PUT from CreateRequirementWizardModal
    $this->actingAs($admin)
        ->withSession(['active_assignment_id' => $assignment->id])
        ->post(route('compliance.requirements.update', $requirement), [
            '_method' => 'PUT',
            'title' => 'Updated Final TOS',
            'document_type' => 'TOS',
            'category' => 'Teaching and Learning Requirements',
            'academic_period_id' => $period->id,
            'academic_year' => $period->academic_year,
            'semester' => $period->semester,
            'exam_period' => 'Final',
            'due_date' => now()->addDays(12)->format('Y-m-d\TH:i'),
            'grace_period_days' => 2,
            'classification' => 'optional',
            'submission_scope' => Requirement::SCOPE_PER_COURSE,
            'exclude_study_leave' => '1',
            'required_file_types' => 'pdf,docx',
            'max_file_size_mb' => 50,
            'allow_late_submissions' => '0',
            'allow_revisions' => '1',
            'allow_bulk_submissions' => '1',
            'automated_reminders' => '1',
            'notify_days_before_due' => 5,
            'loading_sync_enabled' => '1',
            'requires_approval' => '1',
            'approval_workflow' => 'sequential_ph_then_dean',
            'assigned_reviewer_ids' => [$facultyUser->id],
            'status' => 'Open',
        ])
        ->assertRedirect()
        ->assertSessionHasNoErrors();

    $requirement->refresh();
    expect($requirement->title)->toBe('Updated Final TOS')
        ->and($requirement->submission_scope)->toBe(Requirement::SCOPE_PER_COURSE)
        ->and($requirement->exam_period)->toBe('Final')
        ->and($requirement->max_file_size_mb)->toBe(50)
        ->and($requirement->reviewer_id)->toBe($facultyUser->id)
        ->and($requirement->policy_config['classification'])->toBe('optional')
        ->and($requirement->policy_config['allow_late_submissions'])->toBeFalse()
        ->and($requirement->policy_config['assigned_reviewer_ids'])->toBe([$facultyUser->id]);

    // Obligations should now be generated for both distinct courses
    expect(Submission::where('requirement_id', $requirement->id)->where('reconciliation_status', 'active')->count())->toBe(2);
});
