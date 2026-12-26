// ハイマツと低木の見た目：遠くの株の起伏のもと（塗りの絵の 2 番目の値）、秋の色のかたまり、島の大きさのばらつき、近くの枝先
import { afterAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { landTexture, leafCol } from '../src/render/canopy.ts';
import { pineGeo } from '../src/render/flora.ts';
import { landTex } from '../src/render/shared.ts';
import { decodeCore } from '../src/sim/data.ts';
import { LAND, landAt, landBox, rillAt } from '../src/sim/land.ts';
import { applySeason, buildTerrain } from '../src/sim/terrain.ts';

const D = 'public/data/kisokoma', t = buildTerrain(decodeCore(JSON.parse(readFileSync(`${D}/core.json`, 'utf8')), new Uint8Array(readFileSync(`${D}/core.bin.gz`))));
afterAll(() => applySeason(t, 'summer'));
const B = landBox(t)!;

describe('ハイマツと低木の見た目', () => {
  it('株の印は、ハイマツと低木の所だけに付く', () => {
    applySeason(t, 'summer', undefined, { month: 8, day: 5 }); landTexture(t);
    const { data, width: w, height: h } = landTex.uGrit.value.image as { data: Uint8Array; width: number; height: number };
    let tall = 0, bad = 0;
    for (let j = 0; j < h; j += 3) for (let i = 0; i < w; i += 3) if (data[(j * w + i) * 2 + 1]) { tall++; const k = landAt(t, B.x0 + (i + 0.5) * 3, B.z0 + (j + 0.5) * 3); if (k !== LAND.PINE && k !== LAND.SHRUB) bad++; }
    expect(tall).toBeGreaterThan(5000); expect(bad).toBe(0);
  });
  it('赤と黄は沢すじと岩の棚にかたまり、ほかの斜面はくすんだ黄土', () => {
    applySeason(t, 'autumn', undefined, { month: 10, day: 3 });
    const red = (z: number) => { let n = 0; for (let i = 0; i < 400; i++) { const c = leafCol(t, 2650, 0.5, (i + 0.5) / 400, z).c; if (c[0] > c[1] * 2.4) n++; } return n / 400; };
    expect(red(0)).toBeLessThan(0.04); expect(red(1)).toBeGreaterThan(0.3);
    let on = 0, n = 0;
    for (let z = B.z0 + 30; z < B.z1 - 30; z += 24) for (let x = B.x0 + 30; x < B.x1 - 30; x += 24) { const r = rillAt(t, x, z); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(1); n++; if (r > 0.4) on++; }
    expect(on / n).toBeGreaterThan(0.01); expect(on / n).toBeLessThan(0.35);
  });
  it('枝先の束は上を向き、軽い', () => {
    const g = pineGeo(), p = g.attributes.position; let top = 0;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    expect(top).toBeGreaterThan(1); expect(top).toBeLessThan(1.5); expect(p.count / 3).toBeLessThan(520);
  });
});
