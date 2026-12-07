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

interface CourseExportItem {
    id: number;
    code: string;
    title: string;
    units: number;
    lecture_hours: number;
    lab_hours: number;
    required_facility_type?: string | null;
    prerequisites?: string | null;
    category: string;
    source: string;
    status: string;
    course_offerings?: Array<{
        section_name?: string | null;
        faculty?: {
            id: number;
            full_name?: string;
            first_name?: string;
            last_name?: string;
        } | null;
    }>;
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
    { key: 'code', label: 'Code' },
    { key: 'title', label: 'Course Title' },
    { key: 'units', label: 'Units' },
    { key: 'hours', label: 'Lec / Lab Hrs' },
    { key: 'facility', label: 'Class / Room' },
    { key: 'faculty', label: 'Assigned Faculty' },
    { key: 'sections', label: 'Sections' },
    { key: 'prerequisites', label: 'Pre-req' },
    { key: 'category', label: 'Type' },
    { key: 'source', label: 'Source' },
    { key: 'status', label: 'Status' },
] as const;

const SIGNATORY_ROLES = ['Prepared by', 'Noted by', 'Approved by', 'Checked by', 'Verified by'];

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    courses: CourseExportItem[];
    programs: ProgramItem[];
    initialProgramId?: string;
    collegeName?: string;
    collegeLogoUrl?: string;
}

export function CourseExportModal({
    open,
    onOpenChange,
    courses,
    programs,
    initialProgramId = 'all',
    collegeName,
    collegeLogoUrl,
}: Props) {
    const resolvedCollegeName = collegeName || 'College of Information and Digital Sciences';
    const resolvedCollegeLogoUrl = collegeLogoUrl || '/CIDS_Logo.png';

    const [documentTitle, setDocumentTitle] = useState('CANONICAL COURSES CATALOG');
    const [programFilter, setProgramFilter] = useState<string>(initialProgramId || 'all');
    const [paperSize, setPaperSize] = useState<'a4' | 'letter' | 'legal'>('a4');
    const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedColumns, setSelectedColumns] = useState<string[]>([
        'code',
        'title',
        'units',
        'hours',
        'facility',
        'faculty',
        'sections',
        'category',
        'status',
    ]);
    const [signatories, setSignatories] = useState<SignatoryRow[]>([
        { id: 'sig-1', role: 'Prepared by', name: '' },
    ]);
    const [isExportingPdf, setIsExportingPdf] = useState(false);

    useEffect(() => {
        if (open) {
            setProgramFilter(initialProgramId || 'all');
            setCurrentPage(1);
        }
    }, [open, initialProgramId]);

    const activeCols = useMemo(
        () => COLUMN_OPTIONS.filter((c) => selectedColumns.includes(c.key)),
        [selectedColumns]
    );

    const selectedProgramCode = useMemo(() => {
        if (programFilter === 'all') return 'All Programs';
        return programs.find((p) => String(p.id) === programFilter)?.code || 'Selected Program';
    }, [programFilter, programs]);

    const rowsPerPage = orientation === 'landscape' ? 12 : 16;
    const totalPages = Math.max(1, Math.ceil(courses.length / rowsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const pageRows = useMemo(() => {
        const start = (safePage - 1) * rowsPerPage;
        return courses.slice(start, start + rowsPerPage);
    }, [courses, safePage, rowsPerPage]);

    const toggleColumn = (key: string) => {
        setSelectedColumns((prev) => {
            if (prev.includes(key)) {
                return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
            }
            return [...prev, key];
        });
    };

    const resolveCell = (c: CourseExportItem, key: string): string => {
        switch (key) {
            case 'code':
                return c.code || '—';
            case 'title':
                return c.title || '—';
            case 'units':
                return Number(c.units).toFixed(1);
            case 'hours':
                return `${Number(c.lecture_hours).toFixed(1)} / ${Number(c.lab_hours).toFixed(1)}h`;
            case 'facility':
                return c.required_facility_type || 'Standard';
            case 'faculty': {
                const names = Array.from(
                    new Set(
                        (c.course_offerings || [])
                            .map((o) =>
                                o.faculty
                                    ? o.faculty.full_name ||
                                      [o.faculty.first_name, o.faculty.last_name].filter(Boolean).join(' ')
                                    : ''
                            )
                            .filter(Boolean)
                    )
                );
                return names.length > 0 ? names.join(', ') : 'Unassigned';
            }
            case 'sections': {
                const secs = Array.from(
                    new Set((c.course_offerings || []).map((o) => (o.section_name || '').trim()).filter(Boolean))
                );
                return secs.length > 0 ? secs.join(', ') : '—';
            }
            case 'prerequisites':
                return c.prerequisites || '—';
            case 'category':
                return c.category || 'Major';
            case 'source':
                return c.source || 'Manual Entry';
            case 'status':
                return c.status || 'Active';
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
            doc.text((documentTitle.trim() || 'CANONICAL COURSES CATALOG').toUpperCase(), pageW / 2, y, { align: 'center' });
            y += 4.8;

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(71, 85, 105);
            doc.text(`${selectedProgramCode} · ${courses.length} Courses`, pageW / 2, y, { align: 'center' });
            y += 6;

            (autoTable as (d: unknown, opts: Record<string, unknown>) => void)(doc, {
                startY: y,
                margin: { left: margin, right: margin, bottom: 20 },
                head: [activeCols.map((c) => c.label.toUpperCase())],
                body:
                    courses.length > 0
                        ? courses.map((c) => activeCols.map((col) => resolveCell(c, col.key)))
                        : [[{ content: 'No courses available.', colSpan: activeCols.length, styles: { halign: 'center' } }]],
                theme: 'grid',
                styles: {
                    font: 'helvetica',
                    fontSize: activeCols.length > 7 ? 7.5 : 8.5,
                    cellPadding: 2.3,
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

            doc.save(`courses-catalog-${new Date().toISOString().slice(0, 10)}.pdf`);
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handleDownloadDocx = () => {
        const params = new URLSearchParams();
        params.set('document_title', documentTitle);
        params.set('orientation', orientation);
        params.set('program_id', programFilter);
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
        window.location.href = `/courses/export-docx?${params.toString()}`;
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-[95vw] sm:max-w-[1160px] h-[88vh] p-0 overflow-hidden flex flex-col gap-0 rounded-2xl border-slate-200 bg-white font-['Poppins']">
                <DialogHeader className="px-6 py-4 border-b border-slate-200/90 shrink-0">
                    <DialogTitle className="text-lg font-extrabold text-slate-900">
                        Preview Courses Catalog
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        {selectedProgramCode} · {courses.length} course{courses.length === 1 ? '' : 's'}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
                    {/* Left Settings Panel */}
                    <div className="w-full md:w-[320px] shrink-0 border-r border-slate-200/90 bg-slate-50/70 p-4 overflow-y-auto space-y-4">
                        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-3">
                            <h4 className="text-xs font-extrabold text-slate-800">Document</h4>
                            <div className="space-y-1">
                                <Label className="text-[11px] text-slate-600">Document heading</Label>
                                <Input
                                    value={documentTitle}
                                    onChange={(e) => setDocumentTitle(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-[11px] text-slate-600">Program</Label>
                                <select
                                    value={programFilter}
                                    onChange={(e) => setProgramFilter(e.target.value)}
                                    className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                                >
                                    <option value="all">All Programs</option>
                                    {programs.map((p) => (
                                        <option key={p.id} value={String(p.id)}>
                                            {p.code} — {p.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-slate-600">Paper size</Label>
                                    <select
                                        value={paperSize}
                                        onChange={(e) => setPaperSize(e.target.value as 'a4' | 'letter' | 'legal')}
                                        className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                                    >
                                        <option value="a4">A4</option>
                                        <option value="letter">Letter</option>
                                        <option value="legal">Legal</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-[11px] text-slate-600">Orientation</Label>
                                    <div className="grid grid-cols-2 rounded-md border border-slate-200 p-0.5 bg-slate-50">
                                        {(['portrait', 'landscape'] as const).map((o) => (
                                            <button
                                                key={o}
                                                type="button"
                                                onClick={() => setOrientation(o)}
                                                className={cn(
                                                    'py-1 text-[10px] font-bold rounded capitalize cursor-pointer',
                                                    orientation === o
                                                        ? 'bg-[#0B3A67] text-white'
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

                        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5">
                            <h4 className="text-xs font-extrabold text-slate-800">Columns</h4>
                            <div className="grid grid-cols-2 gap-2">
                                {COLUMN_OPTIONS.map((col) => (
                                    <label key={col.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={selectedColumns.includes(col.key)}
                                            onChange={() => toggleColumn(col.key)}
                                            className="rounded border-slate-300 accent-[#0B3A67]"
                                        />
                                        <span className="truncate">{col.label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2.5">
                            <h4 className="text-xs font-extrabold text-slate-800">Signatories</h4>
                            <div className="space-y-2">
                                {signatories.map((sig) => (
                                    <div key={sig.id} className="flex items-center gap-1.5">
                                        <select
                                            value={sig.role}
                                            onChange={(e) =>
                                                setSignatories((prev) =>
                                                    prev.map((s) => (s.id === sig.id ? { ...s, role: e.target.value } : s))
                                                )
                                            }
                                            className="h-8 w-28 rounded-md border border-input bg-background px-1.5 text-[11px]"
                                        >
                                            {SIGNATORY_ROLES.map((r) => (
                                                <option key={r} value={r}>
                                                    {r}
                                                </option>
                                            ))}
                                        </select>
                                        <Input
                                            value={sig.name}
                                            onChange={(e) =>
                                                setSignatories((prev) =>
                                                    prev.map((s) => (s.id === sig.id ? { ...s, name: e.target.value } : s))
                                                )
                                            }
                                            placeholder="Enter name"
                                            className="h-8 text-xs flex-1"
                                        />
                                        {signatories.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => setSignatories((prev) => prev.filter((s) => s.id !== sig.id))}
                                                className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {signatories.length < 3 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSignatories((prev) => [
                                            ...prev,
                                            {
                                                id: `sig-${Date.now()}`,
                                                role: SIGNATORY_ROLES[prev.length] || 'Approved by',
                                                name: '',
                                            },
                                        ])
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0B3A67] hover:underline cursor-pointer"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Add signatory
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Right Live Preview Panel */}
                    <div className="flex-1 min-w-0 flex flex-col bg-[#E9EEF5] overflow-hidden">
                        <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-[#F4F7FB] px-5 py-2.5">
                            <span className="text-xs font-extrabold text-slate-800">Document preview</span>
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-slate-600">
                                    Page {safePage} of {totalPages}
                                </span>
                                <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                                    <button
                                        type="button"
                                        disabled={safePage <= 1}
                                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                        className="p-1.5 text-slate-600 disabled:opacity-35 cursor-pointer"
                                    >
                                        <ChevronLeft className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={safePage >= totalPages}
                                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                        className="border-l border-slate-200 p-1.5 text-slate-600 disabled:opacity-35 cursor-pointer"
                                    >
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="flex-1 overflow-auto p-5">
                            <div className="mx-auto max-w-[820px] bg-white px-8 py-7 text-slate-900 shadow-md border border-slate-200/80">
                                <div className="flex items-center justify-between gap-4 border-b-[1.5px] border-slate-900 pb-3">
                                    <img src="/DSSC.jpg" alt="DSSC Logo" className="h-12 w-12 shrink-0 object-contain" />
                                    <div className="flex-1 text-center">
                                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-600">
                                            REPUBLIC OF THE PHILIPPINES
                                        </p>
                                        <p className="mt-0.5 text-base font-black uppercase tracking-tight text-slate-950">
                                            DAVAO DEL SUR STATE COLLEGE
                                        </p>
                                        <p className="text-xs font-bold text-slate-800">{resolvedCollegeName}</p>
                                    </div>
                                    <img
                                        src={resolvedCollegeLogoUrl}
                                        alt="College Logo"
                                        className="h-12 w-12 shrink-0 object-contain"
                                    />
                                </div>

                                <div className="mt-4 text-center">
                                    <p className="text-base font-black uppercase tracking-wide text-slate-950">
                                        {documentTitle || 'CANONICAL COURSES CATALOG'}
                                    </p>
                                    <p className="mt-0.5 text-xs font-medium text-slate-600">
                                        {selectedProgramCode} · {courses.length} Courses
                                    </p>
                                </div>

                                <div className="mt-4 overflow-x-auto">
                                    <table className="w-full border-collapse border border-slate-400 text-left text-[11px]">
                                        <thead>
                                            <tr className="bg-slate-100 text-slate-900">
                                                {activeCols.map((c) => (
                                                    <th key={c.key} className="border border-slate-400 px-2 py-1.5 font-bold uppercase text-[10px] text-center">
                                                        {c.label}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pageRows.length === 0 ? (
                                                <tr>
                                                    <td colSpan={activeCols.length} className="border border-slate-400 py-6 text-center text-slate-500">
                                                        No courses available.
                                                    </td>
                                                </tr>
                                            ) : (
                                                pageRows.map((c) => (
                                                    <tr key={c.id}>
                                                        {activeCols.map((col) => (
                                                            <td key={col.key} className="border border-slate-400 px-2 py-1.5 align-top">
                                                                {resolveCell(c, col.key)}
                                                            </td>
                                                        ))}
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                {signatories.length > 0 && (
                                    <div className="mt-8 grid gap-6" style={{ gridTemplateColumns: `repeat(${signatories.length}, minmax(0, 1fr))` }}>
                                        {signatories.map((sig) => (
                                            <div key={sig.id} className="text-center">
                                                <div className="mx-auto w-36 border-b border-slate-700 pt-6" />
                                                <p className="mt-1 text-[11px] font-bold uppercase text-slate-900">
                                                    {sig.name.trim() || '____________________'}
                                                </p>
                                                <p className="text-[10px] text-slate-500">{sig.role}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <div className="mt-6 text-right text-[10px] italic text-slate-500">
                                    Page {safePage} of {totalPages}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <DialogFooter className="px-6 py-3.5 border-t border-slate-200/90 bg-white flex items-center justify-between sm:justify-between shrink-0">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <div className="flex items-center gap-2.5">
                        <Button type="button" variant="outline" onClick={handleDownloadDocx} className="gap-2">
                            <FileDown className="h-4 w-4" />
                            Download DOCX
                        </Button>
                        <Button
                            type="button"
                            disabled={isExportingPdf}
                            onClick={handleDownloadPdf}
                            className="bg-[#0B3A67] hover:bg-[#092d50] text-white gap-2"
                        >
                            {isExportingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                            Download PDF
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
