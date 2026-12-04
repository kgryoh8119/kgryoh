// v107a：市民マラソンのコース・参加者・レースの計算（描画から独立した、決まった答えの計算）。
// - コース：街の実際の道路（区画の並び）の上に、スタート・ゴールの会場から出て戻る「周回＋折り返し」をつくる。
//   距離は道路の中心線で測る（直線の区画は 30m、曲がり角の区画は道路の描き方と同じ半径 15m の 4 分円、折り返しはコーンを半径 1.5m で回る）。
//   折り返しのコーンの位置を連続に動かして、フルマラソンをちょうど 42.195km に合わせる（ハーフ・10km・ファミリーも同じ会場・同じ道で）。
// - 参加者：住民の 0.6%（18〜70 歳の割合で増減）と、市外のランナー（人口 × 0.12 × 街の魅力）。スタートの道に並べる数で頭打ち。
//   地元のランナーは実際の住民（people.ts）から年齢で選ぶので、「住民を追いかける」で走っている人を追える。
// - レース：完走の時間は対数正規の分布（フルの中央値 4 時間 40 分、サブスリー 3% ほど、制限 7 時間）。ウェーブで順にスタート。
//   通行止めは、先導車が来る 15 分前に閉め、収容車（制限の速さで最後を走る）が通った 10 分後に開ける（区画ごと）。
// 保存するのは、プレーヤーが変えたコースの設定（s.marathon）だけ。無ければ自動のコース。
import type { GameState } from './types';
import { W, H, TILE, DEFS, fam } from './config';
import { people, personHash, householdOf } from './people';

export type RaceCat = 'full' | 'half' | '10k' | 'family';
export const CATS: RaceCat[] = ['full', 'half', '10k', 'family'];
/** 種目の距離（m） */
export const CAT_DIST: Record<RaceCat, number> = { full: 42195, half: 21097.5, '10k': 10000, family: 3000 };
export const CAT_NAME: Record<RaceCat, string> = { full: 'フルマラソン', half: 'ハーフマラソン', '10k': '10km', family: 'ファミリー 3km' };
/** 大会を開く人口（ハーフ・10km・ファミリー）と、フルマラソンを加える人口 */
export const MARA_POP = 5000, FULL_POP = 8000;
/** 周回の上限 */
export const MAX_LAPS = 10;
/** コーンを回る半径（m）と、折り返しで増える長さ（半円 − 直径。往復の長さ ＝ 2 × コーンまでの距離 ＋ UTURN） */
export const CONE_R = 1.5, UTURN = (Math.PI - 2) * CONE_R;
const MIN_D = 30;

/** プレーヤーが変えたコースの設定（保存する）。どれも無ければ自動 */
export interface MaraCfg {
  /** スタート・ゴールの建物（Building.id） */
  hub?: number;
  /** 周回の通過点（道路の区画）。2 つ以上で、会場から順にまわって戻る */
  wps?: number[];
  /** フルの周回数（0 か無しで自動） */
  laps?: number;
  /** loop：周回＋折り返し、outback：折り返しだけ（往復をくり返す） */
  style?: 'loop' | 'outback';
  /** 折り返しの道の行き先（道路の区画）。無ければ自動 */
  turn?: number;
}

// ---------------------------------------------------------------- 中心線（線分・4 分円・コーンの折り返し）
export type Seg =
  | { k: 0; x0: number; z0: number; x1: number; z1: number; len: number }
  | { k: 1; cx: number; cz: number; r: number; a0: number; da: number; len: number }
  | { k: 2; x: number; z: number; dx: number; dz: number; len: number };
const cx = (t: number) => (t % W + 0.5) * TILE, cz = (t: number) => (Math.floor(t / W) + 0.5) * TILE;
const line = (x0: number, z0: number, x1: number, z1: number): Seg => ({ k: 0, x0, z0, x1, z1, len: Math.hypot(x1 - x0, z1 - z0) });
/** 区画の並び（隣どうし）の中心線。最初と最後の区画は中心から／中心まで。途中の区画は、まっすぐなら 30m、曲がるなら 4 分円、戻るならコーンの折り返し */
export function centreline(tiles: number[]): Seg[] {
  const out: Seg[] = []; const n = tiles.length; if (n < 2) return out;
  const d = (a: number, b: number): [number, number] => [Math.sign(cx(b) - cx(a)), Math.sign(cz(b) - cz(a))];
  const h = TILE / 2;
  { const [dx, dz] = d(tiles[0], tiles[1]); out.push(line(cx(tiles[0]), cz(tiles[0]), cx(tiles[0]) + dx * h, cz(tiles[0]) + dz * h)); }
  for (let i = 1; i < n - 1; i++) {
    const t = tiles[i], [ix, iz] = d(tiles[i - 1], t), [ox, oz] = d(t, tiles[i + 1]), x = cx(t), z = cz(t);
    const ax = x - ix * h, az = z - iz * h, bx = x + ox * h, bz = z + oz * h;
    if (ix === ox && iz === oz) out.push(line(ax, az, bx, bz));
    else if (ix === -ox && iz === -oz) { out.push(line(ax, az, x, z)); out.push({ k: 2, x, z, dx: ix, dz: iz, len: UTURN }); out.push(line(x, z, ax, az)); }
    else { const kx = ax + ox * h, kz = az + oz * h, a0 = Math.atan2(az - kz, ax - kx), a1 = Math.atan2(bz - kz, bx - kx); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; out.push({ k: 1, cx: kx, cz: kz, r: h, a0, da, len: Math.abs(da) * h }); }
  }
  { const t = tiles[n - 1], [dx, dz] = d(tiles[n - 2], t); out.push(line(cx(t) - dx * h, cz(t) - dz * h, cx(t), cz(t))); }
  return out;
}
export const segsLen = (l: Seg[]) => { let v = 0; for (const s of l) v += s.len; return v; };
/** 線の上の点と向き（u は区間の始まりからの距離） */
export function segAt(s: Seg, u: number): [number, number, number, number] {
  if (s.k === 0) { const t = s.len > 0 ? Math.min(1, Math.max(0, u / s.len)) : 0, dx = (s.x1 - s.x0) / (s.len || 1), dz = (s.z1 - s.z0) / (s.len || 1); return [s.x0 + (s.x1 - s.x0) * t, s.z0 + (s.z1 - s.z0) * t, dx, dz]; }
  if (s.k === 1) { const a = s.a0 + s.da * Math.min(1, Math.max(0, u / s.len)), sg = Math.sign(s.da); return [s.cx + Math.cos(a) * s.r, s.cz + Math.sin(a) * s.r, -Math.sin(a) * sg, Math.cos(a) * sg]; }
  const a = Math.PI * Math.min(1, Math.max(0, u / s.len)); // コーンを回る：中心線の上では同じ点のまま向きだけ変わる（長さ UTURN は決めた値として足す）
  return [s.x, s.z, s.dx * Math.cos(a) - s.dz * Math.sin(a), s.dz * Math.cos(a) + s.dx * Math.sin(a)];
}
/** 前から d までの部分 */
function cut(l: Seg[], d: number): Seg[] {
  const out: Seg[] = []; let acc = 0;
  for (const s of l) {
    if (acc + s.len <= d + 1e-9) { out.push(s); acc += s.len; continue; }
    const u = d - acc; if (u <= 1e-9) break;
    if (s.k === 0) { const [x, z] = segAt(s, u); out.push(line(s.x0, s.z0, x, z)); }
    else if (s.k === 1) { const f = u / s.len; out.push({ ...s, da: s.da * f, len: s.len * f }); }
    else out.push({ ...s, len: u });
    break;
  }
  return out;
}
/** 向きを逆に */
function rev(l: Seg[]): Seg[] {
  return l.slice().reverse().map(s => s.k === 0 ? line(s.x1, s.z1, s.x0, s.z0) : s.k === 1 ? { ...s, a0: s.a0 + s.da, da: -s.da } : s);
}

// ---------------------------------------------------------------- 道路の重み・経路
/** 踏切（地上の線路と道路が同じ区画。陸橋なし） */
export function levelCrossing(s: GameState, t: number): boolean { return !!s.rail?.[t] && !!s.road[t] && !s.railGrade?.[t] && !(s.overpass ?? []).includes(t); }
/** 車道の幅（m）：生活道路 5・2 車線 10・幹線（国道）15・6 車線 22 */
export function carriageW(s: GameState, t: number, wide?: Set<number>): number { const r = s.road[t]; if (!r) return 0; if ((wide ?? new Set(s.wide ?? [])).has(t)) return 22; return r === 3 ? 15 : r === 2 ? 10 : 5; }
/** 区画を通る重み：広い道ほど軽く、生活道路は重く、踏切はとても重い */
function costs(s: GameState): Float32Array {
  const N = W * H, c = new Float32Array(N).fill(Infinity), wide = new Set(s.wide ?? []), ov = new Set(s.overpass ?? []);
  for (let t = 0; t < N; t++) { const r = s.road[t]; if (!r) continue; let v = wide.has(t) ? 0.8 : r === 3 ? 0.85 : r === 2 ? 1 : 2.6; if (s.rail?.[t] && !s.railGrade?.[t] && !ov.has(t)) v += 25; c[t] = v; }
  return c;
}
class Heap { k: number[] = []; v: number[] = []; push(key: number, val: number) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): number { const k = this.k, v = this.v, top = v[0], lk = k.pop()!, lv = v.pop()!; const n = k.length; if (n) { let i = 0; while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; } return top; }
  get size() { return this.k.length; } }
const nbrs = (t: number): number[] => { const x = t % W, out: number[] = []; if (x > 0) out.push(t - 1); if (x < W - 1) out.push(t + 1); if (t >= W) out.push(t - W); if (t < W * (H - 1)) out.push(t + W); return out; };
/** a から b への軽い経路（A*。extra は区画ごとの足し分） */
function route(c: Float32Array, extra: Float32Array | null, a: number, b: number): number[] | null {
  if (a === b) return [a]; if (!isFinite(c[a]) || !isFinite(c[b])) return null;
  const N = W * H, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), bx = b % W, bz = Math.floor(b / W), hq = new Heap();
  const hh = (t: number) => (Math.abs(t % W - bx) + Math.abs(Math.floor(t / W) - bz)) * 0.8;
  g[a] = 0; hq.push(hh(a), a);
  while (hq.size) { const t = hq.pop(); if (t === b) break; const gt = g[t];
    for (const j of nbrs(t)) { const cj = c[j]; if (!isFinite(cj)) continue; const ng = gt + cj + (extra ? extra[j] : 0); if (ng < g[j]) { g[j] = ng; prev[j] = t; hq.push(ng + hh(j), j); } } }
  if (prev[b] < 0) return null;
  const out = [b]; let t = b; while (t !== a) { t = prev[t]; out.push(t); } return out.reverse();
}
/** src からの重みの距離と、木の親・深さ（区画の数） */
function fromSrc(c: Float32Array, extra: Float32Array | null, src: number): { g: Float64Array; prev: Int32Array; dep: Int32Array } {
  const N = W * H, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), dep = new Int32Array(N), hq = new Heap();
  g[src] = 0; hq.push(0, src);
  while (hq.size) { const t = hq.pop(), gt = g[t]; for (const j of nbrs(t)) { const cj = c[j]; if (!isFinite(cj)) continue; const ng = gt + cj + (extra ? extra[j] : 0); if (ng < g[j]) { g[j] = ng; prev[j] = t; dep[j] = dep[t] + 1; hq.push(ng, j); } } }
  return { g, prev, dep };
}
const trace = (prev: Int32Array, src: number, t: number): number[] => { const out = [t]; while (t !== src && prev[t] >= 0) { t = prev[t]; out.push(t); } return out.reverse(); };

// ---------------------------------------------------------------- 会場
export interface HubOpt { id: number; kind: string; name: string; tile: number; w: number }
/** スタート・ゴールの候補：市役所・駅・公園やスポーツ施設・支所（道路に面したもの）。広い道に面した順 */
export function hubOptions(s: GameState): HubOpt[] {
  const pri = (k: string) => k === 'cityHall' ? 0 : k === 'station' ? 1 : fam(k as never) === 'park' ? 2 : k === 'branchOffice' ? 3 : 9;
  const wide = new Set(s.wide ?? []);
  return s.buildings.filter(b => b.status === 'operating' && b.acc >= 0 && s.road[b.acc] && pri(b.kind) < 9)
    .map(b => ({ id: b.id, kind: b.kind, name: DEFS[b.kind].name, tile: b.acc, w: carriageW(s, b.acc, wide), p: pri(b.kind), sz: DEFS[b.kind].w * DEFS[b.kind].h }))
    .sort((a, b) => (b.w >= 10 ? 1 : 0) - (a.w >= 10 ? 1 : 0) || a.p - b.p || b.sz - a.sz || b.w - a.w || a.id - b.id)
    .map(({ id, kind, name, tile, w }) => ({ id, kind, name, tile, w }));
}

// ---------------------------------------------------------------- コース
export interface CatCourse {
  cat: RaceCat; dist: number; laps: number;
  /** 折り返しに使う道（spur：折り返しの道、loop：周回の道を途中まで）と、コーンまでの距離（m。0 は折り返しなし）・往復の回数（折り返しだけのとき） */
  via: 'spur' | 'loop' | 'none'; turnD: number; outN: number;
  segs: Seg[]; len: number;
}
export interface Course {
  ok: boolean; fullOk: boolean; reason: string; fullReason: string;
  hubB: number; hub: number; hubName: string; style: 'loop' | 'outback';
  /** 周回（会場の区画から出て会場の区画へ戻る。閉じた並び）と 1 周の長さ */
  loop: number[]; loopLen: number;
  /** 折り返しの道（会場の区画から外へ）と、その中心線の長さ */
  spur: number[]; spurLen: number;
  wps: number[];
  cats: CatCourse[];
  /** 種目のどれかが通る区画（重なりなし、通る順） */
  tiles: number[];
  /** 広い道（2 車線以上）の割合・踏切の数（通る区画） */
  wideFrac: number; xings: number;
  auto: boolean;
}
function evalLoop(s: GameState, loop: number[]): { len: number; wide: number; xing: number; overlap: number; score: number } {
  const len = segsLen(centreline(loop)); const seen = new Set<number>(); let wide = 0, xing = 0, dup = 0;
  for (let i = 0; i < loop.length - 1; i++) { const t = loop[i]; if (seen.has(t)) dup++; seen.add(t); if (s.road[t] >= 2) wide++; if (levelCrossing(s, t)) xing++; }
  const n = Math.max(1, loop.length - 1), wf = wide / n, ov = dup / n;
  const score = 3 * wf - 5 * ov - 0.7 * xing - Math.abs(Math.log(Math.max(1, len) / 9000)) - (len < 2500 ? 4 : 0);
  return { len, wide: wf, xing, overlap: ov, score };
}
function loopFrom(c: Float32Array, hub: number, wps: number[]): number[] | null {
  const extra = new Float32Array(W * H), out = [hub]; let cur = hub;
  for (const w of [...wps, hub]) { const p = route(c, extra, cur, w); if (!p) return null; for (let k = 1; k < p.length; k++) { out.push(p[k]); extra[p[k]] += 6; } cur = w; }
  // 行って戻るだけの細い枝（a→b→a）を除く
  for (let changed = true; changed;) { changed = false; for (let i = 1; i < out.length - 1; i++) if (out[i - 1] === out[i + 1] && out.length > 3) { out.splice(i, 2); changed = true; break; } }
  return out.length >= 5 ? out : null;
}
/** 自動の通過点：会場のまわりの広い道に、3 つか 4 つ（角度を分けて） */
function autoLoop(s: GameState, c: Float32Array, hub: number): { loop: number[]; wps: number[] } | null {
  const reach = fromSrc(c, null, hub), hx = cx(hub), hz = cz(hub);
  let cand: number[] = []; for (let t = 0; t < W * H; t++) if (isFinite(reach.g[t]) && s.road[t] >= 2 && t !== hub) cand.push(t);
  if (cand.length < 30) { cand = []; for (let t = 0; t < W * H; t++) if (isFinite(reach.g[t]) && t !== hub) cand.push(t); }
  if (cand.length < 6) return null;
  let best: { loop: number[]; wps: number[]; sc: number } | null = null; const tried = new Set<string>();
  for (const K of [3, 4]) for (const R of [500, 800, 1100, 1500, 2000, 2600]) for (const rot of [0, 1 / 3, 2 / 3]) {
    const wps: number[] = [];
    for (let k = 0; k < K; k++) { const th = (k + rot) / K * Math.PI * 2; let bt = -1, bv = Infinity;
      for (const t of cand) { const dx = cx(t) - hx, dz = cz(t) - hz, r = Math.hypot(dx, dz); if (r < 1) continue; let da = Math.abs(Math.atan2(dz, dx) - th); if (da > Math.PI) da = 2 * Math.PI - da; const v = Math.abs(r - R) / R + da * 1.2; if (v < bv) { bv = v; bt = t; } }
      if (bt >= 0 && !wps.includes(bt)) wps.push(bt); }
    if (wps.length < 2) continue; const key = wps.join(','); if (tried.has(key)) continue; tried.add(key);
    const loop = loopFrom(c, hub, wps); if (!loop) continue; const e = evalLoop(s, loop);
    if (!best || e.score > best.sc) best = { loop, wps, sc: e.score };
  }
  return best ? { loop: best.loop, wps: best.wps } : null;
}
/** 折り返しの道：会場から外へ、周回の道となるべく重ならない広い道。target があればそこまで */
function autoSpur(s: GameState, c: Float32Array, hub: number, loop: number[], target?: number): number[] {
  const extra = new Float32Array(W * H); for (const t of loop) if (t !== hub) extra[t] += 4;
  if (target !== undefined && target >= 0 && target !== hub) { const p = route(c, extra, hub, target); if (p) return p; }
  const r = fromSrc(c, extra, hub); let bt = -1, bv = -1;
  for (let t = 0; t < W * H; t++) { if (!isFinite(r.g[t]) || t === hub) continue; const dep = r.dep[t]; if (dep < 2) continue; const cost = r.g[t] / dep; const v = dep / Math.max(0.8, cost) - (extra[t] ? 50 : 0); if (v > bv) { bv = v; bt = t; } }
  return bt >= 0 ? trace(r.prev, hub, bt) : [hub];
}
/** 種目の周回数と折り返し（距離 D をちょうどにする） */
function solveCat(D: number, loopLen: number, spurMax: number, loopTurnMax: number, outback: boolean, forced = 0): { laps: number; via: 'spur' | 'loop' | 'none'; d: number; outN: number } | null {
  if (!outback && loopLen > 0) {
    const fit = (n: number) => { const r = D - n * loopLen; if (Math.abs(r) < 1e-6) return { laps: n, via: 'none' as const, d: 0, outN: 0 }; if (r < UTURN + 2 * MIN_D) return null; const d = (r - UTURN) / 2; if (d <= spurMax) return { laps: n, via: 'spur' as const, d, outN: 1 }; if (d <= loopTurnMax) return { laps: n, via: 'loop' as const, d, outN: 1 }; return null; };
    if (forced > 0) return forced <= MAX_LAPS ? fit(forced) : null;
    for (let n = Math.min(MAX_LAPS, Math.floor(D / loopLen)); n >= 0; n--) { const f = fit(n); if (f) return f; if (D - n * loopLen > 2 * Math.max(spurMax, loopTurnMax) + UTURN) break; }
    return null;
  }
  for (let n = 1; n <= MAX_LAPS; n++) { const d = (D - (2 * n - 1) * UTURN) / (2 * n); if (d >= MIN_D && d <= spurMax) return { laps: 0, via: 'spur', d, outN: n }; }
  return null;
}
function catSegs(spurL: Seg[], loopL: Seg[], loopTiles: number[], sol: { laps: number; via: 'spur' | 'loop' | 'none'; d: number; outN: number }): Seg[] {
  const out: Seg[] = [];
  if (sol.via !== 'none') {
    const pre = cut(sol.via === 'spur' ? spurL : loopL, sol.d), last = pre[pre.length - 1], [, , dx, dz] = segAt(last, last.len), [ex, ez] = segAt(last, last.len), back = rev(pre);
    for (let k = 0; k < sol.outN; k++) {
      if (k > 0) { const f = pre[0], [fx, fz, fdx, fdz] = segAt(f, 0); out.push({ k: 2, x: fx, z: fz, dx: -fdx, dz: -fdz, len: UTURN }); }
      out.push(...pre, { k: 2, x: ex, z: ez, dx, dz, len: UTURN }, ...back);
    }
  }
  if (sol.laps > 0) { const t: number[] = [loopTiles[0]]; for (let k = 0; k < sol.laps; k++) t.push(...loopTiles.slice(1)); out.push(...centreline(t)); }
  return out;
}
const cache = new WeakMap<GameState, { key: string; c: Course }>();
/** 街のマラソンのコース（設定 cfg。無ければ保存の設定 s.marathon、それも無ければ自動）。区画・建物・設定が変わらなければ作り置き */
export function courseOf(s: GameState, cfg?: MaraCfg): Course {
  const use = cfg ?? s.marathon ?? {}, key = `${s.roadVersion}:${s.bVersion}:${(s.rail ?? []).length}:${JSON.stringify(use)}`;
  if (!cfg) { const c = cache.get(s); if (c && c.key === key) return c.c; }
  const c = buildCourse(s, use);
  if (!cfg) cache.set(s, { key, c });
  return c;
}
function buildCourse(s: GameState, cfg: MaraCfg): Course {
  const opts = hubOptions(s), hubO = opts.find(o => o.id === cfg.hub) ?? opts[0];
  const fail = (reason: string, hubB = -1, hub = -1, hubName = ''): Course => ({ ok: false, fullOk: false, reason, fullReason: reason, hubB, hub, hubName, style: cfg.style ?? 'loop', loop: [], loopLen: 0, spur: [], spurLen: 0, wps: [], cats: [], tiles: [], wideFrac: 0, xings: 0, auto: !cfg.wps });
  if (!hubO) return fail('スタート・ゴールにできる会場（市役所・駅・公園など、道路に面した建物）がありません');
  const c = costs(s), hub = hubO.tile, outback = cfg.style === 'outback';
  let loop: number[] = [], wps: number[] = [];
  if (!outback) {
    const okW = (cfg.wps ?? []).filter(t => Number.isInteger(t) && t >= 0 && t < W * H && s.road[t]);
    if (okW.length >= 2) { const l = loopFrom(c, hub, okW); if (!l) return fail('通過点を道路でつなげません（つながっていない道があります）', hubO.id, hub, hubO.name); loop = l; wps = okW; }
    else { const a = autoLoop(s, c, hub); if (a) { loop = a.loop; wps = a.wps; } }
  }
  const spur = autoSpur(s, c, hub, loop, cfg.turn);
  const loopL = centreline(loop), spurL = centreline(spur), loopLen = segsLen(loopL), spurLen = segsLen(spurL);
  const style: 'loop' | 'outback' = outback || !loop.length ? 'outback' : 'loop';
  const cats: CatCourse[] = []; let reason = '', fullReason = '';
  for (const cat of CATS) {
    const D = CAT_DIST[cat], sol = solveCat(D, style === 'loop' ? loopLen : 0, spurLen - 5, loopLen - 60, style === 'outback', cat === 'full' ? cfg.laps ?? 0 : 0);
    if (!sol) {
      const why = style === 'outback' ? `折り返しの道が短すぎます（${(spurLen / 1000).toFixed(2)}km。${MAX_LAPS} 往復まで）` : cat === 'full' && cfg.laps ? `${cfg.laps} 周ではちょうどの距離にできません（1 周 ${(loopLen / 1000).toFixed(2)}km）` : `周回の道が短すぎます（1 周 ${(loopLen / 1000).toFixed(2)}km。${MAX_LAPS} 周まで）`;
      if (cat === 'full') fullReason = why; else if (!reason) reason = `${CAT_NAME[cat]}：${why}`;
      continue;
    }
    const segs = catSegs(spurL, loopL, loop, sol);
    cats.push({ cat, dist: D, laps: sol.laps, via: sol.via, turnD: sol.d, outN: sol.outN, segs, len: segsLen(segs) });
  }
  const has10 = cats.some(x => x.cat === '10k');
  if (!has10 && !reason) reason = 'コースが取れません';
  const tiles: number[] = [], seen = new Set<number>(), add = (t: number) => { if (!seen.has(t)) { seen.add(t); tiles.push(t); } };
  for (const x of cats) { if (x.laps) for (const t of loop) add(t); if (x.via === 'spur' || x.via === 'loop') { const path = x.via === 'spur' ? spur : loop; let acc = 0; const L = centreline(path); add(path[0]); for (let i = 0, k = 0; k < L.length; k++) { acc += L[k].len; const [px, pz] = segAt(L[k], L[k].len), t = Math.floor(pz / TILE) * W + Math.floor(px / TILE); if (t !== path[i] && path.includes(t)) { add(t); i = path.indexOf(t); } if (acc > x.turnD + TILE) break; } } }
  let wide = 0, xings = 0; for (const t of tiles) { if (s.road[t] >= 2) wide++; if (levelCrossing(s, t)) xings++; }
  const fullOk = cats.some(x => x.cat === 'full');
  return { ok: has10, fullOk, reason: has10 ? '' : reason, fullReason: fullOk ? '' : fullReason || reason, hubB: hubO.id, hub, hubName: hubO.name, style, loop, loopLen, spur, spurLen, wps, cats, tiles, wideFrac: tiles.length ? wide / tiles.length : 0, xings, auto: !cfg.wps };
}
/** 種目のコースの上の距離 d の点と向き [x, z, dx, dz]（前から順に足す。くり返し呼ぶときは pathTable を使う） */
export function courseAt(cc: CatCourse, d: number): [number, number, number, number] {
  let acc = 0; for (const s of cc.segs) { if (d <= acc + s.len || s === cc.segs[cc.segs.length - 1]) return segAt(s, d - acc); acc += s.len; }
  return [0, 0, 1, 0];
}
/** 描画・検査用：コースを step m ごとに [x, z, dx, dz, 折り返しの区間なら 1] にした表 */
export function pathTable(cc: CatCourse, step = 2): Float32Array {
  const n = Math.ceil(cc.len / step) + 1, out = new Float32Array(n * 5); let k = 0, acc = 0, si = 0;
  const turnEnd = cc.via === 'none' ? 0 : cc.outN * (2 * cc.turnD + UTURN) + (cc.outN - 1) * UTURN;
  for (let i = 0; i < n; i++) { const d = Math.min(cc.len, i * step); while (si < cc.segs.length - 1 && acc + cc.segs[si].len < d) { acc += cc.segs[si].len; si++; }
    const p = segAt(cc.segs[si], d - acc); out[k++] = p[0]; out[k++] = p[1]; out[k++] = p[2]; out[k++] = p[3]; out[k++] = d < turnEnd ? 1 : 0; }
  return out;
}
/** 5km ごとの距離の表示・給水所の距離（m）。フルは 5・10…40km、給水は 5km ごと（最初は 5km の少し先） */
export function kmMarks(cc: CatCourse): number[] { const out: number[] = []; for (let d = 5000; d < cc.len - 1; d += 5000) out.push(d); return out; }
export function waterStations(cc: CatCourse): number[] { const out: number[] = []; for (let d = cc.cat === 'family' ? 1500 : 5000 + 150; d < cc.len - 500; d += cc.cat === 'family' ? 10000 : 5000) out.push(d); return out; }
/** 折り返しのコーンの位置（あれば） */
export function turnPoint(cc: CatCourse): [number, number] | null { if (cc.via === 'none') return null; const p = courseAt(cc, cc.turnD + UTURN / 2); return [p[0], p[1]]; }

// ---------------------------------------------------------------- 参加者
export interface Entrants {
  cats: { cat: RaceCat; local: number; outside: number; total: number }[];
  local: number; outside: number; total: number;
  /** スタートの道に並べる上限（人）と、上限で減らしたか */
  cap: number; capped: boolean;
  /** 街の魅力（市外のランナーの倍率）と、18〜70 歳の割合の倍率 */
  attract: number; ageK: number;
  /** 沿道の応援（人） */
  spect: number;
}
/** 住民の年齢（render/residents.ts の nameOf と同じ決め方。高齢者は 65〜89 歳、働く人・家の大人は 22〜64 歳、小学生 6〜11、中学生 12〜14） */
export function residentAge(s: GameState, i: number): number {
  const p = people(s), r = p.role[i], t = p.hhType[i];
  const AGE = [[0, 6], [6, 6], [12, 3], [22, 43], [30, 35], [65, 25]], AD = [[22, 43], [25, 40], [26, 18], [32, 22], [30, 35]];
  const [a0, da] = r === 3 || r === 4 ? AD[t] ?? AGE[r] : AGE[r] ?? [30, 30];
  return Math.floor(a0 + personHash(s, i, 4) * da);
}
/** 走れる住民（18〜70 歳）：働く人・家の大人と、70 歳までの高齢者 */
function eligible(s: GameState): number[] { const p = people(s), out: number[] = []; for (let i = 0; i < p.n; i++) { const r = p.role[i]; if (r === 3 || r === 4 || (r === 5 && residentAge(s, i) <= 70)) out.push(i); } return out; }
/** スタートの道の上限：会場の道の車道の幅 × 並ぶ長さ 300m × 1m² あたり 2 人 × 最大 6 ウェーブ。周回の道の混み具合（1m² あたり 0.45 人）でも頭打ち。日本の大会の最多（東京 約 3.8 万人）を超えない */
export function courseCap(s: GameState, c: Course): number {
  if (!c.ok) return 0; const w = carriageW(s, c.hub), start = w * 300 * 2 * 6;
  let len = 0, wsum = 0; const wide = new Set(s.wide ?? []); for (const t of c.tiles) { len += TILE; wsum += carriageW(s, t, wide); }
  const run = len * (wsum / Math.max(1, c.tiles.length)) * 0.45;
  return Math.floor(Math.min(38000, start, run));
}
/** 参加者の数。pop は月の初めの人口。fullOn：フルマラソンを開くか */
export function entrants(s: GameState, c: Course, pop: number, fullOn = c.fullOk && pop >= FULL_POP): Entrants {
  const p = people(s), el = eligible(s), share = p.n ? el.length / p.n : 0.62, ageK = Math.max(0.5, Math.min(1.4, share / 0.62));
  const fame = Math.max(0, Math.min(100, s.stats?.fame ?? s.fame ?? 0)), attract = 0.6 + 0.8 * fame / 100;
  let local = Math.min(el.length, Math.round(pop * 0.006 * ageK)), outside = Math.round(pop * 0.12 * attract);
  const LS: Record<RaceCat, number> = fullOn ? { full: 0.35, half: 0.3, '10k': 0.2, family: 0.15 } : { full: 0, half: 0.45, '10k': 0.33, family: 0.22 };
  const OS: Record<RaceCat, number> = fullOn ? { full: 0.62, half: 0.24, '10k': 0.1, family: 0.04 } : { full: 0, half: 0.55, '10k': 0.33, family: 0.12 };
  const cap = courseCap(s, c); let capped = false;
  if (local + outside > cap) { capped = true; outside = Math.max(0, cap - local); if (local > cap) local = cap; }
  const cats = CATS.filter(k => fullOn || k !== 'full').filter(k => c.cats.some(x => x.cat === k)).map(cat => { const l = Math.round(local * LS[cat]), o = Math.round(outside * OS[cat]); return { cat, local: l, outside: o, total: l + o }; });
  const L = cats.reduce((a, b) => a + b.local, 0), O = cats.reduce((a, b) => a + b.outside, 0);
  return { cats, local: L, outside: O, total: L + O, cap, capped, attract, ageK, spect: Math.round(pop * 0.15 + (L + O) * 1.5) };
}

// ---------------------------------------------------------------- 完走の時間とレース
/** 種目ごと：中央値・ばらつき（対数正規の σ）・いちばん速い人・制限時間（秒）と、号砲の時刻（時） */
export const CAT_TIME: Record<RaceCat, { med: number; sig: number; best: number; cut: number; gun: number; wall: number }> = {
  full: { med: 16800, sig: 0.24, best: 7680, cut: 25200, gun: 8.5, wall: 0.6 },
  half: { med: 8100, sig: 0.24, best: 3660, cut: 10800, gun: 9.0, wall: 0.3 },
  '10k': { med: 3720, sig: 0.22, best: 1710, cut: 5400, gun: 9.25, wall: 0 },
  family: { med: 1440, sig: 0.28, best: 540, cut: 3600, gun: 9.5, wall: 0 },
};
/** 標準正規分布の逆関数（Acklam の近似） */
export function normInv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q0 = Math.min(1 - 1e-12, Math.max(1e-12, p));
  if (q0 < 0.02425) { const q = Math.sqrt(-2 * Math.log(q0)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (q0 > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - q0)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = q0 - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
function hsh(a: number, b: number, c: number): number { let x = (a ^ 0x5bd1e995) >>> 0; x = Math.imul(x ^ (b + 0x9e3779b9), 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x ^ (c + 0x27d4eb2f), 0xc2b2ae35); x ^= x >>> 16; return ((x >>> 0) + 0.5) / 4294967296; }
/** レースの全員（ランナー k ごと） */
export interface Field {
  n: number;
  cat: Uint8Array; bib: Int32Array;
  /** 住民の番号（-1 は市外のランナー）・ウェーブ（0〜）・スタートの線を越える時刻（時）・完走にかかる時間（秒。制限を超える人もいる）・道の横の位置（-1〜1） */
  person: Int32Array; wave: Uint8Array; start: Float32Array; T: Float32Array; lat: Float32Array;
  /** 並ぶ位置（スタートの線から後ろへ m） */
  queue: Float32Array;
  /** 種目ごとの号砲・最後のウェーブの時刻（時）と人数 */
  gun: number[]; lastWave: number[]; count: number[];
  /** 収容車がスタートの線を出る時刻（最後のランナーが越えた時刻。時） */
  sweep: number[];
  /** 大会の終わり（最後の収容車がゴールする時刻＋片付け。時） */
  end: number;
}
const fieldCache = new WeakMap<GameState, { key: string; f: Field; e: Entrants }>();
/** レースの全員を決める（同じ街・同じ月なら同じ答え）。地元のランナーは住民から（18〜70 歳。ファミリーは小学生とその家族） */
export function raceField(s: GameState, c: Course, pop: number): { f: Field; e: Entrants } {
  const key = `${s.month}:${pop}:${s.seed}:${s.roadVersion}:${s.bVersion}:${JSON.stringify(s.marathon ?? {})}`, hit = fieldCache.get(s);
  if (hit && hit.key === key) return { f: hit.f, e: hit.e };
  const e = entrants(s, c, pop), n = e.total, f: Field = { n, cat: new Uint8Array(n), bib: new Int32Array(n), person: new Int32Array(n).fill(-1), wave: new Uint8Array(n), start: new Float32Array(n), T: new Float32Array(n), lat: new Float32Array(n), queue: new Float32Array(n), gun: [0, 0, 0, 0], lastWave: [0, 0, 0, 0], count: [0, 0, 0, 0], sweep: [0, 0, 0, 0], end: 0 };
  // 地元のランナー：走れる住民を、住民ごとのハッシュの順に（同じ人は毎年だいたい出る）
  const el = eligible(s).sort((a, b) => personHash(s, a, 77) - personHash(s, b, 77)), p = people(s);
  const kids: number[] = []; for (let i = 0; i < p.n; i++) if (p.role[i] === 1) kids.push(i); kids.sort((a, b) => personHash(s, a, 78) - personHash(s, b, 78));
  let ei = 0, ki = 0; const used = new Set<number>();
  const w = carriageW(s, c.hub) || 5, perRow = Math.max(4, Math.floor(w / 0.6)), flow = w * 1.2; // 1 列の人数・スタートの線を越える流れ（人/秒）
  let k = 0, t0 = CAT_TIME.full.gun;
  for (const ec of e.cats) {
    const ci = CATS.indexOf(ec.cat), CT = CAT_TIME[ec.cat], k0 = k;
    for (let j = 0; j < ec.total; j++, k++) {
      f.cat[k] = ci; f.bib[k] = (ci + 1) * 10000 + j + 1;
      if (j < ec.local) { // 地元
        let who = -1;
        if (ec.cat === 'family' && j % 2 === 0) { while (ki < kids.length && used.has(kids[ki])) ki++; if (ki < kids.length) who = kids[ki++]; }
        else if (ec.cat === 'family' && j % 2 === 1 && k > k0 && f.person[k - 1] >= 0) { const hh = householdOf(s, f.person[k - 1]).filter(q => (p.role[q] === 3 || p.role[q] === 4) && !used.has(q)); if (hh.length) who = hh[0]; }
        if (who < 0) { while (ei < el.length && used.has(el[ei])) ei++; if (ei < el.length) who = el[ei++]; }
        if (who >= 0) { used.add(who); f.person[k] = who; }
      }
      const u = hsh(s.seed, f.bib[k], 7), z = normInv(u), age = f.person[k] >= 0 ? residentAge(s, f.person[k]) : 0;
      let T = CT.med * Math.exp(CT.sig * z) * (f.person[k] >= 0 && age > 40 ? 1 + (age - 40) * 0.006 : 1) * (age > 0 && age < 15 ? 1.25 : 1);
      if (ec.cat === 'full' && j >= ec.local && j - ec.local < Math.max(1, Math.round(ec.outside * 0.001))) T = CT.best + hsh(s.seed, f.bib[k], 8) * 600; // 招待選手（2 時間 8〜18 分）
      f.T[k] = Math.max(CT.best, T); f.lat[k] = hsh(s.seed, f.bib[k], 9) * 2 - 1;
    }
    // ウェーブ：申告の時間（完走の時間 ± 8%）の順に並べ、1 ウェーブはスタートの道に並べる数まで。10 分おき
    const idx = Array.from({ length: ec.total }, (_, q) => k0 + q).sort((a, b) => f.T[a] * (0.92 + 0.16 * hsh(s.seed, f.bib[a], 10)) - f.T[b] * (0.92 + 0.16 * hsh(s.seed, f.bib[b], 10)) || a - b);
    const waveCap = Math.max(200, Math.floor(perRow * 300 / 0.75)), nW = Math.max(1, Math.min(6, Math.ceil(ec.total / waveCap))), per = Math.ceil(ec.total / nW);
    const gun = Math.max(CT.gun, t0); f.gun[ci] = gun; f.count[ci] = ec.total;
    idx.forEach((q, r) => { const wv = Math.floor(r / per), rk = r - wv * per; f.wave[q] = wv; f.queue[q] = Math.floor(rk / perRow) * 0.75 + 1; f.start[q] = gun + wv / 6 + rk / flow / 3600; });
    f.lastWave[ci] = gun + (nW - 1) / 6; t0 = f.lastWave[ci] + 1 / 6;
    let ls = gun; for (const q of idx) ls = Math.max(ls, f.start[q]); f.sweep[ci] = ls; // 収容車は最後の人がスタートの線を越えてから
    f.end = Math.max(f.end, f.sweep[ci] + CT.cut / 3600 + 0.25);
  }
  fieldCache.set(s, { key, f, e }); return { f, e };
}
/** 進み方（30km すぎの失速つき）：時間の割合 τ（0〜1）→ 距離の割合 */
export function distFrac(tau: number, wall: number): number {
  if (tau <= 0) return 0; if (tau >= 1) return 1; const y = tau * (1 + wall * 0.0625); if (y <= 0.75 || wall <= 0) return Math.min(1, y);
  return Math.min(1, 0.75 + (-1 + Math.sqrt(1 + 4 * wall * (y - 0.75))) / (2 * wall));
}
/** 収容車の距離（m）：最後のランナーがスタートの線を越えてから、制限時間でちょうど完走する速さ（制限内で完走する人は収容車に抜かれない：distFrac(τ) ≥ τ） */
export function sweepDist(f: Field, ci: number, hour: number): number { const ct = CAT_TIME[CATS[ci]]; return Math.max(0, Math.min(CAT_DIST[CATS[ci]], (hour - f.sweep[ci]) * 3600 * CAT_DIST[CATS[ci]] / ct.cut)); }
/** 先導車の距離（m）：いちばん速い人の速さ */
export function leadDist(f: Field, ci: number, hour: number): number { const ct = CAT_TIME[CATS[ci]]; return Math.max(0, (hour - f.gun[ci]) * 3600 * CAT_DIST[CATS[ci]] / ct.best); }
/** ランナー k のいま：0 スタート待ち（d は並ぶ位置の負の値）、1 走っている、2 完走、3 収容（関門で止められた） */
export function runnerAt(f: Field, k: number, hour: number): { st: 0 | 1 | 2 | 3; d: number } {
  const ci = f.cat[k], cat = CATS[ci], D = CAT_DIST[cat], net = (hour - f.start[k]) * 3600;
  if (net < 0) return { st: 0, d: -f.queue[k] };
  const T = f.T[k]; if (net >= T) return T > CAT_TIME[cat].cut ? { st: 3, d: D } : { st: 2, d: D };
  const d = distFrac(net / T, CAT_TIME[cat].wall) * D;
  if (d < sweepDist(f, ci, hour) - 1) return { st: 3, d };
  return { st: 1, d };
}

// ---------------------------------------------------------------- 通行止め
export interface Closure { tiles: Int32Array; close: Float32Array; open: Float32Array }
const closCache = new WeakMap<Field, Closure>();
/** 区画ごとの通行止めの時刻：先導車が来る 15 分前（スタートの近くは号砲の 30 分前）に閉め、収容車が最後に通った 10 分後に開ける */
export function closures(c: Course, f: Field): Closure {
  const hit = closCache.get(f); if (hit) return hit;
  const lo = new Map<number, number>(), hi = new Map<number, number>();
  for (const cc of c.cats) { const ci = CATS.indexOf(cc.cat); if (!f.count[ci]) continue; const ct = CAT_TIME[cc.cat];
    for (let d = 0; d <= cc.len; d += 10) { const [x, z] = courseAt(cc, d), t = Math.floor(z / TILE) * W + Math.floor(x / TILE);
      const a = Math.min(f.gun[ci] + d / (cc.len / ct.best) / 3600 - 0.25, d < 600 ? f.gun[ci] - 0.5 : 99), b = f.sweep[ci] + d * ct.cut / cc.len / 3600 + 1 / 6;
      lo.set(t, Math.min(lo.get(t) ?? 99, a)); hi.set(t, Math.max(hi.get(t) ?? 0, b)); } }
  const ts = [...lo.keys()], out: Closure = { tiles: new Int32Array(ts), close: new Float32Array(ts.map(t => lo.get(t)!)), open: new Float32Array(ts.map(t => hi.get(t)!)) };
  closCache.set(f, out); return out;
}
/** その時刻に通行止めの区画 */
export function closedAt(cl: Closure, hour: number): Set<number> { const out = new Set<number>(); for (let i = 0; i < cl.tiles.length; i++) if (hour >= cl.close[i] && hour < cl.open[i]) out.add(cl.tiles[i]); return out; }

// ---------------------------------------------------------------- 保存の設定
/** 読み込んだ設定を確かめる（おかしな値は捨てる）。古い保存データには無い */
export function sanitizeMarathon(s: GameState): void {
  const m = (s as { marathon?: unknown }).marathon as Record<string, unknown> | undefined; if (m === undefined) return;
  if (!m || typeof m !== 'object' || Array.isArray(m)) { delete (s as { marathon?: unknown }).marathon; return; }
  const N = W * H, out: MaraCfg = {};
  if (Number.isInteger(m.hub)) out.hub = m.hub as number;
  if (Array.isArray(m.wps)) { const w = (m.wps as unknown[]).filter((t): t is number => Number.isInteger(t) && (t as number) >= 0 && (t as number) < N).slice(0, 12); if (w.length) out.wps = w; }
  if (Number.isInteger(m.laps) && (m.laps as number) >= 0 && (m.laps as number) <= MAX_LAPS) out.laps = m.laps as number;
  if (m.style === 'loop' || m.style === 'outback') out.style = m.style;
  if (Number.isInteger(m.turn) && (m.turn as number) >= 0 && (m.turn as number) < N) out.turn = m.turn as number;
  s.marathon = out;
}

// ---------------------------------------------------------------- v108：ペースランナーと車いすの部（画面に出す人。sim の参加者・効果には数えない）
/** ペースランナーの目標の時間（フル。時間） */
export const PACE_TARGETS = [3.5, 4, 4.5, 5];
export interface Pacer { j: number; target: number; start: number; queue: number; lat: number }
const pacerCache = new WeakMap<Field, Pacer[]>();
/** フルのペースランナー：目標の時間（3:30・4:00・4:30・5:00）ごとに 1〜2 人。申告がその時間に近い人たち（完走の時間 ±4%）の並ぶ位置の真ん中から、
 *  そのウェーブでスタートの線を越え、ずっと同じ速さ（42.195km ÷ 目標の時間）で走る。近い人が 3 人より少ない目標には出さない */
export function pacers(f: Field): Pacer[] {
  const hit = pacerCache.get(f); if (hit) return hit;
  const out: Pacer[] = [];
  if (f.count[0]) PACE_TARGETS.forEach((h, j) => { const tg = h * 3600, near: number[] = []; for (let k = 0; k < f.n; k++) if (f.cat[k] === 0 && Math.abs(f.T[k] - tg) <= tg * 0.04) near.push(k);
    if (near.length < 3) return; near.sort((a, b) => f.start[a] - f.start[b] || a - b); const m = near[near.length >> 1], two = near.length >= 20;
    for (let q = 0; q < (two ? 2 : 1); q++) out.push({ j, target: tg, start: f.start[m], queue: f.queue[m], lat: two ? (q ? 0.42 : -0.42) : 0 }); });
  pacerCache.set(f, out); return out;
}
/** 一定の速さで走る人（ペースランナー・車いす）のいま：0 スタート待ち（d は並ぶ位置の負の値）、1 走っている、2 ゴールした */
export function evenAt(start: number, T: number, queue: number, hour: number, D = CAT_DIST.full): { st: 0 | 1 | 2; d: number } {
  const net = (hour - start) * 3600; if (net < 0) return { st: 0, d: -queue }; if (net >= T) return { st: 2, d: D }; return { st: 1, d: net / T * D };
}
export interface Wheeler { j: number; T: number; start: number; lat: number }
/** 車いすの部（フルがあるとき）：フルの号砲の 5 分前に、スタートの線の先頭から。人数はフルの 0.2%（2〜10 人）。
 *  完走の時間は、いちばん速い人の時間の 8 分前〜30 分後（先導車より 10 分以上は先に出ないので、通行止めの前に道へ出ることはない） */
export function wheelers(f: Field, seed: number): Wheeler[] {
  if (!f.count[0]) return []; const n = Math.max(2, Math.min(10, Math.round(f.count[0] * 0.002))), out: Wheeler[] = [], best = CAT_TIME.full.best;
  for (let j = 0; j < n; j++) out.push({ j, T: best - 480 + hsh(seed, j, 21) * 2280, start: f.gun[0] - 5 / 60, lat: (j % 3 - 1) * 0.5 });
  return out.sort((a, b) => a.T - b.T);
}
