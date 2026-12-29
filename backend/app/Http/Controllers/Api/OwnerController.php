<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Ingredient;
use App\Models\Product;
use App\Models\SalesRecord;
use Carbon\Carbon;
use App\Models\Tenant;

class OwnerController extends Controller
{
    public function overview(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        abort_unless($request->user()->tenant_id === $tenant->id, 403);
        abort_unless(in_array($request->user()->role, ['owner']), 403);

        $today = Carbon::today();
        $weekStart = $today->copy()->subDays(6)->startOfDay();
        $todaySales = SalesRecord::where('tenant_id', $tenant->id)->whereDate('sold_at', $today)->sum('total_price');
        $todayItems = SalesRecord::where('tenant_id', $tenant->id)->whereDate('sold_at', $today)->sum('quantity');
        $salesByDay = SalesRecord::where('tenant_id', $tenant->id)
            ->whereBetween('sold_at', [$weekStart, $today->copy()->endOfDay()])
            ->selectRaw('DATE(sold_at) as sale_date, SUM(total_price) as revenue, SUM(quantity) as items')
            ->groupBy('sale_date')
            ->get()
            ->keyBy('sale_date');
        $salesTrend = collect(range(0, 6))->map(function (int $offset) use ($today, $salesByDay) {
            $date = $today->copy()->subDays(6 - $offset);
            $sales = $salesByDay->get($date->toDateString());

            return [
                'date' => $date->toDateString(),
                'revenue' => (float) ($sales->revenue ?? 0),
                'items' => (int) ($sales->items ?? 0),
            ];
        });

        $forecast = data_get($tenant->tenant_configs, 'feature_flags.stock_forecast', false)
            ? Product::where('tenant_id', $tenant->id)->get()->map(function (Product $product) use ($weekStart, $tenant) {
            $recentQuantity = SalesRecord::where('product_id', $product->id)
                ->where('tenant_id', $tenant->id)
                ->where('sold_at', '>=', $weekStart)
                ->sum('quantity');
            $averageDemand = $recentQuantity / 7;
            $expectedTomorrow = (int) ceil($averageDemand * 1.15);
            $recommendedProduction = max(0, $expectedTomorrow - $product->current_stock);

            $reason = "Permintaan 7 hari rata-rata {$averageDemand} pcs/hari";
            $reason .= $recommendedProduction > 0
                ? ", stok saat ini {$product->current_stock} pcs, sehingga perlu produksi {$recommendedProduction} pcs."
                : ", stok saat ini {$product->current_stock} pcs cukup untuk permintaan besok.";

            return [
                'product_id' => $product->id,
                'name' => $product->name,
                'current_stock' => $product->current_stock,
                'average_daily_demand' => round($averageDemand, 1),
                'expected_tomorrow' => $expectedTomorrow,
                'recommended_production' => $recommendedProduction,
                'reason' => $reason,
            ];
            })
            : collect();

        $ingredients = Ingredient::where('tenant_id', $tenant->id)->get();
        $lowStockCount = $ingredients->filter(
            fn (Ingredient $ingredient) => (float) $ingredient->current_stock <= (float) $ingredient->min_stock_threshold
        )->count();
        $nearExpiryCount = $ingredients->filter(
            fn (Ingredient $ingredient) => $ingredient->next_expiry_date
                && Carbon::parse($ingredient->next_expiry_date)->lte(now()->addDays(7))
        )->count();

        return response()->json([
            'summary' => [
                'today_revenue' => (float) $todaySales,
                'today_items_sold' => (int) $todayItems,
                'low_stock_ingredients' => $lowStockCount,
                'near_expiry_ingredients' => $nearExpiryCount,
            ],
            'sales_trend' => $salesTrend,
            'ingredients' => $ingredients,
            'forecast' => $forecast,
        ]);
    }
}
