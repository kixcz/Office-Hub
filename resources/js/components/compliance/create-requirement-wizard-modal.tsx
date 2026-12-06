import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Bell,
    BookOpen,
    Building2,
    Calendar,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock,
    FileCheck2,
    FileText,
    FileUp,
    FolderPlus,
    GraduationCap,
    Layers,
    Loader2,
    Plus,
    RefreshCw,
    Save,
    Send,
    Settings,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    UserCheck,
    Users,
    X,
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
import type { RequirementTemplateItem } from '@/components/compliance/requirement-templates-section';

export interface WizardProgramOption {
    id: number;
    code: string;
    name: string;
}

export interface WizardFacultyOption {
    id: number;
    first_name: string;
    last_name: string;
    email: string;
    employment_status?: string | null;
    program?: { code: string; name: string };
}

export interface WizardAcademicPeriodOption {
    id: number;
    code?: string;
    name?: string;
    academic_year: string;
    semester: string;
    is_current: boolean;
}

export interface WizardQmsDocumentOption {
    id: number;
    document_code: string;
    title: string;
    revision_number: string;
}

export interface WizardReviewerOption {
    id: number;
    name: string;
    email: string;
    role_label?: string;
}

interface PreviewCheck {
    key: string;
    passed: boolean;
    severity: 'ok' | 'warning' | 'error';
    label: string;
    detail: string;
}

interface PublicationPreviewData {
    eligible_faculty_count: number;
    distinct_course_assignments_count: number;
    section_offerings_count: number;
    required_submissions_count: number;
    scope_counts: {
        per_faculty: number;
        per_course: number;
        per_section: number;
        custom: number;
    };
    has_published_loading: boolean;
    loading_status: string;
    loading_source_label: string;
    checks: PreviewCheck[];
    sample_obligations: {
        faculty_name: string;
        program_code: string;
        course_code: string | null;
        course_title: string | null;
        assigned_sections: string[];
    }[];
    simulator: {
        faculty_name: string;
        is_live_data: boolean;
        offerings: { course_code: string; course_title: string; section: string }[];
        distinct_courses_count: number;
        sections_count: number;
        preview_by_scope: {
            per_faculty: { obligation: string; coverage: string }[];
            per_course: { obligation: string; coverage: string }[];
            per_section: { obligation: string; coverage: string }[];
        };
    };
}

export interface WizardInitialRequirement {
    id: number;
    title: string;
    document_type: string;
    category?: string;
    description?: string | null;
    submission_scope?: string;
    academic_period_id?: number | null;
    academic_year?: string;
    semester?: string;
    exam_period?: string | null;
    due_date_input?: string | null;
    due_date_raw?: string | null;
    open_date?: string | null;
    grace_period_days?: number;
    classification?: string;
    submission_instructions?: string | null;
    template_file_name?: string | null;
    applicable_programs?: number[];
    employment_classifications?: string[];
    exclude_study_leave?: boolean;
    target_faculty_ids?: number[];
    required_file_types?: string;
    max_file_size_mb?: number;
    naming_convention?: string | null;
    required_attachments?: string[];
    allow_late_submissions?: boolean;
    allow_revisions?: boolean;
    allow_bulk_submissions?: boolean;
    automated_reminders?: boolean;
    notify_days_before_due?: number;
    loading_sync_enabled?: boolean;
    requires_approval?: boolean;
    approval_workflow?: string;
    reviewer_id?: number | null;
    approver_id?: number | null;
    assigned_reviewer_ids?: number[];
    qms_document_id?: number | null;
    status?: string;
}

export interface CreateRequirementWizardModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    programs: WizardProgramOption[];
    faculties: WizardFacultyOption[];
    academicPeriods: WizardAcademicPeriodOption[];
    qmsDocuments: WizardQmsDocumentOption[];
    reviewers: WizardReviewerOption[];
    initialRequirement?: WizardInitialRequirement | null;
    selectedTemplate?: RequirementTemplateItem | null;
}

const WIZARD_STEPS = [
    { id: 1, title: 'General Information', short: 'General Info', icon: FileText },
    { id: 2, title: 'Scope & Applicability', short: 'Scope & Loading', icon: Layers },
    { id: 3, title: 'Policies & Review', short: 'Policies', icon: ShieldCheck },
    { id: 4, title: 'Review & Publish', short: 'Review & Publish', icon: Send },
] as const;

const SCOPE_CARDS = [
    {
        key: 'per_faculty',
        title: 'Per Faculty',
        badge: '1 per faculty',
        description: 'Generates one submission obligation for every eligible faculty member, regardless of teaching load.',
        examples: 'IPCR, Individual Accomplishment Report, personal documents',
        icon: Users,
    },
    {
        key: 'per_course',
        title: 'Per Distinct Course',
        badge: 'Auto from loading',
        description: 'Generates one obligation per distinct course handled. Multiple sections of the same course consolidate into one obligation.',
        examples: 'TOS, Test Questionnaire (TQ), Course Syllabus, Instructional Materials',
        icon: BookOpen,
    },
    {
        key: 'per_section',
        title: 'Per Course Section',
        badge: 'Section-level',
        description: 'Generates separate submission obligations for every assigned course-section combination.',
        examples: 'Class Records, Report of Grades (ROG), Student Attendance',
        icon: Building2,
    },
    {
        key: 'custom',
        title: 'Custom Assignment',
        badge: 'Manual selection',
        description: 'Manually target selected faculty members or committee assignees for specialized deliverables.',
        examples: 'Accreditation Exhibits, Committee Reports, Special Assignments',
        icon: UserCheck,
    },
] as const;

const FORMAT_PRESETS = ['pdf', 'docx', 'xlsx', 'pptx', 'zip', 'jpg', 'png'];

const EMPLOYMENT_OPTIONS = ['Regular', 'Permanent', 'Temporary', 'Part-Time', 'Contractual'];

const APPROVAL_WORKFLOW_LABELS: Record<string, string> = {
    none: 'No Administrative Approval (Auto-Compliant)',
    single_program_head: 'Single-Level · Program Head',
    single_dean: 'Single-Level · College Dean',
    sequential_ph_then_dean: 'Sequential Multi-Level · Program Head → Dean',
    custom: 'Custom Designated Reviewer & Approver',
};

function getCsrfToken(): string {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]');
    if (meta?.content) {
        return meta.content;
    }
    const match = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

export function CreateRequirementWizardModal({
    open,
    onOpenChange,
    programs = [],
    faculties = [],
    academicPeriods = [],
    qmsDocuments = [],
    reviewers = [],
    initialRequirement = null,
    selectedTemplate = null,
}: CreateRequirementWizardModalProps) {
    const isEditMode = Boolean(initialRequirement?.id);
    const defaultPeriod = useMemo(
        () => academicPeriods.find((p) => p.is_current) || academicPeriods[0] || null,
        [academicPeriods]
    );

    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [submittingMode, setSubmittingMode] = useState<'draft' | 'publish' | null>(null);
    const [stepError, setStepError] = useState<string | null>(null);
    const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

    // Step 1 — General Information
    const [title, setTitle] = useState('');
    const [documentType, setDocumentType] = useState('TOS');
    const [category, setCategory] = useState('Teaching and Learning Requirements');
    const [academicPeriodId, setAcademicPeriodId] = useState<string>(defaultPeriod ? String(defaultPeriod.id) : '');
    const [academicYear, setAcademicYear] = useState(defaultPeriod?.academic_year || 'AY 2026–2027');
    const [semester, setSemester] = useState(defaultPeriod?.semester || '1st Semester');
    const [examPeriod, setExamPeriod] = useState('Midterm');
    const [dueDate, setDueDate] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return `${d.toISOString().slice(0, 10)}T23:59`;
    });
    const [openDate, setOpenDate] = useState(() => `${new Date().toISOString().slice(0, 10)}T08:00`);
    const [gracePeriodDays, setGracePeriodDays] = useState<number>(0);
    const [classification, setClassification] = useState<'mandatory' | 'optional'>('mandatory');
    const [description, setDescription] = useState('');
    const [submissionInstructions, setSubmissionInstructions] = useState('');
    const [templateFile, setTemplateFile] = useState<File | null>(null);

    // Step 2 — Submission Scope & Applicability
    const [submissionScope, setSubmissionScope] = useState<'per_faculty' | 'per_course' | 'per_section' | 'custom'>('per_course');
    const [applicablePrograms, setApplicablePrograms] = useState<number[]>([]);
    const [employmentClassifications, setEmploymentClassifications] = useState<string[]>([]);
    const [excludeStudyLeave, setExcludeStudyLeave] = useState<boolean>(true);
    const [targetFacultyIds, setTargetFacultyIds] = useState<number[]>([]);
    const [facultySearch, setFacultySearch] = useState('');
    const [simulatorScope, setSimulatorScope] = useState<'per_faculty' | 'per_course' | 'per_section'>('per_course');

    // Step 3 — Submission & Review Policies
    const [requiredFileTypes, setRequiredFileTypes] = useState('pdf,docx');
    const [maxFileSizeMb, setMaxFileSizeMb] = useState<number>(25);
    const [namingConvention, setNamingConvention] = useState('');
    const [requiredAttachments, setRequiredAttachments] = useState<string[]>([]);
    const [attachmentInput, setAttachmentInput] = useState('');
    const [allowLateSubmissions, setAllowLateSubmissions] = useState<boolean>(true);
    const [allowRevisions, setAllowRevisions] = useState<boolean>(true);
    const [allowBulkSubmissions, setAllowBulkSubmissions] = useState<boolean>(true);
    const [automatedReminders, setAutomatedReminders] = useState<boolean>(true);
    const [notifyDaysBeforeDue, setNotifyDaysBeforeDue] = useState<number>(3);
    const [loadingSyncEnabled, setLoadingSyncEnabled] = useState<boolean>(true);
    const [requiresApproval, setRequiresApproval] = useState<boolean>(true);
    const [approvalWorkflow, setApprovalWorkflow] = useState<string>('single_program_head');
    const [reviewerId, setReviewerId] = useState<string>('');
    const [approverId, setApproverId] = useState<string>('');
    const [assignedReviewerIds, setAssignedReviewerIds] = useState<number[]>([]);
    const [reviewerSearch, setReviewerSearch] = useState<string>('');
    const [qmsDocumentId, setQmsDocumentId] = useState<string>('');

    // Live DB Preview & Simulator State
    const [previewData, setPreviewData] = useState<PublicationPreviewData | null>(null);
    const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
    const [showSampleObligations, setShowSampleObligations] = useState<boolean>(false);
    const wasOpenRef = useRef(false);

    // Reset or hydrate state cleanly only when modal transitions from closed -> open
    useEffect(() => {
        if (!open) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) {
            return;
        }
        wasOpenRef.current = true;
        setStep(1);
        setStepError(null);
        setServerErrors({});
        setSubmittingMode(null);
        setShowSampleObligations(false);

        if (initialRequirement) {
            setTitle(initialRequirement.title || '');
            setDocumentType(initialRequirement.document_type || 'TOS');
            setCategory(initialRequirement.category || 'Teaching and Learning Requirements');
            setAcademicPeriodId(
                initialRequirement.academic_period_id
                    ? String(initialRequirement.academic_period_id)
                    : defaultPeriod
                    ? String(defaultPeriod.id)
                    : ''
            );
            setAcademicYear(initialRequirement.academic_year || defaultPeriod?.academic_year || 'AY 2026–2027');
            setSemester(initialRequirement.semester || defaultPeriod?.semester || '1st Semester');
            setExamPeriod(initialRequirement.exam_period || 'Midterm');
            setDueDate(
                initialRequirement.due_date_input ||
                    (initialRequirement.due_date_raw ? `${initialRequirement.due_date_raw}T23:59` : '')
            );
            setOpenDate(initialRequirement.open_date || '');
            setGracePeriodDays(Number(initialRequirement.grace_period_days ?? 0));
            setClassification(initialRequirement.classification === 'optional' ? 'optional' : 'mandatory');
            setDescription(initialRequirement.description || '');
            setSubmissionInstructions(initialRequirement.submission_instructions || '');
            setTemplateFile(null);

            const scope = (initialRequirement.submission_scope || 'per_faculty') as
                | 'per_faculty'
                | 'per_course'
                | 'per_section'
                | 'custom';
            setSubmissionScope(scope);
            setApplicablePrograms(Array.isArray(initialRequirement.applicable_programs) ? initialRequirement.applicable_programs : []);
            setEmploymentClassifications(
                Array.isArray(initialRequirement.employment_classifications) ? initialRequirement.employment_classifications : []
            );
            setExcludeStudyLeave(initialRequirement.exclude_study_leave ?? true);
            setTargetFacultyIds(Array.isArray(initialRequirement.target_faculty_ids) ? initialRequirement.target_faculty_ids : []);

            setRequiredFileTypes(initialRequirement.required_file_types || 'pdf,docx');
            setMaxFileSizeMb(Number(initialRequirement.max_file_size_mb ?? 25));
            setNamingConvention(initialRequirement.naming_convention || '');
            setRequiredAttachments(Array.isArray(initialRequirement.required_attachments) ? initialRequirement.required_attachments : []);
            setAllowLateSubmissions(initialRequirement.allow_late_submissions ?? true);
            setAllowRevisions(initialRequirement.allow_revisions ?? true);
            setAllowBulkSubmissions(initialRequirement.allow_bulk_submissions ?? true);
            setAutomatedReminders(initialRequirement.automated_reminders ?? true);
            setNotifyDaysBeforeDue(Number(initialRequirement.notify_days_before_due ?? 3));
            setLoadingSyncEnabled(initialRequirement.loading_sync_enabled ?? true);
            setRequiresApproval(initialRequirement.requires_approval ?? true);
            setApprovalWorkflow(initialRequirement.approval_workflow || 'single_program_head');
            setReviewerId(initialRequirement.reviewer_id ? String(initialRequirement.reviewer_id) : '');
            setApproverId(initialRequirement.approver_id ? String(initialRequirement.approver_id) : '');
            setAssignedReviewerIds(
                Array.isArray(initialRequirement.assigned_reviewer_ids)
                    ? initialRequirement.assigned_reviewer_ids
                    : initialRequirement.reviewer_id
                    ? [initialRequirement.reviewer_id]
                    : []
            );
            setReviewerSearch('');
            setQmsDocumentId(initialRequirement.qms_document_id ? String(initialRequirement.qms_document_id) : '');
        } else if (selectedTemplate) {
            setTitle(selectedTemplate.title_default || selectedTemplate.name || '');
            setDocumentType(selectedTemplate.document_type || 'DOC');
            setCategory(selectedTemplate.category || 'Teaching and Learning Requirements');
            setDescription(selectedTemplate.description || '');
            setSubmissionInstructions(selectedTemplate.instructions || '');
            setExamPeriod(selectedTemplate.exam_period_default || 'Midterm');
            const mappedScope = (
                ['per_faculty', 'per_course', 'per_section', 'custom'].includes(selectedTemplate.submission_scope)
                    ? selectedTemplate.submission_scope
                    : selectedTemplate.submission_scope === 'course_shared'
                    ? 'per_course'
                    : 'custom'
            ) as 'per_faculty' | 'per_course' | 'per_section' | 'custom';
            setSubmissionScope(mappedScope);
            setRequiredFileTypes(selectedTemplate.allowed_file_formats || 'pdf,docx');
            setMaxFileSizeMb(Number(selectedTemplate.max_file_size_mb ?? 25));
            setRequiredAttachments((selectedTemplate.required_files || []).map((f) => f.label));
            setAllowLateSubmissions(Boolean(selectedTemplate.allow_late_submissions ?? true));
            setAllowRevisions(Boolean(selectedTemplate.allow_revisions ?? true));
            setAllowBulkSubmissions(Boolean(selectedTemplate.allow_bulk_submissions ?? true));
            setApprovalWorkflow(selectedTemplate.reviewer_role || 'single_program_head');
            if (!academicPeriodId && defaultPeriod) {
                setAcademicPeriodId(String(defaultPeriod.id));
                setAcademicYear(defaultPeriod.academic_year);
                setSemester(defaultPeriod.semester);
            }
        } else if (!academicPeriodId && defaultPeriod) {
            setAcademicPeriodId(String(defaultPeriod.id));
            setAcademicYear(defaultPeriod.academic_year);
            setSemester(defaultPeriod.semester);
        }
    }, [open, initialRequirement, defaultPeriod]);

    // Sync simulator tab whenever main scope changes (for non-custom scopes)
    useEffect(() => {
        if (submissionScope !== 'custom') {
            setSimulatorScope(submissionScope);
        }
    }, [submissionScope]);

    const fetchPublicationPreview = useCallback(async () => {
        setLoadingPreview(true);
        try {
            const response = await fetch('/compliance/requirements/preview-publication', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-CSRF-TOKEN': getCsrfToken(),
                },
                body: JSON.stringify({
                    title: title.trim() || 'Requirement Preview',
                    document_type: documentType.trim() || 'DOC',
                    academic_period_id: academicPeriodId ? Number(academicPeriodId) : null,
                    academic_year: academicYear,
                    semester,
                    submission_scope: submissionScope,
                    applicable_programs: applicablePrograms,
                    target_faculty_ids: submissionScope === 'custom' || targetFacultyIds.length > 0 ? targetFacultyIds : [],
                    employment_classifications: employmentClassifications,
                    exclude_study_leave: excludeStudyLeave,
                }),
            });

            if (response.ok) {
                const json = (await response.json()) as PublicationPreviewData;
                setPreviewData(json);
            }
        } catch (err) {
            console.error('Failed to fetch publication preview:', err);
        } finally {
            setLoadingPreview(false);
        }
    }, [
        title,
        documentType,
        academicPeriodId,
        academicYear,
        semester,
        submissionScope,
        applicablePrograms,
        targetFacultyIds,
        employmentClassifications,
        excludeStudyLeave,
    ]);

    // Refresh live DB preview when entering Step 2 or Step 4, or when scope/recipient filters change on those steps
    useEffect(() => {
        if (!open || (step !== 2 && step !== 4)) {
            return;
        }
        const timer = setTimeout(() => {
            void fetchPublicationPreview();
        }, 180);

        return () => clearTimeout(timer);
    }, [open, step, fetchPublicationPreview]);

    const activeFormatsList = useMemo(
        () =>
            requiredFileTypes
                .split(',')
                .map((f) => f.trim().toLowerCase())
                .filter(Boolean),
        [requiredFileTypes]
    );

    const toggleFormat = (fmt: string) => {
        const exists = activeFormatsList.includes(fmt);
        const next = exists ? activeFormatsList.filter((f) => f !== fmt) : [...activeFormatsList, fmt];
        setRequiredFileTypes(next.length > 0 ? next.join(',') : 'pdf');
    };

    const addAttachmentTag = () => {
        const trimmed = attachmentInput.trim();
        if (!trimmed) {
            return;
        }
        if (!requiredAttachments.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
            setRequiredAttachments((prev) => [...prev, trimmed]);
        }
        setAttachmentInput('');
    };

    const validateCurrentStep = (): boolean => {
        setStepError(null);
        if (step === 1) {
            if (!title.trim()) {
                setStepError('Please enter a Requirement Title before continuing.');
                return false;
            }
            if (!documentType.trim()) {
                setStepError('Please provide a Document / Short Code (e.g., TOS, TQ, SYLLABUS).');
                return false;
            }
            if (!dueDate) {
                setStepError('Please select a Submission Deadline.');
                return false;
            }
        }
        if (step === 2 && submissionScope === 'custom' && targetFacultyIds.length === 0) {
            setStepError('Custom Assignment requires selecting at least one faculty recipient.');
            return false;
        }
        return true;
    };

    const handleNext = () => {
        if (!validateCurrentStep()) {
            return;
        }
        setStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : prev));
    };

    const handleBack = () => {
        setStepError(null);
        setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : prev));
    };

    const resetForm = () => {
        setTitle('');
        setDocumentType('TOS');
        setDescription('');
        setSubmissionInstructions('');
        setTemplateFile(null);
        setSubmissionScope('per_course');
        setApplicablePrograms([]);
        setEmploymentClassifications([]);
        setExcludeStudyLeave(true);
        setTargetFacultyIds([]);
        setRequiredAttachments([]);
        setAttachmentInput('');
        setQmsDocumentId('');
        setReviewerId('');
        setApproverId('');
        setStep(1);
    };

    const handleSubmitWizard = (publishAction: 'draft' | 'publish') => {
        if (!validateCurrentStep()) {
            return;
        }

        setSubmittingMode(publishAction);
        setServerErrors({});

        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('document_type', documentType.trim());
        formData.append('category', category);
        if (academicPeriodId) {
            formData.append('academic_period_id', academicPeriodId);
        }
        formData.append('academic_year', academicYear);
        formData.append('semester', semester);
        formData.append('exam_period', examPeriod);
        formData.append('due_date', dueDate);
        if (openDate) {
            formData.append('open_date', openDate);
        }
        formData.append('grace_period_days', String(gracePeriodDays));
        formData.append('classification', classification);
        formData.append('description', description);
        formData.append('submission_instructions', submissionInstructions);
        if (templateFile) {
            formData.append('template_file', templateFile);
        }

        formData.append('submission_scope', submissionScope);
        applicablePrograms.forEach((pid, idx) => formData.append(`applicable_programs[${idx}]`, String(pid)));
        employmentClassifications.forEach((ec, idx) => formData.append(`employment_classifications[${idx}]`, ec));
        formData.append('exclude_study_leave', excludeStudyLeave ? '1' : '0');
        targetFacultyIds.forEach((fid, idx) => formData.append(`target_faculty_ids[${idx}]`, String(fid)));

        formData.append('required_file_types', requiredFileTypes);
        formData.append('max_file_size_mb', String(maxFileSizeMb));
        formData.append('naming_convention', namingConvention);
        requiredAttachments.forEach((att, idx) => formData.append(`required_attachments[${idx}]`, att));
        formData.append('allow_late_submissions', allowLateSubmissions ? '1' : '0');
        formData.append('allow_revisions', allowRevisions ? '1' : '0');
        formData.append('allow_bulk_submissions', allowBulkSubmissions ? '1' : '0');
        formData.append('automated_reminders', automatedReminders ? '1' : '0');
        formData.append('notify_days_before_due', String(notifyDaysBeforeDue));
        formData.append('loading_sync_enabled', loadingSyncEnabled ? '1' : '0');
        formData.append('requires_approval', requiresApproval ? '1' : '0');
        formData.append('approval_workflow', requiresApproval ? approvalWorkflow : 'none');
        if (reviewerId) {
            formData.append('reviewer_id', reviewerId);
        }
        if (approverId) {
            formData.append('approver_id', approverId);
        }
        assignedReviewerIds.forEach((rid, idx) => formData.append(`assigned_reviewer_ids[${idx}]`, String(rid)));
        if (qmsDocumentId) {
            formData.append('qms_document_id', qmsDocumentId);
        }
        if (isEditMode && initialRequirement) {
            formData.append('_method', 'PUT');
            if (initialRequirement.status) {
                formData.append('status', initialRequirement.status);
            }
        } else {
            formData.append('publish_action', publishAction);
            formData.append('status', publishAction === 'draft' ? 'Draft' : 'Open');
        }

        const targetUrl =
            isEditMode && initialRequirement
                ? `/compliance/requirements/${initialRequirement.id}`
                : '/compliance/requirements';

        router.post(targetUrl, formData, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                if (!isEditMode) {
                    resetForm();
                }
                onOpenChange(false);
            },
            onError: (errs) => {
                setServerErrors(errs as Record<string, string>);
            },
            onFinish: () => {
                setSubmittingMode(null);
            },
        });
    };

    const filteredFaculties = useMemo(() => {
        if (!facultySearch.trim()) {
            return faculties;
        }
        const q = facultySearch.toLowerCase();
        return faculties.filter(
            (f) =>
                `${f.first_name} ${f.last_name}`.toLowerCase().includes(q) ||
                f.email.toLowerCase().includes(q) ||
                (f.program?.code || '').toLowerCase().includes(q)
        );
    }, [faculties, facultySearch]);

    const selectedQmsDoc = useMemo(
        () => qmsDocuments.find((d) => String(d.id) === qmsDocumentId) || null,
        [qmsDocuments, qmsDocumentId]
    );

    const formattedDueDate = useMemo(() => {
        if (!dueDate) {
            return 'Not set';
        }
        const parsed = new Date(dueDate);
        if (Number.isNaN(parsed.getTime())) {
            return dueDate;
        }
        return parsed.toLocaleString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
    }, [dueDate]);

    const currentScopeCard = SCOPE_CARDS.find((c) => c.key === submissionScope) || SCOPE_CARDS[0];
    const simPreviewRows = previewData?.simulator?.preview_by_scope?.[simulatorScope] ?? [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[93vh] w-[96vw] max-w-5xl flex-col overflow-hidden rounded-3xl border-slate-200 bg-white p-0 shadow-2xl">
                {/* Executive Navy-to-Maroon Header */}
                <DialogHeader className="shrink-0 bg-gradient-to-r from-[#0B3A67] via-[#3A2246] to-[#7B1113] px-6 py-4 text-left text-white">
                    <div className="flex items-center justify-between gap-4 pr-7">
                        <div className="flex items-center gap-3.5">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 backdrop-blur-sm">
                                <FolderPlus className="h-5 w-5 text-white" />
                            </div>
                            <div>
                                <DialogTitle className="text-lg font-extrabold tracking-tight text-white">
                                    {isEditMode ? 'Edit Requirement Configuration' : 'Create Requirement'}
                                </DialogTitle>
                                <DialogDescription className="mt-0.5 text-xs text-white/80">
                                    {isEditMode
                                        ? 'Update general information, submission scope, policies, and synchronize faculty obligations.'
                                        : '4-step configuration wizard connected to Published Faculty Loading, ISO Document Control, and Compliance Monitoring.'}
                                </DialogDescription>
                            </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-bold text-white">
                            Step {step} of 4
                        </span>
                    </div>
                </DialogHeader>

                {/* Clean Horizontal Connected Stepper */}
                <div className="shrink-0 border-b border-slate-200/80 bg-white px-6 py-3.5">
                    <div className="flex items-center justify-between gap-2 overflow-x-auto">
                        {WIZARD_STEPS.map((ws, idx) => {
                            const isCurrent = step === ws.id;
                            const isCompleted = step > ws.id;
                            return (
                                <React.Fragment key={ws.id}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (ws.id < step || validateCurrentStep()) {
                                                setStep(ws.id);
                                            }
                                        }}
                                        className={cn(
                                            'flex shrink-0 items-center gap-2.5 rounded-full px-3.5 py-1.5 text-left transition cursor-pointer',
                                            isCurrent
                                                ? 'bg-[#EEF2F8] text-slate-900 ring-1 ring-[#0B3A67]/15'
                                                : isCompleted
                                                ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100/80'
                                                : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-extrabold',
                                                isCurrent
                                                    ? 'bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white shadow-xs'
                                                    : isCompleted
                                                    ? 'bg-emerald-500 text-white'
                                                    : 'bg-slate-200/80 text-slate-600'
                                            )}
                                        >
                                            {isCompleted ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : ws.id}
                                        </span>
                                        <span className={cn('text-xs whitespace-nowrap', isCurrent ? 'font-extrabold text-slate-900' : 'font-semibold')}>
                                            {ws.short}
                                        </span>
                                    </button>
                                    {idx < WIZARD_STEPS.length - 1 && (
                                        <div
                                            className={cn(
                                                'hidden h-px flex-1 sm:block',
                                                step > ws.id ? 'bg-emerald-300' : 'bg-slate-200'
                                            )}
                                        />
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </div>
                </div>

                {/* Scrollable Wizard Step Body */}
                <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-6 py-5">
                    {(stepError || Object.keys(serverErrors).length > 0) && (
                        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                            <div className="space-y-0.5">
                                {stepError && <p>{stepError}</p>}
                                {Object.values(serverErrors).map((msg, i) => (
                                    <p key={i}>{msg}</p>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* ============================================================= */}
                    {/* STEP 1 — GENERAL INFORMATION                                  */}
                    {/* ============================================================= */}
                    {step === 1 && (
                        <div className="space-y-4">
                            {/* Top 2-Column Organized Cards */}
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                                {/* Left Card: Requirement Basics */}
                                <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                    <div className="flex items-start gap-3">
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600">
                                            <FileText className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-extrabold text-slate-900">Requirement Basics</h3>
                                            <p className="text-[11px] text-slate-500">
                                                Define the core details and classification of the requirement.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">
                                            Requirement Title <span className="text-rose-500">*</span>
                                        </Label>
                                        <Input
                                            value={title}
                                            onChange={(e) => setTitle(e.target.value)}
                                            placeholder="e.g., Final Table of Specifications (TOS), Course Syllabus"
                                            className="h-10 rounded-xl border-slate-200 bg-slate-50/70 text-xs focus:bg-white"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">
                                                Document Code <span className="text-rose-500">*</span>
                                            </Label>
                                            <Input
                                                value={documentType}
                                                onChange={(e) => setDocumentType(e.target.value)}
                                                placeholder="TOS, TQ, SYLLABUS"
                                                className="h-10 rounded-xl border-slate-200 bg-slate-50/70 text-xs font-semibold uppercase focus:bg-white"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">Category</Label>
                                            <select
                                                value={category}
                                                onChange={(e) => setCategory(e.target.value)}
                                                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 focus:border-[#0B3A67] focus:bg-white focus:outline-none"
                                            >
                                                <option value="Teaching and Learning Requirements">Teaching &amp; Learning</option>
                                                <option value="Course Documents">Course Documents</option>
                                                <option value="Grading and Assessment">Grading &amp; Assessment</option>
                                                <option value="Workload and Assignments">Workload &amp; Assignments</option>
                                                <option value="Performance Evaluation">Performance Evaluation</option>
                                                <option value="Research and Extension">Research &amp; Extension</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5 pt-0.5">
                                        <Label className="text-xs font-bold text-slate-700">Requirement Classification</Label>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <button
                                                type="button"
                                                onClick={() => setClassification('mandatory')}
                                                className={cn(
                                                    'h-10 rounded-xl border text-xs font-bold transition cursor-pointer',
                                                    classification === 'mandatory'
                                                        ? 'border-[#7B1113]/60 bg-[#7B1113]/[0.07] text-[#7B1113] shadow-2xs'
                                                        : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-white'
                                                )}
                                            >
                                                Mandatory
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setClassification('optional')}
                                                className={cn(
                                                    'h-10 rounded-xl border text-xs font-bold transition cursor-pointer',
                                                    classification === 'optional'
                                                        ? 'border-[#0B3A67]/60 bg-[#0B3A67]/[0.07] text-[#0B3A67] shadow-2xs'
                                                        : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-white'
                                                )}
                                            >
                                                Optional
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Right Card: Academic Context */}
                                <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                    <div className="flex items-start gap-3">
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600">
                                            <GraduationCap className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <h3 className="text-sm font-extrabold text-slate-900">Academic Context</h3>
                                            <p className="text-[11px] text-slate-500">
                                                Set the academic period, key dates, and grace period for this requirement.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">
                                                Academic Year &amp; Semester <span className="text-rose-500">*</span>
                                            </Label>
                                            <select
                                                value={academicPeriodId}
                                                onChange={(e) => {
                                                    const id = e.target.value;
                                                    setAcademicPeriodId(id);
                                                    const match = academicPeriods.find((p) => String(p.id) === id);
                                                    if (match) {
                                                        setAcademicYear(match.academic_year);
                                                        setSemester(match.semester);
                                                    }
                                                }}
                                                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 focus:border-[#0B3A67] focus:bg-white focus:outline-none"
                                            >
                                                {academicPeriods.map((ap) => (
                                                    <option key={ap.id} value={String(ap.id)}>
                                                        {ap.academic_year} · {ap.semester}
                                                        {ap.is_current ? ' (Current)' : ''}
                                                    </option>
                                                ))}
                                            </select>
                                            <p className="text-[10px] leading-snug text-slate-400">
                                                Determines which published faculty loading records are referenced.
                                            </p>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">Academic / Exam Period</Label>
                                            <select
                                                value={examPeriod}
                                                onChange={(e) => setExamPeriod(e.target.value)}
                                                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-800 focus:border-[#0B3A67] focus:bg-white focus:outline-none"
                                            >
                                                <option value="Prelim">Prelim</option>
                                                <option value="Midterm">Midterm</option>
                                                <option value="Final">Final</option>
                                                <option value="Whole Semester">Whole Semester</option>
                                                <option value="Other">Other Period</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">Open Date</Label>
                                            <Input
                                                type="datetime-local"
                                                value={openDate}
                                                onChange={(e) => setOpenDate(e.target.value)}
                                                className="h-10 rounded-xl border-slate-200 bg-slate-50/70 text-xs font-medium focus:bg-white"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">
                                                Submission Deadline <span className="text-rose-500">*</span>
                                            </Label>
                                            <Input
                                                type="datetime-local"
                                                value={dueDate}
                                                onChange={(e) => setDueDate(e.target.value)}
                                                className="h-10 rounded-xl border-slate-200 bg-slate-50/70 text-xs font-semibold focus:bg-white"
                                            />
                                            <p className="text-[10px] leading-snug text-slate-400">
                                                The last date and time allowed for faculty submission.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Grace Period (Days)</Label>
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                                            <Input
                                                type="number"
                                                min={0}
                                                max={60}
                                                value={gracePeriodDays}
                                                onChange={(e) => setGracePeriodDays(Math.max(0, parseInt(e.target.value || '0', 10)))}
                                                className="h-10 w-full rounded-xl border-slate-200 bg-slate-50/70 text-xs font-semibold focus:bg-white sm:w-32"
                                            />
                                            <p className="text-[11px] leading-snug text-slate-500">
                                                Number of additional days allowed after the submission deadline (e.g., 0 for no grace period).
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Bottom Full-Width Card: Descriptions & Instructions */}
                            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                <div className="flex items-start gap-3">
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-600">
                                        <Layers className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-extrabold text-slate-900">Descriptions &amp; Instructions</h3>
                                        <p className="text-[11px] text-slate-500">
                                            Provide a clear overview and specific submission guidelines for faculty.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Description</Label>
                                        <textarea
                                            rows={3}
                                            value={description}
                                            onChange={(e) => setDescription(e.target.value)}
                                            placeholder="Briefly describe the purpose and scope of this requirement..."
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B3A67] focus:bg-white focus:outline-none"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Submission Instructions for Faculty</Label>
                                        <textarea
                                            rows={3}
                                            value={submissionInstructions}
                                            onChange={(e) => setSubmissionInstructions(e.target.value)}
                                            placeholder="Specify formatting rules, signature requirements, or naming guidelines..."
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B3A67] focus:bg-white focus:outline-none"
                                        />
                                    </div>
                                </div>

                                {/* Compact Standardized Document Template Row */}
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B3A67]/10 text-[#0B3A67]">
                                            <FileUp className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <p className="text-xs font-bold text-slate-800">
                                                Standardized Document Template <span className="font-normal text-slate-400">(Optional)</span>
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                                {templateFile
                                                    ? `Attached: ${templateFile.name}`
                                                    : 'Attach a prescribed DOCX, PDF, or XLSX template for faculty to download.'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0B3A67] shadow-2xs hover:border-[#0B3A67] hover:bg-[#0B3A67] hover:text-white transition">
                                            Choose Template
                                            <input
                                                type="file"
                                                className="hidden"
                                                onChange={(e) => setTemplateFile(e.target.files?.[0] ?? null)}
                                            />
                                        </label>
                                        {templateFile && (
                                            <button
                                                type="button"
                                                onClick={() => setTemplateFile(null)}
                                                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ============================================================= */}
                    {/* STEP 2 — SUBMISSION SCOPE & APPLICABILITY + LIVE SIMULATOR    */}
                    {/* ============================================================= */}
                    {step === 2 && (
                        <div className="space-y-4">
                            {/* 4 Interactive Scope Cards */}
                            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-3.5">
                                <div>
                                    <h3 className="text-sm font-black text-slate-900">Step 2 — Submission Scope &amp; Applicability</h3>
                                    <p className="text-xs text-slate-500">
                                        Select how ASCEND generates independent submission obligations from published faculty loading.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                    {SCOPE_CARDS.map((card) => {
                                        const Icon = card.icon;
                                        const active = submissionScope === card.key;
                                        return (
                                            <button
                                                key={card.key}
                                                type="button"
                                                onClick={() => setSubmissionScope(card.key)}
                                                className={cn(
                                                    'flex flex-col gap-2 rounded-2xl border p-4 text-left transition cursor-pointer',
                                                    active
                                                        ? 'border-[#0B3A67] bg-gradient-to-br from-[#0B3A67]/[0.06] to-[#7B1113]/[0.04] ring-2 ring-[#0B3A67]/20'
                                                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                                                )}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <span
                                                            className={cn(
                                                                'flex h-8 w-8 items-center justify-center rounded-xl',
                                                                active
                                                                    ? 'bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white'
                                                                    : 'bg-slate-100 text-slate-600'
                                                            )}
                                                        >
                                                            <Icon className="h-4 w-4" />
                                                        </span>
                                                        <span className="text-xs font-black text-slate-900">{card.title}</span>
                                                    </div>
                                                    <span
                                                        className={cn(
                                                            'rounded-full px-2 py-0.5 text-[10px] font-bold',
                                                            active
                                                                ? 'bg-[#0B3A67] text-white'
                                                                : 'bg-slate-100 text-slate-500'
                                                        )}
                                                    >
                                                        {card.badge}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] leading-relaxed text-slate-600">{card.description}</p>
                                                <p className="text-[10px] font-semibold text-slate-400">
                                                    Examples: {card.examples}
                                                </p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Recipient Applicability Filters */}
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-2.5">
                                    <Label className="text-xs font-black text-slate-800">
                                        Applicable Academic Programs
                                    </Label>
                                    <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                                        <label className="flex cursor-pointer items-center gap-2 border-b border-slate-200 pb-1.5 text-xs font-bold text-slate-800">
                                            <input
                                                type="checkbox"
                                                checked={applicablePrograms.length === 0}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setApplicablePrograms([]);
                                                    }
                                                }}
                                                className="h-3.5 w-3.5 rounded accent-[#0B3A67]"
                                            />
                                            College-Wide (All Programs)
                                        </label>
                                        {programs.map((p) => {
                                            const checked = applicablePrograms.includes(p.id);
                                            return (
                                                <label
                                                    key={p.id}
                                                    className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-700"
                                                >
                                                    <span className="flex items-center gap-2">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() =>
                                                                setApplicablePrograms((prev) =>
                                                                    checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                                                )
                                                            }
                                                            className="h-3.5 w-3.5 rounded accent-[#0B3A67]"
                                                        />
                                                        <span className="font-bold">{p.code}</span>
                                                    </span>
                                                    <span className="truncate text-[10px] text-slate-400">{p.name}</span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs space-y-3">
                                    <Label className="text-xs font-black text-slate-800">
                                        Employment Classifications &amp; Leave Status
                                    </Label>
                                    <div className="flex flex-wrap gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setEmploymentClassifications([])}
                                            className={cn(
                                                'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                                                employmentClassifications.length === 0
                                                    ? 'border-[#0B3A67] bg-[#0B3A67] text-white'
                                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                            )}
                                        >
                                            All Classifications
                                        </button>
                                        {EMPLOYMENT_OPTIONS.map((emp) => {
                                            const active = employmentClassifications.includes(emp);
                                            return (
                                                <button
                                                    key={emp}
                                                    type="button"
                                                    onClick={() =>
                                                        setEmploymentClassifications((prev) =>
                                                            active ? prev.filter((x) => x !== emp) : [...prev, emp]
                                                        )
                                                    }
                                                    className={cn(
                                                        'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                                                        active
                                                            ? 'border-[#7B1113] bg-[#7B1113] text-white'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                                    )}
                                                >
                                                    {emp}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700">
                                        <input
                                            type="checkbox"
                                            checked={excludeStudyLeave}
                                            onChange={(e) => setExcludeStudyLeave(e.target.checked)}
                                            className="h-3.5 w-3.5 rounded accent-[#0B3A67]"
                                        />
                                        Automatically exclude faculty on Study Leave / Inactive status
                                    </label>
                                </div>
                            </div>

                            {/* Custom / Specific Faculty Picker */}
                            {submissionScope === 'custom' && (
                                <div className="rounded-2xl border border-[#7B1113]/25 bg-rose-50/30 p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <Label className="text-xs font-black text-[#7B1113]">
                                            Select Target Faculty Recipients ({targetFacultyIds.length} selected) *
                                        </Label>
                                        <Input
                                            value={facultySearch}
                                            onChange={(e) => setFacultySearch(e.target.value)}
                                            placeholder="Filter faculty by name or program..."
                                            className="h-8 w-56 rounded-lg bg-white text-xs"
                                        />
                                    </div>
                                    <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-rose-200/70 bg-white p-2.5 sm:grid-cols-2">
                                        {filteredFaculties.map((f) => {
                                            const checked = targetFacultyIds.includes(f.id);
                                            return (
                                                <label
                                                    key={f.id}
                                                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs hover:bg-slate-50"
                                                >
                                                    <span className="flex items-center gap-2 truncate">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() =>
                                                                setTargetFacultyIds((prev) =>
                                                                    checked ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                                                                )
                                                            }
                                                            className="h-3.5 w-3.5 rounded accent-[#7B1113]"
                                                        />
                                                        <span className="truncate font-semibold text-slate-800">
                                                            {f.last_name}, {f.first_name}
                                                        </span>
                                                    </span>
                                                    <span className="text-[10px] font-bold text-slate-400">
                                                        {f.program?.code || 'Faculty'}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Interactive Submission Scope Simulator (Powered by Live Published Loading) */}
                            <div className="rounded-2xl border border-[#0B3A67]/20 bg-white p-4 shadow-2xs space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <Sparkles className="h-4 w-4 text-[#7B1113]" />
                                            <h4 className="text-xs font-black uppercase tracking-wider text-[#0B3A67]">
                                                Submission Scope Simulator
                                            </h4>
                                            {previewData?.simulator && (
                                                <span
                                                    className={cn(
                                                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                                                        previewData.simulator.is_live_data
                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                                                    )}
                                                >
                                                    {previewData.simulator.is_live_data
                                                        ? `Live Loading: ${previewData.simulator.faculty_name}`
                                                        : 'Illustrative Sample Loading'}
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                            Compare how ASCEND generates independent submission obligations from the same faculty teaching load.
                                        </p>
                                    </div>

                                    {/* Simulator Scope Switcher */}
                                    <div className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold">
                                        {(
                                            [
                                                ['per_faculty', 'Per faculty'],
                                                ['per_course', 'Per distinct course'],
                                                ['per_section', 'Per course section'],
                                            ] as const
                                        ).map(([k, label]) => (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => {
                                                    setSimulatorScope(k);
                                                    setSubmissionScope(k);
                                                }}
                                                className={cn(
                                                    'rounded-lg px-2.5 py-1 transition cursor-pointer',
                                                    simulatorScope === k
                                                        ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-2xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                )}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {loadingPreview && !previewData ? (
                                    <div className="flex items-center justify-center py-6 text-xs text-slate-400">
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0B3A67]" />
                                        Loading published faculty teaching assignments...
                                    </div>
                                ) : previewData?.simulator ? (
                                    <div className="space-y-3">
                                        <div className="grid grid-cols-3 gap-2.5">
                                            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Faculty</p>
                                                <p className="text-base font-black text-slate-900">1</p>
                                            </div>
                                            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Distinct Courses</p>
                                                <p className="text-base font-black text-[#0B3A67]">
                                                    {previewData.simulator.distinct_courses_count}
                                                </p>
                                            </div>
                                            <div className="rounded-xl border border-[#7B1113]/20 bg-[#7B1113]/[0.04] px-3 py-2">
                                                <p className="text-[10px] font-bold uppercase text-[#7B1113]">Required Submissions</p>
                                                <p className="text-base font-black text-[#7B1113]">{simPreviewRows.length}</p>
                                            </div>
                                        </div>

                                        <div className="overflow-hidden rounded-xl border border-slate-200">
                                            <table className="w-full text-left text-[11px]">
                                                <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                                                    <tr>
                                                        <th className="px-3 py-2">Generated Obligation</th>
                                                        <th className="px-3 py-2">Coverage (Consolidated Sections)</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {simPreviewRows.map((row, idx) => (
                                                        <tr key={idx} className="bg-white">
                                                            <td className="px-3 py-1.5 font-bold text-slate-800">
                                                                {row.obligation}
                                                            </td>
                                                            <td className="px-3 py-1.5 text-slate-600">{row.coverage}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    )}

                    {/* ============================================================= */}
                    {/* STEP 3 — SUBMISSION & REVIEW POLICIES                         */}
                    {/* ============================================================= */}
                    {step === 3 && (
                        <div className="space-y-4">
                            {/* File Formats, Size & Required Attachments */}
                            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                <div>
                                    <h3 className="text-sm font-black text-slate-900">Step 3 — Submission &amp; Review Policies</h3>
                                    <p className="text-xs text-slate-500">
                                        Define file validation rules, supporting attachments, approval workflow, ISO document control, and automation policies.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                                    <div className="md:col-span-6 space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Accepted File Formats</Label>
                                        <div className="flex flex-wrap gap-1.5">
                                            {FORMAT_PRESETS.map((fmt) => {
                                                const active = activeFormatsList.includes(fmt);
                                                return (
                                                    <button
                                                        key={fmt}
                                                        type="button"
                                                        onClick={() => toggleFormat(fmt)}
                                                        className={cn(
                                                            'rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase transition cursor-pointer',
                                                            active
                                                                ? 'border-[#0B3A67] bg-[#0B3A67] text-white'
                                                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                                                        )}
                                                    >
                                                        .{fmt}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                    <div className="md:col-span-3 space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Max File Size (MB)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={200}
                                            value={maxFileSizeMb}
                                            onChange={(e) => setMaxFileSizeMb(Math.max(1, parseInt(e.target.value || '25', 10)))}
                                            className="rounded-xl text-xs font-semibold"
                                        />
                                    </div>
                                    <div className="md:col-span-3 space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Naming Convention</Label>
                                        <Input
                                            value={namingConvention}
                                            onChange={(e) => setNamingConvention(e.target.value)}
                                            placeholder="TOS_[Course]_[LastName]"
                                            className="rounded-xl text-xs"
                                        />
                                    </div>
                                </div>

                                {/* Required Supporting Attachments */}
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-bold text-slate-700">
                                        Required Supporting Attachments (Optional)
                                    </Label>
                                    <div className="flex gap-2">
                                        <Input
                                            value={attachmentInput}
                                            onChange={(e) => setAttachmentInput(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    addAttachmentTag();
                                                }
                                            }}
                                            placeholder="e.g., Answer Key, Rubrics, Signed Cover Sheet..."
                                            className="h-8.5 rounded-xl text-xs"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={addAttachmentTag}
                                            className="h-8.5 rounded-xl text-xs font-bold cursor-pointer"
                                        >
                                            <Plus className="mr-1 h-3.5 w-3.5" />
                                            Add
                                        </Button>
                                    </div>
                                    {requiredAttachments.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-1">
                                            {requiredAttachments.map((att) => (
                                                <span
                                                    key={att}
                                                    className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0B3A67] border border-blue-200"
                                                >
                                                    {att}
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setRequiredAttachments((prev) => prev.filter((x) => x !== att))
                                                        }
                                                        className="hover:text-rose-600 cursor-pointer"
                                                    >
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Operational Policies Toggles */}
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                {[
                                    {
                                        label: 'Allow Late Submissions',
                                        desc: 'Accept submissions past the deadline and record a separate Late indicator.',
                                        checked: allowLateSubmissions,
                                        onChange: setAllowLateSubmissions,
                                    },
                                    {
                                        label: 'Allow Revisions (Versioned)',
                                        desc: 'Permit document corrections while preserving all previous file versions.',
                                        checked: allowRevisions,
                                        onChange: setAllowRevisions,
                                    },
                                    {
                                        label: 'Allow Bulk Course-Mapped Uploads',
                                        desc: 'Let faculty upload multiple files and map each explicitly to a course.',
                                        checked: allowBulkSubmissions,
                                        onChange: setAllowBulkSubmissions,
                                    },
                                    {
                                        label: 'Automatic Loading Synchronization',
                                        desc: 'Reconcile obligations automatically whenever published faculty loading changes.',
                                        checked: loadingSyncEnabled,
                                        onChange: setLoadingSyncEnabled,
                                    },
                                ].map((item) => (
                                    <label
                                        key={item.label}
                                        className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs hover:border-[#0B3A67]/30"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={item.checked}
                                            onChange={(e) => item.onChange(e.target.checked)}
                                            className="mt-0.5 h-4 w-4 rounded accent-[#0B3A67]"
                                        />
                                        <div>
                                            <p className="text-xs font-extrabold text-slate-800">{item.label}</p>
                                            <p className="mt-0.5 text-[11px] text-slate-500">{item.desc}</p>
                                        </div>
                                    </label>
                                ))}
                            </div>

                            {/* Approval Workflow + Automated Reminders + ISO Document Control */}
                            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                                    <label className="flex cursor-pointer items-center gap-2 text-xs font-black text-slate-900">
                                        <input
                                            type="checkbox"
                                            checked={requiresApproval}
                                            onChange={(e) => setRequiresApproval(e.target.checked)}
                                            className="h-4 w-4 rounded accent-[#7B1113]"
                                        />
                                        Require Formal Administrative Approval Before Compliance Is Achieved
                                    </label>
                                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                                        <input
                                            type="checkbox"
                                            checked={automatedReminders}
                                            onChange={(e) => setAutomatedReminders(e.target.checked)}
                                            className="h-3.5 w-3.5 rounded accent-[#0B3A67]"
                                        />
                                        Automated Reminders ({notifyDaysBeforeDue}d before due)
                                    </label>
                                </div>

                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">Approval Workflow</Label>
                                        <select
                                            disabled={!requiresApproval}
                                            value={requiresApproval ? approvalWorkflow : 'none'}
                                            onChange={(e) => setApprovalWorkflow(e.target.value)}
                                            className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                                        >
                                            <option value="single_program_head">Single-Level: Program Head</option>
                                            <option value="single_dean">Single-Level: College Dean</option>
                                            <option value="sequential_ph_then_dean">
                                                Sequential Multi-Level: Program Head → Dean
                                            </option>
                                            <option value="custom">Custom Designated Reviewer / Approver</option>
                                        </select>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-slate-700">
                                            ISO Document Control Link (Optional)
                                        </Label>
                                        <select
                                            value={qmsDocumentId}
                                            onChange={(e) => setQmsDocumentId(e.target.value)}
                                            className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                        >
                                            <option value="">None (No ISO Document Control)</option>
                                            {qmsDocuments.map((doc) => (
                                                <option key={doc.id} value={String(doc.id)}>
                                                    {doc.document_code} ({doc.revision_number}) — {doc.title}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* Assigned Reviewers / Checkers (Tag College Faculty or Employees) */}
                                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <Label className="text-xs font-extrabold text-slate-800">
                                                Assigned Reviewers / Checkers (Tag College Faculty or Employees)
                                            </Label>
                                            <p className="text-[11px] text-slate-500">
                                                Tag one or more faculty members, program heads, or college employees to review and check submissions.
                                            </p>
                                        </div>
                                        {assignedReviewerIds.length > 0 && (
                                            <span className="rounded-full bg-[#0B3A67] px-2.5 py-0.5 text-[10px] font-bold text-white">
                                                {assignedReviewerIds.length} tagged
                                            </span>
                                        )}
                                    </div>

                                    {assignedReviewerIds.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {assignedReviewerIds.map((rid) => {
                                                const match = reviewers.find((r) => r.id === rid);
                                                if (!match) {
                                                    return null;
                                                }
                                                return (
                                                    <span
                                                        key={rid}
                                                        className="inline-flex items-center gap-1.5 rounded-full border border-[#0B3A67]/20 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3A67] shadow-2xs"
                                                    >
                                                        <span>{match.name}</span>
                                                        {match.role_label && (
                                                            <span className="text-[10px] font-semibold text-slate-400">
                                                                · {match.role_label}
                                                            </span>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setAssignedReviewerIds((prev) => prev.filter((id) => id !== rid))
                                                            }
                                                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    )}

                                    <Input
                                        value={reviewerSearch}
                                        onChange={(e) => setReviewerSearch(e.target.value)}
                                        placeholder="Search college faculty, program head, or employee by name, email, or program..."
                                        className="h-9 rounded-xl border-slate-200 bg-white text-xs"
                                    />

                                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200/80 bg-white divide-y divide-slate-100">
                                        {reviewers
                                            .filter((r) => {
                                                if (!reviewerSearch.trim()) {
                                                    return true;
                                                }
                                                const q = reviewerSearch.toLowerCase();
                                                return (
                                                    r.name.toLowerCase().includes(q) ||
                                                    r.email.toLowerCase().includes(q) ||
                                                    (r.role_label || '').toLowerCase().includes(q)
                                                );
                                            })
                                            .map((r) => {
                                                const checked = assignedReviewerIds.includes(r.id);
                                                return (
                                                    <label
                                                        key={r.id}
                                                        className={cn(
                                                            'flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition',
                                                            checked ? 'bg-[#0B3A67]/[0.05]' : 'hover:bg-slate-50'
                                                        )}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={() => {
                                                                    setAssignedReviewerIds((prev) => {
                                                                        const next = checked
                                                                            ? prev.filter((id) => id !== r.id)
                                                                            : [...prev, r.id];
                                                                        if (!reviewerId && next.length > 0) {
                                                                            setReviewerId(String(next[0]));
                                                                        }
                                                                        return next;
                                                                    });
                                                                }}
                                                                className="h-3.5 w-3.5 rounded accent-[#0B3A67]"
                                                            />
                                                            <div className="min-w-0">
                                                                <p className="truncate font-bold text-slate-800">{r.name}</p>
                                                                <p className="truncate text-[10px] text-slate-400">{r.email}</p>
                                                            </div>
                                                        </div>
                                                        {r.role_label && (
                                                            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                                                {r.role_label}
                                                            </span>
                                                        )}
                                                    </label>
                                                );
                                            })}
                                    </div>
                                </div>

                                {requiresApproval && (
                                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">Primary Reviewer / Checker</Label>
                                            <select
                                                value={reviewerId}
                                                onChange={(e) => setReviewerId(e.target.value)}
                                                className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                                            >
                                                <option value="">Default (Current Administrator)</option>
                                                {reviewers.map((r) => (
                                                    <option key={r.id} value={String(r.id)}>
                                                        {r.name} {r.role_label ? `(${r.role_label})` : `(${r.email})`}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-xs font-bold text-slate-700">Final Approver</Label>
                                            <select
                                                value={approverId}
                                                onChange={(e) => setApproverId(e.target.value)}
                                                className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800"
                                            >
                                                <option value="">Same as Primary Reviewer</option>
                                                {reviewers.map((r) => (
                                                    <option key={r.id} value={String(r.id)}>
                                                        {r.name} {r.role_label ? `(${r.role_label})` : `(${r.email})`}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ============================================================= */}
                    {/* STEP 4 — REVIEW & PUBLISH (LIVE DATABASE PUBLICATION PREVIEW) */}
                    {/* ============================================================= */}
                    {step === 4 && (
                        <div className="space-y-4">
                            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs space-y-4">
                                {/* Publication Preview Header */}
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                                    <div>
                                        <span className="text-[10px] font-black uppercase tracking-widest text-[#0B3A67]">
                                            Publication Preview
                                        </span>
                                        <h3 className="mt-0.5 text-lg font-black text-slate-900">
                                            {title.trim() || 'Untitled Requirement'}
                                        </h3>
                                        <p className="text-xs font-semibold text-slate-500">
                                            {academicYear} · {semester}
                                            {examPeriod ? ` · ${examPeriod}` : ''}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800">
                                            Draft Preview
                                        </span>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => void fetchPublicationPreview()}
                                            disabled={loadingPreview}
                                            className="h-8 gap-1 rounded-xl text-xs font-bold cursor-pointer"
                                        >
                                            <RefreshCw className={cn('h-3.5 w-3.5', loadingPreview && 'animate-spin')} />
                                            Recalculate
                                        </Button>
                                    </div>
                                </div>

                                {loadingPreview && !previewData ? (
                                    <div className="flex flex-col items-center justify-center py-10 text-slate-500">
                                        <Loader2 className="h-6 w-6 animate-spin text-[#0B3A67]" />
                                        <p className="mt-2 text-xs font-semibold">
                                            Calculating live eligible faculty and submission obligations from ASCEND database...
                                        </p>
                                    </div>
                                ) : previewData ? (
                                    <>
                                        {/* 3 Live Database-Calculated KPI Blocks */}
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                                                <p className="text-[11px] font-bold text-slate-500">Eligible Faculty</p>
                                                <p className="mt-1 text-2xl font-black text-slate-900">
                                                    {previewData.eligible_faculty_count}
                                                </p>
                                            </div>
                                            <div className="rounded-2xl border border-[#0B3A67]/20 bg-[#0B3A67]/[0.04] p-4">
                                                <p className="text-[11px] font-bold text-[#0B3A67]">Faculty-Course Assignments</p>
                                                <p className="mt-1 text-2xl font-black text-[#0B3A67]">
                                                    {previewData.distinct_course_assignments_count}
                                                </p>
                                            </div>
                                            <div className="rounded-2xl border border-[#7B1113]/25 bg-gradient-to-br from-[#0B3A67]/[0.06] to-[#7B1113]/[0.08] p-4">
                                                <p className="text-[11px] font-bold text-[#7B1113]">Required Submissions</p>
                                                <p className="mt-1 text-2xl font-black text-[#7B1113]">
                                                    {previewData.required_submissions_count}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Configuration Summary Grid */}
                                        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs sm:grid-cols-3">
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Submission Scope</p>
                                                <p className="mt-0.5 font-extrabold text-slate-900">{currentScopeCard.title}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Deadline</p>
                                                <p className="mt-0.5 font-extrabold text-slate-900">{formattedDueDate}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Classification</p>
                                                <p className="mt-0.5 font-extrabold capitalize text-slate-900">{classification}</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Approval Workflow</p>
                                                <p className="mt-0.5 font-extrabold text-slate-900">
                                                    {requiresApproval
                                                        ? APPROVAL_WORKFLOW_LABELS[approvalWorkflow] || 'Required'
                                                        : 'No Approval Required'}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Loading Source</p>
                                                <p className="mt-0.5 font-extrabold text-slate-900">
                                                    {previewData.loading_source_label}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Late Submissions</p>
                                                <p className="mt-0.5 font-extrabold text-slate-900">
                                                    {allowLateSubmissions ? 'Allowed (Flagged)' : 'Blocked'}
                                                </p>
                                            </div>
                                            {selectedQmsDoc && (
                                                <div className="col-span-2 sm:col-span-3 border-t border-slate-200 pt-2">
                                                    <p className="text-[10px] font-bold uppercase text-slate-400">ISO Document Control</p>
                                                    <p className="mt-0.5 font-extrabold text-indigo-700">
                                                        {selectedQmsDoc.document_code} ({selectedQmsDoc.revision_number}) — {selectedQmsDoc.title}
                                                    </p>
                                                </div>
                                            )}
                                        </div>

                                        {/* Validation Checkpoint Pills */}
                                        <div className="space-y-2">
                                            {previewData.checks.map((chk) => (
                                                <div
                                                    key={chk.key}
                                                    className={cn(
                                                        'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
                                                        chk.severity === 'ok'
                                                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                                            : chk.severity === 'error'
                                                            ? 'border-rose-200 bg-rose-50 text-rose-900'
                                                            : 'border-amber-200 bg-amber-50/80 text-amber-900'
                                                    )}
                                                >
                                                    {chk.severity === 'ok' ? (
                                                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                                    ) : (
                                                        <AlertTriangle
                                                            className={cn(
                                                                'mt-0.5 h-4 w-4 shrink-0',
                                                                chk.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                                                            )}
                                                        />
                                                    )}
                                                    <div>
                                                        <p className="font-bold">{chk.label}</p>
                                                        <p className="text-[11px] opacity-80">{chk.detail}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Expandable Sample Generated Obligations Table */}
                                        {previewData.sample_obligations.length > 0 && (
                                            <div className="rounded-xl border border-slate-200 bg-white">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSampleObligations((v) => !v)}
                                                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-bold text-[#0B3A67] hover:bg-slate-50 cursor-pointer"
                                                >
                                                    <span className="flex items-center gap-1.5">
                                                        {showSampleObligations ? (
                                                            <ChevronDown className="h-4 w-4" />
                                                        ) : (
                                                            <ChevronRight className="h-4 w-4" />
                                                        )}
                                                        Preview Sample Generated Obligations (showing {previewData.sample_obligations.length} of{' '}
                                                        {previewData.required_submissions_count})
                                                    </span>
                                                </button>
                                                {showSampleObligations && (
                                                    <div className="max-h-48 overflow-y-auto border-t border-slate-100">
                                                        <table className="w-full text-left text-[11px]">
                                                            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                                                                <tr>
                                                                    <th className="px-3 py-1.5">Faculty</th>
                                                                    <th className="px-3 py-1.5">Program</th>
                                                                    <th className="px-3 py-1.5">Course / Scope</th>
                                                                    <th className="px-3 py-1.5">Section(s)</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100">
                                                                {previewData.sample_obligations.map((ob, idx) => (
                                                                    <tr key={idx}>
                                                                        <td className="px-3 py-1.5 font-bold text-slate-800">
                                                                            {ob.faculty_name}
                                                                        </td>
                                                                        <td className="px-3 py-1.5 text-slate-500">
                                                                            {ob.program_code}
                                                                        </td>
                                                                        <td className="px-3 py-1.5 font-semibold text-[#0B3A67]">
                                                                            {ob.course_code
                                                                                ? `${ob.course_code} — ${ob.course_title || ''}`
                                                                                : 'Per Faculty Obligation'}
                                                                        </td>
                                                                        <td className="px-3 py-1.5 text-slate-600">
                                                                            {ob.assigned_sections.length > 0
                                                                                ? ob.assigned_sections.join(', ')
                                                                                : '—'}
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Explicit Impact Summary Callout */}
                                        <div className="rounded-xl border border-[#0B3A67]/25 bg-gradient-to-r from-[#0B3A67]/[0.06] to-[#7B1113]/[0.06] px-4 py-3 text-xs font-semibold text-slate-800">
                                            Publishing this requirement will create{' '}
                                            <strong className="font-black text-[#7B1113]">
                                                {previewData.required_submissions_count} independent submission{' '}
                                                {previewData.required_submissions_count === 1 ? 'obligation' : 'obligations'}
                                            </strong>{' '}
                                            and send consolidated notifications to{' '}
                                            <strong className="font-black text-[#0B3A67]">
                                                {previewData.eligible_faculty_count} eligible faculty{' '}
                                                {previewData.eligible_faculty_count === 1 ? 'member' : 'members'}
                                            </strong>
                                            . Saving as Draft stores the configuration without creating active obligations or notifying faculty.
                                        </div>
                                    </>
                                ) : null}
                            </div>
                        </div>
                    )}
                </div>

                {/* Wizard Footer Navigation & Dual Publish / Save Draft Actions */}
                <DialogFooter className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3.5 sm:justify-between">
                    <div className="flex items-center gap-2">
                        {step > 1 ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleBack}
                                disabled={submittingMode !== null}
                                className="h-9 gap-1.5 rounded-xl border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Previous
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => onOpenChange(false)}
                                className="h-9 rounded-xl border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                                Cancel
                            </Button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isEditMode && step < 4 && (
                            <Button
                                type="button"
                                variant="outline"
                                disabled={submittingMode !== null}
                                onClick={() => {
                                    if (validateCurrentStep()) {
                                        handleSubmitWizard('publish');
                                    }
                                }}
                                className="h-9 gap-1.5 rounded-xl border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                                {submittingMode === 'publish' ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Save className="h-3.5 w-3.5 text-[#0B3A67]" />
                                )}
                                Save Changes
                            </Button>
                        )}
                        {step < 4 ? (
                            <Button
                                type="button"
                                onClick={handleNext}
                                className="h-9 gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-5 text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer"
                            >
                                Continue to Step {step + 1}
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                        ) : isEditMode ? (
                            <Button
                                type="button"
                                disabled={submittingMode !== null}
                                onClick={() => handleSubmitWizard('publish')}
                                className="h-9 gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-5 text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
                            >
                                {submittingMode === 'publish' ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Save className="h-3.5 w-3.5" />
                                )}
                                {submittingMode === 'publish' ? 'Saving...' : 'Save Configuration & Sync'}
                            </Button>
                        ) : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={submittingMode !== null}
                                    onClick={() => handleSubmitWizard('draft')}
                                    className="h-9 gap-1.5 rounded-xl border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                    {submittingMode === 'draft' ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Save className="h-3.5 w-3.5 text-slate-500" />
                                    )}
                                    Save as Draft
                                </Button>
                                <Button
                                    type="button"
                                    disabled={
                                        submittingMode !== null ||
                                        (previewData !== null && previewData.eligible_faculty_count === 0)
                                    }
                                    onClick={() => handleSubmitWizard('publish')}
                                    className="h-9 gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-5 text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
                                >
                                    {submittingMode === 'publish' ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Send className="h-3.5 w-3.5" />
                                    )}
                                    {submittingMode === 'publish' ? 'Publishing...' : 'Publish Requirement'}
                                </Button>
                            </>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
