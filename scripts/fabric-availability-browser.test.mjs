import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from '@playwright/test';

const source = readFileSync(new URL('../shopify-theme/curtainsuk-dawn-16/assets/curtainsuk-profile-availability.js', import.meta.url), 'utf8');
const fixture = `<style>.cuk-profile__button{display:inline-flex}</style><section data-cuk-canonical-fabric-detail data-fabric-master-id="pt-2031-116" data-purchase-controls-enabled="true">
<p data-cuk-curtain-status></p><a data-cuk-make-curtains data-href="/pages/curtain-visualiser?fabric=pt-2031-116" aria-disabled="true" tabindex="-1">Get a price</a>
<section id="cuk-inline-curtain-quote"></section></section>`;
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`${name}: availability recovery preserves exact-fabric ordering guards`, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const scenario of ['512-recovery', 'network-recovery', 'timeout-recovery', 'manual-recovery', '404', 'unavailable', 'wrong-fabric']) {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        let calls = 0;
        await page.route('https://availability.test/**', route => route.fulfill({ contentType: 'text/html', body: fixture }));
        await page.goto('https://availability.test/');
        await page.exposeFunction('availabilityCall', () => ++calls);
        await page.evaluate(({ scenario }) => {
          window.CurtainsUKCurtainStock = fabric => fabric?.orderReady ? 'Available' : 'Not currently available';
          window.fetch = async () => {
            const call = await window.availabilityCall();
            if (scenario === 'network-recovery' && call === 1) throw new TypeError('Failed to fetch');
            if (scenario === 'timeout-recovery' && call === 1) throw new DOMException('Timed out', 'AbortError');
            const status = scenario === '404' ? 404 : scenario === '512-recovery' && call === 1 ? 512
              : scenario === 'manual-recovery' && call <= 2 ? 503 : 200;
            return new Response(JSON.stringify({ fabric: { id: scenario === 'wrong-fabric' ? 'another-id' : 'pt-2031-116',
              orderReady: scenario !== 'unavailable' } }), { status, headers: { 'Content-Type': 'application/json' } });
          };
        }, { scenario });
        await page.addScriptTag({ content: source });
        const link = page.locator('[data-cuk-make-curtains]');
        const retry = page.getByRole('button', { name: 'Try again', exact: true });
        if (['512-recovery', 'network-recovery', 'timeout-recovery'].includes(scenario)) {
          await page.waitForFunction(() => document.querySelector('[data-cuk-make-curtains]').hasAttribute('href'));
          assert.equal(calls, 2);
          assert.equal(await retry.isVisible(), false);
        } else if (scenario === 'manual-recovery') {
          await retry.waitFor({ state: 'visible' });
          assert.equal(calls, 2);
          assert.equal(await link.getAttribute('href'), null);
          await retry.click();
          await page.waitForFunction(() => document.querySelector('[data-cuk-make-curtains]').hasAttribute('href'));
          assert.equal(calls, 3);
          assert.equal(await retry.isVisible(), false);
        } else {
          await page.waitForFunction(() => !document.querySelector('[data-cuk-curtain-status]').textContent.startsWith('Checking'));
          assert.equal(calls, 1);
          assert.equal(await link.getAttribute('href'), null);
          assert.equal(await link.getAttribute('aria-disabled'), 'true');
          assert.equal(await retry.isVisible(), scenario === '404');
        }
        await page.close();
      }
    } finally { await browser.close(); }
  });
}
