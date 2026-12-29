<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('provider')->default('password')->after('password');
            $table->string('provider_id')->nullable()->after('provider');
            $table->string('avatar_url')->nullable()->after('provider_id');
        });

        Schema::table('tenants', function (Blueprint $table) {
            $table->boolean('onboarding_completed')->default(false)->after('tenant_configs');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['provider', 'provider_id', 'avatar_url']);
        });

        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn('onboarding_completed');
        });
    }
};
