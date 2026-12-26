// 山の表（regions/<id>/）と、全部の山域に共通の検査（scripts/kit/check.mts）
import { describe, expect, it } from 'vitest';
import { KITS, kitOf } from '../src/sim/kit/index.ts';
import { kitProof } from '../src/sim/kit/proof.ts';
import { placeKit } from '../src/sim/kit/place.ts';
import { REGIONS, type RegionId } from '../src/sim/regions.ts';
import { FAULTS, caught, checkRegion } from '../scripts/kit/check.mts';
import { faults } from '../scripts/kit/faults.mts';
import { build } from '../scripts/kit/readme.mts';
import { terrain } from '../scripts/kit/load.mts';

/** 分かっている外れ：15 m の粗い格子で頂が丸まり、公表の標高より 5〜8 m 低い 5 つの山頂（直すと山の形が変わるので、本人が決めるまでこのまま） */
const KNOWN: Partial<Record<RegionId, string[]>> = { alps: ['横通岳', '有明山', '西岳', '赤岩岳', 'ワリモ岳'] };

describe('共通の検査', () => {
  for (const { id } of REGIONS) it(`${id}：分かっている物のほかに外れがない`, () => {
    const r = checkRegion(id), known = KNOWN[id] ?? [];
    expect(r.n).toBeGreaterThan(20);
    expect(r.bad.filter((b) => !known.some((n) => b.includes(`山頂の標高　${n}　`)))).toEqual([]);
    expect(r.bad.length).toBe(known.length);
  }, 120000);
  for (const { region: { id } } of KITS) it(`${id}：わざと 5 通り壊すと、5 つとも見つかる`, () => {
    const base = checkRegion(id).bad;
    for (const f of FAULTS) expect(caught(id, f, base).length, f.name).toBeGreaterThan(0);
  }, 120000);
});
describe('山の表', () => {
  it('書きもらしがあれば、1 つずつ見つかる', () => {
    for (const k of KITS) expect(faults(k)).toEqual([]);
    const hurt = (f: (q: Record<string, unknown>) => void) => { const k = structuredClone(kitOf('kisokoma')!); f(k.items.find((q) => q.id === 'senjo.map') as unknown as Record<string, unknown>); return faults(k).join(); };
    for (const [key, word] of [['kind', '種類'], ['place', '場所'], ['size', '大きさ'], ['season', '季節'], ['sure', '確かさ'], ['errM', '誤差'], ['src', '出どころ'], ['note', '根拠']]) expect(hurt((q) => { delete q[key]; }), key).toContain(word);
  });
  it('根拠の行と、README の表は、山の表から作った物と同じ', () => {
    const t = terrain('kisokoma'), P = kitProof(t), own = placeKit(t);
    for (const { item, bits } of own) { expect(bits.length, item.id).toBeGreaterThan(0); if (typeof item.note === 'string') expect(P.some((r) => r.name === item.name && r.text === item.note), item.id).toBe(true); }
    const { old, text, lost } = build(); expect(lost).toEqual([]); expect(text === old, 'npm run kit:readme で書き直す').toBe(true);
  }, 60000);
});
