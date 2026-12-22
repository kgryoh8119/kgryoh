// 風と突風：体感温度が教本の数字に合うこと、強さ・装備・構えであおられ方が変わること
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, exposureAt, heightAt, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type NewGameOptions } from '../src/sim/game.ts';
import { forceWeather } from '../src/sim/weather.ts';
import { blownChance, brace, feelsLike, GUST, gustShape, startGust, stepWind, windNow, windPace, windToward } from '../src/sim/wind.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
});
/** 風の当たる稜線（燕岳への登山道）に立たせる */
const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'storm', stops: ['燕山荘', '燕岳'], hazard: 1, ...o });
  s.autoQuake = false; s.timeScale = 1; s.auto = false;
  let b = s.route!.pts[0];
  for (const p of s.route!.pts) if (exposureAt(s.terrain, p.x, p.z) > exposureAt(s.terrain, b.x, b.z)) b = p;
  s.player.x = b.x; s.player.z = b.z; s.player.y = heightAt(s.terrain, b.x, b.z);
  return s;
};
const ex = (s: GameState) => exposureAt(s.terrain, s.player.x, s.player.z);

describe('体感温度', () => {
  it('国立登山研修所の研修テキストの数字に合う', () => {
    expect(feelsLike(10, 10)).toBeCloseTo(0, 0);
    expect(Math.abs(feelsLike(0, 10) + 15)).toBeLessThan(1);
    expect(feelsLike(5, 0)).toBe(5);
    let last = 99;
    for (let v = 0; v < 45; v++) { const f = feelsLike(-5, v); expect(f).toBeLessThanOrEqual(last + 1e-9); last = f; }
  });
});

describe('突風', () => {
  it('来る前の間があり、数秒で強まって引く', () => {
    expect(gustShape(GUST.warn * 0.9)).toBe(0);
    expect(gustShape(GUST.warn + GUST.blow / 2)).toBeCloseTo(1);
    expect(gustShape(GUST.warn + GUST.blow)).toBeCloseTo(0);
    const s = game();
    startGust(s, 14);
    const calm = windNow(s, ex(s));
    s.wind.gust!.t = GUST.warn + GUST.blow / 2;
    expect(windNow(s, ex(s)) - calm).toBeGreaterThan(8);
  });
  it('暴風雨の稜線では起き、快晴では起きない', () => {
    const count = (w: 'storm' | 'clear') => {
      const s = game({ weather: w }); let n = 0;
      for (let k = 0; k < 6000; k++) { s.realT += 0.5; s.t += 0.5; const had = !!s.wind.gust; stepWind(s, 0.5); if (s.player.mode !== 'walk') { s.player.mode = 'walk'; s.player.slide = null; } s.calm = 0; if (!had && s.wind.gust) n++; }
      return n;
    };
    expect(count('storm')).toBeGreaterThan(8);
    expect(count('clear')).toBe(0);
  });
  it('かがめば、ほとんど転ばない', () => {
    const run = (down: boolean) => {
      let n = 0;
      const s = game();
      for (let k = 0; k < 150; k++) {
        s.player.mode = 'walk'; s.player.slide = null; s.wind.brace = 0; s.wind.gust = null;
        startGust(s, 20);
        if (down) brace(s);
        const b = s.wind.blown;
        for (let i = 0; i < 80 && s.wind.gust; i++) stepWind(s, 0.1);
        n += s.wind.blown - b;
      }
      return n;
    };
    const stand = run(false), crouch = run(true);
    expect(stand).toBeGreaterThan(30);
    expect(crouch).toBeLessThan(stand * 0.25);
  });
  it('軽い人・大きな荷物・不慣れな人ほどあおられる', () => {
    expect(blownChance(28, 25, 20, 40, 0.3)).toBeGreaterThan(blownChance(28, 70, 20, 40, 0.3));
    expect(blownChance(28, 65, 80, 40, 0.3)).toBeGreaterThan(blownChance(28, 65, 20, 40, 0.3));
    expect(blownChance(28, 65, 30, 40, 0.3)).toBeGreaterThan(blownChance(28, 65, 30, 80, 0.3));
    expect(blownChance(14, 65, 30, 40, 0.3)).toBe(0);
  });
  it('突風の間は早送りが止まり、終わると戻る。位置は数 m も動かない', () => {
    const s = game(); s.timeScale = 30;
    forceWeather(s.weather, 'cloudy', s.hours);
    s.hazardLevel = 0;
    startGust(s, 12);
    const x = s.player.x, z = s.player.z;
    step(s, { ...NO_INPUT }, 0.05);
    expect(s.slowReason).toBe('突風');
    for (let k = 0; k < 200 && s.wind.gust; k++) step(s, { ...NO_INPUT }, 0.05);
    expect(s.wind.gust).toBeNull();
    step(s, { ...NO_INPUT }, 0.05);
    expect(s.slowReason).not.toBe('突風');
    expect(Math.hypot(s.player.x - x, s.player.z - z)).toBeLessThan(3);
  });
});

it('向かい風ほど遅く、猛烈な風では前へ進めない。冬は北西の風', () => {
  expect(windPace(5, 1)).toBe(1);
  expect(windPace(20, 1)).toBeLessThan(windPace(20, -1));
  expect(windPace(20, -1)).toBeLessThan(1);
  expect(windPace(36, 0)).toBe(0);
  expect(Math.sin(windToward('clear', 'winter'))).toBeGreaterThan(0.5);
  expect(Math.cos(windToward('clear', 'winter'))).toBeGreaterThan(0.5);
});
