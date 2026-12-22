// 道標（16-1）：分岐に立ち、行き先・道のりが正しく、道をふさがない
import { describe, it, expect, beforeAll } from 'vitest';
import { appendFileSync, readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, nearestTrail, insideHut, type Terrain } from '../src/sim/terrain.ts';
import { guideposts, readRange, type GuidePost } from '../src/sim/guideposts.ts';

const load = (id: string) => { const D = new URL(`../public/data/${id}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
let t: Terrain, g: GuidePost[];
beforeAll(() => {
  t = load('alps'); g = guideposts(t);
  if (process.env.DUMP) for (const q of g) appendFileSync(process.env.DUMP, `${((t.meta.latN * t.meta.mLat - q.z) / t.meta.mLat).toFixed(5)} ${(t.meta.lonW + q.x / t.meta.mLon).toFixed(5)} ${q.sure} ${q.arms.map((a) => `${a.name} ${a.km.toFixed(1)}`).join(' / ')} ${q.tricky ?? ''}\n`);
}, 60_000);
const at = (lat: number, lon: number) => g.find((q) => Math.hypot(q.cx - (lon - t.meta.lonW) * t.meta.mLon, q.cz - (t.meta.latN - lat) * t.meta.mLat) < 40)!;

describe('道標', () => {
  it('地図のデータで確かめた分岐に立ち、行き先が 2 つ以上ある', () => {
    expect(g.filter((q) => q.sure).length).toBeGreaterThan(20);
    for (const q of g) expect(new Set(q.arms.map((a) => a.name)).size, q.id).toBe(q.arms.length);
  });
  it('天狗原への分岐：上は槍・殺生、下は槍沢ロッヂ', () => {
    const q = at(36.33268, 137.65957), n = q.arms.map((a) => a.name).join(' ');
    expect(n).toMatch(/槍沢ロッヂ|ババ平/); expect(n).toMatch(/殺生|槍ヶ岳/); expect(q.tricky).toBeTruthy();
    // 槍沢ロッヂは東（x が増える向き）、殺生は北西
    const down = q.arms.find((a) => /槍沢ロッヂ|ババ平|大曲/.test(a.name))!, up = q.arms.find((a) => /殺生|槍ヶ岳/.test(a.name))!;
    expect(down.dx * up.dx + down.dz * up.dz).toBeLessThan(0.3);
  });
  it('柱は道の上・建物の中に立たない', () => {
    for (const q of g) { expect(nearestTrail(t, q.x, q.z).dist, q.id).toBeGreaterThan(0.7); for (const h of [...t.huts, ...t.blds]) if (Math.abs(h.x - q.x) < 40 && Math.abs(h.z - q.z) < 40) expect(insideHut(h, q.x, q.z), q.id).toBe(false); }
  });
  it('谷川岳：西黒尾根の分かれは、間違えやすい分岐として知らせる', () => {
    const q = guideposts(load('tanigawa')).find((p) => p.tricky); expect(q?.arms.length).toBeGreaterThan(1);
  });
  it('ガスの中では、近づかないと読めない', () => { expect(readRange(0.018)).toBeLessThan(readRange(0.00001)); });
});
