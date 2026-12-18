// 槍ヶ岳の穂先を、調べた寸法で細かく作る（地形・登り専用と下り専用の道・ハシゴ・鎖・足場・ペンキの印）
//
// 調べたこと（登山記録・山小屋の案内・動画・写真・国土地理院の 5 m 標高から）
// ・肩（槍ヶ岳山荘 3080 m）の裏から山頂（3180 m）まで高さ 100 m。岩の取り付き（最初の鎖）は 3130 m ほど（国土地理院の 5 m 標高）
// ・登りは山荘から見て左（西〜北西の面）、下りは右（南の面）の専用ルート
// ・登り：岩の段と最初の鎖 → 1 本目のハシゴ（24 段・約 7 m）→ 狭い岩棚を鎖で横切る → 小さなハシゴ（5 段）
//   → 鉄の足場（6 本）→ 鎖とスラブ（いちばんの難所）→ 右へ横切って山頂の南の面へ回り込む
//   → 山頂直下の 2 段のハシゴ（下の段 17 段・約 5 m → 1〜2 人の狭い踊り場 → 少し横にずれた上の段 31 段・約 9 m）
// ・下り：山頂の南の端から、登りと並んだ 2 段のハシゴ → 南の面を鎖で下る → 19 段のハシゴ → 鎖 → 分岐
// ・ハシゴは幅 45 cm、段は 30 cm ごと、傾きは 75〜80°。上・下・途中を太い金具で岩に留める
// ・鎖は 1.5〜2 m ごとの輪の付いた金具に通し、岩に沿って少したるむ
// ・山頂は南北に細長い岩場（長さ 9.5 m・幅 2.6 m ほど）。ハシゴの出口は南の端の西寄り、
//   祠はその対角の北の端の東寄りで、裏は切れ落ちた岩壁（山頂で撮った動画：出口から南南西に山荘と大喰岳への稜線、
//   北の奥に祠）
// 15 m 格子の地形では岩の段もハシゴの壁も表せないので、穂先のまわり 150 m 四方だけ 0.75 m の格子で持つ。
// 歩く高さ（heightBase）と描く地面（ground.ts）はこの格子を使うので、足もととハシゴの位置がそろう
import type { Noise2 } from './noise.ts';
import { yariDem5, yariDem5Weight, type SpireInfo } from './spire.ts';

/** 区間の設備：歩く・鎖・ハシゴ・鉄の足場 */
export type YFeat = 'walk' | 'chain' | 'ladder' | 'pins';

/**
 * ルートの点（局所の座標）。u：取り付きから山頂を見て右（+）、r：山頂から取り付きの向きの水平距離、
 * y：高さ（NaN は地形のまま）。f は手前の点からこの点までの区間の設備
 */
interface YNode { u: number; r: number; y: number; f: YFeat }

const N = NaN;

/**
 * 山頂の岩場：南北に細長い（南の端は u +、北の端は u −）。中心線（u, r）と半分の幅。
 * 長さ約 9.5 m・幅 2.6 m で、およそ 23 m²
 */
const TOP: [number, number][] = [[3.0, 0.75], [0, 0.1], [-3.9, -0.55]];
const TOP_W = 1.3;
/** 山頂直下のハシゴの下る向き（u, r）：岩場の南の端から南南西（約 208°）へ */
const LD: [number, number] = [0.68, 0.733];
/** 2 本のハシゴの出口のまん中：岩場の南の端の、ふちの 0.4 m ほど外 */
const LO: [number, number] = [TOP[0][0] + LD[0] * (TOP_W + 0.42), TOP[0][1] + LD[1] * (TOP_W + 0.42)];
/** 出口からの位置（a：下る向きへ、b：下から見上げて右へ）のルートの点 */
const at = (a: number, b: number, y: number, f: YFeat): YNode => ({ u: LO[0] + LD[0] * a + LD[1] * b, r: LO[1] + LD[1] * a - LD[0] * b, y, f });

// ルートの点の高さは、国土地理院の 5 m 間隔の標高（DEM5A）の地面に沿わせる（ずれは多くて ±3 m。ハシゴの所だけ、
// 5 m 間隔でならされた崖を戻すため、下の端をデータより低く・上の端を高くする）。
// 局所の座標の山頂は地理院地図の標高点。取り付きから山頂へ、DEM5A では 3113 m（r 67）→ 3130 m（r 53）→ 3140 m（r 45）
// → 3153 m（r 26）→ 3165 m（r 11）→ 3177.6 m（山頂。データではならされて 3180 m に届かない）

/** 登り専用（山荘から見て左：西〜北西の面） */
const UP: YNode[] = [
  { u: 0, r: 67, y: N, f: 'walk' },
  { u: -3, r: 63, y: N, f: 'walk' },
  { u: -7, r: 58, y: N, f: 'walk' },
  // 岩の段と最初の鎖
  { u: -9, r: 53, y: 3129.5, f: 'chain' },
  { u: -6, r: 49, y: 3134.5, f: 'chain' },
  { u: -4.5, r: 47.6, y: 3135, f: 'chain' },
  // 1 本目のハシゴ：24 段・約 7 m（75°）
  { u: -4.5, r: 45.72, y: 3142, f: 'ladder' },
  { u: -5.5, r: 45.0, y: 3142.2, f: 'walk' },
  // 狭い岩棚を鎖で左へ（足もとは飛騨沢側へ切れ落ちる）
  { u: -9, r: 41.5, y: 3142.8, f: 'chain' },
  { u: -10, r: 38, y: 3143.4, f: 'chain' },
  // 折り返して右へ：カニのヨコバイのような横向きの岩棚
  { u: -8, r: 34.5, y: 3145, f: 'chain' },
  { u: -4, r: 32, y: 3148.5, f: 'chain' },
  { u: -2.5, r: 30, y: 3150.3, f: 'chain' },
  // また左へ
  { u: -5, r: 27.5, y: 3152.2, f: 'chain' },
  { u: -7.5, r: 26.2, y: 3152.6, f: 'chain' },
  // 小さなハシゴ：5 段
  { u: -7.7, r: 25.65, y: 3154.1, f: 'ladder' },
  { u: -8.1, r: 25.2, y: 3154.2, f: 'walk' },
  // 鉄の足場（6 本）
  { u: -8.5, r: 22.8, y: 3156.6, f: 'pins' },
  // 鎖とスラブ（いちばんの難所）
  { u: -8, r: 20.2, y: 3159, f: 'chain' },
  // 右へ横切って山頂の南の面へ回り込む岩棚（壁に向いて横へ進む。足もとは切れ落ちる）
  { u: -5.5, r: 17.8, y: 3160.8, f: 'chain' },
  { u: -1.5, r: 15.6, y: 3162.4, f: 'chain' },
  { u: 2.2, r: 13.4, y: 3163.6, f: 'chain' },
  { u: 4.6, r: 10.9, y: 3164.5, f: 'chain' },
  { u: 5.9, r: 8.3, y: 3165.2, f: 'chain' },
  // 山頂の南の面：2 段のハシゴの下の踊り場（下りの踊り場と並ぶ）
  at(3.64, -1.2, 3166, 'chain'),
  // 下の段：17 段・約 5 m（78°）
  at(2.6, -1.2, 3170.9, 'ladder'),
  // 1〜2 人の狭い踊り場。上の段は少し横にずれる
  at(2.06, -0.85, 3171, 'walk'),
  at(1.59, -0.5, 3171, 'walk'),
  // 上の段：31 段・約 9 m（80°）。上の端は山頂の岩場の南の端
  at(0, -0.5, 3180, 'ladder'),
  // 出口の手すり（縦材が曲がった物）の間をまっすぐ抜けてから山頂へ
  at(-1.25, -0.5, 3180, 'walk'),
  { u: 0, r: 0, y: 3180, f: 'walk' },
];

/** 下り専用（山荘から見て右：南の面） */
const DOWN: YNode[] = [
  { u: 0, r: 0, y: 3180, f: 'walk' },
  // 出口の手すりの間へまっすぐ入る
  at(-1.25, 0.6, 3180, 'walk'),
  at(0, 0.6, 3180, 'walk'),
  // 上の段（登りの上の段と並ぶ）
  at(1.59, 0.6, 3171, 'ladder'),
  at(2.06, 0.95, 3171, 'walk'),
  at(2.6, 1.3, 3170.9, 'walk'),
  // 下の段
  at(3.64, 1.3, 3166, 'ladder'),
  // 南の面を鎖で下る（山荘から見て右の、少し低い面）
  { u: 10.2, r: 5.6, y: 3163.5, f: 'chain' },
  { u: 12.4, r: 8.4, y: 3160, f: 'chain' },
  { u: 13.8, r: 12, y: 3156, f: 'chain' },
  { u: 14.4, r: 15.5, y: 3151.6, f: 'chain' },
  { u: 14.2, r: 17.6, y: 3150.8, f: 'chain' },
  // 19 段のハシゴ（約 5.7 m、75°）
  { u: 14.2, r: 19.1, y: 3145.1, f: 'ladder' },
  { u: 14.6, r: 19.6, y: 3145, f: 'walk' },
  { u: 15.5, r: 23, y: 3141, f: 'chain' },
  { u: 15.5, r: 27, y: 3137.6, f: 'chain' },
  { u: 15.5, r: 31, y: 3135.8, f: 'chain' },
  { u: 16, r: 35, y: 3134.5, f: 'chain' },
  { u: 14, r: 39.5, y: 3132.5, f: 'chain' },
  { u: 11.5, r: 44, y: 3130.5, f: 'chain' },
  { u: 7.5, r: 48.5, y: 3128.5, f: 'chain' },
  { u: 5.5, r: 53, y: 3123.5, f: 'chain' },
  { u: 4, r: 58, y: N, f: 'walk' },
  { u: 3, r: 63, y: N, f: 'walk' },
  { u: 0, r: 67, y: N, f: 'walk' },
];

/** 山頂の高さ */
const SUMMIT_Y = 3180;
/** 細かい格子の範囲（1 辺 m）・間隔・端でもとの地形に戻す幅 */
const SIZE = 150, CELL = 0.75, EDGE = 14;

export interface Patch {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  cell: number;
  /** 1 辺の点の数 */
  n: number;
  h: Float32Array;
  /** 端でもとの地形へ戻す幅（m） */
  edge: number;
}

export interface YPt {
  x: number;
  z: number;
  y: number;
  /** 手前の点からこの点までの区間の設備 */
  f: YFeat;
}

export interface YRoute {
  id: 'up' | 'down';
  name: string;
  pts: YPt[];
}

export interface Yari {
  /** 山頂の中心 */
  x: number;
  z: number;
  y: number;
  /** 取り付き（肩）の向き f と、そこから山頂を見て右の向き */
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  routes: YRoute[];
  /** 山頂の岩場の中心線（x, z）と半分の幅 */
  top: [number, number][];
  topW: number;
  /** 山頂直下の 2 本のハシゴの出口のまん中（局所の座標 u, r）と、ハシゴの下る向き（du, dr） */
  exit: { u: number; r: number; du: number; dr: number };
  /** 祠（北の端の東寄り。ハシゴの出口の対角）。yaw は正面の向き（ハシゴの出口の方） */
  shrine: { x: number; z: number; yaw: number };
}

const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 点から線分までの距離と、線分上の位置（0〜1） */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
  const u = l2 > 1e-9 ? Math.min(1, Math.max(0, ((px - ax) * ex + (pz - az) * ez) / l2)) : 0;
  return [Math.hypot(ax + ex * u - px, az + ez * u - pz), u];
}

/** 細かい格子の高さ（範囲の外なら null） */
export function patchHeight(P: Patch, x: number, z: number): number | null {
  const fx = (x - P.x0) / P.cell, fz = (z - P.z0) / P.cell;
  if (!(fx >= 0 && fz >= 0 && fx < P.n - 1 && fz < P.n - 1)) return null;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * P.n + i, h = P.h;
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + P.n] * (1 - u) + h[k + P.n + 1] * u) * v;
}

/** 細かい格子がどれだけ効いているか（範囲の中ほど 1、端で 0） */
export function patchWeight(P: Patch, x: number, z: number): number {
  const d = Math.min(x - P.x0, P.x1 - x, z - P.z0, P.z1 - z);
  return d <= 0 ? 0 : d >= P.edge ? 1 : sm(0, P.edge, d);
}

/** 山頂の岩場のふちからの距離（中は負） */
export function topDist(Y: Yari, x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i + 1 < Y.top.length; i++) d = Math.min(d, segDist(x, z, Y.top[i][0], Y.top[i][1], Y.top[i + 1][0], Y.top[i + 1][1])[0]);
  return d - Y.topW;
}

/**
 * 穂先を作る。base はもとの地形の高さ（15 m 格子の三次補間）、paths は地図の登山道。
 * 細かい格子・ルート・山頂の形と、穂先への地図の道を「分岐まで」に切った登山道の線を返す
 */
export function buildYari(spires: SpireInfo[], base: (x: number, z: number) => number, paths: [number, number][][], noiseA: Noise2, noiseB: Noise2):
  { patch: Patch; yari: Yari; paths: [number, number][][] } | null {
  const sp = spires.find((s) => s.name === '槍ヶ岳');
  if (!sp) return null;
  const sx = sp.x, sz = sp.z;
  // 山頂に着く地図の道（肩から一直線に登る）。山頂から外へ向けて並べる。
  // 地図の道の終わりは、山頂（地理院地図の標高点）から 10 m ほどずれているので、20 m 以内でいちばん近いもの
  let li = -1, line: [number, number][] = [], ld = 20;
  paths.forEach((L, i) => {
    if (L.length < 2) return;
    const a = Math.hypot(L[0][0] - sx, L[0][1] - sz), b = Math.hypot(L[L.length - 1][0] - sx, L[L.length - 1][1] - sz);
    if (a < ld) { ld = a; li = i; line = L.slice(); }
    if (b < ld) { ld = b; li = i; line = L.slice().reverse(); }
  });
  if (li < 0) return null;
  let far = line[line.length - 1];
  for (const q of line) if (Math.hypot(q[0] - sx, q[1] - sz) >= 120) { far = q; break; }
  const fl = Math.hypot(far[0] - sx, far[1] - sz) || 1;
  const fx = (far[0] - sx) / fl, fz = (far[1] - sz) / fl;
  // 取り付きから山頂を見て右
  const rx = fz, rz = -fx;
  const W = (u: number, r: number): [number, number] => [sx + fx * r + rx * u, sz + fz * r + rz * u];
  const local = (x: number, z: number): [number, number] => {
    const dx = x - sx, dz = z - sz;
    return [dx * rx + dz * rz, dx * fx + dz * fz];
  };

  // ---- 分岐（取り付きの手前）までの地図の道
  const split = W(0, 67);
  const trunk: [number, number][] = [];
  for (const q of line) {
    const [, r] = local(q[0], q[1]);
    if (r > 70) trunk.push(q);
  }
  trunk.reverse();
  trunk.push(split);
  const outPaths = paths.filter((_, i) => i !== li);
  if (trunk.length >= 2) outPaths.push(trunk);

  // ---- ルート（世界の座標。高さは決めてある所だけ）
  const mk = (id: 'up' | 'down', name: string, nodes: YNode[]): YRoute => ({
    id, name,
    pts: nodes.map((n) => {
      const [x, z] = W(n.u, n.r);
      return { x, z, y: Number.isNaN(n.y) ? base(x, z) : n.y, f: n.f };
    }),
  });
  const routes = [mk('up', '槍の穂先（登り専用）', UP), mk('down', '槍の穂先（下り専用）', DOWN)];
  const top = TOP.map(([u, r]) => W(u, r));
  const tdist = (x: number, z: number) => {
    let d = Infinity;
    for (let i = 0; i + 1 < top.length; i++) d = Math.min(d, segDist(x, z, top[i][0], top[i][1], top[i + 1][0], top[i + 1][1])[0]);
    return d - TOP_W;
  };

  // ---- 細かい格子
  const cx = sx + fx * 20, cz = sz + fz * 20;
  const x0 = Math.floor((cx - SIZE / 2) / 3) * 3, z0 = Math.floor((cz - SIZE / 2) / 3) * 3;
  const n = Math.round(SIZE / CELL) + 1;
  const P: Patch = { x0, z0, x1: x0 + SIZE, z1: z0 + SIZE, cell: CELL, n, h: new Float32Array(n * n), edge: EDGE };
  const B = new Float32Array(n * n);
  const H = P.h;
  // 1. 地形は国土地理院の 5 m 間隔の標高（DEM5A）をそのまま使う（穂先の太さ・南北に長い頂・北の尾根・小槍のふくらみ）。
  //    5 m 間隔では山頂がならされて 3177.6 m になるので、山頂の岩場（3180 m）とふちの岩壁だけを上に足す（データより低くはしない）。
  //    小槍（西の岩峰）も、ならされたふくらみの上に細い頂を立てる
  const cap = (d: number) => (d <= 0 ? SUMMIT_Y : d < 1.5 ? SUMMIT_Y - 6 * (d / 1.5) ** 0.85 : SUMMIT_Y - 6 - 2.4 * (d - 1.5));
  const subY = (x: number, z: number) => {
    let y = -Infinity;
    for (const s of sp.subs) {
      const d = Math.hypot(x - s.x, z - s.z);
      y = Math.max(y, d < s.r0 ? s.y - 0.8 * (d / s.r0) ** 2 : s.y - 0.8 - s.slope * (d - s.r0));
    }
    return y;
  };
  const ground = (x: number, z: number, b: number) => {
    const y5 = yariDem5(x, z);
    return y5 === null ? b : b + (y5 - b) * yariDem5Weight(x, z);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const b = base(x, z);
    B[k] = b;
    const d0 = tdist(x, z);
    // 岩壁は平らな柱にせず、縦に走る岩のひだ（出っ張り・溝）をつける
    const d = d0 + (0.6 * noiseA(x / 2.1, z / 2.1) + 0.3 * noiseB(x / 0.8 + 7, z / 0.8)) * sm(0.3, 2.2, d0);
    H[k] = Math.max(ground(x, z, b), cap(d), subY(x, z));
  }
  // 2. 岩の段（層の縁）と割れた岩のでこぼこ。層は山荘から見て右上がりに少し傾く
  const tmp = Float32Array.from(H);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, y = tmp[k];
    const x = x0 + i * CELL, z = z0 + j * CELL;
    const [u, r] = local(x, z);
    const m = sm(3098, 3112, y) * (1 - sm(80, 98, Math.hypot(u, r))) * (tdist(x, z) > 0.8 ? 1 : 0);
    if (m <= 0) continue;
    const gx = (tmp[k + 1] - tmp[k - 1]) / (2 * CELL), gz = (tmp[k + n] - tmp[k - n]) / (2 * CELL);
    const sl = Math.hypot(gx, gz);
    const kk = Math.min(1, Math.max(0, (sl - 0.55) / 0.6)) * m;
    if (kk <= 0) continue;
    const q = y + 0.22 * u + 2.0 * noiseA(x / 19, z / 19);
    const hs = 3.6 + 1.4 * (0.5 + 0.5 * noiseB(x / 31, z / 31));
    const fr = q / hs - Math.floor(q / hs);
    const cut = hs * (fr - fr * fr * fr);
    const rough = (Math.abs(noiseA(x / 3.1 + 40, z / 3.1)) - 0.35) * 0.9 + noiseB(x / 1.3, z / 1.3) * 0.18;
    H[k] = y - cut * 0.75 * kk + rough * kk;
  }
  // 3. ルートの岩棚：道の上は道の高さ、道のわきは急な岩（72°）で地形へつなぐ。近い区間ほど強く効かせる
  type Seg = { ax: number; az: number; ay: number; bx: number; bz: number; by: number; w: number; lad: boolean };
  const segs: Seg[] = [];
  for (const R of routes) for (let i = 0; i + 1 < R.pts.length; i++) {
    const a = R.pts[i], b = R.pts[i + 1];
    const w = b.f === 'ladder' ? 0.6 : b.f === 'walk' && Math.min(a.y, b.y) < 3108 ? 1.2 : 0.85;
    segs.push({ ax: a.x, az: a.z, ay: a.y, bx: b.x, bz: b.z, by: b.y, w, lad: b.f === 'ladder' });
  }
  const K = 3, REACH = 14;
  const near: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const T = H[k];
    let sw = 0, sy = 0;
    near.length = 0;
    for (const s of segs) {
      if (x < Math.min(s.ax, s.bx) - REACH || x > Math.max(s.ax, s.bx) + REACH || z < Math.min(s.az, s.bz) - REACH || z > Math.max(s.az, s.bz) + REACH) continue;
      const [d, f] = segDist(x, z, s.ax, s.az, s.bx, s.bz);
      if (d > s.w + REACH) continue;
      // ハシゴの下の岩は、ハシゴより少し奥（岩から 10 cm ほど浮かせて留める）
      const Y = s.ay + (s.by - s.ay) * f - (s.lad ? 0.5 * Math.sin(Math.PI * f) : 0);
      const e = Math.max(0, d - s.w) * K;
      const c = Math.min(Y + e, Math.max(Y - e, T));
      const w = 1 / (d + 0.05) ** 4;
      sw += w; sy += w * c;
    }
    if (sw > 0) H[k] = sy / sw;
  }
  // 4. 山頂の岩場：ほぼ平ら（小さなでこぼこ）。ふちから外は切れ落ちる
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const d = tdist(x, z);
    if (d > 0.6) continue;
    const flat = SUMMIT_Y - 0.04 + 0.1 * noiseB(x / 1.1, z / 1.1);
    const w = 1 - sm(-0.25, 0.6, d);
    H[k] = H[k] + (Math.max(flat, Math.min(H[k], SUMMIT_Y + 0.2)) - H[k]) * w;
  }
  // 5. 範囲の端でもとの地形に戻す
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const w = patchWeight(P, x0 + i * CELL, z0 + j * CELL);
    H[k] = B[k] + (H[k] - B[k]) * w;
  }
  // ルートの高さ：決めていない所（裾のガレ）は、でき上がった地形から
  routes.forEach((R, ri) => R.pts.forEach((q, i) => {
    if (Number.isNaN((ri ? DOWN : UP)[i].y)) q.y = patchHeight(P, q.x, q.z) ?? q.y;
  }));

  // 祠：岩場の北の端の東寄り（ハシゴの出口の対角）。正面は南の端（ハシゴを登ってきた人の方）を向く
  const [ex, ez] = W(-3.9, -1.25), [mx, mz] = W(LO[0] - 0.6, LO[1] - 0.6);
  const yari: Yari = {
    x: sx, z: sz, y: SUMMIT_Y, fx, fz, rx, rz, routes, top, topW: TOP_W,
    exit: { u: LO[0], r: LO[1], du: LD[0], dr: LD[1] },
    shrine: { x: ex, z: ez, yaw: Math.atan2(mx - ex, mz - ez) },
  };
  return { patch: P, yari, paths: outPaths };
}

/** ルートの区間ごとの印：1 本目のハシゴの段の数など（説明・描画用） */
export function ladderRungs(a: YPt, b: YPt): number {
  return Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.3));
}
