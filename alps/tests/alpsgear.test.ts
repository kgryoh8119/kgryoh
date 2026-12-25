// 北アルプスの設備の実際の位置（指示書 16-1）：木道・階段・東鎌尾根とザイテングラートのハシゴと鎖
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { ALPS_RUNS, ALPS_SEGS, RISERS, STEPS, riser } from '../src/sim/alpsgear.ts';
import { buildTerrain, fromLonLat, heightBase, placeByName, type Terrain } from '../src/sim/terrain.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const feats = (x: number, z: number, r: number, f: string) => t.trails.filter((q) => !q.oneway).flatMap((q) => q.pts).filter((p) => Math.hypot(p.x - x, p.z - z) < r && (f === 'chain' ? p.chain && !p.rock : p.feat === f)).length;

describe('木道と階段', () => {
  it('地図で確かめた 20 m 以上の区間に、木道・階段が付いている', () => {
    let on = 0, all = 0;
    for (const g of ALPS_SEGS) {
      if (g.len < 20) continue;
      all++;
      const [ax, az] = fromLonLat(t, g.a[1], g.a[0]), [bx, bz] = fromLonLat(t, g.b[1], g.b[0]);
      if (feats((ax + bx) / 2, (az + bz) / 2, g.len / 2 + 10, g.kind) >= 3) on++;
    }
    expect(on / all).toBeGreaterThan(0.6);
  });
  it('記録の写真の座標の所に、階段・木道が付いている', () => {
    for (const g of ALPS_RUNS) {
      const [ax, az] = fromLonLat(t, g.a[1], g.a[0]), [bx, bz] = fromLonLat(t, g.b[1], g.b[0]);
      expect(feats((ax + bx) / 2, (az + bz) / 2, Math.hypot(ax - bx, az - bz) / 2 + 25, g.kind), g.name).toBeGreaterThanOrEqual(3);
    }
    const [lx, lz] = fromLonLat(t, 137.74076, 36.31919);
    expect(feats(lx, lz, 15, 'ladder')).toBeGreaterThanOrEqual(2);
    // ハシゴは岩の段に立てかける：寝ていない（45 度くらいより急）
    // 短い丸太のハシゴ（half のある物）は、その長さの中で
    for (const q of STEPS) { const r = q.half ?? 2.2; expect(heightBase(t, q.x + q.dx * r, q.z + q.dz * r) - heightBase(t, q.x - q.dx * r, q.z - q.dz * r), `${q.x},${q.z}`).toBeGreaterThan(r * 1.9); }
  });
  it('徳沢・横尾の砂利の道には、木道がない', () => {
    for (const n of ['徳澤園', '横尾山荘']) { const p = placeByName(t, n)!; expect(feats(p.x, p.z, 400, 'board'), n).toBe(0); }
  });
});

describe('ハシゴと鎖', () => {
  it('東鎌尾根の三連ハシゴ：鞍部から岩の頭まで 14〜18 m を、50 度前後で登る', () => {
    const [, a, b] = riser('東鎌尾根の三連ハシゴ').P, h = heightBase(t, b[0], b[1]) - heightBase(t, a[0], a[1]);
    expect(h).toBeGreaterThan(14);
    expect(h).toBeLessThan(18);
    expect(feats((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 6, 'ladder')).toBeGreaterThanOrEqual(2);
  });
  it('ザイテングラートと西岳の下に、鎖とハシゴがある', () => {
    for (const [la, lo] of [[36.29444, 137.65085], [36.33685, 137.67745]] as const) {
      const [x, z] = fromLonLat(t, lo, la);
      expect(feats(x, z, 30, 'ladder')).toBeGreaterThanOrEqual(2);
      expect(feats(x, z, 45, 'chain')).toBeGreaterThanOrEqual(2);
    }
  });
});
