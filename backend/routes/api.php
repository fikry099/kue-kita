<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CatalogController;
use App\Http\Controllers\Api\CustomCakeController;
use App\Http\Controllers\Api\OwnerController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\TenantController;
use Illuminate\Support\Facades\Route;

Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'service' => 'BakeAgent OS API',
    ]);
});

Route::post('/register-store', [TenantController::class, 'register']);
Route::post('/auth/google', [AuthController::class, 'google']);
Route::post('/auth/login', [AuthController::class, 'platformLogin']);
Route::post('/auth/register', [AuthController::class, 'registerOwner']);
Route::get('/tenants/{slug}/config', [TenantController::class, 'config']);

Route::prefix('tenants/{slug}')->group(function () {
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/catalog', [CatalogController::class, 'index']);
    Route::post('/custom-cakes/generate', [CustomCakeController::class, 'generate'])->middleware('throttle:10,1');
    Route::post('/custom-cakes/draft', [CustomCakeController::class, 'store']);
    Route::get('/custom-cakes/{uuid}', [CustomCakeController::class, 'show']);

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/complete-setup', [TenantController::class, 'completeSetup']);
        Route::post('/setup-assistant', [TenantController::class, 'setupAssistant'])->middleware('throttle:10,1');
        Route::post('/owner/logo', [TenantController::class, 'uploadLogo']);
        Route::post('/pos/checkout', [PosController::class, 'checkout']);
        Route::post('/custom-cakes/{uuid}/submit', [CustomCakeController::class, 'submit']);
        Route::get('/owner/overview', [OwnerController::class, 'overview']);
        Route::post('/owner/product-image', [ProductController::class, 'uploadImage']);
        Route::get('/owner/products', [ProductController::class, 'index']);
        Route::post('/owner/products', [ProductController::class, 'store']);
        Route::patch('/owner/products/{productId}', [ProductController::class, 'update']);
        Route::delete('/owner/products/{productId}', [ProductController::class, 'destroy']);
        Route::patch('/owner/config', [TenantController::class, 'updateConfig']);
        Route::post('/owner/critical-actions', [TenantController::class, 'proposeAction']);
        Route::get('/owner/approvals', [TenantController::class, 'approvals']);
        Route::get('/owner/critical-approvals', [TenantController::class, 'criticalApprovals']);
        Route::post('/owner/approvals/{approvalId}/decision', [TenantController::class, 'decideApproval']);
    });
});
