// 登山道の経路探索（ダイクストラ法）とコースタイム、おすすめのコース
import { tobler } from './body.ts';
import { nearestTrail, type Place, type Terrain } from './terrain.ts';

export interface RoutePt {
  x: number;
  z: number;
  y: number;
  /** 起点からの距離（m） */
  s: number;
  /** 経路網の点の番号 */
  node: number;
}

export interface Route {
  pts: RoutePt[];
  length: number;
  up: number;
  down: number;
  /** コースタイム（時間、休憩を除く） */
  hours: number;
  /** 立ち寄る地点（出発・経由・到着） */
  stops: Place[];
  /** 各地点の pts での位置 */
  stopIdx: number[];
  /** 各地点に着くまでのコースタイム（時間、出発から） */
  stopH: number[];
  /** 雪で延びる前の、雪のない時期のコースタイム（冬・残雪期だけ。hours・stopH は雪で延びた見込み） */
  dryH?: number[];
}

/** 区間を歩くのにかかる時間（秒）。標準的な登山者の目安（休憩を除く） */
export function edgeSeconds(dist: number, dh: number, chain: boolean, road: boolean): number {
  const g = dh / Math.max(dist, 0.1);
  let v = (tobler(g) / 3.6) * 0.72;
  if (chain) v *= 0.55;
  if (road) v *= 1.15;
  return dist / Math.max(v, 0.05);
}

export class Heap {
  ids: number[] = [];
  keys: number[] = [];
  get size() { return this.ids.length; }
  push(id: number, k: number) {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id); keys.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      ids[i] = ids[p]; keys[i] = keys[p];
      i = p;
    }
    ids[i] = id; keys[i] = k;
  }
  pop(): number {
    const { ids, keys } = this;
    const top = ids[0];
    const lid = ids.pop()!, lk = keys.pop()!;
    const n = ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mk = lk;
        if (l < n && keys[l] < mk) { m = l; mk = keys[l]; }
        if (r < n && keys[r] < mk) { m = r; mk = keys[r]; }
        if (m === i) break;
        ids[i] = ids[m]; keys[i] = keys[m];
        i = m;
      }
      ids[i] = lid; keys[i] = lk;
    }
    return top;
  }
}

/** 点の近くの経路網の点 */
export function nearestNode(t: Terrain, x: number, z: number): number {
  const hit = nearestTrail(t, x, z);
  return hit.trail.node0 + hit.index;
}

/** 経路網の隣り合う点 */
export function neighbors(t: Terrain, k: number, out: number[] = []): number[] {
  out.length = 0;
  const g = t.graph;
  const tr = t.trails[g.trail[k]];
  const pi = g.pt[k];
  if (pi > 0) out.push(k - 1);
  if (pi < tr.pts.length - 1) out.push(k + 1);
  const l = g.links.get(k);
  if (l) out.push(...l);
  return out;
}

export function edgeCost(t: Terrain, a: number, b: number): number {
  const g = t.graph;
  const dist = Math.hypot(g.x[b] - g.x[a], g.z[b] - g.z[a]);
  const tr = t.trails[g.trail[b]];
  const p = tr.pts[g.pt[b]];
  const sec = edgeSeconds(Math.max(dist, 0.5), g.y[b] - g.y[a], p.chain, tr.kind !== 'path');
  // 一方通行（槍の穂先の登り専用・下り専用）を逆に通るのは、ほかに道がないときだけ
  return tr.oneway && g.trail[a] === g.trail[b] && g.pt[b] < g.pt[a] ? sec * 40 + 600 : sec;
}

/** 地形データの範囲の外（歩けない）を通る道は、ほかに道がないときだけ使う */
export function outsideCost(t: Terrain, k: number): number {
  const g = t.graph, m = 4;
  const out = Math.max(m - g.x[k], g.x[k] - (t.width - m), m - g.z[k], g.z[k] - (t.depth - m), 0);
  return out > 0 ? 3600 + out * 60 : 0;
}

/** 2 点の間の最短（時間）の経路。blocked の点は通らない */
export function shortestNodes(t: Terrain, from: number, to: number, blocked?: (k: number) => boolean): number[] | null {
  const g = t.graph;
  const dist = new Float64Array(g.n).fill(Infinity);
  const prev = new Int32Array(g.n).fill(-1);
  const heap = new Heap();
  dist[from] = 0;
  heap.push(from, 0);
  const nb: number[] = [];
  while (heap.size) {
    const k = heap.pop();
    if (k === to) break;
    const dk = dist[k];
    for (const j of neighbors(t, k, nb)) {
      if (blocked && blocked(j)) continue;
      const d = dk + edgeCost(t, k, j) + outsideCost(t, j);
      if (d < dist[j]) {
        dist[j] = d;
        prev[j] = k;
        heap.push(j, d);
      }
    }
  }
  if (from !== to && prev[to] < 0) return null;
  const out: number[] = [];
  for (let k = to; k >= 0; k = prev[k]) {
    out.push(k);
    if (k === from) break;
  }
  return out.reverse();
}

/** 地点を順にたどる経路 */
export function planRoute(t: Terrain, stops: Place[], blocked?: (k: number) => boolean): Route | null {
  const nodes: number[] = [];
  const stopIdx: number[] = [];
  for (let i = 0; i < stops.length; i++) {
    const at = stops[i].tops?.[0] ?? stops[i], n = nearestNode(t, at.x, at.z);
    if (i === 0) { nodes.push(n); stopIdx.push(0); continue; }
    const leg = shortestNodes(t, nodes[nodes.length - 1], n, blocked);
    if (!leg) return null;
    nodes.push(...leg.slice(1));
    stopIdx.push(nodes.length - 1);
  }
  return routeFromNodes(t, nodes, stops, stopIdx);
}

export function routeFromNodes(t: Terrain, nodes: number[], stops: Place[], stopIdx: number[]): Route {
  const g = t.graph;
  const pts: RoutePt[] = [];
  let s = 0, up = 0, down = 0, sec = 0;
  const secAt: number[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const k = nodes[i];
    if (i > 0) {
      const j = nodes[i - 1];
      s += Math.hypot(g.x[k] - g.x[j], g.z[k] - g.z[j]);
      const dh = g.y[k] - g.y[j];
      if (dh > 0) up += dh; else down -= dh;
      sec += edgeCost(t, j, k);
    }
    pts.push({ x: g.x[k], z: g.z[k], y: g.y[k], s, node: k });
    secAt.push(sec);
  }
  return { pts, length: s, up, down, hours: sec / 3600, stops, stopIdx, stopH: stopIdx.map((i) => (secAt[i] ?? sec) / 3600) };
}

/** 経路の上で、点 (x, z) にいちばん近い位置（i の前後 win 点だけ探す） */
export function progressOn(r: Route, x: number, z: number, near = -1, win = 80): { i: number; d: number } {
  let best = { i: 0, d: Infinity };
  const a = near < 0 ? 0 : Math.max(0, near - win), b = near < 0 ? r.pts.length - 1 : Math.min(r.pts.length - 1, near + win);
  for (let i = a; i <= b; i++) {
    const d = Math.hypot(r.pts[i].x - x, r.pts[i].z - z);
    if (d < best.d) best = { i, d };
  }
  return best;
}

/** 点から線分までの距離 */
function segDist(r: Route, j: number, x: number, z: number): number {
  const a = r.pts[j], b = r.pts[Math.min(r.pts.length - 1, j + 1)];
  const ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez;
  const u = L2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / L2)) : 0;
  return Math.hypot(a.x + ex * u - x, a.z + ez * u - z);
}

/**
 * 経路の上の進みを更新する（後戻りしない）。次の点に着いたら進め、角を近道したときは前方の近い区間へ移る。
 * 行って戻る道でも、戻りの区間へ飛ばない
 */
export function advanceProgress(r: Route, x: number, z: number, idx: number, y?: number): number {
  const P = r.pts, n = P.length;
  // ハシゴの上（下）の端のように高さが大きく違う点は、水平に近くても着いたことにしない
  // ハシゴ（水平の 2 倍より大きく、2.5 m より高く上下する区間）の向こうの端は、高さが 2.5 m 以上違えば通ったことにしない
  // （短いハシゴの上に立つと、下の端もその先の点も 2.5 m 以内に入るので、ハシゴを下りる前に先へ進んでしまう）
  const level = (j: number) => {
    if (y === undefined) return true;
    const dy = Math.abs(P[j].y - y);
    if (dy >= 6) return false;
    if (dy <= 2.5 || j === 0) return true;
    const sy = Math.abs(P[j].y - P[j - 1].y);
    return !(sy > 2.5 && sy > 2 * Math.hypot(P[j].x - P[j - 1].x, P[j].z - P[j - 1].z));
  };
  let i = Math.max(0, Math.min(n - 1, idx));
  while (i < n - 1 && Math.hypot(P[i + 1].x - x, P[i + 1].z - z) < 2.5 && level(i + 1)) i++;
  if (i >= n - 1) return n - 1;
  // 山頂は、その点まで行ってから先へ進む（槍ヶ岳の頂上のように、ハシゴの出口のすぐ横を下りの道が通っていても、
  // 近くの帰り道へ飛び移って山頂の岩場を踏まずに引き返さない）
  let cap = n - 1;
  r.stops.forEach((q, k) => { if (q.kind === 'peak' && r.stopIdx[k] > i && r.stopIdx[k] < cap) cap = r.stopIdx[k]; });
  const here = segDist(r, i, x, z);
  // 往復（ピストン）では同じ道を戻るので、帰り道の点が近くに来る。
  // 歩いた分（今の点からの直線距離）より道のりがずっと先の点には飛ばない
  const i0 = i, s0 = P[i0].s, reach = Math.hypot(P[i0].x - x, P[i0].z - z);
  const ok = (j: number, slack: number) => P[j].s - s0 <= reach * 1.6 + slack;
  let best = { j: i, d: here - 0.75 };
  for (let j = i + 1; j < Math.min(n - 1, i + 24, cap); j++) {
    if (!ok(j, 8)) break;
    const d = segDist(r, j, x, z);
    if (d < best.d) best = { j, d };
  }
  i = best.j;
  if (here > 25) {
    // 大きく外れた：前方 600 m の中で近い点を探す
    let far = { j: i, d: here };
    for (let j = i; j < Math.min(n - 1, i + 120, cap); j++) {
      if (!ok(j, 60)) break;
      const d = segDist(r, j, x, z);
      if (d < far.d) far = { j, d };
    }
    i = far.j;
  }
  return i;
}

export const hm = (h: number) => {
  const m = Math.round(h * 60);
  return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`;
};
