import React, { useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import {
    Calendar,
    CheckCircle2,
    Clock,
    Eye,
    EyeOff,
    Info,
    RotateCcw,
    Save,
    Sparkles,
    Tv,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ExamWeekBannerPayload {
    is_active: boolean;
    is_exam_week: boolean;
    effective_mode: 'automatic' | 'custom' | 'hidden';
    exam_type: string | null;
    banner_text: string | null;
    start_date: string | null;
    end_date: string | null;
    date_range_label: string | null;
    show_regular_schedule: boolean;
    regular_schedule_label: string;
    exam_schedule_published: boolean;
    pending_message: string;
    exam_schedules: {
        id: number;
        exam_date_label: string;
        time_range: string;
        course_code: string;
        course_title: string;
        section: string;
        room_name: string;
        faculty_name: string;
    }[];
    config: {
        mode: 'automatic' | 'custom' | 'hidden';
        exam_type: 'Midterm' | 'Final';
        banner_text: string;
        start_date: string | null;
        end_date: string | null;
        hidden_until: string | null;
        show_regular_schedule: boolean;
        updated_by_name: string | null;
        updated_at: string | null;
    };
    official_dates: {
        academic_year: string | null;
        semester: string | null;
        midterm_start_date: string | null;
        midterm_end_date: string | null;
        final_start_date: string | null;
        final_end_date: string | null;
    };
    philippine_date: string;
}

interface Props {
    bannerData: ExamWeekBannerPayload;
    activeCollege: { id: number; code: string; name: string } | null;
}

function formatDateRangeClient(start: string | null, end: string | null): string {
    if (!start || !end) {
        return 'Date range not set';
    }
    const s = new Date(`${start}T00:00:00`);
    const e = new Date(`${end}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
        return `${start} – ${end}`;
    }
    const sStr = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const eStr = e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return sStr === eStr ? sStr : `${sStr} – ${eStr}`;
}

export function ExamWeekBannerSettingsCard({ bannerData, activeCollege }: Props) {
    const cfg = bannerData.config;
    const [mode, setMode] = useState<'automatic' | 'custom' | 'hidden'>(cfg.mode || 'automatic');
    const [examType, setExamType] = useState<'Midterm' | 'Final'>(cfg.exam_type || 'Midterm');
    const [bannerText, setBannerText] = useState(cfg.banner_text || '');
    const [startDate, setStartDate] = useState(cfg.start_date || bannerData.philippine_date || '');
    const [endDate, setEndDate] = useState(cfg.end_date || bannerData.philippine_date || '');
    const [hiddenUntil, setHiddenUntil] = useState(cfg.hidden_until || bannerData.philippine_date || '');
    const [showRegularSchedule, setShowRegularSchedule] = useState<boolean>(Boolean(cfg.show_regular_schedule));
    const [isSaving, setIsSaving] = useState(false);
    const [isResetting, setIsResetting] = useState(false);

    const preview = useMemo(() => {
        if (mode === 'hidden') {
            return {
                showBanner: false,
                title: 'Banner Suppressed',
                range: hiddenUntil ? `Hidden until ${hiddenUntil} (returns to Automatic after)` : 'Hidden',
                examType: null as string | null,
            };
        }
        if (mode === 'custom') {
            const label = bannerText.trim() || `${examType.toUpperCase()} EXAM WEEK`;
            return {
                showBanner: true,
                title: label,
                range: formatDateRangeClient(startDate, endDate),
                examType,
            };
        }

        // Automatic mode preview
        if (bannerData.is_active && bannerData.effective_mode === 'automatic') {
            return {
                showBanner: true,
                title: bannerData.banner_text || 'EXAM WEEK',
                range: bannerData.date_range_label || '',
                examType: bannerData.exam_type,
            };
        }

        const off = bannerData.official_dates;
        if (off.midterm_start_date && off.midterm_end_date) {
            return {
                showBanner: true,
                title: 'MIDTERM EXAM WEEK',
                range: `${formatDateRangeClient(off.midterm_start_date, off.midterm_end_date)} (Official · Automatic)`,
                examType: 'Midterm',
            };
        }
        if (off.final_start_date && off.final_end_date) {
            return {
                showBanner: true,
                title: 'FINAL EXAM WEEK',
                range: `${formatDateRangeClient(off.final_start_date, off.final_end_date)} (Official · Automatic)`,
                examType: 'Final',
            };
        }

        return {
            showBanner: false,
            title: 'No official exam dates set in Academic Periods',
            range: 'Configure Midterm/Final dates in Academic Periods or switch to Custom mode.',
            examType: null as string | null,
        };
    }, [mode, examType, bannerText, startDate, endDate, hiddenUntil, bannerData]);

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        router.post(
            '/tv-config/settings/exam-week-banner',
            {
                mode,
                exam_type: examType,
                banner_text: bannerText,
                start_date: mode === 'custom' ? startDate : null,
                end_date: mode === 'custom' ? endDate : null,
                hidden_until: mode === 'hidden' ? hiddenUntil : null,
                show_regular_schedule: showRegularSchedule,
            },
            {
                preserveScroll: true,
                onFinish: () => setIsSaving(false),
            }
        );
    };

    const handleReset = () => {
        setIsResetting(true);
        router.post(
            '/tv-config/settings/exam-week-banner/reset',
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    setMode('automatic');
                    setBannerText('');
                },
                onFinish: () => setIsResetting(false),
            }
        );
    };

    return (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B3A67] to-[#7B1113] text-white shadow-xs">
                        <Calendar className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-black text-slate-900">
                                Faculty Schedule — Exam Week Banner
                            </h3>
                            {activeCollege && (
                                <span className="rounded-full bg-[#0B3A67]/10 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0B3A67]">
                                    {activeCollege.code}
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Manage the Exam Week Banner independently for your college. Changes apply on the next TV refresh.
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={handleReset}
                    disabled={isResetting || isSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                    <RotateCcw className={cn('h-3.5 w-3.5', isResetting && 'animate-spin')} />
                    Reset to Automatic
                </button>
            </div>

            {/* Official Academic Period Reference */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                    <Info className="h-4 w-4 text-[#0B3A67] shrink-0" />
                    <span className="font-bold">
                        Official Academic Period ({bannerData.official_dates.academic_year || 'Current'} ·{' '}
                        {bannerData.official_dates.semester || 'Semester'}):
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600">
                    <span>
                        Midterm:{' '}
                        <strong className="text-slate-900">
                            {formatDateRangeClient(
                                bannerData.official_dates.midterm_start_date,
                                bannerData.official_dates.midterm_end_date
                            )}
                        </strong>
                    </span>
                    <span>
                        Final:{' '}
                        <strong className="text-slate-900">
                            {formatDateRangeClient(
                                bannerData.official_dates.final_start_date,
                                bannerData.official_dates.final_end_date
                            )}
                        </strong>
                    </span>
                </div>
            </div>

            <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: Controls */}
                <div className="lg:col-span-7 space-y-4">
                    {/* 3-Mode Selector */}
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700">Banner Display Mode</label>
                        <div className="grid grid-cols-3 gap-2">
                            {(
                                [
                                    { key: 'automatic', label: 'Automatic', desc: 'Follows official dates' },
                                    { key: 'custom', label: 'Custom', desc: 'College override' },
                                    { key: 'hidden', label: 'Hidden', desc: 'Suppress until date' },
                                ] as const
                            ).map((item) => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setMode(item.key)}
                                    className={cn(
                                        'rounded-xl border p-3 text-left transition cursor-pointer',
                                        mode === item.key
                                            ? 'border-[#0B3A67] bg-[#0B3A67]/[0.06] ring-1 ring-[#0B3A67]/20'
                                            : 'border-slate-200 bg-white hover:bg-slate-50'
                                    )}
                                >
                                    <p className="text-xs font-extrabold text-slate-900">{item.label}</p>
                                    <p className="text-[10px] text-slate-500 mt-0.5">{item.desc}</p>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Custom Mode Inputs */}
                    {mode === 'custom' && (
                        <div className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-3.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-slate-700">Exam Type</label>
                                    <select
                                        value={examType}
                                        onChange={(e) => setExamType(e.target.value as 'Midterm' | 'Final')}
                                        className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                    >
                                        <option value="Midterm">Midterm</option>
                                        <option value="Final">Final</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-slate-700">Banner Text</label>
                                    <input
                                        type="text"
                                        value={bannerText}
                                        onChange={(e) => setBannerText(e.target.value)}
                                        placeholder={`${examType.toUpperCase()} EXAM WEEK`}
                                        className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-slate-700">Start Date *</label>
                                    <input
                                        type="date"
                                        required
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                        className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-xs font-bold text-slate-700">End Date *</label>
                                    <input
                                        type="date"
                                        required
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                        className="h-9.5 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
                                    />
                                </div>
                            </div>
                            <p className="text-[11px] text-slate-500">
                                Returns to Automatic mode automatically after the end date expires (Philippine time).
                            </p>
                        </div>
                    )}

                    {/* Hidden Mode Input */}
                    {mode === 'hidden' && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2">
                            <label className="text-xs font-bold text-amber-900">Suppress Banner Until Date *</label>
                            <input
                                type="date"
                                required
                                value={hiddenUntil}
                                onChange={(e) => setHiddenUntil(e.target.value)}
                                className="h-9.5 w-full sm:w-60 rounded-xl border border-amber-300 bg-white px-3 text-xs font-semibold text-slate-800"
                            />
                            <p className="text-[11px] text-amber-800/80">
                                The Exam Week Banner will remain hidden through this date and automatically return to Automatic mode afterward.
                            </p>
                        </div>
                    )}

                    {/* Regular Schedule Reference Toggle */}
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5">
                        <input
                            type="checkbox"
                            checked={showRegularSchedule}
                            onChange={(e) => setShowRegularSchedule(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#0B3A67]"
                        />
                        <div>
                            <p className="text-xs font-extrabold text-slate-800">
                                Keep regular faculty timetable visible during exam week
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                When enabled, displays below the exam schedule labeled:{' '}
                                <span className="font-semibold text-slate-700">
                                    &ldquo;Regular Faculty Schedule — for reference during exam week&rdquo;
                                </span>
                                .
                            </p>
                        </div>
                    </label>

                    {/* Audit & Save Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {cfg.updated_at ? (
                                <span>
                                    Last updated by <strong className="text-slate-700">{cfg.updated_by_name || 'College Admin'}</strong> on{' '}
                                    <strong className="text-slate-700">{cfg.updated_at}</strong>
                                </span>
                            ) : (
                                <span>Using default Automatic mode (no manual overrides yet).</span>
                            )}
                        </div>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:opacity-95 cursor-pointer disabled:opacity-50"
                        >
                            <Save className="h-3.5 w-3.5" />
                            {isSaving ? 'Saving...' : 'Save Banner Settings'}
                        </button>
                    </div>
                </div>

                {/* Right Column: Live Slide Preview before saving */}
                <div className="lg:col-span-5 flex flex-col">
                    <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                            <Tv className="h-3.5 w-3.5 text-[#7B1113]" />
                            Live Slide Preview (Faculty Schedule)
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Before Saving
                        </span>
                    </div>

                    <div className="flex-1 rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white shadow-inner flex flex-col gap-3">
                        <div className="flex items-center justify-between border-b border-white/10 pb-2">
                            <span className="text-xs font-black tracking-tight">
                                Slide 7 · Faculty Schedule
                            </span>
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/80">
                                {activeCollege?.code || 'College'} TV
                            </span>
                        </div>

                        {preview.showBanner ? (
                            <div className="rounded-xl bg-gradient-to-r from-[#0B3A67] via-[#3A2246] to-[#7B1113] px-3.5 py-2.5 border border-white/15">
                                <div className="flex items-center gap-2">
                                    <Sparkles className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                                    <p className="text-xs font-black uppercase tracking-wider text-white">
                                        {preview.title}
                                    </p>
                                </div>
                                <p className="text-[11px] font-semibold text-white/85 mt-0.5">
                                    {preview.range}
                                </p>
                            </div>
                        ) : (
                            <div className="rounded-xl border border-dashed border-white/20 bg-white/5 px-3.5 py-2.5 text-[11px] text-white/70 flex items-center gap-2">
                                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                <span>{preview.title} — {preview.range}</span>
                            </div>
                        )}

                        {preview.showBanner && (
                            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-1.5">
                                <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                                    Published Exam Schedule ({preview.examType || 'Exam'})
                                </p>
                                {bannerData.exam_schedule_published ? (
                                    <p className="text-[11px] text-white/80 flex items-center gap-1.5">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                        {bannerData.exam_schedules.length} published exam assignment(s) ready to display.
                                    </p>
                                ) : (
                                    <p className="text-[11px] italic text-white/75">
                                        Exam schedule has yet to be published.
                                    </p>
                                )}
                            </div>
                        )}

                        {preview.showBanner && showRegularSchedule && (
                            <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[10px] font-bold text-sky-200 flex items-center gap-1.5">
                                <Eye className="h-3 w-3 shrink-0" />
                                Regular Faculty Schedule — for reference during exam week
                            </div>
                        )}

                        <p className="mt-auto text-[10px] text-white/50">
                            Exam dates, times, rooms, and assigned faculty are managed through the Exam Schedule publishing workflow.
                        </p>
                    </div>
                </div>
            </form>
        </div>
    );
}
