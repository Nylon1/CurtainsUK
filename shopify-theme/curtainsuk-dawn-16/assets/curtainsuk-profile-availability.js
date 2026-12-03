// A canonical profile may outlive a stock change. Recheck the same governed
// retail projection used by Browse Fabrics before enabling any curtain link.
(() => {
  'use strict';
  const validFabric = /^[A-Za-z0-9][A-Za-z0-9-]{0,149}$/;
  function compactQuote(root, links, id) {
    const params = new URLSearchParams(location.search);
    if (params.get('density') !== 'compact') return;
    const purchase = root.querySelector('.cuk-profile__purchase');
    if (!purchase) return;
    const panel = document.createElement('section');
    panel.id = 'cuk-inline-curtain-quote';
    panel.setAttribute('aria-label','Get a curtain price on this page');
    panel.style.scrollMarginTop = 'var(--header-height, 8rem)';
    const path = new URL('/pages/curtain-visualiser',location.origin);
    for (const [key,value] of Object.entries({fabric:id,window:'standard-window',layout:'quick',density:'compact',embed:'fabric-detail'})) path.searchParams.set(key,value);
    try {
      const previous = new URL(params.get('returnTo') || '',location.origin);
      if (previous.origin === location.origin && previous.pathname === '/pages/fabric-library' && previous.searchParams.get('view') === 'browse-fabrics') {
        path.searchParams.set('returnTo',previous.pathname + previous.search);
      }
    } catch { /* The quote provides a safe Browse Fabrics fallback. */ }
    const fallback = document.createElement('a');
    const standalone = new URL(path.href);
    standalone.searchParams.delete('embed');
    fallback.href = standalone.href;
    fallback.textContent = 'Open the curtain price form on its own';
    fallback.className = 'cuk-profile__button cuk-profile__button--secondary';
    const frame = document.createElement('iframe');
    frame.title = 'Curtain price for ' + (root.querySelector('h1')?.textContent.trim() || 'this fabric');
    frame.loading = 'lazy';
    frame.style.cssText = 'display:block;width:100%;height:620px;border:0';
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow
        || event.data?.type !== 'curtainsuk-compact-quote-height') return;
      const height = event.data.height;
      if (Number.isSafeInteger(height) && height >= 200 && height <= 4500) frame.style.height = height + 'px';
    });
    // The existing Add to my order flow owns mutations. If it successfully
    // opens the storefront cart in the frame, show that cart at page level.
    frame.addEventListener('load', () => {
      try {
        const destination = new URL(frame.contentWindow.location.href);
        if (destination.origin === location.origin && destination.pathname === '/pages/build-my-rooms' && destination.searchParams.has('added')) {
          location.assign(destination.href);
        }
      } catch { /* A cross-origin frame must not navigate the parent. */ }
    });
    frame.src = path.href;
    panel.append(frame,fallback);
    purchase.after(panel);
    for (const link of links) link.href = '#cuk-inline-curtain-quote';
    if (location.hash === '#cuk-inline-curtain-quote') {
      requestAnimationFrame(() => panel.scrollIntoView({block:'start'}));
    }
  }

  async function check(root) {
    const id = root.dataset.fabricMasterId;
    const links = [...root.querySelectorAll('[data-cuk-make-curtains]')];
    const statuses = root.querySelectorAll('[data-cuk-curtain-status]');
    const setStatus = text => statuses.forEach(status => { status.textContent = text; });
    if (!validFabric.test(id || '') || !links.length) return;
    if (root.dataset.purchaseControlsEnabled !== 'true') {
      setStatus('Made-to-measure ordering is currently unavailable.');
      return;
    }
    try {
      const response = await fetch('/apps/curtainsuk-decision/catalog?view=retail&browseGuide=1&fabric=' + encodeURIComponent(id), {
        credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw Error('Retail lookup unavailable');
      const result = await response.json();
      if (result.fabric?.id !== id || result.fabric.orderReady !== true) {
        setStatus(window.CurtainsUKCurtainStock(result.fabric?.id === id ? result.fabric : null));
        return;
      }
      if (links.some(link => link.dataset.href !== '/pages/curtain-visualiser?fabric=' + id)) {
        throw Error('Curtain link identity mismatch');
      }
      for (const link of links) {
        const href = link.dataset.href;
        link.href = href;
        link.removeAttribute('aria-disabled');
        link.removeAttribute('tabindex');
      }
      setStatus(window.CurtainsUKCurtainStock(result.fabric));
      compactQuote(root,links,id);
    } catch {
      setStatus('Fabric stock could not be confirmed. Refresh to try again.');
    }
  }
  function scan(scope = document) {
    scope.querySelectorAll('[data-cuk-canonical-fabric-detail]').forEach(root => {
      if (root.dataset.cukCurtainChecked) return;
      root.dataset.cukCurtainChecked = 'true';
      check(root);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scan(), { once: true });
  else scan();
  document.addEventListener('shopify:section:load', event => scan(event.target));
})();
