// シミュレーション（描画なし）の確認。地形は public/data の国土地理院データから作る
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, groundAt, heightAt, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, carriedKg, NO_INPUT, type Input, type NewGameOptions } from '../src/sim/game.ts';
import { tobler, walkSpeed, pandolf, thermalStep, FITNESS } from '../src/sim/body.ts';
import { slipRate, qteWindow, startSlide, slideStep, pressArrest, type SlipFactors } from '../src/sim/hazards.ts';
import { rockDamage, startQuake, spawnRock, pickSources } from '../src/sim/rockfall.ts';
import { packCheck, packLimitFor, recommendPacking } from '../src/sim/gear.ts';
import { planRoute, courseStops, COURSES } from '../src/sim/route.ts';
import { HUTS, hutOpen } from '../src/sim/huts.ts';
import { S } from '../src/sim/terrain.ts';
import { treesNear } from '../src/sim/trees.ts';
import {
  CHARAS, charaById, emptySave, charaSave, unlocked, effectiveFitness, rewardFor, applyReward, buyUpgrade, buyShop,
} from '../src/sim/chara.ts';
import type { GameState } from '../src/sim/state.ts';

const D = new URL('../public/data/', import.meta.url);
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

  it('どのコースも地点がそろっていて、登山道でつながる', () => {
    for (const c of COURSES) {
      const st = courseStops(base, c);
      expect(st.length, c.name).toBe(c.stops.length);
      const r = planRoute(base, st);
      expect(r, c.name).not.toBeNull();
      expect(r!.pts.length).toBeGreaterThan(10);
    }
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
    expect(CHARAS.filter((x) => unlocked(sv, x)).length).toBe(9);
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
      const s = game({ stops: KIRETTO, packing: { ...rec.packing, helmet: helmet ? 1 : 0 }, pack: rec.pack });
      const p = s.player;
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

describe('山小屋', () => {
  it('営業期間の外は閉まっている（燕山荘の冬は年末年始だけ）', () => {
    const en = HUTS.find((h) => h.name === '燕山荘')!;
    expect(hutOpen(en, 8, 5)).toBe(true);
    expect(hutOpen(en, 2, 10)).toBe(false);
  });
});

describe('歩き通す', () => {
  it('自動で歩くと、中房温泉から燕山荘まで着く', () => {
    const s = game({ stops: ['中房温泉（燕岳登山口）', '合戦小屋', '燕山荘'], startHour: 5 });
    s.timeScale = 30;
    for (let i = 0; i < 20 * 60 * 30 && s.player.mode !== 'goal' && s.player.mode !== 'dead'; i++) {
      const actions: Input['actions'] = [];
      if (!s.auto && s.player.mode === 'walk') actions.push('auto');
      if (s.player.mode === 'rest' && s.player.fatigue < 20) actions.push('rest');
      step(s, { ...idle, actions }, 1 / 30);
      s.events.length = 0;
    }
    expect(s.player.mode).toBe('goal');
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
