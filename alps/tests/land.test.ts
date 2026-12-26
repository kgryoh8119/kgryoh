// 稜線とカールの細かい地面の区分（sim/land.ts）と、ハイマツ・低木の株
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { bandAt } from '../src/sim/coverbands.ts';
import { canopyAt, clumpAt, CLUMP_SP, inCanopy, LAND, landAt, landBox } from '../src/sim/land.ts';
import { scrubAt, SCRUB_SP } from '../src/sim/scrub.ts';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, insideHut, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { onYard } from '../src/sim/yards.ts';

const loadRegion = (r: string): Terrain => buildTerrain(decodeCore(JSON.parse(readFileSync(`public/data/${r}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${r}/core.bin.gz`))), 'summer');
let t: Terrain;
beforeAll(() => { t = loadRegion('kisokoma'); }, 200000);
const at = (lat: number, lon: number) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });

describe('細かい地面の区分', () => {
  it('カールの下半分は低木とハイマツが 5〜7 割。上半分は草と石が増える', () => {
    const lo = [0, 0, 0, 0], hi = [0, 0, 0, 0], a = at(35.7835, 137.8085), b = at(35.7770, 137.8150);
    for (let z = a.z; z < b.z; z += 4) for (let x = a.x; x < b.x; x += 4) {
      const h = bandAt(t, x, z), c = landAt(t, x, z);
      if (h && h.over <= 0 && h.b.kind === 'grass') (t.h[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)] < 2690 ? lo : hi)[c]++;
    }
    const wood = (v: number[]) => (v[LAND.SHRUB] + v[LAND.PINE]) / v.reduce((p, q) => p + q, 0);
    expect(wood(lo)).toBeGreaterThan(0.5); expect(wood(lo)).toBeLessThan(0.72);
    expect(wood(hi)).toBeGreaterThan(0.25); expect(wood(hi)).toBeLessThan(wood(lo));
    expect(lo[LAND.STONE]).toBeGreaterThan(0); expect(lo[LAND.GRASS]).toBeGreaterThan(0);
  });
  it('株は、道・庭・建物にかからない', () => {
    const B = landBox(t)!, a = at(35.7845, 137.8060); let n = 0;
    for (let j = 0; j < 400; j++) for (let i = 0; i < 380; i++) {
      const c = clumpAt(t, Math.floor(a.x / CLUMP_SP) + i, Math.floor(a.z / CLUMP_SP) + j);
      if (!c) continue;
      n++;
      expect(trailDistAt(t, c.x, c.z) - c.r).toBeGreaterThan(0.8);
      expect(onYard(t, c.x, c.z)).toBe(false);
      expect(t.huts.some((h) => insideHut(h, c.x, c.z, 0.5))).toBe(false);
      expect(c.h).toBeLessThan(2.2);
      expect(inCanopy(t, c.x, c.z)).toBe(true); expect(canopyAt(t, c.x, c.z)).toBeGreaterThan(0.1);
    }
    expect(n).toBeGreaterThan(20000); expect(B.x1).toBeGreaterThan(B.x0);
  });
  it('点々とある石は、道と庭を空ける', () => {
    const a = at(35.7835, 137.8100); let n = 0;
    for (let j = 0; j < 120; j++) for (let i = 0; i < 100; i++) { const b = scrubAt(t, Math.floor(a.x / SCRUB_SP) + i, Math.floor(a.z / SCRUB_SP) + j); if (b?.kind !== 'rock') continue; n++; expect(trailDistAt(t, b.x, b.z)).toBeGreaterThan(1); expect(onYard(t, b.x, b.z)).toBe(false); }
    expect(n).toBeGreaterThan(400);
  });
  it('区分のない山域では、何もしない', () => {
    const q = loadRegion('tanigawa');
    expect(landBox(q)).toBeNull(); expect(landAt(q, 3000, 3000)).toBe(-1); expect(clumpAt(q, 900, 900)).toBeNull(); expect(inCanopy(q, 3000, 3000)).toBe(false);
  }, 200000);
});
