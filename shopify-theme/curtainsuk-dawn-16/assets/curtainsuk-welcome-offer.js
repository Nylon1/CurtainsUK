(function () {
  'use strict';
  const offerKey = 'curtainsuk_welcome5_signup_v1';
  const dismissedKey = 'curtainsuk_inline_welcome_dismissed_v1';
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const card = document.querySelector('[data-cuk-welcome-card]');
  const dismiss = card?.querySelector('[data-cuk-welcome-dismiss]');
  if (dismiss) {
    card.hidden = read(dismissedKey) === '1';
    dismiss.hidden = false;
    dismiss.addEventListener('click', () => {
      card.hidden = true;
      save(dismissedKey, '1');
      document.getElementById('MainContent')?.focus({ preventScroll: true });
    });
  }
  const footer = document.querySelector('[data-cuk-welcome]');
  if (!footer) return;
  const formPanel = footer.querySelector('[data-welcome-form-panel]');
  const codePanel = footer.querySelector('[data-welcome-code-panel]');
  const copy = footer.querySelector('[data-welcome-copy]');
  const invalid = footer.querySelector('[aria-invalid="true"]');
  const success = footer.querySelector('[data-welcome-success]');
  const reveal = () => {
    if (formPanel) formPanel.hidden = true;
    if (codePanel) codePanel.hidden = false;
  };
  const hasCode = () => read(offerKey) === 'WELCOME5';
  const open = () => {
    footer.scrollIntoView({ block: 'start' });
    (hasCode() ? footer.querySelector('#cuk-welcome-title') : footer.querySelector('#cuk-welcome-email'))?.focus({ preventScroll: true });
  };
  window.CurtainsUKWelcome = { open, hasCode };
  if (success) {
    save(offerKey, 'WELCOME5');
    reveal();
    window.dispatchEvent(new CustomEvent('curtainsuk:welcome-offer', { detail: { code: 'WELCOME5' } }));
    open();
  } else if (invalid) {
    footer.scrollIntoView({ block: 'start' });
    invalid.focus({ preventScroll: true });
  } else if (hasCode()) {
    reveal();
  }
  if (copy) {
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('WELCOME5');
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Code: WELCOME5';
      }
    });
  }
})();
