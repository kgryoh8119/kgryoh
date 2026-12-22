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

const out = resolve(process.argv[2] ?? 'shots');
mkdirSync(out, { recursive: true });
const root = resolve('dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!path.startsWith(root) || !existsSync(path)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((ok) => server.listen(0, ok));
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
  await page.waitForFunction(() => !document.getElementById('title').classList.contains('hidden'), null, { timeout: 120000 });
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
  await page.waitForFunction(() => !document.getElementById('end').classList.contains('hidden'), null, { timeout: 30000 });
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
  await page.waitForFunction(() => !document.getElementById('title').classList.contains('hidden'), null, { timeout: 120000 });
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
  await page.waitForFunction(() => !document.getElementById('title').classList.contains('hidden'), null, { timeout: 120000 });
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
      await page.waitForFunction(() => !document.getElementById('end').classList.contains('hidden'), null, { timeout: 30000 });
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
  await page.waitForFunction(() => window.__alps && !document.getElementById('title').classList.contains('hidden'), null, { timeout: 120000 });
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

// ONLY=tut でチュートリアルだけ、ONLY=main でいつもの流れだけ、ONLY=weight で重さの記録だけ、ONLY=iphone で iPhone をまねたチュートリアルと重さの記録だけ（IPHONE=1 で全部に足す）
if (!['main', 'iphone', 'weight'].includes(process.env.ONLY)) {
  await tutorial('tland', 844, 390);
  await tutorial('tport', 390, 844);
}
// iPhone 13 の画面・タッチ・ユーザーエージェントをまねて（中身は Chromium。本物の Safari ではない）
if (process.env.ONLY === 'iphone' || process.env.IPHONE) {
  await tutorial('iphone-port', 0, 0, devices['iPhone 13']);
  await tutorial('iphone-land', 0, 0, devices['iPhone 13 landscape']);
}
if (!['tut', 'main'].includes(process.env.ONLY)) await weight('iphone', devices['iPhone 13']);
if (!['tut', 'iphone', 'weight'].includes(process.env.ONLY)) {
  await phone('land', 844, 390);
  await phone('port', 390, 844);
}

console.log(errors.length ? `コンソールのエラー ${errors.length} 件:\n${errors.join('\n')}` : 'コンソールのエラーなし');
await browser.close();
server.close();
