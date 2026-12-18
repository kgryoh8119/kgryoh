// 槍ヶ岳の穂先を、調べた寸法で細かく作る（地形・登り専用と下り専用の道・ハシゴ・鎖・足場・ペンキの印）
//
// 調べたこと（登山記録・山小屋の案内・動画・写真・国土地理院の 5 m 標高から）
// ・肩（槍ヶ岳山荘 3080 m）の裏から山頂（3180 m）まで高さ 100 m。岩の取り付きは 3100 m 前後
// ・登りは西側（山荘から見て左）、下りは東側（右）の専用ルート。山頂の直下は登りと下りのハシゴが 2 本ずつ並ぶ
// ・登り：岩の段と最初の鎖 → 1 本目のハシゴ（24 段・約 7 m）→ 狭い岩棚を鎖で横切る → 小さなハシゴ（5 段）
//   → 鉄の足場（6 本）→ 鎖とスラブ（いちばんの難所）→ 山頂直下の 2 段のハシゴ
//   （下の段 17 段・約 5 m → 1〜2 人の狭い踊り場 → 少し横にずれた上の段 31 段・約 9 m）
// ・下り：山頂から登りと並んだ 2 段のハシゴ → 鎖 → 19 段のハシゴ → 鎖 → 分岐
// ・ハシゴは幅 45 cm、段は 30 cm ごと、傾きは 75〜80°。上・下・途中を太い金具で岩に留める
// ・鎖は 1.5〜2 m ごとの輪の付いた金具に通し、岩に沿って少したるむ
// ・山頂は 8 畳（約 13 m²）ほどの「く」の字の岩場。北の端に祠、その裏は切れ落ちた岩壁
// 15 m 格子の地形では岩の段もハシゴの壁も表せないので、穂先のまわり 150 m 四方だけ 0.75 m の格子で持つ。
// 歩く高さ（heightBase）と描く地面（ground.ts）はこの格子を使うので、足もととハシゴの位置がそろう
import type { Noise2 } from './noise.ts';
import type { SpireInfo } from './spire.ts';

/** 区間の設備：歩く・鎖・ハシゴ・鉄の足場 */
export type YFeat = 'walk' | 'chain' | 'ladder' | 'pins';

/**
 * ルートの点（局所の座標）。u：取り付きから山頂を見て右（+）、r：山頂から取り付きの向きの水平距離、
 * y：高さ（NaN は地形のまま）。f は手前の点からこの点までの区間の設備
 */
interface YNode { u: number; r: number; y: number; f: YFeat }

const N = NaN;

/** 登り専用（左・西側） */
const UP: YNode[] = [
  { u: 0, r: 67, y: N, f: 'walk' },
  { u: -3, r: 63, y: N, f: 'walk' },
  { u: -7, r: 58, y: N, f: 'walk' },
  // 岩の段と最初の鎖
  { u: -9, r: 53, y: 3110, f: 'chain' },
  { u: -6, r: 49, y: 3113.5, f: 'chain' },
  { u: -4.5, r: 47.6, y: 3114, f: 'chain' },
  // 1 本目のハシゴ：24 段・約 7 m（75°）
  { u: -4.5, r: 45.72, y: 3121, f: 'ladder' },
  { u: -5.5, r: 45.0, y: 3121.3, f: 'walk' },
  // 狭い岩棚を鎖で左へ（足もとは飛騨沢側へ切れ落ちる）
  { u: -11, r: 41, y: 3125, f: 'chain' },
  { u: -13, r: 37.5, y: 3128.5, f: 'chain' },
  // 折り返して右へ：カニのヨコバイのような横向きの岩棚
  { u: -9, r: 34.5, y: 3131, f: 'chain' },
  { u: -4, r: 32, y: 3133.5, f: 'chain' },
  { u: -2.5, r: 30, y: 3135.5, f: 'chain' },
  // また左へ
  { u: -5, r: 27.5, y: 3138, f: 'chain' },
  { u: -8, r: 26.2, y: 3139.5, f: 'chain' },
  // 小さなハシゴ：5 段
  { u: -8.2, r: 25.65, y: 3141, f: 'ladder' },
  { u: -8.6, r: 25.2, y: 3141.1, f: 'walk' },
  // 鉄の足場（6 本）
  { u: -10, r: 23, y: 3143.5, f: 'pins' },
  // 鎖とスラブ（いちばんの難所）
  { u: -9, r: 20.5, y: 3147, f: 'chain' },
  // 山頂へ斜めに右上へ
  { u: -6, r: 17.5, y: 3150.5, f: 'chain' },
  { u: -4, r: 14, y: 3154.5, f: 'chain' },
  { u: -2.5, r: 10.5, y: 3159, f: 'chain' },
  { u: -1.5, r: 7.5, y: 3163.5, f: 'chain' },
  // 山頂直下の踊り場（2 段のハシゴの下。下りの踊り場と並ぶ）
  { u: -1.2, r: 5.0, y: 3166, f: 'chain' },
  // 下の段：17 段・約 5 m（78°）
  { u: -1.2, r: 3.96, y: 3170.9, f: 'ladder' },
  // 1〜2 人の狭い踊り場。上の段は少し横にずれる
  { u: -0.85, r: 3.42, y: 3171, f: 'walk' },
  { u: -0.5, r: 2.95, y: 3171, f: 'walk' },
  // 上の段：31 段・約 9 m（80°）。上の端は山頂の岩場のふち
  { u: -0.5, r: 1.36, y: 3180, f: 'ladder' },
  { u: -0.35, r: 0.55, y: 3180, f: 'walk' },
  { u: 0, r: 0, y: 3180, f: 'walk' },
];

/** 下り専用（右・東側） */
const DOWN: YNode[] = [
  { u: 0, r: 0, y: 3180, f: 'walk' },
  { u: 0.45, r: 0.55, y: 3180, f: 'walk' },
  { u: 0.6, r: 1.36, y: 3180, f: 'walk' },
  // 上の段（登りの上の段と並ぶ）
  { u: 0.6, r: 2.95, y: 3171, f: 'ladder' },
  { u: 0.95, r: 3.42, y: 3171, f: 'walk' },
  { u: 1.3, r: 3.96, y: 3170.9, f: 'walk' },
  // 下の段
  { u: 1.3, r: 5.0, y: 3166, f: 'ladder' },
  { u: 3, r: 7.5, y: 3163, f: 'chain' },
  { u: 6, r: 10.5, y: 3159, f: 'chain' },
  { u: 9, r: 14, y: 3154.5, f: 'chain' },
  { u: 11.5, r: 17.5, y: 3150.5, f: 'chain' },
  { u: 9.5, r: 20, y: 3148, f: 'chain' },
  { u: 7.2, r: 21.6, y: 3146.3, f: 'chain' },
  // 19 段のハシゴ（約 5.7 m、75°）
  { u: 7.2, r: 23.13, y: 3140.6, f: 'ladder' },
  { u: 7.6, r: 23.6, y: 3140.5, f: 'walk' },
  { u: 10, r: 26.5, y: 3137.5, f: 'chain' },
  { u: 13, r: 30, y: 3134, f: 'chain' },
  { u: 14, r: 34, y: 3130, f: 'chain' },
  { u: 12, r: 38.5, y: 3125.5, f: 'chain' },
  { u: 9, r: 43, y: 3120.5, f: 'chain' },
  { u: 6.5, r: 48, y: 3115, f: 'chain' },
  { u: 5, r: 53, y: 3110.5, f: 'chain' },
  { u: 4, r: 58, y: N, f: 'walk' },
  { u: 3, r: 63, y: N, f: 'walk' },
  { u: 0, r: 67, y: N, f: 'walk' },
];

/** 山頂の岩場：「く」の字の中心線（u, r）と半分の幅。長さ約 7.5 m・幅 2.6 m で、およそ 18 m²（11 畳。記録では 8〜12 畳） */
const TOP: [number, number][] = [[2.5, 0.15], [0, -0.35], [-2.4, 0.3]];
const TOP_W = 1.3;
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
  /** 祠（北の端）。yaw は正面の向き（登ってきた人の方） */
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
  // 山頂に着く地図の道（肩から一直線に登る）。山頂から外へ向けて並べる
  let li = -1, line: [number, number][] = [];
  paths.forEach((L, i) => {
    if (li >= 0 || L.length < 2) return;
    if (Math.hypot(L[0][0] - sx, L[0][1] - sz) < 3) { li = i; line = L.slice(); }
    else if (Math.hypot(L[L.length - 1][0] - sx, L[L.length - 1][1] - sz) < 3) { li = i; line = L.slice().reverse(); }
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
  // 1. 山頂の塔：岩場のふちから、ハシゴの側は 14 m をほぼ垂直に、その下は 48° の岩の斜面。裏（北・東）はもっと切れ落ちる。
  //    もとの地形（15 m 格子を彫り直した 58° の円錐）より高くはしないので、40 m ほど外でもとの形に戻る。
  //    小槍（西の岩峰）は削らずに残す
  const face = (d: number) => (d <= 0 ? SUMMIT_Y : d < 3.4 ? SUMMIT_Y - 14 * (d / 3.4) ** 0.9 : SUMMIT_Y - 14 - 1.1 * (d - 3.4));
  const back = (d: number) => (d <= 0 ? SUMMIT_Y : d < 2.5 ? SUMMIT_Y - 17 * (d / 2.5) ** 0.8 : SUMMIT_Y - 17 - 1.1 * (d - 2.5));
  const subY = (x: number, z: number) => {
    let y = -Infinity;
    for (const s of sp.subs) {
      const d = Math.hypot(x - s.x, z - s.z);
      y = Math.max(y, d < 2.5 ? s.y - 0.8 * (d / 2.5) ** 2 : s.y - 0.8 - 2.1 * (d - 2.5));
    }
    return y;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * CELL, z = z0 + j * CELL, k = j * n + i;
    const b = base(x, z);
    B[k] = b;
    const [u, r] = local(x, z);
    const d0 = tdist(x, z);
    // 岩壁は平らな柱にせず、縦に走る岩のひだ（出っ張り・溝）をつける
    const d = d0 + (0.6 * noiseA(x / 2.1, z / 2.1) + 0.3 * noiseB(x / 0.8 + 7, z / 0.8)) * sm(0.3, 2.2, d0);
    const ca = r / Math.max(1e-3, Math.hypot(u, r));
    const wf = sm(-0.3, 0.35, ca);
    const ty = back(d) + (face(d) - back(d)) * wf;
    // 穂先の裾（50〜65 m 外）から先は、もとの地形（山荘の裏の肩）のまま。斜面をそのまま延ばすと肩をえぐってしまう
    H[k] = Math.max(Math.min(b, Math.max(ty, subY(x, z))), b - 80 * (1 - sm(46, 66, d)));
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

  // 祠：岩場の北の端。正面は岩場の中ほど（登ってきた人の方）を向く
  const [ex, ez] = W(-2.55, 0.4), [mx, mz] = W(0.2, -0.1);
  const yari: Yari = {
    x: sx, z: sz, y: SUMMIT_Y, fx, fz, rx, rz, routes, top, topW: TOP_W,
    shrine: { x: ex, z: ez, yaw: Math.atan2(mx - ex, mz - ez) },
  };
  return { patch: P, yari, paths: outPaths };
}

/** ルートの区間ごとの印：1 本目のハシゴの段の数など（説明・描画用） */
export function ladderRungs(a: YPt, b: YPt): number {
  return Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.3));
}
