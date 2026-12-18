import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completedTenMinuteWindow, criticalGroups, criticalAlertNotification } from './critical-error-alert';

test('critical alert checks one completed ten-minute window', () => {
  const window = completedTenMinuteWindow(new Date('2026-11-07T12:25:03.000Z'));
  assert.deepEqual(window, { start: new Date('2026-11-07T12:10:00.000Z'),
    end: new Date('2026-11-07T12:20:00.000Z') });
});

test('service attention excludes successful diagnostic reports and alert delivery loops', () => {
  const groups = criticalGroups([
    { code: 'APP_PROXY_UNAVAILABLE', status: 503, route_path: '/api/staging/shopify-proxy/catalog' },
    { code: 'APP_PROXY_UNAVAILABLE', status: 503, route_path: '/api/staging/shopify-proxy/catalog' },
    { code: 'SMART_TRACK_SCENE_FAILED', status: 500, route_path: '/api/staging/shopify-proxy/smart-track' },
    { code: 'HOURLY_DIGEST_DELIVERY_FAILED', status: 500, route_path: '/api/cron/error-centre-digest' },
    { code: 'CRITICAL_ALERT_DELIVERY_FAILED', status: 500, route_path: '/api/cron/error-centre-digest' },
    { code: 'MONITOR_STALE_ALERT_FAILED', status: 500, route_path: '/api/cron/error-centre-digest' },
    { code: 'REQUEST_REJECTED', status: 429, route_path: '/api/staging/shopify-proxy/catalog' },
  ]);
  assert.deepEqual(groups, [{ code: 'APP_PROXY_UNAVAILABLE', path: '/api/staging/shopify-proxy/catalog', count: 2 }]);
});

test('repeated service failures keep an identical provider request throughout the day', () => {
  const group = { code: 'APP_PROXY_UNAVAILABLE', path: '/api/staging/shopify-proxy/catalog', count: 1 };
  const first = criticalAlertNotification(group, new Date('2026-12-18T01:25:00Z'));
  const repeated = criticalAlertNotification({ ...group, count: 100 }, new Date('2026-12-18T23:55:00Z'));
  assert.deepEqual(repeated, first);
  assert.ok(first.idempotencyKey.length < 256);
  assert.notEqual(criticalAlertNotification({ ...group, path: '/api/staging/shopify-proxy/price' },
    new Date('2026-12-18T01:25:00Z')).idempotencyKey, first.idempotencyKey);
  assert.notEqual(criticalAlertNotification(group, new Date('2026-12-19T01:25:00Z')).idempotencyKey,
    first.idempotencyKey);
});
