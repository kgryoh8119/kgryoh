// 岩稜の細かい地形（大キレット〜北穂〜涸沢岳〜奥穂〜ジャンダルム〜西穂独標、吊尾根・前穂）。
// 標高は国土地理院の DEM1A（航空レーザ測量）を 3 m 間隔にしたもの（ridgedem.ts）。15 m 格子の地形との差だけを持ち、heightBase（terrain.ts）で足す。
// 地図の登山道は実物の稜線から 10 m ほどずれる所があるので、道を歩ける所（稜線・岩棚）へ寄せ、道の幅だけ足場をならす（寄せ方・足場は推定）
import { decodeDem, edgeDist, matchGrid, packDelta, sm, type DemPack, type FineDem } from './finedem.ts';
import { RIDGE_DEM } from './ridgedem.ts';
import { RIDGE_DEM as HOKEN_DEM } from './ridgedem-kisokoma.ts';

type Line = [number, number][];
const STEP = RIDGE_DEM.step;

/** 公表の山頂の標高（国土地理院「日本の主な山岳標高」・地形図の標高点）。3 m 間隔では頂の岩がならされるので、いちばん高い点をこの高さにする */
export const SUMMITS: Record<string, number> = {
  北穂高岳: 3106, 涸沢岳: 3110, 奥穂高岳: 3190, ジャンダルム: 3163, 前穂高岳: 3090, 西穂高岳: 2909, 西穂独標: 2701, 間ノ岳: 2907, 天狗ノ頭: 2909,
};

/** 宝剣岳（中央アルプス）：1 m 標高（南の端は 5 m 標高）。頂の一枚岩は 2,931.2 m と出る */
const HOKEN: Record<string, number> = { 宝剣岳: 2931 };

/** 地図の山の点がずれているもの（細かい標高の頂の座標）。独標は OSM の座標（36.27254, 137.62639）のそばの 2,702 m の峰 */
const TOP_AT: Record<string, [number, number]> = { 西穂独標: [5715, 16734] };
/** 縦走路が頂を通る山。地図の線は 20 m ほど横を通っているので、頂へ寄せる（ジャンダルム・奥穂の頂は、実物も縦走路から少し外れる） */
const THROUGH = ['北穂高岳', '西穂高岳', '間ノ岳', '西穂独標', '天狗ノ頭'];

/** 山域ごとの岩稜 */
const RIDGES: Record<string, { D: DemPack; summits: Record<string, number>; topAt: Record<string, [number, number]>; through: string[] }> = {
  alps: { D: RIDGE_DEM, summits: SUMMITS, topAt: TOP_AT, through: THROUGH },
  kisokoma: { D: HOKEN_DEM, summits: HOKEN, topAt: {}, through: ['宝剣岳'] },
};

/**
 * 岩稜の地形を作る（岩稜のない山域は null）。h（15 m 格子）は岩稜の所を細かい標高に合わせて書き換える。base は h を三次補間した高さ。
 * 寄せた登山道と、頂に合わせた山の点も返す
 */
export function buildRidge<P extends { name: string; kind: string; x: number; z: number }>(region: string, h: Float32Array, nx: number, nz: number, cell: number,
  base: (x: number, z: number) => number, paths: Line[], places: P[], fixed: (L: Line) => boolean = () => false): { ridge: FineDem; paths: Line[]; places: P[]; cliffs: number[] } | null {
  const R = RIDGES[region];
  if (!R) return null;
  const { D, summits, topAt, through } = R;
  const { h: raw, mask } = decodeDem(D), W = D.nx, H = D.nz, N = W * H;
  // 範囲のふちからの距離 → 効き方
  const e = edgeDist(D, mask);
  matchGrid(D, h, nx, nz, cell, raw, mask);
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
    const y = p.kind === 'peak' ? summits[p.name] : undefined;
    if (y === undefined) return p;
    let best = -1;
    const [px, pz] = topAt[p.name] ?? [p.x, p.z];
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
  const tops = outPlaces.filter((p) => p.kind === 'peak' && summits[p.name]);
  const outPaths = snapPaths(D, pullToTops(paths, outPlaces.filter((p) => p.kind === 'peak' && through.includes(p.name))), T, e, tops, fixed);
  bench(D, outPaths, T, e);
  for (const [k, y] of crowns) crown(k, y); // 道をならして低くなった頂を戻す
  // 15 m 格子の点（細かい格子の点と重なる）も同じ高さに。遠くから見た形と、斜面の分け方に使う
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = (i * cell - D.x0) / STEP, b = (j * cell - D.z0) / STEP;
    if (a >= 0 && b >= 0 && a < W && b < H && mask[b * W + a]) h[j * nx + i] = T[b * W + a];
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
  return { cliffs, ridge: packDelta(D, T, mask, e, base), paths: outPaths, places: outPlaces };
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
function sampler(D: DemPack, a: Float32Array) {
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
function snapPaths(D: DemPack, paths: Line[], T: Float32Array, e: Float32Array, tops: { x: number; z: number }[], fixed: (L: Line) => boolean): Line[] {
  const hAt = sampler(D, T), eAt = sampler(D, e), DS = 4, O = 14, K = 2 * O + 1;
  const ends = new Map<string, number>(), key = (p: [number, number]) => `${Math.round(p[0])},${Math.round(p[1])}`;
  // ほかの道の途中・端につながる点は動かさない
  for (const L of paths) L.forEach((p) => ends.set(key(p), (ends.get(key(p)) ?? 0) + 1));
  return paths.map((L) => {
    if (fixed(L) || !L.some((p) => eAt(p[0], p[1]) > 40)) return L;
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
function bench(D: DemPack, paths: Line[], T: Float32Array, e: Float32Array) {
  const hAt = sampler(D, T), eAt = sampler(D, e), S = new Map<number, [number, number]>();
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
