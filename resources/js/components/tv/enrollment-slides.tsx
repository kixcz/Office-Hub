import { Building2, GraduationCap, Layers, MapPin, User, Users } from 'lucide-react';

function EnrollmentDonutChart({
    slices,
    isDark = false,
}: {
    slices: Array<{ label: string; count: number; pct: number; color: string }>;
    isDark?: boolean;
}) {
    const total = slices.reduce((sum, s) => sum + s.count, 0);
    const radius = 75;
    const innerRadius = 38;
    const cx = 80;
    const cy = 80;

    let cumulativeAngle = -Math.PI / 2;
    const paths = slices.map((slice) => {
        const fraction = total > 0 ? slice.count / total : 0;
        const angle = fraction * Math.PI * 2;
        const startAngle = cumulativeAngle;
        const endAngle = cumulativeAngle + angle;
        cumulativeAngle = endAngle;

        const midAngle = startAngle + angle / 2;
        const labelRadius = (radius + innerRadius) / 2;
        const lx = cx + labelRadius * Math.cos(midAngle);
        const ly = cy + labelRadius * Math.sin(midAngle);

        if (fraction >= 0.999) {
            return {
                ...slice,
                isFull: true,
                d: '',
                lx: cx,
                ly: cy - labelRadius,
                fraction,
            };
        }

        const x1 = cx + radius * Math.cos(startAngle);
        const y1 = cy + radius * Math.sin(startAngle);
        const x2 = cx + radius * Math.cos(endAngle);
        const y2 = cy + radius * Math.sin(endAngle);
        const largeArc = angle > Math.PI ? 1 : 0;
        const d = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;

        return {
            ...slice,
            isFull: false,
            d,
            lx,
            ly,
            fraction,
        };
    });

    return (
        <div className="flex-1 flex items-center gap-4 min-h-0">
            <div className="relative shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 160 160" className="h-48 w-48 drop-shadow-sm">
                    {total === 0 ? (
                        <circle
                            cx={cx}
                            cy={cy}
                            r={radius}
                            fill={isDark ? '#1e293b' : '#f1f5f9'}
                        />
                    ) : (
                        paths.map((p) =>
                            p.count > 0 ? (
                                <g key={p.label}>
                                    {p.isFull ? (
                                        <circle cx={cx} cy={cy} r={radius} fill={p.color} />
                                    ) : (
                                        <path
                                            d={p.d}
                                            fill={p.color}
                                            stroke={isDark ? '#0f172a' : '#ffffff'}
                                            strokeWidth="2"
                                        />
                                    )}
                                    {p.fraction >= 0.08 && (
                                        <text
                                            x={p.lx}
                                            y={p.ly}
                                            textAnchor="middle"
                                            dominantBaseline="central"
                                            fill="#ffffff"
                                            fontSize="11.5"
                                            fontWeight="800"
                                        >
                                            {Math.round(p.pct)}%
                                        </text>
                                    )}
                                </g>
                            ) : null,
                        )
                    )}
                    <circle
                        cx={cx}
                        cy={cy}
                        r={innerRadius}
                        fill={isDark ? '#0f172a' : '#ffffff'}
                    />
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <div className="h-11 w-11 rounded-full bg-gradient-to-br from-[#0B3A67]/12 to-[#7B1113]/12 dark:from-sky-500/20 dark:to-rose-500/20 flex items-center justify-center">
                        <Users className="h-6 w-6 text-[#0B3A67] dark:text-sky-300" />
                    </div>
                </div>
            </div>
            <div className="flex-1 min-w-0 space-y-2">
                {slices.map((s) => (
                    <div key={s.label} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                            <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: s.color }}
                            />
                            <span className="font-bold truncate">{s.label}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-black">{s.count.toLocaleString()}</span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 w-10 text-right">
                                ({s.pct}%)
                            </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function SlideEnrollmentOverview({ data, isDark = false }: { data?: any; isDark?: boolean }) {
    const collegeCode: string = data?.college_code || 'CIDS';
    const periodLabel: string = data?.period_label || 'Current Academic Period';
    const dsscTotal: number = data?.dssc_total || 0;
    const freshmenTotal: number = data?.freshmen_total || 0;
    const freshmenPct: number = data?.freshmen_pct || 0;
    const continuingTotal: number = data?.continuing_total || 0;
    const continuingPct: number = data?.continuing_pct || 0;
    const maleTotal: number = data?.male_total || 0;
    const malePct: number = data?.male_pct || 0;
    const femaleTotal: number = data?.female_total || 0;
    const femalePct: number = data?.female_pct || 0;
    const hasBoth: boolean = !!data?.has_both_campuses;
    const scopeNotice: string | null = data?.scope_notice || null;
    const main = data?.main_campus || { name: 'Main Campus', total: 0, share_pct: 0 };
    const staCruz = data?.sta_cruz_campus || { name: 'Sta. Cruz Campus', total: 0, share_pct: 0 };
    const byProgram: any[] = Array.isArray(data?.by_program) ? data.by_program.slice(0, 4) : [];
    const byYear: any[] = Array.isArray(data?.by_year) ? data.by_year : [];
    const highlights = data?.highlights || {};

    const surface = isDark
        ? 'bg-slate-900/95 border-slate-800 text-slate-100'
        : 'bg-white border-slate-200/90 text-slate-900';

    const MiniBars = ({ tone }: { tone: 'navy' | 'maroon' }) => (
        <div className="flex items-end gap-1 h-8 shrink-0">
            {[35, 55, 75, 100].map((h, idx) => (
                <span
                    key={idx}
                    style={{ height: `${h}%` }}
                    className={`w-1.5 rounded-full ${
                        tone === 'navy'
                            ? idx < 2
                                ? 'bg-sky-200 dark:bg-sky-900'
                                : 'bg-gradient-to-t from-[#0B3A67] to-[#2563EB]'
                            : idx < 2
                                ? 'bg-rose-200 dark:bg-rose-900'
                                : 'bg-gradient-to-t from-[#7B1113] to-[#BE123C]'
                    }`}
                />
            ))}
        </div>
    );

    return (
        <div
            className={`w-full h-full flex flex-col p-5 gap-3.5 overflow-hidden ${
                isDark ? 'bg-slate-950 text-slate-100' : 'bg-[#F2F5F9] text-slate-900'
            }`}
        >
            {/* Top Header */}
            <div className="flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5">
                    <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#0B3A67] via-[#4A1C3D] to-[#7B1113] text-white flex items-center justify-center shadow-md shrink-0">
                        <GraduationCap className="h-6 w-6" />
                    </div>
                    <div className="h-9 w-1 rounded-full bg-gradient-to-b from-[#0B3A67] to-[#7B1113] shrink-0" />
                    <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                                Student Enrollment Overview
                            </h2>
                            {scopeNotice && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                    {scopeNotice}
                                </span>
                            )}
                        </div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {periodLabel}
                        </p>
                    </div>
                </div>
            </div>

            {/* Row 1: 4 KPI Cards */}
            <div className="grid grid-cols-4 gap-3 shrink-0">
                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-[#0B3A67]/10 dark:bg-sky-950/60 text-[#0B3A67] dark:text-sky-400 flex items-center justify-center shrink-0">
                            <Users className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Total Enrolled</div>
                            <div className="text-2xl font-black leading-tight">{dsscTotal.toLocaleString()}</div>
                            <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                                {hasBoth ? 'Both Campuses' : scopeNotice || 'Published Roster'}
                            </div>
                        </div>
                    </div>
                    <MiniBars tone="navy" />
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-[#0B3A67]/10 dark:bg-sky-950/60 text-[#0B3A67] dark:text-sky-400 flex items-center justify-center shrink-0">
                            <Building2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Main Campus</div>
                            <div className="text-2xl font-black leading-tight">{Number(main.total || 0).toLocaleString()}</div>
                            <div className="text-[10px] font-semibold text-slate-500 truncate">
                                {main.share_pct}% of total enrollment
                            </div>
                        </div>
                    </div>
                    <MiniBars tone="navy" />
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-[#7B1113]/10 dark:bg-rose-950/60 text-[#7B1113] dark:text-rose-400 flex items-center justify-center shrink-0">
                            <Building2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Sta. Cruz Campus</div>
                            <div className="text-2xl font-black leading-tight">{Number(staCruz.total || 0).toLocaleString()}</div>
                            <div className="text-[10px] font-semibold text-slate-500 truncate">
                                {staCruz.share_pct}% of total enrollment
                            </div>
                        </div>
                    </div>
                    <MiniBars tone="maroon" />
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-[#7B1113]/10 dark:bg-rose-950/60 text-[#7B1113] dark:text-rose-400 flex items-center justify-center shrink-0">
                            <GraduationCap className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">New / Freshmen</div>
                            <div className="text-2xl font-black leading-tight">{freshmenTotal.toLocaleString()}</div>
                            <div className="text-[10px] font-semibold text-slate-500 truncate">
                                {freshmenPct}% of total enrollment
                            </div>
                        </div>
                    </div>
                    <MiniBars tone="maroon" />
                </div>
            </div>

            {/* Row 2: Enrollment by Campus + Enrollment by Program */}
            <div className="grid grid-cols-12 gap-3.5 shrink-0">
                <div className={`col-span-6 rounded-2xl border p-4 space-y-3 shadow-2xs ${surface}`}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-[#0B3A67] dark:text-sky-400" />
                            <h3 className="text-sm font-extrabold">Enrollment by Campus</h3>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400">Campus Share</span>
                    </div>

                    <div className="space-y-2.5">
                        <div className="rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900/60 px-3.5 py-2.5 flex items-center gap-3">
                            <div className="h-9 w-9 rounded-lg bg-white dark:bg-slate-900 text-[#0B3A67] dark:text-sky-400 flex items-center justify-center shrink-0 shadow-2xs">
                                <Building2 className="h-4 w-4" />
                            </div>
                            <div className="w-32 shrink-0">
                                <div className="text-xs font-extrabold">Main Campus</div>
                                <div className="text-[10px] text-slate-500">{collegeCode} – Main</div>
                            </div>
                            <div className="w-20 shrink-0">
                                <div className="text-base font-black leading-tight">{Number(main.total || 0).toLocaleString()}</div>
                                <div className="text-[10px] text-slate-500">{main.share_pct}%</div>
                            </div>
                            <div className="flex-1 h-6 rounded-lg bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                                <div
                                    className="h-full rounded-lg bg-gradient-to-r from-[#0B3A67] to-[#1D4ED8] flex items-center justify-end pr-2 text-[10px] font-extrabold text-white"
                                    style={{ width: `${Math.max(18, Math.min(100, Number(main.share_pct || 0)))}%` }}
                                >
                                    {main.share_pct}%
                                </div>
                            </div>
                        </div>

                        <div className="rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 px-3.5 py-2.5 flex items-center gap-3">
                            <div className="h-9 w-9 rounded-lg bg-white dark:bg-slate-900 text-[#7B1113] dark:text-rose-400 flex items-center justify-center shrink-0 shadow-2xs">
                                <Building2 className="h-4 w-4" />
                            </div>
                            <div className="w-32 shrink-0">
                                <div className="text-xs font-extrabold">Sta. Cruz Campus</div>
                                <div className="text-[10px] text-slate-500">{collegeCode} – Sta. Cruz</div>
                            </div>
                            <div className="w-20 shrink-0">
                                <div className="text-base font-black leading-tight">{Number(staCruz.total || 0).toLocaleString()}</div>
                                <div className="text-[10px] text-slate-500">{staCruz.share_pct}%</div>
                            </div>
                            <div className="flex-1 h-6 rounded-lg bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                                <div
                                    className="h-full rounded-lg bg-gradient-to-r from-[#7B1113] to-[#9F1239] flex items-center justify-end pr-2 text-[10px] font-extrabold text-white"
                                    style={{ width: `${Math.max(18, Math.min(100, Number(staCruz.share_pct || 0)))}%` }}
                                >
                                    {staCruz.share_pct}%
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className={`col-span-6 rounded-2xl border p-4 space-y-2.5 shadow-2xs ${surface}`}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Layers className="h-4 w-4 text-[#7B1113] dark:text-rose-400" />
                            <h3 className="text-sm font-extrabold">Enrollment by Program</h3>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400">By Course Label</span>
                    </div>

                    {byProgram.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-400">No program enrollment data published yet.</div>
                    ) : (
                        <div className="space-y-2">
                            {byProgram.map((prog: any, idx: number) => (
                                <div key={prog.code} className="flex items-center gap-2.5">
                                    <span className="h-6 w-6 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                                        {idx + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between text-xs mb-0.5">
                                            <span className="font-extrabold truncate">
                                                {prog.code}{' '}
                                                <span className="font-normal text-slate-500 dark:text-slate-400">
                                                    – {prog.name}
                                                </span>
                                            </span>
                                        </div>
                                        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${
                                                    idx === 0
                                                        ? 'bg-gradient-to-r from-[#0B3A67] to-[#1D4ED8]'
                                                        : 'bg-gradient-to-r from-[#7B1113] to-[#9F1239]'
                                                }`}
                                                style={{ width: `${Math.max(8, Math.min(100, Number(prog.pct || 0)))}%` }}
                                            />
                                        </div>
                                    </div>
                                    <span className="text-xs font-black w-12 text-right shrink-0">
                                        {Number(prog.count || 0).toLocaleString()}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 w-12 text-center shrink-0">
                                        {prog.pct}%
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Row 3: Year Level Donut + Gender Donut + Quick Highlights */}
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3.5">
                <div className={`col-span-4 rounded-2xl border p-4 flex flex-col justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center justify-between mb-1">
                        <h3 className="text-sm font-extrabold">Year Level Distribution</h3>
                        <span className="text-[10px] font-semibold text-slate-400">1st – 4th Year</span>
                    </div>
                    <EnrollmentDonutChart
                        isDark={isDark}
                        slices={byYear.map((yr: any, idx: number) => ({
                            label: yr.label,
                            count: Number(yr.count || 0),
                            pct: Number(yr.pct || 0),
                            color: ['#0B3A67', '#1D4ED8', '#7B1113', '#BE123C'][idx % 4],
                        }))}
                    />
                </div>

                <div className={`col-span-4 rounded-2xl border p-4 flex flex-col justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center justify-between mb-1">
                        <h3 className="text-sm font-extrabold">Male vs. Female</h3>
                        <span className="text-[10px] font-semibold text-slate-400">Gender Distribution</span>
                    </div>
                    <EnrollmentDonutChart
                        isDark={isDark}
                        slices={[
                            { label: 'Male', count: maleTotal, pct: malePct, color: '#0B3A67' },
                            { label: 'Female', count: femaleTotal, pct: femalePct, color: '#7B1113' },
                        ]}
                    />
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                            Freshmen: <strong className="text-slate-800 dark:text-slate-100">{freshmenTotal.toLocaleString()}</strong> ({freshmenPct}%)
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                            Continuing: <strong className="text-slate-800 dark:text-slate-100">{continuingTotal.toLocaleString()}</strong> ({continuingPct}%)
                        </span>
                    </div>
                </div>

                <div className={`col-span-4 rounded-2xl border p-4 flex flex-col justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-extrabold">Quick Highlights</h3>
                        <span className="text-[10px] font-semibold text-slate-400">Live Summary</span>
                    </div>
                    <div className="space-y-2.5 flex-1 flex flex-col justify-center text-xs">
                        <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 flex items-center gap-2">
                            <Building2 className="h-3.5 w-3.5 text-[#0B3A67] dark:text-sky-400 shrink-0" />
                            <span className="truncate">
                                <strong>Highest Campus:</strong>{' '}
                                {highlights.top_campus?.name || 'Main Campus'} – {Number(highlights.top_campus?.count || 0).toLocaleString()} ({highlights.top_campus?.pct || 0}%)
                            </span>
                        </div>
                        <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 flex items-center gap-2">
                            <Layers className="h-3.5 w-3.5 text-[#7B1113] dark:text-rose-400 shrink-0" />
                            <span className="truncate">
                                <strong>Largest Program:</strong>{' '}
                                {highlights.top_program
                                    ? `${highlights.top_program.code} – ${highlights.top_program.count} (${highlights.top_program.pct}%)`
                                    : '—'}
                            </span>
                        </div>
                        <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 flex items-center gap-2">
                            <Users className="h-3.5 w-3.5 text-[#0B3A67] dark:text-sky-400 shrink-0" />
                            <span className="truncate">
                                <strong>Top Year Level:</strong>{' '}
                                {highlights.top_year
                                    ? `${highlights.top_year.label} – ${highlights.top_year.count} (${highlights.top_year.pct}%)`
                                    : '—'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function SlideCampusEnrollment({
    data,
    periodLabel = 'Current Academic Period',
    isDark = false,
}: {
    data?: any;
    periodLabel?: string;
    isDark?: boolean;
}) {
    const campusName: string = data?.name || 'Campus';
    const total: number = data?.total || 0;
    const sharePct: number = data?.share_pct || 0;
    const maleTotal: number = data?.male_total || 0;
    const malePct: number = data?.male_pct || 0;
    const femaleTotal: number = data?.female_total || 0;
    const femalePct: number = data?.female_pct || 0;
    const avgAge: number | null = data?.avg_age ?? null;
    const years: number[] = Array.isArray(data?.matrix?.years) ? data.matrix.years : [1, 2, 3, 4];
    const rows: any[] = Array.isArray(data?.matrix?.rows) ? data.matrix.rows : [];
    const yearBreakdown: any[] = Array.isArray(data?.year_breakdown) ? data.year_breakdown : [];
    const highlights = data?.highlights || {};

    const surface = isDark
        ? 'bg-slate-900/95 border-slate-800 text-slate-100'
        : 'bg-white border-slate-200/90 text-slate-900';

    return (
        <div
            className={`h-full w-full flex flex-col gap-3.5 p-5 overflow-hidden ${
                isDark ? 'bg-slate-950 text-slate-100' : 'bg-[#F2F5F9] text-slate-900'
            }`}
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#0B3A67] via-[#3A2346] to-[#7B1113] flex items-center justify-center shadow-md shrink-0">
                        <Building2 className="h-6 w-6 text-white" />
                    </div>
                    <div className="h-9 w-1 rounded-full bg-gradient-to-b from-[#0B3A67] to-[#7B1113]" />
                    <div>
                        <h2 className="text-2xl font-black tracking-tight leading-tight">{campusName} Enrollment</h2>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{periodLabel}</p>
                    </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B3A67] to-[#7B1113] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs">
                    {sharePct}% of DSSC Total
                </span>
            </div>

            {/* Row 1: 4 KPI Cards */}
            <div className="grid grid-cols-4 gap-3.5 shrink-0">
                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-[#0B3A67] dark:text-sky-300 flex items-center justify-center shrink-0">
                            <Users className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Campus Headcount</div>
                            <div className="text-2xl font-black tracking-tight leading-none mt-0.5">{total.toLocaleString()}</div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{sharePct}% of total</div>
                        </div>
                    </div>
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-[#0B3A67] dark:text-sky-300 flex items-center justify-center shrink-0">
                            <User className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Male Students</div>
                            <div className="text-2xl font-black tracking-tight leading-none mt-0.5 text-[#0B3A67] dark:text-sky-300">
                                {maleTotal.toLocaleString()}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{malePct}% of campus</div>
                        </div>
                    </div>
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-[#7B1113] dark:text-rose-300 flex items-center justify-center shrink-0">
                            <User className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Female Students</div>
                            <div className="text-2xl font-black tracking-tight leading-none mt-0.5 text-[#7B1113] dark:text-rose-300">
                                {femaleTotal.toLocaleString()}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{femalePct}% of campus</div>
                        </div>
                    </div>
                </div>

                <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between shadow-2xs ${surface}`}>
                    <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-[#7B1113] dark:text-rose-300 flex items-center justify-center shrink-0">
                            <GraduationCap className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Average Age</div>
                            <div className="text-2xl font-black tracking-tight leading-none mt-0.5">
                                {avgAge !== null ? `${avgAge} yrs` : '—'}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">Across all year levels</div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Row 2: Main Grid */}
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3.5">
                {/* Left: Program x Year Level Matrix */}
                <div className={`col-span-6 rounded-2xl border overflow-hidden shadow-2xs flex flex-col ${surface}`}>
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Layers className="h-4 w-4 text-[#0B3A67] dark:text-sky-400" />
                            <h3 className="text-sm font-extrabold">Enrollment by Program &amp; Year Level</h3>
                        </div>
                        <span className="text-[10px] font-semibold text-slate-400">Course Matrix</span>
                    </div>
                    {rows.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                            <GraduationCap className="h-10 w-10 text-slate-300 dark:text-slate-600 mb-2" />
                            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                                No published enrollment roster for {campusName} yet.
                            </p>
                        </div>
                    ) : (
                        <div className="overflow-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                        <th className="px-4 py-3 font-extrabold">Program</th>
                                        {years.map((y) => (
                                            <th key={y} className="px-3 py-3 text-right font-extrabold">
                                                Yr {y}
                                            </th>
                                        ))}
                                        <th className="px-4 py-3 text-right font-extrabold">Total</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                                    {rows.map((r) => (
                                        <tr key={r.program} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                                            <td className="px-4 py-3 font-extrabold">{r.program}</td>
                                            {years.map((y) => (
                                                <td key={y} className="px-3 py-3 text-right font-medium text-slate-600 dark:text-slate-300">
                                                    {(r.by_year?.[y] || 0).toLocaleString()}
                                                </td>
                                            ))}
                                            <td className="px-4 py-3 text-right font-black text-[#0B3A67] dark:text-sky-300">
                                                {(r.total || 0).toLocaleString()}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Right: Year Level Gender & Avg Age + Key Highlights */}
                <div className="col-span-6 flex flex-col gap-3.5 min-h-0">
                    <div className={`flex-1 rounded-2xl border overflow-hidden shadow-2xs flex flex-col ${surface}`}>
                        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Users className="h-4 w-4 text-[#7B1113] dark:text-rose-400" />
                                <h3 className="text-sm font-extrabold">Gender &amp; Average Age per Year Level</h3>
                            </div>
                            <span className="text-[10px] font-semibold text-slate-400">Male · Female · Avg. Age</span>
                        </div>
                        <div className="overflow-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
                                        <th className="px-4 py-2.5 font-extrabold">Year Level</th>
                                        <th className="px-3 py-2.5 text-right font-extrabold text-[#0B3A67] dark:text-sky-300">Male</th>
                                        <th className="px-3 py-2.5 text-right font-extrabold text-[#7B1113] dark:text-rose-300">Female</th>
                                        <th className="px-3 py-2.5 text-right font-extrabold">Total</th>
                                        <th className="px-4 py-2.5 text-right font-extrabold">Avg. Age</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                                    {yearBreakdown.map((yr: any) => (
                                        <tr key={yr.year} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                                            <td className="px-4 py-2.5 font-extrabold">{yr.label}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-[#0B3A67] dark:text-sky-300">
                                                {Number(yr.male || 0).toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-bold text-[#7B1113] dark:text-rose-300">
                                                {Number(yr.female || 0).toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-black">
                                                {Number(yr.total || 0).toLocaleString()}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-bold text-slate-700 dark:text-slate-200">
                                                {yr.avg_age !== null && yr.avg_age !== undefined ? `${yr.avg_age} yrs` : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className={`rounded-2xl border p-3.5 shadow-2xs shrink-0 ${surface}`}>
                        <div className="flex items-center justify-between mb-2">
                            <h3 className="text-sm font-extrabold">Key Highlights</h3>
                            <span className="text-[10px] font-semibold text-slate-400">{campusName} Summary</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 flex items-center gap-2">
                                <Layers className="h-3.5 w-3.5 text-[#0B3A67] dark:text-sky-400 shrink-0" />
                                <span className="truncate">
                                    <strong>Top Program:</strong>{' '}
                                    {highlights.top_program
                                        ? `${highlights.top_program.code} (${highlights.top_program.count}, ${highlights.top_program.pct}%)`
                                        : '—'}
                                </span>
                            </div>
                            <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 flex items-center gap-2">
                                <Users className="h-3.5 w-3.5 text-[#7B1113] dark:text-rose-400 shrink-0" />
                                <span className="truncate">
                                    <strong>Top Year:</strong>{' '}
                                    {highlights.top_year
                                        ? `${highlights.top_year.label} (${highlights.top_year.count}, ${highlights.top_year.pct}%)`
                                        : '—'}
                                </span>
                            </div>
                            <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 flex items-center gap-2">
                                <GraduationCap className="h-3.5 w-3.5 text-[#0B3A67] dark:text-sky-400 shrink-0" />
                                <span className="truncate">
                                    <strong>Freshmen:</strong> {Number(highlights.freshmen_count || 0).toLocaleString()} ({highlights.freshmen_pct || 0}%)
                                </span>
                            </div>
                            <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 flex items-center gap-2">
                                <User className="h-3.5 w-3.5 text-[#7B1113] dark:text-rose-400 shrink-0" />
                                <span className="truncate">
                                    <strong>Gender Split:</strong> {malePct}% M / {femalePct}% F
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
