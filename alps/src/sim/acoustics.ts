// 音の場所（指示書 15-1）：沢の音源・尾根の遮り・まわりの響き。描画にも Web Audio にも依存しない。
// 距離での弱まり方・響きの長さは推定（ゲームの値）
import { fallsOf } from './falls.ts';
import { clamp, smoothstep } from './noise.ts';
import { groundAt, heightBase, snowAt, S, type Terrain } from './terrain.ts';
import { creekFlow } from './water.ts';

export interface Src { x: number; y: number; z: number; /** 大きさ 0〜1（距離を入れる前） */ gain: number }

const CELL = 60;
interface Riv { grid: Map<number, [number, number, number][]> }
const cache = new WeakMap<Terrain, Riv>();
const key = (x: number, z: number) => Math.floor(z / CELL) * 4096 + Math.floor(x / CELL);
/** 川の線に沿って 20 m ごとに点を置く。急な所ほど音が大きい */
function rivers(t: Terrain): Riv {
  let r = cache.get(t);
  if (r) return r;
  r = { grid: new Map() };
  for (const line of t.rivers) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 20));
    for (let k = 0; k < n; k++) {
      const x = ax + ((bx - ax) * (k + 0.5)) / n, z = az + ((bz - az) * (k + 0.5)) / n;
      if (!(x > 0 && z > 0 && x < t.width && z < t.depth)) continue;
      const fall = Math.abs(heightBase(t, ax, az) - heightBase(t, bx, bz)) / (l || 1), a = r.grid.get(key(x, z));
      const p: [number, number, number] = [x, z, clamp(0.35 + fall * 1.6, 0.35, 1)];
      if (a) a.push(p); else r.grid.set(key(x, z), [p]);
    }
  }
  // 川の線の通らない滝（琵琶滝）
  for (const f of fallsOf(t)) if (f.spout) { const { x, z } = f.pool, a = r.grid.get(key(x, z)), p: [number, number, number] = [x, z, 0.8]; if (a) a.push(p); else r.grid.set(key(x, z), [p]); }
  cache.set(t, r);
  return r;
}
export const BROOK_RANGE = 240;
/** 聞こえる沢の音源（近い方から、向きの違うもの）。深い雪の下の沢はこもって小さい */
export function brooksNear(t: Terrain, x: number, z: number, max = 3): Src[] {
  const g = rivers(t).grid, R = Math.ceil(BROOK_RANGE / CELL), all: { p: [number, number, number]; d: number }[] = [];
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) for (const p of g.get(key(x + i * CELL, z + j * CELL)) ?? []) {
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (d < BROOK_RANGE) all.push({ p, d });
  }
  all.sort((a, b) => a.d - b.d);
  const out: Src[] = [];
  for (const { p, d } of all) {
    if (out.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < Math.max(25, d * 0.8))) continue;
    const snow = snowAt(t, p[0], p[1]);
    out.push({ x: p[0], z: p[1], y: heightBase(t, p[0], p[1]) + 0.5, gain: p[2] * (1 - 0.85 * smoothstep(0.3, 1.2, snow)) * creekFlow(t.region.id, t.water, p[0], p[1]) ** 0.7 });
    if (out.length >= max) break;
  }
  return out;
}
/** 音の弱まり：ref m までそのまま、離れるほど小さい */
export const fade = (d: number, ref: number, max: number) => (ref / Math.max(ref, d)) * (1 - smoothstep(max * 0.6, max, d));

/** 尾根や山かげの遮り 0（見通せる）〜1（完全に陰）。間の地面が、結ぶ線よりどれだけ高いか */
export function occlusion(t: Terrain, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const d = Math.hypot(bx - ax, bz - az);
  if (d < 12) return 0;
  const n = Math.min(24, Math.max(4, Math.round(d / 15)));
  let over = 0;
  for (let i = 1; i < n; i++) {
    const u = i / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
    over = Math.max(over, heightBase(t, x, z) - (ay + (by - ay) * u));
  }
  return smoothstep(0, 14, over);
}
/** 遮られた音の高い方の上限（Hz） */
export const muffle = (occ: number, d: number) => clamp(18000 * Math.exp(-d / 900) * (1 - 0.94 * occ), 350, 18000);

export interface Space { /** 岩壁の響き 0〜1 */ wall: number; /** 樹林で吸われる 0〜1 */ forest: number }
/** まわりの地形：岩壁に囲まれているほど響き、樹林では吸われる */
export function spaceAt(t: Terrain, x: number, z: number): Space {
  const y = heightBase(t, x, z);
  let hit = 0;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    let up = 0;
    for (const d of [40, 90, 160, 260, 420, 700, 1100, 1500]) up = Math.max(up, (heightBase(t, x + dx * d, z + dz * d) - y) / d);
    hit += smoothstep(0.25, 0.5, up);
  }
  let wood = 0;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; if (groundAt(t, x + Math.sin(a) * 12, z + Math.cos(a) * 12).surf === S.FOREST) wood++; }
  return { wall: clamp((hit / 12) * 1.9, 0, 1) * (1 - (wood / 6) * 0.5), forest: wood / 6 };
}
/** 光ってから鳴るまで（秒）。音は 1 秒に約 340 m */
export const soundDelay = (d: number) => d / 340;
