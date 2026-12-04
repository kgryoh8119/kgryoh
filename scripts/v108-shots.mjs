// v108：マラソンの装い（走る格好・仮装・ペースランナー・給水所・フィニッシュ・収容バス・遠くの列）を撮る。
// node scripts/v108-shots.mjs（先に npx vite build）。OUT=docs/shots/v108  POP=60000（月初の人口をこの数として数える）
// WHAT=near,start,costume,water,pacer,finish,sweep,far,wheel
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v108', POP = Number(process.env.POP ?? 60000), WHAT = (process.env.WHAT ?? 'near,start,costume,water,pacer,finish,sweep,far,wheel').split(',');
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1280, 800, 'sumino');
page.setDefaultTimeout(900000); await page.waitForTimeout(1500);
await page.evaluate(q => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality(q);
  s.notes = []; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none';
  const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.dayNo = 1; }, process.env.Q ?? 'mid');
const frames = (n, dt = 0.1) => page.evaluate(([n, dt]) => { const v = window.__sumu.view; for (let k = 0; k < n; k++) v.__frame.call(v, dt); }, [n, dt]);
/** cam を渡すと、注視点 cam（x, y, z）から距離 dist・角度 pitch・向き yaw の所にカメラを置いて撮る（ふだんの視点は 45m より近づけないため） */
let CAM = null;
const shoot = async name => { await page.evaluate(cam => { const v = window.__sumu.view; const tb = document.getElementById('toast'); if (tb) tb.style.display = 'none'; if (cam) { const cp = Math.cos(cam.pitch); v.camera.position.set(cam.x + Math.sin(cam.yaw) * cp * cam.dist, cam.y + 1.1 + Math.sin(cam.pitch) * cam.dist, cam.z + Math.cos(cam.yaw) * cp * cam.dist); v.camera.near = 0.3; v.camera.lookAt(cam.x, cam.y + 1.0, cam.z); v.camera.updateProjectionMatrix(); v.camera.updateMatrixWorld(); v.dayFx.raceTick(v.hour, v.camera.position, v.target.x, v.target.z, 10, performance.now() / 1000); } v.renderer.render(v.scene, v.camera); }, CAM); CAM = null; await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 86 }); console.log('shot', name); };
const mon = await page.evaluate(pop => { const S = window.__sumu, s = S.game.state; for (let m = s.month + 1; m < s.month + 30; m++) { const cal = ((m % 12) + 3) % 12 + 1; if (cal !== 11 && cal !== 2) continue; s.month = m; s.history.push({ ...s.history[s.history.length - 1], month: m, pop });
    const ev = window.__sumu.view.dayFx; ev.update(s, 9); if (ev.pending().some(e => e.id === 'marathon')) break; s.history.pop(); }
  S.ui.refresh(); document.getElementById('app').classList.add('photo'); return { month: s.month }; }, POP);
console.log('month', JSON.stringify(mon));
/** 時刻 hour、注視点 (x, z)（なければ会場）、距離・見下ろす角度・向き */
const at = async (hour, o = {}) => {
  await page.evaluate(([hour, o]) => { const S = window.__sumu, v = S.view; S.ui.onAct('dayev', 'marathon', document.body); v.hour = hour; v.clockRun = false; v.holiday = true;
    const R = v.dayFx.race; if (o.x === undefined && R.course) { const W = S.W; o.x = (R.course.hub % W + 0.5) * 30; o.z = (Math.floor(R.course.hub / W) + 0.5) * 30; }
    if (o.x !== undefined) { v.want.x = o.x; v.want.z = o.z; } v.want.dist = o.dist ?? 150; v.want.pitch = o.pitch ?? 0.5; if (o.yaw !== undefined) v.want.yaw = o.yaw;
    v.target.x = v.want.x; v.target.z = v.want.z; v.dist = v.want.dist; v.pitch = v.want.pitch; v.yaw = v.want.yaw; v.lifeKey = ''; }, [hour, o]);
  await frames(5); await page.evaluate(h => { window.__sumu.view.hour = h; window.__sumu.view.lifeKey = ''; }, hour); await frames(4);
  const info = await page.evaluate(() => { const v = window.__sumu.view, R = v.dayFx.race; return { race: R.info, hour: v.hour.toFixed(2) }; });
  console.log(hour, JSON.stringify(info)); return info; };
/** ランナー k（画面だけの人は f.n + j）のいまの位置と向き */
const posOf = k => page.evaluate(k => { const R = window.__sumu.view.dayFx.race, P = R.pos; return P[k * 3 + 1] > -1e8 ? { x: P[k * 3], y: P[k * 3 + 1], z: P[k * 3 + 2], yaw: R.yaw[k] } : null; }, k);
/** 走っている人の中から条件に合う人（near に人が多い所） */
const pick = (hour, cond) => page.evaluate(([hour, cond]) => { const S = window.__sumu, R = S.view.dayFx.race, f = R.field; const fn = new Function('f', 'k', 'R', 'hour', 'return ' + cond);
  const P = R.pos; let best = -1, bn = -1; for (let k = 0; k < f.n; k += 3) { if (P[k * 3 + 1] < -1e8 || !fn(f, k, R, hour)) continue; let n = 0; for (let q = 0; q < f.n; q += 2) if (P[q * 3 + 1] > -1e8 && Math.abs(P[q * 3] - P[k * 3]) < 15 && Math.abs(P[q * 3 + 2] - P[k * 3 + 2]) < 15) n++; if (n > bn) { bn = n; best = k; } } return { k: best, n: bn }; }, [hour, cond]);
const close = async (hour, k, dist, pitch, dyaw = 0.6) => { const p = await posOf(k); if (!p) { console.log('no pos', k); return false; } const yaw = p.yaw + Math.PI + dyaw; await at(hour, { x: p.x, z: p.z, dist: Math.max(45, dist), pitch: Math.max(0.16, pitch), yaw });
  const q = await posOf(k); CAM = { x: (q ?? p).x, y: (q ?? p).y, z: (q ?? p).z, dist, pitch, yaw }; return true; };

/** 近くから撮る：at のあと、注視点 (x, z) の近くにカメラを置く */
const near = async (hour, x, z, dist, pitch, yaw) => { await at(hour, { x, z, dist: Math.max(45, dist), pitch: Math.max(0.16, pitch), yaw }); const y = await page.evaluate(([x, z]) => window.__sumu.view.surfY(x, z), [x, z]); CAM = { x, y, z, dist, pitch, yaw }; };
await at(8.3);
if (WHAT.includes('start')) { // スタートのブロック（A・B・C…の札）と、号砲を待つ人の密集
  const b = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race, T = R.tab[R.tab.findIndex(Boolean)], n = T.length / 5, i = Math.max(0, n - 1 - 35); return { x: T[i * 5], z: T[i * 5 + 1], yaw: Math.atan2(T[i * 5 + 2], T[i * 5 + 3]) }; });
  await at(8.44, { x: b.x, z: b.z, dist: 62, pitch: 0.42, yaw: b.yaw + Math.PI * 0.8 }); await shoot('start-blocks');
  await near(8.44, b.x, b.z, 20, 0.3, b.yaw + Math.PI * 0.75); await shoot('start-blocks-near');
}
if (WHAT.includes('near')) { // 走っている人の近く（10 時ごろ、厚い中ほど）
  await at(9.9); const r = await pick(9.9, "f.cat[k] === 0 && R.mode[k] === 1 && f.T[k] > 15000 && f.T[k] < 18000"); console.log('near', JSON.stringify(r));
  if (r.k >= 0) { await close(9.9, r.k, 14, 0.18, 0.55); await shoot('runners-near'); await close(9.9, r.k, 9, 0.12, 2.6); await shoot('runners-near-front'); }
}
if (WHAT.includes('costume')) { // 仮装ランナー（後ろのほう）
  await at(10.4); const ks = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race, f = R.field, out = {}; for (let k = 0; k < f.n; k++) { const c = R.kits[k].costume; if (c && R.pos[k * 3 + 1] > -1e8 && R.mode[k] === 1 && !out[c]) out[c] = k; } return out; });
  console.log('costumes', JSON.stringify(ks)); let j = 0;
  for (const c of ['panda', 'banana', 'dino', 'sentai', 'mascot', 'bride', 'ninja', 'hero', 'santa', 'samurai', 'tutu', 'afro', 'bear', 'groom']) { const k = ks[c]; if (k === undefined) continue; if (j >= 6) break; await close(10.4, k, 7.5, 0.14, 2.4); await shoot(`costume-${c}`); j++; }
}
if (WHAT.includes('water')) { // 給水所（ボランティア・机・紙コップ・寄って歩く人）
  const st = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race; return R.stations()[1] ?? R.stations()[0]; }); console.log('station', JSON.stringify(st));
  const f0 = await page.evaluate(d => { const R = window.__sumu.view.dayFx.race, f = R.field; return f.gun[0] + d / 42195 * 16800 / 3600 + 0.12; }, st.d);
  await near(f0, st.x, st.z, 22, 0.35, Math.atan2(st.dx, st.dz) + 1.9); await shoot('water-station');
  await near(f0 + 0.9, (st.x + st.cx) / 2, (st.z + st.cz) / 2, 20, 0.6, Math.atan2(st.dx, st.dz) + 2.2); await shoot('water-station-cups');
}
if (WHAT.includes('pacer')) { // ペースランナー（風船と札）
  await at(9.6); const pj = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race; return R.xs.map((x, j) => x.kind === 'pacer' ? j : -1).filter(j => j >= 0); });
  const n = await page.evaluate(() => window.__sumu.view.dayFx.race.field.n); console.log('pacers', pj);
  if (pj.length) { await close(9.6, n + pj[2 % pj.length], 16, 0.22, 2.5); await shoot('pacer'); await close(9.6, n + pj[0], 40, 0.35, 2.3); await shoot('pacer-group'); }
}
if (WHAT.includes('wheel')) { // 車いすの部（号砲の前に出る）
  const n = await page.evaluate(() => window.__sumu.view.dayFx.race.field.n); const wj = await page.evaluate(() => window.__sumu.view.dayFx.race.xs.findIndex(x => x.kind === 'wheel'));
  await at(8.55); if (wj >= 0 && await close(8.55, n + wj, 12, 0.2, 2.4)) await shoot('wheelchair');
}
if (WHAT.includes('finish')) { // フィニッシュテープ（優勝の直前）と、完走した人（メダル・アルミシート・タオル）
  const w = await page.evaluate(() => window.__sumu.view.dayFx.race.winner); const b = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race, T = R.tab[R.tab.findIndex(Boolean)], n = T.length / 5, i = n - 1 - 8; return { x: T[i * 5], z: T[i * 5 + 1], yaw: Math.atan2(T[i * 5 + 2], T[i * 5 + 3]), x0: T[0], z0: T[1], yaw0: Math.atan2(T[2], T[3]) }; });
  await near(w - 0.003, b.x0, b.z0, 24, 0.25, b.yaw0 + 0.5); await shoot('finish-tape');
  await at(12.6, { x: b.x0, z: b.z0, dist: 50, pitch: 0.42, yaw: b.yaw0 + Math.PI + 0.6 }); await shoot('finish-medals');
  const r = await pick(12.6, "R.mode[k] === 3"); console.log('fin', JSON.stringify(r)); if (r.k >= 0) { await close(12.6, r.k, 6, 0.12, 2.6); await shoot('finish-medals-near'); }
}
if (WHAT.includes('sweep')) { // 収容バスと、その前を歩く最後の人たち・最後尾の係
  await at(12.2); const p = await page.evaluate(() => { const R = window.__sumu.view.dayFx.race, m = R.cars.get('0b'); return m && m.visible ? { x: m.position.x, z: m.position.z, yaw: m.rotation.y } : null; });
  console.log('bus', JSON.stringify(p)); if (p) { await near(12.2, p.x + Math.sin(p.yaw) * 14, p.z + Math.cos(p.yaw) * 14, 28, 0.25, p.yaw + 0.7); await shoot('sweeper-bus'); }
}
if (WHAT.includes('far')) { // 遠くから：列の全体（明るいシャツ・暗いパンツ）
  await at(9.8); const r = await pick(9.8, "f.cat[k] === 0 && R.mode[k] === 1");
  const p = await posOf(r.k); if (p) { await at(9.8, { x: p.x, z: p.z, dist: 260, pitch: 0.5, yaw: p.yaw + 2.2 }); await shoot('far-field'); await at(9.8, { x: p.x, z: p.z, dist: 120, pitch: 0.38, yaw: p.yaw + 2.4 }); await shoot('mid-field'); }
}
console.log('errors', errors.filter(e => !e.includes('TUNNEL') && !e.includes('404')).slice(0, 8)); await browser.close();
