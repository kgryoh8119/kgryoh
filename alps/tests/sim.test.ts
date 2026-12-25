// シミュレーション（描画なし）の確認。地形は public/data の国土地理院データから作る
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, groundAt, heightAt, placeByName, insideHut, sheltersNear, signalAt, trailDistAt, spireWallAt, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, carriedKg, NO_INPUT, type Input, type NewGameOptions } from '../src/sim/game.ts';
import { tobler, walkSpeed, pandolf, thermalStep, FITNESS } from '../src/sim/body.ts';
import { slipRate, qteWindow, startSlide, slideStep, pressArrest, type SlipFactors } from '../src/sim/hazards.ts';
import { rockDamage, startQuake, spawnRock, pickSources } from '../src/sim/rockfall.ts';
import { packCheck, packLimitFor, recommendPacking } from '../src/sim/gear.ts';
import { planRoute } from '../src/sim/route.ts';
import { COURSES, courseStops } from '../src/sim/mountains.ts';
import { emptyCareer, settleCareer, levelOf, courseLock, toggleSkill, skillSlots, type TripSummary } from '../src/sim/career.ts';
import { zoneAt } from '../src/sim/zones.ts';
import { emptyLocker, selFor, fitPack, selKgAdj, cosmeticOf, unlockReason } from '../src/sim/wardrobe.ts';
import { spawnAnimal, threatNear } from '../src/sim/party.ts';
import { clinicOpen, hutInfo, hutStaffed, HUTS } from '../src/sim/huts.ts';
import { S } from '../src/sim/terrain.ts';
import { treesNear } from '../src/sim/trees.ts';
import {
  CHARAS, charaById, emptySave, charaSave, unlocked, effectiveFitness, rewardFor, applyReward, buyUpgrade, buyShop, rescueBill, RESCUE_COST, SEARCH_COST,
} from '../src/sim/chara.ts';
import type { GameState } from '../src/sim/state.ts';
import { heliPose, heliEnd, FLY_IN, WORK, LINE } from '../src/sim/heli.ts';
import { topDist } from '../src/sim/yari.ts';
import { checkSpots } from '../src/ui/check.ts';
import { SEASON_ORDER, SEASONS } from '../src/sim/season.ts';
import { PRACTICE } from '../src/sim/practice.ts';
import { setHour } from '../src/sim/game.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

const game = (o: Partial<NewGameOptions> = {}) => {
  const s = newGame({ terrain: cloneTerrain(base), quiet: true, weather: 'clear', ...o });
  s.autoQuake = false;
  return s;
};
const idle: Input = NO_INPUT;
const run = (s: GameState, sec: number, inp: Input = idle) => {
  for (let i = 0; i < sec / 0.05; i++) step(s, inp, 0.05);
};
const place = (t: Terrain, name: string) => {
  const p = placeByName(t, name);
  if (!p) throw new Error(`地点がない: ${name}`);
  return p;
};
const KIRETTO = ['大切戸', '北穂高小屋'];

describe('地形（国土地理院の標高・地図データ）', () => {
  it('山・登山口の標高が実際に近い', () => {
    expect(place(base, '槍ヶ岳').y).toBeGreaterThan(3120);
    expect(place(base, '燕岳').y).toBeGreaterThan(2700);
    expect(place(base, '燕岳').y).toBeLessThan(2800);
    expect(place(base, '中房温泉（燕岳登山口）').y).toBeLessThan(1600);
    expect(place(base, '大切戸').y).toBeLessThan(2800);
    expect(place(base, '北穂高小屋').y).toBeGreaterThan(3000);
  });

  it('どのコースも地点がそろっていて、登山道でつながり、下山口で終わる', () => {
    for (const c of COURSES) {
      const st = courseStops(base, c);
      expect(st.length, c.name).toBe(c.stops.length);
      const r = planRoute(base, st);
      expect(r, c.name).not.toBeNull();
      expect(r!.pts.length).toBeGreaterThan(10);
      expect(st[0].kind, c.name).toBe('trailhead');
      expect(st[st.length - 1].kind, c.name).toBe('trailhead');
      // 目指す山頂は、ルートの上で立てる
      for (const n of c.summits) {
        const top = place(base, n).top!;
        expect(top, n).toBeTruthy();
        expect(Math.min(...r!.pts.map((q) => Math.hypot(q.x - top.x, q.z - top.z))), `${c.name} ${n}`).toBeLessThan(10);
      }
    }
  });

  it('どのコースのルートも、山小屋の建物や大岩の中・地図の外を通らない', () => {
    for (const c of COURSES) {
      const r = planRoute(base, courseStops(base, c))!;
      const hit = r.pts.find((q) => base.huts.some((h) => insideHut(h, q.x, q.z, 0.3)));
      const h = hit && base.huts.find((b) => insideHut(b, hit.x, hit.z, 0.3));
      expect(h?.name, c.name).toBeUndefined();
      // 道の脇の大岩（岩陰）も道をふさがない
      const rock = r.pts.find((q) => sheltersNear(base, q.x, q.z, 3).some((b) => Math.hypot(b.x - q.x, b.z - q.z) < b.r + 0.4));
      expect(rock, c.name).toBeUndefined();
      // ルートは地形データの範囲の中
      expect(r.pts.every((q) => q.x > 0 && q.z > 0 && q.x < base.width && q.z < base.depth), c.name).toBe(true);
    }
  });

  it('ヘルメットの区間：大キレットと槍の穂先は必携、ザイテングラートは推奨', () => {
    const at = (a: string, b: string, f = 0.5) => {
      const r = planRoute(base, [place(base, a), place(base, b)])!;
      const q = r.pts[Math.floor(r.pts.length * f)];
      return zoneAt(base, q.x, q.z);
    };
    expect(at('南岳小屋', '北穂高小屋')?.name).toBe('大キレット');
    expect(at('南岳小屋', '北穂高小屋')?.level).toBe(2);
    expect(at('槍ヶ岳山荘', '槍ヶ岳', 0.6)?.level).toBe(2);
    expect(at('涸沢ヒュッテ', '穂高岳山荘')?.level).toBe(1);
    expect(at('上高地バスターミナル', '明神')).toBeNull();
  });

  it('ルートの上は道として扱われ、大キレットには鎖場がある', () => {
    const r = planRoute(base, courseStops(base, COURSES.find((c) => c.id === 'enzan')!))!;
    let on = 0;
    for (const q of r.pts) if (groundAt(base, q.x, q.z).onTrail) on++;
    expect(on / r.pts.length).toBeGreaterThan(0.9);
    const k = planRoute(base, courseStops(base, COURSES.find((c) => c.id === 'kiretto')!))!;
    expect(k.pts.some((q) => groundAt(base, q.x, q.z).surf === S.CHAIN || groundAt(base, q.x, q.z).chain)).toBe(true);
  });
});

describe('体の計算', () => {
  it('歩く速さは少し下りがいちばん速く、急な登りは遅い', () => {
    expect(tobler(-0.05)).toBeGreaterThan(tobler(0));
    expect(tobler(0)).toBeGreaterThan(tobler(0.3));
    expect(walkSpeed(0.4)).toBeLessThan(walkSpeed(0));
  });

  it('荷物が重いほど・登りほどエネルギーを使う（Pandolf の式）', () => {
    expect(pandolf(65, 20, 1, 10, 1.2)).toBeGreaterThan(pandolf(65, 5, 1, 10, 1.2));
    expect(pandolf(65, 10, 1, 20, 1.2)).toBeGreaterThan(pandolf(65, 10, 1, 0, 1.2));
  });

  it('寒い風の中、薄着だと体温が下がり、軽い体ほど早く冷える', () => {
    const cool = (clo: number, kg: number) => {
      let c = 37;
      for (let i = 0; i < 1800; i++) c = thermalStep({ core: c, kg, metabolicW: 1.6 * kg, feelC: -10, clo, dt: 1 });
      return c;
    };
    expect(cool(0.5, 65)).toBeLessThan(cool(2.5, 65));
    expect(cool(0.5, 35)).toBeLessThan(cool(0.5, 90));
  });
  it('体温が上がっても、涼しい所で休めば平熱へ戻る。小屋で厚着のまま眠っても、熱がたまり続けない', () => {
    const run = (core: number, metabolicW: number, feelC: number, clo: number, h: number) => { let c = core; for (let i = 0; i < h * 3600; i += 5) c = thermalStep({ core: c, kg: 65, metabolicW, feelC, clo, dt: 5 }); return c; };
    expect(run(38.6, 119, 16, 2.4, 2)).toBeLessThan(37.5);
    expect(run(37, 90, 16, 2.6, 10)).toBeLessThan(37.4);
    // きつい登りでも、涼しければ 38℃ 前後で止まる
    const up = run(37, 550, 12, 0.8, 4);
    expect(up).toBeGreaterThan(37.3); expect(up).toBeLessThan(38.3);
  });
});

describe('ザック', () => {
  it('おすすめの持ち物は出発でき、背負える上限を超えると出発できない', () => {
    const rec = recommendPacking('summer', 'hut', 1);
    expect(packCheck(rec.packing, rec.pack).ok).toBe(true);
    const heavy = { ...rec.packing, water: 20 };
    expect(packCheck(heavy, 60).ok).toBe(false);
    // 子どもは上限が低い
    expect(packCheck(rec.packing, rec.pack, packLimitFor(6)).level).not.toBe('ok');
  });
});

describe('主人公', () => {
  it('はじめから選べるのは 8 人で、下山するたびに増える', () => {
    const sv = emptySave();
    expect(CHARAS.filter((c) => unlocked(sv, c)).length).toBe(8);
    const c = charaById('salaryman');
    const r = rewardFor({ level: '初級', season: 'summer', nights: 0, summits: 1, rescued: false, hazard: 1 });
    const res = applyReward(sv, c, 'enzan', r, true, 30000);
    expect(sv.clears).toBe(1);
    expect(res.unlockedNow.map((u) => u.id)).toContain('injured');
    expect(res.unlockedNow.map((u) => u.id)).toContain('kid');
    expect(CHARAS.filter((x) => unlocked(sv, x)).length).toBe(10);
  });

  it('下山を重ねると変わったキャラも使えるようになり、10 回でクマまで全員そろう', () => {
    const sv = emptySave();
    const order: string[] = [];
    for (let i = 0; i < 10; i++) {
      sv.clears = i + 1;
      for (const c of CHARAS) if ((c.unlockClears ?? 0) === sv.clears) order.push(c.id);
    }
    expect(order).toEqual(expect.arrayContaining(['kid', 'youtuber', 'ultra', 'giant', 'naked', 'porter', 'gorilla', 'bear']));
    expect(order.indexOf('bear')).toBe(order.length - 1);
    expect(CHARAS.every((c) => unlocked(sv, c))).toBe(true);
  });

  it('ごほうびは難しいコース・冬・泊まりで増え、救助されると減る', () => {
    const r = (o: Partial<Parameters<typeof rewardFor>[0]>) => rewardFor({ level: '初級', season: 'summer', nights: 0, summits: 0, rescued: false, hazard: 1, ...o });
    const b = r({});
    expect(r({ level: '上級' }).money).toBeGreaterThan(b.money);
    expect(r({ season: 'winter' }).money).toBeGreaterThan(b.money);
    expect(r({ nights: 2 }).money).toBeGreaterThan(b.money);
    expect(r({ rescued: true }).money).toBeLessThan(b.money);
  });

  it('能力ポイントで力が上がり、お金で道具が買える', () => {
    const sv = emptySave();
    const c = charaById('salaryman');
    const cs = charaSave(sv, c);
    const f0 = effectiveFitness(c, cs);
    cs.points = 2;
    expect(buyUpgrade(sv, c, 'heart')).toBe(true);
    expect(buyUpgrade(sv, c, 'back')).toBe(true);
    expect(buyUpgrade(sv, c, 'legs')).toBe(false); // ポイント切れ
    const f1 = effectiveFitness(c, cs);
    expect(f1.maxW).toBeGreaterThan(f0.maxW);
    expect(f1.maxPackKg!).toBeGreaterThan(f0.maxPackKg!);
    const m = cs.money;
    expect(buyShop(sv, c, 'insurance')).toBe(true);
    expect(cs.money).toBeLessThan(m);
  });

  it('同じ道でも、ランナーはおばあちゃんより速く登る', () => {
    const climb = (id: string) => {
      const c = charaById(id);
      const s = game({ stops: ['中房温泉（燕岳登山口）', '燕山荘'], startHour: 6, chara: { id, name: c.name, fit: effectiveFitness(c, null) }, money: c.money });
      s.auto = true;
      run(s, 900); // 実時間 15 分（ゲーム内はもっと長い）
      return { up: s.stats.up, dist: s.stats.dist };
    };
    const a = climb('runner'), b = climb('granny');
    expect(a.dist).toBeGreaterThan(b.dist);
  });

  it('赤ちゃんを背負うと重さが増え、力持ちは荷物を軽く感じる', () => {
    const mk = (id: string) => {
      const c = charaById(id);
      return game({ stops: ['燕山荘'], chara: { id, name: c.name, fit: effectiveFitness(c, null) } });
    };
    const papa = mk('papa'), man = mk('salaryman'), lifter = mk('lifter');
    expect(carriedKg(papa)).toBeGreaterThan(carriedKg(man) + 8);
    expect(papa.player.baby).toBeDefined();
    expect(lifter.player.fit.loadMul!).toBeLessThan(1);
    expect(FITNESS.normal).toBeDefined();
  });
});

describe('滑落', () => {
  const f: SlipFactors = {
    surf: S.ROCK, slope: 0.8, tired: 0.2, packKg: 8, wind: 3, exposure: 0.5, wet: false,
    moving: true, hurry: false, careful: false, shake: 0, fracture: 0, mental: 80, dark: 0,
    icyNoCrampons: false, poles: false, level: 1,
  };
  it('急な所・ばてた・重い・揺れている・暗いほど足を滑らせやすく、慎重に歩くと減る', () => {
    const r = slipRate(f);
    expect(slipRate({ ...f, slope: 1.2 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, tired: 0.95 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, packKg: 20 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, shake: 1 })).toBeGreaterThan(r * 3);
    expect(slipRate({ ...f, dark: 1 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, careful: true })).toBeLessThan(r);
    expect(slipRate({ ...f, surf: S.TRAIL })).toBeLessThan(r);
  });

  it('ピッケルがあると、滑落停止のタイミングの幅が広い', () => {
    const rec = recommendPacking('summer', 'hut', 1);
    const withAxe = game({ stops: KIRETTO, packing: { ...rec.packing, axe: 1 }, pack: rec.pack });
    const noAxe = game({ stops: KIRETTO, packing: { ...rec.packing, axe: 0 }, pack: rec.pack });
    startSlide(withAxe, 'test');
    startSlide(noAxe, 'test');
    expect(withAxe.player.slide!.qte.tool).toBe('axe');
    expect(qteWindow(withAxe)).toBeGreaterThan(qteWindow(noAxe));
  });

  /** 急な斜面で滑り出し、止めるか止めないか */
  const slideOn = (arrest: boolean) => {
    const rec = recommendPacking('summer', 'hut', 1);
    const s = game({ stops: KIRETTO, packing: { ...rec.packing, axe: 1 }, pack: rec.pack });
    const k = place(s.terrain, '大切戸');
    let best = { x: k.x, z: k.z, g: 0 };
    for (let dx = -80; dx <= 80; dx += 4) for (let dz = -80; dz <= 80; dz += 4) {
      const x = k.x + dx, z = k.z + dz;
      const g = ((heightAt(s.terrain, x + 1, z) - heightAt(s.terrain, x - 1, z)) / 2) ** 2 + ((heightAt(s.terrain, x, z + 1) - heightAt(s.terrain, x, z - 1)) / 2) ** 2;
      if (g > best.g && g < 1.4) best = { x, z, g };
    }
    Object.assign(s.player, { x: best.x, z: best.z, y: heightAt(s.terrain, best.x, best.z) });
    startSlide(s, 'test');
    let t = 0;
    while (s.player.mode === 'slide' && t < 20) {
      const q = s.player.slide!.qte;
      if (arrest && Math.abs(q.needle - q.center) < q.width * 0.3) pressArrest(s);
      if (slideStep(s, 0.02)) break;
      t += 0.02;
    }
    return { s, dist: s.player.slide?.dist ?? 0 };
  };

  it('うまく止めれば、止めないより短い距離で止まる', () => {
    const a = slideOn(true), b = slideOn(false);
    expect(a.dist).toBeLessThan(b.dist);
  });

  it('テスト用の滑落（F）で滑り落ち、止めなければけがをする', () => {
    const s = game({ stops: KIRETTO });
    run(s, 0.2, { ...idle, actions: ['slip'] });
    expect(s.player.mode).toBe('slide');
    run(s, 15);
    expect(s.stats.slides).toBe(1);
    expect(s.player.hp).toBeLessThan(100);
  });

  it('チュートリアルの練習の滑落は、けがをせず、記録に残らず、元の場所に戻る', () => {
    for (const stopIt of [true, false]) {
      const s = game({ stops: ['西穂高口駅（新穂高ロープウェイ）', '西穂山荘', '西穂丸山', '西穂山荘', '西穂高口駅（新穂高ロープウェイ）'] });
      const p = s.player, x0 = p.x, z0 = p.z, hp0 = p.hp;
      let ev: { ok: boolean } | null = null;
      step(s, { ...idle, actions: ['drill'] }, 0.05);
      expect(p.mode).toBe('slide');
      for (let i = 0; i < 400 && p.mode === 'slide'; i++) {
        const q = p.slide!.qte;
        const press = stopIt && Math.abs(q.needle - q.center) < q.width / 4;
        step(s, { ...idle, actions: press ? ['arrest'] : [] }, 0.05);
        for (const e of s.events) if (e.type === 'drill') ev = e;
        s.events.length = 0;
      }
      expect(p.mode).toBe('walk');
      expect(ev?.ok).toBe(stopIt);
      expect(Math.hypot(p.x - x0, p.z - z0)).toBeLessThan(0.01);
      expect(p.hp).toBeGreaterThanOrEqual(hp0 - 0.5);
      expect(p.fracture).toBe(0);
      expect(p.bleeding).toBe(0);
      expect(s.stats.slides + s.stats.slips).toBe(0);
    }
  });
});

describe('遭難と救助', () => {
  const MARU = ['西穂高口駅（新穂高ロープウェイ）', '西穂山荘', '西穂丸山', '西穂山荘', '西穂高口駅（新穂高ロープウェイ）'];
  /** 西穂山荘から見て (dx, dz) の所へ立たせる（道から 150 m ほど外れた、電波のない谷と、電波の入る斜面） */
  const putAt = (s: GameState, dx: number, dz: number) => {
    const h = place(s.terrain, '西穂山荘'), p = s.player;
    p.x = h.x + dx; p.z = h.z + dz; p.y = heightAt(s.terrain, p.x, p.z);
    s.auto = false;
  };
  const NO_SIGNAL: [number, number] = [-540, 560], SIGNAL: [number, number] = [-1000, -500];
  const ended = (s: GameState, mode: string) => s.events.some((e) => e.type === 'end' && e.mode === mode);

  it('（前提）選んだ 2 か所は、どちらも道から大きく外れ、片方は圏外・片方は電波が入る', () => {
    const s = game({ stops: MARU });
    const h = place(s.terrain, '西穂山荘');
    for (const [dx, dz] of [NO_SIGNAL, SIGNAL]) expect(trailDistAt(s.terrain, h.x + dx, h.z + dz)).toBeGreaterThan(60);
    expect(signalAt(s.terrain, h.x + NO_SIGNAL[0], h.z + NO_SIGNAL[1])).toBeLessThan(0.4);
    expect(signalAt(s.terrain, h.x + SIGNAL[0], h.z + SIGNAL[1])).toBeGreaterThan(0.5);
  });

  it('登山道から大きく外れると遭難になり、道に戻ると解ける', () => {
    const s = game({ stops: MARU });
    putAt(s, ...NO_SIGNAL);
    run(s, 1);
    expect(s.player.lost).toBe(true);
    const h = place(s.terrain, '西穂山荘');
    s.player.x = h.x; s.player.z = h.z; s.player.y = heightAt(s.terrain, h.x, h.z);
    run(s, 1);
    expect(s.player.lost).toBe(false);
  });

  it('応急処置で出血が止まり、骨折が固定される（救急用品を 1 回分使う）', () => {
    const s = game({ stops: MARU });
    const p = s.player;
    p.bleeding = 0.045; p.fracture = 1; p.hp = 70;
    const left = s.gear.firstAidLeft;
    step(s, { ...idle, actions: ['aid'] }, 0.05);
    expect(p.mode).toBe('treat');
    run(s, 125);
    expect(p.bleeding).toBe(0);
    expect(p.fracture).toBe(2);
    expect(s.gear.firstAidLeft).toBe(left - 1);
  });

  it('圏外・スマホなし・電池切れでは救助を呼べず、電波の入る所なら呼べる（1〜2 時間）', () => {
    const s = game({ stops: MARU });
    putAt(s, ...NO_SIGNAL);
    step(s, { ...idle, actions: ['rescue'] }, 0.05);
    expect(s.rescue).toBeNull();
    expect(s.log.some((l) => l.text.includes('圏外'))).toBe(true);
    putAt(s, ...SIGNAL);
    s.player.phone = 2;
    step(s, { ...idle, actions: ['rescue'] }, 0.05);
    expect(s.rescue).toBeNull();
    s.player.phone = 80;
    step(s, { ...idle, actions: ['rescue'] }, 0.05);
    expect(s.rescue).not.toBeNull();
    expect(s.rescue!.eta).toBeGreaterThanOrEqual(3600);
    expect(s.rescue!.eta).toBeLessThanOrEqual(6000);

    const rec = recommendPacking('summer', 'day', 0);
    const noPhone = game({ stops: MARU, packing: { ...rec.packing, phone: 0 }, pack: rec.pack });
    putAt(noPhone, ...SIGNAL);
    step(noPhone, { ...idle, actions: ['rescue'] }, 0.05);
    expect(noPhone.rescue).toBeNull();
  });

  it('暗いあいだと悪天候はヘリが飛べず、明るく晴れていれば来て生還（ビバークして待っても同じ）', () => {
    const wait = (o: Partial<NewGameOptions>) => {
      const s = game({ stops: MARU, ...o });
      putAt(s, ...SIGNAL);
      step(s, { ...idle, actions: ['rescue'] }, 0.05);
      step(s, { ...idle, actions: ['tell:gps'] }, 0.05);
      step(s, { ...idle, actions: ['bivouac'] }, 0.05);
      expect(s.player.mode).toBe('bivouac');
      s.rescue!.eta = 60;
      run(s, 150);
      return s;
    };
    const night = wait({ startHour: 22 });
    expect(night.rescue!.eta).toBeCloseTo(60, 0);
    expect(ended(night, 'rescued')).toBe(false);
    const storm = wait({ startHour: 10, weather: 'storm' });
    expect(storm.rescue!.eta).toBeCloseTo(60, 0);
    expect(ended(storm, 'rescued')).toBe(false);
    const day = wait({ startHour: 10, weather: 'clear' });
    expect(day.player.mode).toBe('rescued');
    expect(ended(day, 'rescued')).toBe(true);
  });

  it('救助の練習（チュートリアル）は、呼べるかどうかだけ確かめて、ヘリは来ない（山行も終わらない）', () => {
    const s = game({ stops: MARU });
    const drill = () => {
      s.events.length = 0;
      step(s, { ...idle, actions: ['rescueDrill'] }, 0.05);
      return s.events.find((e) => e.type === 'rescueDrill') as { ok: boolean; why: string };
    };
    putAt(s, ...SIGNAL);
    expect(drill().ok).toBe(true);
    putAt(s, ...NO_SIGNAL);
    const ng = drill();
    expect(ng.ok).toBe(false);
    expect(ng.why).toContain('圏外');
    expect(s.rescue).toBeNull();
    expect(s.player.mode).not.toBe('rescued');
  });

  it('救助の費用：山岳保険があれば 1 回分を使ってゼロ、なければ所持金から（地上の捜索が出ると増える）', () => {
    const cs = charaSave(emptySave(), CHARAS[0]);
    cs.owned = ['insurance', 'insurance'];
    expect(rescueBill(cs, 50000)).toMatchObject({ left: 50000 });
    expect(cs.owned.filter((x) => x === 'insurance').length).toBe(1);
    cs.owned = [];
    expect(rescueBill(cs, 250000).left).toBe(250000 - RESCUE_COST);
    expect(rescueBill(cs, 250000, true).left).toBe(250000 - RESCUE_COST - SEARCH_COST);
    expect(rescueBill(cs, 20000).left).toBe(0);
  });

  it('救助されると、ごほうびは 3 割になり、能力ポイントが 1 減る', () => {
    const base = { level: '初級', season: 'summer', nights: 0, summits: 1, hazard: 1 };
    const ok = rewardFor({ ...base, rescued: false }), res = rewardFor({ ...base, rescued: true });
    expect(res.money).toBe(Math.round(ok.money * 0.3));
    expect(res.points).toBe(Math.max(0, ok.points - 1));
  });
});

describe('地震と落石', () => {
  it('ヘルメットは頭に当たった石のダメージを大きく減らす', () => {
    const bare = rockDamage(20, 15, true, false), helm = rockDamage(20, 15, true, true);
    expect(helm).toBeLessThan(bare * 0.4);
    expect(rockDamage(20, 15, false, false)).toBeLessThan(bare);
  });

  it('落石が頭に当たると体力が減り、ヘルメットがあると減り方が小さい', () => {
    const hit = (helmet: boolean) => {
      const rec = recommendPacking('summer', 'hut', 1);
      const s = game({ stops: KIRETTO, packing: { ...rec.packing, helmet: 1 }, pack: rec.pack });
      const p = s.player;
      // 持っているだけでは守れない。かぶっているときだけ
      if (helmet) step(s, { ...idle, actions: ['helmet'] }, 0.05);
      expect(p.helmetOn).toBe(helmet);
      const r = spawnRock(s, p.x, p.z, 0.2)!;
      Object.assign(r, { x: p.x, z: p.z, y: p.y + 2.6, vx: 0, vy: -9, vz: 0 });
      run(s, 0.5);
      return { loss: 100 - p.hp, hits: s.stats.rockHits };
    };
    const bare = hit(false), helm = hit(true);
    expect(bare.hits).toBe(1);
    expect(helm.hits).toBe(1);
    expect(helm.loss).toBeLessThan(bare.loss * 0.5);
  });

  it('落石の出どころは人より上の斜面で、転がった石は下へ落ちる', () => {
    const s = game({ stops: KIRETTO });
    const p = s.player;
    const src = pickSources(s, 6);
    expect(src.length).toBeGreaterThan(1);
    for (const q of src) {
      expect(heightAt(s.terrain, q.x, q.z)).toBeGreaterThan(p.y + 4);
      spawnRock(s, q.x, q.z, 0.3, 3);
    }
    const y0 = s.rocks.map((r) => r.y);
    run(s, 6);
    s.rocks.forEach((r, i) => expect(r.y).toBeLessThan(y0[i]));
  });

  it('大きな地震で石が落ちる', () => {
    const s = game({ stops: KIRETTO });
    startQuake(s, 6.2);
    run(s, 40);
    expect(s.quake).toBeNull();
    expect(s.rocks.length + s.collapses.length).toBeGreaterThan(0);
  });
});

describe('槍の穂先', () => {
  const ladders = (t: Terrain, id: 'up' | 'down') => {
    const R = t.yari!.routes.find((r) => r.id === id)!;
    const out: { a: (typeof R.pts)[number]; b: (typeof R.pts)[number]; deg: number }[] = [];
    for (let i = 1; i < R.pts.length; i++) {
      const a = R.pts[i - 1], b = R.pts[i];
      if (b.f !== 'ladder') continue;
      out.push({ a, b, deg: (Math.atan2(Math.abs(b.y - a.y), Math.hypot(b.x - a.x, b.z - a.z)) * 180) / Math.PI });
    }
    return out;
  };
  // 1 区間に 1 本ずつ。頂上直下は 2 段（その間に狭い足場）
  // 山頂で撮った動画（人の背丈と比べる）と国土地理院の 5 m 標高から：長さ 13 m・幅 4.4 m ほど、およそ 55 m²
  it('頂上は 3180 m で、南北に細長い岩場（長さ 13 m・幅 4.4 m ほど）', () => {
    const Y = base.yari!;
    expect(Math.abs(heightAt(base, Y.x, Y.z) - 3180)).toBeLessThan(1);
    let n = 0;
    let uMin = Infinity, uMax = -Infinity, rMin = Infinity, rMax = -Infinity;
    for (let i = -120; i <= 120; i++) for (let j = -120; j <= 120; j++) {
      const x = Y.x + i * 0.1, z = Y.z + j * 0.1;
      if (topDist(Y, x, z) > 0) continue;
      n++;
      const u = (x - Y.x) * Y.rx + (z - Y.z) * Y.rz, r = (x - Y.x) * Y.fx + (z - Y.z) * Y.fz;
      uMin = Math.min(uMin, u); uMax = Math.max(uMax, u); rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
    }
    const m2 = n * 0.01;
    expect(m2).toBeGreaterThan(45);
    expect(m2).toBeLessThan(70);
    expect(uMax - uMin).toBeGreaterThan(11.5);
    expect(uMax - uMin).toBeLessThan(15);
    expect(rMax - rMin).toBeLessThan(7);
    // 人（1.7 m）が 10 人ほど散らばれる：祠はハシゴの出口から 10 m あまり
    const ex = Y.x + Y.rx * Y.exit.u + Y.fx * Y.exit.r, ez = Y.z + Y.rz * Y.exit.u + Y.fz * Y.exit.r;
    const ds = Math.hypot(Y.shrine.x - ex, Y.shrine.z - ez);
    expect(ds).toBeGreaterThan(9.5);
    expect(ds).toBeLessThan(14);
    // 肩（山荘の裏）から 100 m ほど高い
    const hut = place(base, '槍ヶ岳山荘');
    expect(Y.y - hut.y).toBeGreaterThan(85);
    expect(Y.y - hut.y).toBeLessThan(115);
  });

  it('ハシゴの出口は岩場の南の端（西寄り）、祠はその対角の北の端（東寄り）', () => {
    const Y = base.yari!;
    // 局所の座標：u は南南東へ（岩場の長い向き）、r は山荘の側（西南西）へ
    const loc = (x: number, z: number) => {
      const dx = x - Y.x, dz = z - Y.z;
      return { u: dx * Y.rx + dz * Y.rz, r: dx * Y.fx + dz * Y.fz };
    };
    const upTop = ladders(base, 'up').at(-1)!, dnTop = ladders(base, 'down')[0];
    const ex = (upTop.b.x + dnTop.a.x) / 2, ez = (upTop.b.z + dnTop.a.z) / 2;
    const e = loc(ex, ez), sh = loc(Y.shrine.x, Y.shrine.z);
    expect(e.u).toBeGreaterThan(2);
    expect(e.r).toBeGreaterThan(0.8);
    expect(sh.u).toBeLessThan(-3);
    expect(sh.r).toBeLessThan(-0.3);
    // 祠は岩場の上、出口からほぼ真北に 8 m あまり
    expect(topDist(Y, Y.shrine.x, Y.shrine.z)).toBeLessThan(-0.3);
    const dist = Math.hypot(Y.shrine.x - ex, Y.shrine.z - ez);
    expect(dist).toBeGreaterThan(7);
    expect(dist).toBeLessThan(12);
    const brg = ((Math.atan2(Y.shrine.x - ex, -(Y.shrine.z - ez)) * 180) / Math.PI + 360) % 360;
    expect(brg > 330 || brg < 30).toBe(true);
    // 上の段のハシゴは南南西へ下る（出口から山荘と大喰岳への稜線が見える向き）
    const down = ((Math.atan2(upTop.a.x - upTop.b.x, -(upTop.a.z - upTop.b.z)) * 180) / Math.PI + 360) % 360;
    expect(down).toBeGreaterThan(185);
    expect(down).toBeLessThan(235);
    // 祠の正面は出口の方を向く
    const fx = Math.sin(Y.shrine.yaw), fz = Math.cos(Y.shrine.yaw);
    expect((fx * (ex - Y.shrine.x) + fz * (ez - Y.shrine.z)) / dist).toBeGreaterThan(0.9);
  });

  it('登り専用・下り専用の道は、どちらも頂上の直下までヘルメット必携の区間', () => {
    const Y = base.yari!;
    for (const tr of base.trails.filter((q) => q.oneway)) {
      for (const q of tr.pts) {
        const d = Math.hypot(q.x - Y.x, q.z - Y.z);
        // 山荘の前（取り付きの手前）と山頂の岩場の上は除く
        if (d < 2 || d > 45) continue;
        expect(zoneAt(base, q.x, q.z)?.name, `${tr.name} ${d.toFixed(1)} m`).toBe('槍の穂先');
      }
    }
  });

  it('登り専用・下り専用の道に分かれ、ハシゴは急（頂上直下は 2 段）', () => {
    const ow = base.trails.filter((tr) => tr.oneway);
    expect(ow.length).toBe(2);
    for (const id of ['up', 'down'] as const) {
      const L = ladders(base, id);
      expect(L.length).toBeGreaterThanOrEqual(2);
      for (const l of L) {
        expect(l.deg).toBeGreaterThan(55);
        expect(l.deg).toBeLessThan(86);
        expect(groundAt(base, (l.a.x + l.b.x) / 2, (l.a.z + l.b.z) / 2).ladder).toBe(true);
      }
    }
    const up = ladders(base, 'up');
    const [s1, s2] = up.slice(-2);
    expect(s2.b.y).toBeGreaterThan(base.yari!.y - 1.5);
    expect(s1.deg).toBeGreaterThan(72);
    expect(s2.deg).toBeGreaterThan(72);
    // 2 段のハシゴはずれていて、間に足場がある
    expect(Math.hypot(s2.a.x - s1.b.x, s2.a.z - s1.b.z)).toBeGreaterThan(0.3);
  });

  it('山荘 → 山頂 → 山荘は、登りと下りで別の道を通る', () => {
    const hut = place(base, '槍ヶ岳山荘'), top = place(base, '槍ヶ岳');
    const r = planRoute(base, [hut, top, hut])!;
    const ids = r.pts.map((q) => base.trails[base.graph.trail[q.node]].id);
    const iu = ids.indexOf('yup'), id = ids.indexOf('ydown');
    expect(iu).toBeGreaterThanOrEqual(0);
    expect(id).toBeGreaterThan(iu);
    expect(ids.lastIndexOf('yup')).toBeLessThan(id);
    // コースタイムは往復 1 時間前後
    expect(r.hours).toBeGreaterThan(0.6);
    expect(r.hours).toBeLessThan(1.4);
  });

  it('道の上（中心から左右 0.7 m）は道と判定され、道の外の岩壁へは出られない', () => {
    const t = base;
    for (const tr of t.trails.filter((q) => q.oneway)) {
      let miss = 0;
      for (let i = 0; i + 1 < tr.pts.length; i++) {
        const a = tr.pts[i], b = tr.pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
        for (let k = 0; k <= 4; k++) for (const off of [0, -0.7, 0.7]) {
          if (!groundAt(t, a.x + (b.x - a.x) * k / 4 + nx * off, a.z + (b.z - a.z) * k / 4 + nz * off).onTrail) miss++;
        }
      }
      expect(miss, tr.name).toBe(0);
    }
    // 山頂直下の登りと下りのハシゴの間（上の段は 2 m、下の段は 3〜4 m 離れる）の急な岩は、どちらの道でもない
    const Y = t.yari!;
    const lads = (id: string) => {
      const R = Y.routes.find((q) => q.id === id)!;
      return R.pts.flatMap((b, i) => (i > 0 && b.f === 'ladder' && Math.max(b.y, R.pts[i - 1].y) > 3168 ? [[R.pts[i - 1], b]] : []));
    };
    const [uLo, uHi] = lads('up'), [dHi, dLo] = lads('down');
    for (const [A, B, gap] of [[uHi, dHi, 1.8], [uLo, dLo, 3]] as const) {
      const ca = { x: (A[0].x + A[1].x) / 2, z: (A[0].z + A[1].z) / 2 }, cb = { x: (B[0].x + B[1].x) / 2, z: (B[0].z + B[1].z) / 2 };
      expect(Math.hypot(ca.x - cb.x, ca.z - cb.z)).toBeGreaterThan(gap);
      const mx = (ca.x + cb.x) / 2, mz = (ca.z + cb.z) / 2;
      expect(groundAt(t, mx, mz).onTrail).toBe(false);
      expect(groundAt(t, mx, mz).ladder).toBe(false);
    }
    // 道の上から 8 方向へ歩いてみる：道を外れて岩壁の上に出ることはない
    const s = game({ stops: ['槍ヶ岳山荘', '槍ヶ岳'] });
    const p = s.player;
    let esc = 0, blocked = 0;
    for (const tr of t.trails.filter((q) => q.oneway)) for (let i = 2; i < tr.pts.length - 2; i += 3) {
      const a = tr.pts[i];
      if (a.y < 3115) continue;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        p.x = a.x; p.z = a.z; p.y = heightAt(t, a.x, a.z); p.mode = 'walk'; p.fatigue = 0; p.energy = 1500; p.lost = false;
        for (let j = 0; j < 6; j++) {
          step(s, { ...idle, mx: Math.sin(ang), mz: Math.cos(ang) }, 0.5);
          if (p.blocked?.includes('岩壁')) blocked++;
          if (p.mode !== 'walk') break;
        }
        if (p.mode === 'walk' && !groundAt(t, p.x, p.z).onTrail && spireWallAt(t, p.x, p.z)) esc++;
      }
    }
    expect(esc).toBe(0);
    expect(blocked).toBeGreaterThan(0);
    // 止まった理由は画面に出る
    expect(s.log.some((e) => e.text.includes('岩壁だ'))).toBe(true);
  });

  it('山頂に立ったと数えるのは、ハシゴを登りきって岩場の上に出てから', () => {
    const s = game({ stops: ['槍ヶ岳山荘', '槍ヶ岳'] });
    const [, l] = ladders(s.terrain, 'up').slice(-2);
    const p = s.player;
    // 最後のハシゴの上の方：まだ山頂ではない
    p.x = l.a.x + (l.b.x - l.a.x) * 0.85; p.z = l.a.z + (l.b.z - l.a.z) * 0.85; p.y = l.a.y + (l.b.y - l.a.y) * 0.85;
    run(s, 2);
    expect(s.stats.summits).not.toContain('槍ヶ岳');
    // ハシゴを上がりきった所（出口の鉄の枠の中）：まだ数えない
    p.x = l.b.x + (l.b.x - l.a.x) * 0.15; p.z = l.b.z + (l.b.z - l.a.z) * 0.15; p.y = heightAt(s.terrain, p.x, p.z);
    run(s, 2);
    expect(s.stats.summits).not.toContain('槍ヶ岳');
    // 岩場の上（三角点のあたり）
    const Y = s.terrain.yari!;
    p.x = Y.x; p.z = Y.z; p.y = heightAt(s.terrain, Y.x, Y.z);
    run(s, 2);
    expect(s.stats.summits).toContain('槍ヶ岳');
  });

  const onTopLadder = (o: { fatigue?: number; energy?: number } = {}) => {
    const s = game({ stops: ['槍ヶ岳山荘', '槍ヶ岳'] });
    const [, l] = ladders(s.terrain, 'up').slice(-2);
    const p = s.player;
    p.x = l.a.x + (l.b.x - l.a.x) * 0.4; p.z = l.a.z + (l.b.z - l.a.z) * 0.4; p.y = l.a.y + (l.b.y - l.a.y) * 0.4;
    if (o.fatigue !== undefined) p.fatigue = o.fatigue;
    if (o.energy !== undefined) p.energy = o.energy;
    const d = Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z) || 1;
    return { s, up: { ...idle, mx: (l.b.x - l.a.x) / d, mz: (l.b.z - l.a.z) / d } as Input };
  };
  it('ハシゴの途中で大きな地震：しがみついて耐え、揺れがおさまったら動ける', () => {
    const { s, up } = onTopLadder();
    startQuake(s, 6.4);
    let clung = false, x0 = 0, z0 = 0;
    for (let i = 0; i < 60 / 0.05 && s.quake; i++) {
      step(s, up, 0.05);
      if (s.quake?.clinging) {
        // しがみついている間は、進もうとしても動かない
        if (!clung) { x0 = s.player.x; z0 = s.player.z; }
        clung = true;
        expect(Math.hypot(s.player.x - x0, s.player.z - z0)).toBeLessThan(0.05);
      }
    }
    expect(clung).toBe(true);
    const text = s.log.map((e) => e.text).join('\n');
    expect(text).toContain('ハシゴにしがみつく');
    expect(text).toContain('上から小石');
    expect(text).toContain('手足を一つずつ確かめて');
    expect(s.player.mode).toBe('walk');
  });

  it('ヘトヘトでシャリバテだと、握力が尽きて手が離れることがある', () => {
    let fell = 0;
    for (let k = 0; k < 4; k++) {
      const { s } = onTopLadder({ fatigue: 100, energy: 0 });
      startQuake(s, 6.6);
      run(s, 45);
      if (s.log.some((e) => e.text.includes('手が離れた'))) fell++;
    }
    expect(fell).toBeGreaterThan(0);
  });
});

describe('確認モード', () => {
  it('場所の一覧：穂先の見どころ・山頂・小屋・登山口がそろい、どれも地図の中で、始める地点が見つかる', () => {
    const sp = checkSpots(base);
    const groups = new Set(sp.map((q) => q.group));
    for (const g of ['槍の穂先', '山頂', '山小屋', '登山口・下山口']) expect(groups.has(g)).toBe(true);
    expect(sp.filter((q) => q.group === '槍の穂先').length).toBeGreaterThanOrEqual(10);
    for (const q of sp) {
      expect(placeByName(base, q.place), q.name).toBeTruthy();
      expect(q.focus.x).toBeGreaterThan(0);
      expect(q.focus.z).toBeGreaterThan(0);
      expect(q.focus.x).toBeLessThan(base.width);
      expect(q.focus.z).toBeLessThan(base.depth);
      expect(Number.isFinite(q.yaw + q.pitch + q.dist + q.focus.y)).toBe(true);
    }
    expect(sp.some((q) => q.group === '山頂' && q.name === '奥穂高岳')).toBe(true);
    expect(sp.find((q) => q.group === '雷雨')?.weather).toBe('thunder');
  });

  it('道から大きく離れても道迷いにならず、時刻を直接変えられる', () => {
    const s = game({ stops: ['槍ヶ岳'] });
    s.sandbox = true;
    const p = s.player;
    p.x += 120; p.z += 80; p.y = heightAt(s.terrain, p.x, p.z);
    run(s, 5);
    expect(p.lost).toBe(false);
    setHour(s, 17);
    expect(s.clock).toBe(17);
    expect(s.sun.elev).toBeLessThan(25);
  });
});

describe('山小屋', () => {
  it('小屋に人がいるかは、小屋ごとの営業期間と日付で決まる（hutopen.ts）。料金・予約の決まりは持たない', () => {
    expect(hutStaffed('alps', SEASONS.summer, hutInfo('燕山荘')!)).toBe(true);
    expect(hutStaffed('alps', SEASONS.winter, hutInfo('燕山荘')!)).toBe(false);
    expect(hutStaffed('tanigawa', SEASONS.winter, hutInfo('谷川岳肩ノ小屋')!)).toBe(false);
    expect(hutStaffed('tanzawa', SEASONS.winter)).toBe(true);
    // 富士山は、登山道の開山期間に合わせる
    const on = (name: string, month: number, day: number) => hutStaffed('fuji', { ...SEASONS.summer, month, day }, hutInfo(name)!);
    expect([on('東洋館', 7, 5), on('雲海荘', 7, 5), on('雲海荘', 7, 10), on('東洋館', 10, 3)]).toEqual([true, false, true, false]);
    expect(clinicOpen(hutInfo('槍ヶ岳山荘')!, SEASONS.summer)).toBe(true);
    expect(clinicOpen(hutInfo('槍ヶ岳山荘')!, SEASONS.autumn)).toBe(false);
    const all = [...HUTS, ...PRACTICE.flatMap((r) => r.huts)];
    // 着いたときの知らせ（arrive）は、堀山の家の火災の注意書きだけ
    expect(all.filter((h) => h.arrive).map((h) => h.name)).toEqual(['堀山の家']);
    for (const h of all) expect(JSON.stringify({ ...h, arrive: undefined }), h.name).not.toMatch(/営業|予約|\d+月|\d+\/\d+|通年|休業/);
    expect(new Set(HUTS.map((h) => h.lodge).filter(Boolean)).size).toBe(1);
  });
});

describe('歩き通す', () => {
  it('自動で歩くと、中房温泉から燕山荘まで着く（小屋はゴールではない）', () => {
    const s = game({ stops: ['中房温泉（燕岳登山口）', '合戦小屋', '燕山荘'], startHour: 5 });
    s.timeScale = 30;
    for (let i = 0; i < 20 * 60 * 30 && !s.freeRoam && s.player.mode !== 'dead'; i++) {
      const actions: Input['actions'] = [];
      if (!s.auto && s.player.mode === 'walk') actions.push('auto');
      if (s.player.mode === 'rest' && s.player.fatigue < 20) actions.push('rest');
      step(s, { ...idle, actions }, 1 / 30);
      s.events.length = 0;
    }
    expect(s.freeRoam).toBe(true);
    expect(s.player.mode).toBe('walk');
    expect(s.touched.has('燕山荘')).toBe(true);
    expect(s.stats.up).toBeGreaterThan(1000);
    // コースタイムは 4 時間ほど（休憩なし）
    expect(s.hours - 5).toBeGreaterThan(3.5);
    expect(s.hours - 5).toBeLessThan(5.5);
    // 1300 m 登れば疲れている
    expect(s.player.fatigue).toBeGreaterThan(25);
  });
});

describe('木', () => {
  it('登山道の上には木がなく、木の幹は通り抜けられない', () => {
    let near = 0;
    let tree: ReturnType<typeof treesNear>[number] | null = null;
    for (const tr of base.trails) {
      for (let i = 0; i < tr.pts.length; i += 3) {
        const p = tr.pts[i];
        for (const t of treesNear(base, p.x, p.z, 4)) {
          near++;
          expect(Math.hypot(t.x - p.x, t.z - p.z)).toBeGreaterThan(t.hitR);
        }
        if (!tree) tree = treesNear(base, p.x, p.z, 12).find((t) => t.h > 6 && t.hitR < 1.5) ?? null;
      }
    }
    expect(near).toBeGreaterThan(0);
    expect(tree).not.toBeNull();
    // 森の中で木に向かって歩いても、幹の中には入らない
    const s = game();
    const p = s.player;
    p.x = tree!.x + tree!.hitR + 1.5;
    p.z = tree!.z;
    p.y = heightAt(s.terrain, p.x, p.z);
    const x0 = p.x;
    run(s, 6, { ...idle, mx: tree!.x - p.x, mz: 0 });
    expect(x0 - p.x).toBeGreaterThan(1.2);
    expect(Math.hypot(p.x - tree!.x, p.z - tree!.z)).toBeGreaterThan(tree!.hitR - 0.05);
  });
});

const walkAuto = (s: GameState, maxSec: number) => {
  s.timeScale = 30;
  for (let i = 0; i < maxSec * 30 && s.player.mode !== 'goal' && s.player.mode !== 'dead'; i++) {
    const actions: Input['actions'] = [];
    if (!s.auto && s.player.mode === 'walk') actions.push('auto');
    if (s.player.mode === 'rest' && s.player.fatigue < 20) actions.push('rest');
    step(s, { ...idle, actions }, 1 / 30);
    s.events.length = 0;
  }
};

describe('ゴールは下山口', () => {
  it('下山口に着くと山行が終わる。目指す山頂に立っていなければ撤退', () => {
    const s = game({ stops: ['明神', '上高地バスターミナル'], targets: ['燕岳'], startHour: 8 });
    walkAuto(s, 3 * 3600);
    expect(s.player.mode).toBe('goal');
    expect(s.log[s.log.length - 1].text).toContain('撤退');
  });

  it('山頂に立ってから下山口に着くと完登', () => {
    const s = game({ stops: ['西穂山荘', '西穂独標', '西穂山荘', '西穂高口駅（新穂高ロープウェイ）'], targets: ['西穂独標'], startHour: 8 });
    walkAuto(s, 6 * 3600);
    expect(s.stats.summits).toContain('西穂独標');
    expect(s.player.mode).toBe('goal');
    expect(s.log[s.log.length - 1].text).toContain('完登');
  });
});

describe('害獣対策', () => {
  it('クマ撃退スプレーで、近づいてきたクマを追い払える', () => {
    const rec = recommendPacking('summer', 'hut', 1);
    const s = game({ stops: ['徳澤園'], packing: { ...rec.packing, spray: 1 }, pack: rec.pack });
    spawnAnimal(s, 'bear');
    const b = s.animals[0];
    b.x = s.player.x + 4; b.z = s.player.z; b.state = 'approach'; b.seen = true;
    expect(threatNear(s)).toBe(b);
    let ok = false;
    for (let k = 0; k < 2 && !ok; k++) {
      step(s, { ...idle, actions: ['repel:spray'] }, 0.05);
      ok = (b.state as string) === 'flee';
      b.x = s.player.x + 4; b.z = s.player.z;
    }
    expect(s.gear.sprayLeft).toBeLessThan(2);
    // 2 回のうちどちらかは決まる（93%）
    expect(ok || s.stats.repelled.length === 0).toBe(true);
  });

  it('保護されている動物に道具を使うと記録に残る', () => {
    const rec = recommendPacking('summer', 'hut', 1);
    const s = game({ stops: ['燕山荘'], packing: { ...rec.packing, whistle: 1 }, pack: rec.pack });
    spawnAnimal(s, 'raicho');
    const r = s.animals[0];
    r.x = s.player.x + 5; r.z = s.player.z;
    step(s, { ...idle, actions: ['repel:whistle'] }, 0.05);
    expect(s.stats.disturbed).toBe(1);
  });
});

describe('登山家の記録', () => {
  const trip = (o: Partial<TripSummary>): TripSummary => ({
    courseId: 'enzan', outcome: 'full', summits: ['燕岳'], season: 'summer', play: 'real', nights: [{ where: '燕山荘', style: 'hut' }],
    walkHours: 8, ct: 8.9, endClock: 13, days: 2, slips: 0, slides: 0, rockHits: 0, maxKg: 9, zoneT: 0, helmetBad: 0, zones: [],
    animals: [], repelled: [], disturbed: 0, greeted: 3, photos: 0, sunrise: null, charaId: 'salaryman', hazard: 1, party: 1, ...o,
  });

  it('燕岳を完登すると経験値・初登頂の勲章・山の記録が入り、レベルが上がる', () => {
    const cr = emptyCareer();
    const r = settleCareer(cr, trip({}));
    expect(r.xp).toBeGreaterThan(300);
    expect(r.medals).toContain('first');
    expect(r.medals).toContain('early');
    expect(cr.climbed['燕岳']).toBe(1);
    expect(r.levelAfter).toBeGreaterThan(1);
    // 2 回目は少ない
    const r2 = settleCareer(cr, trip({}));
    expect(r2.xp).toBeLessThan(r.xp);
  });

  it('撤退でも無事に下りれば記録になり、勲章「撤退の勇気」', () => {
    const cr = emptyCareer();
    const r = settleCareer(cr, trip({ outcome: 'retreat', summits: [] }));
    expect(r.medals).toContain('retreat');
    expect(cr.courses.enzan.retreat).toBe(1);
  });

  it('コースはレベルと先に下りたコースで解放される', () => {
    const cr = emptyCareer();
    const yari = COURSES.find((c) => c.id === 'yarisawa')!;
    expect(courseLock(cr, yari)).toContain('レベル');
    cr.xp = 5000;
    expect(courseLock(cr, yari)).toContain('燕岳');
    cr.courses.enzan = { full: 1, retreat: 0 };
    expect(courseLock(cr, yari)).toBeNull();
    expect(courseLock(emptyCareer(), COURSES.find((c) => c.id === 'enzan')!)).toBeNull();
  });

  it('特殊スキルは枠の数だけつけられる', () => {
    const cr = emptyCareer();
    cr.xp = 2000;
    const L = levelOf(cr.xp).level;
    expect(skillSlots(L)).toBeGreaterThan(0);
    cr.skills = ['navi', 'forecast', 'cook', 'survival', 'veteran'];
    let n = 0;
    for (const id of cr.skills) if (toggleSkill(cr, id)) n++;
    expect(n).toBe(skillSlots(L));
    expect(cr.equip.length).toBe(skillSlots(L));
  });
});

describe('装備の種類・色・サイズ', () => {
  const look = { pack: 0x8a3b2b, hat: 0x3a5f8a, head: 'knit' as const, jacket: 0x2c5f8d };

  it('はじめは無料の物を身につけ、手放した物は無料の物に戻る', () => {
    const lk = emptyLocker();
    expect(selFor(lk, 'b', look).hat).toBe('cap'); // ニット帽は買うまで持っていない
    lk.owned.push('knit');
    const s = selFor(lk, 'a', look);
    expect(s.hat).toBe('knit');
    expect(lk.owned).toContain(s.pack);
    s.hat = 'tophat';
    expect(selFor(lk, 'a', look).hat).not.toBe('tophat');
  });

  it('ザックは足りる大きさのうちいちばん小さい物、足りなければいちばん大きい物', () => {
    expect(fitPack(['pack30', 'pack45', 'pack60'], 40)).toBe(45);
    expect(fitPack(['pack30', 'pack45'], 70)).toBe(45);
  });

  it('ヘルメットの重さの差と守りの強さが見た目の情報に乗る', () => {
    const lk = emptyLocker();
    const s = selFor(lk, 'a', look);
    expect(selKgAdj(s, false)).toBe(0);
    const c = cosmeticOf(s);
    expect(c.hat).toBe('cap');
    expect(c.helmetProtect).toBeGreaterThan(0);
    expect(c.helmetProtect).toBeLessThan(1);
  });

  it('解放の条件はレベル・勲章・コネの順に理由を返す', () => {
    expect(unlockReason(undefined, 1, {}, [])).toBeNull();
    expect(unlockReason({ level: 5 }, 1, {}, [])).toContain('レベル');
    expect(unlockReason({ medal: 'first' }, 9, {}, [])).toContain('勲章');
    expect(unlockReason({ medal: 'first' }, 9, { first: 1 }, [])).toBeNull();
    expect(unlockReason({ conn: 'hunter' }, 9, {}, ['hunter'])).toBeNull();
  });
});

describe('ヘリ（荷揚げ・救助）', () => {
  it('槍ヶ岳山荘には晴れた朝に荷揚げのヘリが来て、尾根を越えて降り、荷を下ろして帰っていく', () => {
    const s = game({ stops: ['槍ヶ岳山荘'], startHour: 8, weather: 'clear' });
    expect(s.terrain.helipads.some((h) => h.hut === '槍ヶ岳山荘')).toBe(true);
    run(s, 4);
    const h = s.helis.find((q) => q.where === '槍ヶ岳山荘');
    expect(h, '着いてすぐに 1 機来る').toBeTruthy();
    // 途中で地面にぶつからない（行き先の近く以外は 15 m 以上の高さ）
    let low = Infinity, landed = false, cargoDown = false;
    for (let t = 0; t <= heliEnd(h!); t += 1) {
      const q = heliPose(h!, t);
      const g = heightAt(s.terrain, q.x, q.z);
      const away = Math.hypot(q.x - h!.x, q.z - h!.z);
      if (away > 90) expect(q.y - g, `t=${t} 離れ ${away.toFixed(0)} m`).toBeGreaterThan(15);
      if (q.phase === 'work') low = Math.min(low, q.agl);
      landed ||= q.landed;
      cargoDown ||= q.padCargo;
      // 吊った荷も地面の下に入らない
      if (q.load === 'cargo' && away > 90) expect(q.y - LINE - 1.3 - g, `t=${t} 荷`).toBeGreaterThan(5);
    }
    if (h!.job === 'land') { expect(landed).toBe(true); expect(low).toBeLessThan(0.5); }
    else { expect(cargoDown).toBe(true); expect(low).toBeLessThan(LINE + 2); }
    // 帰ったら消える
    run(s, 120);
    expect(s.helis.some((q) => q.id === h!.id)).toBe(false);
  });

  it('夜と雨の日は荷揚げのヘリが飛ばない', () => {
    for (const o of [{ startHour: 21 }, { startHour: 9, weather: 'rain' as const }]) {
      const s = game({ stops: ['槍ヶ岳山荘'], ...o });
      run(s, 30);
      expect(s.helis.length, JSON.stringify(o)).toBe(0);
    }
  });

  it('救助を呼ぶとヘリが来て、隊員がワイヤーで降り、一緒に吊り上げられて生還する（そのあいだは動けない）', () => {
    const s = game({ stops: ['槍ヶ岳山荘', '殺生小屋'], startHour: 10, weather: 'clear' });
    s.rescue = { eta: 200, waitingMsg: false, told: true };
    const walk: Input = { ...idle, mx: 1, mz: 0 };
    let held = false, sawHeli = false;
    for (let i = 0; i < 4000 && s.player.mode !== 'rescued'; i++) {
      const h = s.helis.find((q) => q.forPlayer);
      if (h) sawHeli = true;
      const x0 = s.player.x, z0 = s.player.z;
      step(s, h && h.t > FLY_IN ? walk : idle, 0.05);
      if (h && h.t > FLY_IN + 1) { held = true; expect(Math.hypot(s.player.x - x0, s.player.z - z0)).toBeLessThan(1e-6); }
    }
    expect(sawHeli).toBe(true);
    expect(held).toBe(true);
    expect(s.player.mode).toBe('rescued');
    expect(s.log.some((l) => /隊員がワイヤーで降りてくる/.test(l.text))).toBe(true);
    // 吊り上げのあいだは、早送りを弱めて見せる
    expect(WORK.hoist).toBeGreaterThan(60);
  });
});

describe('敵のクマ', () => {
  it('子連れの母グマは、子グマのいないクマより近づいてきやすい', () => {
    const tries = (cubs: number) => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const s = game({ stops: ['燕山荘'], seed, startHour: 10, quiet: false, hazard: 1 });
        spawnAnimal(s, 'bear');
        const b = s.animals.find((a) => a.kind === 'bear')!;
        b.cubs = cubs || undefined;
        b.x = s.player.x + 12; b.z = s.player.z; b.y = s.player.y; b.life = 9999;
        for (let i = 0; i < 200 && b.state === 'idle'; i++) step(s, idle, 0.05);
        if (b.state !== 'idle') n++;
      }
      return n;
    };
    expect(tries(2)).toBeGreaterThan(tries(0));
  });
});
