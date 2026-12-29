<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApprovalQueue extends Model
{
    protected $table = 'approval_queue';

    public $incrementing = false;
    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'tenant_id',
        'requested_by',
        'reviewed_by',
        'action_type',
        'summary_title',
        'payload_json',
        'trace_json',
        'tool_args_json',
        'status',
        'reviewed_at',
        'review_note',
    ];

    protected function casts(): array
    {
        return [
            'payload_json' => 'array',
            'trace_json' => 'array',
            'tool_args_json' => 'array',
            'reviewed_at' => 'datetime',
        ];
    }
}
