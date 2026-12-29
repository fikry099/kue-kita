<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class CustomCakeDraft extends Model
{
    /** @use HasFactory<\Database\Factories\CustomCakeDraftFactory> */
    use HasFactory;

    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'tenant_id',
        'customer_id',
        'source_channel',
        'original_prompt',
        'custom_spec_json',
        'estimated_price',
        'target_date',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'custom_spec_json' => 'array',
            'estimated_price' => 'decimal:2',
            'target_date' => 'date',
        ];
    }
}
