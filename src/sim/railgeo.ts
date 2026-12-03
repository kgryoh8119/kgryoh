// v107c：線路の曲線の形。区画の並び（斜めを含む線）から、半径の大きいなめらかな中心線を求める。
// 描画（render/rails.ts）・線路を敷く判定（actions.ts の planRail）・駅の置き場所・オートの延伸（autorail.ts）・鉄道会社の新線（raildev.ts）が同じ答えを使う。
//
// 考え方（鉄道に関する技術上の基準を定める省令の解釈基準：在来線の本線の曲線半径は 160m 以上、ホームは直線か半径の大きい曲線に）
// - 線路の用地は「線路の区画」と「斜めにつながる所の角の区画」（railCorner）。中心線は、路盤の幅（複線で片側 6.3m）がこの用地から
//   はみ出さない範囲で動かせる。ほかの区画（建物・道路・空き地・ほかの線路）へは 0.5m までしか入らない。
// - その範囲の中で、曲がり具合（曲率）の 2 乗の和がいちばん小さい線を選ぶ（曲率が少しずつ増える＝緩和曲線になり、半径はいちばん大きくなる）。
//   中心線からの横のずれ α を未知数にした 2 次計画（帯行列。上下の限界は有効制約法）を、線を作り直しながら数回くり返す。
// - 駅のホームの所（ホームの中心から ±55m）は、曲率に大きな重みをかけて直線にする。
// - 分岐する線は、分岐の区画で本線と同じ向きから出る（分岐器）。地図の端の線は、市外へまっすぐ出る。
// 状態は変えない。乱数は使わない（同じ区画の並びからは、いつも同じ線）。
import { TILE } from './config';
import { railChains, railNbrs, railWH, railCorner } from './railnet';

/** 在来線の本線の最小曲線半径（m）。省令の解釈基準で 160m 以上 */
export const R_MIN = 160;
/** 望ましい半径（在来線の幹線の相場は 300〜400m 以上） */
export const R_PREF = 300;
/** 分岐器のまわり（分岐の区画から 60m 以内）の最小半径。8〜10 番の分岐器の曲線の相場 */
export const R_TURNOUT = 100;
/** ホームのある所の最小半径（実務の目安 600m、望ましくは 1,000m 以上） */
export const R_PF = 600;
export const R_PF_PREF = 1000;
/** 点の間隔（m） */
export const STEP = 3;
/** ホームの半分の長さ（直線にする範囲。render/grades.ts の platformSpan の最大 50m に 5m の余裕） */
export const PF_HALF = 55;
/** 路盤の片側の幅（m）：単線・複線・複々線。render/rails.ts の桁・路盤（half + 1.1） */
export const formHalf = (lv: number) => lv >= 3 ? 10.7 : lv === 2 ? 6.3 : 4.1;
/** 用地の外の区画に入ってよい幅（m） */
const M_EDGE = 0.5;
const RHW = [0, 2.5, 5, 7.5];
const walkW = (ah: number) => ah >= 7 ? 3.5 : ah >= 4.5 ? 3.0 : 2.5;

/** 線路の形を決めるのに使う状態（GameState のほか、敷く前の「敷いたつもり」の状態も渡せるように関数で） */
export interface GeoSrc {
  rail: (i: number) => number; grade: (i: number) => number; kind: (i: number) => number;
  road: (i: number) => number; occ: (i: number) => number; wide: (i: number) => boolean;
  stations: { x: number; y: number; w: number; h: number }[];
}
export interface ChainGeo {
  /** 線の区画（端から順に） */
  tiles: number[]; kind: number;
  /** 端が地図の外へ続くか（ext）、分岐の区画か（jun） */
  extA: boolean; extB: boolean; junA: boolean; junB: boolean;
  /** 点（x, z の組）。約 STEP m おき */
  p: Float64Array; n: number; len: number;
  /** 点ごとの曲率（1/m。左＝法線 (−tz, tx) の側へ曲がるとき正） */
  kap: Float64Array;
  /** 点ごとの区画（いちばん近い線路の区画）と、ホームの範囲か */
  tile: Int32Array; pf: Uint8Array;
  /** 最小の曲線半径（m）。端の 9m は除く。直線は Infinity */
  minR: number; minAt: number;
  /** ホームの範囲の最小半径 */
  pfR: number;
  /** 路盤が用地の外へ出た最大の幅（m）。ふつう 0（古い保存データで角の区画に建物がある所などで出る） */
  over: number;
}

const LRU = new Map<string, ChainGeo>();
const LRU_MAX = 160;
/** 覚えておいた形を捨てる（テスト用） */
export function clearGeoCache() { LRU.clear(); }

/** 全部の線（線の種類ごと、分岐・端で区切った線）の形 */
export function railGeometry(src: GeoSrc, n: number): ChainGeo[] { return railGeometryNear(src, n); }
/** near の区画を含む線だけの形（線路を敷く判定・駅の置き場所の判定用。ほかの線は計算しない） */
export function railGeometryNear(src: GeoSrc, n: number, near?: Set<number>): ChainGeo[] {
  const [W, H] = railWH();
  const out: ChainGeo[] = [];
  const kinds = new Set<number>(); for (let i = 0; i < n; i++) if (src.rail(i) > 0) kinds.add(src.kind(i));
  for (const K of [...kinds].sort()) {
    const has = (i: number) => i >= 0 && i < n && src.rail(i) > 0 && src.kind(i) === K;
    const tiles: number[] = []; for (let i = 0; i < n; i++) if (has(i)) tiles.push(i);
    for (const ch of railChains(has, tiles)) {
      if (ch.length < 2 || (near && !ch.some(t => near.has(t)))) continue;
      out.push(chainGeo(src, has, ch, K, W, H));
    }
  }
  return out;
}

const onEdgeOf = (W: number, H: number) => (i: number) => { const x = i % W, y = (i / W) | 0; return x === 0 || y === 0 || x === W - 1 || y === H - 1; };

/** 1 本の線の形（同じ区画・同じまわりなら覚えておいた答えを返す） */
export function chainGeo(src: GeoSrc, has: (i: number) => boolean, ch: number[], K: number, W: number, H: number): ChainGeo {
  const onEdge = onEdgeOf(W, H), cen = (i: number): [number, number] => [(i % W + 0.5) * TILE, (((i / W) | 0) + 0.5) * TILE];
  // 地図の端の区画で終わる線は、地図の外まで延ばす（市外へ続く）。前の rails.ts と同じ決まり
  const ext = (end: number, nb: number): [number, number] | null => {
    if (!onEdge(ch[end])) return null;
    const [x, z] = cen(ch[end]), [px, pz] = cen(ch[nb]); let dx = x - px, dz = z - pz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const xx = ch[end] % W, yy = (ch[end] / W) | 0;
    const ox = xx === 0 ? -1 : xx === W - 1 ? 1 : 0, oz = yy === 0 ? -1 : yy === H - 1 ? 1 : 0;
    if (dx * ox + dz * oz < 0.3) { dx = ox || dx * 0.3; dz = oz || dz * 0.3; const l2 = Math.hypot(dx, dz) || 1; dx /= l2; dz /= l2; }
    return [x + dx * TILE * 0.9, z + dz * TILE * 0.9];
  };
  const ring = ch.length > 2 && ch[0] === ch[ch.length - 1];
  const ea = ring ? null : ext(0, 1), eb = ring ? null : ext(ch.length - 1, ch.length - 2);
  // 端の向き：市外へ出る線はその向き、分岐の区画では本線の向き（分岐器）、行き止まりは最初の 1 歩の向き
  const nbOf = (i: number) => railNbrs(has, i);
  const unit = (a: [number, number], b: [number, number]): [number, number] => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
  const leave = (node: number, next: number): { h: [number, number]; jun: boolean } => {
    const v0 = unit(cen(node), cen(next)), nb = nbOf(node);
    if (nb.length < 3) return { h: v0, jun: false };
    const vs = nb.map(j => unit(cen(node), cen(j)));
    for (let a = 0; a < vs.length; a++) for (let b = a + 1; b < vs.length; b++) {
      if (vs[a][0] * vs[b][0] + vs[a][1] * vs[b][1] > -0.7) continue;
      let ax = vs[a][0] - vs[b][0], az = vs[a][1] - vs[b][1]; const L = Math.hypot(ax, az) || 1; ax /= L; az /= L;
      return { h: ax * v0[0] + az * v0[1] >= 0 ? [ax, az] : [-ax, -az], jun: true };
    }
    return { h: v0, jun: true };
  };
  let hA: [number, number], hB: [number, number], junA = false, junB = false, pinA = true, pinB = true;
  if (ring) { hA = unit(cen(ch[ch.length - 2]), cen(ch[1])); hB = hA; }
  else {
    if (ea) hA = unit(ea, cen(ch[0])); else { const r = leave(ch[0], ch[1]); hA = r.h; junA = r.jun; pinA = r.jun; }
    if (eb) hB = unit(cen(ch[ch.length - 1]), eb); else { const r = leave(ch[ch.length - 1], ch[ch.length - 2]); hB = [-r.h[0], -r.h[1]]; junB = r.jun; pinB = r.jun; }
  }
  // 用地：線の区画（分岐の端では、まわり 2 区画の線路も）と、斜めの角の区画
  const U = new Set<number>(ch);
  for (const [end, jun] of [[ch[0], junA], [ch[ch.length - 1], junB]] as const) if (jun) {
    const x = end % W, y = (end / W) | 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && src.rail((yy) * W + xx) > 0) U.add(yy * W + xx); }
  }
  const hasU = (i: number) => U.has(i);
  const cls = new Map<number, number>(); // 0 用地（線路）・1 角の区画・2 そのほか
  for (const t of U) { const x = t % W, y = (t / W) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (cls.has(j)) continue; cls.set(j, U.has(j) ? 0 : railCorner(hasU, j) ? 1 : 2); } }
  // 駅：敷地の近く（線路の中心から 22m 以内）の点はホームの範囲（直線に）
  const sts = src.stations.map(b => [b.x * TILE, b.y * TILE, (b.x + b.w) * TILE, (b.y + b.h) * TILE]);
  // 覚えておいた答え（区画・高さ・水準・角の区画の建物と道路・駅・端の向きが同じなら同じ線）
  let key = K + '|' + (ea ? 'a' : '') + (eb ? 'b' : '') + (pinA ? 'p' : '') + (pinB ? 'q' : '') + '|' + hA[0].toFixed(3) + ',' + hA[1].toFixed(3) + ',' + hB[0].toFixed(3) + ',' + hB[1].toFixed(3) + '|';
  for (const t of ch) key += t + ':' + src.grade(t) + src.rail(t) + ',';
  for (const [t, c] of cls) if (c === 1) key += 'c' + t + (src.occ(t) ? 'o' : '') + (src.road(t) ? 'r' + src.road(t) + (src.wide(t) ? 'w' : '') : '');
  key += '|' + sts.filter(r => [...U].some(t => { const [x, z] = cen(t); return x > r[0] - 60 && x < r[2] + 60 && z > r[1] - 60 && z < r[3] + 60; })).map(r => r.join(',')).join(';');
  const hit = LRU.get(key);
  if (hit) { LRU.delete(key); LRU.set(key, hit); return hit; }

  // 用地の外：区画ごとの入ってはいけない長方形（[x0, z0, x1, z1]。区画ごとに 2 つまで）。線のまわりの格子に並べておく（速さのため）
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  for (const t of U) { const x = t % W, y = (t / W) | 0; bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
  bx0 = Math.max(0, bx0 - 3); by0 = Math.max(0, by0 - 3); bx1 = Math.min(W - 1, bx1 + 3); by1 = Math.min(H - 1, by1 + 3);
  const gw = bx1 - bx0 + 1, gh = by1 - by0 + 1, RC = [new Uint8Array(gw * gh), new Uint8Array(gw * gh)], RR = [new Float64Array(gw * gh * 8), new Float64Array(gw * gh * 8)];
  for (let ly = 0; ly < gh; ly++) for (let lx = 0; lx < gw; lx++) {
    const x = bx0 + lx, y = by0 + ly, t = y * W + x, c = cls.get(t) ?? 2, x0 = x * TILE, z0 = y * TILE, x1 = x0 + TILE, z1 = z0 + TILE, k = ly * gw + lx;
    for (const mode of [0, 1]) {
      const out: number[][] = [];
      if (c === 2 || (c === 1 && src.occ(t))) out.push([x0 + M_EDGE, z0 + M_EDGE, x1 - M_EDGE, z1 - M_EDGE]);
      else if (c === 1 && src.road(t) && mode === 0) {
        const r = src.road(t), rd = (a: number, b: number) => a >= 0 && b >= 0 && a < W && b < H && !!src.road(b * W + a);
        let ew = rd(x - 1, y) || rd(x + 1, y), ns = rd(x, y - 1) || rd(x, y + 1); if (!ew && !ns) ew = ns = true;
        const rh0 = src.wide(t) && r === 2 ? 7.5 : RHW[r] ?? 7.5, rh = rh0 + walkW(rh0), cx = x0 + TILE / 2, cz = z0 + TILE / 2;
        if (ew) out.push([x0, cz - rh, x1, cz + rh]);
        if (ns) out.push([cx - rh, z0, cx + rh, z1]);
      }
      RC[mode][k] = out.length; out.forEach((r, q) => RR[mode].set(r, k * 8 + q * 4));
    }
  }
  /** その点から、入ってはいけない所までの距離の 2 乗（地下は制限なし）。格子の外は空き（地図の外・遠く） */
  const clear2 = (x: number, z: number, mode: number): number => {
    if (mode === 2) return 1e4;
    const tx = Math.floor(x / TILE) - bx0, tz = Math.floor(z / TILE) - by0, C = RC[mode], Rr = RR[mode]; let best = 1e4;
    for (let dy = -1; dy <= 1; dy++) { const yy = tz + dy; if (yy < 0 || yy >= gh) continue;
      for (let dx = -1; dx <= 1; dx++) { const xx = tx + dx; if (xx < 0 || xx >= gw) continue; const k = yy * gw + xx, nr = C[k];
        for (let q = 0; q < nr; q++) { const o = k * 8 + q * 4, ddx = Math.max(Rr[o] - x, 0, x - Rr[o + 2]), ddz = Math.max(Rr[o + 1] - z, 0, z - Rr[o + 3]), d = ddx * ddx + ddz * ddz; if (d < best) best = d; } } }
    return best;
  };
  const clear = (x: number, z: number, mode: number) => Math.sqrt(clear2(x, z, mode));
  /** 横に動かせる範囲 [lo, hi]：法線上の直線と、入ってはいけない長方形を路盤の幅だけ太らせた形（角の丸い長方形）が交わる区間を除いた残りのうち、0 を含む区間 */
  const IV: number[] = [];
  const range2 = (x: number, z: number, nx: number, nz: number, hw: number, mode: number): [number, number] => {
    if (mode === 2) return [-22, 22];
    const MAX = 24; IV.length = 0;
    const tx = Math.floor(x / TILE) - bx0, tz = Math.floor(z / TILE) - by0, C = RC[mode], Rr = RR[mode];
    for (let dy = -2; dy <= 2; dy++) { const yy = tz + dy; if (yy < 0 || yy >= gh) continue;
      for (let dx = -2; dx <= 2; dx++) { const xx = tx + dx; if (xx < 0 || xx >= gw) continue; const k = yy * gw + xx, nr = C[k];
        for (let q = 0; q < nr; q++) { const o = k * 8 + q * 4, X0 = Rr[o], Z0 = Rr[o + 1], X1 = Rr[o + 2], Z1 = Rr[o + 3];
          let a = Infinity, b = -Infinity;
          for (let pc = 0; pc < 2; pc++) { // 横に太らせた長方形・縦に太らせた長方形
            const x0 = pc ? X0 : X0 - hw, x1 = pc ? X1 : X1 + hw, z0 = pc ? Z0 - hw : Z0, z1 = pc ? Z1 + hw : Z1; let t0 = -1e9, t1 = 1e9, okb = true;
            if (Math.abs(nx) < 1e-9) { if (x < x0 || x > x1) okb = false; } else { let u = (x0 - x) / nx, v = (x1 - x) / nx; if (u > v) { const w2 = u; u = v; v = w2; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
            if (okb) { if (Math.abs(nz) < 1e-9) { if (z < z0 || z > z1) okb = false; } else { let u = (z0 - z) / nz, v = (z1 - z) / nz; if (u > v) { const w2 = u; u = v; v = w2; } if (u > t0) t0 = u; if (v < t1) t1 = v; } }
            if (okb && t0 < t1) { if (t0 < a) a = t0; if (t1 > b) b = t1; } }
          for (let cc = 0; cc < 4; cc++) { const px = x - (cc & 1 ? X1 : X0), pz = z - (cc & 2 ? Z1 : Z0), bb = nx * px + nz * pz, dd = bb * bb - (px * px + pz * pz - hw * hw); if (dd > 0) { const r = Math.sqrt(dd); if (-bb - r < a) a = -bb - r; if (-bb + r > b) b = -bb + r; } }
          if (a < b && b > -MAX - 1 && a < MAX + 1) IV.push(a, b); } } }
    // 0 を含む空き区間
    let lo = -MAX, hi = MAX, inside = false;
    for (let q = 0; q < IV.length; q += 2) { const a = IV[q], b = IV[q + 1]; if (a <= 0 && b >= 0) { inside = true; break; } if (b < 0 && b > lo) lo = b; if (a > 0 && a < hi) hi = a; }
    if (!inside) return [lo, hi];
    // いまの位置が既にかかっている：区間をまとめて、いちばん近い空き区間へ
    const iv: [number, number][] = []; for (let q = 0; q < IV.length; q += 2) iv.push([IV[q], IV[q + 1]]); iv.sort((p, q) => p[0] - q[0]);
    const m: [number, number][] = []; for (const v of iv) { const last = m[m.length - 1]; if (last && v[0] <= last[1]) last[1] = Math.max(last[1], v[1]); else m.push([v[0], v[1]]); }
    const gaps: [number, number][] = []; let cur = -MAX; for (const v of m) { if (v[0] > cur) gaps.push([cur, Math.min(MAX, v[0])]); cur = Math.max(cur, v[1]); } if (cur < MAX) gaps.push([cur, MAX]);
    let best: [number, number] | null = null, bd = Infinity; for (const g of gaps) { if (g[1] - g[0] < 1e-6) continue; const d = g[0] > 0 ? g[0] : g[1] < 0 ? -g[1] : 0; if (d < bd) { bd = d; best = g; } }
    if (best) return best;
    return range(x, z, nx, nz, hw, mode, clear2);
  };
  /** 点のいちばん近い線の区画（その点の区画か、まわり 3×3 の線の区画のうち中心が近いもの） */
  const chainSet = new Set(ch);
  const nearTile = (x: number, z: number, fallback: number): number => {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE);
    if (tx >= 0 && tz >= 0 && tx < W && tz < H && chainSet.has(tz * W + tx)) return tz * W + tx;
    let bt = -1, bd = 1e18;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = tx + dx, yy = tz + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (!chainSet.has(j)) continue; const [cx, cz] = cen(j), d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; bt = j; } }
    return bt >= 0 ? bt : fallback;
  };

  // はじめの線：区画の中心を結ぶ折れ線（端の向きを守るため、端から少し進んだ点を足す）
  const poly: [number, number][] = ch.map(cen);
  if (ea) poly.unshift(ea);
  if (eb) poly.push(eb);
  if (!ring) {
    const a = poly[0], b = poly[poly.length - 1];
    const sa = Math.min(9, Math.hypot(poly[1][0] - a[0], poly[1][1] - a[1]) * 0.4), sb = Math.min(9, Math.hypot(poly[poly.length - 2][0] - b[0], poly[poly.length - 2][1] - b[1]) * 0.4);
    poly.splice(1, 0, [a[0] + hA[0] * sa, a[1] + hA[1] * sa]);
    poly.splice(poly.length - 1, 0, [b[0] - hB[0] * sb, b[1] - hB[1] * sb]);
  }
  let P = resample(poly.flat(), STEP);
  const tileOf = (P: Float64Array, N: number) => { const T = new Int32Array(N); let last = ch[0]; for (let j = 0; j < N; j++) { last = nearTile(P[j * 2], P[j * 2 + 1], last); T[j] = last; } return T; };
  // ならし（端の 2 点は動かさない）
  { const N = P.length / 2; for (let it = 0; it < 4; it++) { const Q = P.slice(); for (let j = 2; j < N - 2; j++) for (const c of [0, 1]) Q[j * 2 + c] = (P[(j - 2) * 2 + c] + P[(j - 1) * 2 + c] * 2 + P[j * 2 + c] * 2 + P[(j + 1) * 2 + c] * 2 + P[(j + 2) * 2 + c]) / 8; P = Q; } }
  const IT = 10;
  for (let it = 0; it < IT; it++) {
    P = resample(P, STEP); const N = P.length / 2; if (N < 7) break;
    const h = arcLen(P) / (N - 1);
    if (!ring && pinA) { P[2] = P[0] + hA[0] * h; P[3] = P[1] + hA[1] * h; }
    if (!ring && pinB) { P[(N - 2) * 2] = P[(N - 1) * 2] - hB[0] * h; P[(N - 2) * 2 + 1] = P[(N - 1) * 2 + 1] - hB[1] * h; }
    const T = tileOf(P, N), nx = new Float64Array(N), nz = new Float64Array(N), kr = new Float64Array(N);
    for (let j = 0; j < N; j++) { const a = Math.max(0, j - 1), b = Math.min(N - 1, j + 1); let tx = P[b * 2] - P[a * 2], tz = P[b * 2 + 1] - P[a * 2 + 1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; nx[j] = -tz; nz[j] = tx; }
    for (let j = 1; j < N - 1; j++) { const d1x = P[j * 2] - P[j * 2 - 2], d1z = P[j * 2 + 1] - P[j * 2 - 1], d2x = P[j * 2 + 2] - P[j * 2], d2z = P[j * 2 + 3] - P[j * 2 + 1]; kr[j] = Math.atan2(d1x * d2z - d1z * d2x, d1x * d2x + d1z * d2z) / h; }
    // 点ごとの重み（ホームは直線に）と、横に動かせる範囲
    const w = new Float64Array(N).fill(1), lo = new Float64Array(N), hi = new Float64Array(N);
    const pf = pfMask(P, N, h, sts); for (let j = 0; j < N; j++) if (pf[j]) w[j] = 400;
    for (let j = 0; j < N; j++) {
      const t = T[j], g = src.grade(t), mode = g === 2 ? 2 : g === 1 ? 1 : 0, hw = formHalf(src.rail(t));
      const [l, u] = range2(P[j * 2], P[j * 2 + 1], nx[j], nz[j], hw, mode);
      lo[j] = l; hi[j] = u;
    }
    const fix = [0, N - 1]; if (!ring && pinA) fix.push(1); if (!ring && pinB) fix.push(N - 2);
    const al = solveQP(N, h, kr, w, lo, hi, fix, ring);
    // 大きく動くときは全体を縮めて動かす（1 点ずつ切ると折れ目になる）
    let mx = 0; for (let j = 0; j < N; j++) mx = Math.max(mx, Math.abs(al[j]));
    const sc = Math.min(1, (it < 3 ? 8 : 16) / Math.max(1e-9, mx));
    for (let j = 0; j < N; j++) { P[j * 2] += al[j] * sc * nx[j]; P[j * 2 + 1] += al[j] * sc * nz[j]; }
  }
  P = resample(P, STEP);
  const N = P.length / 2, len = arcLen(P), h = len / Math.max(1, N - 1), T = tileOf(P, N);
  const kap = curvature(P, N, h), pf = pfMask(P, N, h, sts);
  let minR = Infinity, minAt = -1, pfR = Infinity, over = 0;
  const skip = Math.ceil(9 / h);
  for (let j = 0; j < N; j++) {
    const R = 1 / Math.max(1e-9, Math.abs(kap[j]));
    if (j >= skip && j < N - skip && R < minR) { minR = R; minAt = j; }
    if (pf[j] && R < pfR) pfR = R;
    const t = T[j], g = src.grade(t), mode = g === 2 ? 2 : g === 1 ? 1 : 0;
    if (mode !== 2) over = Math.max(over, formHalf(src.rail(t)) - clear(P[j * 2], P[j * 2 + 1], mode));
  }
  const geo: ChainGeo = { tiles: ch, kind: K, extA: !!ea, extB: !!eb, junA, junB, p: P, n: N, len, kap, tile: T, pf, minR, minAt, pfR, over: Math.max(0, over) };
  LRU.set(key, geo); if (LRU.size > LRU_MAX) LRU.delete(LRU.keys().next().value!);
  return geo;
}

/** ホームの範囲：駅の敷地にいちばん近い点（22m 以内）の前後 PF_HALF m */
function pfMask(P: Float64Array, N: number, h: number, sts: number[][]): Uint8Array {
  const pf = new Uint8Array(N);
  for (const r of sts) {
    let bj = -1, bd = 22;
    for (let j = 0; j < N; j++) { const x = P[j * 2], z = P[j * 2 + 1], d = Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3])) + 1e-4 * Math.hypot(x - (r[0] + r[2]) / 2, z - (r[1] + r[3]) / 2); if (d < bd) { bd = d; bj = j; } }
    if (bj < 0) continue;
    const k = Math.round(PF_HALF / h); for (let j = Math.max(0, bj - k); j <= Math.min(N - 1, bj + k); j++) pf[j] = 1;
  }
  return pf;
}

/** 横に動かせる範囲 [lo, hi]（m）。路盤の片側 hw が入ってはいけない所にかからない範囲。いまの位置が既にかかっていれば、いちばん近い入れる所 */
function range(x: number, z: number, nx: number, nz: number, hw: number, mode: number, clear2: (x: number, z: number, m: number) => number): [number, number] {
  if (mode === 2) return [-22, 22];
  const MAX = 24, h2 = hw * hw, ok = (t: number) => clear2(x + nx * t, z + nz * t, mode) >= h2;
  const edge = (t0: number, dir: number): number => { // t0 は入れる所。dir の向きに、入れなくなる手前まで
    let t = t0; while (Math.abs(t + dir) <= MAX && ok(t + dir)) t += dir;
    if (Math.abs(t + dir) > MAX) return t;
    let a = t, b = t + dir; for (let k = 0; k < 4; k++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m; } return a;
  };
  if (ok(0)) return [edge(0, -1), edge(0, 1)];
  let best = 0, bv = clear2(x, z, mode);
  for (let k = 1; k <= MAX; k++) for (const t of [k, -k]) { const v = clear2(x + nx * t, z + nz * t, mode); if (v >= h2) return t > 0 ? [t, edge(t, 1)] : [edge(t, -1), t]; if (v > bv) { bv = v; best = t; } }
  return [best, best];
}

/** 2 次計画：Σ w (κr + α″ + κr²α)² + λΣα² を、lo ≤ α ≤ hi・fix の点は 0 で最小に（帯行列の LDLᵀ と有効制約法） */
function solveQP(N: number, h: number, kr: Float64Array, w: Float64Array, lo: Float64Array, hi: Float64Array, fix: number[], ring: boolean): Float64Array {
  const LAM = 3e-7, MU = 1e5, PIN = 1e8, h2 = 1 / (h * h);
  const A0 = new Float64Array(N), A1 = new Float64Array(N), A2 = new Float64Array(N), B = new Float64Array(N);
  for (let j = 1; j < N - 1; j++) {
    const c = kr[j], g0 = h2, g1 = -2 * h2 + c * c, g2 = h2, ww = w[j];
    A0[j - 1] += ww * g0 * g0; A0[j] += ww * g1 * g1; A0[j + 1] += ww * g2 * g2;
    A1[j - 1] += ww * g0 * g1; A1[j] += ww * g1 * g2; A2[j - 1] += ww * g0 * g2;
    B[j - 1] -= ww * c * g0; B[j] -= ww * c * g1; B[j + 1] -= ww * c * g2;
  }
  for (let j = 0; j < N; j++) A0[j] += LAM;
  const fixed = new Uint8Array(N); for (const j of fix) if (j >= 0 && j < N) fixed[j] = 1;
  void ring;
  const act = new Float64Array(N).fill(NaN); // 有効な制約の値（NaN は無効）
  let x = new Float64Array(N);
  const d = new Float64Array(N), l1 = new Float64Array(N), l2 = new Float64Array(N), y = new Float64Array(N);
  let iter = 0;
  for (; iter < 40; iter++) {
    // 行列を組んで解く
    for (let j = 0; j < N; j++) {
      const pen = fixed[j] ? PIN : Number.isNaN(act[j]) ? 0 : MU, a0 = A0[j] + pen, bj = B[j] + (fixed[j] ? 0 : Number.isNaN(act[j]) ? 0 : MU * act[j]);
      const L2 = j >= 2 ? A2[j - 2] / d[j - 2] : 0, L1 = j >= 1 ? (A1[j - 1] - (j >= 2 ? L2 * d[j - 2] * l1[j - 1] : 0)) / d[j - 1] : 0;
      l1[j] = L1; l2[j] = L2; d[j] = a0 - L1 * L1 * (j >= 1 ? d[j - 1] : 0) - L2 * L2 * (j >= 2 ? d[j - 2] : 0);
      y[j] = bj - L1 * (j >= 1 ? y[j - 1] : 0) - L2 * (j >= 2 ? y[j - 2] : 0);
    }
    x = new Float64Array(N);
    for (let j = N - 1; j >= 0; j--) x[j] = y[j] / d[j] - (j + 1 < N ? l1[j + 1] * x[j + 1] : 0) - (j + 2 < N ? l2[j + 2] * x[j + 2] : 0);
    // 制約の出し入れ
    let changed = false;
    for (let j = 0; j < N; j++) {
      if (fixed[j]) continue;
      if (Number.isNaN(act[j])) {
        if (x[j] > hi[j] + 1e-3) { act[j] = hi[j]; changed = true; } else if (x[j] < lo[j] - 1e-3) { act[j] = lo[j]; changed = true; }
      } else if (hi[j] - lo[j] > 1e-6) {
        // 勾配の向き：上の限界で、下へ行きたい（勾配が正）なら外す。下の限界で上へ行きたいなら外す
        const gj = A0[j] * x[j] + (j >= 1 ? A1[j - 1] * x[j - 1] : 0) + (j + 1 < N ? A1[j] * x[j + 1] : 0) + (j >= 2 ? A2[j - 2] * x[j - 2] : 0) + (j + 2 < N ? A2[j] * x[j + 2] : 0) - B[j];
        const atHi = act[j] === hi[j];
        if ((atHi && gj > 1e-12) || (!atHi && gj < -1e-12)) { act[j] = NaN; changed = true; }
      }
    }
    if (!changed) break;
  }
  for (let j = 0; j < N; j++) if (fixed[j]) x[j] = 0;
  return x;
}

function arcLen(P: Float64Array | number[]): number { let L = 0; for (let j = 2; j < P.length; j += 2) L += Math.hypot(P[j] - P[j - 2], P[j + 1] - P[j - 1]); return L; }
/** 折れ線（x, z の組）を、ほぼ step m おきの点に並べ直す（端は動かさない） */
export function resample(P: Float64Array | number[], step: number): Float64Array {
  const M = P.length / 2, cum = new Float64Array(M); for (let j = 1; j < M; j++) cum[j] = cum[j - 1] + Math.hypot(P[j * 2] - P[j * 2 - 2], P[j * 2 + 1] - P[j * 2 - 1]);
  const len = cum[M - 1], N = Math.max(2, Math.round(len / step) + 1), out = new Float64Array(N * 2);
  let k = 0;
  for (let j = 0; j < N; j++) {
    const s = len * j / (N - 1); while (k < M - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / ((cum[k + 1] - cum[k]) || 1);
    out[j * 2] = P[k * 2] + (P[k * 2 + 2] - P[k * 2]) * t; out[j * 2 + 1] = P[k * 2 + 1] + (P[k * 2 + 3] - P[k * 2 + 1]) * t;
  }
  return out;
}
/** 点ごとの曲率（約 12m 前後の 3 点を通る円。左へ曲がると正） */
export function curvature(P: Float64Array, N: number, h: number): Float64Array {
  const k = Math.max(1, Math.round(12 / Math.max(0.5, h))), out = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    const a = Math.max(0, j - k), b = Math.min(N - 1, j + k); if (b - a < 2) continue;
    const ax = P[a * 2], az = P[a * 2 + 1], bx = P[j * 2], bz = P[j * 2 + 1], cx = P[b * 2], cz = P[b * 2 + 1];
    const A = Math.hypot(bx - ax, bz - az), Bc = Math.hypot(cx - bx, cz - bz), C = Math.hypot(cx - ax, cz - az), cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    out[j] = A * Bc * C > 1e-9 ? 2 * cr / (A * Bc * C) : 0;
  }
  return out;
}

/** GameState（または敷いたつもりの状態）から GeoSrc を作る */
export function geoSrc(s: { rail?: number[]; railGrade?: number[]; railKind?: number[]; road: number[]; occ: number[]; wide?: number[]; buildings: { kind: string; x: number; y: number; w: number; h: number; status: string }[] },
  add?: { tiles: Set<number>; level: number; grade: number | ((i: number) => number) }): GeoSrc {
  const R = s.rail ?? [], G = s.railGrade ?? [], KD = s.railKind, wide = new Set(s.wide ?? []), ag = add?.grade;
  return {
    rail: i => (R[i] ?? 0) || (add?.tiles.has(i) ? add.level : 0),
    grade: i => (R[i] ? G[i] ?? 0 : add?.tiles.has(i) ? (typeof ag === 'function' ? ag(i) : ag ?? 0) : 0),
    kind: i => (R[i] ? KD?.[i] ?? 0 : 0),
    road: i => s.road[i] ?? 0, occ: i => s.occ[i] ?? 0, wide: i => wide.has(i),
    stations: s.buildings.filter(b => b.kind === 'station').map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
  };
}

/** 曲線の点検：基準より急な曲線（区画・半径）。分岐のまわり 60m は R_TURNOUT、ほかは R_MIN。near を渡すと、その区画から 3 区画以内の点だけを見る */
export function tightCurves(geos: ChainGeo[], W: number, near?: Set<number>): { tile: number; r: number; pf: boolean }[] {
  const out: { tile: number; r: number; pf: boolean }[] = [];
  const close = (t: number) => { if (!near) return true; const x = t % W, y = (t / W) | 0; for (const q of near) if (Math.max(Math.abs(q % W - x), Math.abs(((q / W) | 0) - y)) <= 3) return true; return false; };
  for (const g of geos) {
    const h = g.len / Math.max(1, g.n - 1), skip = Math.ceil(9 / h), jz = Math.round(60 / h);
    let worst = Infinity, wt = -1, wpf = false;
    for (let j = skip; j < g.n - skip; j++) {
      const R = 1 / Math.max(1e-9, Math.abs(g.kap[j])), lim = g.pf[j] ? R_PF : (g.junA && j < jz) || (g.junB && j > g.n - 1 - jz) ? R_TURNOUT : R_MIN;
      if (R >= lim || !close(g.tile[j])) continue;
      if (R / lim < worst) { worst = R / lim; wt = j; wpf = !!g.pf[j]; }
    }
    if (wt >= 0) out.push({ tile: g.tile[wt], r: Math.round(1 / Math.max(1e-9, Math.abs(g.kap[wt]))), pf: wpf });
  }
  return out;
}

/** 線路の区画を変えた後（足した区画 add）の、急な曲線の理由（なければ ''）。actions.ts の planRail が使う */
export function curveError(geos: ChainGeo[], W: number, add: Set<number>): string {
  const bad = tightCurves(geos.filter(g => g.kind === 0 && g.tiles.some(t => add.has(t))), W, add);
  if (!bad.length) return '';
  const b = bad.sort((a, c) => a.r - c.r)[0];
  if (b.pf) return `駅のホームの所が曲線になります（半径 約 ${b.r}m。ホームは直線か半径 ${R_PF}m 以上に）`;
  return `急なカーブになります（半径 約 ${b.r}m。在来線は半径 ${R_MIN}m 以上：90 度曲がるには斜めの区間を 5 区画ほど、前後もまっすぐ 4 区画ほど。S 字は間にまっすぐ 7 区画ほど）`;
}

/** 駅の置き場所の点検：駅の敷地（x, y, w, h）に面した線のホームの所の最小半径。線がなければ Infinity */
export function stationCurveR(s: Parameters<typeof geoSrc>[0], x: number, y: number, w: number, h: number): number {
  const [W, H] = railWH(), src = geoSrc(s), near = new Set<number>();
  src.stations.push({ x, y, w, h });
  for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && src.rail(yy * W + xx) && !src.kind(yy * W + xx)) near.add(yy * W + xx); }
  if (!near.size) return Infinity;
  let r = Infinity; for (const g of railGeometryNear(src, W * H, near)) if (g.kind === 0) r = Math.min(r, g.pfR);
  return r;
}

/** 新しい線（区画 tiles・高さ grade、単線）と新駅（3×1 の左上）を足したときの、急な曲線の理由（なければ ''）。鉄道会社の新線・オートの延伸が使う */
export function planCurveError(s: Parameters<typeof geoSrc>[0], tiles: number[], grade: number[], sites: [number, number][]): string {
  const [W, H] = railWH(), add = new Set(tiles), gm = new Map(tiles.map((t, k) => [t, grade[k] ?? 0] as const));
  const src = geoSrc(s, { tiles: add, level: 1, grade: i => gm.get(i) ?? 0 });
  for (const [x, y] of sites) src.stations.push({ x, y, w: 3, h: 1 });
  return curveError(railGeometryNear(src, W * H, add), W, add);
}
