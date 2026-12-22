// 練習の山の目印と建物：山頂の高さ、山小屋の位置、道をふさがないこと、鍋割山の尾根の林
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { S, altOf, heightAt, heightBase, hutsNear, insideHut, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { buildTerrain } from '../src/sim/terrain.ts';
import { PRACTICE } from '../src/sim/practice.ts';
import { onPlaza } from '../src/sim/landmarks.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const T: Record<string, Terrain> = {};
const at = (t: Terrain, lat: number, lon: number) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
beforeAll(() => { for (const r of PRACTICE) T[r.id] = load(r.id); }, 60000);

describe('山頂の標高', () => {
  it('札は公表値。山頂に立ったときの標高計も 5 m 以上ずれない', () => {
    for (const r of PRACTICE) for (const q of r.peaks) {
      const p = placeByName(T[r.id], q.name)!;
      expect(altOf(p), q.name).toBe(Math.round(q.alt));
      expect(Math.abs(heightAt(T[r.id], p.x, p.z) - q.alt), q.name).toBeLessThan(5);
    }
  });
});

describe('建物と目印', () => {
  it('登山道の上に、ぶつかる建物がない', () => {
    for (const t of Object.values(T)) for (const tr of t.trails) for (const p of tr.pts) {
      const hit = hutsNear(t, p.x, p.z, 1).find((hb) => insideHut(hb, p.x, p.z, 0));
      expect(hit && `${tr.name} ${hit.name}${hit.label}`, tr.name).toBeUndefined();
    }
  });
  it('尊仏山荘は塔ノ岳の山頂の北、100 m 以内', () => {
    const t = T.tanzawa, p = placeByName(t, '塔ノ岳')!, h = t.huts.find((q) => q.name === '尊仏山荘')!;
    expect(h.z).toBeLessThan(p.z - 15);
    expect(Math.hypot(h.x - p.x, h.z - p.z)).toBeLessThan(100);
  });
  it('ベンチ・標識・ロープ柵が道をふさがない', () => {
    for (const t of Object.values(T)) {
      const M = t.marks!;
      for (const q of [...M.tables, ...M.benches, ...M.ropeFences.flat(), ...M.boards.filter((b) => b.post), ...(M.statue ? [M.statue] : [])]) expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(1.2);
    }
  });
  it('ケーブルカーは高低差 270 m ほど・最急 608‰ まで。索は地面より上', () => {
    const r = T.takao.marks!.rails[0], a = r.pts[0], b = r.pts[r.pts.length - 1];
    expect(Math.abs(b.y - a.y - 270)).toBeLessThan(20);
    for (let i = 1; i < r.pts.length; i++) expect((r.pts[i].y - r.pts[i - 1].y) / Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z)).toBeLessThan(0.62);
    for (const t of Object.values(T)) for (const q of t.marks!.ropes) for (const p of q.posts) expect(p.top - heightBase(t, p.x, p.z)).toBeGreaterThan(3);
  });
  it('大倉の転回場に、停留所・ポスト・バスがそろい、広場の中にある', () => {
    const t = T.tanzawa, q = t.marks!.terminal!;
    expect(onPlaza(t, q.bus.x, q.bus.z)).toBe(true);
    for (const n of ['バス待合所', 'レストハウス', 'トイレ', 'ビジターセンター', '登山届']) expect(t.marks!.boards.some((b) => b.text === n), n).toBe(true);
  });
});

describe('鍋割山の手前の尾根', () => {
  it('山頂の広場は草地、手前の 500 m は林', () => {
    const t = T.tanzawa, g = (lat: number, lon: number) => { const p = at(t, lat, lon); return t.ground[Math.round(p.z / t.cell) * t.nx + Math.round(p.x / t.cell)]; };
    expect(g(35.44385, 139.14153)).toBe(S.MEADOW);
    let wood = 0, n = 0;
    const p = placeByName(t, '鍋割山')!;
    for (const tr of t.trails) for (const q of tr.pts) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (q.z < p.z || d < 60 || d > 500) continue;
      n++; if (t.ground[Math.round(q.z / t.cell) * t.nx + Math.round(q.x / t.cell)] === S.FOREST) wood++;
    }
    expect(n).toBeGreaterThan(60);
    expect(wood / n).toBeGreaterThan(0.95);
  });
});
