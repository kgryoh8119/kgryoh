// 梓川（大正池の上〜横尾）の水面と川原、小さな橋。穂高橋・田代橋の位置と、歩いて渡れること
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { F, buildTerrain, cloneTerrain, heightAt, heightBase, nearestTrail, placeByName, standY, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { treesNear } from '../src/sim/trees.ts';
import { AZUSA, AZUSA_AL, AZUSA_RLE } from '../src/sim/azusa-bed.ts';
import { azusaAt, azusaIn, azusaShore } from '../src/sim/azusa.ts';
import { TAS, TAS_SPANS, tasShore, tasUV, tasWalkY, tasXZ } from '../src/sim/tashiro.ts';
import { okuNear } from '../src/sim/okumiya.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });

describe('梓川の形', () => {
  it('詰めたデータの長さが、格子の点の数とそろう', () => {
    let n = 0;
    for (let i = 0; i < AZUSA_RLE.length; i++) {
      const v = AZUSA_AL.indexOf(AZUSA_RLE[i]) % 28;
      if (v < 27) n += v + 1; else { n += AZUSA_AL.indexOf(AZUSA_RLE[i + 1]) * 84 + AZUSA_AL.indexOf(AZUSA_RLE[i + 2]); i += 2; }
    }
    expect(n).toBe(AZUSA.nx * AZUSA.nz);
  });
  it('水面と川原の広さ。小屋・バスターミナル・明神・徳沢は川の外', () => {
    let w = 0, g = 0;
    for (let j = 0; j < AZUSA.nz; j++) for (let i = 0; i < AZUSA.nx; i++) { const c = azusaAt(AZUSA.x0 + i * AZUSA.step, AZUSA.z0 + j * AZUSA.step); if (c === 2) w++; else if (c) g++; }
    expect(w * 25).toBeGreaterThan(330000); expect(w * 25).toBeLessThan(430000);
    expect(g * 25).toBeGreaterThan(400000); expect(g * 25).toBeLessThan(600000);
    for (const n of ['上高地バスターミナル', '小梨平', '明神館', '徳澤園', '徳沢ロッヂ', '横尾山荘']) {
      const p = placeByName(t, n);
      if (!p) continue;
      expect(azusaIn(p.x, p.z), n).toBe(true);
      expect(azusaAt(p.x, p.z), n).toBe(0);
    }
  });
  it('升の印と、足もとの岸の線がそろう。林の中に水面の升が残らない', () => {
    let water = 0, bad = 0;
    for (let z = 14010; z < 20600; z += 15) for (let x = 4905; x < 12600; x += 15) {
      if (!azusaIn(x, z) || tasShore(x, z) || okuNear(x, z)) continue; // 田代池・明神池は、それぞれの岸の線で確かめる
      const k = Math.round(z / t.cell) * t.nx + Math.round(x / t.cell);
      if (!(t.flags[k] & F.WATER)) continue;
      water++;
      const s = azusaShore(x, z);
      if (!s || s.water + s.gravel < 0.3) bad++;
    }
    expect(water).toBeGreaterThan(1200);
    expect(bad / water).toBeLessThan(0.03);
  });
  it('沢を渡る小さな橋は残る（小梨平・明神・徳沢の手前）', () => {
    for (const [x, z] of [[6966, 19095], [8050, 19071], [10424, 18145], [8931, 18883]]) expect(t.bridges.some((b) => Math.hypot(b.x - x, b.z - z) < 15), `${x},${z}`).toBe(true);
  });
  it('主な道は、橋の上のほかでは水に入らない（1 か所 25 m まで）', () => {
    let run = 0, worst = 0;
    for (const tr of t.trails) { run = 0; for (const p of tr.pts) {
      const wet = tr.kind === 'path' && azusaIn(p.x, p.z) && azusaAt(p.x, p.z) === 2 && !t.bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.len / 2 + 4);
      run = wet ? run + 5 : 0; worst = Math.max(worst, run);
    } }
    expect(worst).toBeLessThanOrEqual(25);
  });
});

describe('穂高橋・田代橋', () => {
  it('2 本とも橋の一覧にあり、車道が真ん中を通る', () => {
    for (const s of TAS_SPANS) {
      const [x, z] = tasXZ(s, s.len / 2, 0), b = t.bridges.filter((q) => q.name === s.name);
      expect(b).toHaveLength(1);
      expect(Math.hypot(b[0].x - x, b[0].z - z)).toBeLessThan(0.01);
      const n = nearestTrail(t, x, z);
      expect(n.trail.kind).toBe('road');
      expect(n.dist, s.name).toBeLessThan(0.4);
    }
    expect(TAS_SPANS[0].len).toBeCloseTo(18.5, 0);
    expect(TAS_SPANS[1].len).toBeCloseTo(23.5, 0);
    expect(t.bridges.filter((b) => Math.hypot(b.x - TAS.x, b.z - TAS.z) < 250)).toHaveLength(2);
  });
  it('床は川より 3.5 m 以上高く、たもとの地面とそろう。中州は水に沈まず、木がある', () => {
    for (const s of TAS_SPANS) {
      const [mx, mz] = tasXZ(s, s.len / 2, 0);
      expect(TAS.y - heightBase(t, mx, mz)).toBeGreaterThan(3.5);
      expect(tasShore(mx, mz)!.water).toBeGreaterThan(0.9);
      for (const u of [-1.2, s.len + 1.2]) { const [x, z] = tasXZ(s, u, 0); expect(Math.abs(TAS.y - standY(t, x, z)), `${s.name} ${u}`).toBeLessThan(0.3); }
      expect(tasWalkY(mx, mz)).toBe(TAS.y);
    }
    expect(heightAt(t, 5579, 19886)).toBeGreaterThan(1497);
    expect(treesNear(t, 5574, 19908, 16).length).toBeGreaterThan(1);
  });
  it('歩いて 2 本とも渡れる。欄干の外へは出ない', () => {
    const run = (from: [number, number], to: [number, number][], sec: number) => {
      const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 }), p = s.player;
      Object.assign(p, { x: from[0], z: from[1], y: standY(s.terrain, ...from), onTrail: true });
      let k = 0, jump = 0, py = p.y;
      for (let i = 0; i < sec * 20 && k < to.length; i++) {
        const dx = to[k][0] - p.x, dz = to[k][1] - p.z, d = Math.hypot(dx, dz);
        if (d < 0.7) { k++; continue; }
        s.npcs.length = 0;
        step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
        jump = Math.max(jump, Math.abs(p.y - py)); py = p.y;
      }
      return { x: p.x, z: p.z, y: p.y, jump, done: k === to.length, hp: p.hp };
    };
    const [a, b] = TAS_SPANS, on = (s: typeof a, u: number, v = 0) => tasXZ(s, u, v);
    const r = run(on(a, -5), [on(a, 0), on(a, a.len), on(b, 0), on(b, b.len), on(b, b.len + 5)], 150);
    expect(r.done).toBe(true);
    expect(r.jump).toBeLessThan(0.2);
    // 橋の真ん中から横へ歩いても、欄干の内側にとどまる
    const q = run(on(b, 12), [on(b, 12, 9)], 12), [, v] = tasUV(b, q.x, q.z);
    expect(q.done).toBe(false);
    expect(Math.abs(v)).toBeLessThan(TAS.w / 2);
    expect(q.y).toBeCloseTo(TAS.y, 1);
  });
  it('左岸の川べりの道は岸の上を通る', () => {
    for (const [x, z] of [[5585, 19951], [5552, 19973.5]]) { const n = nearestTrail(t, x, z); expect(n.dist).toBeLessThan(1.5); expect(tasShore(x, z)?.water ?? 0).toBeLessThan(0.2); }
  });
});
