// 全コースを、描画なしでシミュレーションだけ回して歩き通す。
// 小屋に泊まり・水を買い・暗くなればヘッドランプをつける「自動の登山者」（hiker.ts）で、
// どのコースも決めた山頂に立って下山口に着ける（完登できる）ことを確かめる。
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { hike } from './hiker.ts';

const D = new URL('../public/data/', import.meta.url);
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
