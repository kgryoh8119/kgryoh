// 雪山の足もと（指示書 12 章）：雪庇・雪渓の割れ目・スノーブリッジ・踏み跡（トレース）。描画には依存しない。
// できる場所は、地形（尾根の形・風の当たりやすさ・傾きの変わり目）と国土地理院の雪渓・川の印から決める。
//
// 出どころ：雪庇のできやすい所は、岐阜県の春山の注意（西穂高岳〜奥穂高岳・笠ヶ岳〜樅沢岳・双六岳より北・穂高岳山荘付近）と、
// 2020 年 12 月の横尾尾根の事故（山と溪谷の「山岳通信」第 175 号）。割れ目・ブリッジ・雪庇の危険は国立登山研修所の研修テキスト。
// 張り出しの長さ・割れ目の幅と深さ・崩れる確率は、どれも推定（ゲームの値）
import { clamp, smoothstep } from './noise.ts';
import { gradAt, heightBase, inField, snowAt, trailDistAt, F, S, type Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';
import { avalancheAt, cellNow, offGear, startAvalanche, techOf, type OffCell } from './offcourse.ts';
import { startSlide } from './hazards.ts';
import { markIncident } from './incident.ts';
import { say } from './log.ts';
import { dayOfYear } from './season.ts';
import { windToward } from './wind.ts';
import type { GameState } from './state.ts';

/**
 * 雪庇の 1 か所。(x, z) は稜線の縁、(dx, dz) は張り出す向き、cap はその尾根の形で育つ張り出し（m）。
 * w は、山行の前の冬型の風（北西）で育っていた張り出し。風上だった側は 0 で、山行のあいだに反対の風で雪が付くと育つ
 */
export interface Cornice { x: number; z: number; dx: number; dz: number; w: number; cap: number; half: number; known: boolean }
/** 割れ目：(x, z) が中心、(ax, az) は割れ目の伸びる向き。w は真夏（8 月上旬）の幅。いまの幅は crackDims */
export interface Crack { kind: 'crack' | 'schrund' | 'bridge'; x: number; z: number; ax: number; az: number; half: number; w: number; depth: number }
/** 間違った尾根へ続く踏み跡 */
export interface Stray { pts: [number, number][] }
export interface Pack { cornices: Cornice[]; cracks: Crack[]; strays: Stray[]; grid: Map<number, number[]>; cgrid: Map<number, number[]>; /** 季節の日付での割れ目の開き（真夏が 1） */ open: number }

const CELL = 30, key = (x: number, z: number) => Math.floor(z / CELL) * 4096 + Math.floor(x / CELL);

/** 雪庇が大きくなりやすい尾根（緯度・経度の折れ線）。both は両側にできる */
const KNOWN: { name: string; pts: [number, number][]; both?: boolean }[] = [
  { name: '西穂高岳〜奥穂高岳', pts: [[36.2829, 137.6300], [36.2834, 137.6364], [36.2893, 137.6480]] },
  { name: '穂高岳山荘付近', pts: [[36.2893, 137.6480], [36.2921, 137.6476], [36.2960, 137.6470]] },
  { name: '笠ヶ岳〜樅沢岳', pts: [[36.3155, 137.5505], [36.3300, 137.5690], [36.3476, 137.5914], [36.3590, 137.5990], [36.3666, 137.6079]] },
  { name: '双六岳より北', pts: [[36.3719, 137.5871], [36.3850, 137.5850], [36.3930, 137.5890]], both: true },
  { name: '横尾尾根', pts: [[36.3265, 137.6598], [36.3172, 137.6710], [36.3050, 137.6850]] },
];
/** 荒天で道を失いやすく、間違った尾根へ入りやすい所（同じ岐阜県の注意） */
const LOSE: [number, number][] = [[36.2721, 137.5975], [36.2678, 137.6210], [36.3790, 137.5860]];

const cache = new WeakMap<Terrain, { key: string; pack: Pack }>();
/** その季節の雪庇・割れ目。1 回だけ調べて覚えておく */
export function packOf(t: Terrain): Pack {
  const c = cache.get(t), key = `${t.season.id}${t.season.month}/${t.season.day}`;
  if (c && c.key === key) return c.pack;
  const pack = build(t);
  cache.set(t, { key, pack });
  return pack;
}

function build(t: Terrain): Pack {
  const out: Pack = { cornices: [], cracks: [], strays: [], grid: new Map(), cgrid: new Map(), open: seasonOpen(t.season.month, t.season.day) };
  const id = t.season.id;
  if (id === 'winter' || id === 'spring') findCornices(t, out);
  if (id === 'spring' || id === 'rainy' || id === 'summer') findCracks(t, out);
  if (id === 'winter' || id === 'spring') findStrays(t, out);
  const put = (g: Map<number, number[]>, x: number, z: number, i: number) => { const k = key(x, z), a = g.get(k); if (a) a.push(i); else g.set(k, [i]); };
  out.cornices.forEach((c, i) => put(out.grid, c.x, c.z, i));
  out.cracks.forEach((c, i) => put(out.cgrid, c.x, c.z, i));
  return out;
}

const xzOf = (t: Terrain) => ([lat, lon]: [number, number]): [number, number] => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat];
function lineDist(P: [number, number][], x: number, z: number) {
  let d = Infinity;
  for (let i = 1; i < P.length; i++) {
    const ex = P[i][0] - P[i - 1][0], ez = P[i][1] - P[i - 1][1], u = clamp(((x - P[i - 1][0]) * ex + (z - P[i - 1][1]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    d = Math.min(d, Math.hypot(P[i - 1][0] + ex * u - x, P[i - 1][1] + ez * u - z));
  }
  return d;
}

function findCornices(t: Terrain, out: Pack) {
  const { nx, nz, h, cell, snow, exposure } = t, H = (ix: number, iz: number) => h[iz * nx + ix];
  const known = t.region.id === 'alps' ? KNOWN.map((k) => ({ ...k, pts: k.pts.map(xzOf(t)) })) : [];
  const spring = t.season.id === 'spring';
  // 山行の前の冬に雪を運んだ風（wind.ts の、雪の日の風の向き）。その風下の側には、はじめから雪庇がある
  const past = windToward('snow', t.season.id), px = Math.sin(past), pz = Math.cos(past), fresh: Cornice[] = [];
  for (let iz = 3; iz < nz - 3; iz++) for (let ix = 3; ix < nx - 3; ix++) {
    const i = iz * nx + ix;
    if (snow[i] < 0.3 || exposure[i] < 110 || t.ground[i] === S.FOREST) continue;
    const y = h[i], x = ix * cell, z = iz * cell;
    let kn: (typeof known)[number] | undefined;
    // 稜線：向かい合う両どなりより高い
    let made = false, late = false;
    for (const [ox, oz] of [[1, 1], [0, 1], [1, 0], [1, -1]]) {
      const l = Math.hypot(ox, oz), A = H(ix - ox, iz - oz), B = H(ix + ox, iz + oz), B2 = H(ix + 2 * ox, iz + 2 * oz);
      if (A > y || B > y || (A === y && B === y)) continue;
      const lee = (y - B2) / (2 * l * cell), wind = (y - A) / (l * cell);
      kn ??= known.find((k) => lineDist(k.pts, x, z) < 220);
      for (const s of [1, -1]) {
        const lees = ((ox * px + oz * pz) / l) * s > 0.5 || (!!kn?.both && Math.abs((ox * px + oz * pz) / l) > 0.5);
        if (lees ? made && !kn?.both : late) continue;
        const drop = s > 0 ? lee : (y - H(ix - 2 * ox, iz - 2 * oz)) / (2 * l * cell), up = s > 0 ? wind : (y - B) / (l * cell);
        // 風上はなだらかで、風下が急に落ちる所に張り出す。岩の切り立った稜線（風上も急）では小さい
        if (drop < (kn ? 0.45 : 0.6) || up > 0.95) continue;
        const w = (spring ? 2.2 : 1.7) * smoothstep(0.4, 1.1, drop) * (1.15 - 0.6 * up) * (0.6 + 0.6 * exposure[i] / 255) * (kn ? 1.7 : 1) * (0.8 + 0.5 * hash2(ix, iz, 21));
        if (w < 0.8) continue;
        const dx = (ox / l) * s, dz = (oz / l) * s;
        // 縁：稜線のいちばん高い所から風下へ。登山道の上には張り出さない（道は風上側を通る）
        let bx = x, bz = z, by = -Infinity;
        for (let k = -8; k <= 10; k += 1) { const yy = heightBase(t, x + dx * k, z + dz * k); if (yy > by) { by = yy; bx = x + dx * k; bz = z + dz * k; } }
        let k = 0.4;
        while (k < 9 && trailDistAt(t, bx + dx * k, bz + dz * k) < 2.4) k += 0.4;
        if (k >= 9 || trailDistAt(t, bx + dx * (k + w), bz + dz * (k + w)) < 2.4) continue;
        // 斜めに横切る道にもかからないように、道の手前まで幅を縮める（冬の踏み跡は雪庇を避けて付く）
        const cx = bx + dx * k, cz = bz + dz * k;
        const clear = (sd: number) => { for (let q = 0; q <= w * 1.5 + 1.5; q += 1.5) if (trailDistAt(t, cx + dx * q - dz * sd, cz + dz * q + dx * sd) < 3) return false; return true; };
        let half = 0;
        while (half < cell * 0.62 && clear(half) && clear(-half)) half += 1.5;
        half = Math.min(half - 1.5, cell * 0.62);
        if (half < 3) continue;
        const cap = Math.min(w, 5.5);
        if (lees) { out.cornices.push({ x: cx, z: cz, dx, dz, w: cap, cap, half, known: !!kn }); made = true; } else { fresh.push({ x: cx, z: cz, dx, dz, w: 0, cap, half, known: !!kn }); late = true; }
      }
    }
  }
  out.cornices.push(...fresh);
}

/** 割れ目の開き：雪がとけるにつれて広がる（5 月上旬 0.45、梅雨の終わり 0.76、8 月上旬 1。推定） */
export const seasonOpen = (month: number, day: number) => clamp(0.45 + (0.55 * (dayOfYear(month, day) - 124)) / 93, 0.25, 1.1);

function findCracks(t: Terrain, out: Pack) {
  const { nx, nz, h, cell, flags, snow } = t;
  const add = (kind: Crack['kind'], x: number, z: number, ax: number, az: number, half: number, w: number, depth: number) => {
    if (!inField(t, x, z, 12)) return;
    // 登山道の上には置かない（夏道・雪渓の道は、割れ目をよけて付けられている）
    for (let k = -1; k <= 1; k++) if (trailDistAt(t, x + ax * half * k, z + az * half * k) < 3.5) return;
    if (out.cracks.some((c) => Math.abs(c.x - x) < 9 && Math.abs(c.z - z) < 9)) return;
    out.cracks.push({ kind, x, z, ax, az, half, w, depth });
  };
  for (let iz = 2; iz < nz - 2; iz++) for (let ix = 2; ix < nx - 2; ix++) {
    const i = iz * nx + ix;
    if (!(flags[i] & F.SNOWFIELD) || snow[i] < 0.6) continue;
    const x = ix * cell, z = iz * cell, [gx, gz] = gradAt(t, x, z), g = Math.hypot(gx, gz);
    if (g < 0.2) continue;
    const ux = gx / g, uz = gz / g, u = hash2(ix, iz, 31), jx = x + 6 * (u - 0.5), jz = z + 6 * (hash2(ix, iz, 32) - 0.5);
    // 上の縁：岩との境目のすき間（シュルンド）
    const ex = Math.round(ix + ux * 1.4), ez = Math.round(iz + uz * 1.4);
    if (!(flags[ez * nx + ex] & F.SNOWFIELD) && t.ground[ez * nx + ex] === S.ROCK && u < 0.7) { add('schrund', jx + ux * 5, jz + uz * 5, -uz, ux, 6 + 4 * u, 0.7 + 0.8 * u, 3 + 5 * hash2(ix, iz, 33)); continue; }
    // 傾きが下で急になる所（引きのばされる）
    const yu = heightBase(t, x + ux * 15, z + uz * 15), yd = heightBase(t, x - ux * 15, z - uz * 15), bend = (h[i] - yd) / 15 - (yu - h[i]) / 15;
    if (bend > 0.06 && u < 0.45) add('crack', jx, jz, -uz, ux, 5 + 6 * u, 0.5 + 0.9 * hash2(ix, iz, 34), 1.5 + 5 * hash2(ix, iz, 35));
  }
  // 沢の上に残った雪の橋：川の線が、深い残雪の下をくぐる所
  const ponds = t.places.filter((p) => p.kind === 'pond');
  for (const line of t.rivers) for (let k = 0; k + 1 < line.length; k++) {
    const [x, z] = line[k];
    if (!(x > 20 && z > 20 && x < t.width - 20 && z < t.depth - 20) || snowAt(t, x, z) < 0.55 || ponds.some((p) => Math.hypot(p.x - x, p.z - z) < 70)) continue;
    if (hash2(Math.round(x), Math.round(z), 36) > 0.5) continue;
    const dx = line[k + 1][0] - x, dz = line[k + 1][1] - z, l = Math.hypot(dx, dz) || 1;
    add('bridge', x, z, dx / l, dz / l, Math.min(5.5, 3 + l / 3), 2.4, 2 + 2 * hash2(Math.round(x), 1, 37));
  }
}

function findStrays(t: Terrain, out: Pack) {
  if (t.region.id !== 'alps') return;
  for (const at of LOSE) {
    const [px, pz] = xzOf(t)(at);
    let best: { x: number; z: number; d: number; a: number } | null = null;
    // 近くの道から、尾根をゆるく下る向きへそれる
    for (const tr of t.trails) for (let i = 2; i < tr.pts.length - 2; i++) {
      const p = tr.pts[i], d = Math.hypot(p.x - px, p.z - pz);
      if (d > 350 || (best && d > best.d)) continue;
      const a = Math.atan2(tr.pts[i + 2].x - tr.pts[i - 2].x, tr.pts[i + 2].z - tr.pts[i - 2].z);
      best = { x: p.x, z: p.z, d, a };
    }
    if (!best) continue;
    let run: [number, number][] = [];
    for (const turn of [0.7, -0.7, 0.7 + Math.PI, -0.7 + Math.PI]) {
      const pts: [number, number][] = [[best.x, best.z]];
      let { x, z } = best, a = best.a + turn;
      for (let k = 0; k < 70; k++) {
        // まわりより高い所（尾根の背）を選びながら、下へ進む
        let bs = -Infinity, ba = a;
        for (let q = -2; q <= 2; q++) {
          const b = a + q * 0.18, x1 = x + Math.sin(b) * 9, z1 = z + Math.cos(b) * 9, y = heightBase(t, x1, z1), up = y - heightBase(t, x, z);
          const s = y - (heightBase(t, x1 + Math.cos(b) * 14, z1 - Math.sin(b) * 14) + heightBase(t, x1 - Math.cos(b) * 14, z1 + Math.sin(b) * 14)) / 2 - Math.max(0, up) * 2 - Math.max(0, -up - 1.6) * 4 - Math.abs(q) * 0.2;
          if (s > bs) { bs = s; ba = b; }
        }
        a = ba; x += Math.sin(a) * 3; z += Math.cos(a) * 3;
        if (!inField(t, x, z, 20) || snowAt(t, x, z) < 0.2 || Math.hypot(...gradAt(t, x, z)) > 0.85 || (k > 8 && trailDistAt(t, x, z) < 7)) break;
        pts.push([x, z]);
      }
      if (pts.length > run.length) run = pts;
    }
    if (run.length > 14) out.strays.push({ pts: run });
  }
}

// ---------------------------------------------------------------- 山行の間の状態

export interface SnowState {
  /** 前からの雪庇の、とけた残りの割合（0.7〜1） */
  grow: number;
  /** 山行のあいだに風が運んで付いた雪：吹いていく向き（45°ごと、0 が南、2 が東）の 8 つに分けて積む。1 で、その尾根の形なりの大きさ */
  drift: number[];
  /** 山行のあいだにとけて、割れ目が広がった分 */
  open: number;
  /** 登山道の踏み跡 0（消えた）〜1（よく踏まれて固い） */
  trace: number;
  /** 自分の足跡（新しい順ではなく、歩いた順。x・z・向き） */
  prints: number[];
  /** 崩れた雪庇・ブリッジの番号 */
  gone: Set<number>;
  goneCrack: Set<number>;
  seen: Record<string, number>;
  strayM: number;
}
/** 人の多さから、出発のときの踏み跡（推定：週末は濃い） */
export const newSnowState = (season: string, weekend: boolean, busy = 1): SnowState => ({
  grow: 1, drift: [0, 0, 0, 0, 0, 0, 0, 0], open: 0, trace: season === 'winter' ? clamp((weekend ? 0.85 : 0.6) * busy, 0, 1) : season === 'spring' ? 0.9 : 1, prints: [], gone: new Set(), goneCrack: new Set(), seen: {}, strayM: 0,
});

const PRINTS = 900;
const once = (s: GameState, k: string, gap: number, text: string, level: 'info' | 'warn' | 'danger', banner = 0) => {
  if (s.t - (s.snow.seen[k] ?? -1e9) < gap) return;
  s.snow.seen[k] = s.t;
  say(s, text, level, banner);
};

const DIRS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)]);
/** いまの張り出し（m）：前からの分と、この山行の風で付いた分。風の真下の側ほどよく育つ */
export function corniceW(c: Cornice, q?: SnowState): number {
  if (!q) return c.w;
  let add = 0;
  for (let k = 0; k < 8; k++) if (q.drift[k]) add += q.drift[k] * Math.max(0, DIRS[k][0] * c.dx + DIRS[k][1] * c.dz) ** 2;
  return Math.min(c.w * q.grow + c.cap * add, c.cap * 1.8);
}
/** いまの割れ目の幅と長さ。とけるほど広がり、雪の橋は短くなる */
export function crackDims(P: Pack, c: Crack, q?: SnowState): { w: number; half: number } {
  const open = Math.min(P.open + (q?.open ?? 0), 1.4);
  return c.kind === 'bridge' ? { w: c.w, half: c.half * (1.2 - 0.35 * open) } : { w: c.w * open, half: c.half * (0.85 + 0.15 * open) };
}

/** 雪と風で、雪庇が育ち、踏み跡が消える。人が歩けば踏み跡は戻る（1 時間あたり。推定） */
export function stepSnow(s: GameState, dt: number) {
  const q = s.snow, h = dt / 3600, w = s.weather.now;
  // 気温の分だけ雪渓がとけて、割れ目が広がる（暖かい 1 日で 6% ほど。推定）
  if (s.env.airC > 0) q.open = Math.min(0.4, q.open + s.env.airC * h * 0.0008);
  if (s.season.id !== 'winter' && s.season.id !== 'spring') return;
  const blow = smoothstep(7, 18, w.wind);
  // 降る雪と、積もった新雪が風で運ばれて、風下の側に付く
  const load = (w.snowfall * (0.3 + blow) * 0.03 + blow * smoothstep(5, 20, s.off.newSnow) * 0.012) * h;
  if (load > 0) { const k = ((Math.round(s.wind.dir / (Math.PI / 4)) % 8) + 8) % 8; q.drift[k] = Math.min(0.9, q.drift[k] + load); }
  if (s.env.airC > 2) { q.grow = Math.max(0.7, q.grow - 0.01 * h); for (let k = 0; k < 8; k++) q.drift[k] = Math.max(0, q.drift[k] - 0.01 * h); }
  const day = s.clock > 6 && s.clock < 15 ? 1 : 0, people = s.season.id === 'winter' ? 0.03 : 0.1;
  q.trace = clamp(q.trace * Math.exp(-h * (w.snowfall * 0.55 + (w.snowfall > 0.05 || s.off.newSnow > 5 ? blow * 0.35 : 0))) + day * people * h * (1 - w.snowfall), 0, 1);
  if (w.snowfall > 0.3 && q.prints.length) q.prints.splice(0, 3 * Math.ceil((q.prints.length / 3) * Math.min(1, w.snowfall * h * 0.8)));
}

const near = (g: Map<number, number[]>, x: number, z: number) => {
  const out: number[] = [], k = key(x, z);
  for (const dz of [-4096, 0, 4096]) for (const dx of [-1, 0, 1]) { const a = g.get(k + dz + dx); if (a) out.push(...a); }
  return out;
};

/** これより小さい張り出しは、ないのと同じ（m） */
export const MIN_W = 0.5;
/** 雪庇の上か：over は縁から何 m 風下へ出ているか（負なら稜線の側） */
export function corniceAt(t: Terrain, x: number, z: number, q?: SnowState): { i: number; c: Cornice; over: number; w: number } | null {
  const P = packOf(t);
  if (!P.cornices.length) return null;
  let best: { i: number; c: Cornice; over: number; w: number } | null = null;
  for (const i of near(P.grid, x, z)) {
    if (q?.gone.has(i)) continue;
    const c = P.cornices[i], rx = x - c.x, rz = z - c.z, side = Math.abs(rx * c.dz - rz * c.dx), over = rx * c.dx + rz * c.dz, w = corniceW(c, q);
    if (w < MIN_W || side > c.half || over < -12 || over > w + 1.5) continue;
    if (!best || Math.abs(over) < Math.abs(best.over)) best = { i, c, over, w };
  }
  return best;
}
export function crackAt(t: Terrain, x: number, z: number, q?: SnowState, pad = 0): { i: number; c: Crack } | null {
  const P = packOf(t);
  if (!P.cracks.length) return null;
  for (const i of near(P.cgrid, x, z)) {
    if (q?.goneCrack.has(i)) continue;
    const c = P.cracks[i], rx = x - c.x, rz = z - c.z, d = crackDims(P, c, q);
    if (Math.abs(rx * c.ax + rz * c.az) < d.half + pad && Math.abs(rx * c.az - rz * c.ax) < d.w / 2 + pad) return { i, c };
  }
  return null;
}

/** 雪庇の強さの低さ：寒い朝は小さく、暖かい春の午後は大きい（1 が、締まった残雪の朝） */
export function corniceWeak(hard: number, thaw: number, newSnow: number): number {
  return 0.45 + 2.6 * (1 - hard) ** 1.5 + 1.2 * smoothstep(10, 60, thaw) + 0.5 * smoothstep(10, 40, newSnow);
}
/** 雪の橋の薄さ：季節が進むほど、暖かい日の午後ほど薄い（1 が、6 月ごろの朝。推定） */
export const bridgeThin = (open: number, thaw: number) => clamp(0.7 + 1.64 * (open - 0.45), 0.4, 2) * (1 + 0.8 * smoothstep(10, 60, thaw));
/** 張り出しの上を 1 m 歩いて踏み抜く確率（推定） */
export const breakPerM = (over: number, w: number, load: number, weak: number) => clamp(0.09 * weak * (load / 80) ** 1.5 * (0.25 + over / w) ** 1.3, 0, 0.95);

/** 縁が見分けられるか：晴れていれば見える。霧や吹雪では、雪上の技術が高い人だけが気づく */
export function edgeSeen(s: GameState): boolean {
  const vis = 1 / Math.max(1e-6, s.weather.now.fog), dark = s.light < 0.15 && !s.player.lampOn;
  const skill = techOf(s.player.fit, s.off.exp).snow;
  return (vis > 110 && !dark) || skill >= (vis > 45 ? 58 : 75);
}
/** 踏み跡が消え、霧や吹雪でまわりも見えない */
export const whiteout = (s: GameState) => s.env.snow > 0.2 && s.snow.trace < 0.15 && s.weather.now.fog > 0.006;
/** 新雪で割れ目がふさがり、見えない */
export const crackHidden = (s: GameState) => s.off.newSnow > 6;

/** 進む先に、見えている割れ目があるか（歩いて入らない） */
export function crackBlock(s: GameState, x: number, z: number): string | null {
  if (s.sandbox || crackHidden(s)) return null;
  const k = crackAt(s.terrain, x, z, s.snow, 0.25);
  if (!k || k.c.kind === 'bridge' || crackAt(s.terrain, s.player.x, s.player.z, s.snow, 0.25)) return null;
  return k.c.kind === 'schrund' ? '岩と雪のすき間（シュルンド）が口を開けています。回り込みましょう' : '雪渓の割れ目です。端を回り込みましょう';
}

/** 踏み跡の固さ 0〜1（登山道の上・間違った踏み跡・自分の足跡） */
export function traceAt(s: GameState, x: number, z: number, onTrail: boolean): number {
  if (onTrail) return s.snow.trace;
  for (const st of packOf(s.terrain).strays) if (lineDist(st.pts, x, z) < 1.6) return s.snow.trace * 0.8;
  const P = s.snow.prints;
  for (let i = P.length - 36; i >= 0; i -= 9) if (Math.hypot(P[i] - x, P[i + 1] - z) < 1.2) return 0.4;
  return 0;
}
/** 深い雪で歩く速さの倍率：足もとが沈むほど遅い。踏み跡・ワカン・先頭を代われる仲間で楽になる */
export function wadeMul(snow: number, trace: number, wakan: boolean, mates: number): number {
  const deep = clamp((snow - 0.2) / 1.0, 0, 1), bare = wakan ? 1 - 0.35 * deep : 1 - 0.7 * deep;
  const swap = bare + (1 - bare) * 0.12 * Math.min(3, mates);
  return Math.max(swap, 1 - deep + deep * (0.3 + 0.55 * trace));
}

/** 歩いたあと：足跡・雪庇の踏み抜き・割れ目・間違った踏み跡 */
export function snowMoved(s: GameState, moved: number, kg: number, busy: boolean) {
  if (s.sandbox || moved <= 0) return;
  const t = s.terrain, p = s.player, q = s.snow, P = q.prints, snow = snowAt(t, p.x, p.z);
  if (snow < 0.15) return;
  const n = P.length;
  if (!n || Math.hypot(P[n - 3] - p.x, P[n - 2] - p.z) > 0.7) { P.push(p.x, p.z, p.heading); if (P.length > PRINTS) P.splice(0, 3); }
  const lv = s.hazardLevel === 0 ? 0.15 : s.hazardLevel, r = s.off.rng;
  // 雪庇
  const k = corniceAt(t, p.x, p.z, q);
  if (k) {
    const seen = edgeSeen(s);
    if (k.over > -7 && k.over <= 0.3 && seen) once(s, 'cor', 1500, `稜線の${side(k.c)}に雪庇が張り出しています。縁に近づかず、風上側を歩きましょう`, 'warn', 2.4);
    if (k.over > -9 && !seen) once(s, 'corfog', 2400, '白くて、どこまでが稜線か見えません。雪庇を踏み抜かないよう、縁から離れましょう', 'warn', 2.4);
    if (k.over > 0.3 && trailDistAt(t, p.x, p.z) > 2.5) {
      if (seen) once(s, 'coron', 60, '雪庇の上に乗っています！ 静かに戻りましょう', 'danger', 2);
      const hard = cellNow(s, p.x, p.z).hard || 0.6, weak = corniceWeak(hard, s.off.thaw, s.off.newSnow);
      const edge = k.over > k.w;
      if (!busy && (edge || r() < 1 - (1 - breakPerM(k.over, k.w, p.kg + kg, weak) * lv) ** moved)) breakCornice(s, k.i, k.c, k.w);
    }
  }
  // 割れ目・ブリッジ
  const c = busy ? null : crackAt(t, p.x, p.z, q);
  if (c) {
    const soft = 1 - (cellNow(s, p.x, p.z).hard || 0.6), load = ((p.kg + kg) / 80) ** 1.3;
    const pm = c.c.kind === 'bridge' ? 0.05 * (0.3 + 2.4 * soft) * load * bridgeThin(packOf(t).open + q.open, s.off.thaw) : crackHidden(s) ? 0.7 : 0.25;
    if (r() < 1 - (1 - clamp(pm * lv, 0, 0.95)) ** (moved * 2)) fallCrack(s, c.i, c.c);
  } else if (snow > 0.5) {
    const b = crackAt(t, p.x, p.z, q, 7);
    if (b && !crackHidden(s)) once(s, `ck${b.c.kind}`, 1500, b.c.kind === 'bridge' ? '沢の上に雪の橋（スノーブリッジ）が残っています。午後は緩んで崩れやすくなります' : '雪渓に割れ目があります。落ちないよう、離れて歩きましょう', 'warn', 2.2);
    else if (b) once(s, 'ckhid', 1500, '新しい雪で、割れ目が隠れているかもしれません。くぼんだ所を避けましょう', 'warn', 2.2);
  }
  // 間違った踏み跡
  if (packOf(t).strays.some((st) => lineDist(st.pts, p.x, p.z) < 2.5) && trailDistAt(t, p.x, p.z) > 12) {
    q.strayM += moved;
    if (q.strayM > (techOf(p.fit, s.off.exp).navi >= 55 ? 25 : 90)) once(s, 'stray', 1e9, 'この踏み跡は、登山道と違う尾根へ下っています。地図を見て、来た道を戻りましょう', 'warn', 3);
  } else q.strayM = Math.max(0, q.strayM - moved);
}

const side = (c: Cornice) => { const a = Math.atan2(c.dx, -c.dz); return ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][(Math.round(a / (Math.PI / 4)) + 8) % 8] + '側'; };

export function breakCornice(s: GameState, i: number, c: Cornice, w: number) {
  const p = s.player, P = packOf(s.terrain);
  // つながった所も、いっしょに崩れる
  for (const j of near(P.grid, c.x, c.z)) if (Math.hypot(P.cornices[j].x - c.x, P.cornices[j].z - c.z) < 17) s.snow.gone.add(j);
  s.snow.gone.add(i);
  p.x = clamp(c.x + c.dx * (w + 2) + (p.x - c.x) * Math.abs(c.dz), 3, s.terrain.width - 3);
  p.z = clamp(c.z + c.dz * (w + 2) + (p.z - c.z) * Math.abs(c.dx), 3, s.terrain.depth - 3);
  p.y = heightBase(s.terrain, p.x, p.z);
  s.off.fell = true;
  s.events.push({ type: 'terrain' });
  const cell: OffCell = cellNow(s, p.x, p.z), a = avalancheAt(s, p.x, p.z, cell);
  // 崩れた雪庇は、下の斜面の雪崩の引き金になる
  if (s.off.rng() < clamp(0.12 + a.p, 0, 0.9) && cell.deg > 28) { startAvalanche(s, a.kind); say(s, '雪庇を踏み抜いた！ 崩れた雪が、下の斜面の雪崩を起こした', 'danger', 3); } else {
    startSlide(s, '雪庇を踏み抜いた');
    const sl = p.slide!;
    sl.off = true; sl.vx += c.dx * 2.5; sl.vz += c.dz * 2.5;
  }
  markIncident(s);
}

function fallCrack(s: GameState, i: number, c: Crack) {
  const p = s.player, r = s.off.rng, mate = s.party.length > 0, g = offGear(s);
  s.snow.goneCrack.add(i);
  s.stats.slips++;
  p.mode = 'down'; p.modeT = 4;
  p.mental -= 12;
  markIncident(s);
  if (c.kind === 'bridge') {
    p.wet = 1; p.hp -= 6 + 12 * r(); p.core -= 0.5;
    say(s, '雪の橋が崩れ、下の沢へ落ちた。全身がずぶぬれだ。早く着替えて体を温めよう', 'danger', 3);
    if (r() < 0.25) { p.fracture = Math.max(p.fracture, 1) as 0 | 1 | 2; p.broken ??= 'leg'; }
    return;
  }
  const d = c.depth, name = c.kind === 'schrund' ? 'シュルンド（岩と雪のすき間）' : '雪渓の割れ目';
  if (g.rope && g.mate && r() < 0.85) { p.hp -= 3; say(s, `${name}に落ちかけたが、ロープで仲間が止めてくれた`, 'warn', 3); return; }
  p.hp -= (d < 2.5 ? 5 : d < 4.5 ? 16 : 28) * (0.7 + 0.6 * r());
  p.core -= mate ? 0.3 : 0.7;
  if (d >= 2.5 && r() < (d < 4.5 ? 0.35 : 0.7)) { p.fracture = 1; p.broken = r() < 0.35 ? 'arm' : 'leg'; }
  p.modeT = d < 2.5 ? 4 : d < 4.5 ? 10 : 20;
  say(s, `${name}に落ちた（深さ 約${Math.round(d)} m）。${d < 2.5 ? 'すぐにはい上がった' : mate ? '仲間が引き上げてくれた' : 'どうにか自力ではい上がった'}${p.fracture === 1 ? '。骨折している。動かずに救助を呼ぼう' : ''}`, 'danger', 3);
}
