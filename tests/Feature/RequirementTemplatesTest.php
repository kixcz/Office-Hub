<?php

use App\Models\College;
use App\Models\Requirement;
use App\Models\RequirementTemplate;
use App\Models\User;
use App\Services\Compliance\RequirementTemplateService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

test('all 8 built-in requirement templates are seeded with expected scopes and required files', function () {
    $college = College::create(['name' => 'College of Information and Digital Sciences', 'code' => 'CIDS', 'type' => 'College', 'status' => 'Active']);
    $service = app(RequirementTemplateService::class);

    $templates = $service->getTemplatesForCollege($college->id);
    expect($templates)->toHaveCount(8);

    $bySlug = $templates->keyBy('slug');

    expect($bySlug->get('midterm-tos-tq')->submission_scope)->toBe(Requirement::SCOPE_PER_COURSE)
        ->and(count($bySlug->get('midterm-tos-tq')->required_files))->toBe(2)
        ->and($bySlug->get('final-tos-tq')->submission_scope)->toBe(Requirement::SCOPE_PER_COURSE)
        ->and($bySlug->get('course-syllabus')->submission_scope)->toBe(Requirement::SCOPE_COURSE_SHARED)
        ->and($bySlug->get('grade-submission-confirmation')->submission_scope)->toBe(Requirement::SCOPE_PER_SECTION)
        ->and($bySlug->get('faculty-accomplishment-report')->submission_scope)->toBe(Requirement::SCOPE_PER_FACULTY)
        ->and($bySlug->get('course-portfolio')->submission_scope)->toBe(Requirement::SCOPE_PER_COURSE)
        ->and($bySlug->get('course-portfolio')->link_prior_submissions)->toBeTrue()
        ->and($bySlug->get('program-compliance-iso-evidence')->submission_scope)->toBe(Requirement::SCOPE_PROGRAM)
        ->and($bySlug->get('custom-requirement')->submission_scope)->toBe(Requirement::SCOPE_CUSTOM);
});

test('college admin can duplicate a built-in template for their college without affecting other colleges or built-ins', function () {
    $collegeA = College::create(['name' => 'College A', 'code' => 'CIDS', 'type' => 'College', 'status' => 'Active']);
    $collegeB = College::create(['name' => 'College B', 'code' => 'CBM', 'type' => 'College', 'status' => 'Active']);
    $admin = User::factory()->create(['name' => 'CIDS Admin']);

    $service = app(RequirementTemplateService::class);
    $service->ensureBuiltinTemplatesExist();

    $midtermBuiltin = RequirementTemplate::where('slug', 'midterm-tos-tq')->where('is_builtin', true)->firstOrFail();
    $copy = $service->duplicateForCollege($midtermBuiltin, $collegeA->id, $admin);

    expect($copy->is_builtin)->toBeFalse()
        ->and($copy->college_id)->toBe($collegeA->id)
        ->and($copy->name)->toBe('Midterm TOS & TQ (Copy)')
        ->and($service->getTemplatesForCollege($collegeA->id))->toHaveCount(9)
        ->and($service->getTemplatesForCollege($collegeB->id))->toHaveCount(8);
});
