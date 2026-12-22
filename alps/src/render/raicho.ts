// ライチョウ（ニホンライチョウ Lagopus muta japonica）の形と動き。
//
// 形：尾の付け根からくちばしの先までを、背の線と腹の線（横から見た輪郭）で決めた 1 枚のなめらかな面にする。
//     首は骨のように少しずつ曲げるので、どの姿勢でも背から首まで折れ目ができない。
//     たたんだ翼は貼り付けず、体の面をなだらかに盛り上げ、羽の絵（raichoskin.ts）で白い風切羽の上に肩羽・三列風切・胸の羽をかぶせる。
//     そこへ、重なった尾羽・羽毛のすねと 3 本の指・目・半月形の肉冠を付ける。三角形は 1,500 枚以内。
//     飛ぶときだけ、風切羽を 1 枚ずつ並べた丸い翼（ひじの内と外の 2 つに折れる）を出す。
// 大きさ：全長 35.0〜37.8 cm（平均 36.9 cm）の実寸（個体の大きさは sim/zukan.ts が決める）。データは data/sources/zukan.md の台帳。
//     体の各部の比率（頭・首・足の長さ）は、写真を見て合わせた推定。
// 羽の色：オス夏・メス夏・秋・冬を日付（doy）で混ぜる（生え替わり）。換羽の途中は、羽 1 枚ごとに入れ替わる。
// 足もと：描いている地面（ground.surfaceY）の高さに片足ずつ合わせ、体も斜面に合わせて傾ける。
import * as THREE from 'three';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import { bodySkin, hex, mixc, sm, type Plumage, type RGB, type SkinMap } from './raichoskin.ts';

export type RaichoMode = 'walk' | 'peck' | 'alert' | 'crouch' | 'fly' | 'glide';
export type RaichoSex = 'm' | 'f';

/** 描画に要る動物の情報（sim/state.ts の Animal の一部） */
export interface RaichoSubject {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  mode?: RaichoMode;
  /** 地面からの高さ（飛んでいるとき） */
  air?: number;
  sex?: RaichoSex;
  /** 全長（cm） */
  size?: number;
  /** 連れているヒナの数 */
  brood?: number;
}
/** 描いている地面の高さ */
export type GroundFn = (x: number, z: number) => number;

/** 下の形の全長（m）。くちばしの先から尾の先まで、体を伸ばして測った長さの目安 */
export const RAICHO_REF_LEN = 0.392;

// ---------------------------------------------------------------- 羽の色（季節）

export type { Plumage } from './raichoskin.ts';

/**
 * 日付（1 月 1 日から数えた日）から、羽の混ざり方を決める。
 * 冬羽（白）→ 5 月中旬〜6 月中旬に夏羽 → 9 月に秋羽 → 10〜11 月に冬羽。日本のライチョウの換羽の時期の目安（環境省・バードリサーチ。日付は推定）
 */
export function plumageAt(doy: number): Plumage {
  const d = ((doy - 1) % 365 + 365) % 365 + 1;
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (d - a) / (b - a)));
  // 冬→夏（130〜170）、夏→秋（245〜285）、秋→冬（305〜335）
  const toSummer = ramp(130, 170), toAutumn = ramp(245, 285), toWinter = ramp(305, 335);
  if (d < 245) return { summer: toSummer, autumn: 0, winter: 1 - toSummer };
  if (d < 305) return { summer: 1 - toAutumn, autumn: toAutumn, winter: 0 };
  return { summer: 0, autumn: 1 - toWinter, winter: toWinter };
}

// ---------------------------------------------------------------- 体の輪郭

/** 横から見た輪郭：背の点（dz, dy）・腹の点（vz, vy）・半分の幅 w。地面が y = 0、前が +z（m） */
type St = [dz: number, dy: number, vz: number, vy: number, w: number];
const REST: St[] = [
  [-0.203, 0.0935, -0.187, 0.0790, 0.0175], // 0 上尾筒の先
  [-0.160, 0.1195, -0.149, 0.0660, 0.033],
  [-0.120, 0.1490, -0.107, 0.0500, 0.0495],
  [-0.074, 0.1700, -0.064, 0.0390, 0.0610],
  [-0.027, 0.1810, -0.021, 0.0355, 0.0660], // 4 いちばん太い所
  [0.010, 0.1855, 0.026, 0.0390, 0.0655],
  [0.0340, 0.1880, 0.0665, 0.0530, 0.0590], // 6 胸
  [0.0510, 0.1945, 0.0925, 0.0785, 0.0490],
  [0.0635, 0.2065, 0.1035, 0.1105, 0.0400], // 8 首
  [0.0740, 0.2222, 0.1065, 0.1460, 0.0305],
  [0.0835, 0.2395, 0.1090, 0.1770, 0.0258],
  [0.0945, 0.2530, 0.1160, 0.2030, 0.0236], // 11 うなじ・のど
  [0.1070, 0.2625, 0.1255, 0.2150, 0.0228],
  [0.1215, 0.2655, 0.1350, 0.2195, 0.0214], // 13 目
  [0.1350, 0.2600, 0.1425, 0.2235, 0.0166],
  [0.1448, 0.2480, 0.1465, 0.2320, 0.0074], // 15 くちばしの付け根
  [0.1508, 0.2435, 0.1508, 0.2332, 0.0044],
  [0.1562, 0.2338, 0.1556, 0.2328, 0.0010],
];
const N_ST = REST.length;
/** 体（動かない部分）の最後の断面。ここから先が首 */
const I_BODY = 5;
/** 頭の向きを決める断面 */
const I_HEAD = 13;
/** 首の曲がりの割り当て（断面 6〜11）と、頭の曲がりの割り当て（11〜13） */
const NECK: Record<number, number> = { 6: 0.10, 7: 0.17, 8: 0.21, 9: 0.21, 10: 0.18, 11: 0.13 };
const HEAD: Record<number, number> = { 11: 0.3, 12: 0.4, 13: 0.3 };

const cr = (a: number, b: number, c: number, d: number, f: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);

/** 位置 t の断面：中心（cz, cy）、背の向き（hz, hy：中心から背まで）、半分の幅 w */
interface Ring { cz: number; cy: number; hz: number; hy: number; w: number }
const R0: Ring = { cz: 0, cy: 0, hz: 0, hy: 1, w: 1 };
function ringAt(st: St[], t: number, o: Ring): Ring {
  const i = Math.min(N_ST - 2, Math.max(0, Math.floor(t))), f = t - i;
  const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(N_ST - 1, i + 2)];
  const v = (k: number) => cr(a[k], b[k], c[k], d[k], f);
  const dz = v(0), dy = v(1), vz = v(2), vy = v(3);
  o.cz = (dz + vz) / 2; o.cy = (dy + vy) / 2; o.hz = (dz - vz) / 2; o.hy = (dy - vy) / 2;
  o.w = Math.max(0.0006, v(4));
  return o;
}

/** たたんだ翼の、体からの盛り上がり（m）。phi：背からの角度 */
function wingBulge(t: number, phi: number) {
  return 0.0056 * sm(1.0, 3.0, t) * sm(6.6, 4.8, t) * sm(0.45, 1.3, phi) * sm(2.2, 1.8, phi);
}

const RINGS = 33, RN = 16;
const RING_T: number[] = (() => {
  // 体に 12、首に 11、頭とくちばしに 10
  const a: number[] = [];
  for (let i = 0; i < 12; i++) a.push((i / 11) * 5.4);
  for (let i = 1; i <= 10; i++) a.push(5.4 + (i / 10) * 5.8);
  for (let i = 1; i <= 7; i++) a.push(11.2 + (i / 7) * 3.8);
  a.push(15.5, 16, 16.6, 17);
  return a;
})();

/** 羽の絵の、横の位置の割り当て（頭は細かく描くため、長さを 2 倍ほどに広げる） */
const MAP: SkinMap = (() => {
  const N = 170, U = new Float64Array(N + 1), L = new Float64Array(N + 1);
  const p: Ring = { ...R0 }, q: Ring = { ...R0 };
  ringAt(REST, 0, p);
  for (let i = 1; i <= N; i++) {
    const t = (i / N) * (N_ST - 1);
    ringAt(REST, t, q);
    const d = Math.hypot(q.cz - p.cz, q.cy - p.cy);
    U[i] = U[i - 1] + d * (1 + 1.1 * sm(9, 12, t));
    L[i] = L[i - 1] + d;
    p.cz = q.cz; p.cy = q.cy;
  }
  const S = U[N];
  for (let i = 0; i <= N; i++) U[i] /= S;
  const uOf = (t: number) => { const x = Math.min(1, Math.max(0, t / (N_ST - 1))) * N, i = Math.min(N - 1, Math.floor(x)); return U[i] + (U[i + 1] - U[i]) * (x - i); };
  const seg = (u: number) => { let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (U[m] <= u) a = m; else b = m; } return a; };
  const half = (t: number) => { const r = ringAt(REST, t, { ...R0 }); const h = Math.hypot(r.hz, r.hy); return Math.PI * Math.sqrt((r.w * r.w + h * h) / 2); };
  // 目：頭の横のまん中よりわずかに上
  return {
    uOf, half,
    tOf: (u) => { const i = seg(u); return ((i + (u - U[i]) / Math.max(1e-9, U[i + 1] - U[i])) / N) * (N_ST - 1); },
    du: (u) => { const i = seg(Math.min(0.9999, u)); return (L[i + 1] - L[i]) / Math.max(1e-9, U[i + 1] - U[i]); },
    eye: { t: 13.0, phi: 74 * Math.PI / 180 },
  };
})();

// ---------------------------------------------------------------- 姿勢

interface Pose {
  /** 首を前へ倒す角度（rad）と、頭だけを下げる角度 */
  neck: number; head: number;
  /** 首の伸び（1 が基準。縮めると 1 より小さい） */
  reach: number;
  /** 首の細さ（警戒で細く 0〜1） */
  slim: number;
  /** 体の沈み（0〜1：うずくまる） */
  crouch: number;
  /** 体の前のめり（rad。+ が頭を下げる） */
  lean: number;
  /** 歩きの足の振り（位相）と、その大きさ（0〜1） */
  step: number; stride: number;
  /** 翼を広げる 0〜1、羽ばたきの角度（rad）と、その先の遅れ */
  spread: number; flap: number; flapOut: number;
  /** 地面からの高さ（m） */
  air: number;
  /** 体の横ゆれ（rad）・上下（m） */
  roll: number; bob: number;
  /** 足をたたむ 0〜1 */
  tuck: number;
}
/** ふだんの立ち姿：首を少し縮め、背は低いドーム */
const NEUTRAL: Pose = { neck: 0.30, head: -0.24, reach: 0.82, slim: 0, crouch: 0, lean: -0.02, step: 0, stride: 0, spread: 0, flap: 0, flapOut: 0, air: 0, roll: 0, bob: 0, tuck: 0 };

/** 姿勢から、いまの輪郭を作る。頭の角度（rad）を返す */
function shape(p: Pose, out: St[], chick: boolean): number {
  let ang = 0, pz = 0, py = 0, qz = 0, qy = 0;
  for (let i = 0; i < N_ST; i++) {
    const b = REST[i], o = out[i];
    const cz = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    let hz = (b[0] - b[2]) / 2, hy = (b[1] - b[3]) / 2, w = b[4];
    let nz = cz, ny = cy;
    if (i > I_BODY) {
      ang += p.neck * (NECK[i] ?? 0) + p.head * (HEAD[i] ?? 0);
      const inHead = i > 11;
      const k = i >= 8 && i <= 11 ? p.reach * (chick ? 0.62 : 1) : inHead && chick ? 1.42 : 1;
      const dz = (cz - pz) * k, dy = (cy - py) * k;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      nz = qz + dz * ca + dy * sa; ny = qy + dy * ca - dz * sa;
      const tz = hz * ca + hy * sa;
      hy = hy * ca - hz * sa; hz = tz;
      // 首を伸ばすと細く、縮めると太く
      const sl = i >= 7 && i <= 10 ? (1 - 0.15 * p.slim) * (1 + 0.32 * Math.max(0, 1 - p.reach)) : 1;
      const big = chick ? (inHead ? 1.42 : i >= 9 ? 1.22 : 1) : 1;
      hz *= sl * big; hy *= sl * big; w *= sl * big;
    } else if (chick) {
      // ヒナ：尾がなく、丸い体
      const k = i < 3 ? [0.9, 0.9, 0.95][i] : 1;
      nz = cz * (i < 3 ? 0.74 : 0.9); hy *= k * (i < 2 ? 1.5 : 1); w *= i < 2 ? 1.6 : 1.04;
    }
    // うずくまる：羽がふくらんで横に広がる
    if (i <= 8) { w *= 1 + 0.09 * p.crouch; hy *= 1 - 0.05 * p.crouch; }
    pz = cz; py = cy; qz = nz; qy = ny;
    o[0] = nz + hz; o[1] = ny + hy; o[2] = nz - hz; o[3] = ny - hy; o[4] = w;
  }
  return ang;
}

// ---------------------------------------------------------------- 体の面

function buildBodyGeo(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), nv = RINGS * RN;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  const uv = new Float32Array(nv * 2), idx: number[] = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < RN; j++) {
    const k = (i * RN + j) * 2;
    uv[k] = MAP.uOf(RING_T[i]);
    // 背のまん中が 0、腹のまん中が 1（左右で同じ絵。継ぎ目がない）
    uv[k + 1] = 1 - Math.abs(1 - (2 * j) / RN);
    if (i + 1 < RINGS) { const a = i * RN + j, b = i * RN + ((j + 1) % RN), c = a + RN, d = b + RN; idx.push(a, c, b, b, c, d); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function fillBody(geo: THREE.BufferGeometry, st: St[], wing: number) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, P = pos.array as Float32Array;
  let k = 0;
  for (let i = 0; i < RINGS; i++) {
    const t = RING_T[i];
    ringAt(st, t, R0);
    const h = Math.hypot(R0.hz, R0.hy) || 1e-6;
    // 体は角ばらない程度に少しふっくら（だ円より脇がはる）
    const fat = 0.1 * sm(0.5, 3, t) * sm(8.5, 6, t);
    for (let j = 0; j < RN; j++) {
      const a = (j / RN) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const phi = a > Math.PI ? Math.PI * 2 - a : a;
      const e = 1 + fat * Math.abs(c * s) * 1.3;
      const g = wing > 0 ? wing * wingBulge(t, phi) : 0;
      const up = c * e + (g * c) / h;
      P[k++] = s * (R0.w * e + g);
      P[k++] = R0.cy + R0.hy * up;
      P[k++] = R0.cz + R0.hz * up;
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/** 頭の表面の横幅（x）。静止した形での位置（z, y）から。目と肉冠を面に沿わせる */
function headX(z: number, y: number): number {
  let best = 1e9, x = 0;
  const r: Ring = { ...R0 };
  for (let k = 0; k <= 80; k++) {
    ringAt(REST, 11 + (k / 80) * 4, r);
    const h = Math.hypot(r.hz, r.hy), uz = r.hz / h, uy = r.hy / h;
    const along = Math.abs((z - r.cz) * uy - (y - r.cy) * uz), s = ((z - r.cz) * uz + (y - r.cy) * uy) / h;
    if (along < best) { best = along; x = r.w * Math.sqrt(Math.max(0, 1 - s * s)); }
  }
  return x;
}
const HEAD0 = ringAt(REST, I_HEAD, { ...R0 });
const EYE = (() => { const r = ringAt(REST, MAP.eye.t, { ...R0 }), c = Math.cos(MAP.eye.phi); return { z: r.cz + r.hz * c, y: r.cy + r.hy * c }; })();

// ---------------------------------------------------------------- 羽・足など（頂点の色）

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
class Build {
  pos: number[] = []; col: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, c: RGB) { this.pos.push(x, y, z); this.col.push(toLinear(c[0]), toLinear(c[1]), toLinear(c[2])); return this.pos.length / 3 - 1; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
  /**
   * 羽 1 枚：base から水平の向き a（0 が +x、π/2 が -z）へ。長さ L・幅 W、先は丸い。
   * lift：羽ごとの高さの差（重なり）、droop：先の下がり、n：長さの分け方（qs で位置を決められる）。左右の半分を少し折って、羽の軸が見えるように
   */
  blade(bx: number, by: number, bz: number, a: number, L: number, W: number, lift: number, droop: number, n: number, c: (q: number, r: number) => RGB, qs?: number[]) {
    const dx = Math.cos(a), dz = -Math.sin(a), sx = -dz, sz = dx;
    let prev = -1;
    for (let i = 0; i <= n; i++) {
      const q = qs ? qs[i] : i / n, w = W * 0.5 * (q < 0.7 ? 0.72 + 0.4 * q : Math.sqrt(Math.max(0, 1 - ((q - 0.7) / 0.3) ** 2)) || 0);
      const y = by + lift + droop * q * q;
      const cx = bx + dx * L * q, cz = bz + dz * L * q;
      if (i === n) { const t = this.v(cx, y, cz, c(1, 0)); this.idx.push(prev, prev + 1, t, prev + 1, prev + 2, t); break; }
      const k = this.v(cx - sx * w, y - W * 0.05, cz - sz * w, c(q, -1));
      this.v(cx, y + W * 0.05, cz, c(q, 0));
      this.v(cx + sx * w, y - W * 0.09, cz + sz * w, c(q, 1));
      if (prev >= 0) this.idx.push(prev, prev + 1, k, prev + 1, k + 1, k, prev + 1, prev + 2, k + 1, prev + 2, k + 2, k + 1);
      prev = k;
    }
  }
  /** 筒：断面（中心 x, y, z と半径 rx, ry）を並べる。n 角。dir は断面を立てる向き（'z' か 'y'） */
  tube(sec: [number, number, number, number, number][], n: number, dir: 'z' | 'y' | 'x', c: (i: number, j: number) => RGB) {
    const b = this.pos.length / 3;
    sec.forEach(([x, y, z, ra, rb], i) => {
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2, p = Math.cos(a) * ra, q = Math.sin(a) * rb;
        if (dir === 'z') this.v(x + p, y + q, z, c(i, j)); else if (dir === 'y') this.v(x + p, y, z + q, c(i, j)); else this.v(x, y + q, z + p, c(i, j));
        if (i) { const k = b + i * n + j, l = b + i * n + ((j + 1) % n); this.idx.push(k - n, l - n, k, l - n, l, k); }
      }
    });
  }
}

const DOWN = hex(0xf1eee4), DOWN_D = hex(0xcdc7b6), CLAW = hex(0x2a2622), CHICK_LEG = hex(0xd9bf8c);

/** 羽毛のすね（長さ 1 で作り、伸び縮みさせて腰と足首をつなぐ）。上はももの羽毛でふくらむ */
function shankGeo(c0: RGB, c1: RGB): THREE.BufferGeometry {
  const b = new Build();
  b.tube([[0, 0.12, 0, 0.0215, 0.028], [0, -0.32, 0, 0.0165, 0.0205], [0, -0.7, 0.0, 0.0105, 0.0125], [0, -1.04, 0.0, 0.0072, 0.0078]], 6, 'y', (i, j) => mixc(c0, c1, 0.12 * i + 0.5 * (j % 2)));
  return b.geo();
}
/** 足：前へ 3 本の指が分かれ、後ろに短い指。指の付け根まで羽毛、先に爪。足首が原点、地面が y = -0.011 */
function footGeo(c0: RGB, c1: RGB): THREE.BufferGeometry {
  const b = new Build();
  const toe = (a: number, L: number, r: number) => {
    const s = Math.sin(a), c = Math.cos(a), k = b.pos.length / 3;
    b.tube([[0, -0.0035, -0.002, r * 1.15, r * 1.1], [0, -0.0062, L * 0.5, r, r * 0.8], [0, -0.0078, L * 0.86, r * 0.74, r * 0.55], [0, -0.0096, L * 1.12, r * 0.12, r * 0.12]], 4, 'z', (i) => (i === 3 ? CLAW : mixc(c0, c1, 0.2 + 0.3 * i)));
    for (let i = k; i < b.pos.length / 3; i++) { const x = b.pos[i * 3], z = b.pos[i * 3 + 2]; b.pos[i * 3] = x * c + z * s; b.pos[i * 3 + 2] = z * c - x * s; }
  };
  toe(0, 0.034, 0.0052); toe(0.5, 0.029, 0.0048); toe(-0.5, 0.029, 0.0048);
  return b.geo();
}

/** 尾：黒い尾羽を 10 枚、少しずつ重なる。先はごく細い白。half は開く角度の半分 */
function tailGeo(half: number): THREE.BufferGeometry {
  const b = new Build();
  const N = 10;
  for (let i = 0; i < N; i++) {
    // 外側から先に描き、まん中の羽がいちばん上
    const o = i % 2 ? 1 : -1, k = 4 - Math.floor(i / 2), f = (k + 0.5) / 5;
    const ang = Math.PI / 2 + o * f * half;
    const L = 0.1 - 0.012 * f * f;
    b.blade(o * f * 0.017, 0, 0, ang, L, 0.026, 0.005 - 0.016 * f * f, -0.004, 3, (q, r) => mixc(mixc(hex(0x17120f), hex(0x2c2520), 0.5 + 0.5 * r), hex(0xe6e1d6), q > 0.99 ? 0.9 : q > 0.9 ? 0.12 : 0), [0, 0.55, 0.93, 1]);
  }
  return b.geo();
}

/** 広げた翼の内側（肩からひじの先まで）：次列風切 9 枚と、骨と雨覆いのふくらみ */
const WRIST = 0.098;
const feath = (dark: number) => (q: number, r: number): RGB => {
  let c = mixc(hex(0xf6f4ef), hex(0xc9c5bb), 0.1 + 0.55 * sm(0.2, 1, r) + 0.15 * sm(0.4, 0, q));
  c = mixc(c, hex(0x574e45), (r === 0 ? 0.55 : 0.12) * dark * sm(1, 0.7, q));
  return c;
};
function innerWingGeo(): THREE.BufferGeometry {
  const b = new Build();
  for (let i = 0; i < 9; i++) b.blade(-0.012 + i * 0.0135, -0.002 - i * 0.0004, 0.006, Math.PI / 2 - 0.05 - i * 0.012, 0.092 - 0.0006 * i, 0.021, 0, -0.005, 3, feath(0.15));
  // 大雨覆い・中雨覆い（上の面）
  for (let i = 0; i < 9; i++) b.blade(-0.012 + i * 0.0135, 0.003, 0.018, Math.PI / 2, 0.052, 0.019, 0, -0.004, 2, feath(0));
  for (let i = 0; i < 9; i++) b.blade(-0.006 + i * 0.0135, 0.006, 0.026, Math.PI / 2, 0.034, 0.018, 0, -0.003, 2, feath(0));
  const c = (i: number, j: number) => mixc(hex(0xf6f4ef), hex(0xd6d2c8), 0.2 * (i % 2) + 0.2 * (j % 2));
  b.tube([[-0.02, 0.001, 0.014, 0.021, 0.0085], [0.03, 0.003, 0.02, 0.0185, 0.0075], [0.075, 0.003, 0.028, 0.0145, 0.006], [WRIST + 0.006, 0.002, 0.032, 0.0095, 0.0045]], 6, 'x', c);
  return b.geo();
}
/** 広げた翼の外側（手首から先）：初列風切 10 枚が扇に開き、先は 1 枚ずつ切れ込む。丸みのある短い翼 */
function outerWingGeo(): THREE.BufferGeometry {
  const b = new Build();
  const len = [0.094, 0.1, 0.108, 0.117, 0.126, 0.133, 0.137, 0.136, 0.129, 0.115];
  for (let i = 0; i < 10; i++) {
    const f = i / 9, ang = Math.PI / 2 - 0.12 - f * 1.34;
    b.blade(0.002 + 0.026 * f, -0.002 - 0.0007 * i, 0.008 + 0.018 * f, ang, len[i], 0.0185 - 0.0035 * f, 0, 0.006 * f - 0.004, 4, feath(0.35 + 0.65 * f));
  }
  // 初列雨覆い
  for (let i = 0; i < 7; i++) { const f = i / 6; b.blade(0.002 + 0.024 * f, 0.0035, 0.014 + 0.014 * f, Math.PI / 2 - 0.12 - f * 1.3, 0.052, 0.018, 0, -0.003, 2, feath(0.1)); }
  b.tube([[-0.006, 0.002, 0.032, 0.0095, 0.0045], [0.02, 0.0015, 0.033, 0.0075, 0.0038], [0.05, 0.0, 0.027, 0.002, 0.0015]], 5, 'x', () => hex(0xeceae4));
  return b.geo();
}

/** 肉冠：目の上の半月形。目に沿った下の縁は薄く、上の縁はぎざぎざに立つ。頭の面に沿わせる（右。左は x を反転） */
function combGeo(): THREE.BufferGeometry {
  const b = new Build(), n = 7;
  const red = hex(0xd23a22), deep = hex(0x9c1f14);
  for (let i = 0; i <= n; i++) {
    const a = -1.05 + (i / n) * 2.1, H = 0.0066 * Math.cos((a / 1.05) * 1.45) ** 0.8;
    for (let j = 0; j < 3; j++) {
      const r = 0.0053 + (H * j) / 2 + (j === 2 && i % 2 ? 0.0006 : 0);
      const z = EYE.z + Math.sin(a) * r * 1.18, y = EYE.y + Math.cos(a) * r;
      const x = headX(z, y) + [0.0001, 0.0017, 0.0012][j] * (i === 0 || i === n ? 0.1 : 1);
      b.v(x, y - HEAD0.cy, z - HEAD0.cz, j === 1 ? red : mixc(red, deep, 0.45));
      if (i && j) { const k = i * 3 + j; b.idx.push(k - 4, k - 1, k - 3, k - 3, k - 1, k); }
    }
  }
  return b.geo();
}

// ---------------------------------------------------------------- 材質

const mats = new Map<string, THREE.Material>();
/** 白い羽は光を通すので、暗い側が真っ黒にならないよう、昼の明るさに合わせて少しだけ明るくする */
function soft<T extends THREE.Material>(m: T, key: string, k: number): T {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(3)} * uDay;`);
  };
  return patchMaterial(m, { key: `raicho-${key}` });
}
function mat(key: string, make: () => THREE.Material): THREE.Material {
  let m = mats.get(key);
  if (!m) { m = make(); mats.set(key, m); }
  return m;
}
const vcol = () => mat('vc', () => soft(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'vc', 0.05));
const wingMat = () => mat('wing', () => soft(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'wing', 0.24));
const plain = (key: string, color: number, k = 0) => mat(key, () => soft(new THREE.MeshLambertMaterial({ color }), `c${k}`, k));
const bodyMat = (key: string, tex: THREE.Texture | null) => mat(`body:${key}`, () => soft(new THREE.MeshLambertMaterial(tex ? { map: tex } : { color: 0xb0a898 }), 'body', 0.05));

const geos = new Map<string, THREE.BufferGeometry>();
const geo = (key: string, make: () => THREE.BufferGeometry) => { let g = geos.get(key); if (!g) { g = make(); geos.set(key, g); } return g; };

// ---------------------------------------------------------------- 見える形

export interface RaichoView {
  root: THREE.Group;
  update(a: RaichoSubject, dt: number, time: number, doy: number, ground?: GroundFn | null): void;
  /** 姿勢を直接決める（確かめ用） */
  debugPose(p: Partial<Pose> | null): void;
  tris(): number;
}

interface BirdBuild {
  /** 向き（y の回転）を決める外の入れ物 */
  group: THREE.Group;
  setLook(sex: RaichoSex, m: Plumage): void;
  /** h：鳥の足もとからの、局所の位置（x, z）の地面の高さ（m、形の大きさの単位） */
  pose(p: Pose, h: (x: number, z: number) => number): void;
  tris(): number;
  dispose(): void;
}

const Y = new THREE.Vector3(0, -1, 0), dirV = new THREE.Vector3(), nrm = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

/** 1 羽ぶんの形を作る（大人・ヒナ） */
function buildBird(sex: RaichoSex, chick: boolean): BirdBuild {
  const group = new THREE.Group();
  /** 体（足より上）。腰を中心に傾ける */
  const trunk = new THREE.Group();
  group.add(trunk);
  const st: St[] = REST.map((b) => [...b] as St);
  const body = new THREE.Mesh(buildBodyGeo(), bodyMat('init', null));
  body.frustumCulled = false;
  trunk.add(body);
  // 尾（たたんだ形・開いた形）
  const tail = new THREE.Group();
  const tailA = new THREE.Mesh(geo('tailA', () => tailGeo(0.32)), vcol()), tailB = new THREE.Mesh(geo('tailB', () => tailGeo(0.78)), vcol());
  tail.add(tailA, tailB);
  tail.visible = !chick;
  trunk.add(tail);
  // 足
  const c0 = chick ? CHICK_LEG : DOWN, c1 = chick ? hex(0xb08e58) : DOWN_D, kl = chick ? 'c' : 'a';
  const legs = [-1, 1].map((sx) => {
    const shank = new THREE.Mesh(geo(`shank${kl}`, () => shankGeo(c0, c1)), vcol()), foot = new THREE.Mesh(geo(`foot${kl}`, () => footGeo(c0, c1)), vcol());
    group.add(shank, foot);
    return { sx, shank, foot };
  });
  // 広げた翼
  const wings = chick ? [] : [1, -1].map((sx) => {
    const inner = new THREE.Group(), outer = new THREE.Group(), side = new THREE.Group();
    inner.add(new THREE.Mesh(geo('wingI', innerWingGeo), wingMat()));
    outer.add(new THREE.Mesh(geo('wingO', outerWingGeo), wingMat()));
    outer.position.x = WRIST;
    inner.add(outer);
    side.add(inner);
    side.scale.x = sx;
    side.position.set(sx * 0.045, 0.158, 0.028);
    side.visible = false;
    trunk.add(side);
    return { side, inner, outer };
  });
  // 目・目の光・肉冠（頭について動く）
  const head = new THREE.Group();
  const eg = geo('eye', () => new THREE.SphereGeometry(1, 6, 4)), sg = geo('glint', () => new THREE.OctahedronGeometry(1, 0));
  const combs: THREE.Mesh[] = [];
  const er = chick ? 0.0060 : 0.0042;
  for (const sx of [-1, 1]) {
    const hx = headX(EYE.z, EYE.y) * (chick ? 1.42 : 1), kk = chick ? 1.42 : 1;
    const e = new THREE.Mesh(eg, plain('eye', 0x0a0807));
    e.scale.set(er * 0.5, er, er);
    e.position.set(sx * (hx - 0.0007), (EYE.y - HEAD0.cy) * kk, (EYE.z - HEAD0.cz) * kk);
    const g = new THREE.Mesh(sg, plain('glint', 0xffffff, 0.9));
    g.scale.set(0.0005, 0.00095, 0.00095);
    g.position.set(sx * (hx - 0.0007 + er * 0.44), e.position.y + er * 0.38, e.position.z + er * 0.3);
    head.add(e, g);
    if (!chick) {
      const c = new THREE.Mesh(geo('comb', combGeo), vcol());
      c.scale.x = sx;
      combs.push(c);
      head.add(c);
    }
  }
  trunk.add(head);

  let curKey = '';
  const HIP_Y = 0.083, HIP_Z = 0.004;
  const bird: BirdBuild = {
    group,
    setLook(sx, m) {
      const t = bodySkin(sx, m, chick, MAP);
      if (t.key === curKey) return;
      curKey = t.key;
      body.material = bodyMat(t.key, t.tex);
      // 肉冠：オスは夏に大きく、冬も残る。メスは夏だけ、ごく小さい
      const k = sx === 'm' ? 0.72 + 0.28 * (1 - m.winter) : m.summer > 0.3 ? 0.34 : 0;
      for (const c of combs) {
        c.visible = k > 0;
        // 目の上の縁を動かさずに、高さだけ縮める
        c.scale.set(Math.sign(c.scale.x), k, 0.55 + 0.45 * k);
        c.position.y = (EYE.y - HEAD0.cy + 0.0046) * (1 - k);
        c.position.z = (EYE.z - HEAD0.cz) * (0.45 - 0.45 * k);
      }
    },
    pose(p, h) {
      const ang = shape(p, st, chick);
      const open = p.spread > 0.2;
      fillBody(body.geometry, st, chick ? 0 : 1 - p.spread);
      ringAt(st, I_HEAD, R0);
      head.position.set(0, R0.cy, R0.cz);
      head.rotation.x = ang;
      // 斜面：体の前後と左右の傾き。体は斜面の半分ほど傾き、残りは足の長さで合わせる
      const e = 0.07, air = p.tuck;
      const gp = Math.atan2(h(0, e) - h(0, -e), 2 * e) * (1 - air), gr = Math.atan2(h(e, 0) - h(-e, 0), 2 * e) * (1 - air);
      const pitch = p.lean - gp * 0.6;
      const mid = (h(0.026, 0) + h(-0.026, 0) + h(0, 0.03) + h(0, -0.03)) / 4 * (1 - air);
      const sink = 0.036 * p.crouch, y0 = mid + p.air + p.bob - sink - 0.005 + (chick ? 0.012 : 0);
      trunk.rotation.set(pitch, 0, p.roll + gr * 0.4);
      // 腰の高さを中心に回す
      trunk.position.set(0, y0 + HIP_Y - HIP_Y * Math.cos(pitch), -HIP_Y * Math.sin(pitch));
      tail.position.set(0, st[1][1] - 0.0185, st[1][0] + 0.020);
      tail.rotation.x = -0.30 + 0.24 * p.spread;
      tailA.visible = !open; tailB.visible = open;
      // 足：地面の高さに片足ずつ置く。飛ぶときは腹の下に引きつけ、指を後ろへそろえる
      for (const l of legs) {
        const ph = p.step + (l.sx > 0 ? Math.PI : 0), sw = Math.sin(ph) * p.stride;
        const fx = l.sx * 0.0235, fz = 0.006 + 0.036 * sw - 0.004 * p.crouch;
        const lift = 0.014 * Math.max(0, Math.cos(ph)) * p.stride;
        const hy = y0 + HIP_Y - 0.006, hz = HIP_Z;
        const g = h(fx, fz);
        const ay = (g + 0.011 + lift) * (1 - air) + (y0 + 0.054) * air, az = fz * (1 - air) - 0.075 * air;
        l.foot.position.set(fx, ay, az);
        nrm.set(-(h(fx + 0.02, fz) - h(fx - 0.02, fz)) / 0.04, 1, -(h(fx, fz + 0.025) - h(fx, fz - 0.025)) / 0.05).normalize();
        qa.setFromUnitVectors(UP, nrm);
        qb.setFromAxisAngle(dirV.set(1, 0, 0), air > 0.02 ? 2.75 * air : 0.5 * Math.max(0, Math.cos(ph)) * p.stride);
        l.foot.quaternion.copy(air > 0.5 ? qb : qa.multiply(qb));
        l.shank.position.set(l.sx * 0.0275, hy, hz);
        dirV.set(fx - l.sx * 0.0275, ay - hy, az - hz);
        const len = dirV.length();
        l.shank.quaternion.setFromUnitVectors(Y, dirV.divideScalar(len));
        l.shank.scale.set(chick ? 0.8 : 1, len, chick ? 0.8 : 1);
        l.shank.visible = p.crouch < 0.85;
        l.foot.visible = p.crouch < 0.95;
      }
      for (const w of wings) {
        w.side.visible = open;
        if (!open) continue;
        const k = p.spread;
        w.side.scale.set(Math.sign(w.side.scale.x) * (0.4 + 0.6 * k), 1, 1);
        w.inner.rotation.set(-0.06, 0, p.flap * 0.75 + 0.06);
        w.outer.rotation.set(0, 0, p.flapOut);
      }
    },
    tris() {
      const n = (g: THREE.BufferGeometry) => g.index!.count / 3;
      return Math.round(n(body.geometry) + n(geo('tailA', () => tailGeo(0.32))) + 2 * (n(legs[0].shank.geometry) + n(legs[0].foot.geometry) + n(eg)) + 16 + (chick ? 0 : 2 * n(geo('comb', combGeo))));
    },
    dispose() { body.geometry.dispose(); },
  };
  bird.setLook(sex, { summer: 0, autumn: 0, winter: 1 });
  bird.pose(NEUTRAL, () => 0);
  group.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = false; });
  return bird;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);

interface Chick { sh: THREE.Mesh; g: THREE.Group; ox: number; oz: number; h: number; ph: number; walk: number; view: BirdBuild; P: Pose }
/** ヒナの大きさ：大人の形の 0.36 倍（全長 11〜12 cm。推定） */
const CHICK_K = 0.36;

/** 地面を歩く 1 羽（と、連れているヒナ）の見た目と動き */
/** 足もとのやわらかい影（影の地図では出ない、体のすぐ下の暗がり） */
let shadeTex: THREE.DataTexture | null = null;
function contactShade(): THREE.Mesh {
  if (!shadeTex) {
    const N = 32, d = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { const r = Math.hypot((i % N) - 15.5, Math.floor(i / N) - 15.5) / 15.5; d[i * 4 + 3] = 255 * (1 - sm(0.1, 1, r)); }
    shadeTex = new THREE.DataTexture(d, N, N);
    shadeTex.magFilter = THREE.LinearFilter; shadeTex.needsUpdate = true;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadeTex, color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.layers.set(LAYER_NEAR);
  return m;
}
/** 影を地面に寝かせる（(x, z) は根もとからの位置、w・l は横と前後の長さ） */
const YUP = new THREE.Vector3(0, 1, 0), NV = new THREE.Vector3(), QH = new THREE.Quaternion();
function layShade(m: THREE.Mesh, x: number, z: number, hd: number, w: number, l: number, g: (x: number, z: number) => number) {
  const e = 0.12;
  NV.set(g(x - e, z) - g(x + e, z), 2 * e, g(x, z - e) - g(x, z + e)).normalize();
  m.position.set(x, g(x, z) + 0.003, z);
  m.quaternion.setFromUnitVectors(YUP, NV).multiply(QH.setFromAxisAngle(YUP, hd));
  m.scale.set(w, 1, l);
}

export function createRaicho(sex0: RaichoSex = 'f'): RaichoView {
  const root = new THREE.Group();
  const adult = buildBird(sex0, false);
  const hen = adult.group;
  root.add(hen);
  const shade = contactShade();
  root.add(shade);
  let sex = sex0, size = 1;
  const chicks: Chick[] = [];
  const P: Pose = { ...NEUTRAL };
  let phase = 0, peckT = 0, heading = 0, init = false;
  let dbgPose: Partial<Pose> | null = null;

  const pose = (a: RaichoSubject, dt: number, time: number) => {
    const sp = Math.hypot(a.vx, a.vz);
    const mode: RaichoMode = a.mode ?? (sp > 0.05 ? 'walk' : 'peck');
    const go = sp > 0.04;
    if (go && mode !== 'fly' && mode !== 'glide') phase += dt * (3.5 + sp * 11);
    const walk = go ? { step: phase, stride: Math.min(1, 0.45 + sp * 1.2), roll: 0.035 * Math.sin(phase), bob: 0.0018 * Math.cos(phase * 2) } : { step: P.step };
    let tg: Pose;
    if (mode === 'walk') {
      // 歩くたびに首を前後に振る
      const n = go ? Math.sin(phase * 2) : 0;
      tg = { ...NEUTRAL, neck: 0.34 + 0.13 * n, head: -0.28 - 0.13 * n, reach: 0.88, ...walk };
    } else if (mode === 'peck') {
      peckT += dt;
      const x = peckT * 0.9 + a.id * 0.37, cyc = x % 1;
      // 頭を下げてついばみ、すぐ少し戻す（数回続けて、間に頭を上げる）
      const burst = Math.floor(x) % 4 !== 3;
      const k = (cyc < 0.0 ? 0 : sm(0.0, 0.18, cyc) * (1 - sm(0.32, 0.55, cyc))) * (burst ? 1 : 0), low = burst ? 0.72 + 0.28 * k : 0;
      tg = { ...NEUTRAL, neck: lerp(0.3, 1.6, low), head: lerp(-0.24, -0.02, low), reach: lerp(0.82, 1.03, low), lean: lerp(-0.02, 0.42, low), ...walk };
    } else if (mode === 'alert') {
      // 体を起こし、首をまっすぐ伸ばして、あたりを見る
      tg = { ...NEUTRAL, neck: 0.3, head: 0.0 + 0.05 * Math.sin(time * 1.1 + a.id), reach: 1.08, slim: 0.8, lean: -0.24, step: P.step };
    } else if (mode === 'crouch') {
      tg = { ...NEUTRAL, neck: 0.66, head: -0.62, reach: 0.62, crouch: 1, lean: 0.02, step: P.step };
    } else {
      // fly：羽ばたいて低く飛ぶ。glide：翼を少し下げて滑空
      const gl = mode === 'glide', w = Math.sin(time * 26 + a.id), w2 = Math.sin(time * 26 + a.id - 0.9);
      tg = {
        ...NEUTRAL, neck: 0.98, head: -0.78, reach: 0.95, slim: 0.3, lean: gl ? 0.02 : -0.1, spread: 1, flap: gl ? 0.12 : 0.7 * w + 0.1, flapOut: gl ? -0.24 : 0.42 * w2 - 0.12,
        air: a.air ?? 0.6, tuck: 1, step: P.step, bob: gl ? 0 : -0.006 * w,
      };
    }
    const k = mode === 'fly' || mode === 'glide' ? 12 : mode === 'peck' ? 14 : 6;
    for (const key of Object.keys(tg) as (keyof Pose)[]) {
      if (key === 'step') P.step = tg.step;
      else if ((key === 'flap' || key === 'flapOut') && mode === 'fly') P[key] = tg[key];
      else P[key] = lerp(P[key], tg[key], ease(dt, key === 'air' ? 10 : k));
    }
    if (dbgPose) Object.assign(P, dbgPose);
  };

  const chickSetup = (n: number) => {
    while (chicks.length > n) { const c = chicks.pop()!; root.remove(c.g, c.sh); (c.sh.material as THREE.Material).dispose(); c.sh.geometry.dispose(); c.view.dispose(); }
    while (chicks.length < n) {
      const i = chicks.length, v = buildBird('f', true);
      v.group.scale.setScalar(CHICK_K);
      const sh = contactShade();
      root.add(v.group, sh);
      const ang = 2.2 + i * 1.25;
      chicks.push({ sh, g: v.group, ox: Math.sin(ang) * 0.45, oz: Math.cos(ang) * 0.45, h: ang, ph: i * 1.7, walk: 0, view: v, P: { ...NEUTRAL } });
    }
  };

  return {
    root,
    debugPose(p) { dbgPose = p; },
    tris: () => adult.tris(),
    update(a, dt, time, doy, ground) {
      if (!init) { heading = a.heading; init = true; }
      // 描いている地面の高さに合わせる（a.y は計算上の地面で、斜面では描いた三角形と数十 cm ずれることがある）
      const y = ground ? ground(a.x, a.z) : a.y;
      root.position.set(a.x, y, a.z);
      let d = a.heading - heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      heading += d * Math.min(1, dt * 7);
      hen.rotation.y = heading;
      const s = (a.size ?? 36.9) / (RAICHO_REF_LEN * 100);
      if (s !== size) { size = s; hen.scale.setScalar(s); }
      pose(a, dt, time);
      if (a.sex && a.sex !== sex) sex = a.sex;
      adult.setLook(sex, plumageAt(doy));
      const local = (ox: number, oz: number, hd: number, k: number, y1: number) => {
        const c = Math.cos(hd), sn = Math.sin(hd);
        return ground ? (x: number, z: number) => (ground(a.x + ox + (x * c + z * sn) * k, a.z + oz + (z * c - x * sn) * k) - y1) / k : () => 0;
      };
      adult.pose(P, local(0, 0, heading, s, y));
      const flat = (x: number, z: number) => (ground ? ground(a.x + x, a.z + z) - y : 0);
      layShade(shade, 0, 0, heading, 0.24 * s, 0.36 * s, flat);
      shade.visible = P.air < 0.3;
      // ヒナ
      const n = a.brood ?? 0;
      if (n !== chicks.length) chickSetup(n);
      const mode = a.mode ?? 'walk';
      chicks.forEach((c, i) => {
        c.view.setLook('f', { summer: 1, autumn: 0, winter: 0 });
        // 親のまわりに集まる。親が警戒すると、ヒナはじっとうずくまる
        const hold = mode === 'alert' || mode === 'crouch' || mode === 'fly' || mode === 'glide';
        const tr = 0.42 + 0.17 * i + 0.1 * Math.sin(time * 0.6 + c.ph), ta = c.h + Math.sin(time * 0.35 + c.ph) * 0.6;
        const dx = Math.sin(ta) * tr - c.ox, dz = Math.cos(ta) * tr - c.oz, dd = Math.hypot(dx, dz);
        const mv = hold || dd < 0.05 ? 0 : Math.min(dd, (0.12 + Math.hypot(a.vx, a.vz) * 0.8) * dt);
        if (mv > 0) {
          c.ox += (dx / dd) * mv; c.oz += (dz / dd) * mv; c.walk += dt * 13;
          let dh = Math.atan2(dx, dz) - c.g.rotation.y;
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          c.g.rotation.y += dh * Math.min(1, dt * 6);
        }
        const cy = ground ? ground(a.x + c.ox, a.z + c.oz) - y : 0;
        c.g.position.set(c.ox, cy, c.oz);
        const moving = mv > 0.0004, peck = !hold && !moving ? Math.max(0, Math.sin(time * 1.3 + c.ph)) : 0, e = ease(dt, 8);
        const tg: Pose = { ...NEUTRAL, neck: 0.3 + 1.2 * peck, head: -0.28 + 0.3 * peck, reach: 0.95, lean: 0.25 * peck, crouch: hold ? 0.8 : 0, step: c.walk, stride: moving ? 0.8 : 0, roll: moving ? 0.05 * Math.sin(c.walk) : 0 };
        for (const key of Object.keys(tg) as (keyof Pose)[]) c.P[key] = key === 'step' ? tg.step : lerp(c.P[key], tg[key], e);
        layShade(c.sh, c.ox, c.oz, c.g.rotation.y, 0.09, 0.13, flat);
        c.view.pose(c.P, local(c.ox, c.oz, c.g.rotation.y, CHICK_K, y + cy));
      });
    },
  };
}
