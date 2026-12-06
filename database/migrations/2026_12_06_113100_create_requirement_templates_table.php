<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('requirement_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('college_id')->nullable()->constrained('colleges')->nullOnDelete();
            $table->string('slug', 120)->index();
            $table->string('name', 160);
            $table->string('title_default', 255);
            $table->string('document_type', 80)->default('DOC');
            $table->string('category', 160)->default('Teaching and Learning Requirements');
            $table->text('description')->nullable();
            $table->text('instructions')->nullable();
            $table->string('submission_scope', 40)->default('per_course');
            $table->json('allowed_scopes')->nullable();
            $table->string('assignment_rule', 80)->default('course_faculty_from_loading');
            $table->string('exam_period_default', 60)->nullable();
            $table->string('timing_rule', 160)->nullable();
            $table->json('required_files')->nullable();
            $table->json('optional_files')->nullable();
            $table->json('blank_forms')->nullable();
            $table->string('allowed_file_formats', 255)->default('pdf,docx');
            $table->unsignedInteger('max_file_size_mb')->default(25);
            $table->string('reviewer_role', 80)->default('single_program_head');
            $table->string('late_submission_policy', 60)->default('allowed_with_flag');
            $table->boolean('allow_late_submissions')->default(true);
            $table->boolean('allow_revisions')->default(true);
            $table->boolean('allow_bulk_submissions')->default(true);
            $table->boolean('link_prior_submissions')->default(false);
            $table->boolean('is_builtin')->default(false)->index();
            $table->boolean('is_active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('requirement_templates');
    }
};
