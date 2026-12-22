// 岩稜の細かい地形（大キレット〜北穂〜涸沢岳〜奥穂〜ジャンダルム〜西穂独標、吊尾根・前穂）。
// 標高は国土地理院の DEM1A（航空レーザ測量）を 3 m 間隔にしたもの（ridgedem.ts）。15 m 格子の地形との差だけを持ち、heightBase（terrain.ts）で足す。
// 地図の登山道は実物の稜線から 10 m ほどずれる所があるので、道を歩ける所（稜線・岩棚）へ寄せ、道の幅だけ足場をならす（寄せ方・足場は推定）
import { inflateSync } from 'fflate';
import { RIDGE_DEM as D } from './ridgedem.ts';

type Line = [number, number][];
export interface Ridge {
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
}

const STEP = D.step, B = 16, M = B + 1;
const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

let cache: { h: Int16Array; mask: Uint8Array } | null = null;
/** 詰めた標高を開く（0.1 m 単位。scripts/ridge-dem.mjs の逆） */
function decode() {
  if (cache) return cache;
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
  return (cache = { h: new Int16Array(h.buffer), mask });
}

function lookup(G: Ridge, a: Float32Array | Uint8Array, x: number, z: number): number {
  const fx = (x - G.x0) / STEP, fz = (z - G.z0) / STEP;
  if (!(fx >= 0 && fz >= 0)) return 0;
  const i = Math.floor(fx), j = Math.floor(fz), bi = i >> 4, bj = j >> 4;
  if (bi >= G.bx || bj >= G.bz) return 0;
  const o = G.index[bj * G.bx + bi];
  if (o < 0) return 0;
  const k = o + (j & 15) * M + (i & 15), u = fx - i, v = fz - j;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + M] * (1 - u) + a[k + M + 1] * u) * v;
}
/** もとの地形に足す高さ（m） */
export const ridgeDelta = (G: Ridge, x: number, z: number) => lookup(G, G.d, x, z);
/** 細かい地形がどれだけ効いているか（0〜1） */
export const ridgeWeight = (G: Ridge, x: number, z: number) => lookup(G, G.w, x, z) / 255;

/** 公表の山頂の標高（国土地理院「日本の主な山岳標高」・地形図の標高点）。3 m 間隔では頂の岩がならされるので、いちばん高い点をこの高さにする */
export const SUMMITS: Record<string, number> = {
  北穂高岳: 3106, 涸沢岳: 3110, 奥穂高岳: 3190, ジャンダルム: 3163, 前穂高岳: 3090, 西穂高岳: 2909, 西穂独標: 2701, 間ノ岳: 2907, 天狗ノ頭: 2909,
};

/** 地図の山の点がずれているもの（細かい標高の頂の座標）。独標は OSM の座標（36.27254, 137.62639）のそばの 2,702 m の峰 */
const TOP_AT: Record<string, [number, number]> = { 西穂独標: [5715, 16734] };
/** 縦走路が頂を通る山。地図の線は 20 m ほど横を通っているので、頂へ寄せる（ジャンダルム・奥穂の頂は、実物も縦走路から少し外れる） */
const THROUGH = ['北穂高岳', '西穂高岳', '間ノ岳', '西穂独標', '天狗ノ頭'];

/**
 * 岩稜の地形を作る。h（15 m 格子）は岩稜の所を細かい標高に合わせて書き換える。base は h を三次補間した高さ。
 * 寄せた登山道と、頂に合わせた山の点も返す
 */
export function buildRidge<P extends { name: string; kind: string; x: number; z: number }>(h: Float32Array, nx: number, nz: number, cell: number,
  base: (x: number, z: number) => number, paths: Line[], places: P[]): { ridge: Ridge; paths: Line[]; places: P[]; cliffs: number[] } {
  const { h: raw, mask } = decode(), W = D.nx, H = D.nz, N = W * H;
  // 範囲のふちからの距離（面取り）→ 効き方
  const e = new Float32Array(N);
  for (let k = 0; k < N; k++) e[k] = mask[k] ? 1e3 : 0;
  const rel = (k: number, q: number, c: number) => { if (e[q] + c < e[k]) e[k] = e[q] + c; };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (mask[k]) { rel(k, k - 1, 3); rel(k, k - W, 3); rel(k, k - W - 1, 4.24); rel(k, k - W + 1, 4.24); } }
  for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; if (mask[k]) { rel(k, k + 1, 3); rel(k, k + W, 3); rel(k, k + W + 1, 4.24); rel(k, k + W - 1, 4.24); } }
  matchGrid(h, nx, nz, cell, raw, mask);
  const T = new Float32Array(N);
  for (let k = 0; k < N; k++) if (mask[k]) {
    const b = base(D.x0 + (k % W) * STEP, D.z0 + Math.floor(k / W) * STEP);
    T[k] = b + (raw[k] / 10 - b) * sm(2, 14, e[k]);
  }
  const crowns: [number, number][] = [];
  const crown = (k: number, y: number) => {
    const add = y - T[k];
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) T[k + b * W + a] = Math.min(y, T[k + b * W + a] + add * Math.max(0, 1 - Math.hypot(a, b) / 2.6));
  };
  // 山頂：いちばん高い点を公表の標高に。山の点もそこへ移す
  const outPlaces = places.map((p) => {
    const y = p.kind === 'peak' ? SUMMITS[p.name] : undefined;
    if (y === undefined) return p;
    let best = -1;
    const [px, pz] = TOP_AT[p.name] ?? [p.x, p.z];
    const ci = Math.round((px - D.x0) / STEP), cj = Math.round((pz - D.z0) / STEP);
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) {
      const k = (cj + b) * W + ci + a;
      // 頂は、まわり 6 m の中でいちばん高い点のうち、地図の点に近く、公表の標高に近いもの
      if (Math.hypot(a, b) > 8 || !mask[k] || Math.abs(T[k] - y) > 5) continue;
      let top = true;
      for (let q = -2; q <= 2 && top; q++) for (let r = -2; r <= 2; r++) if (T[k + q * W + r] > T[k]) { top = false; break; }
      if (top && (best < 0 || T[k] > T[best])) best = k;
    }
    if (best < 0) return p;
    crown(best, y);
    crowns.push([best, y]);
    return { ...p, x: D.x0 + (best % W) * STEP, z: D.z0 + Math.floor(best / W) * STEP };
  });
  const tops = outPlaces.filter((p) => p.kind === 'peak' && SUMMITS[p.name]);
  const outPaths = snapPaths(pullToTops(paths, outPlaces.filter((p) => p.kind === 'peak' && THROUGH.includes(p.name))), T, e, tops);
  bench(outPaths, T, e);
  for (const [k, y] of crowns) crown(k, y); // 道をならして低くなった頂を戻す
  // 15 m 格子の点（細かい格子の点と重なる）も同じ高さに。遠くから見た形と、斜面の分け方に使う
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = (i * cell - D.x0) / STEP, b = (j * cell - D.z0) / STEP;
    if (a >= 0 && b >= 0 && a < W && b < H && mask[b * W + a]) h[j * nx + i] = T[b * W + a];
  }
  const bx = Math.ceil(W / B), bz = Math.ceil(H / B), index = new Int32Array(bx * bz).fill(-1);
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
  // 進めない崖のマス（15 m）：細かい標高で 60° 以上の所が 3 割を超えるもの
  const cliffs: number[] = [];
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = (i * cell - D.x0) / STEP, b = (j * cell - D.z0) / STEP;
    if (a < 4 || b < 4 || a > W - 5 || b > H - 5 || !mask[b * W + a] || e[b * W + a] < 12) continue;
    let steep = 0;
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
      const k = (b + q) * W + a + r;
      if (Math.hypot(T[k + 1] - T[k - 1], T[k + W] - T[k - W]) > 2 * STEP * Math.sqrt(3)) steep++;
    }
    if (steep > 7) cliffs.push(j * nx + i);
  }
  return { cliffs, ridge: { x0: D.x0, z0: D.z0, bx, bz, index, d, w }, paths: outPaths, places: outPlaces };
}

/** 15 m 格子を細かい標高に合わせ、範囲の外へは、ふちの差を 120 m かけて薄める（ふちに段や溝を作らない） */
function matchGrid(h: Float32Array, nx: number, nz: number, cell: number, raw: Int16Array, mask: Uint8Array) {
  const n = cell / STEP, i0 = Math.max(1, Math.floor(D.x0 / cell) - 9), i1 = Math.min(nx - 2, Math.ceil((D.x0 + D.nx * STEP) / cell) + 9);
  const j0 = Math.max(1, Math.floor(D.z0 / cell) - 9), j1 = Math.min(nz - 2, Math.ceil((D.z0 + D.nz * STEP) / cell) + 9);
  const w = i1 - i0 + 1, res = new Float32Array(w * (j1 - j0 + 1)).fill(NaN);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const a = i * n - D.x0 / STEP, b = j * n - D.z0 / STEP;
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

/** 頂を通る縦走路：いちばん近い所を頂へ動かし、前後 60 m でもとの線へ戻す */
function pullToTops(paths: Line[], tops: { x: number; z: number }[]): Line[] {
  const seen = new Map<string, number>(), key = (p: [number, number]) => `${Math.round(p[0])},${Math.round(p[1])}`;
  for (const L of paths) for (const p of L) seen.set(key(p), (seen.get(key(p)) ?? 0) + 1);
  return paths.map((L0) => {
    let L = L0;
    for (const t of tops) {
      if (!L.some((p) => Math.hypot(p[0] - t.x, p[1] - t.z) < 60)) continue;
      // 5 m おきに分ける
      const P: Line = [];
      L.forEach((p, i) => { if (i) { const a = L[i - 1], n = Math.max(1, Math.round(Math.hypot(p[0] - a[0], p[1] - a[1]) / 5)); for (let k = 1; k < n; k++) P.push([a[0] + ((p[0] - a[0]) * k) / n, a[1] + ((p[1] - a[1]) * k) / n]); } P.push(p); });
      let m = 0;
      P.forEach((p, i) => { if (Math.hypot(p[0] - t.x, p[1] - t.z) < Math.hypot(P[m][0] - t.x, P[m][1] - t.z)) m = i; });
      const dx = t.x - P[m][0], dz = t.z - P[m][1], d = Math.hypot(dx, dz);
      if (d < 2 || d > 32 || m < 3 || m > P.length - 4) continue;
      // ほかの道との分かれ目は動かさない：そこまでに戻しきる
      const pinned = (i: number) => (seen.get(key(P[i])) ?? 0) > 1;
      let lo = 60, hi = 60;
      for (let k = 0; k <= 12; k++) { if (m - k <= 0 || pinned(m - k)) { lo = Math.min(lo, k * 5); } if (m + k >= P.length - 1 || pinned(m + k)) { hi = Math.min(hi, k * 5); } }
      if (lo < 10 || hi < 10) continue;
      L = P.map((p, i) => { const s = Math.abs(i - m) * 5, r = i < m ? lo : hi, f = 1 - sm(0, r, s); return f > 0 ? [p[0] + dx * f, p[1] + dz * f] : p; });
    }
    return L;
  });
}

/** 細かい格子の高さ・ふちからの距離 */
function sampler(a: Float32Array) {
  return (x: number, z: number) => {
    const fx = (x - D.x0) / STEP, fz = (z - D.z0) / STEP, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= D.nx - 1 || j >= D.nz - 1) return 0;
    const u = fx - i, v = fz - j, k = j * D.nx + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + D.nx] * (1 - u) + a[k + D.nx + 1] * u) * v;
  };
}

/**
 * 地図の道を、±14 m の中で歩きやすい所へ寄せる。4 m おきに、道に直角なずれ o を動的計画法で選ぶ：
 * 横に傾かない（稜線・岩棚の上）・急に上下しない・もとの線から離れすぎない・ふらつかない
 */
function snapPaths(paths: Line[], T: Float32Array, e: Float32Array, tops: { x: number; z: number }[]): Line[] {
  const hAt = sampler(T), eAt = sampler(e), DS = 4, O = 14, K = 2 * O + 1;
  const ends = new Map<string, number>(), key = (p: [number, number]) => `${Math.round(p[0])},${Math.round(p[1])}`;
  // ほかの道の途中・端につながる点は動かさない
  for (const L of paths) L.forEach((p) => ends.set(key(p), (ends.get(key(p)) ?? 0) + 1));
  return paths.map((L) => {
    if (!L.some((p) => eAt(p[0], p[1]) > 40)) return L;
    // 4 m おきの点。もとの線の点のうち、ほかの道と共有する点は必ず残す
    const P: { x: number; z: number; pin: boolean }[] = [];
    L.forEach((p, i) => {
      const pin = (ends.get(key(p)) ?? 0) > 1;
      if (i) {
        const a = L[i - 1], l = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.max(1, Math.round(l / DS));
        for (let k = 1; k < n; k++) P.push({ x: a[0] + ((p[0] - a[0]) * k) / n, z: a[1] + ((p[1] - a[1]) * k) / n, pin: false });
      }
      P.push({ x: p[0], z: p[1], pin });
    });
    const n = P.length;
    if (n < 4) return L;
    // なめらかな向き（±12 m）に直角
    const N = P.map((_, i) => { const a = P[Math.max(0, i - 3)], b = P[Math.min(n - 1, i + 3)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / l, (b.x - a.x) / l]; });
    const at = (i: number, o: number): [number, number] => [P[i].x + N[i][0] * o, P[i].z + N[i][1] * o];
    const hs = P.map((_, i) => Array.from({ length: K }, (_, q) => hAt(...at(i, q - O))));
    const free = P.map((p) => !p.pin && eAt(p.x, p.z) > 40);
    const cost = (i: number, q: number) => {
      const o = q - O;
      if (!free[i]) return o === 0 ? 0 : Infinity;
      const [x, z] = at(i, o), bank = Math.abs(hAt(x + N[i][0] * 2, z + N[i][1] * 2) - hAt(x - N[i][0] * 2, z - N[i][1] * 2)) / 4;
      let c = 1.2 * (o / 10) ** 2 + 1.6 * Math.min(2.5, bank);
      // 山頂のそばでは、頂へ寄る
      for (const t of tops) { const d0 = Math.hypot(P[i].x - t.x, P[i].z - t.z); if (d0 < 16) c += 0.25 * Math.hypot(x - t.x, z - t.z); }
      return c;
    };
    let cur = Array.from({ length: K }, (_, q) => cost(0, q));
    const from: Int8Array[] = [];
    for (let i = 1; i < n; i++) {
      const nx = new Array<number>(K).fill(Infinity), f = new Int8Array(K), ds = Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z) || 1;
      for (let q = 0; q < K; q++) {
        const c = cost(i, q);
        if (c === Infinity) continue;
        for (let r = Math.max(0, q - 4); r <= Math.min(K - 1, q + 4); r++) {
          if (cur[r] === Infinity) continue;
          const l = Math.hypot(ds, q - r), g = Math.abs(hs[i][q] - hs[i - 1][r]) / l;
          const v = cur[r] + c + 0.5 * (q - r) ** 2 / ds + 2 * Math.max(0, g - 0.45) ** 2;
          if (v < nx[q]) { nx[q] = v; f[q] = r; }
        }
      }
      // 動かせない点のそばでずれが戻りきらないとき：そのまま直結する
      if (nx.every((v) => v === Infinity)) { let r = 0; cur.forEach((v, k) => { if (v < cur[r]) r = k; }); nx[O] = cur[r]; f[O] = r; }
      cur = nx; from.push(f);
    }
    let q = 0;
    cur.forEach((v, k) => { if (v < cur[q]) q = k; });
    const o = new Array<number>(n);
    for (let i = n - 1; i >= 0; i--) { o[i] = q - O; if (i) q = from[i - 1][q]; }
    // 1 m 刻みのずれをならす
    const s = o.map((v, i) => (free[i] && i && i < n - 1 ? (o[i - 1] + 2 * v + o[i + 1]) / 4 : v));
    return P.map((_, i) => at(i, s[i]));
  });
}

/** 道の幅（1.6 m ほど）だけ足場をならす：道の上の高さを ±6 m でならし、わきは急な岩でもとの地形へ */
function bench(paths: Line[], T: Float32Array, e: Float32Array) {
  const hAt = sampler(T), eAt = sampler(e), S = new Map<number, [number, number]>();
  for (const L of paths) {
    if (!L.some((p) => eAt(p[0], p[1]) > 40)) continue;
    const Q: [number, number, number][] = [];
    L.forEach((p, i) => { if (i) { const a = L[i - 1], n = Math.max(1, Math.round(Math.hypot(p[0] - a[0], p[1] - a[1]) / 2)); for (let k = 1; k <= n; k++) { const x = a[0] + ((p[0] - a[0]) * k) / n, z = a[1] + ((p[1] - a[1]) * k) / n; Q.push([x, z, hAt(x, z)]); } } });
    Q.forEach(([x, z], i) => {
      if (eAt(x, z) < 30) return;
      let y = 0, w = 0;
      for (let k = -3; k <= 3; k++) { const q = Q[i + k]; if (q) { const c = 4 - Math.abs(k); y += q[2] * c; w += c; } }
      y /= w;
      const ci = Math.round((x - D.x0) / STEP), cj = Math.round((z - D.z0) / STEP);
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
        const k = (cj + b) * D.nx + ci + a, d = Math.hypot(D.x0 + (ci + a) * STEP - x, D.z0 + (cj + b) * STEP - z);
        if (d > 8) continue;
        const m = Math.max(0, d - 2) * 2.4, v = Math.min(y + m, Math.max(y - m, T[k])), c = 1 / (d + 0.3) ** 4, s = S.get(k);
        if (s) { s[0] += v * c; s[1] += c; } else S.set(k, [v * c, c]);
      }
    });
  }
  for (const [k, [y, w]] of S) T[k] = y / w;
}
