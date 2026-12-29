<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Product;
use App\Models\Tenant;

class CatalogController extends Controller
{
    public function index(Request $request, string $slug)
    {
        $tenant = Tenant::where('slug', $slug)->firstOrFail();
        $query = Product::where('tenant_id', $tenant->id)
            ->select(['id', 'name', 'category', 'price', 'current_stock', 'description', 'image_url'])
            ->orderBy('category')
            ->orderBy('name');

        if ($request->filled('category')) {
            $query->where('category', $request->string('category'));
        }

        return response()->json([
            'products' => $query->get(),
        ]);
    }
}
