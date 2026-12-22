// 山アプリ（17-3）と出発前の確かめ・遭難の重さ（17-2）
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, trailDistAt, inField, type Terrain } from '../src/sim/terrain.ts';
import { newGame, NO_INPUT, rescueBlock, step, type Action, type NewGameOptions } from '../src/sim/game.ts';
import { appMap, counsel, dueOf, FAMILY_WAIT, lagOf, miniMode, READY, rescueWeight } from '../src/sim/app.ts';
import { recommendPacking } from '../src/sim/gear.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: t, season: 'summer', stops: ['中房温泉（燕岳登山口）', '燕岳', '中房温泉（燕岳登山口）'], startHour: 6, weather: 'clear', hazard: 0, quiet: true, prep: { ...READY }, ...o });
  s.autoQuake = false;
  return s;
};
const act = (s: ReturnType<typeof game>, a: Action) => step(s, { ...NO_INPUT, actions: [a] }, 0.05);
const run = (s: ReturnType<typeof game>, sec: number) => { for (let i = 0; i < sec * 10; i++) step(s, NO_INPUT, 0.1); };
/** 時計を、初日の 0 時から h 時間へ進める */
const later = (s: ReturnType<typeof game>, h: number) => { s.day = Math.floor(h / 24); s.clock = h % 24; s.hours = h; };

describe('山アプリ', () => {
  it('道から離れると一度だけ知らせ、戻るとまた知らせられる', () => {
    const s = game();
    const p = s.player, x0 = p.x, z0 = p.z;
    let far: [number, number] | null = null;
    for (let r = 40; r < 200 && !far; r += 10) for (let a = 0; a < 6.3; a += 0.3) { const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r; if (inField(t, x, z) && trailDistAt(t, x, z) > 40) { far = [x, z]; break; } }
    [p.x, p.z] = far!;
    run(s, 5);
    expect(s.app.off).toBe(true);
    expect(s.log.filter((l) => /登山道から \d+ m/.test(l.text))).toHaveLength(1);
    p.x = x0; p.z = z0; run(s, 3);
    expect(s.app.off).toBe(false);
  });
  it('立ち止まっていると予定から遅れ、知らせが出る', () => {
    const s = game();
    later(s, s.hours + 1.2); run(s, 3);
    expect(lagOf(s)!).toBeGreaterThan(1);
    expect(s.log.some((l) => /遅れています/.test(l.text))).toBe(true);
  });
  it('機内モードでは救助を呼べない。電池は減りにくい', () => {
    const a = game(), b = game();
    act(b, 'airplane');
    a.clock = b.clock = 10;
    run(a, 1800); run(b, 1800);
    expect(100 - b.player.phone).toBeLessThan((100 - a.player.phone) * 0.6);
    expect(rescueBlock(b)).toMatch(/機内モード/);
  });
  it('地図を保存していないと、圏外ではアプリの地図が出ない', () => {
    const s = game({ prep: { ...READY, map: false } });
    s.app.airplane = true;
    expect(appMap(s)).toBe(false);
    s.app.map = true;
    expect(appMap(s)).toBe(true);
  });
  it('家族に伝えた予定を過ぎると通報され、計画書があると早く見つかる', () => {
    const go = (file: boolean) => { const s = game({ prep: { file, map: true, family: true } }); later(s, s.app.due! + FAMILY_WAIT + 0.1); run(s, 2); return s; };
    const a = go(true), b = go(false);
    expect(a.app.search!).toBeLessThan(b.app.search!);
    a.app.search = 0; a.player.phone = 0; run(a, 2);
    expect(rescueBlock(a)).toBeNull();
    expect(rescueWeight(a).some(([k, v]) => k === '家族へ' && /通報/.test(v))).toBe(true);
    const c = game({ prep: { ...READY, family: false } }); later(c, 100); run(c, 2);
    expect(c.app.search).toBeNull();
  });
  it('下山の予定：日帰りはその日、長いコースは何日か先', () => {
    expect(dueOf(7, 6)).toBeLessThan(24);
    expect(dueOf(20, 6)).toBeGreaterThan(48);
  });
});
describe('出発前の確かめ', () => {
  it('軽装には、何が危ないかを言う。おすすめの持ち物なら言わない', () => {
    const light = counsel({ p: { water: 0.5, phone: 1 }, season: 'summer', money: 40000 });
    expect(light.some((q) => /レインウェア/.test(q))).toBe(true);
    expect(light.some((q) => /ヘッドランプ/.test(q))).toBe(true);
    expect(counsel({ p: recommendPacking('summer', 'hut', 1).packing, season: 'summer', money: 40000 })).toEqual([]);
  });
});

describe('電池が切れたときの小さい地図', () => {
  it('紙の地図があればコンパス、なければ現在地なし。充電すると戻る', () => {
    const s = game(), p = s.player;
    s.gear.n.phone = 1; s.gear.n.map = 1; p.phone = 50;
    expect(miniMode(s, false)).toBe('map');
    expect(miniMode(s, true)).toBe('compass');
    p.phone = 0; expect(miniMode(s, false)).toBe('compass');
    s.gear.n.map = 0; expect(miniMode(s, false)).toBe('none');
    p.phone = 100; expect(miniMode(s, false)).toBe('map');
  });
  it('電池がちょうど切れると知らせ、自動で歩くのはそのまま使える', () => {
    const s = game(), p = s.player;
    s.gear.n.phone = 1; s.gear.n.map = 1; p.phone = 0.0001;
    const from = [p.x, p.z];
    act(s, 'auto'); run(s, 30);
    expect(s.auto).toBe(true);
    expect(p.phone).toBe(0);
    expect(s.log.some((l) => /小さい地図の現在地が出なくなる（紙の地図/.test(l.text))).toBe(true);
    expect(Math.hypot(p.x - from[0], p.z - from[1])).toBeGreaterThan(10);
  });
});
