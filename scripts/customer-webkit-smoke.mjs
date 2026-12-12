import { webkit } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = process.env.CURTAINSUK_SMOKE_ORIGIN || 'https://www.curtainsuk.com';
const browser = await webkit.launch({ headless: true });
const checks = [];
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    // Monitoring must not create customer analytics or mutate shopping state.
    await context.route('**/apps/curtainsuk-decision/journey', route => route.fulfill({ status: 204 }));
    if (process.env.CURTAINSUK_THEME_ASSET_DIR) for (const file of ['curtainsuk-profile-availability.js', 'customer-journey.js', 'curtainsuk-storefront.js']) {
      await context.route(`**/assets/${file}*`, route => route.fulfill({
        contentType: 'text/javascript', path: join(process.env.CURTAINSUK_THEME_ASSET_DIR, file),
      }));
    }
    for (const [id, name, route, selector] of [
      ['browse', 'Fabric browsing', '/pages/fabric-library?view=browse-fabrics', '[data-cuk-fabric-grid] article'],
      ['availability', 'Curtain price and availability', '/pages/fabric/sdg-f1325-02-abeja-ivory', '[data-cuk-make-curtains][href]'],
      ['cushions', 'Cushion studio', '/apps/curtainsuk-decision/cushion-studio/', 'body'],
      ['tracks', 'Track studio', '/apps/curtainsuk-decision/smart-track/', 'body'],
    ]) {
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const failures = [];
      let injected = 0;
      if (id === 'availability' && process.env.CURTAINSUK_TEST_RECOVERY === '1') {
        await page.route(url => url.pathname === '/apps/curtainsuk-decision/catalog' && url.searchParams.get('browseGuide') === '1' && url.searchParams.get('fabric') === 'sdg-f1325-02', route => ++injected <= 2
          ? route.fulfill({ status: 512, contentType: 'text/plain', headers: { 'X-CurtainsUK-Preview-Fault': '1' }, body: 'Preview fault injection' }) : route.continue());
      }
      page.on('response', response => {
        if (process.env.CURTAINSUK_TEST_RECOVERY === '1' && response.headers()['x-curtainsuk-preview-fault'] === '1') return;
        if (new URL(response.url()).pathname === '/apps/curtainsuk-decision/catalog' && response.status() >= 500)
          failures.push(`Catalogue HTTP ${response.status()}`);
      });
      try {
        const response = await page.goto(new URL(route, origin).href, { waitUntil: 'domcontentloaded' });
        if (!response?.ok()) throw Error(`Page HTTP ${response?.status()}`);
        if (id === 'availability' && process.env.CURTAINSUK_TEST_RECOVERY === '1') {
          const retry = page.getByRole('button', { name: 'Try again', exact: true }).first();
          await retry.waitFor({ state: 'visible' });
          if (await page.locator('[data-cuk-make-curtains][href]').count()) throw Error('Failed availability enabled ordering');
          await retry.click();
        }
        await page.locator(selector).first().waitFor({ state: 'visible' });
        if (id === 'browse') {
          await page.locator('input[name="query"]').fill('Abeja Ivory');
          await page.getByRole('link', { name: 'Get a curtain price: Abeja in Ivory', exact: true }).waitFor();
        }
        if (id === 'availability') {
          const href = await page.locator(selector).first().getAttribute('href');
          if (!href?.includes('sdg-f1325-02') && href !== '#cuk-inline-curtain-quote') throw Error('Incorrect fabric destination');
          const panel = page.locator('#cuk-inline-curtain-quote');
          await panel.scrollIntoViewIfNeeded();
          const form = panel.locator('.cuk-form');
          await form.locator('select[name="measurementBasis"]').selectOption('TRACK_WIDTH');
          await form.locator('input[name="widthCm"]').fill('180');
          await form.locator('input[name="dropCm"]').fill('220');
          await form.locator('select[name="heading"]').selectOption('PENCIL_PLEAT');
          await form.locator('select[name="lining"]').selectOption('STANDARD');
          await form.locator('select[name="construction"]').selectOption('PAIR');
          await form.locator('select[name="stackDirection"]').selectOption('SPLIT');
          await panel.locator('[data-cuk-result-price][data-cuk-exact-price-minor]:not([data-cuk-exact-price-minor=""])')
            .waitFor({ state: 'attached' });
          if (!(await panel.getByRole('button', { name: 'Add to my order' }).isEnabled())) throw Error('Live price unavailable');
        }
        if (['tracks', 'cushions'].includes(id)) {
          await page.locator('canvas').first().waitFor({ state: 'attached' });
          if ((await page.locator('body').innerText()).trim().length < 150) throw Error('Tool content missing');
        }
      } catch (error) { failures.push(String(error.message).slice(0, 180) + (process.env.CURTAINSUK_TEST_RECOVERY === '1' ? ` (injected: ${injected})` : '')); }
      checks.push({ id: `webkit-${id}-${viewport.width}`, name: `WebKit ${name} ${viewport.width}px`,
        route: new URL(route, origin).pathname, status: failures.length ? 'FAIL' : 'PASS', failures });
      console.log(`${checks.at(-1).status}: ${checks.at(-1).name}${failures.length ? ': ' + failures.join('; ') : ''}`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  writeFileSync('customer-webkit-monitor.json', JSON.stringify({ schema: 1, checks }, null, 2));
}
if (checks.length !== 8 || checks.some(check => check.status === 'FAIL')) process.exitCode = 1;
