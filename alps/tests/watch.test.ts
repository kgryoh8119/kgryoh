// 「眺める」モード（watch.ts、指示書 10-9）：けがも事故もなく、最後まで自動で歩き、山頂や小屋で止まって解説を出す
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step } from '../src/sim/game.ts';
import { beginWatch, watchNext } from '../src/sim/watch.ts';
import { coursesOf } from '../src/sim/mountains.ts';
import { ENDED } from '../src/sim/state.ts';

const load = (r: string) => { const D = new URL(`../public/data/${r}/`, import.meta.url); return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); };
const IN = { mx: 0, mz: 0, hurry: false, actions: [] as string[] };
/** 山行を最後まで眺める。止まった所と、いちばん低かった体力を返す */
function run(t: Terrain, id: string, season: 'summer' | 'winter' = 'summer') {
  const c = coursesOf(t.region.id).find((q) => q.id === id)!;
  const s = newGame({ terrain: cloneTerrain(t), stops: c.stops, targets: c.summits, startHour: 6, season, weather: 'storm', seed: 5 });
  beginWatch(s); s.timeScale = 60; expect(s.weather.now.rain).toBe(0);
  const stops: string[] = []; let hp = 100, last: unknown = null, n = 0;
  for (; n < 60000 && !ENDED.includes(s.player.mode); n++) {
    step(s, IN as Parameters<typeof step>[1], 0.1); s.events.length = 0; hp = Math.min(hp, s.player.hp);
    if (s.watch!.stop !== last) { last = s.watch!.stop; if (s.watch!.stop) { stops.push(s.watch!.stop.name); watchNext(s); } }
  }
  return { s, stops, hp, n };
}
describe('眺めるモード', () => {
  const alps = load('alps');
  for (const [id, season] of [['omote', 'summer'], ['kiretto', 'summer'], ['nishiho', 'winter']] as const) it(`${id}（${season}）を最後まで歩き、無事に下りる`, () => {
    if (!coursesOf('alps').some((c) => c.id === id)) throw new Error(coursesOf('alps').map((c) => c.id).join());
    const { s, stops, hp } = run(alps, id, season);
    expect(s.player.mode, `${stops.join()} / ${s.log.slice(-3).map((l) => l.text).join()}`).toBe('goal'); expect(hp).toBeGreaterThan(99);
    expect(s.stats.slides + s.stats.slips + s.stats.rockHits).toBe(0);
    for (const q of s.targets) expect(stops).toContain(q);
    expect(new Set(stops.filter((x) => x !== '稜線からの眺め')).size).toBe(stops.filter((x) => x !== '稜線からの眺め').length);
    expect(['clear', 'cloudy']).toContain(s.weather.kind);
  }, 200000);
  it('止まっているあいだは山の時間も止まり、先へ進むと歩きだす。手でも歩みを止められる', () => {
    const t = cloneTerrain(alps), s = newGame({ terrain: t, stops: ['槍ヶ岳山荘', '上高地'], startHour: 8, seed: 3 }); beginWatch(s); s.watch!.stop = { kind: 'view', name: 'x', alt: 1, text: '', sec: 5, t: 0 };
    const h = s.hours; for (let i = 0; i < 20; i++) step(s, IN as Parameters<typeof step>[1], 0.1); expect(s.hours).toBe(h);
    watchNext(s); for (let i = 0; i < 40; i++) step(s, IN as Parameters<typeof step>[1], 0.1); expect(s.hours).toBeGreaterThan(h);
    s.watch!.stop = null; step(s, { ...IN, actions: ['auto'] } as Parameters<typeof step>[1], 0.1); expect(s.watch!.pause).toBe(true); const x = s.player.x; for (let i = 0; i < 20; i++) step(s, IN as Parameters<typeof step>[1], 0.1); expect(s.player.x).toBe(x);
  }, 60000);
});
