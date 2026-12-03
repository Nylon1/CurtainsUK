/* Browse presentation only. Values and matches remain governed by the catalogue API. */
(() => {
  'use strict';
  const palette = {white:'#f6f3e9',cream:'#eae1cb',beige:'#c7b79c',taupe:'#a79888',grey:'#92928c',black:'#333733',blue:'#587887',green:'#718367',pink:'#c99caa',red:'#9c4a4a',orange:'#bc8055',gold:'#b49a55',yellow:'#d4bd65',purple:'#86728d',brown:'#795c49',neutral:'#d1c7b6',multicolour:'linear-gradient(120deg,#738c87,#c99caa,#c3ac65)','white/cream':'linear-gradient(120deg,#f6f3e9 50%,#eae1cb 50%)','beige/taupe':'linear-gradient(120deg,#c7b79c 50%,#a79888 50%)','yellow/gold':'linear-gradient(120deg,#d4bd65 50%,#b49a55 50%)'};
  const labels = {activity:'Pattern activity',guidePrice:'Fabric price guide'};
  const readable = value => String(value).replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  // The controller restores the URL once. After that, the form owns the latest
  // intent, including an intentionally empty value while a response is pending.
  const values = field => String(field?.value || '').split(',').map(value => value.trim()).filter(Boolean);
  const writeValues = (field, next, form) => { field.value = next.join(','); form.dispatchEvent(new Event('input', {bubbles:true})); };
  const hidden = (form, key) => form.elements[key] || (() => { const input = document.createElement('input'); input.type = 'hidden'; input.name = key; form.append(input); return input; })();

  const swatchMotion = new WeakMap();
  function bindSwatchMotion(grid) {
    if (!grid) return;
    if (swatchMotion.has(grid)) { swatchMotion.get(grid)(); return; }
    const enabled = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let active = null, bounds = null, frame = 0, x = 0, y = 0;
    const reset = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (active) {
        active.removeAttribute('data-cuk-floating');
        active.style.removeProperty('--cuk-swatch-x');
        active.style.removeProperty('--cuk-swatch-y');
      }
      active = null; bounds = null;
    };
    const paint = () => {
      frame = 0;
      if (!active?.isConnected) { reset(); return; }
      const clamp = value => Math.max(-1, Math.min(1, value));
      active.style.setProperty('--cuk-swatch-x', `${(-clamp((y - bounds.top) / bounds.height * 2 - 1) * 1.6).toFixed(2)}deg`);
      active.style.setProperty('--cuk-swatch-y', `${(clamp((x - bounds.left) / bounds.width * 2 - 1) * 1.6).toFixed(2)}deg`);
    };
    const move = event => {
      if (event.pointerType !== 'mouse' || event.buttons) { reset(); return; }
      const swatch = event.target.closest('.cuk-fabric__swatch--raised');
      if (!swatch || !grid.contains(swatch) || !swatch.querySelector('.cuk-fabric__swatch-face')) { reset(); return; }
      if (active !== swatch) {
        reset(); active = swatch;
        // Measure the stationary hit area once, never the tilting photograph.
        bounds = swatch.getBoundingClientRect();
        active.setAttribute('data-cuk-floating', '');
      }
      x = event.clientX; y = event.clientY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const sync = () => {
      reset();
      grid.removeEventListener('pointermove', move);
      if (enabled.matches) grid.addEventListener('pointermove', move, { passive: true });
    };
    // One delegated handler for the grid. No per-card loops, timers or observers.
    grid.addEventListener('pointerleave', reset);
    grid.addEventListener('pointerdown', reset, { passive: true });
    window.addEventListener('scroll', reset, { passive: true, capture: true });
    window.addEventListener('resize', reset, { passive: true });
    window.addEventListener('blur', reset);
    enabled.addEventListener('change', sync);
    swatchMotion.set(grid, reset);
    sync();
  }

  function optionButton({key, choice, field, form, swatch, multiple}) {
    const selected = values(field, key).includes(choice.value);
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'cuk-intelligence-filter-choice';
    button.dataset.filterKey = key; button.dataset.filterValue = choice.value;
    button.dataset.choice = `${key}:${choice.value}`; button.setAttribute('aria-pressed', String(selected));
    if (swatch && palette[choice.value]) { const paint = document.createElement('i'); paint.style.background = palette[choice.value]; paint.setAttribute('aria-hidden', 'true'); button.append(paint); }
    const copy = document.createElement('span'); copy.textContent = key === 'guidePrice' ? (choice.label || choice.value) : readable(choice.label || choice.value); button.append(copy);
    button.addEventListener('click', () => {
      const current = values(field, key);
      const next = multiple ? (current.includes(choice.value) ? current.filter(value => value !== choice.value) : [...current, choice.value]) : (current[0] === choice.value ? [] : [choice.value]);
      writeValues(field, next, form);
    });
    return button;
  }

  function group({key, label, options, field, form, swatch = false, more = false}) {
    const choices = Array.isArray(options) ? options.filter(choice => choice && choice.value) : [];
    if (!choices.length) return null;
    const container = document.createElement(more ? 'details' : 'fieldset');
    container.className = more ? 'cuk-intelligence-more-group' : 'cuk-intelligence-primary-group';
    container.dataset.facetKey = key;
    const heading = document.createElement(more ? 'summary' : 'legend'); heading.textContent = label; container.append(heading);
    const row = document.createElement('div'); row.className = `cuk-intelligence-filter-choices${swatch ? ' cuk-intelligence-filter-choices--swatches' : ''}`;
    for (const choice of choices) row.append(optionButton({key, choice, field, form, swatch, multiple:key !== 'guidePrice'}));
    container.append(row); return container;
  }

  function renderDiscovery(root, catalog, form) {
    const host = root.querySelector('[data-cuk-discovery]'); if (!host) return;
    bindSwatchMotion(root.querySelector('[data-cuk-fabric-grid]'));
    mountStickyFilters(root, form);
    const discovery = (catalog.facets?.discovery || []).filter(dimension => dimension.active && dimension.options?.length);
    const byKey = Object.fromEntries(discovery.map(dimension => [dimension.key, dimension]));
    const focused = host.contains(document.activeElement) ? document.activeElement : null;
    const focusedChoice = focused?.dataset?.choice;
    const focusedGroup = focused?.tagName === 'SUMMARY' ? focused.closest('[data-facet-key]')?.dataset.facetKey : null;
    const focusedMore = focused?.tagName === 'SUMMARY' && focused.parentElement?.classList.contains('cuk-intelligence-more');
    const moreOpen = host.querySelector('.cuk-intelligence-more')?.open;
    const openGroups = new Set([...host.querySelectorAll('.cuk-intelligence-more-group[open]')].map(item => item.dataset.facetKey));
    host.replaceChildren();
    const colour = byKey.colour;
    if (colour) host.append(group({key:'colour', label:'Colour', options:colour.options, field:hidden(form,'colour'), form, swatch:true}));
    const price = group({key:'guidePrice', label:'Fabric price guide per metre', options:catalog.facets?.guidePrices || [], field:hidden(form,'guidePrice'), form});
    if (price) { host.append(price); const note = document.createElement('p'); note.className = 'cuk-browse-price-note'; note.textContent = 'Price per metre of fabric. The estimated made-to-measure curtain total is shown separately on each card where available.'; host.append(note); }
    const moreKeys = ['pattern','activity','texture','finish','character','presence'];
    const more = document.createElement('details'); more.className = 'cuk-intelligence-more';
    const summary = document.createElement('summary'); summary.textContent = 'More filters'; more.append(summary);
    const subtitle = document.createElement('small'); subtitle.textContent = 'Pattern, texture & style'; summary.append(subtitle);
    const groups = document.createElement('div'); groups.className = 'cuk-intelligence-more-groups';
    for (const key of moreKeys) { const dimension = byKey[key]; if (dimension) { const item = group({key, label:dimension.label || labels[key] || readable(key), options:dimension.options, field:hidden(form,key), form, more:true}); if (item) groups.append(item); } }
    if (groups.childElementCount) {
      more.append(groups); more.open = moreOpen ?? false;
      for (const item of groups.children) item.open = openGroups.has(item.dataset.facetKey);
      host.append(more);
    }
    const replacement = focusedChoice
      ? [...host.querySelectorAll('[data-choice]')].find(item => item.dataset.choice === focusedChoice)
      : focusedGroup ? [...host.querySelectorAll('[data-facet-key]')].find(item => item.dataset.facetKey === focusedGroup)?.querySelector('summary')
      : focusedMore ? host.querySelector('.cuk-intelligence-more > summary') : null;
    replacement?.focus({ preventScroll: true });
  }

  function renderActiveFilters(root, catalog, form) {
    const host = root.querySelector('[data-cuk-active-filters]'); const clear = root.querySelector('[data-cuk-clear-all]'); if (!host || !clear) return;
    if (!clear.dataset.cukResetBound) {
      clear.dataset.cukResetBound = 'true';
      clear.addEventListener('click', event => {
        event.preventDefault();
        // The catalogue controller owns reset semantics, including clearing
        // dynamic hidden visual-choice fields and restoring page one. Calling
        // the form reset event rather than only removing chips prevents the
        // old governed result set remaining active.
        form.reset();
      });
    }
    const dimensions = Object.fromEntries((catalog.facets?.discovery || []).map(dimension => [dimension.key, dimension]));
    const chips = [];
    const query = String(form.elements.query?.value || '').trim();
    if (query) {
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'cuk-filter-chip';
      chip.dataset.filterKey = 'query'; chip.dataset.filterValue = query; chip.textContent = `Search: ${query} ×`;
      chip.setAttribute('aria-label', `Remove search: ${query}`);
      chip.addEventListener('click', () => writeValues(form.elements.query, [], form));
      chips.push(chip);
    }
    for (const key of ['colour','guidePrice','pattern','activity','texture','finish','character','presence']) {
      const field = form.elements[key]; if (!field) continue;
      for (const value of values(field)) {
        const label = key === 'guidePrice' ? (catalog.facets?.guidePrices || []).find(band => band.value === value)?.label : (dimensions[key]?.options || []).find(option => option.value === value)?.label;
        if (!label) continue;
        const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'cuk-filter-chip'; chip.dataset.filterKey = key; chip.dataset.filterValue = value; chip.textContent = `${key === 'guidePrice' ? 'Fabric guide: ' : ''}${key === 'guidePrice' ? label : readable(label)} ×`;
        chip.setAttribute('aria-label', `Remove ${key === 'guidePrice' ? label : readable(label)}`);
        chip.addEventListener('click', () => writeValues(field, values(field).filter(item => item !== value), form)); chips.push(chip);
      }
    }
    const availability = form.elements.availability;
    if (availability?.value === 'CURRENT') {
      const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'cuk-filter-chip';
      chip.dataset.filterKey = 'availability'; chip.dataset.filterValue = 'CURRENT';
      chip.textContent = 'In stock only ×'; chip.setAttribute('aria-label', 'Remove In stock only filter');
      chip.addEventListener('click', () => writeValues(availability, [], form)); chips.push(chip);
    }
    const focused = host.contains(document.activeElement) ? document.activeElement : null;
    const focusedKey = focused?.dataset?.filterKey, focusedValue = focused?.dataset?.filterValue;
    const focusedIndex = [...host.children].indexOf(focused);
    host.replaceChildren(...chips); clear.hidden = chips.length === 0;
    if (clear.hidden && document.activeElement === clear) form.elements.query?.focus({ preventScroll: true });
    if (focusedKey && focusedValue) {
      const replacement = chips.find(chip => chip.dataset.filterKey === focusedKey && chip.dataset.filterValue === focusedValue)
        || chips[Math.min(focusedIndex, chips.length - 1)] || form.elements.query;
      replacement?.focus({ preventScroll: true });
    }
    renderStickyFilters(root, form, chips);
  }

  const stickyFilters = new WeakMap();
  function mountStickyFilters(root, form) {
    if (!stickyFilters.has(root)) {
      const bar = document.createElement('nav'); bar.className = 'cuk-browse-sticky-filters';
      bar.setAttribute('aria-label', 'Current fabric filters');
      const refine = document.createElement('button'); refine.type = 'button'; refine.className = 'cuk-browse-sticky-refine';
      refine.textContent = 'Refine filters'; refine.setAttribute('aria-controls', form.id);
      refine.addEventListener('click', () => {
        if (root.dataset.nailaActive === 'true' && !root.classList.contains('cuk-naila-filters-open'))
          root.querySelector('.cuk-naila-browse-route button')?.click();
        form.scrollIntoView({block:'start'});
        form.elements.query?.focus({preventScroll:true});
      });
      const choices = document.createElement('div'); choices.className = 'cuk-browse-sticky-choices';
      const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'cuk-browse-sticky-clear';
      clear.textContent = 'Clear all'; clear.addEventListener('click', () => form.reset());
      const stock = document.createElement('button'); stock.type = 'button'; stock.className = 'cuk-browse-sticky-stock';
      stock.textContent = 'In stock only'; stock.setAttribute('aria-pressed', 'false');
      stock.addEventListener('click', () => {
        const field = form.elements.availability;
        if (field) writeValues(field, field.value === 'CURRENT' ? [] : ['CURRENT'], form);
      });
      bar.append(refine, stock, choices, clear); form.after(bar);
      const header = document.querySelector('.section-cuk-header');
      const measureHeader = () => root.style.setProperty('--cuk-filter-sticky-top', `${header?.getBoundingClientRect().height || 0}px`);
      measureHeader();
      if (header && 'ResizeObserver' in window) new ResizeObserver(measureHeader).observe(header);
      stickyFilters.set(root, {bar, refine, stock, choices, clear});
    }
  }
  function renderStickyFilters(root, form, chips) {
    const state = stickyFilters.get(root);
    if (!state) return;
    state.stock.setAttribute('aria-pressed', String(form.elements.availability?.value === 'CURRENT'));
    const active = state.choices.contains(document.activeElement) ? document.activeElement : null;
    const index = [...state.choices.children].indexOf(active);
    const copies = chips.map(chip => {
      const copy = chip.cloneNode(true);
      // Delegate to the existing choice. The form and catalogue controller
      // retain one source of truth, reset handling and stale-response protection.
      copy.addEventListener('click', () => chip.click());
      return copy;
    });
    state.choices.replaceChildren(...copies);
    if (!copies.length) {
      const all = document.createElement('span'); all.textContent = 'All fabrics'; state.choices.append(all);
    }
    state.clear.hidden = !copies.length;
    if (active) {
      const replacement = copies.find(copy => copy.dataset.filterKey === active.dataset.filterKey && copy.dataset.filterValue === active.dataset.filterValue)
        || copies[Math.min(index, copies.length - 1)] || state.refine;
      replacement.focus({preventScroll:true});
    } else if (!copies.length && document.activeElement === state.clear) state.refine.focus({preventScroll:true});
  }

  function syncSelection(root, catalog, form) {
    for (const button of root.querySelectorAll('[data-cuk-discovery] [data-choice]')) {
      button.setAttribute('aria-pressed', String(values(form.elements[button.dataset.filterKey]).includes(button.dataset.filterValue)));
    }
    renderActiveFilters(root, catalog, form);
  }

  function sampleActionLabel() {
    const amount = document.querySelector('[data-cuk-sample-price-minor]')?.dataset.cukSamplePriceMinor;
    if (!amount || !/^\d+$/.test(amount)) return 'Order a sample';
    const formatted = new Intl.NumberFormat('en-GB', {style:'currency',currency:'GBP'}).format(Number(amount) / 100);
    return 'Order a sample · ' + formatted;
  }

  function arrangeCardJourney(card) {
    const host = card.querySelector('.cuk-fabric__actions');
    if (!host) return;
    const details = host.querySelector('[data-cuk-view-fabric]');
    const room = host.querySelector('a[href*="/pages/room-visualiser?fabric="]');
    const sample = host.querySelector('[data-sample],a[href*="intent=sample"]');
    const make = host.querySelector('[data-cuk-curtain-price],a[href*="curtain-visualiser"]');
    const stock = card.querySelector('.cuk-action-status');
    const estimate = card.querySelector('.cuk-curtain-estimate');
    for (const [link, label] of [[details, 'View fabric'], [room, 'See it in a room']]) {
      if (!link) continue;
      link.classList.remove('cuk-button', 'cuk-button--secondary');
      link.classList.add('cuk-text-link');
      link.textContent = label;
    }
    if (sample && !sample.disabled) sample.textContent = sampleActionLabel();
    const journey = document.createElement('div');
    journey.className = 'cuk-fabric-journey cuk-fabric-journey--compact';
    for (const [kind, nodes] of [
      ['buy', [stock, estimate, make]],
      ['sample', [sample]],
      ['explore', [details, room]],
    ]) {
      const available = nodes.filter(Boolean);
      if (!available.length) continue;
      const step = document.createElement('div');
      step.className = 'cuk-fabric-journey__step cuk-fabric-journey__step--' + kind;
      step.append(...available); journey.append(step);
    }
    // Move original nodes so existing commerce and consultation handlers survive.
    host.prepend(journey);
    const old = host.querySelector('.cuk-experience-actions');
    if (old && !old.children.length) old.remove();
  }

  function addQuickView(card, fabric) {
    const swatch = card.querySelector('.cuk-fabric__swatch');
    if (!swatch || !fabric.imageReferences?.[0]) return;
    const trigger = document.createElement('button');
    trigger.type = 'button'; trigger.className = 'cuk-fabric-peek-trigger';
    trigger.innerHTML = '<span>Look closer</span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>';
    trigger.setAttribute('aria-label', `Look closer at ${fabric.design} in ${fabric.colour}`);
    trigger.setAttribute('aria-haspopup', 'dialog');
    swatch.append(trigger);
    const face = document.createElement('div'); face.className = 'cuk-fabric__swatch-face';
    face.append(...swatch.childNodes); swatch.append(face);
    swatch.classList.add('cuk-fabric__swatch--raised');
    trigger.addEventListener('click', () => {
      const dialog = document.createElement('dialog'); dialog.className = 'cuk-fabric-peek';
      dialog.setAttribute('aria-label', `${fabric.design} in ${fabric.colour}, fabric preview`);
      const make = (tag, text, className = '') => {
        const node = document.createElement(tag); node.textContent = text; node.className = className; return node;
      };
      const close = make('button', 'Close preview ×', 'cuk-fabric-peek__close'); close.type = 'button';
      const header = make('div', '', 'cuk-fabric-peek__header');
      header.append(make('span', 'THE FABRIC CLOSE-UP', 'cuk-eyebrow'), close);
      const photo = make('div', '', 'cuk-fabric-peek__photo');
      photo.tabIndex = 0; photo.setAttribute('aria-label', 'Fabric photograph. Zoom, then scroll to explore.');
      const image = document.createElement('img');
      const url = new URL(fabric.imageReferences[0]); url.searchParams.set('width', '1400');
      image.src = url.href; image.alt = `${fabric.design} in ${fabric.colour} by ${fabric.brand || fabric.supplier}`;
      image.decoding = 'async';
      photo.append(image);
      const zoom = make('div', '', 'cuk-fabric-peek__zoom');
      const label = make('label', 'Explore the texture'); const range = document.createElement('input');
      range.type = 'range'; range.min = '100'; range.max = '250'; range.step = '25'; range.value = '100';
      range.setAttribute('aria-label', 'Fabric photograph zoom'); range.setAttribute('aria-valuetext', '100 percent');
      const output = make('output', '100%');
      const decrease = make('button', '−'); decrease.type = 'button'; decrease.setAttribute('aria-label', 'Zoom out');
      const increase = make('button', '+'); increase.type = 'button'; increase.setAttribute('aria-label', 'Zoom in');
      const reset = make('button', 'Reset', 'cuk-fabric-peek__reset'); reset.type = 'button';
      const updateZoom = value => {
        range.value = String(Math.min(250, Math.max(100, Number(value))));
        image.style.width = `${range.value}%`; image.style.height = `${range.value}%`; output.textContent = `${range.value}%`;
        range.setAttribute('aria-valuetext', `${range.value} percent`);
        decrease.disabled = range.value === '100'; increase.disabled = range.value === '250';
        if (range.value === '100') { photo.scrollTop = 0; photo.scrollLeft = 0; }
      };
      range.addEventListener('input', () => updateZoom(range.value));
      decrease.addEventListener('click', () => updateZoom(Number(range.value) - 25));
      increase.addEventListener('click', () => updateZoom(Number(range.value) + 25));
      reset.addEventListener('click', () => updateZoom(100));
      updateZoom(100);
      label.append(range); zoom.append(decrease, label, increase, output, reset);
      const visuals = make('div', '', 'cuk-fabric-peek__visuals');
      visuals.append(photo, zoom, make('p', 'Zoom, then scroll to explore. Screen colours can vary.', 'cuk-fabric-peek__image-note'));
      const copy = make('div', '', 'cuk-fabric-peek__copy');
      copy.append(make('p', fabric.brand || fabric.supplier, 'cuk-eyebrow'), make('h2', fabric.design),
        make('p', fabric.colour, 'cuk-fabric-peek__colour'));
      const price = card.querySelector('.cuk-browse-price')?.textContent;
      if (price) copy.append(make('p', price, 'cuk-fabric-peek__price'));
      const estimate = card.querySelector('.cuk-curtain-estimate');
      if (estimate) copy.append(estimate.cloneNode(true));
      const tags = (fabric.intelligence?.dimensions || []).filter(d => ['pattern', 'texture'].includes(d.key)).flatMap(d => d.values).slice(0, 4);
      if (tags.length) { const chips = make('div', '', 'cuk-fabric-peek__tags'); for (const tag of tags) chips.append(make('span', readable(tag))); copy.append(chips); }
      copy.append(make('p', 'See the colour and feel the texture in your own home.', 'cuk-fabric-peek__intro'));
      const actions = make('div', '', 'cuk-fabric-peek__actions cuk-fabric__actions');
      // Reuse existing commerce actions and eligibility. No new checkout path.
      const sample = card.querySelector('[data-sample],a[href*="intent=sample"]');
      if (sample) {
        const order = make('button', 'Order a sample', 'cuk-button cuk-button--secondary'); order.type = 'button'; order.disabled = sample.disabled; order.setAttribute('data-sample', '');
        order.addEventListener('click', () => { dialog.close(); sample.click(); sample.focus(); });
        actions.append(order);
      }
      for (const [selector, text] of [
        ['a[href*="curtain-visualiser"]', 'Get a curtain price →'],
        ['[data-cuk-view-fabric]', 'View full fabric details ↗'],
        ['a[href^="/pages/room-visualiser?fabric="]', 'Room Visualiser ↗'],
        ['[data-jane-fabric-link]', 'Ask Jane, fabric specialist ↗'],
      ]) {
        const original = card.querySelector(selector);
        if (original) {
          const link = make('a', text, selector.includes('curtain-visualiser') ? 'cuk-button' : 'cuk-button cuk-button--secondary');
          link.href = original.href;
          if (selector === '[data-jane-fabric-link]') link.classList.add('cuk-fabric-jane-action');
          if (selector === '[data-cuk-view-fabric]') link.setAttribute('data-cuk-view-fabric', '');
          actions.append(link);
        }
      }
      if (!actions.querySelector('a[href*="curtain-visualiser"]') && card.querySelector('[data-cuk-curtain-price]:disabled')) {
        const unavailable = make('button', 'Get a curtain price', 'cuk-button'); unavailable.type = 'button'; unavailable.disabled = true; unavailable.setAttribute('data-cuk-curtain-price', ''); actions.append(unavailable);
      }
      copy.append(actions, make('p', window.CurtainsUKCurtainStock(fabric), 'cuk-fabric-peek__availability cuk-action-status'), make('p', 'Screen colours can vary. Zoom is illustrative, not a physical scale. Final price depends on measurements and options.', 'cuk-fabric-peek__note'));
      const layout = make('div', '', 'cuk-fabric-peek__layout'); layout.append(visuals, copy); dialog.append(header, layout);
      arrangeCardJourney(dialog);
      image.addEventListener('error', () => { photo.replaceChildren(make('p', 'This photograph could not load. You can still view the full fabric details.')); for (const control of [range, decrease, increase, reset]) control.disabled = true; });
      close.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        swatch.removeAttribute('data-cuk-preview-open');
        document.documentElement.classList.remove('cuk-fabric-peek-open'); dialog.remove();
        if (trigger.isConnected) trigger.focus({preventScroll:true});
      }, {once:true});
      document.body.append(dialog); document.documentElement.classList.add('cuk-fabric-peek-open'); dialog.showModal();
      swatch.setAttribute('data-cuk-preview-open', '');
    });
  }

  const existing = window.CurtainsUKFabricExperience || {};
  window.CurtainsUKFabricExperience = {...existing, renderDiscovery, renderActiveFilters, syncSelection,
    enhanceCard(card, fabric, ...args) {
      const roomLink = card.querySelector('a[href^="/pages/room-visualiser?fabric="]');
      existing.enhanceCard?.(card, fabric, ...args);
      if (roomLink && !card.contains(roomLink)) card.querySelector('.cuk-fabric__actions')?.append(roomLink);
      const price = card.querySelector('.cuk-browse-price');
      if (price && fabric.browseGuide?.amountMinor) price.textContent = `Fabric guide ${new Intl.NumberFormat('en-GB', {style:'currency',currency:'GBP'}).format(fabric.browseGuide.amountMinor / 100)} /m`;
      if ('curtainEstimate' in fabric) {
        const panel = document.createElement('details'); panel.className = 'cuk-curtain-estimate';
        const summary = document.createElement('summary');
        const label = document.createElement('span');
        const total = document.createElement('strong');
        const estimate = fabric.curtainEstimate;
        total.textContent = estimate?.amountMinor ? new Intl.NumberFormat('en-GB', {style:'currency',currency:'GBP'}).format(estimate.amountMinor / 100) : 'Price on configuration';
        const basis = document.createElement('small');
        const widthCm = Number.isFinite(estimate?.widthCm) && estimate.widthCm > 0 ? estimate.widthCm : 100;
        const dropCm = Number.isFinite(estimate?.dropCm) && estimate.dropCm > 0 ? estimate.dropCm : 100;
        label.textContent = estimate?.amountMinor ? `Example pair (${widthCm / 100} m × ${dropCm / 100} m)` : 'Made-to-measure price';
        basis.textContent = `${widthCm / 100} m track width × ${dropCm / 100} m finished drop · Pencil pleat · Standard lining`;
        const note = document.createElement('small');
        note.textContent = 'Example only. Your actual price depends on your measurements and options. Delivery is extra.';
        summary.append(label, total); panel.append(summary, basis, note);
        if (price) price.after(panel);
        else card.querySelector('.cuk-fabric__body')?.append(panel);
        card.querySelector('.cuk-browse-price-note')?.remove();
      }
      const roomAction = card.querySelector('a[href^="/pages/room-visualiser?fabric="]');
      if (roomAction) { roomAction.classList.add('cuk-button--secondary'); roomAction.textContent = 'Room Visualiser ↗'; }
      const janeAction = card.querySelector('[data-jane-fabric-link]');
      if (janeAction) { janeAction.classList.add('cuk-fabric-jane-action'); janeAction.textContent = 'Ask Jane, fabric specialist ↗'; janeAction.setAttribute('aria-label', `Ask Jane, AI fabric specialist, about ${fabric.design} in ${fabric.colour}`); }
      arrangeCardJourney(card);
      const name = `${fabric.design} in ${fabric.colour}`;
      for (const [selector, label] of [
        ['[data-cuk-curtain-price]', 'Get a curtain price'],
        ['[data-sample]:not(:disabled)', sampleActionLabel()],
        ['[data-cuk-view-fabric]', 'View fabric'],
        ['a[href^="/pages/room-visualiser?fabric="]', 'See it in a room'],
      ]) card.querySelector(selector)?.setAttribute('aria-label', `${label}: ${name}`);
      addQuickView(card, fabric);
    }};
})();
