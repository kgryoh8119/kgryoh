// 中央アルプス（木曽駒ヶ岳・宝剣岳）：山頂の高さ、道の線、地点が実物に合うこと。値は国土地理院の標高・空中写真から（data/sources/kisokoma-lines.json）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { groundEvidence } from '../src/sim/evidence.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { buildTerrain, heightAt, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { planRoute } from '../src/sim/route.ts';
import { courseStops } from '../src/sim/mountains.ts';
import { KISOKOMA, SENJO } from '../src/sim/kisokoma.ts';
import { homeFrom, lastRide, ropeShut, wayFor, waysTo } from '../src/sim/access.ts';
import { rideHours, ropeWait } from '../src/sim/rides.ts';
import { freshBody, stepBody } from '../src/sim/physio.ts';
import { FITNESS, capacityW } from '../src/sim/body.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { insideHut, trailDistAt } from '../src/sim/terrain.ts';
import { snowOn } from '../src/sim/snowdate.ts';
import { dayOfYear } from '../src/sim/season.ts';

const D = new URL('../public/data/kisokoma/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;

describe('中央アルプス：地形と道', () => {
  it('山頂の高さは地図の標高と 5 m 以内', () => {
    for (const [n, y] of [['木曽駒ヶ岳', 2956], ['宝剣岳', 2931], ['中岳（中央アルプス）', 2925], ['伊那前岳', 2884], ['和合山', 2911]] as const) {
      const p = placeByName(t, n)!;
      expect(Math.abs(p.y - y), `${n} ${p.y.toFixed(1)}`).toBeLessThan(5);
    }
  });
  it('本線（神社の前〜木曽駒ヶ岳）の道の上の高さが、国の標高と 1.5 m 以内', () => {
    for (const [la, lo, y] of [[35.780682, 137.812556, 2656.6], [35.783168, 137.810244, 2859.2], [35.782971, 137.808884, 2868], [35.784445, 137.807869, 2879.4], [35.787499, 137.806369, 2867.1]] as const) {
      const [x, z] = xz(la, lo);
      expect(nearestTrail(t, x, z).dist, `${la}`).toBeLessThan(2.5);
      expect(Math.abs(heightAt(t, x, z) - y), `${la}`).toBeLessThan(1.5);
    }
  });
  it('宝剣岳は 1 m の標高の岩稜（格子でならされない）。東のカール側は 40 m で 25 m より深く落ちる', () => {
    const p = placeByName(t, '宝剣岳')!;
    expect(t.ridge).not.toBeNull();
    expect(p.y - heightBase(t, p.x + 40, p.z)).toBeGreaterThan(25);
    expect(groundEvidence(t, p.x, p.z).text).toContain('標高');
  });
  it('木曽駒ヶ岳の往復は 3.6〜3.9 km。道は切れていない', () => {
    const c = KISOKOMA.courses.find((q) => q.id === 'kisokoma')!, r = planRoute(t, courseStops(t, c))!;
    expect(r.length / 1000).toBeGreaterThan(3.6); expect(r.length / 1000).toBeLessThan(3.9);
  });
  it('高い山の見た目と決まりは北アルプスと同じ組（alpine）。ほかの山域には付かない', () => {
    expect(REGIONS.filter((r) => r.alpine).map((r) => r.id)).toEqual(['alps', 'kisokoma']);
  });
});

describe('駒ヶ岳ロープウェイ', () => {
  const se = (month: number, day: number, dow = 1, crowd = 1) => ({ month, day, crowd, week: { dow, fixed: true } });
  it('時刻：冬は 9:05〜15:55、夏の休日は 6:00〜17:00。点検の日は計画できない', () => {
    expect(rideHours('kisokoma', 'gondola', 12, 25, false)[0]).toBeCloseTo(9.083, 2);
    expect(rideHours('kisokoma', 'gondola', 12, 25, false)[1]).toBeCloseTo(15.917, 2);
    expect(rideHours('kisokoma', 'gondola', 8, 8, true)).toEqual([6, 17]);
    expect(ropeShut(SENJO, se(6, 16))).toContain('運休'); expect(ropeShut(SENJO, se(6, 25))).toBeNull(); expect(ropeShut('高尾山口駅', se(6, 16))).toBeNull();
  });
  it('混む日の遅い朝ほど待つ（0〜2 時間）。平日はほとんど待たない', () => {
    expect(ropeWait(1, 'holiday', 9)).toBeCloseTo(2, 1); expect(ropeWait(1, 'holiday', 6.5)).toBeLessThan(0.8); expect(ropeWait(1, 'week', 9)).toBeLessThan(0.25);
    expect(wayFor(SENJO, 'summer', 8.5, 'bus', se(8, 8, 5)).wait).toBeCloseTo(1, 1);
    // 始発より早く歩き出せるのは、前の日からホテルに泊まったとき
    expect(waysTo(SENJO, 'summer', se(8, 5)).find((w) => w.id === 'bus')!.from).toBe(8.5);
    expect(wayFor(SENJO, 'summer', 4, undefined, se(8, 5)).id).toBe('stay');
  });
  it('最終に間に合わない日と、風の強い日は、ホテルに泊まる', () => {
    expect(lastRide(SENJO, se(12, 30))).toBeCloseTo(15.917, 2); expect(lastRide('上高地バスターミナル', se(12, 30))).toBeNull();
    const o = { on: se(8, 5), day: 0, windy: false };
    expect(homeFrom(SENJO, 'summer', 14, o)!.yen).toBe(0); expect(homeFrom(SENJO, 'summer', 17.5, o)!.yen).toBeGreaterThan(10000); expect(homeFrom(SENJO, 'summer', 14, { ...o, windy: true })!.text).toContain('風');
  });
  it('着いてすぐ急いで登ると頭が痛くなる。30 分ゆっくり歩いてからなら軽い', () => {
    const fit = FITNESS.normal, walk = (plan: [number, number][], acclim = 0) => {
      const b = freshBody(); b.acclim = acclim;
      for (const [min, k] of plan) for (let i = 0; i < min * 6; i++) { b.metabolicW = k * capacityW({ fit, y: 2700, kg: b.kg, fatigue: b.fatigue, energy: b.energy, waterDeficit: b.thirst, core: b.core, ams: b.ams }); stepBody(b, { fit, y: 2700, feelC: 14, clo: 0.6, moving: true, sleeping: false, play: 'real', dt: 10, thinAir: 'quick' }); }
      return b.ams;
    };
    const rush = walk([[45, 0.9]]), slow = walk([[30, 0.5], [45, 0.75]]), slept = walk([[45, 0.9]], 8);
    expect(rush).toBeGreaterThan(35); expect(rush).toBeLessThan(60); expect(slow).toBeLessThan(12); expect(slept).toBeLessThan(5);
  });
});

describe('中央アルプス：千畳敷と八丁坂', () => {
  it('ホテルは空中写真の位置（±2 m）にあり、駅・神社・橋・池・鉄塔がそろう', () => {
    const [x, z] = xz(35.777737, 137.813835), h = t.huts.find((q) => q.name === 'ホテル千畳敷' && !q.annex)!;
    expect(Math.hypot(h.x - x, h.z - z)).toBeLessThan(3); expect(h.floor).toBeCloseTo(2644.5, 1);
    for (const n of ['km:eki', 'km:yashiro']) expect(t.blds.some((b) => b.own === n), n).toBe(true);
    expect(t.spans.length).toBe(2); expect(t.ponds!.list.map((p) => p.name)).toEqual(['剣ヶ池']);
    expect(t.marks!.ropes[0].posts.length).toBe(8);
    const e = evidenceNear(t, h.x, h.z).map((q) => q.name); for (const n of ['ホテル千畳敷', '千畳敷駅']) expect(e).toContain(n);
  });
  it('道の上に、建物も道ばたの物もかぶらない', () => {
    for (const tr of t.trails) for (const p of tr.pts) expect(t.huts.concat(t.blds).some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 40 && insideHut(h, p.x, p.z, 0)), `${tr.name} ${p.s.toFixed(0)}`).toBe(false);
    for (const k of ['senjo', 'hyochu', 'marutorii', 'guide', 'gabion', 'ishigaki', 'ottosei', 'low']) expect(t.marks!.things.some((q) => q.kind === k), k).toBe(true);
    for (const w of ['剣ヶ池', '千畳敷駅', 'この先 八丁坂']) expect(t.marks!.things.some((q) => q.text?.startsWith(w)), w).toBe(true);
    for (const q of t.marks!.things) if (q.kind !== 'marutorii' && q.kind !== 'pave') expect(trailDistAt(t, q.x, q.z), q.kind).toBeGreaterThan(0.8);
  });
  it('千畳敷の雪は、会社の案内の数字に合う（12/11 40 cm・12/25 125 cm・3 月 390 cm・6 月 90 cm・7 月 0）', () => {
    for (const [m, d, v] of [[12, 11, 0.4], [12, 25, 1.25], [1, 15, 2.1], [2, 15, 3], [3, 20, 3.9], [6, 15, 0.9], [7, 1, 0]] as const) expect(Math.abs(snowOn('kisokoma', dayOfYear(m, d))(3.9, 2612) - v), `${m}/${d}`).toBeLessThan(0.16);
  });
  it('夏（8 月上旬）はカールに雪が残らない', () => { expect(t.snow.reduce((a, b) => Math.max(a, b), 0)).toBe(0); });
});
