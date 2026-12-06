/* OpenDesk install prompt + service worker registration.
   Three install channels, tried in this order:
   - 'browser': Chrome/Edge/Android `beforeinstallprompt` (real PWA install)
   - 'desktop': Claude desktop app's `install` capability (when hosted as an artifact)
   - 'ios'    : Safari has no install API, so we show the Add to Home Screen steps */
(() => {
  'use strict';
  const POPUP_MS = 10000;
  let savedPrompt = null, card = null;

  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIosSafari = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !isStandalone();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  async function getDesktopInstaller() {
    try { const desktop = window.claude && await window.claude.use('desktop'); return desktop && desktop.install ? desktop.install : null; }
    catch (e) { return null; }
  }

  function closeCard() {
    if (!card) return;
    const leaving = card; card = null;
    leaving.classList.add('leaving');
    leaving.addEventListener('animationend', () => leaving.remove(), { once: true });
    setTimeout(() => leaving.remove(), 600);
  }

  function showInstalled(button, text) {
    card.classList.remove('busy'); card.classList.add('done');
    button.textContent = '✓ Installed'; text.textContent = 'OpenDesk is ready. Open it from your apps.';
    setTimeout(closeCard, 2200);
  }

  function showCard(channel, desktopInstaller) {
    if (card || isStandalone()) return;
    card = element('section', 'install-card');
    card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Install OpenDesk');
    card.style.setProperty('--install-ms', POPUP_MS + 'ms');

    const icon = element('img', 'install-icon'); icon.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a0709a"/><stop offset="1" stop-color="#714B67"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#g)"/><circle cx="256" cy="256" r="110" fill="none" stroke="#fff" stroke-width="44"/></svg>'); icon.alt = '';
    const text = element('div', 'install-text');
    const title = element('b', '', 'Install OpenDesk');
    const detail = element('span', '', channel === 'ios' ? 'Tap Share, then “Add to Home Screen” for a full-screen app.' : 'Opens in its own window, works offline, and starts instantly.');
    text.append(title, detail);

    const close = element('button', 'install-close', '✕'); close.type = 'button'; close.setAttribute('aria-label', 'Dismiss install prompt'); close.onclick = closeCard;
    const main = element('div', 'install-main'); main.append(icon, text);
    card.append(close, main);

    if (channel !== 'ios') {
      const install = element('button', 'btn install-go', 'Install'); install.type = 'button';
      const later = element('button', 'btn ghost', 'Not now'); later.type = 'button'; later.onclick = closeCard;
      const actions = element('div', 'install-actions'); actions.append(install, later); card.append(actions);
      install.onclick = async () => {
        card.classList.add('busy'); install.replaceChildren(element('span', 'install-spinner'), 'Installing…'); install.disabled = true;
        try {
          if (channel === 'browser') {
            savedPrompt.prompt(); const choice = await savedPrompt.userChoice; savedPrompt = null;
            if (choice.outcome !== 'accepted') return closeCard();
          } else {
            const result = await desktopInstaller.request();
            if (!['installed', 'opened'].includes(result)) { card.classList.remove('busy'); install.disabled = false; install.textContent = 'Install'; return; }
          }
          showInstalled(install, detail);
        } catch (e) { card.classList.remove('busy'); install.disabled = false; install.textContent = 'Try again'; }
      };
    }
    card.querySelector('.btn, .install-close').focus?.();
    document.body.append(card);
    const bar = element('div', 'install-progress'); card.append(bar);
    bar.addEventListener('animationend', closeCard);               // the 10-second countdown ends the popup
  }

  addEventListener('keydown', e => { if (e.key === 'Escape') closeCard(); });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); savedPrompt = e; showCard('browser'); });
  addEventListener('appinstalled', () => card && closeCard());

  addEventListener('load', async () => {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (isStandalone()) return;
    const installer = await getDesktopInstaller();
    if (installer && await installer.state() === 'available') return showCard('desktop', installer);
    if (isIosSafari()) showCard('ios');
  });
})();
