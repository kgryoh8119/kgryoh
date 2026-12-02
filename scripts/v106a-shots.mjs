// v106a：天気と季節・保育所の待機児童の列・駅で降りた人を撮る。
// node scripts/v106a-shots.mjs（先に npx vite build）。OUT=docs/shots/v106a  TAG=after  WHAT=rain,snow,season,paddy,care,plaza  Q=mid
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v106a', TAG = process.env.TAG ?? 'after', WHAT = (process.env.WHAT ?? 'rain,snow,season,paddy,care,plaza').split(',');
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1000, 640, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
await page.evaluate(q => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality(q);
  s.notes = []; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none';
  document.getElementById('app').classList.add('photo'); const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.dayNo = 1; }, process.env.Q ?? 'mid');
const info = await page.evaluate(() => { const S = window.__sumu, s = S.game.state, W = S.W; let x = 0, y = 0, n = 0;
  for (const b of s.buildings) if (b.hh) { const h = b.hh.reduce((a, c) => a + c, 0); x += b.x * h; y += b.y * h; n += h; }
  const cx = x / n, cy = y / n, near = l => { let best = null, bv = 1e9; for (const b of l) { const d = Math.abs(b.x - cx) + Math.abs(b.y - cy); if (d < bv) { bv = d; best = b; } } return best; };
  const care = near(s.buildings.filter(b => ['nursery', 'nurseryS', 'nurseryL', 'privNursery', 'kindergarten'].includes(b.kind) && b.status === 'operating'));
  const st = near(s.buildings.filter(b => b.kind === 'station' && b.status === 'operating'));
  const park = near(s.buildings.filter(b => ['park', 'parkM', 'parkL'].includes(b.kind) && b.status === 'operating'));
  const ctr = b => b ? (b.y + Math.floor(b.h / 2)) * W + b.x + Math.floor(b.w / 2) : -1;
  const v = S.view; let pd = -1; if (v.paddy) { v.paddy.geometry.computeBoundingBox(); const bb = v.paddy.geometry.boundingBox; const pa = v.paddy.geometry.attributes.position; // 田がまとまっている所（区画ごとに数える）
    const cnt = new Map(); for (let i = 0; i < pa.count; i += 9) { const k = Math.floor(pa.getZ(i) / 30) * W + Math.floor(pa.getX(i) / 30); cnt.set(k, (cnt.get(k) ?? 0) + 1); }
    let bk = -1, bv = -1; for (const [k] of cnt) { let sum = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += cnt.get(k + dy * W + dx) ?? 0; if (sum > bv) { bv = sum; bk = k; } } pd = bk; void bb; }
  return { pop: Math.round(s.stats.pop), c: Math.round(cy) * W + Math.round(cx), care: ctr(care), careId: care?.id, st: ctr(st), stId: st?.id, park: ctr(park), paddy: pd, month: s.month }; });
console.log(JSON.stringify(info));
const sim = sec => page.evaluate(sec => { const v = window.__sumu.view, s = window.__sumu.game.state; for (let t = 0; t < sec; t += 0.1) { v.lifeT += 0.1; v.updateCamera(0.1); v.moveAgents(s, 0.1); } }, sec);
/** 暦の月 cm にして、天気 wx に（季節の色・田んぼ・天気を更新） */
const setup = (cm, wx) => page.evaluate(([cm, wx]) => { const v = window.__sumu.view, s = window.__sumu.game.state; s.month = 12 + ((cm + 9) % 12); v.weatherForce = wx; v.wKey = ''; v.updateWeather(s, 0.016); v.updatePaddy?.(s, 0.016); v.applyTime?.(); }, [cm, wx]);
const at = (hour, tile, d, pitch = 0.7, yaw = 0.7) => page.evaluate(([h, t, d, p, y]) => { const v = window.__sumu.view; v.hour = h; v.holiday = false; v.applyTime?.(); v.focus(t, d); v.pitch = p; v.yaw = y; v.want.yaw = y; v.want.pitch = p; v.want.dist = d; v.target.x = v.want.x; v.target.z = v.want.z; v.dist = d; v.agentSpawnAt.x = -1e9; v.spawnAgents(); }, [hour, tile, d, pitch, yaw]);
const shoot = async name => { await page.evaluate(() => { const v = window.__sumu.view; for (let k = 0; k < 4; k++) v.__frame.call(v, 0.05); v.renderer.render(v.scene, v.camera); });
  await page.screenshot({ path: `${OUT}/${name}-${TAG}.jpg`, type: 'jpeg', quality: 80 }); console.log('shot', name, await page.evaluate(() => { const v = window.__sumu.view; return { kind: v.weather.kind, rain: +v.weather.rain.toFixed(2), snow: +v.weather.snow.toFixed(2), peds: v.peds.length, taxi: v.cars.filter(a => a.rt?.taxi).length, umb: v.peds.filter(a => a.L && a.L.bits & 4).length }; })); };
if (WHAT.includes('rain') && info.st >= 0) { await setup(5, 'rain'); await at(8, info.st, Number(process.env.RD ?? 110), 0.55, 0.6); await sim(6); await shoot('station-rain-8am'); await at(8, info.st, 45, 0.3, 2.2); await sim(2); await shoot('station-rain-near'); }
if (WHAT.includes('snow')) { await setup(0, 'snow'); await at(11, info.c, 220, 0.75, 0.7); await sim(3); await shoot('residential-snow'); }
if (WHAT.includes('season')) { const t = info.park >= 0 ? info.park : info.c;
  for (const [cm, nm] of [[3, 'spring-apr'], [10, 'autumn-nov'], [0, 'winter-jan'], [6, 'summer-jul']]) { await setup(cm, 'clear'); await at(11, t, 130, 0.62, 0.9); await sim(1); await shoot(`season-${nm}`); } }
if (WHAT.includes('care') && info.care >= 0) { await setup(5, 'clear'); await page.evaluate(() => { const s = window.__sumu.game.state; s.stats.waitlist = 80; }); await at(10, info.care, 45, 0.75, Number(process.env.CY ?? 0.5)); await sim(2);
  console.log(JSON.stringify(await page.evaluate(id => window.__sumu.view.occOf?.(id), info.careId))); await shoot('care-waitlist'); }
if (WHAT.includes('plaza') && info.st >= 0) { await setup(5, 'clear'); await at(8, info.st, Number(process.env.PD ?? 120), Number(process.env.PP ?? 0.85), 0.6);
  await page.evaluate(id => { const v = window.__sumu.view; v.stArrs.set(id, [v.lifeT - 40, v.lifeT - 4]); v.stArr.set(id, v.lifeT - 4); }, info.stId); await sim(14);
  console.log('routes', await page.evaluate(id => [...window.__sumu.view.plaza.values()].map(p => p.rt.length), info.stId)); await shoot('station-plaza-8am'); }
if (WHAT.includes('paddy')) { // 住野市には田んぼが無いので、田園の地形（v70 の種）で
  await page.evaluate(() => { const S = window.__sumu, g = S.game; g.reset({ seed: 2e9 + 2 * 1e6 + 261011 }); const s = g.state; s.tutorial.done = true; s.goalPick = false; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none'; S.view.clockRun = false; g.speed = 0; });
  await page.waitForTimeout(5000); await page.evaluate(() => { const v = window.__sumu.view; v.__frame.call(v, 0.1); v.__frame.call(v, 2); });
  const pd = await page.evaluate(() => { const S = window.__sumu, v = S.view, W = S.W; if (!v.paddy) return -1; const pa = v.paddy.geometry.attributes.position, cnt = new Map();
    for (let i = 0; i < pa.count; i += 9) { const k = Math.floor(pa.getZ(i) / 30) * W + Math.floor(pa.getX(i) / 30); cnt.set(k, (cnt.get(k) ?? 0) + 1); }
    let bk = -1, bv = -1; for (const [k] of cnt) { let sum = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += cnt.get(k + dy * W + dx) ?? 0; if (sum > bv) { bv = sum; bk = k; } } return bk; });
  console.log('paddy', pd);
  if (pd >= 0) for (const [cm, nm] of [[6, 'jul'], [8, 'sep'], [0, 'jan']]) { await setup(cm, 'clear'); await at(11, pd, 380, 0.7, 0.7); await sim(0.5); await shoot(`paddy-${nm}`); } }
console.log('errors', errors.filter(e => !e.includes('TUNNEL') && !e.includes('404')).slice(0, 5)); await browser.close();
