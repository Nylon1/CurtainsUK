import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { romanCurrentPriceReady, expectedSignIn } from './monitor-shopping-probes.mjs';

const origin = process.env.CURTAINSUK_SMOKE_ORIGIN || 'https://www.curtainsuk.com';
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
const routes = [
  ['Home', '/'],
  ['Browse fabrics', '/pages/fabric-library'],
  ['Curtain style', '/pages/fabric-library?view=curtain-style'],
  ['Fabric profile and Making Studio', '/pages/fabric/sdg-f1325-02-abeja-ivory?makingStep=1#cuk-making-studio'],
  ['Shop by window', '/pages/solve-my-window'],
  ['Curtain configurator and price', '/pages/curtain-visualiser'],
  ['Room visualiser', '/pages/room-visualiser', 'room-visualiser'],
  ['Design My Home cart', '/pages/build-my-rooms'],
  ['Cushion studio', '/pages/cushion-studio', 'cushion-studio'],
  ['Smart track studio', '/pages/smart-track-studio', 'smart-track'],
  ['Smart track motors', '/pages/smart-track-motors', 'smart-track'],
  ['Smart track fitting', '/pages/smart-track-fitting-guide', 'smart-track'],
  ['Beyond Windows', '/pages/curtains-beyond-windows', 'beyond-windows'],
  ['Hotel Design Studio', '/pages/hotel-design-studio', 'hotel-studio'],
  ['Hotel Studio guide', '/apps/curtainsuk-decision/hotel-studio/how-to-use.html'],
  ['Hanging guide', '/pages/how-to-hang-curtains', 'hanging'],
  ['How to fit', '/pages/how-to-fit'],
  ['How to use CurtainsUK', '/pages/how-to-use'],
  ['Roman landing', '/apps/curtainsuk-decision/roman/roman.html'],
  ['Roman shop and price', '/apps/curtainsuk-decision/roman/shop.html'],
  ['Roman measuring', '/apps/curtainsuk-decision/roman/measure.html'],
  ['Roman installation', '/apps/curtainsuk-decision/roman/install.html'],
  ['Fabric Intelligence', '/apps/curtainsuk-decision/consultation?experience=premium&entry=match'],
  ['Guided Fabric Intelligence', '/apps/curtainsuk-decision/consultation?experience=premium&entry=guided'],
  ['Photo analysis entry', '/apps/curtainsuk-decision/consultation?experience=premium&entry=match#your-reference'],
  ['Meet AI advisers', '/pages/meet-our-team'],
  ['Guided measure', '/pages/how-to-measure'],
  ['Fabric samples', '/pages/samples'],
  ['Contact support', '/pages/contact-us'],
  ['Site search', '/search'],
  ['Shopify sample', '/products/fabric-sample'],
  ['Shopify cart', '/cart'],
];

const browser = await chromium.launch({ headless: true, ...(browserPath ? { executablePath: browserPath } : {}) });
const context = await browser.newContext({ viewport: { width: 1365, height: 800 } });
const results = [];
async function waitForToolFrame(page, slug) {
  const path = `/apps/curtainsuk-decision/${slug}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const frame = page.frames().find(candidate =>
      candidate !== page.mainFrame() && candidate.url().includes(path));
    if (frame) return frame;
    await page.waitForTimeout(250);
  }
  return null;
}

try {
  for (const [name, route, embedded] of routes) {
    const page = await context.newPage();
    const failures = [];
    page.on('pageerror', error => {
      const stack = String(error.stack || '');
      if (/curtainsuk-|\/apps\/curtainsuk-decision\//i.test(stack) && !/shop_events_listener/i.test(stack))
        failures.push('first-party browser exception');
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin === origin && response.status() >= 500 &&
          (/^\/apps\/curtainsuk-decision\//.test(url.pathname) || /^\/pages\//.test(url.pathname)))
        failures.push(`HTTP ${response.status()} ${url.pathname}`);
    });
    try {
      const response = await page.goto(new URL(route, origin).href, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      if (response?.status() !== 200) failures.push(`page HTTP ${response?.status() ?? 'no response'}`);
      const body = (await page.locator('body').innerText({ timeout: 10_000 })).trim();
      if (body.length < 40) failures.push('blank or nearly blank page');
      if (/^(?:404|not found|application error)$/i.test(body.slice(0, 40))) failures.push('error page');
      if (embedded) {
        const tool = await waitForToolFrame(page, embedded);
        if (!tool)
          failures.push(`${embedded} frame did not load within 15 seconds`);
        else if (route === '/pages/smart-track-studio') {
          await tool.locator('canvas').first().waitFor({ state: 'attached', timeout: 10_000 });
          await tool.waitForFunction(() => /YOUR TRACK · INCLUDES VAT\s*£[\d,.]+/.test(document.body.innerText),
            undefined, { timeout: 10_000 });
          const content = await tool.locator('body').innerText();
          if (!/YOUR TRACK · INCLUDES VAT\s*£[\d,.]+/.test(content))
            failures.push('track price or interactive scene unavailable');
        }
      }
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name, route, status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  {
    const page = await context.newPage();
    const failures = [];
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      const linked = await page.locator('a[href]').evaluateAll(nodes => nodes.map(node => node.href));
      const known = new Set(routes.map(([, route]) => new URL(route, origin).pathname));
      for (const route of ['/apps/curtainsuk-decision/design-guide',
        '/apps/curtainsuk-decision/room-visualiser']) known.add(route);
      const toolRoute = path => /^\/pages\/(?:[a-z-]*(?:studio|visualiser)|solve-my-window|fabric-library|build-my-rooms|meet-our-team|samples|how-to-measure|how-to-use|how-to-fit|how-to-hang-curtains)$/.test(path)
        || /^\/apps\/curtainsuk-decision\/(?:consultation|roman\/[^/]+\.html|hotel-studio\/how-to-use\.html)$/.test(path);
      const unmonitored = [...new Set(linked.map(href => new URL(href, origin))
        .filter(url => url.origin === origin && toolRoute(url.pathname) && !known.has(url.pathname))
        .map(url => url.pathname))];
      if (unmonitored.length) failures.push(`unmonitored public tool links: ${unmonitored.join(', ')}`);
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: 'Home tool navigation coverage', route: '/',
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  for (const room of ['living', 'bedroom', 'lounge', 'office', 'bay']) {
    const page = await context.newPage();
    const failures = [];
    const route = `/apps/curtainsuk-decision/room-visualiser?room=${room}`;
    try {
      const response = await page.goto(new URL(route, origin).href,
        { waitUntil: 'domcontentloaded', timeout: 30_000 });
      if (response?.status() !== 200) failures.push(`page HTTP ${response?.status() ?? 'no response'}`);
      const selected = await page.evaluate(async () => {
        const initial = await Promise.race([window.visualiserInitial,
          new Promise(resolve => setTimeout(() => resolve(null), 15_000))]);
        return { ready: initial?.record?.orderReady === true,
          make: document.querySelector('#selected-make')?.getAttribute('href') || '',
          profile: document.querySelector('#selected-profile')?.getAttribute('href') || '' };
      });
      if (!selected.ready || !selected.make.startsWith(origin))
        failures.push('default fabric is not currently orderable');
      if (selected.profile && !selected.profile.startsWith(origin))
        failures.push('fabric profile leaves the storefront');
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: `${room} room default`, route,
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  for (const [topic, title] of [
    ['colour-palettes', 'Understanding colour palettes'], ['undertones', 'Warm and cool undertones'],
    ['tonal-complement-contrast', 'Tonal, complement and contrast'],
    ['60-30-10', 'The 60–30–10 principle'], ['pattern-scale', 'Choosing pattern and scale'],
    ['light-and-colour', 'How room light changes colour'],
  ]) {
    const page = await context.newPage();
    const failures = [];
    const route = `/apps/curtainsuk-decision/design-guide?topic=${topic}`;
    try {
      const response = await page.goto(new URL(route, origin).href,
        { waitUntil: 'domcontentloaded', timeout: 30_000 });
      if (response?.status() !== 200 || new URL(page.url()).origin !== origin)
        failures.push('guide did not stay on storefront');
      if ((await page.locator('h1').first().innerText()) !== title)
        failures.push('guide content did not match its topic');
      for (const label of ['Browse fabrics', 'Order fabric samples', 'Continue Fabric Intelligence']) {
        const href = await page.getByRole('link', { name: label }).getAttribute('href');
        if (!href || new URL(href, origin).origin !== origin) failures.push('guide onward link leaves storefront');
      }
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: `Design Library ${topic}`, route,
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  {
    const page = await context.newPage();
    const failures = [];
    const route = '/pages/fabric/sdg-f1325-02-abeja-ivory';
    try {
      await page.goto(new URL(route, origin).href, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.locator('[data-cuk-canonical-fabric-detail] [data-sample]').first()
        .waitFor({ state: 'visible', timeout: 15_000 });
      if (await page.locator('[data-cuk-canonical-fabric-detail] [data-sample]').first().isDisabled())
        failures.push('sample action unavailable');
      const prepared = await page.evaluate(async () => {
        const response = await fetch('/apps/curtainsuk-decision/sample-order', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fabricId: 'sdg-f1325-02' }) });
        const data = await response.json();
        return { status: response.status, purchaseEnabled: data.purchaseEnabled,
          priceMinor: data.priceMinor, variantId: data.variantId };
      });
      if (prepared.status !== 200 || prepared.purchaseEnabled !== true
        || !Number.isSafeInteger(prepared.priceMinor) || prepared.priceMinor < 1
        || !Number.isSafeInteger(prepared.variantId))
        failures.push('sample preparation is not purchasable');
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: 'Fabric sample preparation', route,
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 780 }]) {
    const compactContext = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await compactContext.newPage();
    const failures = [];
    const browse = '/pages/fabric-library?view=browse-fabrics';
    try {
      await page.goto(new URL(browse, origin).href, { waitUntil: 'domcontentloaded' });
      await page.locator('input[name="query"]').fill('Abeja Ivory');
      const priceLink = page.getByRole('link', { name: 'Get a curtain price: Abeja in Ivory', exact: true });
      // A keyboard activation is a real shopper path and avoids consent UI occluding a scrolled card.
      await priceLink.press('Enter', { timeout: 20_000 });
      await page.waitForURL(url => url.pathname === '/pages/fabric/sdg-f1325-02-abeja-ivory'
        && url.hash === '#cuk-inline-curtain-quote');
      const panel = page.locator('#cuk-inline-curtain-quote');
      const form = panel.locator('.cuk-form');
      await form.locator('select[name="measurementBasis"]').selectOption('TRACK_WIDTH');
      await form.locator('input[name="widthCm"]').fill('180');
      await form.locator('input[name="dropCm"]').fill('220');
      await form.locator('select[name="heading"]').selectOption('PENCIL_PLEAT');
      await form.locator('select[name="lining"]').selectOption('STANDARD');
      await form.locator('select[name="construction"]').selectOption('PAIR');
      await form.locator('select[name="stackDirection"]').selectOption('SPLIT');
      await panel.locator('[data-cuk-result-price][data-cuk-exact-price-minor]:not([data-cuk-exact-price-minor=""])')
        .waitFor({ state: 'attached', timeout: 20_000 });
      const add = panel.getByRole('button', { name: 'Add to my order' });
      if (!(await add.isVisible()) || !(await add.isEnabled())) failures.push('priced quote cannot be added to an order');
      const dimensions = await panel.locator('[data-cuk-summary-dimensions]').textContent();
      if (!dimensions?.includes('180 cm width × 220 cm drop')) failures.push('priced quote dimensions do not match');
    } catch (error) { failures.push(String(error.message).slice(0, 220)); }
    finally { await compactContext.close(); }
    results.push({ name: `Curtain live compact price (${viewport.width}px)`, route: browse,
      status: failures.length ? 'FAIL' : 'PASS', failures });
  }
  {
    const page = await context.newPage();
    const failures = [];
    try {
      await page.goto(new URL('/apps/curtainsuk-decision/roman/shop.html', origin).href,
        { waitUntil: 'domcontentloaded' });
      await page.locator('#fabric-search').fill('Abeja Ivory');
      await page.locator('#fabric-search').press('Enter');
      const fabric = page.locator('.fabric-card[data-fabric="sdg-f1325-02"]');
      await fabric.waitFor({ timeout: 20_000 });
      await page.locator('#width').fill('140');
      await page.locator('#drop').fill('140');
      await fabric.click();
      await page.waitForFunction(romanCurrentPriceReady,
        undefined, { timeout: 20_000 });
      const body = await page.locator('body').innerText();
      if (await page.locator('#width').inputValue() !== '140' || await page.locator('#drop').inputValue() !== '140'
        || !body.includes('full Evans kit') || !(await page.locator('#add-to-cart').isEnabled()))
        failures.push('Roman price lacks dimensions or complete kit');
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: 'Roman live price', route: '/apps/curtainsuk-decision/roman/shop.html',
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  {
    const page = await context.newPage();
    const failures = [];
    try {
      await page.goto(new URL('/pages/fabric-library?view=browse-fabrics', origin).href,
        { waitUntil: 'domcontentloaded' });
      await page.getByRole('link', { name: /Find my fabric direction/i }).click({ timeout: 15_000 });
      await page.waitForURL(url => url.pathname === '/apps/curtainsuk-decision/consultation');
      const errorMessage = page.locator('main').getByText(/temporarily unavailable/i);
      const start = page.getByRole('button', { name: 'Start with my style', exact: true });
      await errorMessage.or(start).first().waitFor({ timeout: 20_000 });
      if (await errorMessage.isVisible()) throw new Error('Fabric Intelligence opened but the consultation session did not initialise');
      await start.click();
      await page.getByRole('heading', { name: 'What matters most from your curtains?', exact: true })
        .waitFor({ timeout: 20_000 });
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: 'Fabric Intelligence consultation entry', route: '/pages/fabric-library',
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  for (const adviser of ['jane', 'james', 'noah', 'natalie', 'ben']) {
    const page = await context.newPage();
    const failures = [];
    try {
      await page.goto(new URL('/pages/meet-our-team', origin).href, { waitUntil: 'domcontentloaded' });
      await page.locator(`[data-advisory-open][data-adviser="${adviser}"]:visible`).first().click();
      await page.locator('[data-advisory-skip]').click();
      const dialog = page.locator('[data-advisory-dialog]');
      const content = await dialog.innerText();
      if (!await dialog.evaluate(node => node.open) ||
          !content.toLowerCase().includes(adviser) ||
          !content.includes('Sign in and consent'))
        failures.push('adviser sign-in boundary unavailable');
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: `${adviser} adviser boundary`, route: '/pages/meet-our-team',
      status: failures.length ? 'FAIL' : 'PASS', failures });
    await page.close();
  }
  for (const service of ['jane', 'specialists']) {
    const route = `/apps/curtainsuk-decision/${service}`;
    const failures = [];
    try {
      await expectedSignIn(context.request, new URL(route, origin).href);
    } catch (error) { failures.push(String(error.message).slice(0, 160)); }
    results.push({ name: `${service} expected sign in`, route,
      status: failures.length ? 'FAIL' : 'PASS', failures });
  }
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true,
    deviceScaleFactor: 1 });
  try {
    for (const [name, route, embedded] of [
      ['Home', '/'], ['Curtain configurator', '/pages/curtain-visualiser'],
      ['Roman shop', '/apps/curtainsuk-decision/roman/shop.html'],
      ['Cushion studio', '/pages/cushion-studio', 'cushion-studio'],
      ['Smart track studio', '/pages/smart-track-studio', 'smart-track'],
      ['Room visualiser', '/pages/room-visualiser', 'room-visualiser'],
      ['Shopping cart', '/pages/build-my-rooms'],
    ]) {
      const page = await mobile.newPage();
      const failures = [];
      try {
        const response = await page.goto(new URL(route, origin).href,
          { waitUntil: 'domcontentloaded', timeout: 30_000 });
        if (response?.status() !== 200) failures.push(`page HTTP ${response?.status() ?? 'no response'}`);
        if ((await page.locator('body').innerText()).trim().length < 40) failures.push('blank page');
        if (embedded) {
          if (!await waitForToolFrame(page, embedded))
            failures.push('mobile tool frame did not load within 15 seconds');
        }
      } catch (error) { failures.push(String(error.message).slice(0, 160)); }
      results.push({ name: `Mobile ${name}`, route, status: failures.length ? 'FAIL' : 'PASS', failures });
      await page.close();
    }
  } finally { await mobile.close(); }
} finally { await browser.close(); }

for (const result of results) console.log(`${result.status} ${result.name} ${result.route}${result.failures.length ? `: ${result.failures.join('; ')}` : ''}`);
console.log(`Checked ${results.length} critical public journeys; ${results.filter(result => result.status === 'FAIL').length} failed.`);
writeFileSync('customer-journey-monitor.json', JSON.stringify({ schema: 1,
  checkedAt: new Date().toISOString(), checks: results.map(({ name, route, status, failures }) => ({
    name, route, status, reason: failures.length ? failures.join('; ').slice(0, 240) : null,
  })) }, null, 2));
if (results.some(result => result.status === 'FAIL')) process.exitCode = 1;
