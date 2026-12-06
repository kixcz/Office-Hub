import React, { useState } from 'react';
import { router } from '@inertiajs/react';
import {
    BookOpen,
    Building2,
    CheckCircle2,
    Clock,
    Copy,
    Edit,
    FileCheck2,
    Layers,
    Plus,
    ShieldCheck,
    Sparkles,
    Trash2,
    Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export interface RequirementTemplateItem {
    id: number;
    college_id: number | null;
    slug: string;
    name: string;
    title_default: string;
    document_type: string;
    category: string;
    description: string | null;
    instructions: string | null;
    submission_scope: string;
    allowed_scopes: string[] | null;
    assignment_rule: string;
    exam_period_default: string | null;
    timing_rule: string | null;
    required_files: { key: string; label: string }[] | null;
    optional_files: { key: string; label: string }[] | null;
    blank_forms: { name: string; url?: string }[] | null;
    allowed_file_formats: string;
    max_file_size_mb: number;
    reviewer_role: string;
    late_submission_policy: string;
    allow_late_submissions: boolean;
    allow_revisions: boolean;
    allow_bulk_submissions: boolean;
    link_prior_submissions: boolean;
    is_builtin: boolean;
}

const SCOPE_LABELS: Record<string, string> = {
    per_faculty: 'Faculty',
    per_course: 'Faculty × Course',
    per_section: 'Faculty × Course × Section',
    course_shared: 'Course — Shared',
    program: 'Program',
    custom: 'Custom',
};

const REVIEWER_LABELS: Record<string, string> = {
    single_program_head: 'Program Head',
    single_dean: 'College Dean',
    sequential_ph_then_dean: 'Program Head → Dean / QA',
    custom: 'Designated Reviewer',
    none: 'No Approval Required',
};

interface Props {
    templates: RequirementTemplateItem[];
    onUseTemplate: (template: RequirementTemplateItem) => void;
}

export function RequirementTemplatesSection({ templates, onUseTemplate }: Props) {
    const [editingTemplate, setEditingTemplate] = useState<RequirementTemplateItem | null>(null);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    // Form state for create / edit college template
    const [name, setName] = useState('');
    const [titleDefault, setTitleDefault] = useState('');
    const [documentType, setDocumentType] = useState('DOC');
    const [category, setCategory] = useState('Teaching and Learning Requirements');
    const [instructions, setInstructions] = useState('');
    const [submissionScope, setSubmissionScope] = useState('per_course');
    const [examPeriodDefault, setExamPeriodDefault] = useState('Midterm');
    const [timingRule, setTimingRule] = useState('');
    const [requiredFilesText, setRequiredFilesText] = useState('');
    const [optionalFilesText, setOptionalFilesText] = useState('');
    const [allowedFileFormats, setAllowedFileFormats] = useState('pdf,docx');
    const [maxFileSizeMb, setMaxFileSizeMb] = useState(25);
    const [reviewerRole, setReviewerRole] = useState('single_program_head');
    const [latePolicy, setLatePolicy] = useState('allowed_with_flag');

    const openCreateModal = () => {
        setEditingTemplate(null);
        setName('');
        setTitleDefault('');
        setDocumentType('DOC');
        setCategory('Teaching and Learning Requirements');
        setInstructions('');
        setSubmissionScope('per_course');
        setExamPeriodDefault('Whole Semester');
        setTimingRule('End of Term');
        setRequiredFilesText('Main Submission Document');
        setOptionalFilesText('');
        setAllowedFileFormats('pdf,docx');
        setMaxFileSizeMb(25);
        setReviewerRole('single_program_head');
        setLatePolicy('allowed_with_flag');
        setIsCreateOpen(true);
    };

    const openEditModal = (tpl: RequirementTemplateItem) => {
        setEditingTemplate(tpl);
        setName(tpl.name);
        setTitleDefault(tpl.title_default);
        setDocumentType(tpl.document_type);
        setCategory(tpl.category);
        setInstructions(tpl.instructions || '');
        setSubmissionScope(tpl.submission_scope);
        setExamPeriodDefault(tpl.exam_period_default || 'Whole Semester');
        setTimingRule(tpl.timing_rule || '');
        setRequiredFilesText((tpl.required_files || []).map((f) => f.label).join(', '));
        setOptionalFilesText((tpl.optional_files || []).map((f) => f.label).join(', '));
        setAllowedFileFormats(tpl.allowed_file_formats || 'pdf,docx');
        setMaxFileSizeMb(tpl.max_file_size_mb || 25);
        setReviewerRole(tpl.reviewer_role || 'single_program_head');
        setLatePolicy(tpl.late_submission_policy || 'allowed_with_flag');
        setIsCreateOpen(true);
    };

    const handleSaveTemplate = (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        const parseFiles = (txt: string) =>
            txt
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((label) => ({
                    key: label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                    label,
                }));

        const payload = {
            name: name.trim(),
            title_default: titleDefault.trim() || name.trim(),
            document_type: documentType.trim().toUpperCase() || 'DOC',
            category,
            instructions,
            submission_scope: submissionScope,
            exam_period_default: examPeriodDefault,
            timing_rule: timingRule,
            required_files: parseFiles(requiredFilesText),
            optional_files: parseFiles(optionalFilesText),
            allowed_file_formats: allowedFileFormats,
            max_file_size_mb: maxFileSizeMb,
            reviewer_role: reviewerRole,
            late_submission_policy: latePolicy,
            allow_late_submissions: latePolicy !== 'blocked',
        };

        if (editingTemplate) {
            router.put(`/compliance/requirement-templates/${editingTemplate.id}`, payload, {
                preserveScroll: true,
                onSuccess: () => setIsCreateOpen(false),
                onFinish: () => setSaving(false),
            });
        } else {
            router.post('/compliance/requirement-templates', payload, {
                preserveScroll: true,
                onSuccess: () => setIsCreateOpen(false),
                onFinish: () => setSaving(false),
            });
        }
    };

    const handleDuplicate = (tpl: RequirementTemplateItem) => {
        router.post(`/compliance/requirement-templates/${tpl.id}/duplicate`, {}, { preserveScroll: true });
    };

    const handleDelete = (tpl: RequirementTemplateItem) => {
        router.delete(`/compliance/requirement-templates/${tpl.id}`, { preserveScroll: true });
    };

    const builtinTemplates = templates.filter((t) => t.is_builtin);
    const collegeTemplates = templates.filter((t) => !t.is_builtin);

    const renderTemplateCard = (tpl: RequirementTemplateItem) => {
        const reqFiles = tpl.required_files || [];
        const optFiles = tpl.optional_files || [];
        return (
            <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition hover:border-[#0B3A67]/40 hover:shadow-md"
            >
                <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="text-sm font-black text-slate-900">{tpl.name}</h4>
                                <span
                                    className={cn(
                                        'rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase',
                                        tpl.is_builtin
                                            ? 'bg-[#0B3A67]/10 text-[#0B3A67]'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    )}
                                >
                                    {tpl.is_builtin ? 'Built-in' : 'College Template'}
                                </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                                {tpl.description || tpl.instructions || 'Configurable requirement template.'}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                            <Layers className="h-3 w-3 text-[#7B1113]" />
                            {SCOPE_LABELS[tpl.submission_scope] || tpl.submission_scope}
                        </span>
                        {tpl.timing_rule && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-amber-800">
                                <Clock className="h-3 w-3" />
                                {tpl.timing_rule}
                            </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[#0B3A67]">
                            <ShieldCheck className="h-3 w-3" />
                            {REVIEWER_LABELS[tpl.reviewer_role] || tpl.reviewer_role}
                        </span>
                    </div>

                    {reqFiles.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-slate-100">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                Required Uploads ({reqFiles.length})
                            </p>
                            <div className="flex flex-wrap gap-1">
                                {reqFiles.map((f) => (
                                    <span
                                        key={f.key}
                                        className="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#7B1113]"
                                    >
                                        {f.label}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    {optFiles.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                            <span className="font-bold text-slate-400">Optional:</span>
                            {optFiles.map((f) => f.label).join(', ')}
                        </div>
                    )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => onUseTemplate(tpl)}
                        className="h-8 gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-3.5 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
                    >
                        <Sparkles className="h-3.5 w-3.5" />
                        Use Template
                    </Button>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => handleDuplicate(tpl)}
                            title="Duplicate & customize for your college"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                            <Copy className="h-3 w-3" />
                            Duplicate
                        </button>
                        {!tpl.is_builtin && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => openEditModal(tpl)}
                                    title="Edit college template"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                                >
                                    <Edit className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDelete(tpl)}
                                    title="Delete college template"
                                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-6">
            {/* Header Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                <div>
                    <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                        <FileCheck2 className="h-5 w-5 text-[#7B1113]" />
                        Requirement Templates
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Start from any of the 8 built-in ASCEND templates, duplicate one to adjust defaults, or create a college-specific template. Template edits apply to future requirements only.
                    </p>
                </div>
                <Button
                    type="button"
                    onClick={openCreateModal}
                    className="h-9 gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-4 text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer shrink-0"
                >
                    <Plus className="h-4 w-4" />
                    Create College Template
                </Button>
            </div>

            {/* College-Specific Templates */}
            {collegeTemplates.length > 0 && (
                <div className="space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                        College-Specific Templates ({collegeTemplates.length})
                    </h3>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {collegeTemplates.map(renderTemplateCard)}
                    </div>
                </div>
            )}

            {/* 8 Built-In Templates */}
            <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Built-In Institutional Templates ({builtinTemplates.length})
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {builtinTemplates.map(renderTemplateCard)}
                </div>
            </div>

            {/* Create / Edit College Template Modal */}
            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                <DialogContent className="max-w-2xl rounded-2xl p-0 overflow-hidden bg-white">
                    <DialogHeader className="bg-gradient-to-r from-[#0B3A67] via-[#3A2246] to-[#7B1113] px-6 py-4 text-white text-left">
                        <DialogTitle className="text-base font-extrabold text-white">
                            {editingTemplate ? 'Edit College Template' : 'Create College Requirement Template'}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-white/80">
                            Changes apply to future requirements created from this template; published requirements keep their original snapshot.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveTemplate} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Template Name *</Label>
                                <Input
                                    required
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="e.g., CIDS Lab Manual Submission"
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Default Requirement Title *</Label>
                                <Input
                                    required
                                    value={titleDefault}
                                    onChange={(e) => setTitleDefault(e.target.value)}
                                    placeholder="e.g., Laboratory Manual"
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Submission Scope</Label>
                                <select
                                    value={submissionScope}
                                    onChange={(e) => setSubmissionScope(e.target.value)}
                                    className="h-9.5 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                                >
                                    <option value="per_faculty">Faculty</option>
                                    <option value="per_course">Faculty × Course</option>
                                    <option value="per_section">Faculty × Course × Section</option>
                                    <option value="course_shared">Course — Shared</option>
                                    <option value="program">Program</option>
                                    <option value="custom">Custom</option>
                                </select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Document Code</Label>
                                <Input
                                    value={documentType}
                                    onChange={(e) => setDocumentType(e.target.value)}
                                    className="h-9.5 rounded-xl text-xs uppercase font-semibold"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Default Reviewer</Label>
                                <select
                                    value={reviewerRole}
                                    onChange={(e) => setReviewerRole(e.target.value)}
                                    className="h-9.5 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                                >
                                    <option value="single_program_head">Program Head</option>
                                    <option value="single_dean">College Dean</option>
                                    <option value="sequential_ph_then_dean">Program Head → Dean / QA</option>
                                    <option value="custom">Designated Reviewer</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Required Files (comma-separated)</Label>
                                <Input
                                    value={requiredFilesText}
                                    onChange={(e) => setRequiredFilesText(e.target.value)}
                                    placeholder="Table of Specifications, Test Questionnaire"
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Optional Files (comma-separated)</Label>
                                <Input
                                    value={optionalFilesText}
                                    onChange={(e) => setOptionalFilesText(e.target.value)}
                                    placeholder="Answer Key, Rubric"
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Allowed Formats</Label>
                                <Input
                                    value={allowedFileFormats}
                                    onChange={(e) => setAllowedFileFormats(e.target.value)}
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Timing Rule</Label>
                                <Input
                                    value={timingRule}
                                    onChange={(e) => setTimingRule(e.target.value)}
                                    placeholder="Before Midterm Exam Period"
                                    className="h-9.5 rounded-xl text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs font-bold">Late Policy</Label>
                                <select
                                    value={latePolicy}
                                    onChange={(e) => setLatePolicy(e.target.value)}
                                    className="h-9.5 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                                >
                                    <option value="allowed_with_flag">Allow Late (Flagged)</option>
                                    <option value="blocked">Block Late Submissions</option>
                                    <option value="allowed_grace_only">Grace Period Only</option>
                                </select>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <Label className="text-xs font-bold">Default Instructions for Faculty</Label>
                            <textarea
                                rows={3}
                                value={instructions}
                                onChange={(e) => setInstructions(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                            />
                        </div>

                        <DialogFooter className="gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setIsCreateOpen(false)}
                                className="rounded-xl text-xs font-bold cursor-pointer"
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={saving}
                                className="rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-xs font-bold text-white cursor-pointer"
                            >
                                {saving ? 'Saving...' : editingTemplate ? 'Save Template Changes' : 'Create Template'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
