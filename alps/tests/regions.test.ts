// 練習の山（高尾・陣馬、丹沢、谷川岳）：地形が読める、山頂の高さが公表の標高に近い、コースがつながり標準の時間とかけ離れない、歩き切れる
import { ICHINOKURA_YARDS, yardLL } from '../src/sim/ichiyards.ts';
import { HUT_DEM } from '../src/sim/hutdem.ts';
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { standardFor } from '../src/sim/stdtime.ts';
import { planRoute } from '../src/sim/route.ts';
import { PRACTICE } from '../src/sim/practice.ts';
import { REGIONS, regionById, seasonOf } from '../src/sim/regions.ts';
import { COURSES, PEAKS, courseById, coursesOf, peakDef, regionOfCourse } from '../src/sim/mountains.ts';
import { courseLock, emptyCareer } from '../src/sim/career.ts';
import { SEASONS } from '../src/sim/season.ts';
import { hutInfo } from '../src/sim/huts.ts';
import { zoneMap } from '../src/sim/zones.ts';
import { hike } from './hiker.ts';
import { ROUTE_BLDS, bldXZ, terracesOf } from '../src/sim/routehuts.ts';
import { KINPIRA, TAKAO_SITES } from '../src/sim/takaohuts.ts';
import { ROUTE_YARDS, besideXZ } from '../src/sim/routebits.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};

describe('山域の表', () => {
  it('どの山域にも地形データがそろっている', () => {
    for (const r of [regionById('alps'), ...PRACTICE.map((p) => regionById(p.id))]) {
      for (const f of ['core.json', 'core.bin.gz', 'near.bin.gz', 'mid.bin.gz', 'far.bin.gz']) expect(existsSync(new URL(`../public/data/${r.id}/${f}`, import.meta.url)), `${r.id}/${f}`).toBe(true);
    }
  });
  it('わからない山域は北アルプス。北アルプスの季節はもとのまま', () => {
    expect(regionById('nazo').id).toBe('alps');
    expect(REGIONS[0].id).toBe('alps');
    expect(seasonOf(regionById('alps'), 'winter')).toBe(SEASONS.winter);
  });
  it('練習の山は、北アルプスの一覧（解放・勲章の条件）に混ざらない。コースと山の名前は重ならない', () => {
    const ids = [...COURSES, ...PRACTICE.flatMap((r) => r.courses)].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = [...PEAKS, ...PRACTICE.flatMap((r) => r.peaks)].map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const r of PRACTICE) for (const c of r.courses) {
      expect(COURSES.includes(c)).toBe(false);
      expect(courseById(c.id)).toBe(c);
      expect(regionOfCourse(c.id)).toBe(r.id);
      expect(coursesOf(r.id)).toContain(c);
      // はじめての人でも選べて、練習の目的がある
      if (!regionById(r.id).alpine) {
        expect(courseLock(emptyCareer(), c)).toBeNull();
        expect(c.purpose, c.id).toBeTruthy();
      }
      for (const n of c.summits) expect(peakDef(n), n).toBeTruthy();
      if (c.std?.to) expect(c.stops).toContain(c.std.to);
    }
  });
});

for (const R of PRACTICE) {
  describe(regionById(R.id).name, () => {
    let t: Terrain;
    beforeAll(() => { t = load(R.id); }, 60_000);

    it('山域の印と、北アルプスだけの物（穂先・ヘリポート）がないこと', () => {
      // 北アルプスの小屋の敷地（細かい標高・整地）が、座標だけでほかの山域の地形に混ざらない
      // （丹沢は、塔ノ岳の山頂の標高と、大倉尾根の小屋・道ばたの広場の整地だけを持つ。谷川岳は小屋と駅、一ノ倉沢への道の建物と広場の整地だけ）
      const own = HUT_DEM.filter((d) => d.region === R.id);
      expect(own.map((d) => d.name)).toEqual(R.id === 'tanzawa' ? ['塔ノ岳'] : []);
      expect(t.sites?.dems.map((d) => [d.x0, d.z0])).toEqual(own.map((d) => [d.x0, d.z0]));
      expect(t.sites?.boxes.size!).toBeGreaterThan(0);
      const near = [...terracesOf(R.id), ...ROUTE_BLDS.filter((b) => b.region === R.id).map((b) => bldXZ(b, t.meta)), ...ROUTE_YARDS.filter((q) => q.region === R.id).map((q) => besideXZ(t.meta, q.at, q.off, q.on))];
      // 富士山は、小屋と五合目・山頂の建物の整地（tests/fujiroad.test.ts で確かめる）
      expect(t.sites!.pads.length).toBeGreaterThan(0);
      // 高尾は、茶屋・お堂・駅などの建物と、金比羅台の広場の整地
      if (R.id === 'takao') near.push(...t.blds.filter((b) => b.own?.startsWith('tk:')), ...Object.keys(TAKAO_SITES).map((n) => placeByName(t, n)!), { x: (KINPIRA[1] - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - KINPIRA[0]) * t.meta.mLat });
      // 丹沢は、みやま山荘と丹沢山のトイレの整地
      if (R.id === 'kisokoma') near.push(...t.blds.filter((b) => b.own?.startsWith('km:')), ...t.huts);
      if (R.id === 'akadake') near.push(...t.blds.filter((b) => b.own?.startsWith('ak:')), ...t.huts);
      if (R.id === 'tanzawa') near.push(...t.blds.filter((b) => b.own?.startsWith('tz:')), t.huts.find((h) => h.name === 'みやま山荘')!);
      if (R.id === 'tanigawa') near.push(...t.blds.filter((b) => b.own?.startsWith('tn:')), ...ICHINOKURA_YARDS.map((q) => { const [lat, lon] = yardLL(q); return { x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat }; }));
      if (R.id !== 'fuji') for (const p of t.sites!.pads) expect(near.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14), `${p.x.toFixed(0)},${p.z.toFixed(0)}`).toBe(true);
      expect(t.region.id).toBe(R.id);
      expect(t.yari ?? null).toBeNull();
      expect(t.spires?.length ?? 0).toBe(0);
      expect(t.helipads.length).toBe(0);
    });
    it('山頂の高さが公表の標高に近く、道から立てる', () => {
      for (const p of R.peaks) {
        const q = placeByName(t, p.name)!;
        expect(q, p.name).toBeTruthy();
        expect(Math.abs(q.y - p.alt), `${p.name} ${q.y.toFixed(1)} / ${p.alt}`).toBeLessThan(8);
        expect(q.top, p.name).toBeTruthy();
      }
    });
    it('小屋・登山口・地点が、調べた位置の近くの道の上にある', () => {
      for (const p of [...R.huts, ...R.heads, ...R.points]) {
        const q = placeByName(t, p.name)!;
        const x = (p.lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - p.lat) * t.meta.mLat;
        expect(Math.hypot(q.x - x, q.z - z), p.name).toBeLessThan(80);
      }
      for (const h of R.huts) if (h.kind !== 'shelter') { expect(placeByName(t, h.name)!.hut, h.name).toBeTruthy(); expect(hutInfo(h.name), h.name).toBeTruthy(); }
    });
    it('難所の区間に印がつく', () => {
      if (R.zones.length) expect(zoneMap(t).some((v) => v > 0)).toBe(true);
    });
    for (const c of R.courses) {
      it(`${c.name}：つながっていて、標準の時間・距離に近い`, () => {
        const S = c.stops.map((n) => placeByName(t, n)!);
        S.forEach((s, i) => expect(s, c.stops[i]).toBeTruthy());
        const all = planRoute(t, S)!;
        expect(all).toBeTruthy();
        if (!c.std) return;
        const r = c.std.to ? planRoute(t, S.slice(0, c.stops.indexOf(c.std.to) + 1))! : all;
        const k = (r.hours * 60) / c.std.min;
        // 千畳敷の散策の案内は、花や池を見て止まる時間を入れた値
        expect(k, `${(r.hours * 60).toFixed(0)} 分 / ${c.std.min} 分`).toBeGreaterThan(c.id === 'senjojiki' ? 0.55 : 0.7);
        expect(k, `${(r.hours * 60).toFixed(0)} 分 / ${c.std.min} 分`).toBeLessThan(1.4);
        // 画面に出すコースタイムは、公表の値とそろう
        const st = standardFor(all, R.id), at = c.std.to ? st.stopH[c.stops.indexOf(c.std.to)] : st.hours;
        expect(at * 60).toBeCloseTo(c.std.min, 3);
        for (let i = 1; i < st.stopH.length; i++) expect(st.stopH[i], c.stops[i]).toBeGreaterThan(st.stopH[i - 1]);
        if (c.std.km) expect(Math.abs(r.length / 1000 / c.std.km - 1), `${(r.length / 1000).toFixed(2)} km / ${c.std.km} km`).toBeLessThan(0.15);
      });
      it(`${c.name}：歩き切れる`, () => {
        const r = hike(t, c);
        console.log(JSON.stringify(r));
        expect(r.outcome, JSON.stringify(r)).toBe('完登');
        expect(r.nights.length, JSON.stringify(r)).toBeLessThanOrEqual(c.nights);
      }, 300_000);
    }
  });
}
