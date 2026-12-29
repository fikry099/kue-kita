<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Product;
use App\Models\SalesRecord;
use App\Models\Tenant;
use Illuminate\Support\Facades\DB;

class PosController extends Controller
{
    public function checkout(Request $request, string $slug)
    {
        $user = $request->user();
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        abort_unless($user->tenant_id === $tenant->id, 403);
        abort_unless(in_array($user->role, ['kasir', 'owner']), 403);
        abort_unless(data_get($tenant->tenant_configs, 'feature_flags.pos_cashier', false), 403, 'Modul kasir dinonaktifkan.');

        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', \Illuminate\Validation\Rule::exists('products', 'id')->where('tenant_id', $tenant->id)],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100'],
        ]);

        $result = DB::transaction(function () use ($validated, $user, $tenant) {
            $total = 0;
            $soldItems = [];

            foreach ($validated['items'] as $item) {
                $product = Product::where('tenant_id', $tenant->id)->whereKey($item['product_id'])->lockForUpdate()->firstOrFail();
                abort_if($product->current_stock < $item['quantity'], 422, "Stok {$product->name} tidak mencukupi.");

                $product->decrement('current_stock', $item['quantity']);
                $lineTotal = (float) $product->price * $item['quantity'];
                $total += $lineTotal;

                SalesRecord::create([
                    'tenant_id' => $tenant->id,
                    'product_id' => $product->id,
                    'cashier_id' => $user->id,
                    'quantity' => $item['quantity'],
                    'total_price' => $lineTotal,
                    'sold_at' => now(),
                ]);

                $soldItems[] = [
                    'product_id' => $product->id,
                    'name' => $product->name,
                    'quantity' => $item['quantity'],
                    'line_total' => $lineTotal,
                ];
            }

            return ['total' => $total, 'items' => $soldItems];
        });

        return response()->json([
            'status' => 'success',
            'receipt' => [
                'number' => 'KK-' . now()->format('YmdHis'),
                'cashier' => $user->name,
                'created_at' => now()->toIso8601String(),
                'items' => $result['items'],
                'total' => $result['total'],
            ],
        ]);
    }
}
