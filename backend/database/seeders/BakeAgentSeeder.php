<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\SalesRecord;
use App\Models\User;
use App\Models\Tenant;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;

class BakeAgentSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $tenant = Tenant::updateOrCreate(
            ['slug' => 'kue-kita'],
            [
                'brand_name' => 'Kue Kita',
                'profile' => 'Toko roti demo BakeAgent OS.',
                'is_setup_completed' => true,
                'tenant_configs' => [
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
                ],
            ]
        );

        User::updateOrCreate(
            ['email' => 'owner@kue-kita.test'],
            [
                'tenant_id' => $tenant->id,
                'name' => 'Owner Kue Kita',
                'phone_number' => '628111111111',
                'role' => 'owner',
                'password' => Hash::make('password'),
            ]
        );
        User::updateOrCreate(
            ['email' => 'kasir@kue-kita.test'],
            [
                'tenant_id' => $tenant->id,
                'name' => 'Kasir Kue Kita',
                'phone_number' => '628222222222',
                'role' => 'kasir',
                'password' => Hash::make('password'),
            ]
        );
        User::updateOrCreate(
            ['email' => 'pembeli@kue-kita.test'],
            [
                'tenant_id' => $tenant->id,
                'name' => 'Pembeli Demo',
                'phone_number' => '628333333333',
                'role' => 'customer',
                'password' => Hash::make('password'),
            ]
        );

        SalesRecord::where('tenant_id', $tenant->id)->delete();
        Ingredient::where('tenant_id', $tenant->id)->delete();
        $ingredients = [
            ['name' => 'Tepung Terigu', 'unit' => 'kg', 'current_stock' => 42, 'min_stock_threshold' => 15, 'cost_per_unit' => 12000, 'shelf_life_days' => 180, 'next_expiry_date' => now()->addDays(120)],
            ['name' => 'Gula Pasir', 'unit' => 'kg', 'current_stock' => 8, 'min_stock_threshold' => 12, 'cost_per_unit' => 16000, 'shelf_life_days' => 365, 'next_expiry_date' => now()->addDays(240)],
            ['name' => 'Mentega', 'unit' => 'kg', 'current_stock' => 4, 'min_stock_threshold' => 6, 'cost_per_unit' => 65000, 'shelf_life_days' => 60, 'next_expiry_date' => now()->addDays(5)],
            ['name' => 'Telur', 'unit' => 'butir', 'current_stock' => 84, 'min_stock_threshold' => 50, 'cost_per_unit' => 2200, 'shelf_life_days' => 21, 'next_expiry_date' => now()->addDays(9)],
            ['name' => 'Keju', 'unit' => 'kg', 'current_stock' => 3, 'min_stock_threshold' => 4, 'cost_per_unit' => 95000, 'shelf_life_days' => 30, 'next_expiry_date' => now()->addDays(3)],
        ];
        foreach ($ingredients as $ingredient) {
            Ingredient::create($ingredient + ['tenant_id' => $tenant->id]);
        }

        Product::where('tenant_id', $tenant->id)->delete();
        $products = [
            ['name' => 'Roti Coklat', 'category' => 'roti manis', 'sku' => 'RC-001', 'price' => 14000, 'current_stock' => 18, 'shelf_life_hours' => 36, 'description' => 'Roti lembut dengan coklat premium.', 'image_url' => null],
            ['name' => 'Roti Keju', 'category' => 'roti manis', 'sku' => 'RK-002', 'price' => 16000, 'current_stock' => 12, 'shelf_life_hours' => 36, 'description' => 'Roti lembut dengan keju gurih melimpah.', 'image_url' => null],
            ['name' => 'Croissant Mentega', 'category' => 'pastry', 'sku' => 'CM-003', 'price' => 22000, 'current_stock' => 9, 'shelf_life_hours' => 18, 'description' => 'Lapisan renyah dengan mentega berkualitas.', 'image_url' => null],
            ['name' => 'Bun Pisang', 'category' => 'roti manis', 'sku' => 'BP-004', 'price' => 15000, 'current_stock' => 20, 'shelf_life_hours' => 30, 'description' => 'Roti manis dengan isian pisang dan gula.', 'image_url' => null],
            ['name' => 'Brownies Coklat', 'category' => 'kue', 'sku' => 'BC-005', 'price' => 28000, 'current_stock' => 7, 'shelf_life_hours' => 48, 'description' => 'Brownies fudgy dengan topping coklat.', 'image_url' => null],
            ['name' => 'Tart Strawberry', 'category' => 'kue', 'sku' => 'TS-006', 'price' => 35000, 'current_stock' => 5, 'shelf_life_hours' => 24, 'description' => 'Potongan tart segar dengan strawberry.', 'image_url' => null],
        ];

        foreach ($products as $product) {
            Product::create($product + ['tenant_id' => $tenant->id]);
        }

        $cashier = User::where('tenant_id', $tenant->id)->where('role', 'kasir')->first();
        $dailyBase = [18, 24, 16, 22, 27, 30, 20];
        foreach (Product::where('tenant_id', $tenant->id)->get() as $index => $product) {
            for ($day = 29; $day >= 0; $day--) {
                $weekday = (int) Carbon::today()->subDays($day)->format('N');
                $weekFactor = $weekday >= 6 ? 1.25 : 1;
                $quantity = max(1, (int) round(($dailyBase[$index % 7] + (($index * 3 + $day) % 7)) * $weekFactor / 7));
                if (($day + $index) % 5 === 0) {
                    $quantity++;
                }
                SalesRecord::create([
                    'tenant_id' => $tenant->id,
                    'product_id' => $product->id,
                    'cashier_id' => $cashier?->id,
                    'quantity' => $quantity,
                    'total_price' => $quantity * $product->price,
                    'sold_at' => Carbon::today()->subDays($day)->setTime(10 + (($day + $index) % 8), 30),
                ]);
            }
        }
    }
}
