// 明神橋の形：内へ傾いた太い丸太の塔、2 本の横木と鋼の筋かい、互い違いの横棒の欄干、外へ張り出す 2 本組の方杖、
// 主ケーブルと吊り材、横揺れ止めのケーブル、左岸の石段と坂、右岸のコンクリートの橋台と石の籠の護岸。
// 位置と寸法は sim/myojin.ts。写真は形の参考だけに使い、名札や案内板に文字は入れない
import * as THREE from 'three';
import { MYO, myoDeckY, myoRampV, myoShore, myoXZ, type Myojin } from '../sim/myojin.ts';
import { fallAt } from '../sim/season.ts';
import { trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { carpenter } from './kappabashi.ts';
import type { Buf, V3 } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
/** 赤茶の塔と柱、焦げ茶の横棒、灰色に焼けた床板と、張り替えた赤い板 */
const TOWER = C(144, 98, 70), POST = C(112, 74, 56), CAP = C(98, 44, 38), RAILW = C(70, 52, 45), BEAM = C(82, 56, 44), BRACE = C(124, 84, 64), CUT = C(120, 98, 78);
const PLANK = C(172, 166, 154), PLANK_N = C(164, 126, 104), NAME = C(158, 138, 108);
/** 塔の足もとと頭の鋼（ベージュの塗装）、黒いボルト、亜鉛めっきのケーブル */
const SHOE = C(188, 162, 138), BOLT = C(40, 38, 38), CABLE = C(112, 116, 118), CLAMP = C(84, 88, 90), PIPE = C(150, 152, 150);
const CONC = C(158, 156, 148), PAVE = C(170, 166, 154), STONE = C(158, 154, 144), STONE_D = C(116, 114, 106), MORTAR = C(120, 116, 104), EARTH = C(112, 116, 78), BUSH = C(92, 128, 58), BUSH_FALL = C(196, 158, 78), SNOW = C(232, 236, 244);
const GRAVEL = [C(214, 212, 204), C(186, 184, 178), C(164, 166, 164)];

type Surf = (x: number, z: number) => number;

export function buildMyojin(b: Buf, K: Myojin, t: Terrain, lod: 0 | 1, surf: Surf) {
  const winter = t.season.id === 'winter', hi = lod === 1;
  const P = (u: number, y: number, v: number): V3 => { const [x, z] = myoXZ(u, v); return [x, y, z]; };
  const U = (k: number): V3 => [MYO.dx * k, 0, MYO.dz * k], W = (k: number): V3 => [-MYO.dz * k, 0, MYO.dx * k], Y = (k: number): V3 => [0, k, 0];
  const gy = (u: number, v: number) => { const [x, z] = myoXZ(u, v); return surf(x, z); };
  const { log, stone } = carpenter(b, hi);
  const L = MYO.u1 - MYO.u0, hw = MYO.w / 2, n = MYO.panels, deck = (u: number) => myoDeckY(K, u), at = (i: number) => MYO.u0 + (L * i) / n;
  const ends = [{ u: MYO.u0, s: -1, y: K.y0 }, { u: MYO.u1, s: 1, y: K.y1 }];

  // ---- 床：横張りの板（ところどころ新しい赤い板）と縦桁
  for (let i = 0; i < n; i++) {
    const a = at(i), c = at(i + 1), ya = deck(a), yc = deck(c);
    for (const s of [-1, 1]) for (const [v, h, r, y] of hi ? [[hw + 0.04, 0.09, 0.07, -0.13], [0.62, 0.15, 0.09, -0.24]] : [[hw + 0.02, 0.16, 0.08, -0.18]]) {
      const p = P(a, ya + y, s * v), q = P(c, yc + y, s * v);
      b.box([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2], Y(h), W(r), BEAM, 0.92 + 0.12 * hash2(i, s + 2, 103), true);
    }
    if (!hi) b.quad(P(a, ya, -hw), P(a, ya, hw), P(c, yc, hw), P(c, yc, -hw), winter ? SNOW : PLANK);
  }
  if (hi) {
    const m = Math.round(L / 0.2);
    for (let i = 0; i < m; i++) {
      const u = MYO.u0 + (L * (i + 0.5)) / m, r = hash2(i, 5, 104);
      b.box(P(u, deck(u) - 0.03, 0), U(L / m / 2 - 0.008), Y(0.03), W(hw), winter ? SNOW : r > 0.93 ? PLANK_N : PLANK, 0.86 + 0.24 * hash2(i, 6, 104));
    }
    // 下の鋼の筋かいと、灰色の管
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) b.bar(P(at(i), deck(at(i)) - 0.5, -s * 0.8), P(at(i + 1), deck(at(i + 1)) - 0.5, s * 0.8), 0.014, CLAMP);
    for (const v of [-0.3, -0.12]) for (let i = 0; i < n; i++) b.bar(P(at(i), deck(at(i)) - 0.62, v), P(at(i + 1), deck(at(i + 1)) - 0.62, v), 0.04, PIPE);
  }

  // ---- 欄干：丸い柱と笠木、1 間ごとに高さが互い違いになる 4 本の横棒、外の方杖と張り出した横桁
  const pv = MYO.railV, rv = pv - 0.11;
  for (let i = 0; i <= n; i++) {
    const u = at(i), y = deck(u), end = i === 0 || i === n;
    if (!end) b.box(P(u, y - 0.42, 0), U(0.1), Y(0.1), W(pv + 1), BEAM, 1.1, true);
    if (!hi && i % 2) continue;
    for (const s of [-1, 1]) {
      if (end) {
        // 塔の内側の、ひとまわり太い名札の柱（文字は入れない）
        log(P(u + Math.sign(u) * 0.1, y - 0.05, s * (pv + 0.02)), P(u + Math.sign(u) * 0.1, y + 1.3, s * (pv + 0.02)), 0.15, 0.15, s * u > 0 ? POST : NAME, CUT);
        if (hi) log(P(u + Math.sign(u) * 0.1, y + 1.3, s * (pv + 0.02)), P(u + Math.sign(u) * 0.1, y + 1.35, s * (pv + 0.02)), 0.18, 0.15, CAP, CAP);
        continue;
      }
      const q = P(u, y - 0.4, s * pv), r = P(u, y + MYO.railH, s * pv);
      if (!hi) { b.bar(q, r, 0.09, POST); continue; }
      b.tube([q, r], [0.09, 0.088], 10, POST);
      b.tube([r, P(u, y + MYO.railH + 0.035, s * pv), P(u, y + MYO.railH + 0.075, s * pv)], [0.115, 0.115, 0.04], 10, CAP);
      for (const d of [-0.14, 0.14]) b.bar(P(u + d, y + 0.66, s * (pv + 0.06)), P(u + d, y - 0.36, s * (pv + 0.93)), 0.05, BRACE, 0.94 + 0.14 * hash2(i, d > 0 ? s : s + 5, 105));
    }
  }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = at(i), c = at(i + 1), lift = i % 2 ? 0.07 : -0.03, o = i % 2 ? 0.05 : 0;
    if (!hi) { for (const h of [1, 0.55]) b.bar(P(a, deck(a) + h, s * pv), P(c, deck(c) + h, s * pv), 0.07, RAILW); continue; }
    for (let k = 0; k < 4; k++) {
      const h = 0.2 + k * 0.26 + lift, p = P(a - 0.22, deck(a) + h, s * (rv - o)), q = P(c + 0.22, deck(c) + h, s * (rv - o));
      log(p, q, 0.052, 0.052, RAILW, CUT);
    }
  }

  // ---- 塔：ベージュの鋼のくつの上に、内へ傾いた丸太 2 本。横木 2 本のあいだに鋼の筋かい
  const H = MYO.towerH, tv = (h: number) => MYO.footV + ((MYO.topV - MYO.footV) * h) / H;
  for (const E of ends) {
    const u = E.u + E.s * 0.3, y = E.y;
    for (const s of [-1, 1]) {
      log(P(u, y + 0.42, s * tv(0.42)), P(u, y + H, s * tv(H)), MYO.postR[0], MYO.postR[1], TOWER, CUT);
      b.tube([P(u, y + 0.02, s * tv(0)), P(u, y + 0.5, s * tv(0.5))], [0.2, 0.262], hi ? 12 : 6, SHOE);
      b.tube([P(u, y + H - 0.22, s * tv(H - 0.22)), P(u, y + H + 0.06, s * tv(H))], [0.225, 0.225], hi ? 12 : 6, SHOE);
      b.box(P(u, y + H + 0.1, s * tv(H)), U(0.2), Y(0.05), W(0.14), SHOE, 0.85);
      if (hi) {
        b.box(P(u, y + H + 0.19, s * tv(H)), U(0.13), Y(0.08), W(0.05), CLAMP, 0.9);
        // 根元の鋼板とピン
        b.box(P(u, y + 0.05, s * tv(0)), U(0.32), Y(0.04), W(0.3), SHOE, 0.8);
        for (const d of [-1, 1]) b.box(P(u + d * 0.2, y + 0.16, s * tv(0)), U(0.02), Y(0.1), W(0.14), SHOE, 0.88);
        // 横木の取り付けのボルト（柱の内外の面に縦 1 列）
        for (const h of MYO.beams) for (let k = 0; k < 6; k++) for (const d of [-1, 1]) { const hh = h - 0.28 + k * 0.11; b.box(P(u + d * 0.215, y + hh, s * tv(hh)), U(0.012), Y(0.028), W(0.028), BOLT); }
      }
    }
    for (const h of MYO.beams) {
      const w = tv(h) - 0.12;
      log(P(u, y + h, -w), P(u, y + h, w), 0.165, 0.165, TOWER, CUT);
      if (hi) for (const s of [-1, 1]) for (const d of [-1, 1]) for (const e of [0.2, 0.34]) b.box(P(u + d * 0.165, y + h + 0.02, s * (w - e)), U(0.012), Y(0.028), W(0.028), BOLT);
    }
    if (hi) for (const s of [-1, 1]) b.bar(P(u, y + MYO.beams[0] + 0.17, -s * (tv(MYO.beams[0]) - 0.22)), P(u, y + MYO.beams[1] - 0.17, s * (tv(MYO.beams[1]) - 0.22)), 0.014, SHOE, 0.9);
  }

  // ---- 主ケーブルと吊り材、控え
  const ut = ends.map((E) => E.u + E.s * 0.3), yt = ends.map((E) => E.y + H + 0.24);
  const cable = (f: number) => { const q = 4 * f * (1 - f), mid = deck(0) + 1.35; return { u: ut[0] + (ut[1] - ut[0]) * f, y: yt[0] + (yt[1] - yt[0]) * f - ((yt[0] + yt[1]) / 2 - mid) * q, v: MYO.topV + 0.12 * q }; };
  for (const s of [-1, 1]) {
    const m = hi ? 52 : 14, pts: V3[] = [];
    for (let i = 0; i <= m; i++) { const q = cable(i / m); pts.push(P(q.u, q.y, s * q.v)); }
    if (hi) b.tube(pts, pts.map(() => 0.036), 6, CABLE); else for (let i = 0; i < m; i++) b.bar(pts[i], pts[i + 1], 0.045, CABLE);
    for (let i = 1; hi && i < n; i++) {
      const u = at(i), q = cable((u - ut[0]) / (ut[1] - ut[0]));
      b.bar(P(u, deck(u) - 0.34, s * (pv + 0.16)), P(u, q.y, s * q.v), 0.011, CABLE, 1.2);
      b.box(P(u, q.y - 0.02, s * q.v), U(0.06), Y(0.07), W(0.05), CLAMP);
    }
    for (const [k, E] of ends.entries()) {
      const ua = E.u + E.s * (k ? 11 : 14), va = s * 3.4, g = gy(ua, va), a = P(ut[k], yt[k], s * MYO.topV), c = P(ua, g + 0.15, va);
      if (hi) b.tube([a, c], [0.036, 0.036], 6, CABLE); else b.bar(a, c, 0.045, CABLE);
      b.box(P(ua + E.s * 0.2, g - 0.2, va), U(0.55), Y(0.45), W(0.45), CONC, 0.95);
    }
    if (hi) {
      // 横揺れ止め：床の下から外へ 4.5 m ほどふくらむケーブルと、横桁の先からの綱
      const wg = (f: number): V3 => { const q = 4 * f * (1 - f); return P(MYO.u0 + 0.4 + (L - 0.8) * f, deck(MYO.u0 + L * f) - 1 - 0.35 * q, s * (hw + 0.5 + 3.9 * q)); };
      const gp = Array.from({ length: 33 }, (_, i) => wg(i / 32));
      b.tube(gp, gp.map(() => 0.02), 4, CABLE);
      for (let i = 2; i < n - 1; i += 2) { const p = wg((at(i) - MYO.u0 - 0.4) / (L - 0.8)); b.bar(P(at(i), deck(at(i)) - 0.42, s * (pv + 0.95)), p, 0.009, CABLE, 0.95); }
    }
  }

  // ---- 橋台：左岸は石段と坂のある盛り土、右岸はコンクリートの箱
  /** 上の辺 a→c（u, v, 高さ）から地面までの石積みの面 */
  const wall = (a: V3, c: V3, seed: number, col: THREE.Color, nu: number, nv: number, rocks: boolean) => {
    const at2 = (f: number): V3 => [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f, a[2] + (c[2] - a[2]) * f], low = (f: number) => { const q = at2(f); return Math.min(gy(q[0], q[1]) - 0.4, q[2] - 0.05); };
    b.quad(P(a[0], low(0), a[1]), P(a[0], a[2], a[1]), P(c[0], c[2], c[1]), P(c[0], low(1), c[1]), col, 0.95);
    if (!hi || !rocks) return;
    const m = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.36));
    for (let i = 0; i < m; i++) for (let j = 0; j < 14; j++) {
      const f = (i + 0.5 + (j & 1 ? 0.25 : -0.25)) / m, q = at2(f), h = q[2] - 0.12 - j * 0.28;
      if (h < low(f) + 0.1) break;
      const p = P(q[0] + nu * 0.02, h, q[1] + nv * 0.02), id = seed + i * 17 + j * 131;
      stone(p[0], p[1], p[2], 0.16 + 0.06 * hash2(id, 3, 107), id, hash2(id, 5, 107) < 0.4 ? STONE_D : STONE, 0.8);
    }
  };
  const LV = MYO.landV, top = (c: THREE.Color) => (winter ? SNOW : c);
  {
    const y = K.y0, e = MYO.u0, a = e - MYO.land, end = a - MYO.ramp, m = hi ? 8 : 2, low = (o: number) => y + (K.foot - y) * Math.min(1, o / MYO.ramp);
    b.quad(P(a, y - 0.01, -LV), P(e, y - 0.01, -LV), P(e, y - 0.01, LV), P(a, y - 0.01, LV), top(PAVE));
    wall([e, LV, y - 0.05], [e, -LV, y - 0.05], 310, CONC, 1, 0, false);
    for (const s of [-1, 1]) wall([a, s * LV, y - 0.01], [e, s * LV, y - 0.01], 330 + s, MORTAR, 0, s, true);
    // 坂（舗装）と、その外側の面
    for (let i = 0; i < m; i++) {
      const o0 = (MYO.ramp * i) / m, o1 = (MYO.ramp * (i + 1)) / m, [p0, q0] = myoRampV(o0), [p1, q1] = myoRampV(o1), y0 = low(o0) + 0.005, y1 = low(o1) + 0.005;
      b.quad(P(a - o1, y1, p1), P(a - o0, y0, p0), P(a - o0, y0, q0), P(a - o1, y1, q1), top(PAVE), 0.95 + 0.07 * hash2(i, 3, 108));
      b.quad(P(a - o1, gy(a - o1, p1) - 0.4, p1), P(a - o1, y1, p1), P(a - o0, y0, p0), P(a - o0, gy(a - o0, p0) - 0.4, p0), EARTH, 0.95);
      // 坂の内側のふち：石段の側へ見える面
      b.quad(P(a - o0, K.foot - 0.4, q0), P(a - o0, y0, q0), P(a - o1, y1, q1), P(a - o1, K.foot - 0.4, q1), CONC, 0.9);
    }
    // 石段：不ぞろいの石の踏み面と蹴上げ
    const dy = (y - K.foot) / K.steps, [v0, v1] = MYO.stepV;
    for (let k = 1; k <= K.steps; k++) {
      const u = a - (k - 1) * MYO.tread, yk = y - dy * k, vb = Math.min(v0, myoRampV((k - 1) * MYO.tread)[1]);
      b.quad(P(u, yk - 0.1, v1), P(u, yk + dy, v1), P(u, yk + dy, vb), P(u, yk - 0.1, vb), STONE_D, 0.9);
      if (k === K.steps) break;
      b.quad(P(u - MYO.tread, yk, vb - 0.3), P(u + 0.02, yk, vb - 0.3), P(u + 0.02, yk, v1), P(u - MYO.tread, yk, v1), top(MORTAR), 0.95);
      if (hi) for (let i = 0; i < 5; i++) { const w = (v1 - v0) / 5, v = v0 + (i + 0.5) * w; b.box(P(u - MYO.tread + 0.17, yk - 0.03, v), U(0.17 + 0.03 * hash2(k, i, 109)), Y(0.045), W(w * (0.46 - 0.05 * hash2(k, i, 110))), top(STONE), 0.9 + 0.2 * hash2(k, i, 111)); }
    }
    // 石段の右の、草の盛り土
    const run = K.steps * MYO.tread;
    b.quad(P(a - run, K.foot + 0.02, v1), P(a, y, v1), P(a, y - 0.05, LV + 0.25), P(a - run, K.foot + 0.02, LV + 0.9), top(EARTH));
    b.quad(P(a, y - 0.05, LV + 0.25), P(a, gy(a, LV + 1.2) - 0.3, LV + 1.2), P(a - run, K.foot - 0.4, LV + 1.6), P(a - run, K.foot + 0.02, LV + 0.9), top(EARTH), 0.9);
    // 両わきの柵：下へ行くほど外へ開く。丸い柱と、斜めの横棒 3 本
    const fl: [number, number, number][] = [[e - 0.2, -LV + 0.1, y], [a, -LV + 0.1, y]], fr: [number, number, number][] = [[e - 0.2, LV - 0.1, y], [a, LV - 0.1, y]];
    for (const o of [MYO.ramp / 2, MYO.ramp]) fl.push([a - o, myoRampV(o)[0] + 0.1, low(o)]);
    for (const f of [0.5, 1]) fr.push([a - run * f, LV + 0.1 + 0.7 * f, y + (K.foot - y) * f]);
    fence(fl); fence(fr);
    if (end > -99 && hi) signs();
  }
  {
    const y = K.y1, e = MYO.u1, f = e + 1.7, bt = Math.min(gy(e, 0), gy(e, LV), gy(e, -LV)) - 0.6;
    b.box(P((e + f) / 2, (y - 0.02 + bt) / 2, 0), U((f - e) / 2), Y((y - 0.02 - bt) / 2), W(LV + 0.25), top(CONC));
    if (hi) for (const h of [0.55, 1.15]) b.box(P(e - 0.005, y - h, 0), U(0.01), Y(0.012), W(LV + 0.24), MORTAR);
    // 橋の正面の道の向こうと、両わきの川の側の柵
    for (const s of [-1, 1]) fence([[e + 0.4, s * (LV + 0.1), y], [e + 0.9, s * (LV + 0.6), y - 0.02], ...[1, 2, 3, 4].map((k): [number, number, number] => { const u = e + 1, v = s * (LV + 0.5 + k * 1.9); return [u, v, gy(u, v)]; })]);
    fence([-2, -1, 0, 1, 2].map((k): [number, number, number] => { const u = e + 11.5, v = k * 1.9; return [u, v, gy(u, v)]; }));
  }

  /** 丸い柱に、3 本の横棒（柱の内側を通る） */
  function fence(p: [number, number, number][]) {
    p.forEach(([u, v, y], i) => {
      if (hi) { b.tube([P(u, y - 0.4, v), P(u, y + 1.1, v)], [0.085, 0.085], 8, POST); b.tube([P(u, y + 1.1, v), P(u, y + 1.13, v), P(u, y + 1.17, v)], [0.11, 0.11, 0.04], 8, CAP); } else b.bar(P(u, y - 0.4, v), P(u, y + 1.1, v), 0.08, POST);
      if (!i) return;
      const q = p[i - 1];
      for (const h of hi ? [0.25, 0.58, 0.92] : [0.4, 0.92]) log(P(q[0], q[2] + h, q[1]), P(u, y + h, v), 0.048, 0.048, RAILW, null);
    });
  }
  /** 左岸の上流側の案内板（文字なし） */
  function signs() {
    const u = -36.5, v = 7.6, y = gy(u, v);
    b.box(P(u, y + 0.75, v), U(0.05), Y(0.75), W(0.34), POST, 0.95, true);
    b.box(P(u - 0.055, y + 1.18, v), U(0.005), Y(0.2), W(0.27), NAME, 1.25);
  }

  // ---- たもとの低木：左岸の坂と石段の外、右岸の川の側（道は空ける）
  if (hi && !winter) {
    const leaf = BUSH.clone().lerp(BUSH_FALL, t.season.id === 'autumn' ? fallAt(t.season, 1500).turn * 0.8 : 0);
    for (let i = 0; i < 90; i++) {
      const left = i < 66, u = left ? -27.4 - 15 * hash2(i, 1, 115) : 27 + 1.2 * hash2(i, 1, 115), a = left ? 4.4 : 9.5, v = (i & 1 ? 1 : -1) * (a + (left ? 9 : 14) * hash2(i, 2, 115) ** 1.4), [x, z] = myoXZ(u, v), s = 0.4 + 0.5 * hash2(i, 3, 115);
      if (trailDistAt(t, x, z) < 1.9 + s || (u < -35 && u > -38 && Math.abs(v - 7.6) < 1.5)) continue;
      const y = surf(x, z);
      for (let k = 0; k < 4; k++) stone(x + (hash2(i, k, 116) - 0.5) * s * 1.7, y + s * (0.25 + 0.6 * hash2(i, k, 117)), z + (hash2(i, k, 118) - 0.5) * s * 1.7, s * (0.45 + 0.4 * hash2(i, k, 119)), i * 5 + k + 4000, leaf, 0.85);
    }
  }

  // ---- 岸：右岸の石の籠の護岸、水ぎわと川原の石
  if (hi && !winter) {
    let id = 0;
    for (let v = -48; v <= 48; v += 0.95) for (let u = -30; u <= 29; u += 0.95) {
      id++;
      const uu = u + 0.8 * (hash2(id, 1, 113) - 0.5), vv = v + 0.8 * (hash2(id, 2, 113) - 0.5), [x, z] = myoXZ(uu, vv), s = myoShore(x, z), r = hash2(id, 3, 113);
      if (!s || s.k < 0.6 || (Math.abs(uu) > 25.4 && Math.abs(vv) < 3.4)) continue;
      const y = surf(x, z);
      if (s.bank > 0.4 && uu > 0) { if (r < 0.9) stone(x, y + 0.02, z, 0.2 + 0.18 * hash2(id, 5, 113), id, r < 0.55 ? STONE : STONE_D, 0.65); }
      else if (s.gravel + s.bank > 0.5) { if (r < 0.26) stone(x, y + 0.02, z, 0.08 + 0.24 * hash2(id, 6, 113) ** 2, id, GRAVEL[id % 3], 0.6); }
      else if (s.d < 0.4 && s.d > -1.4 && r < 0.25) stone(x, y - 0.02, z, 0.12 + 0.24 * hash2(id, 7, 113), id, STONE_D, 0.55);
    }
  }
}
