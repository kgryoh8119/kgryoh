// 天気の風と、季節を変えたときの雪（指示書 18-9 の 2 回目の画面確認で見つかったもの）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { applySeason, buildTerrain, cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT } from '../src/sim/game.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { WEATHER, windAt, makeWeather, type WeatherKind } from '../src/sim/weather.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

/** 登山口（森の中）で 10 分歩かずにいたときの、画面に出す風の最小と最大 */
function windRange(kind: WeatherKind, courseId: string) {
  const c = COURSES.find((q) => q.id === courseId)!;
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: kind, season: kind === 'blizzard' ? 'winter' : 'summer', stops: c.stops, startHour: c.start, course: c.id, targets: c.summits, money: 300000 });
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 30 * 600; i++) {
    step(s, NO_INPUT, 1 / 30);
    if (i > 30) { lo = Math.min(lo, s.env.windOut); hi = Math.max(hi, s.env.windOut); }
  }
  return [lo, hi];
}

describe('天気と風', () => {
  it('暴風雨・吹雪は、風の弱い森の登山口でも強い風になる（以前は 2〜4 m/s と出ていた）', () => {
    for (const course of ['enzan', 'kiretto']) {
      expect(windRange('storm', course)[0], course).toBeGreaterThanOrEqual(7);
      expect(windRange('blizzard', course)[0], course).toBeGreaterThanOrEqual(9);
      expect(windRange('thunder', course)[0], course).toBeGreaterThanOrEqual(4);
    }
  });

  it('快晴の風は穏やか（尾根でも 8 m/s 未満）', () => {
    const w = makeWeather('summer', 1, 'clear');
    for (let t = 0; t < 3600; t += 7) expect(windAt(w, 1, t)).toBeLessThan(8);
  });

  it('天気ごとの風の下限は、強い天気ほど大きい', () => {
    expect(WEATHER.blizzard.windMin).toBeGreaterThan(WEATHER.storm.windMin);
    expect(WEATHER.storm.windMin).toBeGreaterThan(WEATHER.thunder.windMin);
    expect(WEATHER.thunder.windMin).toBeGreaterThan(WEATHER.rain.windMin);
    expect(WEATHER.rain.windMin).toBeGreaterThan(WEATHER.clear.windMin);
  });
});

describe('季節を変えたときの雪', () => {
  it('複製した地形を冬にしても、元の地形の雪は変わらない（確認モードで冬→夏に戻すと雪が残っていた）', () => {
    const before = base.snow.reduce((a, b) => a + b, 0);
    const w = cloneTerrain(base);
    applySeason(w, 'winter');
    expect(w.snow.reduce((a, b) => a + b, 0)).toBeGreaterThan(before * 5);
    expect(base.snow.reduce((a, b) => a + b, 0)).toBeCloseTo(before, 3);
    // 夏で始め直すと、夏の雪に戻る
    const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear', season: 'summer', stops: ['燕岳'] });
    expect(s.terrain.snow.reduce((a, b) => a + b, 0)).toBeCloseTo(before, 3);
  });
});
