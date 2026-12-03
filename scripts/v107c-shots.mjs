// v107c：線路の曲線の前後を撮る。node scripts/v107c-shots.mjs（先に npx vite build）。OUT=docs/shots/v107c/before など
//   住野市の空き地に、v106 までの道具が作る形の線路（東へ 14 区画 → 斜め 2 区画 → 南へ 10 区画 → 斜め 2 区画 → 東へ 15 区画、複線）を敷き、
//   1 つ目の曲線は地上、2 つ目の曲線は高架にして撮る。NEW=1（v107c 以降）では、v107c の決まり（90 度は斜め 5 区画、S 字の間は 7 区画以上）に合う形の線も南に並べて撮る。
//   撮るもの：曲線の近景（斜めから）・線の全景・高架の曲線と橋脚・曲線を走る列車
import { open } from './shot.mjs';
import fs from 'fs';
const OUT = process.env.OUT ?? 'docs/shots/v107c/after', NEW = !!process.env.NEW;
fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await open(1100, 720, 'sumino');
page.setDefaultTimeout(1800000); await page.waitForTimeout(2500);
await page.evaluate(q => { const S = window.__sumu, g = S.game, s = g.state; s.tutorial.done = true; s.goalPick = false; g.speed = 0; S.fixedQuality = true; S.view.setQuality(q);
  s.notes = []; S.ui.refresh(); const md = document.getElementById('modal'); if (md) md.style.display = 'none';
  document.getElementById('app').classList.add('photo'); const v = S.view; v.clockRun = false; v.weatherForce = 'clear'; v.__frame = v.frame; v.frame = () => {}; v.hour = 10; v.applyTime?.(); }, process.env.Q ?? 'high');
const cam = (x, z, d, pitch, yaw) => page.evaluate(([x, z, d, p, y]) => { const v = window.__sumu.view; Object.assign(v.want, { x, z, dist: d, pitch: p, yaw: y }); v.target.x = x; v.target.z = z; v.dist = d; v.pitch = p; v.yaw = y; }, [x, z, d, pitch, yaw]);
const shoot = async (name, frames = 6) => { await page.evaluate(n => { const v = window.__sumu.view; for (let k = 0; k < n; k++) v.__frame.call(v, 0.05); v.renderer.render(v.scene, v.camera); }, frames);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84 }); console.log('shot', name); };

// 空き地（建物・道路・線路・水・林・公園がない 40×22 区画）を探し、線路を敷く
const sc = await page.evaluate(NEW => { const S = window.__sumu, s = S.game.state, v = S.view, W = S.W, H = s.road.length / W, m = v.map;
  const free = i => !s.occ[i] && !s.road[i] && !s.rail[i] && !m.water[i] && !m.forest[i] && !(m.park && m.park[i]) && !(m.blocked && m.blocked[i]);
  const RW = 40, RH = NEW ? 44 : 22; let at = null;
  for (let y = 6; y < H - RH - 4 && !at; y++) for (let x = 6; x < W - RW - 4 && !at; x++) { let ok = true; for (let yy = y; yy < y + RH && ok; yy++) for (let xx = x; xx < x + RW && ok; xx++) if (!free(yy * W + xx)) ok = false; if (ok) at = [x, y]; }
  if (!at) return null;
  const [X, Y] = at, T = [], put = (x, y) => T.push((Y + y) * W + X + x);
  for (let x = 1; x <= 14; x++) put(x, 2);
  put(15, 3); put(16, 4);
  for (let y = 5; y <= 14; y++) put(16, y);
  put(17, 15); put(18, 16);
  for (let x = 19; x <= 33; x++) put(x, 16);
  T.forEach((i, k) => { s.rail[i] = 2; s.railGrade[i] = (k >= 14 + 2 + 6) ? 1 : 0; s.zone[i] = 0; });
  let T2 = null;
  if (NEW) { // v107c の決まりに合う形の 2 本目を 21 区画南に：東へ 8 → 斜め 5 → 南へ 8 → 斜め 5 → 東へ 10（複線。2 つ目の曲線は高架）
    T2 = []; let x = 1, y = 23; const P2 = (xx, yy) => T2.push((Y + yy) * W + X + xx); P2(x, y);
    for (const [dx, dy, n] of [[1, 0, 8], [1, 1, 5], [0, 1, 8], [1, 1, 5], [1, 0, 10]]) for (let k = 0; k < n; k++) { x += dx; y += dy; P2(x, y); }
    T2.forEach((i, k) => { s.rail[i] = 2; s.railGrade[i] = k >= 9 + 5 + 4 ? 1 : 0; s.zone[i] = 0; });
  }
  s.roadVersion++; v.sigRoad = ''; for (let k = 0; k < 4; k++) v.__frame.call(v, 0.05);
  return { X, Y, T, T2, W }; }, NEW);
if (!sc) { console.log('空き地が見つかりません'); process.exit(1); }
console.log('scene', sc.X, sc.Y, 'tiles', sc.T.length, sc.T2 ? 'new ' + sc.T2.length : '');
const C = (x, y) => [(sc.X + x + 0.5) * 30, (sc.Y + y + 0.5) * 30];
// 曲線の大きさ（描いた線の点から、3 点の円で半径を測る。約 30m の弦）
const radius = await page.evaluate(() => { const v = window.__sumu.view; return v.railPaths.map(P => { const n = P.p.length / 3; let mn = 1e9; const st = Math.max(1, Math.round(30 / (P.len / (n - 1))));
  for (let j = st; j < n - st; j++) { const ax = P.p[(j - st) * 3], az = P.p[(j - st) * 3 + 2], bx = P.p[j * 3], bz = P.p[j * 3 + 2], cx = P.p[(j + st) * 3], cz = P.p[(j + st) * 3 + 2];
    const a = Math.hypot(bx - ax, bz - az), b = Math.hypot(cx - bx, cz - bz), c = Math.hypot(cx - ax, cz - az), cr = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)); if (cr > 1e-6) mn = Math.min(mn, a * b * c / (2 * cr)); }
  return { len: Math.round(P.len), minR: Math.round(mn) }; }); });
console.log('radius', JSON.stringify(radius));
fs.writeFileSync(`${OUT}/radius.json`, JSON.stringify(radius, null, 1));

const [c1x, c1z] = C(15.5, 3.5), [c2x, c2z] = C(17.5, 15.5);
await cam(c1x - 10, c1z + 10, 150, 0.5, 2.3); await shoot('curve-near');
await cam(c1x - 10, c1z + 10, 90, 0.22, 2.0); await shoot('curve-low');
{ const [ax, az] = C(17, 9); await cam(ax, az, 880, 1.05, 0.0); await shoot('overview'); }
await cam(c2x, c2z, 150, 0.33, 4.2); await shoot('elevated-curve');
// 列車を 1 つ目の曲線へ（線の点のうち曲線の中ほどにいちばん近い所）
const ok = await page.evaluate(([cx, cz]) => { const v = window.__sumu.view; let best = null;
  v.railPaths.forEach((P, k) => { const n = P.p.length / 3; for (let j = 0; j < n; j++) { const d = Math.hypot(P.p[j * 3] - cx, P.p[j * 3 + 2] - cz); if (!best || d < best.d) best = { d, k, at: P.d[j] }; } });
  const tr = v.trains.find(t => t.path === best.k) ?? v.trains[0]; if (!tr) return false;
  tr.path = best.k; tr.d = best.at + 20; tr.dir = 1; tr.trail = []; tr.wait = 0; tr.v = 0; tr.stopAt = NaN;
  // 先頭の通った跡を作る（後ろの車両が線をたどるため）：少し手前から走らせる
  tr.d = best.at - 60; for (let k = 0; k < 40; k++) { tr.v = 0; tr.d += 2; v.__frame.call(v, 0.0001); }
  for (const o of v.trains) if (o !== tr) o.d = -1e9 * 0; // ほかはそのまま
  return true; }, [c1x - 6, c1z + 6]);
console.log('train', ok);
await page.evaluate(() => { const v = window.__sumu.view; for (const t of v.trains) t.wait = 1e6; });
await cam(c1x - 10, c1z + 10, 70, 0.3, 2.2); await shoot('train-curve', 2);
await cam(c1x - 10, c1z + 10, 120, 0.85, 2.2); await shoot('train-curve-top', 2);
if (NEW && sc.T2) {
  const [nx, nz] = C(17, 32); await cam(nx, nz, 880, 1.05, 0.0); await shoot('new-overview');
  { const [qx, qz] = C(11.5, 25.5); await cam(qx - 10, qz + 10, 150, 0.5, 2.3); await shoot('new-curve-near'); }
  { const [qx, qz] = C(19.5, 38.5); await cam(qx, qz, 170, 0.33, 4.2); await shoot('new-elevated-curve'); }
  // 列車を新しい線の 1 つ目の曲線へ
  await page.evaluate(([cx, cz]) => { const v = window.__sumu.view; let best = null;
    v.railPaths.forEach((P, k) => { const n = P.p.length / 3; for (let j = 0; j < n; j++) { const d = Math.hypot(P.p[j * 3] - cx, P.p[j * 3 + 2] - cz); if (!best || d < best.d) best = { d, k, at: P.d[j] }; } });
    const tr = v.trains[1] ?? v.trains[0]; if (!tr) return; tr.path = best.k; tr.dir = 1; tr.trail = []; tr.wait = 0; tr.stopAt = NaN; tr.d = best.at - 60; for (let k = 0; k < 40; k++) { tr.v = 0; tr.d += 2; v.__frame.call(v, 0.0001); } for (const t of v.trains) t.wait = 1e6; }, C(11.5, 25.5));
  { const [qx, qz] = C(11.5, 25.5); await cam(qx - 10, qz + 10, 70, 0.3, 2.2); await shoot('new-train-curve', 2); await cam(qx - 10, qz + 10, 120, 0.85, 2.2); await shoot('new-train-curve-top', 2); }
}
console.log('errors', JSON.stringify(errors.filter(e => !e.includes('404') && !e.includes('TUNNEL')).slice(0, 5)));
await browser.close();
