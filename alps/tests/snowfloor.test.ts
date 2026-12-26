// 雪の時期に、建物が沈まない：人の使う小屋・駅は、どの日も床が地面（か床板）より下がらず、夏と同じ高さに立つ
import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { Buf, building } from '../src/render/landmarks.ts';
import { isRouteBld } from '../src/render/routehuts.ts';
import { decodeCore } from '../src/sim/data.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { snowAt } from '../src/sim/terrain.ts';
import { bankAt, banks, bury, houseSink, onTerrace, smallShrine, snowSink } from '../src/sim/snowpath.ts';
import { applySeason, buildTerrain, heightAt, heightBase, type HutBox, type Terrain } from '../src/sim/terrain.ts';
import type { SeasonId } from '../src/sim/season.ts';

const T = REGIONS.filter((r) => existsSync(`public/data/${r.id}/core.json`)).map((r) => buildTerrain(decodeCore(JSON.parse(readFileSync(`public/data/${r.id}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${r.id}/core.bin.gz`))), 'summer'));
const DAYS: [SeasonId, number, number][] = [['winter', 12, 30], ['winter', 3, 20], ['spring', 5, 4], ['spring', 5, 20], ['summer', 8, 5]];
const day = (t: Terrain, [id, month, d]: (typeof DAYS)[number]) => applySeason(t, id, undefined, { month, day: d });
afterAll(() => { for (const t of T) applySeason(t, 'summer'); });
/** 描いた形の、いちばん高い所 */
const top = (t: Terrain, h: HutBox) => { const b = new Buf(); building(b, h, 1, snowAt(t, h.x, h.z) > 0.2, (x, z) => heightBase(t, x, z), t); let y = -Infinity; for (let i = 1; i < b.pos.length; i += 3) y = Math.max(y, b.pos[i]); return y; };

describe('雪の時期の建物', () => {
  it('開いている建物と駅は、どの日も床が地面か床板より下に沈まない（全山域）', () => {
    let n = 0;
    for (const t of T) for (const d of DAYS) {
      day(t, d);
      for (const h of [...t.huts, ...t.blds]) if (!smallShrine(h)) { n++; expect(h.floor - houseSink(t, h), `${t.region.id} ${h.own ?? h.name} ${d}`).toBeGreaterThanOrEqual(heightAt(t, h.x, h.z) - 0.2); expect(houseSink(t, h), h.own ?? h.name).toBe(0); }
    }
    expect(n).toBeGreaterThan(500);
  });
  it('描いた形も、夏と同じ高さに立つ（屋根の雪の厚さ 0.6 m までの違い）', () => {
    for (const t of T) {
      const L = t.blds.filter((h) => isRouteBld(h.own) && !smallShrine(h)), y0 = (day(t, DAYS[4]), L.map((h) => top(t, h)));
      for (const d of DAYS.slice(0, 4)) { day(t, d); L.forEach((h, i) => expect(Math.abs(top(t, h) - y0[i]), `${h.own} ${d}`).toBeLessThan(0.6)); }
    }
  });
  it('千畳敷：神社は埋まり、駅の壁ぎわの雪は盛り上がり、戸の前とテラスは雪かきしてある', () => {
    const t = T.find((q) => q.region.id === 'kisokoma')!, H = (id: string) => t.blds.find((h) => h.own === id)!, eki = H('km:eki'), yashiro = H('km:yashiro');
    const [fx, fz] = [Math.sin((300 * Math.PI) / 180), -Math.cos((300 * Math.PI) / 180)], aka = H('km:akagoya');
    for (const d of DAYS.slice(0, 2)) {
      day(t, d);
      expect(houseSink(t, yashiro)).toBeCloseTo(bury(t, yashiro.x, yashiro.z)); expect(houseSink(t, yashiro)).toBeGreaterThan(0.6);
      const [q] = banks(t), at = (f: number, s: number) => bankAt(t, q.h, eki.x + fx * f - fz * s, eki.z + fz * f + fx * s);
      expect(Math.max(at(2, 7), at(-2, 7), at(2, -7), at(-2, -7))).toBeGreaterThan(0.5);
      for (const s of [-5, -2, 0, 2, 5]) expect(at(13, s)).toBe(0);
      expect(bankAt(t, q.h, aka.x - 3, aka.z)).toBe(0);
    }
    // 板に雪がない日は、テラスの案内図や看板が板の上に立つ
    day(t, DAYS[2]); expect(banks(t).length).toBe(0); expect(onTerrace(t, aka.x, aka.z)).toBe(true); expect(snowSink(t, aka.x, aka.z)).toBe(0); expect(snowSink(t, yashiro.x, yashiro.z)).toBeGreaterThan(0.6);
  });
});
