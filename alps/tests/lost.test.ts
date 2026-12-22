// 道迷い・救助への場所の伝え方・振り返り（16-2）
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightBase, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { gully, review, tellings, tellPlace } from '../src/sim/lost.ts';

let T: Terrain;
beforeAll(() => {
  const D = new URL('../public/data/alps/', import.meta.url);
  T = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
const game = () => newGame({ terrain: cloneTerrain(T), weather: 'clear', startHour: 9 });

describe('道に迷ったとき', () => {
  it('沢の底は谷、山頂は谷でない', () => {
    const pk = T.places.filter((q) => q.kind === 'peak');
    expect(pk.filter((q) => gully(T, q.x, q.z) > 0.3).length).toBeLessThan(pk.length * 0.1);
    let n = 0, hit = 0;
    for (let i = 2; i < T.nz - 2; i += 7) for (let j = 2; j < T.nx - 2; j += 7) { n++; if (gully(T, j * T.cell, i * T.cell) > 0.4) hit++; }
    expect(hit / n).toBeGreaterThan(0.02);
    expect(hit / n).toBeLessThan(0.4);
    expect(heightBase(T, pk[0].x, pk[0].z)).toBeGreaterThan(1000);
  });
  it('緯度・経度を伝えるのがいちばん早く、黙っていると「分からない」になる', () => {
    const m = tellings(game()).map((q) => q.mul);
    expect(m).toEqual([...m].sort((a, b) => a - b));
    const mk = () => { const s = game(); s.rescue = { eta: 4000, waitingMsg: false }; s.app.called = s.hours; return s; };
    const a = mk(); tellPlace(a, 'gps');
    expect(a.rescue!.eta).toBe(4000);
    expect(a.log.at(-1)!.text).toMatch(/北緯 36\.\d+、東経 137\.\d+/);
    const b = mk(); b.timeScale = 1;
    b.app.called = b.hours - 0.06; step(b, NO_INPUT, 0.05);
    expect(b.rescue!.told).toBe(true);
    expect(b.rescue!.eta).toBeGreaterThan(7000);
  });
  it('振り返りは、よかったことと危なかったことを分けて出す', () => {
    const s = game();
    s.stats.dist = 9000; s.stats.minHp = 95; s.filed = true;
    expect(review(s).bad).toEqual([]);
    expect(review(s).good.length).toBeGreaterThan(2);
    s.stats.slides = 2; s.lost.gully = true;
    expect(review(s).bad.length).toBe(2);
  });
});
