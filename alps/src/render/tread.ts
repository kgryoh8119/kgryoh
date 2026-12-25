// 登山道の足もとの平場：山の斜面を横切る道は、山側を削り、削った土を谷側へ少し盛って、足もとがほぼ平らになっている。
// 足もとの地面は 3 m 格子なので、道のかかるマスだけを 0.5 m に細かく分け、道の幅を平らにした高さを入れる。
// 平場の外は、山側が切った土の面（約 60°）、谷側が盛った土の面（約 50°）で、もとの斜面につながる（角度と幅は推定）。
// 歩く速さ・滑落の判定に使う地形（sim の heightBase・gradAt）は変えない：描く形と、足を置く高さだけ
import { clamp, smoothstep } from '../sim/noise.ts';
import { F, S, bridgeWalkY, hutsNear, insideHut, type Terrain, type TrailPt } from '../sim/terrain.ts';
import { onBare } from '../sim/landmarks.ts';
import { yardY } from '../sim/yardfence.ts';
import { wayAt, wayHalf, waySink } from '../sim/ways.ts';
import { CUT_HALF, snowPathAt } from '../sim/snowpath.ts';
import { roadAt } from './roadribbon.ts';

/** 1 マス（3 m）をいくつに分けるか */
export const SUB = 6;
const V1 = SUB + 1;
/** 平場の幅の半分（m）：登山道と、車道・林道（帯の幅 1.5 m に路肩を足した幅） */
export const TREAD = 0.65, ROAD_TREAD = 2.1;
/** 富士山の登山道は、人がすれ違える広い砂れきの道（幅の半分。推定） */
export const FUJI_TREAD = 1.15;
/** 平場の高さを、道の中心より谷側へ寄った所の地面に合わせる割合（大きいほど、盛るより削る方が多い） */
const CUT = 0.35, ROAD_CUT = 0.15;
/** 平場のふちから e（m）の所で、もとの地面からどれだけ離れてよいか。山側（削る）と谷側（盛る） */
const cutLim = (e: number) => 1.5 * e + 1.2 * e * e, fillLim = (e: number) => 1.1 * e + e * e;
const REACH = 1.6, ROAD_REACH = 1.15;
/** これより小さい直しは、しない（平らな所の道は、今までどおり 3 m 格子のまま）。車道は幅が広いぶん、ゆるく見る */
const MIN_D = 0.06, ROAD_MIN_D = 0.12;

export interface TreadCut {
  /** 足もとのマス（j * n + i）→ 細かいマスの番号。なければ -1 */
  cell: Int32Array;
  /** 細かく分けたマス */
  cells: number[];
  /** 細かい点の高さ・もとの地面との差・平場のふちからの距離（平場の中は 0）。マスごとに (SUB + 1)² 個 */
  y: Float32Array; d: Float32Array; e: Float32Array;
  /** 細かい点の、マスの中の位置（0〜SUB）。細かく分けないマスと接する辺の点は、辺の端に寄せてある */
  u: Uint8Array; v: Uint8Array;
}

/** 道のその点で、どれだけ平らにするか（0〜1）。ハシゴ・鎖場・橋・広場・水の中は平らにしない。岩稜は控えめ */
function flatK(t: Terrain, a: TrailPt, b: TrailPt, x: number, z: number, slope: number, huts: ReturnType<typeof hutsNear>): number {
  if ((a.chain && b.chain) || (a.feat === 'ladder' && b.feat === 'ladder')) return 0;
  const i = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
  // 沢の渡り。横に急な所は、15 m 格子の水の印が山腹にかかっているだけ
  if ((t.ground[i] === S.WATER || t.flags[i] & F.WATER) && slope < 0.3) return 0;
  if (bridgeWalkY(t, x, z) !== null || onBare(t, x, z) || yardY(t, x, z) !== null) return 0;
  if (t.bridges.some((q) => Math.hypot(q.x - x, q.z - z) < q.len / 2 + 1)) return 0;
  if (huts.some((h) => insideHut(h, x, z, 1))) return 0;
  if (t.craters.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1)) return 0;
  // 雪渓に切った道は、雪の上でも平ら
  if (snowPathAt(t, x, z).cut) return 1;
  // 雪が積もると、道の平場は雪の下（冬の夏道のトラバースが、ただの斜面になる）
  return (t.ground[i] === S.ROCK ? 0.65 : 1) * (1 - smoothstep(0.15, 0.6, t.snow[i]));
}

/**
 * 足もとの 3 m 格子（左上 x0・z0、n × n マス、点の高さ hs は (n + 1)²）に、道の平場を入れる。
 * 中心から rPath（登山道）・rRoad（車道・林道）より外（m、四角）は、今までどおりの格子のまま
 */
export function cutTread(t: Terrain, x0: number, z0: number, cellM: number, n: number, hs: Float32Array, rPath: number, rRoad: number): TreadCut | null {
  const N = n + 1, half = (n * cellM) / 2, cx = x0 + half, cz = z0 + half;
  // もとの地面（描いている三角形の上）
  const g0 = (x: number, z: number) => {
    const fx = clamp((x - x0) / cellM, 0, n - 1e-6), fz = clamp((z - z0) / cellM, 0, n - 1e-6);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = hs[k], b = hs[k + 1], c = hs[k + N], d = hs[k + N + 1];
    if ((i + j) & 1) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return v > u ? a + (d - c) * u + (c - a) * v : a + (b - a) * u + (d - b) * v;
  };
  const huts = hutsNear(t, cx, cz, rPath * 1.5), P = t.patch;
  // ---- 道の中心線に 0.5 m ごとに点を打つ：位置・平場の高さ・平らにする割合・幅
  const SX: number[] = [], SZ: number[] = [], SL: number[] = [], SK: number[] = [], SR: number[] = [], SD: number[] = [], SW: number[] = [], SB: number[] = [];
  const at = new Map<number, number[]>();
  for (const tr of t.trails) {
    if (tr.oneway) continue;
    const road = tr.kind !== 'path', w0 = road ? ROAD_TREAD : t.region.id === 'fuji' ? FUJI_TREAD : TREAD, ways = t.ways.filter((q) => q.trail === tr.id), bias = road ? ROAD_CUT : CUT, r = road ? rRoad : rPath, pts = tr.pts;
    let run: [x: number, z: number, y: number, k: number, d: number, w: number, b: number][] = [], s = 0;
    const flush = () => {
      for (let q = 0; q < run.length; q++) {
        // 平らにする割合は、前後 1.5 m でならす（鎖場や橋へ、なめらかに移る）
        let k = 0, c = 0;
        for (let m = Math.max(0, q - 3); m <= Math.min(run.length - 1, q + 3); m++) { k += run[m][3]; c++; }
        k = run[q][3] === 0 ? 0 : k / c;
        const [x, z, y, , dy, w, bank] = run[q], key = Math.floor((z - z0) / cellM) * n + Math.floor((x - x0) / cellM);
        let l = at.get(key);
        if (!l) at.set(key, (l = []));
        l.push(SX.length);
        SX.push(x); SZ.push(z); SL.push(y); SK.push(k); SR.push(road ? 1 : 0); SD.push(dy); SW.push(w); SB.push(bank);
      }
      run = [];
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], ex = b.x - a.x, ez = b.z - a.z, L = Math.hypot(ex, ez);
      if (Math.max(Math.abs(a.x - cx), Math.abs(a.z - cz)) > r + 12 || L < 1e-6) { if (L >= 1e-6) flush(); s = 0; continue; }
      for (; s < L; s += 0.5) {
        const c = road ? roadAt(pts, i, s / L) : null, x = c ? c.x : a.x + (ex * s) / L, z = c ? c.z : a.z + (ez * s) / L;
        const nx = c ? -c.dz : -ez / L, nz = c ? c.dx : ex / L;
        if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > r || (P && x > P.x0 - 4 && x < P.x1 + 4 && z > P.z0 - 4 && z < P.z1 + 4)) { flush(); continue; }
        // 幅を決めてある区間（丸太の階段など）は、その幅に 15 cm 足して平らにする
        const ws = a.s + ((b.s - a.s) * s) / L, way = ways.length ? wayAt(ways, ws) : undefined, sink = waySink(way, ws);
        const w = !road && snowPathAt(t, x, z).cut ? CUT_HALF + 0.12 : ways.length ? Math.max(0.5, wayHalf(way, w0 - 0.15) + 0.15) : w0;
        const slope = Math.abs(g0(x + nx * w, z + nz * w) - g0(x - nx * w, z - nz * w)) / (2 * w);
        run.push([x, z, g0(x, z) - bias * w * slope - sink, flatK(t, a, b, x, z, slope, huts), w * slope + sink, w, sink]);
      }
      s -= L;
    }
    flush();
  }
  if (!SX.length) return null;
  // ---- 道のかかるマス
  const cand = new Set<number>();
  for (const key of at.keys()) { const i = key % n, j = (key / n) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (i + di > 0 && j + dj > 0 && i + di < n - 1 && j + dj < n - 1) cand.add((j + dj) * n + i + di); }
  const cell = new Int32Array(n * n).fill(-1), cells: number[] = [];
  const Y: number[] = [], D: number[] = [], E: number[] = [];
  const by = new Float32Array(V1 * V1), bd = new Float32Array(V1 * V1), be = new Float32Array(V1 * V1);
  const near: number[] = [], er2 = new Float64Array(2), sw = new Float64Array(2), sl = new Float64Array(2), sk = new Float64Array(2), sb = new Float64Array(2);
  for (const key of cand) {
    const i = key % n, j = (key / n) | 0;
    near.length = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const l = at.get((j + dj) * n + i + di); if (l) for (const q of l) if (SK[q] > 0) near.push(q); }
    // 平らな所の道は、細かく見るまでもない
    let minD = ROAD_MIN_D, dMax = 0;
    for (const q of near) { if (!SR[q]) minD = MIN_D; dMax = Math.max(dMax, SD[q]); }
    if (dMax < minD * 0.6) continue;
    let big = 0;
    for (let b = 0; b < V1; b++) for (let a = 0; a < V1; a++) {
      const x = x0 + (i + a / SUB) * cellM, z = z0 + (j + b / SUB) * cellM, g = g0(x, z), o = b * V1 + a;
      // 登山道（0）と車道（1）を別々に見る。車道は登山道のあとに切るので、並んで走る登山道の土手が車道に食い込まない
      er2.fill(3); sw.fill(0); sl.fill(0); sk.fill(0); sb.fill(0);
      for (const q of near) {
        const dx = SX[q] - x, dz = SZ[q] - z, d2 = dx * dx + dz * dz;
        if (d2 > 9) continue;
        const r = SR[q];
        let w = 1 / (d2 + 0.05); w *= w; w *= w;
        er2[r] = Math.min(er2[r], Math.sqrt(d2) - SW[q]);
        sw[r] += w; sl[r] += SL[q] * w; sk[r] += SK[q] * w; sb[r] += SB[q] * w;
      }
      let y = g, e = 9;
      for (let r = 0; r < 2; r++) {
        if (!sw[r]) continue;
        const L = sl[r] / sw[r], er = Math.max(0, er2[r]);
        // えぐれた道：谷側にも、踏まれて沈んだ分だけの土手が残る（ふちから 0.4〜0.9 m がいちばん高い）
        const bank = (sb[r] / sw[r]) * 0.85 * smoothstep(0.02, 0.42, er) * (1 - smoothstep(0.85, REACH, er));
        if (er < (r ? ROAD_REACH : REACH)) y += (Math.max(clamp(y, L - fillLim(er), L + cutLim(er)), bank > 0.02 ? L + bank : -Infinity) - y) * (sk[r] / sw[r]);
        e = Math.min(e, er);
      }
      by[o] = y; bd[o] = y - g; be[o] = e;
      big = Math.max(big, Math.abs(y - g));
    }
    if (big < minD) continue;
    cell[key] = cells.length; cells.push(key);
    for (let o = 0; o < V1 * V1; o++) { Y.push(by[o]); D.push(bd[o]); E.push(be[o]); }
  }
  if (!cells.length) return null;
  const y = Float32Array.from(Y), d = Float32Array.from(D), e = Float32Array.from(E);
  const ua = new Uint8Array(y.length), va = new Uint8Array(y.length);
  // 細かく分けないマスと接する辺は、点を辺の端に寄せて、もとの三角形の辺と同じ 1 本の線にする（すき間を作らない）
  const snap = (q: number) => (q * 2 < SUB ? 0 : SUB);
  for (let c = 0; c < cells.length; c++) {
    const i = cells[c] % n, j = (cells[c] / n) | 0, has = (di: number, dj: number) => cell[(j + dj) * n + i + di] >= 0;
    const L = has(-1, 0), R = has(1, 0), U = has(0, -1), B = has(0, 1);
    for (let b = 0; b < V1; b++) for (let a = 0; a < V1; a++) {
      const l = a === 0, q = a === SUB, u = b === 0, w = b === SUB, o = c * V1 * V1 + b * V1 + a;
      const ew = (l && !L) || (q && !R), ns = (u && !U) || (w && !B), corner = (l || q) && (u || w);
      ua[o] = ns && !corner ? snap(a) : a; va[o] = ew && !corner ? snap(b) : b;
      if (!ew && !ns && !(corner && !has(l ? -1 : 1, u ? -1 : 1))) continue;
      d[o] = 0;
      y[o] = hs[(j + (va[o] ? 1 : 0)) * N + i + (ua[o] ? 1 : 0)];
    }
  }
  return { cell, cells, y, d, e, u: ua, v: va };
}

/** 細かいマスの中の高さ（描いている三角形の上）。u・v はマスの中の位置（0〜1） */
export function treadY(c: TreadCut, id: number, u: number, v: number): number {
  const fu = Math.min(u * SUB, SUB - 1e-6), fv = Math.min(v * SUB, SUB - 1e-6), a = Math.floor(fu), b = Math.floor(fv), p = fu - a, q = fv - b;
  const o0 = id * V1 * V1, o = o0 + b * V1 + a;
  /** 辺の端に寄せた点は、もとの位置の高さ（辺の両端のあいだ）で引く */
  const at = (k: number, i: number, j: number) => {
    if (c.u[k] !== i) { const s = o0 + j * V1, m = i / SUB; return c.y[s] + (c.y[s + SUB] - c.y[s]) * m; }
    if (c.v[k] !== j) { const s = o0 + i, m = j / SUB; return c.y[s] + (c.y[s + SUB * V1] - c.y[s]) * m; }
    return c.y[k];
  };
  const ya = at(o, a, b), yb = at(o + 1, a + 1, b), yc = at(o + V1, a, b + 1), yd = at(o + V1 + 1, a + 1, b + 1);
  if ((a + b) & 1) return p + q < 1 ? ya + (yb - ya) * p + (yc - ya) * q : yd + (yc - yd) * (1 - p) + (yb - yd) * (1 - q);
  return q > p ? ya + (yd - yc) * p + (yc - ya) * q : ya + (yb - ya) * p + (yd - yb) * q;
}
