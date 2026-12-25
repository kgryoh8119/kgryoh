// コース外の歩行：同じ斜面を 1,000 回歩かせて、技術・装備・荷物・雪・濡れで事故の割合が筋の通った順に変わること、
// 崖に入れないこと、はまらないこと、雪崩と崩落の起きる条件
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightAt, trailDistAt, gradAt, S, F, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, type NewGameOptions } from '../src/sim/game.ts';
import { recommendPacking } from '../src/sim/gear.ts';
import { mulberry32 } from '../src/sim/rng.ts';
import { FITNESS, type Fitness } from '../src/sim/body.ts';
import { emptyCareer, settleCareer, applyCareer, type CareerSave, type TripSummary } from '../src/sim/career.ts';
import {
  avalancheAt, avySlope, avyWeather, cellAt, cellNow, cliffAt, collapseAt, collapseRisk, condNow, isOff, lacking, lambda, lowBank, newOff, offFall, offGear,
  reachable, riskOver, snowHardness, stepGround, techOf, type OffCell, type OffCond, type OffGear,
} from '../src/sim/offcourse.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear', stops: ['大切戸', '北穂高小屋'], ...o });
  s.autoQuake = false;
  s.timeScale = 1;
  return s;
};
/** 条件に合うマスを、地図の全体から順に探す（毎回同じ所） */
function findCells(t: Terrain, ok: (c: OffCell, x: number, z: number) => boolean, n = 1, from = 0): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let k = from; k < t.nx * t.nz && out.length < n; k += 37) {
    const ix = k % t.nx, iz = Math.floor(k / t.nx);
    if (ix < 12 || iz < 12 || ix > t.nx - 12 || iz > t.nz - 12 || t.trailDist[k] < 60) continue;
    const x = ix * t.cell, z = iz * t.cell;
    if (ok(cellAt(t, x, z), x, z)) { out.push({ x, z }); k += 9973; }
  }
  return out;
}
const put = (s: GameState, q: { x: number; z: number }) => {
  const p = s.player;
  p.x = q.x; p.z = q.z; p.y = heightAt(s.terrain, q.x, q.z); p.mode = 'walk'; p.slide = null; p.speed = 0;
  s.off.view = null; s.off.ask = null; s.off.ok = 0; s.off.fell = false; s.auto = false;
};

const GEAR: OffGear = { shoes: 'boots', crampons: 'none', axe: false, rope: false, mate: false, helmet: true, poles: false, packL: 40 };
const tech = (v: number) => ({ walk: v, rock: v, snow: v, navi: v, balance: v });
const cond = (o: Partial<OffCond> = {}, g: Partial<OffGear> = {}): OffCond => ({
  tech: tech(40), kg: 9, bodyKg: 68, tired: 0.3, wet: 0, dark: 0, fog: 0, wind: 3, exposure: 0.5, careful: false, hurry: false,
  fracture: 0, ankle: 0, head: 0, mental: 80, shake: 0, slipMul: 1, level: 1, ...o, gear: { ...GEAR, ...g },
});
/** 同じ斜面の 100 m を 1,000 回歩いて、事故を起こした回数 */
function accidents(c: OffCell, o: OffCond, seed = 5): number {
  const r = mulberry32(seed), step1 = riskOver(lambda(c, o), 0.5);
  let n = 0;
  for (let k = 0; k < 1000; k++) for (let m = 0; m < 200; m++) if (r() < step1) { n++; break; }
  return n;
}
const snowCell = (c: OffCell, hard: number): OffCell => ({ ...c, surf: S.SNOW, snow: 1.5, hard, loose: 0.1, float: 0, wetSlip: 0 });

describe('同じ斜面を 1,000 回歩く', () => {
  let rock: OffCell;
  beforeAll(() => {
    const q = findCells(base, (c) => c.surf === S.ROCK && c.deg > 37 && c.deg < 40)[0];
    rock = cellAt(base, q.x, q.z);
  });

  it('岩の斜面：技術・荷物・濡れ・疲れ・暗さ・急ぎ方・靴で、事故の割合が筋の通った順に変わる', () => {
    const n = accidents(rock, cond());
    // ふつうの人の 100 m で、起きないでも必ず起きるでもない（一定はうまくいき、一定は事故になる）
    expect(n).toBeGreaterThan(50);
    expect(n).toBeLessThan(400);
    const byTech = [20, 40, 60, 90].map((v) => accidents(rock, cond({ tech: tech(v) })));
    for (let i = 1; i < byTech.length; i++) expect(byTech[i], String(byTech)).toBeLessThan(byTech[i - 1]);
    const byKg = [5, 14, 20, 28].map((kg) => accidents(rock, cond({ kg })));
    for (let i = 1; i < byKg.length; i++) expect(byKg[i], String(byKg)).toBeGreaterThan(byKg[i - 1]);
    // 同じ荷物でも、軽い人ほど響く
    expect(accidents(rock, cond({ kg: 16, bodyKg: 48 }))).toBeGreaterThan(accidents(rock, cond({ kg: 16, bodyKg: 85 })));
    for (const worse of [cond({ wet: 1 }), cond({ tired: 0.95 }), cond({ dark: 1 }), cond({ hurry: true }), cond({ ankle: 1 }), cond({}, { shoes: 'light' }), cond({}, { packL: 80 })]) {
      expect(accidents(rock, worse)).toBeGreaterThan(n);
    }
    expect(accidents(rock, cond({ careful: true }))).toBeLessThan(n);
    // ストックは、急な岩ではかえって邪魔。緩い所では助けになる
    expect(lambda(rock, cond({}, { poles: true }))).toBeGreaterThan(lambda(rock, cond()));
    const gentle = { ...rock, deg: 18 };
    expect(lambda(gentle, cond({}, { poles: true }))).toBeLessThan(lambda(gentle, cond()));
  });

  it('傾きの帯が上がるほど事故が増える', () => {
    const n = [10, 22, 31, 40, 50].map((deg) => accidents({ ...rock, deg }, cond()));
    for (let i = 1; i < n.length; i++) expect(n[i], String(n)).toBeGreaterThan(n[i - 1]);
  });

  it('雪：緩い雪はアイゼンなしでも歩けるが、凍った 30° 以上は 10 倍以上。軽アイゼンは急な硬い雪に足りない', () => {
    const at = (deg: number, hard: number, g: Partial<OffGear>) => lambda({ ...snowCell(rock, hard), deg }, cond({}, { axe: true, ...g }));
    expect(at(18, 0.2, {}) / at(18, 0.2, { crampons: 'full' })).toBeLessThan(2.5);
    expect(at(31, 1, {}) / at(31, 1, { crampons: 'full' })).toBeGreaterThan(10);
    expect(at(18, 0.9, { crampons: 'light' }) / at(18, 0.9, { crampons: 'full' })).toBeLessThan(3);
    expect(at(34, 0.9, { crampons: 'light' }) / at(34, 0.9, { crampons: 'full' })).toBeGreaterThan(4);
    const n = [{}, { crampons: 'light' as const }, { crampons: 'full' as const }, { crampons: 'full' as const, axe: true }].map((g) => accidents({ ...snowCell(rock, 0.8), deg: 30 }, cond({}, g)));
    for (let i = 1; i < n.length; i++) expect(n[i], String(n)).toBeLessThan(n[i - 1]);
    // 朝は凍って硬く、暖かい午後は緩む
    expect(snowHardness('spring', -4, 0.5, 0, 0.3)).toBeGreaterThan(0.8);
    expect(snowHardness('spring', 6, 1, 0, 0.3)).toBeLessThan(0.3);
  });

  it('ゲームの中で実際に歩かせても、技術の高い人・慎重な人ほど事故が少ない', () => {
    const q = findCells(base, (c, x, z) => c.surf === S.ROCK && c.deg > 47 && c.deg < 53 && [-15, 15].every((d) => !cliffAt(base, x + d, z) && !cliffAt(base, x, z + d)))[0];
    const s = game();
    // quiet はハプニングを 0.15 倍にするので、ふつうの多さに戻す。急で濡れた岩を、ロープなしで横切る（合計 3 km）
    s.hazardLevel = 1;
    const run = (exp: number, careful: boolean) => {
      let n = 0;
      for (let k = 0; k < 1000; k++) {
        put(s, q);
        const p = s.player;
        Object.assign(p, { hp: 100, breath: 0, fatigue: 0, bleeding: 0, fracture: 0, mental: 90, energy: 1500, thirst: 0, core: 37, careful, helmetOn: true, broken: undefined, hurt: undefined, gasp: 0, lost: false });
        s.calm = 0; s.rocks.length = 0; s.off.ok = 2; s.off.rainMm = 25; s.clock = 10; s.hours = 10;
        Object.assign(s.off.exp, { walk: 0, rock: exp, snow: 0, navi: 0, balance: exp });
        // 斜面を横切って 3 m（1,000 回で 3 km。同じ所をくり返す）
        const [gx, gz] = gradAt(s.terrain, p.x, p.z), g = Math.hypot(gx, gz);
        const x0 = p.x, z0 = p.z;
        for (let i = 0; i < 400 && Math.hypot(p.x - x0, p.z - z0) < 3; i++) {
          step(s, { ...NO_INPUT, mx: -gz / g, mz: gx / g }, 0.1);
          s.events.length = 0;
          const m = p.mode as string;
          if (m === 'slide' || m === 'down') { n++; break; }
        }
      }
      return n;
    };
    const novice = run(0, false), expert = run(1e6, false), careful = run(0, true);
    expect(novice, `${novice}/${expert}/${careful}`).toBeGreaterThan(20);
    expect(expert, `${novice}/${expert}/${careful}`).toBeLessThan(novice * 0.8);
    expect(careful, `${novice}/${expert}/${careful}`).toBeLessThan(novice * 0.7);
  }, 300_000);
});

describe('足りるかの判定', () => {
  it('傾きの帯と、要る技術・装備', () => {
    const c = (deg: number, grade: OffCell['grade'], o: Partial<OffCell> = {}): OffCell => ({ deg, grade, rope: deg >= 45, kind: '', surf: S.ROCK, loose: 0.2, float: 0.3, wetSlip: 0.9, snow: 0, hard: 0, ...o });
    expect(lacking(c(10, 'A'), tech(40), GEAR)).toEqual([]);
    expect(lacking(c(22, 'B'), tech(40), GEAR)).toEqual([]);
    expect(lacking(c(22, 'B'), tech(40), { ...GEAR, shoes: 'light' })).toEqual(['足首まである靴']);
    expect(lacking(c(40, 'D'), tech(40), { ...GEAR, helmet: false })).toEqual(['岩稜の技術', 'ヘルメット']);
    expect(lacking(c(40, 'D'), tech(80), GEAR)).toEqual([]);
    expect(lacking(c(50, 'E'), tech(80), GEAR)).toEqual(['ロープ・ハーネス', '仲間']);
    expect(lacking(c(50, 'E'), tech(80), { ...GEAR, rope: true, mate: true })).toEqual([]);
    expect(lacking(c(38, 'D', { surf: S.SNOW, snow: 1, hard: 0.8 }), tech(80), GEAR)).toEqual(['アイゼン', 'ピッケル']);
  });

  it('地図の岩崖・土崖の印と 60° 以上は進めない（平らな所の低い土手の線は除く）', () => {
    const t = base;
    let n = 0;
    for (let i = 5000; i < t.nx * t.nz - 5000; i += 501) {
      const ix = i % t.nx, iz = Math.floor(i / t.nx);
      const c = cellAt(t, ix * t.cell, iz * t.cell);
      if (t.flags[i] & (F.CLIFF | F.EARTH) && !lowBank(t, i)) { n++; expect(c.grade).toBe('X'); expect(c.deg).toBeGreaterThanOrEqual(45); }
      if (c.grade !== 'X') expect(c.deg).toBeLessThan(60);
    }
    expect(n).toBeGreaterThan(50);
  });

  it('古い記録（経験や高山植物の欄がない）でも読め、技術値はふつうになる。経験を積むと上がる', () => {
    const old = JSON.parse(JSON.stringify(emptyCareer())) as CareerSave;
    delete old.exp; delete old.plants;
    const t0 = techOf(applyCareer({ ...FITNESS.normal }, old));
    expect(t0).toEqual(tech(40));
    expect(techOf(FITNESS.normal)).toEqual(tech(40));
    const trip: TripSummary = {
      courseId: 'enzan', outcome: 'full', summits: ['燕岳'], season: 'summer', play: 'real', nights: [], walkHours: 7, ct: 8, endClock: 14, days: 1,
      slips: 0, slides: 0, rockHits: 0, maxKg: 7, zoneT: 0, helmetBad: 0, zones: [], animals: [], repelled: [], disturbed: 0, greeted: 0, photos: 0, sunrise: null, charaId: 'salaryman', hazard: 1, party: 1,
    };
    const same = JSON.parse(JSON.stringify(old)) as CareerSave;
    const a = settleCareer(old, { ...trip, exp: { walk: 10000, rock: 3000 }, plants: 200 });
    const b = settleCareer(same, { ...trip, exp: {}, plants: 0 });
    expect(old.exp!.rock).toBe(3000);
    expect(old.plants).toBe(200);
    expect(a.lines.some((l) => l.includes('高山植物'))).toBe(true);
    expect(b.medals).toContain('flora');
    expect(a.medals).not.toContain('flora');
    const f: Fitness = applyCareer({ ...FITNESS.normal }, old);
    expect(techOf(f).rock).toBeGreaterThan(techOf(f).snow);
  });
});

describe('崖に入れない・はまらない', () => {
  it('道から外れた所をでたらめに歩いても、崖のマスには一度も入らない', () => {
    const near = findCells(base, (c, x, z) => c.grade !== 'X' && (cliffAt(base, x + 30, z) || cliffAt(base, x, z + 30)), 25);
    expect(near.length).toBe(25);
    const s = game(), r = mulberry32(9), p = s.player;
    let blocked = 0, moved = 0;
    for (const q of near) {
      put(s, q);
      s.off.ok = 2;
      for (let k = 0; k < 24; k++) {
        const a = r() * Math.PI * 2;
        for (let i = 0; i < 40; i++) {
          // 事故は別に確かめるので、ここでは起こさない
          s.calm = 14; Object.assign(p, { hp: 100, breath: 0, fatigue: 0, gasp: 0, energy: 1500 });
          const x = p.x, z = p.z;
          step(s, { ...NO_INPUT, mx: Math.sin(a), mz: Math.cos(a) }, 0.1);
          s.events.length = 0;
          moved += Math.hypot(p.x - x, p.z - z);
          if (p.blocked) blocked++;
          if (isOff(s, p.x, p.z, trailDistAt(s.terrain, p.x, p.z))) expect(cliffAt(s.terrain, p.x, p.z), `${p.x},${p.z}`).toBe(false);
        }
      }
    }
    expect(blocked).toBeGreaterThan(20);
    expect(moved).toBeGreaterThan(500);
  }, 120_000);

  /** どれかの向きへ動けるか（知らせが出たら「それでも進む」を選ぶ）。動けた距離 */
  const escape = (s: GameState) => {
    const p = s.player, x0 = p.x, z0 = p.z;
    let best = 0;
    for (let k = 0; k < 16; k++) {
      p.x = x0; p.z = z0; p.y = heightAt(s.terrain, x0, z0);
      const a = (k / 16) * Math.PI * 2;
      for (let i = 0; i < 250; i++) {
        s.calm = 14; Object.assign(p, { hp: 100, breath: 0, fatigue: 0, gasp: 0, energy: 1500 });
        step(s, { ...NO_INPUT, mx: Math.sin(a), mz: Math.cos(a), actions: s.off.ask ? ['offgo'] : [] }, 0.1);
        s.events.length = 0;
      }
      best = Math.max(best, Math.hypot(p.x - x0, p.z - z0));
      if (best > 5) break;
    }
    return best;
  };

  it('滑り落ちて崖の途中や、崖に囲まれた棚に止まっても、動ける', () => {
    const r = reachable(base);
    const inCliff = findCells(base, (c) => c.grade === 'X', 8);
    const ledge = findCells(base, (c, x, z) => c.grade !== 'X' && !r[Math.round(z / 15) * base.nx + Math.round(x / 15)], 8);
    expect(ledge.length).toBe(8);
    for (const q of [...inCliff, ...ledge]) {
      const s = game();
      put(s, q);
      s.off.fell = true;
      expect(escape(s), `${q.x},${q.z}`).toBeGreaterThan(5);
    }
    // 崖に囲まれた棚では、滑り落ちた印がなくても「それでも進む」で出られる
    const s = game();
    put(s, ledge[0]);
    expect(escape(s)).toBeGreaterThan(5);
  }, 120_000);

  it('45° 以上は、足りなければ止まって知らせ、「それでも進む」で進める。ロープ・仲間・技術があれば止まらない', () => {
    // 緩い所から 45° 以上へ、まっすぐ入れる場所
    let from: { x: number; z: number; dx: number; dz: number } | null = null;
    findCells(base, (c, x, z) => {
      if (c.grade !== 'C' && c.grade !== 'B') return false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let ok = true, rope = false;
        for (let d = 0; d <= 30 && ok; d += 1.5) {
          const e = cellAt(base, x + dx * d, z + dz * d);
          if (e.grade === 'X') ok = false;
          if (e.deg > 47) rope = true;
        }
        if (ok && rope) { from = { x, z, dx, dz }; return true; }
      }
      return false;
    });
    expect(from).not.toBeNull();
    const f = from!;
    const go = (s: GameState, sec: number) => {
      let max = 0;
      for (let i = 0; i < sec * 10; i++) {
        s.calm = 14; Object.assign(s.player, { hp: 100, breath: 0, fatigue: 0, gasp: 0, energy: 1500 });
        step(s, { ...NO_INPUT, mx: f.dx, mz: f.dz }, 0.1);
        s.events.length = 0;
        max = Math.max(max, cellNow(s, s.player.x, s.player.z).deg);
      }
      return max;
    };
    const rec = recommendPacking('summer', 'hut', 1);
    const solo = game({ packing: rec.packing });
    put(solo, f);
    solo.off.ok = 1;
    expect(go(solo, 200)).toBeLessThan(45.5);
    expect(solo.off.ask?.level).toBe(2);
    expect(solo.off.ask!.view.lack).toContain('ロープ・ハーネス');
    expect(solo.player.speed).toBe(0);
    step(solo, { ...NO_INPUT, actions: ['offgo'] }, 0.1);
    expect(solo.off.ask).toBeNull();
    expect(go(solo, 200)).toBeGreaterThan(46);

    const team = game({ packing: { ...rec.packing, rope: 1, helmet: 1 }, partySize: 2, chara: { id: 'x', name: 'x', fit: { ...FITNESS.strong, climbLevel: 20, skills: ['rockwalk'] } } });
    put(team, f);
    team.player.helmetOn = true;
    expect(lacking(cellNow(team, f.x + f.dx * 20, f.z + f.dz * 20), techOf(team.player.fit), offGear(team))).toEqual([]);
    expect(go(team, 400)).toBeGreaterThan(46);
    expect(team.off.ok).toBe(0);
  }, 60_000);

  it('登山道の上では、札もむずかしさの確認も出ない', () => {
    const s = game({ stops: ['中房温泉（燕岳登山口）', '燕山荘'] });
    for (let i = 0; i < 600; i++) { step(s, { ...NO_INPUT, actions: s.auto ? [] : ['auto'] }, 0.1); expect(s.off.view).toBeNull(); expect(s.off.ask).toBeNull(); }
    expect(s.stats.dist).toBeGreaterThan(20);
    expect(s.off.plants).toBe(0);
    expect(s.off.exp.walk).toBeGreaterThan(20);
  });

  it('高山植物の上を歩くと知らせ、距離を記録する', () => {
    const q = findCells(base, (c, _x, z) => c.surf === S.HAIMATSU && c.deg < 25 && z > 0 && heightAt(base, _x, z) > 2500)[0];
    const s = game();
    put(s, q);
    for (let i = 0; i < 900; i++) { s.calm = 14; step(s, { ...NO_INPUT, mx: Math.sin(i / 60), mz: Math.cos(i / 60) }, 0.1); }
    expect(s.off.plants).toBeGreaterThan(6);
    expect(s.log.filter((l) => l.text.includes('高山植物')).length).toBe(1);
  });
});

describe('落ちたとき・けが', () => {
  it('ロープで結び合っていれば、たいてい仲間が止める。なければ転落する', () => {
    const q = findCells(base, (c) => c.deg > 47 && c.deg < 55 && c.grade === 'E')[0];
    const count = (rope: boolean) => {
      const s = game({ packing: { rope: rope ? 1 : 0 }, partySize: rope ? 2 : 1 });
      let slides = 0;
      for (let k = 0; k < 200; k++) { put(s, q); s.player.hp = 100; offFall(s, 'テスト'); if ((s.player.mode as string) === 'slide') slides++; }
      return slides;
    };
    expect(count(false)).toBe(200);
    expect(count(true)).toBeLessThan(60);
  });

  it('緩い所では転倒（ねんざ・すり傷）で、滑落にはならない。ねんざすると滑りやすく、寝ると治っていく', () => {
    const q = findCells(base, (c) => c.surf === S.SCREE && c.deg > 15 && c.deg < 25)[0];
    const s = game();
    let sprain = 0;
    for (let k = 0; k < 300; k++) {
      put(s, q); s.player.hp = 100; s.player.hurt = undefined;
      offFall(s, 'テスト');
      expect(s.player.mode).toBe('down');
      if (s.player.hurt) sprain++;
    }
    expect(sprain).toBeGreaterThan(20);
    expect(sprain).toBeLessThan(150);
    put(s, q);
    const c = cellNow(s, q.x, q.z);
    s.player.hurt = undefined;
    const a = lambda(c, condNow(s, 9, 0));
    s.player.hurt = { ankle: 0.8, head: 0 };
    expect(lambda(c, condNow(s, 9, 0))).toBeGreaterThan(a * 1.4);
    step(s, { ...NO_INPUT, actions: ['stay:bivy'] }, 0.1);
    expect((s.player.hurt as { ankle: number }).ankle).toBeLessThan(0.6);
  });
});

describe('雪崩と崩落', () => {
  it('雪崩は 30〜45° で起きやすく、35° 前後がいちばん。緩い所と 55° 以上では起きない', () => {
    expect(avySlope(20)).toBe(0);
    expect(avySlope(57)).toBe(0);
    expect(avySlope(37)).toBeGreaterThan(0.95);
    expect(avySlope(31)).toBeGreaterThan(0.2);
    expect(avySlope(31)).toBeLessThan(avySlope(36));
  });

  it('表層は新雪 30 cm ほど以上で氷点下、全層は暖気・雨が続いたとき', () => {
    expect(avyWeather({ newSnow: 5, thaw: 0 }, -8).surface).toBe(0);
    expect(avyWeather({ newSnow: 32, thaw: 0 }, -8).surface).toBeGreaterThan(0.6);
    expect(avyWeather({ newSnow: 32, thaw: 0 }, 4).surface).toBe(0);
    expect(avyWeather({ newSnow: 0, thaw: 5 }, 3).full).toBe(0);
    expect(avyWeather({ newSnow: 0, thaw: 60 }, 3).full).toBeGreaterThan(0.8);
  });

  it('吹雪が続くと新雪が積もって雪崩注意が出る。晴れた夏には出ない', () => {
    const w = game({ season: 'winter', weather: 'blizzard' });
    for (let h = 0; h < 10; h++) stepGround(w, 3600);
    expect(w.off.newSnow).toBeGreaterThan(30);
    step(w, NO_INPUT, 0.1);
    expect(w.off.avy).toBeGreaterThanOrEqual(2);
    expect(w.log.some((l) => l.text.includes('雪崩注意'))).toBe(true);
    const su = game();
    for (let h = 0; h < 30; h++) stepGround(su, 3600);
    step(su, NO_INPUT, 0.1);
    expect(su.off.avy).toBe(0);
  });

  it('雪の斜面を横切ると巻き込まれることがあり、夏の同じ斜面では 0', () => {
    const w = game({ season: 'winter', weather: 'blizzard' });
    w.off.newSnow = 60;
    const q = findCells(w.terrain, (c) => c.surf === S.SNOW && c.snow > 1.2 && c.deg > 35 && c.deg < 40)[0];
    const a = avalancheAt(w, q.x, q.z, cellNow(w, q.x, q.z));
    expect(a.kind).toBe('surface');
    expect(a.p).toBeGreaterThan(0.35);
    const su = game();
    expect(avalancheAt(su, q.x, q.z, cellNow(su, q.x, q.z)).p).toBe(0);
  });

  it('崩落は、大雨のあとの崩れやすい急斜面だけ。登山道は崩さず、自分のいる所もふさがない', () => {
    const scree: OffCell = { deg: 36, grade: 'D', rope: false, kind: '', surf: S.SCREE, loose: 0.9, float: 0.9, wetSlip: 0.3, snow: 0, hard: 0 };
    expect(collapseRisk(scree, 0, 0)).toBe(0);
    expect(collapseRisk(scree, 100, 0)).toBeGreaterThan(0.6);
    expect(collapseRisk({ ...scree, deg: 20 }, 200, 0)).toBe(0);
    expect(collapseRisk({ ...scree, loose: 0.2 }, 200, 0)).toBe(0);
    const st = newOff(1, 'summer');
    expect(st.rainMm).toBe(0);
    const s = game({ weather: 'storm' });
    for (let h = 0; h < 6; h++) stepGround(s, 3600);
    expect(s.off.rainMm).toBeGreaterThan(80);
    put(s, findCells(base, (c) => c.surf === S.SCREE && c.deg > 30 && c.deg < 40)[0]);
    expect(collapseAt(s)).toBe(true);
    const k = s.collapses[0], p = s.player;
    expect(Math.hypot(k.x - p.x, k.z - p.z)).toBeGreaterThan(k.r + 2);
    expect(trailDistAt(s.terrain, k.x, k.z)).toBeGreaterThan(k.r + 5);
  });
});
