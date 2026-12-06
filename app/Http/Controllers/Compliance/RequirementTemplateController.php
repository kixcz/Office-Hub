<?php

namespace App\Http\Controllers\Compliance;

use App\Http\Controllers\Controller;
use App\Models\Program;
use App\Models\RequirementTemplate;
use App\Services\Compliance\RequirementTemplateService;
use App\Services\PortalContextService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class RequirementTemplateController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $validated = $this->validateTemplate($request);
        $collegeId = $this->resolveCollegeId($request);

        RequirementTemplate::create(array_merge($validated, [
            'college_id' => $collegeId,
            'slug' => Str::slug($validated['name']).'-'.Str::lower(Str::random(5)),
            'is_builtin' => false,
            'is_active' => true,
            'created_by' => $request->user()?->id,
        ]));

        return redirect()->back()->with('success', "College requirement template \"{$validated['name']}\" created.");
    }

    public function update(Request $request, RequirementTemplate $template): RedirectResponse
    {
        if ($template->is_builtin) {
            return redirect()->back()->with('error', 'Built-in templates cannot be edited directly. Duplicate the template to customize it for your college.');
        }

        $validated = $this->validateTemplate($request);
        $template->update($validated);

        return redirect()->back()->with('success', "Requirement template \"{$template->name}\" updated. Changes apply to future requirements.");
    }

    public function duplicate(Request $request, RequirementTemplate $template, RequirementTemplateService $service): RedirectResponse
    {
        $collegeId = $this->resolveCollegeId($request);
        $copy = $service->duplicateForCollege($template, $collegeId, $request->user());

        return redirect()->back()->with('success', "Duplicated template as \"{$copy->name}\" for your college.");
    }

    public function destroy(RequirementTemplate $template): RedirectResponse
    {
        if ($template->is_builtin) {
            return redirect()->back()->with('error', 'Built-in institutional templates cannot be deleted.');
        }

        $name = $template->name;
        $template->delete();

        return redirect()->back()->with('success', "College template \"{$name}\" deleted.");
    }

    /**
     * @return array<string, mixed>
     */
    protected function validateTemplate(Request $request): array
    {
        $validated = $request->validate([
            'name' => 'required|string|max:160',
            'title_default' => 'required|string|max:255',
            'document_type' => 'nullable|string|max:80',
            'category' => 'nullable|string|max:160',
            'description' => 'nullable|string',
            'instructions' => 'nullable|string',
            'submission_scope' => 'required|string|in:per_faculty,per_course,per_section,course_shared,program,custom',
            'allowed_scopes' => 'nullable|array',
            'allowed_scopes.*' => 'string|in:per_faculty,per_course,per_section,course_shared,program,custom',
            'assignment_rule' => 'nullable|string|max:80',
            'exam_period_default' => 'nullable|string|max:60',
            'timing_rule' => 'nullable|string|max:160',
            'required_files' => 'nullable|array',
            'optional_files' => 'nullable|array',
            'blank_forms' => 'nullable|array',
            'allowed_file_formats' => 'nullable|string|max:255',
            'max_file_size_mb' => 'nullable|integer|min:1|max:200',
            'reviewer_role' => 'nullable|string|max:80',
            'late_submission_policy' => 'nullable|string|in:allowed_with_flag,blocked,allowed_grace_only',
            'allow_late_submissions' => 'nullable|boolean',
            'allow_revisions' => 'nullable|boolean',
            'allow_bulk_submissions' => 'nullable|boolean',
            'link_prior_submissions' => 'nullable|boolean',
        ]);

        $validated['document_type'] = strtoupper(trim((string) ($validated['document_type'] ?? 'DOC'))) ?: 'DOC';
        $validated['category'] = $validated['category'] ?? 'Teaching and Learning Requirements';
        $validated['allowed_file_formats'] = $validated['allowed_file_formats'] ?? 'pdf,docx';
        $validated['max_file_size_mb'] = (int) ($validated['max_file_size_mb'] ?? 25);
        $validated['reviewer_role'] = $validated['reviewer_role'] ?? 'single_program_head';
        $validated['late_submission_policy'] = $validated['late_submission_policy'] ?? 'allowed_with_flag';
        $validated['allow_late_submissions'] = array_key_exists('allow_late_submissions', $validated)
            ? (bool) $validated['allow_late_submissions']
            : ($validated['late_submission_policy'] !== 'blocked');
        $validated['allow_revisions'] = array_key_exists('allow_revisions', $validated) ? (bool) $validated['allow_revisions'] : true;
        $validated['allow_bulk_submissions'] = array_key_exists('allow_bulk_submissions', $validated) ? (bool) $validated['allow_bulk_submissions'] : true;
        $validated['link_prior_submissions'] = (bool) ($validated['link_prior_submissions'] ?? false);

        return $validated;
    }

    protected function resolveCollegeId(Request $request): ?int
    {
        $user = $request->user();
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $scopeType = strtolower((string) ($activeAssignment['scope_type'] ?? ''));
        $scopeId = $activeAssignment['scope_id'] ?? null;

        if ($scopeType === 'college' && $scopeId) {
            return (int) $scopeId;
        }
        if ($scopeType === 'program' && $scopeId) {
            return Program::find($scopeId)?->college_id;
        }

        return $user?->resolveActiveCollege()?->id;
    }
}
