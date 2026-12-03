<?php

use App\Http\Controllers\TvDisplayController;
use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('submissions') || ! Schema::hasTable('requirements')) {
            return;
        }

        $verifiedRows = DB::table('submissions')
            ->whereNull('submitted_at')
            ->whereIn('reviewer_status', ['Verified', 'Approved', 'verified', 'approved'])
            ->get();

        foreach ($verifiedRows as $row) {
            $requirement = DB::table('requirements')->where('id', $row->requirement_id)->first();
            $submittedAt = $row->updated_at ? Carbon::parse($row->updated_at) : Carbon::now();
            $dueDate = ($requirement && $requirement->due_date) ? Carbon::parse($requirement->due_date) : null;

            $state = ($dueDate && $submittedAt->greaterThan($dueDate))
                ? 'submitted_late'
                : 'submitted_on_time';

            DB::table('submissions')
                ->where('id', $row->id)
                ->update([
                    'submitted_at' => $submittedAt->toDateTimeString(),
                    'status' => 'approved',
                    'submission_state' => $state,
                ]);
        }

        TvDisplayController::bustCache();
    }

    public function down(): void
    {
        // Data backfill migration is non-destructive and intentionally left intact on rollback.
    }
};
