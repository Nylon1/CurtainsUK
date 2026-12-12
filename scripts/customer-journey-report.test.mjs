import { runInNewContext } from 'node:vm';
import { romanCurrentPriceReady, expectedSignIn } from './monitor-shopping-probes.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { monitorHealth, parseMonitorReport } from '../lib/storefront/synthetic-monitor.ts';

const script = fileURLToPath(new URL('./customer-journey-report.mjs', import.meta.url));
const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { encoding: 'utf8' }).trim();
const scan = (status = 'PASS') => ({ schema: 1, checks: [
  { name: 'Curtain live price', route: '/pages/curtain-visualiser', status,
    reason: status === 'FAIL' ? 'no usable live curtain price' : null },
] });

function report(env = {}, source, webkit) {
  const cwd = mkdtempSync(join(tmpdir(), 'curtainsuk-monitor-report-'));
  try {
    writeFileSync(join(cwd, 'customer-monitor-started-at.txt'), new Date().toISOString());
    if (source !== undefined) writeFileSync(join(cwd, 'customer-journey-monitor.json'), JSON.stringify(source));
    if (webkit !== undefined) writeFileSync(join(cwd, 'customer-webkit-monitor.json'), JSON.stringify(webkit));
    execFileSync(process.execPath, [script], { cwd, env: { ...process.env,
      GIT_DIR: gitDir, GITHUB_RUN_ID: '43055714384', GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: 'a'.repeat(40),
      DEPENDENCY_OUTCOME: 'success', BROWSER_OUTCOME: 'success', SCAN_OUTCOME: 'success',
      CONTRACT_OUTCOME: 'success', SITEMAP_OUTCOME: 'success', ...env,
    } });
    return parseMonitorReport(JSON.parse(readFileSync(join(cwd, 'customer-journey-report.json'), 'utf8')));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('browser setup failure reports unavailable coverage and preserves a passing checkout suite', () => {
  const result = report({ BROWSER_OUTCOME: 'failure', SCAN_OUTCOME: 'skipped', SITEMAP_OUTCOME: 'skipped' });
  assert.equal(result.checks.find(row => row.id === 'checkout-contracts').status, 'PASS');
  const failed = result.checks.filter(row => row.status === 'FAIL');
  assert.equal(failed.length, 2);
  assert.ok(failed.every(row => row.feature === 'BACKEND' && row.reason === 'MONITOR_BROWSER_SETUP_FAILED'));
});

test('the incident from run 43055714384 does not claim skipped checkout assertions failed', () => {
  const result = report({ BROWSER_OUTCOME: 'failure', SCAN_OUTCOME: 'skipped',
    CONTRACT_OUTCOME: 'skipped', SITEMAP_OUTCOME: 'skipped' });
  const checkout = result.checks.find(row => row.id === 'checkout-contracts');
  assert.equal(checkout.reason, 'MONITOR_CHECK_NOT_RUN');
  assert.match(checkout.name, /not run$/);
  assert.equal(checkout.status, 'FAIL');
});

test('dependency setup failure labels every unrun check as unavailable', () => {
  const result = report({ DEPENDENCY_OUTCOME: 'failure', BROWSER_OUTCOME: 'skipped',
    SCAN_OUTCOME: 'skipped', CONTRACT_OUTCOME: 'skipped', SITEMAP_OUTCOME: 'skipped' });
  assert.ok(result.checks.every(row => row.reason === 'MONITOR_DEPENDENCY_SETUP_FAILED'));
});

test('real journey and contract failures retain their customer-facing classifications', () => {
  const result = report({ SCAN_OUTCOME: 'failure', CONTRACT_OUTCOME: 'failure', SITEMAP_OUTCOME: 'failure' }, scan('FAIL'));
  assert.equal(result.checks.find(row => row.id === 'curtain-live-price').reason, 'PRICE_UNAVAILABLE');
  assert.equal(result.checks.find(row => row.id === 'checkout-contracts').reason, 'CHECKOUT_CONTRACT_FAILED');
  assert.equal(result.checks.find(row => row.id === 'checkout-contracts').feature, 'CHECKOUT');
  assert.equal(result.checks.find(row => row.id === 'catalogue-links').reason, 'LINK_SCAN_FAILED');
});

test('missing or empty scan output cannot report healthy coverage', () => {
  for (const source of [undefined, { schema: 1, checks: [] }]) {
    const result = report({}, source);
    assert.equal(result.checks.find(row => row.id === 'public-journeys').reason, 'MONITOR_OUTPUT_MISSING');
  }
});

test('skipped scans ignore leftover output and do not invent a successful scan', () => {
  const result = report({ SCAN_OUTCOME: 'skipped' }, scan());
  assert.equal(result.checks.find(row => row.id === 'public-journeys').reason, 'MONITOR_CHECK_NOT_RUN');
  assert.equal(result.checks.some(row => row.id === 'curtain-live-price'), false);
});

test('a later complete scan clears the missing-output incident', () => {
  const failed = report({ BROWSER_OUTCOME: 'failure', SCAN_OUTCOME: 'skipped', SITEMAP_OUTCOME: 'skipped' });
  const recovered = report({}, scan());
  const stored = report => ({ run_id: report.runId, attempt: report.attempt,
    started_at: report.startedAt, completed_at: report.completedAt, expected_next_at: report.expectedNextAt,
    workflow_sha: report.workflowSha, source_sha: report.sourceSha,
    deployment_sha: report.sourceSha, deployment_id: 'dpl_test', report });
  const health = monitorHealth([stored(failed), stored(recovered)]);
  assert.equal(health.state, 'HEALTHY');
  assert.equal(health.incidents.length, 0);
});

test('renamed coverage reconciles old incidents only when every replacement is present', () => {
  const rows = [
    { name: 'Curtain live compact price (1366px)', route: '/pages/fabric-library', status: 'PASS' },
    { name: 'Curtain live compact price (390px)', route: '/pages/fabric-library', status: 'PASS' },
    { name: 'Fabric Intelligence consultation entry', route: '/pages/fabric-library', status: 'PASS' },
  ];
  const result = report({}, { schema: 1, checks: rows });
  assert.equal(result.checks.find(row => row.id === 'curtain-live-price').status, 'PASS');
  assert.equal(result.checks.find(row => row.id === 'naila-fiona-entry').status, 'PASS');
  const incomplete = report({}, { schema: 1, checks: rows.slice(0, 1) });
  assert.equal(incomplete.checks.some(row => row.id === 'curtain-live-price'), false);
  const failed = report({}, { schema: 1, checks: rows.map((row, i) => i === 1 ? { ...row, status: 'FAIL', failures: ['price unavailable'] } : row) });
  assert.equal(failed.checks.find(row => row.id === 'curtain-live-price').status, 'FAIL');
});

test('missing WebKit output cannot masquerade as passing browser coverage', () => {
  const result = report({ WEBKIT_OUTCOME: 'success' }, scan());
  assert.equal(result.checks.find(row => row.id === 'webkit-coverage').status, 'FAIL');
});

test('complete WebKit results report browser failures and preserve critical price coverage', () => {
  const checks = Array.from({ length: 8 }, (_, i) => ({ id: `webkit-shopping-${i}`,
    name: 'WebKit Curtain price', route: '/pages/fabric-library', status: i === 1 ? 'FAIL' : 'PASS' }));
  const result = report({ WEBKIT_OUTCOME: 'failure' }, scan(), { schema: 1, checks });
  assert.equal(result.checks.find(row => row.id === 'webkit-shopping-1').severity, 'CRITICAL');
  assert.equal(result.checks.find(row => row.id === 'webkit-shopping-1').status, 'FAIL');
  assert.equal(result.checks.find(row => row.id === 'webkit-coverage').status, 'FAIL');
  const incomplete = report({ WEBKIT_OUTCOME: 'success' }, scan(), { schema: 1, checks: checks.slice(0, 1) });
  assert.equal(incomplete.checks.find(row => row.id === 'webkit-coverage').status, 'FAIL');
});

test('Roman monitor checks the current amount rather than heading copy or a former price', () => {
  for (const [value, expected] of [['£240', true], ['£240.00', true], ['£1,240.00', true], ['£0.00', false], ['Calculating…', false], ['Price to confirm', false], ['—', false]]) {
    const ready = runInNewContext(`(${romanCurrentPriceReady})()`, { document: { querySelector(selector) {
      assert.equal(selector, '#price'); return { textContent: value };
    } } });
    assert.equal(ready, expected);
  }
});
const response = (status, text) => ({ status: () => status, text: async () => text });
test('sign-in probe recovers once from an upstream failure without accepting a wrong boundary', async () => {
  let count = 0;
  const post = async (_url, options) => {
    assert.deepEqual(options.data, {});
    return ++count === 1 ? response(512, '') : response(401, '{"error":"CUSTOMER_SIGN_IN_REQUIRED"}');
  };
  await expectedSignIn({ post }, 'https://example.test/jane', async () => {});
  assert.equal(count, 2);
  for (const result of [response(200, '{}'), response(401, ''), response(401, '{"error":"DIFFERENT"}')])
    await assert.rejects(expectedSignIn({ post: async () => result }, 'https://example.test/jane', async () => {}));
});
