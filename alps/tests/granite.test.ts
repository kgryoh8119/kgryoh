// 燕岳の白い花こう岩（18-9）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { graniteAt, granitePillars } from '../src/sim/granite.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);

describe('燕岳の花こう岩', () => {
  it('燕岳の山頂のまわりは白く、槍ヶ岳や常念岳は白くない', () => {
    const at = (n: string) => { const p = placeByName(t, n)!; let s = 0; for (let k = 0; k < 24; k++) s += graniteAt(t, p.x + Math.sin(k) * (10 + k * 2), p.z + Math.cos(k) * (10 + k * 2)); return s / 24; };
    expect(at('燕岳')).toBeGreaterThan(0.6);
    expect(at('槍ヶ岳')).toBe(0);
    expect(at('常念岳')).toBe(0);
  });
  it('岩は砂れきの中に立ち、登山道をふさがない', () => {
    const p = granitePillars(t);
    expect(p.length).toBeGreaterThan(40);
    for (const q of p) { expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(q.r); expect(graniteAt(t, q.x, q.z)).toBeGreaterThan(0.3); }
  });
});
