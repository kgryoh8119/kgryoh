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
const { chromium } = createRequire(import.meta.url)('playwright');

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
  // パッキングの「見た目」のタブ
  await page.click('#packTabs button:nth-child(2)');
  await wait(400);
  await shot('3b-look');
  await page.click('#packTabs button:nth-child(1)');
  await wait(300);
  await page.click('#goBtn');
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
  await page.click('#aGear');
  await wait(600);
  await shot('6-gear');
  await page.keyboard.press('KeyI');
  await wait(300);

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

await phone('land', 844, 390);
await phone('port', 390, 844);

console.log(errors.length ? `コンソールのエラー ${errors.length} 件:\n${errors.join('\n')}` : 'コンソールのエラーなし');
await browser.close();
server.close();
