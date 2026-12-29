<?php

namespace Database\Factories;

use App\Models\Tenant;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Tenant>
 */
class TenantFactory extends Factory
{
    protected $model = Tenant::class;

    public function definition(): array
    {
        $brandName = fake()->unique()->company();

        return [
            'slug' => Str::slug($brandName) . '-' . fake()->unique()->numberBetween(1000, 9999),
            'brand_name' => $brandName,
            'profile' => fake()->sentence(),
            'tenant_configs' => [
                'feature_flags' => [
                    'pos_cashier' => true,
                    'stock_forecast' => true,
                    'custom_orders' => true,
                    'cake_3d_viewer' => true,
                    'whatsapp_webhook' => false,
                ],
                'landing_page' => [
                    'brand_name' => $brandName,
                    'tagline' => 'Fresh daily',
                    'primary_color' => '#f59e0b',
                    'hero_title' => 'Fresh from our bakery',
                    'hero_subtitle' => 'Made daily for you.',
                    'cta_text' => 'Explore',
                    'show_catalog' => true,
                ],
            ],
        ];
    }
}
