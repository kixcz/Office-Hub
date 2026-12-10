<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('students')) {
            Schema::create('students', function (Blueprint $table) {
                $table->id();
                $table->string('idno')->unique();
                $table->string('gender', 20)->nullable();
                $table->date('birthdate')->nullable();
                $table->unsignedTinyInteger('age_at_export')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('student_enrollment_imports')) {
            Schema::create('student_enrollment_imports', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_period_id')->constrained('academic_periods')->cascadeOnDelete();
                $table->string('campus', 60)->default('Main Campus');
                $table->string('file_name');
                $table->foreignId('uploaded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('status', 30)->default('published');
                $table->unsignedInteger('total_rows')->default(0);
                $table->unsignedInteger('new_students_count')->default(0);
                $table->unsignedInteger('new_enrollments_count')->default(0);
                $table->unsignedInteger('updated_count')->default(0);
                $table->unsignedInteger('duplicate_count')->default(0);
                $table->unsignedInteger('error_count')->default(0);
                $table->unsignedInteger('missing_from_file_count')->default(0);
                $table->unsignedInteger('cross_campus_conflict_count')->default(0);
                $table->string('detected_period_label')->nullable();
                $table->string('detected_campus_label')->nullable();
                $table->boolean('period_mismatch')->default(false);
                $table->boolean('campus_mismatch')->default(false);
                $table->json('summary_json')->nullable();
                $table->timestamp('published_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('student_enrollments')) {
            Schema::create('student_enrollments', function (Blueprint $table) {
                $table->id();
                $table->foreignId('student_id')->constrained('students')->cascadeOnDelete();
                $table->foreignId('academic_period_id')->constrained('academic_periods')->cascadeOnDelete();
                $table->string('campus', 60)->default('Main Campus');
                $table->foreignId('college_id')->nullable()->constrained('colleges')->nullOnDelete();
                $table->string('college_code', 50)->nullable();
                $table->foreignId('program_id')->nullable()->constrained('programs')->nullOnDelete();
                $table->string('program_code', 60)->nullable();
                $table->string('course_label', 80)->nullable();
                $table->unsignedTinyInteger('year_level')->default(1);
                $table->unsignedTinyInteger('age_at_export')->nullable();
                $table->foreignId('last_import_id')->nullable()->constrained('student_enrollment_imports')->nullOnDelete();
                $table->boolean('is_missing_in_latest_import')->default(false);
                $table->boolean('has_cross_campus_conflict')->default(false);
                $table->string('confirmed_campus', 60)->nullable();
                $table->timestamps();

                $table->unique(['student_id', 'academic_period_id', 'campus'], 'student_term_campus_unique');
                $table->index(['academic_period_id', 'campus'], 'se_period_campus_idx');
                $table->index(['academic_period_id', 'college_id', 'program_id'], 'se_period_college_program_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('student_enrollments');
        Schema::dropIfExists('student_enrollment_imports');
        Schema::dropIfExists('students');
    }
};
