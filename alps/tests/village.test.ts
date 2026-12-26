import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCore } from '../src/sim/data.ts';
import type { RegionId } from '../src/sim/regions.ts';
import { buildTerrain, heightBase, trailDistAt } from '../src/sim/terrain.ts';
import { treeAt, TREE_SP } from '../src/sim/trees.ts';
import { bloomOf, boxDist, cellOf, cropLook, farmOf, fieldTone, kakiFruit, polyIn, ROAD_HALF, villageK, villageOf } from '../src/sim/village.ts';

const world = (id: RegionId) => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
const t = world('tanzawa'), v = villageOf(t)!;
const near = (p: { x: number; z: number }) => t.blds.filter((h) => h.label !== 'statue' && Math.abs(h.x - p.x) < 45 && Math.abs(h.z - p.z) < 45);
const wall = (p: { x: number; z: number }) => Math.min(99, ...near(p).map((h) => boxDist(h, p.x, p.z)));

describe('大倉の集落の家のまわり', () => {
  it('大倉だけにあり、ほかの山にはない', () => {
    expect(v.lots.length).toBeGreaterThan(100);
    expect(villageOf(world('takao'))).toBeNull();
  });
  it('囲いは 4 種類がおおよそ 4：3：2：1 で、門が開いている', () => {
    const n = (k: string | null) => v.lots.filter((l) => l.fence === k).length / v.lots.length;
    expect(n('hedge')).toBeGreaterThan(0.3); expect(n('hedge')).toBeLessThan(0.5);
    expect(n('block')).toBeGreaterThan(0.2); expect(n('block')).toBeLessThan(0.4);
    expect(n('stone')).toBeGreaterThan(0.1); expect(n('stone')).toBeLessThan(0.3);
    expect(n(null)).toBeGreaterThan(0.04); expect(n(null)).toBeLessThan(0.2);
    for (const f of v.fences) { const g = v.lots[f.lot].gate!; for (const p of f.pts) expect(Math.hypot(p.x - g.x, p.z - g.z)).toBeGreaterThan(1); }
  });
  it('塀・電柱・木・小物は、歩く線と建物にかからない', () => {
    for (const f of v.fences) for (const p of f.pts) { expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(1.1); expect(wall(p)).toBeGreaterThan(0.9); }
    for (const p of v.poles) { expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(ROAD_HALF + 0.25); expect(wall(p)).toBeGreaterThan(0.7); }
    for (const q of v.trees) { expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(1.1); expect(wall(q)).toBeGreaterThan(q.r); }
    for (const q of v.props) { expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(0.9); expect(wall(q)).toBeGreaterThan(0.35); }
  });
  it('電柱は 22〜38 m おきで、電線は家の屋根と木を突き抜けない', () => {
    for (let i = 1; i < v.poles.length; i++) {
      const a = v.poles[i - 1], b = v.poles[i], L = Math.hypot(a.x - b.x, a.z - b.z);
      expect(L).toBeGreaterThan(21.5); expect(L).toBeLessThan(38.5);
      for (let k = 1; k < 40; k++) {
        const u = k / 40, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = a.y + (b.y - a.y) * u + 6.6 - 2 * u * (1 - u);
        expect(wall({ x, z })).toBeGreaterThan(1);
        for (const q of v.trees) if (Math.hypot(q.x - x, q.z - z) < q.r + 0.2) expect(heightBase(t, q.x, q.z) + q.h).toBeLessThan(y);
      }
    }
    expect(v.poles.filter((p) => p.lamp).length).toBeGreaterThanOrEqual(4);
    expect(v.poles.some((p) => p.trans)).toBe(true);
  });
  it('庭に森の木が立たず、庭木は 1 軒に 3 本まで', () => {
    for (let gz = Math.floor((v.z0 + 200) / TREE_SP); gz < (v.z0 + 900) / TREE_SP; gz++) for (let gx = Math.floor((v.x0 + 200) / TREE_SP); gx < (v.x0 + 900) / TREE_SP; gx++) {
      const q = treeAt(t, gx, gz);
      if (q) expect(v.yard[Math.round((q.z - v.z0) / 1.5) * v.nx + Math.round((q.x - v.x0) / 1.5)]).toBeLessThan(0.11);
    }
    expect(v.trees.length).toBeLessThanOrEqual(v.lots.length * 3);
    expect(new Set(v.trees.map((q) => q.kind)).size).toBe(5);
  });
  it('花と実は季節で変わる', () => {
    expect(bloomOf('sakura', 94)).toBe(1); expect(bloomOf('momo', 94)).toBe(1); expect(bloomOf('ume', 52)).toBe(1);
    for (const d of [20, 200, 335]) for (const k of ['ume', 'sakura', 'momo'] as const) expect(bloomOf(k, d)).toBe(0);
    expect(kakiFruit(315)).toBe(1); expect(kakiFruit(200)).toBe(0); expect(bloomOf('kaki', 94)).toBe(0);
  });
  it('畑は 7 種類の作物で、道と家に重ならない', () => {
    expect(v.fields.length).toBe(46);
    expect(new Set(v.fields.map((f) => f.crop)).size).toBe(7);
    for (let k = 0; k < v.field.length; k++) if (v.field[k] >= 0 && v.inside[k] > 1.2 && v.bld[k] > 1.8) { expect(v.road[k]).toBeGreaterThan(0.3); expect(v.yard[k]).toBeLessThan(0.99); }
  });
  it('作物は季節で変わる', () => {
    const sp = 98, su = 213, au = 325, wi = 20, k = (c: Parameters<typeof cropLook>[0], d: number) => cropLook(c, 2, d).kind;
    expect([sp, su, au, wi].map((d) => k('leaf', d))).toEqual(['nano', 'low', 'leaf', 'leaf']);
    expect([sp, su, au, wi].map((d) => k('imo', d))).toEqual(['none', 'low', 'dead', 'none']);
    expect([sp, su, au, wi].map((d) => k('bean', d))).toEqual(['none', 'bean', 'dead', 'none']);
    expect(cropLook('bean', 2, su).h).toBeGreaterThan(1.6);
    for (let d = 1; d <= 365; d++) for (const f of v.fields) { const c = cropLook(f.crop, f.id, d), q = fieldTone(f, d); expect(c.cover).toBeGreaterThanOrEqual(0); expect(c.cover).toBeLessThan(1); if (q) for (const w of q) { expect(w).toBeGreaterThan(20); expect(w).toBeLessThan(235); } }
  });
  it('集落の道のわき 20 m に、灰色の石の地面が残らない（公園とバスターミナルの建物のまわりは除く）', () => {
    let n = 0, bad = 0;
    for (const p of v.poles) for (let a = 0; a < 6.28; a += 0.5) for (const r of [6, 12, 20]) { const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (v.pub[cellOf(v, x, z)] < 30) continue; n++; if (villageK(t, x, z) < 0.99) bad++; }
    expect(n).toBeGreaterThan(300); expect(bad).toBe(0);
  });
  it('茶の列と低い土留めは、歩く線と建物をよける', () => {
    for (const run of v.tea) for (const p of run) { expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(1.5); expect(wall(p)).toBeGreaterThan(0.9); }
    for (const w of v.walls) for (const p of w) { expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(1.4); expect(wall(p)).toBeGreaterThan(0.6); }
  });
  it('西の細長い棟は、ビニールハウス 4 棟と、壁のある畜舎か倉庫', () => {
    const q = t.blds.map((h) => farmOf(t, h)).filter((f) => f !== null);
    expect(q.filter((f) => f.kind === 'vinyl').length).toBe(4); expect(q.filter((f) => f.kind === 'barn').length).toBeGreaterThan(5);
  });
  it('多角形の中と外を見分ける', () => { const P = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }]; expect(polyIn(P, 5, 5)).toBeCloseTo(5); expect(polyIn(P, 13, 5)).toBeCloseTo(-3); });
});
