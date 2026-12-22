// 河童橋の形：太い丸太の塔、欄干、床板と桁、主ケーブルと吊り材、横揺れ止めのケーブル、石積みの橋台と階段、岸の石、ベンチ、ケショウヤナギ。
// 位置と寸法は sim/kappabashi.ts。写真は形の参考だけに使い、名札や案内板に文字は入れない
import * as THREE from 'three';
import { KAPPA, KAPPA_ANCHOR, KAPPA_BENCHES, KAPPA_WILLOWS, kappaDeckY, kappaShore, kappaXZ, stairV, type Kappa, type KappaEnd } from '../sim/kappabashi.ts';
import { fallAt } from '../sim/season.ts';
import type { Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { ICO, type Buf, type V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** 防腐の塗料で赤みを帯びたカラマツ、日に焼けた床板、暗い桁 */
const LOG = C(128, 84, 62), RAILW = C(112, 72, 54), BEAM = C(76, 54, 44), CUT = C(104, 98, 90), PLANK = C(176, 164, 146), BAND = C(56, 50, 48);
const CABLE = C(206, 210, 212), CLAMP = C(228, 230, 230), STONE = C(132, 128, 118), STONE_D = C(96, 94, 86), MORTAR = C(104, 102, 92), SLAB = C(166, 166, 160), MOSS = C(98, 108, 66);
const BARK = C(94, 84, 74), LEAF = C(128, 160, 88), LEAF_FALL = C(206, 178, 84), BUSH = C(84, 116, 56), SNOW = C(232, 236, 244);

type Surf = (x: number, z: number) => number;

/** 丸太と石を足す道具（明神橋でも使う） */
export function carpenter(b: Buf, hi: boolean) {
  /** 丸太（太さの変わる 8〜10 角の柱）と切り口 */
  const log = (p: V3, q: V3, r0: number, r1: number, col: THREE.Color, caps: THREE.Color | null) => {
    const sides = hi ? 12 : 6, i0 = b.pos.length / 3;
    // 真ん中に 1 点足して、わずかにふくらませる（丸太らしさ）
    b.tube([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], q], [r0, (r0 + r1) / 2 + 0.012, r1], sides, col);
    // 木目：縦の筋ごとに明るさを変える
    if (hi) for (let i = i0; i < b.pos.length / 3; i++) { const k = 0.86 + 0.26 * hash2((i - i0) % sides, sides, 3); for (let c = 0; c < 3; c++) b.col[i * 3 + c] *= k; }
    if (!caps) return;
    for (const e of [0, 2]) {
      const c = b.v(e ? q : p, caps, 1);
      for (let k = 0; k < sides; k++) { const a = b.v(b.pos.slice((i0 + e * sides + k) * 3, (i0 + e * sides + k) * 3 + 3) as V3, caps, 0.9), d = b.v(b.pos.slice((i0 + e * sides + ((k + 1) % sides)) * 3, (i0 + e * sides + ((k + 1) % sides)) * 3 + 3) as V3, caps, 0.9); b.idx.push(c, a, d); }
    }
  };
  const stone = (x: number, y: number, z: number, s: number, seed: number, col: THREE.Color, flat = 0.7) => {
    const i0 = b.pos.length / 3, a = hash2(seed, 1, 81) * 6.28, cs = Math.cos(a), sn = Math.sin(a), k0 = 0.78 + 0.4 * hash2(seed, 2, 81);
    ICO.v.forEach((v, i) => { const k = 0.8 + 0.35 * hash2(seed, i, 82), vx = v[0] * k * s, vz = v[2] * k * s * 0.8, vy = v[1] * k * s * flat; b.v([x + vx * cs + vz * sn, y + vy, z - vx * sn + vz * cs], col, k0 * (0.85 + 0.2 * v[1])); });
    for (const i of ICO.idx) b.idx.push(i0 + i);
  };
  return { log, stone };
}

export function buildKappa(b: Buf, K: Kappa, t: Terrain, lod: 0 | 1, surf: Surf) {
  const winter = t.season.id === 'winter', hi = lod === 1;
  const P = (u: number, y: number, v: number): V3 => { const [x, z] = kappaXZ(u, v); return [x, y, z]; };
  const U = (k: number): V3 => [KAPPA.dx * k, 0, KAPPA.dz * k], W = (k: number): V3 => [-KAPPA.dz * k, 0, KAPPA.dx * k], Y = (k: number): V3 => [0, k, 0];
  const gy = (u: number, v: number) => { const [x, z] = kappaXZ(u, v); return surf(x, z); };
  const L = KAPPA.u1 - KAPPA.u0, hw = KAPPA.w / 2, deck = (u: number) => kappaDeckY(K, u);
  const n = KAPPA.panels, at = (i: number) => KAPPA.u0 + (L * i) / n;
  const { log, stone } = carpenter(b, hi);

  // ---- 桁：太い縦桁 2 本と、欄干の下の側桁
  for (let i = 0; i < n; i++) {
    const a = at(i), c = at(i + 1), ya = deck(a), yc = deck(c);
    for (const s of [-1, 1]) {
      const o = (v: number, h: number, r: number, y: number, col: THREE.Color) => {
        const p = P(a, ya + y, v), q = P(c, yc + y, v);
        b.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2], Y(h), W(r), col, 0.92 + 0.12 * hash2(i, s + 2, 83), true);
      };
      o(s * (hw + 0.02), 0.17, 0.09, -0.2, BEAM);
      if (hi) o(s * 0.8, 0.2, 0.12, -0.28, BEAM);
    }
    if (!hi) b.quad(P(a, ya, -hw), P(a, ya, hw), P(c, yc, hw), P(c, yc, -hw), PLANK);
  }
  // ---- 床板：幅 20 cm の横張り
  if (hi) {
    const m = Math.round(L / 0.2), snow = winter ? SNOW : null;
    for (let i = 0; i < m; i++) {
      const u = KAPPA.u0 + (L * (i + 0.5)) / m, k = 0.84 + 0.24 * hash2(i, 5, 84);
      b.box(P(u, deck(u) - 0.03, 0), U(L / m / 2 - 0.007), Y(0.03), W(hw - 0.02), snow ?? PLANK, k);
    }
  }
  // ---- 横桁（吊り材を受けて、両側へ張り出す）と、欄干
  const rail = hw - 0.02;
  for (let i = 0; i <= n; i++) {
    const u = at(i), y = deck(u);
    if (i && i < n) b.box(P(u, y - 0.5, 0), U(0.12), Y(0.12), W(hw + 0.5), BEAM, 1.05, true);
  }
  const posts = hi ? n * 2 : n;
  for (const s of [-1, 1]) {
    for (let i = 0; i <= posts; i++) {
      const u = KAPPA.u0 + (L * i) / posts, y = deck(u), end = i === 0 || i === posts;
      if (end) { b.box(P(u + (i ? -0.16 : 0.16), y + 0.62, s * rail), U(0.16), Y(0.66), W(0.16), RAILW, 0.95); b.box(P(u + (i ? -0.16 : 0.16), y + 1.3, s * rail), U(0.18), Y(0.03), W(0.18), BEAM); continue; }
      b.box(P(u, y + 0.42, s * rail), U(0.065), Y(0.5), W(0.065), RAILW, 0.9 + 0.14 * hash2(i, s + 2, 85));
      // 1 本おきに、張り出した横桁から外の筋かい
      if (hi && i % 2 === 0) b.bar(P(u, y - 0.36, s * (hw + 0.42)), P(u, y + 0.74, s * (rail + 0.05)), 0.05, RAILW, 0.82);
    }
    for (let i = 0; i < n; i++) {
      const a = at(i) + (i ? 0 : 0.3), c = at(i + 1) - (i === n - 1 ? 0.3 : 0), ya = deck(a), yc = deck(c);
      const run = (h: number, hh: number, r: number, k: number, gap: number) => { const p = P(a + gap, ya + h, s * rail), q = P(c - gap, yc + h, s * rail); b.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2], Y(hh), W(r), RAILW, k * (0.95 + 0.1 * hash2(i, s + h * 10, 86)), true); };
      run(0.98, 0.07, 0.085, 1.12, 0.004); // 笠木
      run(0.52, 0.055, 0.035, 0.92, 0);
    }
  }
  // ---- 塔：少し内へ傾けた丸太の柱 2 本、上に張り出した太い横木、貫 2 段と斜めの筋かい
  const tv = KAPPA.towerV, [r0, r1] = KAPPA.postR, top = KAPPA.towerH;
  for (const E of K.ends) {
    const u = E.u + E.s * 0.35, lean = 0.1, px = (y: number) => tv - lean * (y / top);
    for (const s of [-1, 1]) {
      log(P(u, E.y - 0.1, s * tv), P(u, E.y + top - 0.12, s * (tv - lean)), r0, r1, LOG, null);
      if (hi) { log(P(u, E.y + top - 0.34, s * px(top)), P(u, E.y + top - 0.2, s * px(top)), r1 + 0.02, r1 + 0.02, BAND, null); log(P(u, E.y - 0.02, s * tv), P(u, E.y + 0.12, s * tv), r0 + 0.02, r0 + 0.02, BAND, null); }
    }
    const wide = tv + 0.72;
    log(P(u, E.y + top, -wide), P(u, E.y + top, wide), 0.25, 0.23, LOG, CUT);
    if (hi) for (const s of [-1, 1]) for (const o of [-0.26, 0.26]) log(P(u, E.y + top, s * px(top) + o - 0.03), P(u, E.y + top, s * px(top) + o + 0.03), 0.262, 0.262, BAND, null);
    // 貫：上は片面、下は表と裏の両面
    const nuki = (h: number, side: number, half: number) => b.box(P(u + side * E.s * 0.24, E.y + h, 0), W(half), Y(0.09), U(0.05), LOG, 0.86, true);
    nuki(3.95, 1, px(3.95) + 0.36);
    nuki(3.28, 1, px(3.28) + 0.44);
    nuki(3.28, -1, px(3.28) + 0.44);
    const a = P(u, E.y + 3.3, E.s * (px(3.3) - 0.05)), c = P(u, E.y + top - 0.3, -E.s * (px(4.4) + 0.05));
    b.bar(a, c, 0.075, LOG, 0.8);
    if (hi) for (const s of [-1, 1]) for (const h of [3.95, 3.28]) b.box(P(u + E.s * 0.3, E.y + h, s * px(h)), W(0.035), Y(0.035), U(0.02), BAND, 1);
    // 主ケーブルの受け金具
    for (const s of [-1, 1]) b.box(P(u, E.y + top + 0.29, s * px(top)), U(0.2), Y(0.07), W(0.11), CLAMP, 0.95);
  }

  // ---- 主ケーブル（床の真ん中で 1.5 m 上まで下がる）・吊り材・塔から地面への控え
  const cv = tv - 0.1, ut = [K.ends[0].u - 0.35, K.ends[1].u + 0.35], yt = [K.ends[0].y + top + 0.36, K.ends[1].y + top + 0.36];
  const cable = (f: number) => { const u = ut[0] + (ut[1] - ut[0]) * f, line = yt[0] + (yt[1] - yt[0]) * f, mid = deck((ut[0] + ut[1]) / 2) + 1.5; return { u, y: line - ((yt[0] + yt[1]) / 2 - mid) * 4 * f * (1 - f) }; };
  for (const s of [-1, 1]) {
    const m = hi ? 40 : 14, pts: V3[] = [];
    for (let i = 0; i <= m; i++) { const q = cable(i / m); pts.push(P(q.u, q.y, s * cv)); }
    if (hi) b.tube(pts, pts.map(() => 0.042), 6, CABLE); else for (let i = 0; i < m; i++) b.bar(pts[i], pts[i + 1], 0.05, CABLE);
    for (let i = 1; hi && i < n; i++) {
      const u = at(i), q = cable((u - ut[0]) / (ut[1] - ut[0])), y = deck(u) - 0.42;
      b.bar(P(u, y, s * cv), P(u, q.y, s * cv), 0.014, CABLE, 0.95);
      b.box(P(u, q.y - 0.03, s * cv), U(0.055), Y(0.1), W(0.06), CLAMP);
      b.box(P(u, y + 0.03, s * cv), U(0.05), Y(0.05), W(0.05), CLAMP, 0.9);
    }
    for (const [k, E] of K.ends.entries()) {
      const ua = E.u + E.s * KAPPA_ANCHOR[k], va = s * (cv + 1.7), g = gy(ua, va);
      const a = P(ut[k], yt[k], s * cv), c = P(ua, g + 0.12, va);
      if (hi) b.tube([a, c], [0.042, 0.042], 6, CABLE); else b.bar(a, c, 0.05, CABLE);
      b.box(P(ua + E.s * 0.2, g - 0.3, va), U(0.5), Y(0.55), W(0.4), STONE, 0.9);
      if (hi) b.bar(a, P(ut[k], E.y + 3.3, s * (cv + 0.02)), 0.02, STONE_D);
    }
    // 横揺れ止め：床の下で外へふくらむケーブルと、横桁の先からの綱
    if (hi) {
      const wg = (f: number): V3 => { const q = 4 * f * (1 - f); return P(KAPPA.u0 + 0.6 + (L - 1.2) * f, deck(KAPPA.u0 + L * f) - 1.5 - 0.1 * q, s * (hw + 0.35 + 2.3 * q)); };
      const gp = Array.from({ length: 25 }, (_, i) => wg(i / 24));
      b.tube(gp, gp.map(() => 0.018), 4, CABLE);
      for (let i = 1; i < n; i++) { const u = at(i), p = wg((u - KAPPA.u0 - 0.6) / (L - 1.2)); b.bar(P(u, deck(u) - 0.6, s * (hw + 0.45)), p, 0.009, CABLE, 0.9); b.box(p, U(0.05), Y(0.03), W(0.03), CLAMP, 0.95); }
    }
  }

  // ---- 橋台
  for (const E of K.ends) abutment(E);

  function abutment(E: KappaEnd) {
    const o = (k: number) => E.u + E.s * k, y = E.y, LV = KAPPA.landV, LL = KAPPA.land, sl = winter ? SNOW : SLAB;
    /** 石を積んだ面：a→c が横、下の端は地面。lo・hi は上の辺の高さ */
    const wall = (a: [number, number], c: [number, number], ya: number, yc: number, nu: number, nv: number, seed: number, foot?: number) => {
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]), low = (f: number) => foot ?? Math.min(gy(a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f) - 0.4, (ya + (yc - ya) * f) - 0.1);
      b.quad(P(a[0], low(0), a[1]), P(a[0], ya, a[1]), P(c[0], yc, c[1]), P(c[0], low(1), c[1]), MORTAR, 0.9);
      if (!hi) return;
      const m = Math.max(1, Math.round(len / 0.36));
      for (let i = 0; i < m; i++) for (let j = 0; j < 14; j++) {
        const f = (i + 0.5 + (j & 1 ? 0.25 : -0.25)) / m, h = ya + (yc - ya) * f - 0.14 - j * 0.29;
        if (h < low(f) + 0.1) break;
        const q = P(a[0] + (c[0] - a[0]) * f + nu * 0.02, h, a[1] + (c[1] - a[1]) * f + nv * 0.02), id = seed + i * 17 + j * 131;
        stone(q[0], q[1], q[2], 0.17 + 0.05 * hash2(id, 3, 87), id, hash2(id, 4, 87) < 0.14 && !winter ? MOSS : hash2(id, 5, 87) < 0.4 ? STONE_D : STONE, 0.85);
      }
    };
    // 踊り場の床（石畳）
    b.quad(P(o(0), y - 0.02, -LV), P(o(0), y - 0.02, LV), P(o(LL), y - 0.02, LV), P(o(LL), y - 0.02, -LV), hi ? MORTAR : SLAB, 1.05);
    if (hi) for (let i = 0; i < 6; i++) for (let j = 0; j < 11; j++) {
      const du = LL / 6, dv = (2 * LV) / 11, u = (i + 0.5) * du, v = -LV + (j + 0.5 + (i & 1 ? 0.22 : -0.22)) * dv, h2 = (k: number) => 0.8 + 0.2 * hash2(i * 13 + j, k, 88);
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c], k) => P(o(u + a * du * 0.47 * h2(k)), y + 0.004, Math.max(-LV, Math.min(LV, v + c * dv * 0.47 * h2(k + 5)))));
      b.quad(q[0], q[1], q[2], q[3], sl, 0.88 + 0.2 * hash2(i, j, 89));
    }
    // 川の側の面と、両わき
    wall([o(0), -LV], [o(0), LV], y - 0.45, y - 0.45, -E.s, 0, 900 + E.s);
    for (const s of [-1, 1]) {
      b.quad(P(o(0), y - 0.46, s * hw), P(o(0), y, s * hw), P(o(0), y, s * LV), P(o(0), y - 0.46, s * LV), MORTAR, 0.95);
      const isR = s === E.ramp;
      wall([o(0), s * LV], [o(isR ? LL - KAPPA.rampW : LL), s * LV], y, y, 0, s, 300 + s * 7 + E.s);
      // 階段のわき：段といっしょに下りる石積みのくさび
      const run = E.steps * KAPPA.tread, ve = s * (stairV(E.steps) + 0.85);
      wall([o(LL), s * LV], [o(LL + run), ve], y + 0.02, E.foot + 0.1, 0, s, 500 + s * 5 + E.s);
      for (let k = 0; k < E.steps; k++) {
        const u0 = LL + (k ? (k - 1) * KAPPA.tread : 0), u1 = LL + k * KAPPA.tread, f0 = Math.min(1, (u0 - LL) / run), f1 = Math.min(1, (u1 - LL + KAPPA.tread) / run);
        const yk = (f: number) => y + 0.02 + (E.foot + 0.1 - y - 0.02) * f, vi = (kk: number) => s * stairV(kk), vo = (f: number) => s * LV + (ve - s * LV) * f;
        b.quad(P(o(LL + f0 * run), yk(f0), vi(k) * 0.98), P(o(LL + f1 * run), yk(f1), vi(k + 1) * 0.98), P(o(LL + f1 * run), yk(f1), vo(f1)), P(o(LL + f0 * run), yk(f0), vo(f0)), MORTAR);
        if (hi) for (let q = 0; q < 3; q++) { const f = f1 - (0.5 / E.steps), v = vi(k) + (vo(f) - vi(k)) * ((q + 0.5) / 3), id = 700 + k * 9 + q + s * 40 + E.s * 90, p = P(o(LL + f * run), yk(f) - 0.02, v); stone(p[0], p[1], p[2], 0.19, id, winter ? SNOW : hash2(id, 4, 87) < 0.2 ? MOSS : STONE, 0.6); }
      }
    }
    // 階段：石積みの蹴上げと、平らな石の踏み面
    const dy = (y - E.foot) / E.steps;
    for (let k = 1; k <= E.steps; k++) {
      const u = LL + (k - 1) * KAPPA.tread, yk = y - dy * k, v = stairV(k - 1);
      b.quad(P(o(u), yk, -v), P(o(u), yk + dy, -v), P(o(u), yk + dy, v), P(o(u), yk, v), STONE_D, 0.9);
      if (hi) { const m = Math.round((2 * v) / 0.34); for (let i = 0; i < m; i++) { const p = P(o(u) + E.s * 0.01, yk + dy * 0.42, -v + (2 * v * (i + 0.5)) / m); stone(p[0], p[1], p[2], 0.13, 1500 + k * 97 + i + E.s, hash2(k, i, 90) < 0.12 && !winter ? MOSS : STONE, 0.6); } }
      if (k < E.steps) { const v2 = stairV(k), m = hi ? 7 : 1; for (let i = 0; i < m; i++) { const a = -v2 + (2 * v2 * i) / m, c = -v2 + (2 * v2 * (i + 1)) / m; b.quad(P(o(u - 0.04), yk + 0.004, a + 0.01), P(o(u - 0.04), yk + 0.004, c - 0.01), P(o(u + KAPPA.tread + 0.04), yk + 0.004, c - 0.01), P(o(u + KAPPA.tread + 0.04), yk + 0.004, a + 0.01), sl, 0.92 + 0.14 * hash2(k, i, 91)); } }
    }
    // 横の坂と、川の側の欄干
    const a0 = LL - KAPPA.rampW, r = E.ramp, R = KAPPA.ramp, ye = E.foot + 0.03, vR = r * (LV + R), m = hi ? 6 : 1;
    for (let i = 0; i < m; i++) { const f = i / m, g = (i + 1) / m; b.quad(P(o(a0), y + (ye - y) * f, r * (LV + R * f)), P(o(LL), y + (ye - y) * f, r * (LV + R * f)), P(o(LL), y + (ye - y) * g, r * (LV + R * g)), P(o(a0), y + (ye - y) * g, r * (LV + R * g)), sl, 0.94 + 0.08 * hash2(i, 3, 92)); }
    for (const [e, sgn] of [[a0, -1], [LL, 1]] as const) wall([o(e), r * LV], [o(e), vR], y, ye, E.s * sgn, 0, 2100 + sgn * 11 + E.s);
    const fence = (pts: [number, number, number][]) => {
      for (let i = 0; i < pts.length; i++) {
        const [u, v, yy] = pts[i], big = i === 0 || i === pts.length - 1;
        b.box(P(u, yy + (big ? 0.5 : 0.42), v), U(big ? 0.13 : 0.06), Y(big ? 0.66 : 0.55), W(big ? 0.13 : 0.06), RAILW, 0.95);
        if (i) for (const [h, k] of [[0.95, 0.065], [0.5, 0.045]]) b.bar(P(pts[i - 1][0], pts[i - 1][2] + h, pts[i - 1][1]), P(u, yy + h, v), k, RAILW, h > 0.8 ? 1.1 : 0.9);
      }
    };
    // 踊り場の川の側（塔の外）から坂の川の側へ
    const line = (s: number): [number, number, number][] => {
      const p: [number, number, number][] = [[o(0.12), s * (tv + 0.45), y], [o(0.12), s * (LV - 0.12), y]];
      if (s !== r) { p.push([o(LL / 2), s * (LV - 0.12), y], [o(LL - 0.15), s * (LV - 0.12), y]); return p; }
      p.push([o(a0 + 0.12), s * (LV - 0.12), y]);
      for (let i = 1; i <= 5; i++) p.push([o(a0 + 0.12), s * (LV + (R * i) / 5), y + ((ye - y) * i) / 5]);
      // 坂の先も、岸に沿って続く
      for (let i = 1; i <= 5; i++) { const v = s * (LV + R + i * 1.6), u = o(a0 + 0.12 + 0.12 * i); p.push([u, v, gy(u, v)]); }
      return p;
    };
    fence(line(-1)); fence(line(1));
    // 名札の柱（文字は入れない）
    if (hi) b.box(P(o(0.75), y + 0.62, -E.s * tv), U(0.05), Y(0.62), W(0.17), BEAM, 0.9);
  }

  // ---- 岸：土手の石積み、水ぎわの大きな石、川原の石
  if (hi && !winter) {
    let id = 0;
    for (let v = -46; v <= 46; v += 0.95) for (let u = -34; u <= 30; u += 0.95) {
      id++;
      const uu = u + 0.8 * (hash2(id, 1, 93) - 0.5), vv = v + 0.8 * (hash2(id, 2, 93) - 0.5), [x, z] = kappaXZ(uu, vv), s = kappaShore(x, z), r = hash2(id, 3, 93);
      if (!s || s.k < 0.6) continue;
      if (uu > KAPPA.u0 - 8 && uu < KAPPA.u1 + 8 && Math.abs(vv) < 4.6 && (uu < KAPPA.u0 + 0.6 || uu > KAPPA.u1 - 0.6)) continue;
      const y = surf(x, z);
      if (s.bank > 0.4) { if (r < 0.16) bush(x, y, z, 0.35 + 0.35 * hash2(id, 4, 93), id); else if (r < 0.95) stone(x, y + 0.02, z, 0.24 + 0.2 * hash2(id, 5, 93), id, r < 0.5 ? STONE : STONE_D, 0.65); }
      else if (s.gravel > 0.5 && r < 0.3) stone(x, y + 0.02, z, 0.09 + 0.2 * hash2(id, 6, 93) ** 2, id, GRAVEL_C[id % 3], 0.6);
      else if (s.d < 0.4 && s.d > -1.4 && r < 0.28) stone(x, y - 0.02, z, 0.14 + 0.24 * hash2(id, 7, 93), id, STONE_D, 0.55);
    }
    // 橋台の下流側の大岩（右岸）
    const [bx, bz] = kappaXZ(KAPPA.u0 - 1.2, KAPPA.landV + 2.2);
    // 角ばった大岩が 1 つに見えるよう、3 つを重ねる
    for (const [a, c, h, s, id2] of [[0, 0, 0.25, 0.95, 77], [0.7, 0.35, 0.1, 0.7, 78], [-0.55, 0.5, 0.05, 0.6, 79]]) stone(bx + a, surf(bx, bz) + h, bz + c, s, id2, STONE, 0.8);
  }
  function bush(x: number, y: number, z: number, s: number, seed: number) {
    const fa = t.season.id === 'autumn' ? fallAt(t.season, 1500).turn : 0;
    for (let k = 0; k < 3; k++) stone(x + (hash2(seed, k, 94) - 0.5) * s * 1.6, y + s * (0.3 + 0.35 * hash2(seed, k, 95)), z + (hash2(seed, k, 96) - 0.5) * s * 1.6, s * (0.6 + 0.4 * hash2(seed, k, 97)), seed * 3 + k, new THREE.Color().copy(BUSH).lerp(LEAF_FALL, fa * 0.6), 0.75);
  }

  // ---- ベンチ：半割りの丸太を、短い丸太 2 本に載せる
  if (hi) for (const q of KAPPA_BENCHES) {
    const y = gy(q.u, q.v), c = Math.cos(q.a), s = Math.sin(q.a), e = (d: number, h: number): V3 => P(q.u + s * d, y + h, q.v + c * d);
    b.box(e(0, 0.42), [KAPPA.dx * s * 1.5 - KAPPA.dz * c * 1.5, 0, KAPPA.dz * s * 1.5 + KAPPA.dx * c * 1.5], Y(0.055), U(0.19), BEAM, 1.35, true);
    for (const d of [-1, 1]) { const p = P(q.u + s * d - 0.26, y + 0.19, q.v + c * d), r = P(q.u + s * d + 0.26, y + 0.19, q.v + c * d); log(p, r, 0.19, 0.19, BEAM, BAND); }
  }
  // 案内板（文字なし）：左岸の坂の下
  if (hi) { const u = 22.4, v = 12.9, y = gy(u, v); for (const s of [-0.6, 0.6]) b.bar(P(u, y - 0.2, v + s), P(u, y + 0.8, v + s), 0.05, BEAM); b.box(P(u, y + 0.95, v), W(0.8), [KAPPA.dx * 0.16, 0.24, KAPPA.dz * 0.16], U(0.03), BEAM, 1.1, true); }

  // ---- ケショウヤナギの大木：低い所で幹が分かれ、横へ広がる枝先に葉のかたまり
  const fa = t.season.id === 'autumn' ? fallAt(t.season, 1500, 8) : { turn: 0, drop: 0 };
  const leaf = new THREE.Color().copy(LEAF).lerp(LEAF_FALL, fa.turn), dark = leaf.clone().multiplyScalar(0.72), bare = winter || fa.drop > 0.6;
  for (const [i, w] of KAPPA_WILLOWS.entries()) {
    const [x, z] = kappaXZ(w.u, w.v), y = surf(x, z) - 0.2, h = w.h, R = 0.032 * h, H = (k: number) => hash2(i, k, 98);
    const bx = x + (H(1) - 0.5) * 1.2, bz = z + (H(2) - 0.5) * 1.2, fork = y + h * 0.24;
    b.tube([[x, y, z], [(x + bx) / 2, y + h * 0.12, (z + bz) / 2], [bx, fork, bz]], [R * 1.25, R, R * 0.85], hi ? 8 : 5, BARK);
    const nb = hi ? 7 : 4;
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * 6.283 + H(k + 10), up = k % 3 === 0, r = h * (up ? 0.12 : 0.24 + 0.1 * H(k + 20)), tip = y + h * (up ? 0.93 : 0.6 + 0.2 * H(k + 30));
      const e: V3 = [bx + Math.cos(a) * r, tip, bz + Math.sin(a) * r], m: V3 = [bx + Math.cos(a + 0.35) * r * 0.55, fork + (tip - fork) * 0.45, bz + Math.sin(a + 0.35) * r * 0.55];
      b.tube([[bx, fork - 0.2, bz], m, e], [R * 0.6, R * 0.36, R * 0.12], hi ? 6 : 3, BARK);
      if (bare) { for (let q = 0; hi && q < 5; q++) { const c = a + (H(k * 7 + q) - 0.5) * 2.4; b.bar(q < 2 ? m : e, [(q < 2 ? m : e)[0] + Math.cos(c) * h * 0.09, (q < 2 ? m : e)[1] + h * 0.09, (q < 2 ? m : e)[2] + Math.sin(c) * h * 0.09], 0.025, BARK, 1.2); } continue; }
      const cl = hi ? 13 : 2;
      for (let q = 0; q < cl; q++) {
        const id = i * 1000 + k * 40 + q, s = h * (hi ? 0.045 + 0.04 * hash2(id, 1, 99) : 0.13), sp = hi ? h * 0.12 : h * 0.04;
        // 枝先のまわりと、枝の途中（内側の葉は暗く）
        const g = hi && q > 8 ? 0.55 : 1, o: V3 = g < 1 ? [m[0] + (e[0] - m[0]) * 0.45, m[1] + (e[1] - m[1]) * 0.6, m[2] + (e[2] - m[2]) * 0.45] : e;
        stone(o[0] + (hash2(id, 2, 99) - 0.5) * 2 * sp, o[1] + (hash2(id, 3, 99) - 0.4) * sp * 1.5, o[2] + (hash2(id, 4, 99) - 0.5) * 2 * sp, s, id, g < 1 ? dark : leaf, 0.8);
      }
    }
  }
}
const GRAVEL_C = [C(206, 204, 196), C(178, 176, 170), C(158, 160, 158)];
