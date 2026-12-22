// 植生帯（木の種類）と、近く・遠くの木の形の重さ
import { describe, expect, it } from 'vitest';
import { F, type Terrain } from '../src/sim/terrain.ts';
import { treeKind, type TreeKind } from '../src/sim/trees.ts';
import { beechGeo, birchCrownGeo, sugiGeo, birchTrunkGeo, firGeo, hemlockGeo, larchGeo, triCount, willowGeo } from '../src/render/treegeo.ts';

/** 20×20 格子（15 m）の平らな、または傾いた地形。真ん中の列だけ川 */
function fake(y: number, slope = 0, river = false): Terrain {
  const nx = 20, nz = 20, cell = 15;
  const h = new Float32Array(nx * nz), flags = new Uint16Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    h[iz * nx + ix] = y + slope * ix * cell;
    if (river && ix === 10) flags[iz * nx + ix] = F.WATER;
  }
  return { nx, nz, cell, h, flags } as unknown as Terrain;
}

function share(t: Terrain, x: number, broad: boolean, y: number) {
  const n: Record<string, number> = {};
  const i = Math.round(10) * t.nx + Math.round(x / t.cell);
  for (let g = 0; g < 2000; g++) {
    const k: TreeKind = treeKind(t, x, 150, y, broad, g, g * 7 + 3, i);
    n[k] = (n[k] ?? 0) + 1 / 2000;
  }
  return n;
}

describe('植生帯', () => {
  it('亜高山帯の広葉樹はダケカンバ', () => {
    expect(share(fake(2000), 60, true, 2000).birch).toBeCloseTo(1, 6);
  });
  it('山地帯の川のそばはケショウヤナギが多く、離れるとブナ・ミズナラ', () => {
    const t = fake(1520, 0, true);
    const nearR = share(t, 150, true, 1520), far = share(t, 15, true, 1520);
    expect(nearR.willow).toBeGreaterThan(0.45);
    expect(far.willow ?? 0).toBe(0);
    expect(far.beech).toBeCloseTo(1, 6);
  });
  it('カラマツは低い所に 1/4 ほど。2,000 m より上にはない', () => {
    expect(share(fake(1500), 60, false, 1500).larch).toBeGreaterThan(0.2);
    expect(share(fake(1500), 60, false, 1500).larch).toBeLessThan(0.3);
    expect(share(fake(2100), 60, false, 2100).larch ?? 0).toBe(0);
  });
  it('コメツガは急な所で増える。平らな所はシラビソ・オオシラビソが主', () => {
    const flat = share(fake(2100), 60, false, 2100), steep = share(fake(2100, 0.8), 60, false, 2100);
    expect(flat.fir).toBeGreaterThan(0.6);
    expect(steep.hemlock).toBeGreaterThan(flat.hemlock + 0.2);
  });
});

describe('木の形の重さ', () => {
  it('遠くの形は近くの形の 4 割以下の三角形', () => {
    const pairs: [string, (lo: boolean) => import('three').BufferGeometry][] = [
      ['fir', firGeo], ['hemlock', hemlockGeo], ['larch', (lo) => larchGeo(lo)], ['larchBare', (lo) => larchGeo(lo, true)],
      ['beech', (lo) => beechGeo(lo)], ['beechBare', (lo) => beechGeo(lo, true)], ['willow', (lo) => willowGeo(lo)], ['willowBare', (lo) => willowGeo(lo, true)],
      ['birchT', birchTrunkGeo], ['birchC', birchCrownGeo], ['sugi', sugiGeo],
    ];
    for (const [k, f] of pairs) {
      const hi = triCount(f(false)), lo = triCount(f(true));
      expect(lo, k).toBeLessThanOrEqual(hi / 2.5);
      expect(lo, k).toBeLessThanOrEqual(60);
    }
  });
});
