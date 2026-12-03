(() => {
  if (window.__curtainsukPremiumReady) return;
  window.__curtainsukPremiumReady = true;
  document.querySelectorAll("[data-cuk-discovery]").forEach(section => {
    const query = new URLSearchParams(location.search);
    if (query.has("fabric")) section.hidden = true;
    section.querySelectorAll("[data-cuk-assisted-entry]").forEach(link => {
      const windowType = query.get("window");
      if (windowType && /^[a-z-]{1,60}$/.test(windowType)) {
        const target = new URL(link.href); target.searchParams.set("window", windowType); link.href = target.href;
      }
    });
  });

  const KEY = 'curtainsuk_hci_context_v1';
  const read = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      return null;
    }
  };
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has('cuk_hci')) {
    try {
      const raw = fragment.get('cuk_hci');
      if (raw.length > 12000) throw new Error('Context too large');
      const value = JSON.parse(raw);
      if (
        typeof value.sessionId === 'string' &&
        /^[a-f0-9-]{36}$/.test(value.sessionId) &&
        typeof value.profileSummary === 'string' &&
        value.profileSummary.length <= 4000
      ) {
        localStorage.setItem(
          KEY,
          JSON.stringify({
            sessionId: value.sessionId,
            profileSummary: value.profileSummary,
            fabricMasterId: String(value.fabricMasterId || '').slice(0, 100),
            supplierSku: String(value.supplierSku || '').slice(0, 100),
            strategyId: String(value.strategyId || '').slice(0, 100),
            refinementDigest: String(value.refinementDigest || '').slice(0, 100),
            commerceToken: String(value.commerceToken || '').slice(0, 2000),
            windowSlug: String(value.windowSlug || '').slice(0, 60),
            returnOrigin: location.origin,
          }),
        );
      }
    } catch {
      /* A malformed consultation context cannot change the curtain configuration. */
    }
    fragment.delete('cuk_hci');
    history.replaceState(
      history.state,
      '',
      `${location.pathname}${location.search}${fragment.size ? `#${fragment}` : ''}`,
    );
  }
  const context = read(KEY);
  if (context)
    document
      .querySelectorAll('[data-cuk-configurator]>.cuk-wrap,[data-cuk-fabric-browser]>.cuk-wrap')
      .forEach((root) => {
        const notice = document.createElement('aside');
        notice.className = 'cuk-journey-context';
        const text = document.createElement('p');
        text.textContent = `Your consultation · ${context.profileSummary}`;
        const link = document.createElement('a');
        link.textContent = 'Return to my shortlist';
        link.href = `/apps/curtainsuk-decision/consultation?experience=premium&session=${encodeURIComponent(context.sessionId)}`;
        const details = document.createElement('details'),
          summary = document.createElement('summary');
        summary.textContent = 'Your profile';
        details.append(summary, text);
        notice.append(link, details);
        root.prepend(notice);
      });
  const detailObserver = new MutationObserver(() => {
    const actions = document.querySelector('.cuk-fabric-detail__actions');
    if (!actions) return;
    detailObserver.disconnect();
    const head = document.querySelector('[data-cuk-fabric-browser] .cuk-section__head');
    if (head) head.hidden = true;
    const title = document.querySelector('.cuk-fabric-detail h2');
    if (title) {
      const h1 = document.createElement('h1');
      h1.innerHTML = title.innerHTML;
      title.replaceWith(h1);
    }
    const bar = document.createElement('div');
    bar.className = 'cuk-shell cuk-mobile-fabric-bar';
    const sample = actions.querySelector('[data-sample]'),
      make = actions.querySelector('a');
    if (sample) {
      const button = document.createElement('button');
      button.className = 'cuk-button cuk-button--secondary';
      button.textContent = 'Order a Sample';
      button.disabled = sample.disabled;
      button.onclick = () => sample.click();
      bar.append(button);
    }
    if (make) {
      const link = make.cloneNode(true);
      link.textContent = 'Get a curtain price';
      bar.append(link);
    }
    document.body.append(bar);
    new IntersectionObserver(([entry]) => {
      bar.hidden = entry.isIntersecting;
    }).observe(actions);
  });
  detailObserver.observe(document.body, { childList: true, subtree: true });
  if (new URLSearchParams(location.search).get('intent') === 'sample') {
    const sampleObserver = new MutationObserver(() => {
      const button = document.querySelector('[data-cuk-fabric-detail] [data-sample]');
      if (!button) return;
      sampleObserver.disconnect();
      if (!button.disabled) {
        button.click();
        const message = document.createElement('p');
        message.className = 'cuk-journey-context';
        message.textContent = 'Sample saved to your sample requests. Your consultation is kept for when you return.';
        button.after(message);
      }
      const url = new URL(location.href);
      url.searchParams.delete('intent');
      history.replaceState(history.state, '', url);
    });
    sampleObserver.observe(document.body, { childList: true, subtree: true });
  }
  const quickNode = (tag, name, content) => {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (content) node.textContent = content;
    return node;
  };

  function quickMeasure(root, form) {
    const basis = form.elements.measurementBasis, heading = form.elements.heading, windowType = form.elements.windowSlug;
    const host = form.querySelector('[data-cuk-measurement-basis]');
    const label = host?.querySelector('label');
    if (!basis || !heading || !windowType || !host || !label) return;
    const group = quickNode('div', 'cuk-quick-price__hardware');
    const help = quickNode('figure', 'cuk-quick-price__measure');
    const caption = quickNode('figcaption');
    const image = quickNode('div');
    image.setAttribute('aria-hidden', 'true');
    caption.setAttribute('aria-live', 'polite');
    help.append(image, caption);
    label.textContent = 'What will your curtains hang from?';
    label.id = basis.id + '-choices-label';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', label.id);
    basis.after(group, help);
    const options = new Map([['TRACK_WIDTH', 'Curtain track'], ['POLE_USABLE_WIDTH', 'Curtain pole']].map(([value, title]) => {
      const button = quickNode('button', 'cuk-quick-price__choice', title);
      button.type = 'button';
      button.addEventListener('click', () => {
        if (basis.value === value || !Array.from(basis.options).some(o => o.value === value && !o.disabled) || basis.disabled) return;
        basis.value = value;
        basis.dispatchEvent(new Event('change', { bubbles: true }));
      });
      group.append(button);
      return [value, button];
    }));
    const focus = () => {
      const button = [...options.values()].find(b => !b.hidden && !b.disabled);
      if (group.hidden || !button) return false;
      button.focus();
      return true;
    };
    basis.addEventListener('invalid', event => {
      if (focus()) {
        event.preventDefault();
        caption.textContent = 'Choose a curtain track or pole before checking your price.';
      }
    });
    let stateKey;
    const update = () => {
      const allowed = new Set(Array.from(basis.options).filter(o => !o.disabled && o.value).map(o => o.value));
      // If an unexpected option ever appears, preserve the original native dropdown.
      const simple = allowed.size > 0 && [...allowed].every(v => options.has(v));
      if (!simple && group.hidden) return;
      group.hidden = !simple;
      basis.classList.toggle('cuk-quick-price__native-choice', simple);
      if (simple) {
        basis.tabIndex = -1;
        basis.setAttribute('aria-hidden', 'true');
      } else {
        basis.removeAttribute('tabindex');
        basis.removeAttribute('aria-hidden');
      }
      for (const [value, button] of options) {
        button.hidden = !allowed.has(value);
        button.disabled = basis.disabled;
        button.setAttribute('aria-pressed', String(basis.value === value));
      }
      const state = [windowType.value, basis.value, heading.value].join('/');
      if (state === stateKey) return;
      stateKey = state;
      help.hidden = windowType.value !== 'standard-window';
      image.replaceChildren();
      if (help.hidden) return;
      if (!basis.value) {
        caption.textContent = 'Choose a track or pole to see where to put the tape.';
        return;
      }
      const pole = basis.value === 'POLE_USABLE_WIDTH';
      const track = basis.value === 'TRACK_WIDTH';
      if (!(pole || track)) return;
      const wave = track && heading.value === 'WAVE';
      const pleat = track && ['PENCIL_PLEAT','DOUBLE_PINCH'].includes(heading.value);
      const top = pleat ? 62 : 84;
      const showDrop = pole || wave || pleat;
      const width = pole ? 'Measure the pole between its decorative ends.' : 'Measure the track from one end to the other.';
      const drop = showDrop
        ? 'Start the drop at the ' + (pole ? 'bottom of the pole' : wave ? 'bottom of the track' : 'top of the track') + ' and finish where you want the curtain to end.'
        : 'Choose a heading to see where the drop starts.';
      // The coordinates illustrate the existing Guided Measure anchors; no reading is changed.
      image.innerHTML = `<svg viewBox="0 0 480 210" focusable="false">
        <path d="M125 176V97H328V176M227 97V176M125 135H328" fill="none" stroke="#d4dbd2" stroke-width="3"/>
        <rect x="65" y="62" width="324" height="22" rx="${pole ? 10 : 4}" fill="#b5c7b8" stroke="#173e35" stroke-width="2"/>
        ${pole ? '<circle cx="53" cy="73" r="11" fill="#eadcc2" stroke="#173e35" stroke-width="2"/><circle cx="401" cy="73" r="11" fill="#eadcc2" stroke="#173e35" stroke-width="2"/>' : ''}
        <path d="M65 46V59M389 46V59M65 45H389" fill="none" stroke="#173e35" stroke-width="2"/>
        <path d="M65 45l10 -5v10zM389 45l-10 -5v10z" fill="#173e35"/>
        <text x="227" y="32" text-anchor="middle" fill="#173e35">Width</text>
        ${showDrop ? `<path d="M355 ${top}H414M76 176H414" fill="none" stroke="#986833" stroke-width="1.5" stroke-dasharray="4 5"/>
        <circle cx="355" cy="${top}" r="4" fill="#986833"/><path d="M414 ${top}V176" fill="none" stroke="#986833" stroke-width="2"/>
        <path d="M414 ${top}l-5 9h10zM414 176l-5 -9h10z" fill="#986833"/>
        <text x="425" y="130" fill="#7a5029">Drop</text><text x="226" y="200" text-anchor="middle" fill="#4f6259">Chosen finishing point</text>` : ''}
      </svg>`;
      caption.textContent = width + ' ' + drop;
    };
    for (const input of [basis, heading, windowType]) new MutationObserver(update).observe(input,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    form.addEventListener('change', () => queueMicrotask(update));
    update();
    return {focus, host, help};
  }

  function pinQuickFabric(root, wrap) {
    const builder = wrap.closest('[data-cuk-configurator-builder]');
    if (!builder || !window.matchMedia || root.dataset.cukInlineFabric) return () => {};
    const screen = window.matchMedia('(min-height: 481px)');
    const navigation = document.querySelector('.section-cuk-header') || document.querySelector('.shopify-section-header-sticky');
    // Keep the original picker inside the form. The slot holds its place while
    // the bar is pinned across both the form and the separate quote result.
    const slot = quickNode('div','cuk-quick-price__fabric-slot');
    wrap.before(slot);
    slot.append(wrap);
    const pinClass = 'cuk-quick-price__fabric--pinned';
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = slot.getBoundingClientRect();
      const navigationPosition = navigation && getComputedStyle(navigation).position;
      const header = (navigationPosition === 'sticky' || navigationPosition === 'fixed')
        ? navigation.getBoundingClientRect().bottom : 0;
      const offset = Math.max(0,header) + 4;
      const headerInset = Math.max(0,Math.round(header)) + 'px';
      if (document.documentElement.style.getPropertyValue('--cuk-quick-header-inset') !== headerInset) {
        document.documentElement.style.setProperty('--cuk-quick-header-inset',headerInset);
      }
      const end = builder.getBoundingClientRect().bottom;
      const pinned = wrap.classList.contains(pinClass);
      if (!screen.matches || !wrap.classList.contains('cuk-quick-price__fabric--chosen')
        || !rect.width || rect.top > offset || end <= offset) {
        if (pinned) {
          wrap.classList.remove(pinClass);
          slot.style.removeProperty('min-height');
        }
        return;
      }
      if (!pinned) slot.style.minHeight = rect.height + 'px';
      const style = getComputedStyle(wrap);
      const barHeight = wrap.querySelector('.cuk-quick-price__fabric-bar').getBoundingClientRect().height
        + (wrap.offsetHeight - wrap.clientHeight) + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
      wrap.style.setProperty('--cuk-fabric-pin-top',Math.min(offset,end - barHeight) + 'px');
      wrap.style.setProperty('--cuk-fabric-pin-left',rect.left + 'px');
      wrap.style.setProperty('--cuk-fabric-pin-width',rect.width + 'px');
      wrap.classList.add(pinClass);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    screen.addEventListener?.('change',schedule);
    if (window.ResizeObserver) {
      const dimensions = new ResizeObserver(schedule);
      dimensions.observe(slot);
      dimensions.observe(builder);
      dimensions.observe(wrap);
      if (navigation) dimensions.observe(navigation);
    }
    return schedule;
  }

  function quickFabric(root, form, wrap, compact = false) {
    if (!wrap) return;
    const select = form.elements.fabricId;
    const label = wrap.querySelector('label');
    const browse = wrap.querySelector('[data-cuk-browse-fabrics]');
    const picker = quickNode('div','cuk-quick-price__fabric-picker');
    const bar = quickNode('div','cuk-quick-price__fabric-bar');
    const swatch = quickNode('img','cuk-quick-price__swatch');
    const name = quickNode('span','cuk-quick-price__fabric-name');
    const change = quickNode(compact ? 'a' : 'button','cuk-quick-price__change-fabric','Change fabric');
    if (compact) {
      const params = new URLSearchParams(location.search);
      const fromPreview = params.get('density') === 'compact';
      change.href = '/pages/fabric-library?view=browse-fabrics' + (fromPreview ? '&density=compact' : '');
      try {
        const previous = new URL(params.get('returnTo') || '',location.origin);
        if (previous.origin === location.origin && previous.pathname === '/pages/fabric-library' &&
            previous.searchParams.get('view') === 'browse-fabrics') {
          change.href = previous.pathname + previous.search;
        }
      } catch { /* Keep the verified fallback for invalid return paths. */ }
      change.target = '_top';
      // If there is no selected fabric yet, keep the native selector in reach.
      if (browse) { browse.href = change.href; browse.target = '_top'; }
    } else {
      change.type = 'button';
      picker.id = select.id + '-picker';
      change.setAttribute('aria-controls',picker.id);
    }
    swatch.alt = '';
    swatch.hidden = true;
    swatch.addEventListener('error', () => { swatch.hidden = true; });
    if (label) picker.append(label);
    picker.append(select);
    if (browse) picker.append(browse);
    bar.append(swatch,name,change);
    wrap.prepend(bar,picker);
    const refreshPin = pinQuickFabric(root,wrap);

    let expanded = false;
    const sync = () => {
      const option = select.selectedOptions[0];
      const selected = !!select.value && !!option;
      const parts = selected ? option.textContent.trim().split(' · ') : [];
      const title = parts.length >= 3 ? parts.slice(1).join(' · ') : parts.join('');
      name.textContent = title;
      bar.hidden = !selected;
      picker.hidden = selected && !expanded;
      if (!compact) change.setAttribute('aria-expanded',String(selected && expanded));
      wrap.classList.toggle('cuk-quick-price__fabric--chosen',selected);
      refreshPin();
    };
    if (!compact) change.addEventListener('click', () => {
      expanded = !expanded;
      sync();
      if (expanded) select.focus({preventScroll:true});
    });
    // Keep original validation focus working even when the picker is collapsed.
    root.addEventListener('cuk:configuration-field-needed', (event) => {
      if (event.detail?.field !== 'fabricId') return;
      expanded = true;
      sync();
    },true);
    let last = '', generation = 0;
    const paint = async () => {
      sync();
      const fabric = select.value;
      if (fabric === last) return;
      last = fabric;
      const current = ++generation;
      swatch.hidden = true;
      if (!fabric || !root.dataset.engineBase) return;
      try {
        const request = new URL(root.dataset.engineBase.replace(/\/$/,'') + '/catalog', location.origin);
        request.searchParams.set('view','retail');
        request.searchParams.set('fabric',fabric);
        const response = await fetch(request);
        if (!response.ok) return;
        const {fabric:record} = await response.json();
        if (generation !== current || select.value !== fabric || record?.id !== fabric || !record.images?.[0]?.url) return;
        const url = new URL(record.images[0].url, location.origin);
        if (url.protocol !== 'https:') return;
        url.searchParams.set('width','160');
        swatch.src = url.href;
        swatch.hidden = false;
      } catch { /* The selected fabric is still visible without a swatch. */ }
    };
    select.addEventListener('change',paint);
    new MutationObserver(paint).observe(select,{childList:true,subtree:true});
    paint();
  }

  function quickPriceLinks(root, form) {
    const result = root.querySelector('[data-cuk-result]');
    const price = result?.querySelector('[data-cuk-result-price]');
    const message = result?.querySelector('[data-cuk-result-message]');
    if (!price || !message) return;
    const label=quickNode('h2','cuk-quick-price__total-label','Your curtain price');
    price.before(label);
    const list=quickNode('ul','cuk-quick-price__reassurance');
    const first=quickNode('li');
    const guarantee=quickNode('a','cuk-text-link','5-year curtain workmanship guarantee');
    guarantee.href='/pages/made-to-measure-orders#workmanship-guarantee';
    first.append(guarantee);
    list.append(first,quickNode('li','','Usually dispatched in 4–5 weeks'));
    list.hidden=true;
    message.after(list);
    // Show dispatch reassurance only alongside a normal, completed instant quote.
    const outcome=result.querySelector('[data-cuk-result-outcome]');
    const notice=result.querySelector('[data-cuk-result-notice]');
    const sync = () => {
      const instant=outcome?.textContent.trim() === 'INSTANT PRICE';
      list.hidden=!instant;
      label.hidden=!instant;
      // Instant quotes already show actual stock and delivery above. Keep real warnings.
      if (notice) notice.hidden = instant && root.dataset.productionCheckout === 'true'
        && notice.textContent.trim() === 'Delivery and current availability are confirmed before checkout.';
    };
    const resultObserver = new MutationObserver(sync);
    if(outcome) resultObserver.observe(outcome,{childList:true,subtree:true,characterData:true});
    if(notice) resultObserver.observe(notice,{childList:true,subtree:true,characterData:true});
    sync();
    const nav=quickNode('nav','cuk-quick-price__related');
    nav.setAttribute('aria-label','More ways to choose your curtains');
    const samples=quickNode('a','cuk-text-link','Order fabric samples');
    samples.href='/pages/samples';
    const visual=quickNode('a','cuk-text-link','See this fabric in a room');
    const select=form.elements.fabricId;
    const linkFabric=()=>{visual.href='/pages/room-visualiser'+(select.value ? '?fabric='+encodeURIComponent(select.value) : '');};
    select.addEventListener('change',linkFabric);
    new MutationObserver(linkFabric).observe(select,{childList:true,subtree:true});
    linkFabric();
    nav.append(samples,visual);
    root.querySelector('[data-cuk-configurator-builder]')?.after(nav);
  }

  const quoteMoney = new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});

  function formerCurtainPrice(root,result,price,outcome) {
    if (root.dataset.productionCheckout !== 'true' || result.hidden || outcome.textContent.trim() !== 'INSTANT PRICE'
      || new URLSearchParams(location.search).has('order_item')) return '';
    const raw = price.dataset.cukExactPriceMinor || '';
    if (!/^[1-9]\d*$/.test(raw)) return '';
    const current = Number(raw);
    if (!Number.isSafeInteger(current) || current > Math.floor((Number.MAX_SAFE_INTEGER - 2) / 5)) return '';
    // Merchant confirmed the former online price was 125% of this exact quote.
    // Work in pennies, round halves up, and never feed this figure back to commerce.
    const previous = Math.floor((current * 5 + 2) / 4);
    return previous > current ? quoteMoney.format(previous / 100) : '';
  }

  function comparisonLabel() {
    const was = quickNode('span','cuk-old-quote-price');
    const amount = quickNode('s');
    was.append('Was ',amount);
    was.hidden = true;
    const now = quickNode('span','cuk-now-quote-label','Now');
    now.hidden = true;
    return {was,now,update(previous) {
      if (amount.textContent !== previous) amount.textContent = previous;
      was.hidden = !previous;
      now.hidden = !previous;
    }};
  }

  function observeQuote(result,price,outcome,sync) {
    const watch = new MutationObserver(sync);
    watch.observe(result,{attributes:true,attributeFilter:['hidden']});
    watch.observe(price,{attributes:true,attributeFilter:['data-cuk-exact-price-minor'],childList:true,subtree:true,characterData:true});
    watch.observe(outcome,{childList:true,subtree:true,characterData:true});
    return watch;
  }

  function renderStandardResultComparison(root) {
    const result = root.querySelector('[data-cuk-result]');
    const price = result?.querySelector('[data-cuk-result-price]');
    const outcome = result?.querySelector('[data-cuk-result-outcome]');
    if (!price || !outcome || root.dataset.productionCheckout !== 'true') return;
    const labels = comparisonLabel();
    const row = quickNode('p','cuk-quote-comparison');
    row.hidden = true;
    row.append(labels.was,labels.now);
    price.before(row);
    const sync = () => {
      const previous = formerCurtainPrice(root,result,price,outcome);
      labels.update(previous);
      row.hidden = !previous;
    };
    observeQuote(result,price,outcome,sync);
    sync();
  }

  function renderCompactPrice(root, form, button, dimensions, measurement) {
    const result = root.querySelector('[data-cuk-result]');
    const price = result?.querySelector('[data-cuk-result-price]');
    const outcome = result?.querySelector('[data-cuk-result-outcome]');
    if (!button || !price || !outcome || !dimensions || !measurement) return;
    root.classList.add('cuk-quick-price--compact');

    const guide = quickNode('details','cuk-compact-guide');
    guide.append(quickNode('summary','','How to measure'),measurement.help);
    for (const hint of measurement.host.querySelectorAll(':scope > .cuk-hint')) guide.append(hint);
    dimensions.append(guide);

    const priceRow = quickNode('div','cuk-compact-price');
    const display = quickNode('div','cuk-compact-price__display');
    const caption = quickNode('span','cuk-compact-price__label','Curtain price');
    const amount = quickNode('strong','cuk-compact-price__amount','—');
    const delivery = quickNode('small','','Delivery shown separately');
    delivery.hidden = true;
    const labels = comparisonLabel();
    const figures = quickNode('div','cuk-compact-price__figures');
    const current = quickNode('div','cuk-compact-price__current');
    current.append(labels.now,amount);
    figures.append(labels.was,current);
    display.append(caption,figures,delivery);
    priceRow.append(display);
    button.before(priceRow);
    // Keep the original button a direct form child for existing quote handling.
    button.classList.add('cuk-compact-submit');
    const checkout = root.dataset.productionCheckout === 'true'
      && root.dataset.roomsEnabled === 'true' && root.dataset.purchaseControlsEnabled === 'true'
      && !new URLSearchParams(location.search).has('order_item')
      ? result.querySelector('[data-cuk-checkout-form]') : null;
    const checkoutButton = checkout?.querySelector('button[type="submit"]');
    const checkoutError = checkout?.querySelector('[data-cuk-checkout-error]');
    const actions = checkoutButton && checkoutError ? quickNode('div','cuk-compact-order') : null;
    let add, addError;
    if (actions) {
      actions.hidden = true;
      add = quickNode('button','cuk-button','Add to my order');
      add.type = 'button';
      add.disabled = true;
      addError = quickNode('p','cuk-error');
      addError.setAttribute('role','alert');
      addError.hidden = true;
      const reassurance = quickNode('p','cuk-compact-order__reassurance');
      const guarantee = quickNode('a','cuk-text-link','5-year curtain workmanship guarantee');
      guarantee.href = '/pages/made-to-measure-orders#workmanship-guarantee';
      reassurance.append('Usually dispatched in 4–5 weeks', document.createElement('br'), guarantee);
      actions.append(add,addError,reassurance);
      button.after(actions);
      display.setAttribute('aria-live','polite');
      display.setAttribute('aria-atomic','true');
    }
    const sync = () => {
      const exact = !result.hidden && outcome.textContent.trim() === 'INSTANT PRICE' && price.textContent.trim();
      const next = exact || '—';
      if (amount.textContent !== next) amount.textContent = next;
      delivery.hidden = !exact;
      labels.update(exact ? formerCurtainPrice(root,result,price,outcome) : '');
      if (!actions) return false;
      const ready = Boolean(exact && !checkout.hidden && !checkout.classList.contains('cuk-hidden')
        && form.elements.windowSlug?.value === 'standard-window');
      root.classList.toggle('cuk-quick-price--direct-order',ready);
      actions.hidden = !ready;
      add.disabled = !ready || checkoutButton.disabled;
      const label = checkoutButton.disabled ? checkoutButton.textContent.trim() : 'Add to my order';
      if (add.textContent !== label) add.textContent = label;
      const problem = ready && !checkoutError.hidden ? checkoutError.textContent.trim() : '';
      addError.hidden = !problem;
      if (addError.textContent !== problem) addError.textContent = problem;
      return ready;
    };
    if (actions) add.addEventListener('click',() => {
      // Submit the existing rooms form, with the same price, stock and basket checks.
      if (sync() && !checkoutButton.disabled) checkout.requestSubmit(checkoutButton);
    });
    const watch = observeQuote(result,price,outcome,sync);
    if (actions) {
      watch.observe(checkout,{attributes:true,attributeFilter:['class','hidden']});
      watch.observe(checkoutButton,{attributes:true,attributeFilter:['disabled'],childList:true,subtree:true,characterData:true});
      watch.observe(checkoutError,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true,characterData:true});
    }
    sync();

    if (root.dataset.cukInlineFabric) root.classList.add('cuk-quick-price--embedded');
  }

  function renderQuickPrice(root, form, compact = false) {
    // Presentation only: keep the same controls, values, validation and submit handler.
    root.classList.add('cuk-quick-price');
    const title = root.querySelector('h1');
    if (title) title.textContent = 'Get your curtain price';
    const opening = form.elements.windowSlug;
    const windowField = opening?.closest('fieldset');
    const dimensions = form.querySelector('[data-cuk-standard]');
    const fabric = form.elements.fabricId?.closest('.cuk-field');
    const choices = form.elements.heading?.closest('fieldset');
    const button = form.querySelector('button[type=submit]');
    if (button) {
      const syncPriceLabel = () => {
        if (opening?.value === 'standard-window' && button.textContent.trim() === 'Check my price or review route') {
          button.textContent = 'Get my price';
        }
      };
      new MutationObserver(syncPriceLabel).observe(button, {childList:true,subtree:true,characterData:true});
      syncPriceLabel();
    }
    if (fabric) {
      fabric.classList.add('cuk-quick-price__fabric');
      form.prepend(fabric);
    }
    const setLegend = (group, label) => {
      const legend = group?.querySelector('legend');
      if (legend) legend.textContent = label;
    };
    setLegend(windowField, 'Window');
    setLegend(dimensions, 'Your measurements');
    setLegend(choices, 'Curtain options');
    choices?.classList.add('cuk-quick-price__options');
    const hardwareControls = quickMeasure(root, form);
    quickFabric(root, form, fabric, compact);
    quickPriceLinks(root, form);
    if (compact) renderCompactPrice(root,form,button,dimensions,hardwareControls);
    for (const field of ['widthCm', 'dropCm']) form.elements[field]?.setAttribute('inputmode', 'decimal');

    // Only tuck away this question when the existing configurator selected its standard route.
    // If it has not resolved a window, the customer can still use the original selector.
    const syncWindowDisplay = () => {
      if (windowField) windowField.hidden = opening.value === 'standard-window' && !windowField.contains(document.activeElement);
    };
    if (opening && windowField) {
      new MutationObserver(syncWindowDisplay).observe(opening, { childList: true, subtree: true });
      opening.addEventListener('change', syncWindowDisplay);
      windowField.addEventListener('focusout', () => queueMicrotask(syncWindowDisplay));
      syncWindowDisplay();
    }
    const error = form.querySelector('[data-cuk-error]');
    error?.setAttribute('role', 'alert');
    root.addEventListener('cuk:configuration-field-needed', (event) => {
      const field = form.elements[event.detail?.field];
      if (!field) return;
      if (event.detail.field === 'measurementBasis' && hardwareControls?.focus()) return;
      if (event.detail.field === 'windowSlug' && windowField) windowField.hidden = false;
      field.focus();
    });
  }

  function isStandardFabricQuote(root, params) {
    // Only promote a standard fabric-led entry into the default quick layout.
    // Do not set a window, fabric, or other quote input here.
    if (!/\/pages\/curtain-visualiser\/?$/.test(location.pathname) || !params.get('fabric') || params.has('rooms_new')) return false;
    const fragment = new URLSearchParams(location.hash.slice(1));
    if (fragment.has('cuk_review') || fragment.has('cuk_token')) return false;
    let rememberedWindow = '';
    try {
      if (sessionStorage.getItem('curtainsuk_staging_review_resume_v1')) return false;
      rememberedWindow = JSON.parse(localStorage.getItem('curtainsuk_staging_project_v1') || '{}')?.windowSlug || '';
    } catch { /* These reads are only for choosing a layout. */ }
    return (params.get('window') || root.dataset.windowSlug || rememberedWindow || 'standard-window') === 'standard-window';
  }

  function useQuickPriceLayout(root, params) {
    if (params.has('order_item') || params.get('layout') === 'steps') return false;
    return params.get('layout') === 'quick' || isStandardFabricQuote(root,params);
  }

  function mountConfiguratorPresentation(root) {
    const form = root.querySelector('form.cuk-form');
    if (!form || form.dataset.wizardReady) return;
    form.dataset.wizardReady = 'true';
    const quoteParams = new URLSearchParams(location.search);
    if (root.dataset.cukInlineFabric || useQuickPriceLayout(root, quoteParams)) {
      // Old standard links and the standalone rescue use the same compact form.
      const compact = Boolean(root.dataset.cukInlineFabric) || (!quoteParams.has('room_id')
        && isStandardFabricQuote(root,quoteParams));
      renderQuickPrice(root, form, compact);
      if (!compact) renderStandardResultComparison(root);
      return;
    }
    renderStandardResultComparison(root);
    root.classList.add('cuk-wizard');
    const titles = ['Window', 'Measurements', 'Fabric', 'Heading', 'Lining', 'Pair / single', 'Price'];
    const children = [...form.children],
      first = form.querySelector('fieldset');
    const panes = titles.map(() => {
      const pane = document.createElement('div');
      pane.className = 'cuk-wizard-pane';
      return pane;
    });
    panes[0].append(first);
    children
      .filter((node) => node.matches('[data-cuk-standard],[data-cuk-specialist-shape],[data-cuk-awkward]'))
      .forEach((node) => panes[1].append(node));
    for (const [index, names] of [
      [2, ['fabricId']],
      [3, ['heading']],
      [4, ['lining']],
      [5, ['construction', 'stackDirection']],
    ]) {
      const fieldset = document.createElement('fieldset');
      fieldset.className = 'cuk-step';
      const legend = document.createElement('legend');
      legend.textContent = [
        '',
        '',
        'Choose your fabric',
        'Shape the look',
        'Choose your lining',
        'One curtain, or a pair?',
      ][index];
      fieldset.append(legend);
      const grid = document.createElement('div');
      grid.className = 'cuk-fields';
      names.forEach((name) => {
        const field = form.elements[name]?.closest('.cuk-field');
        if (field) grid.append(field);
      });
      fieldset.append(grid);
      panes[index].append(fieldset);
    }
    children
      .filter((node) => node.parentElement === form)
      .forEach((node) => {
        if (
          node.tagName === 'FIELDSET' &&
          !node.querySelector('input,select,textarea') &&
          !node.matches('[data-cuk-review-evidence]')
        )
          node.remove();
        else panes[6].append(node);
      });
    panes.forEach((pane) => form.append(pane));
    const measureHelp = document.createElement('a');
    measureHelp.className = 'cuk-measure-help';
    measureHelp.textContent = 'Need help measuring?';
    const updateMeasureHelp = () => {
      const windowSlug = form.elements.windowSlug.value;
      const guide = windowSlug === 'bay-window' ? 'bay' : ['apex-window','gable-end-window','triangular-window'].includes(windowSlug) ? 'apex' : ['french-doors','patio-sliding-doors','bifold-doors'].includes(windowSlug) ? 'doors' : 'standard';
      const target = new URL(`/pages/how-to-measure-${guide}`, location.origin);
      target.searchParams.set('window', windowSlug);
      if (form.elements.fabricId.value) target.searchParams.set('fabric', form.elements.fabricId.value);
      measureHelp.href = target.href;
    };
    form.addEventListener('change', updateMeasureHelp);
    measureHelp.addEventListener('click', updateMeasureHelp);
    updateMeasureHelp();
    panes[1].prepend(measureHelp);
    const fabricPreview = document.createElement('div');
    fabricPreview.className = 'cuk-config-fabric';
    panes[2].prepend(fabricPreview);
    let displayedFabric = '',
      previewGeneration = 0;
    const loadFabricPreview = async () => {
      const id = form.elements.fabricId.value;
      if (!id || id === displayedFabric) return;
      displayedFabric = id;
      const generation = ++previewGeneration;
      try {
        const url = new URL(`${root.dataset.engineBase.replace(/\/$/, '')}/catalog`, location.origin);
        url.searchParams.set('view', 'retail');
        url.searchParams.set('fabric', id);
        const response = await fetch(url);
        if (!response.ok) throw new Error();
        const { fabric } = await response.json();
        if (generation !== previewGeneration || fabric?.id !== id) return;
        fabricPreview.replaceChildren();
        const image = document.createElement('img');
        image.src = fabric.images[0].url + '?width=240';
        image.alt = fabric.metadata.alt;
        const text = document.createElement('div');
        const brand = document.createElement('p'),
          name = document.createElement('p');
        brand.className = 'cuk-eyebrow';
        brand.textContent = fabric.brand;
        name.textContent = `${fabric.design} · ${fabric.colour}`;
        text.append(brand, name);
        fabricPreview.append(image, text);
      } catch {
        fabricPreview.textContent = 'Your selected fabric is retained. Photography is temporarily unavailable.';
      }
    };
    form.elements.fabricId.addEventListener('change', loadFabricPreview);
    const initialFabricObserver = new MutationObserver(() => {
      if (form.elements.fabricId.value) {
        loadFabricPreview();
        initialFabricObserver.disconnect();
      }
    });
    initialFabricObserver.observe(form.elements.fabricId, { childList: true, subtree: true });
    loadFabricPreview();
    const headingNote = document.createElement('p');
    headingNote.className = 'cuk-hint';
    headingNote.textContent =
      'The heading shapes the look: wave feels clean and contemporary, pinch pleat more tailored, and pencil pleat softer and gathered.';
    panes[3].append(headingNote);
    const liningNote = document.createElement('p');
    liningNote.className = 'cuk-hint';
    liningNote.textContent =
      'Choose blackout lining for greater light control. Bonded lining / interlining is one combined layer.';
    panes[4].append(liningNote);
    const summary = document.createElement('p');
    summary.className = 'cuk-wizard-summary';
    panes[6].prepend(summary);
    const summaryFields = ['windowSlug', 'fabricId', 'heading', 'lining', 'construction'];
    const updateSummary = () => {
      updateMeasureHelp();
      summary.textContent = summaryFields
        .map((name) => form.elements[name]?.selectedOptions?.[0]?.textContent)
        .filter(Boolean)
        .join(' · ');
    };
    // Catalogue options arrive asynchronously, including when resuming the Price step.
    // Observe only select contents; do not move the customer's current step or focus.
    const summaryObserver = new MutationObserver(updateSummary);
    summaryFields.forEach((name) => {
      if (form.elements[name]) summaryObserver.observe(form.elements[name], { childList: true, subtree: true, characterData: true });
    });
    form.addEventListener('change', updateSummary);
    updateSummary();
    const nav = document.createElement('nav');
    nav.className = 'cuk-wizard-nav';
    nav.setAttribute('aria-label', 'Curtain configuration steps');
    const controls = document.createElement('div');
    controls.className = 'cuk-wizard-controls';
    const back = document.createElement('button'),
      next = document.createElement('button');
    back.type = next.type = 'button';
    back.className = 'cuk-button cuk-button--secondary';
    next.className = 'cuk-button';
    back.textContent = 'Back';
    next.textContent = 'Continue';
    controls.append(back, next);
    const stepKey = 'cuk_config_step_v1';
    panes.forEach((pane) => pane.querySelectorAll('input,select,textarea').forEach((field) => {
      field.dataset.cukWizardRequired = field.required ? 'true' : 'false';
    }));
    let step = Math.min(6, Math.max(0, Number(sessionStorage.getItem(stepKey)) || 0));
    const show = (index, focus = true) => {
      step = index;
      sessionStorage.setItem(stepKey, String(step));
      panes.forEach((pane, i) => {
        pane.hidden = i !== step;
        pane.querySelectorAll('input,select,textarea').forEach((field) => {
          field.required = i === step && field.dataset.cukWizardRequired === 'true';
        });
      });
      [...nav.children].forEach((button, i) => {
        if (i === step) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      back.hidden = step === 0;
      next.hidden = step === 6;
      updateSummary();
      if (focus) {
        panes[step].tabIndex = -1;
        panes[step].focus({ preventScroll: true });
        nav.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    };
    const valid = () =>
      [...panes[step].querySelectorAll('input,select,textarea')].every(
        (field) => field.disabled || field.closest('.cuk-hidden') || field.reportValidity(),
      );
    titles.forEach((title, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${index + 1} ${title}`;
      button.onclick = () => {
        if (index <= step || valid()) show(index);
      };
      nav.append(button);
    });
    back.onclick = () => show(Math.max(0, step - 1));
    next.onclick = () => {
      if (valid()) show(Math.min(6, step + 1));
    };
    form.prepend(nav);
    panes.forEach((pane) => form.append(pane));
    form.append(controls);
    root.addEventListener('cuk:configurator-fresh-draft', () => {
      sessionStorage.removeItem(stepKey);
      show(0, false);
    });
    root.addEventListener('cuk:configuration-field-needed', (event) => {
      const field = form.elements[event.detail?.field];
      const index = panes.findIndex(pane => field && pane.contains(field));
      if (index >= 0) { show(index); field.focus(); }
    });
    form.addEventListener(
      'invalid',
      (event) => {
        const index = panes.findIndex((pane) => pane.contains(event.target));
        if (index >= 0 && index !== step) show(index);
      },
      true,
    );
    form.addEventListener('keydown', (event) => {
      if (
        event.key === 'Enter' &&
        event.target.tagName !== 'TEXTAREA' &&
        event.target.tagName !== 'BUTTON' &&
        step < 6
      ) {
        event.preventDefault();
        next.click();
      }
    });
    show(step, false);
  }
  window.CurtainsUKConfiguratorPresentation = {mount:mountConfiguratorPresentation};
  document.querySelectorAll('[data-cuk-configurator]').forEach(mountConfiguratorPresentation);
})();
