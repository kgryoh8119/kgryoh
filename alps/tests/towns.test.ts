// 夜の街明かり：点の数、置く所、見える向き（指示書の表 7）、つく時刻
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore, decodeRing, type RingData } from '../src/sim/data.ts';
import { buildTerrain, fromLonLat, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { cityLights, lightsOn, lightsShare, ringHeight, type CityLight } from '../src/sim/towns.ts';
import type { RegionId } from '../src/sim/regions.ts';

const world = (id: RegionId) => {
  const D = new URL(`../public/data/${id}/`, import.meta.url), f = (n: string) => new Uint8Array(readFileSync(new URL(n, D)));
  const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), f('core.bin.gz')), 'summer');
  const rings = ['near.bin.gz', 'mid.bin.gz', 'far.bin.gz'].map((n) => decodeRing(f(n)));
  return { t, rings, L: cityLights(id, t.meta, t.width, t.depth, rings) };
};
const CURV = 0.87 / (2 * 6371000);
/** 目の高さから見えるか */
const seen = (rings: RingData[], x: number, y: number, z: number, q: CityLight) => {
  const d = Math.hypot(q.x - x, q.z - z), y1 = q.y + 12 - d * d * CURV;
  for (let s = 600; s < d - 700; s += Math.max(250, s * 0.02)) { const k = s / d; if (ringHeight(rings, x + (q.x - x) * k, z + (q.z - z) * k) - s * s * CURV > y + (y1 - y) * k) return false; }
  return true;
};
/** 見える点の数を、8 方位ごとに数える（0 が北、時計回り） */
const rose = (w: { t: Terrain; rings: RingData[]; L: CityLight[] }, name: string) => {
  const p = placeByName(w.t, name)!, out = new Array<number>(8).fill(0);
  for (const q of w.L) if (seen(w.rings, p.x, p.y + 1.6, p.z, q)) out[Math.round(((Math.atan2(q.x - p.x, -(q.z - p.z)) / Math.PI) * 4 + 8) % 8) % 8]++;
  return out;
};
const W = Object.fromEntries((['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji'] as const).map((id) => [id, world(id)])) as Record<RegionId, ReturnType<typeof world>>;

describe('街明かり', () => {
  it('点は 1 つの山域に 200〜400 個で、低く平らな所にあり、山域の中にはない', () => {
    for (const [id, { t, L }] of Object.entries(W)) {
      expect(L.length, id).toBeGreaterThanOrEqual(200);
      expect(L.length, id).toBeLessThanOrEqual(400);
      for (const q of L) { expect(q.y).toBeLessThan(1150); expect(q.x > 0 && q.x < t.width && q.z > 0 && q.z < t.depth, id).toBe(false); }
      const warm = L.filter((q) => q.warm).length / L.length;
      expect(warm).toBeGreaterThan(0.4);
      expect(warm).toBeLessThan(0.62);
    }
  });
  it('見える向きは表 7 のとおり', () => {
    const r = { tsubakuro: rose(W.alps, '燕岳'), jonen: rose(W.alps, '常念岳'), yari: rose(W.alps, '槍ヶ岳'), tono: rose(W.tanzawa, '塔ノ岳'), takao: rose(W.takao, '高尾山'), tani: rose(W.tanigawa, 'トマの耳'), fuji: rose(W.fuji, '剣ヶ峰') };
    if (process.env.SHOW) console.log(r);
    // 燕岳・常念岳：東〜南東に安曇野と松本
    for (const q of [r.tsubakuro, r.jonen]) { expect(q[2] + q[3]).toBeGreaterThan(80); expect(q[6] + q[7]).toBeLessThan(30); }
    // 槍ヶ岳：燕岳よりずっと少ない
    expect(r.yari.reduce((a, b) => a + b)).toBeLessThan(r.tsubakuro.reduce((a, b) => a + b));
    // 塔ノ岳：南〜南東に秦野と湘南
    expect(r.tono[3] + r.tono[4]).toBeGreaterThan(80);
    // 高尾山：東
    expect(r.takao[2] + r.takao[1] + r.takao[3]).toBeGreaterThan(150);
    // 谷川岳：南（水上・沼田）
    expect(r.tani[4] + r.tani[3]).toBeGreaterThan(30);
    // 富士山：北・東・南
    for (const k of [0, 2, 4]) expect(r.fuji[k] + r.fuji[(k + 1) % 8], `富士 ${k}`).toBeGreaterThan(20);
  });
  it('太陽が −4° より低くなるとつき、23 時から 4 時は 6 割に減る', () => {
    expect(lightsOn(-3)).toBe(0);
    expect(lightsOn(-7.5)).toBe(1);
    expect(lightsShare(20)).toBe(1);
    expect(lightsShare(1)).toBeCloseTo(0.6);
    expect(lightsShare(23.5)).toBeCloseTo(0.6);
    expect(lightsShare(4.5)).toBe(1);
    const n = W.alps.L.filter((q) => q.off <= 0.6).length / W.alps.L.length;
    expect(n).toBeGreaterThan(0.5);
    expect(n).toBeLessThan(0.7);
  });
  it('松本の点は、松本の町の位置にある', () => {
    const [x, z] = fromLonLat(W.alps.t, 137.967, 36.234), n = W.alps.L.filter((q) => Math.hypot(q.x - x, q.z - z) < 5800).length;
    expect(n).toBeGreaterThan(25);
  });
});
