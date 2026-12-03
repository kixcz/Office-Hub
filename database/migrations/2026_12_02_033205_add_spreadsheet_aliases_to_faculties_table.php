<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('faculties', function (Blueprint $table) {
            if (! Schema::hasColumn('faculties', 'spreadsheet_aliases')) {
                $table->json('spreadsheet_aliases')->nullable()->after('spreadsheet_name');
            }
        });

        // Backfill existing spreadsheet_name entries into spreadsheet_aliases
        DB::table('faculties')
            ->whereNotNull('spreadsheet_name')
            ->where('spreadsheet_name', '!=', '')
            ->orderBy('id')
            ->chunkById(100, function ($rows) {
                foreach ($rows as $row) {
                    $name = trim((string) $row->spreadsheet_name);
                    if ($name === '') {
                        continue;
                    }

                    DB::table('faculties')
                        ->where('id', $row->id)
                        ->update([
                            'spreadsheet_aliases' => json_encode([$name]),
                        ]);
                }
            });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('faculties', function (Blueprint $table) {
            if (Schema::hasColumn('faculties', 'spreadsheet_aliases')) {
                $table->dropColumn('spreadsheet_aliases');
            }
        });
    }
};
