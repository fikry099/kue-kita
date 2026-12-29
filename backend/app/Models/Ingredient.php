<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Ingredient extends Model
{
    /** @use HasFactory<\Database\Factories\IngredientFactory> */
    use HasFactory;

    protected $fillable = [
        'tenant_id',
        'name',
        'unit',
        'current_stock',
        'min_stock_threshold',
        'cost_per_unit',
        'shelf_life_days',
        'next_expiry_date',
    ];
}
