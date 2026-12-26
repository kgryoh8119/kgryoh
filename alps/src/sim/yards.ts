// 人がふつうに歩いてよい、踏まれた地面：小屋の入口と前庭、広場、テント場、ヘリポート、山頂。
// ここは、コース外・高山植物の扱い（offcourse.ts）にしない。ハイマツ・草・花・木も生やさない（scrub.ts・trees.ts・render/alpine.ts・trail.ts・props.ts）。
// 範囲は小屋の外形・テラス・テント場・ヘリポートの表と、空中写真の砂れきの所（bare.ts）から決めた推定
import { slopeAt, type Terrain } from './terrain.ts';
import { TENT_SITES } from './hutsites.ts';
import { bareAt } from './bare.ts';
import { inTentSite, tentAreas, tentSpots } from './tents.ts';
import { polyDist, yardPlanY } from './hutplace.ts';
import { onSummitThing } from './summits.ts';
import { plazaD } from './landmarks.ts';
import { smoothstep } from './noise.ts';

/** 中心・向き・半分の幅と長さ（0 なら円）・外へ広げる幅（m） */
interface Zone { x: number; z: number; c: number; s: number; hw: number; hd: number; m: number; /** 輪郭のあるテント場 */ poly?: [number, number][] }
/** 建物のまわり・入口の前へ広げる幅（m） */
const AROUND = 5, SMALL = 2.5, FRONT = 13, DECK = 2.5, SUMMIT = 7, TENT = 4.5;
const CELL = 32;

const cache = new WeakMap<object, Map<number, Zone[]>>();
const keyOf = (x: number, z: number) => Math.floor(z / CELL) * 65536 + Math.floor(x / CELL);

function build(t: Terrain): Map<number, Zone[]> {
  const out: Zone[] = [];
  const box = (o: { x: number; z: number; rot: number; hw: number; hd: number }, m: number) => out.push({ x: o.x, z: o.z, c: Math.cos(o.rot), s: Math.sin(o.rot), hw: o.hw, hd: o.hd, m });
  const disc = (x: number, z: number, r: number) => out.push({ x, z, c: 1, s: 0, hw: 0, hd: 0, m: r });
  for (const h of t.huts) {
    const def = h.block?.def, small = h.annex === 2 || !!def?.small;
    box(h, small ? SMALL : h.block ? AROUND : 8);
    for (const d of h.block?.decks ?? []) box(d, DECK);
    // 入口のある棟は、正面の側を広く
    if (small && !def?.board) continue;
    const [fu, fv] = h.block?.front ?? [1, 0];
    if (h.annex && !def?.board && !def?.main) continue;
    const c = Math.cos(h.rot), s = Math.sin(h.rot), k = FRONT / 2, u = fu * (h.hw + k), v = fv * (h.hd + k);
    box({ x: h.x + u * c + v * s, z: h.z - u * s + v * c, rot: h.rot, hw: fu ? k : h.hw, hd: fv ? k : h.hd }, 2);
  }
  // 八ヶ岳の森の大岩と道ばたの物のまわりは、踏まれた庭にしない（苔の床のまま）
  for (const b of t.blds) if (!(t.region.id === 'akadake' && b.label === 'statue')) box(b, SMALL);
  for (const h of t.helipads) disc(h.x, h.z, Math.max(h.clear, h.r + 2));
  for (const p of t.places) {
    if (p.kind !== 'tentsite') continue;
    const A = tentAreas(t, p.tentOf);
    for (const poly of A) {
      const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, c: 1, s: 0, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, m: 1, poly });
    }
    if (A.length) continue;
    const site = p.tentOf ? TENT_SITES[p.tentOf] : undefined;
    // 位置を確かめたテント場は全体。まだの所は、テントを張る所のまわりだけ（まわりの本物のハイマツまで消さない）
    if (site) disc(p.x, p.z, site.r + 2); else for (const q of tentSpots(t, p, 1)) disc(q.x, q.z, TENT);
    // 決めた区画が、円の外まで並ぶ所（北穂高岳の南稜）
    for (const [e, s] of site?.spots ?? []) if (Math.hypot(e, s) > site!.r) disc(p.x + e, p.z + s, TENT);
  }
  const grid = new Map<number, Zone[]>();
  for (const q of out) {
    const r = Math.hypot(q.hw, q.hd) + q.m + 3;
    for (let j = Math.floor((q.z - r) / CELL); j <= Math.floor((q.z + r) / CELL); j++) for (let i = Math.floor((q.x - r) / CELL); i <= Math.floor((q.x + r) / CELL); i++) {
      const k = j * 65536 + i, l = grid.get(k);
      if (l) l.push(q); else grid.set(k, [q]);
    }
  }
  return grid;
}

/** 踏まれた地面の度合い（0〜1。ふちは 2 m ほどで消える）。急な斜面（およそ 27° から上）は入れない */
export function yardAt(t: Terrain, x: number, z: number): number {
  let g = cache.get(t.huts);
  if (!g) cache.set(t.huts, (g = build(t)));
  let k = bareAt(t, x, z);
  // 石垣で囲んだ庭（すぐ外の斜面にはハイマツが生える）
  for (const y of t.sites?.yards ?? []) if (x > y.box[0] - 3 && z > y.box[1] - 3 && x < y.box[2] + 3 && z < y.box[3] + 3 && (polyDist(y.poly, x, z) < 0.6 || yardPlanY(t.sites, x, z) !== null)) return 1;
  // 平石を敷いた広場（千畳敷の池のわき）
  if (t.region.id === 'kisokoma') for (const q of t.marks?.plazas ?? []) if (q.kind === 'stone' && Math.abs(x - q.x) < q.r && Math.abs(z - q.z) < q.r) k = Math.max(k, smoothstep(-0.8, 0.4, plazaD(q, x, z)));
  for (const q of g.get(keyOf(x, z)) ?? []) {
    if (k >= 1) break;
    const dx = x - q.x, dz = z - q.z;
    const d = q.poly ? polyDist(q.poly, x, z) - q.m : Math.hypot(Math.max(0, Math.abs(dx * q.c - dz * q.s) - q.hw), Math.max(0, Math.abs(dx * q.s + dz * q.c) - q.hd)) - q.m;
    if (d < 1.6) k = Math.max(k, Math.min(1, (1.6 - d + 0.9 * t.noiseB(x / 2.9, z / 2.9)) / 2));
  }
  if (k <= 0) return 0;
  const sl = slopeAt(t, x, z);
  return sl < 0.4 ? k : sl > 0.6 ? 0 : k * (0.6 - sl) * 5;
}
/** 小屋の庭・テント場・ヘリポート（岩やハイマツの株を置かない所） */
export const onYard = (t: Terrain, x: number, z: number) => yardAt(t, x, z) > 0.4;
/** 張る所の分かっているテント場の中（林の中のテント場では、木も生やさない） */
export const onTentGround = (t: Terrain, x: number, z: number) => t.places.some((p) => p.kind === 'tentsite' && Math.abs(p.x - x) < 70 && Math.abs(p.z - z) < 70 && inTentSite(t, p, x, z, 1));
/** 植物を生やさず、コース外の扱いもしない所：庭と、山頂のまわり */
export const mayTread = (t: Terrain, x: number, z: number) =>
  onYard(t, x, z) || onSummitThing(t, x, z) || t.places.some((p) => p.kind === 'peak' && (p.tops ?? [p.top ?? p]).some((q) => Math.abs(q.x - x) < SUMMIT && Math.abs(q.z - z) < SUMMIT) && slopeAt(t, x, z) < 0.5);
