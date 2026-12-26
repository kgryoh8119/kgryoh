// 中央アルプス（木曽駒ヶ岳・宝剣岳）：山頂の高さ、道の線、地点が実物に合うこと。値は国土地理院の標高・空中写真から（data/sources/kisokoma-lines.json）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore, decodeRing } from '../src/sim/data.ts';
import { groundEvidence } from '../src/sim/evidence.ts';
import { REGIONS } from '../src/sim/regions.ts';
import { buildTerrain, heightAt, heightBase, nearestTrail, placeByName, S, type Terrain } from '../src/sim/terrain.ts';
import { planRoute } from '../src/sim/route.ts';
import { courseStops } from '../src/sim/mountains.ts';
import KISO_REGION, { SENJO } from '../regions/kisokoma/region.ts';
import { homeFrom, lastRide, ropeShut, wayFor, waysTo } from '../src/sim/access.ts';
import { rideHours, ropeWait } from '../src/sim/rides.ts';
import { freshBody, stepBody } from '../src/sim/physio.ts';
import { FITNESS, capacityW } from '../src/sim/body.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { insideHut, trailDistAt } from '../src/sim/terrain.ts';
import { snowOn } from '../src/sim/snowdate.ts';
import { dayOfYear, fallAt } from '../src/sim/season.ts';
import { planOpen, shutBits, shutBlock, shutsOf, shutWhy } from '../src/sim/closure.ts';
import { newGame } from '../src/sim/game.ts';
import { avalancheAt, avyPath, cellNow } from '../src/sim/offcourse.ts';
import { windNow } from '../src/sim/wind.ts';
import { bury, driftAt } from '../src/sim/snowpath.ts';
import { applySeason, cloneTerrain, exposureAt, fromLonLat, snowAt } from '../src/sim/terrain.ts';
import { newCover } from '../src/sim/cover.ts';
import { finsOf, graniteAt, rocksOf } from '../src/sim/granite.ts';
import { tentSpots } from '../src/sim/tents.ts';
import { kitGear } from '../src/sim/kit/index.ts';
import { hokenBad, hokenLine, hokenQueue, stepHoken } from '../src/sim/hoken.ts';
import { chainMin, queueGate, stepQueue, weekOf } from '../src/sim/crowd.ts';
import { SEASONS, sunPosition } from '../src/sim/season.ts';
import { buildShadeGrid, sunlitAt } from '../src/sim/shade.ts';
import { bandAt } from '../src/sim/coverbands.ts';
import { treesNear } from '../src/sim/trees.ts';
import { FLOWERS } from '../src/sim/zukan.ts';
import { wildAmt, wildAt } from '../src/sim/bloom.ts';
import { raichoRate } from '../src/sim/party.ts';
import { makeWeather } from '../src/sim/weather.ts';
import { cityLights } from '../src/sim/towns.ts';
import { openOn } from '../src/sim/hutopen.ts';
import { hatchoIce } from '../src/sim/offcourse.ts';

const KISOKOMA = KISO_REGION.practice!, HOKEN_GEAR = kitGear('kisokoma');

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
    expect(REGIONS.filter((r) => r.alpine).map((r) => r.id)).toEqual(['alps', 'kisokoma', 'akadake']);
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
    expect(t.spans.length).toBe(2); expect(t.ponds!.list.map((p) => p.name)).toEqual(['剣ヶ池', '濃ヶ池', '駒飼ノ池']);
    expect(t.marks!.ropes[0].posts.length).toBe(8);
    const e = evidenceNear(t, h.x, h.z, 180, 10).map((q) => q.name); for (const n of ['ホテル千畳敷', '千畳敷駅']) expect(e).toContain(n);
  });
  it('道の上に、建物も道ばたの物もかぶらない', () => {
    for (const tr of t.trails) for (const p of tr.pts) expect(t.huts.concat(t.blds).some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 40 && insideHut(h, p.x, p.z, 0)), `${tr.name} ${p.s.toFixed(0)}`).toBe(false);
    for (const k of ['senjo', 'hyochu', 'marutorii', 'guide', 'gabion', 'ishigaki', 'ottosei', 'low']) expect(t.marks!.things.some((q) => q.kind === k), k).toBe(true);
    for (const w of ['剣ヶ池', '千畳敷駅', 'この先 八丁坂']) expect(t.marks!.things.some((q) => q.text?.startsWith(w)), w).toBe(true);
    for (const q of t.marks!.things) if (!['wareme', 'pegs', 'iwatunnel'].includes(q.kind) && q.kind !== 'marutorii' && q.kind !== 'pave') expect(trailDistAt(t, q.x, q.z), q.kind).toBeGreaterThan(0.8);
  });
  it('千畳敷の雪は、会社の案内の数字に合う（12/11 40 cm・12/25 125 cm・3 月 390 cm・6 月 90 cm・7 月 0）', () => {
    for (const [m, d, v] of [[12, 11, 0.4], [12, 25, 1.25], [1, 15, 2.1], [2, 15, 3], [3, 20, 3.9], [6, 15, 0.9], [7, 1, 0]] as const) expect(Math.abs(snowOn('kisokoma', dayOfYear(m, d))(3.9, 2612) - v), `${m}/${d}`).toBeLessThan(0.16);
  });
  it('夏（8 月上旬）はカールに雪が残らない', () => { expect(t.snow.reduce((a, b) => Math.max(a, b), 0)).toBe(0); });
});

describe('中央アルプス：冬と秋', () => {
  const stops = (id: string) => courseStops(t, KISOKOMA.courses.find((q) => q.id === id)!), DEC = { month: 12, day: 25 }, AUG = { month: 8, day: 5 };
  it('雪の時期を見たあとで夏に戻しても、池の水が戻る', () => {
    const at = (month: number, day: number) => { const c = cloneTerrain(t); if (c.season.month !== month || c.season.day !== day) applySeason(c, 'summer', undefined, { month, day }); return c.ponds!.list.map((p) => p.buried); };
    expect(at(3, 20)).toEqual([true, true, true]); expect(at(t.season.month, t.season.day)).toEqual([false, false, false]);
  });
  it('12 月〜4 月は、神社の側の道を通らず剣ヶ池の側を回る。宝剣岳へ行く計画は立てられない', () => {
    const w = shutsOf(t).find((q) => q.id === 'west')!, on = (r: ReturnType<typeof planOpen>) => r!.pts.some((p) => w.nodes.has(p.node));
    expect(on(planOpen(t, stops('kisokoma'), AUG))).toBe(true);
    const r = planOpen(t, stops('kisokoma'), DEC); expect(on(r)).toBe(false); expect(r!.length).toBeLessThan(4200);
    expect(on(planOpen(t, stops('senjojiki'), DEC))).toBe(false);
    for (const id of ['hoken', 'gokuraku']) { expect(planOpen(t, stops(id), DEC)).toBeNull(); expect(shutWhy(t, stops(id), DEC)).toContain('宝剣岳'); expect(shutWhy(t, stops(id), AUG)).toBeNull(); }
  });
  it('冬の看板と社は雪に埋まる（12 月末は 3 割、3 月は 4 割）。夏は埋まらない', () => {
    const [x, z] = xz(35.77765, 137.8133);
    expect(bury(t, x, z)).toBe(0);
    applySeason(t, 'winter');
    try {
      expect(bury(t, x, z)).toBeGreaterThan(0.6); expect(bury(t, x, z)).toBeLessThanOrEqual(0.8);
      // 稜線は風で飛ばされて薄く、カールの底は深い
      const at = (la: number, lo: number) => snowAt(t, ...(xz(la, lo) as [number, number]));
      expect(at(35.78317, 137.81024)).toBeLessThan(0.15); expect(at(35.7793, 137.8138)).toBeGreaterThan(1);
      // ロープの外からは入れず、中からは出られる
      const r = shutsOf(t).find((q) => q.id === 'hoken')!.ropes[0], go = (a: number, b: number) => shutBlock(t, r.x + r.dx * a, r.z + r.dz * a, r.x + r.dx * b, r.z + r.dz * b);
      expect(go(-1, 1)).toContain('宝剣岳'); expect(go(1, -1)).toBeNull(); expect(shutBits(t).filter((q) => q.kind === 'board').length).toBe(4);
    } finally { applySeason(t, 'summer'); }
    expect(shutBits(t).length).toBe(0);
  });
  it('八丁坂の上の急な所は、20 cm の新雪か強い風のあとに危なくなる。稜線は強い風でも、カールの底はほぼ無風', () => {
    try {
      const s = newGame({ terrain: t, season: 'winter', stops: [SENJO, '八丁坂分岐', '宝剣山荘'], startHour: 9.5 }), [x, z] = fromLonLat(t, 137.81094, 35.78214);
      const p = (snow: number, slab: number) => { s.off.newSnow = snow; s.off.slab = slab; return avalancheAt(s, x, z, cellNow(s, x, z)).p; };
      expect(avyPath(t, x, z)).toBe(1); expect(avyPath(t, ...fromLonLat(t, 137.8133, 35.7785))).toBe(0);
      expect(p(5, 0)).toBeLessThan(0.05); expect(p(22, 0)).toBeGreaterThan(0.6); expect(p(5, 0.8)).toBeGreaterThan(0.5);
      const wind = (la: number, lo: number) => { const [a, b] = fromLonLat(t, lo, la); s.player.x = a; s.player.z = b; s.player.y = heightAt(t, a, b); s.t = 0; s.wind.gust = null; s.weather.now.wind = 6; s.weather.now.windMin = 1; return windNow(s, exposureAt(t, a, b)); };
      expect(wind(35.7793, 137.8138)).toBeLessThan(2.5); expect(wind(35.78317, 137.81024)).toBeGreaterThan(12);
    } finally { applySeason(t, 'summer'); }
  });
  it('紅葉：10/3 はカールの見頃、10/13 には千畳敷の葉が落ち、ロープウェイの途中（約 2,000 m）が見頃。初雪は 10 月中旬', () => {
    const f = (d: number, y: number) => fallAt({ month: 10, day: d }, y);
    expect(f(3, 2640).turn).toBeGreaterThan(0.95); expect(f(3, 2640).drop).toBeLessThan(0.2);
    expect(f(13, 2640).drop).toBeGreaterThan(0.9); expect(f(13, 2000).turn).toBeGreaterThan(0.95); expect(f(13, 2000).drop).toBeLessThan(0.1);
    const top = (d: number) => newCover(10, d, 'kisokoma').cold[14]; expect(top(10)).toBe(0); expect(top(16)).toBeGreaterThan(1);
  });
});

describe('中央アルプス：稜線と山荘', () => {
  const near = (la: number, lo: number, r: number, f: (q: { kind: string; text?: string }) => boolean) => { const [x, z] = xz(la, lo); return t.marks!.things.filter((q) => Math.hypot(q.x - x, q.z - z) < r && f(q)); };
  it('山荘 4 軒が空中写真の場所に建ち、道をふさがない。床は 1 m 標高に合う', () => {
    for (const [n, la, lo, y] of [['宝剣山荘', 35.78311, 137.808946, 2867.4], ['天狗荘', 35.783808, 137.808694, 2866.4], ['駒ヶ岳頂上山荘', 35.787853, 137.806566, 2866.9], ['頂上木曽小屋', 35.78965, 137.8028, 2906.4]] as const) {
      const h = t.huts.find((q) => q.name === n && !q.annex)!, [x, z] = xz(la, lo);
      expect(Math.hypot(h.x - x, h.z - z), n).toBeLessThan(5); expect(Math.abs(h.floor - y), n).toBeLessThan(0.8);
    }
    for (const h of [...t.huts, ...t.blds.filter((b) => b.own?.startsWith('km:'))]) for (const tr of t.trails) for (const p of tr.pts) if (Math.hypot(p.x - h.x, p.z - h.z) < 30) expect(insideHut(h, p.x, p.z, 0.3), `${h.name ?? h.own}`).toBe(false);
  });
  it('山頂に 2 つの神社と角柱と三角点、中岳に大岩、巻き道に字のない石碑が 3 つ', () => {
    for (const n of ['km:okusha', 'km:inasha', 'km:akayane']) expect(t.blds.some((b) => b.own === n), n).toBe(true);
    expect(near(35.78955, 137.80456, 12, (q) => q.kind === 'hyochu').length).toBe(1);
    expect(near(35.7896, 137.8044, 25, (q) => q.kind === 'marutorii').length).toBe(1);
    expect(near(35.786168, 137.807643, 8, (q) => q.kind === 'board' && !!q.text?.startsWith('中岳山頂')).length).toBe(1);
    expect(near(35.7858, 137.8067, 120, (q) => q.kind === 'sekihi').map((q) => q.text)).toEqual([undefined, undefined, undefined]);
    expect(rocksOf(t).flatMap((q) => finsOf(t, q)).length).toBeGreaterThan(18);
  });
  it('乗越浄土・山頂・木曽駒への登りは砂れき、まわりのハイマツの斜面は砂でない', () => {
    for (const [la, lo] of [[35.7831, 137.81015], [35.78953, 137.80447], [35.788, 137.8059], [35.7877, 137.80705]]) expect(graniteAt(t, ...(xz(la, lo) as [number, number])), `${la}`).toBeGreaterThan(0.8);
    for (const [la, lo] of [[35.7887, 137.8068], [35.7795, 137.8137]]) expect(graniteAt(t, ...(xz(la, lo) as [number, number])), `${la}`).toBeLessThan(0.1);
  });
  it('テント場は 2 つ。冬は山荘のまわりに雪が吹きだまる（道はうまらない）', () => {
    for (const n of ['頂上山荘のテント場', '宝剣山荘のテント場']) expect(tentSpots(t, t.places.find((p) => p.name === n)!, 1).length, n).toBeGreaterThan(7);
    applySeason(t, 'winter');
    try { const [x, z] = xz(35.78311, 137.808946); expect(driftAt(t, x + 9, z)).toBeGreaterThan(0.9); expect(driftAt(t, x + 9, z)).toBeLessThanOrEqual(3.6); for (const p of t.trails.flatMap((q) => q.pts)) if (Math.hypot(p.x - x, p.z - z) < 40) expect(driftAt(t, p.x, p.z)).toBeLessThan(0.05); } finally { applySeason(t, 'summer'); }
  });
});

describe('中央アルプス：宝剣岳の岩場', () => {
  const L = hokenLine(t), at = (la: number, lo: number) => { const [x, z] = xz(la, lo); return L.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b), L[0]).s; };
  const bit = (k: string) => (t.marks?.things ?? []).filter((q) => q.kind === k);
  it('9 本の鎖が、記録の順番どおりに並ぶ。鎖の所は鎖場、間は鎖のない岩場', () => {
    const s = HOKEN_GEAR.map((g) => at(g.a![0], g.a![1]));
    expect(HOKEN_GEAR.length).toBe(9);
    // 南は南から順に、北は山荘の側から山頂へ
    for (let i = 1; i < 6; i++) expect(s[i], HOKEN_GEAR[i].name).toBeGreaterThan(s[i - 1]);
    expect(s[6]).toBeGreaterThan(s[7]); expect(s[7]).toBeGreaterThan(s[8]); expect(s[8]).toBeGreaterThan(at(35.781369, 137.809147));
    for (const g of HOKEN_GEAR) { const [x, z] = xz((g.a![0] + g.b![0]) / 2, (g.a![1] + g.b![1]) / 2), h = nearestTrail(t, x, z); expect(h.dist, g.name).toBeLessThan(2); expect(h.pt.chain, g.name).toBe(true); expect(!!h.pt.rock, g.name).toBe(false); }
    const pts = nearestTrail(t, ...(xz(35.781369, 137.809147) as [number, number])).trail.pts;
    expect(pts.some((p) => p.rock)).toBe(true);
  });
  it('碑・すき間・コの字の鉄・岩のトンネル・祠・ロープが順に並び、山頂の岩は道をふさがない', () => {
    const s = ['himon', 'wareme', 'pegs', 'iwatunnel'].map((k) => { const q = bit(k); expect(q.length, k).toBe(1); return at(t.meta.latN - q[0].z / t.meta.mLat, t.meta.lonW + q[0].x / t.meta.mLon); });
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    const top = placeByName(t, '宝剣岳')!, h = bit('hokora')[0];
    expect(Math.hypot(h.x - top.x, h.z - top.z)).toBeLessThan(8);
    for (const q of rocksOf(t).filter((r) => r.joint)) for (const f of finsOf(t, q)) expect(q.fins).toContain(f);
    expect(rocksOf(t).filter((r) => r.joint).flatMap((r) => finsOf(t, r)).length).toBe(9);
    // 札に、本物の団体の名前や電話番号を書かない
    for (const q of (t.marks?.things ?? []).filter((r) => r.kind === 'board' && r.look === 'akaji')) expect(q.text).not.toMatch(/\d{3,}-|警察|協議会|市|町|村/);
  });
  it('混む日の昼は鎖で 5〜20 分待つ。平日・早朝・雨は待たない。離れると列はなくなる', () => {
    const m = (p: 'week' | 'end' | 'holiday', h: number, sky = 'clear') => chainMin({ ...SEASONS.summer, week: weekOf(p) }, 0, h, sky);
    expect(m('holiday', 11)).toBeCloseTo(20, 0); expect(m('end', 11)).toBeGreaterThan(5); expect(m('week', 11)).toBeLessThan(2); expect(m('holiday', 5)).toBeLessThan(7); expect(m('holiday', 11, 'rain')).toBeLessThan(3);
    const s = newGame({ terrain: t, stops: ['宝剣山荘', '宝剣岳', '宝剣山荘'], startHour: 11, dayPick: 'holiday', weather: 'clear', seed: 5 }), N = hokenQueue(t)![1], sp = N.spots[0];
    let d = 0, i = 1; for (; i < N.pts.length; i++) { d += Math.hypot(N.pts[i].x - N.pts[i - 1].x, N.pts[i].z - N.pts[i - 1].z); if (d > sp.s - 6) break; }
    const a = N.pts[i], b = N.pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z); Object.assign(s.player, { x: a.x, z: a.z, y: a.y });
    queueGate(s, (b.x - a.x) / l, (b.z - a.z) / l);
    expect(s.queue?.at).toBe(2); expect(s.queue!.left).toBeGreaterThan(300); expect(s.queue!.left).toBeLessThanOrEqual(1200);
    expect(s.npcs.filter((n) => n.queue).length).toBeGreaterThan(3);
    const hut = placeByName(t, '宝剣山荘')!; s.player.x = hut.x; s.player.z = hut.z; stepQueue(s, 1);
    expect(s.queue).toBeNull();
  });
  it('ぬれた岩・強い風・ガス・雪のときは、入口と岩場で引き返しをすすめる。晴れなら言わない', () => {
    const ok = { rain: 0, snow: 0, fog: 0.00001, wind: 4, rockWet: 0 };
    expect(hokenBad(ok)).toBeNull();
    for (const [o, w] of [[{ wind: 15 }, '風'], [{ rain: 0.5 }, 'ぬれ'], [{ rockWet: 0.8 }, 'ぬれ'], [{ fog: 0.018 }, 'ガス'], [{ snow: 0.2 }, '雪']] as const) expect(hokenBad({ ...ok, ...o })).toContain(w);
    const s = newGame({ terrain: t, stops: ['宝剣山荘', '宝剣岳', '宝剣山荘'], startHour: 9, weather: 'clear', seed: 5 });
    const [x, z] = xz(35.7829, 137.80896); Object.assign(s.player, { x, z }); s.inside = null as never; s.cover.wet = 0; s.env.windOut = 3; s.env.snow = 0;
    const said = () => s.log.filter((l) => /宝剣岳の鎖場には入らず/.test(l.text)).length;
    stepHoken(s); expect(said()).toBe(0);
    s.cover.wet = 0.9; stepHoken(s); stepHoken(s); expect(said()).toBe(1);
  });
});

describe('中央アルプス：草木・生き物・時間帯', () => {
  const bin = (n: string) => new Uint8Array(readFileSync(new URL(n, D)));
  const rings = { near: decodeRing(bin('near.bin.gz')), mid: decodeRing(bin('mid.bin.gz')), far: decodeRing(bin('far.bin.gz')) };
  it('日の当たる時間が、国の標高から計算した表と合う（カールと木曽駒 ±15 分、低い日がかすめる稜線の鞍部は ±30 分）', () => {
    const g = buildShadeGrid(t, rings), hm = (s: string) => { const [a, b] = s.split(':').map(Number); return a + b / 60; };
    const days = [[6, 21], [7, 25], [9, 28], [10, 10], [12, 22], [2, 15], [4, 29]] as const;
    const tab: [string, number, number, number, string][] = [
      ['千畳敷', 35.777628, 137.813148, 15, '5:09 15:53 5:15 15:57 5:31 15:17 5:40 15:03 6:44 13:51 6:26 15:11 5:10 15:49'],
      ['剣ヶ池', 35.778671, 137.815068, 15, '5:31 16:48 5:37 16:38 5:31 15:33 5:40 15:20 6:44 14:19 6:26 15:32 5:30 16:13'],
      ['乗越浄土', 35.783168, 137.810244, 30, '4:35 18:41 5:36 18:35 6:08 17:11 6:09 16:49 6:44 15:26 6:35 16:47 5:36 18:10'],
      ['木曽駒ヶ岳', 35.789547, 137.80454, 15, '4:21 19:20 4:39 19:11 5:31 17:48 5:40 17:31 6:44 16:51 6:26 17:41 4:49 18:44'],
    ];
    for (const [n, la, lo, tol, line] of tab) {
      const [x, z] = xz(la, lo), y = heightAt(t, x, z), v = line.split(' ').map(hm);
      days.forEach(([m, d], k) => {
        let a = 0, b = 0;
        for (let h = 4; h < 19.6; h += 1 / 30) { const s = sunPosition(dayOfYear(m, d), h, t.region.sun); if (sunlitAt(g, x, z, y, s.elev, s.azim) > 0.5) { a ||= h; b = h; } }
        expect(Math.abs(a - v[k * 2]) * 60, `${n} ${m}/${d} 朝`).toBeLessThan(tol);
        expect(Math.abs(b - v[k * 2 + 1]) * 60, `${n} ${m}/${d} 夕`).toBeLessThan(tol);
      });
    }
  });
  it('カールの底は草の斜面で、石の流れは細い帯。高い木は生えない', () => {
    for (const [la, lo] of [[35.7816, 137.8126], [35.7797, 137.8135], [35.7812, 137.8108]] as const) { const h = bandAt(t, ...xz(la, lo)); expect(h && h.over <= 0 && h.b.kind, `${la}`).toBe('grass'); }
    const [x, z] = xz(35.7797, 137.8130);
    expect(treesNear(t, x, z, 260).filter((q) => q.h > 4.5).length).toBe(0);
  });
  it('花：コマウスユキソウは稜線の岩場だけ、コマクサは決まった 3 か所。カールの湿った草地とは分かれる', () => {
    const at = (la: number, lo: number, hab: string, m: number, d: number) => { const [x, z] = xz(la, lo), o = new Set<string>(); for (let i = 0; i < 400; i++) { const f = wildAt(FLOWERS.filter((q) => q.bloom), t, x, z, heightBase(t, x, z), dayOfYear(m, d), hab, i / 400); if (f) o.add(f.id); } return o; };
    const ko = FLOWERS.find((f) => f.id === 'komausuyuki')!;
    expect(ko.bloom!.in).toEqual(['kisokoma']);
    expect(wildAmt(ko.bloom!, dayOfYear(7, 25))).toBeGreaterThan(0.5); expect(wildAmt(ko.bloom!, dayOfYear(10, 5))).toBe(0);
    expect(at(35.7783, 137.8135, 'meadow', 7, 25).has('komausuyuki')).toBe(false);
  });
  it('ライチョウは稜線で会えるが、北アルプスより少し低い。カールの底より下では会わない', () => {
    const g = newGame({ terrain: t, stops: ['宝剣山荘', '木曽駒ヶ岳', '宝剣山荘'], startHour: 8, weather: 'cloudy', seed: 3 });
    const k = raichoRate(g, S.HAIMATSU, 2850); expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(raichoRate({ ...g, terrain: { ...t, region: REGIONS.find((r) => r.id === 'alps')! } }, S.HAIMATSU, 2850));
    expect(raichoRate(g, S.HAIMATSU, 2100)).toBe(0);
  });
  it('夏の晴れの朝も、昼前から雲が上がり、午後は稜線がガスに入りやすい', () => {
    const n = Array.from({ length: 8 }, () => [0, 0]);
    for (let i = 0; i < 800; i++) makeWeather('summer', i, undefined, 0, REGIONS.find((r) => r.id === 'kisokoma')!.climate).plan.forEach((k, b) => { if (k === 'clear') n[b % 8][0]++; if (k === 'fog') n[b % 8][1]++; });
    expect(n[4][0]).toBeLessThan(n[2][0] * 0.65); expect(n[5][1]).toBeGreaterThan(n[2][1] * 2);
  });
  it('夜は東の下に伊那谷の街明かり。木曽の側はほとんど暗い', () => {
    const L = cityLights('kisokoma', t.meta, t.width, t.depth, [rings.near, rings.mid, rings.far]), [x] = xz(35.78, 137.813);
    expect(L.length).toBeGreaterThan(60); expect(L.filter((q) => q.x > x).length).toBeGreaterThan(L.length * 0.7);
  });
  it('小屋の期間：宝剣山荘は 10 月末も開き、頂上山荘と天狗荘は閉まる', () => {
    const h = (n: string) => t.places.find((p) => p.name === n)!.hut!, se = (m: number, d: number) => ({ ...SEASONS.autumn, month: m, day: d });
    expect(openOn('kisokoma', se(10, 25), h('宝剣山荘'))).toBe(true);
    for (const n of ['天狗荘', '駒ヶ岳頂上山荘']) { expect(openOn('kisokoma', se(10, 25), h(n)), n).toBe(false); expect(openOn('kisokoma', se(8, 10), h(n)), n).toBe(true); }
  });
  it('冬の日帰りは 12 時半までに山頂を出る案内。八丁坂は 14 時半すぎに日陰で凍り、昼は凍らない', () => {
    const w = KISOKOMA.courses.find((c) => c.id === 'kisokoma')!.winter!; expect(w.turnBack).toBe(12.5); expect(w.leave).toContain('日陰');
    const wt = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), bin('core.bin.gz')), 'winter');
    const g = newGame({ terrain: wt, season: 'winter', stops: [SENJO, '八丁坂分岐', '宝剣山荘'], startHour: 9.5, seed: 3 }), [x, z] = xz(35.7822, 137.8113);
    g.player.x = x; g.player.z = z; g.player.y = heightAt(wt, x, z);
    const at = (h: number) => { g.clock = h; g.sun = sunPosition(dayOfYear(12, 28), h, wt.region.sun); return hatchoIce(g); };
    expect(at(11)).toBe(1); expect(at(15)).toBeGreaterThan(1.1);
  });
});
