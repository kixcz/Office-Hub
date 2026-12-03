import React, { useState, useMemo } from 'react';
import AppLayout from '@/layouts/app-layout';
import { BreadcrumbItem } from '@/types';
import { Head, Link, useForm, router } from '@inertiajs/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog';
import { RequirementExportModal } from '@/components/compliance/requirement-export-modal';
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
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Plus,
    Folder,
    FolderPlus,
    LayoutGrid,
    List,
    Search,
    Clock,
    AlertCircle,
    Calendar,
    Users,
    ChevronDown,
    FileText,
    TrendingUp,
    CheckCircle2,
    BarChart3,
    ArrowUpRight,
    ArrowDownRight,
    ArrowRight,
    SlidersHorizontal,
    Sparkles,
    Download,
    Eye,
    MoreHorizontal,
    MoreVertical,
    Edit,
    Trash2,
    X,
    Filter,
    ShieldAlert,
    ExternalLink,
    Building2,
    CalendarDays,
    ChevronRight,
    BookOpen,
    Layers,
    ShieldCheck,
    FileUp,
    Award,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Dashboard', href: '/dashboard' },
    { title: 'Faculty Operations', href: '/compliance/requirements' },
    { title: 'Compliance', href: '/compliance/requirements' },
];

interface Program {
    id: number;
    code: string;
    name: string;
}

interface FacultyMember {
    id: number;
    first_name: string;
    last_name: string;
    email: string;
    photo_url?: string;
    program?: { code: string; name: string };
}

interface ObligationSummary {
    id: number;
    requirement_id: number;
    requirement_title: string;
    exam_period?: string | null;
    submission_scope: string;
    course_code?: string | null;
    course_title?: string | null;
    assigned_sections: string[];
    workflow_status: string;
    workflow_label: string;
    is_overdue: boolean;
    is_late: boolean;
    is_extended: boolean;
    is_exempted: boolean;
    submitted_at: string;
    due_date: string;
    current_version: number;
    iso_document_code?: string | null;
    remarks: string;
}

interface MatrixCell {
    requirement_id: number;
    requirement_title: string;
    status: string;
    label: string;
    color: 'green' | 'amber' | 'red' | 'gray' | 'muted';
    submission_date?: string | null;
    days_info?: string | null;
    total_obligations?: number;
    submitted_obligations?: number;
    approved_obligations?: number;
}

interface MatrixRow {
    index: number;
    faculty_id: number;
    faculty_name: string;
    faculty_email: string;
    academic_rank?: string;
    employment_status?: string;
    program_code: string;
    program_name?: string;
    avatar_url?: string | null;
    total_obligations?: number;
    submitted_count?: number;
    approved_count?: number;
    pending_review_count?: number;
    missing_count?: number;
    overdue_count?: number;
    completion_rate?: number;
    is_fully_submitted?: boolean;
    is_fully_compliant?: boolean;
    cells: Record<number, MatrixCell>;
    obligations?: ObligationSummary[];
}

interface CourseViewRow {
    course_code: string;
    course_title: string;
    faculty_id: number;
    faculty_name: string;
    faculty_avatar?: string | null;
    program_code: string;
    assigned_sections: string[];
    total_obligations: number;
    submitted_count: number;
    approved_count: number;
    missing_count: number;
    overdue_count: number;
    completion_rate: number;
    obligations: {
        id: number;
        requirement_id: number;
        requirement_title: string;
        exam_period?: string | null;
        workflow_status: string;
        workflow_label: string;
        submitted_at: string;
        due_date: string;
    }[];
}

interface MatrixColumn {
    id: number;
    title: string;
    short_title: string;
    category: string;
    exam_period?: string | null;
    submission_scope?: string;
    scope_label?: string;
    due_date: string;
    raw_due_date?: string;
}

interface FolderCard {
    id: number;
    title: string;
    description?: string;
    category: string;
    document_type: string;
    submission_scope?: string;
    scope_label?: string;
    academic_period_id?: number | null;
    exam_period?: string | null;
    due_date: string;
    due_date_raw?: string;
    status: string;
    health_indicator: 'On Track' | 'Needs Attention' | 'Critical';
    assigned_count: number;
    total_obligations?: number;
    submitted_count?: number;
    approved_count?: number;
    on_time_count: number;
    late_count: number;
    pending_count: number;
    overdue_count: number;
    flagged_count?: number;
    compliance_rate: number;
    approval_rate?: number;
    academic_year?: string;
    semester?: string;
    program_id?: number | null;
    applicable_programs?: number[];
    target_faculty_ids?: number[];
    target_course_ids?: number[];
    college_id?: number | null;
    grace_period_days?: number;
    required_file_types?: string;
    max_file_size_mb?: number;
    required_attachments?: string[];
    requires_approval?: boolean;
    submission_instructions?: string | null;
    template_file_name?: string | null;
    template_url?: string | null;
    qms_document_id?: number | null;
    qms_document_code?: string | null;
    qms_revision_number?: string | null;
    reviewer_id?: number | null;
    approver_id?: number | null;
    naming_convention?: string;
    open_date?: string;
}

interface AcademicPeriodOption {
    id: number;
    name: string;
    academic_year: string;
    semester: string;
    is_current: boolean;
}

interface QmsDocumentOption {
    id: number;
    document_code: string;
    title: string;
    revision_number: string;
}

interface CourseOption {
    id: number;
    code: string;
    title: string;
}

interface ReviewerOption {
    id: number;
    name: string;
    email: string;
}

interface AttentionAlert {
    id: number;
    type: string;
    title: string;
    message: string;
    requirement_id?: number | null;
    level: 'critical' | 'warning' | 'info';
}

interface Props {
    requirements: any[];
    enhancedFolders: FolderCard[];
    courseViewRows?: CourseViewRow[];
    programs: Program[];
    faculties: FacultyMember[];
    academicPeriods?: AcademicPeriodOption[];
    qmsDocuments?: QmsDocumentOption[];
    courses?: CourseOption[];
    reviewers?: ReviewerOption[];
    scopeOptions?: Record<string, string>;
    filters: {
        period: string;
        program: string;
        faculty: string;
        category: string;
        exam_period?: string;
        scope?: string;
        course?: string;
    };
    kpiCards: {
        active_folders: number;
        active_folders_trend: string;
        expected_faculty: number;
        expected_faculty_trend: string;
        total_obligations?: number;
        approved_obligations?: number;
        pending_review?: number;
        approval_rate?: number;
        fully_submitted_faculty?: number;
        fully_compliant_faculty?: number;
        submitted_on_time: number;
        submitted_on_time_trend: string;
        submitted_late: number;
        submitted_late_trend: string;
        pending: number;
        pending_trend: string;
        overdue: number;
        overdue_trend: string;
        overall_rate: number;
        overall_rate_trend: string;
        avg_days_late: number;
        avg_days_late_trend: string;
    };
    matrix: {
        columns: MatrixColumn[];
        rows: MatrixRow[];
    };
    charts: {
        requirement_rates: { id: number; name: string; short_name: string; rate: number }[];
        status_distribution: {
            total: number;
            on_time: { count: number; percentage: number };
            late: { count: number; percentage: number };
            pending: { count: number; percentage: number };
            overdue: { count: number; percentage: number };
            not_required: { count: number; percentage: number };
        };
        late_trend: { month: string; count: number }[];
        program_comparison: { code: string; rate: number }[];
    };
    attentionAlerts: AttentionAlert[];
}

export default function ComplianceManagementIndex({
    enhancedFolders = [],
    courseViewRows = [],
    programs = [],
    faculties = [],
    academicPeriods = [],
    qmsDocuments = [],
    courses = [],
    reviewers = [],
    filters: initialFilters,
    kpiCards,
    matrix,
    charts,
    attentionAlerts = [],
}: Props) {
    // Main Tab Toggle: Overview vs Requirements
    const [mainTab, setMainTab] = useState<'overview' | 'requirements'>('overview');

    // Filter bar state
    const [academicPeriod, setAcademicPeriod] = useState(initialFilters?.period || 'all');
    const [selectedProgram, setSelectedProgram] = useState(initialFilters?.program || 'all');
    const [selectedFaculty, setSelectedFaculty] = useState(initialFilters?.faculty || 'all');
    const [selectedCategory, setSelectedCategory] = useState(initialFilters?.category || 'all');
    const [selectedExamPeriod, setSelectedExamPeriod] = useState(initialFilters?.exam_period || 'all');
    const [selectedScope, setSelectedScope] = useState(initialFilters?.scope || 'all');
    const [selectedCourse, setSelectedCourse] = useState(initialFilters?.course || 'all');

    // Matrix search, interchangeable view toggle (By Faculty / By Course / By Requirement), & expandable rows
    const [matrixSearch, setMatrixSearch] = useState('');
    const [matrixView, setMatrixView] = useState<'faculty' | 'course' | 'requirement'>('faculty');
    const [expandedFacultyIds, setExpandedFacultyIds] = useState<number[]>([]);
    const [expandedCourseKeys, setExpandedCourseKeys] = useState<string[]>([]);

    const toggleExpandFaculty = (facultyId: number) => {
        setExpandedFacultyIds((prev) =>
            prev.includes(facultyId) ? prev.filter((id) => id !== facultyId) : [...prev, facultyId]
        );
    };

    const toggleExpandCourse = (key: string) => {
        setExpandedCourseKeys((prev) =>
            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
    };

    // Requirements Tab: Search, Status filter, Category filter, Grid vs List
    const [folderSearch, setFolderSearch] = useState('');
    const [folderCategory, setFolderCategory] = useState('all');
    const [folderStatus, setFolderStatus] = useState('all');
    const [folderView, setFolderView] = useState<'grid' | 'list'>('grid');

    const defaultPeriod = academicPeriods.find((p) => p.is_current) || academicPeriods[0];

    // Create Folder Modal State
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const { data, setData, post, processing, reset, errors } = useForm<{
        title: string;
        description: string;
        category: string;
        document_type: string;
        academic_period_id: string;
        academic_year: string;
        semester: string;
        exam_period: string;
        submission_scope: string;
        due_date: string;
        open_date: string;
        grace_period_days: number;
        required_file_types: string;
        max_file_size_mb: number;
        allow_multiple_files: boolean;
        requires_approval: boolean;
        submission_instructions: string;
        template_file: File | null;
        qms_document_id: string;
        reviewer_id: string;
        approver_id: string;
        naming_convention: string;
        late_policy: string;
        status: string;
        program_id: string;
        applicable_programs: number[];
        target_faculty_ids: number[];
    }>({
        title: '',
        description: '',
        category: 'Teaching and Learning Requirements',
        document_type: 'TOS/TQ',
        academic_period_id: defaultPeriod ? String(defaultPeriod.id) : '',
        academic_year: defaultPeriod?.academic_year || 'AY 2026–2027',
        semester: defaultPeriod?.semester || '1st Semester',
        exam_period: 'Whole Semester',
        submission_scope: 'per_faculty',
        due_date: '2026-08-30T23:59',
        open_date: '2026-08-01T08:00',
        grace_period_days: 0,
        required_file_types: 'pdf,docx',
        max_file_size_mb: 25,
        allow_multiple_files: false,
        requires_approval: true,
        submission_instructions: '',
        template_file: null,
        qms_document_id: '',
        reviewer_id: '',
        approver_id: '',
        naming_convention: '',
        late_policy: 'allowed_with_flag',
        status: 'Open',
        program_id: 'all',
        applicable_programs: [],
        target_faculty_ids: [],
    });

    // Edit Folder Modal State
    const [editingFolder, setEditingFolder] = useState<FolderCard | null>(null);
    const [deletingFolder, setDeletingFolder] = useState<FolderCard | null>(null);
    const [exportingFolder, setExportingFolder] = useState<FolderCard | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const {
        data: editData,
        setData: setEditData,
        put: putEdit,
        processing: editProcessing,
        reset: resetEdit,
        errors: editErrors,
    } = useForm<{
        title: string;
        description: string;
        category: string;
        document_type: string;
        academic_period_id: string;
        academic_year: string;
        semester: string;
        exam_period: string;
        submission_scope: string;
        due_date: string;
        open_date: string;
        grace_period_days: number;
        required_file_types: string;
        max_file_size_mb: number;
        requires_approval: boolean;
        submission_instructions: string;
        qms_document_id: string;
        reviewer_id: string;
        approver_id: string;
        naming_convention: string;
        status: string;
        program_id: string;
        applicable_programs: number[];
        target_faculty_ids: number[];
    }>({
        title: '',
        description: '',
        category: 'Teaching and Learning Requirements',
        document_type: '',
        academic_period_id: '',
        academic_year: 'AY 2026–2027',
        semester: '1st Semester',
        exam_period: 'Whole Semester',
        submission_scope: 'per_faculty',
        due_date: '',
        open_date: '',
        grace_period_days: 0,
        required_file_types: 'pdf,docx',
        max_file_size_mb: 25,
        requires_approval: true,
        submission_instructions: '',
        qms_document_id: '',
        reviewer_id: '',
        approver_id: '',
        naming_convention: '',
        status: 'Open',
        program_id: 'all',
        applicable_programs: [],
        target_faculty_ids: [],
    });

    const openEditModal = (folder: FolderCard, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        setEditingFolder(folder);
        const initialPrograms = folder.applicable_programs && folder.applicable_programs.length > 0
            ? folder.applicable_programs
            : (folder.program_id ? [folder.program_id] : []);

        setEditData({
            title: folder.title,
            description: folder.description || '',
            category: folder.category || 'Teaching and Learning Requirements',
            document_type: folder.document_type || '',
            academic_period_id: folder.academic_period_id ? String(folder.academic_period_id) : '',
            academic_year: folder.academic_year || 'AY 2026–2027',
            semester: folder.semester || '1st Semester',
            exam_period: folder.exam_period || 'Whole Semester',
            submission_scope: folder.submission_scope || 'per_faculty',
            due_date: folder.due_date_raw ? folder.due_date_raw.substring(0, 16) : '',
            open_date: folder.open_date ? folder.open_date.substring(0, 16) : '',
            grace_period_days: folder.grace_period_days || 0,
            required_file_types: folder.required_file_types || 'pdf,docx',
            max_file_size_mb: folder.max_file_size_mb || 25,
            requires_approval: folder.requires_approval ?? true,
            submission_instructions: folder.submission_instructions || '',
            qms_document_id: folder.qms_document_id ? String(folder.qms_document_id) : '',
            reviewer_id: folder.reviewer_id ? String(folder.reviewer_id) : '',
            approver_id: folder.approver_id ? String(folder.approver_id) : '',
            naming_convention: folder.naming_convention || '',
            status: folder.status || 'Open',
            program_id: folder.program_id ? String(folder.program_id) : 'all',
            applicable_programs: initialPrograms,
            target_faculty_ids: folder.target_faculty_ids || [],
        });
    };

    const handleEditSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingFolder) return;
        putEdit(`/compliance/requirements/${editingFolder.id}`, {
            onSuccess: () => {
                setEditingFolder(null);
                resetEdit();
            },
        });
    };

    const handleDeleteRequirement = (folder: FolderCard, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        setDeletingFolder(folder);
    };

    const confirmDeleteRequirement = () => {
        if (!deletingFolder) return;
        setIsDeleting(true);
        router.delete(`/compliance/requirements/${deletingFolder.id}`, {
            onFinish: () => {
                setIsDeleting(false);
                setDeletingFolder(null);
            },
        });
    };

    const handleCreateSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post('/compliance/requirements', {
            forceFormData: true,
            onSuccess: () => {
                setIsCreateOpen(false);
                reset();
            },
        });
    };

    // Filter matrix rows based on search
    const filteredMatrixRows = useMemo(() => {
        if (!matrixSearch.trim()) return matrix?.rows || [];
        const q = matrixSearch.toLowerCase();
        return (matrix?.rows || []).filter(
            (row) =>
                row.faculty_name.toLowerCase().includes(q) ||
                row.program_code.toLowerCase().includes(q) ||
                row.faculty_email.toLowerCase().includes(q) ||
                (row.academic_rank || '').toLowerCase().includes(q) ||
                (row.obligations || []).some(
                    (o) =>
                        (o.course_code || '').toLowerCase().includes(q) ||
                        (o.course_title || '').toLowerCase().includes(q)
                )
        );
    }, [matrix?.rows, matrixSearch]);

    const filteredCourseRows = useMemo(() => {
        if (!matrixSearch.trim()) return courseViewRows;
        const q = matrixSearch.toLowerCase();
        return courseViewRows.filter(
            (row) =>
                row.course_code.toLowerCase().includes(q) ||
                row.course_title.toLowerCase().includes(q) ||
                row.faculty_name.toLowerCase().includes(q) ||
                row.program_code.toLowerCase().includes(q)
        );
    }, [courseViewRows, matrixSearch]);

    // Filter folder cards for Requirements tab
    const filteredFolders = useMemo(() => {
        return (enhancedFolders || []).filter((f) => {
            const matchesSearch =
                !folderSearch.trim() ||
                f.title.toLowerCase().includes(folderSearch.toLowerCase()) ||
                (f.description && f.description.toLowerCase().includes(folderSearch.toLowerCase())) ||
                f.category.toLowerCase().includes(folderSearch.toLowerCase());

            const matchesCategory = folderCategory === 'all' || f.category === folderCategory;
            const matchesStatus = folderStatus === 'all' || f.status === folderStatus;

            return matchesSearch && matchesCategory && matchesStatus;
        });
    }, [enhancedFolders, folderSearch, folderCategory, folderStatus]);

    const applyFilters = () => {
        router.get(
            '/compliance/requirements',
            {
                period: academicPeriod,
                program: selectedProgram,
                faculty: selectedFaculty,
                category: selectedCategory,
                exam_period: selectedExamPeriod,
                scope: selectedScope,
                course: selectedCourse,
            },
            { preserveState: true }
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Compliance Management - OfficeHub" />

            <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8 bg-[#F9FAFB] dark:bg-zinc-950 min-h-screen">
                {/* Header Section */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-[#0B3A67] via-[#1D3557] to-[#7B1113] text-white shadow-md relative overflow-hidden">
                    <div className="relative z-10 flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md text-white border border-white/20 flex items-center justify-center shadow-sm">
                            <Folder className="w-6 h-6 fill-white/80 text-white" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[10px] uppercase tracking-widest font-black px-2 py-0.5 rounded-md bg-white/15 text-white border border-white/20">
                                    Quality & Deliverables
                                </span>
                            </div>
                            <h1 className="text-2xl font-black tracking-tight text-white mt-1">
                                Compliance Management
                            </h1>
                            <p className="text-xs md:text-sm font-medium text-white/80">
                                Monitor and manage faculty requirement submissions, syllabus compliance, and clearance
                            </p>
                        </div>
                    </div>

                    {/* Action Buttons Top Right */}
                    <div className="relative z-10 flex flex-wrap items-center gap-2">
                        <Button
                            onClick={() => setIsCreateOpen(true)}
                            className="bg-white hover:bg-white/90 text-[#0B3A67] font-extrabold text-xs md:text-sm px-4 py-2.5 rounded-xl shadow-xs transition-all"
                        >
                            <Plus className="w-4 h-4 mr-1.5 stroke-[2.5]" />
                            Create Requirement Folder
                        </Button>
                        <Button
                            variant="outline"
                            className="border-white/25 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs md:text-sm px-3.5 py-2.5 rounded-xl shadow-xs backdrop-blur-sm"
                            onClick={() => window.print()}
                        >
                            <FileText className="w-4 h-4 mr-1.5 text-white" />
                            Generate Report
                        </Button>
                        <Button
                            variant="outline"
                            className="border-white/25 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs md:text-sm px-3.5 py-2.5 rounded-xl shadow-xs backdrop-blur-sm"
                            onClick={() => alert('Exporting compliance tracker matrix to CSV...')}
                        >
                            <Download className="w-4 h-4 mr-1.5 text-white" />
                            Export Matrix
                        </Button>
                    </div>
                </div>

                {/* Sub-navigation Tabs: Overview vs Requirements */}
                <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-1">
                    <button
                        onClick={() => setMainTab('overview')}
                        className={cn(
                            'px-5 py-2 text-sm font-bold rounded-xl transition-all cursor-pointer',
                            mainTab === 'overview'
                                ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-2xs'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                        )}
                    >
                        Overview
                    </button>
                    <button
                        onClick={() => setMainTab('requirements')}
                        className={cn(
                            'px-5 py-2 text-sm font-bold rounded-xl transition-all cursor-pointer',
                            mainTab === 'requirements'
                                ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-2xs'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                        )}
                    >
                        Requirements
                    </button>
                </div>

                {/* ========================================================================= */}
                {/* TAB 1: OVERVIEW COMPLIANCE COMMAND CENTER */}
                {/* ========================================================================= */}
                {mainTab === 'overview' && (
                    <div className="flex flex-col gap-6">
                        {/* Top Filters Row */}
                        <div className="bg-white dark:bg-zinc-900 p-3.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-wrap items-center gap-3">
                            <div className="flex flex-col min-w-[175px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Academic Period
                                </label>
                                <select
                                    value={academicPeriod}
                                    onChange={(e) => setAcademicPeriod(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Academic Periods</option>
                                    {academicPeriods.map((ap) => (
                                        <option key={ap.id} value={String(ap.id)}>
                                            {ap.academic_year} · {ap.semester}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-col min-w-[130px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Exam Period
                                </label>
                                <select
                                    value={selectedExamPeriod}
                                    onChange={(e) => setSelectedExamPeriod(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Periods</option>
                                    <option value="Prelim">Prelim</option>
                                    <option value="Midterm">Midterm</option>
                                    <option value="Final">Final</option>
                                    <option value="Whole Semester">Whole Semester</option>
                                </select>
                            </div>

                            <div className="flex flex-col min-w-[140px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Submission Scope
                                </label>
                                <select
                                    value={selectedScope}
                                    onChange={(e) => setSelectedScope(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Scopes</option>
                                    <option value="per_faculty">Per Faculty</option>
                                    <option value="per_course">Per Distinct Course</option>
                                    <option value="per_section">Per Course Section</option>
                                    <option value="custom">Custom Assigned</option>
                                </select>
                            </div>

                            <div className="flex flex-col min-w-[135px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Program
                                </label>
                                <select
                                    value={selectedProgram}
                                    onChange={(e) => setSelectedProgram(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Programs</option>
                                    {programs.map((p) => (
                                        <option key={p.id} value={p.code}>
                                            {p.code} - {p.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-col min-w-[145px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Faculty
                                </label>
                                <select
                                    value={selectedFaculty}
                                    onChange={(e) => setSelectedFaculty(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Faculty</option>
                                    {faculties.map((f) => (
                                        <option key={f.id} value={f.id}>
                                            {f.last_name}, {f.first_name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-col min-w-[140px] flex-1">
                                <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                                    Course
                                </label>
                                <select
                                    value={selectedCourse}
                                    onChange={(e) => setSelectedCourse(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                >
                                    <option value="all">All Courses</option>
                                    {courses.map((c) => (
                                        <option key={c.id} value={c.code}>
                                            {c.code} - {c.title}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex items-end self-end">
                                <Button
                                    onClick={applyFilters}
                                    className="bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white font-bold text-xs px-5 py-2 rounded-xl h-[34px] shadow-xs cursor-pointer"
                                >
                                    Apply
                                </Button>
                            </div>
                        </div>

                        {/* 8 KPI Cards Matching User Screenshot */}
                        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
                            {/* 1. Active Requirement Folders */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600">
                                        <Folder className="w-4 h-4 fill-blue-500 text-blue-600" />
                                    </div>
                                    <span className="text-2xl font-black text-zinc-900 dark:text-zinc-50">
                                        {kpiCards?.active_folders ?? 6}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Active Requirement Folders
                                    </p>
                                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-0.5">
                                        {kpiCards?.active_folders_trend ?? '↑ 2 vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 2. Faculty Expected to Submit */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600">
                                        <Users className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-zinc-900 dark:text-zinc-50">
                                        {kpiCards?.expected_faculty ?? 38}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Faculty Expected to Submit
                                    </p>
                                    <p className="text-[10px] font-semibold text-zinc-400 mt-1">
                                        {kpiCards?.expected_faculty_trend ?? '0% vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 3. Submitted On Time */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600">
                                        <CheckCircle2 className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                                        {kpiCards?.submitted_on_time ?? 24}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Submitted On Time
                                    </p>
                                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                                        {kpiCards?.submitted_on_time_trend ?? '↑ 12% vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 4. Submitted Late */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-[#7B1113]/10 dark:bg-[#7B1113]/20 flex items-center justify-center text-[#7B1113] dark:text-rose-400">
                                        <Clock className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-[#7B1113] dark:text-rose-400">
                                        {kpiCards?.submitted_late ?? 6}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Submitted Late
                                    </p>
                                    <p className="text-[10px] font-semibold text-rose-500 mt-1">
                                        {kpiCards?.submitted_late_trend ?? '↑ 2% vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 5. Pending */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600">
                                        <FileText className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-zinc-800 dark:text-zinc-200">
                                        {kpiCards?.pending ?? 5}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Pending
                                    </p>
                                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                                        {kpiCards?.pending_trend ?? '↓ 3% vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 6. Overdue */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center text-rose-600">
                                        <AlertCircle className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-rose-600 dark:text-rose-400">
                                        {kpiCards?.overdue ?? 3}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Overdue
                                    </p>
                                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                                        {kpiCards?.overdue_trend ?? '↓ 5% vs. last period'}
                                    </p>
                                </div>
                            </div>

                            {/* 7. Overall Compliance Rate Gauge */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center justify-between mb-1">
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Overall Compliance Rate
                                    </p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                                        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                                            <path
                                                className="text-zinc-100 dark:text-zinc-800"
                                                strokeWidth="3.8"
                                                stroke="currentColor"
                                                fill="none"
                                                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                            />
                                            <path
                                                className="text-emerald-500"
                                                strokeDasharray={`${kpiCards?.overall_rate ?? 76}, 100`}
                                                strokeWidth="3.8"
                                                strokeLinecap="round"
                                                stroke="currentColor"
                                                fill="none"
                                                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                            />
                                        </svg>
                                        <span className="absolute text-xs font-black text-zinc-900 dark:text-zinc-100">
                                            {kpiCards?.overall_rate ?? 76}%
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-xl font-black text-zinc-900 dark:text-zinc-50">
                                            {kpiCards?.overall_rate ?? 76}%
                                        </span>
                                        <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                            {kpiCards?.overall_rate_trend ?? '↑ 6% vs. last period'}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* 8. Average Days Late */}
                            <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col justify-between">
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600">
                                        <CalendarDays className="w-4 h-4" />
                                    </div>
                                    <span className="text-2xl font-black text-zinc-900 dark:text-zinc-50">
                                        {Math.round(kpiCards?.avg_days_late ?? 0)}{' '}
                                        <span className="text-xs font-medium text-zinc-500">days</span>
                                    </span>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 leading-tight">
                                        Average Days Late
                                    </p>
                                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                                        {kpiCards?.avg_days_late_trend ?? '↓ 1.7 vs. last period'}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Central Section: Left = Compliance Tracker Matrix, Right = Charts & Attention Required */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                            {/* LEFT: Compliance Tracker Matrix (7 cols on 12-col grid) */}
                            <div className="lg:col-span-8 flex flex-col gap-4">
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                                        <div className="flex items-center gap-2">
                                            <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center text-amber-600">
                                                <Folder className="w-4 h-4 fill-amber-500 text-amber-600" />
                                            </div>
                                            <h2 className="text-base font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                                Compliance Tracker Matrix
                                                <span className="w-4 h-4 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 text-[10px] font-bold flex items-center justify-center">
                                                    i
                                                </span>
                                            </h2>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2.5">
                                            {/* Interchangeable By Faculty / By Course / By Requirement toggle pills */}
                                            <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 p-0.5 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 text-xs font-bold">
                                                <button
                                                    type="button"
                                                    onClick={() => setMatrixView('faculty')}
                                                    className={cn(
                                                        'px-3 py-1 rounded-lg transition-all cursor-pointer',
                                                        matrixView === 'faculty'
                                                            ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-xs'
                                                            : 'text-zinc-600 dark:text-zinc-400'
                                                    )}
                                                >
                                                    By Faculty
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setMatrixView('course')}
                                                    className={cn(
                                                        'px-3 py-1 rounded-lg transition-all cursor-pointer',
                                                        matrixView === 'course'
                                                            ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-xs'
                                                            : 'text-zinc-600 dark:text-zinc-400'
                                                    )}
                                                >
                                                    By Course ({courseViewRows.length})
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setMainTab('requirements')}
                                                    className="px-3 py-1 rounded-lg transition-all text-zinc-600 dark:text-zinc-400 hover:text-[#0B3A67] cursor-pointer"
                                                >
                                                    By Requirement
                                                </button>
                                            </div>

                                            {/* Search input */}
                                            <div className="relative w-48">
                                                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                                <input
                                                    type="text"
                                                    placeholder="Search faculty or course..."
                                                    value={matrixSearch}
                                                    onChange={(e) => setMatrixSearch(e.target.value)}
                                                    className="w-full bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80 rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B3A67]/20"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {matrixView === 'faculty' ? (
                                    /* BY FACULTY: Enhanced Matrix with Obligation Counters & Expandable Course-Level Rows */
                                    <div className="overflow-x-auto border border-zinc-200/70 dark:border-zinc-800 rounded-xl">
                                        <table className="w-full text-left text-xs border-collapse">
                                            <thead>
                                                <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                                                    <th className="py-3 px-2 w-8 text-center"></th>
                                                    <th className="py-3 px-3 min-w-[210px]">Faculty & Rank</th>
                                                    <th className="py-3 px-2.5 w-16">Program</th>
                                                    <th className="py-3 px-2.5 text-center min-w-[130px] border-l border-zinc-200/50 dark:border-zinc-800">Obligations</th>
                                                    {(matrix?.columns || []).map((col) => (
                                                        <th
                                                            key={col.id}
                                                            className="py-3 px-3 text-center min-w-[130px] border-l border-zinc-200/50 dark:border-zinc-800"
                                                        >
                                                            <div className="flex flex-col items-center gap-1">
                                                                <Link
                                                                    href={`/compliance/requirements/${col.id}`}
                                                                    className="hover:underline flex flex-col items-center group"
                                                                >
                                                                    <span className="font-black text-zinc-800 dark:text-zinc-200 group-hover:text-[#7B1113] transition-colors">
                                                                        {col.title}
                                                                    </span>
                                                                    <span className="text-[10px] font-semibold text-zinc-400">
                                                                        {col.due_date}{col.exam_period ? ` · ${col.exam_period}` : ''}
                                                                    </span>
                                                                    {col.submission_scope && col.submission_scope !== 'per_faculty' && (
                                                                        <span className="mt-0.5 px-1.5 py-0.2 rounded bg-[#0B3A67]/10 text-[#0B3A67] text-[9px] font-bold normal-case">
                                                                            {col.scope_label}
                                                                        </span>
                                                                    )}
                                                                </Link>
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setExportingFolder({
                                                                            id: col.id,
                                                                            title: col.title,
                                                                        } as FolderCard);
                                                                    }}
                                                                    title="Download formal PDF / DOCX submission log"
                                                                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/80 px-1.5 py-0.5 text-[9px] font-bold normal-case tracking-normal text-[#0B3A67] hover:bg-blue-100 transition-colors"
                                                                >
                                                                    <Download className="w-2.5 h-2.5" />
                                                                    PDF / DOCX
                                                                </button>
                                                            </div>
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                                                {filteredMatrixRows.map((row) => {
                                                    const isExpanded = expandedFacultyIds.includes(row.faculty_id);
                                                    const obligations = row.obligations || [];
                                                    const colSpanTotal = 4 + (matrix?.columns?.length || 0);

                                                    return (
                                                        <React.Fragment key={row.faculty_id}>
                                                            <tr className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                                                                <td className="py-3 px-2 text-center">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => toggleExpandFaculty(row.faculty_id)}
                                                                        title="Expand individual course obligations"
                                                                        className="p-1 rounded-md hover:bg-zinc-200/60 dark:hover:bg-zinc-700 text-zinc-500 transition-colors cursor-pointer"
                                                                    >
                                                                        {isExpanded ? (
                                                                            <ChevronDown className="w-3.5 h-3.5 text-[#0B3A67]" />
                                                                        ) : (
                                                                            <ChevronRight className="w-3.5 h-3.5" />
                                                                        )}
                                                                    </button>
                                                                </td>
                                                                <td className="py-3 px-3 font-semibold text-zinc-900 dark:text-zinc-100">
                                                                    <div className="flex items-center gap-2.5">
                                                                        {row.avatar_url ? (
                                                                            <img
                                                                                src={row.avatar_url}
                                                                                alt={row.faculty_name}
                                                                                className="w-8 h-8 rounded-full object-cover shrink-0 ring-2 ring-[#0B3A67]/15 shadow-2xs"
                                                                            />
                                                                        ) : (
                                                                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white font-bold text-[10px] flex items-center justify-center shrink-0 shadow-2xs">
                                                                                {row.faculty_name
                                                                                    .split(' ')
                                                                                    .filter(Boolean)
                                                                                    .map((n) => n[0])
                                                                                    .slice(0, 2)
                                                                                    .join('')
                                                                                    .toUpperCase()}
                                                                            </div>
                                                                        )}
                                                                        <div className="min-w-0">
                                                                            <div className="flex items-center gap-1.5">
                                                                                <span className="font-bold text-xs truncate">{row.faculty_name}</span>
                                                                                {row.is_fully_compliant && (
                                                                                    <span title="Fully Compliant (All obligations approved)" className="inline-flex items-center text-emerald-600">
                                                                                        <Award className="w-3.5 h-3.5" />
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            <span className="text-[10px] font-medium text-slate-400 block truncate max-w-[175px]">
                                                                                {row.academic_rank || 'Faculty'} · {row.employment_status || 'Regular'}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="py-3 px-2.5 font-bold text-zinc-600 dark:text-zinc-400 text-xs">
                                                                    {row.program_code}
                                                                </td>
                                                                <td className="py-2.5 px-2.5 text-center border-l border-zinc-200/50 dark:border-zinc-800">
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <span className="text-[11px] font-black text-zinc-800 dark:text-zinc-100">
                                                                            {row.submitted_count ?? 0}/{row.total_obligations ?? 0}
                                                                            <span className="text-[10px] font-bold text-zinc-400 ml-1">({row.completion_rate ?? 0}%)</span>
                                                                        </span>
                                                                        <div className="flex items-center gap-1 text-[9px] font-bold">
                                                                            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                                {row.approved_count ?? 0} Appr
                                                                            </span>
                                                                            {(row.overdue_count ?? 0) > 0 && (
                                                                                <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                                                                    {row.overdue_count} Ovd
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </td>

                                                                {(matrix?.columns || []).map((col) => {
                                                                    const cell = row.cells[col.id] || {
                                                                        status: 'Pending',
                                                                        label: 'Pending',
                                                                        color: 'gray',
                                                                    };

                                                                    let badgeClass =
                                                                        'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700';

                                                                    if (cell.color === 'green') {
                                                                        badgeClass =
                                                                            'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800';
                                                                    } else if (cell.color === 'amber') {
                                                                        badgeClass =
                                                                            'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800';
                                                                    } else if (cell.color === 'red') {
                                                                        badgeClass =
                                                                            'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800';
                                                                    } else if (cell.color === 'muted') {
                                                                        badgeClass =
                                                                            'bg-zinc-100/70 dark:bg-zinc-800/50 text-zinc-400 border border-transparent';
                                                                    }

                                                                    return (
                                                                        <td
                                                                            key={col.id}
                                                                            className="py-2 px-2 text-center border-l border-zinc-200/50 dark:border-zinc-800 cursor-pointer hover:bg-blue-50/30 dark:hover:bg-blue-950/20 transition-colors"
                                                                            onClick={() =>
                                                                                router.visit(`/compliance/requirements/${col.id}`)
                                                                            }
                                                                        >
                                                                            <span
                                                                                className={cn(
                                                                                    'inline-flex items-center justify-center px-2 py-1 rounded-md text-[10px] font-bold transition-all shadow-2xs whitespace-nowrap',
                                                                                    badgeClass
                                                                                )}
                                                                            >
                                                                                {cell.label}
                                                                            </span>
                                                                        </td>
                                                                    );
                                                                })}
                                                            </tr>

                                                            {/* Expandable Course-Level Submission Breakdown Row */}
                                                            {isExpanded && (
                                                                <tr className="bg-slate-50/90 dark:bg-zinc-950/60">
                                                                    <td colSpan={colSpanTotal} className="p-3.5 border-t border-zinc-200/70 dark:border-zinc-800">
                                                                        <div className="flex items-center justify-between mb-2">
                                                                            <span className="text-[11px] font-black text-[#0B3A67] dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                                                                                <Layers className="w-3.5 h-3.5" />
                                                                                Individual Submission Obligations ({obligations.length})
                                                                            </span>
                                                                            <span className="text-[10px] font-semibold text-zinc-500">
                                                                                Pending Review: {row.pending_review_count ?? 0} · Missing: {row.missing_count ?? 0} · Overdue: {row.overdue_count ?? 0}
                                                                            </span>
                                                                        </div>
                                                                        {obligations.length === 0 ? (
                                                                            <p className="text-xs text-zinc-400 italic py-2">No active submission obligations found for this faculty member.</p>
                                                                        ) : (
                                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                                                {obligations.map((ob) => (
                                                                                    <div
                                                                                        key={ob.id}
                                                                                        onClick={() => router.visit(`/compliance/requirements/${ob.requirement_id}`)}
                                                                                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-[#0B3A67]/40 cursor-pointer transition-all"
                                                                                    >
                                                                                        <div className="min-w-0">
                                                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                                                <span className="text-[11px] font-black text-zinc-800 dark:text-zinc-100 truncate">
                                                                                                    {ob.requirement_title}
                                                                                                </span>
                                                                                                {ob.course_code && (
                                                                                                    <span className="px-1.5 py-0.5 rounded bg-[#0B3A67]/10 text-[#0B3A67] text-[10px] font-extrabold">
                                                                                                        {ob.course_code}
                                                                                                    </span>
                                                                                                )}
                                                                                                {ob.iso_document_code && (
                                                                                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-bold">
                                                                                                        {ob.iso_document_code}
                                                                                                    </span>
                                                                                                )}
                                                                                            </div>
                                                                                            <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                                                                                                {ob.course_title ? `${ob.course_title}` : 'Faculty-level requirement'}
                                                                                                {ob.assigned_sections.length > 0 ? ` · Sections: ${ob.assigned_sections.join(', ')}` : ''}
                                                                                            </p>
                                                                                        </div>
                                                                                        <div className="flex flex-col items-end shrink-0 gap-1">
                                                                                            <span className={cn(
                                                                                                'px-2 py-0.5 rounded-md text-[10px] font-bold',
                                                                                                ob.workflow_status === 'approved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                                                : ob.workflow_status === 'returned_for_revision' ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                                                                                : ob.workflow_status === 'submitted' || ob.workflow_status === 'under_review' ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                                                                                : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                                                                            )}>
                                                                                                {ob.workflow_label}
                                                                                            </span>
                                                                                            <div className="flex items-center gap-1">
                                                                                                {ob.is_overdue && <span className="px-1 py-0.2 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">Overdue</span>}
                                                                                                {ob.is_late && <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-700 text-[9px] font-bold">Late</span>}
                                                                                                {ob.is_extended && <span className="px-1 py-0.2 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold">Extended</span>}
                                                                                                {ob.is_exempted && <span className="px-1 py-0.2 rounded bg-zinc-200 text-zinc-600 text-[9px] font-bold">Exempted</span>}
                                                                                                {ob.current_version > 0 && <span className="text-[9px] font-bold text-zinc-400">v{ob.current_version}</span>}
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>
                                                                                ))}
                                                                            </div>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </React.Fragment>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                    ) : (
                                    /* BY COURSE: Course-Level Compliance View */
                                    <div className="overflow-x-auto border border-zinc-200/70 dark:border-zinc-800 rounded-xl">
                                        <table className="w-full text-left text-xs border-collapse">
                                            <thead>
                                                <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                                                    <th className="py-3 px-2 w-8"></th>
                                                    <th className="py-3 px-3">Course</th>
                                                    <th className="py-3 px-3">Assigned Faculty</th>
                                                    <th className="py-3 px-3">Section(s)</th>
                                                    <th className="py-3 px-3 text-center">Submitted</th>
                                                    <th className="py-3 px-3 text-center">Approved</th>
                                                    <th className="py-3 px-3 text-center">Overdue</th>
                                                    <th className="py-3 px-3 text-center">Completion</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                                                {filteredCourseRows.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={8} className="py-10 text-center text-xs text-zinc-400">
                                                            No course-scoped submission obligations found yet. Create a requirement with &ldquo;Per Distinct Course&rdquo; or &ldquo;Per Course Section&rdquo; scope to populate this view automatically from published faculty loading.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    filteredCourseRows.map((crow) => {
                                                        const key = `${crow.course_code}-${crow.faculty_id}`;
                                                        const isExp = expandedCourseKeys.includes(key);
                                                        return (
                                                            <React.Fragment key={key}>
                                                                <tr className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                                                                    <td className="py-3 px-2 text-center">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => toggleExpandCourse(key)}
                                                                            className="p-1 rounded-md hover:bg-zinc-200/60 text-zinc-500 cursor-pointer"
                                                                        >
                                                                            {isExp ? <ChevronDown className="w-3.5 h-3.5 text-[#0B3A67]" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                                                        </button>
                                                                    </td>
                                                                    <td className="py-3 px-3">
                                                                        <span className="font-black text-[#0B3A67] dark:text-blue-300 block">{crow.course_code}</span>
                                                                        <span className="text-[10px] text-zinc-500 truncate block max-w-[200px]">{crow.course_title}</span>
                                                                    </td>
                                                                    <td className="py-3 px-3">
                                                                        <div className="flex items-center gap-2">
                                                                            {crow.faculty_avatar ? (
                                                                                <img src={crow.faculty_avatar} alt={crow.faculty_name} className="w-7 h-7 rounded-full object-cover ring-2 ring-[#0B3A67]/15" />
                                                                            ) : (
                                                                                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white font-bold text-[10px] flex items-center justify-center">
                                                                                    {crow.faculty_name.split(' ').filter(Boolean).map((n) => n[0]).slice(0, 2).join('').toUpperCase()}
                                                                                </div>
                                                                            )}
                                                                            <div>
                                                                                <span className="font-bold text-xs block">{crow.faculty_name}</span>
                                                                                <span className="text-[10px] text-zinc-400">{crow.program_code}</span>
                                                                            </div>
                                                                        </div>
                                                                    </td>
                                                                    <td className="py-3 px-3">
                                                                        <div className="flex flex-wrap gap-1">
                                                                            {crow.assigned_sections.map((sec) => (
                                                                                <span key={sec} className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-700 dark:text-zinc-300">
                                                                                    {sec}
                                                                                </span>
                                                                            ))}
                                                                        </div>
                                                                    </td>
                                                                    <td className="py-3 px-3 text-center font-bold">{crow.submitted_count}/{crow.total_obligations}</td>
                                                                    <td className="py-3 px-3 text-center font-bold text-emerald-600">{crow.approved_count}</td>
                                                                    <td className="py-3 px-3 text-center font-bold text-rose-600">{crow.overdue_count}</td>
                                                                    <td className="py-3 px-3 text-center">
                                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#0B3A67]/10 text-[#0B3A67]">
                                                                            {crow.completion_rate}%
                                                                        </span>
                                                                    </td>
                                                                </tr>
                                                                {isExp && (
                                                                    <tr className="bg-slate-50/90 dark:bg-zinc-950/60">
                                                                        <td colSpan={8} className="p-3">
                                                                            <div className="flex flex-wrap gap-2">
                                                                                {crow.obligations.map((ob) => (
                                                                                    <button
                                                                                        key={ob.id}
                                                                                        type="button"
                                                                                        onClick={() => router.visit(`/compliance/requirements/${ob.requirement_id}`)}
                                                                                        className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 hover:border-[#0B3A67]/50 text-xs cursor-pointer"
                                                                                    >
                                                                                        <span className="font-bold text-zinc-800 dark:text-zinc-100">{ob.requirement_title}</span>
                                                                                        {ob.exam_period && <span className="text-[10px] text-zinc-400">({ob.exam_period})</span>}
                                                                                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#0B3A67] text-[10px] font-bold">{ob.workflow_label}</span>
                                                                                    </button>
                                                                                ))}
                                                                            </div>
                                                                        </td>
                                                                    </tr>
                                                                )}
                                                            </React.Fragment>
                                                        );
                                                    })
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                    )}
                                </div>
                            </div>

                            {/* RIGHT: Visualizations & Attention Required Panel (4 cols on 12-col grid) */}
                            <div className="lg:col-span-4 flex flex-col gap-4">
                                {/* 1. Compliance Rate by Requirement Bar Chart */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                                        <BarChart3 className="w-3.5 h-3.5 text-amber-500" />
                                        Compliance Rate by Requirement
                                    </h3>
                                    <div className="flex flex-col gap-3">
                                        {(charts?.requirement_rates || []).map((item) => (
                                            <div key={item.id} className="flex flex-col gap-1">
                                                <div className="flex items-center justify-between text-xs font-bold">
                                                    <span className="text-zinc-700 dark:text-zinc-300">
                                                        {item.short_name}
                                                    </span>
                                                    <span className="text-zinc-900 dark:text-zinc-100 font-black">
                                                        {item.rate}%
                                                    </span>
                                                </div>
                                                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full transition-all duration-500',
                                                            item.rate >= 75
                                                                ? 'bg-[#F59E0B]'
                                                                : item.rate >= 60
                                                                ? 'bg-amber-400'
                                                                : 'bg-rose-500'
                                                        )}
                                                        style={{ width: `${item.rate}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* 2. Submission Status Distribution Donut */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                                        Submission Status Distribution
                                    </h3>
                                    <div className="flex items-center gap-4">
                                        {/* Donut graphic */}
                                        <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                                            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                                                <path
                                                    className="text-zinc-100 dark:text-zinc-800"
                                                    strokeWidth="4"
                                                    stroke="currentColor"
                                                    fill="none"
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                                <path
                                                    className="text-emerald-500"
                                                    strokeDasharray="64, 100"
                                                    strokeWidth="4"
                                                    stroke="currentColor"
                                                    fill="none"
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                                <path
                                                    className="text-amber-500"
                                                    strokeDasharray="16, 100"
                                                    strokeDashoffset="-64"
                                                    strokeWidth="4"
                                                    stroke="currentColor"
                                                    fill="none"
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                                <path
                                                    className="text-rose-500"
                                                    strokeDasharray="8, 100"
                                                    strokeDashoffset="-80"
                                                    strokeWidth="4"
                                                    stroke="currentColor"
                                                    fill="none"
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                            </svg>
                                            <div className="absolute flex flex-col items-center">
                                                <span className="text-sm font-black text-zinc-900 dark:text-zinc-50">
                                                    {charts?.status_distribution?.total ?? 38}
                                                </span>
                                                <span className="text-[9px] font-bold text-zinc-400">Total</span>
                                            </div>
                                        </div>

                                        {/* Legend with exact labels */}
                                        <div className="flex flex-col gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                                            <div className="flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                                <span>Submitted On Time: 24 (64%)</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-amber-500" />
                                                <span>Submitted Late: 6 (16%)</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-zinc-400" />
                                                <span>Pending: 5 (13%)</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-rose-500" />
                                                <span>Overdue: 3 (8%)</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                                                <span>Not Required: 2 (5%)</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 3. Late Submission Trend */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-2 flex items-center gap-2">
                                        <TrendingUp className="w-3.5 h-3.5 text-amber-500" />
                                        Late Submission Trend
                                    </h3>
                                    <div className="h-28 flex items-end justify-between gap-4 pt-4 px-2">
                                        {(charts?.late_trend || [
                                            { month: 'Aug', count: 2 },
                                            { month: 'Sep', count: 7 },
                                            { month: 'Oct', count: 4 },
                                        ]).map((point) => (
                                            <div key={point.month} className="flex-1 flex flex-col items-center gap-1.5">
                                                <span className="text-[11px] font-black text-amber-600 dark:text-amber-400">
                                                    {point.count}
                                                </span>
                                                <div
                                                    className="w-full max-w-[28px] bg-amber-400 hover:bg-amber-500 rounded-t-lg transition-all"
                                                    style={{ height: `${point.count * 10 + 15}px` }}
                                                />
                                                <span className="text-[10px] font-bold text-zinc-400">
                                                    {point.month}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* 4. Attention Required Panel Matching Screenshot */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <div className="flex items-center justify-between mb-3">
                                        <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider flex items-center gap-2">
                                            <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                                            Attention Required
                                        </h3>
                                        <button className="text-[11px] font-bold text-zinc-400 hover:text-amber-600 flex items-center gap-0.5">
                                            See All <ArrowRight className="w-3 h-3" />
                                        </button>
                                    </div>

                                    <div className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-800/80">
                                        {attentionAlerts.map((alert) => (
                                            <div
                                                key={alert.id}
                                                onClick={() => {
                                                    if (alert.requirement_id) {
                                                        router.visit(`/compliance/requirements/${alert.requirement_id}`);
                                                    }
                                                }}
                                                className="py-2.5 flex items-center justify-between group cursor-pointer hover:bg-zinc-50/60 dark:hover:bg-zinc-800/40 px-1 rounded-lg transition-colors"
                                            >
                                                <div className="flex items-center gap-2.5">
                                                    <div
                                                        className={cn(
                                                            'w-2 h-2 rounded-full shrink-0',
                                                            alert.level === 'critical'
                                                                ? 'bg-rose-500 ring-4 ring-rose-100 dark:ring-rose-950/60'
                                                                : alert.level === 'warning'
                                                                ? 'bg-amber-500 ring-4 ring-amber-100 dark:ring-amber-950/60'
                                                                : 'bg-blue-500 ring-4 ring-blue-100 dark:ring-blue-950/60'
                                                        )}
                                                    />
                                                    <div>
                                                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-amber-600 transition-colors">
                                                            {alert.title}
                                                        </p>
                                                        <p className="text-[11px] font-medium text-zinc-500">
                                                            {alert.message}
                                                        </p>
                                                    </div>
                                                </div>
                                                <ArrowRight className="w-3.5 h-3.5 text-zinc-300 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all" />
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* 5. Program Compliance Comparison Progress Bars */}
                                <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs p-5">
                                    <h3 className="text-xs font-black text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                                        <Building2 className="w-3.5 h-3.5 text-amber-500" />
                                        Program Compliance Comparison
                                    </h3>
                                    <div className="flex flex-col gap-2.5">
                                        {(charts?.program_comparison || [
                                            { code: 'BSIT', rate: 82 },
                                            { code: 'BSIS', rate: 74 },
                                            { code: 'DIT', rate: 66 },
                                        ]).map((prog) => (
                                            <div key={prog.code} className="flex flex-col gap-1">
                                                <div className="flex items-center justify-between text-xs font-bold">
                                                    <span className="text-zinc-700 dark:text-zinc-300">{prog.code}</span>
                                                    <span className="text-zinc-900 dark:text-zinc-100 font-black">
                                                        {prog.rate}%
                                                    </span>
                                                </div>
                                                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full transition-all duration-500',
                                                            prog.rate >= 80 ? 'bg-[#F59E0B]' : 'bg-amber-300'
                                                        )}
                                                        style={{ width: `${prog.rate}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ========================================================================= */}
                {/* TAB 2: REQUIREMENTS OPERATIONAL WORKSPACE (Folders Grid / List) */}
                {/* ========================================================================= */}
                {mainTab === 'requirements' && (
                    <div className="flex flex-col gap-6">
                        {/* Search and Filter Row */}
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs">
                            <div className="flex flex-wrap items-center gap-3 flex-1">
                                {/* Grid / List toggle pills */}
                                <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 p-0.5 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 text-xs font-bold">
                                    <button
                                        onClick={() => setFolderView('grid')}
                                        className={cn(
                                            'px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all',
                                            folderView === 'grid'
                                                ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-xs'
                                                : 'text-zinc-600 dark:text-zinc-400'
                                        )}
                                    >
                                        <LayoutGrid className="w-3.5 h-3.5" />
                                        Grid View
                                    </button>
                                    <button
                                        onClick={() => setFolderView('list')}
                                        className={cn(
                                            'px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all',
                                            folderView === 'list'
                                                ? 'bg-gradient-to-r from-[#0B3A67] to-[#7B1113] text-white shadow-xs'
                                                : 'text-zinc-600 dark:text-zinc-400'
                                        )}
                                    >
                                        <List className="w-3.5 h-3.5" />
                                        List View
                                    </button>
                                </div>

                                {/* Search requirement folders input */}
                                <div className="relative w-72">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                                    <input
                                        type="text"
                                        placeholder="Search requirement folders..."
                                        value={folderSearch}
                                        onChange={(e) => setFolderSearch(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80 rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                    />
                                </div>

                                {/* Category filter */}
                                <select
                                    value={folderCategory}
                                    onChange={(e) => setFolderCategory(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none"
                                >
                                    <option value="all">All Categories</option>
                                    <option value="Teaching and Learning Requirements">Teaching and Learning</option>
                                    <option value="Workload and Assignments">Workload and Assignments</option>
                                    <option value="Course Documents">Course Documents</option>
                                    <option value="Grading and Assessment">Grading and Assessment</option>
                                    <option value="Performance Evaluation">Performance Evaluation</option>
                                    <option value="Research and Extension">Research and Extension</option>
                                </select>

                                {/* Status filter */}
                                <select
                                    value={folderStatus}
                                    onChange={(e) => setFolderStatus(e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/80 rounded-xl px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none"
                                >
                                    <option value="all">All Statuses</option>
                                    <option value="Open">Open</option>
                                    <option value="Draft">Draft</option>
                                    <option value="Closed">Closed</option>
                                    <option value="Archived">Archived</option>
                                </select>
                            </div>
                        </div>

                        {/* Requirements Empty State */}
                        {filteredFolders.length === 0 && (
                            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center flex flex-col items-center justify-center gap-4 shadow-xs">
                                <div className="w-16 h-16 rounded-3xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200/60 dark:border-amber-900/40 shadow-xs">
                                    <Folder className="w-8 h-8 fill-amber-500/20 text-amber-600 dark:text-amber-400" />
                                </div>
                                <div className="max-w-md space-y-1">
                                    <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-50">
                                        No Requirement Folders Found
                                    </h3>
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                                        {folderSearch || folderCategory !== 'all' || folderStatus !== 'all'
                                            ? 'No requirement folders matched your filter criteria. Try adjusting your search keywords, category, or status filter.'
                                            : 'No requirement folders have been created for your college yet. Create folders such as TOS/TQ, Syllabi, or Workload confirmation to start tracking faculty compliance.'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 mt-2">
                                    {(folderSearch || folderCategory !== 'all' || folderStatus !== 'all') ? (
                                        <Button
                                            variant="outline"
                                            onClick={() => {
                                                setFolderSearch('');
                                                setFolderCategory('all');
                                                setFolderStatus('all');
                                            }}
                                            className="rounded-xl text-xs font-bold"
                                        >
                                            Reset Filters
                                        </Button>
                                    ) : null}
                                    <Button
                                        onClick={() => setIsCreateOpen(true)}
                                        className="bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white font-bold rounded-xl text-xs px-4 py-2 flex items-center gap-1.5 shadow-xs"
                                    >
                                        <Plus className="w-4 h-4" />
                                        Create Requirement Folder
                                    </Button>
                                </div>
                            </div>
                        )}

                        {/* GRID VIEW: Requirement Folder Cards matching screenshot */}
                        {filteredFolders.length > 0 && folderView === 'grid' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {filteredFolders.map((folder) => {
                                    // Health badge styling
                                    let healthBadge =
                                        'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80';
                                    if (folder.health_indicator === 'Needs Attention') {
                                        healthBadge =
                                            'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80';
                                    } else if (folder.health_indicator === 'Critical') {
                                        healthBadge =
                                            'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/80';
                                    }

                                    return (
                                        <div
                                            key={folder.id}
                                            onClick={() => router.visit(`/compliance/requirements/${folder.id}`)}
                                            className="relative overflow-hidden bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200/80 dark:border-zinc-800 shadow-xs hover:shadow-md hover:border-[#0B3A67]/30 transition-all flex flex-col justify-between cursor-pointer group"
                                        >
                                            <div className="h-1 w-full bg-gradient-to-r from-[#0B3A67] via-[#4A2040] to-[#7B1113]" />
                                            <div className="p-5 flex-1 flex flex-col justify-between">
                                            <div>
                                                <div className="flex items-start justify-between gap-3 mb-3">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0B3A67]/12 to-[#7B1113]/15 dark:from-[#0B3A67]/40 dark:to-[#7B1113]/40 border border-[#0B3A67]/15 text-[#0B3A67] dark:text-blue-300 flex items-center justify-center shrink-0">
                                                            <Folder className="w-5 h-5 text-[#0B3A67] dark:text-blue-300" />
                                                        </div>
                                                        <div>
                                                            <h3 className="text-base font-black text-slate-900 dark:text-zinc-100 group-hover:text-[#0B3A67] dark:group-hover:text-blue-400 transition-colors">
                                                                {folder.title}
                                                            </h3>
                                                            <p className="text-[11px] font-semibold text-slate-400">
                                                                {folder.category}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-2">
                                                        <span
                                                            className={cn(
                                                                'px-2.5 py-1 rounded-full text-[10px] font-bold border',
                                                                healthBadge
                                                            )}
                                                        >
                                                            {folder.health_indicator}
                                                        </span>
                                                        <DropdownMenu>
                                                            <DropdownMenuTrigger
                                                                asChild
                                                                onClick={(e) => e.stopPropagation()}
                                                            >
                                                                <button className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                                                                    <MoreVertical className="w-4 h-4" />
                                                                </button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent
                                                                align="end"
                                                                className="w-48 bg-white dark:bg-zinc-900 rounded-xl p-1 shadow-lg border border-zinc-200 dark:border-zinc-800 text-xs"
                                                            >
                                                                <DropdownMenuItem
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setExportingFolder(folder);
                                                                    }}
                                                                    className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-[#0B3A67] dark:text-blue-300"
                                                                >
                                                                    <Download className="w-3.5 h-3.5 text-[#0B3A67] dark:text-blue-300" />
                                                                    Export PDF / DOCX
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem
                                                                    onClick={(e) => openEditModal(folder, e)}
                                                                    className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-zinc-700 dark:text-zinc-300"
                                                                >
                                                                    <Edit className="w-3.5 h-3.5 text-zinc-500" />
                                                                    Edit Folder
                                                                </DropdownMenuItem>
                                                                <DropdownMenuItem
                                                                    onClick={(e) => handleDeleteRequirement(folder, e)}
                                                                    className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                                                    Delete Folder
                                                                </DropdownMenuItem>
                                                            </DropdownMenuContent>
                                                        </DropdownMenu>
                                                    </div>
                                                </div>

                                                {/* Assigned, On Time, Late, Overdue counters */}
                                                <div className="grid grid-cols-4 gap-2 text-center py-3 my-2 border-y border-zinc-100 dark:border-zinc-800">
                                                    <div>
                                                        <p className="text-base font-black text-zinc-900 dark:text-zinc-100">
                                                            {folder.assigned_count}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-zinc-400">Assigned</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                                            {folder.on_time_count}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-zinc-400">On Time</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-base font-black text-amber-600 dark:text-amber-400">
                                                            {folder.late_count}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-zinc-400">Late</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-base font-black text-rose-600 dark:text-rose-400">
                                                            {folder.overdue_count}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-zinc-400">Overdue</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Due Date & Compliance Rate Bar */}
                                            <div className="pt-2">
                                                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                                                    <span className="text-zinc-400 text-[11px]">
                                                        Due: {folder.due_date}
                                                    </span>
                                                    <span className="text-zinc-900 dark:text-zinc-100 font-black">
                                                        {folder.compliance_rate}%
                                                    </span>
                                                </div>
                                                <div className="w-full bg-slate-100 dark:bg-zinc-800 h-2 rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-gradient-to-r from-[#0B3A67] to-[#7B1113] transition-all duration-500"
                                                        style={{ width: `${folder.compliance_rate}%` }}
                                                    />
                                                </div>

                                                {/* Visible Direct Export Bar (PDF / DOCX) */}
                                                <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                        Printable Copy
                                                    </span>
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setExportingFolder(folder);
                                                            }}
                                                            className="inline-flex items-center gap-1 rounded-lg bg-[#0B3A67] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#092d50] transition-colors shadow-2xs"
                                                        >
                                                            <Download className="w-3 h-3" />
                                                            PDF
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setExportingFolder(folder);
                                                            }}
                                                            className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-95 transition-opacity shadow-2xs"
                                                        >
                                                            <FileText className="w-3 h-3" />
                                                            DOCX
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* LIST VIEW: Table with comprehensive columns */}
                        {filteredFolders.length > 0 && folderView === 'list' && (
                            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/70 dark:border-zinc-800 text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                                                <th className="py-3 px-4">Requirement Folder</th>
                                                <th className="py-3 px-4">Category</th>
                                                <th className="py-3 px-3 text-center">Assigned</th>
                                                <th className="py-3 px-3 text-center">On Time</th>
                                                <th className="py-3 px-3 text-center">Late</th>
                                                <th className="py-3 px-3 text-center">Pending</th>
                                                <th className="py-3 px-3 text-center">Overdue</th>
                                                <th className="py-3 px-4">Due Date</th>
                                                <th className="py-3 px-3 text-center">Compliance Rate</th>
                                                <th className="py-3 px-3 text-center">Status</th>
                                                <th className="py-3 px-4 text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800">
                                            {filteredFolders.map((folder) => (
                                                <tr
                                                    key={folder.id}
                                                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                                                >
                                                    <td className="py-3.5 px-4 font-bold text-zinc-900 dark:text-zinc-100">
                                                        <Link
                                                            href={`/compliance/requirements/${folder.id}`}
                                                            className="flex items-center gap-2.5 hover:text-amber-600 transition-colors"
                                                        >
                                                            <Folder className="w-4 h-4 text-amber-500 fill-amber-400" />
                                                            <span>{folder.title}</span>
                                                        </Link>
                                                    </td>
                                                    <td className="py-3.5 px-4 text-zinc-500 text-[11px] font-medium">
                                                        {folder.category}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center font-black">
                                                        {folder.assigned_count}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center font-black text-emerald-600">
                                                        {folder.on_time_count}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center font-black text-amber-600">
                                                        {folder.late_count}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center font-black text-zinc-500">
                                                        {folder.pending_count}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center font-black text-rose-600">
                                                        {folder.overdue_count}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-zinc-600 dark:text-zinc-400 font-semibold text-[11px]">
                                                        {folder.due_date}
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center">
                                                        <span className="font-black text-xs text-zinc-900 dark:text-zinc-100">
                                                            {folder.compliance_rate}%
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center">
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                            {folder.status}
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setExportingFolder(folder);
                                                                }}
                                                                className="h-7 px-2 text-[11px] font-bold border-blue-200 bg-blue-50/70 text-[#0B3A67] hover:bg-[#0B3A67] hover:text-white"
                                                            >
                                                                <Download className="w-3 h-3 mr-1" />
                                                                PDF / DOCX
                                                            </Button>
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() =>
                                                                    router.visit(`/compliance/requirements/${folder.id}`)
                                                                }
                                                                className="h-7 text-xs font-bold text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                                                            >
                                                                Open
                                                            </Button>
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger asChild>
                                                                    <button className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                                                                        <MoreVertical className="w-4 h-4" />
                                                                    </button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent
                                                                    align="end"
                                                                    className="w-48 bg-white dark:bg-zinc-900 rounded-xl p-1 shadow-lg border border-zinc-200 dark:border-zinc-800 text-xs"
                                                                >
                                                                    <DropdownMenuItem
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setExportingFolder(folder);
                                                                        }}
                                                                        className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-[#0B3A67] dark:text-blue-300"
                                                                    >
                                                                        <Download className="w-3.5 h-3.5 text-[#0B3A67] dark:text-blue-300" />
                                                                        Export PDF / DOCX
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        onClick={(e) => openEditModal(folder, e)}
                                                                        className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-zinc-700 dark:text-zinc-300"
                                                                    >
                                                                        <Edit className="w-3.5 h-3.5 text-zinc-500" />
                                                                        Edit Folder
                                                                    </DropdownMenuItem>
                                                                    <DropdownMenuItem
                                                                        onClick={(e) => handleDeleteRequirement(folder, e)}
                                                                        className="flex items-center gap-2 py-1.5 px-2 font-semibold cursor-pointer rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                                                    >
                                                                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                                                        Delete Folder
                                                                    </DropdownMenuItem>
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Create Requirement Folder Modal */}
                <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
                    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-black text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                                <FolderPlus className="w-5 h-5 text-[#0B3A67]" />
                                Create Requirement Folder
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Configure submission scope (per faculty, per distinct course, per section, or custom), academic &amp; exam period, ISO document control, templates, and reviewers.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4 mt-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Requirement Title *
                                    </Label>
                                    <Input
                                        placeholder="e.g. Midterm TOS, Midterm TQ, Course Syllabus"
                                        value={data.title}
                                        onChange={(e) => setData('title', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Document / Short Code *
                                    </Label>
                                    <Input
                                        placeholder="e.g. TOS, TQ, SYLLABUS, IPCR"
                                        value={data.document_type}
                                        onChange={(e) => setData('document_type', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                </div>
                            </div>

                            {/* Submission Scope + Examination Period + Academic Period */}
                            <div className="p-3.5 rounded-2xl border border-[#0B3A67]/20 bg-gradient-to-r from-[#0B3A67]/5 to-[#7B1113]/5 flex flex-col gap-3">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-black text-[#0B3A67] dark:text-blue-300">
                                            Submission Scope *
                                        </Label>
                                        <select
                                            value={data.submission_scope}
                                            onChange={(e) => setData('submission_scope', e.target.value)}
                                            className="bg-white dark:bg-zinc-800 border border-[#0B3A67]/30 rounded-xl px-3 py-2 text-xs font-bold text-zinc-800 dark:text-zinc-100 focus:outline-none"
                                        >
                                            <option value="per_faculty">Per Faculty (1 submission)</option>
                                            <option value="per_course">Per Distinct Course Handled</option>
                                            <option value="per_section">Per Course Section</option>
                                            <option value="custom">Custom Assigned</option>
                                        </select>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                            Academic Period
                                        </Label>
                                        <select
                                            value={data.academic_period_id}
                                            onChange={(e) => {
                                                const pid = e.target.value;
                                                const match = academicPeriods.find((p) => String(p.id) === pid);
                                                setData((prev) => ({
                                                    ...prev,
                                                    academic_period_id: pid,
                                                    academic_year: match?.academic_year || prev.academic_year,
                                                    semester: match?.semester || prev.semester,
                                                }));
                                            }}
                                            className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                                        >
                                            {academicPeriods.map((ap) => (
                                                <option key={ap.id} value={String(ap.id)}>
                                                    {ap.academic_year} · {ap.semester}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                            Examination Period
                                        </Label>
                                        <select
                                            value={data.exam_period}
                                            onChange={(e) => setData('exam_period', e.target.value)}
                                            className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                                        >
                                            <option value="Whole Semester">Whole Semester</option>
                                            <option value="Prelim">Prelim</option>
                                            <option value="Midterm">Midterm</option>
                                            <option value="Final">Final</option>
                                        </select>
                                    </div>
                                </div>
                                <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                                    {data.submission_scope === 'per_course' &&
                                        'Automatically pulls finalized/published faculty loading and generates 1 independent submission obligation per distinct course handled (multiple sections of the same course consolidate into 1 obligation).'}
                                    {data.submission_scope === 'per_section' &&
                                        'Generates 1 independent submission obligation per course-section offering from published faculty loading.'}
                                    {data.submission_scope === 'custom' &&
                                        'Generates submission obligations only for the explicitly selected target faculty below.'}
                                    {data.submission_scope === 'per_faculty' &&
                                        'Standard single-submission requirement: generates 1 obligation per eligible faculty member.'}
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Category *
                                    </Label>
                                    <select
                                        value={data.category}
                                        onChange={(e) => setData('category', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    >
                                        <option value="Teaching and Learning Requirements">Teaching and Learning Requirements</option>
                                        <option value="Workload and Assignments">Workload and Assignments</option>
                                        <option value="Course Documents">Course Documents</option>
                                        <option value="Grading and Assessment">Grading and Assessment</option>
                                        <option value="Performance Evaluation">Performance Evaluation</option>
                                        <option value="Research and Extension">Research and Extension</option>
                                    </select>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        ISO / Controlled Document Link (Optional)
                                    </Label>
                                    <select
                                        value={data.qms_document_id}
                                        onChange={(e) => setData('qms_document_id', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    >
                                        <option value="">None (No ISO control code)</option>
                                        {qmsDocuments.map((doc) => (
                                            <option key={doc.id} value={String(doc.id)}>
                                                {doc.document_code} ({doc.revision_number}) — {doc.title}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Description
                                    </Label>
                                    <textarea
                                        rows={2}
                                        placeholder="Short requirement summary..."
                                        value={data.description}
                                        onChange={(e) => setData('description', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    />
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Submission Instructions
                                    </Label>
                                    <textarea
                                        rows={2}
                                        placeholder="Detailed faculty submission guidelines, formatting notes..."
                                        value={data.submission_instructions}
                                        onChange={(e) => setData('submission_instructions', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Applicable Programs (Multiple Select)
                                    </Label>
                                    <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/60 flex flex-col gap-2 max-h-36 overflow-y-auto">
                                        <div className="flex items-center gap-2 pb-1.5 border-b border-zinc-200/80 dark:border-zinc-700">
                                            <input
                                                type="checkbox"
                                                id="create_prog_all"
                                                checked={data.applicable_programs.length === 0}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setData((prev) => ({ ...prev, applicable_programs: [], program_id: 'all' }));
                                                    }
                                                }}
                                                className="rounded border-zinc-300 text-[#0B3A67] h-3.5 w-3.5"
                                            />
                                            <label htmlFor="create_prog_all" className="text-xs font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                                                All College Programs
                                            </label>
                                        </div>
                                        {programs.map((p) => {
                                            const isChecked = data.applicable_programs.includes(p.id);
                                            return (
                                                <div key={p.id} className="flex items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        id={`create_prog_${p.id}`}
                                                        checked={isChecked}
                                                        onChange={() => {
                                                            const next = isChecked
                                                                ? data.applicable_programs.filter((id) => id !== p.id)
                                                                : [...data.applicable_programs, p.id];
                                                            setData((prev) => ({
                                                                ...prev,
                                                                applicable_programs: next,
                                                                program_id: next.length === 1 ? String(next[0]) : 'all',
                                                            }));
                                                        }}
                                                        className="rounded border-zinc-300 text-[#0B3A67] h-3.5 w-3.5"
                                                    />
                                                    <label htmlFor={`create_prog_${p.id}`} className="text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none flex items-center justify-between w-full">
                                                        <span className="font-bold">{p.code}</span>
                                                        <span className="text-[10px] text-zinc-400 truncate max-w-[150px]">{p.name}</span>
                                                    </label>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="flex flex-col gap-3">
                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                            Designated Reviewer / Approver
                                        </Label>
                                        <select
                                            value={data.approver_id}
                                            onChange={(e) => setData((prev) => ({ ...prev, approver_id: e.target.value, reviewer_id: e.target.value }))}
                                            className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                        >
                                            <option value="">Default (Current Admin)</option>
                                            {reviewers.map((rev) => (
                                                <option key={rev.id} value={String(rev.id)}>
                                                    {rev.name} ({rev.email})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                            Downloadable Template File (Optional)
                                        </Label>
                                        <input
                                            type="file"
                                            onChange={(e) => setData('template_file', e.target.files?.[0] ?? null)}
                                            className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#0B3A67]/10 file:text-[#0B3A67] hover:file:bg-[#0B3A67]/20"
                                        />
                                    </div>

                                    <label className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={data.requires_approval}
                                            onChange={(e) => setData('requires_approval', e.target.checked)}
                                            className="rounded border-zinc-300 text-[#0B3A67] h-4 w-4"
                                        />
                                        Require formal reviewer approval for full compliance
                                    </label>
                                </div>
                            </div>

                            {data.submission_scope === 'custom' && (
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-[#7B1113]">
                                        Select Target Faculty ({data.target_faculty_ids.length} selected)
                                    </Label>
                                    <div className="p-2.5 rounded-xl border border-[#7B1113]/25 bg-rose-50/30 dark:bg-zinc-800/60 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                                        {faculties.map((f) => {
                                            const checked = data.target_faculty_ids.includes(f.id);
                                            return (
                                                <label key={f.id} className="flex items-center gap-2 text-xs cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() => {
                                                            const next = checked
                                                                ? data.target_faculty_ids.filter((id) => id !== f.id)
                                                                : [...data.target_faculty_ids, f.id];
                                                            setData('target_faculty_ids', next);
                                                        }}
                                                        className="rounded border-zinc-300 text-[#7B1113] h-3.5 w-3.5"
                                                    />
                                                    <span className="truncate font-medium">
                                                        {f.last_name}, {f.first_name}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Open Date
                                    </Label>
                                    <Input
                                        type="datetime-local"
                                        value={data.open_date}
                                        onChange={(e) => setData('open_date', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Due Date *
                                    </Label>
                                    <Input
                                        type="datetime-local"
                                        value={data.due_date}
                                        onChange={(e) => setData('due_date', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Grace Period (Days)
                                    </Label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={data.grace_period_days}
                                        onChange={(e) => setData('grace_period_days', parseInt(e.target.value || '0', 10))}
                                        className="rounded-xl text-xs"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Accepted Formats
                                    </Label>
                                    <Input
                                        placeholder="pdf,docx,xlsx"
                                        value={data.required_file_types}
                                        onChange={(e) => setData('required_file_types', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Max File Size (MB)
                                    </Label>
                                    <Input
                                        type="number"
                                        min="1"
                                        max="200"
                                        value={data.max_file_size_mb}
                                        onChange={(e) => setData('max_file_size_mb', parseInt(e.target.value || '25', 10))}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Naming Convention
                                    </Label>
                                    <Input
                                        placeholder="e.g. TOS_[Course]_[LastName]"
                                        value={data.naming_convention}
                                        onChange={(e) => setData('naming_convention', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>
                            </div>

                            <DialogFooter className="mt-4 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setIsCreateOpen(false)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={processing}
                                    className="bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white font-bold rounded-xl text-xs px-5 shadow-xs"
                                >
                                    {processing ? 'Generating Obligations...' : 'Create Requirement & Notify'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Edit Requirement Folder Modal */}
                <Dialog open={!!editingFolder} onOpenChange={(open) => !open && setEditingFolder(null)}>
                    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-zinc-900 rounded-3xl p-6">
                        <DialogHeader>
                            <DialogTitle className="text-xl font-black text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                                <Edit className="w-5 h-5 text-[#0B3A67]" />
                                Edit Requirement Folder
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500">
                                Update requirement configuration, submission scope, ISO control link, and compliance policies.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={handleEditSubmit} className="flex flex-col gap-4 mt-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Folder Name *
                                    </Label>
                                    <Input
                                        placeholder="e.g. TOS/TQ, Syllabi, IPCR"
                                        value={editData.title}
                                        onChange={(e) => setEditData('title', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                    {editErrors.title && (
                                        <p className="text-[11px] text-rose-500 font-semibold">{editErrors.title}</p>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Document / Short Code *
                                    </Label>
                                    <Input
                                        placeholder="e.g. TOS, SYLLABUS, IPCR"
                                        value={editData.document_type}
                                        onChange={(e) => setEditData('document_type', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                    {editErrors.document_type && (
                                        <p className="text-[11px] text-rose-500 font-semibold">{editErrors.document_type}</p>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-[#0B3A67]">Submission Scope</Label>
                                    <select
                                        value={editData.submission_scope}
                                        onChange={(e) => setEditData('submission_scope', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none"
                                    >
                                        <option value="per_faculty">Per Faculty</option>
                                        <option value="per_course">Per Distinct Course Handled</option>
                                        <option value="per_section">Per Course Section</option>
                                        <option value="custom">Custom Assigned</option>
                                    </select>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">Exam Period</Label>
                                    <select
                                        value={editData.exam_period}
                                        onChange={(e) => setEditData('exam_period', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    >
                                        <option value="Whole Semester">Whole Semester</option>
                                        <option value="Prelim">Prelim</option>
                                        <option value="Midterm">Midterm</option>
                                        <option value="Final">Final</option>
                                    </select>
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">ISO Document Link</Label>
                                    <select
                                        value={editData.qms_document_id}
                                        onChange={(e) => setEditData('qms_document_id', e.target.value)}
                                        className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                    >
                                        <option value="">None</option>
                                        {qmsDocuments.map((doc) => (
                                            <option key={doc.id} value={String(doc.id)}>
                                                {doc.document_code} ({doc.revision_number})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Category *
                                </Label>
                                <select
                                    value={editData.category}
                                    onChange={(e) => setEditData('category', e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                >
                                    <option value="Teaching and Learning Requirements">Teaching and Learning Requirements</option>
                                    <option value="Workload and Assignments">Workload and Assignments</option>
                                    <option value="Course Documents">Course Documents</option>
                                    <option value="Grading and Assessment">Grading and Assessment</option>
                                    <option value="Performance Evaluation">Performance Evaluation</option>
                                    <option value="Research and Extension">Research and Extension</option>
                                </select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                    Description &amp; Instructions
                                </Label>
                                <textarea
                                    rows={2}
                                    placeholder="Provide detailed submission instructions and guidelines..."
                                    value={editData.description}
                                    onChange={(e) => setEditData('description', e.target.value)}
                                    className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Applicable Programs (Multiple Select)
                                    </Label>
                                    <div className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/60 flex flex-col gap-2 max-h-36 overflow-y-auto">
                                        <div className="flex items-center gap-2 pb-1.5 border-b border-zinc-200/80 dark:border-zinc-700">
                                            <input
                                                type="checkbox"
                                                id="edit_prog_all"
                                                checked={editData.applicable_programs.length === 0}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setEditData((prev) => ({ ...prev, applicable_programs: [], program_id: 'all' }));
                                                    }
                                                }}
                                                className="rounded border-zinc-300 text-[#0B3A67] h-3.5 w-3.5"
                                            />
                                            <label htmlFor="edit_prog_all" className="text-xs font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer select-none">
                                                All College Programs
                                            </label>
                                        </div>
                                        {programs.map((p) => {
                                            const isChecked = editData.applicable_programs.includes(p.id);
                                            return (
                                                <div key={p.id} className="flex items-center gap-2">
                                                    <input
                                                        type="checkbox"
                                                        id={`edit_prog_${p.id}`}
                                                        checked={isChecked}
                                                        onChange={() => {
                                                            const next = isChecked
                                                                ? editData.applicable_programs.filter((id) => id !== p.id)
                                                                : [...editData.applicable_programs, p.id];
                                                            setEditData((prev) => ({
                                                                ...prev,
                                                                applicable_programs: next,
                                                                program_id: next.length === 1 ? String(next[0]) : 'all',
                                                            }));
                                                        }}
                                                        className="rounded border-zinc-300 text-[#0B3A67] h-3.5 w-3.5"
                                                    />
                                                    <label htmlFor={`edit_prog_${p.id}`} className="text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none flex items-center justify-between w-full">
                                                        <span className="font-bold">{p.code}</span>
                                                        <span className="text-[10px] text-zinc-400 truncate max-w-[150px]">{p.name}</span>
                                                    </label>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="flex flex-col gap-3">
                                    <div className="flex flex-col gap-1.5">
                                        <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                            Status
                                        </Label>
                                        <select
                                            value={editData.status}
                                            onChange={(e) => setEditData('status', e.target.value)}
                                            className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-medium focus:outline-none"
                                        >
                                            <option value="Open">Open</option>
                                            <option value="Draft">Draft</option>
                                            <option value="Closed">Closed</option>
                                            <option value="Archived">Archived</option>
                                        </select>
                                    </div>

                                    <label className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={editData.requires_approval}
                                            onChange={(e) => setEditData('requires_approval', e.target.checked)}
                                            className="rounded border-zinc-300 text-[#0B3A67] h-4 w-4"
                                        />
                                        Require formal reviewer approval
                                    </label>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Open Date
                                    </Label>
                                    <Input
                                        type="datetime-local"
                                        value={editData.open_date}
                                        onChange={(e) => setEditData('open_date', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Due Date *
                                    </Label>
                                    <Input
                                        type="datetime-local"
                                        value={editData.due_date}
                                        onChange={(e) => setEditData('due_date', e.target.value)}
                                        required
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Grace Period (Days)
                                    </Label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={editData.grace_period_days}
                                        onChange={(e) => setEditData('grace_period_days', parseInt(e.target.value || '0', 10))}
                                        className="rounded-xl text-xs"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Required File Types
                                    </Label>
                                    <Input
                                        placeholder="pdf,docx,xlsx"
                                        value={editData.required_file_types}
                                        onChange={(e) => setEditData('required_file_types', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Max Size (MB)
                                    </Label>
                                    <Input
                                        type="number"
                                        min="1"
                                        max="200"
                                        value={editData.max_file_size_mb}
                                        onChange={(e) => setEditData('max_file_size_mb', parseInt(e.target.value || '25', 10))}
                                        className="rounded-xl text-xs"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                        Naming Convention
                                    </Label>
                                    <Input
                                        placeholder="e.g. TOS_[Course]_[LastName]"
                                        value={editData.naming_convention}
                                        onChange={(e) => setEditData('naming_convention', e.target.value)}
                                        className="rounded-xl text-xs"
                                    />
                                </div>
                            </div>

                            <DialogFooter className="mt-4 gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setEditingFolder(null)}
                                    className="rounded-xl text-xs font-bold"
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={editProcessing}
                                    className="bg-gradient-to-r from-[#0B3A67] to-[#7B1113] hover:opacity-95 text-white font-bold rounded-xl text-xs px-5 shadow-xs"
                                >
                                    {editProcessing ? 'Saving & Syncing...' : 'Save Changes'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Delete Requirement Confirmation Modal */}
                <DeleteConfirmDialog
                    open={!!deletingFolder}
                    onOpenChange={(open) => !open && setDeletingFolder(null)}
                    title="Delete Requirement Folder"
                    description="Are you sure you want to delete this requirement folder? All associated faculty submissions and uploaded files will be permanently deleted."
                    itemName={deletingFolder?.title}
                    confirmLabel="Delete Requirement"
                    onConfirm={confirmDeleteRequirement}
                    isDeleting={isDeleting}
                />

                {/* Formal Printable PDF / DOCX Export Modal */}
                <RequirementExportModal
                    open={!!exportingFolder}
                    onOpenChange={(open) => !open && setExportingFolder(null)}
                    requirementId={exportingFolder?.id ?? null}
                    requirementTitle={exportingFolder?.title}
                />
            </div>
        </AppLayout>
    );
}
