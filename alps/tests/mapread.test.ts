// 紙の地図で現在地を探す（指示書 13-5）
import { beforeAll, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { bearingOf, clues, dirName, guessPlace, slopeAt } from '../src/sim/mapread.ts';
import { contourSegs, intervalOf } from '../src/ui/papermap.ts';

let base: Terrain;
beforeAll(() => {
  const D = new URL('../public/data/alps/', import.meta.url);
  base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const game = () => newGame({ terrain: cloneTerrain(base), stops: ['燕山荘'], weather: 'clear', startHour: 9, quiet: true });

test('向き：0 は南、π/2 は東、π は北', () => {
  expect([0, Math.PI / 2, Math.PI, -Math.PI / 2].map((h) => dirName(bearingOf(h)))).toEqual(['南', '東', '北', '西']);
});

test('等高線は、決めた高さの所を通る', () => {
  // 東へ 1 格子 10 m 上がる斜面。25 m の線は x = 2.5
  const nx = 6, nz = 4, h = new Float32Array(nx * nz).map((_, i) => (i % nx) * 10);
  const s = contourSegs(h, nx, nz, 25);
  expect(s.length).toBe((nz - 1) * 4);
  for (let k = 0; k < s.length; k += 2) expect(s[k]).toBeCloseTo(2.5, 5);
  expect(intervalOf(2.5)).toEqual([10, 50]);
});

test('印が近いほど良い評価になり、経験は同じ所で 2 回はもらえない。差の向きが合っている', () => {
  const s = game(), p = s.player, e0 = s.off.exp.navi;
  const a = guessPlace(s, p.x + 30, p.z, false);
  expect(a.grade).toBe('hit');
  expect(s.off.exp.navi - e0).toBe(a.exp);
  expect(a.exp).toBeGreaterThan(500);
  expect(guessPlace(s, p.x, p.z, false).exp).toBe(0);
  p.x += 400;
  // 印を実際より 600 m 西に置くと、実際の場所は「東へ 600 m」
  const b = guessPlace(s, p.x - 600, p.z, true);
  expect(b.grade).toBe('far');
  expect(b.why.at(-1)).toContain('東へ 600 m');
  expect(b.exp).toBeGreaterThan(0);
  expect(b.exp).toBeLessThan(a.exp);
});

test('斜面の向き：燕山荘から東（合戦尾根の谷側）へ下る。手がかりは場所の名前を、通った所のほかは言わない', () => {
  const s = game(), q = placeByName(s.terrain, '燕山荘')!;
  expect(dirName(slopeAt(s.terrain, q.x + 150, q.z).down)).toContain('東');
  step(s, NO_INPUT, 0.1);
  expect(s.read.last?.name).toContain('燕山荘');
  expect(clues(s).join()).toContain('燕山荘');
});
