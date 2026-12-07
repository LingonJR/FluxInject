import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const here = dirname(fileURLToPath(import.meta.url));
const die = m => { console.error('[fluxer-inject] ' + m); process.exit(1); };

if (typeof WebSocket === 'undefined') die('Node.js 22+ is required (global WebSocket missing). Current: ' + process.version);

const scriptPath = process.env.FXP_SCRIPT || join(here, 'fluxer-plugin-injector.user.js');
if (!existsSync(scriptPath)) die('Injector script not found: ' + scriptPath);
const statePath = process.env.FXP_STATE || join(here, 'fluxer-plugin-state.json');
let savedState = null;
try { savedState = JSON.parse(readFileSync(statePath, 'utf8')); } catch {}
const SRC = `(() => { if (window.top !== window) return; window.__fxpLauncherState = ${JSON.stringify(savedState)};\n${readFileSync(scriptPath, 'utf8')}\n})();`;

function which(name) {
  const exts = WIN ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of (process.env.PATH || '').split(delimiter)) {
    for (const ext of exts) {
      const p = join(dir, name + ext);
      if (dir && existsSync(p)) return p;
    }
  }
  return null;
}

function findFluxer() {
  if (process.env.FLUXER_PATH) return [process.env.FLUXER_PATH];
  const c = [];
  if (WIN) {
    const L = process.env.LOCALAPPDATA, P = process.env.ProgramFiles, P86 = process.env['ProgramFiles(x86)'];
    for (const base of [L && join(L, 'Programs'), P, P86].filter(Boolean))
      for (const dir of ['Fluxer', 'fluxer', 'Fluxer Canary'])
        for (const exe of ['Fluxer.exe', 'fluxer.exe', 'Fluxer Canary.exe']) c.push(join(base, dir, exe));
    if (L && existsSync(join(L, 'Fluxer'))) {
      const apps = readdirSync(join(L, 'Fluxer')).filter(d => d.startsWith('app-')).sort().reverse();
      for (const a of apps) c.push(join(L, 'Fluxer', a, 'Fluxer.exe'));
    }
  } else {
    for (const n of ['fluxer', 'fluxer-canary', 'fluxer_app', 'Fluxer']) { const w = which(n); if (w) c.push(w); }
    for (const d of ['/opt/fluxer', '/opt/Fluxer', '/opt/fluxer-canary', '/usr/lib/fluxer', '/usr/lib/fluxer-canary'])
      for (const b of ['fluxer_app', 'fluxer', 'Fluxer']) c.push(join(d, b));
  }
  const hit = c.find(p => p && existsSync(p));
  return hit ? [hit] : null;
}

const dashdash = process.argv.indexOf('--');
let cmd = dashdash >= 0 ? process.argv.slice(dashdash + 1) : findFluxer();
if (!cmd || !cmd.length) die('Could not find Fluxer. Set FLUXER_PATH or pass the command after "--".');

const port = 40000 + Math.floor(Math.random() * 20000);
const allowUnsafeEval = process.env.FXP_ALLOW_UNSAFE_EVAL === '1';
if (allowUnsafeEval) console.warn('[fluxer-inject] WARNING: CSP bypass enabled; only add plugins whose code you trust.');
console.log(`[fluxer-inject] launching: ${cmd.join(' ')} (debug port ${port}, localhost only)`);
const child = spawn(cmd[0], [...cmd.slice(1), `--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'], { stdio: 'inherit' });
let childExited = false;
child.on('error', e => die('Failed to start Fluxer: ' + e.message));
child.on('exit', code => { childExited = true; setTimeout(() => process.exit(code ?? 0), 300); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { child.kill(); });

async function waitForEndpoint() {
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    if (childExited) die('Fluxer exited before the debug port opened. If it was already running (tray?), quit it completely first — a second launch just hands off to the first instance.');
    try { return await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  die('Timed out waiting for the debugging port.');
}
const info = await waitForEndpoint();

const ws = new WebSocket(info.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws connect failed')); });

let nextId = 0;
const pending = new Map();
const handled = new Set();
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++nextId;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

async function setup(sessionId, targetInfo) {
  if (targetInfo.type !== 'page') { send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {}); return; }
  if (handled.has(targetInfo.targetId)) return;
  handled.add(targetInfo.targetId);
  let cspBypassEnabled = false;
  try {
    await send('Page.enable', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Runtime.addBinding', { name: '__fxpPersistState' }, sessionId);
    if (allowUnsafeEval) {
      try {
        await send('Page.setBypassCSP', { enabled: true }, sessionId);
        cspBypassEnabled = true;
      }
      catch (e) { console.warn('[fluxer-inject] CSP bypass failed:', e.message); }
    }
    await send('Page.addScriptToEvaluateOnNewDocument', { source: SRC }, sessionId);
  } catch (e) { console.warn('[fluxer-inject] addScript failed:', e.message); }
  if (cspBypassEnabled && targetInfo.url && targetInfo.url !== 'about:blank') {
    try {
      await send('Runtime.runIfWaitingForDebugger', {}, sessionId);
      await send('Page.reload', { ignoreCache: true }, sessionId);
      console.log('[fluxer-inject] reloaded page to apply CSP bypass');
      return;
    } catch (e) { console.warn('[fluxer-inject] CSP reload failed:', e.message); }
  }
  send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
  send('Runtime.evaluate', { expression: SRC }, sessionId).catch(() => {}); 
  console.log('[fluxer-inject] injected into', targetInfo.url || '(new page)');
}

ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  } else if (m.method === 'Runtime.bindingCalled' && m.params.name === '__fxpPersistState') {
    try { writeFileSync(statePath, JSON.stringify(JSON.parse(m.params.payload), null, 2)); }
    catch (e) { console.warn('[fluxer-inject] could not save plugin state:', e.message); }
  } else if (m.method === 'Target.attachedToTarget') {
    setup(m.params.sessionId, m.params.targetInfo);
  }
};
ws.onclose = () => { if (!childExited) { console.log('[fluxer-inject] debugger connection closed'); } };

await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });

await new Promise(r => setTimeout(r, 500));
const { targetInfos } = await send('Target.getTargets');
for (const t of targetInfos.filter(t => t.type === 'page' && !handled.has(t.targetId))) {
  try {
    const { sessionId } = await send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
    await setup(sessionId, t);
  } catch (e) { console.warn('[fluxer-inject] attach failed:', e.message); }
}
console.log('[fluxer-inject] ready — keep this process running. Ctrl+Shift+P in Fluxer opens the plugin manager.');
