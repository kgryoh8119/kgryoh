// 富士山の小屋の形（棟と色の表は sim/fujihuts.ts）。低くて長い平屋を溶岩の石垣で受け、屋根に石と角材をのせ、前に細い通路をつける。
// 山行記録の写真と空中写真を見て決めた（写真は使わない。看板の字の形・ロゴも写さない）。細かい寸法は推定。
// 座標は「正面から見た図」：u は右、v は手前（render/routehuts.ts の Carpenter）
import * as THREE from 'three';
import type { HutBox, Terrain } from '../sim/terrain.ts';
import type { BlockInfo } from '../sim/hutplace.ts';
import type { FujiLook } from '../sim/fujihuts.ts';
import type { Rgb } from '../sim/hutsites.ts';
import { SEATS, seatKey } from '../sim/routehuts.ts';
import { hash2 } from '../sim/trees.ts';
import { C, P0 } from './hutcolor.ts';
import type { HutBuild } from './huts.ts';
import { Carpenter, type Rect } from './routehuts.ts';

type P3 = [number, number, number];
type Side = 'F' | 'B' | 'L' | 'R';
const mul = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const LAVA = C(78, 74, 74), REDLAVA = C(98, 80, 76), GREYWOOD = C(150, 140, 126), WHITEWOOD = C(206, 198, 184), IRON = C(62, 56, 54), ROPE = C(214, 212, 204), YELLOW = C(222, 180, 52), SNOWC = C(232, 236, 244), TANK = C(222, 226, 226), WOOD = C(132, 100, 70);
/** 赤い溶岩の多い高さ・場所では、石垣も赤黒くなる */
export const lavaOf = (y: number) => (y > 3230 ? LAVA.clone().lerp(REDLAVA, 0.6) : LAVA);

/** 溶岩を積んだ箱（石垣・腰の壁） */
export function lavaBox(K: Carpenter, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, col: THREE.Color, skip: Side[] = []) {
  if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
  const r: Rect = { u0, u1, v0, v1 };
  for (const f of ['F', 'B', 'L', 'R'] as Side[]) if (!skip.includes(f)) K.face(r, f, y0, () => y1, { mat: 'cobble', col });
  K.W.poly([[u0, y1, v0], [u1, y1, v0], [u1, y1, v1], [u0, y1, v1]], [0, 1, 0], K.winter ? SNOWC : mul(col, 0.95));
}

/** 杭と綱。p は図の座標の折れ線、top は杭の頭の高さ */
export function ropeLine(K: Carpenter, p: [number, number][], y: (u: number, v: number) => number, top = 0.95) {
  const pts: P3[] = [];
  for (let i = 1; i < p.length; i++) {
    const [a, b] = p[i - 1], [c, d] = p[i], n = Math.max(1, Math.round(Math.hypot(c - a, d - b) / 2.4));
    for (let k = i > 1 ? 1 : 0; k <= n; k++) pts.push([a + ((c - a) * k) / n, 0, b + ((d - b) * k) / n]);
  }
  for (const q of pts) q[1] = y(q[0], q[2]);
  pts.forEach((q, i) => {
    if (K.td(q[0], q[2]) < 1) return;
    K.box(0.045, top + 0.3, 0.045, q[0], q[1] + top / 2 - 0.15, q[2], IRON); K.box(0.06, 0.09, 0.06, q[0], q[1] + top - 0.12, q[2], YELLOW);
    const n = pts[i + 1];
    if (!n || K.td((q[0] + n[0]) / 2, (q[2] + n[2]) / 2) < 1 || K.td(n[0], n[2]) < 1) return;
    const m: P3 = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2 + top - 0.2, (q[2] + n[2]) / 2];
    K.bar([q[0], q[1] + top - 0.04, q[2]], m, 0.03, 0.03, ROPE); K.bar(m, [n[0], n[1] + top - 0.04, n[2]], 0.03, 0.03, ROPE);
  });
}

/** 屋根の重し：棟に平行な角材と、散らした石 */
function weights(K: Carpenter, r: Rect, E: number, k: FujiLook, pitch: number, lava: THREE.Color) {
  const w = k.wt ?? 's', hv = (r.v1 - r.v0) / 2, m = (r.v0 + r.v1) / 2, ov = 0.4, up = 0.2;
  const top = (v: number) => (k.shed ? E + (k.shed === 'F' ? r.v1 - v : v - r.v0) * pitch + up : E + (hv - Math.abs(v - m)) * pitch + up);
  const ang = Math.atan(pitch), tilt = (v: number) => (k.shed ? (k.shed === 'F' ? ang : -ang) : v > m ? ang : -ang);
  if (w.includes('t') && !K.winter) {
    const col = K.hb.floor > 3500 || K.hb.floor < 2300 ? WHITEWOOD : GREYWOOD;
    for (const f of k.shed ? [-0.7, -0.1, 0.5, 0.95] : [-0.95, -0.55, -0.2, 0.2, 0.55, 0.95]) { const v = m + f * (hv + ov * 0.6); K.box(r.u1 - r.u0 + 0.5, 0.07, 0.1, (r.u0 + r.u1) / 2, top(v) + 0.02, v, mul(col, 0.9 + 0.15 * hash2(Math.round(f * 20), 4, 91))); }
    const n = Math.max(2, Math.round((r.u1 - r.u0) / 2.6));
    for (let i = 0; i <= n; i++) {
      const u = r.u0 + ((r.u1 - r.u0) * i) / n;
      for (const [a, b] of k.shed ? [[r.v0 - ov * 0.6, r.v1 + ov * 0.6]] : [[r.v0 - ov * 0.6, m], [m, r.v1 + ov * 0.6]]) K.bar([u, top(a) + 0.09, a], [u, top(b) + 0.09, b], 0.09, 0.07, mul(col, 0.94));
    }
  }
  if (w.includes('s')) {
    const area = (r.u1 - r.u0) * (r.v1 - r.v0), n = Math.min(130, Math.round(area * 0.42)), seed = Math.round(K.hb.x) & 1023;
    for (let i = 0; i < n; i++) {
      if (K.winter && i % 3) continue;
      const a = hash2(i, seed, 92), b = hash2(i, seed, 93), c = hash2(i, seed, 94), s = 0.13 + 0.15 * c, edge = i % 3 === 0;
      // 3 つに 1 つは軒のふちに並べる
      const u = r.u0 + (r.u1 - r.u0) * a, v = edge ? (k.shed ? r.v1 + 0.15 : b < 0.5 ? r.v0 - 0.12 : r.v1 + 0.12) : r.v0 + (r.v1 - r.v0) * b;
      const G = new THREE.OctahedronGeometry(s, 0); G.scale(1.25, 0.8, 1); G.rotateY(c * 6.3); G.rotateX(tilt(v)); G.translate(u, top(v) + s * 0.42, v);
      K.P.add(G, mul(lava, 0.8 + 0.5 * b));
    }
  }
}

/** 正面の前の通路：床、谷側の石垣、ふちの綱や柵 */
function passage(K: Carpenter, k: FujiLook, w: number, lava: THREE.Color) {
  const { hu, hv } = K, y = K.F - 0.07, v1 = hv + w, g = k.ground ?? 'soil', n = Math.max(1, Math.round((2 * hu) / 1.5)), L = (2 * hu) / n;
  if (!K.winter && g !== 'soil') {
    const nv = Math.max(1, Math.round(w / (g === 'wood' ? 0.2 : g === 'stone' ? 0.75 : 1.2))), nu = g === 'stone' ? Math.round((2 * hu) / 0.8) : g === 'wood' ? 1 : n, du = (2 * hu) / nu, dv = w / nv;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const u = -hu + (i + 0.5) * du, v = hv + (j + 0.5) * dv, h = hash2(i + (Math.round(K.hb.x) & 255), j, 95), h2 = hash2(i, j + 7, 96);
      if (g === 'wood') K.box(2 * hu, 0.06, dv - 0.02, 0, y, v, mul(GREYWOOD, 0.8 + 0.25 * h));
      else if (g === 'stone') K.box(du * (0.72 + 0.24 * h), 0.08, dv * (0.72 + 0.24 * h2), u + (h2 - 0.5) * 0.16, y - 0.01, v + (h - 0.5) * 0.16, mul(C(104, 98, 94), 0.72 + 0.34 * h), 0, (h - 0.5) * 0.7);
      else K.box(du - 0.02, 0.05, dv - 0.02, u, y, v, g === 'mesh' ? mul(C(66, 64, 66), 0.85 + 0.25 * h) : mul(C(116, 114, 112), 0.88 + 0.14 * h));
    }
  }
  const edge = k.edge ?? 'rope';
  for (let i = 0; i < n; i++) {
    const a = -hu + i * L, u = a + L / 2, lo = Math.min(K.g(a, v1 + 2.6), K.g(a + L, v1 + 2.6)), wall = edge === 'wall';
    if (K.td(u, v1) < 1.25) continue;
    if (y - lo > 0.45 || wall) lavaBox(K, a, a + L, v1 - 0.35, v1 + 0.15, Math.min(lo, y) - 0.4, y + (wall ? 0.5 : 0.02), lava, ['B', ...(wall ? [] : ['L', 'R'] as Side[])]);
    if (wall) K.quad({ u0: a, u1: a + L, v0: v1 - 0.35, v1 }, 'B', a, a + L, y, y + 0.5, 0, mul(lava, 0.9));
    if (edge === 'rail' || edge === 'bar') {
      const col = edge === 'rail' ? P0([132, 72, 60]) : C(92, 84, 80), H = 1;
      K.box(0.08, H, 0.08, a, y + H / 2, v1 - 0.1, col); if (i === n - 1) K.box(0.08, H, 0.08, a + L, y + H / 2, v1 - 0.1, col);
      for (const h of edge === 'rail' ? [H, 0.14] : [H, 0.55]) K.box(L, 0.07, 0.06, u, y + h, v1 - 0.1, col);
      if (edge === 'rail') for (let q = 0.2; q < L; q += 0.22) K.box(0.05, 0.84, 0.03, a + q, y + 0.56, v1 - 0.1, col);
    }
  }
  // 石垣の足もとの転石
  for (let i = 0; i < Math.min(46, hu * 3); i++) {
    const a = hash2(i, Math.round(K.hb.z) & 1023, 88), b = hash2(i, Math.round(K.hb.x) & 1023, 89), u = (a * 2 - 1) * (hu + 0.6), v = v1 + 0.35 + 1.5 * b * b, gy = K.g(u, v), s = 0.12 + 0.2 * hash2(i, 5, 90);
    if (y - gy < 0.35 || K.td(u, v) < 1.3 || (K.winter && i % 2)) continue;
    const G = new THREE.DodecahedronGeometry(s, 0); G.scale(1.25, 0.7, 1); G.rotateY(a * 6.3); G.translate(u, gy - s * 0.1, v); K.P.add(G, mul(lava, 0.85 + 0.5 * b));
  }
  if (edge === 'rope') ropeLine(K, [[-hu, v1 - 0.1], [hu, v1 - 0.1]], () => y);
}

/** 富士山の小屋の棟を 1 つ */
export function fujiBlock(hb: HutBox, info: BlockInfo, t: Terrain): HutBuild {
  const K = new Carpenter(hb, t, info.front), k = info.def.fj!, { F, hu, hv } = K, E = k.eave ?? 2.4, lava = lavaOf(F), key = `${hb.own ?? hb.name}:${info.def.part}`;
  if (k.raw) { EXTRA[key](K, k, K.open); return K.done(); }
  const c3 = (c: Rgb) => { const o = P0(c), m = Math.max(...c); return m < 130 ? o.multiplyScalar(1.45 - (m - 50) * 0.0055) : o; }, wall = c3(k.w), roofC = c3(k.r), fr = c3(k.t), r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv }, pitch = k.pitch ?? (k.shed ? 0.2 : 0.22);
  const open = K.open && !k.shut;
  if (k.legs) {
    // 急な斜面に脚で立つ棟：鉄の柱と筋かい
    const n = Math.max(2, Math.round((2 * hu) / 3));
    for (const v of [-hv + 0.2, 0, hv - 0.2]) for (let i = 0; i <= n; i++) { const u = -hu + 0.15 + ((2 * hu - 0.3) * i) / n, y = K.g(u, v) - 0.4; if (F - y > 0.3) K.box(0.18, F - y, 0.18, u, (F + y) / 2, v, fr); }
    for (let i = 0; i < n; i++) { const a = -hu + 0.15 + ((2 * hu - 0.3) * i) / n, b = a + (2 * hu - 0.3) / n, v = hv - 0.2, y = K.g(a, v); if (F - y > 1) K.bar([a, y + 0.2, v], [b, F - 0.1, v], 0.08, 0.08, fr); }
    K.box(2 * hu, 0.24, 2 * hv, 0, F - 0.1, 0, mul(fr, 0.9));
  } else K.stone(r, F, 0.12, lava);
  // 壁と屋根
  const roof = { col: roofC, edge: fr, pitch, along: 'u' as const, ov: 0.4, th: 0.12, seam: 0.6, ...(k.shed ? { shed: k.shed } : {}) };
  const tops = K.mass(r, F, E, { mat: k.m, col: wall, corner: k.m === 'plain' ? undefined : fr, k: 0.84, bh: k.m === 'board' ? 0.24 : undefined }, roof, k.side ? ['L', 'R', 'B'] : []);
  if (k.side) for (const f of ['L', 'R', 'B'] as Side[]) K.face(r, f, F, tops[f], { mat: 'cobble', col: lava }, f === 'B' ? [] : [0]);
  K.box(2 * hu + 0.8, 0.09, 0.12, 0, F + E - 0.02 - (k.shed === 'B' ? -2 * hv * pitch : 0.4 * pitch), hv + 0.44, C(150, 152, 154));
  weights(K, r, F + E, k, pitch, lava);
  // 戸・窓・腰の石積み
  const d = k.door === undefined ? 0 : k.door, waist = k.waist ?? 0, two = info.def.fl > 1, dw = 1.8, out = waist ? 0.3 : 0;
  const plank = mul(k.m === 'log' ? WOOD : wall, 0.72);
  const shutter = (f: Side, s: number, y: number, w: number, h: number) => {
    const q = K.on(r, f, s, y, 0.6);
    if (K.g(q[0], q[2]) > y - h / 2) return;
    K.quad(r, f, s - w / 2, s + w / 2, y - h / 2, y + h / 2, 0.04, plank);
    for (const e of [-0.3, 0.3]) K.quad(r, f, s - w / 2, s + w / 2, y + e * h - 0.05, y + e * h + 0.05, 0.07, mul(GREYWOOD, 0.8));
  };
  const win = (f: Side, s: number, y: number, w: number, h: number, p = 2) => (open ? K.win(r, f, s, y, w, h, fr, p) : shutter(f, s, y, w, h));
  if (waist) {
    const seg = d === null ? [[-hu - 0.1, hu + 0.1]] : [[-hu - 0.1, d - dw / 2 - 0.2], [d + dw / 2 + 0.2, hu + 0.1]];
    for (const [a, b] of seg) lavaBox(K, a, b, hv, hv + 0.3, F - 0.3, F + waist, lava, ['B']);
  }
  if (d !== null) {
    if (open) K.door(r, 'F', d, F, dw, 1.92, fr, C(150, 146, 140), 2, 0.7);
    else shutter('F', d, F + 0.98, dw, 1.9);
    K.box(dw + 0.4, 0.12, 0.7 + out, d, F - 0.02, hv + 0.35 + out / 2, C(120, 116, 112));
  }
  if (k.win !== 'none') {
    const small = k.win === 'small', w = small ? 0.9 : 1.75, gap = small ? 2.6 : 2.35, n = Math.max(1, Math.floor((2 * hu - 1) / gap)), h = small ? 0.5 : Math.min(1.05, E - waist - 0.75), y = F + Math.max(waist + 0.15 + h / 2, small ? 1.55 : 1.4);
    for (let i = 0; i < n; i++) { const s = (i - (n - 1) / 2) * gap; if (d === null || Math.abs(s - d) > (w + dw) / 2 + 0.05) win('F', s, y, w, h); if (two) win('F', s, y + 2.2, w, h); }
    if (!k.side) for (const f of ['L', 'R'] as Side[]) win(f, hv > 4 ? hv * 0.3 : 0, F + 1.5, 1.2, 0.7);
    if (two) for (const f of ['L', 'R'] as Side[]) win(f, 0, F + 3.6, 1.4, 0.8);
    // 2 階建ての大きな建物は、裏にも窓が並ぶ（数は推定）
    if (two && hu > 6) { const m = Math.max(2, Math.round(n * 0.6)); for (let i = 0; i < m; i++) for (const y of [1.6, 3.7]) win('B', (i - (m - 1) / 2) * ((2 * hu - 2) / m), F + y, 1.4, 0.9); }
  }
  // 夜：軒下の電球と、その明かりがとどく壁・通路の床（数と明るさは推定）
  if (open && hb.placeId) {
    const m = Math.max(1, Math.round((2 * hu) / 7)), y = F + Math.min(E - 0.25, 2.3), wd = Math.min(3, info.decks[0] ? info.decks[0].hw * 2 : 1.2);
    for (let i = 0; i < m; i++) {
      const s = (i - (m - 1) / 2) * ((2 * hu) / m) + (d !== null && m % 2 && i === (m - 1) / 2 ? dw / 2 + 0.35 : 0);
      K.box(0.05, 0.05, 0.3, s, y + 0.1, hv + 0.17, fr); K.box(0.13, 0.15, 0.13, s, y, hv + 0.32, C(236, 230, 214), 0.95);
    }
    // 明かりは切れ目なく、壁は上ほど明るく
    for (const [a, b, g] of [[0.05, 1, 0.035], [0.7, 1, 0.03]] as const) { const lo = F + waist + (y - F - waist) * a; K.quad(r, 'F', -hu + 0.15, hu - 0.15, lo, y + 0.2 * b, 0.02 + 0.006 * (a > 0.1 ? 1 : 0), mul(wall, 0.84), g + (a > 0.1 ? 0.03 : 0)); }
    if (wd > 1) K.box(2 * hu - 0.6, 0.012, wd - 0.6, 0, F - 0.03, hv + 0.2 + wd / 2, k.ground === 'wood' ? mul(GREYWOOD, 0.9) : C(92, 86, 82), 0.045);
  }
  // 通路と、壁ぎわの長いす
  const w = info.decks[0] ? info.decks[0].hw * 2 : 0;
  if (w) passage(K, k, w, lava);
  const bc = k.bc ? c3(k.bc) : GREYWOOD;
  if (k.bench && open) {
    const step = Math.min(2.5, (2 * hu - 1) / k.bench);
    let left = k.bench;
    for (let i = 0; left > 0 && i < 30; i++) { const s = ((i % 2 ? 1 : -1) * (i + 1) * 0.5 + 0.5) * step; if (Math.abs(s) > hu - 1) break; if (d !== null && Math.abs(s - d) < 2.1) continue; if (K.td(s, hv + 0.55 + out) > 0.75) K.bench(s, hv + 0.32 + out, 0, bc, 1.9, F - 0.07); left--; }
  }
  // 裏の白い水タンク
  for (let i = 0; i < (k.tank ?? 0); i++) {
    const u = hu - 1.4 - i * 1.9, v = -hv - 1, y = K.g(u, v);
    if (K.td(u, v) < 1.6 || y > F + 1.2) continue;
    K.tube(u, v, y - 0.2, y + 1.5, 0.72, K.winter ? mul(TANK, 0.95) : TANK, 14); K.P.add(new THREE.ConeGeometry(0.74, 0.26, 14).translate(u, y + 1.63, v), TANK); K.tube(u, v, y + 1.72, y + 1.8, 0.2, mul(TANK, 0.85), 10);
  }
  if (open && SEATS[seatKey(hb)]) K.seats(bc);
  EXTRA[key]?.(K, k, open);
  if (!info.def.board || hb.own) return K.done();
  return K.done(K.sign(r, 'F', d ?? 0, F + E - 0.24, Math.min(3.4, 0.55 * boardName(hb.name!).length + 0.7), 0.4, k.wood));
}

/** 富士山の絵の看板（字は入れない）。まん中の下が (u, y) */
function mural(K: Carpenter, u: number, y: number, v: number, w: number, h: number, sky: THREE.Color, mt: THREE.Color) {
  const q = (p: [number, number][], c: THREE.Color, o: number) => K.W.poly(p.map(([a, b]) => [u + a * w, y + b * h, v + o] as P3), [0, 0, 1], c);
  K.box(w + 0.16, h + 0.16, 0.08, u, y + h / 2, v - 0.05, C(196, 190, 176));
  q([[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]], sky, 0.01);
  q([[-0.46, 0], [0.46, 0], [0.1, 0.72], [-0.1, 0.72]], mt, 0.02);
  q([[-0.19, 0.5], [-0.07, 0.42], [0, 0.52], [0.08, 0.42], [0.19, 0.5], [0.1, 0.72], [-0.1, 0.72]], C(240, 242, 244), 0.03);
}
/** 斜めの丸太の支え */
const prop = (K: Carpenter, u: number, h: number, d: number, col: THREE.Color, r = 0.13) => { const { F, hv } = K; const a: P3 = [u, K.F - 0.2, hv + d], b: P3 = [u, F + h, hv + 0.1], l = Math.hypot(b[1] - a[1], b[2] - a[2]), G = new THREE.CylinderGeometry(r, r * 1.1, l, 9); G.rotateX(Math.atan2(b[2] - a[2], b[1] - a[1])); G.translate(u, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); K.P.add(G, col); };

/** 看板の字：同じ名前の小屋を区別するための（…）は書かない */
export const boardName = (name: string) => name.replace(/（.*）$/, '');
/** 間口の上の、字のない白木の額 */
const plaques = (K: Carpenter, us: number[], w = 2.6, h = 0.55) => { for (const u of us) { K.box(w + 0.12, h + 0.12, 0.05, u, K.F + 2.2, K.hv + 0.36, C(96, 70, 52)); K.box(w, h, 0.06, u, K.F + 2.2, K.hv + 0.38, C(182, 152, 112)); } };
/** 店の前の緑の日よけ */
const awning = (K: Carpenter, col: THREE.Color) => { const { F, hu, hv } = K, n = Math.round((2 * hu - 1) / 0.6); if (K.open) for (let i = 0; i < n; i++) { const u = -hu + 0.5 + (i + 0.5) * 0.6; K.bar([u, F + 2.75, hv + 0.05], [u, F + 2.2, hv + 1.7], 0.6, 0.04, i % 2 ? col : C(226, 226, 218)); } };
/** 小屋ごとの目立つ物 */
const EXTRA: Record<string, (K: Carpenter, k: FujiLook, open: boolean) => void> = {
  // 玄関の上の小さな切妻の庇、石垣の上の花の鉢
  '花小屋:main'(K, k, open) {
    const { F, hu, hv } = K, E = 2.4, d = k.door!, fr = P0(k.t), col = P0(k.w);
    for (const s of [-1, 1]) K.slab([d + s * 1.9, F + E + 0.1, hv + 1], [d + s * 1.9, F + E + 0.1, hv - 1.5], [d, F + E + 0.85, hv - 1.5], [d, F + E + 0.85, hv + 1], { col: P0(k.r), edge: fr, pitch: 0.4, along: 'v', th: 0.1 });
    K.W.poly([[d - 1.8, F + E + 0.12, hv + 0.9], [d + 1.8, F + E + 0.12, hv + 0.9], [d, F + E + 0.82, hv + 0.9]], [0, 0, 1], mul(col, 1.1));
    if (open) for (let i = 0; i < 4; i++) { const u = hu - 1.4 - i * 1.25, v = hv + 3.1; K.box(0.9, 0.2, 0.26, u, F + 0.52, v, C(74, 58, 50)); for (let j = 0; j < 7; j++) K.box(0.13, 0.13, 0.13, u - 0.38 + j * 0.125, F + 0.68 + 0.05 * hash2(i, j, 97), v + (j % 2 ? 0.05 : -0.05), [C(232, 200, 64), C(214, 92, 92), C(236, 232, 226), C(196, 92, 148)][(i + j) % 4], 0, j); }
  },
  // 下は赤と黒の混じったれんが
  '東洋館:main'(K, k) {
    const { F, hu, hv } = K, d = k.door!, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv + 0.31 }, bh = 0.16;
    for (const [a, b] of [[-hu - 0.1, d - 1.1], [d + 1.1, hu + 0.1]]) for (let j = 0; j < 6; j++) { const n = Math.round((b - a) / 0.52); for (let i = 0; i < n; i++) { const h = hash2(i, j, 98), p = a + ((b - a) * (i + (j & 1) * 0.5)) / n, q = Math.min(b, p + (b - a) / n - 0.02); K.quad(r, 'F', p, q, F + j * bh, F + (j + 1) * bh - 0.015, 0.012, h < 0.4 ? C(150, 74, 58) : h < 0.7 ? C(116, 66, 58) : C(82, 62, 60)); } }
  },
  // 奥へ引いた 2 階：窓の並ぶ長い棟
  '白雲荘:main'(K, k, open) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu + 6, u1: hu - 9, v0: -hv, v1: hv - 4.4 }, fr = P0(k.t), y = F + 3;
    K.mass(r, y, 2, { mat: 'tin', col: mul(P0(k.w), 0.92), corner: fr, k: 0.84 }, { col: P0(k.r), edge: fr, pitch: 0.2, along: 'u', ov: 0.4, th: 0.12, seam: 0.6 });
    const n = Math.floor((r.u1 - r.u0 - 1) / 2.4);
    for (let i = 0; i < n; i++) { const s = (r.u0 + r.u1) / 2 + (i - (n - 1) / 2) * 2.4; if (open) K.win(r, 'F', s, y + 1.15, 1.7, 0.9, fr); else K.quad(r, 'F', s - 0.85, s + 0.85, y + 0.7, y + 1.6, 0.04, mul(P0(k.w), 0.7)); }
  },
  // 富士山の絵の看板と、谷側の石の台
  '山口山荘:main'(K) { mural(K, -8, K.F + 2.75, K.hv + 0.5, 3.4, 1.9, C(118, 152, 178), C(74, 94, 126)); },
  '池田館:main'(K) { mural(K, 7.4, K.F + 2.6, K.hv + 0.5, 2.6, 1.8, C(112, 150, 168), C(66, 104, 128)); },
  '胸突山荘:main'(K) { mural(K, -1.7, K.F + 1.95, K.hv + 0.62, 2.2, 1.35, C(196, 84, 66), C(92, 70, 74)); },
  '万年雪山荘:main'(K) {
    const { F, hu, hv } = K;
    for (let i = 0; i < 5; i++) { const u = -hu + 1.6 + i * ((2 * hu - 3.2) / 4); if (Math.abs(u - 1) > 1.3) prop(K, u, 2.2, 1.5, GREYWOOD, 0.14); }
    // 入口のわきの、名前を彫った黒い大岩
    const u = hu - 1.2, v = hv + 2.4, G = new THREE.DodecahedronGeometry(1.05, 1); G.scale(0.9, 1.05, 0.55); G.translate(u, F + 0.7, v); K.P.add(G, C(64, 60, 60));
  },
  // 屋根の換気の箱と、灰色の屋根の上に見える帯の看板
  '雲海荘:west'(K) { const { F, hu, hv } = K; for (const u of [-hu * 0.5, hu * 0.5]) K.box(1.5, 0.4, 0.5, u, F + 2.4 + hv * 0.22 + 0.2, 0, C(120, 120, 118)); K.box(3.4, 0.75, 0.08, 0, F + 2.75, hv + 0.5, P0([176, 104, 62])); },
  // 大きく開いた間口：白い波板の庇を柱で受け、中に売り台
  '大石茶屋:main'(K, k, open) {
    const { F, hu, hv } = K, W = C(222, 224, 220), T = P0(k.t), n = 6;
    K.slab([-hu, F + 2.32, hv + 3.6], [hu, F + 2.32, hv + 3.6], [hu, F + 2.5, hv], [-hu, F + 2.5, hv], { col: W, edge: T, pitch: 0.06, along: 'u', th: 0.07, seam: 0.3 });
    for (let i = 0; i <= n; i++) { const u = -hu + 0.15 + ((2 * hu - 0.3) * i) / n; if (K.td(u, hv + 3.4) > 0.8) K.box(0.13, 2.4, 0.13, u, F + 1.14, hv + 3.4, C(112, 92, 80)); }
    if (open) for (const u of [-6, -2.4, 3]) { K.box(1.7, 0.8, 0.7, u, F + 0.4, hv + 0.75, C(150, 128, 104)); for (let i = 0; i < 9; i++) K.box(0.14, 0.2, 0.12, u - 0.7 + i * 0.17, F + 0.9, hv + 0.75, [C(74, 130, 184), C(214, 214, 208), C(196, 82, 66), C(86, 148, 92)][i % 4]); }
  },
  // 角材で組んだ日よけと、積んだ黄色い荷物箱
  'わらじ館:main'(K, k) {
    const { F, hv } = K, d = k.door!, wd = C(156, 146, 130);
    for (const u of [d - 1.7, d + 1.7]) { K.box(0.07, 2.3, 0.07, u, F + 1.1, hv + 1.9, C(176, 178, 180)); K.bar([u, F + 2.42, hv - 0.2], [u, F + 2.3, hv + 2.1], 0.08, 0.1, wd); }
    for (let i = 0; i < 6; i++) K.box(3.8, 0.05, 0.16, d, F + 2.46 - i * 0.02, hv + 0.2 + i * 0.36, mul(wd, 0.85 + 0.2 * hash2(i, 3, 99)));
    if (K.open) for (let i = 0; i < 3; i++) K.box(0.5, 0.42, 0.4, d + 2.3, F + 0.2 + i * 0.44, hv + 0.75, C(226, 168, 56), 0, 0.1 * i);
  },
  // 白いシャッターの並ぶ間口と、錆びた赤茶の帯
  '頂上富士館:main'(K) {
    const { F, hu, hv } = K, r: Rect = { u0: -hu, u1: hu, v0: -hv, v1: hv };
    K.quad(r, 'F', -hu, hu, F + 2.05, F + 2.72, 0.09, P0([122, 64, 50]));
    for (const s of [-1, 1]) lavaBox(K, s < 0 ? -hu - 0.9 : hu - 1.6, s < 0 ? -hu + 1.6 : hu + 0.9, hv - 0.2, hv + 0.55, F - 0.4, F + 2.2, lavaOf(F));
  },
  'fj:shops:wn'(K) { plaques(K, [-9, 3, 10]); },
  'fj:shops:ws'(K) { plaques(K, [-16, -5, 13]); },
  'fj:shops:en'(K) { plaques(K, [-5]); },
  'fj:shops:es'(K) { plaques(K, [-17, 4, 15]); },
  // 石段 4 段（足もとの段は通路の端から）
  'fj:kusushi:main'(K, k) { const { F, hv } = K, d = k.door!; for (let i = 0; i < 4; i++) K.box(2.6, 0.16, 0.34, d, F - 0.1 - i * 0.15, hv + 2.55 + i * 0.32, C(150, 146, 140)); },
  // 社殿の前の低い石の縁と、軒の上の千木のない棟の押さえ
  'fj:okumiya:main'(K) { const { F, hu, hv } = K; K.box(2 * hu + 0.6, 0.2, 0.3, 0, F + 2.7 + hv * 0.42 + 0.22, 0, C(84, 60, 54)); for (const s of [-1, 1]) lavaBox(K, s < 0 ? -hu - 0.5 : hu - 0.4, s < 0 ? -hu + 0.4 : hu + 0.5, hv + 0.1, hv + 1.6, F - 0.4, F + 0.7, lavaOf(F)); },
  // 角の多い円筒の塔：茶色い縦の鉄板、平らな屋根、まわりの細い手すり
  'fj:obs:tower'(K, k) {
    const { F, hu } = K, R = hu, H = k.eave!, n = 16, w = P0(k.w), r = P0(k.r), lo = K.gMin({ u0: -hu, u1: hu, v0: -hu, v1: hu }) - 0.4;
    const pt = (i: number, y: number, q = R): P3 => [Math.sin((i / n) * Math.PI * 2) * q, y, Math.cos((i / n) * Math.PI * 2) * q];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, N: P3 = [Math.sin(a), 0, Math.cos(a)];
      K.W.poly([pt(i, lo), pt(i + 1, lo), pt(i + 1, F + 0.5), pt(i, F + 0.5)], N, C(150, 146, 140));
      K.W.poly([pt(i, F + 0.5), pt(i + 1, F + 0.5), pt(i + 1, F + H), pt(i, F + H)], N, mul(w, 0.94 + 0.1 * (i % 2)));
      K.W.poly([[0, F + H + 0.3, 0], pt(i, F + H + 0.04, R + 0.15), pt(i + 1, F + H + 0.04, R + 0.15)], [0, 1, 0], K.winter ? SNOWC : r);
      K.bar(pt(i, F + H, R + 0.02), pt(i, F + H + 0.95, R + 0.02), 0.05, 0.05, C(120, 122, 124)); K.bar(pt(i, F + H + 0.95, R + 0.02), pt(i + 1, F + H + 0.95, R + 0.02), 0.05, 0.05, C(120, 122, 124));
      if (i % 4 === 1) K.W.poly([pt(i + 0.2, F + 3.4, R + 0.02), pt(i + 0.8, F + 3.4, R + 0.02), pt(i + 0.8, F + 4.3, R + 0.02), pt(i + 0.2, F + 4.3, R + 0.02)], N, C(52, 60, 68));
    }
  },
  // 建物の跡：四角い石積みだけ
  'fj:miharuins:main'(K) { const { F, hu, hv } = K, lv = lavaOf(F), lo = F - 0.8; lavaBox(K, -hu, hu, -hv, -hv + 0.8, lo, F + 1.5, lv); lavaBox(K, -hu, -hu + 0.8, -hv + 0.8, hv, lo, F + 1.1, lv); lavaBox(K, hu - 0.8, hu, -hv + 0.8, hv, lo, F + 0.8, lv); lavaBox(K, -hu + 0.8, -2, hv - 0.8, hv, lo, F + 0.6, lv); lavaBox(K, 3, hu - 0.8, hv - 0.8, hv, lo, F + 0.7, lv); },
  // 解体した跡を囲う、白い鋼の仮囲いと、立ち入り止めの赤白の板
  'fj:fmruin:main'(K) {
    const { hu, hv } = K, W = C(214, 216, 214);
    for (const [a, b, c, d] of [[-hu, -hv, hu, -hv], [-hu, hv, hu, hv], [-hu, -hv, -hu, hv], [hu, -hv, hu, hv]]) {
      const L = Math.hypot(c - a, d - b), n = Math.round(L / 1.8);
      for (let i = 0; i < n; i++) { const u = a + ((c - a) * (i + 0.5)) / n, v = b + ((d - b) * (i + 0.5)) / n, y = K.g(u, v); if (K.td(u, v) < 1.4) continue; K.box(a === c ? 0.06 : L / n - 0.02, 2, a === c ? L / n - 0.02 : 0.06, u, y + 0.95, v, mul(W, 0.95 + 0.06 * (i % 2))); if (i % 5 === 2) K.box(a === c ? 0.08 : 0.9, 0.5, a === c ? 0.9 : 0.08, u, y + 1.25, v, C(196, 58, 46)); }
    }
  },
  'fj:sbn:main'(K) { awning(K, C(66, 118, 84)); },
  'fj:sbs:main'(K) { awning(K, C(66, 118, 84)); },
  'fj:center6:main'(K) { plaques(K, [0], 5, 0.5); },
  // 白い石灯籠などは道の設備（sim/fujiroad.ts）。尾根に開けた石の広場の、白木の鳥居は道の側（landmarks.ts）
  '御来光山荘:main'(K) { const { F, hu, hv } = K, u = -hu + 2.2, v = hv + 1.2; for (const s of [-0.55, 0.55]) K.box(0.13, 1.9, 0.13, u + s, F + 0.85, v, WHITEWOOD); K.box(1.7, 0.42, 0.07, u, F + 1.7, v + 0.07, mul(WHITEWOOD, 0.92)); K.box(0.8, 1, 0.05, u, F + 0.9, v + 0.03, C(236, 236, 232)); },
};
