// 練習の山の目印と建物：山頂の高さ、山小屋の位置、道をふさがないこと、鍋割山の尾根の林
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { S, altOf, heightAt, heightBase, hutsNear, insideHut, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { buildTerrain } from '../src/sim/terrain.ts';
import { PRACTICE } from '../src/sim/practice.ts';
import { treesNear } from '../src/sim/trees.ts';
import { onPlaza } from '../src/sim/landmarks.ts';
import { rowAt } from '../src/sim/tonodake.ts';
import { buildRivers } from '../src/render/structs.ts';
import { creekLine, forgetCreeks } from '../src/render/creek.ts';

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
  it('ベンチ・標識が道をふさがない', () => {
    for (const t of Object.values(T)) {
      const M = t.marks!;
      for (const q of [...M.tables, ...M.benches, ...M.boards.filter((b) => b.post), ...(M.statue ? [M.statue] : [])]) expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(1.2);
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
  it('山頂から 100 m 以内の草地は 3 割まで（荒地の記号を広げすぎない）', () => {
    const t = T.tanzawa, p = placeByName(t, '鍋割山')!;
    let open = 0, n = 0;
    for (let dz = -100; dz <= 100; dz += 5) for (let dx = -100; dx <= 100; dx += 5) {
      if (Math.hypot(dx, dz) > 100) continue;
      n++; if (t.ground[Math.round((p.z + dz) / t.cell) * t.nx + Math.round((p.x + dx) / t.cell)] === S.MEADOW) open++;
    }
    expect(open / n).toBeLessThan(0.3);
    expect(open / n).toBeGreaterThan(0.02);
  });
  it('手前の尾根は、道のすぐわきにも木がある（道の両側が帯のように開かない）', () => {
    const t = T.tanzawa, p = placeByName(t, '鍋割山')!;
    let near = 0;
    for (const w of treesNear(t, p.x, p.z + 280, 220)) if (trailDistAt(t, w.x, w.z) < 6) near++;
    expect(near).toBeGreaterThan(25);
  });
});

describe('塔ノ岳と大倉', () => {
  it('塔ノ岳の山頂 15 m 以内は裸地で、木がない', () => {
    const t = T.tanzawa, p = placeByName(t, '塔ノ岳')!;
    for (let k = 0; k < 24; k++) expect(t.ground[Math.round((p.z + Math.cos(k / 3.8) * 12) / t.cell) * t.nx + Math.round((p.x + Math.sin(k / 3.8) * 12) / t.cell)]).not.toBe(S.FOREST);
    expect(treesNear(t, p.x, p.z, 15).length).toBe(0);
  });
  it('大倉の建物どうしがほとんど重ならず、バス・車・ポストが建物の中にない', () => {
    const t = T.tanzawa, q = t.marks!.terminal!, near = t.blds.filter((h) => h.label !== 'statue' && Math.hypot(h.x - q.stop.x, h.z - q.stop.z) < 120);
    expect(near.length).toBeGreaterThan(15);
    for (const a of near) for (const b of near) if (a !== b) expect(insideHut(a, b.x, b.z, 0), `${a.label}/${b.label}`).toBe(false);
    for (const p of [q.bus, q.box, q.post, q.wash, q.gate, ...q.cars]) expect(near.some((h) => insideHut(h, p.x, p.z, 0.3))).toBe(false);
    expect(q.cars.length).toBeGreaterThan(20);
  });
});

describe('沢の水と土止め', () => {
  it('6号路の沢は谷底を流れ、登山道には重ならない', () => {
    const t = load('takao'), p = t.places.find((q) => q.name === '大山橋')!;
    let n = 0, low = 0, over = 0;
    const t0 = performance.now();
    t.rivers.forEach((line, i) => {
      if (!line.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 400)) return;
      const org = creekLine(t, i, () => false).slice();
      forgetCreeks(t);
      const now = creekLine(t, i, () => true);
      expect(now.length).toBe(org.length);
      now.forEach((q, k) => {
        if (Math.hypot(q.x - p.x, q.z - p.z) > 400) return;
        n++;
        expect(Math.hypot(q.x - org[k].x, q.z - org[k].z)).toBeLessThan(8.5);
        low += heightAt(t, org[k].x, org[k].z) - heightAt(t, q.x, q.z);
        if (trailDistAt(t, q.x, q.z) < 1 && !t.bridges.some((b) => Math.hypot(b.x - q.x, b.z - q.z) < 12)) over++;
      });
      forgetCreeks(t);
    });
    console.log('点', n, '平均で下がった高さ', (low / n).toFixed(2), '道の上', over, 'ms', (performance.now() - t0).toFixed(0));
    expect(n).toBeGreaterThan(100);
    expect(low / n).toBeGreaterThan(0.3);
    expect(over / n).toBeLessThan(0.05);
  });
  it('沢の水の面は上を向き、まん中が地面の上に出ている', () => {
    const t = load('takao'), p = t.places.find((q) => q.name === '大山橋')!;
    const g = buildRivers(t, p.x, p.z, 420, () => true, (x, z) => heightAt(t, x, z)), P = g.getAttribute('position'), N = g.getAttribute('normal');
    expect(P.count).toBeGreaterThan(300);
    for (let i = 0; i < P.count; i++) {
      expect(N.getY(i)).toBeGreaterThan(0);
      if (i % 3 === 1) expect(P.getY(i) - heightAt(t, P.getX(i), P.getZ(i))).toBeCloseTo(0.07, 1);
    }
  });
  it('鍋割山の土止めは道・建物をふさがず、山側のほうが高い', () => {
    const t = T.tanzawa, D = t.marks!.dikes;
    expect(D.length).toBeGreaterThan(0);
    for (const f of D) for (const q of f) {
      expect(trailDistAt(t, q.x, q.z)).toBeGreaterThan(2);
      expect(t.huts.some((h) => insideHut(h, q.x, q.z, 1))).toBe(false);
      expect(heightBase(t, q.x + q.nx * 2, q.z + q.nz * 2)).toBeGreaterThan(heightBase(t, q.x, q.z));
    }
  });
});

describe('塔ノ岳の山頂の広場', () => {
  it('山荘は空中写真の屋根の位置と大きさで、平らな尾根に建つ', () => {
    const t = T.tanzawa, q = t.marks!.tono!, h = q.hut!;
    expect(h.hd * 2).toBeCloseTo(14.6, 1); expect(h.hw * 2).toBeCloseTo(8.5, 1);
    expect(Math.hypot(h.x - q.x - 9.8, h.z - q.z + 42.8)).toBeLessThan(1.5);
    expect(h.yTop - h.y).toBeLessThan(1.6);
    expect(insideHut(q.solar, q.x + 7.6, q.z - 28.7)).toBe(true);
  });
  it('段は南へ下る弧で、道と山頂標をふさがない', () => {
    const t = T.tanzawa, q = t.marks!.tono!;
    expect(q.rows.length).toBeGreaterThanOrEqual(6);
    for (const w of q.rows) {
      expect(w.n * w.da * w.r1).toBeGreaterThan(5);
      for (let k = 0; k <= w.n; k++) for (const r of [w.r0, w.r1]) {
        const a = w.a0 + k * w.da, x = q.arc.x + Math.sin(a) * r, z = q.arc.z + Math.cos(a) * r;
        expect(trailDistAt(t, x, z)).toBeGreaterThan(2);
        expect(Math.hypot(x - q.marker.x, z - q.marker.z)).toBeGreaterThan(3);
        const m = rowAt(q, q.arc.x + Math.sin(a) * (w.r0 + w.r1) / 2, q.arc.z + Math.cos(a) * (w.r0 + w.r1) / 2, 0.01);
        if (k > 0 && k < w.n) expect(m?.u).toBeCloseTo(0.5, 3);
      }
    }
    const y = (r: number) => heightBase(t, q.arc.x, q.arc.z + r);
    expect(y(q.rows[0].r0) - y(q.rows[q.rows.length - 1].r1)).toBeGreaterThan(1);
  });
  it('ベンチは西の道の内がわに 4 台、柵は外がわ。小物は道にも建物にもかからない', () => {
    const t = T.tanzawa, q = t.marks!.tono!;
    expect(q.benches.length).toBe(4);
    expect(q.fence.length).toBeGreaterThan(8);
    for (const b of q.benches) expect(Math.min(...q.fence.map((f) => Math.abs(f.z - b.z) < 2 ? b.x - f.x : 9))).toBeGreaterThan(2);
    for (const p of [...q.benches, ...q.fence, ...q.wall, q.rock, q.marker, q.disc, q.table, ...q.steles, ...q.buddhas, ...q.lamps, q.trig, q.origin, q.thermo]) {
      expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(1);
      expect(t.huts.some((h) => insideHut(h, p.x, p.z, 0.5))).toBe(false);
    }
  });
});
