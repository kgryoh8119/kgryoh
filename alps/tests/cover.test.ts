// 新しい雪とぬれた地面（見た目）：積もる標高、日なたと日陰の消え方、枝の雪、ぬれて乾く時間、確認モードの空もよう
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, setHour } from '../src/sim/game.ts';
import { recommendPacking } from '../src/sim/gear.ts';
import { coverLine, freshAt, newCover, setSky, stepCover } from '../src/sim/cover.ts';
import { forceWeather, type WeatherKind } from '../src/sim/weather.ts';
import type { GameState } from '../src/sim/state.ts';
import type { SeasonId } from '../src/sim/season.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const game = (terrain: Terrain, date: string, season: SeasonId, at: string, hour: number): GameState => {
  const r = recommendPacking(season, 'day', 0);
  return newGame({ terrain, season, date, play: 'nofatigue', fitness: 'normal', packing: r.packing, pack: r.pack, partySize: 1, stops: [at], startHour: hour, weather: 'clear', hazard: 0, quiet: true, seed: 3 } as Parameters<typeof newGame>[0]);
};
/** h 時間、同じ天気のまま進める */
const run = (s: GameState, kind: WeatherKind, h: number) => { for (let i = 0; i < h * 20; i++) { s.hours += 0.05; s.day = Math.floor(s.hours / 24); setHour(s, s.hours % 24); forceWeather(s.weather, kind, s.hours); stepCover(s, 180); } };

let alps: Terrain, takao: Terrain;
beforeAll(() => { alps = load('alps'); takao = load('takao'); }, 60000);

describe('新しい雪', () => {
  it('高尾：1 月の雪は 5〜10 cm。日なたは 2 日ほど、日陰は 1 週間ほどで消える', () => {
    const s = game(takao, '2026-01-20', 'winter', '高尾山', 1);
    expect(freshAt(s.cover, 600)).toBe(0);
    run(s, 'snow', 5);
    expect(freshAt(s.cover, 500)).toBeGreaterThan(5); expect(freshAt(s.cover, 500)).toBeLessThanOrEqual(10);
    let sun = 0, cold = 0;
    for (let d = 1; d <= 14; d++) { run(s, 'clear', 24); if (!sun && s.cover.sun[2] < 0.8) sun = d; if (!cold && s.cover.cold[2] < 0.8) cold = d; }
    expect(sun).toBeGreaterThanOrEqual(1); expect(sun).toBeLessThanOrEqual(3);
    expect(cold).toBeGreaterThanOrEqual(5); expect(cold).toBeLessThanOrEqual(10);
  });
  it('秋の北アルプス：稜線だけ白くなり、谷には積もらない。日なたの枝の雪は 2 時間で落ちる', () => {
    const s = game(alps, '2026-10-18', 'autumn', '槍ヶ岳山荘', 0);
    run(s, 'snow', 5);
    const l = coverLine(s.cover.cold);
    expect(l.amt).toBe(1); expect(l.y).toBeGreaterThan(1500); expect(l.y).toBeLessThan(3000);
    expect(freshAt(s.cover, 1500)).toBeLessThan(0.8); expect(s.cover.tree).toBeGreaterThan(0.9);
    run(s, 'clear', 3); // 8 時
    const t = s.cover.tree; run(s, 'clear', 2);
    expect(t).toBeGreaterThan(0.2); expect(s.cover.tree).toBeLessThan(0.05);
    run(s, 'clear', 24);
    expect(freshAt({ ...s.cover, cold: s.cover.sun }, 3000)).toBeLessThan(freshAt(s.cover, 3000));
  });
  it('夏の雨では積もらない。真冬は、はじめから稜線の岩と屋根が白い', () => {
    const s = game(alps, '2026-08-05', 'summer', '槍ヶ岳山荘', 6);
    run(s, 'rain', 6); expect(coverLine(s.cover.cold).amt).toBe(0);
    expect(coverLine(newCover(12, 30).cold).amt).toBe(1); expect(coverLine(newCover(10, 18).cold).amt).toBe(0);
  });
});

describe('ぬれた地面', () => {
  it('20 分ほどの雨でぬれ、晴れた昼は約 3 時間、くもりは約 8 時間で乾く', () => {
    const s = game(alps, '2026-08-05', 'summer', '槍ヶ岳山荘', 9);
    expect(s.cover.wet).toBe(0);
    run(s, 'rain', 0.4); expect(s.cover.wet).toBeGreaterThan(0.9);
    run(s, 'clear', 2); expect(s.cover.wet).toBeGreaterThan(0.15); run(s, 'clear', 1.6); expect(s.cover.wet).toBeLessThan(0.05);
    run(s, 'rain', 0.5); run(s, 'cloudy', 4); expect(s.cover.wet).toBeGreaterThan(0.3); run(s, 'cloudy', 5); expect(s.cover.wet).toBeLessThan(0.05);
  });
  it('確認モードの空もよう：雨・雨上がり・雪の朝。夏の雪の朝は積もらないと知らせる', () => {
    const s = game(alps, '2026-10-18', 'autumn', '槍ヶ岳山荘', 7);
    expect(setSky(s, 'rain', 3080)).toBe(true); expect([s.cover.wet, s.weather.now.rain > 0.3]).toEqual([1, true]);
    expect(setSky(s, 'after', 3080)).toBe(true); expect(s.cover.wet).toBeGreaterThan(0.5); expect(s.weather.now.rain).toBeLessThan(0.05);
    expect(setSky(s, 'snow', 3080)).toBe(true); expect(s.cover.tree).toBe(1);
    expect(setSky(s, 'clear', 3080)).toBe(true); expect(coverLine(s.cover.cold).amt).toBe(0);
    const q = game(alps, '2026-08-05', 'summer', '槍ヶ岳山荘', 7);
    expect(setSky(q, 'snow', 3080)).toBe(false);
  });
});
