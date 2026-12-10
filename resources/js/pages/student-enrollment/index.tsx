import React, { useState } from 'react';
import AppLayout from '@/layouts/app-layout';
import { type BreadcrumbItem } from '@/types';
import { Head, router } from '@inertiajs/react';
import {
    Users,
    Upload,
    History,
    Search,
    AlertTriangle,
    CheckCircle2,
    FileSpreadsheet,
    Building2,
    MapPin,
    Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

const breadcrumbs: BreadcrumbItem[] = [
    { title: 'Academic Structure', href: '/student-enrollment' },
    { title: 'Student Enrollment', href: '/student-enrollment' },
];

interface AcademicPeriodOption {
    id: number;
    code?: string;
    academic_year: string;
    semester: string;
    is_current?: boolean;
}

interface CollegeOption {
    id: number;
    code: string;
    acronym?: string;
    name: string;
}

interface ProgramOption {
    id: number;
    code: string;
    name: string;
    college_id?: number;
}

interface RosterRow {
    id: number;
    idno: string;
    gender: string;
    birthdate: string | null;
    age_at_export: number | null;
    campus: string;
    effective_campus: string;
    confirmed_campus: string | null;
    college_code: string;
    program_code: string;
    course_label: string;
    year_level: number;
    is_missing_in_latest_import: boolean;
    has_cross_campus_conflict: boolean;
}

interface BreakdownRow {
    course_label: string;
    program_code: string;
    campus: string;
    college_code: string;
    by_year: Record<number, number>;
    total: number;
}

interface ImportHistoryRow {
    id: number;
    file_name: string;
    campus: string;
    period_label: string;
    uploader_name: string;
    published_at: string;
    total_rows: number;
    new_students_count: number;
    new_enrollments_count: number;
    updated_count: number;
    duplicate_count: number;
    error_count: number;
    missing_from_file_count: number;
    cross_campus_conflict_count: number;
    period_mismatch: boolean;
    campus_mismatch: boolean;
}

interface Props {
    academicPeriods: AcademicPeriodOption[];
    colleges: CollegeOption[];
    programs: ProgramOption[];
    courseLabels: string[];
    roster: RosterRow[];
    totalFilteredCount: number;
    courseBreakdown: BreakdownRow[];
    imports: ImportHistoryRow[];
    metrics: {
        dssc_total: number;
        main_campus: number;
        sta_cruz_campus: number;
        cross_campus_conflicts: number;
        missing_discrepancies: number;
    };
    permissions: {
        can_import: boolean;
        can_view_birthdates: boolean;
    };
    filters: {
        academic_period_id: string;
        campus: string;
        college_id: string;
        program_id: string;
        course_label: string;
        year_level: string;
        search: string;
    };
}

export default function StudentEnrollmentIndex({
    academicPeriods = [],
    colleges = [],
    programs = [],
    courseLabels = [],
    roster = [],
    totalFilteredCount = 0,
    courseBreakdown = [],
    imports = [],
    metrics,
    permissions,
    filters,
}: Props) {
    const [activeTab, setActiveTab] = useState<'roster' | 'import' | 'history'>('roster');
    const [searchTerm, setSearchTerm] = useState(filters.search || '');

    // Import wizard state
    const [importPeriodId, setImportPeriodId] = useState(
        filters.academic_period_id || String(academicPeriods[0]?.id || '')
    );
    const [importCampus, setImportCampus] = useState<'Main Campus' | 'Sta. Cruz Campus' | 'Combined'>('Main Campus');
    const [importFile, setImportFile] = useState<File | null>(null);
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const [previewData, setPreviewData] = useState<any | null>(null);

    const applyFilter = (overrides: Partial<Props['filters']>) => {
        router.get(
            '/student-enrollment',
            {
                ...filters,
                search: searchTerm,
                ...overrides,
            },
            { preserveState: true, preserveScroll: true }
        );
    };

    const handlePreviewCsv = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!importFile || !importPeriodId) return;

        setIsPreviewing(true);
        setPreviewError(null);
        setPreviewData(null);

        try {
            const formData = new FormData();
            formData.append('academic_period_id', importPeriodId);
            formData.append('campus', importCampus);
            formData.append('file', importFile);

            const csrfToken =
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

            const res = await fetch('/student-enrollment/preview-csv', {
                method: 'POST',
                headers: {
                    'X-CSRF-TOKEN': csrfToken,
                    Accept: 'application/json',
                },
                body: formData,
            });
            const json = await res.json();
            if (!res.ok || !json.ok) {
                setPreviewError(json.fatal_error || json.message || 'Failed to validate CSV file.');
            } else {
                setPreviewData(json);
            }
        } catch {
            setPreviewError('Network error while validating CSV file.');
        } finally {
            setIsPreviewing(false);
        }
    };

    const handlePublishImport = () => {
        if (!previewData?.preview_token) return;
        setIsPublishing(true);
        router.post(
            '/student-enrollment/publish-import',
            { preview_token: previewData.preview_token },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setPreviewData(null);
                    setImportFile(null);
                    setActiveTab('roster');
                },
                onFinish: () => setIsPublishing(false),
            }
        );
    };

    const handleConfirmCampus = (enrollmentId: number, campus: 'Main Campus' | 'Sta. Cruz Campus') => {
        router.post(
            `/student-enrollment/${enrollmentId}/confirm-campus`,
            { confirmed_campus: campus },
            { preserveScroll: true }
        );
    };

    return (
        <AppLayout breadcrumbs={breadcrumbs}>
            <Head title="Student Enrollment - Academic Structure" />

            <div className="flex flex-col gap-5 p-4 sm:p-6 max-w-[1600px] mx-auto w-full font-['Poppins']">
                {/* Header Banner */}
                <div className="rounded-2xl bg-gradient-to-r from-[#0B3A67] via-[#2A284C] to-[#7B1113] px-5 py-4 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                        <div className="h-11 w-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                            <Users className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                                Student Enrollment
                            </h1>
                            <p className="text-xs font-medium text-white/80 mt-0.5">
                                Term enrollment roster by campus, college, program, course label, and year level.
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {permissions.can_import && (
                            <button
                                type="button"
                                onClick={() => setActiveTab('import')}
                                className="inline-flex h-10 items-center gap-2 px-4 text-xs font-bold text-[#0B3A67] bg-white hover:bg-white/95 rounded-xl shadow-xs cursor-pointer"
                            >
                                <Upload className="w-4 h-4" />
                                <span>Import CSV</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Sub-navigation Tabs */}
                <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
                    {(
                        [
                            { key: 'roster', label: 'Term Roster', icon: Users },
                            ...(permissions.can_import ? [{ key: 'import', label: 'Import CSV', icon: Upload }] : []),
                            { key: 'history', label: `Import History (${imports.length})`, icon: History },
                        ] as const
                    ).map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setActiveTab(tab.key as 'roster' | 'import' | 'history')}
                                className={cn(
                                    'inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer',
                                    isActive
                                        ? 'bg-gradient-to-r from-[#0B3A67] via-[#3A2246] to-[#7B1113] text-white shadow-sm'
                                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                                )}
                            >
                                <Icon className="w-4 h-4" />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* TAB 1: TERM ROSTER */}
                {activeTab === 'roster' && (
                    <div className="space-y-5">
                        {/* KPI Cards */}
                        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
                            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">DSSC-Wide Total</span>
                                <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">{metrics.dssc_total.toLocaleString()}</p>
                                <span className="text-[11px] text-slate-400">Unique students</span>
                            </div>
                            <div className="rounded-xl border border-sky-200/80 dark:border-sky-900 bg-sky-50/40 dark:bg-sky-950/20 p-4 shadow-2xs">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B3A67] dark:text-sky-400">Main Campus</span>
                                <p className="mt-1 text-2xl font-black text-[#0B3A67] dark:text-sky-300">{metrics.main_campus.toLocaleString()}</p>
                                <span className="text-[11px] text-slate-500">Digos Main</span>
                            </div>
                            <div className="rounded-xl border border-rose-200/80 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 p-4 shadow-2xs">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8B1E3F] dark:text-rose-300">Sta. Cruz Campus</span>
                                <p className="mt-1 text-2xl font-black text-[#8B1E3F] dark:text-rose-300">{metrics.sta_cruz_campus.toLocaleString()}</p>
                                <span className="text-[11px] text-slate-500">Extension Campus</span>
                            </div>
                            <div className="rounded-xl border border-amber-200/80 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20 p-4 shadow-2xs">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">Campus Conflicts</span>
                                <p className="mt-1 text-2xl font-black text-amber-800 dark:text-amber-300">{metrics.cross_campus_conflicts}</p>
                                <span className="text-[11px] text-slate-500">Needs Registrar review</span>
                            </div>
                            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Missing in Latest CSV</span>
                                <p className="mt-1 text-2xl font-black text-slate-700 dark:text-slate-200">{metrics.missing_discrepancies}</p>
                                <span className="text-[11px] text-slate-400">Retained &amp; flagged</span>
                            </div>
                        </div>

                        {/* Filter Bar: Academic Period -> Campus -> College -> Program -> Course Label -> Year Level */}
                        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs flex flex-wrap items-center gap-2.5">
                            <select
                                value={filters.academic_period_id}
                                onChange={(e) => applyFilter({ academic_period_id: e.target.value })}
                                aria-label="Academic Period"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                {academicPeriods.map((p) => (
                                    <option key={p.id} value={String(p.id)}>
                                        {p.academic_year} · {p.semester}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={filters.campus}
                                onChange={(e) => applyFilter({ campus: e.target.value })}
                                aria-label="Campus"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                <option value="all">All Campuses</option>
                                <option value="Main Campus">Main Campus</option>
                                <option value="Sta. Cruz Campus">Sta. Cruz Campus</option>
                            </select>

                            <select
                                value={filters.college_id}
                                onChange={(e) => applyFilter({ college_id: e.target.value })}
                                aria-label="College"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                <option value="all">All Colleges</option>
                                {colleges.map((c) => (
                                    <option key={c.id} value={String(c.id)}>
                                        {c.acronym || c.code}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={filters.program_id}
                                onChange={(e) => applyFilter({ program_id: e.target.value })}
                                aria-label="Program"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                <option value="all">All Programs</option>
                                {programs.map((p) => (
                                    <option key={p.id} value={String(p.id)}>
                                        {p.code}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={filters.course_label}
                                onChange={(e) => applyFilter({ course_label: e.target.value })}
                                aria-label="Course Label"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                <option value="all">All Course Labels</option>
                                {courseLabels.map((lbl) => (
                                    <option key={lbl} value={lbl}>
                                        {lbl}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={filters.year_level}
                                onChange={(e) => applyFilter({ year_level: e.target.value })}
                                aria-label="Year Level"
                                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-background px-2.5 text-xs font-semibold"
                            >
                                <option value="all">All Year Levels</option>
                                <option value="1">1st Year</option>
                                <option value="2">2nd Year</option>
                                <option value="3">3rd Year</option>
                                <option value="4">4th Year</option>
                            </select>

                            <div className="relative flex-1 min-w-[180px]">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && applyFilter({ search: searchTerm })}
                                    placeholder="Search IDNO or course..."
                                    className="h-9 pl-8 text-xs"
                                />
                            </div>
                        </div>

                        {/* Breakdown Matrix by Course Label & Year Level */}
                        {courseBreakdown.length > 0 && (
                            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                                        Enrollment Breakdown by Campus, Course &amp; Year Level
                                    </h3>
                                    <span className="text-[11px] font-semibold text-slate-500">
                                        {totalFilteredCount.toLocaleString()} matching record(s)
                                    </span>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-500">
                                                <th className="py-2.5 px-4">Campus</th>
                                                <th className="py-2.5 px-4">College</th>
                                                <th className="py-2.5 px-4">Course Label</th>
                                                <th className="py-2.5 px-3 text-center">1st Yr</th>
                                                <th className="py-2.5 px-3 text-center">2nd Yr</th>
                                                <th className="py-2.5 px-3 text-center">3rd Yr</th>
                                                <th className="py-2.5 px-3 text-center">4th Yr</th>
                                                <th className="py-2.5 px-4 text-right">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                            {courseBreakdown.map((row) => (
                                                <tr key={`${row.campus}-${row.course_label}`} className="hover:bg-slate-50/70">
                                                    <td className="py-2.5 px-4 font-semibold">{row.campus}</td>
                                                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{row.college_code}</td>
                                                    <td className="py-2.5 px-4 font-extrabold text-[#0B3A67] dark:text-sky-400">{row.course_label}</td>
                                                    <td className="py-2.5 px-3 text-center">{row.by_year[1] || 0}</td>
                                                    <td className="py-2.5 px-3 text-center">{row.by_year[2] || 0}</td>
                                                    <td className="py-2.5 px-3 text-center">{row.by_year[3] || 0}</td>
                                                    <td className="py-2.5 px-3 text-center">{row.by_year[4] || 0}</td>
                                                    <td className="py-2.5 px-4 text-right font-black">{row.total}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Roster Table */}
                        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-500">
                                            <th className="py-3 px-4">IDNO</th>
                                            <th className="py-3 px-3">Gender</th>
                                            {permissions.can_view_birthdates && <th className="py-3 px-3">Birthdate</th>}
                                            <th className="py-3 px-3">Age at Export</th>
                                            <th className="py-3 px-3">Campus</th>
                                            <th className="py-3 px-3">College</th>
                                            <th className="py-3 px-3">Course</th>
                                            <th className="py-3 px-3 text-center">Year Level</th>
                                            <th className="py-3 px-4">Flags / Review</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {roster.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={permissions.can_view_birthdates ? 9 : 8}
                                                    className="py-10 text-center text-slate-400 italic"
                                                >
                                                    No student enrollment records found for the selected term and filters.
                                                </td>
                                            </tr>
                                        ) : (
                                            roster.map((row) => (
                                                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                                                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                                                        {row.idno}
                                                    </td>
                                                    <td className="py-2.5 px-3">{row.gender}</td>
                                                    {permissions.can_view_birthdates && (
                                                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                                                            {row.birthdate || '—'}
                                                        </td>
                                                    )}
                                                    <td className="py-2.5 px-3">{row.age_at_export ?? '—'}</td>
                                                    <td className="py-2.5 px-3 font-semibold">{row.effective_campus}</td>
                                                    <td className="py-2.5 px-3">{row.college_code}</td>
                                                    <td className="py-2.5 px-3 font-bold text-[#0B3A67] dark:text-sky-400">
                                                        {row.course_label}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-center font-bold">Year {row.year_level}</td>
                                                    <td className="py-2.5 px-4">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {row.has_cross_campus_conflict && !row.confirmed_campus && (
                                                                <>
                                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                                                        Cross-Campus Conflict
                                                                    </span>
                                                                    {permissions.can_import && (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleConfirmCampus(row.id, 'Main Campus')}
                                                                                className="px-2 py-0.5 rounded bg-[#0B3A67] text-white text-[10px] font-bold cursor-pointer"
                                                                            >
                                                                                Confirm Main
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleConfirmCampus(row.id, 'Sta. Cruz Campus')}
                                                                                className="px-2 py-0.5 rounded bg-[#8B1E3F] text-white text-[10px] font-bold cursor-pointer"
                                                                            >
                                                                                Confirm Sta. Cruz
                                                                            </button>
                                                                        </>
                                                                    )}
                                                                </>
                                                            )}
                                                            {row.is_missing_in_latest_import && (
                                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                                                    Absent in latest CSV
                                                                </span>
                                                            )}
                                                            {!row.has_cross_campus_conflict && !row.is_missing_in_latest_import && (
                                                                <span className="text-emerald-600 text-[11px] font-semibold">OK</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}

                {/* TAB 2: IMPORT CSV WIZARD */}
                {activeTab === 'import' && permissions.can_import && (
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xs space-y-6">
                        <div>
                            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                                Import Registrar Enrollment CSV
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Automatically detects the header row starting with <strong>IDNO</strong>, parses{' '}
                                <code>d/m/Y</code> birthdates, segregates course labels (e.g. <code>BSIS</code>,{' '}
                                <code>BSIT</code>, <code>BSIT-SC</code>), and validates before publishing.
                            </p>
                        </div>

                        <form onSubmit={handlePreviewCsv} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-bold">Academic Period</Label>
                                <select
                                    value={importPeriodId}
                                    onChange={(e) => setImportPeriodId(e.target.value)}
                                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-background px-3 text-xs font-semibold"
                                    required
                                >
                                    {academicPeriods.map((p) => (
                                        <option key={p.id} value={String(p.id)}>
                                            {p.academic_year} · {p.semester}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-bold">Campus</Label>
                                <select
                                    value={importCampus}
                                    onChange={(e) =>
                                        setImportCampus(e.target.value as 'Main Campus' | 'Sta. Cruz Campus' | 'Combined')
                                    }
                                    className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-background px-3 text-xs font-semibold"
                                >
                                    <option value="Main Campus">Main Campus</option>
                                    <option value="Sta. Cruz Campus">Sta. Cruz Campus</option>
                                    <option value="Combined">Combined (Campus column per row)</option>
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-bold">CSV Report File</Label>
                                <Input
                                    type="file"
                                    accept=".csv,.txt"
                                    onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                                    className="h-10 text-xs"
                                    required
                                />
                            </div>

                            <Button
                                type="submit"
                                disabled={isPreviewing || !importFile}
                                className="h-10 bg-[#0B3A67] hover:bg-[#092d50] text-white font-bold text-xs rounded-xl"
                            >
                                {isPreviewing ? (
                                    <>
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                        Validating...
                                    </>
                                ) : (
                                    <>
                                        <FileSpreadsheet className="w-4 h-4 mr-2" />
                                        Preview &amp; Validate
                                    </>
                                )}
                            </Button>
                        </form>

                        {previewError && (
                            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-800 flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                <span>{previewError}</span>
                            </div>
                        )}

                        {previewData && (
                            <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-5">
                                {(previewData.period_mismatch || previewData.campus_mismatch) && (
                                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                                        <div className="font-bold flex items-center gap-1.5">
                                            <AlertTriangle className="w-4 h-4 text-amber-600" />
                                            Report Heading Mismatch Detected
                                        </div>
                                        {previewData.period_mismatch && (
                                            <p>
                                                Detected term in file heading: <strong>{previewData.detected_period_label}</strong>{' '}
                                                (selected: <strong>{previewData.selected_period}</strong>).
                                            </p>
                                        )}
                                        {previewData.campus_mismatch && (
                                            <p>
                                                Detected campus in file heading: <strong>{previewData.detected_campus_label}</strong>{' '}
                                                (selected: <strong>{previewData.selected_campus}</strong>).
                                            </p>
                                        )}
                                    </div>
                                )}

                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
                                    {[
                                        { label: 'New Students', value: previewData.counts.new_students, color: 'text-emerald-700' },
                                        { label: 'New Term Records', value: previewData.counts.new_term_records, color: 'text-[#0B3A67]' },
                                        { label: 'Updates', value: previewData.counts.updates, color: 'text-blue-700' },
                                        { label: 'Duplicates', value: previewData.counts.duplicates, color: 'text-slate-600' },
                                        { label: 'Errors', value: previewData.counts.errors, color: 'text-rose-700' },
                                        { label: 'Campus Conflicts', value: previewData.counts.cross_campus_conflicts, color: 'text-amber-700' },
                                        { label: 'Missing from File', value: previewData.counts.missing_from_file, color: 'text-slate-600' },
                                    ].map((stat) => (
                                        <div key={stat.label} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                                            <div className={`text-xl font-black ${stat.color}`}>{stat.value}</div>
                                            <div className="text-[10px] font-bold uppercase text-slate-500 mt-0.5">{stat.label}</div>
                                        </div>
                                    ))}
                                </div>

                                {previewData.errors?.length > 0 && (
                                    <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-2">
                                        <h4 className="text-xs font-extrabold text-rose-800">
                                            Validation Errors ({previewData.counts.errors})
                                        </h4>
                                        <ul className="space-y-1 text-xs text-rose-700 max-h-40 overflow-y-auto">
                                            {previewData.errors.map((err: any, i: number) => (
                                                <li key={i}>
                                                    <strong>Row {err.row}</strong> ({err.idno}): {err.reason}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                {previewData.changes?.length > 0 && (
                                    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2">
                                        <h4 className="text-xs font-extrabold text-blue-800">
                                            Program / Year-Level Changes ({previewData.counts.updates})
                                        </h4>
                                        <ul className="space-y-1 text-xs text-blue-700 max-h-36 overflow-y-auto">
                                            {previewData.changes.map((ch: any, i: number) => (
                                                <li key={i}>
                                                    <strong>Row {ch.row}</strong> ({ch.idno}): {ch.summary}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                <div className="flex items-center justify-end gap-3 pt-2">
                                    <Button type="button" variant="outline" onClick={() => setPreviewData(null)}>
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        disabled={isPublishing || previewData.counts.valid_rows === 0}
                                        onClick={handlePublishImport}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                                    >
                                        <CheckCircle2 className="w-4 h-4 mr-1.5" />
                                        {isPublishing
                                            ? 'Publishing...'
                                            : `Confirm & Publish (${previewData.counts.valid_rows} valid rows)`}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 3: IMPORT HISTORY */}
                {activeTab === 'history' && (
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-500">
                                        <th className="py-3 px-4">File Name</th>
                                        <th className="py-3 px-3">Academic Period</th>
                                        <th className="py-3 px-3">Campus</th>
                                        <th className="py-3 px-3">Uploaded By</th>
                                        <th className="py-3 px-3">Timestamp</th>
                                        <th className="py-3 px-3 text-center">Total</th>
                                        <th className="py-3 px-3 text-center">New</th>
                                        <th className="py-3 px-3 text-center">Updated</th>
                                        <th className="py-3 px-3 text-center">Dupes</th>
                                        <th className="py-3 px-3 text-center">Errors</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {imports.length === 0 ? (
                                        <tr>
                                            <td colSpan={10} className="py-10 text-center text-slate-400 italic">
                                                No enrollment CSV imports published yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        imports.map((imp) => (
                                            <tr key={imp.id} className="hover:bg-slate-50/70">
                                                <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">{imp.file_name}</td>
                                                <td className="py-2.5 px-3">{imp.period_label}</td>
                                                <td className="py-2.5 px-3 font-semibold">{imp.campus}</td>
                                                <td className="py-2.5 px-3">{imp.uploader_name}</td>
                                                <td className="py-2.5 px-3 text-slate-500">{imp.published_at}</td>
                                                <td className="py-2.5 px-3 text-center font-bold">{imp.total_rows}</td>
                                                <td className="py-2.5 px-3 text-center text-emerald-700 font-bold">{imp.new_enrollments_count}</td>
                                                <td className="py-2.5 px-3 text-center text-blue-700 font-bold">{imp.updated_count}</td>
                                                <td className="py-2.5 px-3 text-center text-slate-500">{imp.duplicate_count}</td>
                                                <td className="py-2.5 px-3 text-center text-rose-600 font-bold">{imp.error_count}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </AppLayout>
    );
}
