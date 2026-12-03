// v107c：線路の曲線（半径）。在来線の本線は半径 160m 以上（省令の解釈基準）、駅のホームは直線か半径 600m 以上。
// 描画の線の形（sim/railgeo.ts → render/rails.ts）・線路を敷く判定（planRail）・駅の置き場所・オートの延伸・古い保存データを確かめる
import { describe, it, expect } from 'vitest';
import { newGame, dispatch, seedForTerrain, W, H, idx, getMap, buildable, checkPlace, railBlocks } from '../src/sim/index';
import { addBuilding } from '../src/sim/events';
import { isLocked } from '../src/sim/mayor';
import { planBranch, runs, FAR } from '../src/autorail';
import { planLine } from '../src/sim/raildev';
import { railGeometry, geoSrc, tightCurves, R_MIN, R_PF, formHalf, type GeoSrc } from '../src/sim/railgeo';
import { railCorner } from '../src/sim/railnet';
import { serialize, deserialize } from '../src/sim/save';
import { buildRailPaths, railAt, railCant } from '../src/render/rails';
import type { GameState } from '../src/sim/index';
import '../src/sim/wire';

const D: Record<string, [number, number]> = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1], a: [1, 1], b: [1, -1], c: [-1, 1], d: [-1, -1] };
/** (x0, y0) から、文字の向き（E 東・S 南・a 南東…）に 1 区画ずつ進む区画の並び */
function path(x0: number, y0: number, moves: string): number[] { const out = [idx(x0, y0)]; let x = x0, y = y0; for (const ch of moves) { x += D[ch][0]; y += D[ch][1]; out.push(idx(x, y)); } return out; }
const rep = (c: string, n: number) => c.repeat(n);
/** 区画の並びだけの、まわりに何もない状態 */
function bare(tiles: number[], lv = 2, extra: Partial<GeoSrc> = {}): GeoSrc {
  const set = new Set(tiles);
  return { rail: i => set.has(i) ? lv : 0, grade: () => 0, kind: () => 0, road: () => 0, occ: () => 0, wide: () => false, stations: [], ...extra };
}
/** 空いている w×h の場所（線路・道路・建物・水・林のない、市の区域の中）を探す */
function freeArea(s: GameState, w: number, h: number): [number, number] | null {
  const m = getMap(s.seed);
  const ok = (i: number) => !s.occ[i] && !s.road[i] && !s.rail![i] && buildable(m, i) && !isLocked(s, i) && !m.water[i];
  for (let y = 3; y + h < H - 3; y += 2) for (let x = 3; x + w < W - 3; x += 2) {
    let good = true; for (let dy = -1; dy <= h && good; dy++) for (let dx = -1; dx <= w; dx++) if (!ok(idx(x + dx, y + dy))) { good = false; break; }
    if (good) return [x, y];
  }
  return null;
}

describe('v107c 描画する線の曲線の半径', () => {
  it('90 度の曲がり（斜め 5 区画・前後 4 区画まっすぐ）は半径 160m 以上の、なめらかな曲線になる（路盤は用地の中）', () => {
    for (const lv of [1, 2]) {
      const [g] = railGeometry(bare(path(20, 20, rep('E', 4) + rep('a', 5) + rep('S', 4)), lv), W * H);
      expect(g.minR).toBeGreaterThanOrEqual(R_MIN);
      expect(g.over).toBeLessThan(0.6);
      // 点の間隔はほぼ 3m、曲率は少しずつ変わる（緩和曲線：隣の点との差が小さい）
      for (let j = 1; j < g.n; j++) expect(Math.abs(g.kap[j] - g.kap[j - 1])).toBeLessThan(1 / 1500);
    }
  });
  it('まっすぐな斜めの線（区画は階段状）は、ほぼ直線になる', () => {
    const t: number[] = []; for (let k = 0; k <= 30; k++) { const i = idx(20 + k, 20 + Math.round(k * 0.4)); if (t[t.length - 1] !== i) t.push(i); }
    for (let j = 1; j < t.length - 1; j++) { const u = t[j - 1], v = t[j + 1]; if (Math.abs(u % W - v % W) === 1 && Math.abs(((u / W) | 0) - ((v / W) | 0)) === 1) { t.splice(j, 1); j--; } }
    const [g] = railGeometry(bare(t), W * H);
    expect(g.minR).toBeGreaterThan(400);
  });
  it('前の形（斜め 2 区画の 90 度）は、用地の中でいちばん大きい半径にはなるが、基準より急なので点検で見つかる', () => {
    const geos = railGeometry(bare(path(20, 20, rep('E', 10) + rep('a', 2) + rep('S', 10))), W * H);
    expect(geos[0].minR).toBeLessThan(R_MIN);
    expect(geos[0].minR).toBeGreaterThan(60); // 前の描画（約 30〜60m）よりは大きい
    expect(tightCurves(geos, W).length).toBe(1);
  });
  it('描画（render/rails.ts）の線も同じ形：半径・カント（曲がる向きの外側が上がる、105mm まで）', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107301) }); s.tutorial.done = true; s.cash = 1e9;
    const a = freeArea(s, 16, 12); expect(a).not.toBeNull();
    const [x0, y0] = a!, t = path(x0 + 1, y0 + 1, rep('E', 4) + rep('a', 5) + rep('S', 4));
    expect(dispatch(s, { type: 'rail', tiles: t, level: 2, grade: 0 }).ok).toBe(true);
    const P = buildRailPaths(s, getMap(s.seed)).find(p => p.tile.some(i => t.includes(i)) && p.tile.every(i => t.includes(i)))!;
    expect(P).toBeDefined();
    expect(P.minR!).toBeGreaterThanOrEqual(R_MIN);
    let maxC = 0; for (let j = 0; j < P.d.length; j++) { maxC = Math.max(maxC, Math.abs(P.cant![j]) * 1.067); if (Math.abs(P.kap![j]) > 1 / 1000) expect(Math.sign(P.cant![j])).toBe(-Math.sign(P.kap![j])); }
    expect(maxC).toBeGreaterThan(0.05); expect(maxC).toBeLessThanOrEqual(0.1051);
    // 東から南へ（z は南向き）：法線 (−tz, tx) は南向き＝曲線の内側。内側が下がる（外側が上がる）のでカントは負
    expect(railCant(P, P.len / 2)).toBeLessThan(0);
  });
});

describe('v107c 線路を敷く判定', () => {
  it('急なカーブ（斜め 2 区画で 90 度）は理由を示して断り、緩い曲線（斜め 5 区画）は敷ける', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107302) }); s.tutorial.done = true; s.cash = 1e9;
    const a = freeArea(s, 30, 14); expect(a).not.toBeNull();
    const [x0, y0] = a!;
    const tight = path(x0 + 1, y0 + 1, rep('E', 5) + rep('a', 2) + rep('S', 5));
    const r1 = dispatch(s, { type: 'rail', tiles: tight, level: 2, grade: 0 });
    expect(r1.ok).toBe(false); expect(r1.msg).toMatch(/急なカーブ.*半径 約 \d+m.*160m/);
    expect(tight.every(i => !s.rail![i])).toBe(true);
    const good = path(x0 + 14, y0 + 1, rep('E', 4) + rep('a', 5) + rep('S', 4));
    expect(dispatch(s, { type: 'rail', tiles: good, level: 2, grade: 0 }).ok).toBe(true);
    expect(tightCurves(railGeometry(geoSrc(s), W * H), W).filter(c => good.includes(c.tile))).toEqual([]);
  });
  it('斜めの角の区画は線路の用地：建物・用途を置けない（地下の線路なら置ける）', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107303) }); s.tutorial.done = true; s.cash = 1e9;
    const a = freeArea(s, 16, 12); expect(a).not.toBeNull();
    const [x0, y0] = a!, t = path(x0 + 1, y0 + 1, rep('E', 4) + rep('a', 5) + rep('S', 4));
    expect(dispatch(s, { type: 'rail', tiles: t, level: 1, grade: 0 }).ok).toBe(true);
    const has = (i: number) => !!s.rail![i], corners: number[] = [];
    for (let y = y0 - 1; y < y0 + 13; y++) for (let x = x0 - 1; x < x0 + 17; x++) if (railCorner(has, idx(x, y))) corners.push(idx(x, y));
    expect(corners.length).toBeGreaterThanOrEqual(8); // 斜め 5 区画（つなぎ目 6 か所の両側）
    for (const i of corners) { expect(railBlocks(s, i)).toBe(true); expect(s.zone[i]).toBe(0); }
    const c = corners[2], pc = checkPlace(s, 'house', c % W, (c / W) | 0, true);
    expect(pc.level).toBe('error'); expect(pc.reasons.join()).toMatch(/線路と重なって/);
    for (const i of t) s.railGrade![i] = 2;
    expect(railBlocks(s, c)).toBe(false);
  });
  it('駅は直線の所に置ける。曲線（半径 600m 未満）の横には置けない', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107304) }); s.tutorial.done = true; s.cash = 1e9;
    const a = freeArea(s, 22, 14); expect(a).not.toBeNull();
    const [x0, y0] = a!, t = path(x0 + 1, y0 + 2, rep('E', 12) + rep('a', 5) + rep('S', 5));
    expect(dispatch(s, { type: 'rail', tiles: t, level: 1, grade: 0 }).ok).toBe(true);
    // 直線の横（区画 x0+3..x0+5 の上の列）：曲線の理由は出ない
    const ok = checkPlace(s, 'station', x0 + 3, y0 + 1, false);
    expect(ok.reasons.join()).not.toMatch(/曲線/);
    // 曲線の外側の横（斜めの区間の右上）：ホームが曲線にかかる
    const bad = checkPlace(s, 'station', x0 + 17, y0 + 4, false);
    expect(bad.level).toBe('error'); expect(bad.reasons.join()).toMatch(/ホームが曲線にかかります.*600m/);
    // 置いた駅のホームの所は、描画でも半径 600m 以上（直線）
    s.buildings.filter(b => b.kind === 'station').forEach(b => { b.status = 'operating'; });
    addBuilding(s, 'station', x0 + 3, y0 + 1, 'operating', 0);
    const g = railGeometry(geoSrc(s), W * H).find(c => c.tiles.includes(t[4]))!;
    expect(g.pfR).toBeGreaterThanOrEqual(R_PF);
  });
});

describe('v107c オートの延伸・鉄道会社の新線', () => {
  it('オートの支線は、敷いた後の線の形で半径 160m 以上・新駅のホームは直線', () => {
    const s = newGame({ seed: seedForTerrain('coast', 261011) }); s.tutorial.done = true; s.cash = 1e7;
    const m = getMap(s.seed), sts = s.buildings.filter(b => b.kind === 'station');
    const far = (x: number, y: number) => sts.every(b => Math.abs(b.x + 1 - x) + Math.abs(b.y - y) > FAR + 4);
    let n = 0;
    for (let y = 4; y < H - 4 && n < 120; y++) for (let x = 4; x < W - 4 && n < 120; x++) {
      const i = idx(x, y);
      if (!far(x, y) || s.occ[i] || s.road[i] || s.rail![i] || !buildable(m, i) || isLocked(s, i)) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => s.road[idx(x + dx, y + dy)])) continue;
      if (Math.abs(x - 34) + Math.abs(y - 30) > 14) continue;
      addBuilding(s, 'apartment', x, y, 'operating', 0); n++;
    }
    const bp = planBranch(s, 60);
    expect(bp).not.toBeNull();
    for (const r of runs(bp!.grade)) expect(dispatch(s, { type: 'rail', tiles: bp!.tiles.slice(r.a, r.b), level: 1, grade: r.g as 0 | 1 | 2 }).ok).toBe(true);
    const st = addBuilding(s, 'station', bp!.site[0], bp!.site[1], 'operating', 0); void st;
    const add = new Set(bp!.tiles), geos = railGeometry(geoSrc(s), W * H).filter(g => g.tiles.some(t => add.has(t)));
    expect(geos.length).toBeGreaterThan(0);
    expect(tightCurves(geos, W, add)).toEqual([]);
    for (const g of geos) expect(g.over).toBeLessThan(0.6);
  });
  it('鉄道会社の新線の計画も、半径 160m 以上', () => {
    const s = newGame({ seed: seedForTerrain('coast', 261011) }); s.tutorial.done = true;
    const m = getMap(s.seed), sts = s.buildings.filter(b => b.kind === 'station'); let n = 0;
    for (let y = 4; y < H - 4 && n < 160; y++) for (let x = 4; x < W - 4 && n < 160; x++) {
      const i = idx(x, y);
      if (sts.some(b => Math.hypot(b.x + 1 - x, b.y - y) < 18) || s.occ[i] || s.road[i] || s.rail![i] || !buildable(m, i) || isLocked(s, i)) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => s.road[idx(x + dx, y + dy)])) continue;
      if (Math.abs(x - 40) + Math.abs(y - 34) > 16) continue;
      addBuilding(s, 'apartment', x, y, 'operating', 0); n++;
    }
    const r = planLine(s, 0);
    if (!r) return; // つくれる所がないときは、何も敷かない（急な線を敷くよりよい）
    const add = new Set(r.tiles), src = geoSrc(s, { tiles: add, level: 1, grade: i => r.grade[r.tiles.indexOf(i)] ?? 0 });
    for (const [x, y] of r.stations) src.stations.push({ x, y, w: 3, h: 1 });
    expect(tightCurves(railGeometry(src, W * H).filter(g => g.tiles.some(t => add.has(t))), W, add)).toEqual([]);
  });
});

describe('v107c 列車は中心線の上・建物や道路と重ならない', () => {
  it('列車の台車は中心線の上にあり、車体の中ほどは曲線の内側へ寄るだけ（半径 160m 以上で 20cm 以内）', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107305) }); s.tutorial.done = true; s.cash = 1e9;
    const a = freeArea(s, 16, 12); expect(a).not.toBeNull();
    const [x0, y0] = a!, t = path(x0 + 1, y0 + 1, rep('E', 4) + rep('a', 5) + rep('S', 4));
    expect(dispatch(s, { type: 'rail', tiles: t, level: 1, grade: 0 }).ok).toBe(true);
    const P = buildRailPaths(s, getMap(s.seed)).find(p => p.tile.every(i => t.includes(i)))!;
    const near = (x: number, z: number) => { let b = 1e9; for (let j = 0; j < P.d.length - 1; j++) { const ax = P.p[j * 3], az = P.p[j * 3 + 2], bx = P.p[j * 3 + 3], bz = P.p[j * 3 + 5], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); b = Math.min(b, Math.hypot(ax + dx * u - x, az + dz * u - z)); } return b; };
    for (let d = 12; d < P.len - 12; d += 5) {
      const [fx, , fz] = railAt(P, d - 6.9), [rx, , rz] = railAt(P, d + 6.9);
      expect(near(fx, fz)).toBeLessThan(0.05); expect(near(rx, rz)).toBeLessThan(0.05);
      expect(near((fx + rx) / 2, (fz + rz) / 2)).toBeLessThan(0.2);
    }
  });
  it('路盤は、建物の区画・道路の帯に入らない（角の区画に古い建物があれば、その分だけ内側を通る）', () => {
    const t = path(20, 20, rep('E', 4) + rep('a', 5) + rep('S', 4)), set = new Set(t);
    // まわりの区画はすべて建物（線路と角の区画を除く）
    const has = (i: number) => set.has(i);
    const occ = (i: number) => set.has(i) || railCorner(has, i) ? 0 : 1;
    const [g] = railGeometry(bare(t, 2, { occ }), W * H);
    expect(g.over).toBeLessThan(0.6); expect(g.minR).toBeGreaterThanOrEqual(R_MIN);
    // 点ごとに、路盤の端が建物の区画（0.5m の余裕を除く）に入っていない
    const hw = formHalf(2) - 0.05;
    for (let j = 0; j < g.n; j++) { const x = g.p[j * 2], z = g.p[j * 2 + 1], tx = (j < g.n - 1 ? g.p[j * 2 + 2] - x : x - g.p[j * 2 - 2]), tz = (j < g.n - 1 ? g.p[j * 2 + 3] - z : z - g.p[j * 2 - 1]), L = Math.hypot(tx, tz) || 1;
      for (const o of [-hw, hw]) { const px = x - tz / L * o, pz = z + tx / L * o, ti = Math.floor(pz / 30) * W + Math.floor(px / 30), fx = px - Math.floor(px / 30) * 30, fz = pz - Math.floor(pz / 30) * 30;
        if (occ(ti)) expect(Math.min(fx, 30 - fx, fz, 30 - fz)).toBeLessThan(0.6); } }
    // 角の区画に道路（地上）があれば、その車線と歩道の帯を避ける
    const corner = t.map((_, k) => k).flatMap(() => []) as number[]; void corner;
    const road = (i: number) => !set.has(i) && railCorner(has, i) ? 1 : 0;
    const [g2] = railGeometry(bare(t, 2, { road }), W * H);
    expect(g2.over).toBeLessThan(0.6);
  });
});

describe('v107c 古い保存データ', () => {
  it('急な曲線のまま保存された線路は、読み込んでも壊れず、半径を大きくして描き、点検で見つかる', () => {
    const s = newGame({ seed: seedForTerrain('plain', 107306) }); s.tutorial.done = true;
    const a = freeArea(s, 30, 16); expect(a).not.toBeNull();
    const [x0, y0] = a!, t = path(x0 + 1, y0 + 1, rep('E', 10) + rep('a', 2) + rep('S', 10).slice(0, 12));
    for (const i of t) { s.rail![i] = 2; s.railGrade![i] = 0; } // 前の版の判定（45 度ずつ）で敷いた線
    const r = deserialize(serialize(s)); expect(r.ok).toBe(true);
    const s2 = (r as { state: GameState }).state;
    expect(t.every(i => s2.rail![i] === 2)).toBe(true); // 区画はそのまま
    const geos = railGeometry(geoSrc(s2), W * H), bad = tightCurves(geos, W);
    expect(bad.some(c => t.includes(c.tile))).toBe(true);
    const P = buildRailPaths(s2, getMap(s2.seed)).find(p => p.tile.every(i => t.includes(i)))!;
    expect(P.minR!).toBeGreaterThan(60); // 前の描画（約 30〜60m）より大きい
    expect(P.p.every(v => Number.isFinite(v))).toBe(true);
  });
});
