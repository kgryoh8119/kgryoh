// 全コースを、描画なしでシミュレーションだけ回して歩き通す。
// 小屋に泊まり・水を買い・暗くなればヘッドランプをつける「自動の登山者」（hiker.ts）で、
// どのコースも決めた山頂に立って下山口に着ける（完登できる）ことを確かめる。
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { hike } from './hiker.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let base: Terrain;
beforeAll(() => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  base = buildTerrain(core, 'summer');
});

describe('全コースを歩き通す（夏・晴れ・おすすめの持ち物・ふつうの人）', () => {
  for (const c of COURSES) {
    it(c.name, () => {
      const r = hike(base, c);
      console.log(JSON.stringify(r));
      expect(r.outcome, JSON.stringify(r)).toBe('完登');
      // 泊数は予定より 1 泊多いまで（足が速ければ少なくてよい）
      expect(r.nights.length, JSON.stringify(r)).toBeLessThanOrEqual(c.nights + 1);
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
  // 冬は滑落の運の幅が大きいので、2 つの種のどちらかで完登できればよい
  const SEEDS = [7, 8];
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
