// 細かい標高（3 m 間隔）の重ね合わせ。15 m 格子の地形との差だけを 48 m 四方の升に分けて持ち、heightBase（terrain.ts）で足す。
// 岩稜（ridge.ts）と、2 つのルートの道ぞい（routeground.ts）で使う
import { inflateSync } from 'fflate';

/** 詰めた標高（scripts/ridge-dem.mjs・route-dem.mts が作る） */
export interface DemPack {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  step: number;
  count: number;
  /** はじめの、点のある所・ない所の並びのバイト数 */
  runs: number;
  b64: string;
}
export interface FineDem {
  /** 点の間隔（m） */
  step: number;
  x0: number;
  z0: number;
  bx: number;
  bz: number;
  /** 升（48 m 四方）→ 差の格子の始まり（なければ -1） */
  index: Int32Array;
  /** 17×17 点ずつの、もとの地形からの差（m） */
  d: Float32Array;
  /** 効き方（0〜1）。同じ並び */
  w: Uint8Array;
  /** 1 m 標高がなく、5 m 標高だけで作った */
  dem5?: boolean;
  /** ハシゴを立てかけるために作った岩の段（測量の値ではない） */
  made?: boolean;
}


const B = 16, M = B + 1;
export const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

const cache = new Map<DemPack, { h: Int16Array; mask: Uint8Array }>();
/** 詰めた標高を開く（0.1 m 単位。scripts/ridge-dem.mjs・route-dem.mts の逆） */
export function decodeDem(D: DemPack) {
  const had = cache.get(D);
  if (had) return had;
  const s = atob(D.b64), z = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) z[i] = s.charCodeAt(i);
  const b = inflateSync(z), N = D.nx * D.nz, h = new Uint16Array(N), mask = new Uint8Array(N);
  let r = 0;
  for (let j = 0; j < D.nz; j++) {
    let i = 0, on = 0;
    while (!(b[r] === 255 && b[r + 1] === 0)) {
      let v = 0, sh = 0, c: number;
      do { c = b[r++]; v |= (c & 127) << sh; sh += 7; } while (c & 128);
      if (on) mask.fill(1, j * D.nx + i, j * D.nx + i + v);
      i += v; on ^= 1;
    }
    r += 2;
  }
  let q = 0, last = 0;
  for (let j = 0; j < D.nz; j++) for (let i = 0; i < D.nx; i++) {
    const k = j * D.nx + i;
    if (!mask[k]) continue;
    const v = b[D.runs + q] | (b[D.runs + D.count + q] << 8);
    q++;
    const A = i > 0 && mask[k - 1], U = j > 0 && mask[k - D.nx], C = i > 0 && j > 0 && mask[k - D.nx - 1];
    const p = A && U && C ? h[k - 1] + h[k - D.nx] - h[k - D.nx - 1] : A ? h[k - 1] : U ? h[k - D.nx] : last;
    last = h[k] = p + ((v >>> 1) ^ -(v & 1));
  }
  const r1 = { h: new Int16Array(h.buffer), mask };
  cache.set(D, r1);
  return r1;
}

function lookup(G: FineDem, a: Float32Array | Uint8Array, x: number, z: number): number {
  const fx = (x - G.x0) / G.step, fz = (z - G.z0) / G.step;
  if (!(fx >= 0 && fz >= 0)) return 0;
  const i = Math.floor(fx), j = Math.floor(fz), bi = i >> 4, bj = j >> 4;
  if (bi >= G.bx || bj >= G.bz) return 0;
  const o = G.index[bj * G.bx + bi];
  if (o < 0) return 0;
  const k = o + (j & 15) * M + (i & 15), u = fx - i, v = fz - j;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + M] * (1 - u) + a[k + M + 1] * u) * v;
}
/** もとの地形に足す高さ（m） */
export const fineDelta = (G: FineDem, x: number, z: number) => lookup(G, G.d, x, z);
/** 細かい地形がどれだけ効いているか（0〜1） */
export const fineWeight = (G: FineDem, x: number, z: number) => lookup(G, G.w, x, z) / 255;

/** 範囲のふちからの距離（m、面取り） */
export function edgeDist(D: DemPack, mask: Uint8Array): Float32Array {
  const W = D.nx, H = D.nz, N = W * H, e = new Float32Array(N), a = D.step, c = a * 1.414;
  for (let k = 0; k < N; k++) e[k] = mask[k] ? 1e3 : 0;
  const rel = (k: number, q: number, c: number) => { if (e[q] + c < e[k]) e[k] = e[q] + c; };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (mask[k]) { rel(k, k - 1, a); rel(k, k - W, a); rel(k, k - W - 1, c); rel(k, k - W + 1, c); } }
  for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; if (mask[k]) { rel(k, k + 1, a); rel(k, k + W, a); rel(k, k + W + 1, c); rel(k, k + W - 1, c); } }
  return e;
}

/** 細かい高さ T と、もとの地形 base との差を升に分けて詰める。ふちの 9 m で差を薄める */
export function packDelta(D: DemPack, T: Float32Array, mask: Uint8Array, e: Float32Array, base: (x: number, z: number) => number): FineDem {
  const W = D.nx, H = D.nz, STEP = D.step, bx = Math.ceil(W / B), bz = Math.ceil(H / B), index = new Int32Array(bx * bz).fill(-1);
  let n = 0;
  for (let j = 0; j < bz; j++) for (let i = 0; i < bx; i++) {
    let any = false;
    for (let b = 0; b <= B && !any; b++) for (let a = 0; a <= B; a++) if (j * B + b < H && i * B + a < W && mask[(j * B + b) * W + i * B + a]) { any = true; break; }
    if (any) { index[j * bx + i] = n; n += M * M; }
  }
  const d = new Float32Array(n), w = new Uint8Array(n);
  for (let j = 0; j < bz; j++) for (let i = 0; i < bx; i++) {
    const o = index[j * bx + i];
    if (o < 0) continue;
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
      const gi = i * B + a, gj = j * B + b;
      if (gi >= W || gj >= H || !mask[gj * W + gi]) continue;
      const k = gj * W + gi;
      d[o + b * M + a] = (T[k] - base(D.x0 + gi * STEP, D.z0 + gj * STEP)) * sm(0, 9, e[k]);
      w[o + b * M + a] = Math.round(255 * sm(2, 28, e[k]));
    }
  }
  return { step: STEP, x0: D.x0, z0: D.z0, bx, bz, index, d, w };
}

/** 15 m 格子を細かい標高に合わせ、範囲の外へは、ふちの差を 120 m かけて薄める（ふちに段や溝を作らない） */
export function matchGrid(D: DemPack, h: Float32Array, nx: number, nz: number, cell: number, raw: Int16Array, mask: Uint8Array) {
  const n = cell / D.step, i0 = Math.max(1, Math.floor(D.x0 / cell) - 9), i1 = Math.min(nx - 2, Math.ceil((D.x0 + D.nx * D.step) / cell) + 9);
  const j0 = Math.max(1, Math.floor(D.z0 / cell) - 9), j1 = Math.min(nz - 2, Math.ceil((D.z0 + D.nz * D.step) / cell) + 9);
  const w = i1 - i0 + 1, res = new Float32Array(w * (j1 - j0 + 1)).fill(NaN);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const a = i * n - D.x0 / D.step, b = j * n - D.z0 / D.step;
    if (a >= 0 && b >= 0 && a < D.nx && b < D.nz && mask[b * D.nx + a]) res[(j - j0) * w + i - i0] = raw[b * D.nx + a] / 10 - h[j * nx + i];
  }
  const sum = new Float32Array(res.length), wt = new Float32Array(res.length), near = new Float32Array(res.length).fill(99);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = (j - j0) * w + i - i0;
    if (Number.isNaN(res[k])) continue;
    // ふちの点だけが外へ広がる
    if (i > i0 && i < i1 && j > j0 && j < j1 && ![k - 1, k + 1, k - w, k + w].some((q) => Number.isNaN(res[q]))) continue;
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) {
      const ii = i + a, jj = j + b, d = Math.hypot(a, b);
      if (d > 8 || ii < i0 || jj < j0 || ii > i1 || jj > j1) continue;
      const q = k + b * w + a;
      if (!Number.isNaN(res[q])) continue;
      const c = 1 / (d * d * d); sum[q] += res[k] * c; wt[q] += c; if (d < near[q]) near[q] = d;
    }
  }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = (j - j0) * w + i - i0;
    if (!Number.isNaN(res[k])) h[j * nx + i] += res[k];
    else if (wt[k]) h[j * nx + i] += (sum[k] / wt[k]) * (1 - sm(1, 8, near[k]));
  }
}
