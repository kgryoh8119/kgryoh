// 山行記録をゲームの道に当てはめる（ルート・立ち寄った所・時刻）。「あの日の自分」は、当てはめた道の上を記録の時刻どおりに歩く
import type { Gpx, GpxPt } from './gpx.ts';
import { jst } from './gpx.ts';
import { nearestNode, progressOn, routeFromNodes, shortestNodes, type Route } from './route.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';
import { nearestTrail, type Place, type Terrain } from './terrain.ts';

export interface Ghost {
  route: Route;
  /** 時刻（出発の日の 0 時からの時間）と、道の上の位置（m）。どちらも増えるだけ */
  key: [h: number, s: number][];
  /** 記録に時刻がなく、コースタイムで歩かせている */
  noTime: boolean;
  /** 記録の日付（あれば） */
  date: string;
}
export interface TrackFit {
  route: Route;
  ghost: Ghost;
  startHour: number;
  nights: number;
  /** 立った山頂 */
  peaks: string[];
  /** 記録の点のうち、ゲームの道から 60 m 以内の割合 */
  onTrail: number;
  /** 登山口まで・下山口まで道をつないだ */
  joined: { start: boolean; end: boolean };
}

const NEAR = 60;

export function fitTrack(t: Terrain, g: Gpx): TrackFit | { why: string } {
  const M = t.meta, xz = (p: GpxPt) => ({ x: (p[1] - M.lonW) * M.mLon, z: (M.latN - p[0]) * M.mLat, t: p[3] });
  const P = g.pts.map(xz).filter((p) => p.x > 8 && p.z > 8 && p.x < t.width - 8 && p.z < t.depth - 8);
  if (P.length < 2) return { why: 'この山域の地図に入っていない記録です' };
  // 道のりに沿った 40 m ごとの点で、近い道を拾う
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  if (cum[cum.length - 1] < 300) return { why: '歩いた距離が短すぎます（300 m より長い記録を選んでください）' };
  let hit = 0;
  const pick: { i: number; node: number }[] = [];
  let next = 0;
  for (let i = 0; i < P.length; i++) {
    const last = i === P.length - 1;
    const q = nearestTrail(t, P[i].x, P[i].z), ok = Math.hypot(q.pt.x - P[i].x, q.pt.z - P[i].z) < NEAR;
    if (ok) hit++;
    if ((cum[i] >= next || last) && ok) { pick.push({ i, node: q.trail.node0 + q.index }); next = cum[i] + 90; }
  }
  if (pick.length < 2) return { why: 'ゲームにある登山道から離れた記録です（道を歩いた記録を選んでください）' };
  // 立ち寄った所：近くを通ったとき、いちばん近づいた点
  const visits: { p: Place; i: number }[] = [];
  const names = new Set<string>();
  for (const p of t.places) {
    if (p.kind !== 'peak' && p.kind !== 'hut' && p.kind !== 'trailhead') continue;
    if (names.has(p.name)) continue;
    names.add(p.name);
    const r = p.kind === 'peak' ? 55 : 80;
    let bi = -1, bd = r, away = true;
    const put = () => { if (bi >= 0) visits.push({ p, i: bi }); bi = -1; bd = r; };
    for (let i = 0; i < P.length; i++) {
      const d = Math.min(...(p.tops ?? [p]).map((q) => Math.hypot(P[i].x - q.x, P[i].z - q.z)));
      if (d < bd && (away || bi >= 0)) { bd = d; bi = i; away = false; }
      if (d > 250) { put(); away = true; }
    }
    put();
  }
  visits.sort((a, b) => a.i - b.i);
  // 山頂は、頂上の点まで行かせる
  const via = [...pick, ...visits.filter((v) => v.p.kind === 'peak').map((v) => { const q = (v.p.tops ?? [v.p]).reduce((a, b) => (Math.hypot(P[v.i].x - b.x, P[v.i].z - b.z) < Math.hypot(P[v.i].x - a.x, P[v.i].z - a.z) ? b : a)); return { i: v.i, node: nearestNode(t, q.x, q.z), top: true }; })].sort((a, b) => a.i - b.i) as { i: number; node: number; top?: boolean }[];
  const G = t.graph, tops = new Set(via.filter((v) => v.top).map((v) => v.node));
  const nodes = [via[0].node];
  let from = via[0];
  for (const v of via.slice(1)) {
    const a = nodes[nodes.length - 1];
    if (v.node === a) { from = v; continue; }
    const leg = shortestNodes(t, a, v.node);
    if (!leg) continue;
    let len = 0;
    for (let k = 1; k < leg.length; k++) len += Math.hypot(G.x[leg[k]] - G.x[leg[k - 1]], G.z[leg[k]] - G.z[leg[k - 1]]);
    // となりの道を拾ってしまった点：実際に歩いた長さよりずっと遠回りになるなら使わない
    if (!v.top && len > (cum[v.i] - cum[from.i]) * 2.2 + 150) continue;
    nodes.push(...leg.slice(1));
    from = v;
  }
  // 記録の揺れでできた、短い行き止まりへの寄り道を消す（山頂への往復は残す）
  const trim = () => {
    const out: number[] = [];
    let did = false;
    for (let i = 0; i < nodes.length; i++) {
      const k = nodes[i];
      if (out.length >= 2 && out[out.length - 2] === k && !tops.has(out[out.length - 1])) {
        let j = 1, len = 0;
        while (out.length - 1 - j >= 0 && i - 1 + j < nodes.length && out[out.length - 1 - j] === nodes[i - 1 + j]) {
          len += Math.hypot(G.x[nodes[i - 1 + j]] - G.x[nodes[i - 2 + j]], G.z[nodes[i - 1 + j]] - G.z[nodes[i - 2 + j]]); j++;
        }
        if (len < 130) { out.pop(); did = true; continue; }
      }
      out.push(k);
    }
    nodes.splice(0, nodes.length, ...out);
    return did;
  };
  for (let n = 0; n < 40 && trim(); n++);
  // 登山口・下山口まで、道をつなぐ
  const heads = t.places.filter((p) => p.kind === 'trailhead');
  const end = (at: number, x: number, z: number): { p: Place; leg: number[]; far: boolean } | null => {
    const by = heads.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) })).sort((a, b) => a.d - b.d);
    if (!by.length) return null;
    let best: { p: Place; leg: number[]; len: number } | null = null;
    for (const h of by.slice(0, by[0].d < 200 ? 1 : 4)) {
      const leg = shortestNodes(t, at, nearestNode(t, h.p.x, h.p.z));
      if (!leg) continue;
      let len = 0;
      for (let k = 1; k < leg.length; k++) len += Math.hypot(G.x[leg[k]] - G.x[leg[k - 1]], G.z[leg[k]] - G.z[leg[k - 1]]);
      if (!best || len < best.len) best = { p: h.p, leg, len };
    }
    return best && { p: best.p, leg: best.leg, far: best.len > 250 };
  };
  const a = end(nodes[0], P[0].x, P[0].z), b = end(nodes[nodes.length - 1], P[P.length - 1].x, P[P.length - 1].z);
  if (!a || !b) return { why: '登山口につながる道が見つかりません' };
  const pre = [...a.leg].reverse().slice(0, -1), all = [...pre, ...nodes, ...b.leg.slice(1)];
  // 立ち寄った所を、道の上の順に並べる
  const bare = routeFromNodes(t, all, [], []), n = all.length;
  const at = follow(bare, P, cum, pre.length);
  const stops: Place[] = [a.p], idx = [0];
  for (const v of visits) {
    let i = progressOn(bare, v.p.x, v.p.z, at[v.i], 60).i;
    i = Math.max(i, idx[idx.length - 1]);
    if (v.p === stops[stops.length - 1] || i <= 0 || i >= n - 1 || (v.p.kind === 'trailhead' && (v.p === b.p && n - 1 - i < 40))) continue;
    stops.push(v.p); idx.push(i);
  }
  stops.push(b.p); idx.push(n - 1);
  const route = routeFromNodes(t, all, stops, idx);
  // 時刻
  const timed = P[0].t !== null, J = timed ? jst(P[0].t!) : null, last = timed ? jst(P[P.length - 1].t!) : null;
  const k: [number, number][] = [];
  if (J) {
    P.forEach((p, i) => { const h = (p.t! - J.day0) / 3600e3, s = bare.pts[at[i]].s; const q = k[k.length - 1]; if (!q || (h > q[0] && (s > q[1] + 2 || i === P.length - 1 || h - q[0] > 0.05))) k.push([h, Math.max(s, q?.[1] ?? 0)]); });
    // 下山口までの残りは、コースタイムで歩く
    const s1 = k[k.length - 1][1];
    if (route.length - s1 > 30) k.push([k[k.length - 1][0] + ((route.length - s1) / route.length) * route.hours, route.length]);
  } else {
    route.stopIdx.forEach((i, q) => { const e: [number, number] = [6 + route.stopH[q], route.pts[i].s]; if (!k.length || e[1] > k[k.length - 1][1]) k.push(e); });
  }
  return {
    route, startHour: J ? Math.floor(J.hour * 12) / 12 : 6, nights: J && last ? Math.min(6, Math.round((last.day0 - J.day0) / 86400e3)) : 0,
    peaks: [...new Set(visits.filter((v) => v.p.kind === 'peak').map((v) => v.p.name))], onTrail: hit / P.length, joined: { start: a.far, end: b.far },
    ghost: { route, key: k, noTime: !J, date: J ? `${J.y}年${J.m}月${J.d}日` : '' },
  };
}

/** 記録の点を順に、道の上の位置へ。道の上を後戻りしない並べ方のうち、ずれの合計がいちばん小さいもの（往復の道でも、行きと帰りを取りちがえない） */
function follow(r: Route, P: { x: number; z: number }[], cum: number[], i0: number) {
  // 10 m ごと（長い記録では全体で 2000 点まで）の点で決めて、あいだは順に割りふる
  const gap = Math.max(10, cum[cum.length - 1] / 2000), use = [0];
  for (let k = 1; k < P.length; k++) if (cum[k] - cum[use[use.length - 1]] >= gap || k === P.length - 1) use.push(k);
  const R = r.pts, n = R.length - i0, m = use.length, from = new Uint16Array(m * n);
  let C = new Float64Array(n);
  for (let a = 0; a < m; a++) {
    const p = P[use[a]], D = new Float64Array(n);
    let lo = 0;
    for (let j = 0; j < n; j++) {
      if (C[j] < C[lo]) lo = j;
      const q = R[i0 + j], d = Math.min(150, Math.hypot(q.x - p.x, q.z - p.z));
      from[a * n + j] = lo; D[j] = C[lo] + d * d;
    }
    C = D;
  }
  let j = 0;
  for (let q = 1; q < n; q++) if (C[q] < C[j]) j = q;
  const got = new Array<number>(m);
  for (let a = m - 1; a >= 0; a--) { got[a] = i0 + j; j = from[a * n + j]; }
  const at: number[] = [];
  for (let k = 0, a = 0; k < P.length; k++) {
    while (a < m - 1 && use[a + 1] <= k) a++;
    const f = a < m - 1 ? (cum[k] - cum[use[a]]) / (cum[use[a + 1]] - cum[use[a]] || 1) : 0;
    at.push(Math.round(got[a] + ((got[a + 1] ?? got[a]) - got[a]) * f));
  }
  return at;
}

/** 時刻 h（出発の日の 0 時から）に、道の上のどこにいるか（m） */
export function ghostS(g: Ghost, h: number): number {
  const K = g.key;
  if (h <= K[0][0]) return K[0][1];
  let a = 0, b = K.length - 1;
  if (h >= K[b][0]) return K[b][1];
  while (b - a > 1) { const m = (a + b) >> 1; if (K[m][0] <= h) a = m; else b = m; }
  return K[a][1] + ((K[b][1] - K[a][1]) * (h - K[a][0])) / (K[b][0] - K[a][0]);
}
/** 道の上の位置 s（m）に、はじめて着いた時刻 */
export function ghostH(g: Ghost, s: number): number {
  const K = g.key;
  for (let i = 0; i < K.length; i++) if (K[i][1] >= s) {
    if (!i || K[i][1] === K[i - 1][1]) return K[i][0];
    return K[i - 1][0] + ((K[i][0] - K[i - 1][0]) * (s - K[i - 1][1])) / (K[i][1] - K[i - 1][1]);
  }
  return K[K.length - 1][0];
}
export function ghostPose(g: Ghost, h: number): { x: number; z: number; heading: number; moving: boolean; done: boolean } {
  const s = ghostS(g, h), P = g.route.pts;
  let a = 0, b = P.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (P[m].s <= s) a = m; else b = m; }
  const u = (s - P[a].s) / (P[b].s - P[a].s || 1);
  return { x: P[a].x + (P[b].x - P[a].x) * u, z: P[a].z + (P[b].z - P[a].z) * u, heading: Math.atan2(P[b].x - P[a].x, P[b].z - P[a].z),
    moving: ghostS(g, h + 1 / 120) - s > 1, done: h >= g.key[g.key.length - 1][0] };
}

/** 自分の、記録の道の上での位置（m）。道から離れているときは null */
export function myS(s: GameState): number | null {
  const g = s.ghost;
  if (!g || !s.route) return null;
  if (s.route === g.route) return g.route.pts[s.routeIdx]?.s ?? null;
  const q = progressOn(g.route, s.player.x, s.player.z);
  return q.d < 60 ? g.route.pts[q.i].s : null;
}
/** あの日の自分との差（分）。プラスなら、今の自分が早い */
export function ghostLead(s: GameState): number | null {
  const m = myS(s);
  return m === null ? null : Math.round((ghostH(s.ghost!, m) - s.hours) * 60);
}
export const leadText = (min: number) => (Math.abs(min) < 3 ? 'あの日の自分とほぼ同じ' : `あの日の自分より ${Math.abs(min) >= 60 ? `${Math.floor(Math.abs(min) / 60)} 時間 ${Math.abs(min) % 60} 分` : `${Math.abs(min)} 分`}${min > 0 ? '早い' : '遅い'}`);

/** 立ち寄った所に着くたびに、あの日との差を知らせる */
export function stepGhost(s: GameState) {
  const g = s.ghost;
  if (!g || s.route !== g.route) return;
  const at = g.route.stopIdx;
  for (let i = s.ghostStop ?? 1; i < at.length && s.routeIdx >= at[i]; i++) {
    s.ghostStop = i + 1;
    const lead = Math.round((ghostH(g, g.route.pts[at[i]].s) - s.hours) * 60);
    say(s, `${g.route.stops[i].name}：${leadText(lead)}`, 'info', 1);
  }
}
