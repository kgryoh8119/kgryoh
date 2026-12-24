// 燕岳の白い花こう岩（指示書 18-9）：燕山荘〜燕岳〜北燕岳の稜線の白い砂れきと、立ち並ぶ丸い岩（トア）。
// 風化した花こう岩の砂れきの稜線で、岩が林のように立つのは実物どおり。広がりは空中写真で見える白い所の目安、
// 岩の 1 つずつの位置と形は推定（地形の高まりに合わせて散らす）
import { smoothstep } from './noise.ts';
import { hash2 } from './trees.ts';
import { gradAt, heightBase, trailDistAt, type Terrain } from './terrain.ts';

export interface Tor {
  x: number;
  z: number;
  /** 下の岩の半径と、積み重なった全体の高さ（m） */
  r: number;
  h: number;
  seed: number;
}

interface Zone { line: { x: number; z: number }[]; top: { x: number; z: number }; hut: { x: number; z: number } }
/** 燕山荘のまわりの白い砂れきの東のふち：[基準点から南へ, 東へ]（m、空中写真）。これより東の急な斜面は、草と低い木 */
const EAST: [number, number][] = [[-230, 260], [-180, 14], [-135, 22], [-125, 34], [-85, 34], [-74, 6], [-60, 5], [60, 9]];
const zones = new WeakMap<object, Zone | null>();

function zone(t: Terrain): Zone | null {
  let z = zones.get(t.places);
  if (z === undefined) {
    const top = t.region.id === 'alps' ? t.places.find((p) => p.name === '燕岳') : undefined, hut = t.places.find((p) => p.name === '燕山荘');
    // 北燕岳は燕岳の北 450 m ほど
    z = top && hut ? { line: [{ x: hut.x - 20, z: hut.z - 60 }, { x: top.x, z: top.z }, { x: top.x - 30, z: top.z - 450 }], top: { x: top.x, z: top.z }, hut: { x: (137.71525 - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - 36.39923) * t.meta.mLat } } : null;
    zones.set(t.places, z);
  }
  return z;
}

function lineDist(L: Zone['line'], x: number, z: number) {
  let d = Infinity;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], ex = b.x - a.x, ez = b.z - a.z, u = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(a.x + ex * u - x, a.z + ez * u - z));
  }
  return d;
}

/** 白い砂れきの効き方（0〜1）。ハイマツの島をノイズで残す */
export function graniteAt(t: Terrain, x: number, z: number): number {
  const q = zone(t);
  if (!q || Math.abs(x - q.top.x) > 500 || z < q.top.z - 750 || z > q.top.z + 1100) return 0;
  const d = lineDist(q.line, x, z);
  if (d > 260) return 0;
  const n = 0.62 * t.noiseA(x / 41, z / 41) + 0.38 * t.noiseB(x / 15, z / 15);
  // 山頂のまわりはほとんど白い。鞍部の道のわきにはハイマツが多い
  const peak = smoothstep(210, 60, Math.hypot(x - q.top.x, z - q.top.z));
  let edge = 1;
  const s = z - q.hut.z;
  if (s > EAST[0][0]) {
    const i = Math.max(1, EAST.findIndex((p) => p[0] > s)), [s0, e0] = EAST[i - 1], [s1, e1] = EAST[i];
    edge = smoothstep(7, -5, x - q.hut.x - (e0 + (e1 - e0) * Math.min(1, (s - s0) / (s1 - s0))) + 5 * t.noiseB(x / 9, z / 9));
  }
  return edge * Math.min(1, Math.max(0, smoothstep(230, 50, d) * 1.5 - 0.9 + 0.36 * peak + 2.3 * n));
}

/** 岩を置く所。道から離し、砂れきの中の、まわりより高い所に多く */
export function granitePillars(t: Terrain): Tor[] {
  const q = zone(t), out: Tor[] = [];
  if (!q) return out;
  const SP = 10, x0 = Math.floor((q.top.x - 260) / SP), x1 = Math.ceil((q.top.x + 460) / SP), z0 = Math.floor((q.top.z - 640) / SP), z1 = Math.ceil((q.top.z + 820) / SP);
  for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
    const x = (gx + hash2(gx, gz, 301)) * SP, z = (gz + hash2(gx, gz, 302)) * SP, g = graniteAt(t, x, z);
    if (g < 0.35) continue;
    const y = heightBase(t, x, z), up = y - (heightBase(t, x + 22, z) + heightBase(t, x - 22, z) + heightBase(t, x, z + 22) + heightBase(t, x, z - 22)) / 4;
    const dTop = Math.hypot(x - q.top.x, z - q.top.z);
    if (hash2(gx, gz, 303) > (0.16 + 0.12 * Math.max(0, Math.min(5, up)) + (dTop < 110 ? 0.3 : 0)) * (t.noiseB(x / 45, z / 45) > -0.1 ? 1.5 : 0.45)) continue;
    if (Math.hypot(...gradAt(t, x, z)) > 1.2) continue;
    const big = hash2(gx, gz, 304), h = 1.6 + 5.2 * big * big, r = Math.min(2.6, 0.8 + h * 0.3), td = trailDistAt(t, x, z);
    if (td < r + 1.5 || t.huts.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.hw, b.hd) + r + 10)) continue;
    if (dTop < r + 5) continue;
    out.push({ x, z, r, h, seed: gx * 131 + gz });
  }
  return out;
}
