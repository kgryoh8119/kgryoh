// 英語の画面（16-6・18-7）：画面に出る日本語の文が、もれなく英語になること
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain } from '../src/sim/terrain.ts';
import { COURSES } from '../src/sim/mountains.ts';
import { NO_INPUT, step } from '../src/sim/game.ts';
import { JA, toEn } from '../src/i18n/index.ts';
import EN from '../src/i18n/en.json';
import PLACES from '../src/i18n/places.json';
import { hikerActions, startHike } from './hiker.ts';
// @ts-expect-error 型の付いていない道具（scripts）
import { missing } from '../scripts/i18n-missing.mjs';

const D = new URL('../public/data/alps/', import.meta.url);
const holes = (s: string) => [...s.matchAll(/\{(\d?)(?::\w+)?\}/g)].length;

describe('英語の辞書', () => {
  it('ソースの中の、画面に出る文がすべて英語になる（足りないときは scripts/i18n-missing.mjs で一覧が出る）', () => {
    expect(missing().map((q: string[]) => q.join('：'))).toEqual([]);
  }, 120_000);
  it('入れかわる所（{}）が、英語でもそろっている', () => {
    const bad = Object.entries(EN).filter(([k, v]) => {
      const n = holes(k), used = new Set([...v.matchAll(/\{(\d)/g)].map((m) => +m[1]));
      return n > 0 && [...Array(n).keys()].some((i) => !used.has(i)) || [...used].some((i) => i >= n);
    });
    expect(bad).toEqual([]);
  });
  it('英語の文に日本語が残っていない・地名は全部ある', () => {
    expect(Object.entries({ ...EN, ...PLACES }).filter(([, v]) => JA.test(v))).toEqual([]);
    const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
    expect(buildTerrain(core, 'summer').places.map((p) => p.name).filter((n) => JA.test(toEn(n)))).toEqual([]);
  });
  it('スマホでキーの案内を外した文も、英語になる', () => {
    expect(toEn('で写真が撮れます。山頂では山頂標柱と一緒に。撮った写真は登山手帳のアルバムに残ります。')).toMatch(/^ ?takes a photo\./);
    expect(toEn('（B キー）で写真が撮れます。山頂では山頂標柱と一緒に。撮った写真は登山手帳のアルバムに残ります。')).toContain('(B key)');
  });
  it('語順の入れかえ・区切り・頭の絵文字', () => {
    expect(toEn('燕山荘まで 1.2 km・約45分')).toBe('1.2 km to Enzanso (hut) · about 45 min');
    expect(toEn('滑りにくい（-20%）・少し速い・25,000 円')).toBe('Less slippery (−20%) · a little faster · ¥25,000');
    expect(toEn('👔 ふつうの会社員')).toBe('👔 Ordinary office worker');
    expect(toEn('夏山')).toBe('Summer');
  });
});

describe('山行の知らせ', () => {
  const core = decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D))));
  const base = buildTerrain(core, 'summer');
  for (const [id, season] of [['enzan', 'summer'], ['nishiho', 'winter'], ['yarisawa', 'autumn']] as const) {
    it(`${id}（${season}）を歩くあいだの知らせに、日本語が残らない`, () => {
      const s = startHike(base, COURSES.find((c) => c.id === id)!, { season });
      const c = COURSES.find((q) => q.id === id)!, seen = new Set<string>();
      for (let i = 0; i < 3 * 86400 && !['goal', 'dead', 'rescued'].includes(s.player.mode); i++) {
        step(s, { ...NO_INPUT, actions: hikerActions(s, c) }, 1 / 30);
        if (i % 20 === 0) for (const l of s.log) seen.add(l.text);
      }
      expect(seen.size).toBeGreaterThan(8);
      expect([...seen].map((t) => [t, toEn(t)]).filter(([, e]) => JA.test(e))).toEqual([]);
    }, 300_000);
  }
});
