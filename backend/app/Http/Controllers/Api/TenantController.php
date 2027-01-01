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
            'setup_context' => ['sometimes', 'array:initial_request,answers'],
            'setup_context.initial_request' => ['sometimes', 'string', 'max:1000'],
            'setup_context.answers' => ['sometimes', 'array:products,service,features,business_info,catalog,branding'],
            'setup_context.answers.products' => ['sometimes', 'string', 'max:500'],
            'setup_context.answers.service' => ['sometimes', 'string', 'max:500'],
            'setup_context.answers.features' => ['sometimes', 'string', 'max:500'],
            'setup_context.answers.business_info' => ['sometimes', 'string', 'max:500'],
            'setup_context.answers.catalog' => ['sometimes', 'string', 'max:500'],
            'setup_context.answers.branding' => ['sometimes', 'string', 'max:500'],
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
            if (isset($validated['setup_context'])) {
                $config['setup_context'] = $validated['setup_context'];
            }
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
            'intake_state' => ['sometimes', 'array'],
            'intake_state.asked_topics' => ['sometimes', 'array', 'max:3'],
            'intake_state.asked_topics.*' => ['string', Rule::in(['products', 'service', 'features', 'business_info', 'catalog', 'branding'])],
            'intake_state.current_question' => ['sometimes', 'nullable', 'array:topic,prompt,input_type,choices'],
            'intake_state.current_question.topic' => ['required_with:intake_state.current_question', Rule::in(['products', 'service', 'features', 'business_info', 'catalog', 'branding'])],
            'intake_state.current_question.prompt' => ['required_with:intake_state.current_question', 'string', 'max:300'],
            'intake_state.current_question.input_type' => ['required_with:intake_state.current_question', Rule::in(['text', 'choice'])],
            'intake_state.current_question.choices' => ['sometimes', 'array', 'max:6'],
            'intake_state.current_question.choices.*' => ['string', 'max:80'],
            'latest_answer' => ['sometimes', 'array:topic,value'],
            'latest_answer.topic' => ['required_with:latest_answer', Rule::in(['products', 'service', 'features', 'business_info', 'catalog', 'branding'])],
            'latest_answer.value' => ['required_with:latest_answer', 'string', 'max:500'],
            'intake_answers' => ['sometimes', 'array:products,service,features,business_info,catalog,branding'],
            'intake_answers.products' => ['sometimes', 'string', 'max:500'],
            'intake_answers.service' => ['sometimes', 'string', 'max:500'],
            'intake_answers.features' => ['sometimes', 'string', 'max:500'],
            'intake_answers.business_info' => ['sometimes', 'string', 'max:500'],
            'intake_answers.catalog' => ['sometimes', 'string', 'max:500'],
            'intake_answers.branding' => ['sometimes', 'string', 'max:500'],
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
        if (isset($validated['latest_answer'])) {
            $currentQuestion = $validated['intake_state']['current_question'] ?? null;
            $answerTopic = $validated['latest_answer']['topic'];
            abort_unless(
                \is_array($currentQuestion)
                    && $currentQuestion['topic'] === $answerTopic
                    && ($validated['intake_answers'][$answerTopic] ?? null) === $validated['latest_answer']['value'],
                422,
                'Jawaban tidak cocok dengan pertanyaan setup yang sedang aktif.'
            );
        }

        $geminiApiKey = config('services.gemini.api_key');
        $openRouterApiKey = config('services.openrouter.api_key');
        $geminiApiKey = \is_string($geminiApiKey) && $geminiApiKey !== '' ? $geminiApiKey : null;
        $openRouterApiKey = \is_string($openRouterApiKey) && $openRouterApiKey !== '' ? $openRouterApiKey : null;
        $hasGeminiKey = $geminiApiKey !== null;
        $hasOpenRouterKey = $openRouterApiKey !== null;
        $canUseOpenRouter = $hasOpenRouterKey && (bool) config('services.openrouter.fallback_enabled', false);
        if (! $hasGeminiKey && ! $canUseOpenRouter) {
            return response()->json(['message' => 'Asisten setup AI belum dikonfigurasi. Tambahkan GEMINI_API_KEY atau aktifkan OpenRouter fallback pada backend.'], 503);
        }

        $currentDraft = $validated['draft'];
        foreach (['phone_number', 'address', 'opening_hours', 'logo_url'] as $optionalField) {
            $currentDraft[$optionalField] = $currentDraft[$optionalField] ?? '';
        }
        $systemPrompt = <<<'PROMPT'
Kamu adalah partner yang membantu pemilik menyiapkan toko roti. Balas dalam bahasa Indonesia yang hangat, luwes, spesifik pada cerita pemilik, bukan seperti laporan atau template.
Keluarkan tepat satu JSON: {"reply":"balasan percakapan singkat","changes":{},"question":null}.
changes hanya mengubah profil dari informasi yang jelas atau saran yang relevan untuk cerita pemilik. Jangan mengarang nomor telepon, alamat, jam buka, harga, stok, foto, atau klaim integrasi aktif.
Field changes yang diizinkan: brand_name, tagline, phone_number, address, opening_hours, primary_color, hero_title, hero_subtitle, cta_text, show_catalog, feature_flags.
feature_flags hanya: pos_cashier, stock_forecast, custom_orders, cake_3d_viewer, whatsapp_webhook. Logo tidak boleh diubah.
question hanya boleh satu pertanyaan lanjutan, atau null jika informasi sudah cukup. Bentuk question: {"topic":"products|service|features|business_info|catalog|branding","prompt":"pertanyaan personal yang singkat","input_type":"text|choice","choices":["pilihan"]}.
Tanyakan hanya hal berdampak yang tidak bisa disimpulkan dari cerita, draft, atau jawaban sebelumnya. Jangan tanya lagi topik yang sudah ditanyakan/dijawab. Kontak, alamat rinci, jam buka, logo, dan katalog bersifat opsional; jangan jadikan syarat setup kecuali pemilik ingin mencantumkannya.
Maksimal tiga pertanyaan sepanjang setup. Jika sudah cukup atau batas tercapai, gunakan question null dan beri ringkasan spesifik tentang toko ini.
Jika input_type choice, buat 2-5 pilihan ringkas yang cocok dengan cerita pemilik dan sertakan pilihan “Lainnya” atau “Belum yakin” bila relevan. Jika butuh jawaban bebas, gunakan text dan choices [].
Jangan sekadar mengulang jawaban terakhir. Tanggapi secara alami, tunjukkan bahwa konteks sebelumnya dipahami, lalu lanjutkan hanya bila ada keputusan penting.
Personalisasi tagline, judul, dan deskripsi halaman sebagai saran kreatif berdasarkan cerita pemilik; jangan biarkan placeholder generik jika konteks cukup. Nama toko, kontak, lokasi, jam, harga, stok, dan fakta operasional hanya boleh diisi jika pemilik menyebutkannya.
PROMPT;
        $intakeState = $validated['intake_state'] ?? [];
        $askedTopics = $intakeState['asked_topics'] ?? [];
        $intakeAnswers = $validated['intake_answers'] ?? [];
        $blockedTopics = array_values(array_unique([...$askedTopics, ...array_keys($intakeAnswers)]));
        if (count($askedTopics) >= 3) {
            $blockedTopics = ['products', 'service', 'features', 'business_info', 'catalog', 'branding'];
        }
        $userPrompt = json_encode([
            'draft_profil_saat_ini' => $currentDraft,
            'cerita_awal_pemilik' => $validated['message'],
            'jawaban_terkonfirmasi' => $intakeAnswers,
            'pertanyaan_sebelumnya' => $intakeState['current_question'] ?? null,
            'jawaban_terbaru' => $validated['latest_answer'] ?? null,
            'topik_yang_sudah_ditanyakan' => $askedTopics,
            'batas_pertanyaan' => max(0, 3 - count($askedTopics)),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $changesRules = [
            'reply' => ['required', 'string', 'max:500'],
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
            'question' => ['present', 'nullable', 'array:topic,prompt,input_type,choices'],
            'question.topic' => ['required_with:question', Rule::in(['products', 'service', 'features', 'business_info', 'catalog', 'branding']), Rule::notIn($blockedTopics)],
            'question.prompt' => ['required_with:question', 'string', 'max:300'],
            'question.input_type' => ['required_with:question', Rule::in(['text', 'choice'])],
            'question.choices' => ['sometimes', 'array', 'max:5'],
            'question.choices.*' => ['string', 'max:80'],
        ];
        $providerAttempts = [];
        if ($hasGeminiKey) {
            $geminiModels = array_unique([
                config('services.gemini.fallback_model', 'gemini-3.5-flash-lite'),
                config('services.gemini.model', 'gemini-helium'),
            ]);
            foreach ($geminiModels as $model) {
                if (\is_string($model) && $model !== '') {
                    $providerAttempts[] = ['provider' => 'gemini', 'model' => $model];
                }
            }
        }
        if ($canUseOpenRouter) {
            $providerAttempts[] = [
                'provider' => 'openrouter',
                'model' => config('services.openrouter.model', 'nvidia/nemotron-3.5-super-vl:free'),
            ];
        }

        $assistantResult = null;
        $provider = null;
        $successfulProviderResponse = false;
        foreach ($providerAttempts as $providerAttempt) {
            $provider = $providerAttempt['provider'];
            $attempt = $this->requestSetupAssistantProvider(
                $provider,
                $systemPrompt,
                $userPrompt,
                $geminiApiKey,
                $openRouterApiKey,
                $tenant,
                $providerAttempt['model']
            );
            $successfulProviderResponse = $successfulProviderResponse || $attempt['responded'];
            if (! $attempt['output']) {
                continue;
            }

            $assistantResult = $this->validateSetupAssistantOutput($attempt['output'], $changesRules, $tenant, $provider);
            if (! $assistantResult) {
                continue;
            }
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
        $reply = $reply !== '' ? $reply : 'Baik, saya sudah mencatat informasi tersebut.';
        $question = $assistantResult['question'];
        $askedTopics = array_values(array_unique([
            ...$askedTopics,
            ...($question ? [$question['topic']] : []),
        ]));

        return response()->json([
            'reply' => $reply,
            'question' => $question,
            'is_complete' => $question === null,
            'draft' => $updatedDraft,
            'intake_state' => [
                'asked_topics' => $askedTopics,
                'current_question' => $question,
            ],
        ]);
    }

    /**
     * @return array{responded: bool, output: ?string}
     */
    private function requestSetupAssistantProvider(
        string $provider,
        string $systemPrompt,
        string $userPrompt,
        ?string $geminiApiKey,
        ?string $openRouterApiKey,
        Tenant $tenant,
        string $model
    ): array {
        try {
            if ($provider === 'gemini') {
                $response = Http::connectTimeout(10)
                    ->timeout(45)
                    ->withHeaders(['x-goog-api-key' => $geminiApiKey])
                    ->post("https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent", [
                        'systemInstruction' => ['parts' => [['text' => $systemPrompt]]],
                        'contents' => [['role' => 'user', 'parts' => [['text' => $userPrompt]]]],
                        'generationConfig' => [
                            'maxOutputTokens' => 512,
                            'temperature' => 0.2,
                            'responseMimeType' => 'application/json',
                            'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                        ],
                    ]);
            } else {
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
                        'max_tokens' => 512,
                        'response_format' => ['type' => 'json_object'],
                    ]);
            }
        } catch (ConnectionException $exception) {
            Log::warning('Store setup assistant provider could not connect.', [
                'tenant_id' => $tenant->id,
                'provider' => $provider,
                'reason' => $exception->getMessage(),
            ]);

            return ['responded' => false, 'output' => null];
        }

        if (! $response->successful()) {
            Log::warning('Store setup assistant provider request failed.', [
                'tenant_id' => $tenant->id,
                'provider' => $provider,
                'status' => $response->status(),
            ]);

            return ['responded' => false, 'output' => null];
        }

        $responseData = $response->json();
        $rawOutput = $provider === 'openrouter'
            ? data_get($responseData, 'choices.0.message.content')
            : data_get($responseData, 'candidates.0.content.parts');
        if (\is_array($rawOutput) && \is_string($rawOutput['text'] ?? null)) {
            $rawOutput = $rawOutput['text'];
        } elseif (\is_array($rawOutput)) {
            $rawOutput = collect($rawOutput)
                ->map(static fn (mixed $part): mixed => \is_array($part) && ($part['thought'] ?? false) !== true
                    ? ($part['text'] ?? null)
                    : null)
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

            return ['responded' => true, 'output' => null];
        }

        return ['responded' => true, 'output' => $rawOutput];
    }

    private function validateSetupAssistantOutput(string $output, array $rules, Tenant $tenant, string $provider): ?array
    {
        try {
            $result = json_decode($output, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            Log::warning('Store setup assistant returned invalid JSON.', [
                'tenant_id' => $tenant->id,
                'provider' => $provider,
            ]);

            return null;
        }

        if (data_get($result, 'question.input_type') === 'choice') {
            $rules['question.choices'][] = 'required';
            $rules['question.choices'][] = 'min:2';
        }

        $validator = Validator::make(\is_array($result) ? $result : [], $rules);
        if ($validator->fails()) {
            Log::warning('Store setup assistant response failed validation.', [
                'tenant_id' => $tenant->id,
                'provider' => $provider,
                'errors' => $validator->errors()->toArray(),
            ]);

            return null;
        }

        return $validator->validated();
    }

    private function cleanSetupAssistantReply(string $reply): string
    {
        $reply = preg_split('/\r?\n\s*(?:Berikut|Ini)\s+beberapa\s+pertanyaan\b[^:\r\n]*:\s*/iu', $reply, 2)[0];
        $reply = preg_split('/(?:\r?\n\s*|\s+)(?:```(?:json)?\s*|\{\s*"(?:brand_name|tagline|phone_number|address|opening_hours|logo_url|primary_color|hero_title|hero_subtitle|cta_text|show_catalog|feature_flags)"\s*:)/iu', $reply, 2)[0];
        $reply = trim($reply);
        if (str_ends_with($reply, '?')) {
            $prefix = substr($reply, 0, -1);
            $sentenceBoundary = max(
                strrpos($prefix, '.') ?: -1,
                strrpos($prefix, '!') ?: -1,
                strrpos($prefix, "\n") ?: -1
            );
            $reply = trim(substr($prefix, 0, $sentenceBoundary + 1));
        }

        return $reply;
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
