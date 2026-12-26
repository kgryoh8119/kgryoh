// ブラウザで実際に動かして確認する（npm run build のあとに）
//   node scripts/verify.mjs [出力フォルダ]
// dist/ を小さなサーバーで配り、スマホの横画面・縦画面で
// タイトル → 主人公 → 計画 → パッキング → 出発 → 歩く → 地震と落石 → 滑落 → 下山（ごほうび）
// の順に画面を撮り、コンソールのエラーと、状態の数値の変化を表示する。
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join, extname } from 'node:path';

// playwright はこのリポジトリの依存には入れていない（入っている環境のものを使う）
const { chromium, devices } = createRequire(import.meta.url)('playwright');
// BROWSER=webkit で、Safari と同じ系統のエンジン（WebKitGTK）を WebDriver で動かす（ONLY=touch の流れだけ。wkdriver.mjs）
const WK = process.env.BROWSER === 'webkit', wk = WK ? await import('./wkdriver.mjs') : null;
if (WK) process.env.ONLY = 'touch';

const out = resolve(process.argv[2] ?? 'shots');
mkdirSync(out, { recursive: true });
const root = resolve('dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!path.startsWith(root) || !existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
  res.end(wk && path.endsWith('index.html') ? wk.dress(readFileSync(path, 'utf8')) : readFileSync(path));
});
await new Promise((ok) => server.listen(0, ok));
const url = `http://localhost:${server.address().port}/`;

const browser = await (wk ? wk.launch() : chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
if (!WK) console.log('ブラウザ Chromium', browser.version());
const errors = [];

async function phone(name, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  const snap = () => page.evaluate(() => {
    const s = window.__alps.state, p = s.player;
    return {
      hour: +s.hours.toFixed(2), mode: p.mode, who: p.charaName, y: Math.round(p.y), hp: Math.round(p.hp), fatigue: Math.round(p.fatigue),
      breath: Math.round(p.breath), core: +p.core.toFixed(1), rocks: s.rocks.length, slides: s.stats.slides, dist: Math.round(s.stats.dist),
      log: s.log.slice(-2).map((e) => e.text),
    };
  });

  // 演出（映像のインサート）は別に確かめるので、ここでは切っておく
  await page.addInitScript(() => localStorage.setItem('alps-fx', 'off'));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  await wait(2500);
  await shot('0-title');

  // 主人公を選ぶ（2 番目の人）→ 計画 → パッキング
  await page.click('#tPlan');
  await wait(500);
  await page.evaluate(() => document.querySelectorAll('.ch')[1].click());
  await wait(500);
  await shot('1-chara');
  await page.click('#charaGo');
  await wait(500);
  await shot('2-plan');
  await page.click('#toPack');
  await wait(500);
  await shot('3-pack');
  // パッキングの「自分で選ぶ」「見た目」のタブ
  await page.click('#packTabs button:nth-child(2)');
  await wait(400);
  await shot('3a-gear');
  await page.click('#packTabs button:nth-child(3)');
  await wait(400);
  await shot('3b-look');
  await page.click('#packTabs button:nth-child(1)');
  await wait(300);
  await page.click('#goBtn');
  await wait(300);
  await shot('3c-ready');
  await page.click('#readyGo');
  await page.waitForFunction(() => window.__alps.state && window.__alps.view, null, { timeout: 60000 });
  await page.evaluate(() => { window.__alps.state.autoQuake = false; });
  await wait(3000);
  console.log(name, '出発', await snap());
  console.log(name, 'ヒント', await page.evaluate(() => { const h = document.getElementById('hint'); return h && !h.classList.contains('hidden') ? h.querySelector('.hTitle').textContent : '出ていない'; }));
  await shot('4-start');
  await page.evaluate(() => document.querySelector('#hint .hOk')?.click());

  // スティックで歩く
  await page.evaluate(() => window.__alps.stick(1, 0));
  await wait(5000);
  await page.evaluate(() => window.__alps.stick(0, 0));
  console.log(name, '歩いたあと', await snap());
  await shot('5-walk');

  // 持ち物と体の板
  // 右下の「行動」の輪：押して開き、項目を押す
  await page.click('#aRing');
  await wait(400);
  await shot('6a-ring');
  await page.click('#aGear');
  await wait(600);
  await shot('6-gear');
  await page.keyboard.press('KeyI');
  await wait(300);
  // 「行動」を押したまま上へ払って離す → いちばん上の「飲む」が決まり、輪は閉じる
  {
    const b = await page.locator('#aRing').boundingBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 3, cy - 70, { steps: 6 });
    await page.mouse.up();
    await wait(400);
    const r = await page.evaluate(() => ({ open: !document.querySelector('#ring').classList.contains('hidden'), log: window.__alps.state.log.slice(-2).map((l) => l.text) }));
    console.log(name, '払って選ぶ', JSON.stringify(r));
    if (r.open) throw new Error('払ったあと輪が閉じない');
  }

  // 地震と落石
  await page.evaluate(() => { window.__alps.act('quake'); });
  await wait(6000);
  console.log(name, '地震', await snap());
  await shot('7-quake');
  await page.waitForFunction(() => !window.__alps.state.quake, null, { timeout: 90000 }).catch(() => console.log('揺れが続いている'));

  // 滑落（F）→ 針が緑に入ったら止める
  await page.evaluate(() => window.__alps.act('slip'));
  let took = false;
  for (let i = 0; i < 400; i++) {
    const st = await page.evaluate(() => {
      const p = window.__alps.state.player, sl = p.slide;
      if (p.mode !== 'slide' || !sl) return p.mode;
      const q = sl.qte;
      if (q.cooldown <= 0 && sl.arrest <= 0 && Math.abs(q.needle - q.center) < q.width * 0.35) window.__alps.act('arrest');
      return 'slide';
    });
    if (st === 'slide' && !took && i > 3) { took = true; await shot('8-slide'); }
    if (st !== 'slide' && i > 3) break;
    await wait(25);
  }
  await wait(2000);
  console.log(name, '滑落のあと', await snap());

  // 下山したことにして、ごほうびの画面
  await page.evaluate(() => {
    const s = window.__alps.state;
    s.player.mode = 'goal';
    s.events.push({ type: 'end', mode: 'goal' });
  });
  await page.waitForFunction(() => document.getElementById('end')?.classList.contains('hidden') === false, null, { timeout: 30000 });
  await wait(800);
  await shot('9-end');
  console.log(name, 'ごほうび', await page.evaluate(() => document.getElementById('endReward').innerText));
  console.log(name, '結果画面のうしろの歩く画面', await page.evaluate(() => getComputedStyle(document.getElementById('hud')).display));
  // 登山手帳の「記録の保存」
  await page.click('#endBook');
  await wait(400);
  await page.evaluate(() => [...document.querySelectorAll('#bookTabs button')].find((b) => b.textContent === '記録の保存').click());
  await wait(400);
  await shot('10-data');
  console.log(name, '書き出しコードの長さ', await page.evaluate(() => document.querySelector('.dataBox .code').value.length));
  // 書き出したコードを貼って読み込む（確かめのボタン → 起動し直し → 記録がそのまま）
  const before = await page.evaluate(() => localStorage.getItem('alps-save-v1'));
  await page.evaluate(() => { const c = document.querySelector('.dataBox .code').value; document.querySelector('.dataBox .paste').value = c; document.querySelector('.dataBox .ld').click(); });
  await wait(300);
  await shot('11-import');
  await page.evaluate(() => document.querySelector('.dataBox .ask .primary').click());
  await page.waitForFunction(() => document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  console.log(name, '読み込んだ記録が同じ', (await page.evaluate(() => localStorage.getItem('alps-save-v1'))) === before);
  await ctx.close();
}

// チュートリアル：タイトルの「はじめての方へ」から始め、手順を順に操作して、結果の画面まで
async function tutorial(name, width, height, device) {
  const ctx = await browser.newContext(device ?? { viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  const wait = (ms) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  await page.addInitScript(() => localStorage.setItem('alps-fx', 'off'));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  await wait(1500);
  console.log(name, 'はじめての方へ', await page.evaluate(() => !document.getElementById('tutBox').classList.contains('hidden')));
  await shot('T0-title');
  await page.click('#tutGo');
  await page.waitForFunction(() => window.__alps.state, null, { timeout: 60000 });
  const SHOTS = ['welcome', 'top', 'vitals', 'map', 'walk', 'auto', 'scale', 'drink', 'gearInfo', 'hut', 'photo', 'watch', 'drill', 'sos', 'sosCall', 'sosInfo', 'hut2'];
  const seen = [], shotDone = new Set();
  const t0 = Date.now();
  let warped = '';
  while (Date.now() - t0 < 240000) {
    const t = await page.evaluate(() => window.__alps.tut());
    if (!t.step) break;
    if (seen[seen.length - 1] !== t.step) seen.push(t.step);
    if (t.shown && SHOTS.includes(t.step) && !shotDone.has(t.step)) {
      shotDone.add(t.step);
      await wait(400);
      await shot(`T-${String(seen.length).padStart(2, '0')}-${t.step}`);
    }
    const click = (sel) => page.evaluate((q) => document.querySelector(q)?.click(), sel);
    const act = (a) => page.evaluate((x) => window.__alps.act(x), a);
    if (t.step === 'walk') { await page.evaluate(() => window.__alps.stick(1, 0)); await wait(800); await page.evaluate(() => window.__alps.stick(0, 0)); }
    else if (!t.shown && !t.step.startsWith('to') && t.step !== 'drilling') { await wait(200); continue; }
    else if (['auto', 'go2', 'back', 'hut2'].includes(t.step)) await click('#aAuto');
    else if (t.step === 'scale') await click('#btnScale');
    else if (t.step === 'drink') await click('#aDrink');
    else if (t.step === 'eat') await click('#aEat');
    else if (t.step === 'gear' || t.step === 'sosGear') await click('#aGear');
    else if (t.step === 'sosCall') await click('[data-act="rescue"]');
    else if (t.step === 'hut') await click('#aHut');
    else if (t.step === 'helmet') await click('#aHelmet');
    else if (t.step === 'photo') {
      await click('#aPhoto'); await wait(800); await click('#phShot'); await wait(1200); await click('#phClose');
    } else if (t.step === 'toHut' && warped !== 'hut') { warped = 'hut'; await act('warp:西穂山荘'); }
    else if (t.step === 'toTop' && warped !== 'top') { warped = 'top'; await act('warp:西穂丸山'); }
    else if (t.step === 'toHut2' && warped !== 'hut2') { warped = 'hut2'; await act('warp:西穂山荘'); }
    else if (t.step === 'drilling') {
      const st = await page.evaluate(() => {
        const p = window.__alps.state.player, sl = p.slide;
        if (p.mode !== 'slide' || !sl) return p.mode;
        const q = sl.qte;
        if (q.cooldown <= 0 && sl.arrest <= 0 && Math.abs(q.needle - q.center) < q.width * 0.35) window.__alps.act('arrest');
        return 'slide';
      });
      if (st === 'slide' && !seen.includes('drill-shot')) { seen.push('drill-shot'); await shot('T-drill-slide'); }
      await wait(25);
      continue;
    } else if (t.step === 'toEnd') {
      await page.evaluate(() => { const s = window.__alps.state; s.player.mode = 'goal'; s.events.push({ type: 'end', mode: 'goal' }); });
      await page.waitForFunction(() => document.getElementById('end')?.classList.contains('hidden') === false, null, { timeout: 30000 });
      break;
    } else if (t.shown) await click('#coach .cNext');
    await wait(300);
  }
  console.log(name, 'チュートリアルの手順', seen.join(' → '));
  await wait(800);
  console.log(name, '締めのカード', await page.evaluate(() => { const c = document.getElementById('coach'); return c.classList.contains('hidden') ? '出ていない' : c.querySelector('.cTitle').textContent; }));
  console.log(name, '記録', await page.evaluate(() => localStorage.getItem('alps-tutorial')), '練習の滑落の回数（0 のはず）', await page.evaluate(() => window.__alps.state.stats.slides),
    'ゲーム内の救助が始まった（false のはず）', await page.evaluate(() => !!window.__alps.state.rescue),
    '救助の練習の知らせ（true のはず）', await page.evaluate(() => window.__alps.state.log.some((l) => l.text.startsWith('（練習）') && !l.text.includes('足を滑らせた'))));
  await shot('T-end');
  await ctx.close();
}

// 重さの記録（10-10）：山域を足すたびに重くなっていないかを見る。描く回数・三角形・形の数・メモリ（JS）・1 コマの時間（中身は Chromium の描画なので、時間は目安）
async function weight(name, device) {
  const ctx = await browser.newContext(device);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  await page.addInitScript(() => localStorage.setItem('alps-fx', 'off'));
  await page.goto(url);
  await page.waitForFunction(() => window.__alps && document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  await page.evaluate(() => window.__alps.start({ weather: 'clear', startHour: 9 }));
  await page.waitForTimeout(4000);
  const over = [];
  for (const at of ['中房温泉', '燕山荘', '槍ヶ岳', '涸沢ヒュッテ', '河童橋']) {
    const r = await page.evaluate(async (n) => {
      const a = window.__alps, q = a.state.terrain.places.find((p) => p.name.startsWith(n));
      a.act(`warp:${q.id}`);
      await new Promise((ok) => setTimeout(ok, 3500));
      const t0 = performance.now(); let n1 = 0;
      await new Promise((ok) => { const f = () => { n1++; if (performance.now() - t0 > 2000) ok(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
      const i = a.view.info();
      return { calls: i.calls, tris: i.tris, geos: i.geos, mb: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576), ms: Math.round(2000 / n1), q: i.quality };
    }, at);
    console.log(name, '重さ', at, JSON.stringify(r));
    if (r.calls > 400 || r.tris > 2.8e6) over.push(at);
  }
  console.log(name, '描く量が多すぎる所（なしのはず）', over.join('・') || 'なし');
  await ctx.close();
}

// iPhone での見え方と指の操作（起動 → 計画 → 出発 → 指で歩く・見回す → 行動の輪 → 向きの切り替え → 確認モード → 2 つのルートの橋と小屋）。だめな所は ng に書き出す
async function iphone(name) {
  const D = devices['iPhone 13'], L = devices['iPhone 13 landscape'].viewport;
  const ctx = await browser.newContext(D), page = await ctx.newPage(), ng = [], wait = (ms) => page.waitForTimeout(ms);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  const shot = (n) => page.screenshot({ path: `${out}/${name}-${n}.png` });
  const ok = (what, v, note = '') => { console.log(name, v ? '○' : '×', what, note); if (!v) ng.push(what); };
  /** 指で押したまま動かす。Chromium は本物のタッチ。WebKitGTK の WebDriver はタッチを送れないので、同じポインターのイベントをマウスで */
  const cdp = WK ? null : await ctx.newCDPSession(page);
  const drag = async (x, y, dx, dy, hold = 0) => {
    const n = 8, at = (k) => [x + (dx * k) / n, y + (dy * k) / n];
    const send = (type, k) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at(k)[0], y: at(k)[1] }] });
    if (cdp) { await send('touchStart', 0); for (let k = 1; k <= n; k++) { await send('touchMove', k); await wait(20); } await wait(hold); await send('touchEnd', n); }
    else await page.drag(Array.from({ length: n + 1 }, (_, k) => at(k)), 20, hold);
  };
  /** 画面に出ている文字の欄で、16 px より小さい物（iPhone の Safari は、押すと画面を拡大する） */
  const small = () => page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter((e) => !['checkbox', 'radio', 'range', 'file', 'hidden'].includes(e.type) && e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.id || e.className || e.tagName} ${getComputedStyle(e).fontSize}`));
  const fields = async (at) => { const v = await small(); ok(`${at}：文字の欄は 16 px 以上（押しても拡大しない）`, !v.length, v.join('、')); };
  /** 見えているボタンのうち、画面の外へはみ出している物 */
  const outside = () => page.evaluate(() => [...document.querySelectorAll('#hud button, #hud header, #joy')].filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.width && getComputedStyle(e).visibility !== 'hidden' && (r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2); }).map((e) => e.id || e.className));
  /** 重なっているボタンや文字と、切れている文字。まん中を押したとき、別の物に当たるボタン */
  const clash = () => page.evaluate(() => {
    const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 3 && r.height > 3 && e.offsetParent !== null && s.visibility !== 'hidden' && +s.opacity > 0.05; }, name = (e) => e.id || e.textContent.trim().slice(0, 12) || e.className;
    const ring = document.querySelector('#ring:not(.hidden)'), all = [...(ring ?? document.body).querySelectorAll('*')].filter(seen), bad = [];
    for (const b of all.filter((e) => e.matches('button, select, input, #joy'))) { const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; const under = (px, py) => { const h = document.elementFromPoint(px, py); return h && h !== b && !b.contains(h) && !h.contains(b) && !h.closest('label') ? h : null; };
      if (!under(x, y)) continue; const P = []; for (let e = b.parentElement; e; e = e.parentElement) P.push([e, e.scrollTop, e.scrollLeft]); b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(), h = under(q.x + q.width / 2, q.y + q.height / 2); for (const [e, a, c] of P) { e.scrollTop = a; e.scrollLeft = c; } if (h) bad.push(`${name(b)} の上に ${name(h)}`); }
    const words = all.filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && !e.closest('#labels'));
    for (const e of words) if (['hidden', 'clip'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) bad.push(`切れた字 ${name(e)}`);
    for (const e of words) { const q = e.getBoundingClientRect(); if (q.top < 0 && q.bottom > 0 && !all.some((p) => p.contains(e) && p.scrollTop > 0)) bad.push(`上が切れた字 ${name(e)}`); }
    const box = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }, top = (e) => { const r = box(e), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h && (h === e || e.contains(h) || h.contains(e)); };
    const W = words.filter(top); for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) { if (W[i].contains(W[j]) || W[j].contains(W[i])) continue; const a = box(W[i]), b = box(W[j]), w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 4 && h > 5) bad.push(`字の重なり ${name(W[i])}／${name(W[j])}`); }
    return [...new Set(bad)];
  });
  const tidy = async (at) => { const v = await clash(); ok(`${at}：ボタンと文字が重ならず、切れない`, !v.length, v.slice(0, 8).join('、')); };
  await page.addInitScript(() => localStorage.setItem('alps-fx', 'off'));
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  ok('起動してタイトルが出る', true, `${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
  if (WK) console.log('ブラウザ WebKitGTK', browser.version()); await wait(1500); await shot('i0-title'); await tidy('タイトル'); await page.setViewportSize(L); await wait(800); await shot('i0-title-land'); await tidy('横向きのタイトル'); await page.setViewportSize(D.viewport); await wait(800);
  await page.tap('#tPlan'); await wait(600);
  await page.tap('#charaGo'); await wait(800); await shot('i1-plan');
  await fields('計画'); await tidy('計画');
  await page.tap('#toPack'); await wait(500);
  await page.tap('#goBtn'); await wait(400);
  await page.tap('#readyGo');
  await page.waitForFunction(() => window.__alps.state && window.__alps.view, null, { timeout: 60000 });
  await page.evaluate(() => { window.__alps.state.autoQuake = false; });
  await wait(3000); await page.evaluate(() => document.querySelector('#hint .hOk')?.click()); await wait(300);
  await shot('i2-start'); await tidy('歩く画面');
  const box = async (q) => { const b = await page.locator(q).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const st = () => page.evaluate(() => { const a = window.__alps; return { d: a.state.stats.dist, yaw: a.view.cam.yaw }; });
  const a0 = await st(), j = await box('#joy');
  await drag(j[0], j[1], 0, -40, 5000);
  const a1 = await st();
  ok('スティックを指で押し上げると歩く', a1.d - a0.d > 1, `${(a1.d - a0.d).toFixed(1)} m`);
  // 歩き始めに出るヒントの札を、指で閉じる
  if (await page.locator('#hint .hOk').isVisible()) { await page.tap('#hint .hOk'); await wait(400); }
  // 札などの出ていない、景色の見えている所をなぞる
  const free = await page.evaluate(() => { for (let y = innerHeight * 0.3; y < innerHeight * 0.75; y += 12) { const x = innerWidth * 0.35; if ([0, 60, 110].every((d) => document.elementFromPoint(x + d, y)?.id === 'c')) return [x, y]; } return null; });
  if (free) await drag(...free, 110, 0);
  const a2 = await st();
  ok('画面をなぞると向きが変わる', Math.abs(a2.yaw - a1.yaw) > 0.1, `${(a2.yaw - a1.yaw).toFixed(2)} ラジアン ${free ? '' : '（なぞれる所がない）'}`);
  const open = () => page.evaluate(() => !document.querySelector('#ring').classList.contains('hidden'));
  await page.tap('#aRing'); await wait(400);
  const op = await open(); await shot('i3-ring'); await tidy('行動の輪');
  await page.tap('#aDrink'); await wait(400);
  ok('「行動」の輪を指で開き、「飲む」で閉じる', op && !(await open()));
  // カメラの視点：輪の「視点」で、うしろ（9 m）と近く（4 m）を行き来する。景色を見て戻っても、選んだ視点のまま
  const camTo = (d) => page.waitForFunction((q) => { const c = window.__alps.view.cam; return c.mode === 'follow' && Math.abs(c.dist - q) < 0.1; }, d, { timeout: 8000 }).then(() => true, () => false);
  const ringTap = async (id) => { await page.tap('#aRing'); await wait(400); await page.tap(id); await wait(300); };
  // 歩き始めの案内「歩きが遅く感じたら」：歩くと出て、視点を選ぶと少しあとに消え、もう出ない
  const camHint = () => page.evaluate(() => { const h = document.getElementById('hint'); return !h.classList.contains('hidden') && h.querySelector('.hTitle').textContent === '歩きが遅く感じたら'; });
  const setAuto = (on) => page.evaluate((v) => { const a = window.__alps; if (a.state.auto !== v) a.act('auto'); }, on);
  let told = false;
  await setAuto(true);
  // この画面は実際より遅く進むので、長めに待つ。ほかのヒントは「わかった」で閉じる
  for (let i = 0; i < 480 && !(told = await camHint()); i++) { await page.evaluate(() => { const h = document.getElementById('hint'); if (!h.classList.contains('hidden') && h.querySelector('.hTitle').textContent !== '歩きが遅く感じたら') h.querySelector('.hOk').click(); }); await wait(250); }
  await setAuto(false); await wait(300); if (told) await shot('i3-camhint');
  ok('歩き始めに、視点の案内が出る', told);
  await ringTap('#aCam');
  const nearOk = await camTo(4); await shot('i3-near');
  await ringTap('#aLook'); await ringTap('#aLook');
  ok('「視点」で近く低くなり、景色から戻っても残る', nearOk && await camTo(4));
  await ringTap('#aCam');
  ok('もう一度「視点」で、うしろの視点へ戻る', await camTo(9));
  for (let i = 0; i < 60 && await camHint(); i++) await wait(250);
  await setAuto(true); await wait(6000); const again = await camHint(); await setAuto(false); await wait(300);
  ok('視点の案内は、もう出ない', !again && await page.evaluate(() => JSON.parse(localStorage.getItem('alps-hints')).seen.includes('cam')));
  // 向きの切り替え
  for (const [n, v] of [['横', L], ['縦', D.viewport]]) {
    await page.setViewportSize(v); await wait(1500);
    const c = await page.evaluate(() => { const r = document.getElementById('c').getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight, document.documentElement.scrollWidth]; }), o = await outside();
    ok(`${n}向きに変えると、画面の大きさが合い、ボタンがはみ出さない`, Math.abs(c[0] - c[2]) < 2 && Math.abs(c[1] - c[3]) < 2 && c[4] <= c[2] + 1 && !o.length, `${c.join(' ')} ${o.join('、')}`);
    await shot(`i4-${n === '横' ? 'land' : 'port'}`); await tidy(`${n}向き`);
    await page.tap('#aRing'); await wait(500); await shot(`i4-${n === '横' ? 'land' : 'port'}-ring`); await tidy(`${n}向きの行動の輪`); await page.tap('#aDrink'); await wait(400);
  }
  // もう一度開いて、タイトルから確認モードへ
  await page.reload();
  await page.waitForFunction(() => document.getElementById('title')?.classList.contains('hidden') === false, null, { timeout: 120000 });
  await wait(1000); await page.tap('#tCheck'); await wait(800);
  await fields('確認モード'); await shot('i5-check'); await tidy('確認モード');
  const dim = await page.evaluate(() => [...document.querySelectorAll('#checkBody select')].map((e) => { const n = (c) => c.match(/[\d.]+/g).map(Number), s = getComputedStyle(e); let p = e, b = n(s.backgroundColor); while (p.parentElement && (b[3] ?? 1) < 0.5) { p = p.parentElement; b = n(getComputedStyle(p).backgroundColor); } const L = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0), x = L(n(s.color)), y = L(b); return +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(1); }));
  ok('確認モードの選択欄の字が見える（字と地の明るさの比 4.5 以上）', dim.length > 0 && Math.min(...dim) >= 4.5, dim.join(' '));
  await page.setViewportSize(L);
  for (const [r, n, f] of [['alps', '一ノ俣橋：手前から', 'bridge-yari'], ['alps', '槍沢ロッヂ：庭から', 'hut-yari'], ['tanzawa', 'やせた鞍部の橋：手前から', 'bridge-okura'], ['tanzawa', '駒止茶屋：正面', 'hut-okura'], ['kisokoma', '千畳敷カールの看板', 'kiso-curl'], ['kisokoma', '宝剣山荘の正面', 'kiso-hut'], ['kisokoma', '木曽駒ヶ岳の山頂の神社と鳥居', 'kiso-top']]) {
    // 山域の欄で切り替え、一覧の名前のボタンを押す
    if (await page.locator('#ckList').isVisible()) { await page.tap('#ckList'); await wait(600); }
    const sel = page.locator('#checkBody .ckOpts select').first();
    if ((await sel.inputValue()) !== r) { await sel.selectOption(r); await page.waitForFunction((q) => window.__alps.world?.region.id === q && !document.getElementById('check').classList.contains('hidden'), r, { timeout: 60000 }); await wait(500); }
    await page.locator('#checkBody button', { hasText: n }).first().tap(); await wait(4500);
    ok(`確認モードで「${n}」が見える`, await page.evaluate((q) => window.__alps.state?.terrain.region.id === q, r)); await shot(`i6-${f}`);
  }
  ok('画面が拡大されていない', await page.evaluate(() => Math.abs((window.visualViewport?.scale ?? 1) - 1) < 0.01));
  console.log(name, 'だめだった所', ng.join('・') || 'なし');
  await ctx.close();
}

// ONLY=touch で iPhone の見え方と指の操作だけ、ONLY=tut でチュートリアルだけ、ONLY=main でいつもの流れだけ、ONLY=weight で重さの記録だけ、ONLY=iphone で iPhone をまねたチュートリアルと重さの記録だけ（IPHONE=1 で全部に足す）
if (!['main', 'iphone', 'weight', 'touch'].includes(process.env.ONLY)) {
  await tutorial('tland', 844, 390);
  await tutorial('tport', 390, 844);
}
// iPhone 13 の画面・タッチ・ユーザーエージェントをまねて（中身は Chromium。本物の Safari ではない）
if (process.env.ONLY === 'touch' || process.env.ONLY === 'iphone' || process.env.IPHONE) await iphone(WK ? 'webkit' : 'iphone');
if (process.env.ONLY === 'iphone' || process.env.IPHONE) {
  await tutorial('iphone-port', 0, 0, devices['iPhone 13']);
  await tutorial('iphone-land', 0, 0, devices['iPhone 13 landscape']);
}
if (!['tut', 'main', 'touch'].includes(process.env.ONLY)) await weight('iphone', devices['iPhone 13']);
if (!['tut', 'iphone', 'weight', 'touch'].includes(process.env.ONLY)) {
  await phone('land', 844, 390);
  await phone('port', 390, 844);
}

console.log(errors.length ? `コンソールのエラー ${errors.length} 件:\n${errors.join('\n')}` : 'コンソールのエラーなし');
await browser.close();
server.close();
