// 一ノ倉沢への道：駅・資料館・指導センター・避難小屋、休憩ポイント、マチガ沢と出合の河原と広場（sim/ichinokura.ts）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { bandAt } from '../src/sim/coverbands.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { TANIGAWA_BLDS } from '../src/sim/ichinokura.ts';
import { bitSolid, type RouteBit } from '../src/sim/routebits.ts';
import { buildTerrain, fromLonLat, heightAt, insideHut, nearestTrail, trailDistAt } from '../src/sim/terrain.ts';
import { treesNear } from '../src/sim/trees.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/tanigawa/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const ll = (lat: number, lon: number) => { const [x, z] = fromLonLat(t, lon, lat); return { x, z }; };
const road = (t.marks!.things as RouteBit[]).filter((b) => b.x > 5050 && b.z < 5760);

describe('一ノ倉沢への道', () => {
  it('4 つの建物は空中写真の場所と大きさで、道にかからない', () => {
    for (const [own, s] of Object.entries(TANIGAWA_BLDS)) {
      const L = t.blds.filter((b) => b.own === own), p = ll(s.lat, s.lon), b = L[0];
      expect(L.length, own).toBe(1);
      expect(Math.hypot(b.x - p.x, b.z - p.z), own).toBeLessThan(4);
      expect([b.hd * 2, b.hw * 2].map((v) => Math.round(v)).sort((q, r) => r - q), own).toEqual([s.blocks[0].L, s.blocks[0].W]);
      for (const tr of t.trails) for (const v of tr.pts) if (Math.hypot(v.x - b.x, v.z - b.z) < 60) expect(insideHut(b, v.x, v.z, 0.3), own).toBe(false);
    }
    // ずれていた地図の外形は残っていない
    for (const [x, z] of [[6816, 5715], [6774, 5750], [6793, 5685], [5154, 4557]]) expect(t.blds.some((b) => !b.own && Math.hypot(b.x - x, b.z - z) < 3)).toBe(false);
  });
  it('沢の渡りは白い河原で、木がない。マチガ沢と出合の広場は平らに近い', () => {
    for (const [lat, lon] of [[36.84693, 138.9421], [36.84677, 138.94115], [36.84078, 138.95205]]) {
      const p = ll(lat, lon);
      expect(bandAt(t, p.x, p.z)?.b.kind).toBe('riverbed');
      expect(treesNear(t, p.x, p.z, 5)).toEqual([]);
    }
    const p = ll(36.84122, 138.95335), a = (228 * Math.PI) / 180, y = [-12, 0, 12].map((d) => heightAt(t, p.x + Math.sin(a) * d - -Math.cos(a) * 7.8, p.z - Math.cos(a) * d + Math.sin(a) * 7.8));
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.5);
  });
  it('道ばたの物は種類がそろい、当たる物は道をふさがない', () => {
    const n = (k: string) => road.filter((b) => b.kind === k).length;
    expect([n('benchi'), n('guide'), n('seat'), n('kuruma'), n('postbox'), n('spring')]).toEqual([3, 1, 16, 1, 1, 1]);
    expect(n('ishigaki')).toBeGreaterThan(30);
    expect(n('boulder')).toBeGreaterThan(10);
    for (const b of road) {
      const d = trailDistAt(t, b.x, b.z), k = `${b.kind} ${b.x.toFixed(0)},${b.z.toFixed(0)} ${b.text ?? ''}`;
      if (bitSolid(b)) expect(d, k).toBeGreaterThan(1.5);
      if (b.kind === 'boulder') expect(d - b.len / 2, k).toBeGreaterThan(1.2);
    }
  });
  it('マチガ沢の道標は、土合駅と一ノ倉沢の距離を示す', () => {
    const p = ll(36.84076, 138.95272), g = guideposts(t).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 25);
    expect(g.length).toBe(1);
    expect(JSON.stringify(g[0])).toContain('一ノ倉沢');
    expect(nearestTrail(t, g[0].x, g[0].z).dist).toBeGreaterThan(1.2);
  });
  it('確認モードと根拠の表から見られる', () => {
    expect(JSON.stringify(checkSpots(t))).toContain('一ノ倉沢出合のベンチと岩壁');
    const p = ll(36.847055, 138.943181), e = evidenceNear(t, p.x, p.z, 40, 20).map((q) => q.name);
    expect(e).toContain('一ノ倉沢の避難小屋とトイレ');
  });
});
