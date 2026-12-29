<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Tenant extends Model
{
    use HasFactory;

    protected $fillable = [
        'slug',
        'brand_name',
        'profile',
        'tenant_configs',
        'onboarding_completed',
        'is_setup_completed',
    ];

    protected function casts(): array
    {
        return [
            'tenant_configs' => 'array',
            'onboarding_completed' => 'boolean',
            'is_setup_completed' => 'boolean',
        ];
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }

    public function approvals(): HasMany
    {
        return $this->hasMany(ApprovalQueue::class);
    }
}
