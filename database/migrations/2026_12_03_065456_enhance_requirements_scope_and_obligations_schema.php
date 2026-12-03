<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Requirement Definitions (Reusable Blueprints / Templates)
        if (! Schema::hasTable('requirement_definitions')) {
            Schema::create('requirement_definitions', function (Blueprint $table) {
                $table->id();
                $table->string('title');
                $table->string('document_type')->nullable();
                $table->string('category')->default('Teaching and Learning Requirements');
                $table->text('description')->nullable();
                $table->string('default_submission_scope', 40)->default('per_faculty');
                $table->json('default_required_attachments')->nullable();
                $table->string('default_accepted_formats')->default('pdf,docx');
                $table->unsignedInteger('default_max_file_size_mb')->default(10);
                $table->boolean('requires_approval')->default(true);
                $table->foreignId('qms_document_id')->nullable()->constrained('qms_documents')->nullOnDelete();
                $table->foreignId('college_id')->nullable()->constrained('colleges')->nullOnDelete();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->boolean('is_active')->default(true);
                $table->timestamps();

                $table->index(['college_id', 'is_active'], 'idx_req_defs_college_active');
            });
        }

        // 2. Enhance Requirement Instances / Cycles (`requirements`)
        Schema::table('requirements', function (Blueprint $table) {
            if (! Schema::hasColumn('requirements', 'requirement_definition_id')) {
                $table->foreignId('requirement_definition_id')
                    ->nullable()
                    ->after('id')
                    ->constrained('requirement_definitions')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('requirements', 'academic_period_id')) {
                $table->foreignId('academic_period_id')
                    ->nullable()
                    ->after('semester')
                    ->constrained('academic_periods')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('requirements', 'exam_period')) {
                $table->string('exam_period', 40)->nullable()->after('academic_period_id');
            }
            if (! Schema::hasColumn('requirements', 'submission_scope')) {
                $table->string('submission_scope', 40)->default('per_faculty')->after('exam_period');
            }
            if (! Schema::hasColumn('requirements', 'target_faculty_ids')) {
                $table->json('target_faculty_ids')->nullable()->after('applicable_programs');
            }
            if (! Schema::hasColumn('requirements', 'target_course_ids')) {
                $table->json('target_course_ids')->nullable()->after('target_faculty_ids');
            }
            if (! Schema::hasColumn('requirements', 'submission_instructions')) {
                $table->text('submission_instructions')->nullable()->after('description');
            }
            if (! Schema::hasColumn('requirements', 'template_file_path')) {
                $table->string('template_file_path')->nullable()->after('submission_instructions');
            }
            if (! Schema::hasColumn('requirements', 'template_file_name')) {
                $table->string('template_file_name')->nullable()->after('template_file_path');
            }
            if (! Schema::hasColumn('requirements', 'max_file_size_mb')) {
                $table->unsignedInteger('max_file_size_mb')->default(10)->after('required_file_types');
            }
            if (! Schema::hasColumn('requirements', 'required_attachments')) {
                $table->json('required_attachments')->nullable()->after('max_file_size_mb');
            }
            if (! Schema::hasColumn('requirements', 'requires_approval')) {
                $table->boolean('requires_approval')->default(true)->after('late_policy');
            }
            if (! Schema::hasColumn('requirements', 'qms_document_id')) {
                $table->foreignId('qms_document_id')
                    ->nullable()
                    ->after('reviewer_id')
                    ->constrained('qms_documents')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('requirements', 'qms_revision_number')) {
                $table->string('qms_revision_number', 30)->nullable()->after('qms_document_id');
            }
            if (! Schema::hasColumn('requirements', 'approver_id')) {
                $table->foreignId('approver_id')
                    ->nullable()
                    ->after('reviewer_id')
                    ->constrained('users')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('requirements', 'policy_config')) {
                $table->json('policy_config')->nullable()->after('requires_approval');
            }
        });

        // 3. Separated Submission Policies Table (`requirement_submission_policies`)
        if (! Schema::hasTable('requirement_submission_policies')) {
            Schema::create('requirement_submission_policies', function (Blueprint $table) {
                $table->id();
                $table->foreignId('requirement_id')->unique()->constrained('requirements')->cascadeOnDelete();
                $table->string('submission_scope', 40)->default('per_faculty');
                $table->boolean('requires_approval')->default(true);
                $table->boolean('allow_late_submission')->default(true);
                $table->boolean('allow_multiple_files')->default(false);
                $table->boolean('allow_replace_before_approval')->default(true);
                $table->unsignedInteger('max_file_size_mb')->default(10);
                $table->json('accepted_formats')->nullable();
                $table->json('required_attachments')->nullable();
                $table->unsignedInteger('grace_period_days')->default(0);
                $table->boolean('auto_reconcile_loading')->default(true);
                $table->boolean('notify_on_assign')->default(true);
                $table->unsignedInteger('notify_days_before_due')->default(3);
                $table->timestamps();
            });
        }

        // 4. Enhance Individual Submission Obligations (`submissions`)
        Schema::table('submissions', function (Blueprint $table) {
            if (! Schema::hasColumn('submissions', 'obligation_key')) {
                $table->string('obligation_key', 191)->nullable()->after('faculty_id');
            }
            if (! Schema::hasColumn('submissions', 'course_id')) {
                $table->foreignId('course_id')->nullable()->after('obligation_key')->constrained('courses')->nullOnDelete();
            }
            if (! Schema::hasColumn('submissions', 'course_offering_id')) {
                $table->foreignId('course_offering_id')->nullable()->after('course_id')->constrained('course_offerings')->nullOnDelete();
            }
            if (! Schema::hasColumn('submissions', 'section_id')) {
                $table->foreignId('section_id')->nullable()->after('course_offering_id')->constrained('sections')->nullOnDelete();
            }
            if (! Schema::hasColumn('submissions', 'course_code')) {
                $table->string('course_code', 60)->nullable()->after('section_id');
            }
            if (! Schema::hasColumn('submissions', 'course_title')) {
                $table->string('course_title')->nullable()->after('course_code');
            }
            if (! Schema::hasColumn('submissions', 'assigned_sections')) {
                $table->json('assigned_sections')->nullable()->after('course_title');
            }
            if (! Schema::hasColumn('submissions', 'workflow_status')) {
                $table->string('workflow_status', 40)->default('not_submitted')->after('submission_state');
            }
            if (! Schema::hasColumn('submissions', 'is_overdue')) {
                $table->boolean('is_overdue')->default(false)->after('workflow_status');
            }
            if (! Schema::hasColumn('submissions', 'is_late')) {
                $table->boolean('is_late')->default(false)->after('is_overdue');
            }
            if (! Schema::hasColumn('submissions', 'is_extended')) {
                $table->boolean('is_extended')->default(false)->after('is_late');
            }
            if (! Schema::hasColumn('submissions', 'is_exempted')) {
                $table->boolean('is_exempted')->default(false)->after('is_extended');
            }
            if (! Schema::hasColumn('submissions', 'reconciliation_status')) {
                $table->string('reconciliation_status', 40)->default('active')->after('is_exempted');
            }
            if (! Schema::hasColumn('submissions', 'reconciliation_note')) {
                $table->string('reconciliation_note')->nullable()->after('reconciliation_status');
            }
            if (! Schema::hasColumn('submissions', 'original_submitted_at')) {
                $table->timestamp('original_submitted_at')->nullable()->after('submitted_at');
            }
            if (! Schema::hasColumn('submissions', 'last_revised_at')) {
                $table->timestamp('last_revised_at')->nullable()->after('original_submitted_at');
            }
            if (! Schema::hasColumn('submissions', 'approved_at')) {
                $table->timestamp('approved_at')->nullable()->after('last_revised_at');
            }
            if (! Schema::hasColumn('submissions', 'current_version')) {
                $table->unsignedInteger('current_version')->default(0)->after('approved_at');
            }
            if (! Schema::hasColumn('submissions', 'iso_document_code')) {
                $table->string('iso_document_code', 80)->nullable()->after('current_version');
            }
            if (! Schema::hasColumn('submissions', 'iso_revision_number')) {
                $table->string('iso_revision_number', 30)->nullable()->after('iso_document_code');
            }
            if (! Schema::hasColumn('submissions', 'iso_template_version')) {
                $table->string('iso_template_version', 60)->nullable()->after('iso_revision_number');
            }
        });

        // Backfill existing submissions safely so unique constraint (requirement_id, faculty_id, obligation_key) never collides
        $existingSubs = DB::table('submissions')->whereNull('obligation_key')->get();
        $seenKeys = [];
        foreach ($existingSubs as $sub) {
            $baseKey = 'faculty:'.$sub->faculty_id;
            $uniqueKey = $baseKey;
            $suffix = 1;
            while (isset($seenKeys[$sub->requirement_id.'|'.$sub->faculty_id.'|'.$uniqueKey])) {
                $uniqueKey = $baseKey.':'.$suffix++;
            }
            $seenKeys[$sub->requirement_id.'|'.$sub->faculty_id.'|'.$uniqueKey] = true;

            $workflow = 'not_submitted';
            $isExempted = $sub->submission_state === 'excused' || $sub->status === 'excused';
            $isLate = $sub->submission_state === 'submitted_late' || ((int) ($sub->days_late ?? 0) > 0);
            $isOverdue = $sub->submission_state === 'overdue';
            $isExtended = ! empty($sub->revised_due_date);

            if (in_array(strtolower((string) $sub->reviewer_status), ['verified', 'approved'], true)
                || in_array(strtolower((string) $sub->status), ['approved', 'accepted', 'completed'], true)) {
                $workflow = 'approved';
            } elseif (strtolower((string) $sub->reviewer_status) === 'for revision'
                || $sub->submission_state === 'returned_for_revision'
                || in_array(strtolower((string) $sub->status), ['returned', 'revision_requested'], true)) {
                $workflow = 'returned_for_revision';
            } elseif (strtolower((string) $sub->status) === 'under_review') {
                $workflow = 'under_review';
            } elseif (! empty($sub->submitted_at) || in_array($sub->submission_state, ['submitted_on_time', 'submitted_late'], true)) {
                $workflow = 'submitted';
            }

            DB::table('submissions')
                ->where('id', $sub->id)
                ->update([
                    'obligation_key' => $uniqueKey,
                    'workflow_status' => $workflow,
                    'is_exempted' => $isExempted,
                    'is_late' => $isLate,
                    'is_overdue' => $isOverdue,
                    'is_extended' => $isExtended,
                    'original_submitted_at' => $sub->submitted_at,
                    'approved_at' => $workflow === 'approved' ? ($sub->updated_at ?? $sub->submitted_at) : null,
                    'current_version' => ! empty($sub->submitted_at) ? 1 : 0,
                ]);
        }

        // Add unique constraint + performance indexes on `submissions`
        Schema::table('submissions', function (Blueprint $table) {
            if (! Schema::hasIndex('submissions', 'uq_submissions_req_fac_obligation')) {
                $table->unique(['requirement_id', 'faculty_id', 'obligation_key'], 'uq_submissions_req_fac_obligation');
            }
            if (! Schema::hasIndex('submissions', 'idx_submissions_req_workflow')) {
                $table->index(['requirement_id', 'workflow_status'], 'idx_submissions_req_workflow');
            }
            if (! Schema::hasIndex('submissions', 'idx_submissions_fac_workflow')) {
                $table->index(['faculty_id', 'workflow_status'], 'idx_submissions_fac_workflow');
            }
            if (! Schema::hasIndex('submissions', 'idx_submissions_req_course')) {
                $table->index(['requirement_id', 'course_code'], 'idx_submissions_req_course');
            }
            if (! Schema::hasIndex('submissions', 'idx_submissions_reconciliation')) {
                $table->index(['reconciliation_status'], 'idx_submissions_reconciliation');
            }
        });

        // 5. Document Versions Table (`submission_versions`) — immutable version history
        if (! Schema::hasTable('submission_versions')) {
            Schema::create('submission_versions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('submission_id')->constrained('submissions')->cascadeOnDelete();
                $table->unsignedInteger('version_number');
                $table->foreignId('submitted_by_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('file_path')->nullable();
                $table->string('file_name')->nullable();
                $table->string('file_type', 40)->nullable();
                $table->unsignedBigInteger('file_size_bytes')->default(0);
                $table->string('delivery_mode', 50)->default('Electronic');
                $table->text('faculty_notes')->nullable();
                $table->string('iso_document_code', 80)->nullable();
                $table->string('iso_revision_number', 30)->nullable();
                $table->string('iso_template_version', 60)->nullable();
                $table->dateTime('submitted_at');
                $table->timestamps();

                $table->unique(['submission_id', 'version_number'], 'uq_submission_versions_num');
                $table->index(['submission_id', 'submitted_at'], 'idx_submission_versions_sub_time');
            });
        }

        // 6. Review Records Table (`submission_reviews`)
        if (! Schema::hasTable('submission_reviews')) {
            Schema::create('submission_reviews', function (Blueprint $table) {
                $table->id();
                $table->foreignId('submission_id')->constrained('submissions')->cascadeOnDelete();
                $table->foreignId('submission_version_id')->nullable()->constrained('submission_versions')->nullOnDelete();
                $table->foreignId('reviewer_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('decision', 40); // under_review, approved, returned_for_revision, remark
                $table->text('remarks')->nullable();
                $table->text('requested_corrections')->nullable();
                $table->dateTime('reviewed_at');
                $table->timestamps();

                $table->index(['submission_id', 'reviewed_at'], 'idx_submission_reviews_sub_time');
            });
        }

        // 7. Exemptions Table (`submission_exemptions`)
        if (! Schema::hasTable('submission_exemptions')) {
            Schema::create('submission_exemptions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('submission_id')->constrained('submissions')->cascadeOnDelete();
                $table->foreignId('granted_by')->nullable()->constrained('users')->nullOnDelete();
                $table->text('reason');
                $table->string('status', 20)->default('active'); // active, revoked
                $table->dateTime('granted_at');
                $table->dateTime('revoked_at')->nullable();
                $table->timestamps();

                $table->index(['submission_id', 'status'], 'idx_submission_exemptions_status');
            });
        }

        // 8. Deadline Extensions Table (`submission_extensions`)
        if (! Schema::hasTable('submission_extensions')) {
            Schema::create('submission_extensions', function (Blueprint $table) {
                $table->id();
                $table->foreignId('submission_id')->constrained('submissions')->cascadeOnDelete();
                $table->foreignId('granted_by')->nullable()->constrained('users')->nullOnDelete();
                $table->dateTime('original_due_date')->nullable();
                $table->dateTime('extended_due_date');
                $table->text('reason')->nullable();
                $table->dateTime('granted_at');
                $table->timestamps();

                $table->index(['submission_id', 'granted_at'], 'idx_submission_extensions_sub');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('submission_extensions');
        Schema::dropIfExists('submission_exemptions');
        Schema::dropIfExists('submission_reviews');
        Schema::dropIfExists('submission_versions');
        Schema::dropIfExists('requirement_submission_policies');

        Schema::table('submissions', function (Blueprint $table) {
            $table->dropUnique('uq_submissions_req_fac_obligation');
            $table->dropIndex('idx_submissions_req_workflow');
            $table->dropIndex('idx_submissions_fac_workflow');
            $table->dropIndex('idx_submissions_req_course');
            $table->dropIndex('idx_submissions_reconciliation');
        });

        Schema::dropIfExists('requirement_definitions');
    }
};
