// 槍ヶ岳山荘の広場と東のふちの柵、南の端のデッキの手すり。描画（render/yarisanso.ts・trail.ts）と、すり抜けの防止（game.ts）で同じ形を使う
import { trailDistAt, type HutBox, type Terrain } from './terrain.ts';
import type { Deck } from './hutplace.ts';

/** 広場の座標：k は北へ、o は東へ（m） */
export function yardAxes(D: Deck) {
  const kx = Math.sin(D.rot), kz = Math.cos(D.rot), s = kx * Math.sin(0.35) - kz * Math.cos(0.35) >= 0 ? 1 : -1;
  const nx = kx * s, nz = kz * s, ex = -nz, ez = nx;
  return { nx, nz, ex, ez, at: (k: number, o: number): [number, number] => [D.x + nx * k + ex * o, D.z + nz * k + ez * o] };
}
/** 柵の線の、広場のまん中からの距離 */
export const fenceOut = (D: Deck) => D.hw - 0.25;

/** 柵が立つ範囲（k の始まりと終わり）。登山道から 1.25 m、内側の長いすも道から 0.55 m あける。立てられなければ null */
export function fenceRun(t: Terrain, D: Deck): [number, number] | null {
  const { at } = yardAxes(D), E = fenceOut(D);
  let a: number | null = null, b = 0;
  for (let k = -D.hd - 1.8; k < D.hd - 0.4; k += 0.4) {
    if (trailDistAt(t, ...at(k, E - 1.1)) > 0.55 && trailDistAt(t, ...at(k, E)) > 1.25) { a ??= k; b = k; } else if (a !== null) break;
  }
  return a !== null && b - a > 1.5 ? [a, b] : null;
}

const yards = new WeakMap<HutBox[], Deck[]>();
const yardDecks = (t: Terrain): Deck[] => {
  let v = yards.get(t.huts);
  if (!v) yards.set(t.huts, (v = t.huts.filter((h) => h.block?.site.style === 'sanso' && !h.annex).flatMap((h) => h.block!.decks.slice(0, 1))));
  return v;
};
/** 広場の床の上なら、その高さ。登山道の石はここには敷かない */
export function yardY(t: Terrain, x: number, z: number): number | null {
  for (const D of yardDecks(t)) {
    const dx = x - D.x, dz = z - D.z;
    if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue;
    const c = Math.cos(D.rot), s = Math.sin(D.rot);
    if (Math.abs(dx * c - dz * s) < D.hw && Math.abs(dx * s + dz * c) < D.hd) return D.y + 0.05;
  }
  return null;
}
/** 道の線のうち広場にかかる区間を 0.4 m ごとに刻む（ふちでちょうど切るため） */
export function cutAtYard<T extends { x: number; z: number }>(t: Terrain, pts: T[]): T[] {
  if (!yardDecks(t).some((D) => pts.some((p) => Math.hypot(p.x - D.x, p.z - D.z) < 16))) return pts;
  const out: T[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.4);
    const mid = Array.from({ length: Math.max(0, n - 1) }, (_, k) => ({ ...b, x: a.x + ((b.x - a.x) * (k + 1)) / n, z: a.z + ((b.z - a.z) * (k + 1)) / n }));
    if (mid.some((p) => yardY(t, p.x, p.z) !== null)) out.push(...mid);
    out.push(b);
  }
  return out;
}

/** 柱で支えたデッキ（南の端） */
export const stiltDecks = (t: Terrain): Deck[] => t.huts.filter((h) => h.block?.site.style === 'sanso' && !h.annex).flatMap((h) => h.block!.decks.filter((d) => d.def.kind === 'stilt'));
const inBox = (o: { x: number; z: number; rot: number; hw: number; hd: number }, x: number, z: number, m: number) => {
  const dx = x - o.x, dz = z - o.z, c = Math.cos(o.rot), s = Math.sin(o.rot);
  return Math.abs(dx * c - dz * s) < o.hw + m && Math.abs(dx * s + dz * c) < o.hd + m;
};
/** デッキの外まわり：建物にも、となりのデッキにも接していないふち。1 区切りが 1 本（世界の座標） */
export function deckEdges(t: Terrain): Seg[] {
  const all = stiltDecks(t), out: Seg[] = [];
  for (const d of all) {
    const c = Math.cos(d.rot), s = Math.sin(d.rot), at = (u: number, v: number): [number, number] => [d.x + u * c + v * s, d.z - u * s + v * c];
    for (const [eu, ev] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const half = eu ? d.hd : d.hw, n = Math.max(1, Math.round((half * 2) / 1.25));
      for (let i = 0; i < n; i++) {
        const p = (q: number, o: number) => { const a = -half + (2 * half * q) / n; return eu ? at(eu * (d.hw + o), a) : at(a, ev * (d.hd + o)); };
        const [mx, mz] = p(i + 0.5, 0.25);
        if (all.some((o) => o !== d && inBox(o, mx, mz, 0.02)) || t.huts.some((o) => inBox(o, mx, mz, 0.15))) continue;
        out.push([...p(i, 0), ...p(i + 1, 0)]);
      }
    }
  }
  return out;
}

type Seg = [number, number, number, number];
const cache = new WeakMap<HutBox[], Seg[]>();
/** 柵とデッキの手すりの線分（世界の座標）。広場の柵が最初 */
export function yardFences(t: Terrain): Seg[] {
  let v = cache.get(t.huts);
  if (!v) {
    v = [];
    for (const D of yardDecks(t)) {
      const r = fenceRun(t, D);
      if (r) { const { at } = yardAxes(D), E = fenceOut(D); v.push([...at(r[0], E), ...at(r[1], E)]); }
    }
    v.push(...deckEdges(t));
    cache.set(t.huts, v);
  }
  return v;
}

/** (x0, z0) から (x1, z1) へ動くと柵に当たるか */
export function fenceHit(t: Terrain, x0: number, z0: number, x1: number, z1: number): boolean {
  for (const [ax, az, bx, bz] of yardFences(t)) {
    const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    const side = (x: number, z: number) => (x - ax) * uz - (z - az) * ux, along = (x: number, z: number) => (x - ax) * ux + (z - az) * uz;
    const s0 = side(x0, z0), s1 = side(x1, z1), k = along(x1, z1);
    if (k < -0.25 || k > l + 0.25) continue;
    if (s0 * s1 < 0 || (Math.abs(s1) < 0.3 && Math.abs(s1) < Math.abs(s0))) return true;
  }
  return false;
}
