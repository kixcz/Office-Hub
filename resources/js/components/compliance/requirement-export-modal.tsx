import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    BarChart3,
    Calendar,
    Check,
    CheckCircle2,
    Download,
    Eye,
    FileDown,
    FileText,
    Filter,
    Info,
    Loader2,
    Maximize2,
    Minimize2,
    Pencil,
    Plus,
    Printer,
    RotateCcw,
    Settings,
    SlidersHorizontal,
    Sparkles,
    Table2,
    Users,
    X,
    XCircle,
    ZoomIn,
    ZoomOut,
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

interface ColumnMeta {
    key: string;
    label: string;
    weight: number;
    align: 'left' | 'center' | 'right';
}

interface ExportRow {
    id: number;
    index: number;
    faculty_id: number;
    faculty_id_code: string;
    faculty_name: string;
    faculty_email: string;
    program_code: string;
    course_code?: string;
    course_title?: string;
    assigned_sections?: string;
    iso_document_code?: string;
    academic_rank: string;
    status: string;
    status_key: string;
    submission_rank?: number | null;
    submitted_ts?: number | null;
    submission_state: string;
    submitted_at: string;
    delivery_mode?: string;
    due_date: string;
    days_early_late: string;
    files_count: number;
    reviewer_name: string;
    reviewer_status: string;
    remarks: string;
}

interface ExportPayload {
    institution: {
        name: string;
        short_name: string;
        address: string;
        logo_url: string;
        report_footer: string;
    };
    college: {
        name: string;
        code: string;
        dean_name: string;
        logo_url: string;
    };
    requirement: {
        id: number;
        title: string;
        description: string;
        category: string;
        document_type: string;
        academic_year: string;
        semester: string;
        due_date: string;
        status: string;
        reviewer_name: string;
    };
    kpis: {
        assigned: number;
        on_time: number;
        late: number;
        pending: number;
        overdue: number;
        compliant: number;
        compliance_rate: number;
    };
    programs: string[];
    prepared_by: string;
    generated_at: string;
    default_columns: string[];
    column_catalog: ColumnMeta[];
    rows: ExportRow[];
}

export interface RequirementExportModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    requirementId: number | null;
    requirementTitle?: string;
}

const FALLBACK_CATALOG: ColumnMeta[] = [
    { key: 'row_number', label: 'No.', weight: 6, align: 'center' },
    { key: 'submission_rank', label: 'On-Time Rank', weight: 11, align: 'center' },
    { key: 'faculty_name', label: 'Faculty Name', weight: 30, align: 'left' },
    { key: 'faculty_id', label: 'Employee ID', weight: 14, align: 'center' },
    { key: 'program_code', label: 'Program', weight: 12, align: 'center' },
    { key: 'course_code', label: 'Course', weight: 14, align: 'left' },
    { key: 'assigned_sections', label: 'Section(s)', weight: 14, align: 'left' },
    { key: 'iso_document_code', label: 'ISO Doc Code', weight: 15, align: 'center' },
    { key: 'academic_rank', label: 'Academic Rank', weight: 18, align: 'left' },
    { key: 'submitted_at', label: 'Date of Submission', weight: 22, align: 'center' },
    { key: 'delivery_mode', label: 'Submission Mode', weight: 16, align: 'center' },
    { key: 'status', label: 'Submission Status', weight: 18, align: 'center' },
    { key: 'days_early_late', label: 'Timeliness', weight: 16, align: 'center' },
    { key: 'reviewer_status', label: 'Verification', weight: 14, align: 'center' },
    { key: 'files_count', label: 'Files', weight: 8, align: 'center' },
    { key: 'reviewer_name', label: 'Reviewer', weight: 18, align: 'left' },
    { key: 'remarks', label: 'Remarks', weight: 32, align: 'left' },
    { key: 'signature', label: 'Signature', weight: 20, align: 'center' },
];

const DEFAULT_COLUMNS = ['faculty_name', 'submitted_at', 'remarks'];

const PRINT_SIGNOFF_PRESET = ['row_number', 'faculty_name', 'program_code', 'submitted_at', 'remarks', 'signature'];

export function RequirementExportModal({
    open,
    onOpenChange,
    requirementId,
    requirementTitle,
}: RequirementExportModalProps) {
    const [activeView, setActiveView] = useState<'configure' | 'preview'>('preview');
    const [previewEngine, setPreviewEngine] = useState<'sheet' | 'pdf'>('sheet');
    const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
    const [isBuildingPdfPreview, setIsBuildingPdfPreview] = useState(false);

    // Interactive Preview Viewer Controls & Inline Editing
    const [zoomLevel, setZoomLevel] = useState<number>(100);
    const [fitMode, setFitMode] = useState<'fit' | 'actual'>('fit');
    const [currentPreviewPage, setCurrentPreviewPage] = useState<number>(1);
    const [isFullDocumentPreview, setIsFullDocumentPreview] = useState<boolean>(false);
    const [showSignatoryTitles, setShowSignatoryTitles] = useState<boolean>(false);
    const [cellEdits, setCellEdits] = useState<Record<string, string>>({});
    const [editingCellKey, setEditingCellKey] = useState<string | null>(null);

    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [payload, setPayload] = useState<ExportPayload | null>(null);

    // Customizable columns (defaults: Faculty Name, Date of Submission, Remarks)
    const [selectedColumns, setSelectedColumns] = useState<string[]>(DEFAULT_COLUMNS);
    const [customColumnInput, setCustomColumnInput] = useState('');

    // Filters & Sorting
    const [statusFilter, setStatusFilter] = useState('all');
    const [programFilter, setProgramFilter] = useState('all');
    const [sortOrder, setSortOrder] = useState<'name' | 'rank'>('name');

    // Page & Document formatting
    const [documentTitle, setDocumentTitle] = useState('FACULTY REQUIREMENT SUBMISSION LOG');
    const [paperSize, setPaperSize] = useState<'a4' | 'letter' | 'legal'>('a4');
    const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
    const [includeSummary, setIncludeSummary] = useState(true);
    const [includeSignatories, setIncludeSignatories] = useState(true);

    // Signatories
    const [preparedBy, setPreparedBy] = useState('');
    const [preparedByTitle, setPreparedByTitle] = useState('Prepared by');
    const [notedBy, setNotedBy] = useState('');
    const [notedByTitle, setNotedByTitle] = useState('Noted by');
    const [approvedBy, setApprovedBy] = useState('');
    const [approvedByTitle, setApprovedByTitle] = useState('Approved by');

    // Busy indicators
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [isPrintingPdf, setIsPrintingPdf] = useState(false);
    const [isExportingDocx, setIsExportingDocx] = useState(false);

    useEffect(() => {
        if (!open || !requirementId) {
            return;
        }

        let cancelled = false;
        setLoading(true);
        setLoadError(null);
        setActiveView('preview');
        setPreviewEngine('sheet');
        setZoomLevel(100);
        setFitMode('fit');
        setCurrentPreviewPage(1);
        setIsFullDocumentPreview(false);
        setCellEdits({});
        setEditingCellKey(null);

        fetch(`/compliance/requirements/${requirementId}/export-data`, {
            headers: {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
        })
            .then(async (res) => {
                if (!res.ok) {
                    throw new Error(`Failed to load submission records (${res.status}).`);
                }
                return (await res.json()) as ExportPayload;
            })
            .then((data) => {
                if (cancelled) {
                    return;
                }
                setPayload(data);
                setPreparedBy(data.prepared_by || 'College Administrator');
                setNotedBy(data.requirement.reviewer_name || 'Program Head / Coordinator');
                setApprovedBy(data.college.dean_name || 'College Dean');
                setStatusFilter('all');
                setProgramFilter('all');
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setLoadError(err instanceof Error ? err.message : 'Unable to load requirement submission data.');
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [open, requirementId]);

    // Revoke object URL on cleanup
    useEffect(() => {
        return () => {
            if (pdfPreviewUrl) {
                URL.revokeObjectURL(pdfPreviewUrl);
            }
        };
    }, [pdfPreviewUrl]);

    const catalog = useMemo(() => {
        return payload?.column_catalog?.length ? payload.column_catalog : FALLBACK_CATALOG;
    }, [payload]);

    const resolvedColumns = useMemo(() => {
        const list = selectedColumns.length ? selectedColumns : DEFAULT_COLUMNS;
        return list.map((key): ColumnMeta & { custom: boolean } => {
            if (key.startsWith('custom:')) {
                return {
                    key,
                    label: key.slice(7).trim() || 'Custom',
                    weight: 20,
                    align: 'left',
                    custom: true,
                };
            }
            const found = catalog.find((c) => c.key === key);
            return {
                key,
                label: found?.label ?? key,
                weight: found?.weight ?? 18,
                align: found?.align ?? 'left',
                custom: false,
            };
        });
    }, [selectedColumns, catalog]);

    const filteredRows = useMemo(() => {
        if (!payload) {
            return [];
        }
        const filtered = payload.rows.filter((row) => {
            if (statusFilter !== 'all') {
                if (statusFilter === 'submitted') {
                    if (row.status_key !== 'on_time' && row.status_key !== 'late') {
                        return false;
                    }
                } else if (row.status_key !== statusFilter) {
                    return false;
                }
            }
            if (programFilter !== 'all' && row.program_code !== programFilter) {
                return false;
            }
            return true;
        });

        if (sortOrder === 'rank') {
            return [...filtered].sort((a, b) => {
                const rankA = a.submission_rank ?? Number.MAX_SAFE_INTEGER;
                const rankB = b.submission_rank ?? Number.MAX_SAFE_INTEGER;
                if (rankA !== rankB) {
                    return rankA - rankB;
                }
                const tsA = a.submitted_ts ?? Number.MAX_SAFE_INTEGER;
                const tsB = b.submitted_ts ?? Number.MAX_SAFE_INTEGER;
                if (tsA !== tsB) {
                    return tsA - tsB;
                }
                return (a.faculty_name || '').localeCompare(b.faculty_name || '');
            });
        }

        return filtered;
    }, [payload, statusFilter, programFilter, sortOrder]);

    const toggleColumn = (key: string) => {
        setSelectedColumns((prev) => {
            if (prev.includes(key)) {
                if (prev.length === 1) {
                    return prev;
                }
                return prev.filter((k) => k !== key);
            }
            return [...prev, key];
        });
    };

    const moveColumn = (index: number, direction: -1 | 1) => {
        setSelectedColumns((prev) => {
            const target = index + direction;
            if (target < 0 || target >= prev.length) {
                return prev;
            }
            const next = [...prev];
            const [item] = next.splice(index, 1);
            next.splice(target, 0, item);
            return next;
        });
    };

    const removeColumn = (key: string) => {
        setSelectedColumns((prev) => {
            if (prev.length <= 1) {
                return prev;
            }
            return prev.filter((k) => k !== key);
        });
    };

    const handleAddCustomColumn = () => {
        const label = customColumnInput.trim();
        if (!label) {
            return;
        }
        const key = `custom:${label}`;
        setSelectedColumns((prev) => {
            const exists = prev.some((k) => k.toLowerCase() === key.toLowerCase());
            return exists ? prev : [...prev, key];
        });
        setCustomColumnInput('');
    };

    const resolveCellValue = (row: ExportRow, col: ColumnMeta & { custom: boolean }, rowNumber: number): string => {
        const editKey = `${row.id}:${col.key}`;
        if (Object.prototype.hasOwnProperty.call(cellEdits, editKey)) {
            return cellEdits[editKey];
        }
        if (col.custom || col.key === 'signature') {
            return '';
        }
        switch (col.key) {
            case 'row_number':
                return String(rowNumber);
            case 'submission_rank':
                return row.submission_rank ? `#${row.submission_rank}` : '—';
            case 'faculty_name':
                return row.faculty_name || '—';
            case 'faculty_id':
                return row.faculty_id_code || '—';
            case 'program_code':
                return row.program_code || '—';
            case 'course_code':
                return row.course_code || '—';
            case 'assigned_sections':
                return row.assigned_sections || '—';
            case 'iso_document_code':
                return row.iso_document_code || '—';
            case 'academic_rank':
                return row.academic_rank || '—';
            case 'submitted_at':
                return row.submitted_at || '—';
            case 'delivery_mode':
                return row.delivery_mode || '—';
            case 'status':
                return row.status || 'Pending';
            case 'days_early_late':
                return row.days_early_late || '—';
            case 'reviewer_status':
                return row.reviewer_status || '—';
            case 'files_count':
                return String(row.files_count ?? 0);
            case 'reviewer_name':
                return row.reviewer_name || '—';
            case 'remarks':
                return row.remarks && row.remarks !== '—' ? row.remarks : '';
            default:
                return '';
        }
    };

    const loadCircularLogoDataUrl = async (srcUrl: string): Promise<string | null> => {
        if (!srcUrl) {
            return null;
        }
        try {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.src = srcUrl;
            const loaded = await new Promise<boolean>((resolve) => {
                img.onload = () => resolve(true);
                img.onerror = () => resolve(false);
            });
            if (!loaded || !img.width || !img.height) {
                return null;
            }
            const tempCanvas = document.createElement('canvas');
            const size = Math.min(img.width, img.height);
            tempCanvas.width = size;
            tempCanvas.height = size;
            const ctx = tempCanvas.getContext('2d');
            if (!ctx) {
                return null;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, size, size);
            ctx.save();
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2, true);
            ctx.closePath();
            ctx.clip();
            const offsetX = (img.width - size) / 2;
            const offsetY = (img.height - size) / 2;
            ctx.drawImage(img, offsetX, offsetY, size, size, 0, 0, size, size);
            ctx.restore();
            return tempCanvas.toDataURL('image/png');
        } catch {
            return null;
        }
    };

    const buildFormalPdfDocument = async () => {
        if (!payload) {
            throw new Error('Submission data is not loaded yet.');
        }

        const { jsPDF } = await import('jspdf');
        const autoTableModule = await import('jspdf-autotable');
        const autoTable = (autoTableModule as { default?: unknown }).default ?? autoTableModule;

        const doc = new jsPDF({
            orientation,
            unit: 'mm',
            format: paperSize,
            compress: true,
        });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 14;
        const contentWidth = pageWidth - margin * 2;
        let currentY = margin;

        const [instLogoData, collegeLogoData] = await Promise.all([
            loadCircularLogoDataUrl(payload.institution.logo_url || '/DSSC.jpg'),
            loadCircularLogoDataUrl(payload.college.logo_url || '/CIDS_Logo.png'),
        ]);

        // 1. Official Formal Letterhead
        const logoSize = 17;
        if (instLogoData) {
            doc.addImage(instLogoData, 'PNG', margin + 2, currentY, logoSize, logoSize);
        }
        if (collegeLogoData) {
            doc.addImage(collegeLogoData, 'PNG', pageWidth - margin - logoSize - 2, currentY, logoSize, logoSize);
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text('REPUBLIC OF THE PHILIPPINES', pageWidth / 2, currentY + 3.5, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(11, 58, 103);
        doc.text(payload.institution.name.toUpperCase(), pageWidth / 2, currentY + 8.5, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        doc.text(payload.college.name.toUpperCase(), pageWidth / 2, currentY + 13, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(payload.institution.address, pageWidth / 2, currentY + 17, { align: 'center' });

        currentY += 20;

        // Formal double divider
        doc.setDrawColor(11, 58, 103);
        doc.setLineWidth(0.75);
        doc.line(margin, currentY, pageWidth - margin, currentY);
        doc.setLineWidth(0.25);
        doc.line(margin, currentY + 1.2, pageWidth - margin, currentY + 1.2);
        currentY += 6.5;

        // 2. Document Title Banner
        const titleStr = (documentTitle.trim() || 'FACULTY REQUIREMENT SUBMISSION LOG').toUpperCase();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.setTextColor(15, 23, 42);
        doc.text(titleStr, pageWidth / 2, currentY, { align: 'center' });
        currentY += 4.8;

        const subtitleStr = `${payload.requirement.title}  |  ${payload.requirement.academic_year} • ${payload.requirement.semester}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(123, 17, 19);
        doc.text(subtitleStr, pageWidth / 2, currentY, { align: 'center', maxWidth: contentWidth });
        currentY += 5.5;

        // 3. Formal Requirement Metadata Grid
        const metaBoxHeight = 16.5;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.rect(margin, currentY, contentWidth, metaBoxHeight, 'FD');

        const halfW = contentWidth / 2;
        doc.line(margin + halfW, currentY, margin + halfW, currentY + metaBoxHeight);
        doc.line(margin, currentY + 5.5, pageWidth - margin, currentY + 5.5);
        doc.line(margin, currentY + 11, pageWidth - margin, currentY + 11);

        const drawMetaPair = (x: number, y: number, label: string, value: string, maxW: number) => {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(71, 85, 105);
            doc.text(label, x + 2.5, y);
            const labelW = doc.getTextWidth(label) + 1.5;
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(15, 23, 42);
            const clipped = doc.splitTextToSize(value || '—', Math.max(10, maxW - labelW - 4))[0] || '—';
            doc.text(clipped, x + 2.5 + labelW, y);
        };

        drawMetaPair(margin, currentY + 3.8, 'Requirement Folder:', payload.requirement.title, halfW);
        drawMetaPair(
            margin + halfW,
            currentY + 3.8,
            'Academic Period:',
            `${payload.requirement.academic_year} · ${payload.requirement.semester}`,
            halfW
        );
        drawMetaPair(margin, currentY + 9.3, 'Category:', payload.requirement.category, halfW);
        drawMetaPair(margin + halfW, currentY + 9.3, 'Submission Deadline:', payload.requirement.due_date, halfW);
        drawMetaPair(margin, currentY + 14.8, 'Document Type:', payload.requirement.document_type, halfW);
        drawMetaPair(margin + halfW, currentY + 14.8, 'Date Generated:', payload.generated_at, halfW);

        currentY += metaBoxHeight + 3.5;

        // 4. Optional Compliance Summary Strip
        if (includeSummary) {
            const summaryItems: Array<[string, string, [number, number, number]]> = [
                ['ASSIGNED', String(payload.kpis.assigned), [15, 23, 42]],
                ['ON TIME', String(payload.kpis.on_time), [4, 120, 87]],
                ['LATE', String(payload.kpis.late), [180, 83, 9]],
                ['PENDING', String(payload.kpis.pending), [71, 85, 105]],
                ['OVERDUE', String(payload.kpis.overdue), [190, 18, 60]],
                ['COMPLIANCE', `${payload.kpis.compliance_rate}%`, [11, 58, 103]],
            ];
            const kpiW = contentWidth / summaryItems.length;
            const kpiH = 11.5;

            doc.setFillColor(255, 255, 255);
            doc.setDrawColor(203, 213, 225);
            doc.rect(margin, currentY, contentWidth, kpiH, 'FD');

            summaryItems.forEach(([label, val, rgb], idx) => {
                const cellX = margin + idx * kpiW;
                if (idx > 0) {
                    doc.setDrawColor(226, 232, 240);
                    doc.line(cellX, currentY, cellX, currentY + kpiH);
                }
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(6.5);
                doc.setTextColor(100, 116, 139);
                doc.text(label, cellX + kpiW / 2, currentY + 4, { align: 'center' });

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(10);
                doc.setTextColor(rgb[0], rgb[1], rgb[2]);
                doc.text(val, cellX + kpiW / 2, currentY + 9.2, { align: 'center' });
            });

            currentY += kpiH + 4.5;
        }

        // 5. Section Label & Formal Bordered Submissions Table
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(11, 58, 103);
        doc.text('FACULTY SUBMISSION ROSTER', margin, currentY);

        const filterMetaParts: string[] = [];
        if (statusFilter !== 'all') {
            filterMetaParts.push(`Status: ${statusFilter.replace('_', ' ')}`);
        }
        if (programFilter !== 'all') {
            filterMetaParts.push(`Program: ${programFilter}`);
        }
        filterMetaParts.push(`Records: ${filteredRows.length}`);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(filterMetaParts.join('  •  '), pageWidth - margin, currentY, { align: 'right' });
        currentY += 2.2;

        const totalWeight = Math.max(
            1,
            resolvedColumns.reduce((acc, col) => acc + col.weight, 0)
        );

        const columnStyles: Record<number, { cellWidth: number; halign: 'left' | 'center' | 'right'; fontStyle?: 'bold' | 'normal' }> = {};
        let allocatedWidth = 0;
        resolvedColumns.forEach((col, idx) => {
            const width =
                idx === resolvedColumns.length - 1
                    ? Math.max(14, contentWidth - allocatedWidth)
                    : Math.max(12, Math.round((col.weight / totalWeight) * contentWidth * 10) / 10);
            allocatedWidth += width;
            columnStyles[idx] = {
                cellWidth: width,
                halign: col.align,
                ...(col.key === 'faculty_name' ? { fontStyle: 'bold' } : {}),
            };
        });

        const tableHead = [resolvedColumns.map((col) => col.label.toUpperCase())];
        const tableBody =
            filteredRows.length > 0
                ? filteredRows.map((row, idx) => resolvedColumns.map((col) => resolveCellValue(row, col, idx + 1)))
                : [
                      [
                          {
                              content: 'No faculty submission records match the selected filters.',
                              colSpan: resolvedColumns.length,
                              styles: { halign: 'center' as const, fontStyle: 'italic' as const, textColor: [100, 116, 139] as [number, number, number] },
                          },
                      ],
                  ];

        const hasBlankSignoffCol = resolvedColumns.some((c) => c.custom || c.key === 'signature');

        (autoTable as (d: unknown, opts: Record<string, unknown>) => void)(doc, {
            startY: currentY,
            margin: { left: margin, right: margin, top: margin, bottom: 18 },
            head: tableHead,
            body: tableBody,
            theme: 'grid',
            styles: {
                font: 'helvetica',
                fontSize: resolvedColumns.length > 6 ? 7.5 : 8.5,
                cellPadding: { top: hasBlankSignoffCol ? 3.4 : 2.6, right: 2.5, bottom: hasBlankSignoffCol ? 3.4 : 2.6, left: 2.5 },
                textColor: [30, 41, 59],
                lineColor: [203, 213, 225],
                lineWidth: 0.2,
                valign: 'middle',
                overflow: 'linebreak',
            },
            headStyles: {
                fillColor: [123, 17, 19],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: resolvedColumns.length > 6 ? 7 : 8,
                halign: 'center',
                cellPadding: { top: 2.8, right: 2.5, bottom: 2.8, left: 2.5 },
                lineColor: [123, 17, 19],
            },
            alternateRowStyles: {
                fillColor: [248, 250, 252],
            },
            columnStyles,
            showHead: 'everyPage',
        });

        // 6. Formal 3-Column Signatory Block
        if (includeSignatories) {
            const lastTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? currentY + 20;
            let sigY = lastTableY + 12;

            if (sigY + 30 > pageHeight - 16) {
                doc.addPage();
                sigY = margin + 8;
            }

            const sigColW = contentWidth / 3;
            const signatories = [
                { heading: 'Prepared by:', name: preparedBy.trim() || payload.prepared_by || 'College Administrator', title: preparedByTitle.trim() || 'Prepared by' },
                { heading: 'Noted by:', name: notedBy.trim() || payload.requirement.reviewer_name || 'Program Head / Coordinator', title: notedByTitle.trim() || 'Noted by' },
                { heading: 'Approved by:', name: approvedBy.trim() || payload.college.dean_name || 'College Dean', title: approvedByTitle.trim() || 'Approved by' },
            ];

            signatories.forEach((sig, idx) => {
                const colStart = margin + idx * sigColW;
                const centerX = colStart + sigColW / 2;

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.setTextColor(71, 85, 105);
                doc.text(sig.heading, colStart + 4, sigY);

                const lineW = Math.min(sigColW - 14, 54);
                doc.setDrawColor(148, 163, 184);
                doc.setLineWidth(0.3);
                doc.line(centerX - lineW / 2, sigY + 14, centerX + lineW / 2, sigY + 14);

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8.5);
                doc.setTextColor(15, 23, 42);
                doc.text(sig.name.toUpperCase(), centerX, sigY + 18.5, { align: 'center', maxWidth: sigColW - 6 });

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.5);
                doc.setTextColor(71, 85, 105);
                doc.text(sig.title, centerX, sigY + 22.5, { align: 'center', maxWidth: sigColW - 6 });
            });
        }

        // 7. Formal Running Footer on Every Page
        const totalPages = doc.getNumberOfPages();
        for (let page = 1; page <= totalPages; page++) {
            doc.setPage(page);
            const footerY = pageHeight - 9.5;
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(0.25);
            doc.line(margin, footerY - 3.2, pageWidth - margin, footerY - 3.2);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            doc.text(
                `${payload.institution.short_name} · ${payload.college.code}  |  ${payload.requirement.title}  |  ${payload.generated_at}`,
                margin,
                footerY,
                { maxWidth: contentWidth - 28 }
            );
            doc.text(`Page ${page} of ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
        }

        const safeSlug = (payload.requirement.title || 'requirement-submissions')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        const dateStamp = new Date().toISOString().slice(0, 10);

        return {
            doc,
            filename: `${safeSlug || 'requirement'}-submissions-${dateStamp}.pdf`,
        };
    };

    const generateEmbeddedPdfPreview = async () => {
        if (!payload || isBuildingPdfPreview) {
            return;
        }
        setIsBuildingPdfPreview(true);
        try {
            const { doc } = await buildFormalPdfDocument();
            const blob = doc.output('blob');
            const nextUrl = URL.createObjectURL(blob);
            setPdfPreviewUrl((prev) => {
                if (prev) {
                    URL.revokeObjectURL(prev);
                }
                return nextUrl;
            });
        } catch (err) {
            console.error('Embedded PDF preview error:', err);
        } finally {
            setIsBuildingPdfPreview(false);
        }
    };

    useEffect(() => {
        if (activeView === 'preview' && previewEngine === 'pdf' && payload) {
            void generateEmbeddedPdfPreview();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        activeView,
        previewEngine,
        payload,
        selectedColumns,
        statusFilter,
        programFilter,
        sortOrder,
        documentTitle,
        paperSize,
        orientation,
        includeSummary,
        includeSignatories,
        preparedBy,
        preparedByTitle,
        notedBy,
        notedByTitle,
        approvedBy,
        approvedByTitle,
        cellEdits,
    ]);

    const handleDownloadPdf = async () => {
        if (!payload || isExportingPdf) {
            return;
        }
        setIsExportingPdf(true);
        try {
            const { doc, filename } = await buildFormalPdfDocument();
            doc.save(filename);
        } catch (err) {
            console.error('PDF generation error:', err);
        } finally {
            setIsExportingPdf(false);
        }
    };

    const handlePrintPdf = async () => {
        if (!payload || isPrintingPdf) {
            return;
        }
        setIsPrintingPdf(true);
        try {
            const { doc } = await buildFormalPdfDocument();
            doc.autoPrint();
            const blobUrl = doc.output('bloburl');
            window.open(blobUrl, '_blank', 'noopener,noreferrer');
        } catch (err) {
            console.error('Print PDF error:', err);
        } finally {
            setIsPrintingPdf(false);
        }
    };

    const handleDownloadDocx = () => {
        if (!requirementId || isExportingDocx) {
            return;
        }
        setIsExportingDocx(true);
        try {
            const params = new URLSearchParams();
            const cols = selectedColumns.length ? selectedColumns : DEFAULT_COLUMNS;
            cols.forEach((colKey) => params.append('columns[]', colKey));

            params.set('status', statusFilter);
            params.set('program', programFilter);
            params.set('sort', sortOrder);
            params.set('paper_size', paperSize);
            params.set('orientation', orientation);
            params.set('include_summary', includeSummary ? '1' : '0');
            params.set('include_signatories', includeSignatories ? '1' : '0');
            params.set('document_title', documentTitle.trim() || 'FACULTY REQUIREMENT SUBMISSION LOG');
            params.set('prepared_by', preparedBy.trim() || payload?.prepared_by || 'College Administrator');
            params.set('prepared_by_title', preparedByTitle.trim() || 'Prepared by');
            params.set('noted_by', notedBy.trim() || payload?.requirement.reviewer_name || 'Program Head / Coordinator');
            params.set('noted_by_title', notedByTitle.trim() || 'Noted by');
            params.set('approved_by', approvedBy.trim() || payload?.college.dean_name || 'College Dean');
            params.set('approved_by_title', approvedByTitle.trim() || 'Approved by');
            if (Object.keys(cellEdits).length > 0) {
                params.set('cell_overrides', JSON.stringify(cellEdits));
            }

            const url = `/compliance/requirements/${requirementId}/export-docx?${params.toString()}`;
            const link = document.createElement('a');
            link.href = url;
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } finally {
            setTimeout(() => setIsExportingDocx(false), 700);
        }
    };

    const hasBlankSignoffCol = resolvedColumns.some((c) => c.custom || c.key === 'signature');
    const paperLabel = paperSize === 'a4' ? 'A4' : paperSize === 'letter' ? 'Letter' : 'Legal';

    const rowsPerPreviewPage = orientation === 'landscape' ? 12 : 16;
    const totalPreviewPages = Math.max(1, Math.ceil(filteredRows.length / rowsPerPreviewPage));
    const safePreviewPage = Math.min(currentPreviewPage, totalPreviewPages);
    const paginatedPreviewRows = useMemo(() => {
        const start = (safePreviewPage - 1) * rowsPerPreviewPage;
        return filteredRows.slice(start, start + rowsPerPreviewPage);
    }, [filteredRows, safePreviewPage, rowsPerPreviewPage]);

    const submittedCountInView = useMemo(
        () => filteredRows.filter((r) => r.status_key === 'on_time' || r.status_key === 'late').length,
        [filteredRows]
    );
    const pendingCountInView = Math.max(0, filteredRows.length - submittedCountInView);
    const inlineEditsCount = Object.keys(cellEdits).length;

    const statusFilterLabel = useMemo(() => {
        switch (statusFilter) {
            case 'submitted':
                return 'Submitted Only';
            case 'on_time':
                return 'Submitted On Time';
            case 'late':
                return 'Submitted Late';
            case 'pending':
                return 'Pending';
            case 'overdue':
                return 'Overdue';
            case 'not_required':
                return 'Not Required';
            default:
                return `All Assigned (${payload?.rows.length ?? filteredRows.length})`;
        }
    }, [statusFilter, payload?.rows.length, filteredRows.length]);

    const programFilterLabel = programFilter === 'all' ? 'All Programs' : programFilter;

    const isColumnInlineEditable = (col: ColumnMeta & { custom: boolean }) => {
        return col.custom || ['remarks', 'submitted_at', 'delivery_mode', 'status', 'days_early_late'].includes(col.key);
    };

    const handleInlineCellChange = (rowId: number, colKey: string, value: string) => {
        setCellEdits((prev) => ({
            ...prev,
            [`${rowId}:${colKey}`]: value,
        }));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'flex max-h-[94vh] w-[96vw] flex-col overflow-hidden rounded-2xl border-slate-200/90 p-0 shadow-2xl transition-all duration-200',
                    isFullDocumentPreview
                        ? 'max-w-[97vw] h-[94vh]'
                        : activeView === 'preview'
                        ? 'max-w-[1220px]'
                        : 'max-w-5xl'
                )}
            >
                {/* Header Banner (Deep Navy Executive Header matching mockup) */}
                <DialogHeader className="shrink-0 border-b border-[#082442] bg-gradient-to-r from-[#082644] via-[#0B3560] to-[#0D3F73] px-6 py-4 text-left text-white">
                    <div className="flex flex-wrap items-center justify-between gap-4 pr-7">
                        <div className="flex items-center gap-3.5">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 backdrop-blur-sm">
                                <FileText className="h-5 w-5 text-white" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-extrabold tracking-tight text-white">
                                    Export Formal Submission Sheet (PDF / DOCX)
                                </DialogTitle>
                                <DialogDescription className="mt-0.5 text-xs text-blue-100/85">
                                    Customize fields, review the generated document, then print or download.
                                </DialogDescription>
                            </div>
                        </div>

                        {/* Step Pill Switcher: 1. Customize | 2. Full Preview */}
                        <div className="flex items-center rounded-xl border border-white/15 bg-black/20 p-1 backdrop-blur-sm">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsFullDocumentPreview(false);
                                    setActiveView('configure');
                                }}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer',
                                    activeView === 'configure'
                                        ? 'bg-white text-[#0B2E52] shadow-xs'
                                        : 'text-blue-100/90 hover:text-white'
                                )}
                            >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                1. Customize
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveView('preview')}
                                disabled={loading || !payload}
                                className={cn(
                                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-50 cursor-pointer',
                                    activeView === 'preview'
                                        ? 'bg-white text-[#0B2E52] shadow-xs'
                                        : 'text-blue-100/90 hover:text-white'
                                )}
                            >
                                <Eye className="h-3.5 w-3.5" />
                                2. Full Preview
                            </button>
                        </div>
                    </div>
                </DialogHeader>

                {/* Body */}
                <div className={cn('flex-1 overflow-y-auto', activeView === 'preview' ? 'bg-[#F3F6FA] p-4 sm:p-5' : 'bg-white px-6 py-5')}>
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                            <Loader2 className="h-7 w-7 animate-spin text-[#0B3A67]" />
                            <p className="mt-3 text-sm font-medium">Preparing submission records and institutional header...</p>
                        </div>
                    ) : loadError ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                            {loadError}
                        </div>
                    ) : activeView === 'configure' ? (
                        <div className="space-y-5">
                            {/* Section 1: Customizable Columns */}
                            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                                    <div className="flex items-center gap-2">
                                        <SlidersHorizontal className="h-4 w-4 text-[#0B3A67]" />
                                        <h3 className="text-sm font-bold text-slate-800">
                                            1. Customize Table Columns
                                        </h3>
                                        <span className="rounded-full bg-[#0B3A67]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0B3A67]">
                                            {resolvedColumns.length} selected
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedColumns(DEFAULT_COLUMNS)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                            Default (3 cols)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedColumns(PRINT_SIGNOFF_PRESET)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-[11px] font-semibold text-[#0B3A67] transition hover:bg-blue-100/70"
                                        >
                                            <Sparkles className="h-3 w-3" />
                                            Sign-Off Sheet Preset
                                        </button>
                                    </div>
                                </div>

                                <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-12">
                                    {/* Available Built-in Columns */}
                                    <div className="lg:col-span-7">
                                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                            Available Fields (Click to Toggle)
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {catalog.map((col) => {
                                                const active = selectedColumns.includes(col.key);
                                                return (
                                                    <button
                                                        key={col.key}
                                                        type="button"
                                                        onClick={() => toggleColumn(col.key)}
                                                        className={cn(
                                                            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition',
                                                            active
                                                                ? 'border-[#0B3A67] bg-[#0B3A67] text-white shadow-xs'
                                                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                                        )}
                                                    >
                                                        {active ? (
                                                            <Check className="h-3.5 w-3.5" />
                                                        ) : (
                                                            <Plus className="h-3.5 w-3.5 text-slate-400" />
                                                        )}
                                                        {col.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {/* Add Custom Blank Column */}
                                        <div className="mt-3.5">
                                            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                                Add Custom Blank Column (For Printed Fill-In)
                                            </Label>
                                            <div className="mt-1.5 flex gap-2">
                                                <Input
                                                    value={customColumnInput}
                                                    onChange={(e) => setCustomColumnInput(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            handleAddCustomColumn();
                                                        }
                                                    }}
                                                    placeholder="e.g., Received By, Hard Copy, Date Checked..."
                                                    className="h-8 bg-white text-xs"
                                                />
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleAddCustomColumn}
                                                    disabled={!customColumnInput.trim()}
                                                    className="h-8 shrink-0 gap-1 border-slate-300 bg-white text-xs"
                                                >
                                                    <Plus className="h-3.5 w-3.5" />
                                                    Add
                                                </Button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Active Column Order */}
                                    <div className="lg:col-span-5">
                                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                            Column Order (Left → Right)
                                        </p>
                                        <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                                            {resolvedColumns.map((col, idx) => (
                                                <div
                                                    key={col.key}
                                                    className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs"
                                                >
                                                    <div className="flex min-w-0 items-center gap-2">
                                                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#0B3A67]/10 text-[10px] font-bold text-[#0B3A67]">
                                                            {idx + 1}
                                                        </span>
                                                        <span className="truncate font-semibold text-slate-700">
                                                            {col.label}
                                                        </span>
                                                        {col.custom && (
                                                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                                                                Blank
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-0.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => moveColumn(idx, -1)}
                                                            disabled={idx === 0}
                                                            title="Move left"
                                                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                                                        >
                                                            <ArrowUp className="h-3.5 w-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => moveColumn(idx, 1)}
                                                            disabled={idx === resolvedColumns.length - 1}
                                                            title="Move right"
                                                            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                                                        >
                                                            <ArrowDown className="h-3.5 w-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => removeColumn(col.key)}
                                                            disabled={resolvedColumns.length <= 1}
                                                            title="Remove column"
                                                            className="rounded p-1 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                                                        >
                                                            <X className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Section 2: Filters & Print Layout */}
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                                        2. Filter Records & Document Title
                                    </h3>
                                    <div className="space-y-3">
                                        <div>
                                            <Label className="text-xs font-medium text-slate-600">Formal Document Heading</Label>
                                            <Input
                                                value={documentTitle}
                                                onChange={(e) => setDocumentTitle(e.target.value)}
                                                className="mt-1 h-8.5 text-xs"
                                                placeholder="FACULTY REQUIREMENT SUBMISSION LOG"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div>
                                                <Label className="text-xs font-medium text-slate-600">Submission Status</Label>
                                                <select
                                                    value={statusFilter}
                                                    onChange={(e) => setStatusFilter(e.target.value)}
                                                    className="mt-1 h-8.5 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                >
                                                    <option value="all">All Assigned ({payload?.rows.length ?? 0})</option>
                                                    <option value="submitted">Submitted Only</option>
                                                    <option value="on_time">Submitted On Time</option>
                                                    <option value="late">Submitted Late</option>
                                                    <option value="pending">Pending</option>
                                                    <option value="overdue">Overdue</option>
                                                    <option value="not_required">Not Required</option>
                                                </select>
                                            </div>
                                            <div>
                                                <Label className="text-xs font-medium text-slate-600">Program</Label>
                                                <select
                                                    value={programFilter}
                                                    onChange={(e) => setProgramFilter(e.target.value)}
                                                    className="mt-1 h-8.5 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                >
                                                    <option value="all">All Programs</option>
                                                    {(payload?.programs ?? []).map((prog) => (
                                                        <option key={prog} value={prog}>
                                                            {prog}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <Label className="text-xs font-medium text-slate-600">Row Sort Order</Label>
                                            <select
                                                value={sortOrder}
                                                onChange={(e) => setSortOrder(e.target.value as 'name' | 'rank')}
                                                className="mt-1 h-8.5 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                            >
                                                <option value="name">Faculty Name (Alphabetical A–Z)</option>
                                                <option value="rank">On-Time Submission Rank (Earliest Timestamp First)</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                                        3. Page Setup & Sections
                                    </h3>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <Label className="text-xs font-medium text-slate-600">Paper Size</Label>
                                            <select
                                                value={paperSize}
                                                onChange={(e) => setPaperSize(e.target.value as 'a4' | 'letter' | 'legal')}
                                                className="mt-1 h-8.5 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                            >
                                                <option value="a4">A4 (210 × 297 mm)</option>
                                                <option value="letter">Short Bond / Letter (8.5 × 11 in)</option>
                                                <option value="legal">Long Bond / Legal (8.5 × 14 in)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <Label className="text-xs font-medium text-slate-600">Orientation</Label>
                                            <select
                                                value={orientation}
                                                onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                                                className="mt-1 h-8.5 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                            >
                                                <option value="portrait">Portrait (Standard)</option>
                                                <option value="landscape">Landscape (Wide Table)</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div className="mt-3.5 space-y-2">
                                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                                            <input
                                                type="checkbox"
                                                checked={includeSummary}
                                                onChange={(e) => setIncludeSummary(e.target.checked)}
                                                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B3A67]"
                                            />
                                            Include Compliance KPI Summary Bar
                                        </label>
                                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                                            <input
                                                type="checkbox"
                                                checked={includeSignatories}
                                                onChange={(e) => setIncludeSignatories(e.target.checked)}
                                                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B3A67]"
                                            />
                                            Include Formal Signatory Block (Prepared / Noted / Approved)
                                        </label>
                                    </div>
                                </div>
                            </div>

                            {/* Section 3: Editable Signatories */}
                            {includeSignatories && (
                                <div className="rounded-xl border border-slate-200 bg-white p-4">
                                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                                        4. Formal Signatories (Printed at Bottom of Document)
                                    </h3>
                                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label className="text-[11px] font-semibold text-slate-500">Prepared by</Label>
                                            <Input
                                                value={preparedBy}
                                                onChange={(e) => setPreparedBy(e.target.value)}
                                                placeholder="Full Name"
                                                className="h-8 text-xs font-medium"
                                            />
                                            <Input
                                                value={preparedByTitle}
                                                onChange={(e) => setPreparedByTitle(e.target.value)}
                                                placeholder="Designation"
                                                className="h-7.5 text-[11px] text-slate-600"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-[11px] font-semibold text-slate-500">Noted by</Label>
                                            <Input
                                                value={notedBy}
                                                onChange={(e) => setNotedBy(e.target.value)}
                                                placeholder="Full Name"
                                                className="h-8 text-xs font-medium"
                                            />
                                            <Input
                                                value={notedByTitle}
                                                onChange={(e) => setNotedByTitle(e.target.value)}
                                                placeholder="Designation"
                                                className="h-7.5 text-[11px] text-slate-600"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label className="text-[11px] font-semibold text-slate-500">Approved by</Label>
                                            <Input
                                                value={approvedBy}
                                                onChange={(e) => setApprovedBy(e.target.value)}
                                                placeholder="Full Name"
                                                className="h-8 text-xs font-medium"
                                            />
                                            <Input
                                                value={approvedByTitle}
                                                onChange={(e) => setApprovedByTitle(e.target.value)}
                                                placeholder="Designation"
                                                className="h-7.5 text-[11px] text-slate-600"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Compact Quick Preview Banner */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200/80 bg-blue-50/50 px-4 py-3">
                                <div className="flex items-center gap-2.5 text-xs text-slate-700">
                                    <Eye className="h-4 w-4 text-[#0B3A67]" />
                                    <span>
                                        Ready to preview <strong className="text-[#0B3A67]">{filteredRows.length} faculty records</strong> across{' '}
                                        <strong>{resolvedColumns.length} columns</strong> ({paperLabel} · {orientation === 'landscape' ? 'Landscape' : 'Portrait'}).
                                    </span>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setActiveView('preview')}
                                    className="h-8 gap-1.5 border-[#0B3A67]/30 bg-white text-xs font-bold text-[#0B3A67] hover:bg-[#0B3A67] hover:text-white"
                                >
                                    <Eye className="h-3.5 w-3.5" />
                                    Open Full Document Preview
                                </Button>
                            </div>
                        </div>
                    ) : (
                        /* ===================================================================== */
                        /* 2-COLUMN LIVE EDITABLE DOCUMENT PREVIEW (Matching Reference Mockup)   */
                        /* ===================================================================== */
                        <div className={cn('grid grid-cols-1 gap-4', !isFullDocumentPreview && 'lg:grid-cols-12')}>
                            {/* LEFT SIDEBAR: Export Summary, Document Options, Signatories & Status */}
                            {!isFullDocumentPreview && payload && (
                                <div className="flex flex-col gap-3.5 lg:col-span-4">
                                    {/* Card 1: Export Summary */}
                                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                                        <div className="mb-3 flex items-center justify-between">
                                            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                                                <Calendar className="h-4 w-4 text-[#0B3A67]" />
                                                <span>Export Summary</span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setActiveView('configure')}
                                                className="text-[11px] font-bold text-[#0B3A67] hover:underline cursor-pointer"
                                            >
                                                Edit Columns
                                            </button>
                                        </div>
                                        <div className="space-y-2.5 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                                                    Requirement
                                                </span>
                                                <span className="max-w-[165px] truncate rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-extrabold text-[#7B1113] border border-rose-200/70">
                                                    {payload.requirement.title}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <Users className="h-3.5 w-3.5 text-slate-400" />
                                                    Records
                                                </span>
                                                <span className="font-bold text-slate-800">
                                                    {filteredRows.length} faculty {filteredRows.length === 1 ? 'record' : 'records'}
                                                </span>
                                            </div>
                                            <div className="flex items-start justify-between gap-3">
                                                <span className="flex shrink-0 items-center gap-2 text-slate-500">
                                                    <Table2 className="h-3.5 w-3.5 text-slate-400" />
                                                    Visible columns
                                                </span>
                                                <span className="text-right font-semibold leading-snug text-slate-700">
                                                    {resolvedColumns.map((c) => c.label).join(', ')}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                                                    Page setup
                                                </span>
                                                <span className="font-bold text-slate-800">
                                                    {paperLabel}, {orientation === 'landscape' ? 'Landscape' : 'Portrait'}
                                                </span>
                                            </div>
                                            {/* Quick Inline Page Setup Switcher */}
                                            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
                                                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setOrientation('portrait');
                                                            setCurrentPreviewPage(1);
                                                        }}
                                                        className={cn(
                                                            'rounded-md px-2 py-0.5 transition cursor-pointer',
                                                            orientation === 'portrait'
                                                                ? 'bg-[#0B3A67] text-white shadow-2xs'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        )}
                                                    >
                                                        Portrait
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setOrientation('landscape');
                                                            setCurrentPreviewPage(1);
                                                        }}
                                                        className={cn(
                                                            'rounded-md px-2 py-0.5 transition cursor-pointer',
                                                            orientation === 'landscape'
                                                                ? 'bg-[#0B3A67] text-white shadow-2xs'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        )}
                                                    >
                                                        Landscape
                                                    </button>
                                                </div>
                                                <select
                                                    value={paperSize}
                                                    onChange={(e) => setPaperSize(e.target.value as 'a4' | 'letter' | 'legal')}
                                                    aria-label="Paper Size"
                                                    className="h-6 rounded-lg border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-bold text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                >
                                                    <option value="a4">A4</option>
                                                    <option value="letter">Letter</option>
                                                    <option value="legal">Legal</option>
                                                </select>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                                                <span className="flex items-center gap-2 text-slate-500">
                                                    <Filter className="h-3.5 w-3.5 text-slate-400" />
                                                    Filters
                                                </span>
                                                <span className="truncate font-semibold text-slate-700">
                                                    {statusFilter === 'all' ? 'All Assigned' : statusFilterLabel}, {programFilterLabel}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Card 2: Document Options (Live Editable) */}
                                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                                        <div className="mb-3 flex items-center gap-2 text-sm font-extrabold text-slate-800">
                                            <Settings className="h-4 w-4 text-[#0B3A67]" />
                                            <span>Document Options</span>
                                        </div>
                                        <div className="space-y-3">
                                            <div>
                                                <Label className="text-[11px] font-bold text-slate-600">
                                                    Formal Document Heading
                                                </Label>
                                                <Input
                                                    value={documentTitle}
                                                    onChange={(e) => setDocumentTitle(e.target.value)}
                                                    placeholder="FACULTY REQUIREMENT SUBMISSION LOG"
                                                    className="mt-1 h-8.5 rounded-lg border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:bg-white"
                                                />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div>
                                                    <Label className="text-[11px] font-bold text-slate-600">
                                                        Submission Status
                                                    </Label>
                                                    <select
                                                        value={statusFilter}
                                                        onChange={(e) => {
                                                            setStatusFilter(e.target.value);
                                                            setCurrentPreviewPage(1);
                                                        }}
                                                        className="mt-1 h-8.5 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                    >
                                                        <option value="all">All Assigned ({payload.rows.length})</option>
                                                        <option value="submitted">Submitted Only</option>
                                                        <option value="on_time">Submitted On Time</option>
                                                        <option value="late">Submitted Late</option>
                                                        <option value="pending">Pending</option>
                                                        <option value="overdue">Overdue</option>
                                                        <option value="not_required">Not Required</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <Label className="text-[11px] font-bold text-slate-600">
                                                        Program
                                                    </Label>
                                                    <select
                                                        value={programFilter}
                                                        onChange={(e) => {
                                                            setProgramFilter(e.target.value);
                                                            setCurrentPreviewPage(1);
                                                        }}
                                                        className="mt-1 h-8.5 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                    >
                                                        <option value="all">All Programs</option>
                                                        {(payload.programs ?? []).map((prog) => (
                                                            <option key={prog} value={prog}>
                                                                {prog}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                            <div>
                                                <Label className="text-[11px] font-bold text-slate-600">
                                                    Sort Order
                                                </Label>
                                                <select
                                                    value={sortOrder}
                                                    onChange={(e) => setSortOrder(e.target.value as 'name' | 'rank')}
                                                    className="mt-1 h-8.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 focus:border-[#0B3A67] focus:outline-none"
                                                >
                                                    <option value="name">Faculty Name (Alphabetical A–Z)</option>
                                                    <option value="rank">On-Time Rank (Earliest Timestamp First)</option>
                                                </select>
                                            </div>
                                            <div className="flex items-center gap-3 pt-0.5">
                                                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                                                    <input
                                                        type="checkbox"
                                                        checked={includeSummary}
                                                        onChange={(e) => setIncludeSummary(e.target.checked)}
                                                        className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B3A67]"
                                                    />
                                                    Summary Bar
                                                </label>
                                                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                                                    <input
                                                        type="checkbox"
                                                        checked={includeSignatories}
                                                        onChange={(e) => setIncludeSignatories(e.target.checked)}
                                                        className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0B3A67]"
                                                    />
                                                    Signatories
                                                </label>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Card 3: Signatories (Live Editable) */}
                                    {includeSignatories && (
                                        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
                                            <div className="mb-3 flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                                                    <Users className="h-4 w-4 text-[#0B3A67]" />
                                                    <span>Signatories</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSignatoryTitles((v) => !v)}
                                                    className="text-[11px] font-semibold text-slate-500 hover:text-[#0B3A67] cursor-pointer"
                                                >
                                                    {showSignatoryTitles ? 'Hide titles' : 'Edit titles'}
                                                </button>
                                            </div>
                                            <div className="space-y-2.5 text-xs">
                                                <div className="space-y-1">
                                                    <div className="grid grid-cols-12 items-center gap-2">
                                                        <span className="col-span-4 font-semibold text-slate-500">Prepared by</span>
                                                        <Input
                                                            value={preparedBy}
                                                            onChange={(e) => setPreparedBy(e.target.value)}
                                                            className="col-span-8 h-8 rounded-lg border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:bg-white"
                                                        />
                                                    </div>
                                                    {showSignatoryTitles && (
                                                        <div className="grid grid-cols-12 items-center gap-2">
                                                            <span className="col-span-4 text-[10px] text-slate-400">Title</span>
                                                            <Input
                                                                value={preparedByTitle}
                                                                onChange={(e) => setPreparedByTitle(e.target.value)}
                                                                className="col-span-8 h-7 rounded-lg text-[11px] text-slate-600"
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="grid grid-cols-12 items-center gap-2">
                                                        <span className="col-span-4 font-semibold text-slate-500">Noted by</span>
                                                        <Input
                                                            value={notedBy}
                                                            onChange={(e) => setNotedBy(e.target.value)}
                                                            className="col-span-8 h-8 rounded-lg border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:bg-white"
                                                        />
                                                    </div>
                                                    {showSignatoryTitles && (
                                                        <div className="grid grid-cols-12 items-center gap-2">
                                                            <span className="col-span-4 text-[10px] text-slate-400">Title</span>
                                                            <Input
                                                                value={notedByTitle}
                                                                onChange={(e) => setNotedByTitle(e.target.value)}
                                                                className="col-span-8 h-7 rounded-lg text-[11px] text-slate-600"
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="space-y-1">
                                                    <div className="grid grid-cols-12 items-center gap-2">
                                                        <span className="col-span-4 font-semibold text-slate-500">Approved by</span>
                                                        <Input
                                                            value={approvedBy}
                                                            onChange={(e) => setApprovedBy(e.target.value)}
                                                            className="col-span-8 h-8 rounded-lg border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-800 focus:bg-white"
                                                        />
                                                    </div>
                                                    {showSignatoryTitles && (
                                                        <div className="grid grid-cols-12 items-center gap-2">
                                                            <span className="col-span-4 text-[10px] text-slate-400">Title</span>
                                                            <Input
                                                                value={approvedByTitle}
                                                                onChange={(e) => setApprovedByTitle(e.target.value)}
                                                                className="col-span-8 h-7 rounded-lg text-[11px] text-slate-600"
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Card 4: Ready Callout / Inline Edit Indicator */}
                                    <div className="rounded-2xl border border-blue-200/80 bg-[#EEF5FF] px-4 py-3 text-xs">
                                        <div className="flex items-start gap-2.5">
                                            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0B3A67]" />
                                            <div className="min-w-0 flex-1">
                                                <p className="font-bold text-[#0B3A67]">
                                                    {inlineEditsCount > 0
                                                        ? `${inlineEditsCount} inline ${inlineEditsCount === 1 ? 'edit' : 'edits'} ready for export.`
                                                        : 'The document is ready to export.'}
                                                </p>
                                                <p className="mt-0.5 text-[11px] text-slate-600">
                                                    Click any Remarks or custom cell in the preview to edit inline before printing or downloading.
                                                </p>
                                                {inlineEditsCount > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setCellEdits({});
                                                            setEditingCellKey(null);
                                                        }}
                                                        className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#7B1113] hover:underline cursor-pointer"
                                                    >
                                                        <RotateCcw className="h-3 w-3" />
                                                        Reset inline edits
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* RIGHT PANE: Document Preview Workspace */}
                            <div
                                className={cn(
                                    'flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs',
                                    isFullDocumentPreview ? 'col-span-1' : 'lg:col-span-8'
                                )}
                            >
                                {/* Preview Header Bar */}
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                                    <div className="flex items-center gap-3">
                                        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
                                            <FileText className="h-4 w-4 text-[#0B3A67]" />
                                            <span>Document Preview</span>
                                        </div>
                                        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px] font-bold">
                                            <button
                                                type="button"
                                                onClick={() => setPreviewEngine('sheet')}
                                                className={cn(
                                                    'rounded-md px-2.5 py-0.5 transition cursor-pointer',
                                                    previewEngine === 'sheet'
                                                        ? 'bg-white text-[#0B3A67] shadow-2xs'
                                                        : 'text-slate-500 hover:text-slate-800'
                                                )}
                                            >
                                                Editable Sheet
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPreviewEngine('pdf')}
                                                className={cn(
                                                    'rounded-md px-2.5 py-0.5 transition cursor-pointer',
                                                    previewEngine === 'pdf'
                                                        ? 'bg-white text-[#0B3A67] shadow-2xs'
                                                        : 'text-slate-500 hover:text-slate-800'
                                                )}
                                            >
                                                Actual PDF
                                            </button>
                                        </div>
                                    </div>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setIsFullDocumentPreview((v) => !v)}
                                        className="h-8 gap-1.5 rounded-lg border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                        {isFullDocumentPreview ? (
                                            <>
                                                <Minimize2 className="h-3.5 w-3.5 text-[#0B3A67]" />
                                                Show Inspector Sidebar
                                            </>
                                        ) : (
                                            <>
                                                <Maximize2 className="h-3.5 w-3.5 text-[#0B3A67]" />
                                                Open in Full Document Preview
                                            </>
                                        )}
                                    </Button>
                                </div>

                                {/* Viewer Controls Bar: Zoom | Page Pagination | Fit Width / Actual Size */}
                                {previewEngine === 'sheet' && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[#F8FAFC] px-4 py-2">
                                        {/* Zoom Controls */}
                                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-2xs">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFitMode('actual');
                                                    setZoomLevel((z) => Math.max(70, z - 10));
                                                }}
                                                title="Zoom out"
                                                className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                            >
                                                <ZoomOut className="h-3.5 w-3.5" />
                                            </button>
                                            <select
                                                value={zoomLevel}
                                                onChange={(e) => {
                                                    setFitMode('actual');
                                                    setZoomLevel(Number(e.target.value));
                                                }}
                                                aria-label="Zoom level"
                                                className="bg-transparent px-1 text-xs font-bold text-slate-700 focus:outline-none"
                                            >
                                                <option value={75}>75%</option>
                                                <option value={90}>90%</option>
                                                <option value={100}>100%</option>
                                                <option value={115}>115%</option>
                                                <option value={125}>125%</option>
                                            </select>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFitMode('actual');
                                                    setZoomLevel((z) => Math.min(130, z + 10));
                                                }}
                                                title="Zoom in"
                                                className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                            >
                                                <ZoomIn className="h-3.5 w-3.5" />
                                            </button>
                                        </div>

                                        {/* Page Pagination */}
                                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                                            <button
                                                type="button"
                                                disabled={safePreviewPage <= 1}
                                                onClick={() => setCurrentPreviewPage((p) => Math.max(1, p - 1))}
                                                className="rounded-md p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                                            >
                                                <ArrowLeft className="h-3.5 w-3.5" />
                                            </button>
                                            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-700 shadow-2xs">
                                                Page {safePreviewPage} of {totalPreviewPages}
                                            </span>
                                            <button
                                                type="button"
                                                disabled={safePreviewPage >= totalPreviewPages}
                                                onClick={() => setCurrentPreviewPage((p) => Math.min(totalPreviewPages, p + 1))}
                                                className="rounded-md p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                                            >
                                                <ArrowRight className="h-3.5 w-3.5" />
                                            </button>
                                        </div>

                                        {/* Fit Width / Actual Size */}
                                        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-bold shadow-2xs">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFitMode('fit');
                                                    setZoomLevel(100);
                                                }}
                                                className={cn(
                                                    'rounded-md px-2.5 py-1 transition cursor-pointer',
                                                    fitMode === 'fit'
                                                        ? 'bg-[#0B3A67] text-white shadow-2xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                )}
                                            >
                                                Fit Width
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFitMode('actual')}
                                                className={cn(
                                                    'rounded-md px-2.5 py-1 transition cursor-pointer',
                                                    fitMode === 'actual'
                                                        ? 'bg-[#0B3A67] text-white shadow-2xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                )}
                                            >
                                                Actual Size
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Paper Viewport */}
                                {previewEngine === 'pdf' ? (
                                    <div className="flex-1 bg-[#EBF0F6] p-3">
                                        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-md">
                                            {isBuildingPdfPreview || !pdfPreviewUrl ? (
                                                <div className="flex h-[560px] flex-col items-center justify-center text-slate-500">
                                                    <Loader2 className="h-7 w-7 animate-spin text-[#0B3A67]" />
                                                    <p className="mt-2.5 text-xs font-medium">
                                                        Rendering exact printable PDF preview...
                                                    </p>
                                                </div>
                                            ) : (
                                                <iframe
                                                    src={`${pdfPreviewUrl}#toolbar=1&navpanes=0`}
                                                    title="Formal Requirement Submission PDF Preview"
                                                    className="h-[580px] w-full border-0"
                                                />
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    payload && (
                                        <div className="flex-1 overflow-auto bg-[#EBF0F6] p-4 sm:p-6">
                                            <div
                                                style={
                                                    fitMode === 'actual' && zoomLevel !== 100
                                                        ? { transform: `scale(${zoomLevel / 100})`, transformOrigin: 'top center' }
                                                        : undefined
                                                }
                                                className={cn(
                                                    'mx-auto rounded-sm border border-slate-200/90 bg-white px-7 py-6 text-slate-900 shadow-[0_8px_30px_rgba(15,23,42,0.12)] transition-all duration-200',
                                                    fitMode === 'fit'
                                                        ? 'w-full max-w-[780px]'
                                                        : orientation === 'landscape'
                                                        ? 'w-[960px]'
                                                        : 'w-[680px]'
                                                )}
                                            >
                                                {/* 1. Institutional / College Header matching Reference Mockup */}
                                                <div className="flex items-center justify-center gap-4 border-b-2 border-[#7B1113] pb-3.5">
                                                    <img
                                                        src={payload.institution.logo_url || '/DSSC.jpg'}
                                                        alt="Institution Seal"
                                                        className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
                                                    />
                                                    <div className="border-l border-slate-300 pl-4 text-left leading-tight">
                                                        <p className="text-lg font-black tracking-tight text-slate-900">
                                                            Ascend{' '}
                                                            <span className="text-[#0B3A67]">
                                                                {payload.college.code || 'CIDS'}
                                                            </span>
                                                        </p>
                                                        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                                                            {payload.college.name}
                                                        </p>
                                                    </div>
                                                    {payload.college.logo_url && (
                                                        <img
                                                            src={payload.college.logo_url}
                                                            alt="College Seal"
                                                            className="ml-auto hidden h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-slate-200 sm:block"
                                                        />
                                                    )}
                                                </div>

                                                {/* 2. Editable Formal Document Heading */}
                                                <div className="mt-4 text-center">
                                                    <input
                                                        type="text"
                                                        value={documentTitle}
                                                        onChange={(e) => setDocumentTitle(e.target.value)}
                                                        aria-label="Formal Document Heading"
                                                        className="w-full rounded px-2 py-0.5 text-center text-base font-black uppercase tracking-wide text-slate-900 transition hover:bg-slate-50 focus:bg-blue-50/50 focus:outline-none focus:ring-1 focus:ring-[#0B3A67]/40"
                                                    />
                                                </div>

                                                {/* 3. Aligned 2-Column Metadata Block */}
                                                <div className="mt-3.5 grid grid-cols-1 gap-x-6 gap-y-1 text-[11px] sm:grid-cols-2">
                                                    <div className="space-y-1">
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Academic Period</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{payload.requirement.academic_year}, {payload.requirement.semester}
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Requirement Name</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{payload.requirement.title}
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Generated At</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{payload.generated_at}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <div className="space-y-1 sm:border-l sm:border-slate-200 sm:pl-5">
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Submission Status</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{statusFilterLabel}
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Program</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{programFilterLabel}
                                                            </span>
                                                        </div>
                                                        <div className="grid grid-cols-12">
                                                            <span className="col-span-5 font-bold text-slate-700">Deadline</span>
                                                            <span className="col-span-7 font-medium text-slate-800">
                                                                : &nbsp;{payload.requirement.due_date}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* 4. Compliance Summary Pill Bar (matching mockup) */}
                                                {includeSummary && (
                                                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F1F5F9] px-3.5 py-2 text-[11px] font-bold text-slate-800 border border-slate-200/80">
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <BarChart3 className="h-3.5 w-3.5 text-[#0B3A67]" />
                                                            Compliance Summary: {filteredRows.length} faculty{' '}
                                                            {filteredRows.length === 1 ? 'record' : 'records'}
                                                        </span>
                                                        <div className="flex items-center gap-4 border-l border-slate-300 pl-4">
                                                            <span className="inline-flex items-center gap-1 text-emerald-700">
                                                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                                                {submittedCountInView} Submitted
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 text-rose-700">
                                                                <XCircle className="h-3.5 w-3.5 text-rose-600" />
                                                                {pendingCountInView} Pending
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}

                                                {/* 5. Maroon Header Submission Table with Inline Cell Editing */}
                                                <div className="mt-3.5 overflow-x-auto rounded-sm border border-slate-300">
                                                    <table className="w-full border-collapse text-left text-[11px]">
                                                        <thead>
                                                            <tr className="bg-[#7B1113] text-white">
                                                                {resolvedColumns.map((col) => (
                                                                    <th
                                                                        key={col.key}
                                                                        className={cn(
                                                                            'border-r border-white/20 px-2.5 py-2 text-[10px] font-bold tracking-wide last:border-r-0',
                                                                            col.align === 'center' && 'text-center',
                                                                            col.align === 'right' && 'text-right'
                                                                        )}
                                                                    >
                                                                        <span className="inline-flex items-center gap-1">
                                                                            {col.label}
                                                                            {isColumnInlineEditable(col) && (
                                                                                <Pencil className="h-2.5 w-2.5 opacity-60" />
                                                                            )}
                                                                        </span>
                                                                    </th>
                                                                ))}
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-slate-200">
                                                            {paginatedPreviewRows.length > 0 ? (
                                                                paginatedPreviewRows.map((row, idx) => {
                                                                    const absoluteIndex = (safePreviewPage - 1) * rowsPerPreviewPage + idx + 1;
                                                                    return (
                                                                        <tr
                                                                            key={row.id}
                                                                            className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                                                                        >
                                                                            {resolvedColumns.map((col) => {
                                                                                const val = resolveCellValue(row, col, absoluteIndex);
                                                                                const editKey = `${row.id}:${col.key}`;
                                                                                const editable = isColumnInlineEditable(col);
                                                                                const isEditing = editingCellKey === editKey;
                                                                                const isModified = Object.prototype.hasOwnProperty.call(
                                                                                    cellEdits,
                                                                                    editKey
                                                                                );

                                                                                return (
                                                                                    <td
                                                                                        key={col.key}
                                                                                        onClick={() => {
                                                                                            if (editable && !isEditing) {
                                                                                                setEditingCellKey(editKey);
                                                                                            }
                                                                                        }}
                                                                                        title={editable ? 'Click to edit inline for export' : undefined}
                                                                                        className={cn(
                                                                                            'border-r border-slate-200 px-2.5 text-slate-800 last:border-r-0 transition-colors',
                                                                                            hasBlankSignoffCol ? 'py-2' : 'py-1.5',
                                                                                            col.key === 'faculty_name' && 'font-semibold text-slate-900',
                                                                                            col.align === 'center' && 'text-center',
                                                                                            col.align === 'right' && 'text-right',
                                                                                            editable && 'cursor-text hover:bg-blue-50/60',
                                                                                            isModified && 'bg-amber-50/60'
                                                                                        )}
                                                                                    >
                                                                                        {isEditing ? (
                                                                                            <input
                                                                                                type="text"
                                                                                                autoFocus
                                                                                                value={val}
                                                                                                onChange={(e) =>
                                                                                                    handleInlineCellChange(
                                                                                                        row.id,
                                                                                                        col.key,
                                                                                                        e.target.value
                                                                                                    )
                                                                                                }
                                                                                                onBlur={() => setEditingCellKey(null)}
                                                                                                onKeyDown={(e) => {
                                                                                                    if (e.key === 'Enter' || e.key === 'Escape') {
                                                                                                        setEditingCellKey(null);
                                                                                                    }
                                                                                                }}
                                                                                                className="w-full rounded border border-[#0B3A67] bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-900 focus:outline-none"
                                                                                            />
                                                                                        ) : (
                                                                                            <span>{val || (editable ? '' : '—')}</span>
                                                                                        )}
                                                                                    </td>
                                                                                );
                                                                            })}
                                                                        </tr>
                                                                    );
                                                                })
                                                            ) : (
                                                                <tr>
                                                                    <td
                                                                        colSpan={resolvedColumns.length}
                                                                        className="px-3 py-8 text-center text-xs italic text-slate-400"
                                                                    >
                                                                        No faculty submission records match the selected filters.
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </tbody>
                                                    </table>
                                                </div>

                                                {/* 6. Formal 3-Column Signatory Block (matching mockup) */}
                                                {includeSignatories && (
                                                    <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-3">
                                                        {[
                                                            {
                                                                heading: 'Prepared by:',
                                                                name: preparedBy.trim() || payload.prepared_by || 'System Admin',
                                                                title: preparedByTitle.trim() || 'Prepared by',
                                                            },
                                                            {
                                                                heading: 'Noted by:',
                                                                name: notedBy.trim() || payload.requirement.reviewer_name || 'Program Head',
                                                                title: notedByTitle.trim() || 'Noted by',
                                                            },
                                                            {
                                                                heading: 'Approved by:',
                                                                name: approvedBy.trim() || payload.college.dean_name || 'College Dean',
                                                                title: approvedByTitle.trim() || 'Approved by',
                                                            },
                                                        ].map((sig) => (
                                                            <div key={sig.heading} className="text-center">
                                                                <p className="text-[11px] font-bold text-slate-800">{sig.heading}</p>
                                                                <div className="mx-auto mt-7 w-4/5 border-b border-slate-500" />
                                                                <p className="mt-1.5 text-[11px] font-bold text-slate-900">
                                                                    {sig.name}
                                                                </p>
                                                                <p className="text-[10px] text-slate-500">({sig.title})</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Running Footer */}
                                                <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-2 text-[9px] text-slate-400">
                                                    <span>
                                                        {payload.institution.short_name} · {payload.college.code} &nbsp;|&nbsp;{' '}
                                                        {payload.requirement.title} &nbsp;|&nbsp; {payload.generated_at}
                                                    </span>
                                                    <span>
                                                        Page {safePreviewPage} of {totalPreviewPages}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    )
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Action Bar (matching mockup) */}
                <DialogFooter className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3.5 sm:justify-between">
                    <div className="flex items-center gap-2">
                        {activeView === 'preview' ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                    setIsFullDocumentPreview(false);
                                    setActiveView('configure');
                                }}
                                className="h-9 gap-1.5 rounded-xl border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                                <ArrowLeft className="h-3.5 w-3.5" />
                                Back to Customize
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setActiveView('preview')}
                                disabled={loading || !payload}
                                className="h-9 gap-1.5 rounded-xl border-[#0B3A67]/30 bg-white px-4 text-xs font-bold text-[#0B3A67] hover:bg-blue-50 cursor-pointer"
                            >
                                <Eye className="h-3.5 w-3.5" />
                                Preview Document
                            </Button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handlePrintPdf}
                            disabled={loading || !payload || isPrintingPdf}
                            className="h-9 gap-1.5 rounded-xl border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            {isPrintingPdf ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Printer className="h-3.5 w-3.5 text-slate-600" />
                            )}
                            Print Copy
                        </Button>
                        <Button
                            type="button"
                            onClick={handleDownloadDocx}
                            disabled={loading || !payload || isExportingDocx}
                            className="h-9 gap-1.5 rounded-xl bg-[#2563EB] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] cursor-pointer"
                        >
                            {isExportingDocx ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <FileDown className="h-3.5 w-3.5" />
                            )}
                            Download DOCX
                        </Button>
                        <Button
                            type="button"
                            onClick={handleDownloadPdf}
                            disabled={loading || !payload || isExportingPdf}
                            className="h-9 gap-1.5 rounded-xl bg-[#0B3A67] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#082B4D] cursor-pointer"
                        >
                            {isExportingPdf ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Download className="h-3.5 w-3.5" />
                            )}
                            Download PDF
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
