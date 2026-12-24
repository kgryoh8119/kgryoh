// 道から見える滝（sim/falls.ts）
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { buildTerrain, heightAt, trailDistAt } from '../src/sim/terrain.ts';
import { NOT_FALL, fallDist, fallNoPlant, fallsOf } from '../src/sim/falls.ts';
import { brooksNear } from '../src/sim/acoustics.ts';
import { creekLine } from '../src/render/creek.ts';

const T = Object.fromEntries(REGIONS.filter((r) => existsSync(`public/data/${r.id}/core.json`)).map((r) => [r.id, buildTerrain(decodeCore(JSON.parse(readFileSync(`public/data/${r.id}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${r.id}/core.bin.gz`))), 'summer')]));
const all = Object.values(T).flatMap((t) => fallsOf(t).map((f) => ({ t, f })));
const drop = (id: string, name: string) => { const t = T[id], f = fallsOf(t).find((q) => q.name === name)!, h = f.pts.map((p) => heightAt(t, p.x, p.z)); return Math.max(...h) - Math.min(...h); };

describe('滝', () => {
  it('表の滝は、どれも地図の「滝」のそば（60 m 以内）にある', () => {
    expect(all.map((q) => q.f.name).sort()).toEqual(['不動滝', '大滝', '琵琶滝', '白出大滝', '蛇滝'].sort());
    for (const { t, f } of all) expect(t.places.some((p) => p.kind === 'fall' && p.name === f.name && Math.hypot(p.x - f.pool.x, p.z - f.pool.z) < 60), f.name).toBe(true);
  });
  it('水は上から下へ流れる（1 m より大きく上らない）', () => {
    for (const { t, f } of all) { let low = Infinity; for (const p of f.pts) { const h = heightAt(t, p.x, p.z); expect(h, `${f.name} ${h.toFixed(1)} ← ${low.toFixed(1)}`).toBeLessThan(low + 1); low = Math.min(low, h); } }
  });
  it('落差は、測った標高に合う', () => {
    expect(drop('alps', '白出大滝')).toBeGreaterThan(45);
    expect(drop('tanzawa', '大滝')).toBeGreaterThan(50);
    expect(drop('takao', '蛇滝')).toBeGreaterThan(6);
    const { t, f } = all.find((q) => q.f.spout)!, b = f.pts[0], a = f.pts[1], l = Math.hypot(b.x - a.x, b.z - a.z);
    // 琵琶滝：崖の上は、水の口より高い
    expect(heightAt(t, b.x + ((b.x - a.x) / l) * 1.6, b.z + ((b.z - a.z) / l) * 1.6) - heightAt(t, f.pool.x, f.pool.z)).toBeGreaterThan(f.spout!);
  });
  it('水と滝つぼは、登山道をふさがない', () => {
    for (const { t, f } of all) {
      expect(trailDistAt(t, f.pool.x, f.pool.z), `${f.name} 滝つぼ`).toBeGreaterThan(f.pool.r + 0.5);
      for (const p of f.pts) expect(trailDistAt(t, p.x, p.z), f.name).toBeGreaterThan(1.5);
    }
  });
  it('沢の線は滝を通り、描く沢も滝の所でずれない', () => {
    for (const { t, f } of all) {
      if (f.spout) continue;
      const n = t.rivers.findIndex((L) => f.pts.every((p) => L.some((q) => q[0] === p.x && q[1] === p.z)));
      expect(n, f.name).toBeGreaterThanOrEqual(0);
      const C = creekLine(t, n, () => true);
      for (const p of f.pts.slice(2, -2)) expect(Math.min(...C.map((c) => Math.hypot(c.x - p.x, c.z - p.z))), f.name).toBeLessThan(1.5);
    }
  });
  it('水の上に草や木を置かず、滝の音が聞こえる', () => {
    for (const { t, f } of all) {
      expect(fallNoPlant(t, f.pts[1].x, f.pts[1].z)).toBe(true);
      expect(fallDist(t, f.pool.x + 300, f.pool.z)).toBe(Infinity);
      expect(brooksNear(t, f.pool.x + 6, f.pool.z).some((b) => b.gain > 0.5 && Math.hypot(b.x - f.pool.x, b.z - f.pool.z) < 30), f.name).toBe(true);
    }
  });
  it('滝でない地名は「滝」にしない', () => {
    for (const t of Object.values(T)) expect(t.places.filter((p) => p.kind === 'fall' && NOT_FALL.has(p.name)).map((p) => p.name)).toEqual([]);
  });
});
