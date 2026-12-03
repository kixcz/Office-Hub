<?php

namespace App\Http\Controllers;

use App\Models\Announcement;
use App\Models\College;
use App\Models\Program;
use App\Models\User;
use App\Services\PortalContextService;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AnnouncementController extends Controller
{
    /**
     * Resolve the active college context for the authenticated user.
     * Returns null when operating at the Institution-wide level (Super Admin, VPAA, VPAF).
     */
    protected function resolveActiveCollege(Request $request): ?College
    {
        $user = $request->user();
        if (! $user) {
            return null;
        }

        $portalService = app(PortalContextService::class);
        $activeAssignment = $portalService->getActiveAssignment($user, $request);

        if (! empty($activeAssignment['id'])) {
            $portalType = strtolower((string) ($activeAssignment['portal_type'] ?? ''));
            $scopeType = strtolower((string) ($activeAssignment['scope_type'] ?? ''));
            $scopeId = $activeAssignment['scope_id'] ?? null;
            $scopeCode = $activeAssignment['scope_code'] ?? null;

            if (
                $scopeType === 'institution'
                || in_array($portalType, ['institution_super_admin', 'vpaa', 'vpaf'], true)
            ) {
                return null;
            }

            if ($scopeType === 'college' && $scopeId) {
                $college = College::find((int) $scopeId);
                if ($college && $college->type !== 'Entity') {
                    return $college;
                }
            }

            if ($scopeType === 'program' && $scopeId) {
                $programCollege = Program::with('college')->find((int) $scopeId)?->college;
                if ($programCollege) {
                    return $programCollege;
                }
            }

            if ($scopeCode && ! in_array(strtoupper(trim((string) $scopeCode)), ['DSSC', 'ALL', 'INSTITUTION'], true)) {
                $collegeByCode = College::whereRaw('UPPER(code) = ?', [strtoupper(trim((string) $scopeCode))])
                    ->where('type', '!=', 'Entity')
                    ->first();
                if ($collegeByCode) {
                    return $collegeByCode;
                }
            }
        }

        if ($user->isInstitutionSuperAdmin()) {
            return null;
        }

        return $user->resolveActiveCollege();
    }

    /**
     * Ensure a college-scoped user is authorized to manage the given announcement.
     */
    protected function authorizeAnnouncementAccess(Request $request, Announcement $announcement): ?College
    {
        $activeCollege = $this->resolveActiveCollege($request);

        if ($activeCollege && ! $announcement->belongsToCollege($activeCollege)) {
            abort(403, 'You are not authorized to manage announcements outside your assigned college.');
        }

        return $activeCollege;
    }

    /**
     * Resolve target college_id and college_code from request input for Institution-wide users.
     *
     * @return array{college_id: ?int, college_code: ?string}
     */
    protected function resolveInstitutionTargetCollege(Request $request): array
    {
        $requestedCode = strtoupper(trim((string) $request->input('college_code', '')));
        $requestedId = $request->input('college_id');

        if ($requestedCode === '' || in_array($requestedCode, ['ALL', 'INSTITUTION'], true)) {
            if (! empty($requestedId)) {
                $college = College::find((int) $requestedId);
                if ($college) {
                    return [
                        'college_id' => $college->id,
                        'college_code' => $college->code,
                    ];
                }
            }

            return [
                'college_id' => null,
                'college_code' => 'ALL',
            ];
        }

        $college = College::whereRaw('UPPER(code) = ?', [$requestedCode])->first();
        if ($college) {
            return [
                'college_id' => $college->id,
                'college_code' => $college->code,
            ];
        }

        return [
            'college_id' => null,
            'college_code' => $requestedCode,
        ];
    }

    /**
     * Display a listing of the resource filtered by active college scope.
     */
    public function index(Request $request): Response
    {
        if (! app()->runningUnitTests() && Announcement::count() === 0) {
            self::ensureBaselineAnnouncements();
        }

        $activeCollege = $this->resolveActiveCollege($request);
        $selectedCollegeFilter = $request->input('college_code', 'all');

        $scopeQuery = Announcement::query();

        if ($activeCollege) {
            $scopeQuery->forCollege($activeCollege->id, $activeCollege->code, includeInstitutionWide: false);
        } elseif ($request->filled('college_code') && $selectedCollegeFilter !== 'all') {
            if (in_array(strtoupper((string) $selectedCollegeFilter), ['ALL', 'INSTITUTION'], true)) {
                $scopeQuery->institutionWide();
            } else {
                $scopeQuery->forCollege(null, (string) $selectedCollegeFilter, includeInstitutionWide: false);
            }
        }

        $query = (clone $scopeQuery)->with(['author', 'college'])->latest('publish_at')->latest('id');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('title', 'like', "%{$search}%")
                    ->orWhere('message', 'like', "%{$search}%")
                    ->orWhere('category', 'like', "%{$search}%");
            });
        }

        if ($request->filled('category') && $request->input('category') !== 'all') {
            $query->where('category', $request->input('category'));
        }

        if ($request->filled('priority') && $request->input('priority') !== 'all') {
            $query->where('priority', strtolower((string) $request->input('priority')));
        }

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', strtolower((string) $request->input('status')));
        }

        $announcements = $query->paginate(10)->withQueryString();

        $totalCount = (clone $scopeQuery)->count();
        $activeCount = (clone $scopeQuery)->where('status', 'active')->count();
        $scheduledCount = (clone $scopeQuery)->where('status', 'scheduled')->count();
        $archivedCount = (clone $scopeQuery)->where('status', 'archived')->count();

        $stats = [
            'total' => $totalCount,
            'active' => $activeCount,
            'scheduled' => $scheduledCount,
            'archived' => $archivedCount,
            'active_percentage' => $totalCount > 0 ? round(($activeCount / $totalCount) * 100) : 0,
            'scheduled_percentage' => $totalCount > 0 ? round(($scheduledCount / $totalCount) * 100) : 0,
            'archived_percentage' => $totalCount > 0 ? round(($archivedCount / $totalCount) * 100) : 0,
        ];

        $categories = (clone $scopeQuery)->select('category')->distinct()->pluck('category')->filter()->values();

        $colleges = $activeCollege
            ? []
            : College::where('type', '!=', 'Entity')
                ->orderBy('code')
                ->get(['id', 'code', 'name']);

        return Inertia::render('announcements/index', [
            'announcements' => $announcements,
            'stats' => $stats,
            'categories' => $categories,
            'activeCollege' => $activeCollege ? [
                'id' => $activeCollege->id,
                'code' => $activeCollege->code,
                'name' => $activeCollege->name,
            ] : null,
            'colleges' => $colleges,
            'filters' => $request->only(['search', 'category', 'priority', 'status', 'college_code']),
        ]);
    }

    /**
     * Seed baseline announcements matching UI mockup if not already created.
     */
    public static function ensureBaselineAnnouncements(): void
    {
        $authorId = auth()->id() ?: (User::first()?->id ?: 1);

        Announcement::firstOrCreate(
            ['title' => 'Midterm Examination Schedule'],
            [
                'message' => 'Please be guided with the midterm examination schedule for the First Semester, AY 2026–2027. Students are advised to verify their room assignments and secure examination permits accordingly.',
                'category' => 'General',
                'priority' => 'normal',
                'destination' => 'public',
                'college_code' => 'ALL',
                'status' => 'active',
                'publish_at' => Carbon::parse('2026-10-13 11:00:00'),
                'expire_at' => Carbon::parse('2026-10-25 17:00:00'),
                'author_id' => $authorId,
            ]
        );

        Announcement::firstOrCreate(
            ['title' => 'Submission of TOS and TQ'],
            [
                'message' => 'All graduating students are required to submit their respective TOS and TQ forms on or before the departmental deadline to ensure proper clearance and endorsement.',
                'category' => 'Requirement',
                'priority' => 'normal',
                'destination' => 'office',
                'college_code' => 'ALL',
                'status' => 'active',
                'publish_at' => Carbon::parse('2026-10-12 09:00:00'),
                'expire_at' => Carbon::parse('2026-10-20 17:00:00'),
                'author_id' => $authorId,
            ]
        );

        Announcement::firstOrCreate(
            ['title' => 'Enrollment for Second Semester'],
            [
                'message' => 'Online enrollment for the Second Semester, AY 2026–2027 will begin on November 3, 2026. Please complete prerequisites and check your academic evaluation prior to registration.',
                'category' => 'Enrollment',
                'priority' => 'high',
                'destination' => 'public',
                'college_code' => 'ALL',
                'status' => 'active',
                'publish_at' => Carbon::parse('2026-11-03 08:00:00'),
                'expire_at' => Carbon::parse('2026-11-15 17:00:00'),
                'author_id' => $authorId,
            ]
        );
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create(Request $request): Response
    {
        $activeCollege = $this->resolveActiveCollege($request);

        return Inertia::render('announcements/create', [
            'activeCollege' => $activeCollege ? [
                'id' => $activeCollege->id,
                'code' => $activeCollege->code,
                'name' => $activeCollege->name,
            ] : null,
            'colleges' => $activeCollege
                ? []
                : College::where('type', '!=', 'Entity')
                    ->orderBy('code')
                    ->get(['id', 'code', 'name']),
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string',
            'category' => 'nullable|string|max:255',
            'priority' => 'required|in:normal,high,urgent',
            'destination' => 'required|in:public,office',
            'status' => 'required|in:draft,approval,scheduled,active,archived',
            'publish_at' => 'nullable|date',
            'expire_at' => 'nullable|date|after_or_equal:publish_at',
            'college_code' => 'nullable|string|max:50',
            'college_id' => 'nullable|integer|exists:colleges,id',
        ]);

        $activeCollege = $this->resolveActiveCollege($request);

        if ($activeCollege) {
            $validated['college_id'] = $activeCollege->id;
            $validated['college_code'] = $activeCollege->code;
        } else {
            $target = $this->resolveInstitutionTargetCollege($request);
            $validated['college_id'] = $target['college_id'];
            $validated['college_code'] = $target['college_code'];
        }

        $validated['author_id'] = $request->user()?->id ?? auth()->id();

        Announcement::create($validated);

        return redirect()->route('announcements.index')->with('success', 'Announcement created successfully.');
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id): void
    {
        //
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(Request $request, Announcement $announcement): Response
    {
        $activeCollege = $this->authorizeAnnouncementAccess($request, $announcement);

        return Inertia::render('announcements/edit', [
            'announcement' => $announcement,
            'activeCollege' => $activeCollege ? [
                'id' => $activeCollege->id,
                'code' => $activeCollege->code,
                'name' => $activeCollege->name,
            ] : null,
            'colleges' => $activeCollege
                ? []
                : College::where('type', '!=', 'Entity')
                    ->orderBy('code')
                    ->get(['id', 'code', 'name']),
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, Announcement $announcement): RedirectResponse
    {
        $activeCollege = $this->authorizeAnnouncementAccess($request, $announcement);

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'message' => 'required|string',
            'category' => 'nullable|string|max:255',
            'priority' => 'required|in:normal,high,urgent',
            'destination' => 'required|in:public,office',
            'status' => 'required|in:draft,approval,scheduled,active,archived',
            'publish_at' => 'nullable|date',
            'expire_at' => 'nullable|date|after_or_equal:publish_at',
            'college_code' => 'nullable|string|max:50',
            'college_id' => 'nullable|integer|exists:colleges,id',
        ]);

        if ($activeCollege) {
            $validated['college_id'] = $activeCollege->id;
            $validated['college_code'] = $activeCollege->code;
        } elseif ($request->has('college_code') || $request->has('college_id')) {
            $target = $this->resolveInstitutionTargetCollege($request);
            $validated['college_id'] = $target['college_id'];
            $validated['college_code'] = $target['college_code'];
        }

        $announcement->update($validated);

        return redirect()->route('announcements.index')->with('success', 'Announcement updated successfully.');
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(Request $request, Announcement $announcement): RedirectResponse
    {
        $this->authorizeAnnouncementAccess($request, $announcement);

        $announcement->delete();

        return redirect()->route('announcements.index')->with('success', 'Announcement deleted successfully.');
    }
}
