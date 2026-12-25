// 雪と葉を日付で決めるところ：深さ（指示書の表3）、減る順、登山道の雪、切った道と竹ざお、本谷橋のない時期、葉と季節の区切り
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { applySeason, buildTerrain, heightAt, placeByName, snowAt, type Terrain } from '../src/sim/terrain.ts';
import { SEASONS, budDay, fallAt, fallsOf, grassAt, leafAt, snowTone, withDate } from '../src/sim/season.ts';
import { seasonOfDate } from '../src/sim/gpx.ts';
import { snowPathAt, snowSink } from '../src/sim/snowpath.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { planRoute } from '../src/sim/route.ts';
import { COURSES } from '../src/sim/mountains.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const on = (t: Terrain, m: number, d: number) => applySeason(t, seasonOfDate(m, d, t.region.id), undefined, { month: m, day: d });
/** まわり 80 m 四方の、雪の深さの中央値と、雪のある割合 */
const around = (t: Terrain, name: string) => {
  const p = placeByName(t, name)!, r = Math.max(1, Math.round(50 / t.cell)), v: number[] = [];
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) v.push(t.snow[(Math.round(p.z / t.cell) + b) * t.nx + Math.round(p.x / t.cell) + a]);
  v.sort((x, y) => x - y);
  return { mid: v[v.length >> 1], share: v.filter((x) => x > 0.05).length / v.length };
};
let alps: Terrain;
beforeAll(() => { alps = load('alps'); }, 60000);

describe('雪の深さ', () => {
  it('北アルプスの小屋のまわりは、日付ごとに表3の深さに近い', () => {
    // [12/30, 3/20, 5/4, 6/25, 8/5]
    const want: Record<string, number[]> = { 横尾山荘: [0.9, 1.8, 0, 0, 0], 槍沢ロッヂ: [1.2, 2.4, 0.5, 0, 0], 槍ヶ岳山荘: [0.9, 1.8, 1.7, 0, 0], 燕山荘: [0.7, 1.5, 1.2, 0, 0] };
    const got: Record<string, number[]> = Object.fromEntries(Object.keys(want).map((k) => [k, []]));
    for (const [m, d] of [[12, 30], [3, 20], [5, 4], [6, 25], [8, 5]]) { on(alps, m, d); for (const k in want) got[k].push(around(alps, k).mid); }
    for (const k in want) want[k].forEach((w, i) => expect(Math.abs(got[k][i] - w), `${k} ${i}: ${got[k][i].toFixed(2)} ← ${w}`).toBeLessThan(0.45 + w * 0.3));
  });
  it('雪のある所は、春から夏へ減っていき、秋にはほとんど残らない', () => {
    const n = [[3, 20], [5, 4], [6, 10], [6, 25], [7, 25], [9, 20]].map(([m, d]) => { on(alps, m, d); let c = 0; for (let i = 0; i < alps.snow.length; i += 3) if (alps.snow[i] > 0.05) c++; return c; });
    for (let i = 1; i < n.length; i++) expect(n[i]).toBeLessThan(n[i - 1]);
    expect(n[5]).toBeLessThan(n[0] * 0.02);
  });
  it('槍沢と涸沢の登山道は、6 月下旬にはまだ雪の上、7 月 20 日には雪がない', () => {
    for (const id of ['yarisawa', 'karasawa']) {
      const r = planRoute(alps, COURSES.find((c) => c.id === id)!.stops.map((s) => placeByName(alps, s)!))!;
      const km = () => { let L = 0; for (let i = 1; i < r.pts.length; i++) if (snowAt(alps, r.pts[i].x, r.pts[i].z) > 0.25) L += r.pts[i].s - r.pts[i - 1].s; return L / 1000; };
      on(alps, 6, 25); expect(km()).toBeGreaterThan(1);
      on(alps, 7, 20); expect(km()).toBeLessThan(0.05);
    }
  });
  it('残雪の色は、5 月の白から 7 月の灰色へ', () => {
    expect(snowTone(124)[0]).toBeGreaterThan(230); expect(snowTone(196)[0]).toBeLessThan(200); expect(snowTone(20)).toEqual([236, 240, 248]);
  });
});

describe('残雪の道', () => {
  const at = (t: Terrain, name: string) => placeByName(t, name)!;
  const find = (t: Terrain, name: string, r = 700) => { const p = at(t, name); let cut = 0, pole = 0, any = 0; for (const tr of t.trails) for (const q of tr.pts) if (Math.hypot(q.x - p.x, q.z - p.z) < r) { any++; const v = snowPathAt(t, q.x, q.z); if (v.cut) cut++; if (v.pole) pole++; } return { cut, pole, any }; };
  it('6 月の涸沢は切った道と竹ざお、5 月の合戦尾根は竹ざおだけ、8 月はどちらもない', () => {
    on(alps, 6, 10); const a = find(alps, '涸沢ヒュッテ'); expect(a.cut).toBeGreaterThan(10); expect(a.pole).toBeGreaterThanOrEqual(a.cut);
    on(alps, 5, 4); const b = find(alps, '合戦小屋'); expect(b.pole).toBeGreaterThan(10); expect(b.cut).toBe(0);
    on(alps, 8, 5); const c = find(alps, '涸沢ヒュッテ'); expect([c.cut, c.pole]).toEqual([0, 0]);
  });
  it('道ばたの物は雪の深さだけ埋まる。小屋のまわりは浅い', () => {
    on(alps, 5, 4);
    const tr = alps.trails.flatMap((q) => q.pts).find((q) => snowAt(alps, q.x, q.z) > 1.5 && alps.huts.every((h) => Math.hypot(h.x - q.x, h.z - q.z) > 40))!;
    expect(snowSink(alps, tr.x, tr.z)).toBeGreaterThan(0.8);
    const h = at(alps, '涸沢ヒュッテ'); expect(snowSink(alps, h.x, h.z)).toBeLessThanOrEqual(0.2);
  });
  it('本谷橋のない時期：雪があれば雪の上、雪がなければ河原へ下りて渡る。どちらも段差は 2 m で 1.5 m まで', () => {
    for (const [m, d, dry] of [[4, 29, false], [5, 28, true], [11, 8, true], [12, 30, false]] as const) {
      on(alps, m, d);
      const s = alps.spans.find((q) => q.name === '本谷橋')!;
      expect([m, d, !!s.off, !!s.dry]).toEqual([m, d, true, dry]);
      const h: number[] = []; for (let u = -4; u <= s.len + 3; u += 2) { const [x, z] = spanXZ(s, u, 0); h.push(heightAt(alps, x, z)); }
      for (let i = 1; i < h.length; i++) expect(Math.abs(h[i] - h[i - 1])).toBeLessThan(1.5);
      if (dry) expect(Math.min(...h)).toBeLessThan(s.y0 - 3.5); else expect(Math.min(...h)).toBeGreaterThan(s.y0 - 1.5);
    }
    on(alps, 6, 10); expect(!!alps.spans.find((q) => q.name === '本谷橋')!.off).toBe(false);
  });
});

describe('葉と季節の区切り', () => {
  it('上高地は 5/4 に芽吹き始め、6 月には茂り、11 月下旬には落ちている', () => {
    const y = 1505;
    expect(leafAt({ month: 5, day: 4 }, y).leaf).toBeLessThan(0.4);
    expect(leafAt({ month: 6, day: 10 }, y)).toMatchObject({ leaf: 1, turn: 0 });
    expect(leafAt({ month: 11, day: 22 }, y).leaf).toBeLessThan(0.1);
    expect(budDay(300)).toBe(104); expect(budDay(1500)).toBeGreaterThan(125);
  });
  it('高尾の見頃は 11 月下旬、北アルプスの稜線は 10 月はじめ', () => {
    const peak = (y: number) => { let best = 0, at = ''; for (const m of [9, 10, 11, 12]) for (let d = 1; d <= 30; d++) { const f = fallAt({ month: m, day: d }, y), v = f.turn - f.drop; if (v > best) { best = v; at = `${m}/${d}`; } } return at; };
    expect(Number(peak(500).split('/')[0])).toBe(11); expect(Number(peak(2600).split('/')[0])).toBeLessThan(11);
  });
  it('草は、冬に枯れ、春に芽ぶき、夏は緑', () => {
    expect(grassAt({ month: 8, day: 5 }, 2500)).toEqual({ green: 1, turn: 0, dead: 0 });
    expect(grassAt({ month: 4, day: 1 }, 2500).green).toBe(0);
    expect(grassAt({ month: 11, day: 20 }, 2500).dead).toBeGreaterThan(0.9);
  });
  it('季節の名前は山域ごとの日付で決まる。高尾の紅葉の休日は「秋」のまま', () => {
    expect([seasonOfDate(11, 22, 'takao'), seasonOfDate(12, 3, 'takao'), seasonOfDate(12, 20, 'takao')]).toEqual(['autumn', 'autumn', 'winter']);
    expect([seasonOfDate(11, 24, 'tanzawa'), seasonOfDate(12, 3, 'tanzawa')]).toEqual(['autumn', 'winter']);
    expect([seasonOfDate(11, 8, 'alps'), seasonOfDate(11, 25, 'alps')]).toEqual(['autumn', 'winter']);
  });
  it('秋の日付は山域ごとに違い、選んだ日付の季節は「秋」になる', () => {
    for (const id of ['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji'] as const) {
      const L = fallsOf(id).list; expect(L.length).toBeGreaterThan(1);
      for (const f of L) { const se = { ...SEASONS.autumn, ...f.def }; expect([id, se.month, se.day, seasonOfDate(se.month, se.day, id)]).toEqual([id, se.month, se.day, 'autumn']); }
    }
    expect(withDate(SEASONS.spring, { month: 5, day: 20 })).toMatchObject({ month: 5, day: 20 });
  });
});
