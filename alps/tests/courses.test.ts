// 全コースを、描画なしでシミュレーションだけ回して歩き通す。
// 小屋に泊まり・水を買い・暗くなればヘッドランプをつける「自動の登山者」（hiker.ts）で、
// どのコースも決めた山頂に立って下山口に着ける（完登できる）ことを確かめる。
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { COURSES, seasonPlan } from '../src/sim/mountains.ts';
import { hike, hikerActions, startHike } from './hiker.ts';
import { NO_INPUT, step } from '../src/sim/game.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

describe('全コースを歩き通す（夏・晴れ・おすすめの持ち物・ふつうの人）', () => {
  for (const c of COURSES) {
    it(c.name, () => {
      let r = hike(base, c);
      console.log(JSON.stringify(r));
      // 事故は乱数しだいで、長い岩稜では十数回に 1 回ほど起きる。そのときは別の種 3 つで、3 つとも完登できることを確かめる
      if (r.outcome === 'dead' || r.outcome === 'rescued') for (const seed of [8, 9, 10]) {
        r = hike(base, c, { seed });
        console.log(JSON.stringify(r));
        expect(r.outcome, JSON.stringify(r)).toBe('完登');
      }
      expect(r.outcome, JSON.stringify(r)).toBe('完登');
      // 泊数は予定より 1 泊多いまで（足が速ければ少なくてよい）
      expect(r.nights.length, JSON.stringify(r)).toBeLessThanOrEqual(c.nights + 1);
      // 歩く時間は、標準のコースタイム（道の長さと傾きからの見込み）に近い（10-4）。いまは 0.75〜1.0 倍
      expect(r.ct, `コースタイムの ${r.ct} 倍`).toBeGreaterThan(0.7);
      expect(r.ct, `コースタイムの ${r.ct} 倍`).toBeLessThan(1.3);
    }, 300_000);
  }
});

describe('滑落のあと道へ戻れる（大キレット、乱数の種を変えて）', () => {
  // 種 17 は槍の穂先、種 30 は大切戸の先で滑り落ち、道の数 m〜十数 m 下に止まる。
  // 以前は自動歩行が上のルートの点へ斜めに向かって急な斜面（岩壁）に止められ、そのまま動けなくなって遭難死していた
  for (const seed of [17, 30]) {
    it(`種 ${seed}`, () => {
      const c = COURSES.find((q) => q.id === 'kiretto')!;
      const r = hike(base, c, { seed });
      expect(r.outcome, JSON.stringify(r)).toBe('完登');
    }, 300_000);
  }
});


describe('冬の行程で歩き通す（冬・晴れ・おまかせの持ち物）', () => {
  // 冬の大キレット・槍穂の完全縦走は「冬は上級者向け」（凍った岩稜で滑落が重なる）。倒れることもあるので、結果は記録だけ
  const MAY_FAIL = ['kiretto', 'yariho'];
  // 冬は滑落の運の幅が大きいので、どれか 1 つの種で完登できればよい
  // 「晴れ」の行程なので、冬型（何日も続く吹雪。weather.ts の applyPattern）が来ない種にする。冬型の日は計画の予報に「荒れる」と出る（forecast.test.ts）
  // 冬のジャンダルムは、ふつうの人では 8 つの種のうち 1〜2 つしか完登できない（上級者向けと画面に出す）。道が通れることだけ、3 つめの種まで使って確かめる
  const SEEDS = [3, 18, 5];
  for (const c of COURSES) {
    it(c.name, () => {
      const rs = [];
      for (const seed of SEEDS) {
        const r = hike(base, c, { seed, season: 'winter' });
        rs.push(r);
        if (r.outcome === '完登') break;
      }
      console.log(JSON.stringify(rs.map((r) => [r.outcome, r.nights.length, r.slides])));
      if (MAY_FAIL.includes(c.id)) {
        expect(c.winter?.hard, '上級者向けの理由が出る').toBeTruthy();
        return;
      }
      expect(rs.some((r) => r.outcome === '完登'), JSON.stringify(rs)).toBe(true);
    }, 600_000);
  }
});

describe('残雪期の上級者向けコース', () => {
  it('鷲羽・大キレット・槍穂は、計画に理由が出て、行程は夏のまま', () => {
    for (const id of ['washiba', 'kiretto', 'yariho']) {
      const c = COURSES.find((q) => q.id === id)!, sp = seasonPlan(c, 'spring');
      expect(sp.hard, id).toBeTruthy();
      expect([sp.nights, sp.start]).toEqual([c.nights, c.start]);
      expect(seasonPlan(c, 'summer').hard).toBeUndefined();
      expect(c.stops, id).toContain(c.spring!.back.at);
      expect(placeByName(base, c.spring!.back.to), id).toBeTruthy();
    }
  });
  it('難所の手前の小屋で、引き返す案内が 1 回だけ出る', () => {
    const c = COURSES.find((q) => q.id === 'kiretto')!;
    const s = startHike(base, c, { season: 'spring' }), h = placeByName(s.terrain, '南岳小屋')!;
    const n = () => s.log.filter((l) => l.text.includes('へ引き返そう')).length;
    expect(s.log.some((l) => l.text.includes('残雪期は上級者向け'))).toBe(true);
    step(s, NO_INPUT, 1 / 30);
    expect(n()).toBe(0);
    Object.assign(s.player, { x: h.x + 10, z: h.z });
    for (let i = 0; i < 5; i++) step(s, NO_INPUT, 1 / 30);
    expect(n()).toBe(1);
  });
});

describe('歩く速さ', () => {
  it('地面の種類や傾きが変わっても、速さが 1 コマで飛ばない（以前は 0.65 m/s 飛び、ガクガクして見えた）', () => {
    const c = COURSES.find((q) => q.id === 'yarisawa')!;
    const s = startHike(base, c, {});
    const run = (n: number, dt: number, f?: () => void) => { for (let i = 0; i < n; i++) { step(s, { ...NO_INPUT, actions: hikerActions(s, c) }, dt); s.events.length = 0; f?.(); } };
    run(3 * 3600, 1 / 30);
    s.timeScale = 1;
    let v = s.player.speed, max = 0;
    run(3600, 1 / 60, () => { if (s.player.moving) max = Math.max(max, Math.abs(s.player.speed - v)); v = s.player.speed; });
    expect(max).toBeLessThan(0.06);
  });
});
