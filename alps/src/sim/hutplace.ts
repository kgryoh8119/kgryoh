// 小屋の敷地：実物の棟の位置（hutsites.ts）に床の高さを決め、まわりの地形を細かい標高（hutdem.ts）と整地で合わせる。
// 地形・登山道を作る前に 1 回だけ計算し（prepareHutSites）、heightBase（terrain.ts）が siteHeight を通して使う
import { HUT_DEM, HUT_DEM_STEP } from './hutdem.ts';
import { ROUTE_BLDS, bldXZ, terracesOf } from './routehuts.ts';
import { ROUTE_YARDS, besideXZ } from './routebits.ts';
import { FUJI_BLDS, FUJI_SITES } from './fujihuts.ts';
import { KINPIRA, TAKAO_BLDS, TAKAO_SITES } from './takaohuts.ts';
import { TANZAWA_BLDS, TANZAWA_SITES } from './tanzawasan.ts';
import { TANIGAWA_BLDS } from './ichinokura.ts';
import { KISO_BLDS, KISO_SITES } from './kisohuts.ts';
import { ICHINOKURA_YARDS } from './ichiyards.ts';
import { hutSite, HELIPADS, type HutSite, type SiteBlock, type SiteDeck, type SiteYard, type YardEdge } from './hutsites.ts';

/** 入口の階より下の階（斜面の低い側だけ）。u は幅、v は長さの向きの範囲 */
export interface LowerFloor { y: number; u0: number; u1: number; v0: number; v1: number }

/** 棟の形（描画・当たり判定・テストで同じものを使う） */
export interface BlockInfo {
  site: HutSite;
  def: SiteBlock;
  /** 正面の向き（小屋の座標。±u か ±v） */
  front: [number, number];
  /** 下の階（上から順） */
  lower: LowerFloor[];
  decks: Deck[];
  yard?: YardPlan;
}
export interface Deck { x: number; z: number; rot: number; hw: number; hd: number; y: number; def: SiteDeck }

/** 石垣で囲んだ庭（世界の座標）。steps は上の端から下の端へ */
export interface YardPlan {
  /** 小屋の名前 */
  hut: string;
  y: number;
  poly: [number, number][];
  edge: YardEdge[];
  steps?: { x: number; z: number; dx: number; dz: number; len: number; w: number; n: number; y1: number };
  def: SiteYard;
  at: (e: number, s: number) => [number, number];
  box: [number, number, number, number];
}

export interface SiteBox { x: number; z: number; rot: number; hw: number; hd: number; floor: number; info: BlockInfo }

interface Pad { x: number; z: number; cs: number; sn: number; hw: number; hd: number; y: number; kind: 'flat' | 'cut' | 'fill'; r: number; /** 多角形の整地：ふちと、内へ縮める幅 */ poly?: [number, number][]; m?: number; /** 長さの向きの傾き（石段の下） */ g?: number }
interface Dem { x0: number; z0: number; n: number; h: Int16Array }

export interface HutGround {
  dems: Dem[];
  pads: Pad[];
  yards: YardPlan[];
  /** 16 m の升ごとの、関係する細かい標高と整地（なければ undefined）。順番は当てる順 */
  cells: ({ dems: Dem[]; pads: Pad[] } | undefined)[];
  mx: number;
  mz: number;
  /** 地名の点（siteKey）→ 棟 */
  boxes: Map<string, SiteBox[]>;
}

/** 地名の点の位置を鍵にする（名前はゲームの中で公式の書き方に直されるため） */
export const siteKey = (p: { x: number; z: number }) => `${p.x},${p.z}`;

const CELL = 16, STEP = 2.7;
const DEM_EDGE = 24, PAD_R = 14;
const sm = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
/** 方位（度）→ 箱の向き。長い辺が (sin, cos)＝(東, 南) を向く */
export const azRot = (az: number) => { const a = (az * Math.PI) / 180; return Math.atan2(Math.sin(a), -Math.cos(a)); };

function decode(b64: string): Int16Array {
  const s = atob(b64), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return new Int16Array(a.buffer);
}

function demHeight(d: Dem, x: number, z: number, y: number): number {
  const m = (d.n - 1) * HUT_DEM_STEP, e = Math.min(x - d.x0, d.x0 + m - x, z - d.z0, d.z0 + m - z);
  if (e <= 0) return y;
  const fx = (x - d.x0) / HUT_DEM_STEP, fz = (z - d.z0) / HUT_DEM_STEP;
  const i = Math.min(d.n - 2, Math.floor(fx)), j = Math.min(d.n - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * d.n + i;
  const a = d.h[k], b = d.h[k + 1], c = d.h[k + d.n], f = d.h[k + d.n + 1];
  if (a === -32768 || b === -32768 || c === -32768 || f === -32768) return y;
  const q = 2500 + ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + f * u) * v) / 10;
  return y + (q - y) * sm(0, DEM_EDGE, e);
}

/** 小屋の敷地の細かい標高（5 m 標高から。hutdem.ts）が効いている所 */
export const onHutDem = (S: HutGround, x: number, z: number) => S.dems.some((d) => demHeight(d, x, z, -1e5) > 0);

/** 多角形のふちまでの距離（中は負） */
export function polyDist(P: [number, number][], x: number, z: number): number {
  let on = false, best = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i], dx = bx - ax, dz = bz - az;
    if (az > z !== bz > z && x < (dx * (z - az)) / dz + ax) on = !on;
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * k - x, az + dz * k - z));
  }
  return on ? -best : best;
}

/** 石垣で囲んだ庭と、その石段の、足の乗る高さ。外なら null */
export function yardPlanY(S: HutGround | null, x: number, z: number): number | null {
  for (const p of S?.yards ?? []) {
    if (x < p.box[0] || z < p.box[1] || x > p.box[2] || z > p.box[3]) continue;
    const q = p.steps;
    if (q) {
      const a = (x - q.x) * q.dx + (z - q.z) * q.dz, b = (x - q.x) * q.dz - (z - q.z) * q.dx;
      if (a >= 0 && a <= q.len && Math.abs(b) <= q.w / 2) return p.y + ((q.y1 - p.y) * Math.min(q.n, Math.floor((a / q.len) * q.n) + 1)) / q.n + 0.02;
    }
    if (polyDist(p.poly, x, z) <= 0) return p.y + 0.05;
  }
  return null;
}

/** 整地した長方形のふちからの距離（中は 0） */
function padDist(p: Pad, x: number, z: number): number {
  if (p.poly) return Math.max(0, polyDist(p.poly, x, z) + p.m!);
  const dx = x - p.x, dz = z - p.z;
  if (p.r > 0) return Math.max(0, Math.hypot(dx, dz) - p.r);
  const u = Math.abs(dx * p.cs - dz * p.sn) - p.hw, v = Math.abs(dx * p.sn + dz * p.cs) - p.hd;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
}

/**
 * 敷地の中の地面の高さ。y はもとの地形の高さ。
 * 建物の下は、床より高い所を切る（cut）のと、石垣の足もとより低い所を岩で受ける（fill）だけ。
 * テラス・ヘリポート（flat）は切り盛りして平らにし、ふちから急な斜面でもとへ戻す
 */
export function siteHeight(S: HutGround, x: number, z: number, y: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const c = cx < 0 || cz < 0 || cx >= S.mx || cz >= S.mz ? undefined : S.cells[cz * S.mx + cx];
  if (!c) return y;
  for (const d of c.dems) y = demHeight(d, x, z, y);
  for (const p of c.pads) {
    const d = padDist(p, x, z);
    if (d > PAD_R) continue;
    if (p.kind === 'fill') {
      y = Math.max(y, p.y - Math.max(0, d - 0.6) * 2 - d * d * 0.25);
    } else if (p.kind === 'flat') {
      // ふちの外 2.4 m までは平らにする（地面を描く網目が 3 m 間隔なので、ふちが欠けて見えるのを避ける）
      const q = Math.max(0, d - 2.4), k = q * 1.5 + q * q * 0.25, py = p.g ? p.y + p.g * Math.min(p.hd, Math.max(-p.hd, (x - p.x) * p.sn + (z - p.z) * p.cs)) : p.y;
      y = Math.min(py + k, Math.max(py - k, y));
    } else {
      const q = Math.max(0, d - 2.2);
      y = Math.min(y, p.y + q * 1.3 + q * q * 0.25);
    }
  }
  return y;
}

/** 細かな凹凸をどれだけ残すか（テラス・ヘリポート・建物の下は 0、離れると 1） */
export function siteRough(S: HutGround, x: number, z: number): number {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  const c = cx < 0 || cz < 0 || cx >= S.mx || cz >= S.mz ? undefined : S.cells[cz * S.mx + cx];
  if (!c) return 1;
  let k = 1;
  for (const p of c.pads) k = Math.min(k, sm(0.8, 5, padDist(p, x, z)));
  return k;
}

/** テラスの上なら、その床の高さ（歩く人の足もと） */
export function siteDeckY(S: HutGround | null, x: number, z: number): number | null {
  if (!S) return null;
  const yy = yardPlanY(S, x, z);
  if (yy !== null) return yy;
  const c = S.cells[Math.floor(z / CELL) * S.mx + Math.floor(x / CELL)];
  if (c) for (const p of c.pads) if (p.kind === 'flat' && p.r === 0 && !p.poly && !p.g && padDist(p, x, z) <= 0) return p.y + 0.05;
  return null;
}

type Line = [number, number][];
/** 線を 16 区間ずつに分けた外わく。いまの最短より遠いかたまりは調べない（答えは同じで、組み立てが速い） */
const chunks = new WeakMap<Line[], [L: Line, i0: number, i1: number, x0: number, x1: number, z0: number, z1: number][]>();
function lineDist(lines: Line[], x: number, z: number): number {
  let best = Infinity, C = chunks.get(lines);
  if (!C) {
    C = [];
    for (const L of lines) for (let a = 1; a < L.length; a += 16) {
      const b = Math.min(L.length, a + 16), q = L.slice(a - 1, b), xs = q.map((p) => p[0]), zs = q.map((p) => p[1]);
      C.push([L, a, b, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]);
    }
    chunks.set(lines, C);
  }
  for (const [L, i0, i1, x0, x1, z0, z1] of C) if (Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(z0 - z, z - z1, 0)) <= best) for (let i = i0; i < i1; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], dx = bx - ax, dz = bz - az;
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * k - x, az + dz * k - z));
  }
  return best;
}

/** 道と壁のあいだに空ける幅（m） */
export const HUT_TRAIL_GAP = 1.4;
/** 石垣の高さの上限（m。推定） */
export const WALL_MAX = 3.5;

/**
 * 小屋の棟・テラス・ヘリポートの敷地を決める。base は 15 m 格子の地形の高さ、paths は地図の登山道。
 * 地図の道と外形は別々のデータで 1〜3 m 食い違う所があるので、道にかかる棟だけ道から離れる向きに寄せる（最大 6 m。だめなら縮め、別棟なら置かない）
 */
export function prepareHutSites(meta: { lonW: number; latN: number; mLon: number; mLat: number }, width: number, depth: number,
  places: { name: string; kind: string; x: number; z: number }[], paths: Line[], base: (x: number, z: number) => number, region = 'alps'): HutGround {
  const mx = Math.ceil(width / CELL) + 1, mz = Math.ceil(depth / CELL) + 1;
  const S: HutGround = { dems: HUT_DEM.filter((d) => d.region === region).map((d) => ({ x0: d.x0, z0: d.z0, n: d.n, h: decode(d.b64) })), pads: [], yards: [], cells: new Array(mx * mz), mx, mz, boxes: new Map() };
  /** 升の表を作り直す（敷地を足す・並べ替えるたびに） */
  const reach = (x0: number, z0: number, x1: number, z1: number, f: (c: { dems: Dem[]; pads: Pad[] }) => void) => {
    for (let j = Math.max(0, Math.floor(z0 / CELL)); j <= Math.min(mz - 1, Math.floor(z1 / CELL)); j++) {
      for (let i = Math.max(0, Math.floor(x0 / CELL)); i <= Math.min(mx - 1, Math.floor(x1 / CELL)); i++) f(S.cells[j * mx + i] ??= { dems: [], pads: [] });
    }
  };
  const putPad = (p: Pad) => {
    // 回した長方形を囲む箱
    const w = Math.abs(p.cs) * p.hw + Math.abs(p.sn) * p.hd + p.r + PAD_R, d = Math.abs(p.sn) * p.hw + Math.abs(p.cs) * p.hd + p.r + PAD_R;
    reach(p.x - w, p.z - d, p.x + w, p.z + d, (c) => c.pads.push(p));
  };
  for (const d of S.dems) reach(d.x0, d.z0, d.x0 + d.n * HUT_DEM_STEP, d.z0 + d.n * HUT_DEM_STEP, (c) => c.dems.push(d));
  /** 整地する前の、敷地の自然な地面 */
  const nat = (x: number, z: number) => { let y = base(x, z); for (const d of S.dems) y = demHeight(d, x, z, y); return y; };
  const add = (p: Omit<Pad, 'cs' | 'sn'> & { rot: number }) => {
    const { rot, ...q } = p, k = { ...q, cs: Math.cos(rot), sn: Math.sin(rot) };
    S.pads.push(k);
    putPad(k);
  };
  // 地図に外形のない建物（routehuts.ts）：床より高い土を切り、前のデッキの下をならす
  const routePads = () => {
    for (const b of ROUTE_BLDS) if (b.region === region && b.floor !== undefined) {
      const { x, z } = bldXZ(b, meta), rot = azRot(b.az), cs = Math.cos(rot), sn = Math.sin(rot);
      for (const q of b.pads ?? []) add({ x: x + q.u * cs + q.v * sn, z: z - q.u * sn + q.v * cs, rot, hw: q.hw, hd: q.hd, y: q.y, kind: 'flat', r: 0 });
      add({ x, z, rot, hw: b.W / 2, hd: b.L / 2, y: b.floor - 0.15, kind: 'cut', r: 0 });
    }
    // 道のわきの小さな広場（routebits.ts）
    if (region === 'tanigawa') for (const q of ICHINOKURA_YARDS) {
      const c = besideXZ(meta, [...q.at, q.az], 0), p = besideXZ(meta, [...q.at, q.az], q.off);
      add({ x: p.x, z: p.z, rot: Math.atan2(p.dx, p.dz), hw: q.hw, hd: q.hd, y: nat(c.x, c.z) + q.dy, kind: 'flat', r: 0, g: q.g });
    }
    // 金比羅台の土の広場（takaoroad.ts）：1 m 標高で東西に平らな所。東の縁を道が通る
    if (region === 'takao') { const x = (KINPIRA[1] - meta.lonW) * meta.mLon, z = (meta.latN - KINPIRA[0]) * meta.mLat; add({ x, z, rot: 0, hw: 12.5, hd: 6.5, y: nat(x + 3, z), kind: 'flat', r: 0 }); }
    for (const q of ROUTE_YARDS) if (q.region === region) {
      const c = besideXZ(meta, q.at, 0), p = besideXZ(meta, q.at, q.off, q.on);
      add({ x: p.x, z: p.z, rot: Math.atan2(p.dx, p.dz), hw: q.hw, hd: q.hd, y: nat(c.x, c.z) + q.dy, kind: 'flat', r: 0, g: q.g });
    }
  };
  /** 棟を 1 つ、道にかからない所へ寄せる（だめなら縮める） */
  const fit = (def: SiteBlock, x: number, z: number, lines: Line[]) => {
    let hw = def.W / 2, hd = def.L / 2;
    const rot = azRot(def.az), cs = Math.cos(rot), sn = Math.sin(rot);
    const world = (u: number, v: number): [number, number] => [x + u * cs + v * sn, z - u * sn + v * cs];
    /** 道にいちばん近い壁の点までの隙間（中を通るときは 0） */
    const gap = () => {
      let g = Infinity, gu = 0, gv = 0;
      const nu = Math.ceil(hw * 2 / 1.2), nv = Math.ceil(hd * 2 / 1.2);
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const u = -hw + (2 * hw * i) / nu, v = -hd + (2 * hd * j) / nv, d = lineDist(lines, ...world(u, v));
        if (d < HUT_TRAIL_GAP) { gu += u; gv += v; }
        g = Math.min(g, d);
      }
      return { g, gu, gv };
    };
    let ok = false;
    for (let k = 0; k < 24; k++) {
      const { g, gu, gv } = gap();
      if (g >= HUT_TRAIL_GAP) { ok = true; break; }
      if (k < 12) {
        // かかっている所の反対へ寄せる
        const l = Math.hypot(gu, gv) || 1, [wx, wz] = world((-gu / l) * 0.5, (-gv / l) * 0.5);
        x = wx; z = wz;
      } else if (Math.abs(gu) / hw > Math.abs(gv) / hd) { hw -= 0.25; const [wx, wz] = world(-Math.sign(gu) * 0.25, 0); x = wx; z = wz; }
      else { hd -= 0.4; const [wx, wz] = world(0, -Math.sign(gv) * 0.4); x = wx; z = wz; }
    }
    return { x, z, hw, hd, rot, ok, world };
  };
  // 富士山の小屋（fujihuts.ts）：斜面を切った段に建て、前に細い通路をつける。高尾の茶屋とお堂（takaohuts.ts）も同じ仕組み
  const fujiPads = (list: Record<string, HutSite>[]) => {
    const cuts: (() => void)[] = [];
    for (const [name, site] of list.flatMap((q) => Object.entries(q))) {
      const ax = (site.lon - meta.lonW) * meta.mLon, az = (meta.latN - site.lat) * meta.mLat, lines = paths.filter((L) => L.some((p) => Math.hypot(p[0] - ax, p[1] - az) < 200));
      // 空中写真と地図の道は数 m〜10 m ずれるので、道にかかるときは小屋のまとまりごと道から離す（並びはそのまま）
      const probe = site.blocks.map((d) => {
        const rot = azRot(d.az), cs = Math.cos(rot), sn = Math.sin(rot), P: [number, number][] = [], nu = Math.ceil(d.W / 2), nv = Math.ceil(d.L / 2);
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = (i / nu - 0.5) * d.W, v = (j / nv - 0.5) * d.L; P.push([ax + d.e + u * cs + v * sn, az + d.s - u * sn + v * cs]); }
        return P;
      }).flat();
      let sx = 0, sz = 0, best = Infinity;
      if (!site.blocks[0].fj?.thru) for (let r = 0; r <= 14 && r < best; r++) for (let k = 0; k < (r ? 24 : 1); k++) {
        const a = (k * Math.PI) / 12, dx = Math.sin(a) * r, dz = Math.cos(a) * r;
        let c = r;
        for (const p of probe) if (lineDist(lines, p[0] + dx, p[1] + dz) < HUT_TRAIL_GAP) c += 0.6;
        if (c < best - 0.01) { best = c; sx = dx; sz = dz; }
      }
      const out: SiteBox[] = [];
      for (const def of site.blocks) {
        const q = fit(def, ax + sx + def.e, az + sz + def.s, def.fj?.thru ? [] : lines), { x, z, rot, hw, hd, world } = q;
        if ((!q.ok && !def.main) || hw < 1.2 || hd < 1.5) continue;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i <= 8; i++) for (let j = 0; j <= 12; j++) { const y = nat(...world((i / 4 - 1) * hw, (j / 6 - 1) * hd)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        const f = (def.front! * Math.PI) / 180, s = Math.cos(rot) * Math.sin(f) + Math.sin(rot) * Math.cos(f) >= 0 ? 1 : -1, e = Math.sin(rot) * Math.sin(f) - Math.cos(rot) * Math.cos(f);
        // 正面が短い辺の側（お堂の妻入り）
        const front: [number, number] = site.style === 'takao' && Math.abs(e) > 0.71 ? [0, e > 0 ? 1 : -1] : [s, 0];
        // 床：山側を深く切り、谷側は石垣で受ける
        out.push({ x, z, rot, hw, hd, floor: def.y ?? (def.fj?.legs ? hi + 0.1 : hi - lo < 1 ? hi + 0.1 : hi - Math.min(2.2, (hi - lo) * 0.55) + 0.15), info: { site, def, front, lower: [], decks: [] } });
      }
      // 床の差は実測（dy）。基準は、棟ごとに地面から出した床の平均（棟の長さで重みをつける）
      const top = out.reduce((s, b) => s + (b.floor - (b.info.def.dy ?? 0)) * b.hd, 0) / out.reduce((s, b) => s + b.hd, 0);
      for (const b of out) {
        b.floor = top + (b.info.def.dy ?? 0);
        const { def, front: [s] } = b.info, w = def.fj?.pass ?? 0, y = b.floor - 0.12;
        if (w) {
          const at = (u: number): [number, number] => [b.x + s * (b.hw + u) * Math.cos(b.rot), b.z - s * (b.hw + u) * Math.sin(b.rot)], [x, z] = at(w / 2);
          b.info.decks.push({ x, z, rot: b.rot, hw: w / 2, hd: b.hd, y, def: { e: 0, s: 0, L: b.hd * 2, W: w, az: def.az, kind: 'gravel', bare: true, rail: false } });
          // 地面はふちの外 2.4 m まで平らになるので、その分だけ壁の側へ縮める
          const h = Math.max(0.2, (w - 2.2) / 2), [px, pz] = at(h);
          add({ x: px, z: pz, rot: b.rot, hw: h, hd: Math.max(1, b.hd - 1.2), y, kind: 'flat', r: 0 });
        }
        cuts.push(() => add({ x: b.x, z: b.z, rot: b.rot, hw: b.hw, hd: b.hd, y: b.floor - 0.15, kind: 'cut', r: 0 }));
      }
      S.boxes.set(name, out);
    }
    for (const f of cuts) f();
  };
  // 棟の表・ヘリポートは北アルプスだけ。練習の山は建物の外形（buildings.ts）で建てる（前の広場・デッキと、床の下に出る山側の土だけ、ここでならす）
  if (region !== 'alps') {
    for (const h of terracesOf(region)) {
      const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
      add({ x: h.x, z: h.z, rot: h.rot, hw: h.hw, hd: h.hd, y: h.floor - 0.15, kind: 'cut', r: 0 });
      for (const q of h.yards) add({ x: h.x + q.u * cs + q.v * sn, z: h.z - q.u * sn + q.v * cs, rot: h.rot, hw: q.hw, hd: q.hd, y: q.y, kind: 'flat', r: 0 });
    }
    if (region === 'fuji') fujiPads([FUJI_SITES, FUJI_BLDS]);
    if (region === 'takao') fujiPads([TAKAO_SITES, TAKAO_BLDS]);
    if (region === 'tanzawa') fujiPads([TANZAWA_SITES, TANZAWA_BLDS]);
    if (region === 'tanigawa') fujiPads([TANIGAWA_BLDS]);
    if (region === 'kisokoma') fujiPads([KISO_SITES, KISO_BLDS]);
    routePads();
    return S;
  }
  const cuts: (() => void)[] = [];
  const used = new Map<string, number>();
  for (const pl of places) {
    const n = used.get(pl.name) ?? 0;
    used.set(pl.name, n + 1);
    if (pl.kind !== 'hut' && pl.kind !== 'shelter' && pl.name !== '黒部五郎小舎') continue;
    const key = n ? `${pl.name}#${n}` : pl.name;
    const site = hutSite(key);
    if (!site) continue;
    const ax = (site.lon - meta.lonW) * meta.mLon, az = (meta.latN - site.lat) * meta.mLat;
    const lines = paths.filter((L) => L.some((p) => Math.hypot(p[0] - ax, p[1] - az) < 260));
    const out: SiteBox[] = [];
    for (const def of site.blocks) {
      const q = fit(def, ax + def.e, az + def.s, lines), { x, z, hw, hd, rot, ok, world } = q;
      if (!ok && !def.main) continue;
      if (!def.bit && (hw < 1.2 || hd < 1.2)) continue;
      // 床：床の中のいちばん高い地面に合わせる。急な斜面では山側を少し（1.5 m まで）切る
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 12; j++) { const y = nat(...world((i / 4 - 1) * hw, (j / 6 - 1) * hd)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const floor = def.y ?? hi - Math.min(1.5, (hi - lo) * 0.35) + 0.3;
      out.push({ x, z, rot, hw, hd, floor, info: { site, def, front: [1, 0], lower: [], decks: [] } });
    }
    const main = out.find((b) => b.info.def.main);
    if (!main) continue;
    // 本館とつながる棟は、床の差が小さければ同じ高さにそろえる
    for (const b of out) if (b !== main && b.info.def.y === undefined && Math.abs(b.floor - main.floor) < 1.2) b.floor = Math.max(main.floor, b.floor - 0.6);
    for (const d of site.decks ?? []) {
      const k: Deck = { x: ax + d.e, z: az + d.s, rot: azRot(d.az), hw: d.W / 2, hd: d.L / 2, y: main.floor + (d.dy ?? -0.15), def: d };
      main.info.decks.push(k);
      if (d.kind === 'stilt') continue;
      const m = d.inset ?? 0;
      add({ x: k.x, z: k.z, rot: k.rot, hw: k.hw - m, hd: k.hd - m, y: k.y, kind: 'flat', r: 0 });
    }
    if (site.yard) {
      const Y = site.yard, at = (e: number, s: number): [number, number] => [ax + e, az + s], poly = Y.poly.map(([e, s]) => at(e, s));
      const plan: YardPlan = { hut: pl.name, y: Y.y, poly, edge: Y.poly.map((q) => q[2]), def: Y, at, box: [Infinity, Infinity, -Infinity, -Infinity] };
      const pts = poly.slice();
      if (Y.steps) {
        const [x0, z0] = at(...Y.steps.top), [x1, z1] = at(...Y.steps.foot), len = Math.hypot(x1 - x0, z1 - z0), y1 = nat(x1, z1);
        plan.steps = { x: x0, z: z0, dx: (x1 - x0) / len, dz: (z1 - z0) / len, len, w: Y.steps.w, n: Math.max(1, Math.round((Y.y - y1) / 0.17)), y1 };
        pts.push([x1 - 2, z1 - 2], [x1 + 2, z1 + 2]);
      }
      for (const [x, z] of pts) plan.box = [Math.min(plan.box[0], x), Math.min(plan.box[1], z), Math.max(plan.box[2], x), Math.max(plan.box[3], z)];
      const [bx0, bz0, bx1, bz1] = plan.box;
      // 石垣のすぐ外から地面が下がるように、平らにする範囲をふちから内へ縮める。庭の面は render/hutyard.ts が描く
      add({ x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2, rot: 0, hw: (bx1 - bx0) / 2, hd: (bz1 - bz0) / 2, y: Y.y, kind: 'flat', r: 0, poly, m: 2.4 });
      const q = plan.steps;
      // 石段の下：段より低い坂にする（両わきは、地面の網目 1 つ分まで）
      if (q) add({ x: q.x + (q.dx * q.len) / 2, z: q.z + (q.dz * q.len) / 2, rot: Math.atan2(q.dx, q.dz), hw: q.w / 2 + 0.6, hd: q.len / 2, y: (Y.y + q.y1) / 2 - 0.3, kind: 'flat', r: 0, g: (q.y1 - Y.y) / q.len });
      main.info.yard = plan;
      S.yards.push(plan);
    }
    for (const b of out) cuts.push(() => add({ x: b.x, z: b.z, rot: b.rot, hw: b.hw, hd: b.hd, y: b.floor - 0.15, kind: 'cut', r: 0 }));
    // 床の下が開いた物置（表の open）：その端だけ、床より低く切る
    for (const b of out) if (b.info.def.open) cuts.push(() => {
      const q = b.info.def.open! / 2, v = b.hd - q;
      add({ x: b.x + v * Math.sin(b.rot), z: b.z + v * Math.cos(b.rot), rot: b.rot, hw: b.hw, hd: q, y: b.floor - 1.2, kind: 'cut', r: 0 });
    });
    S.boxes.set(siteKey(pl), out);
    // 正面：表の方位、なければ道に近く、地面が床の高さに近い側（長い辺を先に）
    for (const b of out) cuts.push(() => {
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      const sides: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const dirOf = ([u, v]: [number, number]) => [u * cs + v * sn, -u * sn + v * cs];
      const cost = (q: [number, number]) => {
        const [dx, dz] = dirOf(q);
        if (b.info.def.front !== undefined) { const a = (b.info.def.front * Math.PI) / 180; return -(dx * Math.sin(a) - dz * Math.cos(a)); }
        const r = (q[0] ? b.hw : b.hd) + 2, x = b.x + dx * r, z = b.z + dz * r;
        // となりの棟でふさがれる側は選ばない
        const shut = out.some((o) => { const ex = x - o.x, ez = z - o.z, c = Math.cos(o.rot), s = Math.sin(o.rot); return o !== b && Math.abs(ex * c - ez * s) < o.hw + 0.5 && Math.abs(ex * s + ez * c) < o.hd + 0.5; });
        return (shut ? 50 : 0) + Math.abs(siteHeight(S, x, z, base(x, z)) - b.floor) * 2 + lineDist(lines, x, z) * 0.12 + (q[1] ? 2 : 0);
      };
      b.info.front = sides.slice().sort((p, q) => cost(p) - cost(q))[0];
    });
  }
  // ヘリポート
  for (const h of Object.values(HELIPADS)) {
    const x = (h.lon - meta.lonW) * meta.mLon, z = (meta.latN - h.lat) * meta.mLat;
    const ys: number[] = [nat(x, z)];
    for (let a = 0; a < 8; a++) ys.push(nat(x + Math.cos(a * 0.785) * h.r * 0.8, z + Math.sin(a * 0.785) * h.r * 0.8));
    ys.sort((a, b) => a - b);
    add({ x, z, rot: 0, hw: 0, hd: 0, y: ys[5], kind: 'flat', r: h.r + 0.7 });
  }
  for (const f of cuts) f();
  routePads();
  // 下の階：整地が全部済んだ地面で、低い側に階を足せる所を探す
  const now = (x: number, z: number) => siteHeight(S, x, z, base(x, z));
  const fills: (Omit<Pad, 'cs' | 'sn'> & { rot: number })[] = [];
  for (const list of S.boxes.values()) for (const b of list) {
    addLower(b, now);
    const { lower, def } = b.info, cs = Math.cos(b.rot), sn = Math.sin(b.rot);
    // 掘り込んで造った下の階（表の dig）：山側の土を床まで切る
    if (def.dig) for (const l of lower) {
      const u = (l.u0 + l.u1) / 2, v = (l.v0 + l.v1) / 2;
      add({ x: b.x + u * cs + v * sn, z: b.z - u * sn + v * cs, rot: b.rot, hw: (l.u1 - l.u0) / 2, hd: (l.v1 - l.v0) / 2, y: l.y - 0.15, kind: 'cut', r: 0 });
    }
    // 石垣の高さは WALL_MAX まで。その下は岩で受ける（5 m 格子の標高では、岩場のふちが実物よりなだらかに落ちているため。推定）
    const foot = (lower.at(-1)?.y ?? b.floor) - WALL_MAX;
    fills.push({ x: b.x, z: b.z, rot: b.rot, hw: b.hw, hd: b.hd, y: foot, kind: 'fill', r: 0 });
  }
  // 岩の受けは、切り土・テラスより先に当てる（となりの棟を埋めない）
  const rest = S.pads.splice(0);
  for (const c of S.cells) if (c) c.pads.length = 0;
  for (const f of fills) add(f);
  for (const p of rest) { S.pads.push(p); putPad(p); }
  return S;
}

/**
 * 斜面の低い側に、下の階を足す。階の床より地面が高い所（0.2 m まで）には作らない（山に埋めない）。
 * 棟の端から奥へ 2.5 m 以上とれる辺のうち、いちばん広くとれる辺を選ぶ
 */
function addLower(b: SiteBox, at: (x: number, z: number) => number) {
  const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
  const g = (u: number, v: number) => at(b.x + u * cs + v * sn, b.z - u * sn + v * cs);
  const dig = b.info.def.dig ?? 0;
  let R = { u0: -b.hw, u1: b.hw, v0: -b.hd, v1: b.hd };
  for (let k = 1; k <= (b.info.def.below ?? 0); k++) {
    const y = b.floor - STEP * k;
    /** u の列（または v の行）が、下の階を置けるほど低いか */
    const lowRow = (alongU: boolean, p: number, q0: number, q1: number) => {
      const n = Math.max(2, Math.ceil((q1 - q0) / 1));
      let over = 0;
      for (let i = 0; i <= n; i++) { const q = q0 + ((q1 - q0) * i) / n, d = (alongU ? g(p, q) : g(q, p)) - y - 0.2; if (d > dig) return false; if (d > 0) over++; }
      return over <= n * 0.6;
    };
    let best: LowerFloor | null = null, bestA = 0;
    for (const [alongU, s] of [[true, 1], [true, -1], [false, 1], [false, -1]] as [boolean, number][]) {
      const [p0, p1, q0, q1] = alongU ? [R.u0, R.u1, R.v0, R.v1] : [R.v0, R.v1, R.u0, R.u1];
      let d = 0;
      while (d + 0.5 <= p1 - p0 && lowRow(alongU, s > 0 ? p1 - d - 0.5 : p0 + d + 0.5, q0, q1) && (d > 0 || lowRow(alongU, s > 0 ? p1 : p0, q0, q1))) d += 0.5;
      if (d < 2.5) continue;
      const a = d * (q1 - q0);
      if (a <= bestA) continue;
      bestA = a;
      const lo = s > 0 ? p1 - d : p0, hi = s > 0 ? p1 : p0 + d;
      best = alongU ? { y, u0: lo, u1: hi, v0: R.v0, v1: R.v1 } : { y, u0: R.u0, u1: R.u1, v0: lo, v1: hi };
    }
    if (!best) return;
    b.info.lower.push(best);
    R = best;
  }
}
