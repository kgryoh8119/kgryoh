// 夏の低い山の暑さ（heat.ts）と、スズメバチ（hive.ts）（指示書 13-9）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, step } from '../src/sim/game.ts';
import { thermalStep } from '../src/sim/body.ts';
import { coolDown, heatStage, sunKw, sweatPower, wbgt, wbgtLabel } from '../src/sim/heat.ts';
import { ANGER, angerRate, hiveAt, isDark, placeHives, stepHives } from '../src/sim/hive.ts';

let t: Terrain;
const D = new URL('../public/data/tanzawa/', import.meta.url);
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); });
const game = (o: object = {}) => newGame({ terrain: t, season: 'summer', stops: ['大倉', '塔ノ岳'], startHour: 9, weather: 'clear', quiet: true, ...o });

/** 40 分登る（代謝 520 W）か休む（100 W）と、体温はどこまで変わるか */
const run = (core: number, W: number, air: number, sweat: number | undefined, min = 40) => {
  for (let i = 0; i < min * 60; i++) core = thermalStep({ core, metabolicW: W, feelC: air, clo: 0.7, sweat, dt: 1 });
  return core;
};

describe('暑さ', () => {
  it('暑さ指数：気温・湿度・日射で上がり、日かげと風で下がる。段階は環境省の指針', () => {
    const w = wbgt(32, 60, 0.8, 1);
    expect(w).toBeGreaterThan(28); expect(w).toBeLessThan(33);
    expect(wbgt(32, 60, 0.15, 1)).toBeLessThan(w - 1);
    expect(wbgt(32, 60, 0.8, 6)).toBeLessThan(w);
    expect([24, 26, 29, 31].map(wbgtLabel)).toEqual(['注意', '警戒', '厳重警戒', '危険']);
    expect(sunKw(-3, 'clear', false)).toBe(0);
  });
  it('蒸し暑い中を登り続けると熱がたまり、休む・冷やすと下がる。涼しい所はこれまでどおり', () => {
    const cool = run(37, 520, 20, sweatPower(21, 0)), hot = run(37, 520, 34, sweatPower(32, 2), 90);
    expect(heatStage(cool)).toBe(0);
    expect(heatStage(hot)).toBeGreaterThanOrEqual(2);
    expect(run(39.3, 100, 31, sweatPower(29, 2))).toBeLessThan(38.6);
    expect(run(39.3, 100, 31, sweatPower(29, 2, true), 15)).toBeLessThan(run(39.3, 100, 31, sweatPower(29, 2), 15));
    expect(sweatPower(18, 0)).toBeUndefined();
    expect(sweatPower(30, 4)!).toBeLessThan(sweatPower(30, 0)!);
  });
  it('自動歩行は、暑い日でも休みながら歩いて倒れない。水で冷やせる', () => {
    const s = game({ startHour: 11 });
    s.weather.hot = 5; s.weather.now.temp += 5; s.hazardLevel = 0; s.timeScale = 30; s.hives = [];
    step(s, { ...NO_INPUT, actions: ['auto'] }, 0.1);
    let top = 0, rest = 0;
    for (let i = 0; i < 2600; i++) { step(s, NO_INPUT, 0.1); top = Math.max(top, s.player.core); if (s.heat.rest) rest++; }
    expect(rest).toBeGreaterThan(20);
    expect(top).toBeLessThan(38.7);
    expect(s.player.hp).toBeGreaterThan(80);
    const w = s.gear.n.water = 1;
    coolDown(s);
    expect(s.gear.n.water).toBeCloseTo(w - 0.2);
    expect(s.heat.coolUntil).toBeGreaterThan(s.hours);
  });
});

describe('スズメバチ', () => {
  it('巣があるのは 7〜10 月の高尾・丹沢だけ。設定で出なくできる', () => {
    const s = game(), months = (m: number, bugs = true) => Array.from({ length: 60 }, (_, i) => placeHives({ terrain: t, route: s.route, bugs, season: { ...s.season, month: m } }, i).length).reduce((a, b) => a + b, 0);
    expect(months(8)).toBeGreaterThan(12); expect(months(8)).toBeLessThan(40);
    expect(months(5)).toBe(0); expect(months(12)).toBe(0); expect(months(8, false)).toBe(0);
  });
  it('静かにゆっくりなら怒らせずに通れる。ふつうに歩く・走る・黒っぽい服だと怒る', () => {
    // 道から 4 m の巣の横を通り過ぎるあいだの怒り
    const pass = (v: number, dark = false) => { let a = 0; for (let x = -12; x < 12; x += v * 0.1) a = Math.max(0, a + angerRate(Math.hypot(x, 4), v, dark, 8) * 0.1); return a; };
    let top = 0; for (const v of [0.4, 0.5]) top = Math.max(top, pass(v, true));
    expect(top).toBeLessThan(ANGER);
    expect(pass(0.8)).toBeGreaterThan(ANGER * 0.8);
    expect(pass(0.8, true)).toBeGreaterThan(ANGER);
    expect(isDark(0x24262a)).toBe(true); expect(isDark(0xf2c200)).toBe(false);
  });
  it('怒らせると刺され、離れるとおさまる。自動歩行は静かに通り抜ける', () => {
    const s = game({ startHour: 10 });
    s.hives = hiveAt(t, s.route!, 0.3, 1, 4);
    expect(s.hives.length).toBe(1);
    const h = s.hives[0], p = s.player;
    p.x = h.x + 3; p.z = h.z; p.moving = true; p.speed = 1.6; s.light = 1;
    for (let i = 0; i < 300 && h.stage < 2; i++) stepHives(s, 0.1);
    expect(h.stage).toBe(2);
    for (let i = 0; i < 400; i++) stepHives(s, 0.1);
    expect(h.stings).toBeGreaterThan(0); expect(h.stings).toBeLessThanOrEqual(4);
    expect(p.hp).toBeLessThan(100);
    p.x += 30;
    for (let i = 0; i < 100; i++) stepHives(s, 0.1);
    expect(h.stage).toBe(3);
    // 自動歩行
    const a = game({ startHour: 8 });
    a.hazardLevel = 0; a.timeScale = 30; a.hives = hiveAt(t, a.route!, 0.12, 1, 4);
    const q = a.hives[0];
    step(a, { ...NO_INPUT, actions: ['auto'] }, 0.1);
    let near = 99;
    for (let i = 0; i < 6000 && !(near < 8 && Math.hypot(a.player.x - q.x, a.player.z - q.z) > 30); i++) { step(a, NO_INPUT, 0.1); near = Math.min(near, Math.hypot(a.player.x - q.x, a.player.z - q.z)); }
    expect(near).toBeLessThan(8);
    expect(q.stings).toBe(0);
  });
});
