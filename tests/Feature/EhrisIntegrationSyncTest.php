<?php

use App\Models\Faculty;
use App\Models\TravelOrder;
use App\Services\EhrisIntegrationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

test('ehris service defaults to the live dssc endpoint when base url is empty', function () {
    Config::set('services.ehris.base_url', '');

    Http::fake([
        'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders*' => Http::response([
            'success' => true,
            'data' => ['travel_orders' => []],
        ], 200),
    ]);

    $service = new EhrisIntegrationService;
    $service->syncTravelOrders();

    expect($service->lastSyncStats['error'])->toBeNull();
    Http::assertSent(fn ($request) => str_starts_with($request->url(), 'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders'));
});

test('ehris service ignores local dot-test host in production environment', function () {
    Config::set('services.ehris.base_url', 'http://e-hris.test/api/v1');

    $originalEnv = app()['env'];
    app()['env'] = 'production';

    try {
        Http::fake([
            'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders*' => Http::response([
                'success' => true,
                'data' => ['travel_orders' => []],
            ], 200),
        ]);

        $service = new EhrisIntegrationService;
        $service->syncTravelOrders();

        expect($service->lastSyncStats['error'])->toBeNull();
        Http::assertSent(fn ($request) => str_starts_with($request->url(), 'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders'));
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'e-hris.test'));
    } finally {
        app()['env'] = $originalEnv;
    }
});

test('travel orders sync matches faculty and handles string created_by payload', function () {
    Config::set('services.ehris.base_url', 'http://hris2.dssc.edu.ph:1952/api/v1');

    $faculty = Faculty::create([
        'first_name' => 'Kris',
        'last_name' => 'Bahaya',
        'faculty_id' => '2024-00580',
        'email' => 'kris.bahaya@dssc.edu.ph',
        'status' => 'active',
    ]);

    Http::fake([
        'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders?page=1&per_page=100' => Http::response([
            'success' => true,
            'data' => [
                'travel_orders' => [
                    [
                        'id' => 5691,
                        'tracking_number' => '2026-12-2024-00580-000103',
                        'status' => ['id' => 11, 'name' => 'Approved'],
                        'dates' => [
                            'departure_date' => '2026-12-02T04:00',
                            'return_date' => '2026-12-03T17:00',
                        ],
                        'destination' => 'Davao City',
                        'purpose' => 'Regional Conference',
                        'transportation_and_privileges' => ['official_business' => true],
                        'primary_traveler' => [
                            'agencyid' => '2024-00580',
                            'fullname' => 'Kris Bahaya',
                            'email' => 'kris.bahaya@dssc.edu.ph',
                        ],
                        'signatories' => [
                            ['name' => 'College President'],
                        ],
                        'created_by' => '2024-00580',
                        'created_at' => '2026-12-01T08:16:27+08:00',
                    ],
                ],
            ],
        ], 200),
        'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders*' => Http::response([
            'success' => true,
            'data' => ['travel_orders' => []],
        ], 200),
    ]);

    $service = new EhrisIntegrationService;
    $service->syncTravelOrders();

    expect($service->lastSyncStats['error'])->toBeNull();
    expect($service->lastSyncStats['fetched'])->toBe(1);
    expect($service->lastSyncStats['matched'])->toBe(1);

    $order = TravelOrder::where('tracking_number', '2026-12-2024-00580-000103')->first();
    expect($order)->not->toBeNull();
    expect($order->faculty_id)->toBe($faculty->id);
    expect($order->destination)->toBe('Davao City');
    expect($order->created_by_name)->toBe('Kris Bahaya');
});

test('travel orders sync records an error when ehris returns non-successful status', function () {
    Config::set('services.ehris.base_url', 'http://hris2.dssc.edu.ph:1952/api/v1');

    Http::fake([
        'http://hris2.dssc.edu.ph:1952/api/v1/travel-orders*' => Http::response([
            'message' => 'Unauthorized',
        ], 401),
    ]);

    $service = new EhrisIntegrationService;
    $service->syncTravelOrders();

    expect($service->lastSyncStats['error'])->toContain('HTTP 401');
});
