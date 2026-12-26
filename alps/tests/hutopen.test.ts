// 小屋の営業期間（季節の直し 10 通目・表10）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCore } from '../src/sim/data.ts';
import { bldsNear } from '../src/sim/buildings.ts';
import { applySeason, buildTerrain, layDate, type Terrain } from '../src/sim/terrain.ts';
import { HUT_DATES, closedText, openAt, openKey, openOn, outAt, tentCrowd } from '../src/sim/hutopen.ts';
import { hutInfo, hutStaffed } from '../src/sim/huts.ts';
import { seasonOfDate } from '../src/sim/gpx.ts';
import { SEASONS, withDate } from '../src/sim/season.ts';
import { weekOfDate } from '../src/sim/crowd.ts';
import { courseStops, coursesOf, seasonPlan } from '../src/sim/mountains.ts';
import { planRoute } from '../src/sim/route.ts';
import { hutsOnRoute, shutOnRoute, suggestHuts } from '../src/sim/safety.ts';
import { recommendForRoute } from '../src/sim/supply.ts';
import type { RegionId } from '../src/sim/regions.ts';

const on = (m: number, d: number, r: RegionId = 'alps') => withDate(SEASONS[seasonOfDate(m, d, r)], { month: m, day: d });
/** 2026 年の暦の曜日で */
const cal = (m: number, d: number) => ({ ...on(m, d), week: weekOfDate(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`) });
const load = (r: RegionId): Terrain => {
  const D = new URL(`../public/data/${r}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const lay = (t: Terrain, m: number, d: number) => { applySeason(t, seasonOfDate(m, d), undefined, { month: m, day: d }); };
const FUJI = ['花小屋', '太子館', '元祖室', '東洋館', '大陽館', '下江戸屋', '雲海荘', '大石茶屋', '半蔵坊', 'わらじ館', '砂走館', '赤岩八合館'];
const KISO = ['ホテル千畳敷', '宝剣山荘', '天狗荘', '駒ヶ岳頂上山荘', '頂上木曽小屋'];
const ALPS = Object.keys(HUT_DATES).filter((n) => !FUJI.includes(n) && n !== '谷川岳肩ノ小屋' && !KISO.includes(n));
const VALLEY = ['槍ヶ岳山荘', '穂高岳山荘', '涸沢小屋', '涸沢ヒュッテ', '岳沢小屋', '槍沢ロッヂ', '横尾山荘', '徳澤園', '北穂高小屋', '常念小屋', '蝶ヶ岳ヒュッテ', '徳沢ロッヂ', '明神館', '燕山荘', '西穂山荘'];
/** 表10 から手で拾った、その日に開いている小屋 */
const WANT: [number, number, string[]][] = [
  [5, 10, [...VALLEY, '合戦小屋']], // 日曜
  [6, 15, [...VALLEY, '合戦小屋', '大天荘', '殺生小屋']],
  [7, 15, ALPS.filter((n) => !['大滝山荘', '徳本峠小屋', '湯俣山荘', '晴嵐荘'].includes(n))],
  [10, 12, ALPS.filter((n) => !['大天井ヒュッテ', 'ヒュッテ西岳', '殺生小屋', '南岳小屋', '大滝山荘', '水晶小屋', '黒部五郎小舎'].includes(n))],
  [11, 10, ['燕山荘', '西穂山荘']], // 合戦小屋は土日だけ（火曜）
  [1, 15, ['西穂山荘']],
];

describe('小屋の営業期間', () => {
  it.each(WANT)('%i月%i日に開いている小屋の一覧が、表のとおり', (m, d, want) => {
    expect(ALPS.filter((n) => openOn('alps', cal(m, d), { name: n })).sort()).toEqual([...want].sort());
  });
  it('旅の間に日付が進むと、開く・閉まる。わけも言う', () => {
    const se = on(7, 8), h = hutInfo('双六小屋')!;
    expect([0, 1, 2, 3].map((n) => hutStaffed('alps', se, h, n))).toEqual([false, false, true, true]);
    expect(closedText('alps', se, h)).toBe('この日は営業していません（7月10日から）');
    expect(closedText('alps', on(11, 10), hutInfo('槍ヶ岳山荘')!)).toBe('この日は営業していません（11月3日まで）');
    expect(closedText('alps', on(1, 15), hutInfo('槍ヶ岳山荘')!)).toBe('この日は営業していません（4月27日から）');
  });
  it('合戦小屋は、5月の連休のあとと 11月は、土曜と日曜だけ', () => {
    expect([9, 10, 11, 12].map((d) => openOn('alps', cal(5, d), { name: '合戦小屋' }))).toEqual([true, true, false, false]);
    expect(openOn('alps', on(5, 4), { name: '合戦小屋' })).toBe(true);
  });
  it('高尾と丹沢は、一年中', () => {
    for (const r of ['takao', 'tanzawa'] as const) for (const m of [1, 5, 8, 11]) expect(hutStaffed(r, on(m, 15, r))).toBe(true);
  });
  it('富士山は、表の小屋はその日付、ほかは登山道の期間', () => {
    const f = (n: string, m: number, d: number) => openOn('fuji', on(m, d, 'fuji'), hutInfo(n) ?? { name: n });
    expect(f('花小屋', 9, 15)).toBe(true); expect(f('太子館', 9, 10)).toBe(false);
    expect(f('大陽館', 6, 5)).toBe(true); expect(f('下江戸屋', 9, 1)).toBe(false);
  });
});

describe('営業期間と、コース・建物', () => {
  const T: Partial<Record<RegionId, Terrain>> = {};
  const ter = (r: RegionId) => (T[r] ??= load(r));
  it('7月15日〜9月30日は、どのコースも、毎晩開いている小屋に泊まれる計画になる', () => {
    for (const [m, d] of [[7, 15], [7, 25], [8, 20], [9, 14], [9, 30]]) {
      const t = ter('alps'), se = on(m, d);
      for (const c of coursesOf('alps')) {
        const p = seasonPlan(c, se.id);
        if (!p.nights || p.stay !== 'hut') continue;
        const r = planRoute(t, courseStops(t, c))!, huts = suggestHuts(t, r, se, p.start, p.nights, p.plan);
        expect(huts.length, `${c.id} ${m}/${d}`).toBe(p.nights);
        huts.forEach((h, n) => expect(h && hutStaffed('alps', se, hutInfo(h)!, n), `${c.id} ${m}/${d} ${n + 1} 泊目 ${h}`).toBe(true));
        expect(recommendForRoute(r, se, 'hut', p.nights).need?.closed, `${c.id} ${m}/${d}`).toBeUndefined();
      }
    }
  }, 120_000);
  it('双六小屋が閉まっている 5月は、西鎌尾根はテント場に泊まる計画と荷物になり、閉まっている小屋を知らせる', () => {
    const t = ter('alps'), se = on(5, 4), c = coursesOf('alps').find((q) => q.id === 'nishikama')!, r = planRoute(t, courseStops(t, c))!;
    expect(hutsOnRoute(t, r, se).map((q) => q.place.name)).not.toContain('双六小屋');
    expect(shutOnRoute(t, r, se, 2)).toContainEqual({ name: '双六小屋', why: '7月10日から' });
    expect(suggestHuts(t, r, se, 6, 2)).toContain(null);
    const { packing, need } = recommendForRoute(r, se, 'hut', 2);
    expect(need?.closed).toContain('双六小屋');
    expect((packing.tent ?? 0) + (packing.tentWinter ?? 0)).toBeGreaterThan(0);
  }, 60_000);
  it('閉まっている小屋は、外の机とのぼりと当たりを片づけ、テントも減る。日付が進めば出る', () => {
    const t = ter('alps');
    lay(t, 7, 8);
    const k = openKey(t), n = t.season.crowd;
    expect([openAt(t, '双六小屋'), outAt(t, '槍ヶ岳山荘')]).toEqual([false, true]);
    expect(tentCrowd(t, '双六小屋')).toBeLessThan(n * 0.5);
    layDate(t, 2);
    expect(openAt(t, '双六小屋')).toBe(true);
    expect(openKey(t)).not.toBe(k);
    expect(tentCrowd(t, '双六小屋')).toBe(n);
    lay(t, 1, 15);
    expect([openAt(t, '西穂山荘'), outAt(t, '西穂山荘'), tentCrowd(t, '双六小屋')]).toEqual([true, false, 0]);
    const seats = () => t.blds.filter((b) => b.out && b.out.hut === '槍沢ロッヂ' && bldsNear(t, b.x, b.z, 1).includes(b)).length;
    expect(t.blds.some((b) => b.out)).toBe(true);
    expect(seats()).toBe(0);
    lay(t, 8, 5);
    expect(t.blds.filter((b) => b.out).every((b) => bldsNear(t, b.x, b.z, 1).includes(b))).toBe(true);
  }, 60_000);
});
