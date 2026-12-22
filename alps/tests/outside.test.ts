// 地図の端の外（18-9）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore, decodeRing, type RingData } from '../src/sim/data.ts';
import { buildTerrain, heightBase, type Terrain } from '../src/sim/terrain.ts';
import { APRON, outsideY, ringY } from '../src/sim/outside.ts';
import { treeAt, treeOutside, TREE_SP } from '../src/sim/trees.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain, r: RingData;
beforeAll(() => {
  t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
  r = decodeRing(new Uint8Array(readFileSync(new URL('near.bin.gz', D))));
}, 60_000);

describe('地図の端の外', () => {
  it('端では中の地形と、600 m 先では粗い地形とつながる', () => {
    for (let z = 100; z < t.depth; z += 700) {
      for (const [e, s] of [[0, -1], [t.width, 1]] as const) {
        expect(Math.abs(outsideY(t, r, e + s * 0.5, z) - heightBase(t, e, z))).toBeLessThan(1.5);
        expect(Math.abs(outsideY(t, r, e + s * (APRON - 0.5), z) - ringY(r, e + s * APRON, z))).toBeLessThan(1.5);
      }
    }
  });
  it('東の登山口の外にも、中と同じくらいの木がある', () => {
    const y = (x: number, z: number) => outsideY(t, r, x, z);
    for (const n of ['一ノ沢登山口', '三股登山口']) {
      const p = t.places.find((q) => q.name === n)!, e = Math.ceil(t.width / TREE_SP), j0 = Math.floor(p.z / TREE_SP);
      let inn = 0, out = 0;
      for (let j = j0 - 30; j < j0 + 30; j++) for (let k = 0; k < 40; k++) { if (treeAt(t, e - 2 - k, j)) inn++; if (treeOutside(t, e + k, j, y)) out++; }
      expect(out, n).toBeGreaterThan(inn * 0.7);
    }
  });
});
