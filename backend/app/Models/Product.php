<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Product extends Model
{
    /** @use HasFactory<\Database\Factories\ProductFactory> */
    use HasFactory;

    protected $fillable = [
        'tenant_id',
        'name',
        'category',
        'sku',
        'price',
        'cost_price',
        'current_stock',
        'shelf_life_hours',
        'description',
        'image_url',
        'recipe_json',
    ];

    protected function casts(): array
    {
        return [
            'price' => 'decimal:2',
            'cost_price' => 'decimal:2',
            'recipe_json' => 'array',
        ];
    }
}
