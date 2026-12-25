// 富士山の道の設備：傾いた鉄柵、土留めの箱、鋼の壁、鉄杭と鎖・綱、板の段、敷石、鳥居、狛犬、合目の板、宝永火口の机など。
// どの区間に何があるかは、2017〜2025 年の山行記録の写真と空中写真から。鋼の壁と土留めの線は空中写真でなぞった（±3 m）。
// 段・柵・杭の 1 つずつの位置と寸法、始まりと終わり、壁の高さは推定。歩く速さには影響させない
import { heightBase, insideHut, nearestTrail, trailDistAt, type Terrain } from './terrain.ts';
import { bldsNear } from './buildings.ts';

import type { RouteBit } from './routebits.ts';
import { hash2 } from './trees.ts';

export type LL = readonly [number, number];
export interface P { x: number; z: number; s: number; dx: number; dz: number }
/** 四つのルートの色（道標の帯）：吉田 黄・須走 赤・富士宮 青・御殿場 緑 */
export const BANDS = { 吉田: '#e2b72c', 須走: '#c8372e', 富士宮: '#2f62ad', 御殿場: '#3f8f4e' } as const;
type Route = keyof typeof BANDS;

/** 小屋の前の「ここは○合目」の板 */
const GOUME: [hut: string, text: string, route: Route][] = [
  ['花小屋', '七合目', '吉田'], ['日の出館', '七合目', '吉田'], ['七合目トモエ館', '七合目', '吉田'], ['鎌岩館', '七合目', '吉田'], ['富士一館', '七合目', '吉田'], ['鳥居荘', '七合目', '吉田'], ['東洋館', '七合目', '吉田'],
  ['太子館', '八合目', '吉田'], ['蓬莱館', '八合目', '吉田'], ['白雲荘', '八合目', '吉田'], ['元祖室', '八合目', '吉田'], ['本八合目富士山ホテル', '本八合目', '吉田'], ['御来光館', '八合五勺', '吉田'],
  ['長田山荘', '六合目', '須走'], ['瀬戸館', '本六合目', '須走'], ['大陽館', '七合目', '須走'], ['見晴館', '本七合目', '須走'], ['下江戸屋', '八合目', '須走'], ['胸突江戸屋', '本八合目', '須走'],
  ['雲海荘', '六合目', '富士宮'], ['御来光山荘', '新七合目', '富士宮'], ['山口山荘', '元祖七合目', '富士宮'], ['池田館', '八合目', '富士宮'], ['万年雪山荘', '九合目', '富士宮'], ['胸突山荘', '九合五勺', '富士宮'],
  ['半蔵坊', '新六合目', '御殿場'], ['わらじ館', '七合四勺', '御殿場'], ['砂走館', '七合五勺', '御殿場'], ['赤岩八合館', '七合九勺', '御殿場'],
];

/** 黒い鋼の壁（横桟つき。谷側は垂直、山側に控え） */
const STEEL: LL[][] = [
  [[35.37127, 138.73810], [35.37043, 138.73885]], [[35.37032, 138.73812], [35.36986, 138.73857]], [[35.36975, 138.73835], [35.36917, 138.73856]],
  [[35.36982, 138.73877], [35.36982, 138.73901], [35.37004, 138.73950], [35.37014, 138.73978]], [[35.37190, 138.73994], [35.37219, 138.74038], [35.37231, 138.74062], [35.37245, 138.74086]],
];
/** 土留めの箱（六合目から花小屋まで）。red は赤茶 */
const CRIBS: [LL, LL, red?: boolean][] = [
  [[35.38559, 138.74630], [35.38535, 138.74646]], [[35.38450, 138.74636], [35.38399, 138.74660]], [[35.38410, 138.74685], [35.38386, 138.74701], true], [[35.38380, 138.74660], [35.38348, 138.74675]],
  [[35.38370, 138.74692], [35.38324, 138.74713]], [[35.38318, 138.74641], [35.38280, 138.74676]], [[35.38276, 138.74632], [35.38261, 138.74644], true], [[35.38250, 138.74628], [35.38207, 138.74669]],
  [[35.38209, 138.74515], [35.38176, 138.74524]], [[35.38171, 138.74510], [35.38136, 138.74532], true], [[35.38071, 138.74458], [35.38032, 138.74490], true], [[35.37955, 138.74378], [35.37928, 138.74378]],
];

/** 登山道の網の上の、いちばん短い線（2 点の近くの道から道へ） */
export function lane(t: Terrain, a: LL, b: LL, all = false): P[] {
  const w = (q: LL) => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat }), A = w(a), B = w(b), h0 = nearestTrail(t, A.x, A.z), h1 = nearestTrail(t, B.x, B.z);
  type Q = { x: number; z: number };
  const out: Q[][] = [], key = (p: Q) => `${Math.round(p.x)},${Math.round(p.z)}`;
  if (h0.trail === h1.trail) { const [i, j] = [h0.index, h1.index]; out.push(i < j ? h0.trail.pts.slice(i, j + 1) : h0.trail.pts.slice(j, i + 1).reverse()); } else {
    const D = new Map<string, { d: number; way: Q[][] }>(), P0 = h0.trail.pts, open: string[] = [];
    const put = (k: string, d: number, way: Q[][]) => { const o = D.get(k); if (!o || d < o.d) { D.set(k, { d, way }); if (!open.includes(k)) open.push(k); } };
    put(key(P0[0]), P0[h0.index].s, [P0.slice(0, h0.index + 1).reverse()]); put(key(P0[P0.length - 1]), h0.trail.length - P0[h0.index].s, [P0.slice(h0.index)]);
    let best: { d: number; way: Q[][] } | null = null;
    while (open.length) {
      open.sort((p, q) => D.get(p)!.d - D.get(q)!.d);
      const k = open.shift()!, o = D.get(k)!;
      if (best && o.d > best.d) break;
      for (const tr of t.trails) {
        if (tr.kind !== 'path' && !all) continue;
        const L = tr.pts, f = key(L[0]) === k, g = key(L[L.length - 1]) === k;
        if (!f && !g) continue;
        if (tr === h1.trail) { const s = L[h1.index].s, d = o.d + (f ? s : tr.length - s); if (!best || d < best.d) best = { d, way: [...o.way, f ? L.slice(0, h1.index + 1) : L.slice(h1.index).reverse()] }; }
        put(key(f ? L[L.length - 1] : L[0]), o.d + tr.length, [...o.way, f ? L : [...L].reverse()]);
      }
    }
    if (best) out.push(...best.way);
  }
  const r: P[] = [];
  for (const q of out.flat()) { const l = r[r.length - 1], d = l ? Math.hypot(q.x - l.x, q.z - l.z) : 0; if (l && d < 0.05) continue; r.push({ x: q.x, z: q.z, s: l ? l.s + d : 0, dx: 0, dz: 0 }); }
  r.forEach((p, i) => { const u = r[Math.max(0, i - 1)], v = r[Math.min(r.length - 1, i + 1)], l = Math.hypot(v.x - u.x, v.z - u.z) || 1; p.dx = (v.x - u.x) / l; p.dz = (v.z - u.z) / l; });
  return r;
}
/** 線の上の、距離 s の点 */
export function at(L: P[], s: number): P {
  let i = 1; while (i < L.length - 1 && L[i].s < s) i++;
  const a = L[i - 1], b = L[i], l = b.s - a.s || 1, f = (s - a.s) / l;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, s, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
}

/** 溶岩の岩場を登る所（世界座標の折れ線と、線からの幅）。ほかの道は、段のない砂れきの道。区間は記録の写真から、始まりと終わりは推定 */
const ROCKY: [w: number, line: [number, number][]][] = [
  [48, [[4752, 2590], [4732, 2629], [4696, 2707], [4667, 2744], [4620, 2817], [4638, 2907], [4560, 3010], [4495, 3111], [4461, 3197]]], // 吉田 日の出館〜蓬莱館
  [60, [[3990, 3830], [3912, 3888], [3850, 3950], [3780, 3992], [3735, 4030]]], // 吉田 九合目〜山頂
  [70, [[3935, 5580], [3850, 5420], [3736, 5257], [3640, 5140], [3559, 5038], [3560, 4880], [3565, 4760]]], // 富士宮 八合目〜山頂
  [30, [[3860, 4745], [3790, 4735], [3700, 4722]]], // 御殿場 山頂の手前
];
/** 足もとの道の作り：ash 砂れき（段なし）、rock 溶岩の岩場、pave 須走口の敷石 */
export function fujiWay(x: number, z: number): 'ash' | 'rock' | 'pave' {
  if (x > 7700 && x < 7860 && z > 3795 && z < 3990) return 'pave';
  for (const [w, L] of ROCKY) for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(ax + dx * u - x, az + dz * u - z) < w) return 'rock';
  }
  return 'ash';
}
export function fujiBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], xz = (q: LL) => ({ x: (q[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - q[0]) * t.meta.mLat }), H = (x: number, z: number) => heightBase(t, x, z);
  const hutAt = (n: string): LL => { const p = t.places.find((o) => o.name === n)!; return [t.meta.latN - p.z / t.meta.mLat, t.meta.lonW + p.x / t.meta.mLon]; };
  /** 小屋と建物から m 離れているか */
  const clear = (x: number, z: number, m: number) => !t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 60 && insideHut(h, x, z, m)) && !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m));
  /** 谷側は進む向きの右（1）か左（-1）か */
  const down = (p: P) => (H(p.x - p.dz * 4, p.z + p.dx * 4) < H(p.x + p.dz * 4, p.z - p.dx * 4) ? 1 : -1);
  const off = (p: P, o: number, on = 0) => ({ x: p.x - p.dz * o + p.dx * on, z: p.z + p.dx * o + p.dz * on });
  /** 2 点を結ぶ長い物。正面は、進む向きの右 */
  const line = (a: { x: number; z: number }, b: { x: number; z: number }, q: Partial<RouteBit> & Pick<RouteBit, 'kind'>) => out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(-(b.z - a.z), b.x - a.x), len: Math.hypot(b.x - a.x, b.z - a.z), ...q });
  /** 道のわきの杭と綱（鎖）。side：1 右・-1 左・0 谷側・2 両側。skip は歯抜けの割合 */
  const rope = (L: P[], s0: number, s1: number, side: number, look: RouteBit['look'], gap = 3, o = 1.75, skip = 0) => {
    for (const e of side === 2 ? [1, -1] : [side]) for (let s = Math.max(0, s0); s + gap <= Math.min(s1, L[L.length - 1].s); s += gap) {
      if (skip && hash2(Math.floor(s / (gap * 6)), Math.round(L[0].x), 61) < skip) continue;
      const p = at(L, s), q = at(L, s + gap), k = e || down(at(L, s + gap / 2)), a = off(p, k * o), b = off(q, k * o);
      if (Math.min(trailDistAt(t, a.x, a.z), trailDistAt(t, b.x, b.z), trailDistAt(t, (a.x + b.x) / 2, (a.z + b.z) / 2)) < 1.1 || !clear(a.x, a.z, 3.6) || !clear(b.x, b.z, 3.6)) continue;
      line(a, b, { kind: 'rope', look });
    }
  };
  /** 道を横切る段：w は幅、run は 1 まとまりの長さ、n はその段の数 */
  const steps = (L: P[], s0: number, s1: number, w: number, run: number, n: number, look: RouteBit['look'], min = 0.16) => {
    for (let s = s0 + run / 2; s + run / 2 <= Math.min(s1, L[L.length - 1].s); s += run) {
      const p = at(L, s), a = at(L, s - run / 2), b = at(L, s + run / 2);
      if (Math.hypot(b.x - a.x, b.z - a.z) < run * 0.94 || Math.abs(H(b.x, b.z) - H(a.x, a.z)) / run < min || !clear(p.x, p.z, 2.4)) continue;
      const u = H(b.x, b.z) > H(a.x, a.z) ? 1 : -1;
      // 正面（手前）は下の側
      out.push({ kind: 'steps', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(-(b.x - a.x) * u, -(b.z - a.z) * u), len: w, h: run, up: n, look });
    }
  };
  const wall = (pts: LL[], kind: 'crib' | 'steel', h: number, look: RouteBit['look']) => {
    for (let i = 1; i < pts.length; i++) {
      const a = xz(pts[i - 1]), b = xz(pts[i]), L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.round(L / 4);
      for (let k = 0; k < n; k++) {
        let p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n }, q = { x: a.x + ((b.x - a.x) * (k + 1)) / n, z: a.z + ((b.z - a.z) * (k + 1)) / n };
        // 正面は谷側
        const m = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, dx = (q.x - p.x) / 4, dz = (q.z - p.z) / 4;
        if (H(m.x - dz * 4, m.z + dx * 4) > H(m.x + dz * 4, m.z - dx * 4)) [p, q] = [q, p];
        if ([p, q, m].some((c) => trailDistAt(t, c.x, c.z) < 1.9) || !clear(m.x, m.z, 1.5)) continue;
        line(p, q, { kind, h, look });
      }
    }
  };
  const rock = (x: number, z: number, r: number) => { if (trailDistAt(t, x, z) > r + 1 && clear(x, z, r + 0.6)) out.push({ kind: 'boulder', x, z, yaw: hash2(Math.round(x), Math.round(z), 62) * 6.3, len: r * 2 }); };
  /** 線の上の、点 q にいちばん近い所の距離 */
  const near = (L: P[], q: LL) => { const c = xz(q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
  const gate = (L: P[], s: number, look: RouteBit['look'], w = 3.4) => { const p = at(L, s); out.push({ kind: 'torii', x: p.x, z: p.z, yaw: Math.atan2(-p.dx, -p.dz), len: w, look }); return p; };
  const sign = (p: P, side: number, text: string, route: Route, o = 1.9) => { const q = off(p, side * o); out.push({ kind: 'mark', x: q.x, z: q.z, yaw: Math.atan2(-p.dx + p.dz * side * 0.4, -p.dz - p.dx * side * 0.4), len: 0.3, text, band: BANDS[route] }); };

  // ---------------------------------------------------------------- 吉田
  const y6: LL = [35.38423, 138.74732], Y1 = lane(t, y6, hutAt('花小屋')), end = (L: P[]) => L[L.length - 1].s;
  for (const [a, b, red] of CRIBS) wall([a, b], 'crib', red ? 1.7 : 2.2, red ? 'red' : 'black');
  // 折り返しごとの、外側へ傾いた鉄の柵
  for (let s = 14, last = -99; s < end(Y1) - 14; s += 2) {
    const a = at(Y1, s - 7), b = at(Y1, s + 7), cr = a.dx * b.dz - a.dz * b.dx, dot = a.dx * b.dx + a.dz * b.dz;
    if (dot > 0.2 || s - last < 26) continue;
    last = s;
    // 角の外側：曲がる向きの反対
    const k = cr > 0 ? -1 : 1, p = at(Y1, s), ox = a.dx - b.dx, oz = a.dz - b.dz, l = Math.hypot(ox, oz) || 1, nx = ox / l, nz = oz / l;
    for (const u of [-3.3, 0, 3.3]) { const c = { x: p.x + nx * 3.4 - nz * u * k, z: p.z + nz * 3.4 + nx * u * k }; if (trailDistAt(t, c.x, c.z) > 1.8 && clear(c.x, c.z, 2)) out.push({ kind: 'ifence', x: c.x, z: c.z, yaw: Math.atan2(-nx, -nz), len: 3.1, h: 2.7 }); }
  }
  steps(Y1, 20, end(Y1), 2.6, 5, 3, 'brown', 0.2);
  // 花小屋から太子館：岩場の両わきに、黄色い反射の付いた鉄の杭と白い鎖
  const Y2 = lane(t, hutAt('花小屋'), hutAt('太子館'));
  rope(Y2, 40, end(Y2) - 20, 2, 'white', 3.2, 1.65, 0.18);
  gate(Y2, near(Y2, [35.37666, 138.74277]), 'red');
  // 太子館から元祖室：石積み・赤茶の鉄の壁・土留めの丸太
  const Y3 = lane(t, hutAt('太子館'), hutAt('元祖室'));
  for (const [s0, s1, h, look] of [[30, 74, 1.5, 'gray'], [190, 250, 1.8, 'red'], [330, 380, 1.5, 'gray'], [450, 500, 1.2, 'wood']] as const) for (let s = s0; s < s1; s += 4) {
    const p = at(Y3, s), q = at(Y3, s + 4), k = -down(at(Y3, s + 2)), a = off(p, k * 2.6), b = off(q, k * 2.6);
    if (trailDistAt(t, (a.x + b.x) / 2, (a.z + b.z) / 2) < 1.9 || !clear(a.x, a.z, 3) || !clear(b.x, b.z, 3)) continue;
    // 山側の土を受ける壁なので、正面は道の側
    line(k > 0 ? b : a, k > 0 ? a : b, { kind: 'crib', h, look });
  }
  rope(Y3, 20, end(Y3), 0, 'white', 3.4, 1.7, 0.25); steps(Y3, 10, end(Y3), 2.4, 5, 3, 'brown', 0.26);
  // 元祖室から本八合目：幅 3 m の板の階段と、黄色と黒の綱
  const Y4 = lane(t, hutAt('元祖室'), hutAt('本八合目富士山ホテル'));
  steps(Y4, 50, 330, 3, 4, 7, 'wood', 0.12); rope(Y4, 40, 340, 0, 'yellow', 3, 2, 0);
  for (const w of STEEL) wall(w, 'steel', 3.6, 'black');
  // 御来光館から山頂：綱と大岩、上の鳥居の前の石段と狛犬一対
  const Y5 = lane(t, hutAt('御来光館'), [35.365651, 138.732967]);
  rope(Y5, 20, end(Y5) - 40, 0, 'white', 3.4, 1.7, 0.4); steps(Y5, 60, end(Y5) - 60, 2.6, 5, 3, 'brown', 0.3);
  { const s = near(Y5, [35.36612, 138.73352]), p = at(Y5, s - 1.5); for (const k of [-1, 1]) { const q = off(p, k * 2.5); out.push({ kind: 'koma', x: q.x, z: q.z, yaw: Math.atan2(-p.dx, -p.dz), len: 0.8, h: k }); }
    steps(Y5, s - 9, s - 2, 2.8, 3.5, 6, 'gray', 0.05); }
  // ---------------------------------------------------------------- 須走
  const S0: LL = [35.36605, 138.77875], S1 = lane(t, S0, hutAt('長田山荘'));
  for (let s = 40; s < 210; s += 3) { const p = at(S1, s + 1.5); out.push({ kind: 'pave', x: p.x, z: p.z, yaw: Math.atan2(p.dx, p.dz), len: 2.4, h: 3 }); }
  steps(S1, 214, 226, 2.6, 6, 6, 'gray', 0.02); gate(S1, 212, 'wood');
  { const p = at(S1, 228); for (const k of [-1, 1]) { const q = off(p, k * 2.4); out.push({ kind: 'koma', x: q.x, z: q.z, yaw: Math.atan2(-p.dx, -p.dz), len: 0.7, h: k }); } }
  steps(S1, 260, end(S1), 2, 5, 3, 'wood', 0.2);
  for (let s = 270, k = 1; s < end(S1); s += 14, k = -k) { const q = off(at(S1, s), k * 1.5); if (clear(q.x, q.z, 3) && trailDistAt(t, q.x, q.z) > 1) out.push({ kind: 'stake', x: q.x, z: q.z, yaw: 0, len: 0.08, look: 'yellow' }); }
  const S2 = lane(t, hutAt('長田山荘'), hutAt('下江戸屋'));
  rope(S2, 30, end(S2) - 10, 0, 'white', 3.4, 1.7, 0.45); steps(S2, 20, end(S2), 2.2, 5, 2, 'brown', 0.3);
  { const L = lane(t, hutAt('大陽館'), hutAt('見晴館')); gate(L, Math.max(6, end(L) - 16), 'wood', 3.8); const M = lane(t, S0, hutAt('長田山荘')); gate(M, end(M) - 16, 'wood', 3); }
  // ---------------------------------------------------------------- 富士宮
  const F0: LL = [35.33665, 138.73395], F1 = lane(t, hutAt('雲海荘'), hutAt('御来光山荘')), F2 = lane(t, hutAt('御来光山荘'), hutAt('山口山荘')), F3 = lane(t, hutAt('山口山荘'), hutAt('池田館')), F4 = lane(t, hutAt('池田館'), hutAt('万年雪山荘')), F5 = lane(t, hutAt('万年雪山荘'), hutAt('胸突山荘')), F6 = lane(t, hutAt('胸突山荘'), hutAt('頂上富士館'));
  sign(at(lane(t, F0, hutAt('雲海荘')), 22), 1, '富士宮ルート\n五合目', '富士宮');
  rope(F1, 20, end(F1) - 10, 0, 'black', 3.4, 1.7, 0.4);
  // 幅の広い丸太の階段
  steps(F2, 16, end(F2) - 8, 3, 4, 4, 'log', 0.16); rope(F2, 14, end(F2) - 8, 0, 'black', 3.2, 2.1, 0.2);
  for (const L of [F3, F4, F5, F6]) { rope(L, 12, end(L) - 10, 0, 'black', 3.2, 1.7, 0.25); steps(L, 12, end(L) - 10, 2.2, 5, 2, 'gray', 0.36); }
  // 八合目の上の、白い柱 2 本
  { const p = at(F4, near(F4, [35.35220, 138.73508])); for (const k of [-1, 1]) { const c = off(p, k * 2.2); out.push({ kind: 'pillar', x: c.x, z: c.z, yaw: Math.atan2(-p.dx, -p.dz), len: 0.3, h: 4.5, look: 'white' }); } }
  // ---------------------------------------------------------------- 御殿場
  const G0: LL = [35.33555, 138.7950], G1 = lane(t, G0, hutAt('大石茶屋')), G2 = lane(t, hutAt('大石茶屋'), hutAt('半蔵坊')), G3 = lane(t, hutAt('半蔵坊'), hutAt('わらじ館')), G4 = lane(t, hutAt('わらじ館'), hutAt('赤岩八合館')), G5 = lane(t, hutAt('赤岩八合館'), hutAt('頂上富士館'));
  gate(G1, 46, 'wood', 3.6);
  { const p = at(G1, 34), q = off(p, 3); out.push({ kind: 'board', x: q.x, z: q.z, yaw: Math.atan2(-p.dx + p.dz * 0.5, -p.dz - p.dx * 0.5), len: 1.7, h: 1, up: 1.4, look: 'brown', text: '御殿場ルート\n新五合目 1440 m', band: BANDS.御殿場 }); }
  rope(G1, 60, end(G1) - 16, 2, 'white', 4, 2, 0); rope(G2, 24, 420, 2, 'white', 4, 2, 0.2);
  sign(at(G2, 1789), 1, '新五合五勺\n1920 m', '御殿場'); sign(at(G2, 3493), 1, '次郎坊\n2384 m', '御殿場');
  for (const [L, s0, gap] of [[G2, 440, 42], [G3, 20, 32]] as const) for (let s = s0, k = 1; s < end(L) - 15; s += gap, k = -k) { const q = off(at(L, s), k * 1.7); if (trailDistAt(t, q.x, q.z) > 1.1 && clear(q.x, q.z, 3)) out.push({ kind: 'stake', x: q.x, z: q.z, yaw: 0, len: 0.09, look: 'wood' }); }
  // 大砂走り：綱はなく、杭だけ
  { const L = lane(t, [35.34888, 138.76035], [35.35215, 138.7452]); for (let s = 30, k = 1; s < end(L); s += 48, k = -k) { const q = off(at(L, s), k * 3); if (trailDistAt(t, q.x, q.z) > 1.4 && clear(q.x, q.z, 3)) out.push({ kind: 'stake', x: q.x, z: q.z, yaw: 0, len: 0.09, look: 'wood' }); } }
  rope(G4, 10, end(G4) - 8, 0, 'white', 3.4, 1.8, 0.3); rope(G5, 20, end(G5) - 160, 0, 'white', 3.4, 1.8, 0.5);
  // 山頂の手前：大岩のあいだを、白黒の綱に沿って抜け、木の鳥居をくぐる
  { const e = end(G5); rope(G5, e - 160, e - 24, 0, 'black', 3, 1.7, 0); for (let s = e - 150; s < e - 26; s += 5) for (const k of [-1, 1]) { const h = hash2(Math.round(s), k + 2, 63), r = 0.5 + 0.9 * h, q = off(at(G5, s + h * 3), k * (r + 1.9 + 2 * hash2(Math.round(s), k + 5, 63))); rock(q.x, q.z, r); } gate(G5, e - 30, 'wood', 3.2); }
  // ---------------------------------------------------------------- 宝永：第一火口の底の机と長いす、頂上への杭と綱
  { const c = xz([35.34083, 138.74525]);
    for (let i = 0, n = 0; i < 24 && n < 3; i++) { const a = i * 0.9, r = 5 + i * 0.6, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (trailDistAt(t, x, z) < 2.8 || out.some((o) => o.kind === 'desk' && Math.hypot(o.x - x, o.z - z) < 5)) continue; n++; const y = i * 1.3; out.push({ kind: 'desk', x, z, yaw: y, len: 1.7, look: 'wood' }); for (const k of [-0.85, 0.85]) out.push({ kind: 'seat', x: x + Math.sin(y) * k, z: z + Math.cos(y) * k, yaw: y, len: 1.7, look: 'wood' }); }
    for (let i = 0; i < 34; i++) { const a = hash2(i, 1, 64) * 6.3, r = 8 + 46 * hash2(i, 2, 64); rock(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 0.35 + 0.8 * hash2(i, 3, 64) ** 2); }
    const L = lane(t, [35.34083, 138.74525], [35.34373, 138.75213]); rope(L, 60, end(L) - 14, 0, 'white', 4, 2, 0.15);
    // 頂上の囲いの綱（2026 年 6 月は、碑の先は立入禁止）
    const p = L[L.length - 1], a0 = Math.atan2(p.dz, p.dx); for (let i = -4; i < 4; i++) { const q = (k: number) => ({ x: p.x + Math.cos(a0 + k * 0.3) * 7, z: p.z + Math.sin(a0 + k * 0.3) * 7 }), u = q(i), v = q(i + 1); if (Math.min(trailDistAt(t, u.x, u.z), trailDistAt(t, v.x, v.z)) > 1.2) line(u, v, { kind: 'rope', look: 'white' }); } }
  // ---------------------------------------------------------------- 山頂：馬の背の谷側の鉄の手すり
  { const L = lane(t, [35.35975, 138.7300], [35.36052, 138.72758]), e = end(L), c = xz([35.3628, 138.7308]);
    for (let s = Math.max(0, e - 165); s + 2.5 < e - 12; s += 2.5) { const p = at(L, s), q = at(L, s + 2.5), k = Math.hypot(p.x - p.dz - c.x, p.z + p.dx - c.z) > Math.hypot(p.x + p.dz - c.x, p.z - p.dx - c.z) ? 1 : -1, a = off(p, k * 1.8), b = off(q, k * 1.8); if (trailDistAt(t, a.x, a.z) > 1.2 && trailDistAt(t, b.x, b.z) > 1.2 && clear(a.x, a.z, 1)) line(a, b, { kind: 'rail' }); } }
  // 奥宮：社号の石柱、白い石灯籠一対、狛犬一対。久須志神社：社号の石柱、狛犬一対
  const shrine = (own: string, name: string, lamps: boolean) => {
    const h = t.blds.find((b) => b.own === own && b.block?.def.main); if (!h) return;
    const s = h.block!.front[0], c = Math.cos(h.rot), n = Math.sin(h.rot), w = (u: number, v: number) => ({ x: h.x + s * u * c + v * n, z: h.z - s * u * n + v * c }), yaw = Math.atan2(s * c, -s * n);
    const put = (kind: RouteBit['kind'], u: number, v: number, q: Partial<RouteBit> = {}) => { const p = w(h.hw + u, v); if (trailDistAt(t, p.x, p.z) > 1 && clear(p.x, p.z, 0.4)) out.push({ kind, ...p, yaw, len: 0.7, ...q }); };
    for (const k of [-1, 1]) { put('koma', 2.7, k * 1.9, { h: k }); if (lamps) put('lantern', 5.2, k * 2.7); }
    put('pillar', lamps ? 6.6 : 3, lamps ? -4.2 : -3.6, { text: name, len: 0.4 });
  };
  shrine('fj:okumiya', '頂上浅間大社奥宮', true); shrine('fj:kusushi', '久須志神社', false);
  // 元祖室の前の、白木の鳥居
  gate(Y3, Math.max(4, end(Y3) - 9), 'wood', 3);
  // ---------------------------------------------------------------- 小屋の前の板
  for (const [n, text, route] of GOUME) {
    const h = t.huts.find((o) => o.name === n && o.block?.def.main); if (!h) continue;
    const w = h.block!.def.fj?.pass ?? 3, s = h.block!.front[0], c = Math.cos(h.rot), q = Math.sin(h.rot);
    // 通路の、戸から離れた壁ぎわ
    for (const v of [h.hd - 0.5, -h.hd + 0.5]) {
      const u = h.hw + Math.min(0.7, w * 0.3), x = h.x + s * u * c + v * q, z = h.z - s * u * q + v * c;
      if (trailDistAt(t, x, z) < 0.9) continue;
      out.push({ kind: 'board', x, z, yaw: Math.atan2(s * c, -s * q), len: 0.42, h: 1.5, up: 1.15, look: 'brown', text: `${[...text].join('\n')}\n${Math.round(h.floor)}m`, band: BANDS[route] });
      break;
    }
  }
  return out;
}
