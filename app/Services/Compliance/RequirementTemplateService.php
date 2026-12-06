<?php

namespace App\Services\Compliance;

use App\Models\Requirement;
use App\Models\RequirementTemplate;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

class RequirementTemplateService
{
    /**
     * Canonical definitions for the 8 built-in ASCEND requirement templates.
     *
     * @return array<int, array<string, mixed>>
     */
    public function builtinDefinitions(): array
    {
        return [
            [
                'slug' => 'midterm-tos-tq',
                'name' => 'Midterm TOS & TQ',
                'title_default' => 'Midterm Table of Specifications (TOS) & Test Questionnaire (TQ)',
                'document_type' => 'TOS_TQ',
                'category' => 'Teaching and Learning Requirements',
                'description' => 'Midterm examination assessment package with separate required uploads for the Table of Specifications and Test Questionnaire.',
                'instructions' => 'Upload both the Table of Specifications (TOS) and Test Questionnaire (TQ) for each distinct course handled. Include the Answer Key and Practical Exam / Rubric if required by college policy.',
                'submission_scope' => Requirement::SCOPE_PER_COURSE,
                'allowed_scopes' => [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION, Requirement::SCOPE_COURSE_SHARED],
                'assignment_rule' => 'course_faculty_from_loading',
                'exam_period_default' => 'Midterm',
                'timing_rule' => 'Due before Midterm Exam Period',
                'required_files' => [
                    ['key' => 'tos', 'label' => 'Table of Specifications (TOS)'],
                    ['key' => 'tq', 'label' => 'Test Questionnaire (TQ)'],
                ],
                'optional_files' => [
                    ['key' => 'answer_key', 'label' => 'Answer Key'],
                    ['key' => 'practical_rubric', 'label' => 'Practical Exam / Rubric'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,xlsx',
                'max_file_size_mb' => 25,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => true,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'final-tos-tq',
                'name' => 'Final TOS & TQ',
                'title_default' => 'Final Table of Specifications (TOS) & Test Questionnaire (TQ)',
                'document_type' => 'TOS_TQ',
                'category' => 'Teaching and Learning Requirements',
                'description' => 'Final examination assessment package with separate required uploads for the Table of Specifications and Test Questionnaire.',
                'instructions' => 'Upload both the Table of Specifications (TOS) and Test Questionnaire (TQ) for each distinct course handled. Include the Answer Key and Practical Exam / Rubric if required by college policy.',
                'submission_scope' => Requirement::SCOPE_PER_COURSE,
                'allowed_scopes' => [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION, Requirement::SCOPE_COURSE_SHARED],
                'assignment_rule' => 'course_faculty_from_loading',
                'exam_period_default' => 'Final',
                'timing_rule' => 'Due before Final Exam Period',
                'required_files' => [
                    ['key' => 'tos', 'label' => 'Table of Specifications (TOS)'],
                    ['key' => 'tq', 'label' => 'Test Questionnaire (TQ)'],
                ],
                'optional_files' => [
                    ['key' => 'answer_key', 'label' => 'Answer Key'],
                    ['key' => 'practical_rubric', 'label' => 'Practical Exam / Rubric'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,xlsx',
                'max_file_size_mb' => 25,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => true,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'course-syllabus',
                'name' => 'Course Syllabus',
                'title_default' => 'Course Syllabus',
                'document_type' => 'SYLLABUS',
                'category' => 'Course Documents',
                'description' => 'One shared submission per course version assigned to the designated course coordinator.',
                'instructions' => 'Submit the OBE-aligned Course Syllabus for the assigned course version. Attach Course Outcomes Mapping if applicable.',
                'submission_scope' => Requirement::SCOPE_COURSE_SHARED,
                'allowed_scopes' => [Requirement::SCOPE_COURSE_SHARED, Requirement::SCOPE_PER_COURSE],
                'assignment_rule' => 'course_coordinator',
                'exam_period_default' => 'Whole Semester',
                'timing_rule' => 'Before or at Start of Classes',
                'required_files' => [
                    ['key' => 'syllabus', 'label' => 'Course Syllabus'],
                ],
                'optional_files' => [
                    ['key' => 'outcomes_mapping', 'label' => 'Course Outcomes Mapping'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx',
                'max_file_size_mb' => 25,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => false,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'grade-submission-confirmation',
                'name' => 'Grade Submission Confirmation',
                'title_default' => 'Grade Submission Confirmation',
                'document_type' => 'ROG',
                'category' => 'Grading and Assessment',
                'description' => 'Section-level grade encoding confirmation or authorized reference from the official grading system.',
                'instructions' => 'Upload the official grading system confirmation receipt or authorized reference for each assigned course section.',
                'submission_scope' => Requirement::SCOPE_PER_SECTION,
                'allowed_scopes' => [Requirement::SCOPE_PER_SECTION, Requirement::SCOPE_PER_COURSE],
                'assignment_rule' => 'course_section_faculty_from_loading',
                'exam_period_default' => 'Final',
                'timing_rule' => 'Midterm or Final Grade Deadline',
                'required_files' => [
                    ['key' => 'grade_confirmation', 'label' => 'Official Grading System Confirmation / Reference'],
                ],
                'optional_files' => [
                    ['key' => 'grade_summary', 'label' => 'Grade Sheet Summary'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,xlsx,jpg,png',
                'max_file_size_mb' => 15,
                'reviewer_role' => 'custom',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => true,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'faculty-accomplishment-report',
                'name' => 'Faculty Accomplishment Report',
                'title_default' => 'Faculty Accomplishment Report',
                'document_type' => 'ACCOMPLISHMENT',
                'category' => 'Performance Evaluation',
                'description' => 'One individual accomplishment report per eligible faculty member with optional supporting evidence.',
                'instructions' => 'Submit your monthly or end-of-term Faculty Accomplishment Report along with any supporting certificates or documentation.',
                'submission_scope' => Requirement::SCOPE_PER_FACULTY,
                'allowed_scopes' => [Requirement::SCOPE_PER_FACULTY, Requirement::SCOPE_CUSTOM],
                'assignment_rule' => 'all_eligible_faculty',
                'exam_period_default' => 'Whole Semester',
                'timing_rule' => 'Monthly or End-of-Term Deadline',
                'required_files' => [
                    ['key' => 'accomplishment_report', 'label' => 'Faculty Accomplishment Report'],
                ],
                'optional_files' => [
                    ['key' => 'supporting_evidence', 'label' => 'Supporting Evidence / Attachments'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,xlsx',
                'max_file_size_mb' => 25,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => false,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'course-portfolio',
                'name' => 'Course Portfolio',
                'title_default' => 'Course Portfolio',
                'document_type' => 'PORTFOLIO',
                'category' => 'Course Documents',
                'description' => 'End-of-term course portfolio with cover sheet/checklist, configurable evidence slots, and links to accepted Syllabus & TOS/TQ.',
                'instructions' => 'Compile the Course Portfolio cover sheet and checklist, attach required course evidence, and link previously accepted Syllabus and TOS/TQ submissions.',
                'submission_scope' => Requirement::SCOPE_PER_COURSE,
                'allowed_scopes' => [Requirement::SCOPE_PER_COURSE, Requirement::SCOPE_PER_SECTION],
                'assignment_rule' => 'course_faculty_from_loading',
                'exam_period_default' => 'Final',
                'timing_rule' => 'End-of-Term Deadline',
                'required_files' => [
                    ['key' => 'cover_checklist', 'label' => 'Cover Sheet / Portfolio Checklist'],
                ],
                'optional_files' => [
                    ['key' => 'instructional_materials', 'label' => 'Instructional Materials'],
                    ['key' => 'student_samples', 'label' => 'Sample Student Outputs (High/Mid/Low)'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,zip',
                'max_file_size_mb' => 50,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => true,
                'link_prior_submissions' => true,
            ],
            [
                'slug' => 'program-compliance-iso-evidence',
                'name' => 'Program Compliance or ISO Evidence',
                'title_default' => 'Program Compliance / ISO Evidence',
                'document_type' => 'ISO_EVIDENCE',
                'category' => 'Workload and Assignments',
                'description' => 'One submission per selected program assigned to the Program Head or designated evidence owner for audit or reporting cycles.',
                'instructions' => 'Upload the required program compliance or ISO audit evidence documents matching the applicable checklist.',
                'submission_scope' => Requirement::SCOPE_PROGRAM,
                'allowed_scopes' => [Requirement::SCOPE_PROGRAM, Requirement::SCOPE_CUSTOM],
                'assignment_rule' => 'program_head_or_owner',
                'exam_period_default' => 'Whole Semester',
                'timing_rule' => 'Per Audit or Reporting Cycle',
                'required_files' => [
                    ['key' => 'iso_evidence', 'label' => 'Program Compliance / ISO Evidence File'],
                ],
                'optional_files' => [
                    ['key' => 'audit_checklist', 'label' => 'Applicable Audit Checklist Reference'],
                ],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,xlsx,zip',
                'max_file_size_mb' => 50,
                'reviewer_role' => 'sequential_ph_then_dean',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => false,
                'link_prior_submissions' => false,
            ],
            [
                'slug' => 'custom-requirement',
                'name' => 'Custom Requirement',
                'title_default' => '',
                'document_type' => 'CUSTOM',
                'category' => 'Teaching and Learning Requirements',
                'description' => 'Flexible blank template allowing the College Admin to choose any supported scope and configure instructions, files, assignees, deadline, and reviewer.',
                'instructions' => '',
                'submission_scope' => Requirement::SCOPE_CUSTOM,
                'allowed_scopes' => [
                    Requirement::SCOPE_PER_FACULTY,
                    Requirement::SCOPE_PER_COURSE,
                    Requirement::SCOPE_PER_SECTION,
                    Requirement::SCOPE_COURSE_SHARED,
                    Requirement::SCOPE_PROGRAM,
                    Requirement::SCOPE_CUSTOM,
                ],
                'assignment_rule' => 'manual_selection',
                'exam_period_default' => 'Whole Semester',
                'timing_rule' => 'Custom Deadline',
                'required_files' => [],
                'optional_files' => [],
                'blank_forms' => [],
                'allowed_file_formats' => 'pdf,docx,xlsx',
                'max_file_size_mb' => 25,
                'reviewer_role' => 'single_program_head',
                'late_submission_policy' => 'allowed_with_flag',
                'allow_late_submissions' => true,
                'allow_revisions' => true,
                'allow_bulk_submissions' => true,
                'link_prior_submissions' => false,
            ],
        ];
    }

    public function ensureBuiltinTemplatesExist(): void
    {
        foreach ($this->builtinDefinitions() as $def) {
            RequirementTemplate::firstOrCreate(
                ['slug' => $def['slug'], 'is_builtin' => true, 'college_id' => null],
                array_merge($def, ['is_builtin' => true, 'is_active' => true, 'college_id' => null])
            );
        }
    }

    /**
     * @return Collection<int, RequirementTemplate>
     */
    public function getTemplatesForCollege(?int $collegeId): Collection
    {
        $this->ensureBuiltinTemplatesExist();

        return RequirementTemplate::query()
            ->where('is_active', true)
            ->where(function ($q) use ($collegeId) {
                $q->where('is_builtin', true);
                if ($collegeId) {
                    $q->orWhere('college_id', $collegeId);
                }
            })
            ->orderByDesc('is_builtin')
            ->orderBy('id')
            ->get();
    }

    public function duplicateForCollege(RequirementTemplate $source, ?int $collegeId, ?User $actor = null): RequirementTemplate
    {
        $copyName = $source->name.' (Copy)';
        $slug = Str::slug($copyName).'-'.Str::lower(Str::random(5));

        return RequirementTemplate::create([
            'college_id' => $collegeId,
            'slug' => $slug,
            'name' => $copyName,
            'title_default' => $source->title_default,
            'document_type' => $source->document_type,
            'category' => $source->category,
            'description' => $source->description,
            'instructions' => $source->instructions,
            'submission_scope' => $source->submission_scope,
            'allowed_scopes' => $source->allowed_scopes,
            'assignment_rule' => $source->assignment_rule,
            'exam_period_default' => $source->exam_period_default,
            'timing_rule' => $source->timing_rule,
            'required_files' => $source->required_files,
            'optional_files' => $source->optional_files,
            'blank_forms' => $source->blank_forms,
            'allowed_file_formats' => $source->allowed_file_formats,
            'max_file_size_mb' => $source->max_file_size_mb,
            'reviewer_role' => $source->reviewer_role,
            'late_submission_policy' => $source->late_submission_policy,
            'allow_late_submissions' => $source->allow_late_submissions,
            'allow_revisions' => $source->allow_revisions,
            'allow_bulk_submissions' => $source->allow_bulk_submissions,
            'link_prior_submissions' => $source->link_prior_submissions,
            'is_builtin' => false,
            'is_active' => true,
            'created_by' => $actor?->id,
        ]);
    }
}
