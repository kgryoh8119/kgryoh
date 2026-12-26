// 山の表（regions/<id>/items.ts）の道ばたの物を、道の線と地面の上へ置く。線のどこに・どちら側に・どれだけ離して・どちらを向けて、は items.ts に書く
import { EXTRA } from '../../../regions/extra.ts';
import { bldsNear } from '../buildings.ts';
import { at, lane, type P } from '../fujiroad.ts';
import type { RouteBit, RouteBitKind } from '../routebits.ts';
import { insideHut, trailDistAt, type Terrain } from '../terrain.ts';
import type { BitItem, BitPlace, Face, Item, Kit, Line, LL, PostItem, S } from './format.ts';
import { kitOf } from './index.ts';

export interface XZ { x: number; z: number }
export const llXZ = (t: Terrain, [lat, lon]: readonly [number, number, ...number[]]): XZ => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
/** 点を通る、登山道の上の線 */
export function viaLine(t: Terrain, via: readonly LL[]): P[] {
  const r: P[] = [];
  for (let i = 1; i < via.length; i++) for (const p of lane(t, via[i - 1], via[i], true)) {
    const l = r[r.length - 1], d = l ? Math.hypot(p.x - l.x, p.z - l.z) : 0;
    if (l && d < 0.05) continue;
    r.push({ ...p, s: l ? l.s + d : 0 });
  }
  return r;
}
export const nearS = (t: Terrain, L: P[], q: LL) => { const c = llXZ(t, q); return L.reduce((b, p) => (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? p : b), L[0]).s; };
/** 方位（度）を向いた正面 */
export const faceAz = (az: number) => Math.atan2(Math.sin((az * Math.PI) / 180), -Math.cos((az * Math.PI) / 180));

/** 線 1 本の上の計算 */
export class Track {
  L: P[]; end: number; private t: Terrain; private smooth: number;
  constructor(t: Terrain, q: Line) { this.t = t; this.L = viaLine(t, q.via); this.end = this.L.length ? this.L[this.L.length - 1].s : 0; this.smooth = q.smooth ?? 0; }
  get ok() { return this.L.length > 1; }
  s(q: S) { return typeof q === 'number' ? q : nearS(this.t, this.L, q.near) + (q.plus ?? 0); }
  /** 線の上の点と、進む向き */
  at(s: number): P {
    const p = at(this.L, s), w = this.smooth;
    if (!w) return p;
    const a = at(this.L, Math.max(0, s - w)), b = at(this.L, Math.min(this.end, s + w)), l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { ...p, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
  }
  /** 進む向きの右へ o・先へ on */
  off(s: number, o: number, on = 0): XZ { const p = this.at(s); return { x: p.x - p.dz * o + p.dx * on, z: p.z + p.dx * o + p.dz * on }; }
  yaw(s: number, side: number, face: Face, tilt = 0.4) {
    if (typeof face === 'number') return faceAz(face);
    const { dx, dz } = this.at(s);
    if (face === 'path') return Math.atan2(dz * side, -dx * side);
    const f = face === 'goer' ? 1 : -1;
    return Math.atan2(dx * f + dz * side * tilt, dz * f - dx * side * tilt);
  }
  /** 曲がり角の内がわか（角を小さく回る人の通り道なので、続けて並べる物は置かない） */
  inner(s: number, side: number) { return [3, 5, 8].some((r) => { const p = at(this.L, s), a = at(this.L, Math.max(0, s - r)), b = at(this.L, Math.min(this.end, s + r)); return ((a.x + b.x) / 2 - p.x) * -p.dz * side + ((a.z + b.z) / 2 - p.z) * p.dx * side > 0.45; }); }
}

/** 置いた物。item は表の id */
export interface Placed { item: Item; bits: RouteBit[] }
/** 専用のコード（regions/<id>/extra.ts）に渡す物 */
export interface Ctx { t: Terrain; line(id: string): Track; clear(x: number, z: number, m: number): boolean; done: RouteBit[] }
export type Extra = (c: Ctx, q: BitItem) => RouteBit[];

const isBit = (q: Item): q is BitItem | PostItem => !['bridge', 'way', 'chain', 'pond', 'rock', 'ropeway', 'plaza', 'station'].includes(q.kind);
const memo = new WeakMap<object, Placed[]>();
/** 表の道ばたの物を全部置く（同じ地形では 1 度だけ） */
export function placeKit(t: Terrain, k: Kit | undefined = kitOf(t.region.id)): Placed[] {
  if (!k) return [];
  const old = k === kitOf(t.region.id) ? memo.get(t.trails) : undefined;
  if (old) return old;
  const lines = new Map<string, Track>(), done: RouteBit[] = [];
  const c: Ctx = {
    t, done,
    line(id) { let L = lines.get(id); if (!L) lines.set(id, L = new Track(t, k.region.lines[id])); return L; },
    clear: (x, z, m) => !t.huts.some((h) => Math.hypot(h.x - x, h.z - z) < 60 && insideHut(h, x, z, m)) && !bldsNear(t, x, z, m + 2).some((h) => insideHut(h, x, z, m)),
  };
  const out: Placed[] = [];
  for (const item of k.items) if (isBit(item)) { const bits = place(c, item); done.push(...bits); out.push({ item, bits }); }
  if (k === kitOf(t.region.id)) memo.set(t.trails, out);
  return out;
}

function place(c: Ctx, q: BitItem | PostItem): RouteBit[] {
  const out: RouteBit[] = [], { t } = c;
  const base = (kind: RouteBitKind, p: XZ, yaw: number, L: number, o: Partial<RouteBit>) => out.push({ kind, x: p.x, z: p.z, yaw, len: L, ...o });
  const put = (p: XZ, yaw: number, L = q.size.L ?? 1) => {
    if (q.kind !== 'post') { base(q.kind, p, yaw, L, { ...(q.size.H !== undefined ? { h: q.size.H } : {}), ...q.part, ...(typeof q.season === 'object' && 'hut' in q.season ? { hut: q.season.hut } : {}) }); return; }
    // 1 本の柱に、横板を重ねる
    const { look, rows, gap = 0.27, h = 0.21 } = q.part;
    rows.forEach(([text, l], i) => base('board', p, yaw, l, { text, look, h, up: q.size.H! - i * gap, hang: i > 0 }));
  };
  const P: BitPlace = q.place;
  if ('code' in P) { const f = EXTRA[P.code]; if (!f) throw new Error(`regions/extra.ts: ${P.code} (${q.id})`); return f(c, q as BitItem); }
  if ('poly' in P) {
    const o = llXZ(t, P.at);
    for (let i = 1; i < P.poly.length; i++) { const [a, b] = [P.poly[i - 1], P.poly[i]], dx = b[0] - a[0], dz = b[1] - a[1]; put({ x: o.x + (a[0] + b[0]) / 2, z: o.z + (a[1] + b[1]) / 2 }, Math.atan2(-dz, dx), Math.hypot(dx, dz)); }
    return out;
  }
  if ('at' in P) { const o = llXZ(t, P.at); for (const [e, s, az, L] of P.spots ?? [[0, 0] as [number, number]]) put({ x: o.x + e, z: o.z + s }, faceAz(az ?? P.az ?? 180), L); return out; }
  const T = c.line(P.line);
  if (!T.ok) return out;
  if ('runs' in P) {
    const len = q.size.L!, far = (p: XZ) => trailDistAt(t, p.x, p.z) >= P.gap;
    for (const side of P.side === 'both' ? [1, -1] : [P.side]) for (const [s0, s1] of P.runs) for (let s = Math.max(0, T.s(s0)), e = Math.min(T.s(s1), T.end); s + len <= e; s += len) {
      const a = T.off(s, side * P.o), b = T.off(s + len, side * P.o), m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, l = Math.hypot(b.x - a.x, b.z - a.z);
      // 道や建物にかかる所と、角の内がわはあける
      if (l < len * 0.5 || !far(a) || !far(b) || !far(m) || (!P.bend && T.inner(s + len / 2, side)) || !c.clear(m.x, m.z, 0.4)) continue;
      put(m, Math.atan2((b.z - a.z) * side, -(b.x - a.x) * side), l);
    }
    return out;
  }
  if ('every' in P) {
    for (let s = T.s(P.from), i = 0, e = T.s(P.to); s < e; s += P.every, i++) {
      const side = P.alt && i % 2 ? -P.side : P.side, p = T.off(s, side * P.o);
      if (trailDistAt(t, p.x, p.z) < (P.gap ?? 1.3) || T.inner(s, side) || !c.clear(p.x, p.z, 0.4)) continue;
      put(p, T.yaw(s, side, 'path'));
    }
    return out;
  }
  const s = T.s(P.s), face = P.face ?? 'path';
  if (P.spots) for (const [ds, o, az, L] of P.spots) put(T.off(s + ds, o), T.yaw(s + ds, Math.sign(o), az ?? face), L);
  else put(T.off(s, P.side * P.o, P.on), T.yaw(s, P.side, face, P.straight ? 0 : 0.4));
  return out;
}
