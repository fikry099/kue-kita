<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ApprovalQueue;
use App\Models\CustomCakeDraft;
use App\Models\Ingredient;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use JsonException;

class TenantController extends Controller
{
    public function config(string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $config = $tenant->tenant_configs;
        $config['pos_theme'] = array_replace([
            'header_color' => '#292524',
            'accent_color' => '#f59e0b',
        ], $config['pos_theme'] ?? []);
        $config['dashboard_theme'] = array_replace([
            'header_color' => '#ffffff',
            'sidebar_color' => '#ffffff',
            'accent_color' => '#1c1917',
            'brand_name' => '',
            'sidebar_subtitle' => 'Workspace toko',
            'header_label' => 'Dashboard Toko',
            'overview_title' => 'Ringkasan toko',
        ], $config['dashboard_theme'] ?? []);
        if (! \is_string($config['dashboard_theme']['brand_name'])) {
            $config['dashboard_theme']['brand_name'] = '';
        }

        return response()->json([
            'tenant' => [
                'id' => $tenant->id,
                'slug' => $tenant->slug,
                'brand_name' => $tenant->brand_name,
                'profile' => $tenant->profile,
                'is_setup_completed' => $tenant->is_setup_completed,
            ],
            'config' => $config,
        ]);
    }

    public function completeSetup(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        abort_if($tenant->is_setup_completed, 409, 'Workspace ini sudah selesai disiapkan.');

        $posEnabled = filter_var($request->input('feature_flags.pos_cashier'), FILTER_VALIDATE_BOOLEAN);
        $validated = $request->validate([
            'landing_page.brand_name' => ['required', 'string', 'max:120'],
            'landing_page.tagline' => ['required', 'string', 'max:180'],
            'landing_page.logo_url' => ['nullable', 'url', 'max:2048'],
            'landing_page.primary_color' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'landing_page.hero_title' => ['required', 'string', 'max:180'],
            'landing_page.hero_subtitle' => ['required', 'string', 'max:500'],
            'landing_page.cta_text' => ['required', 'string', 'max:80'],
            'landing_page.phone_number' => ['nullable', 'string', 'max:40'],
            'landing_page.address' => ['nullable', 'string', 'max:300'],
            'landing_page.opening_hours' => ['nullable', 'string', 'max:180'],
            'landing_page.show_catalog' => ['required', 'boolean'],
            'feature_flags.pos_cashier' => ['required', 'boolean'],
            'feature_flags.stock_forecast' => ['required', 'boolean'],
            'feature_flags.custom_orders' => ['required', 'boolean'],
            'feature_flags.cake_3d_viewer' => ['required', 'boolean'],
            'feature_flags.whatsapp_webhook' => ['required', 'boolean'],
            'cashier.email' => [Rule::requiredIf($posEnabled), 'nullable', 'email', 'max:255', Rule::unique('users', 'email')],
            'cashier.password' => [Rule::requiredIf($posEnabled), 'nullable', 'string', 'min:8'],
        ]);

        $tenant = DB::transaction(function () use ($tenant, $validated, $posEnabled) {
            $lockedTenant = Tenant::whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            abort_if($lockedTenant->is_setup_completed, 409, 'Workspace ini sudah selesai disiapkan.');

            if ($posEnabled) {
                User::create([
                    'tenant_id' => $lockedTenant->id,
                    'name' => 'Kasir',
                    'email' => $validated['cashier']['email'],
                    'role' => 'kasir',
                    'password' => Hash::make($validated['cashier']['password']),
                ]);
            }

            $config = $lockedTenant->tenant_configs;
            $config['landing_page'] = array_replace($config['landing_page'] ?? [], $validated['landing_page']);
            $config['feature_flags'] = $validated['feature_flags'];
            $lockedTenant->update([
                'brand_name' => $validated['landing_page']['brand_name'],
                'tenant_configs' => $config,
                'is_setup_completed' => true,
            ]);

            return $lockedTenant->fresh();
        });

        return response()->json([
            'tenant' => [
                'id' => $tenant->id,
                'slug' => $tenant->slug,
                'brand_name' => $tenant->brand_name,
                'is_setup_completed' => $tenant->is_setup_completed,
            ],
            'config' => $tenant->tenant_configs,
        ]);
    }

    public function setupAssistant(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        abort_if($tenant->is_setup_completed, 409, 'Workspace ini sudah selesai disiapkan.');

        $validated = $request->validate([
            'message' => ['required', 'string', 'min:1', 'max:1000'],
            'messages' => ['present', 'array', 'max:12'],
            'messages.*.role' => ['required', Rule::in(['user', 'assistant'])],
            'messages.*.content' => ['required', 'string', 'max:1000'],
            'draft' => ['required', 'array'],
            'draft.brand_name' => ['required', 'string', 'max:120'],
            'draft.tagline' => ['required', 'string', 'max:180'],
            'draft.phone_number' => ['nullable', 'string', 'max:40'],
            'draft.address' => ['nullable', 'string', 'max:300'],
            'draft.opening_hours' => ['nullable', 'string', 'max:180'],
            'draft.logo_url' => ['nullable', 'string', 'max:2048'],
            'draft.primary_color' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'draft.hero_title' => ['required', 'string', 'max:180'],
            'draft.hero_subtitle' => ['required', 'string', 'max:500'],
            'draft.cta_text' => ['required', 'string', 'max:80'],
            'draft.show_catalog' => ['required', 'boolean'],
            'draft.feature_flags' => ['required', 'array'],
            'draft.feature_flags.pos_cashier' => ['required', 'boolean'],
            'draft.feature_flags.stock_forecast' => ['required', 'boolean'],
            'draft.feature_flags.custom_orders' => ['required', 'boolean'],
            'draft.feature_flags.cake_3d_viewer' => ['required', 'boolean'],
            'draft.feature_flags.whatsapp_webhook' => ['required', 'boolean'],
        ]);

        $geminiApiKey = config('services.gemini.api_key');
        $openRouterApiKey = config('services.openrouter.api_key');
        $hasGeminiKey = \is_string($geminiApiKey) && $geminiApiKey !== '';
        $hasOpenRouterKey = \is_string($openRouterApiKey) && $openRouterApiKey !== '';
        if (! $hasGeminiKey && ! $hasOpenRouterKey) {
            return response()->json(['message' => 'Asisten setup AI belum dikonfigurasi. Tambahkan GEMINI_API_KEY atau OPENROUTER_API_KEY pada backend.'], 503);
        }

        $currentDraft = $validated['draft'];
        $systemPrompt = <<<'PROMPT'
Anda adalah asisten setup toko roti. Jawab dalam bahasa Indonesia dengan singkat dan ramah.
Keluarkan tepat satu objek JSON: {"reply":"jawaban singkat","changes":{}}.
reply berisi jawaban atau satu pertanyaan klarifikasi, tanpa JSON atau daftar field.
changes hanya memuat field yang jelas diminta atau dikonfirmasi pemilik. Jangan mengulang field yang tidak berubah. Jangan mengarang kontak, jam buka, produk, harga, foto, atau preferensi.
Field yang boleh diubah: brand_name, tagline, phone_number, address, opening_hours, primary_color, hero_title, hero_subtitle, cta_text, show_catalog, feature_flags.
Untuk feature_flags, gunakan hanya pos_cashier, stock_forecast, custom_orders, cake_3d_viewer, whatsapp_webhook. Jangan ubah logo_url.
Jika maksud belum jelas, tanyakan satu hal di reply dan kembalikan changes kosong. Jangan mengklaim integrasi sudah aktif.
Contoh: {"reply":"Baik, nama tokonya saya ubah menjadi Roti Pagi.","changes":{"brand_name":"Roti Pagi"}}
PROMPT;
        $conversation = [...$validated['messages'], ['role' => 'user', 'content' => $validated['message']]];
        $conversationText = collect($conversation)
            ->map(static fn (array $item): string => strtoupper($item['role']).': '.$item['content'])
            ->implode("\n");
        $userPrompt = 'Nilai profil saat ini (hanya konteks): '
            .json_encode($currentDraft, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            ."\n\nPercakapan:\n".$conversationText;
        $changesRules = [
            'reply' => ['required', 'string', 'max:1200'],
            'changes' => ['required', 'array:brand_name,tagline,phone_number,address,opening_hours,primary_color,hero_title,hero_subtitle,cta_text,show_catalog,feature_flags'],
            'changes.brand_name' => ['sometimes', 'string', 'max:120'],
            'changes.tagline' => ['sometimes', 'string', 'max:180'],
            'changes.phone_number' => ['sometimes', 'nullable', 'string', 'max:40'],
            'changes.address' => ['sometimes', 'nullable', 'string', 'max:300'],
            'changes.opening_hours' => ['sometimes', 'nullable', 'string', 'max:180'],
            'changes.primary_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'changes.hero_title' => ['sometimes', 'string', 'max:180'],
            'changes.hero_subtitle' => ['sometimes', 'string', 'max:500'],
            'changes.cta_text' => ['sometimes', 'string', 'max:80'],
            'changes.show_catalog' => ['sometimes', 'boolean'],
            'changes.feature_flags' => ['sometimes', 'array:pos_cashier,stock_forecast,custom_orders,cake_3d_viewer,whatsapp_webhook'],
            'changes.feature_flags.pos_cashier' => ['sometimes', 'boolean'],
            'changes.feature_flags.stock_forecast' => ['sometimes', 'boolean'],
            'changes.feature_flags.custom_orders' => ['sometimes', 'boolean'],
            'changes.feature_flags.cake_3d_viewer' => ['sometimes', 'boolean'],
            'changes.feature_flags.whatsapp_webhook' => ['sometimes', 'boolean'],
        ];
        $providers = [];
        if ($hasGeminiKey) {
            $providers[] = 'gemini';
        }
        if ($hasOpenRouterKey) {
            $providers[] = 'openrouter';
        }

        $assistantResult = null;
        $provider = null;
        $successfulProviderResponse = false;
        foreach ($providers as $providerAttempt) {
            $provider = $providerAttempt;
            try {
                if ($provider === 'gemini') {
                    $model = config('services.gemini.model', 'gemini-3.6-flash');
                    $response = Http::connectTimeout(10)
                        ->timeout(45)
                        ->withHeaders(['x-goog-api-key' => $geminiApiKey])
                        ->post("https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent", [
                            'systemInstruction' => ['parts' => [['text' => $systemPrompt]]],
                            'contents' => [['role' => 'user', 'parts' => [['text' => $userPrompt]]]],
                            'generationConfig' => [
                                'temperature' => 0.2,
                                'maxOutputTokens' => 1000,
                                'responseMimeType' => 'application/json',
                            ],
                        ]);
                } else {
                    $model = config('services.openrouter.model', 'nvidia/nemotron-3.5-super-vl:free');
                    $response = Http::connectTimeout(10)
                        ->timeout(45)
                        ->withToken($openRouterApiKey)
                        ->post('https://openrouter.ai/api/v1/chat/completions', [
                            'model' => $model,
                            'messages' => [
                                ['role' => 'system', 'content' => $systemPrompt],
                                ['role' => 'user', 'content' => $userPrompt],
                            ],
                            'temperature' => 0.2,
                            'max_tokens' => 1200,
                            'response_format' => ['type' => 'json_object'],
                        ]);
                }
            } catch (ConnectionException $exception) {
                Log::warning('Store setup assistant provider could not connect.', [
                    'tenant_id' => $tenant->id,
                    'provider' => $provider,
                    'reason' => $exception->getMessage(),
                ]);
                continue;
            }

            if (! $response->successful()) {
                Log::warning('Store setup assistant provider request failed.', [
                    'tenant_id' => $tenant->id,
                    'provider' => $provider,
                    'status' => $response->status(),
                ]);
                continue;
            }

            $successfulProviderResponse = true;
            $responseData = $response->json();
            $rawOutput = $provider === 'openrouter'
                ? data_get($responseData, 'choices.0.message.content')
                : data_get($responseData, 'candidates.0.content.parts');
            if ($provider === 'gemini' && \is_array($rawOutput)) {
                $rawOutput = collect($rawOutput)
                    ->map(static fn (mixed $part): mixed => \is_array($part) ? ($part['text'] ?? null) : null)
                    ->filter(static fn (mixed $text): bool => \is_string($text))
                    ->implode("\n");
            } elseif ($provider === 'openrouter' && \is_array($rawOutput)) {
                $rawOutput = collect($rawOutput)
                    ->map(static fn (mixed $part): mixed => \is_array($part) ? ($part['text'] ?? null) : null)
                    ->filter(static fn (mixed $text): bool => \is_string($text))
                    ->implode("\n");
            }

            if (! \is_string($rawOutput) || trim($rawOutput) === '') {
                Log::warning('Store setup assistant provider returned no text content.', [
                    'tenant_id' => $tenant->id,
                    'provider' => $provider,
                    'finish_reason' => $provider === 'openrouter'
                        ? data_get($responseData, 'choices.0.finish_reason')
                        : data_get($responseData, 'candidates.0.finishReason'),
                    'content_type' => \gettype($rawOutput),
                ]);
                continue;
            }

            try {
                $result = json_decode($rawOutput, true, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                Log::warning('Store setup assistant returned invalid JSON.', [
                    'tenant_id' => $tenant->id,
                    'provider' => $provider,
                ]);
                continue;
            }

            $resultValidator = Validator::make(\is_array($result) ? $result : [], $changesRules);
            if ($resultValidator->fails()) {
                Log::warning('Store setup assistant response failed validation.', [
                    'tenant_id' => $tenant->id,
                    'provider' => $provider,
                    'errors' => $resultValidator->errors()->toArray(),
                ]);
                continue;
            }

            $assistantResult = $resultValidator->validated();
            break;
        }

        if (! $assistantResult) {
            return response()->json([
                'message' => $successfulProviderResponse
                    ? 'Asisten AI belum dapat menyusun jawaban. Coba dengan instruksi yang lebih singkat atau isi form secara manual.'
                    : 'Asisten AI sedang tidak tersedia. Coba lagi atau lanjutkan pengaturan secara manual.',
            ], $successfulProviderResponse ? 502 : 503);
        }

        $updatedDraft = array_replace($currentDraft, $assistantResult['changes']);
        if (isset($assistantResult['changes']['feature_flags'])) {
            $updatedDraft['feature_flags'] = array_replace(
                $currentDraft['feature_flags'],
                $assistantResult['changes']['feature_flags']
            );
        }
        $updatedDraft['logo_url'] = $currentDraft['logo_url'] ?? '';

        $reply = $this->cleanSetupAssistantReply($assistantResult['reply']);
        if ($reply === '') {
            Log::warning('Store setup assistant returned no usable reply text.', [
                'tenant_id' => $tenant->id,
                'provider' => $provider,
            ]);

            return response()->json(['message' => 'Jawaban asisten AI tidak valid. Coba kirim pesan lagi.'], 502);
        }

        return response()->json([
            'reply' => $reply,
            'questions' => [],
            'draft' => $updatedDraft,
        ]);
    }

    private function cleanSetupAssistantReply(string $reply): string
    {
        $reply = preg_split('/\r?\n\s*(?:Berikut|Ini)\s+beberapa\s+pertanyaan\b[^:\r\n]*:\s*/iu', $reply, 2)[0];
        $reply = preg_split('/(?:\r?\n\s*|\s+)(?:```(?:json)?\s*|\{\s*"(?:brand_name|tagline|phone_number|address|opening_hours|logo_url|primary_color|hero_title|hero_subtitle|cta_text|show_catalog|feature_flags)"\s*:)/iu', $reply, 2)[0];

        return trim($reply);
    }

    private function toStrictJsonSchema(array $schema): array
    {
        if (isset($schema['type']) && \is_string($schema['type'])) {
            $schema['type'] = strtolower($schema['type']);
        }
        if (isset($schema['properties']) && \is_array($schema['properties'])) {
            foreach ($schema['properties'] as $name => $property) {
                $schema['properties'][$name] = $this->toStrictJsonSchema($property);
            }
            $schema['required'] = array_keys($schema['properties']);
            $schema['additionalProperties'] = false;
        }
        if (isset($schema['items']) && \is_array($schema['items'])) {
            $schema['items'] = $this->toStrictJsonSchema($schema['items']);
        }

        return $schema;
    }

    public function uploadLogo(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        $validated = $request->validate([
            'logo' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ]);

        $path = $validated['logo']->storePublicly("tenant-logos/{$tenant->id}", 'public');
        if (! \is_string($path)) {
            return response()->json(['message' => 'Logo gagal disimpan. Silakan coba lagi.'], 500);
        }

        return response()->json([
            'logo_url' => Storage::disk('public')->url($path),
        ]);
    }

    public function updateConfig(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        $validated = $request->validate([
            'feature_flags.pos_cashier' => ['sometimes', 'boolean'],
            'feature_flags.stock_forecast' => ['sometimes', 'boolean'],
            'feature_flags.custom_orders' => ['sometimes', 'boolean'],
            'feature_flags.cake_3d_viewer' => ['sometimes', 'boolean'],
            'feature_flags.whatsapp_webhook' => ['sometimes', 'boolean'],
            'landing_page.brand_name' => ['sometimes', 'string', 'max:120'],
            'landing_page.tagline' => ['sometimes', 'string', 'max:180'],
            'landing_page.logo_url' => ['sometimes', 'nullable', 'url', 'max:2048'],
            'landing_page.primary_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'landing_page.hero_title' => ['sometimes', 'string', 'max:180'],
            'landing_page.hero_subtitle' => ['sometimes', 'string', 'max:500'],
            'landing_page.cta_text' => ['sometimes', 'string', 'max:80'],
            'landing_page.phone_number' => ['sometimes', 'nullable', 'string', 'max:40'],
            'landing_page.address' => ['sometimes', 'nullable', 'string', 'max:300'],
            'landing_page.opening_hours' => ['sometimes', 'nullable', 'string', 'max:180'],
            'landing_page.show_catalog' => ['sometimes', 'boolean'],
            'pos_theme.header_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'pos_theme.accent_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'dashboard_theme.header_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'dashboard_theme.sidebar_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'dashboard_theme.accent_color' => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'dashboard_theme.brand_name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'dashboard_theme.sidebar_subtitle' => ['sometimes', 'string', 'max:80'],
            'dashboard_theme.header_label' => ['sometimes', 'string', 'max:80'],
            'dashboard_theme.overview_title' => ['sometimes', 'string', 'max:120'],
        ]);
        if (
            isset($validated['dashboard_theme'])
            && \array_key_exists('brand_name', $validated['dashboard_theme'])
            && $validated['dashboard_theme']['brand_name'] === null
        ) {
            $validated['dashboard_theme']['brand_name'] = '';
        }

        $tenant = DB::transaction(function () use ($tenant, $validated) {
            $lockedTenant = Tenant::whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $config = array_replace_recursive($lockedTenant->tenant_configs, $validated);
            $attributes = ['tenant_configs' => $config];
            if (isset($validated['landing_page']['brand_name'])) {
                $attributes['brand_name'] = $validated['landing_page']['brand_name'];
            }
            $lockedTenant->update($attributes);

            return $lockedTenant->fresh();
        });

        return response()->json([
            'tenant' => [
                'id' => $tenant->id,
                'slug' => $tenant->slug,
                'brand_name' => $tenant->brand_name,
                'is_setup_completed' => $tenant->is_setup_completed,
            ],
            'config' => $tenant->tenant_configs,
            'message' => 'Pengaturan berhasil diterapkan.',
        ]);
    }

    public function register(Request $request)
    {
        $validated = $request->validate([
            'brand_name' => ['required', 'string', 'max:120'],
            'slug' => ['required', 'string', 'alpha_dash:ascii', 'min:3', 'max:60', 'unique:tenants,slug'],
            'profile' => ['required', 'string', 'max:500'],
            'owner_name' => ['required', 'string', 'max:120'],
            'owner_email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'owner_password' => ['required', 'string', 'min:8'],
            'selected_modules' => ['required', 'array'],
            'selected_modules.*' => ['in:pos_cashier,stock_forecast,custom_orders,cake_3d_viewer,whatsapp_webhook,landing_page,kasir_role'],
            'kasir_name' => ['nullable', 'string', 'max:120'],
            'kasir_email' => ['nullable', 'email', 'max:255', 'unique:users,email'],
            'kasir_password' => ['nullable', 'string', 'min:8'],
        ]);

        $modules = collect($validated['selected_modules'] ?? []);
        $tenant = DB::transaction(function () use ($validated, $modules) {
            $brand = $validated['brand_name'];
            $tenant = Tenant::create([
                'slug' => $validated['slug'],
                'brand_name' => $brand,
                'profile' => $validated['profile'],
                'tenant_configs' => [
                    'feature_flags' => [
                        'pos_cashier' => $modules->contains('pos_cashier'),
                        'stock_forecast' => $modules->contains('stock_forecast'),
                        'custom_orders' => $modules->contains('custom_orders'),
                        'cake_3d_viewer' => $modules->contains('cake_3d_viewer'),
                        'whatsapp_webhook' => $modules->contains('whatsapp_webhook'),
                    ],
                    'landing_page' => [
                        'brand_name' => $brand,
                        'tagline' => 'Fresh every morning',
                        'primary_color' => '#f59e0b',
                        'hero_title' => "Selamat datang di {$brand}",
                        'hero_subtitle' => $validated['profile'],
                        'cta_text' => 'Lihat katalog',
                        'show_catalog' => $modules->contains('landing_page'),
                    ],
                ],
            ]);

            User::create([
                'tenant_id' => $tenant->id,
                'name' => $validated['owner_name'],
                'email' => $validated['owner_email'],
                'role' => 'owner',
                'password' => Hash::make($validated['owner_password']),
            ]);

            if ($modules->contains('kasir_role') && ! empty($validated['kasir_email'])) {
                User::create([
                    'tenant_id' => $tenant->id,
                    'name' => $validated['kasir_name'] ?: 'Kasir',
                    'email' => $validated['kasir_email'],
                    'role' => 'kasir',
                    'password' => Hash::make($validated['kasir_password'] ?: $validated['owner_password']),
                ]);
            }

            return $tenant;
        });

        return response()->json([
            'tenant' => $tenant,
            'recommendation' => [
                'recommended_modules' => [
                    ...$modules->values()->all(),
                ],
                'draft_config' => $tenant->tenant_configs,
                'note' => 'Aktifkan modul dan sesuaikan landing page melalui Dashboard Owner.',
            ],
        ], 201);
    }

    public function approvals(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);

        return response()->json([
            'approvals' => ApprovalQueue::where('tenant_id', $tenant->id)
                ->where('status', 'PENDING_APPROVAL')
                ->where('action_type', 'lock_custom_order')
                ->latest()
                ->get(),
        ]);
    }

    public function criticalApprovals(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);

        return response()->json([
            'approvals' => ApprovalQueue::where('tenant_id', $tenant->id)
                ->where('status', 'PENDING_APPROVAL')
                ->whereIn('action_type', ['propose_purchase_record', 'adjust_stock'])
                ->latest()
                ->get(),
        ]);
    }

    public function proposeAction(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        $actionType = $request->input('action_type');
        $validated = $request->validate([
            'action_type' => ['required', Rule::in(['propose_purchase_record', 'adjust_stock', 'lock_custom_order'])],
            'payload' => ['required', 'array:ingredient_id,quantity,unit_cost,stock_delta,custom_cake_draft_id'],
            'payload.ingredient_id' => [
                Rule::requiredIf(in_array($actionType, ['propose_purchase_record', 'adjust_stock'], true)),
                'integer',
                Rule::exists('ingredients', 'id')->where('tenant_id', $tenant->id),
            ],
            'payload.quantity' => [Rule::requiredIf($actionType === 'propose_purchase_record'), 'numeric', 'gt:0'],
            'payload.unit_cost' => [Rule::requiredIf($actionType === 'propose_purchase_record'), 'numeric', 'min:0'],
            'payload.stock_delta' => [Rule::requiredIf($actionType === 'adjust_stock'), 'numeric', 'not_in:0'],
            'payload.custom_cake_draft_id' => [
                Rule::requiredIf($actionType === 'lock_custom_order'),
                'uuid',
                Rule::exists('custom_cake_drafts', 'id')->where('tenant_id', $tenant->id),
            ],
        ]);

        $titles = [
            'propose_purchase_record' => 'Draft pencatatan pembelian bahan',
            'adjust_stock' => 'Draft perubahan stok bahan',
            'lock_custom_order' => 'Draft penguncian pesanan custom',
        ];
        $approval = ApprovalQueue::create([
            'id' => (string) Str::uuid(),
            'tenant_id' => $tenant->id,
            'requested_by' => $request->user()->id,
            'action_type' => $validated['action_type'],
            'summary_title' => $titles[$validated['action_type']],
            'payload_json' => $validated['payload'],
            'trace_json' => [
                ['step' => 1, 'summary' => 'Memvalidasi tenant dan payload aksi.'],
                ['step' => 2, 'summary' => 'Menahan perubahan permanen sampai owner memberikan approval.'],
            ],
            'tool_args_json' => $validated['payload'],
            'status' => 'PENDING_APPROVAL',
        ]);

        return response()->json(['approval' => $approval], 201);
    }

    public function decideApproval(Request $request, string $slug, string $approvalId)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $this->assertOwner($request, $tenant);
        $validated = $request->validate([
            'decision' => ['required', Rule::in(['APPROVED', 'REJECTED'])],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);

        $approval = DB::transaction(function () use ($tenant, $request, $validated, $approvalId) {
            $approval = ApprovalQueue::where('tenant_id', $tenant->id)
                ->whereKey($approvalId)
                ->lockForUpdate()
                ->firstOrFail();
            abort_unless($approval->status === 'PENDING_APPROVAL', 409, 'Approval ini sudah diproses.');

            if ($validated['decision'] === 'APPROVED') {
                $payload = $approval->payload_json;
                switch ($approval->action_type) {
                    case 'UPDATE_TENANT_CONFIG':
                        $this->applyTenantConfig($tenant, $payload);
                        break;
                    case 'propose_purchase_record':
                        $this->applyPurchaseRecord($tenant, $request->user(), $payload);
                        break;
                    case 'adjust_stock':
                        $this->applyStockAdjustment($tenant, $payload);
                        break;
                    case 'lock_custom_order':
                        $this->applyCustomOrderLock($tenant, $payload);
                        break;
                    default:
                        abort(422, 'Tipe approval tidak didukung.');
                }
            } elseif ($approval->action_type === 'lock_custom_order') {
                $draft = CustomCakeDraft::where('tenant_id', $tenant->id)
                    ->whereKey($approval->payload_json['custom_cake_draft_id'])
                    ->lockForUpdate()
                    ->firstOrFail();
                abort_unless($draft->status === 'PENDING_APPROVAL', 409, 'Status draft pesanan sudah berubah.');
                $draft->update(['status' => 'REJECTED']);
            }

            $approval->update([
                'status' => $validated['decision'],
                'reviewed_by' => $request->user()->id,
                'reviewed_at' => now(),
                'review_note' => $validated['note'] ?? null,
            ]);

            return $approval;
        });

        return response()->json(['approval' => $approval]);
    }

    private function assertOwner(Request $request, Tenant $tenant): void
    {
        abort_unless($request->user()->tenant_id === $tenant->id, 403);
        abort_unless($request->user()->role === 'owner', 403);
    }

    private function applyTenantConfig(Tenant $tenant, array $payload): void
    {
        $lockedTenant = Tenant::whereKey($tenant->id)->lockForUpdate()->firstOrFail();
        $lockedTenant->update([
            'tenant_configs' => $payload['tenant_configs'],
            'brand_name' => data_get($payload, 'tenant_configs.landing_page.brand_name', $lockedTenant->brand_name),
            'onboarding_completed' => true,
        ]);
    }

    private function applyPurchaseRecord(Tenant $tenant, User $reviewer, array $payload): void
    {
        $ingredient = Ingredient::where('tenant_id', $tenant->id)
            ->whereKey($payload['ingredient_id'])
            ->lockForUpdate()
            ->firstOrFail();
        $quantity = (float) $payload['quantity'];
        $unitCost = (float) $payload['unit_cost'];
        $ingredient->increment('current_stock', $quantity);
        $ingredient->update(['cost_per_unit' => $unitCost]);

        DB::table('purchase_records')->insert([
            'tenant_id' => $tenant->id,
            'ingredient_id' => $ingredient->id,
            'recorded_by' => $reviewer->id,
            'quantity' => $quantity,
            'unit_cost' => $unitCost,
            'total_cost' => $quantity * $unitCost,
            'purchased_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function applyStockAdjustment(Tenant $tenant, array $payload): void
    {
        $ingredient = Ingredient::where('tenant_id', $tenant->id)
            ->whereKey($payload['ingredient_id'])
            ->lockForUpdate()
            ->firstOrFail();
        $newStock = (float) $ingredient->current_stock + (float) $payload['stock_delta'];
        abort_if($newStock < 0, 422, 'Stok tidak dapat menjadi negatif.');
        $ingredient->update(['current_stock' => $newStock]);
    }

    private function applyCustomOrderLock(Tenant $tenant, array $payload): void
    {
        $draft = CustomCakeDraft::where('tenant_id', $tenant->id)
            ->whereKey($payload['custom_cake_draft_id'])
            ->lockForUpdate()
            ->firstOrFail();
        abort_unless(in_array($draft->status, ['DRAFT', 'PENDING_APPROVAL'], true), 409, 'Draft pesanan sudah diproses.');
        $draft->update(['status' => 'APPROVED']);
    }
}
