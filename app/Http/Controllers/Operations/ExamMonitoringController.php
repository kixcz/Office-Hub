<?php

namespace App\Http\Controllers\Operations;

use App\Http\Controllers\Controller;
use App\Http\Controllers\TvDisplayController;
use App\Models\AcademicPeriod;
use App\Models\College;
use App\Models\ExamSchedule;
use App\Models\Faculty;
use App\Models\Program;
use App\Models\RoomSchedule;
use App\Models\TvSetting;
use App\Services\PortalContextService;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use ZipArchive;

class ExamMonitoringController extends Controller
{
    /**
     * Display the Exam Monitoring Hub.
     */
    public function index(Request $request): Response
    {
        $currentPeriod = AcademicPeriod::current() ?? AcademicPeriod::first();
        $user = $request->user();
        $isSuperAdmin = $user?->hasRole('System Administrator') ?? false;
        $isDean = $user?->hasRole('Dean') ?? false;
        $isProgramHead = $user?->hasRole('Program Head') || ($user?->hasRole('Program Chair') ?? false);
        $userProgramId = $user?->faculty?->program_id;
        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];

        // Auto-flag passed scheduled exams as Awaiting Confirmation
        ExamSchedule::where('status', 'Scheduled')
            ->whereDate('exam_date', '<', now()->toDateString())
            ->update(['status' => 'Awaiting Confirmation']);

        // Base query with relationships — strictly scoped to the active college
        $query = ExamSchedule::with(['faculty', 'program', 'academicPeriod'])
            ->orderBy('exam_date')
            ->orderBy('start_time');

        if (! empty($collegeProgramIds)) {
            $query->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }

        if ($isProgramHead && ! $isSuperAdmin && ! $isDean && $userProgramId) {
            $query->where('program_id', $userProgramId);
        }

        // Apply filters
        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }
        if ($request->filled('program_id') && (! $isProgramHead || $isSuperAdmin || $isDean)) {
            $query->where('program_id', $request->input('program_id'));
        }
        if ($request->filled('exam_type')) {
            $query->where('exam_type', $request->input('exam_type'));
        }
        if ($request->filled('faculty_id')) {
            $query->where('faculty_id', $request->input('faculty_id'));
        }
        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('course_code', 'like', "%{$search}%")
                    ->orWhere('course_title', 'like', "%{$search}%")
                    ->orWhere('section', 'like', "%{$search}%")
                    ->orWhere('room_name', 'like', "%{$search}%");
            });
        }

        $allExams = $query->get();

        // Operational metrics — strictly scoped to active college
        $examMetricsQuery = ExamSchedule::query();
        if (! empty($collegeProgramIds)) {
            $examMetricsQuery->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }
        if ($isProgramHead && ! $isSuperAdmin && ! $isDean && $userProgramId) {
            $examMetricsQuery->where('program_id', $userProgramId);
        }

        // Operational metrics
        $metrics = [
            'total_exams' => (clone $examMetricsQuery)->count(),
            'scheduled_today' => (clone $examMetricsQuery)->whereDate('exam_date', now()->toDateString())->count(),
            'awaiting_confirmation' => (clone $examMetricsQuery)->where('status', 'Awaiting Confirmation')->count(),
            'conducted' => (clone $examMetricsQuery)->where('status', 'Conducted')->count(),
            'rescheduled' => (clone $examMetricsQuery)->where('status', 'Rescheduled')->count(),
            'not_conducted' => (clone $examMetricsQuery)->where('status', 'Not Conducted')->count(),
        ];

        $conductedPercentage = $metrics['total_exams'] > 0
            ? round(($metrics['conducted'] / $metrics['total_exams']) * 100, 1)
            : 0;
        $metrics['conducted_percentage'] = $conductedPercentage;

        // Context data for creating new exam schedule — strictly scoped to active college
        $facultiesQuery = Faculty::orderBy('last_name');
        if (! empty($collegeProgramIds)) {
            $facultiesQuery->whereIn('program_id', $collegeProgramIds);
        }
        if ($isProgramHead && ! $isSuperAdmin && ! $isDean && $userProgramId) {
            $facultiesQuery->where('program_id', $userProgramId);
        }
        $faculties = $facultiesQuery->get();

        $programs = ($isProgramHead && ! $isSuperAdmin && ! $isDean && $userProgramId)
            ? Program::where('id', $userProgramId)->orderBy('code')->get()
            : Program::when($collegeId, fn ($q) => $q->where('college_id', $collegeId))->orderBy('code')->get();

        $academicPeriods = AcademicPeriod::orderBy('start_date', 'desc')->get();

        $existingOfferings = RoomSchedule::select('id', 'course_code', 'course_title', 'section', 'room_name', 'faculty_id', 'instructor')
            ->when(! empty($collegeProgramIds), fn ($q) => $q->whereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds)))
            ->distinct()
            ->get();
        $rooms = RoomSchedule::select('room_name')->distinct()->whereNotNull('room_name')->pluck('room_name');

        $activeCollege = $collegeId ? College::find($collegeId) : null;

        return Inertia::render('operations/exam-monitoring/index', [
            'currentPeriod' => $currentPeriod,
            'academicPeriods' => $academicPeriods,
            'exams' => $allExams,
            'metrics' => $metrics,
            'faculties' => $faculties,
            'programs' => $programs,
            'existingOfferings' => $existingOfferings,
            'rooms' => $rooms,
            'college' => $activeCollege ? [
                'id' => $activeCollege->id,
                'code' => $activeCollege->code,
                'name' => $activeCollege->name,
                'logo_url' => $activeCollege->logo_url,
            ] : null,
            'filters' => $request->only(['status', 'program_id', 'exam_type', 'faculty_id', 'search']),
            'user_permissions' => [
                'is_super_admin' => $isSuperAdmin,
                'is_dean' => $isDean,
                'is_program_head' => $isProgramHead,
            ],
        ]);
    }

    /**
     * Store a newly created Exam Schedule.
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'academic_period_id' => 'nullable|exists:academic_periods,id',
            'program_id' => 'nullable|exists:programs,id',
            'faculty_id' => 'required|exists:faculties,id',
            'room_schedule_id' => 'nullable|exists:room_schedules,id',
            'course_code' => 'required|string',
            'course_title' => 'required|string',
            'section' => 'required|string',
            'year_level' => 'nullable|string',
            'exam_type' => 'required|string',
            'component_type' => 'nullable|string',
            'custom_exam_title' => 'nullable|string',
            'exam_date' => 'required|date',
            'day_of_week' => 'nullable|string',
            'start_time' => 'required|string',
            'end_time' => 'required|string',
            'room_name' => 'required|string',
            'modality' => 'nullable|string',
            'proctor_name' => 'nullable|string',
            'is_confirmed' => 'nullable|boolean',
            'notes' => 'nullable|string',
        ]);

        $currentPeriod = AcademicPeriod::current() ?? AcademicPeriod::first();
        $dayOfWeek = $validated['day_of_week'] ?? Carbon::parse($validated['exam_date'])->format('l');

        // Obvious overlap check for room or faculty
        $roomConflict = ExamSchedule::where('room_name', $validated['room_name'])
            ->whereDate('exam_date', $validated['exam_date'])
            ->where('status', '!=', 'Cancelled')
            ->where(function ($q) use ($validated) {
                $q->whereBetween('start_time', [$validated['start_time'], $validated['end_time']])
                    ->orWhereBetween('end_time', [$validated['start_time'], $validated['end_time']]);
            })
            ->first();

        if ($roomConflict) {
            return redirect()->back()->withErrors([
                'room_name' => "Room {$validated['room_name']} is already scheduled for {$roomConflict->course_code} ({$roomConflict->start_time} - {$roomConflict->end_time}) on this date.",
            ]);
        }

        ExamSchedule::create([
            'academic_period_id' => $validated['academic_period_id'] ?? ($currentPeriod ? $currentPeriod->id : null),
            'program_id' => $validated['program_id'] ?? null,
            'faculty_id' => $validated['faculty_id'],
            'room_schedule_id' => $validated['room_schedule_id'] ?? null,
            'course_code' => $validated['course_code'],
            'course_title' => $validated['course_title'],
            'section' => $validated['section'],
            'year_level' => $validated['year_level'] ?? null,
            'exam_type' => $validated['exam_type'],
            'component_type' => $validated['component_type'] ?? 'Lecture',
            'custom_exam_title' => $validated['custom_exam_title'] ?? null,
            'exam_date' => $validated['exam_date'],
            'day_of_week' => $dayOfWeek,
            'start_time' => $validated['start_time'],
            'end_time' => $validated['end_time'],
            'room_name' => $validated['room_name'],
            'modality' => $validated['modality'] ?? 'Face-to-Face',
            'proctor_name' => $validated['proctor_name'] ?? null,
            'is_confirmed' => $validated['is_confirmed'] ?? true,
            'notes' => $validated['notes'] ?? null,
            'status' => 'Scheduled',
        ]);

        return redirect()->back()->with('success', 'Examination schedule created successfully.');
    }

    /**
     * Mark an examination as Conducted.
     */
    public function markConducted(Request $request, ExamSchedule $examSchedule)
    {
        $validated = $request->validate([
            'actual_start_time' => 'nullable|string',
            'actual_end_time' => 'nullable|string',
            'attendance_count' => 'nullable|integer',
            'remarks' => 'nullable|string',
            'irregularities_reported' => 'nullable|string',
            'evidence_attachment' => 'nullable|file|mimes:jpeg,png,pdf|max:10240',
        ]);

        $evidencePath = $examSchedule->evidence_attachment_path;
        if ($request->hasFile('evidence_attachment')) {
            $evidencePath = $request->file('evidence_attachment')->store('exam_evidence', 'public');
        }

        $examSchedule->update([
            'status' => 'Conducted',
            'conducted_at' => now(),
            'confirmed_by_user_id' => auth()->id(),
            'actual_start_time' => $validated['actual_start_time'] ?? $examSchedule->start_time,
            'actual_end_time' => $validated['actual_end_time'] ?? $examSchedule->end_time,
            'attendance_count' => $validated['attendance_count'] ?? null,
            'remarks' => $validated['remarks'] ?? 'Examination conducted smoothly as scheduled.',
            'irregularities_reported' => $validated['irregularities_reported'] ?? null,
            'evidence_attachment_path' => $evidencePath,
        ]);

        return redirect()->back()->with('success', "Exam for {$examSchedule->course_code} marked as Conducted.");
    }

    /**
     * Mark an examination as Not Conducted.
     */
    public function markNotConducted(Request $request, ExamSchedule $examSchedule)
    {
        $validated = $request->validate([
            'non_conducted_reason' => 'required|string',
            'non_conducted_remarks' => 'nullable|string',
            'rescheduled_target_date' => 'nullable|date',
        ]);

        $examSchedule->update([
            'status' => 'Not Conducted',
            'confirmed_by_user_id' => auth()->id(),
            'non_conducted_reason' => $validated['non_conducted_reason'],
            'non_conducted_remarks' => $validated['non_conducted_remarks'] ?? null,
            'rescheduled_target_date' => $validated['rescheduled_target_date'] ?? null,
        ]);

        return redirect()->back()->with('success', "Exam for {$examSchedule->course_code} marked as Not Conducted ({$validated['non_conducted_reason']}).");
    }

    /**
     * Reschedule an examination.
     */
    public function reschedule(Request $request, ExamSchedule $examSchedule)
    {
        $validated = $request->validate([
            'exam_date' => 'required|date',
            'start_time' => 'required|string',
            'end_time' => 'required|string',
            'room_name' => 'required|string',
            'notes' => 'nullable|string',
        ]);

        $examSchedule->update([
            'exam_date' => $validated['exam_date'],
            'start_time' => $validated['start_time'],
            'end_time' => $validated['end_time'],
            'room_name' => $validated['room_name'],
            'status' => 'Rescheduled',
            'notes' => ($examSchedule->notes ? $examSchedule->notes."\n" : '').'Rescheduled on '.now()->toFormattedDateString().': '.($validated['notes'] ?? 'Updated timetable.'),
        ]);

        return redirect()->back()->with('success', "Exam for {$examSchedule->course_code} successfully rescheduled to {$validated['exam_date']}.");
    }

    /**
     * TV Spotlight / Display Widget Data Endpoint.
     */
    public function tvWidgetData()
    {
        $today = now()->toDateString();

        $todayExams = ExamSchedule::whereDate('exam_date', $today)
            ->whereIn('status', ['Scheduled', 'Conducted', 'Awaiting Confirmation'])
            ->orderBy('start_time')
            ->get(['id', 'course_code', 'course_title', 'section', 'room_name', 'start_time', 'end_time', 'exam_type', 'modality', 'status']);

        $upcomingExams = ExamSchedule::whereDate('exam_date', '>', $today)
            ->where('status', 'Scheduled')
            ->orderBy('exam_date')
            ->orderBy('start_time')
            ->take(8)
            ->get(['id', 'course_code', 'course_title', 'section', 'room_name', 'exam_date', 'start_time', 'exam_type']);

        $roomsInUse = ExamSchedule::whereDate('exam_date', $today)
            ->where('status', 'Scheduled')
            ->distinct()
            ->pluck('room_name');

        return response()->json([
            'today_exams' => $todayExams,
            'upcoming_exams' => $upcomingExams,
            'rooms_in_use' => $roomsInUse,
            'conducted_today_count' => ExamSchedule::whereDate('exam_date', $today)->where('status', 'Conducted')->count(),
            'total_today_count' => $todayExams->count(),
        ]);
    }

    /**
     * Populate exam schedules directly from the regular faculty timetable ("Same as Regular Faculty Schedule").
     */
    public function syncFromRegularSchedule(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'exam_type' => 'nullable|string|in:Prelim,Midterm,Final',
            'program_id' => 'nullable|integer|exists:programs,id',
        ]);

        $examType = $validated['exam_type'] ?? 'Midterm';
        $programIdFilter = $validated['program_id'] ?? null;
        $currentPeriod = AcademicPeriod::current() ?? AcademicPeriod::latest('id')->first();

        $today = Carbon::now('Asia/Manila')->startOfDay();

        $isoDayMap = [
            'monday' => 1, 'mon' => 1,
            'tuesday' => 2, 'tue' => 2,
            'wednesday' => 3, 'wed' => 3,
            'thursday' => 4, 'thu' => 4,
            'friday' => 5, 'fri' => 5,
            'saturday' => 6, 'sat' => 6,
            'sunday' => 7, 'sun' => 7,
        ];

        $created = 0;
        $updated = 0;

        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];

        $roomSchedules = RoomSchedule::with('faculty')
            ->whereNotNull('faculty_id')
            ->when(! empty($collegeProgramIds), fn ($q) => $q->whereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds)))
            ->when($programIdFilter, fn ($q) => $q->whereHas('faculty', fn ($fq) => $fq->where('program_id', $programIdFilter)))
            ->get();

        foreach ($roomSchedules as $rs) {
            $dayKey = strtolower(trim((string) ($rs->day_of_week ?? 'monday')));
            $targetIsoDay = $isoDayMap[$dayKey] ?? 1;
            $daysAhead = ($targetIsoDay - $today->dayOfWeekIso + 7) % 7;
            $examDate = $today->copy()->addDays($daysAhead)->toDateString();

            $record = ExamSchedule::updateOrCreate(
                [
                    'academic_period_id' => $currentPeriod?->id,
                    'faculty_id' => $rs->faculty_id,
                    'course_code' => $rs->course_code ?: 'COURSE',
                    'section' => $rs->section ?: 'General',
                    'exam_type' => $examType,
                ],
                [
                    'program_id' => $rs->faculty?->program_id ?? $programIdFilter,
                    'room_schedule_id' => $rs->id,
                    'course_title' => $rs->course_title ?: ($rs->course_code ?: 'Course'),
                    'component_type' => 'Laboratory',
                    'exam_date' => $examDate,
                    'day_of_week' => Carbon::parse($examDate)->format('l'),
                    'start_time' => $rs->start_time ?: '08:00:00',
                    'end_time' => $rs->end_time ?: '10:00:00',
                    'room_name' => $rs->room_name ?: 'TBA',
                    'modality' => 'Face-to-Face',
                    'proctor_name' => $rs->faculty ? trim("{$rs->faculty->first_name} {$rs->faculty->last_name}") : ($rs->instructor ?: 'TBA'),
                    'notes' => 'Same as Regular Faculty Schedule',
                    'is_confirmed' => true,
                    'status' => 'Scheduled',
                ]
            );

            if ($record->wasRecentlyCreated) {
                $created++;
            } else {
                $updated++;
            }
        }

        TvSetting::updateOrCreate(
            ['key' => 'exam_schedule_same_as_regular_college_'.($collegeId ?: 0)],
            ['value' => '1']
        );

        TvDisplayController::bustCache();

        $total = $created + $updated;
        if ($total === 0) {
            return redirect()->back()->with('error', 'No regular faculty schedule records were found to mirror.');
        }

        return redirect()->back()->with(
            'success',
            "Aligned {$total} {$examType} exam schedule(s) with the Regular Faculty Schedule ({$created} added, {$updated} updated)."
        );
    }

    /**
     * Bulk mark scoped exam schedules as Conducted or Not Conducted.
     */
    public function bulkUpdateStatus(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'status' => 'required|string|in:Scheduled,Conducted,Not Conducted',
            'exam_ids' => 'required|array|min:1',
            'exam_ids.*' => 'integer',
        ]);

        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];

        $query = ExamSchedule::whereIn('id', $validated['exam_ids']);

        if (! empty($collegeProgramIds)) {
            $query->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }

        $payload = [
            'status' => $validated['status'],
        ];

        if ($validated['status'] === 'Conducted') {
            $payload['conducted_at'] = now();
            $payload['confirmed_by_user_id'] = $request->user()?->id;
        } else {
            $payload['conducted_at'] = null;
        }

        $updatedCount = $query->update($payload);

        TvDisplayController::bustCache();

        return redirect()->back()->with(
            'success',
            "Marked {$updatedCount} examination schedule(s) as {$validated['status']}."
        );
    }

    /**
     * Remove all scoped exam schedules matching the selected IDs.
     */
    public function bulkDestroy(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'exam_ids' => 'required|array|min:1',
            'exam_ids.*' => 'integer',
        ]);

        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];

        $query = ExamSchedule::whereIn('id', $validated['exam_ids']);

        if (! empty($collegeProgramIds)) {
            $query->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }

        $deletedCount = $query->delete();

        $remainingQuery = ExamSchedule::query();
        if (! empty($collegeProgramIds)) {
            $remainingQuery->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }
        if ($remainingQuery->count() === 0) {
            TvSetting::where('key', 'exam_schedule_same_as_regular_college_'.($collegeId ?: 0))->delete();
        }

        TvDisplayController::bustCache();

        return redirect()->back()->with(
            'success',
            "Removed {$deletedCount} examination schedule(s)."
        );
    }

    /**
     * Download a professional academic Exam Monitoring document in .docx format with configurable header, columns, program filter, and signatories.
     */
    public function exportDocx(Request $request): HttpResponse
    {
        $title = trim((string) $request->input('document_title', 'EXAMINATION MONITORING & PROCTORING LOG')) ?: 'EXAMINATION MONITORING & PROCTORING LOG';
        $orientation = strtolower((string) $request->input('orientation', 'landscape')) === 'portrait' ? 'portrait' : 'landscape';
        $programId = $request->input('program_id');
        $examType = $request->input('exam_type');
        $columns = $request->input('columns', ['row_number', 'exam_date', 'time_range', 'course', 'section', 'room_name', 'faculty', 'status', 'remarks']);
        if (! is_array($columns) || empty($columns)) {
            $columns = ['row_number', 'exam_date', 'time_range', 'course', 'section', 'room_name', 'faculty', 'status'];
        }

        $preparedBy = trim((string) $request->input('prepared_by', $request->user()?->name ?? 'College Administrator'));
        $preparedByTitle = trim((string) $request->input('prepared_by_title', 'Prepared by'));
        $notedBy = trim((string) $request->input('noted_by', 'Program Head'));
        $notedByTitle = trim((string) $request->input('noted_by_title', 'Noted by'));
        $approvedBy = trim((string) $request->input('approved_by', 'College Dean'));
        $approvedByTitle = trim((string) $request->input('approved_by_title', 'Approved by'));

        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];

        $query = ExamSchedule::with(['faculty', 'program'])
            ->orderBy('exam_date')
            ->orderBy('start_time');

        if (! empty($collegeProgramIds)) {
            $query->where(function ($q) use ($collegeProgramIds) {
                $q->whereIn('program_id', $collegeProgramIds)
                    ->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
            });
        }

        if ($programId && $programId !== 'all') {
            $query->where('program_id', (int) $programId);
        }
        if ($examType && $examType !== 'all') {
            $query->where('exam_type', $examType);
        }

        $exams = $query->get();
        $programLabel = ($programId && $programId !== 'all')
            ? (Program::find((int) $programId)?->code ?? 'Selected Program')
            : 'All Programs';
        $currentPeriod = AcademicPeriod::current() ?? AcademicPeriod::latest('id')->first();
        $periodLabel = $currentPeriod ? "{$currentPeriod->academic_year} | {$currentPeriod->semester}" : 'Current Academic Period';

        $colLabels = [
            'row_number' => 'NO.',
            'exam_date' => 'DATE',
            'time_range' => 'TIME',
            'course' => 'COURSE',
            'component_type' => 'EXAM TYPE',
            'section' => 'SECTION',
            'program' => 'PROGRAM',
            'room_name' => 'ROOM',
            'faculty' => 'ASSIGNED FACULTY / PROCTOR',
            'exam_type' => 'EXAM PERIOD',
            'status' => 'STATUS',
            'attendance' => 'ATTENDANCE',
            'remarks' => 'REMARKS',
            'signature' => 'SIGNATURE',
        ];

        $pageW = $orientation === 'landscape' ? 16838 : 11906;
        $pageH = $orientation === 'landscape' ? 11906 : 16838;
        $margin = 900;
        $contentW = $pageW - ($margin * 2);
        $colW = (int) floor($contentW / max(1, count($columns)));

        $esc = fn (string $v): string => htmlspecialchars($v, ENT_XML1 | ENT_QUOTES, 'UTF-8');

        $activeCollege = $collegeId ? College::find($collegeId) : null;
        $collegeHeaderName = strtoupper($activeCollege?->name ?: 'COLLEGE OF INFORMATION AND DIGITAL SCIENCES');

        $dsscLogoPath = public_path('DSSC.jpg');
        $collegeLogoPath = public_path('CIDS_Logo.png');
        if ($activeCollege?->logo_url) {
            $candidatePath = public_path(ltrim(parse_url($activeCollege->logo_url, PHP_URL_PATH) ?: $activeCollege->logo_url, '/'));
            if (is_file($candidatePath)) {
                $collegeLogoPath = $candidatePath;
            }
        }
        $collegeLogoExt = strtolower(pathinfo($collegeLogoPath, PATHINFO_EXTENSION)) === 'jpg' || strtolower(pathinfo($collegeLogoPath, PATHINFO_EXTENSION)) === 'jpeg'
            ? 'jpg'
            : 'png';
        $hasDsscLogo = is_file($dsscLogoPath);
        $hasCollegeLogo = is_file($collegeLogoPath);

        $buildDrawing = function (string $relId, int $docPrId, string $name): string {
            $cx = 571500; // ~0.625 in
            $cy = 571500;

            return '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
                .'<wp:extent cx="'.$cx.'" cy="'.$cy.'"/>'
                .'<wp:docPr id="'.$docPrId.'" name="'.$name.'"/>'
                .'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                .'<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                .'<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                .'<pic:nvPicPr><pic:cNvPr id="'.$docPrId.'" name="'.$name.'"/><pic:cNvPicPr/></pic:nvPicPr>'
                .'<pic:blipFill><a:blip r:embed="'.$relId.'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
                .'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'.$cx.'" cy="'.$cy.'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
                .'</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>';
        };

        $logoColW = 1400;
        $centerColW = max(2000, $contentW - ($logoColW * 2));
        $leftLogoCell = $hasDsscLogo
            ? '<w:p><w:pPr><w:jc w:val="left"/><w:spacing w:after="0"/></w:pPr><w:r>'.$buildDrawing('rIdLogoLeft', 1, 'DSSC Logo').'</w:r></w:p>'
            : '<w:p/>';
        $rightLogoCell = $hasCollegeLogo
            ? '<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr><w:r>'.$buildDrawing('rIdLogoRight', 2, 'College Logo').'</w:r></w:p>'
            : '<w:p/>';

        $body = '<w:tbl><w:tblPr><w:tblW w:w="'.$contentW.'" w:type="dxa"/><w:tblBorders>'
            .'<w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>'
            .'<w:bottom w:val="single" w:sz="12" w:space="6" w:color="111827"/>'
            .'</w:tblBorders></w:tblPr><w:tr>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$logoColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'.$leftLogoCell.'</w:tc>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$centerColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'
            .'<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t>REPUBLIC OF THE PHILIPPINES</w:t></w:r></w:p>'
            .'<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="24"/></w:rPr><w:t>DAVAO DEL SUR STATE COLLEGE</w:t></w:r></w:p>'
            .'<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="20"/></w:rPr><w:t>'.$esc($collegeHeaderName).'</w:t></w:r></w:p>'
            .'</w:tc>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$logoColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'.$rightLogoCell.'</w:tc>'
            .'</w:tr></w:tbl>';

        $body .= '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="140" w:after="40"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="24"/></w:rPr><w:t>'.$esc(strtoupper($title)).'</w:t></w:r></w:p>';
        $body .= '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="180"/></w:pPr><w:r><w:rPr><w:color w:val="52525B"/><w:sz w:val="18"/></w:rPr><w:t>'.$esc("Program: {$programLabel}  |  {$periodLabel}").'</w:t></w:r></w:p>';

        // Minimalist Institutional Table
        $body .= '<w:tbl><w:tblPr><w:tblW w:w="'.$contentW.'" w:type="dxa"/><w:tblBorders>'
            .'<w:top w:val="single" w:sz="10" w:space="0" w:color="111827"/>'
            .'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="9CA3AF"/>'
            .'<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>'
            .'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>'
            .'</w:tblBorders><w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>';

        // Header Row
        $body .= '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>';
        foreach ($columns as $cKey) {
            $label = $colLabels[$cKey] ?? strtoupper((string) $cKey);
            $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$colW.'" w:type="dxa"/><w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="374151"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/></w:tcPr>'
                .'<w:p><w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="16"/></w:rPr><w:t>'.$esc($label).'</w:t></w:r></w:p></w:tc>';
        }
        $body .= '</w:tr>';

        // Body Rows
        foreach ($exams as $idx => $ex) {
            $fill = ($idx % 2 === 1) ? 'F9FAFB' : 'FFFFFF';
            $dateStr = $ex->exam_date ? Carbon::parse($ex->exam_date)->format('M j, Y') : '—';
            $timeStr = ($ex->start_time && $ex->end_time)
                ? Carbon::parse($ex->start_time)->format('g:i A').' – '.Carbon::parse($ex->end_time)->format('g:i A')
                : '—';
            $facName = $ex->faculty ? trim("{$ex->faculty->first_name} {$ex->faculty->last_name}") : ($ex->proctor_name ?: 'TBA');

            $rowMap = [
                'row_number' => str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT),
                'exam_date' => $dateStr,
                'time_range' => $timeStr,
                'course' => trim("{$ex->course_code} {$ex->course_title}"),
                'component_type' => $ex->component_type ?: (preg_match('/\b(lab|clr|comlab|laboratory)\b/i', (string) $ex->room_name) ? 'Laboratory' : 'Lecture'),
                'section' => $ex->section ?: '—',
                'program' => $ex->program?->code ?? '—',
                'room_name' => $ex->room_name ?: 'TBA',
                'faculty' => $facName,
                'exam_type' => $ex->exam_type ?: '—',
                'status' => $ex->status ?: 'Scheduled',
                'attendance' => $ex->attendance_count !== null ? (string) $ex->attendance_count : '—',
                'remarks' => $ex->remarks ?: '—',
                'signature' => '',
            ];

            $body .= '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
            foreach ($columns as $cKey) {
                $val = $rowMap[$cKey] ?? '—';
                $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$colW.'" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="'.$fill.'"/></w:tcPr>'
                    .'<w:p><w:r><w:rPr><w:color w:val="1F2937"/><w:sz w:val="17"/></w:rPr><w:t>'.$esc($val).'</w:t></w:r></w:p></w:tc>';
            }
            $body .= '</w:tr>';
        }
        $body .= '</w:tbl>';

        // 3-Column Signatories
        $sigW = (int) floor($contentW / 3);
        $body .= '<w:p><w:pPr><w:spacing w:before="320" w:after="40"/></w:pPr></w:p>';
        $body .= '<w:tbl><w:tblPr><w:tblW w:w="'.$contentW.'" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:bottom w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tr>';
        foreach ([
            [$preparedBy, $preparedByTitle],
            [$notedBy, $notedByTitle],
            [$approvedBy, $approvedByTitle],
        ] as [$sName, $sTitle]) {
            $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$sigW.'" w:type="dxa"/></w:tcPr>'
                .'<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:color w:val="374151"/><w:sz w:val="17"/></w:rPr><w:t>__________________________</w:t></w:r></w:p>'
                .'<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="20"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="111827"/><w:sz w:val="18"/></w:rPr><w:t>'.$esc(strtoupper($sName)).'</w:t></w:r></w:p>'
                .'<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t>'.$esc($sTitle).'</w:t></w:r></w:p>'
                .'</w:tc>';
        }
        $body .= '</w:tr></w:tbl>';

        $orientAttr = $orientation === 'landscape' ? ' w:orient="landscape"' : '';
        $docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
            .'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            .'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>'
            .$body
            .'<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter1"/><w:pgSz w:w="'.$pageW.'" w:h="'.$pageH.'"'.$orientAttr.'/><w:pgMar w:top="'.$margin.'" w:right="'.$margin.'" w:bottom="'.$margin.'" w:left="'.$margin.'" w:footer="450"/></w:sectPr>'
            .'</w:body></w:document>';

        $footerXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            .'<w:p><w:pPr><w:jc w:val="right"/></w:pPr>'
            .'<w:r><w:rPr><w:i/><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">Page </w:t></w:r>'
            .'<w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:i/><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'
            .'<w:r><w:rPr><w:i/><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>'
            .'<w:fldSimple w:instr="NUMPAGES"><w:r><w:rPr><w:i/><w:color w:val="6B7280"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>'
            .'</w:p></w:ftr>';

        $docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>';
        if ($hasDsscLogo) {
            $docRels .= '<Relationship Id="rIdLogoLeft" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/dssc.jpg"/>';
        }
        if ($hasCollegeLogo) {
            $docRels .= '<Relationship Id="rIdLogoRight" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/college.'.$collegeLogoExt.'"/>';
        }
        $docRels .= '</Relationships>';

        $tmpFile = tempnam(sys_get_temp_dir(), 'exam_docx_');
        $zip = new ZipArchive;
        $zip->open($tmpFile, ZipArchive::CREATE | ZipArchive::OVERWRITE);
        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>');
        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
        $zip->addFromString('word/_rels/document.xml.rels', $docRels);
        $zip->addFromString('word/document.xml', $docXml);
        $zip->addFromString('word/footer1.xml', $footerXml);
        if ($hasDsscLogo) {
            $zip->addFile($dsscLogoPath, 'word/media/dssc.jpg');
        }
        if ($hasCollegeLogo) {
            $zip->addFile($collegeLogoPath, 'word/media/college.'.$collegeLogoExt);
        }
        $zip->close();

        $binary = (string) file_get_contents($tmpFile);
        @unlink($tmpFile);

        $fileName = Str::slug($title.'-'.$programLabel).'-'.now()->format('Y-m-d').'.docx';

        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition' => "attachment; filename=\"{$fileName}\"",
        ]);
    }

    protected function resolveScopeCollegeId(Request $request): ?int
    {
        $user = $request->user();
        $portalService = app(PortalContextService::class);
        $activeAssignment = $user ? $portalService->getActiveAssignment($user, $request) : null;
        $scopeType = strtolower((string) ($activeAssignment['scope_type'] ?? ''));
        $scopeId = $activeAssignment['scope_id'] ?? null;

        if ($scopeType === 'college' && $scopeId) {
            return (int) $scopeId;
        }
        if ($scopeType === 'program' && $scopeId) {
            return Program::find($scopeId)?->college_id;
        }

        return $user?->resolveActiveCollege()?->id;
    }
}
