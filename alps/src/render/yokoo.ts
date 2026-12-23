// 横尾大橋の形：赤茶の耐候性鋼の門の形の塔、亜鉛めっきのケーブルと 1.5 m おきの吊り材、木の欄干と床板、
// 山荘側の広がる石段（上の段と、左右に分かれる下の段）、石の籠の護岸、控えのケーブル、対岸の踊り場。
// 位置と寸法は sim/yokoo.ts。写真は形の参考だけに使い、標柱と案内板に文字は入れない
import * as THREE from 'three';
import { YOK, YOK_FLIGHTS, YOK_FOOT, YOK_GABION, YOK_LANDING, YOK_LOG, YOK_LOW, YOK_MID, yokDeckY, yokShore, yokUpHW, yokXZ, type Yokoo } from '../sim/yokoo.ts';
import { fallAt } from '../sim/season.ts';
import { trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { carpenter } from './kappabashi.ts';
import type { Buf, V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** 耐候性鋼（さびの膜の赤茶）、欄干の木、焼けた床板 */
const STEEL = C(106, 68, 62), STEEL_D = C(80, 52, 49), WOOD = C(146, 98, 72), WOOD_D = C(106, 74, 58), PLANK = C(176, 162, 138), PLANK_D = C(150, 132, 108);
const CABLE = C(168, 174, 178), CLAMP = C(120, 126, 130), BOLT = C(60, 40, 38);
const CONC = C(150, 148, 140), NOSE = C(162, 158, 146), RISER = C(92, 88, 78), TREAD = C(134, 130, 118), PAVE = C(148, 144, 134), STONE = C(172, 166, 152), STONE_D = C(112, 108, 98), BASKET = C(120, 116, 106), WIRE = C(108, 112, 112);
const LOG = C(150, 116, 86), LOG_CUT = C(186, 156, 118), POST = C(130, 88, 66), BOARD = C(206, 208, 186), BOARD_G = C(126, 160, 112), FRAME = C(92, 66, 54);
const EARTH = C(104, 116, 66), BUSH = C(86, 122, 56), BUSH_FALL = C(196, 158, 78), SNOW = C(232, 238, 244);
const GRAVEL = [C(218, 216, 208), C(196, 194, 188), C(172, 172, 170)];

type Surf = (x: number, z: number) => number;
type UVY = readonly [number, number, number];

export function buildYokoo(b: Buf, K: Yokoo, t: Terrain, lod: 0 | 1, surf: Surf) {
  const winter = t.season.id === 'winter', hi = lod === 1, top = (c: THREE.Color) => (winter ? SNOW : c);
  const P = (u: number, y: number, v: number): V3 => { const [x, z] = yokXZ(u, v); return [x, y, z]; };
  const U = (k: number): V3 => [YOK.dx * k, 0, YOK.dz * k], W = (k: number): V3 => [-YOK.dz * k, 0, YOK.dx * k], Y = (k: number): V3 => [0, k, 0];
  const gy = (u: number, v: number) => { const [x, z] = yokXZ(u, v); return surf(x, z); };
  const { log, stone } = carpenter(b, hi);
  const L = YOK.len, n = YOK.panels, hw = YOK.w / 2, deck = yokDeckY, at = (i: number) => (L * i) / n;
  /** 橋に沿う角材：u の端 a→c、床からの高さ y、v、半分の高さ h と厚さ r */
  const beam = (a: number, c: number, y: number, v: number, h: number, r: number, col: THREE.Color, k = 1) => {
    const p = P(a, deck(a) + y, v), q = P(c, deck(c) + y, v);
    b.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2], Y(h), W(r), col, k, true);
  };

  // ---- 床：横張りの板。下に鋼の縦桁と、1.5 m おきの横桁（先に吊り材が付く）、筋かい
  for (let i = 0; i < n; i += hi ? 1 : 4) {
    const a = at(i), c = at(Math.min(n, i + (hi ? 1 : 4)));
    for (const s of [-1, 1]) {
      beam(a, c, -0.27, s * 0.98, 0.17, 0.06, STEEL, 0.95);
      if (hi) { beam(a, c, 0.05, s * (hw + 0.01), 0.055, 0.05, WOOD_D, 0.9 + 0.15 * hash2(i, s + 2, 131)); beam(a, c, -0.24, s * 0.34, 0.12, 0.05, STEEL_D); }
    }
    if (!hi) b.quad(P(a, deck(a), -hw), P(a, deck(a), hw), P(c, deck(c), hw), P(c, deck(c), -hw), top(PLANK));
  }
  if (hi) {
    const m = Math.round(L / 0.2);
    for (let i = 0; i < m; i++) {
      const u = (L * (i + 0.5)) / m, r = hash2(i, 5, 132);
      b.box(P(u, deck(u) - 0.03, 0), U(L / m / 2 - 0.007), Y(0.03), W(hw), top(r > 0.86 ? PLANK_D : PLANK), 0.88 + 0.2 * hash2(i, 6, 132));
    }
    for (let i = 0; i <= n; i++) {
      const u = at(i), y = deck(u);
      if (i && i < n) b.box(P(u, y - 0.36, 0), U(0.05), Y(0.08), W(1.24), STEEL, 0.9, true);
      if (i < n) { const c = at(i + 1); for (const s of [-1, 1]) if (i % 2 === (s > 0 ? 0 : 1)) b.bar(P(u, y - 0.44, -s * 0.95), P(c, deck(c) - 0.44, s * 0.95), 0.014, STEEL_D); }
    }
  }

  // ---- 欄干：1.5 m おきの角の柱（鋼のくつ）、幅の広い笠木、3 本の横棒
  for (let i = 0; i <= n; i += hi ? 1 : 2) for (const s of [-1, 1]) {
    const u = at(i), y = deck(u), v = s * YOK.railV;
    if (i === 0 || i === n) continue;
    b.box(P(u, y + YOK.railH / 2 - 0.06, v), U(0.065), Y(YOK.railH / 2 + 0.02), W(0.065), WOOD, 0.9 + 0.18 * hash2(i, s + 2, 133));
    if (hi) { b.box(P(u, y - 0.02, v + s * 0.045), U(0.1), Y(0.16), W(0.03), STEEL, 1.15); b.box(P(u, y - 0.34, s * 1.2), U(0.07), Y(0.05), W(0.06), CLAMP); }
  }
  const seg = hi ? 1 : 6;
  for (let i = 0; i < n; i += seg) for (const s of [-1, 1]) {
    const a = at(i), c = at(i + seg), k = 0.92 + 0.14 * hash2(i, s + 4, 134);
    beam(a, c, YOK.railH - 0.01, s * YOK.railV, 0.035, 0.095, top(WOOD), 1.06 * k);
    for (const h of hi ? [0.27, 0.54, 0.81] : [0.32, 0.72]) beam(a, c, h, s * (YOK.railV + 0.05), 0.05, 0.026, WOOD, k * (h > 0.8 ? 1 : 0.94));
  }

  // ---- 塔：内へ傾いた箱形の柱 2 本と、両端の張り出す横梁。角は丸くつなぐ
  const H = YOK.towerH, depth = 0.65, tv = (h: number) => YOK.footV + ((YOK.topV - YOK.footV) * h) / H, pw = 0.28, pd = 0.33;
  const ends = [{ u: -0.3, y: K.y0, s: -1 }, { u: L + 0.3, y: K.y1, s: 1 }];
  /** (v, 高さ) の面を、橋の向きに厚み d だけ持たせた板 */
  const slab = (u: number, y: number, q: [number, number][], d: number, col: THREE.Color, k = 1) => {
    for (const e of [-1, 1]) for (let i = 2; i < q.length; i++) b.tri(P(u + e * d, y + q[0][1], q[0][0]), P(u + e * d, y + q[i - 1][1], q[i - 1][0]), P(u + e * d, y + q[i][1], q[i][0]), col, k);
    q.forEach((p, i) => { const r = q[(i + 1) % q.length]; b.quad(P(u - d, y + p[1], p[0]), P(u + d, y + p[1], p[0]), P(u + d, y + r[1], r[0]), P(u - d, y + r[1], r[0]), col, k * 0.94); });
  };
  for (const E of ends) {
    const { u, y } = E, hb = H - depth;
    slab(u, y, [[-1.98, hb + 0.06], [-1.98, H], [1.98, H], [1.98, hb + 0.06], [1.9, hb], [-1.9, hb]], pd + 0.004, STEEL, 1.04);
    for (const s of [-1, 1]) {
      slab(u, y, [[s * (tv(0) - pw), 0], [s * (tv(0) + pw), 0], [s * (tv(hb) + pw), hb + 0.02], [s * (tv(hb) - pw), hb + 0.02]], pd, STEEL);
      // 柱と梁の角の丸み
      for (const [o, r] of [[1, 0.26], [-1, 0.4]] as const) {
        const v0 = tv(hb) + o * pw, N = hi ? 5 : 2;
        for (let i = 0; i < N; i++) {
          const f = (j: number): [number, number] => { const a = (j / N) * Math.PI / 2; return [s * (v0 + o * r * (1 - Math.cos(a)) - o * 0.02), hb - r * (1 - Math.sin(a))]; };
          slab(u, y, [[s * (v0 - o * 0.02), hb + 0.01], f(i), f(i + 1)], pd - 0.01, STEEL, 0.98);
        }
      }
      // ケーブルの受け台
      b.box(P(u, y + H + 0.03, s * YOK.topV), U(0.42), Y(0.03), W(0.25), STEEL_D);
      b.box(P(u, y + H + 0.23, s * YOK.topV), U(0.26), Y(0.19), W(0.13), STEEL, 0.92);
      // 根元の鋼板と、コンクリートの台
      b.box(P(u, y + 0.06, s * tv(0)), U(0.46), Y(0.06), W(0.42), CONC, 0.95);
      if (hi) {
        b.box(P(u, y + 0.14, s * tv(0)), U(0.42), Y(0.025), W(0.38), STEEL_D);
        for (const d of [-1, 1]) for (const e of [-1, 1]) b.box(P(u + d * 0.37, y + 0.19, s * tv(0) + e * 0.31), U(0.025), Y(0.04), W(0.025), BOLT);
        // 柱の継ぎ目の当て板とボルト
        for (const d of [-1, 1]) {
          b.box(P(u + d * (pd + 0.01), y + 4.1, s * tv(4.1)), U(0.012), Y(0.32), W(pw - 0.05), STEEL, 0.9);
          for (let k = 0; k < 6; k++) for (const e of [-0.13, 0, 0.13]) b.box(P(u + d * (pd + 0.026), y + 3.86 + k * 0.096, s * tv(4.1) + e), U(0.01), Y(0.016), W(0.016), BOLT);
        }
      }
    }
  }

  // ---- 主ケーブル・吊り材・控え
  const mid = deck(L / 2) + 1.28, cable = (u: number) => {
    const f = (u - ends[0].u) / (ends[1].u - ends[0].u), q = 4 * f * (1 - f), a = K.y0 + H + 0.45, c = K.y1 + H + 0.45;
    return { y: a + (c - a) * f - ((a + c) / 2 - mid) * q, v: YOK.topV + 0.05 * q };
  };
  for (const s of [-1, 1]) {
    const m = hi ? 60 : 16, pts: V3[] = [];
    for (let i = 0; i <= m; i++) { const u = ends[0].u + ((ends[1].u - ends[0].u) * i) / m, q = cable(u); pts.push(P(u, q.y, s * q.v)); }
    if (hi) b.tube(pts, pts.map(() => 0.04), 6, CABLE); else for (let i = 0; i < m; i++) b.bar(pts[i], pts[i + 1], 0.05, CABLE);
    for (let i = 1; i < n; i += hi ? 1 : 3) {
      const u = at(i), q = cable(u);
      b.bar(P(u, deck(u) - 0.3, s * 1.2), P(u, q.y, s * q.v), hi ? 0.012 : 0.016, CABLE);
      if (hi) { b.box(P(u, q.y, s * q.v), U(0.1), Y(0.06), W(0.055), CLAMP); b.box(P(u, q.y - 0.12, s * q.v), U(0.02), Y(0.07), W(0.02), CLAMP); }
    }
    for (const E of ends) {
      const ua = E.s < 0 ? -YOK.anchor : L + YOK.anchor, va = s * YOK.anchorV, g = gy(ua, va), a = P(E.u, E.y + H + 0.45, s * YOK.topV), c = P(ua, g + 0.22, va);
      if (hi) b.tube([a, c], [0.04, 0.04], 6, CABLE); else b.bar(a, c, 0.05, CABLE);
      // 地面の近くの保護の管と、留め具・台
      const f = 0.12, w: V3 = [c[0] + (a[0] - c[0]) * f, c[1] + (a[1] - c[1]) * f, c[2] + (a[2] - c[2]) * f];
      if (hi) b.tube([c, w], [0.062, 0.062], 8, CLAMP);
      b.box(P(ua + E.s * 0.2, g - 0.12, va), U(0.5), Y(0.34), W(0.4), CONC, 0.95);
    }
  }

  // ---- 山荘側：コンクリートの橋台と踊り場、石段
  const bed = (q: UVY[], seed: number) => { // 踏み面：q は [上の辺の左, 上の辺の右, 下の辺の右, 下の辺の左]
    b.quad(P(q[0][0], q[0][2], q[0][1]), P(q[1][0], q[1][2], q[1][1]), P(q[2][0], q[2][2], q[2][1]), P(q[3][0], q[3][2], q[3][1]), top(TREAD), 0.93 + 0.08 * hash2(seed, 1, 135));
  };
  /** 1 段の蹴上げ：線 a→c（u, v）の、高さ y から上へ rise。角の明るいコンクリートと、埋めこんだ丸い石 */
  const riser = (a: readonly [number, number], c: readonly [number, number], y: number, d: readonly [number, number], seed: number) => {
    b.quad(P(a[0], y - 0.05, a[1]), P(a[0], y + YOK.rise, a[1]), P(c[0], y + YOK.rise, c[1]), P(c[0], y - 0.05, c[1]), RISER, 0.95);
    if (!hi) return;
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]), e = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], uo = (k: number): V3 => { const p = P(0, 0, 0), q = P(d[0] * k, 0, d[1] * k); return [q[0] - p[0], 0, q[2] - p[2]]; }, ue = (k: number): V3 => { const p = P(0, 0, 0), q = P(e[0] * k, 0, e[1] * k); return [q[0] - p[0], 0, q[2] - p[2]]; };
    b.box(P((a[0] + c[0]) / 2 - d[0] * 0.05, y + YOK.rise - 0.022, (a[1] + c[1]) / 2 - d[1] * 0.05), ue(l / 2), Y(0.026), uo(0.075), top(NOSE));
    for (let i = 0, m = Math.floor(l / 0.34); i < m; i++) {
      const f = ((i + 0.5 + 0.3 * (hash2(seed, i, 136) - 0.5)) / m) * l, id = seed * 97 + i, p = P(a[0] + e[0] * f + d[0] * 0.012, y + 0.055, a[1] + e[1] * f + d[1] * 0.012);
      stone(p[0], p[1], p[2], 0.062 + 0.02 * hash2(id, 3, 136), id, hash2(id, 4, 136) < 0.3 ? STONE : STONE_D, 0.95);
    }
  };
  /** 斜めのふち（コンクリート）と、その外の面 */
  const kerb = (p: UVY[], out: number) => p.forEach((q, i) => {
    if (!i) return;
    const a = p[i - 1], w = (r: UVY, o: number): [number, number] => [r[0], r[1] + out * o];
    const [a0, a1, c0, c1] = [w(a, 0), w(a, 0.28), w(q, 0), w(q, 0.28)], ya = a[2] + 0.1, yc = q[2] + 0.1;
    b.quad(P(a0[0], ya, a0[1]), P(a1[0], ya, a1[1]), P(c1[0], yc, c1[1]), P(c0[0], yc, c0[1]), top(NOSE), 0.94);
    b.quad(P(a1[0], Math.min(gy(...a1), ya) - 0.5, a1[1]), P(a1[0], ya, a1[1]), P(c1[0], yc, c1[1]), P(c1[0], Math.min(gy(...c1), yc) - 0.5, c1[1]), CONC, 0.9);
    b.quad(P(a0[0], a[2] - 0.3, a0[1]), P(a0[0], ya, a0[1]), P(c0[0], yc, c0[1]), P(c0[0], q[2] - 0.3, c0[1]), CONC, 0.86);
  });
  const E0 = -YOK.land, F = 0.45;
  b.box(P((F + 0.9 - 0.4) / 2 + 0.1, (K.y0 + 1616) / 2 - 0.03, 0), U(0.75), Y((K.y0 - 1616) / 2 - 0.02), W(YOK.landV + 0.12), CONC);
  b.quad(P(E0, K.y0, -YOK.landV), P(E0, K.y0, YOK.landV), P(F, K.y0, YOK.landV), P(F, K.y0, -YOK.landV), top(PAVE));
  for (const s of [-1, 1]) b.quad(P(E0, K.y0 - 1.6, s * YOK.landV), P(E0, K.y0, s * YOK.landV), P(F, K.y0, s * YOK.landV), P(F, K.y0 - 1.6, s * YOK.landV), CONC, 0.92);
  if (hi) for (const h of [0.9, 1.8, 2.7, 3.6]) b.box(P(1.31, K.y0 - h, 0), U(0.006), Y(0.012), W(YOK.landV + 0.11), STONE_D);
  // 上の段
  for (let k = 1; k <= YOK.up; k++) {
    const o = (k - 1) * YOK.tread, u = E0 - o, w0 = yokUpHW(o), w1 = yokUpHW(o + YOK.tread), y = K.y0 - k * YOK.rise;
    riser([u, w0], [u, -w0], y, [-1, 0], k);
    if (k < YOK.up) bed([[u, w0, y], [u, -w0, y], [u - YOK.tread, -w1, y], [u - YOK.tread, w1, y]], k);
  }
  // 中の踊り場（砂利まじり）
  for (let i = 1; i + 1 < YOK_LANDING.length; i++) { const [a, c, d] = [YOK_LANDING[0], YOK_LANDING[i], YOK_LANDING[i + 1]]; b.tri(P(a[0], YOK_MID, a[1]), P(c[0], YOK_MID, c[1]), P(d[0], YOK_MID, d[1]), top(PAVE), 0.9); }
  // 下の段：左右に分かれる
  YOK_FLIGHTS.forEach((f, j) => {
    const [cu, cv] = f.c, [du, dv] = f.d, pt = (o: number, w: number): [number, number] => [cu + du * o + dv * w, cv + dv * o - du * w], run = YOK.tread * (YOK.down - 1), h = (o: number) => f.hw[0] + ((f.hw[1] - f.hw[0]) * o) / run;
    for (let k = 1; k <= YOK.down; k++) {
      const o = (k - 1) * YOK.tread, y = YOK_MID - k * YOK.rise, a = pt(o, -h(o)), c = pt(o, h(o));
      riser(a, c, y, f.d, 40 + j * 20 + k);
      if (k < YOK.down) { const p = pt(o + YOK.tread, -h(o + YOK.tread)), q = pt(o + YOK.tread, h(o + YOK.tread)); bed([[...a, y], [...c, y], [...q, y], [...p, y]], 40 + j * 20 + k); }
    }
    for (const s of [-1, 1]) {
      const a = pt(-0.05, s * h(0)), c = pt(run + 0.25, s * h(run)), a1 = pt(-0.05, s * (h(0) + 0.24)), c1 = pt(run + 0.25, s * (h(run) + 0.24)), ya = YOK_MID + 0.09, yc = YOK_FOOT + YOK.rise * 0.6;
      b.quad(P(a[0], ya, a[1]), P(a1[0], ya, a1[1]), P(c1[0], yc, c1[1]), P(c[0], yc, c[1]), top(NOSE), 0.92);
      b.quad(P(a1[0], ya - 0.7, a1[1]), P(a1[0], ya, a1[1]), P(c1[0], yc, c1[1]), P(c1[0], yc - 0.7, c1[1]), CONC, 0.9);
      b.quad(P(a[0], ya - 0.7, a[1]), P(a[0], ya, a[1]), P(c[0], yc, c[1]), P(c[0], yc - 0.5, c[1]), CONC, 0.86);
      b.quad(P(c[0], yc - 0.5, c[1]), P(c[0], yc, c[1]), P(c1[0], yc, c1[1]), P(c1[0], yc - 0.5, c1[1]), CONC, 0.94);
    }
  });
  const runUp = YOK.tread * (YOK.up - 1), line = (o: number) => K.y0 - (o * YOK.rise) / YOK.tread;
  for (const s of [-1, 1]) {
    kerb([[E0 + 0.02, s * yokUpHW(0), K.y0], [YOK_LOW - 0.3, s * yokUpHW(runUp), YOK_MID]], s);
    // 段の両わきの柵と、踊り場の横・川の側の柵
    const p: UVY[] = [0, 1 / 3, 2 / 3, 1].map((f) => [E0 - runUp * f, s * (yokUpHW(runUp * f) + 0.14), line(runUp * f) + 0.08]);
    fence([[F - 0.1, s * (YOK.landV - 0.1), K.y0], [E0 + 0.2, s * (YOK.landV - 0.1), K.y0], ...p]);
    fence([[F - 0.1, s * (YOK.railV + 0.06), K.y0], [F - 0.1, s * (YOK.landV - 0.1), K.y0]]);
  }

  // ---- 対岸：橋台・踊り場・柵
  {
    const y = K.y1, a = L - 0.45, e = YOK.far;
    b.box(P(L - 0.45, (y + 1617.2) / 2 - 0.03, 0), U(0.5), Y((y - 1617.2) / 2 - 0.02), W(YOK.farV + 0.12), CONC);
    b.quad(P(a, y, -YOK.farV), P(a, y, YOK.farV), P(e, y, YOK.farV), P(e, y, -YOK.farV), top(PAVE));
    for (const s of [-1, 1]) {
      b.quad(P(a, y - 1.2, s * YOK.farV), P(a, y, s * YOK.farV), P(e, y, s * YOK.farV), P(e, y - 1.2, s * YOK.farV), CONC, 0.92);
      fence([[a + 0.1, s * (YOK.railV + 0.06), y], [a + 0.1, s * (YOK.farV - 0.1), y], [a + 2, s * (YOK.farV - 0.1), y], [a + 3.9, s * (YOK.farV - 0.1), y], [e - 0.1, s * (YOK.farV - 0.1), y]]);
    }
    b.quad(P(e, y - 0.6, -YOK.farV), P(e, y, -YOK.farV), P(e, y, YOK.farV), P(e, y - 0.6, YOK.farV), CONC, 0.94);
  }

  // ---- 石の籠：山荘側は 5 段、対岸は 3 段
  const basket = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, seed: number) => { // u0：川の側の面
    const o = Math.sign(u0 - u1);
    b.box(P((u0 + u1) / 2 - o * 0.05, (y0 + y1) / 2, (v0 + v1) / 2), U(Math.abs(u1 - u0) / 2), Y((y1 - y0) / 2 - 0.03), W(Math.abs(v1 - v0) / 2), BASKET, 0.8);
    // 籠のうしろの、土をかぶった所
    const ub = u0 - o * 0.95;
    if (Math.abs(ub - u0) < Math.abs(u1 - u0)) b.quad(P(ub, y1 + 0.02, v0), P(ub, y1 + 0.02, v1), P(u1, y1 + 0.02, v1), P(u1, y1 + 0.02, v0), top(EARTH), 0.95);
    if (!hi) return;
    const l = Math.abs(v1 - v0), lo = Math.min(v0, v1), deep = Math.min(0.85, Math.abs(u1 - u0));
    for (let i = 0, m = Math.round(l / 0.3); i < m; i++) for (let j = 0; j < 5; j++) {
      const id = seed * 211 + i * 7 + j * 131, v = lo + (l * (i + 0.5 + (j & 1 ? 0.22 : -0.22))) / m, face = j < 3;
      const p = face ? P(u0 - o * 0.06, y0 + ((y1 - y0) * (j + 0.5)) / 3, v) : P(u0 - o * deep * (0.3 + 0.42 * (j - 3)), y1 - 0.06, v);
      stone(p[0], p[1], p[2], 0.15 + 0.045 * hash2(id, 3, 137), id, hash2(id, 5, 137) < 0.5 ? STONE_D : winter && !face ? SNOW : STONE, 0.9);
    }
    // 端の面（護岸の切れ目から見える側）
    const ve = Math.abs(v1) > Math.abs(v0) ? [v1] : [v0, v1], ul = Math.abs(u1 - u0);
    for (const v of ve) for (let i = 0, m = Math.round(ul / 0.3); i < m; i++) for (let j = 0; j < 3; j++) { const id = seed * 317 + i * 11 + j * 71 + Math.round(v), p = P(u0 - o * (0.15 + ((ul - 0.15) * (i + 0.5)) / m), y0 + ((y1 - y0) * (j + 0.5)) / 3, v + Math.sign(v) * 0.05); stone(p[0], p[1], p[2], 0.15 + 0.045 * hash2(id, 3, 137), id, hash2(id, 5, 137) < 0.5 ? STONE_D : STONE, 0.9); }
    for (let i = 0, m = Math.round(l); i <= m; i++) { const v = lo + (l * i) / m; b.bar(P(u0 + o * 0.08, y0, v), P(u0 + o * 0.08, y1, v), 0.012, WIRE); b.bar(P(u0 + o * 0.08, y1 + 0.05, v), P(u0 - o * deep, y1 + 0.05, v), 0.012, WIRE); }
    for (const h of [0, 1]) b.bar(P(u0 + o * 0.08, y0 + (y1 - y0) * h + 0.04 * h, lo), P(u0 + o * 0.08, y0 + (y1 - y0) * h + 0.04 * h, lo + l), 0.014, WIRE);
  };
  const G = YOK_GABION;
  for (const s of [-1, 1]) for (let i = 0; i < G.n; i++) basket(G.u - G.back * i, -1.5, s * (YOK.landV + 0.05), s * (G.v - 0.95 * i), G.foot + G.h * i, G.foot + G.h * (i + 1), i + (s > 0 ? 10 : 0));
  for (let i = 0; i < 3; i++) basket(69.3 + 0.5 * i, 71.2, -3.6 + 0.2 * i, 3.6 - 0.2 * i, 1617.7 + 0.95 * i, 1618.65 + 0.95 * i, 30 + i);

  // ---- 広場：皮をむいた丸太の標柱（文字なし）、案内板（文字なし）、丸太のベンチ
  {
    const y = YOK_MID;
    log(P(-7.3, y - 0.6, 5.75), P(-7.3, y + 2.55, 5.75), 0.21, 0.185, POST, LOG_CUT);
    const v0 = YOK_LOG.v0, v1 = YOK_LOG.v1, u = YOK_LOG.u, g = Math.max(gy(u, v0), gy(u, v1), gy(u, (v0 + v1) / 2));
    log(P(u, g + 0.36, v0), P(u, g + 0.36, v1), 0.25, 0.22, LOG, LOG_CUT);
    for (const v of [v0 + 0.8, v1 - 0.8]) b.box(P(u, g + 0.05, v), U(0.22), Y(0.16), W(0.2), WOOD_D, 0.9);
    const us = -15.6, a = -1.5, c = 1.3, gs = Math.min(gy(us, a), gy(us, c));
    for (const v of [a, c]) log(P(us, gs - 0.3, v), P(us, gs + 1.95, v), 0.1, 0.1, FRAME, null);
    log(P(us, gs + 1.98, a - 0.45), P(us, gs + 1.98, c + 0.45), 0.13, 0.12, FRAME, LOG_CUT);
    b.box(P(us, gs + 1.28, (a + c) / 2), U(0.035), Y(0.5), W((c - a) / 2 - 0.12), BOARD);
    if (hi) for (const [v, w, k] of [[-0.75, 0.42, 1], [0.45, 0.62, 0.92]]) b.box(P(us - 0.04, gs + 1.24, v), U(0.006), Y(0.38), W(w), BOARD_G, k);
  }

  /** 角の柱に、笠木と 3 本の横棒 */
  function fence(p: UVY[]) {
    p.forEach(([u, v, y], i) => {
      b.box(P(u, y + 0.53, v), U(0.06), Y(0.57), W(0.06), WOOD, 0.9 + 0.14 * hash2(i, 7, 138));
      if (!i) return;
      const q = p[i - 1];
      for (const h of hi ? [0.28, 0.55, 0.82, 1.1] : [0.45, 1.08]) b.bar(P(q[0], q[2] + h, q[1]), P(u, y + h, v), h > 1 ? 0.052 : 0.04, h > 1 ? top(WOOD) : WOOD, h > 1 ? 1.05 : 0.94);
    });
  }

  // ---- 石段の両わきと、段のあいだの山の低い草木（道は空ける）
  if (hi && !winter) {
    const leaf = BUSH.clone().lerp(BUSH_FALL, t.season.id === 'autumn' ? fallAt(t.season, 1620).turn * 0.8 : 0);
    const bush = (u: number, v: number, s: number, i: number) => {
      const [x, z] = yokXZ(u, v), y = surf(x, z);
      if (trailDistAt(t, x, z) < 1.7 + s) return;
      for (let k = 0; k < 4; k++) stone(x + (hash2(i, k, 116) - 0.5) * s * 1.7, y + s * (0.15 + 0.5 * hash2(i, k, 117)), z + (hash2(i, k, 118) - 0.5) * s * 1.7, s * (0.45 + 0.35 * hash2(i, k, 119)), i * 5 + k + 6000, k & 1 ? leaf : EARTH, 0.8);
    };
    for (let i = 0; i < 80; i++) {
      const s = i & 1 ? 1 : -1, u = 0.2 - 8.6 * hash2(i, 1, 139), o = Math.max(0, -YOK.land - u);
      bush(u, s * (yokUpHW(o) + 0.8 + 5.5 * hash2(i, 2, 139) ** 1.3), 0.25 + 0.35 * hash2(i, 3, 139), i);
    }
    for (let i = 0; i < 22; i++) bush(-10.6 - 3.8 * hash2(i, 4, 139), -1.5 + 3.4 * hash2(i, 5, 139), 0.18 + 0.2 * hash2(i, 6, 139), i + 100);
    for (let i = 0; i < 36; i++) bush(71 + 13 * hash2(i, 7, 139), (i & 1 ? 1 : -1) * (3.6 + 5 * hash2(i, 8, 139)), 0.3 + 0.4 * hash2(i, 9, 139), i + 200);
  }

  // ---- 川原の白い石と、水ぎわの石
  if (hi && !winter) {
    let id = 0;
    for (let v = -50; v <= 50; v += 0.95) for (let u = 34; u <= 80; u += 0.95) {
      id++;
      const r = hash2(id, 3, 140);
      if (r > 0.3) continue;
      const [x, z] = yokXZ(u + 0.8 * (hash2(id, 1, 140) - 0.5), v + 0.8 * (hash2(id, 2, 140) - 0.5)), s = yokShore(x, z);
      if (!s || s.k < 0.6) continue;
      const y = surf(x, z);
      if (s.gravel > 0.5) stone(x, y + 0.02, z, 0.09 + 0.34 * hash2(id, 6, 140) ** 2.2, id, GRAVEL[id % 3], 0.6);
      else if (s.water > 0.5 && r < 0.05) stone(x, y - 0.02, z, 0.16 + 0.3 * hash2(id, 7, 140), id, GRAVEL[1 + (id % 2)], 0.55);
    }
  }
}
