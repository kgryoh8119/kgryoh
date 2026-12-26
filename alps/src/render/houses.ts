// ふもとの民家：瓦やトタンの屋根、平屋、下屋（1 階だけの低い屋根）のある母屋、総 2 階の家、波板の納屋。
// 位置・大きさ・向きは地理院の外形のまま。形と色は、座標から決まる乱数で選ぶ（実在の 1 軒ずつの写しではない。表札など、持ち主の分かる物は付けない）。
// 屋根の種類の並びは国土地理院の空中写真から。割合・軒の高さ・窓と玄関の並びは、農家と住宅に多い形からの推定
import * as THREE from 'three';
import type { HutBox } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import type { Buf, V3 } from './landmarks.ts';
import { SK } from './skins.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const KAWARA = [C(98, 101, 106), C(80, 84, 90), C(112, 114, 116), C(118, 80, 68), C(76, 84, 98), C(96, 76, 64), C(88, 92, 96), C(104, 104, 102)];
const TIN = [C(122, 68, 60), C(86, 110, 98), C(158, 162, 164), C(90, 106, 124), C(112, 84, 70), C(172, 174, 172), C(130, 86, 76)];
const MORTAR = [C(208, 196, 172), C(210, 208, 200), C(226, 224, 216), C(184, 168, 144), C(190, 190, 184), C(214, 204, 188), C(196, 186, 168)];
const SIDING = [C(216, 210, 196), C(196, 184, 166), C(228, 226, 220), C(170, 160, 148), C(150, 132, 114), C(204, 206, 206)];
const BOARD = [C(116, 90, 68), C(92, 74, 60), C(130, 108, 84), C(78, 66, 58)];
const WAVE = [C(96, 130, 160), C(150, 156, 158), C(122, 138, 128), C(142, 124, 106), C(168, 170, 166), C(86, 118, 150)];
const GLASS = C(70, 80, 90), CONC = C(168, 166, 158), BASE = C(134, 130, 120), WOOD = C(112, 88, 66), WOOD_D = C(74, 58, 46), METAL = C(188, 190, 190), DARK = C(34, 34, 34), WHITE = C(226, 226, 220), SNOW = C(232, 236, 244);

/** 棟 1 つの範囲：a は正面に向かって横、d は奥行き（正面が大きい） */
interface Rect { a0: number; a1: number; d0: number; d1: number }
type Form = 'two' | 'flat' | 'new' | 'barn';

/** 家の正面：4 つの面のうち、いちばん南を向く面（同じくらいなら長い面） */
export function houseFront(hb: HutBox) {
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  let best = { nx: 0, nz: 1, half: hb.hw, deep: hb.hd }, bs = -9;
  for (const [nx, nz, half, deep] of [[cs, -sn, hb.hd, hb.hw], [-cs, sn, hb.hd, hb.hw], [sn, cs, hb.hw, hb.hd], [-sn, -cs, hb.hw, hb.hd]]) {
    const s = nz + (half > deep ? 0.3 : 0);
    if (s > bs) { bs = s; best = { nx, nz, half, deep }; }
  }
  return best;
}

/** 家の形：割合は 2 階建ての母屋 5・平屋 3・総 2 階 2。小さい物は納屋を混ぜ、大きい物は 2〜3 棟に分ける */
export function houseForm(hb: HutBox): { form: Form; split: number } {
  const seed = Math.round(hb.x * 10) ^ Math.round(hb.z * 10), r = (k: number) => hash2(seed, 17, k), area = hb.hw * hb.hd * 4;
  if (hb.label === 'shed') return { form: 'barn', split: 0 };
  if (area < 48) return { form: r(1) < 0.55 ? 'barn' : 'flat', split: 0 };
  const form: Form = r(1) < 0.5 ? 'two' : r(1) < 0.8 ? 'flat' : 'new';
  return { form: area > 150 && form === 'new' ? 'two' : form, split: area > 270 ? 2 : area > 150 ? 1 : 0 };
}

export function buildHouse(b: Buf, hb: HutBox, lod: 0 | 1, snow: boolean, ground: (x: number, z: number) => number) {
  const fr = houseFront(hb), { nx, nz, half: A, deep: D } = fr, ex = nz, ez = -nx;
  const P = (a: number, y: number, d: number): V3 => [hb.x + ex * a + nx * d, y, hb.z + ez * a + nz * d];
  const seed = Math.round(hb.x * 10) ^ Math.round(hb.z * 10), r = (k: number) => hash2(seed, 17, k), pick = <T,>(l: T[], k: number) => l[Math.floor(r(k) * l.length)];
  const { form, split } = houseForm(hb);
  // 床：坂では山側に少し切りこみ、谷側は石積みの土台でかさ上げする
  const F = Math.max(hb.y + 0.36, hb.yTop + 0.36 - Math.min(0.7, (hb.yTop - hb.y) * 0.5)), y0 = hb.y - 0.8;
  let id = 0;

  const wall = (p: V3, q: V3, h: number, ty: number, col: THREE.Color, len: number, t0 = 0, w = 0, k = 1) => {
    const c: V3 = [q[0], q[1] + h, q[2]], d: V3 = [p[0], p[1] + h, p[2]];
    if (lod) b.sq(p, d, c, q, col, ty, 0, t0, len, t0 + h, w, k); else b.quad(p, d, c, q, col, k);
  };
  const walls = (R: Rect, y: number, h: number, ty: number, col: THREE.Color, o = 0, t0 = 0, w = 0, k = 1) => {
    const { a0, a1, d0, d1 } = { a0: R.a0 - o, a1: R.a1 + o, d0: R.d0 - o, d1: R.d1 + o }, q = [P(a0, y, d1), P(a1, y, d1), P(a1, y, d0), P(a0, y, d0)], L = [a1 - a0, d1 - d0];
    for (let i = 0; i < 4; i++) wall(q[i], q[(i + 1) % 4], h, ty, col, L[i & 1], t0, w, k);
  };
  /** 屋根の面 1 枚：表は模様、裏は軒裏の板。e は軒の向き（横）、u は軒から棟への向き */
  const slope = (V: V3[], e: V3, ty: number, col: THREE.Color, w: number) => {
    const o = V[0], st = V.map((p): [number, number] => {
      const s = (p[0] - o[0]) * e[0] + (p[2] - o[2]) * e[2], dx = p[0] - o[0] - s * e[0], dz = p[2] - o[2] - s * e[2];
      return [s, Math.hypot(dx, dz, p[1] - o[1])];
    });
    if (!lod) { b.sp(V, st, snow ? SNOW : col, 0); return; }
    b.sp(V, st, snow ? SNOW : col, snow ? 0 : ty, w);
    b.sp(V.map((p): V3 => [p[0], p[1] - 0.13, p[2]]), st, WOOD, SK.board, 0, 0.62);
  };
  const edge = (p: V3, q: V3, h: number, col: THREE.Color, k = 1) => b.quad([p[0], p[1] - h, p[2]], [p[0], p[1] + 0.02, p[2]], [q[0], q[1] + 0.02, q[2]], [q[0], q[1] - h, q[2]], col, k);
  const gutter = (p: V3, q: V3) => { if (lod) b.bar([p[0], p[1] - 0.1, p[2]], [q[0], q[1] - 0.1, q[2]], 0.045, trimC, 0.9); };

  // 色と材料
  const barn = form === 'barn', tinRoof = barn || r(4) < 0.28, roofC = tinRoof ? pick(TIN, 5) : pick(KAWARA, 5), roofT = tinRoof ? (barn ? SK.wave : SK.seam) : SK.kawara, roofW = barn ? 0.25 + 0.4 * r(6) : 0;
  const siding = form === 'new' || (form === 'flat' && r(7) < 0.25), upT = siding ? SK.siding : SK.mortar, upC = siding ? pick(SIDING, 8) : pick(MORTAR, 8);
  const loBoard = !siding && r(9) < 0.5, loC = loBoard ? pick(BOARD, 10) : siding && r(9) < 0.5 ? pick(SIDING, 10) : upC, trimC = r(11) < 0.5 ? WOOD_D : C(120, 118, 114);
  const ov = 0.6 + 0.3 * r(12);

  /** 屋根：gable 切妻、hip 寄棟、iri 入母屋。棟は長い辺に沿う */
  const roof = (R: Rect, eave: number, pitch: number, kind: 'gable' | 'hip' | 'iri', ty = roofT, col = roofC, w = roofW, o = ov, gt: number = upT, gc = upC) => {
    const la = R.a1 - R.a0 >= R.d1 - R.d0, ca = (R.a0 + R.a1) / 2, cd = (R.d0 + R.d1) / 2, L = (la ? R.a1 - R.a0 : R.d1 - R.d0) / 2, W = (la ? R.d1 - R.d0 : R.a1 - R.a0) / 2;
    const Q = (l: number, y: number, v: number): V3 => (la ? P(ca + l, y, cd + v) : P(ca + v, y, cd + l)), eL: V3 = la ? [ex, 0, ez] : [nx, 0, nz], eW: V3 = la ? [nx, 0, nz] : [ex, 0, ez];
    const top = eave + pitch * W, e = eave - pitch * o, w1 = W + o, og = kind === 'gable' ? Math.min(o, 0.55) : o, l1 = L + og, up = 0.1;
    const cut = kind === 'iri' ? w1 * 0.46 : w1, lr = kind === 'gable' ? l1 : Math.max(0.15, l1 - cut), yc = e + pitch * cut + up, wc = w1 - cut, lg = kind === 'iri' ? lr + 0.35 : lr;
    for (const s of [-1, 1]) {
      if (kind === 'gable') slope([Q(-l1, e + up, s * w1), Q(l1, e + up, s * w1), Q(l1, top + up, 0), Q(-l1, top + up, 0)], eL, ty, col, w);
      else {
        slope(kind === 'hip' ? [Q(-l1, e + up, s * w1), Q(l1, e + up, s * w1), Q(lr, top + up, 0), Q(-lr, top + up, 0)] : [Q(-l1, e + up, s * w1), Q(l1, e + up, s * w1), Q(lr, yc, s * wc), Q(-lr, yc, s * wc)], eL, ty, col, w);
        if (kind === 'iri') slope([Q(-lg, yc, s * wc), Q(lg, yc, s * wc), Q(lg, top + up, 0), Q(-lg, top + up, 0)], eL, ty, col, w);
        slope(kind === 'hip' ? [Q(s * l1, e + up, -w1), Q(s * l1, e + up, w1), Q(s * lr, top + up, 0)] : [Q(s * l1, e + up, -w1), Q(s * l1, e + up, w1), Q(s * lr, yc, wc), Q(s * lr, yc, -wc)], eW, ty, col, w);
        if (kind === 'iri') b.tri(Q(s * lr, yc - 0.05, -wc), Q(s * lr, yc - 0.05, wc), Q(s * lr, top, 0), upC, 0.92);
        if (lod) edge(Q(s * l1, e + up, -w1), Q(s * l1, e + up, w1), 0.16, trimC);
      }
      if (lod) { edge(Q(-l1, e + up, s * w1), Q(l1, e + up, s * w1), 0.16, trimC); gutter(Q(-l1, e + up, s * (w1 + 0.05)), Q(l1, e + up, s * (w1 + 0.05))); }
      if (kind !== 'hip') {
        if (kind === 'gable') { const g: V3[] = [Q(s * L, eave, -W), Q(s * L, eave, W), Q(s * L, top, 0)]; if (lod) b.sp(g, [[0, 2.6], [2 * W, 2.6], [W, 2.6 + top - eave]], gc, gt, 0.3, 0.97); else b.tri(g[0], g[1], g[2], gc, 0.97); }
        // 破風：屋根のふちに沿う板
        if (lod) for (const v of [-1, 1]) { const le = kind === 'gable' ? l1 : lg, lo = kind === 'gable' ? Q(s * le, e + up, v * w1) : Q(s * le, yc, v * wc); edge(lo, Q(s * le, top + up, 0), 0.22, trimC, 1.05); }
      }
    }
    if (!lod) return;
    // 棟：瓦は太い線と端の飾り、金属は細い板
    const tk = ty === SK.kawara ? 0.14 : 0.06, rc = snow ? SNOW : col, le = kind === 'iri' ? lg : lr;
    b.bar(Q(-le, top + up + tk * 0.7, 0), Q(le, top + up + tk * 0.7, 0), tk, rc, 0.86);
    if (ty === SK.kawara) for (const s of [-1, 1]) b.bar(Q(s * le, top + up - 0.05, 0), Q(s * le, top + up + 0.34, 0), 0.11, rc, 0.78);
    if (kind !== 'gable') for (const s of [-1, 1]) for (const v of [-1, 1]) b.bar(Q(s * l1, e + up + 0.05, v * w1), kind === 'hip' ? Q(s * lr, top + up + 0.05, 0) : Q(s * lr, yc + 0.05, v * wc), tk * 0.75, rc, 0.88);
  };
  /** 下屋：2 階の壁（I）から 1 階の壁（O）へ下る屋根。辺ごとに出があるときだけ */
  const skirt = (I: Rect, O: Rect, yIn: number, pitch: number) => {
    const z = (v: number) => (v > 0.25 ? v + ov : 0), g = [z(O.d1 - I.d1), z(O.a1 - I.a1), z(I.d0 - O.d0), z(I.a0 - O.a0)], q: Rect = { a0: I.a0 - g[3], a1: I.a1 + g[1], d0: I.d0 - g[2], d1: I.d1 + g[0] }, ve = 0.35;
    const m = Math.max(...g), yo = yIn - pitch * m, E = (k: number) => (g[k] ? 0 : ve);
    const S: [V3, V3, V3, V3, V3][] = [
      [P(q.a0 - E(3), yo, q.d1), P(q.a1 + E(1), yo, q.d1), P(I.a1 + E(1), yIn, I.d1), P(I.a0 - E(3), yIn, I.d1), [ex, 0, ez]],
      [P(q.a1, yo, q.d1 + E(0)), P(q.a1, yo, q.d0 - E(2)), P(I.a1, yIn, I.d0 - E(2)), P(I.a1, yIn, I.d1 + E(0)), [-nx, 0, -nz]],
      [P(q.a1 + E(1), yo, q.d0), P(q.a0 - E(3), yo, q.d0), P(I.a0 - E(3), yIn, I.d0), P(I.a1 + E(1), yIn, I.d0), [-ex, 0, -ez]],
      [P(q.a0, yo, q.d0 - E(2)), P(q.a0, yo, q.d1 + E(0)), P(I.a0, yIn, I.d1 + E(0)), P(I.a0, yIn, I.d0 - E(2)), [nx, 0, nz]],
    ];
    S.forEach(([p, s, t2, u, e], k) => {
      if (!g[k]) return;
      slope([p, s, t2, u], e, roofT, roofC, 0);
      if (lod) { edge(p, s, 0.15, trimC); gutter(p, s); b.bar(u, t2, 0.07, snow ? SNOW : roofC, 0.85); for (const [x, y] of [[p, u], [s, t2]]) edge(x, y, 0.16, trimC, 1.05); }
    });
  };

  /** 面の上の四角：k は面（0 正面・1 右・2 裏・3 左）、c は面のまん中からの横の位置 */
  const face = (R: Rect, k: number) => {
    const ca = (R.a0 + R.a1) / 2, cd = (R.d0 + R.d1) / 2, hl = (k & 1 ? R.d1 - R.d0 : R.a1 - R.a0) / 2;
    const at = (c: number, y: number, o: number): V3 => (k === 0 ? P(ca + c, y, R.d1 + o) : k === 1 ? P(R.a1 + o, y, cd - c) : k === 2 ? P(ca - c, y, R.d0 - o) : P(R.a0 - o, y, cd + c));
    return { hl, at };
  };
  type Face = ReturnType<typeof face>;
  const box = (f: Face, c: number, y: number, w: number, h: number, dep: number, col: THREE.Color, k = 1) => {
    const o = f.at(c, y + h / 2, dep / 2), a = f.at(c + w / 2, y + h / 2, dep / 2), n = f.at(c, y + h / 2, dep);
    b.box(o, [a[0] - o[0], 0, a[2] - o[2]], [0, h / 2, 0], [n[0] - o[0], 0, n[2] - o[2]], col, k, true);
  };
  const win = (f: Face, c: number, y: number, w: number, h: number, panes = 2) => {
    const q = hash2(seed, ++id, 23), lit = hash2(seed, id, 24) < 0.5 ? 0.8 : 0;
    if (!lod) { b.quad(f.at(c - w / 2, y, 0.05), f.at(c - w / 2, y + h, 0.05), f.at(c + w / 2, y + h, 0.05), f.at(c + w / 2, y, 0.05), GLASS, 1, q < 0.42 ? 0 : lit); return; }
    b.sq(f.at(c - w / 2, y, 0.05), f.at(c - w / 2, y + h, 0.05), f.at(c + w / 2, y + h, 0.05), f.at(c + w / 2, y, 0.05), GLASS, SK.window, panes * 100 + 10, 0, panes * 101 + 10, 1, q, 1, lit);
    box(f, c, y - 0.06, w + 0.14, 0.06, 0.11, METAL, 0.8);
    box(f, c, y + h, w + 0.14, 0.05, 0.13, trimC, 0.9);
  };

  /** 正面の 1 階：玄関と掃き出し窓（わきに雨戸の戸袋） */
  const frontG = (R: Rect, y: number, porch: boolean) => {
    const f = face(R, 0), n = Math.max(1, Math.floor((2 * f.hl - 0.5) / 3.3)), st = (2 * f.hl) / n, di = r(20) < 0.5 ? 0 : n - 1;
    for (let i = 0; i < n; i++) {
      const c = -f.hl + (i + 0.5) * st;
      if (i === di) {
        const col = r(21) < 0.5 ? WOOD : C(66, 60, 56), w = 1.7;
        if (!lod) { b.quad(f.at(c - 0.8, y, 0.05), f.at(c - 0.8, y + 2.1, 0.05), f.at(c + 0.8, y + 2.1, 0.05), f.at(c + 0.8, y, 0.05), col, 0.8); continue; }
        b.sq(f.at(c - w / 2, y + 0.04, 0.05), f.at(c - w / 2, y + 2.15, 0.05), f.at(c + w / 2, y + 2.15, 0.05), f.at(c + w / 2, y + 0.04, 0.05), col, SK.door, 0, 0, 2, 1, r(22), 1, 0.45);
        for (const s of [-1, 1]) box(f, c + s * (w / 2 + 0.06), y, 0.12, 2.25, 0.12, col, 0.8);
        box(f, c, y + 2.15, w + 0.24, 0.1, 0.14, col, 0.8);
        box(f, c, y0, 1.9, Math.max(0.1, y - 0.16 - y0), 0.95, CONC, 0.95); // 踏み石
        if (porch) { // ひさし
          const al = f.at(1, 0, 0), a0 = f.at(0, 0, 0), ax: V3 = [al[0] - a0[0], 0, al[2] - a0[2]];
          const V = [f.at(c - 1.5, y + 2.42, 1.15), f.at(c + 1.5, y + 2.42, 1.15), f.at(c + 1.5, y + 2.8, 0), f.at(c - 1.5, y + 2.8, 0)];
          slope(V, ax, tinRoof ? SK.seam : roofT, roofC, 0); edge(V[0], V[1], 0.14, trimC); edge(V[0], V[3], 0.14, trimC); edge(V[1], V[2], 0.14, trimC);
          for (const s of [-1.35, 1.35]) b.bar(f.at(c + s, y + 0.02 - 0.3, 1), f.at(c + s, y + 2.36, 1), 0.055, trimC);
        }
        continue;
      }
      const w = Math.min(st - 1.15, 1.75 + 0.85 * hash2(seed, i, 25)), big = hash2(seed, i, 26) < 0.75;
      if (w < 0.8) { win(f, c, y + 0.9, 0.8, 1.05); continue; }
      win(f, c - 0.35, y + (big ? 0.12 : 0.85), w, big ? 1.95 : 1.2, w > 2.3 ? 4 : 2);
      if (lod && big) { const p = c - 0.35 + w / 2 + 0.1; if (p + 0.75 < f.hl) { box(f, p + 0.36, y + 0.06, 0.72, 2.05, 0.14, trimC, 1.1); b.sq(f.at(p, y + 0.08, 0.145), f.at(p, y + 2.1, 0.145), f.at(p + 0.72, y + 2.1, 0.145), f.at(p + 0.72, y + 0.08, 0.145), METAL, SK.shutter, 0, 0, 0.72, 2, 0, 0.82); } }
    }
  };
  /** 正面の 2 階：腰窓と、家によってベランダ */
  const frontU = (R: Rect, y: number, veranda: boolean) => {
    const f = face(R, 0), n = Math.max(1, Math.round((2 * f.hl) / 3.6)), st = (2 * f.hl) / n;
    for (let i = 0; i < n; i++) {
      const c = -f.hl + (i + 0.5) * st, w = Math.min(st - 0.7, 1.7), v = veranda && i < Math.max(1, n - 1);
      if (w < 0.6) continue;
      win(f, c, y + (v ? 0.12 : 0.85), w, v ? 1.85 : 1.1);
    }
    if (!lod || !veranda) return;
    const m = Math.max(1, n - 1) * st, c = -f.hl + m / 2, w = m - 0.3, k = 1.05;
    box(f, c, y - 0.14, w, 0.12, k, METAL, 0.85);
    for (const h of [0.35, 1.02]) { b.bar(f.at(c - w / 2, y + h, k), f.at(c + w / 2, y + h, k), 0.028, METAL); for (const s of [-1, 1]) b.bar(f.at(c + (s * w) / 2, y + h, 0), f.at(c + (s * w) / 2, y + h, k), 0.028, METAL); }
    const nb = Math.max(4, Math.round(w / 0.22)); for (let i = 0; i <= nb; i++) { const q = c - w / 2 + (w * i) / nb; b.bar(f.at(q, y - 0.05, k), f.at(q, y + 1.02, k), i % 6 ? 0.012 : 0.026, METAL, 0.95); }
  };
  /** わきと裏：小さな窓だけ */
  const small = (R: Rect, y: number, up: boolean) => {
    if (!lod) return;
    for (const k of [1, 2, 3]) {
      const f = face(R, k), n = k === 2 ? Math.max(1, Math.round((2 * f.hl) / 4.2)) : f.hl > 3.4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const q = hash2(seed + k * 7, i + (up ? 9 : 0), 27), c = -f.hl + ((i + 0.3 + 0.4 * q) * 2 * f.hl) / n;
        if (q > (k === 2 ? 0.86 : 0.8)) continue;
        const wide = k !== 2 && q < 0.35; win(f, Math.max(-f.hl + 0.9, Math.min(f.hl - 0.9, c)), y + (wide ? 0.95 : 1.25), wide ? 1.5 : 0.62 + 0.25 * q, wide ? 1.05 : q < 0.5 ? 0.6 : 0.85, wide ? 2 : 1);
      }
    }
  };
  /** 室外機・給湯器・プロパンのボンベ */
  const kit = (R: Rect, y: number) => {
    if (!lod) return;
    const s = face(R, r(30) < 0.5 ? 1 : 3), bk = face(R, 2), gy = (f: Face, c: number, o: number) => { const p = f.at(c, 0, o); return ground(p[0], p[2]); };
    if (r(31) < 0.6) { const c = s.hl - 0.9, g = Math.max(gy(s, c, 0.4), y0); box(s, c, g + 0.05, 0.8, 0.62, 0.42, WHITE, 0.95); for (let i = 0; i < 10; i++) { const u = (i / 10) * 6.283, v = ((i + 1) / 10) * 6.283, o = 0.43; b.tri(s.at(c - 0.12, g + 0.36, o), s.at(c - 0.12 + 0.24 * Math.cos(u), g + 0.36 + 0.24 * Math.sin(u), o), s.at(c - 0.12 + 0.24 * Math.cos(v), g + 0.36 + 0.24 * Math.sin(v), o), DARK, 3.5); } }
    if (r(32) < 0.5) box(bk, -bk.hl + 1.3, y + 0.95, 0.5, 0.85, 0.28, METAL, 0.95);
    if (r(33) < 0.55) for (const q of [0, 0.42]) { const c = bk.hl - 1 - q, g = gy(bk, c, 0.25), p = bk.at(c, g - 0.05, 0.24); b.tube([p, [p[0], g + 1.02, p[2]], [p[0], g + 1.13, p[2]], [p[0], g + 1.18, p[2]], [p[0], g + 1.19, p[2]], [p[0], g + 1.32, p[2]]], [0.17, 0.17, 0.12, 0.07, 0.05, 0.05], 10, C(158, 160, 160)); }
  };
  const aerial = (x: number, y: number, z: number) => {
    if (!lod || r(34) > 0.45) return;
    const p = P(x, y, z); b.bar(p, [p[0], y + 2.2, p[2]], 0.02, METAL); b.bar([p[0] - 0.7, y + 2.1, p[2]], [p[0] + 0.7, y + 2.1, p[2]], 0.014, METAL);
    for (let i = 0; i < 6; i++) { const u = -0.65 + i * 0.26, w = 0.42 - i * 0.035; b.bar([p[0] + u, y + 2.1, p[2] - w], [p[0] + u, y + 2.1, p[2] + w], 0.009, METAL); }
  };

  const wallC = pick(WAVE, 14), rustW = 0.2 + 0.35 * r(15);
  /** 納屋：波板か板の壁、大きな引き戸か、前の開いた物置 */
  const barnAt = (R: Rect, seedK: number) => {
    const q = (k: number) => hash2(seed, 40 + seedK, k), low = (R.a1 - R.a0) * (R.d1 - R.d0) < 24, h = low ? 2.1 + 0.3 * q(1) : 2.6 + 0.7 * q(1), board = q(2) < 0.35, open = !low && q(3) < 0.3, y = F - 0.22;
    const wc = seedK ? pick(WAVE, 16 + seedK) : wallC, wt = board ? SK.board : SK.wave, col = board ? pick(BOARD, 15 + seedK) : wc;
    if (open) {
      const f = face(R, 0), n = Math.max(1, Math.round((2 * f.hl) / 3.4));
      for (const k of [1, 2, 3]) { const g = face(R, k); wall(g.at(-g.hl, y0, 0), g.at(g.hl, y0, 0), y + h - y0, wt, col, 2 * g.hl, 0, rustW); }
      for (let i = 0; i <= n; i++) b.bar(f.at(-f.hl + (2 * f.hl * i) / n, y0, -0.08), f.at(-f.hl + (2 * f.hl * i) / n, y + h, -0.08), 0.07, WOOD);
      b.bar(f.at(-f.hl, y + h - 0.12, -0.08), f.at(f.hl, y + h - 0.12, -0.08), 0.09, WOOD);
      b.quad(P(R.a0, y - 0.05, R.d0), P(R.a0, y - 0.05, R.d1), P(R.a1, y - 0.05, R.d1), P(R.a1, y - 0.05, R.d0), C(122, 106, 86), 0.8);
      if (lod) for (let i = 0; i < 4; i++) { const c = -f.hl + (0.15 + 0.7 * q(10 + i)) * 2 * f.hl; box({ hl: f.hl, at: (a, yy, o) => f.at(a, yy, o - (R.d1 - R.d0) + 0.4) }, c, y, 0.7 + 0.7 * q(14 + i), 0.5 + 0.8 * q(18 + i), 0.7, [WOOD, C(70, 96, 140), C(186, 182, 170), C(96, 110, 74)][i], 0.8); }
    } else {
      walls(R, y0, y + h - y0, wt, col, 0, -0.8, rustW);
      const f = face(R, 0), w = Math.min(2 * f.hl - 0.5, low ? 1.5 : 3), c = low ? 0 : (q(5) - 0.5) * Math.max(0, 2 * f.hl - w - 0.6);
      if (lod) { b.sq(f.at(c - w / 2, y, 0.06), f.at(c - w / 2, y + h - 0.35, 0.06), f.at(c + w / 2, y + h - 0.35, 0.06), f.at(c + w / 2, y, 0.06), board ? WOOD : METAL, SK.wave, 0, 0, w, h - 0.35, 0.35, board ? 0.8 : 0.74); b.bar(f.at(c - w / 2 - 0.4, y + h - 0.3, 0.09), f.at(c + w / 2 + 0.4, y + h - 0.3, 0.09), 0.05, DARK, 2.4); b.bar(f.at(c, y, 0.07), f.at(c, y + h - 0.35, 0.07), 0.02, DARK, 1.6); const g = face(R, 1); if (g.hl > 1.6) win(g, 0, y + 1.1, 1.1, 0.7); }
    }
    roof(R, y + h, 0.26 + 0.14 * q(6), 'gable', seedK && q(7) < 0.4 ? SK.kawara : SK.wave, seedK ? (q(7) < 0.4 ? roofC : pick(TIN, 18 + seedK)) : roofC, 0.2 + 0.4 * q(8), 0.45, wt, col);
  };

  /** 母屋 */
  const home = (R: Rect, f2: Form) => {
    const Wd = R.d1 - R.d0, La = R.a1 - R.a0, g1 = 2.85;
    walls(R, y0, F - 0.02 - y0, SK.stone, BASE, 0.05, 0, 0, 0.92); // 谷側に出る土台
    walls(R, F - 0.36, 0.36, SK.conc, CONC, 0.03, 0, 0, 0.95);
    const hipK: 'gable' | 'hip' | 'iri' = r(3) < 0.45 ? 'gable' : r(3) < 0.72 && !tinRoof ? 'iri' : 'hip';
    if (f2 === 'flat') {
      walls(R, F, 1, loBoard ? SK.board : upT, loC); walls(R, F + 1, 2, upT, upC, 0, 1);
      roof(R, F + 3, tinRoof ? 0.34 : 0.45, hipK); frontG(R, F, true); small(R, F, false); kit(R, F); aerial((R.a0 + R.a1) / 2 + 1, F + 3 + 0.4 * Math.min(Wd, La) / 2, (R.d0 + R.d1) / 2);
      return;
    }
    const lean = f2 === 'two' && Wd > 5.4;
    if (!lean) {
      walls(R, F, 2.8, loBoard ? SK.board : upT, loC); walls(R, F + 2.8, 2.8, upT, upC, 0, 2.8);
      if (lod) walls(R, F + 2.74, 0.12, 0, trimC, 0.03);
      roof(R, F + 5.6, tinRoof ? 0.3 : 0.42, hipK === 'iri' ? 'gable' : hipK); frontG(R, F, true); frontU(R, F + 2.85, r(35) < 0.7); small(R, F, false); small(R, F + 2.85, true); kit(R, F); aerial((R.a0 + R.a1) / 2 - 1, F + 5.6 + 0.4 * Math.min(Wd, La) / 2, (R.d0 + R.d1) / 2);
      return;
    }
    // 2 階は 1 階より小さく、正面（と、長い家では片側）に下屋が出る
    const gf = Math.min(1.9, Wd * 0.24), gb = r(36) < 0.35 && Wd > 8 ? 1.2 : 0, gs = La > 9 ? Math.min(3.2, La * 0.27) : 0, side = r(37) < 0.5, U: Rect = { a0: R.a0 + (gs && side ? gs : 0), a1: R.a1 - (gs && !side ? gs : 0), d0: R.d0 + gb, d1: R.d1 - gf };
    const m = Math.max(gf, gb, gs) + ov, pt = 0.3, yIn = F + g1 + pt * Math.max(gf, gb, gs);
    walls(R, F, 1, loBoard ? SK.board : upT, loC); walls(R, F + 1, g1 - 1 - 0.1, upT, upC, 0, 1);
    walls(U, F + 2.6, 3, upT, upC, 0, 2.6);
    skirt(U, R, yIn, (pt * Math.max(gf, gb, gs) + 0.3) / m);
    roof(U, F + 5.6, tinRoof ? 0.32 : 0.45, hipK); frontG(R, F, false); frontU(U, Math.max(F + 2.9, yIn - 0.35), false); small(R, F, false); small(U, F + 2.85, true); kit(R, F);
    aerial((U.a0 + U.a1) / 2 + 1, F + 5.6 + 0.4 * (U.d1 - U.d0) / 2, (U.d0 + U.d1) / 2);
  };

  const all: Rect = { a0: -A, a1: A, d0: -D, d1: D };
  if (barn) { barnAt(all, 0); return; }
  if (!split) { home(all, form); return; }
  // 大きな外形：母屋と納屋・はなれ。長い向きに分け、納屋は少し引っこめる
  const long = A >= D, H = long ? A : D, cut = [-H, -H + 2 * H * (split === 2 ? 0.52 : 0.62), ...(split === 2 ? [-H + 2 * H * 0.78] : []), H], flip = r(38) < 0.5;
  for (let i = 0; i + 1 < cut.length; i++) {
    const [p, q] = flip ? [-cut[i + 1], -cut[i]] : [cut[i], cut[i + 1]], in1 = i ? 0.5 + 0.9 * hash2(seed, i, 39) : 0;
    // 奥行きの向きに分けるとき、母屋はいつも日の当たる正面の側に置く
    const R: Rect = long ? { a0: p + 0.15, a1: q - 0.15, d0: -D + in1 * 0.6, d1: D - in1 } : { a0: -A + in1, a1: A - in1 * 0.4, d0: -cut[i + 1] + 0.15, d1: -cut[i] - 0.15 };
    if (i === 0) home(R, form); else barnAt(R, i);
  }
}
