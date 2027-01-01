<?php

namespace Tests\Feature;

use App\Models\ApprovalQueue;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\SalesRecord;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class TenantPlatformTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.openrouter.api_key' => null]);
    }

    public function test_catalog_is_scoped_to_the_requested_tenant(): void
    {
        $firstTenant = $this->createTenant('first-store');
        $secondTenant = $this->createTenant('second-store');
        Product::create([
            'tenant_id' => $firstTenant->id,
            'name' => 'First bread',
            'category' => 'bread',
            'sku' => 'FIRST-1',
            'price' => 1000,
            'current_stock' => 5,
        ]);
        Product::create([
            'tenant_id' => $secondTenant->id,
            'name' => 'Second bread',
            'category' => 'bread',
            'sku' => 'SECOND-1',
            'price' => 2000,
            'current_stock' => 5,
        ]);

        $this->getJson('/api/tenants/first-store/catalog')
            ->assertOk()
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.name', 'First bread');
    }

    public function test_public_catalog_still_lists_products_when_legacy_display_flag_is_disabled(): void
    {
        $tenant = $this->createTenant('visible-catalog-store');
        $config = $tenant->tenant_configs;
        $config['landing_page']['show_catalog'] = false;
        $tenant->update(['tenant_configs' => $config]);
        Product::create([
            'tenant_id' => $tenant->id,
            'name' => 'Fresh bread',
            'category' => 'bread',
            'sku' => 'VISIBLE-1',
            'price' => 1500,
            'current_stock' => 6,
        ]);

        $this->getJson('/api/tenants/visible-catalog-store/catalog')
            ->assertOk()
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.name', 'Fresh bread');
    }

    public function test_owner_can_manage_products_and_public_catalog_reflects_changes(): void
    {
        $tenant = $this->createTenant('product-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Product Owner',
            'email' => 'owner@product-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);

        $created = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/product-store/owner/products', [
                'name' => 'Kue Cokelat',
                'category' => 'kue',
                'price' => 45000,
                'cost_price' => 22000,
                'current_stock' => 8,
                'description' => 'Kue cokelat lembut dengan ganache.',
                'image_url' => 'https://cdn.example.test/kue-cokelat.jpg',
            ])
            ->assertCreated()
            ->assertJsonPath('product.name', 'Kue Cokelat');

        $productId = $created->json('product.id');
        $this->getJson('/api/tenants/product-store/catalog')
            ->assertOk()
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.description', 'Kue cokelat lembut dengan ganache.')
            ->assertJsonMissingPath('products.0.cost_price');

        $this->actingAs($owner, 'sanctum')
            ->patchJson("/api/tenants/product-store/owner/products/{$productId}", [
                'name' => 'Kue Cokelat Premium',
                'price' => 52000,
                'cost_price' => 25000,
                'description' => 'Kue cokelat premium untuk acara spesial.',
            ])
            ->assertOk()
            ->assertJsonPath('product.name', 'Kue Cokelat Premium')
            ->assertJsonPath('product.price', '52000.00')
            ->assertJsonPath('product.cost_price', '25000.00');

        $this->getJson('/api/tenants/product-store/catalog')
            ->assertOk()
            ->assertJsonPath('products.0.name', 'Kue Cokelat Premium');

        $this->actingAs($owner, 'sanctum')
            ->deleteJson("/api/tenants/product-store/owner/products/{$productId}")
            ->assertOk();

        $this->assertDatabaseMissing('products', ['id' => $productId]);
        $this->getJson('/api/tenants/product-store/catalog')
            ->assertOk()
            ->assertJsonCount(0, 'products');
    }

    public function test_product_management_is_tenant_scoped_and_preserves_sales_history(): void
    {
        $tenant = $this->createTenant('product-owner-store');
        $otherTenant = $this->createTenant('another-product-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Product Owner',
            'email' => 'owner@product-owner-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        $cashier = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Product Cashier',
            'email' => 'cashier@product-owner-store.test',
            'role' => 'kasir',
            'password' => 'password',
        ]);
        $foreignProduct = Product::create([
            'tenant_id' => $otherTenant->id,
            'name' => 'Produk Toko Lain',
            'category' => 'kue',
            'price' => 30000,
            'current_stock' => 4,
        ]);

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/tenants/product-owner-store/owner/products')
            ->assertOk()
            ->assertJsonCount(0, 'products');

        $this->actingAs($cashier, 'sanctum')
            ->getJson('/api/tenants/product-owner-store/owner/products')
            ->assertForbidden();

        $this->actingAs($owner, 'sanctum')
            ->patchJson("/api/tenants/product-owner-store/owner/products/{$foreignProduct->id}", [
                'name' => 'Tidak boleh diubah',
            ])
            ->assertNotFound();

        $product = Product::create([
            'tenant_id' => $tenant->id,
            'name' => 'Kue dengan penjualan',
            'category' => 'kue',
            'price' => 35000,
            'current_stock' => 2,
        ]);
        SalesRecord::create([
            'tenant_id' => $tenant->id,
            'product_id' => $product->id,
            'quantity' => 1,
            'total_price' => 35000,
            'sold_at' => now(),
        ]);

        $this->actingAs($owner, 'sanctum')
            ->deleteJson("/api/tenants/product-owner-store/owner/products/{$product->id}")
            ->assertStatus(409)
            ->assertJsonPath('message', 'Produk memiliki riwayat penjualan dan tidak dapat dihapus agar laporan tetap terjaga.');

        $this->assertDatabaseHas('products', ['id' => $product->id]);
        $this->assertDatabaseHas('sales_records', ['product_id' => $product->id]);
    }

    public function test_owner_overview_returns_seven_day_sales_trend_scoped_to_tenant(): void
    {
        $tenant = $this->createTenant('trend-store');
        $otherTenant = $this->createTenant('other-trend-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Trend Owner',
            'email' => 'owner@trend-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        $product = Product::create([
            'tenant_id' => $tenant->id,
            'name' => 'Roti Harian',
            'category' => 'roti',
            'price' => 25000,
            'current_stock' => 4,
        ]);
        $otherProduct = Product::create([
            'tenant_id' => $otherTenant->id,
            'name' => 'Roti Toko Lain',
            'category' => 'roti',
            'price' => 30000,
            'current_stock' => 4,
        ]);
        $twoDaysAgo = now()->subDays(2);

        SalesRecord::create([
            'tenant_id' => $tenant->id,
            'product_id' => $product->id,
            'quantity' => 2,
            'total_price' => 23000.50,
            'sold_at' => $twoDaysAgo,
        ]);
        SalesRecord::create([
            'tenant_id' => $tenant->id,
            'product_id' => $product->id,
            'quantity' => 3,
            'total_price' => 48750.75,
            'sold_at' => now(),
        ]);
        SalesRecord::create([
            'tenant_id' => $otherTenant->id,
            'product_id' => $otherProduct->id,
            'quantity' => 9,
            'total_price' => 99000,
            'sold_at' => now(),
        ]);

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/tenants/trend-store/owner/overview')
            ->assertOk()
            ->assertJsonCount(7, 'sales_trend')
            ->assertJsonPath('sales_trend.4.date', $twoDaysAgo->toDateString())
            ->assertJsonPath('sales_trend.4.revenue', 23000.5)
            ->assertJsonPath('sales_trend.4.items', 2)
            ->assertJsonPath('sales_trend.5.revenue', 0)
            ->assertJsonPath('sales_trend.6.revenue', 48750.75)
            ->assertJsonPath('sales_trend.6.items', 3);
    }

    public function test_custom_cake_prompt_returns_a_validated_gemini_specification(): void
    {
        $this->createTenant('prompt-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'title' => 'Kue Sage',
                                'tiers' => [
                                    ['icing_color' => '#A3B18A', 'flavor' => 'matcha'],
                                    ['icing_color' => '#FFF5E4', 'flavor' => 'chocolate'],
                                ],
                                'toppings' => [
                                    ['type' => 'strawberry', 'count' => 4],
                                    ['type' => 'macaron', 'count' => 2],
                                    ['type' => 'sprinkles', 'count' => 3],
                                    ['type' => 'drip', 'count' => 1],
                                    ['type' => 'candle', 'count' => 2],
                                    ['type' => 'sugar_pearls', 'count' => 4],
                                    ['type' => 'wafer', 'count' => 2],
                                ],
                                'topper_text' => 'Selamat Ulang Tahun',
                                'side_texts' => [['tier_level' => 2, 'text' => 'Nadia 17']],
                                'character_topper' => [
                                    'enabled' => true,
                                    'description' => 'Figurine pemain sepak bola original dengan pose selebrasi.',
                                    'parts' => [
                                        ['shape' => 'sphere', 'color' => '#F2C6A0', 'position' => [0, 1.35, 0], 'scale' => [0.24, 0.28, 0.22]],
                                        ['shape' => 'cylinder', 'color' => '#C62828', 'position' => [0, 0.82, 0], 'scale' => [0.2, 0.34, 0.16]],
                                    ],
                                ],
                                'allergen_notes' => ['dairy', 'gluten'],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/prompt-store/custom-cakes/generate', [
            'prompt' => 'Kue ulang tahun warna sage dan rasa matcha. Tulis Selamat Ulang Tahun di atas, lalu Nadia 17 di sisi depan tingkat kedua. Tambahkan stroberi dan figurine pemain sepak bola nomor 7 sedang selebrasi.',
            'budget_limit' => 450000,
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Sage')
            ->assertJsonPath('spec.tiers.0.level', 1)
            ->assertJsonPath('spec.tiers.0.diameter_cm', 20)
            ->assertJsonPath('spec.tiers.1.flavor', 'chocolate')
            ->assertJsonPath('spec.toppings.0.count', 4)
            ->assertJsonPath('spec.toppings.2.type', 'sprinkles')
            ->assertJsonPath('spec.toppings.3.type', 'drip')
            ->assertJsonPath('spec.toppings.4.type', 'candle')
            ->assertJsonPath('spec.toppings.5.type', 'sugar_pearls')
            ->assertJsonPath('spec.toppings.6.type', 'wafer')
            ->assertJsonPath('spec.topper_text', 'Selamat Ulang Tahun')
            ->assertJsonPath('spec.side_texts.0.tier_level', 2)
            ->assertJsonPath('spec.side_texts.0.text', 'Nadia 17')
            ->assertJsonPath('spec.character_topper.enabled', true)
            ->assertJsonPath('spec.character_topper.description', 'Figurine pemain sepak bola original dengan pose selebrasi.')
            ->assertJsonPath('spec.character_topper.parts.0.shape', 'sphere')
            ->assertJsonPath('spec.budget_limit', 450000);

        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => str_contains($request->url(), '/models/gemini-helium:generateContent')
            && data_get($request->data(), 'generationConfig.thinkingConfig.thinkingLevel') === 'MINIMAL'
            && ! data_get($request->data(), 'generationConfig.temperature'));
    }

    public function test_custom_cake_refinement_only_applies_requested_changes_to_the_current_design(): void
    {
        $this->createTenant('refinement-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'title' => 'Kue Pink 3 Tingkat',
                                'tiers' => [
                                    ['icing_color' => '#FFC0CB', 'flavor' => 'strawberry'],
                                    ['icing_color' => '#FFC0CB', 'flavor' => 'vanilla'],
                                    ['icing_color' => '#FFC0CB', 'flavor' => 'chocolate'],
                                ],
                                'toppings' => [['type' => 'strawberry', 'count' => 6]],
                                'topper_text' => 'BERBAHAGIA',
                                'character_topper' => [
                                    'enabled' => false,
                                    'description' => '',
                                    'parts' => [],
                                ],
                                'allergen_notes' => ['nuts'],
                                'side_texts' => [],
                                'changed_fields' => [
                                    'title',
                                    'tier_1_icing_color',
                                    'tier_2_icing_color',
                                    'tier_3_icing_color',
                                ],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/refinement-store/custom-cakes/generate', [
            'prompt' => 'Rubah warnanya menjadi pink.',
            'budget_limit' => 450000,
            'current_spec' => [
                'version' => '1.0',
                'title' => 'Kue Cokelat 3 Tingkat',
                'tiers' => [
                    ['level' => 1, 'diameter_cm' => 18.5, 'height_cm' => 11.5, 'icing_color' => '#7B3F00', 'flavor' => 'chocolate'],
                    ['level' => 2, 'diameter_cm' => 14, 'height_cm' => 8, 'icing_color' => '#7B3F00', 'flavor' => 'red velvet'],
                    ['level' => 3, 'diameter_cm' => 10, 'height_cm' => 7, 'icing_color' => '#7B3F00', 'flavor' => 'matcha'],
                ],
                'toppings' => [['type' => 'macaron', 'count' => 2]],
                'topper_text' => 'Selamat Ulang Tahun',
                'side_texts' => [['tier_level' => 2, 'text' => 'Nadia 17']],
                'character_topper' => [
                    'enabled' => false,
                    'description' => '',
                    'parts' => [],
                ],
                'allergen_notes' => ['dairy', 'gluten'],
                'budget_limit' => 450000,
            ],
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Pink 3 Tingkat')
            ->assertJsonPath('spec.tiers.0.diameter_cm', 18.5)
            ->assertJsonPath('spec.tiers.0.height_cm', 11.5)
            ->assertJsonPath('spec.tiers.0.icing_color', '#FFC0CB')
            ->assertJsonPath('spec.tiers.1.icing_color', '#FFC0CB')
            ->assertJsonPath('spec.tiers.2.icing_color', '#FFC0CB')
            ->assertJsonPath('spec.tiers.0.flavor', 'chocolate')
            ->assertJsonPath('spec.tiers.1.flavor', 'red velvet')
            ->assertJsonPath('spec.tiers.2.flavor', 'matcha')
            ->assertJsonPath('spec.toppings.0.type', 'macaron')
            ->assertJsonPath('spec.toppings.0.count', 2)
            ->assertJsonPath('spec.topper_text', 'Selamat Ulang Tahun')
            ->assertJsonPath('spec.side_texts.0.tier_level', 2)
            ->assertJsonPath('spec.side_texts.0.text', 'Nadia 17')
            ->assertJsonPath('spec.allergen_notes', ['dairy', 'gluten']);

        Http::assertSent(fn ($request) => str_contains(
            data_get($request->data(), 'contents.0.parts.0.text', ''),
            '"title":"Kue Cokelat 3 Tingkat"'
        ) && in_array(
            'tier_3_icing_color',
            data_get($request->data(), 'generationConfig.responseSchema.properties.changed_fields.items.enum', []),
            true
        ));
    }

    public function test_custom_cake_refinement_can_add_a_tier_side_inscription_without_changing_the_top_inscription(): void
    {
        $this->createTenant('side-inscription-refinement-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'title' => 'Kue Cokelat',
                                'tiers' => [['icing_color' => '#7B3F00', 'flavor' => 'chocolate']],
                                'toppings' => [],
                                'topper_text' => 'Selamat Ulang Tahun',
                                'side_texts' => [['tier_level' => 1, 'text' => 'Nadia 17']],
                                'character_topper' => [
                                    'enabled' => false,
                                    'description' => '',
                                    'parts' => [],
                                ],
                                'allergen_notes' => ['dairy', 'gluten'],
                                'changed_fields' => ['tier_1_side_text'],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/side-inscription-refinement-store/custom-cakes/generate', [
            'prompt' => 'Tambahkan tulisan Nadia 17 di sisi tingkat pertama.',
            'current_spec' => [
                'version' => '1.0',
                'title' => 'Kue Cokelat',
                'tiers' => [
                    ['level' => 1, 'diameter_cm' => 20, 'height_cm' => 10, 'icing_color' => '#7B3F00', 'flavor' => 'chocolate'],
                ],
                'toppings' => [],
                'topper_text' => 'Selamat Ulang Tahun',
                'side_texts' => [],
                'character_topper' => [
                    'enabled' => false,
                    'description' => '',
                    'parts' => [],
                ],
                'allergen_notes' => ['dairy', 'gluten'],
                'budget_limit' => 350000,
            ],
        ])
            ->assertOk()
            ->assertJsonPath('spec.topper_text', 'Selamat Ulang Tahun')
            ->assertJsonPath('spec.side_texts.0.tier_level', 1)
            ->assertJsonPath('spec.side_texts.0.text', 'Nadia 17');
    }

    public function test_custom_cake_generation_uses_fallback_model_when_primary_is_unavailable(): void
    {
        $this->createTenant('fallback-prompt-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'error' => ['status' => 'UNAVAILABLE', 'message' => 'The model is temporarily overloaded.'],
            ], 503),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'title' => 'Kue Stroberi',
                                'tiers' => [['icing_color' => '#F8C8DC', 'flavor' => 'strawberry']],
                                'toppings' => [['type' => 'strawberry', 'count' => 4]],
                                'topper_text' => 'Selamat Ulang Tahun',
                                'side_texts' => [],
                                'allergen_notes' => ['dairy'],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/fallback-prompt-store/custom-cakes/generate', [
            'prompt' => 'Kue stroberi satu tingkat dengan warna merah muda.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Stroberi')
            ->assertJsonPath('spec.toppings.0.count', 4);

        Http::assertSentCount(2);
    }

    public function test_custom_cake_generation_uses_flash_lite_when_helium_returns_invalid_json(): void
    {
        $this->createTenant('invalid-json-gemini-fallback-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
            'services.openrouter.api_key' => 'test-openrouter-key',
            'services.openrouter.fallback_enabled' => false,
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => 'invalid json']]],
                ]],
            ], 200),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode([
                        'title' => 'Kue Cokelat',
                        'tiers' => [['icing_color' => '#6B3E26', 'flavor' => 'chocolate']],
                        'toppings' => [],
                        'topper_text' => '',
                        'side_texts' => [],
                        'allergen_notes' => [],
                    ], JSON_THROW_ON_ERROR)]]],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/invalid-json-gemini-fallback-store/custom-cakes/generate', [
            'prompt' => 'Kue cokelat satu tingkat warna cokelat.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Cokelat');

        Http::assertSentCount(2);
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'openrouter.ai'));
    }

    public function test_custom_cake_generation_uses_openrouter_after_gemini_models_fail_and_normalizes_named_colors(): void
    {
        $this->createTenant('openrouter-fallback-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
            'services.openrouter.api_key' => 'test-openrouter-key',
            'services.openrouter.model' => 'nvidia/nemotron-3.5-super-vl:free',
            'services.openrouter.fallback_enabled' => true,
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'error' => ['status' => 'UNAVAILABLE', 'message' => 'The model is temporarily overloaded.'],
            ], 503),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'error' => ['status' => 'UNAVAILABLE', 'message' => 'The model is temporarily overloaded.'],
            ], 503),
            'openrouter.ai/api/v1/chat/completions' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'title' => 'Kue Merah Muda',
                            'tiers' => [['icing_color' => 'pink', 'flavor' => 'strawberry']],
                            'toppings' => [],
                            'topper_text' => 'Selamat Ulang Tahun',
                            'side_texts' => [],
                            'allergen_notes' => [],
                        ], JSON_THROW_ON_ERROR),
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/openrouter-fallback-store/custom-cakes/generate', [
            'prompt' => 'Kue stroberi satu tingkat dengan warna merah muda.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Merah Muda')
            ->assertJsonPath('spec.tiers.0.icing_color', '#FFC0CB');

        Http::assertSentCount(3);
        Http::assertSent(fn ($request) => str_contains($request->url(), 'openrouter.ai/api/v1/chat/completions')
            && data_get($request->data(), 'model') === 'nvidia/nemotron-3.5-super-vl:free'
            && data_get($request->data(), 'max_tokens') === 4096
            && data_get($request->data(), 'reasoning.effort') === 'low'
            && data_get($request->data(), 'response_format.json_schema.strict') === true);
    }

    public function test_custom_cake_generation_uses_openrouter_when_gemini_returns_invalid_json(): void
    {
        $this->createTenant('invalid-json-fallback-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
            'services.openrouter.api_key' => 'test-openrouter-key',
            'services.openrouter.fallback_enabled' => true,
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => 'not valid json']]],
                ]],
            ], 200),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => 'not valid json']]],
                ]],
            ], 200),
            'openrouter.ai/api/v1/chat/completions' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'title' => 'Kue Cokelat',
                            'tiers' => [['icing_color' => '#6B3E26', 'flavor' => 'chocolate']],
                            'toppings' => [],
                            'topper_text' => '',
                            'side_texts' => [],
                            'character_topper' => [
                                'enabled' => false,
                                'description' => '',
                                'parts' => [],
                            ],
                            'allergen_notes' => [],
                        ], JSON_THROW_ON_ERROR),
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/invalid-json-fallback-store/custom-cakes/generate', [
            'prompt' => 'Kue cokelat satu tingkat warna cokelat.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Cokelat');

        Http::assertSentCount(3);
    }

    public function test_custom_cake_generation_uses_openrouter_when_gemini_output_fails_validation(): void
    {
        $this->createTenant('invalid-spec-fallback-store');
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
            'services.openrouter.api_key' => 'test-openrouter-key',
            'services.openrouter.fallback_enabled' => true,
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode([
                        'title' => 'Kue Cokelat',
                        'toppings' => [],
                        'topper_text' => '',
                        'allergen_notes' => [],
                    ], JSON_THROW_ON_ERROR)]]],
                ]],
            ], 200),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => json_encode([
                        'title' => 'Kue Cokelat',
                        'toppings' => [],
                        'topper_text' => '',
                        'allergen_notes' => [],
                    ], JSON_THROW_ON_ERROR)]]],
                ]],
            ], 200),
            'openrouter.ai/api/v1/chat/completions' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => json_encode([
                            'title' => 'Kue Cokelat',
                            'tiers' => [['icing_color' => '#6B3E26', 'flavor' => 'chocolate']],
                            'toppings' => [],
                            'topper_text' => '',
                            'side_texts' => [],
                            'character_topper' => [
                                'enabled' => false,
                                'description' => '',
                                'parts' => [],
                            ],
                            'allergen_notes' => [],
                        ], JSON_THROW_ON_ERROR),
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/invalid-spec-fallback-store/custom-cakes/generate', [
            'prompt' => 'Kue cokelat satu tingkat warna cokelat.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Cokelat');

        Http::assertSentCount(3);
    }

    public function test_custom_cake_generation_reads_openrouter_text_content_parts(): void
    {
        $this->createTenant('openrouter-content-store');
        config([
            'services.gemini.api_key' => null,
            'services.openrouter.api_key' => 'test-openrouter-key',
            'services.openrouter.fallback_enabled' => true,
        ]);
        Http::fake([
            'openrouter.ai/api/v1/chat/completions' => Http::response([
                'choices' => [[
                    'message' => [
                        'content' => [[
                            'type' => 'text',
                            'text' => json_encode([
                                'title' => 'Kue Matcha',
                                'tiers' => [['icing_color' => '#A3B18A', 'flavor' => 'matcha']],
                                'toppings' => [],
                                'topper_text' => '',
                                'side_texts' => [],
                                'character_topper' => [
                                    'enabled' => false,
                                    'description' => '',
                                    'parts' => [],
                                ],
                                'allergen_notes' => [],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/openrouter-content-store/custom-cakes/generate', [
            'prompt' => 'Kue matcha satu tingkat dengan warna hijau sage.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.title', 'Kue Matcha')
            ->assertJsonPath('spec.character_topper.enabled', false);

        Http::assertSentCount(1);
    }

    public function test_custom_cake_generation_defaults_to_no_figurine_when_prompt_omits_one(): void
    {
        $this->createTenant('plain-cake-prompt-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'title' => 'Kue Cokelat',
                                'tiers' => [['icing_color' => '#6B3E26', 'flavor' => 'chocolate']],
                                'toppings' => [],
                                'topper_text' => '',
                                'side_texts' => [],
                                'allergen_notes' => [],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/plain-cake-prompt-store/custom-cakes/generate', [
            'prompt' => 'Kue cokelat satu tingkat tanpa karakter.',
        ])
            ->assertOk()
            ->assertJsonPath('spec.character_topper.enabled', false)
            ->assertJsonPath('spec.character_topper.description', '')
            ->assertJsonPath('spec.character_topper.parts', []);
    }

    public function test_custom_cake_generation_reports_missing_gemini_configuration(): void
    {
        $this->createTenant('unconfigured-prompt-store');
        config([
            'services.gemini.api_key' => null,
            'services.openrouter.api_key' => null,
        ]);
        Http::fake();

        $this->postJson('/api/tenants/unconfigured-prompt-store/custom-cakes/generate', [
            'prompt' => 'Kue ulang tahun warna biru.',
        ])
            ->assertServiceUnavailable()
            ->assertJsonPath('message', 'Generator AI belum dikonfigurasi. Tambahkan GEMINI_API_KEY atau aktifkan OpenRouter fallback pada backend.');

        Http::assertNothingSent();
    }

    public function test_custom_cake_generation_rejects_an_invalid_gemini_specification(): void
    {
        $this->createTenant('invalid-prompt-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [[
                    'content' => ['parts' => [['text' => '{"title":"Bad cake","tiers":[],"toppings":[],"topper_text":"","allergen_notes":[]}']]],
                ]],
            ], 200),
        ]);

        $this->postJson('/api/tenants/invalid-prompt-store/custom-cakes/generate', [
            'prompt' => 'Kue ulang tahun warna biru.',
        ])->assertStatus(502);
    }

    public function test_custom_cake_generation_explains_when_the_gemini_model_is_unavailable(): void
    {
        $this->createTenant('unavailable-model-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response(['error' => ['message' => 'Model not found.']], 404),
        ]);

        $this->postJson('/api/tenants/unavailable-model-store/custom-cakes/generate', [
            'prompt' => 'Kue ulang tahun warna biru.',
        ])
            ->assertStatus(502)
            ->assertJsonPath('message', 'Model Gemini tidak ditemukan. Periksa GEMINI_MODEL dan GEMINI_FALLBACK_MODEL pada konfigurasi backend.');
    }

    public function test_custom_cake_generation_explains_when_gemini_is_temporarily_unavailable(): void
    {
        $this->createTenant('temporarily-unavailable-store');
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'error' => [
                    'status' => 'UNAVAILABLE',
                    'message' => 'The model is temporarily overloaded.',
                ],
            ], 503),
        ]);

        $this->postJson('/api/tenants/temporarily-unavailable-store/custom-cakes/generate', [
            'prompt' => 'Kue ulang tahun warna biru.',
        ])
            ->assertStatus(502)
            ->assertJsonPath('message', 'Gemini sedang tidak tersedia saat ini. Tunggu sebentar lalu coba lagi.');
    }

    public function test_owner_settings_are_applied_immediately_without_creating_an_approval(): void
    {
        $tenant = $this->createTenant('approval-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Store Owner',
            'email' => 'owner@approval-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);

        $this->actingAs($owner, 'sanctum')
            ->patchJson('/api/tenants/approval-store/owner/config', [
                'feature_flags' => ['whatsapp_webhook' => true],
                'landing_page' => ['brand_name' => 'Updated Bakery'],
                'pos_theme' => ['header_color' => '#292524', 'accent_color' => '#f59e0b'],
                'dashboard_theme' => [
                    'header_color' => '#fef3c7',
                    'sidebar_color' => '#fff7ed',
                    'accent_color' => '#c2410c',
                    'brand_name' => 'Roti Bahagia',
                    'sidebar_subtitle' => 'Panel toko',
                    'header_label' => 'Dashboard Toko',
                    'overview_title' => 'Ringkasan Harian',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('config.feature_flags.whatsapp_webhook', true)
            ->assertJsonPath('config.dashboard_theme.sidebar_color', '#fff7ed')
            ->assertJsonPath('config.dashboard_theme.brand_name', 'Roti Bahagia')
            ->assertJsonPath('config.dashboard_theme.overview_title', 'Ringkasan Harian');

        $this->assertTrue($tenant->fresh()->tenant_configs['feature_flags']['whatsapp_webhook']);
        $this->assertSame('Updated Bakery', $tenant->fresh()->brand_name);
        $this->assertSame('#fef3c7', $tenant->fresh()->tenant_configs['dashboard_theme']['header_color']);
        $this->assertSame('#fff7ed', $tenant->fresh()->tenant_configs['dashboard_theme']['sidebar_color']);
        $this->assertSame('Roti Bahagia', $tenant->fresh()->tenant_configs['dashboard_theme']['brand_name']);
        $this->assertSame('Ringkasan Harian', $tenant->fresh()->tenant_configs['dashboard_theme']['overview_title']);
        $this->assertDatabaseCount('approval_queue', 0);
    }

    public function test_owner_can_update_dashboard_colors_when_dashboard_brand_name_is_null(): void
    {
        $tenant = $this->createTenant('nullable-dashboard-brand-store');
        $tenant->update([
            'tenant_configs' => array_replace_recursive($tenant->tenant_configs, [
                'dashboard_theme' => ['brand_name' => null],
            ]),
        ]);
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Dashboard Owner',
            'email' => 'owner@nullable-dashboard-brand-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);

        $this->getJson('/api/tenants/nullable-dashboard-brand-store/config')
            ->assertOk()
            ->assertJsonPath('config.dashboard_theme.brand_name', '');

        $this->actingAs($owner, 'sanctum')
            ->patchJson('/api/tenants/nullable-dashboard-brand-store/owner/config', [
                'dashboard_theme' => [
                    'header_color' => '#fef3c7',
                    'sidebar_color' => '#fff7ed',
                    'accent_color' => '#c2410c',
                    'brand_name' => null,
                    'sidebar_subtitle' => 'Workspace toko',
                    'header_label' => 'Dashboard Toko',
                    'overview_title' => 'Ringkasan toko',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('config.dashboard_theme.header_color', '#fef3c7')
            ->assertJsonPath('config.dashboard_theme.brand_name', '');

        $this->assertSame('#fef3c7', $tenant->fresh()->tenant_configs['dashboard_theme']['header_color']);
        $this->assertSame('', $tenant->fresh()->tenant_configs['dashboard_theme']['brand_name']);
    }

    public function test_order_and_critical_action_queues_are_separate(): void
    {
        $tenant = $this->createTenant('queue-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Queue Owner',
            'email' => 'owner@queue-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        foreach ([
            ['11111111-1111-4111-8111-111111111111', 'lock_custom_order'],
            ['22222222-2222-4222-8222-222222222222', 'adjust_stock'],
            ['33333333-3333-4333-8333-333333333333', 'UPDATE_TENANT_CONFIG'],
        ] as [$id, $actionType]) {
            ApprovalQueue::create([
                'id' => $id,
                'tenant_id' => $tenant->id,
                'requested_by' => $owner->id,
                'action_type' => $actionType,
                'summary_title' => $actionType,
                'payload_json' => [],
                'trace_json' => [],
                'tool_args_json' => [],
                'status' => 'PENDING_APPROVAL',
            ]);
        }

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/tenants/queue-store/owner/approvals')
            ->assertOk()
            ->assertJsonCount(1, 'approvals')
            ->assertJsonPath('approvals.0.action_type', 'lock_custom_order');

        $this->actingAs($owner, 'sanctum')
            ->getJson('/api/tenants/queue-store/owner/critical-approvals')
            ->assertOk()
            ->assertJsonCount(1, 'approvals')
            ->assertJsonPath('approvals.0.action_type', 'adjust_stock');
    }

    public function test_stock_adjustment_is_applied_only_after_owner_approval(): void
    {
        $tenant = $this->createTenant('stock-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Stock Owner',
            'email' => 'owner@stock-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        $ingredient = Ingredient::create([
            'tenant_id' => $tenant->id,
            'name' => 'Flour',
            'unit' => 'kg',
            'current_stock' => 10,
            'min_stock_threshold' => 2,
            'cost_per_unit' => 1000,
            'shelf_life_days' => 30,
        ]);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/stock-store/owner/critical-actions', [
                'action_type' => 'adjust_stock',
                'payload' => [
                    'ingredient_id' => $ingredient->id,
                    'stock_delta' => 5,
                ],
            ])
            ->assertCreated()
            ->assertJsonPath('approval.status', 'PENDING_APPROVAL');
        $this->assertEquals(10, (float) $ingredient->fresh()->current_stock);

        $approval = ApprovalQueue::where('tenant_id', $tenant->id)->firstOrFail();
        $this->actingAs($owner, 'sanctum')
            ->postJson("/api/tenants/stock-store/owner/approvals/{$approval->id}/decision", [
                'decision' => 'APPROVED',
            ])
            ->assertOk();

        $this->assertEquals(15, (float) $ingredient->fresh()->current_stock);
    }

    public function test_store_registration_applies_selected_modules_and_optional_kasir_role(): void
    {
        $this->postJson('/api/register-store', [
            'brand_name' => 'Bake House',
            'slug' => 'bake-house',
            'profile' => 'Toko roti dengan produksi harian.',
            'owner_name' => 'Owner Bake',
            'owner_email' => 'owner@bake-house.test',
            'owner_password' => 'password123',
            'selected_modules' => ['pos_cashier', 'landing_page', 'kasir_role'],
            'kasir_name' => 'Kasir Bake',
            'kasir_email' => 'kasir@bake-house.test',
            'kasir_password' => 'password123',
        ])
            ->assertCreated()
            ->assertJsonPath('tenant.slug', 'bake-house')
            ->assertJsonPath('recommendation.draft_config.feature_flags.pos_cashier', true)
            ->assertJsonPath('recommendation.draft_config.feature_flags.stock_forecast', false);

        $tenant = Tenant::where('slug', 'bake-house')->firstOrFail();
        $this->assertDatabaseHas('users', [
            'tenant_id' => $tenant->id,
            'email' => 'owner@bake-house.test',
            'role' => 'owner',
        ]);
        $this->assertDatabaseHas('users', [
            'tenant_id' => $tenant->id,
            'email' => 'kasir@bake-house.test',
            'role' => 'kasir',
        ]);
    }

    public function test_email_owner_registration_creates_a_password_login_account(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Email Owner',
            'email' => 'email-owner@example.test',
            'password' => 'secure-password',
            'password_confirmation' => 'secure-password',
        ])
            ->assertCreated()
            ->assertJsonPath('user.role', 'owner')
            ->assertJsonPath('tenant.brand_name', 'Toko Saya');

        $this->assertDatabaseHas('users', [
            'email' => 'email-owner@example.test',
            'role' => 'owner',
            'provider' => 'email',
        ]);
        $this->assertDatabaseHas('tenants', [
            'brand_name' => 'Toko Saya',
            'onboarding_completed' => false,
            'is_setup_completed' => false,
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'email-owner@example.test',
            'password' => 'secure-password',
        ])
            ->assertOk()
            ->assertJsonPath('user.role', 'owner');
    }

    public function test_email_owner_registration_requires_matching_password_confirmation(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Email Owner',
            'email' => 'confirmation-owner@example.test',
            'password' => 'secure-password',
            'password_confirmation' => 'different-password',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');

        $this->assertDatabaseMissing('users', [
            'email' => 'confirmation-owner@example.test',
        ]);
    }

    public function test_platform_login_accepts_cashier_credentials_and_returns_tenant_slug(): void
    {
        $tenant = $this->createTenant('platform-login-store');
        $cashier = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Kasir',
            'email' => 'cashier@platform-login.test',
            'role' => 'kasir',
            'password' => 'cashier-password',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'cashier@platform-login.test',
            'password' => 'cashier-password',
        ])
            ->assertOk()
            ->assertJsonPath('user.role', 'kasir')
            ->assertJsonPath('user.tenant_slug', 'platform-login-store')
            ->assertJsonStructure(['token']);
    }

    public function test_platform_login_rejects_invalid_password_without_disclosing_account_state(): void
    {
        $tenant = $this->createTenant('invalid-platform-login-store');
        User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Kasir',
            'email' => 'cashier@invalid-platform-login.test',
            'role' => 'kasir',
            'password' => 'cashier-password',
        ]);

        $this->postJson('/api/auth/login', [
            'email' => 'cashier@invalid-platform-login.test',
            'password' => 'wrong-password',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('email')
            ->assertJsonPath('errors.email.0', 'Email atau password tidak sesuai.');
    }

    public function test_complete_setup_saves_landing_page_modules_and_creates_kasir(): void
    {
        $tenant = $this->createTenant('setup-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Setup Owner',
            'email' => 'owner@setup-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/setup-store/complete-setup', [
                'landing_page' => [
                    'brand_name' => 'Setup Bakery',
                    'tagline' => 'Fresh from the oven',
                    'logo_url' => 'https://example.test/logo.png',
                    'primary_color' => '#d97706',
                    'hero_title' => 'Welcome to Setup Bakery',
                    'hero_subtitle' => 'Baked fresh every day.',
                    'cta_text' => 'Explore menu',
                    'phone_number' => '+62 812-3456-7890',
                    'address' => 'Jl. Melati No. 8, Bandung',
                    'opening_hours' => 'Senin-Sabtu, 07.00-17.00',
                    'show_catalog' => true,
                ],
                'feature_flags' => [
                    'pos_cashier' => true,
                    'stock_forecast' => false,
                    'custom_orders' => true,
                    'cake_3d_viewer' => true,
                    'whatsapp_webhook' => false,
                ],
                'setup_context' => [
                    'initial_request' => 'Toko roti rumahan dengan kue custom.',
                    'answers' => [
                        'products' => 'Roti manis dan kue ulang tahun',
                        'service' => 'Pesan lewat WhatsApp',
                    ],
                ],
                'cashier' => [
                    'email' => 'cashier@setup-store.test',
                    'password' => 'cashier-password',
                ],
            ])
            ->assertOk()
            ->assertJsonPath('tenant.is_setup_completed', true)
            ->assertJsonPath('config.landing_page.brand_name', 'Setup Bakery')
            ->assertJsonPath('config.landing_page.phone_number', '+62 812-3456-7890')
            ->assertJsonPath('config.landing_page.address', 'Jl. Melati No. 8, Bandung')
            ->assertJsonPath('config.landing_page.opening_hours', 'Senin-Sabtu, 07.00-17.00')
            ->assertJsonPath('config.feature_flags.pos_cashier', true)
            ->assertJsonPath('config.setup_context.answers.products', 'Roti manis dan kue ulang tahun');

        $this->assertDatabaseHas('tenants', [
            'id' => $tenant->id,
            'brand_name' => 'Setup Bakery',
            'is_setup_completed' => true,
        ]);
        $this->assertDatabaseHas('users', [
            'tenant_id' => $tenant->id,
            'email' => 'cashier@setup-store.test',
            'role' => 'kasir',
        ]);
    }

    public function test_setup_assistant_prefers_the_configured_gemini_flash_lite_model(): void
    {
        $tenant = $this->createTenant('setup-assistant-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Setup Assistant Owner',
            'email' => 'owner@setup-assistant.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        config([
            'services.gemini.api_key' => 'test-gemini-key',
            'services.gemini.model' => 'gemini-helium',
            'services.gemini.fallback_model' => 'gemini-3.5-flash-lite',
            'services.openrouter.api_key' => 'test-openrouter-key',
        ]);
        Http::fake([
            'generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [],
                    ],
                ]],
            ], 200),
            'generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent' => Http::response([
                'candidates' => [[
                    'content' => [
                        'parts' => [[
                            'text' => json_encode([
                                'reply' => 'Siap, saya perbarui nama toko dan rekomendasi fitur kasir serta prediksi stok.',
                                'changes' => [
                                    'brand_name' => 'Toko Roti Pagi',
                                    'phone_number' => '+62 812 3456 7890',
                                    'feature_flags' => [
                                        'pos_cashier' => true,
                                        'stock_forecast' => true,
                                    ],
                                ],
                                'question' => [
                                    'topic' => 'service',
                                    'prompt' => 'Pelanggan Nuwun biasanya memesan lewat mana?',
                                    'input_type' => 'choice',
                                    'choices' => ['WhatsApp', 'Datang langsung', 'Keduanya'],
                                ],
                            ], JSON_THROW_ON_ERROR),
                        ]],
                    ],
                ]],
            ], 200),
        ]);

        $response = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/setup-assistant-store/setup-assistant', [
                'message' => 'Nama toko Roti Pagi, jual sourdough dan pastry. Butuh kasir dan rekomendasi produksi. Nomor kami 0812 3456 7890.',
                'messages' => [],
                'draft' => [
                    'brand_name' => 'Toko Saya',
                    'tagline' => 'Fresh every morning',
                    'phone_number' => '',
                    'address' => '',
                    'opening_hours' => '',
                    'logo_url' => '',
                    'primary_color' => '#F59E0B',
                    'hero_title' => 'Selamat datang di Toko Saya',
                    'hero_subtitle' => 'Toko roti.',
                    'cta_text' => 'Lihat katalog',
                    'show_catalog' => true,
                    'feature_flags' => [
                        'pos_cashier' => false,
                        'stock_forecast' => false,
                        'custom_orders' => false,
                        'cake_3d_viewer' => false,
                        'whatsapp_webhook' => false,
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('reply', 'Siap, saya perbarui nama toko dan rekomendasi fitur kasir serta prediksi stok.')
            ->assertJsonPath('draft.brand_name', 'Toko Roti Pagi')
            ->assertJsonPath('draft.phone_number', '+62 812 3456 7890')
            ->assertJsonPath('draft.tagline', 'Fresh every morning')
            ->assertJsonPath('draft.address', '')
            ->assertJsonPath('draft.opening_hours', '')
            ->assertJsonPath('draft.feature_flags.pos_cashier', true)
            ->assertJsonPath('draft.feature_flags.stock_forecast', true)
            ->assertJsonPath('question.topic', 'service')
            ->assertJsonPath('question.input_type', 'choice')
            ->assertJsonPath('is_complete', false)
            ->assertJsonPath('intake_state.asked_topics.0', 'service');

        $this->assertStringNotContainsString('"brand_name"', $response->json('reply'));

        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => str_contains($request->url(), '/models/gemini-3.5-flash-lite:generateContent')
            && data_get($request->data(), 'generationConfig.thinkingConfig.thinkingLevel') === 'LOW');
        Http::assertNotSent(fn ($request) => str_contains($request->url(), '/models/gemini-helium:generateContent'));
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'openrouter.ai'));
    }

    public function test_setup_assistant_adapts_follow_up_to_each_answer_and_returns_a_summary(): void
    {
        $tenant = $this->createTenant('guided-setup-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Guided Setup Owner',
            'email' => 'owner@guided-setup.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        config(['services.gemini.api_key' => 'test-gemini-key']);
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::sequence()
                ->push([
                    'candidates' => [[
                        'content' => [
                            'parts' => [[
                                'text' => json_encode([
                                    'reply' => 'Saya mulai menyiapkan profil toko Test1.',
                                    'changes' => ['brand_name' => 'Test1'],
                                    'question' => [
                                        'topic' => 'products',
                                        'prompt' => 'Menu andalan apa yang paling ingin kamu jual?',
                                        'input_type' => 'text',
                                        'choices' => [],
                                    ],
                                ], JSON_THROW_ON_ERROR),
                            ]],
                        ],
                    ]],
                ], 200)
                ->push([
                    'candidates' => [[
                        'content' => [
                            'parts' => [[
                                'text' => json_encode([
                                    'reply' => 'Ooh, roti manis cocok untuk Nuwun. Aku jadi kebayang konsep tokonya.',
                                    'changes' => ['hero_subtitle' => 'Roti manis dan kue custom untuk momen istimewa.'],
                                    'question' => [
                                        'topic' => 'service',
                                        'prompt' => 'Pelanggan biasanya pesan lewat mana?',
                                        'input_type' => 'choice',
                                        'choices' => ['WhatsApp', 'Datang langsung', 'Keduanya'],
                                    ],
                                ], JSON_THROW_ON_ERROR),
                            ]],
                        ],
                    ]],
                ], 200)
                ->push([
                    'candidates' => [[
                        'content' => [
                            'parts' => [[
                                'text' => json_encode([
                                    'reply' => 'Sip, aku siapkan Nuwun untuk roti manis dan pesanan lewat WhatsApp. Profilnya sudah siap kamu tinjau.',
                                    'changes' => ['feature_flags' => ['whatsapp_webhook' => true]],
                                    'question' => null,
                                ], JSON_THROW_ON_ERROR),
                            ]],
                        ],
                    ]],
                ], 200),
        ]);

        $initialResponse = $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/guided-setup-store/setup-assistant', [
                'message' => 'Buatkan sistem untuk toko roti saya, namanya Test1.',
                'intake_state' => [
                    'asked_topics' => [],
                    'current_question' => null,
                ],
                'draft' => [
                    'brand_name' => 'Toko Saya',
                    'tagline' => 'Fresh every morning',
                    'phone_number' => '',
                    'address' => '',
                    'opening_hours' => '',
                    'logo_url' => '',
                    'primary_color' => '#F59E0B',
                    'hero_title' => 'Selamat datang di Toko Saya',
                    'hero_subtitle' => 'Toko roti.',
                    'cta_text' => 'Lihat katalog',
                    'show_catalog' => true,
                    'feature_flags' => [
                        'pos_cashier' => false,
                        'stock_forecast' => false,
                        'custom_orders' => false,
                        'cake_3d_viewer' => false,
                        'whatsapp_webhook' => false,
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonPath('draft.brand_name', 'Test1')
            ->assertJsonPath('reply', 'Saya mulai menyiapkan profil toko Test1.')
            ->assertJsonPath('question.topic', 'products')
            ->assertJsonPath('intake_state.asked_topics.0', 'products');

        Http::assertSent(fn ($request) => str_contains(
            data_get($request->data(), 'contents.0.parts.0.text', ''),
            'Buatkan sistem untuk toko roti saya, namanya Test1.'
        ));

        $followupPayload = [
            'message' => 'Buatkan sistem untuk toko roti saya, namanya Test1.',
            'messages' => [],
            'intake_state' => $initialResponse->json('intake_state'),
            'intake_answers' => ['products' => 'Roti manis'],
            'latest_answer' => ['topic' => 'products', 'value' => 'Roti manis'],
            'draft' => $initialResponse->json('draft'),
        ];
        $followupResponse = $this->postJson('/api/tenants/guided-setup-store/setup-assistant', $followupPayload)
            ->assertOk()
            ->assertJsonPath('question.topic', 'service')
            ->assertJsonPath('reply', 'Ooh, roti manis cocok untuk Nuwun. Aku jadi kebayang konsep tokonya.')
            ->assertJsonPath('draft.hero_subtitle', 'Roti manis dan kue custom untuk momen istimewa.')
            ->assertJsonPath('intake_state.asked_topics.1', 'service');

        Http::assertSent(fn ($request) => str_contains(
            data_get($request->data(), 'contents.0.parts.0.text', ''),
            '"jawaban_terbaru":{"topic":"products","value":"Roti manis"}'
        ));

        $this->postJson('/api/tenants/guided-setup-store/setup-assistant', [
            'message' => 'Buatkan sistem untuk toko roti saya, namanya Test1.',
            'intake_state' => $followupResponse->json('intake_state'),
            'intake_answers' => [
                'products' => 'Roti manis',
                'service' => 'WhatsApp',
            ],
            'latest_answer' => ['topic' => 'service', 'value' => 'WhatsApp'],
            'draft' => $followupResponse->json('draft'),
        ])
            ->assertOk()
            ->assertJsonPath('reply', 'Sip, aku siapkan Nuwun untuk roti manis dan pesanan lewat WhatsApp. Profilnya sudah siap kamu tinjau.')
            ->assertJsonPath('question', null)
            ->assertJsonPath('is_complete', true)
            ->assertJsonPath('draft.feature_flags.whatsapp_webhook', true);
    }

    public function test_setup_assistant_requires_the_owner_and_reports_missing_ai_configuration(): void
    {
        $tenant = $this->createTenant('unconfigured-setup-assistant-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'No AI Owner',
            'email' => 'owner@unconfigured-setup-assistant.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        config([
            'services.gemini.api_key' => null,
            'services.openrouter.api_key' => null,
        ]);
        $payload = [
            'message' => 'Saya ingin membuka toko roti rumahan.',
            'messages' => [],
            'draft' => [
                'brand_name' => 'Toko Saya',
                'tagline' => 'Fresh every morning',
                'phone_number' => '',
                'address' => '',
                'opening_hours' => '',
                'logo_url' => '',
                'primary_color' => '#F59E0B',
                'hero_title' => 'Selamat datang',
                'hero_subtitle' => 'Toko roti.',
                'cta_text' => 'Lihat katalog',
                'show_catalog' => true,
                'feature_flags' => [
                    'pos_cashier' => false,
                    'stock_forecast' => false,
                    'custom_orders' => false,
                    'cake_3d_viewer' => false,
                    'whatsapp_webhook' => false,
                ],
            ],
        ];

        $this->postJson('/api/tenants/unconfigured-setup-assistant-store/setup-assistant', $payload)
            ->assertUnauthorized();

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/unconfigured-setup-assistant-store/setup-assistant', $payload)
            ->assertServiceUnavailable()
            ->assertJsonPath('message', 'Asisten setup AI belum dikonfigurasi. Tambahkan GEMINI_API_KEY atau aktifkan OpenRouter fallback pada backend.');
    }

    public function test_owner_can_upload_a_store_logo(): void
    {
        $tenant = $this->createTenant('logo-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Logo Owner',
            'email' => 'owner@logo-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        Storage::fake('public');

        $response = $this->actingAs($owner, 'sanctum')
            ->post('/api/tenants/logo-store/owner/logo', [
                'logo' => UploadedFile::fake()->image('store-logo.png'),
            ])
            ->assertOk()
            ->assertJsonStructure(['logo_url']);

        $this->assertStringContainsString(
            "/storage/tenant-logos/{$tenant->id}/",
            $response->json('logo_url'),
        );
        $this->assertCount(1, Storage::disk('public')->allFiles("tenant-logos/{$tenant->id}"));
    }

    public function test_store_logo_upload_rejects_non_image_files(): void
    {
        $tenant = $this->createTenant('invalid-logo-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Logo Owner',
            'email' => 'owner@invalid-logo-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        Storage::fake('public');

        $this->actingAs($owner, 'sanctum')
            ->post('/api/tenants/invalid-logo-store/owner/logo', [
                'logo' => UploadedFile::fake()->create('not-an-image.txt', 10, 'text/plain'),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('logo');

        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_owner_can_upload_a_product_image(): void
    {
        $tenant = $this->createTenant('product-image-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'Product Image Owner',
            'email' => 'owner@product-image-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);
        Storage::fake('public');

        $response = $this->actingAs($owner, 'sanctum')
            ->post('/api/tenants/product-image-store/owner/product-image', [
                'image' => UploadedFile::fake()->image('chocolate-cake.webp'),
            ])
            ->assertOk()
            ->assertJsonStructure(['image_url']);

        $this->assertStringContainsString(
            "/storage/tenant-product-images/{$tenant->id}/",
            $response->json('image_url'),
        );
        $this->assertCount(1, Storage::disk('public')->allFiles("tenant-product-images/{$tenant->id}"));
    }

    public function test_complete_setup_does_not_require_or_create_kasir_when_pos_is_disabled(): void
    {
        $tenant = $this->createTenant('no-pos-store');
        $owner = User::create([
            'tenant_id' => $tenant->id,
            'name' => 'No POS Owner',
            'email' => 'owner@no-pos-store.test',
            'role' => 'owner',
            'password' => 'password',
        ]);

        $this->actingAs($owner, 'sanctum')
            ->postJson('/api/tenants/no-pos-store/complete-setup', [
                'landing_page' => [
                    'brand_name' => 'No POS Bakery',
                    'tagline' => 'Baked fresh',
                    'primary_color' => '#d97706',
                    'hero_title' => 'Welcome',
                    'hero_subtitle' => 'Fresh bread.',
                    'cta_text' => 'Browse',
                    'show_catalog' => false,
                ],
                'feature_flags' => [
                    'pos_cashier' => false,
                    'stock_forecast' => false,
                    'custom_orders' => false,
                    'cake_3d_viewer' => false,
                    'whatsapp_webhook' => false,
                ],
            ])
            ->assertOk()
            ->assertJsonPath('tenant.is_setup_completed', true)
            ->assertJsonPath('config.feature_flags.pos_cashier', false);

        $this->assertDatabaseMissing('users', [
            'tenant_id' => $tenant->id,
            'role' => 'kasir',
        ]);
    }

    public function test_tenant_config_exposes_setup_completion_state(): void
    {
        $tenant = $this->createTenant('unfinished-store');

        $this->getJson('/api/tenants/unfinished-store/config')
            ->assertOk()
            ->assertJsonPath('tenant.is_setup_completed', false)
            ->assertJsonPath('config.pos_theme.header_color', '#292524')
            ->assertJsonPath('config.dashboard_theme.sidebar_color', '#ffffff')
            ->assertJsonPath('config.dashboard_theme.header_label', 'Dashboard Toko')
            ->assertJsonPath('config.dashboard_theme.overview_title', 'Ringkasan toko');

        $tenant->update(['is_setup_completed' => true]);
        $this->getJson('/api/tenants/unfinished-store/config')
            ->assertOk()
            ->assertJsonPath('tenant.is_setup_completed', true);
    }

    private function createTenant(string $slug): Tenant
    {
        return Tenant::create([
            'slug' => $slug,
            'brand_name' => ucfirst($slug),
            'profile' => 'Test bakery',
            'tenant_configs' => [
                'feature_flags' => [
                    'pos_cashier' => true,
                    'stock_forecast' => true,
                    'custom_orders' => true,
                    'cake_3d_viewer' => true,
                    'whatsapp_webhook' => false,
                ],
                'landing_page' => [
                    'brand_name' => ucfirst($slug),
                    'tagline' => 'Fresh daily',
                    'primary_color' => '#f59e0b',
                    'hero_title' => 'Fresh bread',
                    'hero_subtitle' => 'Test bakery description',
                    'cta_text' => 'Order',
                    'show_catalog' => true,
                ],
            ],
        ]);
    }
}
