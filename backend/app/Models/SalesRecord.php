<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class SalesRecord extends Model
{
    /** @use HasFactory<\Database\Factories\SalesRecordFactory> */
    use HasFactory;

    protected $fillable = [
        'tenant_id',
        'product_id',
        'cashier_id',
        'quantity',
        'total_price',
        'sold_at',
    ];

    protected function casts(): array
    {
        return [
            'sold_at' => 'datetime',
            'total_price' => 'decimal:2',
        ];
    }

    public function product()
    {
        return $this->belongsTo(Product::class);
    }
}
