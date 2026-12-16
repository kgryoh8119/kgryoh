// シミュレーション（描画なし）の確認
import { describe, it, expect, beforeAll } from 'vitest';
import { generateTerrain, cloneTerrain, heightAt, surfaceAt, nearestTrail, S, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, type Input } from '../src/sim/game.ts';
import { tobler, walkSpeed, pandolf, thermalStep } from '../src/sim/body.ts';
import { slipRate, qteWindow, startSlide, slideStep, pressArrest, type SlipFactors } from '../src/sim/hazards.ts';
import { rockDamage, startQuake, spawnRock, pickSources } from '../src/sim/rockfall.ts';
import { packCheck, DEFAULT_LOADOUT, type ItemId } from '../src/sim/gear.ts';
import type { GameState } from '../src/sim/state.ts';

let base: Terrain;
beforeAll(() => {
  base = generateTerrain({ seed: 3180 });
});

const game = (o: Parameters<typeof newGame>[0] = {}) => {
  const s = newGame({ terrain: cloneTerrain(base), ...o });
  s.autoQuake = false;
  return s;
};
const idle: Input = { mx: 0, mz: 0, hurry: false, actions: [] };
const run = (s: GameState, sec: number, inp: Input = idle) => {
  for (let i = 0; i < sec / 0.05; i++) step(s, inp, 0.05);
};
const place = (t: Terrain, id: string) => t.places.find((p) => p.id === id)!;

describe('地形', () => {
  it('同じ種からは同じ地形', () => {
    const t2 = generateTerrain({ seed: 3180 });
    for (const i of [0, 12345, 70000, base.h.length - 1]) expect(t2.h[i]).toBe(base.h[i]);
  });

  it('槍の穂先・大キレット・北穂高小屋の標高がそれらしい', () => {
    expect(base.spire.top).toBeGreaterThan(3150);
    expect(place(base, 'kiretto').y).toBeLessThan(2800);
    expect(place(base, 'kitaho').y).toBeGreaterThan(3000);
    expect(place(base, 'yarisanso').y).toBeGreaterThan(3000);
  });

  it('岩場・ガレ場があり、縦走路に鎖場がある', () => {
    const count = new Map<number, number>();
    for (const v of base.ground) count.set(v, (count.get(v) ?? 0) + 1);
    const N = base.ground.length;
    expect((count.get(S.ROCK) ?? 0) / N).toBeGreaterThan(0.05);
    expect((count.get(S.SCREE) ?? 0) / N).toBeGreaterThan(0.05);
    const ridge = base.trails.find((t) => t.id === 'ridge')!;
    expect(ridge.pts.filter((p) => p.chain).length).toBeGreaterThan(20);
  });

  it('3 本の登山道がつながっていて、歩けない段差がない', () => {
    expect(base.trails.map((t) => t.id).sort()).toEqual(['omote', 'ridge', 'yarisawa']);
    for (const tr of base.trails) {
      expect(tr.length).toBeGreaterThan(500);
      for (let i = 1; i < tr.pts.length; i++) {
        const a = tr.pts[i - 1], b = tr.pts[i];
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(3);
        const g = (heightAt(base, b.x, b.z) - heightAt(base, a.x, a.z)) / Math.hypot(b.x - a.x, b.z - a.z);
        const chain = surfaceAt(base, b.x, b.z) === S.CHAIN || surfaceAt(base, a.x, a.z) === S.CHAIN;
        expect(Math.abs(g)).toBeLessThan(chain ? 3.9 : 2.2);
      }
    }
  });

  it('道の上は道として扱われる', () => {
    const p = base.trails[1].pts[300];
    const hit = nearestTrail(base, p.x + 0.5, p.z);
    expect(hit.dist).toBeLessThan(1);
    expect([S.TRAIL, S.CHAIN]).toContain(surfaceAt(base, p.x, p.z));
  });
});

describe('体の計算', () => {
  it('歩く速さは少し下りがいちばん速く、急な登りは遅い', () => {
    expect(tobler(-0.05)).toBeGreaterThan(tobler(0));
    expect(tobler(0)).toBeGreaterThan(tobler(0.3));
    expect(walkSpeed(0.2)).toBeGreaterThan(walkSpeed(0.6));
    expect(walkSpeed(1.2)).toBeGreaterThan(0.1); // 鎖場でも少しは進む
  });

  it('荷物が重いほど・登りほどエネルギーを使う（Pandolf の式）', () => {
    expect(pandolf(65, 20, 1.2, 0, 1.2)).toBeGreaterThan(pandolf(65, 8, 1.2, 0, 1.2));
    expect(pandolf(65, 10, 1.0, 30, 1.2)).toBeGreaterThan(pandolf(65, 10, 1.0, 0, 1.2));
  });

  it('寒い風の中、薄着だと体温が下がる', () => {
    let a = 37, b = 37;
    for (let i = 0; i < 600; i++) {
      a = thermalStep({ core: a, metabolicW: 150, feelC: -8, clo: 0.6, dt: 0.1 });
      b = thermalStep({ core: b, metabolicW: 150, feelC: -8, clo: 2.0, dt: 0.1 });
    }
    expect(a).toBeLessThan(b);
    expect(a).toBeLessThan(36.5);
  });

  it('嵐の中で立ち止まると、晴れの日より体が冷える', () => {
    const items: ItemId[] = ['water', 'food'];
    const storm = game({ start: 'kitaho', weather: 'storm', items });
    const clear = game({ start: 'kitaho', weather: 'clear', items });
    // 小屋の外で
    for (const s of [storm, clear]) { s.player.x -= 40; s.player.y = heightAt(s.terrain, s.player.x, s.player.z); }
    run(storm, 60);
    run(clear, 60);
    expect(storm.player.core).toBeLessThan(clear.player.core - 0.3);
    expect(storm.player.wet).toBeGreaterThan(0.5);
  });
});

describe('ザック', () => {
  it('入りきらない・重すぎる組み合わせは出発できない', () => {
    expect(packCheck(new Set(DEFAULT_LOADOUT)).ok).toBe(true);
    const all = new Set<ItemId>(['water', 'food', 'down', 'rain', 'helmet', 'axe', 'tsuelt', 'bell', 'firstaid', 'lamp', 'phone', 'tent', 'map', 'camera']);
    expect(packCheck(all).ok).toBe(false);
  });
});

describe('滑落', () => {
  const f: SlipFactors = {
    surf: S.ROCK, slope: 0.8, stamina: 80, packKg: 8, wind: 3, exposure: 0.5, wet: false,
    moving: true, hurry: false, careful: false, shake: 0, fracture: 0, mental: 80,
  };
  it('急な所・ばてた・重い・揺れているほど足を滑らせやすく、慎重に歩くと減る', () => {
    const r = slipRate(f);
    expect(slipRate({ ...f, slope: 1.2 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, stamina: 5 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, packKg: 20 })).toBeGreaterThan(r);
    expect(slipRate({ ...f, shake: 1 })).toBeGreaterThan(r * 3);
    expect(slipRate({ ...f, careful: true })).toBeLessThan(r);
    expect(slipRate({ ...f, surf: S.TRAIL })).toBeLessThan(r);
  });

  it('ピッケルがあると、滑落停止のタイミングの幅が広い', () => {
    const withAxe = game({ start: 'kiretto', items: [...DEFAULT_LOADOUT, 'axe'] });
    const noAxe = game({ start: 'kiretto' });
    startSlide(withAxe, 'test');
    startSlide(noAxe, 'test');
    expect(withAxe.player.slide!.qte.tool).toBe('axe');
    expect(qteWindow(withAxe)).toBeGreaterThan(qteWindow(noAxe));
  });

  /** 急な岩場で滑り出し、止めるか止めないか */
  const slideOn = (arrest: boolean) => {
    const s = game({ start: 'kiretto', items: [...DEFAULT_LOADOUT, 'axe'] });
    // 大キレット付近で、40° 以上ある斜面を探す
    const k = place(s.terrain, 'kiretto');
    let best = { x: k.x, z: k.z, g: 0 };
    for (let dx = -60; dx <= 60; dx += 3) for (let dz = -60; dz <= 60; dz += 3) {
      const x = k.x + dx, z = k.z + dz;
      const g = (heightAt(s.terrain, x + 1, z) - heightAt(s.terrain, x - 1, z)) ** 2 + (heightAt(s.terrain, x, z + 1) - heightAt(s.terrain, x, z - 1)) ** 2;
      if (g > best.g && g < 16) best = { x, z, g };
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
    return { s, dist: s.player.slide!.dist };
  };

  it('うまく止めれば、止めないより短い距離で止まる', () => {
    const a = slideOn(true), b = slideOn(false);
    expect(a.dist).toBeLessThan(b.dist);
    expect(a.dist).toBeLessThan(25);
  });

  it('テスト用の滑落判定（F）で滑り落ち、止めなければ大けがをする', () => {
    const s = game({ start: 'kiretto' });
    run(s, 0.2, { ...idle, actions: ['slip'] });
    expect(s.player.mode).toBe('slide');
    run(s, 15);
    expect(s.stats.slides).toBe(1);
    expect(s.player.hp).toBeLessThan(80);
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
      const items: ItemId[] = helmet ? ['helmet'] : [];
      const s = game({ start: 'kiretto', items });
      const p = s.player;
      const r = spawnRock(s, p.x, p.z, 0.2)!;
      Object.assign(r, { x: p.x, z: p.z, y: p.y + 2.6, vx: 0, vy: -9, vz: 0 });
      run(s, 0.5);
      return { loss: 100 - p.hp, hits: s.stats.rockHits, log: s.log.map((l) => l.text).join('\n') };
    };
    const bare = hit(false), helm = hit(true);
    expect(bare.hits).toBe(1);
    expect(helm.hits).toBe(1);
    expect(bare.log).toContain('頭');
    expect(helm.log).toContain('ヘルメット');
    expect(helm.loss).toBeLessThan(bare.loss * 0.5);
  });

  it('落石の出どころは人より上の斜面で、落ちる向きが人の方を向いている', () => {
    const s = game({ start: 'kiretto' });
    const p = s.player;
    const src = pickSources(s, 6);
    expect(src.length).toBeGreaterThan(2);
    for (const q of src) {
      expect(heightAt(s.terrain, q.x, q.z)).toBeGreaterThan(p.y + 4);
      const r = spawnRock(s, q.x, q.z, 0.3, 3)!;
      // 最初の速さ（斜面を下る向き）が人の方へ向いている
      const toP = [p.x - q.x, p.z - q.z], L = Math.hypot(toP[0], toP[1]);
      expect((r.vx * toP[0] + r.vz * toP[1]) / (L * Math.hypot(r.vx, r.vz))).toBeGreaterThan(0.2);
    }
    // 転がった石はすべて出どころより下にある
    const y0 = s.rocks.map((r) => r.y);
    run(s, 6);
    s.rocks.forEach((r, i) => expect(r.y).toBeLessThan(y0[i]));
  });

  it('震度 5 強以上の地震で石が落ち、道が崩れて迂回ルートを探す', () => {
    const s = game({ start: 'kiretto' });
    startQuake(s, 6.2);
    run(s, 40);
    expect(s.quake).toBeNull();
    expect(s.rocks.length).toBeGreaterThan(10);
    expect(s.collapses.length).toBe(1);
    expect(s.log.some((l) => l.text.includes('迂回') || l.text.includes('引き返'))).toBe(true);
    // 崩れた所は通れない
    const c = s.collapses[0];
    expect(heightAt(s.terrain, c.x, c.z)).toBeLessThan(heightAt(base, c.x, c.z) - 3);
  });

  it('震度 6 強の揺れの最中は、歩いていると足を滑らせやすい', () => {
    let calm = 0, shaking = 0;
    for (let k = 0; k < 6; k++) {
      const a = game({ start: 'kiretto', seed: k });
      const b = game({ start: 'kiretto', seed: k });
      startQuake(b, 6.6);
      run(b, 0.8); // 揺れ始めまで（緊急地震速報なし）
      const go = (s: GameState) => {
        const tr = s.terrain.trails.find((t) => t.id === 'ridge')!;
        const far = tr.pts[tr.pts.length - 1];
        run(s, 12, { mx: far.x - s.player.x, mz: far.z - s.player.z, hurry: false, actions: [] });
        return s.stats.slips;
      };
      calm += go(a);
      shaking += go(b);
    }
    expect(shaking).toBeGreaterThan(calm);
  });
});

describe('縦走', () => {
  it('槍ヶ岳山荘から道をたどれば北穂高小屋まで行ける', () => {
    const s = game({ start: 'yarisanso', items: [...DEFAULT_LOADOUT, 'axe'] });
    const route = s.terrain.trails.find((t) => t.id === 'ridge')!.pts;
    const n = route.length;
    let k = 0;
    const dist = (q: { x: number; z: number }) => Math.hypot(q.x - s.player.x, q.z - s.player.z);
    for (let i = 0; i < 20 * 60 * 40 && s.player.mode !== 'goal' && s.player.mode !== 'dead'; i++) {
      const p = s.player;
      while (k < n - 1 && dist(route[k]) < 3) k++;
      // 今の目標の前後で、いちばん近い道の点
      let bi = k, bd = Infinity;
      for (let j = Math.max(0, k - 40); j < Math.min(n, k + 40); j++) if (dist(route[j]) < bd) { bd = dist(route[j]); bi = j; }
      if (bd < 1.5 && dist(route[k]) > 6) k = Math.min(n - 1, bi + 1);
      let tgt = dist(route[k]) > 6 ? route[bi] : route[k];
      if (bd > 30) tgt = nearestTrail(s.terrain, p.x, p.z).pt;
      if (p.blocked) {
        if (bd > 0.6) tgt = route[bi];
        else { k = Math.min(n - 1, bi + 1); tgt = route[k]; }
      }
      const inp: Input = { mx: tgt.x - p.x, mz: tgt.z - p.z, hurry: false, actions: [] };
      const sl = p.slide;
      if (sl && Math.abs(sl.qte.needle - sl.qte.center) < sl.qte.width / 3) inp.actions.push('arrest');
      if ((p.bleeding > 0.1 || p.fracture === 1) && p.mode === 'walk') inp.actions.push('aid');
      step(s, inp, 0.05);
    }
    expect(s.player.mode).toBe('goal');
    // 1.8 km ほどの縦走。ゲーム内で数時間
    expect(s.stats.dist).toBeGreaterThan(1500);
    expect(s.clock).toBeGreaterThan(7);
  });
});
