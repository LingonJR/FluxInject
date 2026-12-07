// MessageLogger plugin for Fluxinject.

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
    export: () => copy(JSON.stringify(log, null, 2)),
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