<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('custom_cake_drafts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('customer_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('source_channel')->default('web');
            $table->text('original_prompt')->nullable();
            $table->json('custom_spec_json');
            $table->decimal('estimated_price', 12, 2)->default(0);
            $table->date('target_date')->nullable();
            $table->string('status')->default('DRAFT');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('custom_cake_drafts');
    }
};
