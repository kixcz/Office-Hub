import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileDown, Loader2, Plus, X } from 'lucide-react';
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

interface ExamItem {
    id: number;
    course_code: string;
    course_title: string;
    section: string;
    exam_type: string;
    component_type?: string;
    exam_date: string;
    start_time: string;
    end_time: string;
    room_name: string;
    proctor_name?: string;
    status: string;
    attendance_count?: number;
    remarks?: string;
    faculty?: { first_name: string; last_name: string };
    program?: { id: number; code: string; name: string };
}

interface ProgramItem {
    id: number;
    code: string;
    name: string;
}

interface SignatoryRow {
    id: string;
    role: string;
    name: string;
}

const COLUMN_OPTIONS = [
    { key: 'exam_date', label: 'Date' },
    { key: 'faculty', label: 'Faculty / Proctor' },
    { key: 'time_range', label: 'Time' },
    { key: 'component_type', label: 'Exam Type' },
    { key: 'course', label: 'Course' },
    { key: 'status', label: 'Status' },
    { key: 'section', label: 'Section' },
    { key: 'remarks', label: 'Remarks' },
    { key: 'room_name', label: 'Room' },
    { key: 'attendance', label: 'Attendance' },
    { key: 'signature', label: 'Signature' },
] as const;

const COLUMN_DISPLAY_ORDER = [
    'exam_date',
    'time_range',
    'course',
    'component_type',
    'section',
    'room_name',
    'faculty',
    'status',
    'attendance',
    'remarks',
    'signature',
] as const;

const SIGNATORY_ROLES = ['Prepared by', 'Noted by', 'Approved by', 'Checked by', 'Verified by'];

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    exams: ExamItem[];
    programs: ProgramItem[];
    academicPeriodLabel: string;
    initialProgramId?: string;
    initialExamType?: string;
    collegeName?: string;
    collegeLogoUrl?: string;
}

function formatTime(t?: string): string {
    if (!t) {
        return '';
    }
    const [hStr, mStr] = t.split(':');
    const h = Number(hStr);
    if (Number.isNaN(h)) {
        return t;
    }
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${mStr || '00'} ${ampm}`;
}

function formatDate(d?: string): string {
    if (!d) {
        return '—';
    }
    const parsed = new Date(`${d.slice(0, 10)}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
        return d;
    }
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getDefaultHeadingForExamType(examType: string): string {
    if (examType === 'Final') {
        return 'FINAL EXAMINATION MONITORING';
    }
    if (examType === 'Midterm') {
        return 'MIDTERM EXAMINATION MONITORING';
    }
    if (examType === 'Preliminary' || examType === 'Prelim') {
        return 'PRELIMINARY EXAMINATION MONITORING';
    }
    return 'EXAMINATION MONITORING';
}

export function ExamMonitoringExportModal({
    open,
    onOpenChange,
    exams,
    programs,
    academicPeriodLabel,
    initialProgramId = 'all',
    initialExamType = 'all',
    collegeName,
    collegeLogoUrl,
}: Props) {
    const resolvedCollegeName = collegeName || 'College of Information and Digital Sciences';
    const resolvedCollegeLogoUrl = collegeLogoUrl || '/CIDS_Logo.png';
    const [documentTitle, setDocumentTitle] = useState(getDefaultHeadingForExamType(initialExamType));
    const [programFilter, setProgramFilter] = useState<string>(initialProgramId || 'all');
    const [examTypeFilter, setExamTypeFilter] = useState<string>(initialExamType || 'all');

    useEffect(() => {
        if (open) {
            const nextExamType = initialExamType || 'all';
            setExamTypeFilter(nextExamType);
            setDocumentTitle(getDefaultHeadingForExamType(nextExamType));
            setProgramFilter(initialProgramId || 'all');
        }
    }, [open, initialExamType, initialProgramId]);
    const [paperSize, setPaperSize] = useState<'a4' | 'letter' | 'legal'>('a4');
    const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
    const [zoomMode, setZoomMode] = useState<'fit' | '100' | '85'>('fit');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [selectedColumns, setSelectedColumns] = useState<string[]>([
        'exam_date',
        'time_range',
        'course',
        'component_type',
        'section',
        'room_name',
        'faculty',
        'status',
        'remarks',
    ]);
    const [signatories, setSignatories] = useState<SignatoryRow[]>([
        { id: 'sig-1', role: 'Prepared by', name: '' },
    ]);
    const [isExportingPdf, setIsExportingPdf] = useState(false);

    const filteredExams = useMemo(() => {
        return exams.filter((ex) => {
            if (programFilter !== 'all' && String(ex.program?.id ?? '') !== programFilter) {
                return false;
            }
            if (examTypeFilter !== 'all' && ex.exam_type !== examTypeFilter) {
                return false;
            }
            return true;
        });
    }, [exams, programFilter, examTypeFilter]);

    const rowsPerPage = orientation === 'landscape' ? 8 : 12;
    const totalPages = Math.max(1, Math.ceil(filteredExams.length / rowsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const paginatedExams = useMemo(() => {
        const start = (safePage - 1) * rowsPerPage;
        return filteredExams.slice(start, start + rowsPerPage);
    }, [filteredExams, safePage, rowsPerPage]);

    const selectedProgramCode = useMemo(() => {
        if (programFilter === 'all') {
            return 'All Programs';
        }
        const p = programs.find((pr) => String(pr.id) === programFilter);
        return p ? p.code : 'Selected Program';
    }, [programFilter, programs]);

    const activeCols = useMemo(() => {
        return COLUMN_DISPLAY_ORDER.filter((key) => selectedColumns.includes(key)).map((key) => {
            const found = COLUMN_OPTIONS.find((c) => c.key === key);
            return { key, label: found?.label ?? key };
        });
    }, [selectedColumns]);

    const toggleColumn = (key: string) => {
        setSelectedColumns((prev) => {
            if (prev.includes(key)) {
                return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
            }
            return [...prev, key];
        });
    };

    const addSignatory = () => {
        const nextRole = SIGNATORY_ROLES[signatories.length % SIGNATORY_ROLES.length];
        setSignatories((prev) => [...prev, { id: `sig-${Date.now()}`, role: nextRole, name: '' }]);
    };

    const updateSignatory = (id: string, field: 'role' | 'name', value: string) => {
        setSignatories((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
    };

    const removeSignatory = (id: string) => {
        setSignatories((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
    };

    const resolveCell = (ex: ExamItem, key: string): string => {
        switch (key) {
            case 'exam_date':
                return formatDate(ex.exam_date);
            case 'time_range':
                return ex.start_time && ex.end_time ? `${formatTime(ex.start_time)} – ${formatTime(ex.end_time)}` : '—';
            case 'course':
                return `${ex.course_code}${ex.course_title ? ` ${ex.course_title}` : ''}`;
            case 'component_type':
                return ex.component_type && ex.component_type.trim() !== ''
                    ? ex.component_type
                    : /\b(lab|clr|comlab|laboratory)\b/i.test(ex.room_name || '')
                        ? 'Laboratory'
                        : 'Lecture';
            case 'section':
                return ex.section || '—';
            case 'room_name':
                return ex.room_name || 'TBA';
            case 'faculty':
                return ex.faculty ? `${ex.faculty.first_name} ${ex.faculty.last_name}` : ex.proctor_name || 'TBA';
            case 'status':
                return ex.status || 'Scheduled';
            case 'attendance':
                return ex.attendance_count !== undefined && ex.attendance_count !== null ? String(ex.attendance_count) : '—';
            case 'remarks':
                return ex.remarks || '—';
            case 'signature':
                return '';
            default:
                return '—';
        }
    };

    const loadImageAsDataUrl = async (url: string): Promise<string | null> => {
        try {
            const res = await fetch(url);
            if (!res.ok) return null;
            const blob = await res.blob();
            return await new Promise<string | null>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
            });
        } catch {
            return null;
        }
    };

    const handleDownloadPdf = async () => {
        setIsExportingPdf(true);
        try {
            const { jsPDF } = await import('jspdf');
            const autoTableModule = await import('jspdf-autotable');
            const autoTable = (autoTableModule as { default?: unknown }).default ?? autoTableModule;

            const [dsscLogo, collegeLogo] = await Promise.all([
                loadImageAsDataUrl('/DSSC.jpg'),
                loadImageAsDataUrl(resolvedCollegeLogoUrl),
            ]);

            const doc = new jsPDF({ orientation, unit: 'mm', format: paperSize, compress: true });
            const pageW = doc.internal.pageSize.getWidth();
            const pageH = doc.internal.pageSize.getHeight();
            const margin = 14;
            let y = margin;

            if (dsscLogo) {
                doc.addImage(dsscLogo, dsscLogo.startsWith('data:image/png') ? 'PNG' : 'JPEG', margin, y - 1, 15, 15);
            }
            if (collegeLogo) {
                doc.addImage(
                    collegeLogo,
                    collegeLogo.startsWith('data:image/png') ? 'PNG' : 'JPEG',
                    pageW - margin - 15,
                    y - 1,
                    15,
                    15
                );
            }

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(51, 65, 85);
            doc.text('REPUBLIC OF THE PHILIPPINES', pageW / 2, y + 3, { align: 'center' });
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.setTextColor(15, 23, 42);
            doc.text('DAVAO DEL SUR STATE COLLEGE', pageW / 2, y + 8, { align: 'center' });
            doc.setFontSize(10);
            doc.text(resolvedCollegeName, pageW / 2, y + 12.5, { align: 'center' });
            y += 16;

            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.5);
            doc.line(margin, y, pageW - margin, y);
            y += 6.5;

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.setTextColor(15, 23, 42);
            doc.text((documentTitle.trim() || 'EXAMINATION MONITORING').toUpperCase(), pageW / 2, y, { align: 'center' });
            y += 4.8;

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(71, 85, 105);
            doc.text(`${selectedProgramCode} · ${academicPeriodLabel}`, pageW / 2, y, { align: 'center' });
            y += 6;

            (autoTable as (d: unknown, opts: Record<string, unknown>) => void)(doc, {
                startY: y,
                margin: { left: margin, right: margin, bottom: 20 },
                head: [activeCols.map((c) => c.label.toUpperCase())],
                body:
                    filteredExams.length > 0
                        ? filteredExams.map((ex) => activeCols.map((c) => resolveCell(ex, c.key)))
                        : [[{ content: 'No examination records match the selected filters.', colSpan: activeCols.length, styles: { halign: 'center' } }]],
                theme: 'grid',
                styles: {
                    font: 'helvetica',
                    fontSize: activeCols.length > 7 ? 7.5 : 8.5,
                    cellPadding: 2.5,
                    textColor: [30, 41, 59],
                    lineColor: [148, 163, 184],
                    lineWidth: 0.2,
                },
                headStyles: {
                    fillColor: [241, 245, 249],
                    textColor: [15, 23, 42],
                    fontStyle: 'bold',
                    halign: 'center',
                },
            });

            const activeSigs = signatories.filter((s) => s.name.trim() !== '' || s.role.trim() !== '');
            if (activeSigs.length > 0) {
                const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;
                let sigY = lastY + 14;
                if (sigY + 24 > pageH - 14) {
                    doc.addPage();
                    sigY = margin + 10;
                }
                const sigW = (pageW - margin * 2) / activeSigs.length;
                activeSigs.forEach((sig, i) => {
                    const cx = margin + sigW * i + sigW / 2;
                    doc.setDrawColor(51, 65, 85);
                    doc.setLineWidth(0.3);
                    doc.line(cx - 24, sigY, cx + 24, sigY);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(8.5);
                    doc.setTextColor(15, 23, 42);
                    doc.text((sig.name.trim() || '____________________').toUpperCase(), cx, sigY + 4.5, { align: 'center' });
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(7.5);
                    doc.setTextColor(100, 116, 139);
                    doc.text(sig.role, cx, sigY + 8.5, { align: 'center' });
                });
            }

            const totalPdfPages = doc.getNumberOfPages();
            for (let p = 1; p <= totalPdfPages; p++) {
                doc.setPage(p);
                doc.setFont('helvetica', 'italic');
                doc.setFontSize(8);
                doc.setTextColor(100, 116, 139);
                doc.text(`Page ${p} of ${totalPdfPages}`, pageW - margin, pageH - 8, { align: 'right' });
            }

            doc.save(`exam-schedule-${new Date().toISOString().slice(0, 10)}.pdf`);
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handleDownloadDocx = () => {
        const params = new URLSearchParams();
        params.set('document_title', documentTitle);
        params.set('orientation', orientation);
        params.set('program_id', programFilter);
        params.set('exam_type', examTypeFilter);
        if (signatories[0]) {
            params.set('prepared_by', signatories[0].name || 'College Administrator');
            params.set('prepared_by_title', signatories[0].role);
        }
        if (signatories[1]) {
            params.set('noted_by', signatories[1].name || 'Program Head');
            params.set('noted_by_title', signatories[1].role);
        }
        if (signatories[2]) {
            params.set('approved_by', signatories[2].name || 'College Dean');
            params.set('approved_by_title', signatories[2].role);
        }
        activeCols.forEach((c) => params.append('columns[]', c.key));
        window.location.href = `/operations/exam-monitoring/export-docx?${params.toString()}`;
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92vh] w-[96vw] max-w-6xl flex-col overflow-hidden rounded-2xl border-slate-200 bg-white p-0 shadow-2xl">
                {/* Clean White Header matching reference */}
                <DialogHeader className="shrink-0 border-b border-slate-200 bg-white px-6 py-4 text-left">
                    <DialogTitle className="text-lg font-extrabold tracking-tight text-slate-900">
                        Preview exam schedule
                    </DialogTitle>
                    <DialogDescription className="text-xs font-medium text-slate-500 mt-0.5">
                        {selectedProgramCode} · {examTypeFilter === 'all' ? 'All exam periods' : examTypeFilter} · {filteredExams.length}{' '}
                        {filteredExams.length === 1 ? 'record' : 'records'}
                    </DialogDescription>
                </DialogHeader>

                {/* 2-Column Split Body */}
                <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
                    {/* Left Sidebar: Export settings */}
                    <div className="w-full lg:w-[330px] shrink-0 overflow-y-auto border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-5 space-y-4">
                        <h3 className="text-sm font-extrabold text-slate-900">Export settings</h3>

                        {/* Document Card */}
                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-3">
                            <p className="text-xs font-extrabold text-slate-800">Document</p>

                            <div className="space-y-1">
                                <Label className="text-[11px] font-semibold text-slate-600">Document heading</Label>
                                <Input
                                    value={documentTitle}
                                    onChange={(e) => setDocumentTitle(e.target.value)}
                                    className="h-9 rounded-lg border-slate-200 bg-white text-xs font-semibold uppercase"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-600">Program</Label>
                                    <select
                                        value={programFilter}
                                        onChange={(e) => {
                                            setProgramFilter(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                                    >
                                        <option value="all">All Programs</option>
                                        {programs.map((p) => (
                                            <option key={p.id} value={String(p.id)}>
                                                {p.code}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-600">Exam period</Label>
                                    <select
                                        value={examTypeFilter}
                                        onChange={(e) => {
                                            setExamTypeFilter(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                                    >
                                        <option value="all">All periods</option>
                                        <option value="Prelim">Prelim</option>
                                        <option value="Midterm">Midterm</option>
                                        <option value="Final">Final</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-600">Paper size</Label>
                                    <select
                                        value={paperSize}
                                        onChange={(e) => setPaperSize(e.target.value as 'a4' | 'letter' | 'legal')}
                                        className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                                    >
                                        <option value="a4">A4</option>
                                        <option value="letter">Letter</option>
                                        <option value="legal">Legal</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] font-semibold text-slate-600">Orientation</Label>
                                    <div className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                                        {(['portrait', 'landscape'] as const).map((o) => (
                                            <button
                                                key={o}
                                                type="button"
                                                onClick={() => {
                                                    setOrientation(o);
                                                    setCurrentPage(1);
                                                }}
                                                className={cn(
                                                    'rounded-md py-1.5 text-[11px] font-bold capitalize transition cursor-pointer',
                                                    orientation === o
                                                        ? 'bg-[#0B3A67] text-white shadow-2xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                )}
                                            >
                                                {o}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Columns Card (2-column checkbox list) */}
                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-2.5">
                            <p className="text-xs font-extrabold text-slate-800">Columns</p>
                            <div className="grid grid-cols-2 gap-x-2 gap-y-2">
                                {COLUMN_OPTIONS.map((col) => {
                                    const checked = selectedColumns.includes(col.key);
                                    return (
                                        <label
                                            key={col.key}
                                            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 select-none"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleColumn(col.key)}
                                                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B3A67]"
                                            />
                                            <span className="truncate">{col.label}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Signatories Card (Dynamic add/remove) */}
                        <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-2.5">
                            <p className="text-xs font-extrabold text-slate-800">Signatories</p>
                            <div className="space-y-2">
                                {signatories.map((sig) => (
                                    <div key={sig.id} className="flex items-center gap-1.5">
                                        <select
                                            value={sig.role}
                                            onChange={(e) => updateSignatory(sig.id, 'role', e.target.value)}
                                            className="h-8.5 w-28 shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
                                        >
                                            {SIGNATORY_ROLES.map((r) => (
                                                <option key={r} value={r}>
                                                    {r}
                                                </option>
                                            ))}
                                        </select>
                                        <Input
                                            value={sig.name}
                                            onChange={(e) => updateSignatory(sig.id, 'name', e.target.value)}
                                            placeholder="Enter name"
                                            className="h-8.5 flex-1 rounded-lg border-slate-200 bg-white text-xs"
                                        />
                                        {signatories.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => removeSignatory(sig.id)}
                                                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={addSignatory}
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B3A67] hover:underline cursor-pointer"
                            >
                                <Plus className="h-3.5 w-3.5" />
                                Add signatory
                            </button>
                        </div>
                    </div>

                    {/* Right Panel: Document preview */}
                    <div className="flex flex-1 min-w-0 flex-col bg-[#E9EEF5] overflow-hidden">
                        {/* Preview Toolbar */}
                        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F4F7FB] px-5 py-2.5">
                            <span className="text-xs font-extrabold text-slate-800">Document preview</span>
                            <div className="flex items-center gap-2.5">
                                <span className="text-xs font-semibold text-slate-600">
                                    Page {safePage} of {totalPages}
                                </span>
                                <div className="flex items-center rounded-lg border border-slate-200 bg-white shadow-2xs">
                                    <button
                                        type="button"
                                        disabled={safePage <= 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                        className="p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                                    >
                                        <ChevronLeft className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={safePage >= totalPages}
                                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                        className="border-l border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                                    >
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                                <select
                                    value={zoomMode}
                                    onChange={(e) => setZoomMode(e.target.value as 'fit' | '100' | '85')}
                                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-2xs"
                                >
                                    <option value="fit">Fit to width</option>
                                    <option value="100">100%</option>
                                    <option value="85">85%</option>
                                </select>
                            </div>
                        </div>

                        {/* Paper Canvas */}
                        <div className="flex-1 overflow-auto p-5">
                            <div
                                style={zoomMode === '85' ? { transform: 'scale(0.85)', transformOrigin: 'top center' } : undefined}
                                className={cn(
                                    'mx-auto bg-white px-8 py-7 text-slate-900 shadow-[0_6px_24px_rgba(15,23,42,0.12)] border border-slate-200/80 transition-all',
                                    zoomMode === 'fit'
                                        ? 'w-full max-w-[820px]'
                                        : orientation === 'landscape'
                                        ? 'w-[920px]'
                                        : 'w-[680px]'
                                )}
                            >
                                {/* Institutional Header */}
                                <div className="flex items-center justify-between gap-4 border-b-[1.5px] border-slate-900 pb-3">
                                    <img
                                        src="/DSSC.jpg"
                                        alt="DSSC Logo"
                                        className="h-12 w-12 shrink-0 object-contain"
                                    />
                                    <div className="flex-1 text-center">
                                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-600">
                                            REPUBLIC OF THE PHILIPPINES
                                        </p>
                                        <p className="mt-0.5 text-base font-black uppercase tracking-tight text-slate-950">
                                            DAVAO DEL SUR STATE COLLEGE
                                        </p>
                                        <p className="text-xs font-bold text-slate-800">
                                            {resolvedCollegeName}
                                        </p>
                                    </div>
                                    <img
                                        src={resolvedCollegeLogoUrl}
                                        alt="College Logo"
                                        className="h-12 w-12 shrink-0 object-contain"
                                    />
                                </div>

                                {/* Document Title */}
                                <div className="mt-4 text-center">
                                    <p className="text-base font-black uppercase tracking-wide text-slate-950">
                                        {documentTitle || 'EXAMINATION MONITORING'}
                                    </p>
                                    <p className="mt-0.5 text-xs font-medium text-slate-600">
                                        {selectedProgramCode} · {academicPeriodLabel}
                                    </p>
                                </div>

                                {/* Bordered Academic Table */}
                                <div className="mt-4 overflow-x-auto">
                                    <table className="w-full border-collapse border border-slate-400 text-left text-[11px]">
                                        <thead>
                                            <tr className="bg-slate-100 text-slate-900">
                                                {activeCols.map((c) => (
                                                    <th
                                                        key={c.key}
                                                        className="border border-slate-400 px-2.5 py-2 text-center text-[10px] font-extrabold uppercase tracking-wide"
                                                    >
                                                        {c.label}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {paginatedExams.length > 0 ? (
                                                paginatedExams.map((ex) => (
                                                    <tr key={ex.id} className="bg-white">
                                                        {activeCols.map((c) => (
                                                            <td
                                                                key={c.key}
                                                                className={cn(
                                                                    'border border-slate-400 px-2.5 py-2 text-slate-800 align-middle',
                                                                    (c.key === 'section' || c.key === 'room_name' || c.key === 'remarks') && 'text-center'
                                                                )}
                                                            >
                                                                {resolveCell(ex, c.key)}
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))
                                            ) : (
                                                <tr>
                                                    <td
                                                        colSpan={activeCols.length}
                                                        className="border border-slate-400 py-8 text-center italic text-slate-400"
                                                    >
                                                        No examination records match the selected filters.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                {/* Signatories (shown on last page if any name entered) */}
                                {safePage === totalPages && signatories.some((s) => s.name.trim() !== '') && (
                                    <div
                                        className={cn(
                                            'mt-8 grid gap-6 text-center text-[11px]',
                                            signatories.length === 1
                                                ? 'grid-cols-1'
                                                : signatories.length === 2
                                                ? 'grid-cols-2'
                                                : 'grid-cols-3'
                                        )}
                                    >
                                        {signatories.map((sig) => (
                                            <div key={sig.id} className="pt-4">
                                                <div className="mx-auto w-40 border-t border-slate-700 pt-1.5">
                                                    <p className="font-bold uppercase text-slate-900">
                                                        {sig.name.trim() || '____________________'}
                                                    </p>
                                                    <p className="text-[10px] text-slate-500">{sig.role}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Bottom-right Page Indicator */}
                                <div className="mt-5 text-right text-[10px] italic text-slate-500">
                                    Page {safePage} of {totalPages}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Clean White Footer matching reference */}
                <DialogFooter className="shrink-0 border-t border-slate-200 bg-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 sm:justify-between">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="h-9 rounded-lg border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                        Cancel
                    </Button>
                    <div className="flex items-center gap-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleDownloadDocx}
                            className="h-9 gap-1.5 rounded-lg border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                            <FileDown className="h-3.5 w-3.5 text-slate-600" />
                            Download DOCX
                        </Button>
                        <Button
                            type="button"
                            disabled={isExportingPdf}
                            onClick={handleDownloadPdf}
                            className="h-9 gap-1.5 rounded-lg bg-[#0B3A67] hover:bg-[#092e52] px-5 text-xs font-bold text-white shadow-xs cursor-pointer"
                        >
                            {isExportingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            Download PDF
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
