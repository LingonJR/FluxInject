(() => {
  if (window.__fxp) return;

  const STORE = 'fxp_v1';
  const origParse = JSON.parse;

  let state = { enabled: {}, custom: [] };
  try { state = { ...state, ...origParse(localStorage.getItem(STORE) || '{}') }; } catch {}
  try {
    const shared = window.__fxpLauncherState;
    if (shared && typeof shared === 'object') state = { ...state, ...shared };
  } catch {}
  const save = () => {
    const serialized = JSON.stringify(state);
    try { localStorage.setItem(STORE, serialized); } catch {}
    try { window.__fxpPersistState?.(serialized); } catch {}
  };
  save();

  const makeApi = id => ({
    log: (...a) => console.log(`[FXP:${id}]`, ...a),
    addStyle(css) {
      const s = document.createElement('style');
      s.textContent = css;
      document.head.appendChild(s);
      return () => s.remove();
    },
    storage: {
      get: (k, d) => { try { const v = localStorage.getItem(`fxp:${id}:${k}`); return v == null ? d : origParse(v); } catch { return d; } },
      set: (k, v) => { try { localStorage.setItem(`fxp:${id}:${k}`, JSON.stringify(v)); } catch {} },
    },
  });
  const defaults = [];

  defaults.push({
    id: 'MessageLogger',
    name: 'MessageLogger',
    description: 'Shows deleted messages in red and keeps the original text of edited messages.',
    start() {
      (() => {
        if (window.__ml) window.__ml.stop();
        const KEY = 'ml_log_v1', MAX_CACHE = 5000, MAX_LOG = 500, MAX_GHOSTS = 100;
        const origParse = JSON.parse;
        const cache = new Map(), stats = {}, ghosts = [];
        let log = [];
        try { log = origParse(localStorage.getItem(KEY) || '[]'); } catch {}
        const save = () => { try { localStorage.setItem(KEY, JSON.stringify(log.slice(-MAX_LOG))); } catch {} };

        const style = document.createElement('style');
        style.textContent = `
          .ml-deleted { background-color: transparent !important; box-shadow: none !important; }
          .ml-deleted, .ml-deleted * { color: #f04747 !important; user-select: none !important; -webkit-user-select: none !important; }
          .ml-pending { display: none !important; }
          .ml-edit { margin-top: 2px; font-size: .85em; color: #f04747; text-decoration: line-through; opacity: .85; user-select: none; }
          .ml-hide { display: none !important; }
        `;
        document.head.appendChild(style);

        const snap = d => ({
          id: d.id, channel_id: d.channel_id, guild_id: d.guild_id,
          author: d.author?.global_name || d.author?.display_name || d.author?.username || 'unknown',
          content: d.content || '', ts: d.timestamp || null,
          attachments: (d.attachments || []).map(a => a.url || a.filename).filter(Boolean),
        });
        const add = e => { e.at = new Date().toISOString(); log.push(e); save(); };
        const tpl = v => (v || '').replace(/\d{15,}/g, '#');

        function findMsg(id, content) {
          const r = document.evaluate(`//*[@*[contains(., "${id}")]]`, document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
          let els = [];
          for (let i = 0; i < r.snapshotLength; i++) els.push(r.snapshotItem(i));
          els = els.filter(e => !e.closest('.ml-deleted') && e.offsetHeight < innerHeight * 0.6);
          if (content) { const f = els.filter(e => e.textContent.includes(content)); if (f.length) els = f; }
          const el = els[0];
          if (!el) return null;
          const a = [...el.attributes].find(x => x.value.includes(id));
          return a ? { el, attr: a.name, val: a.value } : null;
        }
        function neighbors(el, attr, val) {
          const t = tpl(val);
          const all = [...document.querySelectorAll(`[${attr}]`)]
            .filter(e => tpl(e.getAttribute(attr)) === t && !e.closest('.ml-deleted'));
          const ok = e => e !== el && !el.contains(e) && !e.contains(el);
          const i = all.indexOf(el);
          let prev = null, next = null;
          if (i >= 0) {
            for (let j = i - 1; j >= 0; j--) if (ok(all[j])) { prev = all[j].getAttribute(attr); break; }
            for (let j = i + 1; j < all.length; j++) if (ok(all[j])) { next = all[j].getAttribute(attr); break; }
          }
          return { prev, next };
        }

        const bare = e => e.textContent.trim() === '' && !e.querySelector('img,video,canvas');
        function cleanToolbars(root) {
          root.querySelectorAll('button,[role="button"],[role="toolbar"],[role="menu"]').forEach(b => {
            let n = b;
            while (n.parentElement && n.parentElement !== root && bare(n.parentElement)) n = n.parentElement;
            if (bare(n)) n.classList.add('ml-hide');
          });
        }

        function showDeleted(m) {
          const f = findMsg(m.id, m.content);
          if (!f) return;
          const { el, attr, val } = f;
          let nb = { prev: null, next: null };
          try { nb = neighbors(el, attr, val); } catch {}
          const node = el.cloneNode(true);
          node.removeAttribute('id');
          node.classList.add('ml-deleted', 'ml-pending');
          cleanToolbars(node);
          ghosts.push({ node, el, attr, prev: nb.prev, next: nb.next });
          if (ghosts.length > MAX_GHOSTS) ghosts.shift().node.remove();
          if (el.parentNode) el.parentNode.insertBefore(node, el.nextSibling);
          setTimeout(() => {
            if (el.isConnected) {
              node.remove();
              el.classList.add('ml-deleted'); cleanToolbars(el);
            } else {
              node.classList.remove('ml-pending');
              restore();
            }
          }, 150);
        }

        function restore() {
          const pending = ghosts.filter(g => !g.node.isConnected && !g.el.isConnected);
          if (pending.length) {
            const idx = {};
            const lookup = (g, key) => {
              if (!key) return null;
              if (!idx[g.attr]) {
                idx[g.attr] = new Map();
                try {
                  document.querySelectorAll(`[${g.attr}]`).forEach(e => {
                    if (!e.classList.contains('ml-deleted')) idx[g.attr].set(e.getAttribute(g.attr), e);
                  });
                } catch {}
              }
              return idx[g.attr].get(key) || null;
            };
            pending.forEach(g => {
              g.node.classList.remove('ml-pending');
              const prev = lookup(g, g.prev);
              if (prev && prev.parentNode) {
                let ref = prev.nextSibling;
                while (ref && ref.classList && ref.classList.contains('ml-deleted')) ref = ref.nextSibling;
                prev.parentNode.insertBefore(g.node, ref);
                return;
              }
              const next = lookup(g, g.next);
              if (next && next.parentNode) next.parentNode.insertBefore(g.node, next);
            });
          }
          document.querySelectorAll('.ml-deleted').forEach(cleanToolbars);
        }

        let q = false;
        const obs = new MutationObserver(() => {
          if (q) return; q = true;
          requestAnimationFrame(() => { q = false; restore(); });
        });
        obs.observe(document.body, { childList: true, subtree: true });

        function showEdit(id, before) {
          const f = findMsg(id, before);
          if (!f) return;
          setTimeout(() => {
            if (!f.el.isConnected) return;
            const d = document.createElement('div');
            d.className = 'ml-edit'; d.textContent = 'Original: ' + before;
            f.el.appendChild(d);
          }, 150);
        }

        const onDelete = (id, channel_id) => {
          const m = cache.get(id);
          add(m ? { type: 'delete', ...m } : { type: 'delete', id, channel_id, content: '(not cached)' });
          if (m) showDeleted(m);
          cache.delete(id);
        };

        function handle(p) {
          const { t, d } = p;
          if (!d) return;
          if (t === 'MESSAGE_CREATE') {
            cache.set(d.id, snap(d));
            if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
          } else if (t === 'MESSAGE_UPDATE') {
            const old = cache.get(d.id);
            if (old && typeof d.content === 'string' && d.content !== old.content) {
              const before = old.content;
              add({ type: 'edit', ...old, before, after: d.content });
              showEdit(d.id, before);
              old.content = d.content;
            } else if (!old && d.author) cache.set(d.id, snap(d));
          } else if (t === 'MESSAGE_DELETE') onDelete(d.id, d.channel_id);
          else if (t === 'MESSAGE_DELETE_BULK') (d.ids || []).forEach(id => onDelete(id, d.channel_id));
        }

        JSON.parse = function (text, reviver) {
          const r = origParse.call(this, text, reviver);
          try { if (r && r.op === 0 && typeof r.t === 'string') { stats[r.t] = (stats[r.t] || 0) + 1; handle(r); } } catch {}
          return r;
        };

        window.__ml = {
          show: () => console.table(log.map(({ at, type, author, content, before, after, channel_id }) =>
            ({ at, type, author, channel_id, text: type === 'edit' ? `${before}  ->  ${after}` : content }))),
          stats: () => console.log(stats),
          ghosts: () => console.table(ghosts.map(g => ({ shown: g.node.isConnected, prev: g.prev, next: g.next }))),
          log: () => log,
          export: () => navigator.clipboard.writeText(JSON.stringify(log, null, 2)),
          clear: () => { log = []; save(); },
          stop: () => {
            JSON.parse = origParse; obs.disconnect(); style.remove();
            ghosts.forEach(g => g.node.remove());
            document.querySelectorAll('.ml-edit').forEach(n => n.remove());
            document.querySelectorAll('.ml-deleted').forEach(n => n.classList.remove('ml-deleted'));
            document.querySelectorAll('.ml-hide').forEach(n => n.classList.remove('ml-hide'));
            delete window.__ml; console.log('[ML] stopped');
          },
        };
        console.log('[ML] running.');
      })();
    },
    stop() { window.__ml?.stop(); },
  });

  const running = new Map();
  const errors = {};

  function compileCustom(c) {
    const fn = new Function('api', c.code);
    return {
      id: c.id, name: c.name, description: c.description || 'Custom plugin',
      custom: true,
      start(api) { this._inst = fn(api) || {}; this._inst.start?.(api); },
      stop(api) { this._inst?.stop?.(api); this._inst = null; },
    };
  }

  const allPlugins = () => {
    const list = [...defaults];
    for (const c of state.custom) {
      try { list.push(compileCustom(c)); errors[c.id] = null; }
      catch (e) { errors[c.id] = String(e); list.push({ id: c.id, name: c.name, description: 'Failed to compile: ' + e, custom: true, broken: true }); }
    }
    return list;
  };

  function enable(p) {
    if (running.has(p.id) || p.broken) return;
    try { const api = makeApi(p.id); p.start(api); running.set(p.id, { plugin: p, api }); errors[p.id] = null; }
    catch (e) { errors[p.id] = String(e); console.error('[FXP] start failed', p.id, e); }
  }
  function disable(p) {
    const r = running.get(p.id);
    if (!r) return;
    try { r.plugin.stop?.(r.api); } catch (e) { console.error('[FXP] stop failed', p.id, e); }
    running.delete(p.id);
  }
  function setEnabled(p, on) {
    state.enabled[p.id] = on; save();
    on ? enable(p) : disable(p);
  }

  function startAll() { allPlugins().forEach(p => { if (state.enabled[p.id]) enable(p); }); }

  const css = `
    .fxp-panel{position:fixed;z-index:2147483000;overflow:auto;box-sizing:border-box;padding:28px 36px;color:#e3e5e8;font:14px/1.45 system-ui,sans-serif;scrollbar-color:#60636b transparent}
    .fxp-panel h2{margin:0 0 5px;color:#f5f6f7;font-size:22px;font-weight:700;line-height:1.2}
    .fxp-panel .fxp-sub{margin:0 0 20px;color:#aeb2b9;font-size:13px}
    .fxp-card{display:flex;align-items:center;gap:14px;min-height:62px;box-sizing:border-box;padding:11px 14px;margin:7px 0;border:1px solid rgba(255,255,255,.045);border-radius:7px;background:rgba(255,255,255,.045);transition:background .15s ease,border-color .15s ease}
    .fxp-card:hover{border-color:rgba(255,255,255,.1);background:rgba(255,255,255,.065)}
    .fxp-card .fxp-info{flex:1;min-width:0}
    .fxp-card .fxp-name{color:#f1f2f4;font-weight:650}
    .fxp-card .fxp-desc{margin-top:2px;color:#b5b8bf;font-size:12px}
    .fxp-card .fxp-err{margin-top:5px;color:#ff7378;font-size:12px;overflow-wrap:anywhere}
    .fxp-badge{display:inline-block;padding:2px 6px;border-radius:4px;background:#5865f2;color:#fff;font-size:10px;font-weight:650;line-height:1.3;margin-left:6px;vertical-align:middle}
    .fxp-sw{position:relative;width:40px;height:22px;border-radius:11px;background:#666a73;cursor:pointer;flex:none;transition:background .15s ease}
    .fxp-sw::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .15s ease}
    .fxp-sw.on{background:#23a55a}.fxp-sw.on::after{transform:translateX(18px)}
    .fxp-btn{min-height:34px;border:0;border-radius:6px;padding:7px 13px;background:#5865f2;color:#fff;cursor:pointer;font:600 13px/1.2 system-ui,sans-serif;transition:filter .15s ease,background .15s ease}
    .fxp-btn:hover{filter:brightness(1.12)}.fxp-btn:focus-visible{outline:2px solid #aeb8ff;outline-offset:2px}
    .fxp-btn.sec{background:#4a4d55}.fxp-btn.del{background:#b83a42}
    .fxp-form{margin-top:20px;padding:16px;border:1px solid rgba(255,255,255,.07);border-radius:7px;background:rgba(0,0,0,.13)}
    .fxp-form .fxp-name{margin:0 0 5px;color:#f1f2f4;font-size:14px;font-weight:650}
    .fxp-form input,.fxp-form textarea{display:block;width:100%;box-sizing:border-box;margin:6px 0 10px;padding:9px 10px;border:1px solid rgba(255,255,255,.12);border-radius:6px;background:rgba(0,0,0,.2);color:#e3e5e8;font:13px ui-monospace,monospace;transition:border-color .15s ease,background .15s ease}
    .fxp-form input:focus,.fxp-form textarea:focus{border-color:#7284ff;background:rgba(0,0,0,.28);outline:none}
    .fxp-form input::placeholder,.fxp-form textarea::placeholder{color:#858a93}
    .fxp-form textarea{min-height:150px;resize:vertical;line-height:1.45}
    @media(max-width:600px){.fxp-panel{padding:20px 16px}.fxp-card{gap:10px;padding:10px}.fxp-form{padding:12px}}
    .fxp-float{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center}
    .fxp-float .fxp-panel{position:relative;width:min(720px,92vw);height:min(80vh,720px);background:#313338;border-radius:10px;z-index:auto}
  `;

  function h(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e[k] = v;
    }
    kids.flat().forEach(c => e.append(c));
    return e;
  }

  function renderPanel(panel) {
    panel.replaceChildren();
    panel.append(h('h2', {}, 'Plugins'), h('div', { class: 'fxp-sub' }, 'Enable bundled plugins or add your own. Changes apply immediately.'));

    for (const p of allPlugins()) {
      const sw = h('div', { class: 'fxp-sw' + (state.enabled[p.id] ? ' on' : ''), onclick: () => { setEnabled(p, !state.enabled[p.id]); renderPanel(panel); } });
      const info = h('div', { class: 'fxp-info' },
        h('div', { class: 'fxp-name' }, p.name, h('span', { class: 'fxp-badge' }, p.custom ? 'custom' : 'built-in')),
        h('div', { class: 'fxp-desc' }, p.description || ''));
      if (errors[p.id]) info.append(h('div', { class: 'fxp-err' }, errors[p.id]));
      const card = h('div', { class: 'fxp-card' }, info);
      if (p.custom) card.append(h('button', {
        class: 'fxp-btn del', onclick: () => {
          disable(p); delete state.enabled[p.id];
          state.custom = state.custom.filter(c => c.id !== p.id); save(); renderPanel(panel);
        },
      }, 'Delete'));
      card.append(sw);
      panel.append(card);
    }

    const name = h('input', { placeholder: 'Plugin name' });
    const desc = h('input', { placeholder: 'Description (optional)' });
    const code = h('textarea', {
      placeholder: '// Body of a function receiving `api`.\n// Return { start(){}, stop(){} } so it can be toggled.\nreturn {\n  start() { api.log("hello"); },\n  stop() {}\n};',
    });
    const file = h('input', { type: 'file', accept: '.js,.txt', onchange: async () => { const f = file.files[0]; if (f) { code.value = await f.text(); if (!name.value) name.value = f.name.replace(/\.\w+$/, ''); } } });
    const msg = h('div', { class: 'fxp-err' });

    panel.append(h('div', { class: 'fxp-form' },
      h('div', { class: 'fxp-name' }, 'Add custom plugin'), name, desc, code, file,
      h('div', { style: 'margin-top:10px;display:flex;gap:8px;align-items:center' },
        h('button', {
          class: 'fxp-btn', onclick: () => {
            const n = name.value.trim();
            if (!n || !code.value.trim()) { msg.textContent = 'Name and code are required.'; return; }
            const id = 'custom:' + n;
            if (allPlugins().some(p => p.id === id)) { msg.textContent = 'A plugin with that name exists.'; return; }
            try { new Function('api', code.value); } catch (e) {
              msg.textContent = String(e).includes('unsafe-eval')
                ? 'Fluxer CSP blocks custom plugin compilation. Restart using FXP_ALLOW_UNSAFE_EVAL=1 node fluxer-inject.mjs to enable it; only use trusted plugin code.'
                : 'Syntax error: ' + e.message;
              return;
            }
            state.custom.push({ id, name: n, description: desc.value.trim(), code: code.value });
            state.enabled[id] = true; save();
            enable(allPlugins().find(p => p.id === id));
            renderPanel(panel);
          },
        }, 'Add & enable'), msg)));
  }

  const LABELS = ['Appearance', 'Accessibility', 'Notifications', 'My Account', 'Account', 'Privacy & Safety', 'Keybinds', 'Language', 'Voice & Video', 'Behavior'];
  let panelEl = null;
  const closePanel = () => { panelEl?.remove(); panelEl = null; };

  function openInSettings(list, modal) {
    closePanel();
    const lr = list.getBoundingClientRect(), mr = modal.getBoundingClientRect();
    panelEl = h('div', { class: 'fxp-panel' });
    Object.assign(panelEl.style, {
      left: lr.right + 'px', top: mr.top + 'px',
      width: (mr.right - lr.right) + 'px', height: mr.height + 'px',
      background: getComputedStyle(modal).backgroundColor !== 'rgba(0, 0, 0, 0)' ? getComputedStyle(modal).backgroundColor : '#313338',
    });
    document.body.appendChild(panelEl);
    renderPanel(panelEl);
  }

  function injectTab() {
    const leaf = [...document.querySelectorAll('body *')].find(e =>
      !e.children.length && LABELS.includes(e.textContent.trim()) && !e.closest('.fxp-panel,.fxp-float'));
    if (!leaf) return closePanel();

    let row = leaf;
    while (row.parentElement && row.parentElement.children.length < 4) row = row.parentElement;
    const list = row.parentElement;
    if (!list || list.querySelector('.fxp-nav')) return;

    const tab = row.cloneNode(true);
    tab.classList.add('fxp-nav');
    tab.removeAttribute('id');
    tab.removeAttribute('href');
    tab.removeAttribute('aria-selected');
    tab.removeAttribute('aria-current');
    const w = document.createTreeWalker(tab, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.trim()) { n.textContent = 'Plugins'; break; }

    let modal = list;
    const lw = list.getBoundingClientRect().width;
    while (modal.parentElement && modal.getBoundingClientRect().width < lw * 2.2) modal = modal.parentElement;

    tab.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openInSettings(list, modal); }, true);
    list.addEventListener('click', e => { if (!e.target.closest('.fxp-nav')) closePanel(); });
    row.after(tab);
  }

  function toggleFloating() {
    const ex = document.querySelector('.fxp-float');
    if (ex) return ex.remove();
    const panel = h('div', { class: 'fxp-panel' });
    const wrap = h('div', { class: 'fxp-float', onmousedown: e => { if (e.target === wrap) wrap.remove(); } }, panel);
    document.body.appendChild(wrap);
    renderPanel(panel);
  }
  addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && e.code === 'KeyP') { e.preventDefault(); toggleFloating(); } });

  function boot() {
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    startAll();
    let q = false;
    new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; try { injectTab(); } catch (e) { console.warn('[FXP] tab inject', e); } }); })
      .observe(document.body, { childList: true, subtree: true });
    console.log('[FXP] ready. Ctrl+Shift+P opens the plugin manager.');
  }

  window.__fxp = { state: () => state, running, enable, disable, defaults };
  if (document.body) boot(); else addEventListener('DOMContentLoaded', boot, { once: true });
})();
