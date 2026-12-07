<?php

namespace App\Http\Controllers;

use App\Jobs\SyncFacilityMonitoring;
use App\Models\ExamSchedule;
use App\Models\FacilityMonitoring;
use App\Models\Faculty;
use App\Models\Program;
use App\Models\Room;
use App\Models\RoomSchedule;
use App\Services\PortalContextService;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;
use Inertia\Response;

class ClassroomMonitoringController extends Controller
{
    public function index(Request $request): Response
    {
        $now = Carbon::now(config('services.room_schedule.timezone'));
        $lastSync = Cache::get('facility_monitoring_last_sync');

        $collegeId = $this->resolveScopeCollegeId($request);
        $collegeProgramIds = $collegeId
            ? Program::where('college_id', $collegeId)->pluck('id')->all()
            : [];
        $collegeRoomNames = $collegeId
            ? Room::where('college_id', $collegeId)
                ->get(['room_name', 'room_code'])
                ->flatMap(fn (Room $r) => array_filter([$r->room_name, $r->room_code]))
                ->unique()
                ->values()
                ->all()
            : [];

        $schedulesQuery = RoomSchedule::with(['faculty.program'])
            ->orderBy('room_name')
            ->orderBy('start_time');

        $facultiesQuery = Faculty::with('program')
            ->orderBy('first_name');

        if ($collegeId) {
            if (! empty($collegeProgramIds)) {
                $facultiesQuery->whereIn('program_id', $collegeProgramIds);
            } else {
                $facultiesQuery->whereRaw('1 = 0');
            }

            if (! empty($collegeProgramIds) || ! empty($collegeRoomNames)) {
                $schedulesQuery->where(function ($q) use ($collegeProgramIds, $collegeRoomNames) {
                    if (! empty($collegeProgramIds)) {
                        $q->whereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
                    }
                    if (! empty($collegeRoomNames)) {
                        $q->orWhereIn('room_name', $collegeRoomNames);
                    }
                });
            } else {
                $schedulesQuery->whereRaw('1 = 0');
            }
        }

        $schedules = $schedulesQuery->get();
        $faculties = $facultiesQuery->get();

        $scopedRoomNames = $schedules->pluck('room_name')
            ->merge($collegeRoomNames)
            ->filter()
            ->unique()
            ->values();

        $facilitiesQuery = FacilityMonitoring::with('faculty')->orderBy('room_name');
        if ($collegeId) {
            if ($scopedRoomNames->isNotEmpty() || ! empty($collegeProgramIds)) {
                $facilitiesQuery->where(function ($q) use ($scopedRoomNames, $collegeProgramIds) {
                    if ($scopedRoomNames->isNotEmpty()) {
                        $q->whereIn('room_name', $scopedRoomNames->all());
                    }
                    if (! empty($collegeProgramIds)) {
                        $q->orWhereHas('faculty', fn ($fq) => $fq->whereIn('program_id', $collegeProgramIds));
                    }
                });
            } else {
                $facilitiesQuery->whereRaw('1 = 0');
            }
        }

        return Inertia::render('monitoring/index', [
            'facilities' => $facilitiesQuery->get(),
            'rooms' => $schedules->pluck('room_name')->unique()->values(),
            'schedules' => $schedules,
            'faculties' => $faculties,
            'today' => $now->format('l'),
            'current_time' => $now->format('H:i'),
            'last_updated' => $lastSync ? Carbon::parse($lastSync)->format('M d, Y h:i A') : 'Never',
        ]);
    }

    public function sync(): RedirectResponse
    {
        SyncFacilityMonitoring::dispatchSync();

        return redirect()->back()->with('success', 'Classroom monitoring data synchronized successfully.');
    }

    public function linkFaculty(Request $request, RoomSchedule $schedule): RedirectResponse
    {
        $validated = $request->validate([
            'faculty_id' => 'nullable|exists:faculties,id',
        ]);

        $schedule->update([
            'faculty_id' => $validated['faculty_id'] ?? null,
        ]);

        $faculty = ! empty($validated['faculty_id']) ? Faculty::find($validated['faculty_id']) : null;
        if ($faculty && $schedule->instructor) {
            $faculty->addSpreadsheetAlias($schedule->instructor);
        }

        // Propagate faculty mapping to any mirrored ExamSchedule rows for this RoomSchedule
        $proctorName = $faculty
            ? trim("{$faculty->first_name} {$faculty->last_name}")
            : ($schedule->instructor ?: 'TBA');

        ExamSchedule::where('room_schedule_id', $schedule->id)->update([
            'faculty_id' => $faculty?->id,
            'program_id' => $faculty?->program_id,
            'proctor_name' => $proctorName,
        ]);

        SyncFacilityMonitoring::refreshSnapshot(Carbon::now(config('services.room_schedule.timezone')));
        TvDisplayController::bustCache();

        return redirect()->back()->with('success', 'Faculty assignment updated successfully.');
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
