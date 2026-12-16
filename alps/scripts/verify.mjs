// ブラウザで実際に動かして確認する（npm run build のあとに）
//   node scripts/verify.mjs [出力フォルダ]
// dist/index.html を開き、出発 → 歩く → 地震＆落石 → 滑落判定 → 嵐 の順に画面を撮り、
// コンソールのエラーと、状態の数値の変化を表示する。
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// playwright はこのリポジトリの依存には入れていない（入っている環境のものを使う）
const { chromium } = createRequire(import.meta.url)('playwright');

const out = resolve(process.argv[2] ?? 'shots');
mkdirSync(out, { recursive: true });
const url = pathToFileURL(resolve('dist/index.html')).href;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url);
await page.waitForFunction(() => !document.getElementById('startBtn').disabled, null, { timeout: 30000 });
await page.screenshot({ path: `${out}/0-packing.png` });

const snap = () => page.evaluate(() => {
  const s = window.__alps.state;
  const p = s.player;
  return {
    t: +s.t.toFixed(1), mode: p.mode, x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: +p.y.toFixed(0),
    hp: +p.hp.toFixed(1), stamina: +p.stamina.toFixed(1), core: +p.core.toFixed(2), mental: +p.mental.toFixed(1),
    rocks: s.rocks.length, quake: s.quake ? s.quake.label : null, slides: s.stats.slides, slips: s.stats.slips,
    collapses: s.collapses.length, detour: !!s.detour, weather: s.weather.kind,
    near: s.rocks.filter((r) => !r.resting).map((r) => `${(r.x - p.x).toFixed(0)},${(r.y - p.y).toFixed(0)},${(r.z - p.z).toFixed(0)}`).slice(0, 6).join(' '),
    log: s.log.slice(-3).map((e) => e.text),
  };
});
const wait = (ms) => page.waitForTimeout(ms);

// 自動の地震は切って、こちらのタイミングで起こす
await page.click('#startBtn');
await page.evaluate(() => { window.__alps.state.autoQuake = false; });
await wait(800);
console.log('出発', await snap());
await page.screenshot({ path: `${out}/1-start.png` });

// 歩く（W を押し続ける）
await page.keyboard.down('KeyW');
await wait(4000);
await page.keyboard.up('KeyW');
console.log('歩いたあと', await snap());
await page.screenshot({ path: `${out}/2-walk.png` });

// 大キレット（上に岩壁がある所）で地震＆落石
await page.evaluate(() => window.__alps.act('warp:kiretto'));
await wait(600);
await page.evaluate(() => { window.__alps.view.cam.dist = 34; window.__alps.view.cam.pitch = 0.45; });
await page.keyboard.press('KeyQ');
await page.waitForFunction(() => window.__alps.state.rocks.some((r) => !r.resting && Math.hypot(r.x - window.__alps.state.player.x, r.z - window.__alps.state.player.z) < 60), null, { timeout: 30000 });
// カメラを、いちばん近い転がっている石の方へ向ける
await page.evaluate(() => {
  const { state: s, view } = window.__alps, p = s.player;
  const r = s.rocks.filter((k) => !k.resting).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  if (r) { view.cam.yaw = Math.atan2(r.x - p.x, r.z - p.z); view.cam.dist = 12; view.cam.pitch = 0.2; }
});
await wait(400);
console.log('地震の最中', await snap());
await page.screenshot({ path: `${out}/3-quake.png` });
await page.waitForFunction(() => !window.__alps.state.quake, null, { timeout: 60000 });
await wait(1500);
// 崩落した所の方を向いて、上から見る
await page.evaluate(() => {
  const { state: s, view } = window.__alps, p = s.player, c = s.collapses[0];
  if (c) { view.cam.yaw = Math.atan2(c.x - p.x, c.z - p.z); view.cam.dist = 85; view.cam.pitch = 1.0; }
});
await wait(600);
console.log('地震のあと', await snap());
await page.screenshot({ path: `${out}/4-after-quake.png` });

// 上の斜面から石を落として、近づいたところを撮る
console.log('石を落とす', await page.evaluate(() => window.__alps.dropRocks(8, 0.35)));
await page.waitForFunction(() => {
  const s = window.__alps.state, p = s.player;
  return s.rocks.some((r) => !r.resting && r.age > 0.5 && Math.hypot(r.x - p.x, r.z - p.z) < 28);
}, null, { timeout: 30000 }).catch(() => console.log('近くに来た石なし'));
await page.evaluate(() => {
  const { state: s, view } = window.__alps, p = s.player;
  const r = s.rocks.filter((k) => !k.resting).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  if (r) { view.cam.yaw = Math.atan2(r.x - p.x, r.z - p.z); view.cam.dist = 7; view.cam.pitch = 0.05; }
});
await wait(300);
await page.screenshot({ path: `${out}/4b-rocks.png` });
await wait(6000);
console.log('落石のあと', await page.evaluate(() => {
  const s = window.__alps.state;
  return { hp: +s.player.hp.toFixed(1), rockHits: s.stats.rockHits, log: s.log.slice(-4).map((e) => e.text) };
}));
await page.evaluate(() => { window.__alps.view.cam.dist = 16; window.__alps.view.cam.pitch = 0.36; });

// 嵐
await page.keyboard.press('KeyV');
await page.keyboard.press('KeyV');
await wait(7000);
console.log('嵐', await snap());
await page.screenshot({ path: `${out}/5-storm.png` });

// 滑落判定：ピッケルを持って出直し、針が緑に入った瞬間に SPACE を押す
async function fallTest(name, skilled, items) {
  await page.evaluate((items) => {
    window.__alps.start({ start: 'minami', weather: 'clear', items });
    window.__alps.state.autoQuake = false;
    window.__alps.act('warp:kiretto');
  }, items);
  await wait(1500);
  await page.keyboard.press('KeyF');
  let shot = false;
  for (let i = 0; i < 600; i++) {
    const st = await page.evaluate((skilled) => {
      const s = window.__alps.state, p = s.player, sl = p.slide;
      if (p.mode !== 'slide' || !sl) return p.mode;
      const q = sl.qte;
      if (skilled && q.cooldown <= 0 && sl.arrest <= 0 && Math.abs(q.needle - q.center) < q.width * 0.35) window.__alps.act('arrest');
      return 'slide';
    }, skilled);
    if (st === 'slide' && !shot && i > 3) { shot = true; await page.screenshot({ path: `${out}/6-${name}-sliding.png` }); }
    if (st !== 'slide' && i > 3) break;
    await wait(20);
  }
  await wait(2500);
  const r = await page.evaluate(() => {
    const s = window.__alps.state, p = s.player;
    return { mode: p.mode, hp: +p.hp.toFixed(1), fracture: p.fracture, bleeding: p.bleeding, lost: p.lost, log: s.log.slice(-4).map((e) => e.text) };
  });
  console.log(`滑落テスト（${name}）`, r);
  await page.screenshot({ path: `${out}/7-${name}-after.png` });
}
const def = ['water', 'food', 'down', 'rain', 'helmet', 'firstaid', 'phone', 'map', 'tsuelt'];
await fallTest('axe-skilled', true, [...def, 'axe']);
await fallTest('hand-skilled', true, def);
await fallTest('hand-nopress', false, def);
await wait(2500);
await page.screenshot({ path: `${out}/8-end.png` });

console.log(errors.length ? `コンソールのエラー ${errors.length} 件:\n${errors.join('\n')}` : 'コンソールのエラーなし');
await browser.close();
