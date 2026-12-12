// A canonical profile may outlive a stock change. Recheck the same governed
// retail projection used by Browse Fabrics before enabling any curtain link.
(() => {
  'use strict';
  const validFabric = /^[A-Za-z0-9][A-Za-z0-9-]{0,149}$/;
  const loadedAssets = new Map();
  function quoteAsset(documentSource, file, selector, preferred) {
    const attr = selector === 'script[src]' ? 'src' : 'href';
    const paths = [...documentSource.querySelectorAll(selector)].map(node=>node.getAttribute(attr));
    if (preferred) paths.unshift(preferred);
    const address = paths.map(path => new URL(path,location.origin))
      .find(url => url.origin === location.origin && url.pathname.startsWith('/cdn/shop/') && url.pathname.endsWith('/assets/' + file));
    if (!address) return Promise.reject(Error('Quote asset not found'));
    if (!loadedAssets.has(file)) {
      const existing = [...document.querySelectorAll(selector)].some(node => node[attr] === address.href);
      if (existing) return Promise.resolve();
      loadedAssets.set(file,new Promise((resolve,reject) => {
        const element = document.createElement(attr === 'src' ? 'script' : 'link');
        element[attr] = address.href;
        if (attr === 'href') element.rel = 'stylesheet';
        element.onload = resolve;
        element.onerror = reject;
        document.head.append(element);
      }));
    }
    return loadedAssets.get(file);
  }
  function compactQuote(root, links, id, anchor = '.cuk-profile__purchase') {
    if (!validFabric.test(id) || !links.length || root.querySelector('#cuk-inline-curtain-quote')) return;
    const params = new URLSearchParams(location.search);
    const windowType = params.get('window');
    const fragment = new URLSearchParams(location.hash.slice(1));
    if ((windowType && windowType !== 'standard-window') || params.get('layout') === 'steps'
      || ['order_item','room_id','rooms_new'].some(key=>params.has(key))
      || fragment.has('cuk_review') || fragment.has('cuk_token')) return;
    // Keep existing configuration and staff review resumes on their original surface.
    try { if (sessionStorage.getItem('curtainsuk_staging_review_resume_v1')) return; }
    catch { /* Storage restrictions should not prevent opening a new quote. */ }
    const purchase = root.querySelector(anchor);
    if (!purchase) return;
    const panel = document.createElement('section');
    panel.id = 'cuk-inline-curtain-quote';
    panel.setAttribute('aria-label','Get a curtain price on this page');
    panel.tabIndex = -1;
    const path = new URL('/pages/curtain-visualiser',location.origin);
    for (const [key,value] of Object.entries({fabric:id,window:'standard-window',layout:'quick',density:'compact'})) path.searchParams.set(key,value);
    try {
      const previous = new URL(params.get('returnTo') || '',location.origin);
      if (previous.origin === location.origin && previous.pathname === '/pages/fabric-library' && previous.searchParams.get('view') === 'browse-fabrics') {
        path.searchParams.set('returnTo',previous.pathname + previous.search);
      }
    } catch { /* The quote provides a safe Browse Fabrics fallback. */ }
    const fallback = document.createElement('a');
    fallback.href = path.href;
    fallback.textContent = 'Open the curtain price form on its own';
    fallback.className = 'cuk-profile__button cuk-profile__button--secondary';
    panel.append(fallback);
    purchase.after(panel);
    for (const link of links) link.href = '#cuk-inline-curtain-quote';
    let work, observer, frame = 0;
    const siteHeader = document.querySelector('.section-cuk-header') || document.querySelector('.shopify-section-header-sticky');
    const syncViewport = () => {
      frame = 0;
      if (!panel.isConnected) {
        window.removeEventListener('scroll',scheduleViewport);
        window.removeEventListener('resize',scheduleViewport);
        sizing?.disconnect();
        return;
      }
      const rect = panel.getBoundingClientRect();
      panel.toggleAttribute('data-cuk-quote-in-view',rect.bottom > 44 && rect.top < innerHeight - 44);
    };
    const scheduleViewport = () => { if (!frame) frame = requestAnimationFrame(syncViewport); };
    const sizing = window.ResizeObserver ? new ResizeObserver(scheduleViewport) : null;
    sizing?.observe(panel);
    if (siteHeader) sizing?.observe(siteHeader);
    window.addEventListener('scroll',scheduleViewport,{passive:true});
    window.addEventListener('resize',scheduleViewport);
    scheduleViewport();

    function jumpToQuote() {
      // Switch off the overlapping bars before calculating the anchor offset.
      panel.setAttribute('data-cuk-quote-in-view','');
      const sticky = siteHeader && ['sticky','fixed'].includes(getComputedStyle(siteHeader).position);
      const inset = sticky ? siteHeader.getBoundingClientRect().height : 0;
      window.scrollBy({top:panel.getBoundingClientRect().top - inset - 8,behavior:'instant'});
      scheduleViewport();
    }

    function load() {
      observer?.disconnect();
      if (!work) work = mount();
      return work;
    }
    // Fabric information remains lightweight until the shopper reaches the quote.
    for (const link of links) link.addEventListener('click',event=>{
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== '#cuk-inline-curtain-quote') history.pushState(history.state,'','#cuk-inline-curtain-quote');
      panel.focus({preventScroll:true});
      jumpToQuote();
      load();
    });
    if (location.hash === '#cuk-inline-curtain-quote') {
      jumpToQuote();
      load();
    } else if (window.IntersectionObserver) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry=>entry.isIntersecting)) load();
      },{rootMargin:'200px'});
      observer.observe(panel);
    } else load();
    async function mount() {
      try {
        const response = await fetch(path.href,{credentials:'same-origin',cache:'no-cache'});
        if (!response.ok || new URL(response.url).origin !== location.origin) throw Error('Quote section unavailable');
        const source = new DOMParser().parseFromString(await response.text(),'text/html');
        const section = source.querySelector('section[data-cuk-configurator]');
        if (!section?.querySelector('form.cuk-form')) throw Error('Quote controls missing');
        const node = document.importNode(section,true);
        node.querySelectorAll('script').forEach(script=>script.remove());
        node.dataset.cukInlineFabric = id;
        await Promise.all(['curtainsuk-storefront.css','curtainsuk-premium.css',
          ...(node.dataset.roomsEnabled === 'true' ? ['curtainsuk-rooms.css'] : [])].map(file=>quoteAsset(source,file,'link[rel="stylesheet"][href]',
            file === 'curtainsuk-premium.css' ? root.dataset.quoteCss : undefined)));
        const script = file=>quoteAsset(source,file,'script[src]');
        if (node.dataset.roomsEnabled === 'true' && !window.CurtainsUKRoomsFlow) await script('curtainsuk-rooms.js');
        if (!window.CurtainsUKMtmConfigurator) await script('curtainsuk-mtm-configurator.js');
        if (!window.CurtainsUKConfiguratorPresentation) await script('curtainsuk-premium.js');
        if (!window.CurtainsUKConfigurator) await script('curtainsuk-storefront.js');
        panel.prepend(node);
        window.CurtainsUKConfiguratorPresentation.mount(node);
        await window.CurtainsUKConfigurator.mount(node);
        if (location.hash === '#cuk-inline-curtain-quote') jumpToQuote();
      } catch { /* The full quote link remains usable if assets cannot load. */ }
    }
  }

  async function readAvailability(id) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let retry = false;
      try {
        const response = await fetch('/apps/curtainsuk-decision/catalog?view=retail&browseGuide=1&fabric=' + encodeURIComponent(id), {
          credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: controller.signal,
        });
        if (!response.ok) {
          const retryAfter = response.headers.get('Retry-After');
          retry = response.status >= 500 && response.status <= 599
            || response.status === 429 && (retryAfter === null || /^\d+$/.test(retryAfter) && Number(retryAfter) <= 1);
          throw Error('Retail lookup unavailable');
        }
        return await response.json();
      } catch (error) {
        if (error.name === 'AbortError' || error instanceof TypeError) retry = true;
        if (attempt === 1 || !retry) throw error;
      } finally { clearTimeout(timeout); }
      await new Promise(resolve => setTimeout(resolve, 1000));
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
    const retries = [...statuses].map(status => {
      status.setAttribute('role', 'status');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cuk-profile__button cuk-profile__button--secondary';
      button.textContent = 'Try again';
      button.hidden = true;
      button.style.display = 'none';
      button.addEventListener('click', refresh);
      status.after(button);
      return button;
    });
    let busy = false;
    async function refresh() {
      if (busy) return;
      busy = true;
      retries.forEach(button => { button.hidden = true; button.style.display = 'none'; button.disabled = true; });
      setStatus('Checking fabric availability…');
      try {
        const result = await readAvailability(id);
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
        setStatus('Fabric availability could not be confirmed. Please try again.');
        retries.forEach(button => { button.hidden = false; button.style.display = ''; });
      } finally {
        busy = false;
        retries.forEach(button => { button.disabled = false; });
      }
    }
    await refresh();
  }
  // The legacy library detail has already checked the same exact retail fabric.
  window.CurtainsUKFabricQuote = { mountRetailDetail(root, fabric) {
    const params = new URLSearchParams(location.search);
    if (location.pathname !== '/pages/fabric-library' || params.get('view') !== 'browse-fabrics'
      || !fabric || fabric.id !== params.get('fabric') || fabric.orderReady !== true) return;
    compactQuote(root,[...root.querySelectorAll('a[data-cuk-curtain-price]')],fabric.id,'[data-cuk-retail-quote-anchor]');
  } };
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
