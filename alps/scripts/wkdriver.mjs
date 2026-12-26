// WebKitGTK（Safari と同じ系統のエンジン）を WebDriver で動かす。verify.mjs が使う Playwright の書き方のうち、使う分だけをまねる。
//   入れ方（Ubuntu）：apt-get install --no-install-recommends webkit2gtk-driver xvfb
// 本物の iPhone との違い：指の代わりに WebDriver のポインターを使う。端末の判定（pointer: coarse）は立たないので、配るページに足した文で立てる
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const BROWSER = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser';
const init = [];
/** 配る index.html に足す文：エラーの記録、指の端末の判定、addInitScript の中身 */
export const dress = (html) => html.replaceAll('(pointer: coarse)', '(min-width: 1px)').replace(/<head[^>]*>/, (h) => `${h}<script>(() => {
  const E = window.__errs = []; addEventListener('error', (e) => E.push(['pageerror', e.message ? e.message + ' ' + (e.filename || '') + ':' + e.lineno : 'load ' + (e.target.src || e.target.href)]), true);
  addEventListener('unhandledrejection', (e) => E.push(['pageerror', String(e.reason && e.reason.stack || e.reason)]));
  const ce = console.error; console.error = (...a) => { E.push(['error', a.map(String).join(' ')]); ce.apply(console, a); };
  for (const f of ${JSON.stringify(init)}) (0, eval)('(' + f + ')()');
})()</script>`);
const port = () => new Promise((ok) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });

export async function launch() {
  // 窓の上の帯のボタンの余白をなくして、窓を iPhone の幅（390 px）まで細くできるようにする
  const conf = mkdtempSync(join(tmpdir(), 'wkconf-')); mkdirSync(join(conf, 'gtk-3.0'));
  writeFileSync(join(conf, 'gtk-3.0', 'gtk.css'), '* { min-width: 0; min-height: 0; padding: 0; margin: 0; border-width: 0; font-size: 6px; -gtk-icon-transform: scale(0.1); } image { margin: 0 -7px; }');
  const kids = [], disp = `:${90 + Math.floor(Math.random() * 400)}`, P = await port();
  kids.push(spawn('Xvfb', [disp, '-screen', '0', '2000x2000x24', '-nolisten', 'tcp'], { stdio: 'ignore' })); await sleep(800);
  kids.push(spawn('WebKitWebDriver', [`--port=${P}`], { stdio: process.env.WKLOG ? 'inherit' : 'ignore', env: { ...process.env, DISPLAY: disp, GDK_BACKEND: 'x11', XDG_CONFIG_HOME: conf, GDK_SCALE: process.env.DSF ?? '1', LIBGL_ALWAYS_SOFTWARE: '1', NO_AT_BRIDGE: '1', http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' } })); await sleep(500);
  const stop = () => kids.forEach((k) => k.kill()); process.on('exit', stop);
  const call = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${P}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }), v = (await r.json()).value;
    if (!r.ok) throw new Error(`${path.split('/').slice(3).join('/')}: ${v.error} ${v.message}`); return v;
  };
  let ver = '';
  const newContext = async ({ viewport, userAgent }) => {
    const s = await call('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: BROWSER, args: ['--automation', ...(userAgent ? [`--user-agent=${userAgent}`] : [])] }, timeouts: { script: 180000, pageLoad: 180000 } } } });
    ver = s.capabilities.browserVersion; const S = `/session/${s.sessionId}`;
    return { newPage: () => makePage(call, S, viewport), close: () => call('DELETE', S), newCDPSession: () => null };
  };
  return { newContext, version: () => ver || '（WebKitGTK）', close: async () => stop() };
}

async function makePage(call, S, viewport) {
  const on = { console: [], pageerror: [] };
  const run = async (f, arg) => {
    const src = typeof f === 'function' ? `(${f})(a)` : `(${f})`;
    const r = await call('POST', `${S}/execute/async`, { script: `const a = arguments[0], done = arguments[arguments.length - 1]; (async () => { const v = await ${src}; const e = (window.__errs || []).splice(0); let o = null; try { o = JSON.parse(JSON.stringify(v ?? null)); } catch { o = !!v; } done({ v: o, e }); })().catch((x) => done({ x: String(x && x.stack || x), e: [] }));`, args: [arg ?? null] });
    for (const [k, m] of r.e) if (k === 'error') on.console.forEach((q) => q({ type: () => 'error', text: () => m })); else on.pageerror.forEach((q) => q(m));
    if (r.x) throw new Error(r.x); return r.v;
  };
  const wait = sleep, at = { x: 0, y: 0 };
  const act = (actions) => call('POST', `${S}/actions`, { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: process.env.POINTER ?? 'touch' }, actions }] });
  const move = (x, y, duration = 0) => { at.x = x; at.y = y; return { type: 'pointerMove', duration, x: Math.round(x), y: Math.round(y), origin: 'viewport' }; }, down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 };
  const find = ({ q, text, nth }) => run(`((d) => { let l = [...document.querySelectorAll(d.q)]; if (d.text) l = l.filter((e) => e.textContent.includes(d.text)); const e = l[d.nth || 0]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, seen: r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden', value: e.value, H: innerHeight, W: innerWidth }; })(a)`, { q, text, nth });
  const until = async (f, ms, what) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`待ちきれない：${what}`); await wait(100); } };
  const locator = (q, o = {}) => {
    const d = { q, text: o.hasText }, seen = () => until(async () => { const r = await find(d); return r?.seen && r; }, 15000, `${q} ${o.hasText ?? ''}`);
    const me = {
      first: () => me, isVisible: async () => !!(await find(d))?.seen, boundingBox: seen, inputValue: async () => (await seen()).value,
      selectOption: (v) => run(`((d) => { const e = document.querySelectorAll(d.q)[0]; e.value = d.v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })(a)`, { q, v }),
      tap: async () => {
        let r = await seen(); if (r.y < 0 || r.y + r.height > r.H) { await run(`((d) => { let l = [...document.querySelectorAll(d.q)]; if (d.text) l = l.filter((e) => e.textContent.includes(d.text)); l[0].scrollIntoView({ block: 'center' }); })(a)`, d); await wait(200); r = await seen(); }
        await act([move(r.x + r.width / 2, r.y + r.height / 2), down, { type: 'pause', duration: 60 }, up]);
      },
    };
    return me;
  };
  /** 中の大きさが width × height になるように、窓を変える（窓には上の帯がつくため） */
  const setViewportSize = async ({ width, height }) => {
    for (let i = 0; i < 6; i++) { const [w, h] = await run(`[innerWidth, innerHeight]`), r = await call('GET', `${S}/window/rect`); if (w === width && h === height) return; await call('POST', `${S}/window/rect`, { x: 0, y: 0, width: r.width + width - w, height: r.height + height - h }); await wait(500); }
    throw new Error(`画面を ${width}×${height} にできない（${await run(`innerWidth + '×' + innerHeight`)}）`);
  };
  await setViewportSize(viewport);
  const page = {
    on: (k, f) => on[k]?.push(f), evaluate: run, waitForTimeout: wait, locator, setViewportSize,
    addInitScript: async (f) => { init.push(String(f)); },
    goto: (u) => call('POST', `${S}/url`, { url: u }), reload: () => call('POST', `${S}/refresh`, {}),
    waitForFunction: (f, arg, o = {}) => until(() => run(f, arg), o.timeout ?? 30000, String(f).slice(0, 80)),
    screenshot: async (o = {}) => { const b = Buffer.from(await call('GET', `${S}/screenshot`), 'base64'); if (o.path) writeFileSync(o.path, b); return b; },
    tap: (q) => locator(q).tap(), click: (q) => locator(q).tap(),
    /** 指を置いて、点をたどって、離す */
    drag: (pts, step, hold) => act([move(...pts[0]), down, ...pts.slice(1).map((p) => move(...p, step)), { type: 'pause', duration: hold }, up]),
  };
  return page;
}
