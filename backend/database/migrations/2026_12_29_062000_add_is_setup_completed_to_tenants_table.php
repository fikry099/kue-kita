<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('is_setup_completed')->default(false);
        });

        DB::table('tenants')
            ->where('onboarding_completed', true)
            ->update(['is_setup_completed' => true]);
        DB::table('tenants')
            ->where('slug', 'kue-kita')
            ->update(['is_setup_completed' => true]);
    }

    public function down(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('is_setup_completed');
        });
    }
};
