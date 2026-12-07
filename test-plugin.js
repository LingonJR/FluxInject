// Test plugin for the Fluxer Plugin Injector.
// Add it via Plugins tab -> "Add custom plugin" (paste this, or use the file picker).
// This is the body of a function that receives `api` and returns { start, stop }.

let badge, removeStyle, timer;

return {
  start() {
    // persistent counter: how many times this plugin has been started
    const starts = api.storage.get('starts', 0) + 1;
    api.storage.set('starts', starts);

    // styles are removed automatically in stop()
    removeStyle = api.addStyle(`
      #fxp-test-badge {
        position: fixed; right: 16px; bottom: 16px; z-index: 2147482000;
        padding: 8px 12px; border-radius: 8px; cursor: pointer;
        background: #5865f2; color: #fff; font: 600 13px system-ui, sans-serif;
        box-shadow: 0 4px 14px rgba(0,0,0,.4); user-select: none;
      }
      #fxp-test-badge:hover { filter: brightness(1.15); }
    `);

    badge = document.createElement('div');
    badge.id = 'fxp-test-badge';
    let clicks = 0;
    const render = () => {
      badge.textContent = `Test plugin ✓ | starts: ${starts} | clicks: ${clicks} | ${new Date().toLocaleTimeString()}`;
    };
    badge.onclick = () => { clicks++; render(); api.log('badge clicked', clicks); };
    document.body.appendChild(badge);
    render();
    timer = setInterval(render, 1000);

    api.log('started (start #' + starts + ')');
  },

  stop() {
    clearInterval(timer);
    badge?.remove();
    removeStyle?.();
    api.log('stopped');
  },
};
