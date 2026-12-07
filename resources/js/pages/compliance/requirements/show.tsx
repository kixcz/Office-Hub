import React, { useState } from 'react';
import AppLayout from '@/layouts/app-layout';
import { BreadcrumbItem } from '@/types';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    BarChart3,
    Calendar,
    Check,
    CheckCircle2,
    Clock,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    Filter,
    Folder,
    GraduationCap,
    LayoutGrid,
    MoreVertical,
    PieChart,
    Printer,
    Search,
    TrendingUp,
    Users,
    X,
    AlertCircle,
    Edit,
    Send,
    UserCheck,
    FileUp,
    CalendarDays,
    SlidersHorizontal,
    Sparkles,
    Building2,
    FileCheck,
    CheckSquare,
    ChevronDown,
    ChevronRight,
    Layers,
    MessageSquare,
    RotateCcw,
    Settings as SettingsIcon,
    Ban,
    History,
    ShieldCheck,
    ExternalLink,
    Paperclip,
    AlertTriangle,
    Trash2,
    UserPlus,
    RefreshCw,
    BookOpen,
} from 'lucide-react';
import { useForm } from '@inertiajs/react';
import { Input } from '@/components/ui/input';
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog';
import { RequirementExportModal } from '@/components/compliance/requirement-export-modal';
import {
    CreateRequirementWizardModal,
    type WizardAcademicPeriodOption,
    type WizardFacultyOption,
    type WizardQmsDocumentOption,
} from '@/components/compliance/create-requirement-wizard-modal';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

interface SubmissionFileItem {
    id: number;
    name: string;
    size: string;
    version: number;
    uploaded_at: string;
    url: string;
}

interface AuditLogItem {
    id: number;
    actor_name: string;
    actor_role: string;
    action: string;
    title: string;
    description: string;
    created_at: string;
}

interface SubmissionVersionItem {
    id: number;
    version_number: number;
    file_name: string;
    file_path: string;
    file_url?: string | null;
    file_size?: string | null;
    delivery_mode?: string | null;
    faculty_remarks?: string | null;
    iso_document_code?: string | null;
    iso_revision_number?: string | null;
    submitted_at: string;
}

interface SubmissionItem {
    id: number;
    index: number;
    faculty_id: number;
    faculty_name: string;
    faculty_email: string;
    academic_rank?: string;
    employment_status?: string;
    avatar_url?: string | null;
    program_code: string;
    course_code?: string | null;
    course_title?: string | null;
    assigned_sections?: string[];
    obligation_key?: string;
    status: string;
    workflow_status?: string;
    workflow_label?: string;
    is_overdue?: boolean;
    is_late?: boolean;
    is_extended?: boolean;
    is_exempted?: boolean;
    reconciliation_status?: string;
    reconciliation_note?: string | null;
    current_version?: number;
    iso_document_code?: string | null;
    iso_revision_number?: string | null;
    iso_template_version?: string | null;
    submission_rank?: number | null;
    submission_state: string;
    submitted_at: string;
    submitted_at_raw?: string | null;
    original_submitted_at?: string | null;
    last_revised_at?: string | null;
    approved_at?: string | null;
    due_date: string;
    days_early_late: string;
    days_overdue: string;
    files_count: number;
    reviewer_name?: string | null;
    reviewer_email?: string | null;
    reviewer_status?: string | null;
    remarks: string;
    faculty_remarks?: string;
    delivery_mode?: string;
    versions?: SubmissionVersionItem[];
    files?: SubmissionFileItem[];
    audit_logs?: AuditLogItem[];
    last_action?: {
        action: string;
        title: string;
        created_at: string;
    } | null;
}

interface RequirementDetail {
    id: number;
    title: string;
    document_type: string;
    category: string;
    description: string | null;
    submission_scope?: string;
    scope_label?: string;
    academic_period_id?: number | null;
    exam_period?: string | null;
    academic_year: string;
    semester: string;
    due_date: string;
    due_date_raw: string;
    due_date_input?: string;
    countdown_label: string;
    status: string;
    health_indicator: string;
    reviewer_id?: number | null;
    approver_id?: number | null;
    reviewer_name: string;
    approver_name?: string;
    required_file_types: string;
    max_file_size_mb?: number;
    required_attachments?: string[];
    requires_approval?: boolean;
    submission_instructions?: string | null;
    template_file_name?: string | null;
    template_url?: string | null;
    qms_document_id?: number | null;
    qms_document_code?: string | null;
    qms_revision_number?: string | null;
    allow_multiple_files: boolean;
    naming_convention: string | null;
    grace_period_days: number;
    grace_period_until?: string;
    open_date?: string;
    program_id?: number | null;
    applicable_programs?: number[];
    target_faculty_ids?: number[];
    college_id?: number | null;
    classification?: string;
    employment_classifications?: string[];
    exclude_study_leave?: boolean;
    allow_late_submissions?: boolean;
    allow_revisions?: boolean;
    allow_bulk_submissions?: boolean;
    automated_reminders?: boolean;
    notify_days_before_due?: number;
    loading_sync_enabled?: boolean;
    approval_workflow?: string;
    assigned_reviewer_ids?: number[];
    assigned_reviewer_names?: string[];
}

interface ProgramItem {
    id: number;
    code: string;
    name: string;
}

interface Pagination {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number;
    to: number;
}

interface Props {
    requirement: RequirementDetail;
    submissions: SubmissionItem[];
    pagination: Pagination;
    filters: {
        search: string;
        status: string;
        program: string;
        course?: string;
        reconciliation?: string;
        sort?: string;
        per_page: number;
    };
    kpis: {
        assigned: number;
        unique_faculty?: number;
        on_time: number;
        late: number;
        pending: number;
        overdue: number;
        approved?: number;
        pending_review?: number;
        compliance_rate: number;
        approval_rate?: number;
    };
    flaggedReconciliationCount?: number;
    availableCourses?: { code: string; title: string }[];
    academicPeriods?: WizardAcademicPeriodOption[];
    qmsDocuments?: WizardQmsDocumentOption[];
    programs: ProgramItem[];
    faculties?: WizardFacultyOption[];
    activityLogs: AuditLogItem[];
    reviewers: { id: number; name: string; email: string }[];
}

export default function RequirementFolderShow({
    requirement,
    submissions = [],
    pagination,
    filters,
    kpis,
    flaggedReconciliationCount = 0,
    availableCourses = [],
    academicPeriods = [],
    qmsDocuments = [],
    programs = [],
    faculties = [],
    activityLogs = [],
    reviewers = [],
}: Props) {
    const breadcrumbs: BreadcrumbItem[] = [
        { title: 'Compliance Management', href: '/compliance/requirements' },
        { title: 'Requirements', href: '/compliance/requirements' },
        { title: requirement.title, href: `/compliance/requirements/${requirement.id}` },
    ];

    const isCourseScoped = Boolean(requirement.submission_scope && requirement.submission_scope !== 'per_faculty');

    // Sub-tabs: Faculty Submissions | Reports & Analytics | Settings | Activity Log
    const [subTab, setSubTab] = useState<'submissions' | 'reports' | 'settings' | 'activity'>('submissions');

    // Filter states
    const [searchFaculty, setSearchFaculty] = useState(filters?.search || '');
    const [statusFilter, setStatusFilter] = useState(filters?.status || 'all');
    const [programFilter, setProgramFilter] = useState(filters?.program || 'all');
    const [courseFilter, setCourseFilter] = useState(filters?.course || 'all');
    const [reconciliationFilter, setReconciliationFilter] = useState(filters?.reconciliation || 'all');
    const [sortFilter, setSortFilter] = useState(filters?.sort || 'rank');
    const [perPage, setPerPage] = useState(filters?.per_page || 15);
    const [isSyncingLoading, setIsSyncingLoading] = useState(false);

    // Activity Log filters
    const [activitySearch, setActivitySearch] = useState('');
    const [activityActionFilter, setActivityActionFilter] = useState('all');

    // Selection for bulk actions
    const [selectedIds, setSelectedIds] = useState<number[]>([]);

    // Extend Overall Folder Deadline Modal
    const [isExtendFolderOpen, setIsExtendFolderOpen] = useState(false);
    const [newFolderDueDate, setNewFolderDueDate] = useState('');

    // Reminder Broadcast Modal
    const [isReminderBroadcastOpen, setIsReminderBroadcastOpen] = useState(false);

    // Edit Requirement Folder Modal
    const [isEditFolderOpen, setIsEditFolderOpen] = useState(false);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isExportModalOpen, setIsExportModalOpen] = useState(false);

    const initialApplicablePrograms = requirement.applicable_programs && requirement.applicable_programs.length > 0
        ? requirement.applicable_programs
        : (requirement.program_id ? [requirement.program_id] : []);

    const {
        data: editData,
        setData: setEditData,
        put: putEdit,
        processing: editProcessing,
        errors: editErrors,
    } = useForm<{
        title: string;
        description: string;
        category: string;
        document_type: string;
        academic_year: string;
        semester: string;
        due_date: string;
        open_date: string;
        grace_period_days: number;
        required_file_types: string;
        naming_convention: string;
        status: string;
        program_id: string;
        applicable_programs: number[];
    }>({
        title: requirement.title || '',
        description: requirement.description || '',
        category: requirement.category || 'Teaching and Learning Requirements',
        document_type: requirement.document_type || '',
        academic_year: requirement.academic_year || 'AY 2026–2027',
        semester: requirement.semester || '1st Semester',
        due_date: requirement.due_date_raw ? requirement.due_date_raw.substring(0, 16) : '',
        open_date: requirement.open_date ? requirement.open_date.substring(0, 16) : '',
        grace_period_days: requirement.grace_period_days || 0,
        required_file_types: requirement.required_file_types || 'pdf,docx',
        naming_convention: requirement.naming_convention || '',
        status: requirement.status || 'Open',
        program_id: requirement.program_id ? String(requirement.program_id) : 'all',
        applicable_programs: initialApplicablePrograms,
    });

    const handleEditFolderSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        putEdit(`/compliance/requirements/${requirement.id}`, {
            onSuccess: () => {
                setIsEditFolderOpen(false);
            },
        });
    };

    const handleDeleteRequirement = () => {
        setIsDeleteDialogOpen(true);
    };

    const confirmDeleteRequirement = () => {
        setIsDeleting(true);
        router.delete(`/compliance/requirements/${requirement.id}`, {
            onFinish: () => {
                setIsDeleting(false);
                setIsDeleteDialogOpen(false);
            },
            onSuccess: () => {
                router.visit('/compliance/requirements');
            },
        });
    };

    const handleRemoveSubmission = (sub: SubmissionItem) => {
        if (
            confirm(
                `Remove submission for ${sub.faculty_name}? Any uploaded files will be removed and their status will revert to Pending.`
            )
        ) {
            router.delete(
                `/compliance/requirements/${requirement.id}/submissions/${sub.id}/remove`,
                {
                    preserveScroll: true,
                    onSuccess: () => {
                        if (activeSubmission?.id === sub.id) {
                            setActiveSubmission(null);
                        }
                    },
                }
            );
        }
    };

    // =========================================================================
    // SUBMISSION REVIEW DRAWER STATE & MODALS
    // =========================================================================
    const [activeSubmission, setActiveSubmission] = useState<SubmissionItem | null>(null);
    const [drawerTab, setDrawerTab] = useState<'submission' | 'files' | 'reviews' | 'audit'>('submission');

    // Verify & Approve Modal state
    const [verifyModalOpen, setVerifyModalOpen] = useState(false);
    const [targetSubmissionForVerify, setTargetSubmissionForVerify] = useState<SubmissionItem | null>(null);
    const [verifySubmittedAt, setVerifySubmittedAt] = useState('');
    const [verifyDeliveryMode, setVerifyDeliveryMode] = useState<'Electronic' | 'Physical' | 'Physical & Electronic'>('Electronic');
    const [verifyRemarks, setVerifyRemarks] = useState('');
    const [isVerifying, setIsVerifying] = useState(false);

    // Return for Revision Modal state
    const [returnModalOpen, setReturnModalOpen] = useState(false);
    const [targetSubmissionForReturn, setTargetSubmissionForReturn] = useState<SubmissionItem | null>(null);
    const [returnRemarks, setReturnRemarks] = useState('');
    const [requestedCorrections, setRequestedCorrections] = useState('');
    const [revisedDeadline, setRevisedDeadline] = useState('');
    const [notifyFaculty, setNotifyFaculty] = useState(true);

    // Add Review Remarks Modal state
    const [remarkModalOpen, setRemarkModalOpen] = useState(false);
    const [targetSubmissionForRemark, setTargetSubmissionForRemark] = useState<SubmissionItem | null>(null);
    const [newRemarkText, setNewRemarkText] = useState('');

    // Individual Extend Deadline Modal state
    const [individualExtendOpen, setIndividualExtendOpen] = useState(false);
    const [targetSubmissionForExtend, setTargetSubmissionForExtend] = useState<SubmissionItem | null>(null);
    const [individualDueDate, setIndividualDueDate] = useState('');
    const [individualExtendReason, setIndividualExtendReason] = useState('');

    // Filter navigation
    const applyFilters = (newParams: Partial<typeof filters>) => {
        router.get(
            `/compliance/requirements/${requirement.id}`,
            {
                search: newParams.search !== undefined ? newParams.search : searchFaculty,
                status: newParams.status !== undefined ? newParams.status : statusFilter,
                program: newParams.program !== undefined ? newParams.program : programFilter,
                course: newParams.course !== undefined ? newParams.course : courseFilter,
                reconciliation: newParams.reconciliation !== undefined ? newParams.reconciliation : reconciliationFilter,
                sort: newParams.sort !== undefined ? newParams.sort : sortFilter,
                per_page: newParams.per_page !== undefined ? newParams.per_page : perPage,
                page: 1,
            },
            { preserveState: true, preserveScroll: true }
        );
    };

    const handleSyncLoading = () => {
        setIsSyncingLoading(true);
        router.post(
            `/compliance/requirements/${requirement.id}/sync-loading`,
            {},
            {
                preserveScroll: true,
                onFinish: () => setIsSyncingLoading(false),
            }
        );
    };

    const handleResolveReconciliation = (sub: SubmissionItem, resolution: 'keep' | 'exempt' | 'archive') => {
        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${sub.id}/resolve-reconciliation`,
            { resolution },
            { preserveScroll: true }
        );
    };

    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            applyFilters({ search: searchFaculty });
        }
    };

    const changePage = (pageNumber: number) => {
        if (pageNumber < 1 || (pagination && pageNumber > pagination.last_page)) return;
        router.get(
            `/compliance/requirements/${requirement.id}`,
            {
                search: searchFaculty,
                status: statusFilter,
                program: programFilter,
                sort: sortFilter,
                per_page: perPage,
                page: pageNumber,
            },
            { preserveState: true, preserveScroll: true }
        );
    };

    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.checked) {
            setSelectedIds(submissions.map((s) => s.id));
        } else {
            setSelectedIds([]);
        }
    };

    const handleToggleSelect = (id: number) => {
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter((item) => item !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    const [bulkVerifyModalOpen, setBulkVerifyModalOpen] = useState(false);
    const [bulkVerifySubmittedAt, setBulkVerifySubmittedAt] = useState('');
    const [bulkVerifyDeliveryMode, setBulkVerifyDeliveryMode] = useState<'Electronic' | 'Physical' | 'Both'>('Electronic');
    const [bulkVerifyRemarks, setBulkVerifyRemarks] = useState('Approved and verified.');
    const [isBulkVerifying, setIsBulkVerifying] = useState(false);

    const handleBulkAction = (action: 'verify' | 'return_for_revision' | 'mark_not_required' | 'send_reminder' | 'remove') => {
        if (selectedIds.length === 0) {
            alert('Please select at least one faculty row first.');
            return;
        }
        if (action === 'verify') {
            const now = new Date();
            const pad = (n: number) => String(n).padStart(2, '0');
            setBulkVerifySubmittedAt(
                `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
            );
            setBulkVerifyDeliveryMode('Electronic');
            setBulkVerifyRemarks('Approved and verified.');
            setBulkVerifyModalOpen(true);
            return;
        }
        const label =
            action === 'remove'
                ? 'Permanently remove'
                : action === 'return_for_revision'
                ? 'Return for Revision'
                : action === 'mark_not_required'
                ? 'Mark Not Required'
                : 'Send Reminder to';
        if (!confirm(`${label} ${selectedIds.length} selected faculty submission(s)?`)) {
            return;
        }
        router.post(
            `/compliance/requirements/${requirement.id}/bulk-action`,
            { action, submission_ids: selectedIds },
            {
                preserveScroll: true,
                onSuccess: () => setSelectedIds([]),
            }
        );
    };

    const submitBulkVerifyApproval = (e: React.FormEvent) => {
        e.preventDefault();
        if (selectedIds.length === 0 || isBulkVerifying) return;

        setIsBulkVerifying(true);
        router.post(
            `/compliance/requirements/${requirement.id}/bulk-action`,
            {
                action: 'verify',
                submission_ids: selectedIds,
                submitted_at: bulkVerifySubmittedAt || undefined,
                delivery_mode: bulkVerifyDeliveryMode,
                remarks: bulkVerifyRemarks.trim() || 'Approved and verified.',
            },
            {
                preserveScroll: true,
                onFinish: () => setIsBulkVerifying(false),
                onSuccess: () => {
                    setBulkVerifyModalOpen(false);
                    setSelectedIds([]);
                },
            }
        );
    };

    const splitFormattedDateTime = (raw?: string | null): { date: string; time: string } => {
        if (!raw || raw === '—') {
            return { date: '—', time: '' };
        }
        const match = raw.match(/^([A-Za-z]{3}\s+\d{1,2},\s+\d{4})\s+(.+)$/);
        if (match) {
            return { date: match[1], time: match[2] };
        }
        return { date: raw, time: '' };
    };

    const getLocalDatetimeInputValue = () => {
        const d = new Date();
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    // Review Actions
    const handleVerify = (sub: SubmissionItem) => {
        setTargetSubmissionForVerify(sub);
        setVerifySubmittedAt(sub.submitted_at_raw || getLocalDatetimeInputValue());

        const existingMode = sub.delivery_mode;
        if (existingMode === 'Physical' || existingMode === 'Electronic' || existingMode === 'Physical & Electronic') {
            setVerifyDeliveryMode(existingMode);
        } else if (sub.files_count > 0) {
            setVerifyDeliveryMode('Electronic');
        } else {
            setVerifyDeliveryMode('Physical');
        }

        setVerifyRemarks(sub.remarks && sub.remarks !== '—' ? sub.remarks : 'Approved and verified.');
        setVerifyModalOpen(true);
    };

    const submitVerifyApproval = (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetSubmissionForVerify || isVerifying) return;

        setIsVerifying(true);
        const sub = targetSubmissionForVerify;

        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${sub.id}/verify`,
            {
                submitted_at: verifySubmittedAt || undefined,
                delivery_mode: verifyDeliveryMode,
                remarks: verifyRemarks.trim() || 'Approved and verified.',
            },
            {
                preserveScroll: true,
                onFinish: () => setIsVerifying(false),
                onSuccess: () => {
                    setVerifyModalOpen(false);
                    if (activeSubmission?.id === sub.id) {
                        setActiveSubmission((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      reviewer_status: 'Verified',
                                      delivery_mode: verifyDeliveryMode,
                                      remarks: verifyRemarks.trim() || 'Approved and verified.',
                                      submitted_at_raw: verifySubmittedAt || prev.submitted_at_raw,
                                  }
                                : null
                        );
                    }
                },
            }
        );
    };

    const openReturnModal = (sub: SubmissionItem) => {
        setTargetSubmissionForReturn(sub);
        setReturnRemarks('');
        setRequestedCorrections('');
        setRevisedDeadline('');
        setNotifyFaculty(true);
        setReturnModalOpen(true);
    };

    const submitReturnForRevision = (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetSubmissionForReturn) return;

        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${targetSubmissionForReturn.id}/return`,
            {
                remarks: returnRemarks,
                requested_corrections: requestedCorrections,
                revised_due_date: revisedDeadline,
                notify_faculty: notifyFaculty,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setReturnModalOpen(false);
                    if (activeSubmission?.id === targetSubmissionForReturn.id) {
                        setActiveSubmission((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      reviewer_status: 'For Revision',
                                      status: 'Returned for Revision',
                                      remarks: returnRemarks,
                                  }
                                : null
                        );
                    }
                },
            }
        );
    };

    const openRemarkModal = (sub: SubmissionItem) => {
        setTargetSubmissionForRemark(sub);
        setNewRemarkText(sub.remarks && sub.remarks !== '—' ? sub.remarks : '');
        setRemarkModalOpen(true);
    };

    const submitRemark = (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetSubmissionForRemark) return;

        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${targetSubmissionForRemark.id}/remark`,
            { remarks: newRemarkText },
            {
                preserveScroll: true,
                onSuccess: () => setRemarkModalOpen(false),
            }
        );
    };

    const openIndividualExtendModal = (sub: SubmissionItem) => {
        setTargetSubmissionForExtend(sub);
        setIndividualDueDate('');
        setIndividualExtendReason('');
        setIndividualExtendOpen(true);
    };

    const submitIndividualExtend = (e: React.FormEvent) => {
        e.preventDefault();
        if (!targetSubmissionForExtend) return;

        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${targetSubmissionForExtend.id}/extend`,
            {
                revised_due_date: individualDueDate,
                reason: individualExtendReason,
            },
            {
                preserveScroll: true,
                onSuccess: () => setIndividualExtendOpen(false),
            }
        );
    };

    const handleSendIndividualReminder = (sub: SubmissionItem) => {
        router.post(
            `/compliance/requirements/${requirement.id}/submissions/${sub.id}/remind`,
            {},
            { preserveScroll: true }
        );
    };

    const handleMarkNotRequired = (sub: SubmissionItem) => {
        const reason = prompt('Specify exemption reason (e.g., On Study Leave, Maternity Leave):', 'On Authorized Leave');
        if (reason) {
            router.post(
                `/compliance/requirements/${requirement.id}/submissions/${sub.id}/mark-not-required`,
                { reason },
                { preserveScroll: true }
            );
        }
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title={`${requirement.title} - Requirement Folder`} />

            <div className="flex flex-col gap-5 p-4 md:p-6 lg:p-8 bg-[#F8FAFC] dark:bg-zinc-950 min-h-screen">
                {/* Back Link Breadcrumb Line */}
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    <Link
                        href="/compliance/requirements"
                        className="hover:text-[#0B3A67] dark:hover:text-blue-400 flex items-center gap-1.5 transition-colors"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Compliance Management</span>
                    </Link>
                    <span className="text-slate-300">&rsaquo;</span>
                    <Link href="/compliance/requirements" className="hover:text-[#0B3A67] dark:hover:text-blue-400 transition-colors">
                        Requirements
                    </Link>
                    <span className="text-slate-300">&rsaquo;</span>
                    <span className="text-slate-900 dark:text-zinc-100 font-bold">{requirement.title}</span>
                </div>

                {/* Executive Header Card (Navy-to-Maroon Theme) */}
                <div className="relative overflow-hidden bg-white dark:bg-zinc-900 rounded-3xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
                    {/* Subtle Navy-to-Maroon Signature Top Strip */}
                    <div className="h-1.5 w-full bg-gradient-to-r from-[#0B3A67] via-[#4A2040] to-[#7B1113]" />

                    <div className="p-6">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                            {/* Title & Category Left */}
                            <div className="flex items-center gap-4">
                                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0B3A67]/12 via-[#4A2040]/10 to-[#7B1113]/15 dark:from-[#0B3A67]/40 dark:to-[#7B1113]/40 border border-[#0B3A67]/15 dark:border-white/10 flex items-center justify-center shrink-0 shadow-2xs">
                                    <Folder className="w-7 h-7 text-[#0B3A67] dark:text-blue-300 stroke-[1.8]" />
                                </div>
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h1 className="text-2xl font-black text-slate-900 dark:text-zinc-50 tracking-tight">
                                            {requirement.title}
                                        </h1>
                                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                                            {requirement.status}
                                        </span>
                                        {requirement.scope_label && (
                                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0B3A67]/10 text-[#0B3A67] dark:text-blue-300 border border-[#0B3A67]/20">
                                                {requirement.scope_label}
                                            </span>
                                        )}
                                        {requirement.exam_period && (
                                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#7B1113]/10 text-[#7B1113] dark:text-rose-300 border border-[#7B1113]/20">
                                                {requirement.exam_period}
                                            </span>
                                        )}
                                        {requirement.qms_document_code && (
                                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                ISO: {requirement.qms_document_code} {requirement.qms_revision_number || ''}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm font-medium text-slate-500 dark:text-zinc-400 mt-0.5">
                                        {requirement.category}
                                    </p>
                                </div>
                            </div>

                            {/* Clean Executive Action Bar Right */}
                            <div className="flex flex-wrap items-center gap-2.5">
                                {requirement.status === 'Draft' && (
                                    <Button
                                        type="button"
                                        className="h-9.5 bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white text-xs font-bold px-4 rounded-xl shadow-sm cursor-pointer"
                                        onClick={() =>
                                            router.post(`/compliance/requirements/${requirement.id}/publish`, {}, { preserveScroll: true })
                                        }
                                    >
                                        <Send className="w-3.5 h-3.5 mr-1.5" />
                                        Publish Draft &amp; Notify
                                    </Button>
                                )}
                                {isCourseScoped && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={isSyncingLoading}
                                        className="h-9.5 border-[#0B3A67]/25 bg-[#0B3A67]/5 hover:bg-[#0B3A67]/10 text-xs font-bold px-3.5 rounded-xl text-[#0B3A67] dark:text-blue-300 shadow-2xs"
                                        onClick={handleSyncLoading}
                                    >
                                        <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', isSyncingLoading && 'animate-spin')} />
                                        {isSyncingLoading ? 'Syncing Loading...' : 'Sync Faculty Loading'}
                                    </Button>
                                )}
                                {requirement.template_url && (
                                    <a
                                        href={requirement.template_url}
                                        className="inline-flex items-center h-9.5 border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 text-xs font-semibold px-3.5 rounded-xl text-slate-700 dark:text-zinc-200 shadow-2xs"
                                    >
                                        <Download className="w-3.5 h-3.5 mr-1.5 text-[#0B3A67]" />
                                        Template
                                    </a>
                                )}
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9.5 border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold px-3.5 rounded-xl text-slate-700 dark:text-zinc-200 shadow-2xs"
                                    onClick={() => setSubTab('settings')}
                                >
                                    <UserPlus className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                                    Assign Faculty
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="h-9.5 border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold px-3.5 rounded-xl text-slate-700 dark:text-zinc-200 shadow-2xs"
                                    onClick={() => setIsReminderBroadcastOpen(true)}
                                >
                                    <Send className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                                    Send Reminder
                                </Button>

                                {/* Primary Navy-to-Maroon Gradient Download / Export Button */}
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            type="button"
                                            className="h-9.5 bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white text-xs font-bold px-4 rounded-xl shadow-sm transition-all"
                                        >
                                            <Download className="w-3.5 h-3.5 mr-1.5" />
                                            Download / Export
                                            <ChevronDown className="w-3.5 h-3.5 ml-1.5 opacity-85" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        className="w-60 bg-white dark:bg-zinc-900 rounded-2xl p-1.5 shadow-xl border border-slate-200/80 dark:border-zinc-800 text-xs"
                                    >
                                        <DropdownMenuItem
                                            onClick={() => setIsExportModalOpen(true)}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-[#0B3A67] dark:text-blue-300"
                                        >
                                            <Printer className="w-4 h-4 text-[#0B3A67]" />
                                            Formal PDF &amp; Print Preview
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onClick={() => setIsExportModalOpen(true)}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-[#7B1113] dark:text-rose-300"
                                        >
                                            <FileText className="w-4 h-4 text-[#7B1113]" />
                                            Formal Word (.docx) Export
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            onClick={() => setSubTab('reports')}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-slate-700 dark:text-zinc-300"
                                        >
                                            <BarChart3 className="w-4 h-4 text-slate-500" />
                                            Open Reports &amp; Analytics
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>

                                {/* Overflow Actions Menu */}
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            aria-label="More folder actions"
                                            className="h-9.5 w-9.5 border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-xl text-slate-600 dark:text-zinc-300 shadow-2xs"
                                        >
                                            <MoreVertical className="w-4 h-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent
                                        align="end"
                                        className="w-52 bg-white dark:bg-zinc-900 rounded-2xl p-1.5 shadow-xl border border-slate-200/80 dark:border-zinc-800 text-xs"
                                    >
                                        <DropdownMenuItem
                                            onClick={() => setIsEditFolderOpen(true)}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-slate-700 dark:text-zinc-200"
                                        >
                                            <Edit className="w-3.5 h-3.5 text-slate-500" />
                                            Edit Folder
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onClick={() => setIsExtendFolderOpen(true)}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-slate-700 dark:text-zinc-200"
                                        >
                                            <Calendar className="w-3.5 h-3.5 text-slate-500" />
                                            Extend Deadline
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onClick={() => setSubTab('reports')}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-slate-700 dark:text-zinc-200"
                                        >
                                            <FileText className="w-3.5 h-3.5 text-slate-500" />
                                            Generate Report
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            onClick={handleDeleteRequirement}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-rose-600 focus:text-rose-700 focus:bg-rose-50 dark:focus:bg-rose-950/40"
                                        >
                                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                            Delete Folder
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onClick={() => {
                                                if (confirm('Close this requirement folder for further submissions?')) {
                                                    router.post(`/compliance/requirements/${requirement.id}/close`);
                                                }
                                            }}
                                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl font-semibold cursor-pointer text-rose-600 focus:text-rose-700 focus:bg-rose-50 dark:focus:bg-rose-950/40"
                                        >
                                            <X className="w-3.5 h-3.5 text-rose-500" />
                                            Close Requirement
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </div>

                        {/* 5-Card Soft Metadata & KPI Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
                            {/* 1. Academic Period */}
                            <div className="flex items-start gap-3 rounded-2xl bg-slate-50/90 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 px-4 py-3.5">
                                <CalendarDays className="w-4 h-4 text-[#0B3A67] dark:text-blue-400 mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                        Academic Period
                                    </p>
                                    <p className="text-xs font-extrabold text-slate-900 dark:text-zinc-100 mt-0.5 truncate">
                                        {requirement.academic_year} · {requirement.semester}
                                    </p>
                                </div>
                            </div>

                            {/* 2. Category */}
                            <div className="flex items-start gap-3 rounded-2xl bg-slate-50/90 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 px-4 py-3.5">
                                <Folder className="w-4 h-4 text-[#0B3A67] dark:text-blue-400 mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                        Category
                                    </p>
                                    <p className="text-xs font-extrabold text-slate-900 dark:text-zinc-100 mt-0.5 leading-snug line-clamp-2">
                                        {requirement.category}
                                    </p>
                                </div>
                            </div>

                            {/* 3. Due Date & Grace Period */}
                            <div className="flex items-start gap-3 rounded-2xl bg-slate-50/90 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 px-4 py-3.5">
                                <Clock className="w-4 h-4 text-[#7B1113] dark:text-rose-400 mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                        Due Date
                                    </p>
                                    <p className="text-xs font-black text-[#7B1113] dark:text-rose-400 mt-0.5">
                                        {requirement.due_date}
                                    </p>
                                    <p className="text-[10px] font-bold text-[#7B1113]/80 dark:text-rose-400/90 mt-0.5">
                                        {requirement.countdown_label || 'No deadline'}
                                        {Math.trunc(Number(requirement.grace_period_days ?? 0)) > 0
                                            ? ` · +${Math.trunc(Number(requirement.grace_period_days ?? 0))}d grace`
                                            : ''}
                                    </p>
                                </div>
                            </div>

                            {/* 4. Assigned Faculty */}
                            <div className="flex items-start gap-3 rounded-2xl bg-slate-50/90 dark:bg-zinc-800/60 border border-slate-200/70 dark:border-zinc-700/60 px-4 py-3.5">
                                <Users className="w-4 h-4 text-[#0B3A67] dark:text-blue-400 mt-0.5 shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                        Assigned Faculty
                                    </p>
                                    <p className="text-sm font-black text-slate-900 dark:text-zinc-100 mt-0.5">
                                        {kpis.assigned} Assigned
                                    </p>
                                    {programs.length > 0 && (
                                        <p className="text-[10px] font-medium text-slate-400 truncate mt-0.5">
                                            {programs.map((p) => p.code).join(', ')}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* 5. Compliance Rate Circular Gauge (Navy-to-Maroon Gradient) */}
                            <div className="flex items-center gap-3.5 rounded-2xl bg-gradient-to-br from-[#0B3A67]/[0.05] to-[#7B1113]/[0.06] dark:from-[#0B3A67]/20 dark:to-[#7B1113]/20 border border-[#0B3A67]/15 dark:border-zinc-700/70 px-4 py-3">
                                <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                                        <defs>
                                            <linearGradient id="ascendNavyMaroonGauge" x1="0%" y1="0%" x2="100%" y2="100%">
                                                <stop offset="0%" stopColor="#0B3A67" />
                                                <stop offset="100%" stopColor="#7B1113" />
                                            </linearGradient>
                                        </defs>
                                        <path
                                            className="text-slate-200/90 dark:text-zinc-700"
                                            strokeWidth="3.8"
                                            stroke="currentColor"
                                            fill="none"
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                        />
                                        <path
                                            stroke="url(#ascendNavyMaroonGauge)"
                                            strokeDasharray={`${Math.min(100, Math.max(0, Number(kpis.compliance_rate ?? 0)))}, 100`}
                                            strokeWidth="3.8"
                                            strokeLinecap="round"
                                            fill="none"
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                        />
                                    </svg>
                                    <span className="absolute text-[11px] font-black text-slate-900 dark:text-zinc-100">
                                        {kpis.compliance_rate ?? 0}%
                                    </span>
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                                        Compliance Rate
                                    </p>
                                    <p className="text-xs font-black text-slate-900 dark:text-zinc-100 mt-0.5">
                                        {kpis.on_time + kpis.late} of {kpis.assigned} submitted
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Sub-tab Navigation (Pill Cards with Active Navy-to-Maroon Indicator) */}
                <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200/80 dark:border-zinc-800 pb-3.5">
                    {(
                        [
                            { key: 'submissions', label: 'Faculty Submissions', icon: Users },
                            { key: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
                            { key: 'settings', label: 'Settings', icon: SettingsIcon },
                            { key: 'activity', label: 'Activity Log', icon: History },
                        ] as const
                    ).map((tab) => {
                        const Icon = tab.icon;
                        const isActive = subTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setSubTab(tab.key)}
                                className={cn(
                                    'relative inline-flex items-center gap-2.5 px-5 py-2.5 text-xs md:text-sm font-bold rounded-2xl transition-all cursor-pointer',
                                    isActive
                                        ? 'bg-gradient-to-r from-[#0B3A67] via-[#3A2246] to-[#7B1113] text-white shadow-md'
                                        : 'bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70 shadow-2xs'
                                )}
                            >
                                <Icon
                                    className={cn(
                                        'w-4 h-4 shrink-0',
                                        isActive ? 'text-white' : 'text-slate-500 dark:text-zinc-400'
                                    )}
                                />
                                <span>{tab.label}</span>
                                {isActive && (
                                    <span className="absolute bottom-1 left-1/2 -translate-x-1/2 h-[3px] w-12 rounded-full bg-white/95" />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* ========================================================================= */}
                {/* SUB-TAB 1: FACULTY SUBMISSIONS TABLE (Unified Modern Card) */}
                {/* ========================================================================= */}
                {subTab === 'submissions' && (
                    <div className="flex flex-col gap-4">
                        {flaggedReconciliationCount > 0 && (
                            <div className="rounded-2xl border border-amber-300 bg-amber-50/90 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-start gap-2.5">
                                    <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                                    <div className="text-xs">
                                        <p className="font-black text-amber-900 dark:text-amber-200">
                                            {flaggedReconciliationCount} submission obligation{flaggedReconciliationCount > 1 ? 's' : ''} flagged after Faculty Loading change
                                        </p>
                                        <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                                            Historical submissions are preserved. Review flagged items and choose Keep, Exempt, or Archive.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            const next = reconciliationFilter === 'flagged' ? 'all' : 'flagged';
                                            setReconciliationFilter(next);
                                            applyFilters({ reconciliation: next });
                                        }}
                                        className="h-8 rounded-xl border-amber-400 bg-white text-amber-900 text-xs font-bold"
                                    >
                                        {reconciliationFilter === 'flagged' ? 'Show All Obligations' : 'Review Flagged Only'}
                                    </Button>
                                </div>
                            </div>
                        )}
                        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
                            {/* Integrated Top Filter & Action Toolbar */}
                            <div className="p-4 border-b border-slate-100 dark:border-zinc-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                                    <div className="relative w-full sm:w-64">
                                        <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            placeholder="Search faculty (name, email, program)..."
                                            value={searchFaculty}
                                            onChange={(e) => setSearchFaculty(e.target.value)}
                                            onKeyDown={handleSearchKeyDown}
                                            className="w-full h-9 bg-slate-50/80 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 rounded-xl pl-9 pr-3 text-xs font-medium text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20 focus:border-[#0B3A67]"
                                        />
                                    </div>

                                    <select
                                        value={statusFilter}
                                        onChange={(e) => {
                                            setStatusFilter(e.target.value);
                                            applyFilters({ status: e.target.value });
                                        }}
                                        className="h-9 bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 rounded-xl px-3 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0B3A67]"
                                    >
                                        <option value="all">All Statuses</option>
                                        <option value="approved">Approved</option>
                                        <option value="under_review">Submitted / Under Review</option>
                                        <option value="returned">Returned for Revision</option>
                                        <option value="on_time">Submitted On Time</option>
                                        <option value="late">Submitted Late</option>
                                        <option value="pending">Pending</option>
                                        <option value="overdue">Overdue</option>
                                        <option value="not_required">Exempted / Not Required</option>
                                    </select>

                                    {availableCourses.length > 0 && (
                                        <select
                                            value={courseFilter}
                                            onChange={(e) => {
                                                setCourseFilter(e.target.value);
                                                applyFilters({ course: e.target.value });
                                            }}
                                            className="h-9 bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 rounded-xl px-3 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0B3A67]"
                                        >
                                            <option value="all">All Courses ({availableCourses.length})</option>
                                            {availableCourses.map((c) => (
                                                <option key={c.code} value={c.code}>
                                                    {c.code} - {c.title}
                                                </option>
                                            ))}
                                        </select>
                                    )}

                                    <select
                                        value={programFilter}
                                        onChange={(e) => {
                                            setProgramFilter(e.target.value);
                                            applyFilters({ program: e.target.value });
                                        }}
                                        className="h-9 bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 rounded-xl px-3 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0B3A67]"
                                    >
                                        <option value="all">All Programs</option>
                                        {programs.map((p) => (
                                            <option key={p.id} value={p.code}>
                                                {p.code}
                                            </option>
                                        ))}
                                    </select>

                                    <select
                                        value={sortFilter}
                                        onChange={(e) => {
                                            setSortFilter(e.target.value);
                                            applyFilters({ sort: e.target.value });
                                        }}
                                        className="h-9 bg-white dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/80 rounded-xl px-3 text-xs font-semibold text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-[#0B3A67]"
                                    >
                                        <option value="rank">Sort: On-Time Rank (Earliest)</option>
                                        <option value="latest">Sort: Latest Submitted</option>
                                        <option value="name">Sort: Faculty Name (A–Z)</option>
                                    </select>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="h-9 border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold rounded-xl text-slate-700 dark:text-zinc-200 px-3"
                                            >
                                                <Layers className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                                                Bulk Actions
                                                {selectedIds.length > 0 && (
                                                    <span className="ml-1.5 rounded-full bg-[#0B3A67] px-1.5 py-0.2 text-[10px] font-bold text-white">
                                                        {selectedIds.length}
                                                    </span>
                                                )}
                                                <ChevronDown className="w-3.5 h-3.5 ml-1.5 text-slate-400" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent
                                            align="end"
                                            className="w-48 bg-white dark:bg-zinc-900 rounded-xl p-1 shadow-lg border border-slate-200 dark:border-zinc-800 text-xs"
                                        >
                                            <DropdownMenuItem
                                                onClick={() => handleBulkAction('verify')}
                                                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer text-emerald-700"
                                            >
                                                <CheckCircle2 className="w-3.5 h-3.5" />
                                                Verify &amp; Approve Selected
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={() => handleBulkAction('return_for_revision')}
                                                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer text-amber-700"
                                            >
                                                <RotateCcw className="w-3.5 h-3.5" />
                                                Return for Revision
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={() => handleBulkAction('send_reminder')}
                                                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer text-slate-700 dark:text-zinc-200"
                                            >
                                                <Send className="w-3.5 h-3.5 text-slate-500" />
                                                Remind Selected
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                                onClick={() => handleBulkAction('mark_not_required')}
                                                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer text-slate-600"
                                            >
                                                <Ban className="w-3.5 h-3.5 text-slate-400" />
                                                Mark Not Required
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={() => handleBulkAction('remove')}
                                                className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg font-semibold cursor-pointer text-red-700"
                                            >
                                                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                                Remove Selected
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>

                                    <Button
                                        type="button"
                                        onClick={() => setIsExportModalOpen(true)}
                                        className="h-9 bg-[#0B3A67] hover:bg-[#092d50] text-white text-xs font-bold rounded-xl px-3.5 shadow-2xs"
                                    >
                                        <Printer className="w-3.5 h-3.5 mr-1.5" />
                                        PDF / Print
                                    </Button>
                                    <Button
                                        type="button"
                                        onClick={() => setIsExportModalOpen(true)}
                                        className="h-9 bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white text-xs font-bold rounded-xl px-3.5 shadow-2xs"
                                    >
                                        <FileText className="w-3.5 h-3.5 mr-1.5" />
                                        DOCX
                                    </Button>
                                </div>
                            </div>

                            {/* Inline Bulk Selection Bar */}
                            {selectedIds.length > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-sky-50/90 dark:bg-sky-950/30 border-b border-sky-200/80 dark:border-sky-800/60">
                                    <div className="flex items-center gap-2 text-xs font-bold text-[#0B3A67] dark:text-sky-300">
                                        <span>{selectedIds.length} submission{selectedIds.length === 1 ? '' : 's'} selected</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => handleBulkAction('verify')}
                                            className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg px-3"
                                        >
                                            <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                                            Verify &amp; Approve ({selectedIds.length})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleBulkAction('return_for_revision')}
                                            className="h-8 border-amber-400 bg-white hover:bg-amber-50 text-amber-800 text-xs font-bold rounded-lg px-3"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                                            Return for Revision ({selectedIds.length})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleBulkAction('remove')}
                                            className="h-8 border-red-400 bg-white hover:bg-red-50 text-red-700 text-xs font-bold rounded-lg px-3"
                                        >
                                            <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                                            Remove ({selectedIds.length})
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setSelectedIds([])}
                                            className="h-8 text-xs font-semibold text-slate-600 hover:text-slate-900"
                                        >
                                            Clear
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {/* Table with Faculty Photos & Crisp Pill Badges */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50/80 dark:bg-zinc-800/60 border-b border-slate-200/80 dark:border-zinc-800 text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                                            <th className="py-3.5 pl-4 pr-2 w-9 text-center">
                                                <input
                                                    type="checkbox"
                                                    onChange={handleSelectAll}
                                                    checked={selectedIds.length > 0 && selectedIds.length === submissions.length}
                                                    className="rounded border-slate-300 accent-[#0B3A67]"
                                                />
                                            </th>
                                            <th className="py-3.5 px-3 min-w-[215px]">Faculty</th>
                                            {isCourseScoped && (
                                                <th className="py-3.5 px-3 min-w-[165px]">Course &amp; Section(s)</th>
                                            )}
                                            <th className="py-3.5 px-3 w-20">Program</th>
                                            <th className="py-3.5 px-3 min-w-[165px]">Workflow &amp; Flags</th>
                                            <th className="py-3.5 px-3 min-w-[135px]">Submitted At</th>
                                            <th className="py-3.5 px-3 min-w-[105px]">Due Date</th>
                                            <th className="py-3.5 px-3 min-w-[105px]">Early / Late</th>
                                            <th className="py-3.5 px-3 min-w-[85px]">Overdue</th>
                                            <th className="py-3.5 px-3 text-center w-16">Files</th>
                                            <th className="py-3.5 px-3 min-w-[140px]">Reviewer</th>
                                            <th className="py-3.5 px-3 min-w-[135px]">Remarks</th>
                                            <th className="py-3.5 px-3 min-w-[125px]">Last Action</th>
                                            <th className="py-3.5 pl-2 pr-4 text-center w-12">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                                        {submissions.map((sub) => {
                                            let statusBadge =
                                                'bg-slate-100 text-slate-600 border border-slate-200/80';
                                            let StatusIcon = Clock;
                                            if (sub.status === 'Submitted On Time') {
                                                statusBadge =
                                                    'bg-emerald-50 text-emerald-700 border border-emerald-200/80';
                                                StatusIcon = CheckCircle2;
                                            } else if (sub.status === 'Submitted Late') {
                                                statusBadge =
                                                    'bg-amber-50 text-amber-700 border border-amber-200/80';
                                                StatusIcon = Clock;
                                            } else if (sub.status === 'Overdue') {
                                                statusBadge =
                                                    'bg-rose-50 text-rose-700 border border-rose-200/80';
                                                StatusIcon = AlertCircle;
                                            } else if (sub.status === 'Returned for Revision') {
                                                statusBadge =
                                                    'bg-amber-100/80 text-amber-800 border border-amber-300/80';
                                                StatusIcon = RotateCcw;
                                            } else if (sub.status === 'Not Required') {
                                                statusBadge =
                                                    'bg-slate-100 text-slate-500 border border-slate-200/80';
                                                StatusIcon = Ban;
                                            }

                                            const submittedParts = splitFormattedDateTime(sub.submitted_at);
                                            const lastActionParts = splitFormattedDateTime(sub.last_action?.created_at);
                                            const initials = sub.faculty_name
                                                .split(' ')
                                                .filter(Boolean)
                                                .map((n) => n[0])
                                                .slice(0, 2)
                                                .join('')
                                                .toUpperCase();

                                            return (
                                                <tr
                                                    key={sub.id}
                                                    className="hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors"
                                                >
                                                    <td className="py-3.5 pl-4 pr-2 text-center">
                                                        <input
                                                            type="checkbox"
                                                            checked={selectedIds.includes(sub.id)}
                                                            onChange={() => handleToggleSelect(sub.id)}
                                                            className="rounded border-slate-300 accent-[#0B3A67]"
                                                        />
                                                    </td>

                                                    {/* Faculty Avatar + Name + Rank + Email */}
                                                    <td className="py-3.5 px-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setActiveSubmission(sub);
                                                                setDrawerTab('submission');
                                                            }}
                                                            className="flex items-center gap-3 text-left group"
                                                        >
                                                            {sub.avatar_url ? (
                                                                <img
                                                                    src={sub.avatar_url}
                                                                    alt={sub.faculty_name}
                                                                    className="w-9 h-9 rounded-full object-cover shrink-0 ring-2 ring-[#0B3A67]/15 group-hover:ring-[#7B1113]/40 transition-all shadow-2xs"
                                                                />
                                                            ) : (
                                                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white font-bold text-[11px] flex items-center justify-center shrink-0 ring-2 ring-[#0B3A67]/15 group-hover:opacity-90 transition-all shadow-2xs">
                                                                    {initials}
                                                                </div>
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 group-hover:text-[#0B3A67] dark:group-hover:text-blue-400 transition-colors truncate">
                                                                        {sub.faculty_name}
                                                                    </span>
                                                                    {sub.submission_rank && (
                                                                        <span
                                                                            title={`Ranked #${sub.submission_rank} earliest on-time submission`}
                                                                            className={cn(
                                                                                'inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-black tracking-tight border shrink-0',
                                                                                sub.submission_rank === 1
                                                                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                                                    : sub.submission_rank === 2
                                                                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                                                                    : sub.submission_rank === 3
                                                                                    ? 'bg-orange-100 text-orange-800 border-orange-300'
                                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                            )}
                                                                        >
                                                                            #{sub.submission_rank}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {sub.faculty_email && (
                                                                    <p className="text-[11px] font-normal text-slate-400 dark:text-zinc-500 truncate max-w-[180px]">
                                                                        {sub.faculty_email}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </button>
                                                    </td>

                                                    {isCourseScoped && (
                                                        <td className="py-3.5 px-3">
                                                            {sub.course_code ? (
                                                                <div className="flex flex-col">
                                                                    <span className="text-xs font-black text-[#0B3A67] dark:text-blue-300">
                                                                        {sub.course_code}
                                                                    </span>
                                                                    {sub.course_title && (
                                                                        <span className="text-[10px] text-slate-500 truncate max-w-[160px]">
                                                                            {sub.course_title}
                                                                        </span>
                                                                    )}
                                                                    {sub.assigned_sections && sub.assigned_sections.length > 0 && (
                                                                        <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                                                                            Sec: {sub.assigned_sections.join(', ')}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <span className="text-xs text-slate-400">—</span>
                                                            )}
                                                        </td>
                                                    )}

                                                    <td className="py-3.5 px-3 font-semibold text-slate-600 dark:text-zinc-400 text-xs">
                                                        {sub.program_code}
                                                    </td>

                                                    {/* Independent Workflow Status + Separate Indicator Flags + Reconciliation Controls */}
                                                    <td className="py-3.5 px-3">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap',
                                                                    statusBadge
                                                                )}
                                                            >
                                                                <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                                                                {sub.workflow_label || sub.status}
                                                            </span>
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                {sub.is_overdue && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">
                                                                        Overdue
                                                                    </span>
                                                                )}
                                                                {sub.is_late && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                                                                        Late
                                                                    </span>
                                                                )}
                                                                {sub.is_extended && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">
                                                                        Extended
                                                                    </span>
                                                                )}
                                                                {sub.is_exempted && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                                                                        Exempted
                                                                    </span>
                                                                )}
                                                                {(sub.current_version ?? 0) > 0 && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-blue-50 text-[#0B3A67] text-[9px] font-bold">
                                                                        v{sub.current_version}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {(sub.reconciliation_status === 'flagged_removed' || sub.reconciliation_status === 'flagged_reassigned') && (
                                                                <div className="mt-1 p-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[10px] flex flex-col gap-1">
                                                                    <span className="font-bold text-amber-900">
                                                                        Loading Changed ({sub.reconciliation_status === 'flagged_removed' ? 'Removed' : 'Reassigned'})
                                                                    </span>
                                                                    <div className="flex items-center gap-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleResolveReconciliation(sub, 'keep')}
                                                                            className="px-1.5 py-0.5 rounded bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 cursor-pointer"
                                                                        >
                                                                            Keep
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleResolveReconciliation(sub, 'exempt')}
                                                                            className="px-1.5 py-0.5 rounded bg-white border border-amber-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
                                                                        >
                                                                            Exempt
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleResolveReconciliation(sub, 'archive')}
                                                                            className="px-1.5 py-0.5 rounded bg-amber-700 text-white font-bold hover:bg-amber-800 cursor-pointer"
                                                                        >
                                                                            Archive
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Submitted At (Stacked Date / Time + Mode Pill) */}
                                                    <td className="py-3.5 px-3">
                                                        <div className="flex flex-col">
                                                            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200 leading-tight">
                                                                {submittedParts.date}
                                                            </span>
                                                            {submittedParts.time && (
                                                                <span className="text-[11px] text-slate-400 leading-tight mt-0.5">
                                                                    {submittedParts.time}
                                                                </span>
                                                            )}
                                                            {sub.submitted_at !== '—' && sub.delivery_mode && (
                                                                <span
                                                                    className={cn(
                                                                        'mt-1 inline-flex w-fit items-center rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                                                                        sub.delivery_mode === 'Physical'
                                                                            ? 'bg-amber-50 text-amber-700 border border-amber-200/80'
                                                                            : sub.delivery_mode === 'Physical & Electronic'
                                                                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
                                                                            : 'bg-sky-50 text-sky-700 border border-sky-200/80'
                                                                    )}
                                                                >
                                                                    {sub.delivery_mode}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>

                                                    <td className="py-3.5 px-3 text-slate-600 dark:text-zinc-400 text-xs font-medium whitespace-nowrap">
                                                        {sub.due_date}
                                                    </td>

                                                    {/* Early / Late Soft Pill */}
                                                    <td className="py-3.5 px-3">
                                                        {sub.days_early_late !== '—' ? (
                                                            <span
                                                                className={cn(
                                                                    'inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
                                                                    sub.days_early_late.includes('early') || sub.days_early_late === 'On deadline'
                                                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                                                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                                                )}
                                                            >
                                                                {sub.days_early_late}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                                                        )}
                                                    </td>

                                                    {/* Overdue Soft Pill */}
                                                    <td className="py-3.5 px-3">
                                                        {sub.days_overdue !== '—' ? (
                                                            <span className="inline-flex items-center rounded-lg bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                                                                {sub.days_overdue}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                                                        )}
                                                    </td>

                                                    {/* Files */}
                                                    <td className="py-3.5 px-3 text-center">
                                                        {sub.files_count > 0 ? (
                                                            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-zinc-300 font-bold text-xs">
                                                                <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                                                                {sub.files_count}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                                                        )}
                                                    </td>

                                                    {/* Reviewer */}
                                                    <td className="py-3.5 px-3">
                                                        {sub.reviewer_name ? (
                                                            <div className="flex items-center gap-2">
                                                                <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#0B3A67]/15 to-[#7B1113]/15 border border-[#0B3A67]/15 text-[#0B3A67] dark:text-blue-300 text-[9px] font-extrabold flex items-center justify-center shrink-0">
                                                                    {sub.reviewer_name
                                                                        .split(' ')
                                                                        .filter(Boolean)
                                                                        .map((n) => n[0])
                                                                        .slice(0, 2)
                                                                        .join('')
                                                                        .toUpperCase()}
                                                                </div>
                                                                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200 truncate max-w-[110px]">
                                                                    {sub.reviewer_name}
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                                                        )}
                                                    </td>

                                                    {/* Remarks */}
                                                    <td className="py-3.5 px-3 text-slate-600 dark:text-zinc-400 text-xs max-w-[150px]">
                                                        {sub.remarks && sub.remarks !== '—' ? (
                                                            <span className="line-clamp-2 leading-snug">{sub.remarks}</span>
                                                        ) : (
                                                            <span className="text-slate-300 dark:text-zinc-600">—</span>
                                                        )}
                                                    </td>

                                                    {/* Last Action */}
                                                    <td className="py-3.5 px-3">
                                                        {sub.last_action ? (
                                                            <div className="flex flex-col">
                                                                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300 leading-tight">
                                                                    {lastActionParts.date}
                                                                </span>
                                                                {lastActionParts.time && (
                                                                    <span className="text-[11px] text-slate-400 leading-tight mt-0.5">
                                                                        {lastActionParts.time}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="text-zinc-400 text-xs">—</span>
                                                        )}
                                                    </td>

                                                    {/* Compact Vertical Ellipsis ⋮ Action Menu (No separate View button) */}
                                                    <td className="py-3.5 px-3 text-center">
                                                        <div className="flex items-center justify-center">
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger asChild>
                                                                    <button className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 transition-colors">
                                                                        <MoreVertical className="w-4 h-4" />
                                                                    </button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent
                                                                    align="end"
                                                                    className="w-64 bg-white dark:bg-zinc-900 rounded-2xl p-3 shadow-xl border border-slate-200/90 dark:border-zinc-800 text-xs font-normal"
                                                                >
                                                                    {/* Section 1: REVIEW ACTIONS */}
                                                                    <div className="px-1.5 pb-1.5 text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-normal">
                                                                        Review Actions
                                                                    </div>
                                                                    <div className="space-y-1.5">
                                                                        <DropdownMenuItem
                                                                            onClick={() => handleVerify(sub)}
                                                                            className="flex items-center gap-2.5 py-2 px-3 font-normal cursor-pointer rounded-xl bg-emerald-50/90 hover:bg-emerald-100/80 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 focus:bg-emerald-100/80 focus:text-emerald-800"
                                                                        >
                                                                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                                                            <span>Verify &amp; Approve</span>
                                                                        </DropdownMenuItem>

                                                                        <DropdownMenuItem
                                                                            onClick={() => openReturnModal(sub)}
                                                                            className="flex items-center gap-2.5 py-2 px-3 font-normal cursor-pointer rounded-xl bg-amber-50/90 hover:bg-amber-100/80 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 text-amber-800 dark:text-amber-300 focus:bg-amber-100/80 focus:text-amber-900"
                                                                        >
                                                                            <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                                                            <span>Return for Revision</span>
                                                                        </DropdownMenuItem>
                                                                    </div>

                                                                    <DropdownMenuSeparator className="my-2.5 bg-slate-100 dark:bg-zinc-800" />

                                                                    {/* Section 2: MANAGE REQUIREMENT */}
                                                                    <div className="px-1.5 pb-1.5 text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-normal">
                                                                        Manage Requirement
                                                                    </div>
                                                                    <div className="space-y-1">
                                                                        <DropdownMenuItem
                                                                            onClick={() => openRemarkModal(sub)}
                                                                            className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                                                                        >
                                                                            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                                                                                <MessageSquare className="w-3.5 h-3.5" />
                                                                            </span>
                                                                            <span>Add Review Remarks</span>
                                                                        </DropdownMenuItem>

                                                                        <DropdownMenuItem
                                                                            onClick={() => alert(`Downloading evidence files for ${sub.faculty_name}...`)}
                                                                            className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                                                                        >
                                                                            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                                                                                <Download className="w-3.5 h-3.5" />
                                                                            </span>
                                                                            <span>Download Files</span>
                                                                        </DropdownMenuItem>

                                                                        <DropdownMenuItem
                                                                            onClick={() => openIndividualExtendModal(sub)}
                                                                            className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                                                                        >
                                                                            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                                                                                <Calendar className="w-3.5 h-3.5" />
                                                                            </span>
                                                                            <span>Extend Deadline</span>
                                                                        </DropdownMenuItem>

                                                                        <DropdownMenuItem
                                                                            onClick={() => handleSendIndividualReminder(sub)}
                                                                            className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                                                                        >
                                                                            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                                                                                <Send className="w-3.5 h-3.5" />
                                                                            </span>
                                                                            <span>Send Reminder</span>
                                                                        </DropdownMenuItem>

                                                                        <DropdownMenuItem
                                                                            onClick={() => handleMarkNotRequired(sub)}
                                                                            className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                                                                        >
                                                                            <span className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                                                                                <Ban className="w-3.5 h-3.5" />
                                                                            </span>
                                                                            <span>Mark as Not Required</span>
                                                                        </DropdownMenuItem>

                                                                        {(sub.submitted_at !== '—' || sub.files_count > 0 || sub.submission_state === 'submitted' || sub.status === 'submitted') && (
                                                                            <DropdownMenuItem
                                                                                onClick={() => handleRemoveSubmission(sub)}
                                                                                className="flex items-center gap-2.5 py-1.5 px-1.5 font-normal cursor-pointer rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                                                            >
                                                                                <span className="h-7 w-7 rounded-lg bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-500 shrink-0">
                                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                                </span>
                                                                                <span>Remove Submission</span>
                                                                            </DropdownMenuItem>
                                                                        )}
                                                                    </div>

                                                                    <DropdownMenuSeparator className="my-2.5 bg-slate-100 dark:bg-zinc-800" />

                                                                    {/* Section 3: ACTIVITY */}
                                                                    <div className="px-1.5 pb-1.5 text-[10px] uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-normal">
                                                                        Activity
                                                                    </div>
                                                                    <DropdownMenuItem
                                                                        onClick={() => {
                                                                            setActiveSubmission(sub);
                                                                            setDrawerTab('audit');
                                                                        }}
                                                                        className="flex items-center gap-2.5 py-2 px-2 font-normal cursor-pointer rounded-xl bg-blue-50/80 hover:bg-blue-100/70 dark:bg-blue-950/40 dark:hover:bg-blue-950/70 text-blue-600 dark:text-blue-400 focus:bg-blue-100/70 focus:text-blue-700"
                                                                    >
                                                                        <span className="h-7 w-7 rounded-lg bg-white/80 dark:bg-blue-950/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                                                                            <History className="w-3.5 h-3.5" />
                                                                        </span>
                                                                        <span>View Audit Trail</span>
                                                                    </DropdownMenuItem>
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Pagination Controls Footer */}
                            {pagination && pagination.total > 0 && (
                                <div className="p-4 border-t border-zinc-200/70 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/60 dark:bg-zinc-850">
                                    <div className="flex items-center gap-2 text-xs text-zinc-500 font-semibold">
                                        <span>
                                            Showing <span className="font-bold text-zinc-800 dark:text-zinc-200">{pagination.from}</span> to{' '}
                                            <span className="font-bold text-zinc-800 dark:text-zinc-200">{pagination.to}</span> of{' '}
                                            <span className="font-bold text-zinc-800 dark:text-zinc-200">{pagination.total}</span> faculty submitters
                                        </span>
                                        <span className="text-zinc-300 dark:text-zinc-700">|</span>
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-[11px] text-zinc-400">Rows per page:</span>
                                            <select
                                                value={pagination.per_page}
                                                onChange={(e) => {
                                                    const val = parseInt(e.target.value, 10);
                                                    setPerPage(val);
                                                    applyFilters({ per_page: val });
                                                }}
                                                className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs font-bold text-zinc-700 dark:text-zinc-300 focus:outline-none"
                                            >
                                                <option value={5}>5</option>
                                                <option value={10}>10</option>
                                                <option value={25}>25</option>
                                                <option value={50}>50</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={pagination.current_page <= 1}
                                            onClick={() => changePage(pagination.current_page - 1)}
                                            className="h-8 px-3 text-xs font-bold border-zinc-200 dark:border-zinc-800 disabled:opacity-40"
                                        >
                                            Previous
                                        </Button>

                                        {Array.from({ length: pagination.last_page }, (_, i) => i + 1).map((pg) => {
                                            if (
                                                pg === 1 ||
                                                pg === pagination.last_page ||
                                                Math.abs(pg - pagination.current_page) <= 1
                                            ) {
                                                return (
                                                    <Button
                                                        key={pg}
                                                        variant={pg === pagination.current_page ? 'default' : 'outline'}
                                                        size="sm"
                                                        onClick={() => changePage(pg)}
                                                        className={cn(
                                                            'h-8 w-8 p-0 text-xs font-bold',
                                                            pg === pagination.current_page
                                                                ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white border-transparent'
                                                                : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300'
                                                        )}
                                                    >
                                                        {pg}
                                                    </Button>
                                                );
                                            } else if (Math.abs(pg - pagination.current_page) === 2) {
                                                return (
                                                    <span key={pg} className="px-1 text-zinc-400 text-xs">
                                                        ...
                                                    </span>
                                                );
                                            }
                                            return null;
                                        })}

                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={pagination.current_page >= pagination.last_page}
                                            onClick={() => changePage(pagination.current_page + 1)}
                                            className="h-8 px-3 text-xs font-bold border-zinc-200 dark:border-zinc-800 disabled:opacity-40"
                                        >
                                            Next
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* SUB-TAB 2: REPORTS & ANALYTICS INSIDE FOLDER */}
                {/* ========================================================================= */}
                {subTab === 'reports' && (
                    <div className="flex flex-col gap-6">
                        {/* Compact KPI Cards */}
                        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Assigned Faculty</span>
                                <p className="text-xl font-black text-zinc-900 dark:text-zinc-50 mt-1">{kpis.assigned}</p>
                            </div>
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Submitted On Time</span>
                                <p className="text-xl font-black text-emerald-600 mt-1">{kpis.on_time}</p>
                            </div>
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Submitted Late</span>
                                <p className="text-xl font-black text-amber-600 mt-1">{kpis.late}</p>
                            </div>
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Overdue Submissions</span>
                                <p className="text-xl font-black text-rose-600 mt-1">{kpis.overdue}</p>
                            </div>
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Verification Rate</span>
                                <p className="text-xl font-black text-blue-600 mt-1">{kpis.compliance_rate}%</p>
                            </div>
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase">Average Delay</span>
                                <p className="text-xl font-black text-zinc-900 dark:text-zinc-50 mt-1">1.8 days</p>
                            </div>
                        </div>

                        {/* Formal Report Card with exports */}
                        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800 mb-6">
                                <div>
                                    <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-50">
                                        Compliance Matrix & Verification Report
                                    </h2>
                                    <p className="text-xs text-zinc-500 font-medium">
                                        Formal institutional summary formatted with official sign-off metadata.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        onClick={() => setIsExportModalOpen(true)}
                                        className="bg-[#0B3A67] hover:bg-[#092d50] text-white font-bold text-xs rounded-xl shadow-xs"
                                    >
                                        <Printer className="w-3.5 h-3.5 mr-1.5" />
                                        Export PDF / Print
                                    </Button>
                                    <Button
                                        variant="outline"
                                        onClick={() => setIsExportModalOpen(true)}
                                        className="border-blue-200 bg-blue-50/60 hover:bg-blue-100/70 text-[#0B3A67] text-xs font-bold rounded-xl"
                                    >
                                        <FileText className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                                        Export DOCX
                                    </Button>
                                </div>
                            </div>

                            {/* Signatory and Header metadata */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-zinc-50 dark:bg-zinc-800/50 rounded-2xl border border-zinc-200/60 dark:border-zinc-700/60 text-xs mb-6">
                                <div>
                                    <span className="text-zinc-400 font-bold text-[10px] uppercase">Academic Period</span>
                                    <p className="font-black text-zinc-800 dark:text-zinc-200">
                                        {requirement.academic_year} • {requirement.semester}
                                    </p>
                                </div>
                                <div>
                                    <span className="text-zinc-400 font-bold text-[10px] uppercase">Requirement Container</span>
                                    <p className="font-black text-zinc-800 dark:text-zinc-200">{requirement.title}</p>
                                </div>
                                <div>
                                    <span className="text-zinc-400 font-bold text-[10px] uppercase">Designated Reviewer</span>
                                    <p className="font-black text-zinc-800 dark:text-zinc-200">{requirement.reviewer_name}</p>
                                </div>
                                <div>
                                    <span className="text-zinc-400 font-bold text-[10px] uppercase">Generated Timestamp</span>
                                    <p className="font-black text-zinc-800 dark:text-zinc-200">Oct 27, 2026 02:22 PM</p>
                                </div>
                            </div>

                            {/* Charts & Breakdown */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800">
                                    <h4 className="text-xs font-black uppercase tracking-wider mb-3 flex items-center gap-2">
                                        <PieChart className="w-4 h-4 text-amber-500" />
                                        Status Distribution
                                    </h4>
                                    <div className="flex flex-col gap-2 text-xs font-bold">
                                        <div className="flex justify-between">
                                            <span>On Time</span>
                                            <span className="text-emerald-600">{kpis.on_time} ({Math.round((kpis.on_time / (kpis.assigned || 1)) * 100)}%)</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Late</span>
                                            <span className="text-amber-600">{kpis.late} ({Math.round((kpis.late / (kpis.assigned || 1)) * 100)}%)</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Pending</span>
                                            <span className="text-zinc-500">{kpis.pending}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span>Overdue</span>
                                            <span className="text-rose-600">{kpis.overdue}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800">
                                    <h4 className="text-xs font-black uppercase tracking-wider mb-3 flex items-center gap-2">
                                        <Building2 className="w-4 h-4 text-indigo-500" />
                                        Compliance by Program
                                    </h4>
                                    <div className="flex flex-col gap-2.5 text-xs font-bold">
                                        <div>
                                            <div className="flex justify-between mb-1">
                                                <span>BSIT</span>
                                                <span className="text-emerald-600">88%</span>
                                            </div>
                                            <div className="w-full bg-zinc-100 h-1.5 rounded-full overflow-hidden">
                                                <div className="bg-emerald-500 h-full w-[88%]" />
                                            </div>
                                        </div>
                                        <div>
                                            <div className="flex justify-between mb-1">
                                                <span>BSIS</span>
                                                <span className="text-amber-600">72%</span>
                                            </div>
                                            <div className="w-full bg-zinc-100 h-1.5 rounded-full overflow-hidden">
                                                <div className="bg-amber-500 h-full w-[72%]" />
                                            </div>
                                        </div>
                                        <div>
                                            <div className="flex justify-between mb-1">
                                                <span>BLIS</span>
                                                <span className="text-emerald-600">79%</span>
                                            </div>
                                            <div className="w-full bg-zinc-100 h-1.5 rounded-full overflow-hidden">
                                                <div className="bg-emerald-500 h-full w-[79%]" />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 flex flex-col justify-between">
                                    <div>
                                        <h4 className="text-xs font-black uppercase tracking-wider mb-2 flex items-center gap-2">
                                            <CheckSquare className="w-4 h-4 text-emerald-500" />
                                            Overall Verification
                                        </h4>
                                        <p className="text-3xl font-black text-emerald-600 mt-2">
                                            {kpis.compliance_rate}%
                                        </p>
                                        <p className="text-xs text-zinc-400 mt-1">
                                            Verified compliance index based on live institutional records.
                                        </p>
                                    </div>
                                    <div className="pt-4 border-t border-zinc-100 text-[10px] text-zinc-400 flex items-center justify-between">
                                        <span>Dean Sign-off</span>
                                        <span className="font-bold text-zinc-700">Dr. Eleanor Vance</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* SUB-TAB 3: SETTINGS TAB */}
                {/* ========================================================================= */}
                {subTab === 'settings' && (
                    <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-6 flex flex-col gap-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-50">
                                    Requirement Folder Configuration
                                </h2>
                                <p className="text-xs text-zinc-500 font-medium">
                                    Configure general info, submission scope, faculty eligibility, file policies, approval workflow, and ISO document control.
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    onClick={() => setIsEditFolderOpen(true)}
                                    className="bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                                >
                                    <Edit className="w-3.5 h-3.5" />
                                    Edit Configuration
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={handleDeleteRequirement}
                                    className="border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete Folder
                                </Button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            {/* Card 1: General Info & Academic Context */}
                            <div className="flex flex-col gap-3.5 p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-850">
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-2">
                                    <FileText className="w-4 h-4 text-[#0B3A67]" />
                                    General Information &amp; Academic Context
                                </h3>
                                <div className="flex flex-col gap-2 text-xs">
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Document Code / Category</span>
                                        <span className="font-bold text-slate-800">{requirement.document_type} · {requirement.category}</span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Academic Term &amp; Period</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.academic_year} · {requirement.semester}
                                            {requirement.exam_period ? ` (${requirement.exam_period})` : ''}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Classification</span>
                                        <span className={cn(
                                            'rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase',
                                            requirement.classification === 'optional'
                                                ? 'bg-blue-50 text-blue-700'
                                                : 'bg-[#7B1113]/10 text-[#7B1113]'
                                        )}>
                                            {requirement.classification === 'optional' ? 'Optional' : 'Mandatory'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Deadline &amp; Grace Period</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.due_date} ({Math.trunc(Number(requirement.grace_period_days ?? 0))} {Math.trunc(Number(requirement.grace_period_days ?? 0)) === 1 ? 'day' : 'days'} grace)
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1">
                                        <span className="text-slate-500">Folder Status</span>
                                        <span className="font-bold text-emerald-600">{requirement.status}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Card 2: Submission Scope & Applicability */}
                            <div className="flex flex-col gap-3.5 p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-850">
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-2">
                                    <Layers className="w-4 h-4 text-[#7B1113]" />
                                    Submission Scope &amp; Applicability
                                </h3>
                                <div className="flex flex-col gap-2 text-xs">
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Submission Scope Level</span>
                                        <span className="rounded-full bg-[#0B3A67]/10 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B3A67]">
                                            {requirement.scope_label || 'Per Faculty'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Applicable Programs</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.applicable_programs && requirement.applicable_programs.length > 0
                                                ? programs
                                                      .filter((p) => requirement.applicable_programs?.includes(p.id))
                                                      .map((p) => p.code)
                                                      .join(', ') || `${requirement.applicable_programs.length} selected`
                                                : 'All College Programs'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Employment Classifications</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.employment_classifications && requirement.employment_classifications.length > 0
                                                ? requirement.employment_classifications.join(', ')
                                                : 'All Active Faculty'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Exclude Study Leave</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.exclude_study_leave === false ? 'No (Included)' : 'Yes (Excluded)'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1">
                                        <span className="text-slate-500">Auto Faculty Loading Sync</span>
                                        <span className="font-bold text-emerald-600">
                                            {requirement.loading_sync_enabled === false ? 'Disabled' : 'Enabled'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Card 3: Submission & File Rules */}
                            <div className="flex flex-col gap-3.5 p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-850">
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-2">
                                    <SlidersHorizontal className="w-4 h-4 text-amber-500" />
                                    Submission &amp; File Rules
                                </h3>
                                <div className="flex flex-col gap-2 text-xs">
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Accepted File Formats</span>
                                        <span className="font-bold uppercase text-slate-800">{requirement.required_file_types || 'pdf,docx'}</span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Maximum File Size</span>
                                        <span className="font-bold text-slate-800">{requirement.max_file_size_mb ?? 25} MB</span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Naming Convention</span>
                                        <span className="font-mono font-bold text-[11px] text-[#0B3A67]">
                                            {requirement.naming_convention || 'Not enforced'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Late / Revisions / Bulk Upload</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.allow_late_submissions === false ? 'No Late' : 'Late OK'} ·{' '}
                                            {requirement.allow_revisions === false ? 'No Revisions' : 'Revisions OK'} ·{' '}
                                            {requirement.allow_bulk_submissions === false ? 'Single Only' : 'Bulk OK'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1">
                                        <span className="text-slate-500">Document Template</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.template_file_name || 'None attached'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Card 4: Reviewer, Approval & ISO Policies */}
                            <div className="flex flex-col gap-3.5 p-5 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-850">
                                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 flex items-center gap-2">
                                    <UserCheck className="w-4 h-4 text-emerald-600" />
                                    Reviewer, Approval &amp; ISO Control
                                </h3>
                                <div className="flex flex-col gap-2 text-xs">
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Assigned Reviewers / Checkers</span>
                                        <span className="font-bold text-slate-800 text-right">
                                            {requirement.assigned_reviewer_names && requirement.assigned_reviewer_names.length > 0
                                                ? requirement.assigned_reviewer_names.join(', ')
                                                : requirement.reviewer_name}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Primary Reviewer / Approver</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.reviewer_name} / {requirement.approver_name || requirement.reviewer_name}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">Approval Workflow</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.requires_approval === false
                                                ? 'No Approval Required'
                                                : requirement.approval_workflow === 'sequential_ph_then_dean'
                                                ? 'Sequential (Program Head → Dean)'
                                                : requirement.approval_workflow === 'single_dean'
                                                ? 'Single-Level (College Dean)'
                                                : requirement.approval_workflow === 'custom'
                                                ? 'Custom Reviewer & Approver'
                                                : 'Single-Level (Program Head)'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1 border-b border-slate-200/60">
                                        <span className="text-slate-500">ISO Document Control</span>
                                        <span className="font-bold text-slate-800">
                                            {requirement.qms_document_code
                                                ? `${requirement.qms_document_code} (${requirement.qms_revision_number || 'Rev 00'})`
                                                : 'Not linked'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between py-1">
                                        <span className="text-slate-500">Automated Reminders</span>
                                        <span className="font-bold text-emerald-600">
                                            {requirement.automated_reminders === false
                                                ? 'Disabled'
                                                : `Active (${requirement.notify_days_before_due ?? 3} days before due)`}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* SUB-TAB 4: ACTIVITY LOG AUDIT TRAIL */}
                {/* ========================================================================= */}
                {subTab === 'activity' && (
                    <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-6 flex flex-col gap-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-black text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                                    <History className="w-5 h-5 text-amber-500" />
                                    Compliance Audit Trail & Activity Log
                                </h2>
                                <p className="text-xs text-zinc-500 font-medium">
                                    Chronological, immutable audit timeline recording submissions, revisions, reviews, and deadline adjustments.
                                </p>
                            </div>

                            <div className="flex items-center gap-2">
                                <div className="relative w-60">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                    <input
                                        type="text"
                                        placeholder="Search audit trail..."
                                        value={activitySearch}
                                        onChange={(e) => setActivitySearch(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none"
                                    />
                                </div>

                                <select
                                    value={activityActionFilter}
                                    onChange={(e) => setActivityActionFilter(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none"
                                >
                                    <option value="all">All Events</option>
                                    <option value="submitted">Submissions</option>
                                    <option value="verified">Approvals</option>
                                    <option value="returned_for_revision">Returns</option>
                                    <option value="reminder_sent">Reminders</option>
                                </select>
                            </div>
                        </div>

                        {/* Audit Log Timeline */}
                        <div className="flex flex-col gap-4 pl-4 border-l-2 border-zinc-200 dark:border-zinc-800">
                            {activityLogs
                                .filter((item) => {
                                    const matchQ =
                                        !activitySearch.trim() ||
                                        item.actor_name.toLowerCase().includes(activitySearch.toLowerCase()) ||
                                        item.description.toLowerCase().includes(activitySearch.toLowerCase()) ||
                                        item.title.toLowerCase().includes(activitySearch.toLowerCase());
                                    const matchAct =
                                        activityActionFilter === 'all' || item.action === activityActionFilter;
                                    return matchQ && matchAct;
                                })
                                .map((log) => (
                                    <div key={log.id} className="relative flex items-start gap-4">
                                        <div
                                            className={cn(
                                                'w-3.5 h-3.5 rounded-full -ml-[23px] mt-1 shrink-0 ring-4 ring-white dark:ring-zinc-900',
                                                log.action === 'verified'
                                                    ? 'bg-emerald-500'
                                                    : log.action === 'returned_for_revision'
                                                    ? 'bg-amber-500'
                                                    : log.action === 'submitted'
                                                    ? 'bg-blue-500'
                                                    : 'bg-zinc-400'
                                            )}
                                        />
                                        <div className="bg-zinc-50 dark:bg-zinc-850 p-3.5 rounded-2xl border border-zinc-200/70 dark:border-zinc-800 flex-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-bold text-xs text-zinc-900 dark:text-zinc-100">
                                                    {log.title}
                                                </span>
                                                <span className="text-[11px] text-zinc-400">{log.created_at}</span>
                                            </div>
                                            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                                                {log.description}
                                            </p>
                                            <div className="flex items-center gap-2 mt-2 text-[10px] text-zinc-400 font-semibold">
                                                <span>By {log.actor_name}</span>
                                                <span>•</span>
                                                <span className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300">
                                                    {log.actor_role}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* SUBMISSION REVIEW & AUDIT TRAIL SLIDE-OVER SHEET (DRAWER FROM RIGHT) */}
                {/* ========================================================================= */}
                <Sheet open={!!activeSubmission} onOpenChange={(open) => !open && setActiveSubmission(null)}>
                    <SheetContent
                        side="right"
                        className="w-full sm:max-w-3xl lg:max-w-4xl p-0 flex flex-col bg-[#fafafa] dark:bg-zinc-900 border-l border-zinc-200/80 dark:border-zinc-800 shadow-2xl z-50 overflow-hidden sm:rounded-l-[28px]"
                    >
                        {activeSubmission && (
                            <div className="flex flex-col h-full bg-[#fbfbfb] dark:bg-zinc-900">
                                {/* Sheet Header with Faculty Profile Photo / Avatar */}
                                <div className="px-7 pt-6 pb-5 bg-white dark:bg-zinc-900 border-b border-zinc-200/70 dark:border-zinc-800">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-3.5">
                                            {activeSubmission.avatar_url ? (
                                                <img
                                                    src={activeSubmission.avatar_url}
                                                    alt={activeSubmission.faculty_name}
                                                    className="w-12 h-12 rounded-full object-cover ring-2 ring-[#0B3A67]/25 shadow-xs"
                                                />
                                            ) : (
                                                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                                                    {activeSubmission.faculty_name
                                                        .split(' ')
                                                        .filter(Boolean)
                                                        .map((n) => n[0])
                                                        .slice(0, 2)
                                                        .join('')
                                                        .toUpperCase()}
                                                </div>
                                            )}

                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <SheetTitle className="text-xl font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">
                                                        {activeSubmission.faculty_name}
                                                    </SheetTitle>
                                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide bg-gradient-to-r from-[#0B3A67]/12 to-[#7B1113]/15 text-[#0B3A67] dark:text-blue-300 border border-[#0B3A67]/15">
                                                        FACULTY
                                                    </span>
                                                </div>
                                                <SheetDescription className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                                                    {activeSubmission.program_code} • {activeSubmission.faculty_email}
                                                </SheetDescription>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Sheet Scrollable Body */}
                                <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
                                    {/* Top 4 KPI Cards Matching Reference Screenshot */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                                        {/* Card 1: Status */}
                                        <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                                                <FileText className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">Status</span>
                                                <span className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate block">
                                                    {activeSubmission.status}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Card 2: Submission Date */}
                                        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                                <Calendar className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">Submission Date</span>
                                                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate block">
                                                    {activeSubmission.submitted_at !== '—' ? activeSubmission.submitted_at.split(' ')[0] + ' ' + activeSubmission.submitted_at.split(' ')[1] + ' ' + activeSubmission.submitted_at.split(' ')[2] : '—'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Card 3: Timeliness */}
                                        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                                <Clock className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">Timeliness</span>
                                                <div className="flex items-center gap-1.5">
                                                    <span className={cn(
                                                        'w-1.5 h-1.5 rounded-full shrink-0',
                                                        activeSubmission.days_early_late.includes('late') || activeSubmission.days_overdue !== '—' ? 'bg-amber-500' : 'bg-emerald-500'
                                                    )} />
                                                    <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
                                                        {activeSubmission.days_early_late.includes('early') ? 'On deadline' : (activeSubmission.days_early_late !== '—' ? activeSubmission.days_early_late : (activeSubmission.days_overdue !== '—' ? `${activeSubmission.days_overdue} overdue` : 'On deadline'))}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 4: Reviewer */}
                                        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs flex items-center gap-3">
                                            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                                                <Users className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">Reviewer</span>
                                                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate block">
                                                    {activeSubmission.reviewer_name || 'Renzel Villegas'}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Main 3-Column Content Layout */}
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                                        {/* Left Column: Submission Info (4 cols) */}
                                        <div className="lg:col-span-4 p-5 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs space-y-4">
                                            <div className="flex items-center gap-2">
                                                <FileText className="w-4 h-4 text-amber-600" />
                                                <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                                                    Submission Info
                                                </h4>
                                            </div>

                                            <div className="space-y-3.5 text-xs">
                                                <div className="flex justify-between items-center py-1">
                                                    <span className="text-zinc-500 font-medium">Status</span>
                                                    <span className="px-2.5 py-0.5 rounded-full font-bold text-[10px] bg-amber-100/80 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                                        {activeSubmission.status}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between items-center py-1">
                                                    <span className="text-zinc-500 font-medium">Submitted At</span>
                                                    <div className="text-right">
                                                        <span className="font-bold text-zinc-800 dark:text-zinc-200 block">
                                                            {activeSubmission.submitted_at !== '—' ? activeSubmission.submitted_at.split(' ').slice(0, 3).join(' ') : '—'}
                                                        </span>
                                                        {activeSubmission.submitted_at !== '—' && (
                                                            <span className="text-[10px] text-zinc-400 block">
                                                                {activeSubmission.submitted_at.split(' ').slice(3).join(' ')}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex justify-between items-center py-1">
                                                    <span className="text-zinc-500 font-medium">Official Due Date</span>
                                                    <span className="font-bold text-zinc-800 dark:text-zinc-200">
                                                        {activeSubmission.due_date}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between items-center py-1">
                                                    <span className="text-zinc-500 font-medium">Days Early/Late</span>
                                                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                                        {activeSubmission.days_early_late.includes('early') ? 'On deadline' : activeSubmission.days_early_late}
                                                    </span>
                                                </div>

                                                <div className="flex justify-between items-center py-1">
                                                    <span className="text-zinc-500 font-medium">Days Overdue</span>
                                                    <span className="font-bold text-zinc-800 dark:text-zinc-200">
                                                        {activeSubmission.days_overdue}
                                                    </span>
                                                </div>

                                                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-zinc-500 font-medium block mb-1">Faculty Remarks</span>
                                                    <p className="text-zinc-700 dark:text-zinc-300 italic font-medium">
                                                        "{activeSubmission.faculty_remarks || 'Initial submission.'}"
                                                    </p>
                                                </div>

                                                <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                                                    <span className="text-zinc-500 font-medium">Delivery Mode</span>
                                                    <span className="inline-flex items-center gap-1.5 font-bold text-zinc-800 dark:text-zinc-200">
                                                        <FileUp className="w-3.5 h-3.5 text-zinc-400" />
                                                        {activeSubmission.delivery_mode || 'Electronic'}
                                                    </span>
                                                </div>

                                                {activeSubmission.course_code && (
                                                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1">
                                                        <span className="text-zinc-500 font-medium block">Course / Section(s)</span>
                                                        <p className="font-black text-[#0B3A67] dark:text-blue-300">
                                                            {activeSubmission.course_code} — {activeSubmission.course_title}
                                                        </p>
                                                        {activeSubmission.assigned_sections && activeSubmission.assigned_sections.length > 0 && (
                                                            <p className="text-[11px] text-zinc-500">
                                                                Sections: {activeSubmission.assigned_sections.join(', ')}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}

                                                {activeSubmission.iso_document_code && (
                                                    <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                                                        <span className="text-zinc-500 font-medium">ISO Control</span>
                                                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                                                            {activeSubmission.iso_document_code} {activeSubmission.iso_revision_number || ''}
                                                        </span>
                                                    </div>
                                                )}

                                                {activeSubmission.versions && activeSubmission.versions.length > 0 && (
                                                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                                                        <span className="text-zinc-500 font-bold block">
                                                            Version History ({activeSubmission.versions.length})
                                                        </span>
                                                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                                            {activeSubmission.versions.map((ver) => (
                                                                <div
                                                                    key={ver.id}
                                                                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <span className="font-bold text-[11px] text-[#0B3A67] block truncate">
                                                                            v{ver.version_number} · {ver.file_name}
                                                                        </span>
                                                                        <span className="text-[10px] text-zinc-400 block">
                                                                            {ver.submitted_at}{ver.file_size ? ` · ${ver.file_size}` : ''}
                                                                        </span>
                                                                    </div>
                                                                    {ver.file_url && (
                                                                        <a
                                                                            href={ver.file_url}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="text-[10px] font-bold text-[#7B1113] hover:underline shrink-0"
                                                                        >
                                                                            View
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Center Column: Review & Audit Trail (5 cols) */}
                                        <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs space-y-4">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <History className="w-4 h-4 text-blue-600" />
                                                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                                                        Review & Audit Trail
                                                    </h4>
                                                </div>
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                                                    {(activeSubmission.audit_logs?.length || 4)} entries
                                                </span>
                                            </div>

                                            {/* Vertical Timeline */}
                                            <div className="relative pl-6 space-y-5 before:absolute before:left-2 before:top-2.5 before:bottom-2.5 before:w-0.5 before:bg-zinc-200 dark:before:bg-zinc-800">
                                                {(activeSubmission.audit_logs && activeSubmission.audit_logs.length > 0
                                                    ? activeSubmission.audit_logs
                                                    : [
                                                          {
                                                              id: 1,
                                                              actor_name: activeSubmission.faculty_name,
                                                              actor_role: 'Faculty',
                                                              action: 'submitted',
                                                              title: 'Submission Created',
                                                              description: 'Initial submission.',
                                                              created_at: activeSubmission.submitted_at !== '—' ? activeSubmission.submitted_at : 'Aug 28, 2026 09:12 AM',
                                                          },
                                                          {
                                                              id: 2,
                                                              actor_name: 'System Admin',
                                                              actor_role: 'Legacy CIDS Super Admin',
                                                              action: 'returned_for_revision',
                                                              title: 'Returned for Revision',
                                                              description: activeSubmission.remarks !== '—' ? activeSubmission.remarks : 'Please revise TQ details.',
                                                              created_at: 'Oct 27, 2026 07:31 AM',
                                                          },
                                                          {
                                                              id: 3,
                                                              actor_name: activeSubmission.faculty_name,
                                                              actor_role: 'Faculty',
                                                              action: 'resubmitted',
                                                              title: 'Resubmitted',
                                                              description: 'Updated documents as requested.',
                                                              created_at: 'Aug 29, 2026 10:15 AM',
                                                          },
                                                          {
                                                              id: 4,
                                                              actor_name: 'Renzel Villegas',
                                                              actor_role: 'Reviewer',
                                                              action: 'verified',
                                                              title: 'Verified & Approved',
                                                              description: 'Documents verified. Compliance completed.',
                                                              created_at: 'Aug 30, 2026 03:22 PM',
                                                          },
                                                      ]
                                                ).map((audit) => {
                                                    let dotBg = 'bg-blue-500';
                                                    if (audit.action === 'verified') dotBg = 'bg-emerald-500';
                                                    else if (audit.action === 'returned_for_revision' || audit.action === 'returned') dotBg = 'bg-amber-500';
                                                    else if (audit.action === 'submitted') dotBg = 'bg-zinc-400';

                                                    return (
                                                        <div key={audit.id} className="relative text-xs">
                                                            {/* Timeline Dot */}
                                                            <div className={cn(
                                                                'absolute -left-[20px] top-1.5 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-850 shadow-xs',
                                                                dotBg
                                                            )} />

                                                            <div className="flex items-center justify-between gap-2">
                                                                <h5 className="font-bold text-zinc-900 dark:text-zinc-100">
                                                                    {audit.title}
                                                                </h5>
                                                                <span className="text-[10px] text-zinc-400 whitespace-nowrap">
                                                                    {audit.created_at}
                                                                </span>
                                                            </div>

                                                            <p className="text-[11px] text-zinc-500 mt-0.5">
                                                                by {audit.actor_name} ({audit.actor_role})
                                                            </p>

                                                            {audit.description && (
                                                                <div className="mt-1.5 p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-600 dark:text-zinc-300 italic">
                                                                    "{audit.description}"
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Right Column: Files, Reviewer Info, Latest Remarks, Quick Facts (3 cols) */}
                                        <div className="lg:col-span-3 space-y-4">
                                            {/* Files Card */}
                                            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-1.5">
                                                        <Paperclip className="w-3.5 h-3.5 text-zinc-500" />
                                                        <h5 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                                            Files ({activeSubmission.files?.length || 1})
                                                        </h5>
                                                    </div>
                                                    <button
                                                        onClick={() => alert('Downloading all files...')}
                                                        className="text-[10px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1"
                                                    >
                                                        <Download className="w-3 h-3" /> All
                                                    </button>
                                                </div>

                                                <div className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                                                            <FileText className="w-3.5 h-3.5" />
                                                        </div>
                                                        <div className="min-w-0 text-xs">
                                                            <p className="font-bold text-zinc-800 dark:text-zinc-200 truncate text-[11px]">
                                                                {`TOS_TQ_${activeSubmission.faculty_name.split(' ').pop()}_v1.pdf`}
                                                            </p>
                                                            <p className="text-[10px] text-zinc-400">2.4 MB • Aug 30, 2026</p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        onClick={() => alert('Downloading file...')}
                                                        className="p-1 hover:bg-zinc-200/60 rounded-md transition-colors text-zinc-400 hover:text-zinc-700"
                                                    >
                                                        <Download className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Reviewer Info Card */}
                                            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs space-y-2.5">
                                                <div className="flex items-center gap-1.5">
                                                    <Users className="w-3.5 h-3.5 text-zinc-500" />
                                                    <h5 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                                        Reviewer Info
                                                    </h5>
                                                </div>
                                                <div className="flex items-center gap-2.5">
                                                    <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center shrink-0">
                                                        RV
                                                    </div>
                                                    <div className="min-w-0 text-xs">
                                                        <p className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                                            {activeSubmission.reviewer_name || 'Renzel Villegas'}
                                                        </p>
                                                        <p className="text-[10px] text-zinc-400">Reviewer</p>
                                                        <p className="text-[10px] text-zinc-400 truncate">
                                                            {activeSubmission.reviewer_email || 'renzel.villegas@dssc.edu.ph'}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Latest Remarks Card */}
                                            <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 text-xs space-y-1.5">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-1.5">
                                                        <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                                                        <span className="font-bold text-amber-900 dark:text-amber-300">Latest Remarks</span>
                                                    </div>
                                                    <span className="text-[10px] text-zinc-400">Aug 29, 2026</span>
                                                </div>
                                                <p className="text-zinc-700 dark:text-zinc-300 italic text-[11px] leading-relaxed">
                                                    "{activeSubmission.remarks !== '—' ? activeSubmission.remarks : 'Updated documents as requested.'}"
                                                </p>
                                                <p className="text-[10px] text-zinc-400 font-medium">
                                                    — {activeSubmission.faculty_name} (Faculty)
                                                </p>
                                            </div>

                                            {/* Quick Facts Card */}
                                            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-850 border border-zinc-200/70 dark:border-zinc-800 shadow-2xs space-y-2 text-xs">
                                                <div className="flex items-center gap-1.5 mb-2">
                                                    <AlertCircle className="w-3.5 h-3.5 text-zinc-500" />
                                                    <h5 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                                        Quick Facts
                                                    </h5>
                                                </div>
                                                <div className="flex justify-between text-[11px]">
                                                    <span className="text-zinc-400">Submission Type</span>
                                                    <span className="font-bold text-zinc-700 dark:text-zinc-300">Requirement</span>
                                                </div>
                                                <div className="flex justify-between text-[11px]">
                                                    <span className="text-zinc-400">Academic Period</span>
                                                    <span className="font-bold text-zinc-700 dark:text-zinc-300 text-right">
                                                        {requirement.semester}, {requirement.academic_year}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between text-[11px]">
                                                    <span className="text-zinc-400">Last Updated</span>
                                                    <span className="font-bold text-zinc-700 dark:text-zinc-300">
                                                        {activeSubmission.submitted_at !== '—' ? activeSubmission.submitted_at.split(' ').slice(0, 3).join(' ') : 'Aug 30, 2026'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Drawer Footer Actions for Reviewer matching reference image */}
                                <div className="px-7 py-4 border-t border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openIndividualExtendModal(activeSubmission)}
                                            className="h-9 px-4 text-xs font-bold rounded-xl border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                                        >
                                            <Calendar className="w-3.5 h-3.5 mr-1.5 text-zinc-500" />
                                            Extend Deadline
                                        </Button>

                                        {(activeSubmission.submitted_at !== '—' || activeSubmission.files_count > 0 || activeSubmission.submission_state === 'submitted' || activeSubmission.status === 'submitted') && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => handleRemoveSubmission(activeSubmission)}
                                                className="h-9 px-4 text-xs font-bold rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50"
                                            >
                                                <Trash2 className="w-3.5 h-3.5 mr-1.5 text-rose-500" />
                                                Remove Submission
                                            </Button>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-3">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => openReturnModal(activeSubmission)}
                                            className="h-9 px-5 border-amber-300 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-xs font-bold rounded-xl"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
                                            Return for Revision
                                        </Button>
                                        <Button
                                            size="sm"
                                            onClick={() => handleVerify(activeSubmission)}
                                            className="h-9 px-5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs"
                                        >
                                            <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                                            Verify & Approve
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </SheetContent>
                </Sheet>

                {/* ========================================================================= */}
                {/* VERIFY & APPROVE SUBMISSION MODAL */}
                {/* ========================================================================= */}
                <Dialog open={verifyModalOpen} onOpenChange={setVerifyModalOpen}>
                    <DialogContent className="max-w-lg bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                Verify & Approve Submission
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Confirm the submission timestamp and how <strong className="text-zinc-800 dark:text-zinc-200">{targetSubmissionForVerify?.faculty_name}</strong> submitted this requirement.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={submitVerifyApproval} className="flex flex-col gap-4 mt-2">
                            {/* Editable Submitted At */}
                            <div className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Submitted At (Date & Time) *
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setVerifySubmittedAt(getLocalDatetimeInputValue())}
                                        className="text-[11px] font-bold text-[#0B3A67] hover:underline"
                                    >
                                        Set to Now
                                    </button>
                                </div>
                                <input
                                    type="datetime-local"
                                    required
                                    value={verifySubmittedAt}
                                    onChange={(e) => setVerifySubmittedAt(e.target.value)}
                                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                />
                                <p className="text-[10px] text-zinc-400">
                                    Timeliness (On Time vs. Late) and whole-day counts will be automatically calculated against the deadline ({requirement.due_date}).
                                </p>
                            </div>

                            {/* Submission Mode: Physical / Electronic / Both */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Submission Mode *
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {(
                                        [
                                            { value: 'Electronic', label: 'Electronic', desc: 'Digital / Portal / Email' },
                                            { value: 'Physical', label: 'Physical', desc: 'Hard Copy / Printed' },
                                            { value: 'Physical & Electronic', label: 'Both', desc: 'Physical & Electronic' },
                                        ] as const
                                    ).map((opt) => {
                                        const selected = verifyDeliveryMode === opt.value;
                                        return (
                                            <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() => setVerifyDeliveryMode(opt.value)}
                                                className={cn(
                                                    'flex flex-col items-start rounded-xl border p-2.5 text-left transition-all',
                                                    selected
                                                        ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/40 ring-1 ring-emerald-600'
                                                        : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/50 hover:border-zinc-300'
                                                )}
                                            >
                                                <div className="flex w-full items-center justify-between">
                                                    <span
                                                        className={cn(
                                                            'text-xs font-bold',
                                                            selected ? 'text-emerald-800 dark:text-emerald-300' : 'text-zinc-800 dark:text-zinc-200'
                                                        )}
                                                    >
                                                        {opt.label}
                                                    </span>
                                                    {selected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                                                </div>
                                                <span className="mt-0.5 text-[10px] text-zinc-500">{opt.desc}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Reviewer Remarks */}
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Reviewer Remarks
                                </label>
                                <textarea
                                    rows={2}
                                    placeholder="e.g. Verified signed hard copy received at the Dean's office..."
                                    value={verifyRemarks}
                                    onChange={(e) => setVerifyRemarks(e.target.value)}
                                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 text-xs font-medium text-zinc-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                />
                            </div>

                            <DialogFooter className="gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setVerifyModalOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isVerifying}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold px-5"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                                    {isVerifying ? 'Approving...' : 'Confirm & Approve'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* ========================================================================= */}
                {/* RETURN FOR REVISION MODAL */}
                {/* ========================================================================= */}
                <Dialog open={returnModalOpen} onOpenChange={setReturnModalOpen}>
                    <DialogContent className="max-w-lg bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-amber-700 flex items-center gap-2">
                                <RotateCcw className="w-5 h-5 text-amber-600" />
                                Return Submission for Revision
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Send this document back to {targetSubmissionForReturn?.faculty_name}. The original uploaded file and submission timestamps will be preserved in the audit log.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={submitReturnForRevision} className="flex flex-col gap-4 mt-2">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Reason for Return / Reviewer Remarks *
                                </label>
                                <textarea
                                    rows={3}
                                    placeholder="e.g. Please update Table of Specifications format and re-align page 3 test questions..."
                                    value={returnRemarks}
                                    onChange={(e) => setReturnRemarks(e.target.value)}
                                    required
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Specific Requested Corrections (Optional)
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Items 15-20 need cognitive domain classification"
                                    value={requestedCorrections}
                                    onChange={(e) => setRequestedCorrections(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Revised Deadline for Resubmission
                                </label>
                                <input
                                    type="datetime-local"
                                    value={revisedDeadline}
                                    onChange={(e) => setRevisedDeadline(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                                <input
                                    type="checkbox"
                                    id="notifyFaculty"
                                    checked={notifyFaculty}
                                    onChange={(e) => setNotifyFaculty(e.target.checked)}
                                    className="rounded border-zinc-300 text-amber-500"
                                />
                                <label htmlFor="notifyFaculty" className="text-xs font-semibold text-zinc-600">
                                    Send immediate email and portal notification to faculty
                                </label>
                            </div>

                            <DialogFooter className="mt-4 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setReturnModalOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs px-5"
                                >
                                    Confirm Return
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* ========================================================================= */}
                {/* ADD REVIEW REMARKS MODAL */}
                {/* ========================================================================= */}
                <Dialog open={remarkModalOpen} onOpenChange={setRemarkModalOpen}>
                    <DialogContent className="max-w-md bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-zinc-900">
                                Add Review Remarks
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Add notes for {targetSubmissionForRemark?.faculty_name} without altering approval state.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={submitRemark} className="flex flex-col gap-4 mt-2">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700">Remarks *</label>
                                <textarea
                                    rows={3}
                                    value={newRemarkText}
                                    onChange={(e) => setNewRemarkText(e.target.value)}
                                    required
                                    className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <DialogFooter className="mt-3 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setRemarkModalOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    className="bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold rounded-xl text-xs px-5"
                                >
                                    Save Remarks
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* ========================================================================= */}
                {/* INDIVIDUAL EXTEND DEADLINE MODAL */}
                {/* ========================================================================= */}
                <Dialog open={individualExtendOpen} onOpenChange={setIndividualExtendOpen}>
                    <DialogContent className="max-w-md bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-zinc-900">
                                Extend Deadline for {targetSubmissionForExtend?.faculty_name}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Grant an authorized deadline extension specifically for this faculty member.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={submitIndividualExtend} className="flex flex-col gap-4 mt-2">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700">New Due Date & Time *</label>
                                <input
                                    type="datetime-local"
                                    value={individualDueDate}
                                    onChange={(e) => setIndividualDueDate(e.target.value)}
                                    required
                                    className="bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700">Extension Reason</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Official university duty endorsement"
                                    value={individualExtendReason}
                                    onChange={(e) => setIndividualExtendReason(e.target.value)}
                                    className="bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <DialogFooter className="mt-3 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setIndividualExtendOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    className="bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold rounded-xl text-xs px-5"
                                >
                                    Apply Extension
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Overall Folder Extend Modal */}
                <Dialog open={isExtendFolderOpen} onOpenChange={setIsExtendFolderOpen}>
                    <DialogContent className="max-w-md bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-zinc-900">
                                Extend Folder Deadline
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Updates the official submission deadline across all assigned faculty.
                            </DialogDescription>
                        </DialogHeader>

                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                router.post(
                                    `/compliance/requirements/${requirement.id}/extend-deadline`,
                                    { new_due_date: newFolderDueDate },
                                    { onSuccess: () => setIsExtendFolderOpen(false) }
                                );
                            }}
                            className="flex flex-col gap-4 mt-2"
                        >
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-bold text-zinc-700">New Due Date & Time *</label>
                                <input
                                    type="datetime-local"
                                    value={newFolderDueDate}
                                    onChange={(e) => setNewFolderDueDate(e.target.value)}
                                    required
                                    className="bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <DialogFooter className="mt-4 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setIsExtendFolderOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    className="bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold rounded-xl text-xs px-5"
                                >
                                    Save
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Reminder Broadcast Modal */}
                <Dialog open={isReminderBroadcastOpen} onOpenChange={setIsReminderBroadcastOpen}>
                    <DialogContent className="max-w-md bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-black text-zinc-900">
                                Broadcast Compliance Reminder
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Notify all {kpis.pending + kpis.overdue} pending or overdue faculty submitters.
                            </DialogDescription>
                        </DialogHeader>

                        <DialogFooter className="mt-4 gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setIsReminderBroadcastOpen(false)}
                                className="rounded-xl text-xs font-bold"
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={() => {
                                    router.post(
                                        `/compliance/requirements/${requirement.id}/remind`,
                                        {},
                                        { onSuccess: () => setIsReminderBroadcastOpen(false) }
                                    );
                                }}
                                className="bg-[#F59E0B] hover:bg-[#D97706] text-white font-bold rounded-xl text-xs px-5"
                            >
                                Broadcast
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Edit Requirement Folder Configuration Wizard (Full 4-Step Configuration) */}
                <CreateRequirementWizardModal
                    open={isEditFolderOpen}
                    onOpenChange={setIsEditFolderOpen}
                    programs={programs}
                    faculties={faculties}
                    academicPeriods={academicPeriods}
                    qmsDocuments={qmsDocuments}
                    reviewers={reviewers}
                    initialRequirement={requirement}
                />

                {/* Delete Requirement Confirmation Modal */}
                <DeleteConfirmDialog
                    open={isDeleteDialogOpen}
                    onOpenChange={setIsDeleteDialogOpen}
                    title="Delete Requirement Folder"
                    description="Are you sure you want to permanently delete this requirement folder? All associated faculty submissions, audit trails, and uploaded evidence files will be permanently deleted. This action cannot be undone."
                    itemName={requirement.title}
                    confirmLabel="Delete Requirement"
                    onConfirm={confirmDeleteRequirement}
                    isDeleting={isDeleting}
                />

                {/* Bulk Verify & Approve Modal */}
                <Dialog open={bulkVerifyModalOpen} onOpenChange={setBulkVerifyModalOpen}>
                    <DialogContent className="sm:max-w-md font-['Poppins']">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-5 w-5" />
                                Verify &amp; Approve ({selectedIds.length}) Submissions
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                Set the date &amp; time of submission, delivery mode, and approval remarks to apply to all{' '}
                                <strong>{selectedIds.length}</strong> selected submission{selectedIds.length === 1 ? '' : 's'}.
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={submitBulkVerifyApproval} className="space-y-4 pt-2">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Date &amp; Time of Submission</Label>
                                <Input
                                    type="datetime-local"
                                    value={bulkVerifySubmittedAt}
                                    onChange={(e) => setBulkVerifySubmittedAt(e.target.value)}
                                    className="text-xs"
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Delivery Mode</Label>
                                <select
                                    value={bulkVerifyDeliveryMode}
                                    onChange={(e) => setBulkVerifyDeliveryMode(e.target.value as 'Electronic' | 'Physical' | 'Both')}
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                                >
                                    <option value="Electronic">Electronic</option>
                                    <option value="Physical">Physical</option>
                                    <option value="Both">Both (Electronic &amp; Physical)</option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Approval Comment / Remarks</Label>
                                <textarea
                                    value={bulkVerifyRemarks}
                                    onChange={(e) => setBulkVerifyRemarks(e.target.value)}
                                    placeholder="Approved and verified."
                                    rows={3}
                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                                />
                            </div>
                            <DialogFooter className="pt-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={isBulkVerifying}
                                    onClick={() => setBulkVerifyModalOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isBulkVerifying}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                    {isBulkVerifying ? 'Approving...' : `Confirm & Approve (${selectedIds.length})`}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Formal Printable PDF / DOCX Export Modal */}
                <RequirementExportModal
                    open={isExportModalOpen}
                    onOpenChange={setIsExportModalOpen}
                    requirementId={requirement.id}
                    requirementTitle={requirement.title}
                />
            </div>
        </AppLayout>
    );
}
