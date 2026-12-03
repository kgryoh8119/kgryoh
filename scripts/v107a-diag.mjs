// v107a：市民マラソンの日の 1 コマの重さ（どこに時間がかかるか）を測る。node scripts/v107a-diag.mjs（先に npx vite build）
import { open } from './shot.mjs';
const { browser, page, errors } = await open(1280, 800, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
const t0 = Date.now();
console.log(await page.evaluate(() => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality('mid');
  const v = S.view; v.clockRun = false; v.__frame = v.frame; v.frame = () => {};
  const T = v.__t = {}; const wrap = (o, k, n) => { const f = o[k]; if (typeof f !== 'function') return; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { T[n] = (T[n] ?? 0) + performance.now() - t; } }; };
  for (const k of ['moveAgents', 'rebuildLife', 'moveLife', 'spawnAgents', 'updateLod', 'rebuildTown']) wrap(v, k, k);
  for (const k of ['setup', 'tick', 'buildBarriers', 'buildStatic']) wrap(v.dayFx.race, k, 'race.' + k);
  wrap(v.renderer, 'render', 'render');
  let t = performance.now(); for (let k = 0; k < 3; k++) v.__frame.call(v, 0.1); return 'base3 ' + (performance.now() - t).toFixed(0); }));
console.log('t', Date.now() - t0);
console.log(await page.evaluate(() => { const S = window.__sumu, s = S.game.state, v = S.view; for (let m = s.month + 1; m < s.month + 30; m++) { const cal = ((m % 12) + 3) % 12 + 1; if (cal !== 11 && cal !== 2) continue; s.month = m; s.history.push({ ...s.history[s.history.length - 1], month: m, pop: Number(new URLSearchParams(location.search).get('pop') ?? 60000) }); v.dayFx.update(s, 9); if (v.dayFx.pending().some(e => e.id === 'marathon')) break; s.history.pop(); }
  for (const k in v.__t) delete v.__t[k];
  let t = performance.now(); S.ui.onAct('dayev', 'marathon', document.body); const a = performance.now() - t; v.hour = 9.5; const out = [a.toFixed(0)];
  for (let k = 0; k < 6; k++) { t = performance.now(); v.__frame.call(v, 0.1); out.push((performance.now() - t).toFixed(0)); }
  const T = {}; for (const k in v.__t) T[k] = +v.__t[k].toFixed(0);
  return out.join(' ') + ' ' + JSON.stringify(T) + JSON.stringify(v.dayFx.race.info); }));
console.log('t', Date.now() - t0, errors.slice(0, 5));
await browser.close();
