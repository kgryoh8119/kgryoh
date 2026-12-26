// 日付で決まる積雪：冬のいちばん深い雪（W）をマスごとに 1 回だけ計算し、積もる割合と、暖かさで解ける量を日付で掛ける。
// 値は推定で、小屋の案内・県警の冊子・山行記録にある「雪がある・ない」の時期に合うように決めた（README の表）
import { clamp, makeNoise2, smoothstep } from './noise.ts';
import { baseMean, dayOfYear } from './season.ts';
import type { RegionId } from './regions.ts';
import { V, type Terrain } from './terrain.ts';

/** line：この標高から積もる、per：1,000 m あたりの深さ、base：line での深さ、k：くぼみが効き始める標高、on：積もり始める高さのずれ（m） */
const REGION_SNOW: Record<RegionId, { line: number; per: number; base: number; k: [number, number]; on: number } | null> = {
  alps: { line: 1000, per: 2.0, base: 0.25, k: [1850, 2150], on: 0 },
  tanigawa: { line: 300, per: 3.0, base: 0.25, k: [950, 1250], on: -700 },
  fuji: { line: 1600, per: 0.9, base: 0.25, k: [2400, 2900], on: 200 },
  tanzawa: { line: 1150, per: 0.6, base: 0.05, k: [1300, 1500], on: 200 },
  // 積もり始める 1,000 m と、上がるごとの深さは、千畳敷の案内の雪（3 月の平均 390 cm）に合わせた
  kisokoma: { line: 1000, per: 2.25, base: 0.25, k: [1850, 2150], on: 0 },
  // 太平洋側で雪が少ない。赤岳鉱泉と行者小屋の公式の案内の深さ（1〜5 月）に合わせた（推定）
  akadake: { line: 1500, per: 0.6, base: 0.05, k: [2300, 2600], on: 200 },
  takao: null,
};

const D = dayOfYear, PEAK = D(3, 20);
/** 積もり具合：3/20 を 1 とする */
const PILE: [number, number][] = [[D(10, 1), 0], [D(11, 1), 0.02], [D(12, 1), 0.15], [D(12, 30), 0.5], [365 + D(2, 1), 0.8], [365 + PEAK, 1]];
/** 中央アルプス：北アルプスより積もり始めが遅い。ロープウェイの会社が毎年出している、千畳敷の雪の深さ（12/11 40 cm、12/25 125 cm、月の平均 1 月 210・2 月 300・3 月 390 cm）に合わせた */
const PILE_KISO: [number, number][] = [[D(10, 1), 0], [D(11, 15), 0.05], [D(12, 15), 0.15], [D(12, 25), 0.31], [365 + D(1, 15), 0.54], [365 + D(2, 15), 0.77], [365 + PEAK, 1]];
const line = (T: [number, number][], x: number) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; const [a, u] = T[i], [b, v] = T[i + 1]; return u + (v - u) * clamp((x - a) / (b - a), 0, 1); };
/** 10 月 1 日から数えた日（年をまたいで続く） */
const winterDay = (doy: number) => (doy < D(9, 1) ? doy + 365 : doy);

/** 3/20 からその日までに解ける深さ（m）：毎日の平均気温（0℃ より上の分）× 1.1 cm */
export function meltTo(doy: number, y: number): number {
  let s = 0;
  for (let d = PEAK; d < doy; d++) s += Math.max(0, baseMean(d, y));
  return s * 0.011;
}
/** 標高 50 m きざみの表（日付ごとに 1 回） */
const meltTable = (doy: number) => { const T = Float32Array.from({ length: 82 }, (_, i) => meltTo(doy, i * 50)); return (y: number) => { const f = clamp(y / 50, 0, 80.99), i = Math.floor(f); return T[i] + (T[i + 1] - T[i]) * (f - i); }; };

/** 冬のいちばん深い雪（m）を全部のマスで計算する。季節に関係なく、地形ごとに 1 回だけ */
export function peakSnow(t: Terrain): Float32Array {
  const q = REGION_SNOW[t.region.id], { nx, nz, h, cell } = t, W = new Float32Array(nx * nz);
  if (!q) return W;
  // くぼみ：まわり 120 m と 400 m の平均の高さとの差（累積和）
  const sum = new Float64Array((nx + 1) * (nz + 1));
  for (let k = 0; k < nz; k++) { let row = 0; for (let i = 0; i < nx; i++) { row += h[k * nx + i]; sum[(k + 1) * (nx + 1) + i + 1] = sum[k * (nx + 1) + i + 1] + row; } }
  const mean = (i: number, k: number, r: number) => { const a = Math.max(0, i - r), b = Math.min(nx, i + r + 1), c = Math.max(0, k - r), d = Math.min(nz, k + r + 1), w = nx + 1; return (sum[d * w + b] - sum[c * w + b] - sum[d * w + a] + sum[c * w + a]) / ((b - a) * (d - c)); };
  const mid = t.region.id === 'kisokoma' ? meltTable(D(7, 17)) : null, late = meltTable(D(7, 5)), later = meltTable(D(7, 25)), r1 = Math.max(1, Math.round(120 / cell)), r2 = Math.max(2, Math.round(400 / cell));
  const bare = mid ? makeNoise2(173) : null;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const n = k * nx + i, y = h[n], d = q.base + ((y - q.line) / 1000) * q.per;
    if (d <= 0) continue;
    const gx = (h[k * nx + Math.min(nx - 1, i + 1)] - h[k * nx + Math.max(0, i - 1)]) / (2 * cell), gz = (h[Math.min(nz - 1, k + 1) * nx + i] - h[Math.max(0, k - 1) * nx + i]) / (2 * cell), g = Math.hypot(gx, gz);
    let v = d * (1.25 - 0.85 * (t.exposure[n] / 255));
    const hk = smoothstep(q.k[0], q.k[1], y);
    if (hk > 0) v *= 1 + (hollow(mean(i, k, r1) - y, mean(i, k, r2) - y, g > 0.05 ? gz / g : 0, g > 0.05 ? -gx / g : 0) - 1) * hk;
    if (g > 1) v *= 0.15;
    // 中央アルプスの稜線：木曽側からの冬の風で雪が飛ばされ、地面と氷が出る。岩のかげや、くぼみにだけ残る（残る割合とむらは推定）
    if (bare) v *= 1 - smoothstep(205, 240, t.exposure[n]) * (0.97 - 0.42 * smoothstep(0.1, 0.8, bare((i * cell) / 38, (k * cell) / 38)));
    // 高い木の育つ所はくぼ地でも 7 月上旬、ハイマツや低い木の所は 7 月下旬には雪が消える（それより遅くまで残る所には育たない）
    const g0 = t.veg[n];
    if (hk > 0 && g0) v = Math.min(v, g0 === V.CONIFER || g0 === V.BROAD ? late(y) : g0 === V.HAIMATSU || g0 === V.SASA ? later(y) : v);
    // 中央アルプスは、くぼ地と岩の溝の雪も 7 月中旬には消える（公式の月平均は 7 月 0 cm）
    if (mid) v = Math.min(v, mid(y));
    W[n] = v;
  }
  return W;
}
/** くぼみと向きの倍率。north・east は、その向きを向く斜面で 1 */
export const HOL = { a: 0.056, b: 0.0065, n: 0.12, e: 0.3, lo: 1, hi: 5 };
const hollow = (d1: number, d2: number, north: number, east: number) => clamp(Math.exp(HOL.a * d1 + HOL.b * d2 + HOL.n * north + HOL.e * east), HOL.lo, HOL.hi);

/**
 * 登山道の上から雪がなくなる日（北アルプス）。夏道は谷の真ん中を外し、小屋の人が雪を切って開けるので、まわりのくぼ地より早い。
 * 記録：4 月下旬は槍沢ロッヂ（約 1,820 m）まで夏道、ババ平（約 1,990 m）から雪。6/27 は殺生の分岐（約 2,700 m）から上に雪がない。8 月は道の上にほとんど残らない。間は推定
 */
const CLEAR: [number, number][] = [[1500, D(4, 12)], [1830, D(5, 1)], [1990, D(6, 5)], [2100, D(7, 8)], [2350, D(7, 24)], [2550, D(7, 18)], [2700, D(6, 26)], [3100, D(6, 26)]];
/** 中央アルプスの道の雪は 6 月下旬に消える（会社の案内）。下のほうは推定 */
const CLEAR_KISO: [number, number][] = [[1500, D(4, 12)], [1700, D(4, 28)], [2300, D(6, 8)], [2600, D(6, 24)], [2960, D(6, 24)]];
/**
 * 中央アルプスの残雪：岩壁の下の平らな斜面から先に消え、斜面を下る溝の中だけに、細長い筋で残る（2025 年 6 月 28 日の写真。1 年分の記録なので、年による差はある）。
 * 溝は、斜面を横切る向きに両わきより低い所。溝の深さで、6/16 から 7/14 まで消える日をずらす（日付は推定）。冬の深さは変えず、とける速さだけを変える
 */
function gullyMelt(t: Terrain, W: Float32Array): Map<number, number> {
  const out = new Map<number, number>(), { nx, nz, h, cell } = t, ns = makeNoise2(87), T = Array.from({ length: 8 }, (_, i) => meltTable(D(6, 16) + i * 4));
  const at = (x: number, z: number) => { const i = clamp(x, 0, nx - 1.001), k = clamp(z, 0, nz - 1.001), a = Math.floor(i), b = Math.floor(k), u = i - a, v = k - b, o = b * nx + a; return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + nx] * (1 - u) + h[o + nx + 1] * u) * v; };
  for (let k = 3; k < nz - 3; k++) for (let i = 3; i < nx - 3; i++) {
    const n = k * nx + i, y = h[n];
    if (W[n] <= 0 || y < 2350) continue;
    const gx = at(i + 1.5, k) - at(i - 1.5, k), gz = at(i, k + 1.5) - at(i, k - 1.5), g = Math.hypot(gx, gz) || 1, px = -gz / g, pz = gx / g, slope = g / (3 * cell);
    // 溝の深さ（m）：横へ 18 m と 30 m の両わきの低いほうとの差
    const dip = Math.max(...[18, 30].map((d) => Math.min(at(i + (px * d) / cell, k + (pz * d) / cell), at(i - (px * d) / cell, k - (pz * d) / cell)) - y));
    const q = clamp(smoothstep(1.2, 7, dip) * smoothstep(0.32, 0.55, slope) + 0.12 * ns(i / 3, k / 3), 0, 1) * 7, j = Math.min(6, Math.floor(q)), cap = T[j](y) + (T[j + 1](y) - T[j](y)) * (q - j);
    if (W[n] > cap) out.set(n, W[n] / Math.max(cap, 0.05));
  }
  return out;
}
/** 登山道とそのまわりのマスの、雪のとける速さの倍率（ふつうは 1）。冬の深さは変えない */
export function trailMelt(t: Terrain, W: Float32Array): Map<number, number> {
  const out = t.region.id === 'kisokoma' ? gullyMelt(t, W) : new Map<number, number>();
  // 八ヶ岳：赤岳鉱泉は 5/22 に雪がなく、その上の森の中に 5〜30 cm、稜線は岩と残雪がまじる（小屋の案内）。2,280 m から上は、5/22 にむらになって残る速さで解かす（むらは推定）
  if (t.region.id === 'akadake') {
    const T = meltTable(D(5, 22)), ns = makeNoise2(61), { nx, h, cell } = t;
    for (let n = 0; n < W.length; n++) {
      const k = smoothstep(2280, 2380, h[n]);
      if (W[n] <= 0.1 || k <= 0) continue;
      const wood = t.veg[n] === V.CONIFER || t.veg[n] === V.BROAD, left = (wood ? 0.17 : 0.06) + (wood ? 0.13 : 0.16) * ns(((n % nx) * cell) / 38, (Math.floor(n / nx) * cell) / 38);
      const f = (W[n] - left) / Math.max(0.05, T(h[n]));
      if (f < 1) out.set(n, 1 + (Math.max(0.2, f) - 1) * k);
    }
  }
  if (t.region.id !== 'alps' && t.region.id !== 'kisokoma') return out;
  const { nx, nz, h, cell } = t, ns = makeNoise2(61), near = new Map<number, number>(), R = Math.ceil(30 / cell);
  for (const tr of t.trails) for (const p of tr.pts) {
    const i = Math.round(p.x / cell), k = Math.round(p.z / cell);
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const u = i + a, v = k + b;
      if (u < 0 || v < 0 || u >= nx || v >= nz) continue;
      const n = v * nx + u, d = Math.hypot(u * cell - p.x, v * cell - p.z);
      if (d < 30 && d < (near.get(n) ?? 99)) near.set(n, d);
    }
  }
  for (const [n, d] of near) {
    if (W[n] <= 0) continue;
    const cap = meltTo(Math.round(line(t.region.id === 'kisokoma' ? CLEAR_KISO : CLEAR, h[n])), h[n]) * (0.86 + 0.18 * ns(((n % nx) * cell) / 45, (Math.floor(n / nx) * cell) / 45)), w = 1 - smoothstep(9, 30, d);
    if (W[n] > cap) out.set(n, Math.max(out.get(n) ?? 1, 1 + (W[n] / Math.max(cap, 0.05) - 1) * w));
  }
  return out;
}

/** 夏の終わりへ、くぼ地の雪を 0 へ（富士山は火口の中に残りすぎるので早く）。雪のある広さも縮むように、深さからも引く */
const fade = (id: RegionId, doy: number) => { const [a, b] = id === 'fuji' ? [D(7, 20), D(8, 10)] : [D(7, 20), D(9, 1)]; return doy < a || doy >= D(10, 1) ? 1 : 1 - clamp((doy - a) / (b - a), 0, 1); };
/** 雪渓の印のある所の深さ（m）：6/10 の 2.5 m から 10/2 の 0 まで。中央アルプスの雪は 7 月中旬までに消えるので、印は使わない */
export const fieldSnow = (id: RegionId, doy: number) => (id === 'kisokoma' || doy > D(10, 2) ? 0 : doy < D(3, 1) ? 0 : 2.5 * clamp((D(10, 2) - doy) / (D(10, 2) - D(6, 10)), 0, 1));

type SnowF = (W: number, y: number, fast?: number) => number;
/** その日の、深さの式：W と標高から（m）。fast は、とける速さの倍率 */
export function snowOn(id: RegionId, doy: number): SnowF {
  if (last && last.id === id && last.doy === doy) return last.f;
  last = { id, doy, f: make(id, doy) };
  return last.f;
}
let last: { id: RegionId; doy: number; f: SnowF } | null = null;
function make(id: RegionId, doy0: number): SnowF {
  const q = REGION_SNOW[id], doy = doy0 > 365 && doy0 - 365 >= PEAK ? doy0 - 365 : doy0;
  if (!q) return () => 0;
  if (doy >= PEAK && doy < D(10, 1)) { const melt = meltTable(doy), f = fade(id, doy); return (W, y, fast = 1) => (W <= 0 ? 0 : Math.max(0, (W - melt(y) * fast) * f - 1.2 * (1 - f))); }
  const w = winterDay(doy), pile = line(id === 'kisokoma' ? PILE_KISO : PILE, w), on = 3100 + (1000 - 3100) * clamp((w - D(10, 1)) / (D(12, 25) - D(10, 1)), 0, 1) + q.on;
  return (W, y) => W * pile * smoothstep(on - 100, on + 150, y);
}

/** 雪が消える日（1 月 1 日から数えた日）：3/20 より前から無い所は 79、夏まで残る所は 300 */
export function goneOn(id: RegionId, W: number, y: number, fast = 1): number {
  if (W <= 0) return PEAK;
  let melt = 0;
  for (let d = PEAK; d < D(10, 1); d++) { const f = fade(id, d); if ((W - melt * fast) * f - 1.2 * (1 - f) <= 0.05) return d; melt += Math.max(0, baseMean(d, y)) * 0.011; }
  return 300;
}

/** 遠くの山の、標高ごとの雪のある割合 0〜1：手前の地形で数えた割合（足りない標高は、式の見込み） */
const BANDS = new WeakMap<Terrain, { rev: number; f: (y: number) => number }>();
export function snowShare(t: Terrain): (y: number) => number {
  const had = BANDS.get(t);
  if (had && had.rev === t.rev) return had.f;
  const n = new Int32Array(42), c = new Int32Array(42), { h, snow } = t;
  for (let i = 0; i < snow.length; i += 3) { const b = Math.round(h[i] / 100); if (b < 0 || b > 41) continue; n[b]++; if (snow[i] > 0.05) c[b]++; }
  // 高尾・丹沢から見える高い山は富士山
  const id: RegionId = t.region.id === 'takao' || t.region.id === 'tanzawa' ? 'fuji' : t.region.id, q = REGION_SNOW[id]!, f = snowOn(id, dayOfYear(t.season.month, t.season.day));
  const guess = (y: number) => smoothstep(0, 0.3, f(Math.max(0, q.base + ((y - q.line) / 1000) * q.per) * 0.8, y));
  const T = Float32Array.from({ length: 42 }, (_, b) => (n[b] > 150 ? c[b] / n[b] : guess(b * 100)));
  const g = (y: number) => { const v = clamp(y / 100, 0, 40.99), i = Math.floor(v); return T[i] + (T[i + 1] - T[i]) * (v - i); };
  BANDS.set(t, { rev: t.rev, f: g });
  return g;
}
