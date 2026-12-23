// 崖の印（指示書 19-4）：地図のくしの形と、足もとの境の線が、進めるかどうかの判定と同じ所に出る
import { beforeAll, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, F, heightBase, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { cellAt, cliffAt, EDGE_M, gate, lowBank } from '../src/sim/offcourse.ts';
import { newGame } from '../src/sim/game.ts';
import { blockOf, cliffEdge, cliffMarks } from '../src/sim/cliffmarks.ts';
import { zoneLevels } from '../src/sim/zones.ts';

let t: Terrain;
beforeAll(() => {
  const D = new URL('../public/data/alps/', import.meta.url);
  t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const around = (name: string, r: number, gap: number) => { const p = placeByName(t, name)!; return cliffMarks(t, p.x - r, p.z - r, p.x + r, p.z + r, gap); };

test('地図の印：崖のある所だけに出て、歯は下り側を向く', () => {
  for (const gap of [42, 150]) {
    const m = around('大切戸', 1500, gap), k = blockOf(t, gap) * t.cell;
    expect(m.length).toBeGreaterThan(80);
    let down = 0;
    for (const q of m) {
      let near = false;
      for (let a = -k; a <= k; a += t.cell) for (let b = -k; b <= k; b += t.cell) near ||= cliffAt(t, q.x + a, q.z + b);
      expect(near).toBe(true);
      expect(Math.hypot(q.dx, q.dz)).toBeCloseTo(1, 5);
      if (heightBase(t, q.x + q.dx * 15, q.z + q.dz * 15) < heightBase(t, q.x - q.dx * 15, q.z - q.dz * 15)) down++;
    }
    expect(down / m.length).toBeGreaterThan(0.95);
  }
  // 平らな河原には出ない（川岸の土手の線は崖としない）
  expect(around('徳澤園', 100, 42)).toHaveLength(0);
});

test('近くの地図では、1 マスだけの崖も落とさない', () => {
  const p = placeByName(t, '大切戸')!, R = 400, m = around('大切戸', R, 42);
  for (let x = p.x - R + 60; x < p.x + R - 60; x += t.cell) for (let z = p.z - R + 60; z < p.z + R - 60; z += t.cell)
    if (cliffAt(t, x, z)) expect(m.some((q) => Math.hypot(q.x - x, q.z - z) < 75), `${x},${z}`).toBe(true);
});

test('地図をずらしても、印は同じ所のまま（ちらつかない）', () => {
  const p = placeByName(t, '大切戸')!, at = (d: number) => cliffMarks(t, p.x - 300 + d, p.z - 300, p.x + 300 + d, p.z + 300, 42).filter((q) => Math.abs(q.x - p.x) < 200 && Math.abs(q.z - p.z) < 200).map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)}`).sort();
  expect(at(9)).toEqual(at(0));
});

test('足もとの線：片側だけが崖で、崖の側へは入れない。登山道の上には出ない', () => {
  const s = newGame({ terrain: cloneTerrain(t), stops: ['南岳小屋'], weather: 'clear', startHour: 9, quiet: true });
  let n = 0;
  for (const [x, z] of [[7924.4, 11501], [14819.7, 10872.8], [7609, 14916]]) for (const e of cliffEdge(t, x, z, 42)) {
    n++;
    expect(Math.hypot(e.x - x, e.z - z)).toBeLessThanOrEqual(42);
    expect(cliffAt(t, e.x + e.dx, e.z + e.dz)).toBe(true);
    expect(cliffAt(t, e.x - e.dx, e.z - e.dz)).toBe(false);
    expect(trailDistAt(t, e.x, e.z)).toBeGreaterThan(EDGE_M);
    if (trailDistAt(t, e.x + e.dx, e.z + e.dz) <= EDGE_M || trailDistAt(t, e.x - e.dx, e.z - e.dz) <= EDGE_M) continue;
    s.player.x = e.x - e.dx; s.player.z = e.z - e.dz;
    expect(gate(s, e.x + e.dx, e.z + e.dz, false)?.block, `${e.x},${e.z}`).toBeTruthy();
  }
  expect(n).toBeGreaterThan(60);
});

test('しま模様：大キレットは必携、涸沢までの道は無印', () => {
  const lv = zoneLevels(t), at = (name: string) => { const p = placeByName(t, name)!; let b = 0, bd = Infinity; for (let i = 0; i < t.graph.n; i++) { const d = Math.hypot(t.graph.x[i] - p.x, t.graph.z[i] - p.z); if (d < bd) { bd = d; b = i; } } return lv[b]; };
  expect(at('大切戸')).toBe(2);
  expect(at('横尾山荘')).toBe(0);
});

test('川岸の低い土手は歩ける。岩がけ・土がけは、緩く見えても崖のまま', () => {
  let low = 0, kept = 0;
  for (let k = t.nx + 1; k < t.nx * (t.nz - 1) - 1; k++) {
    const f = t.flags[k];
    if (!(f & (F.CLIFF | F.EARTH))) continue;
    const x = (k % t.nx) * t.cell, z = Math.floor(k / t.nx) * t.cell;
    if (lowBank(t, k)) { low++; expect(cliffAt(t, x, z)).toBe(false); expect(cellAt(t, x, z).kind).toBe('低い段差'); expect(cellAt(t, x, z).deg).toBeLessThan(35); } else { kept++; if (f & (F.ROCK | F.EARTH) && !cliffAt(t, x, z)) throw new Error(`${x},${z}`); }
  }
  // 多くは川べり・道ばたの平らな所で、崖の印の 1% に満たない
  expect(low).toBeGreaterThan(200);
  expect(low / (low + kept)).toBeLessThan(0.01);
});
