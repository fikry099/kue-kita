<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\SalesRecord;
use App\Models\Tenant;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ProductController extends Controller
{
    public function uploadImage(Request $request, string $slug)
    {
        $tenant = $this->ownerTenant($request, $slug);
        $validated = $request->validate([
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ]);

        $path = $validated['image']->storePublicly("tenant-product-images/{$tenant->id}", 'public');
        if (!\is_string($path)) {
            return response()->json(['message' => 'Foto produk gagal disimpan. Silakan coba lagi.'], 500);
        }

        return response()->json([
            'image_url' => Storage::disk('public')->url($path),
        ]);
    }

    public function index(Request $request, string $slug)
    {
        $tenant = $this->ownerTenant($request, $slug);

        return response()->json([
            'products' => Product::where('tenant_id', $tenant->id)
                ->orderBy('category')
                ->orderBy('name')
                ->get(),
        ]);
    }

    public function store(Request $request, string $slug)
    {
        $tenant = $this->ownerTenant($request, $slug);
        $validated = $request->validate($this->rules());
        $product = Product::create($validated + ['tenant_id' => $tenant->id]);

        return response()->json(['product' => $product], 201);
    }

    public function update(Request $request, string $slug, int $productId)
    {
        $tenant = $this->ownerTenant($request, $slug);
        $product = Product::where('tenant_id', $tenant->id)->whereKey($productId)->firstOrFail();
        $product->update($request->validate($this->rules(true)));

        return response()->json(['product' => $product->fresh()]);
    }

    public function destroy(Request $request, string $slug, int $productId)
    {
        $tenant = $this->ownerTenant($request, $slug);

        DB::transaction(function () use ($tenant, $productId) {
            $product = Product::where('tenant_id', $tenant->id)
                ->whereKey($productId)
                ->lockForUpdate()
                ->firstOrFail();

            abort_if(
                SalesRecord::where('tenant_id', $tenant->id)
                    ->where('product_id', $product->id)
                    ->exists(),
                409,
                'Produk memiliki riwayat penjualan dan tidak dapat dihapus agar laporan tetap terjaga.'
            );

            $product->delete();
        });

        return response()->json(['message' => 'Produk berhasil dihapus.']);
    }

    private function ownerTenant(Request $request, string $slug): Tenant
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        abort_unless($request->user()->tenant_id === $tenant->id, 403);
        abort_unless($request->user()->role === 'owner', 403);

        return $tenant;
    }

    private function rules(bool $partial = false): array
    {
        $presence = $partial ? 'sometimes' : 'required';

        return [
            'name' => [$presence, 'string', 'max:120'],
            'category' => [$presence, 'string', 'max:80'],
            'price' => [$presence, 'numeric', 'min:0.01', 'max:9999999999.99'],
            'cost_price' => [$presence, 'nullable', 'numeric', 'min:0', 'max:9999999999.99'],
            'current_stock' => [$presence, 'integer', 'min:0', 'max:2147483647'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'image_url' => ['sometimes', 'nullable', 'url', 'max:2048'],
        ];
    }
}
