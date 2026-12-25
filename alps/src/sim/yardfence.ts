// 槍ヶ岳山荘の広場と東のふちの柵、南の端のデッキの手すり。描画（render/yarisanso.ts・trail.ts）と、すり抜けの防止（game.ts）で同じ形を使う
import { trailDistAt, type HutBox, type Terrain } from './terrain.ts';
import { yardPlanY, type Deck, type YardPlan } from './hutplace.ts';
import type { YardGood } from './hutsites.ts';
import { openAt, outAt } from './hutopen.ts';

/** 広場の座標：k は北へ、o は東へ（m） */
export function yardAxes(D: Deck) {
  const kx = Math.sin(D.rot), kz = Math.cos(D.rot), s = kx * Math.sin(0.35) - kz * Math.cos(0.35) >= 0 ? 1 : -1;
  const nx = kx * s, nz = kz * s, ex = -nz, ez = nx;
  return { nx, nz, ex, ez, at: (k: number, o: number): [number, number] => [D.x + nx * k + ex * o, D.z + nz * k + ez * o] };
}
/** 柵の線の、広場のまん中からの距離 */
export const fenceOut = (D: Deck) => D.hw - 0.25;

/** 長いすの内側のふちの、柵からの距離 */
export const BENCH_IN = 1.42;
/**
 * 柵と、その内側の長い机・長いすが立つ範囲（k の始まりと終わり）。実物は南の端の張り出しの前から、石の道の入り口まで約 14 m（10 m 以上は写真で確か。両端は推定）。
 * 登山道から 1.25 m、長いすも道から 0.45 m（人が曲がって入る北の端は 0.9 m）あける。立てられなければ null
 */
export function fenceRun(t: Terrain, D: Deck): [number, number] | null {
  const { at } = yardAxes(D), E = fenceOut(D);
  let a: number | null = null, b = 0;
  for (let k = -D.hd + 0.05; k < D.hd - 3.4; k += 0.1) {
    if (trailDistAt(t, ...at(k, E - BENCH_IN)) > (k > 0 ? 0.9 : 0.45) && trailDistAt(t, ...at(k, E)) > 1.25) { a ??= k; b = k; } else if (a !== null) break;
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
  const yy = yardPlanY(t.sites, x, z);
  if (yy !== null) return yy;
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
  if (!yardDecks(t).some((D) => pts.some((p) => Math.hypot(p.x - D.x, p.z - D.z) < 16)) && !t.sites?.yards.some((y) => pts.some((p) => p.x > y.box[0] - 5 && p.z > y.box[1] - 5 && p.x < y.box[2] + 5 && p.z < y.box[3] + 5))) return pts;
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

/** 庭に置く物の、長さ・幅の半分（m）。テーブルは両わきの座面まで */
export const goodHalf = (g: YardGood): [number, number] => (g.k === 'table' ? [0.9, 0.75] : g.k === 'dial' ? [0.55, 0.55] : g.k === 'sign' ? [1.25, 0.5] : [(g.L ?? 2.4) / 2, 0.22]);
/** 庭の物が出ているか：机と長いすは開いている日だけ。案内板と方位盤は、冬のほかはいつもある */
export const goodOut = (t: Terrain, hut: string, g: YardGood) => (g.k !== 'sign' && g.k !== 'dial' ? outAt(t, hut) : t.season.id !== 'winter');
/** 石垣で囲んだ庭の、ふち（段差のある所）と置いた物の外まわり */
function planSegs(t: Terrain, y: YardPlan): Seg[] {
  const out: Seg[] = [];
  y.poly.forEach(([ax, az], i) => {
    const [bx, bz] = y.poly[(i + 1) % y.poly.length];
    if (y.edge[i] !== 'open' && y.edge[i] !== 'hid') out.push([ax, az, bx, bz]);
  });
  for (const g of y.def.goods) {
    if (!goodOut(t, y.hut, g)) continue;
    const [x, z] = y.at(g.e, g.s), a = (g.az * Math.PI) / 180, lx = Math.sin(a), lz = -Math.cos(a), [h, w] = goodHalf(g);
    const p = (u: number, v: number): [number, number] => [x + lx * h * u - lz * w * v, z + lz * h * u + lx * w * v];
    out.push([...p(-1, -1), ...p(1, -1)], [...p(1, -1), ...p(1, 1)], [...p(1, 1), ...p(-1, 1)], [...p(-1, 1), ...p(-1, -1)]);
  }
  return out;
}
const cache = new WeakMap<HutBox[], { key: string; v: Seg[] }>();
/** 柵とデッキの手すりの線分（世界の座標）。広場の柵が最初で、次に長いすの内側と両端 */
export function yardFences(t: Terrain): Seg[] {
  const old = cache.get(t.huts), key = (t.sites?.yards ?? []).map((y) => `${outAt(t, y.hut)}${openAt(t, y.hut)}`).join();
  let v = old?.key === key ? old.v : undefined;
  if (!v) {
    v = [];
    for (const D of yardDecks(t)) {
      const r = fenceRun(t, D);
      if (!r) continue;
      const { at } = yardAxes(D), E = fenceOut(D), I = E - BENCH_IN;
      v.push([...at(r[0], E), ...at(r[1], E)], [...at(r[0], I), ...at(r[1], I)], [...at(r[0], I), ...at(r[0], E)], [...at(r[1], I), ...at(r[1], E)]);
    }
    v.push(...deckEdges(t));
    for (const y of t.sites?.yards ?? []) v.push(...planSegs(t, y));
    cache.set(t.huts, { key, v });
  }
  return v;
}

/** 柵・長いすに当たるときの行き先：線に沿って滑る。滑った先でも当たるなら動かない。当たらなければ null */
export function fenceSlide(t: Terrain, x0: number, z0: number, x1: number, z1: number): [number, number] | null {
  const q = fenceHit(t, x0, z0, x1, z1);
  if (!q) return null;
  const l = Math.hypot(q[2] - q[0], q[3] - q[1]), ux = (q[2] - q[0]) / l, uz = (q[3] - q[1]) / l, k = (x1 - x0) * ux + (z1 - z0) * uz;
  const x = x0 + ux * k, z = z0 + uz * k;
  return fenceHit(t, x0, z0, x, z) ? [x0, z0] : [x, z];
}
/** (x0, z0) から (x1, z1) へ動くと当たる柵の線（当たらなければ null） */
export function fenceHit(t: Terrain, x0: number, z0: number, x1: number, z1: number): Seg | null {
  for (const q of yardFences(t)) {
    const [ax, az, bx, bz] = q;
    const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    const side = (x: number, z: number) => (x - ax) * uz - (z - az) * ux, along = (x: number, z: number) => (x - ax) * ux + (z - az) * uz;
    const s0 = side(x0, z0), s1 = side(x1, z1), k = along(x1, z1);
    if (k < -0.25 || k > l + 0.25) continue;
    if (s0 * s1 < 0 || (Math.abs(s1) < 0.3 && Math.abs(s1) < Math.abs(s0) - 1e-9)) return q;
  }
  return null;
}
