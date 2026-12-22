// 大正池・田代湿原：水面と湖底、道・建物・立ち枯れの木の位置、木道、池に入れないこと、焼岳の見通し
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightAt, heightBase, nearestTrail, S, type Terrain } from '../src/sim/terrain.ts';

import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { TAISHO, deadTrees, inMarsh, pierDist, pierSpans, taishoBlock, taishoDist, taishoLevel, taishoNear } from '../src/sim/taisho.ts';
import { TAISHO_BLDS } from '../src/sim/taishoblds.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);

describe('水面と湖底', () => {
  it('池の水面は平らで、湖底はその下にある', () => {
    let n = 0;
    for (let z = 21340; z < 21860; z += 7) for (let x = 4700; x < 5250; x += 7) {
      if (taishoDist(x, z) > -3) continue;
      n++;
      expect(taishoLevel(x, z)).toBeCloseTo(TAISHO.level, 5);
      expect(heightBase(t, x, z), `${x},${z}`).toBeLessThan(TAISHO.level - 0.15);
    }
    expect(n).toBeGreaterThan(800);
  });
  it('岸から 4 m 離れた陸は、水面より上にある', () => {
    for (let z = 21340; z < 21860; z += 7) for (let x = 4700; x < 5250; x += 7) {
      const d = taishoDist(x, z);
      if (d > 4 && d < 8) expect(heightBase(t, x, z), `${x},${z}`).toBeGreaterThan(TAISHO.level + 0.1);
    }
  });
  it('川の水面は、下流へ向かって下がる', () => {
    let y = Infinity;
    for (let z = 20620; z < 21400; z += 20) { const q = taishoLevel(5000, z); expect(q).toBeLessThanOrEqual(y + 1e-6); y = q; }
  });
});

describe('道と建物', () => {
  it('道は水の中を通らない（入り江は木道で渡る）', () => {
    for (const tr of t.trails) for (const q of tr.pts) {
      if (!taishoNear(q.x, q.z) || taishoDist(q.x, q.z) > 0.3) continue;
      expect(pierDist(q.x, q.z), `${tr.kind} ${q.x | 0},${q.z | 0}`).toBeLessThan(6);
    }
  });
  it('木道の床は水面より上で、切れ目なくつながる', () => {
    const p = pierSpans();
    expect(t.bridges.filter((b) => b.kind === 'board').length).toBe(p.length);
    for (const q of p) expect(q.y).toBeGreaterThan(TAISHO.level + 0.3);
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      expect(Math.hypot(a.x + a.dx * a.len / 2 - (b.x - b.dx * b.len / 2), a.z + a.dz * a.len / 2 - (b.z - b.dz * b.len / 2))).toBeLessThan(1);
    }
  });
  it('建物は水の上にない', () => {
    expect(TAISHO_BLDS.length).toBeGreaterThan(8);
    for (const h of t.blds) if (taishoNear(h.x, h.z)) expect(taishoDist(h.x, h.z), `${h.x | 0},${h.z | 0}`).toBeGreaterThan(1);
  });
  it('大正池バス停から河童橋まで、道がつながっている', () => {
    const p = t.places.find((q) => q.name === '大正池バス停')!;
    expect(p.kind).toBe('trailhead');
    expect(nearestTrail(t, p.x, p.z).dist).toBeLessThan(3);
  });
});

describe('立ち枯れの木と湿原', () => {
  it('立ち枯れの木は、水の中に立つ', () => {
    const l = deadTrees();
    expect(l.length).toBeGreaterThan(8);
    for (const q of l) { expect(taishoDist(q.x, q.z)).toBeLessThan(-1); expect(pierDist(q.x, q.z)).toBeGreaterThan(3); }
  });
  it('田代湿原は草地が主で、ところどころに木がある', () => {
    let m = 0, f = 0;
    for (let iz = 1372; iz < 1401; iz++) for (let ix = 352; ix < 382; ix++) if (inMarsh(ix * t.cell, iz * t.cell)) { const g = t.ground[iz * t.nx + ix]; if (g === S.MEADOW) m++; else if (g === S.FOREST) f++; }
    expect(m).toBeGreaterThan(40);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(m * 0.2);
  });
});

describe('歩く', () => {
  it('池の中へは入れない', () => {
    // 東の岸から、池のまん中へ向かって歩き続ける
    let sx = 0; const z = 21606;
    for (let x = 5160; x > 5040; x -= 0.5) if (taishoDist(x, z) < 1.2) { sx = x; break; }
    expect(sx).toBeGreaterThan(0);
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 }), p = s.player;
    Object.assign(p, { x: sx + 3, z, y: heightAt(s.terrain, sx + 3, z), onTrail: false });
    for (let i = 0; i < 20 * 25; i++) { s.npcs.length = 0; step(s, { ...NO_INPUT, mx: -1, mz: 0 }, 0.05); }
    expect(taishoDist(p.x, p.z)).toBeGreaterThan(-1.6);
    expect(taishoBlock(sx - 1, z, sx - 6, z)).toBeTruthy();
  });
});
