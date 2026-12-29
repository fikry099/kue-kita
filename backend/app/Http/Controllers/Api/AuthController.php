<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function google(Request $request)
    {
        $validated = $request->validate([
            'credential' => ['required', 'string'],
        ]);

        $clientId = config('services.google.client_id');
        if (!$clientId) {
            return response()->json([
                'message' => 'Google Sign-In belum dikonfigurasi. Gunakan pendaftaran email.',
            ], 503);
        }

        $google = Http::acceptJson()->timeout(10)
            ->get('https://oauth2.googleapis.com/tokeninfo', [
                'id_token' => $validated['credential'],
            ]);
        if (!$google->ok()) {
            return response()->json(['message' => 'Token Google tidak valid.'], 401);
        }

        $payload = $google->json();
        if (($payload['aud'] ?? null) !== $clientId) {
            return response()->json(['message' => 'Token Google tidak berasal dari aplikasi ini.'], 401);
        }

        $email = $payload['email'] ?? null;
        if (!$email) {
            return response()->json(['message' => 'Google tidak memberikan alamat email.'], 401);
        }

        $auth = DB::transaction(function () use ($payload, $email) {
            $user = User::where('email', $email)->first();
            $tenant = $user?->tenant;

            if (!$tenant) {
                $slug = 'toko-' . Str::lower(Str::random(8));
                $tenant = $this->createSetupTenant($slug, $payload['name'] ?? 'Toko Saya');
            }

            if (!$user) {
                $user = User::create([
                    'tenant_id' => $tenant->id,
                    'name' => $payload['name'] ?? 'Owner',
                    'email' => $email,
                    'role' => 'owner',
                    'password' => Hash::make(Str::random(48)),
                    'provider' => 'google',
                    'provider_id' => $payload['sub'] ?? null,
                    'avatar_url' => $payload['picture'] ?? null,
                ]);
            } else {
                $user->update([
                    'tenant_id' => $tenant->id,
                    'role' => 'owner',
                    'provider' => 'google',
                    'provider_id' => $payload['sub'] ?? null,
                    'avatar_url' => $payload['picture'] ?? null,
                ]);
            }

            $user->tokens()->delete();

            return [
                'token' => $user->createToken('bakeagent-google')->plainTextToken,
                'user' => $user,
                'tenant' => $tenant,
            ];
        });

        return response()->json($auth);
    }

    public function registerOwner(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $auth = DB::transaction(function () use ($validated) {
            $slug = 'toko-' . Str::lower(Str::random(8));
            $tenant = $this->createSetupTenant($slug, 'Toko Saya');
            $user = User::create([
                'tenant_id' => $tenant->id,
                'name' => $validated['name'],
                'email' => $validated['email'],
                'role' => 'owner',
                'password' => Hash::make($validated['password']),
                'provider' => 'email',
            ]);

            return [
                'token' => $user->createToken('bakeagent-web')->plainTextToken,
                'user' => $user,
                'tenant' => $tenant,
            ];
        });

        return response()->json($auth, 201);
    }

    public function platformLogin(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $credentials['email'])->first();
        if (!$user || !Hash::check($credentials['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Email atau password tidak sesuai.',
            ]);
        }

        $user->tokens()->delete();

        return response()->json([
            'token' => $user->createToken('bakeagent-platform-web')->plainTextToken,
            'user' => $user->append('tenant_slug'),
            'tenant' => [
                'id' => $user->tenant->id,
                'slug' => $user->tenant->slug,
                'brand_name' => $user->tenant->brand_name,
                'profile' => $user->tenant->profile,
                'is_setup_completed' => $user->tenant->is_setup_completed,
            ],
        ]);
    }

    private function createSetupTenant(string $slug, string $brandName): Tenant
    {
        return Tenant::create([
            'slug' => $slug,
            'brand_name' => $brandName,
            'profile' => null,
            'is_setup_completed' => false,
            'tenant_configs' => [
                'feature_flags' => [
                    'pos_cashier' => false,
                    'stock_forecast' => false,
                    'custom_orders' => false,
                    'cake_3d_viewer' => false,
                    'whatsapp_webhook' => false,
                ],
                'landing_page' => [
                    'brand_name' => $brandName,
                    'tagline' => 'Fresh every morning',
                    'primary_color' => '#f59e0b',
                    'hero_title' => "Selamat datang di {$brandName}",
                    'hero_subtitle' => 'Roti segar untuk pelanggan Anda.',
                    'cta_text' => 'Lihat katalog',
                    'show_catalog' => false,
                ],
            ],
        ]);
    }
    public function login(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = \App\Models\User::where('tenant_id', $tenant->id)
            ->where('email', $credentials['email'])
            ->first();

        if (!$user || !Hash::check($credentials['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Email atau password tidak sesuai.',
            ]);
        }

        $user->tokens()->delete();

        return response()->json([
            'token' => $user->createToken('bakeagent-web')->plainTextToken,
            'user' => $user->append('tenant_slug'),
        ]);
    }

    public function me(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        abort_unless($request->user()->tenant_id === $tenant->id, 403);

        return response()->json(['user' => $request->user()->append('tenant_slug')]);
    }

    public function logout(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        abort_unless($request->user()->tenant_id === $tenant->id, 403);
        $request->user()->currentAccessToken()->delete();

        return response()->json(['status' => 'ok']);
    }
}
