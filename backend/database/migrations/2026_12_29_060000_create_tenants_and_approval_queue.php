<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tenants', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('brand_name');
            $table->text('profile')->nullable();
            $table->jsonb('tenant_configs');
            $table->timestamps();
        });

        $defaultConfig = [
            'feature_flags' => [
                'pos_cashier' => true,
                'stock_forecast' => true,
                'custom_orders' => true,
                'cake_3d_viewer' => true,
                'whatsapp_webhook' => true,
            ],
            'landing_page' => [
                'brand_name' => 'Kue Kita',
                'tagline' => 'Fresh every morning',
                'primary_color' => '#f59e0b',
                'hero_title' => 'Roti hangat untuk setiap momen.',
                'hero_subtitle' => 'Pesan favorit harian atau bentuk kue ulang tahun impian menjadi model 3D yang jelas sebelum diproduksi.',
                'cta_text' => 'Buat Kue Custom',
                'show_catalog' => true,
            ],
        ];

        DB::table('tenants')->insert([
            'slug' => 'kue-kita',
            'brand_name' => 'Kue Kita',
            'profile' => 'Toko roti demo BakeAgent OS.',
            'tenant_configs' => json_encode($defaultConfig),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $defaultTenantId = DB::table('tenants')->where('slug', 'kue-kita')->value('id');

        foreach (['users', 'products', 'ingredients', 'sales_records', 'custom_cake_drafts'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->foreignId('tenant_id')->nullable()->constrained('tenants')->cascadeOnDelete();
            });
            DB::table($tableName)->whereNull('tenant_id')->update(['tenant_id' => $defaultTenantId]);
        }

        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique('products_sku_unique');
            $table->unique(['tenant_id', 'sku']);
        });

        Schema::create('approval_queue', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action_type');
            $table->string('summary_title');
            $table->jsonb('payload_json');
            $table->jsonb('trace_json');
            $table->jsonb('tool_args_json');
            $table->string('status')->default('PENDING_APPROVAL');
            $table->timestamp('reviewed_at')->nullable();
            $table->text('review_note')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('purchase_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ingredient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('quantity', 12, 2);
            $table->decimal('unit_cost', 12, 2);
            $table->decimal('total_cost', 12, 2);
            $table->timestamp('purchased_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchase_records');
        Schema::dropIfExists('approval_queue');
        Schema::table('products', function (Blueprint $table) {
            $table->dropUnique('products_tenant_id_sku_unique');
            $table->unique('sku');
        });

        foreach (['custom_cake_drafts', 'sales_records', 'ingredients', 'products', 'users'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->dropConstrainedForeignId('tenant_id');
            });
        }

        Schema::dropIfExists('tenants');
    }
};
