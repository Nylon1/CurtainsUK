// A canonical profile may outlive a stock change. Recheck the same governed
// retail projection used by Browse Fabrics before enabling any curtain link.
(() => {
  'use strict';
  const validFabric = /^[A-Za-z0-9][A-Za-z0-9-]{0,149}$/;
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
