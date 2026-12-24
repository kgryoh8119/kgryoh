// 燕岳の白い花こう岩（18-9）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { ROCKS, finsOf, graniteAt, granitePillars, graniteXZ, rockBlocks } from '../src/sim/granite.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);

describe('燕岳の花こう岩', () => {
  it('白い砂れきは空中写真の形：道とイルカ岩のまわりは白く、道の西のハイマツと槍ヶ岳・常念岳は白くない', () => {
    const g = (e: number, s: number) => graniteAt(t, ...graniteXZ(t, e, s));
    // 基準点から [東, 南]（m）。白い所：燕山荘の北、イルカ岩の前、大きな岩の前、山頂の下
    for (const [e, s] of [[105, 200], [50, 130], [40, 165], [-60, -38], [-60, -165], [-105, -400]]) expect(g(e, s), `${e},${s}`).toBeGreaterThan(0.8);
    // 緑の所：道の西のハイマツ、東の急な斜面
    for (const [e, s] of [[30, 100], [0, 180], [40, 260], [-100, -80], [-130, -200], [30, -60], [100, 60]]) expect(g(e, s), `${e},${s}`).toBeLessThan(0.2);
    for (const n of ['槍ヶ岳', '常念岳']) { const p = placeByName(t, n)!; expect(graniteAt(t, p.x, p.z)).toBe(0); }
  });
  it('イルカ岩・メガネ岩・とがった岩・大きな岩があり、体が中へ入らず、道をふさがない', () => {
    for (const n of ['イルカ岩', 'メガネ岩', 'とがった岩', '大きな岩']) {
      const k = ROCKS.findIndex((q) => q.name === n), B = rockBlocks(t).filter((q) => q.set === k);
      expect(B.length, n).toBeGreaterThan(3);
      expect(t.shelters.filter((q) => q.tor?.set === k).length, n).toBe(B.length);
    }
    for (const q of rockBlocks(t)) expect(trailDistAt(t, q.x, q.z) - q.r, `${ROCKS[q.set].name ?? q.set}`).toBeGreaterThan(0.6);
    // 名前のある岩の柱は、道に近すぎて外れていない
    for (const q of ROCKS.filter((r) => r.name)) expect(finsOf(t, q).length, q.name).toBeGreaterThanOrEqual(q.fins.length - 1);
  });
  it('岩は砂れきの中に立ち、登山道をふさがない', () => {
    const p = granitePillars(t);
    expect(p.length).toBeGreaterThan(20);
    for (const q of p) { expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(q.r); expect(graniteAt(t, q.x, q.z)).toBeGreaterThan(0.3); }
  });
});
