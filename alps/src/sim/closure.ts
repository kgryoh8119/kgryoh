// 冬に立入禁止になる道と、張ったロープ。道の案内（route.ts）は、その日に閉じている所を通らない。
// 千畳敷：冬は神社の側からカールへ入る西の道が閉じ、剣ヶ池の側を回って八丁坂へ向かう（山行記録と会社の案内）。
// 宝剣岳：冬は入口にロープを張り、その先へは行かせない（記録で確かめた年がある）。
// 推定：始まりと終わりの日（12 月〜4 月）、ロープの位置と長さ、宝剣岳が毎年かどうか
import { fromLonLat, placeByName, type Place, type Terrain } from './terrain.ts';
import type { RouteBit } from './routebits.ts';
import { nearestNode, planRoute, shortestNodes, type Route } from './route.ts';
import { dayOfYear, type OnDate } from './season.ts';

type LL = [lat: number, lon: number];
interface Def {
  id: string;
  region: string;
  /** 閉じる道の、通る点（はしからはしまで） */
  via: (LL | string)[];
  /** はしから、ロープを張る所まで（m）と、ロープの半分の長さ */
  gap: [number, number];
  half: number;
  /** 閉じている日（年をまたぐ） */
  days: [number, number];
  why: string;
}
const WINTER: [number, number] = [dayOfYear(12, 1), dayOfYear(4, 30)];
const DEFS: Def[] = [
  { id: 'west', region: 'kisokoma', via: [[35.777631, 137.813234], [35.779208, 137.812884], [35.780587, 137.812485]], gap: [14, 5], half: 5, days: WINTER,
    why: 'ロープが張ってあります。冬は雪崩のおそれがあり、神社の側の道は立入禁止です。剣ヶ池の側へ回りましょう' },
  { id: 'hoken', region: 'kisokoma', via: [[35.783111, 137.808947], '宝剣岳', [35.779163, 137.808611]], gap: [45, 6], half: 4, days: WINTER,
    why: 'ロープが張ってあります。冬の宝剣岳は立入禁止です。ここから先へは進めません' },
];
export const inDays = (doy: number, [a, b]: readonly [number, number]) => (a <= b ? doy >= a && doy <= b : doy >= a || doy <= b);

/** ロープ：(x, z) がまん中、(dx, dz) は閉じた側を向く */
export interface Shut { id: string; why: string; days: [number, number]; nodes: Set<number>; ropes: { x: number; z: number; dx: number; dz: number; half: number }[] }
const memo = new WeakMap<Terrain, Shut[]>();
/** その山域の、季節で閉じる道の全部（日付に関係なく） */
export function shutsOf(t: Terrain): Shut[] {
  const had = memo.get(t);
  if (had) return had;
  const g = t.graph, out: Shut[] = [];
  if (!g.n) return out;
  memo.set(t, out);
  for (const d of DEFS) {
    if (d.region !== t.region.id) continue;
    const at = d.via.map((v) => { const p = typeof v === 'string' ? placeByName(t, v)! : null, [x, z] = p ? [p.x, p.z] : fromLonLat(t, (v as LL)[1], (v as LL)[0]); return nearestNode(t, x, z); }), N: number[] = [];
    for (let i = 1; i < at.length; i++) { const q = shortestNodes(t, at[i - 1], at[i]); if (q) N.push(...(N.length ? q.slice(1) : q)); }
    if (N.length < 3) continue;
    const s = [0];
    for (let i = 1; i < N.length; i++) s.push(s[i - 1] + Math.hypot(g.x[N[i]] - g.x[N[i - 1]], g.z[N[i]] - g.z[N[i - 1]]));
    const L = s[s.length - 1], a = s.findIndex((q) => q >= d.gap[0]), b = s.length - 1 - [...s].reverse().findIndex((q) => q <= L - d.gap[1]);
    const rope = (i: number, k: 1 | -1) => { const p = N[i], q = N[i + k], x = g.x[q] - g.x[p], z = g.z[q] - g.z[p], l = Math.hypot(x, z) || 1; return { x: g.x[p], z: g.z[p], dx: x / l, dz: z / l, half: d.half }; };
    out.push({ id: d.id, why: d.why, days: d.days, nodes: new Set(N.slice(a + 1, b)), ropes: [rope(a, 1), rope(b, -1)] });
  }
  return out;
}
/** その日に閉じている道 */
export const shutOn = (t: Terrain, doy: number) => shutsOf(t).filter((q) => inDays(doy, q.days));
const doyOf = (on: OnDate) => dayOfYear(on.month, on.day);

/** その日に閉じている所を通らない経路。閉じた所の中が目的地なら null */
export function planOpen(t: Terrain, stops: Place[], on: OnDate, blocked?: (k: number) => boolean): Route | null {
  const S = shutOn(t, doyOf(on));
  return planRoute(t, stops, S.length ? (k) => S.some((q) => q.nodes.has(k)) || !!blocked?.(k) : blocked);
}
/** その日は立入禁止で行けない地点を通る計画の、理由 */
export function shutWhy(t: Terrain, stops: Place[], on: OnDate): string | null {
  const q = shutOn(t, doyOf(on)).find((c) => stops.some((p) => { const a = p.tops?.[0] ?? p; return c.nodes.has(nearestNode(t, a.x, a.z)); }));
  return !q ? null : q.id === 'hoken' ? '12 月〜4 月は、宝剣岳の入口にロープが張られ、その先へは入れません。ほかの季節を選びましょう' : 'この時期は立入禁止の道を通る計画です。ほかの季節を選びましょう';
}

/** ロープを外からまたごうとしているか。閉じた側から出るのは止めない */
export function shutBlock(t: Terrain, x0: number, z0: number, x1: number, z1: number): string | null {
  if (t.region.id !== 'kisokoma') return null;
  for (const c of shutOn(t, t.doy ?? doyOf(t.season))) for (const r of c.ropes) {
    const a = (x0 - r.x) * r.dx + (z0 - r.z) * r.dz, b = (x1 - r.x) * r.dx + (z1 - r.z) * r.dz;
    if (a > 0 || b <= 0) continue;
    const f = a / (a - b), o = (x0 + (x1 - x0) * f - r.x) * -r.dz + (z0 + (z1 - z0) * f - r.z) * r.dx;
    if (Math.abs(o) <= r.half) return c.why;
  }
  return null;
}

/** 張ったロープと、立入禁止の札（描くだけ。止めるのは shutBlock）。雪の上に張り直すので、雪には埋まらない */
const bits = new WeakMap<Shut, RouteBit[]>();
export function shutBits(t: Terrain): RouteBit[] {
  if (t.region.id !== 'kisokoma') return [];
  return shutOn(t, t.doy ?? doyOf(t.season)).flatMap((c) => {
    let B = bits.get(c);
    if (!B) bits.set(c, B = c.ropes.flatMap((r) => {
      const yaw = Math.atan2(-r.dx, -r.dz), n = 3, w = (r.half * 2) / n;
      return [...Array.from({ length: n }, (_, i): RouteBit => { const o = (i - (n - 1) / 2) * w; return { kind: 'rope', x: r.x + Math.cos(yaw) * o, z: r.z - Math.sin(yaw) * o, yaw, len: w, look: 'yellow' }; }),
        { kind: 'board', x: r.x - r.dx * 0.12, z: r.z - r.dz * 0.12, yaw, len: 0.62, h: 0.42, up: 0.92, look: 'red', text: '冬は立入禁止\n雪崩・滑落の危険' }];
    }));
    return B;
  });
}
