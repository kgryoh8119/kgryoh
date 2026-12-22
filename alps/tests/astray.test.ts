import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import { astrayStuck, strayChance, turnBack, wrongWay } from '../src/sim/astray.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { COURSES } from '../src/sim/mountains.ts';

let base: Terrain;
beforeAll(() => { base = buildTerrain(decodeCore(JSON.parse(readFileSync('public/data/alps/core.json', 'utf8')), new Uint8Array(readFileSync('public/data/alps/core.bin.gz'))), 'summer'); });
const game = (hazard: 0 | 1 = 1) => {
  const c = COURSES.find((q) => q.id === 'omote')!;
  const s = newGame({ terrain: cloneTerrain(base), stops: c.stops, targets: c.summits, course: c.id, season: 'summer', weather: 'clear', startHour: 9, seed: 3, hazard });
  s.autoQuake = false; s.auto = true;
  return s;
};

describe('分岐で道をまちがえる', () => {
  it('見通しがよく地図アプリがあれば、めったにまちがえない。ガス・暗がり・地図なしで増える', () => {
    const s = game(), q = guideposts(s.terrain).find((k) => !k.tricky)!;
    s.light = 1; s.weather.now.fog = 0;
    const good = strayChance(s, q);
    expect(good).toBeLessThan(0.006);
    s.weather.now.fog = 0.018; const fog = strayChance(s, q);
    expect(fog).toBeGreaterThan(good * 5);
    s.gear.n.phone = 0; s.gear.n.map = 0; const none = strayChance(s, q);
    expect(none).toBeGreaterThan(fog * 2);
    s.light = 0; s.player.lampOn = false; expect(strayChance(s, q)).toBeGreaterThan(none);
  });

  it('入り込む道は、行くはずの道と別の、登山道の上', () => {
    const s = game(), P = s.route!.pts;
    let n = 0;
    for (const q of guideposts(s.terrain)) {
      if (!P.some((k) => Math.hypot(k.x - q.cx, k.z - q.cz) < 12)) continue;
      const w = wrongWay(s.terrain, q, P, () => 0);
      if (!w) continue;
      n++;
      const e = w[w.length - 1];
      expect(P.every((k) => Math.hypot(k.x - e.x, k.z - e.z) > 15), q.id).toBe(true);
      for (const k of w) expect(trailDistAt(s.terrain, k.x, k.z)).toBeLessThan(1.5);
      // 崖や沢の向こうの道へ突っ切らない：正しい道の上から始まり、点と点のあいだも登山道の上
      expect(Math.min(...P.map((k) => Math.hypot(k.x - w[0].x, k.z - w[0].z))), q.id).toBeLessThan(3.5);
      for (let i = 1; i < w.length; i++) expect(trailDistAt(s.terrain, (w[i].x + w[i - 1].x) / 2, (w[i].z + w[i - 1].z) / 2), `${q.id} ${i}`).toBeLessThan(3);
    }
    expect(n).toBeGreaterThan(1);
  });

  it('気づいたら分岐まで戻り、また正しい道を進む', () => {
    const s = game(), P = s.route!.pts;
    const q = guideposts(s.terrain).find((k) => P.some((r) => Math.hypot(r.x - k.cx, r.z - k.cz) < 12) && Math.hypot(k.cx - P[0].x, k.cz - P[0].z) > 300 && wrongWay(s.terrain, k, P, () => 0))!;
    const at = P.findIndex((r) => Math.hypot(r.x - q.cx, r.z - q.cz) < 12);
    s.routeIdx = at; s.player.x = P[at].x; s.player.z = P[at].z; s.player.y = P[at].y;
    s.timeScale = 30; s.hazardLevel = 0; // ほかのできごとは起こさない
    s.lost.astray = { pts: wrongWay(s.terrain, q, P, () => 0)!, i: 0, gone: 0, back: false };
    const go = (n: number, stop: () => boolean) => { for (let i = 0; i < n && !stop(); i++) { if (!s.auto && s.player.mode === 'walk') s.auto = true; step(s, NO_INPUT, 0.1); s.events.length = 0; } };
    go(4000, () => s.lost.astray!.back || s.lost.astray!.gone > 150);
    expect(Math.hypot(s.player.x - q.cx, s.player.z - q.cz)).toBeGreaterThan(40);
    turnBack(s);
    expect([s.lost.wrong, s.lost.wrongM > 50]).toEqual([1, true]);
    go(8000, () => !s.lost.astray);
    expect(s.lost.astray).toBeNull();
    expect(Math.hypot(s.player.x - q.cx, s.player.z - q.cz)).toBeLessThan(40);
    const i0 = s.routeIdx;
    go(4000, () => s.routeIdx > i0 + 20);
    expect(s.routeIdx).toBeGreaterThan(i0 + 20);
  }, 60000);

  it('まちがえた道で崖に止められたら、足踏みせずに戻る', () => {
    const s = game(), pts = [{ x: s.player.x, z: s.player.z }, { x: s.player.x + 100, z: s.player.z }];
    expect(astrayStuck(s)).toBe(false);
    s.lost.astray = { pts, i: 0, gone: 5, back: false };
    expect([astrayStuck(s), s.lost.astray]).toEqual([true, null]);
    s.lost.astray = { pts, i: 1, gone: 90, back: false };
    expect([astrayStuck(s), s.lost.astray!.back]).toEqual([true, true]);
  });

  it('ハプニングなしの山行では起きない', () => {
    const s = game(0);
    expect(strayChance(s, guideposts(s.terrain)[0])).toBe(0);
  });
});
