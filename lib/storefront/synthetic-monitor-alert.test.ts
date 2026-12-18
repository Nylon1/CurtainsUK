import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monitorAttentionNotification } from './synthetic-monitor-alert';

const pass = { id: 'cushions', name: 'Cushion studio', route: '/pages/cushion-studio', status: 'PASS', reason: null };
const fail = { id: 'catalogue-links', name: 'Catalogue and page links', route: '/pages/fabric-library',
  status: 'FAIL', reason: 'LINK_SCAN_FAILED' };
const run = { run_id: 123, completed_at: '2026-12-18T01:00:00Z', expected_next_at: '2026-12-18T06:00:00Z',
  report: { checks: [pass] } };

test('healthy shopping checks send no routine email', () => {
  assert.equal(monitorAttentionNotification(run, new Date('2026-12-18T05:00:00Z')), null);
});

test('the same failed check set is deduplicated across reruns, order changes and stale transitions', () => {
  const failedRun = { ...run, report: { checks: [pass, fail] } };
  const first = monitorAttentionNotification(failedRun, new Date('2026-12-18T02:00:00Z'));
  const repeated = monitorAttentionNotification({ ...failedRun, run_id: 456,
    completed_at: '2026-12-18T03:00:00Z', report: { checks: [fail, pass] } },
    new Date('2026-12-18T23:00:00Z'));
  assert.deepEqual(repeated, first);
  assert.match(first!.text, /LINK_SCAN_FAILED/);
  assert.ok(!first!.text.includes('stopped reporting'));
  assert.notEqual(monitorAttentionNotification({ ...failedRun, report: { checks: [{ ...fail,
    reason: 'CATALOGUE_UNAVAILABLE' }] } }, new Date('2026-12-18T03:00:00Z'))!.idempotencyKey,
    first!.idempotencyKey);
});

test('an overdue healthy run sends one stable notice each day', () => {
  const first = monitorAttentionNotification(run, new Date('2026-12-18T07:00:00Z'));
  const repeated = monitorAttentionNotification(run, new Date('2026-12-18T23:00:00Z'));
  assert.deepEqual(repeated, first);
  assert.match(first!.subject, /stopped reporting/);
  assert.notEqual(monitorAttentionNotification(run, new Date('2026-12-19T07:00:00Z'))!.idempotencyKey,
    first!.idempotencyKey);
});
