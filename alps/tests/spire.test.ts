// 槍の穂先：滑り落ちて道のわきの岩に止まっても、自動歩行が道へ戻れる（どこに止まっても、その場で立ちつくさない）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, groundAt, heightAt, spireWallAt, type Terrain } from '../src/sim/terrain.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { NO_INPUT, step } from '../src/sim/game.ts';
import { startHike } from './hiker.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);

describe('穂先の岩壁から道へ戻る', () => {
  it('道の左右 1.5 m の岩に立っても、8 秒のうちに道へ戻る', () => {
    const c = COURSES.find((q) => q.id === 'kiretto')!, P = startHike(t, c, { seed: 3 }).route!.pts, Y = t.yari!, stuck: string[] = [];
    let n = 0;
    for (let i = 0; i < P.length - 1; i += 2) for (const o of [-1.5, 1.5]) {
      if (Math.hypot(P[i].x - Y.x, P[i].z - Y.z) > 100) continue;
      const a = P[i], b = P[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, x = a.x - ((b.z - a.z) / l) * o, z = a.z + ((b.x - a.x) / l) * o, y = heightAt(t, x, z);
      if (groundAt(t, x, z).onTrail || !spireWallAt(t, x, z) || Math.abs(y - a.y) > 5) continue;
      n++;
      const s = startHike(t, c, { seed: 3 }), p = s.player;
      s.clock = 11; s.hours = 11; s.routeIdx = i;
      Object.assign(p, { x, z, y, mode: 'walk' });
      let ok = false;
      for (let k = 0; k < 240 && !ok; k++) {
        s.npcs.length = 0; s.auto = true;
        step(s, NO_INPUT, 1 / 30);
        // ハシゴ・鎖の順番待ちで止まるのは正しい
        ok = groundAt(s.terrain, p.x, p.z).onTrail || p.mode !== 'walk' || !!p.blocked?.startsWith('順番');
      }
      if (!ok) stuck.push(`${i} ${o}：${p.blocked}`);
    }
    expect(n).toBeGreaterThan(60);
    expect(stuck).toEqual([]);
  }, 90_000);
});
