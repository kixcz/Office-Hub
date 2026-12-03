<?php

namespace App\Http\Controllers\Schedule;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\College;
use App\Models\Meeting;
use App\Models\Program;
use App\Models\Requirement;
use App\Models\User;
use App\Services\PortalContextService;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;
use Inertia\Response;

class CalendarController extends Controller
{
    public const BASELINE_EVENTS_CACHE_KEY = 'officehub_calendar_baseline_seeded_v1';

    public const CALENDAR_DATA_CACHE_KEY = 'officehub_consolidated_calendar_data_v1';

    public function index(Request $request): Response
    {
        $scopeCollegeId = self::resolveCollegeId($request);
        $data = self::getCalendarData($scopeCollegeId);

        return Inertia::render('schedule/calendar/index', $data);
    }

    public function eventsJson(Request $request)
    {
        $scopeCollegeId = self::resolveCollegeId($request);

        return response()->json(self::getCalendarData($scopeCollegeId));
    }

    /**
     * Resolve the active College ID for the current authenticated user / context.
     */
    public static function resolveCollegeId(?Request $request = null): ?int
    {
        $request = $request ?: request();
        $user = $request?->user();
        if (! $user) {
            return null;
        }

        if ($user->isInstitutionSuperAdmin()) {
            return null;
        }

        $portalService = app(PortalContextService::class);
        $activeAssignment = $portalService->getActiveAssignment($user, $request);
        $activeScopeType = strtolower($activeAssignment['scope_type'] ?? '');
        $activeScopeId = $activeAssignment['scope_id'] ?? null;

        $scopeCollegeId = null;
        if ($activeScopeType === 'college' && $activeScopeId) {
            $scopeCollegeId = (int) $activeScopeId;
        } elseif ($activeScopeType === 'program' && $activeScopeId) {
            $scopeCollegeId = Program::find($activeScopeId)?->college_id;
        } else {
            $scopeCollegeId = $user->resolveActiveCollege()?->id;
        }

        if (! $scopeCollegeId) {
            $scopeCollegeId = $user->resolveActiveCollege()?->id;
        }

        return $scopeCollegeId;
    }

    /**
     * Clear all cached calendar data variants.
     */
    public static function clearCalendarCache(): void
    {
        Cache::forget(self::CALENDAR_DATA_CACHE_KEY);
        Cache::forget(self::CALENDAR_DATA_CACHE_KEY.'_all');

        try {
            $colleges = College::pluck('id');
            foreach ($colleges as $cId) {
                Cache::forget(self::CALENDAR_DATA_CACHE_KEY.'_'.$cId);
            }
        } catch (\Throwable) {
            // Silently ignore if colleges table is unavailable
        }
    }

    /**
     * @return array{events: Collection, programs: \Illuminate\Database\Eloquent\Collection, venues: array, defaultDate: string}
     */
    public static function getCalendarData(?int $scopeCollegeId = null): array
    {
        self::ensureBaselineEvents();

        $cacheKey = self::CALENDAR_DATA_CACHE_KEY.'_'.($scopeCollegeId ?: 'all');

        return Cache::remember($cacheKey, 180, function () use ($scopeCollegeId): array {
            $collegeProgramIds = [];
            if ($scopeCollegeId) {
                $collegeProgramIds = Program::where('college_id', $scopeCollegeId)->pluck('id')->toArray();
            }

            // 1. Meetings
            $meetingsQuery = Meeting::with(['program', 'organizer']);
            if ($scopeCollegeId) {
                $meetingsQuery->where(function ($q) use ($collegeProgramIds, $scopeCollegeId) {
                    if (! empty($collegeProgramIds)) {
                        $q->whereIn('program_id', $collegeProgramIds);
                        foreach ($collegeProgramIds as $pid) {
                            $q->orWhereJsonContains('program_ids', (int) $pid)
                                ->orWhereJsonContains('program_ids', (string) $pid);
                        }
                    }
                    $q->orWhere(function ($sub) use ($scopeCollegeId) {
                        $sub->whereNull('program_id')
                            ->where(function ($orgQ) use ($scopeCollegeId) {
                                $orgQ->whereHas('organizer.faculty.program', fn ($pq) => $pq->where('college_id', $scopeCollegeId))
                                    ->orWhereHas('organizer.scopedRoleAssignments', function ($aq) use ($scopeCollegeId) {
                                        $aq->where('status', 'Active')
                                            ->where(function ($sq) use ($scopeCollegeId) {
                                                $sq->where('college_id', $scopeCollegeId)
                                                    ->orWhereHas('program', fn ($pq) => $pq->where('college_id', $scopeCollegeId));
                                            });
                                    })
                                    ->orWhereDoesntHave('organizer')
                                    ->orWhere(function ($instOrgQ) {
                                        $instOrgQ->whereDoesntHave('organizer.faculty.program')
                                            ->whereDoesntHave('organizer.scopedRoleAssignments', function ($aq) {
                                                $aq->where('status', 'Active')
                                                    ->where(function ($sq) {
                                                        $sq->whereNotNull('college_id')->orWhereNotNull('program_id');
                                                    });
                                            });
                                    });
                            });
                    });
                });
            }

            $meetings = $meetingsQuery->get()->map(function ($m) {
                $programs = $m->programs;
                $programCode = 'All';
                if ($programs->isNotEmpty()) {
                    $programCode = $programs->pluck('code')->filter()->implode(', ');
                } elseif ($m->program) {
                    $programCode = $m->program->code;
                }

                return [
                    'id' => 'm_'.$m->id,
                    'raw_id' => $m->id,
                    'type' => 'meeting',
                    'title' => $m->title,
                    'date' => Carbon::parse($m->date)->format('Y-m-d'),
                    'start_time' => Carbon::parse($m->start_time)->format('h:i A'),
                    'end_time' => Carbon::parse($m->end_time)->format('h:i A'),
                    'venue' => $m->venue ?: 'N/A',
                    'status' => $m->status ?: 'Scheduled',
                    'program' => $programCode,
                    'program_id' => $m->program_id,
                    'program_ids' => $m->program_ids ?: ($m->program_id ? [$m->program_id] : []),
                    'description' => $m->agenda ?: $m->notes,
                ];
            });

            // 2. Activities
            $activitiesQuery = Activity::with(['program', 'faculty.program']);
            if ($scopeCollegeId) {
                $activitiesQuery->where(function ($q) use ($collegeProgramIds, $scopeCollegeId) {
                    if (! empty($collegeProgramIds)) {
                        $q->whereIn('program_id', $collegeProgramIds)
                            ->orWhereHas('faculty.program', fn ($pq) => $pq->where('college_id', $scopeCollegeId));
                    }
                    $q->orWhere(function ($sub) {
                        $sub->whereNull('program_id')->whereNull('faculty_id');
                    });
                });
            }

            $activities = $activitiesQuery->get()->map(function ($a) {
                $cat = strtolower($a->category ?: '');
                $type = 'activity';
                if (str_contains($cat, 'exam') || str_contains(strtolower($a->title), 'exam')) {
                    $type = 'examination';
                } elseif ($cat === 'others') {
                    $type = 'others';
                }

                return [
                    'id' => 'a_'.$a->id,
                    'raw_id' => $a->id,
                    'type' => $type,
                    'title' => $a->title,
                    'date' => Carbon::parse($a->date)->format('Y-m-d'),
                    'start_time' => Carbon::parse($a->start_time)->format('h:i A'),
                    'end_time' => Carbon::parse($a->end_time)->format('h:i A'),
                    'venue' => $a->venue ?: 'N/A',
                    'status' => $a->status ?: 'Scheduled',
                    'program' => $a->program ? $a->program->code : 'All',
                    'program_id' => $a->program_id,
                    'description' => $a->description,
                ];
            });

            // 3. Requirements (Deadlines)
            $requirementsQuery = Requirement::with('program');
            if ($scopeCollegeId) {
                $requirementsQuery->where(function ($q) use ($collegeProgramIds, $scopeCollegeId) {
                    $q->where('college_id', $scopeCollegeId);
                    if (! empty($collegeProgramIds)) {
                        $q->orWhereIn('program_id', $collegeProgramIds);
                        foreach ($collegeProgramIds as $pid) {
                            $q->orWhereJsonContains('applicable_programs', (int) $pid)
                                ->orWhereJsonContains('applicable_programs', (string) $pid);
                        }
                    }
                    $q->orWhere(function ($sub) {
                        $sub->whereNull('college_id')->whereNull('program_id')->whereNull('applicable_programs');
                    });
                });
            }

            $requirements = $requirementsQuery->get()->map(function ($r) {
                $due = Carbon::parse($r->due_date);

                return [
                    'id' => 'r_'.$r->id,
                    'raw_id' => $r->id,
                    'type' => 'deadline',
                    'title' => $r->title,
                    'date' => $due->format('Y-m-d'),
                    'start_time' => '03:00 PM',
                    'end_time' => '05:00 PM',
                    'venue' => 'N/A',
                    'status' => 'Scheduled',
                    'program' => $r->program ? $r->program->code : 'All',
                    'program_id' => $r->program_id,
                    'description' => 'Documentary compliance deadline: '.$r->document_type,
                ];
            });

            $events = collect()
                ->merge($meetings)
                ->merge($activities)
                ->merge($requirements)
                ->sortBy(function ($item) {
                    return $item['date'].' '.$item['start_time'];
                })
                ->values();

            // 4. Programs list scoped to college
            $programsQuery = Program::select('id', 'code', 'name')->orderBy('code');
            if ($scopeCollegeId) {
                $programsQuery->where('college_id', $scopeCollegeId);
            }
            $programs = $programsQuery->get();

            $venues = $events->pluck('venue')
                ->filter(fn ($v) => $v && $v !== 'N/A')
                ->unique()
                ->values()
                ->all();

            foreach (['Conference Room A', "Dean's Office", 'University Campus', 'AVR', 'University Gym'] as $v) {
                if (! in_array($v, $venues)) {
                    $venues[] = $v;
                }
            }

            return [
                'events' => $events,
                'programs' => $programs,
                'venues' => array_values($venues),
                'defaultDate' => now()->toDateString(),
            ];
        });
    }

    public function store(Request $request): RedirectResponse
    {
        $scopeCollegeId = self::resolveCollegeId($request);

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'type' => 'required|string|in:meeting,activity,deadline,examination,others',
            'date' => 'required|date',
            'start_time' => 'nullable|string',
            'end_time' => 'nullable|string',
            'venue' => 'nullable|string|max:255',
            'program_id' => 'nullable|exists:programs,id',
            'description' => 'nullable|string',
            'status' => 'nullable|string',
        ]);

        if ($scopeCollegeId && ! empty($validated['program_id'])) {
            $validProgram = Program::where('id', $validated['program_id'])
                ->where('college_id', $scopeCollegeId)
                ->exists();
            if (! $validProgram) {
                return redirect()->back()->withErrors(['program_id' => 'The selected program does not belong to your assigned college.']);
            }
        }

        $startTime = $validated['start_time'] ? Carbon::parse($validated['start_time'])->format('H:i:s') : '08:00:00';
        $endTime = $validated['end_time'] ? Carbon::parse($validated['end_time'])->format('H:i:s') : '10:00:00';

        if ($validated['type'] === 'meeting') {
            Meeting::create([
                'title' => $validated['title'],
                'date' => $validated['date'],
                'start_time' => $startTime,
                'end_time' => $endTime,
                'venue' => $validated['venue'] ?: 'Conference Room A',
                'agenda' => $validated['description'],
                'status' => $validated['status'] ?: 'Scheduled',
                'program_id' => $validated['program_id'],
                'organizer_id' => auth()->id(),
            ]);
        } elseif ($validated['type'] === 'deadline') {
            Requirement::create([
                'title' => $validated['title'],
                'document_type' => 'Academic Submission',
                'due_date' => Carbon::parse($validated['date'])->setTime(17, 0, 0),
                'academic_year' => '2026-2027',
                'semester' => '1st Semester',
                'program_id' => $validated['program_id'],
                'college_id' => $scopeCollegeId,
            ]);
        } else {
            Activity::create([
                'title' => $validated['title'],
                'category' => $validated['type'],
                'date' => $validated['date'],
                'start_time' => $startTime,
                'end_time' => $endTime,
                'venue' => $validated['venue'] ?: 'University Campus',
                'description' => $validated['description'],
                'status' => $validated['status'] ?: 'Scheduled',
                'program_id' => $validated['program_id'],
                'visibility' => 'Public',
            ]);
        }

        self::clearCalendarCache();

        return redirect()->back()->with('success', 'Event successfully scheduled in Consolidated Calendar.');
    }

    public function destroy(string $id): RedirectResponse
    {
        if (str_starts_with($id, 'm_')) {
            Meeting::where('id', (int) substr($id, 2))->delete();
        } elseif (str_starts_with($id, 'a_')) {
            Activity::where('id', (int) substr($id, 2))->delete();
        } elseif (str_starts_with($id, 'r_')) {
            Requirement::where('id', (int) substr($id, 2))->delete();
        } elseif (is_numeric($id)) {
            // Fallback for numeric IDs
            $numId = (int) $id;
            Meeting::where('id', $numId)->delete();
            Activity::where('id', $numId)->delete();
            Requirement::where('id', $numId)->delete();
        }

        self::clearCalendarCache();

        return redirect()->back()->with('success', 'Event deleted from calendar.');
    }

    /**
     * Seeds initial calendar events matching the UI mockup if not already created.
     */
    public static function ensureBaselineEvents(): void
    {
        if (Cache::get(self::BASELINE_EVENTS_CACHE_KEY)) {
            return;
        }

        if (Meeting::where('date', '>=', '2026-10-01')->count() >= 5 && Activity::where('date', '>=', '2026-10-01')->count() >= 6) {
            Cache::put(self::BASELINE_EVENTS_CACHE_KEY, true, 3600);

            return;
        }

        $bsit = Program::where('code', 'BSIT')->first();

        $organizer = User::first();
        if (! $organizer) {
            $organizer = User::create([
                'name' => 'System Administrator',
                'email' => 'admin@cids.edu.ph',
                'password' => bcrypt('password'),
            ]);
        }
        $organizerId = auth()->id() ?: $organizer->id;

        // October 13, 2026 events from Dashboard and Modal mockups
        Meeting::firstOrCreate(
            ['title' => 'Department Heads Sync', 'date' => '2026-10-13'],
            [
                'start_time' => '09:00:00',
                'end_time' => '10:30:00',
                'venue' => "Dean's Office",
                'agenda' => 'Harmonizing operational targets and review of academic deliverables.',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Curriculum Review', 'date' => '2026-10-13'],
            [
                'start_time' => '13:00:00',
                'end_time' => '15:00:00',
                'venue' => 'Conference Room A',
                'agenda' => 'Periodic syllabus enhancement and CHED CMO compliance check.',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Faculty Council Meeting', 'date' => '2026-10-13'],
            [
                'start_time' => '15:00:00',
                'end_time' => '17:00:00',
                'venue' => 'AVR',
                'agenda' => 'Deliberation on student affairs and departmental teaching workload.',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Student Organization Orientation', 'date' => '2026-10-13'],
            [
                'category' => 'activity',
                'start_time' => '19:00:00',
                'end_time' => '21:00:00',
                'venue' => 'University Gym',
                'description' => 'Annual general assembly of recognized collegiate student bodies.',
                'status' => 'Scheduled',
                'visibility' => 'Public',
            ]
        );

        // 1. October 12, 2026 events from screenshot
        Activity::firstOrCreate(
            ['title' => 'Foundation Week Celebration', 'date' => '2026-10-12'],
            [
                'category' => 'activity',
                'start_time' => '08:00:00',
                'end_time' => '12:00:00',
                'venue' => 'University Campus',
                'description' => 'Annual CIDS collegiate foundation ceremonies and university showcase.',
                'status' => 'Scheduled',
                'visibility' => 'Public',
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Curriculum Review', 'date' => '2026-10-12', 'start_time' => '13:00:00'],
            [
                'end_time' => '15:00:00',
                'venue' => 'Conference Room A',
                'agenda' => 'Harmonizing IT & Computer Science specializations for AY 2027.',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Requirement::firstOrCreate(
            ['title' => 'Submission of TOS and TQ', 'academic_year' => '2026-2027', 'semester' => '1st Semester'],
            [
                'document_type' => 'Examination Materials',
                'due_date' => Carbon::parse('2026-10-12 17:00:00'),
                'program_id' => $bsit?->id,
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Department Heads Sync', 'date' => '2026-10-12', 'start_time' => '16:00:00'],
            [
                'end_time' => '17:00:00',
                'venue' => "Dean's Office",
                'agenda' => 'Executive academic workload alignment and resource balancing.',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        // 2. Dots on other dates across October 2026
        Requirement::firstOrCreate(
            ['title' => 'Submission of Preliminary Course Syllabi', 'academic_year' => '2026-2027', 'semester' => '1st Semester'],
            [
                'document_type' => 'Course Syllabi',
                'due_date' => Carbon::parse('2026-10-01 17:00:00'),
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Midterm Departmental Exam Prep', 'date' => '2026-10-02'],
            [
                'category' => 'examination',
                'start_time' => '09:00:00',
                'end_time' => '12:00:00',
                'venue' => 'Computer Lab 1',
                'status' => 'Scheduled',
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'College Assembly & Student Orientation', 'date' => '2026-10-03'],
            [
                'category' => 'others',
                'start_time' => '14:00:00',
                'end_time' => '17:00:00',
                'venue' => 'CIDS Multi-Purpose Hall',
                'status' => 'Scheduled',
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Faculty Consultation Hours', 'date' => '2026-10-05'],
            [
                'category' => 'others',
                'start_time' => '10:00:00',
                'end_time' => '12:00:00',
                'venue' => 'Faculty Room 302',
                'status' => 'Scheduled',
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Academic Committee Meeting', 'date' => '2026-10-07'],
            [
                'start_time' => '10:00:00',
                'end_time' => '11:30:00',
                'venue' => 'Conference Room A',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Research Colloquium & AI Workshop', 'date' => '2026-10-09'],
            [
                'category' => 'activity',
                'start_time' => '13:00:00',
                'end_time' => '17:00:00',
                'venue' => 'University Campus',
                'status' => 'Scheduled',
            ]
        );

        Requirement::firstOrCreate(
            ['title' => 'Deadline: Midterm Assessment Rubrics', 'academic_year' => '2026-2027', 'semester' => '1st Semester'],
            [
                'document_type' => 'Rubrics Submission',
                'due_date' => Carbon::parse('2026-10-10 17:00:00'),
            ]
        );

        Requirement::firstOrCreate(
            ['title' => 'Deadline: Faculty Workload Verification', 'academic_year' => '2026-2027', 'semester' => '1st Semester'],
            [
                'document_type' => 'Faculty Load Sheet',
                'due_date' => Carbon::parse('2026-10-14 17:00:00'),
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Midterm Examinations Day 1', 'date' => '2026-10-16'],
            [
                'category' => 'examination',
                'start_time' => '08:00:00',
                'end_time' => '17:00:00',
                'venue' => 'University Campus',
                'status' => 'Scheduled',
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Hackathon & Coding Bootcamp', 'date' => '2026-10-21'],
            [
                'category' => 'activity',
                'start_time' => '08:00:00',
                'end_time' => '17:00:00',
                'venue' => 'Mac Lab, 4th Floor',
                'status' => 'Scheduled',
            ]
        );

        Meeting::firstOrCreate(
            ['title' => 'Monthly Faculty General Assembly', 'date' => '2026-10-23'],
            [
                'start_time' => '15:00:00',
                'end_time' => '17:00:00',
                'venue' => 'CIDS Multi-Purpose Hall',
                'status' => 'Scheduled',
                'organizer_id' => $organizerId,
            ]
        );

        Activity::firstOrCreate(
            ['title' => 'Campus Cleanliness & Green Drive', 'date' => '2026-10-28'],
            [
                'category' => 'others',
                'start_time' => '07:30:00',
                'end_time' => '11:00:00',
                'venue' => 'University Campus',
                'status' => 'Scheduled',
            ]
        );

        Requirement::firstOrCreate(
            ['title' => 'Deadline: Final Encoding of Midterm Grades', 'academic_year' => '2026-2027', 'semester' => '1st Semester'],
            [
                'document_type' => 'Grading Sheets',
                'due_date' => Carbon::parse('2026-10-30 23:59:00'),
            ]
        );

        Cache::put(self::BASELINE_EVENTS_CACHE_KEY, true, 3600);
    }
}
