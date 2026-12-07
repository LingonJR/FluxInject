// Read All plugin for Fluxinject.

let observer, removeStyle, actionTimer, releaseMenuStyle;

const addButton = () => {
  if (document.getElementById('fxp-read-all-button')) return;
  const trigger = document.querySelector('[data-flx="app.sidebar-nav.fluxer-button.fluxer-button.select"]');
  const anchor = document.querySelector('[data-flx="app.sidebar-nav.fluxer-button.tooltip"]') || trigger?.parentElement;
  if (!anchor?.parentNode) return;

  const button = document.createElement('button');
  button.id = 'fxp-read-all-button';
  button.type = 'button';
  button.title = 'Mark unread channels in all communities as read';
  button.setAttribute('aria-label', button.title);
  button.textContent = 'Read All';
  button.addEventListener('click', () => {
    const currentTrigger = document.querySelector('[data-flx="app.sidebar-nav.fluxer-button.fluxer-button.select"]');
    if (!currentTrigger) { api.log('Fluxer sidebar action is not available'); return; }
    button.disabled = true;
    const menuSelector = '[data-flx="ui.action-menu.context-menu.popup"]';
    releaseMenuStyle = api.addStyle(`${menuSelector} { visibility: hidden !important; }`);
    const finish = () => {
      const menu = document.querySelector(menuSelector);
      if (menu) menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      actionTimer = setTimeout(() => {
        releaseMenuStyle?.();
        releaseMenuStyle = null;
        button.disabled = false;
        actionTimer = null;
      }, 100);
    };
    const rect = currentTrigger.getBoundingClientRect();
    currentTrigger.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, view: window, button: 2, buttons: 2,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
    }));
    let attempts = 0;
    const activateReadAll = () => {
      const action = [...document.querySelectorAll('[role="menuitem"]')]
        .find(item => item.textContent.trim().toLowerCase() === 'mark all communities as read');
      if (action) {
        const disabled = action.getAttribute('aria-disabled') === 'true' || String(action.className).includes('disabled');
        if (!disabled) action.click();
        else api.log('No unread community channels to mark read');
        finish();
      } else if (++attempts < 20) {
        actionTimer = setTimeout(activateReadAll, 50);
      } else {
        api.log('Could not find Fluxer\'s mark-all-communities action');
        finish();
      }
    };
    actionTimer = setTimeout(activateReadAll, 50);
  });

  anchor.parentNode.insertBefore(button, anchor.nextSibling);
};

return {
  start() {
    removeStyle = api.addStyle(`
      #fxp-read-all-button {
        width: 56px; min-height: 40px; flex: none; display: grid; place-items: center; margin-left: 8px;
        padding: 6px 3px; border: 0; border-radius: 8px; background: transparent;
        color: var(--text-secondary, #b5bac1); cursor: pointer; text-align: center;
        font-family: inherit; font-size: 10px; font-weight: 600; line-height: 1.2;
        transition: background .15s ease, color .15s ease;
      }
      #fxp-read-all-button:hover { background: rgba(255,255,255,.08); color: var(--text-primary, #f2f3f5); }
      #fxp-read-all-button:focus-visible { outline: 2px solid #6f82ff; outline-offset: 2px; }
      #fxp-read-all-button:disabled { opacity: .6; cursor: wait; }
    `);
    observer = new MutationObserver(addButton);
    observer.observe(document.body, { childList: true, subtree: true });
    addButton();
  },
  stop() {
    observer?.disconnect();
    if (actionTimer) clearTimeout(actionTimer);
    releaseMenuStyle?.();
    document.getElementById('fxp-read-all-button')?.remove();
    removeStyle?.();
  },
};
