// 谷川岳（天神尾根・西黒尾根・肩の小屋・2 つの山頂）：地面が 5 m 標高に合い、岩・鎖・階段・木道・広場・標識が実物の場所にあること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { bareAt } from '../src/sim/bare.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { finsOf, rockMid, rocksOf } from '../src/sim/granite.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { PRACTICE } from '../src/sim/practice.ts';
import { besideXZ } from '../src/sim/routebits.ts';
import { buildTerrain, heightBase, insideHut, nearestTrail, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { wayPoint } from '../src/sim/ways.ts';
import { yardAt } from '../src/sim/yards.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/tanigawa/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const ways = (n: string) => t.ways.filter((w) => w.name.startsWith(n));
/** 区間の両端の、道の上の点 */
const ends = (n: string) => ways(n).map((w) => [wayPoint(t, w, 0), wayPoint(t, w, 1)]);
const chained = (lat: number, lon: number) => { const h = nearestTrail(t, ...xz(lat, lon)); return !!h.pt.chain; };

describe('谷川岳：天神尾根と西黒尾根', () => {
  it('道の地面は国土地理院の標高と 2.5 m 以内（前は所により約 9 m 低かった）', () => {
    for (const [la, lo, y] of [[36.827799, 138.933079, 1677.6], [36.830916, 138.930510, 1819.3], [36.831285, 138.942063, 1510.6], [36.831447, 138.940922, 1500.3], [36.832946, 138.931002, 1908.9]] as const) expect(Math.abs(heightBase(t, ...xz(la, lo)) - y), `${la},${lo}`).toBeLessThan(2.5);
    for (const [la, lo] of [[36.8279, 138.9329], [36.8315, 138.9390], [36.8238, 138.9355]] as const) expect(groundEvidence(t, ...xz(la, lo)).from, `${la},${lo}`).toContain('dem5');
  });
  it('名前のある岩は道のわきにあり、道をふさがない', () => {
    const names = rocksOf(t).map((q) => q.name);
    expect(names).toEqual(expect.arrayContaining(['天狗の留まり場', '天神ザンゲ岩', 'ザンゲ岩']));
    for (const q of rocksOf(t)) {
      const [x, z] = rockMid(t, q), d = trailDistAt(t, x, z);
      expect(d, q.name).toBeGreaterThan(1.5); expect(d, q.name).toBeLessThan(12);
      expect(finsOf(t, q).length, q.name).toBe(q.fins.length);
    }
  });
  it('天神尾根の鎖は、天狗の留まり場より下の 2 つだけ。そこから上は岩の道と階段', () => {
    for (const [la, lo] of [[36.8252, 138.93435], [36.8270, 138.9335]] as const) expect(chained(la, lo), `${la}`).toBe(true);
    for (const n of ['天神尾根の白っぽい岩の道', 'ササの中の土止めの階段', '肩の広場の下の枕木の階段']) for (const w of ways(n).filter((q) => q.s0 > 570)) for (let f = 0.05; f < 1; f += 0.1) { const p = wayPoint(t, w, f); expect(!!nearestTrail(t, p.x, p.z).pt.chain, `${n} ${f.toFixed(2)}`).toBe(false); }
  });
  it('枕木の階段は肩の広場の下に約 80 m 続き、そこだけ緑のロープが付く', () => {
    const L = ways('肩の広場の下の枕木の階段');
    const len = L.reduce((s, w) => s + w.s1 - w.s0, 0);
    expect(len).toBeGreaterThan(60); expect(len).toBeLessThan(110);
    expect(L.every((w) => w.form === 'sleeper' && w.rope === 'green')).toBe(true);
    expect(t.ways.filter((w) => w.form === 'sleeper').length).toBe(L.length);
  });
  it('西黒尾根には木道も階段も無く、鎖場はラクダの背の手前に 3 つと、ガレ沢のコルの上に 1 つ', () => {
    const ids = new Set(ways('西黒尾根').map((w) => w.trail));
    expect(ids.size).toBeGreaterThan(0);
    for (const w of t.ways) if (ids.has(w.trail)) expect(['board', 'log', 'sleeper', 'steps'], w.name).not.toContain(w.form);
    // 形を決めていない所は、急な坂に土止めの段が描かれる。登山口から肩の広場まで、すき間なく形を決めてある
    for (const id of ids) { const W = t.ways.filter((w) => w.trail === id); for (const p of t.trails.find((q) => q.id === id)!.pts) if (trailDistAt(t, p.x, p.z) < 1 && bareAt(t, p.x, p.z) < 0.3) expect(W.some((w) => p.s >= w.s0 - 4 && p.s <= w.s1 + 4), `${id} ${p.s.toFixed(0)}`).toBe(true); }
    for (const n of ['西黒尾根の1つ目', '西黒尾根の2つ目', '西黒尾根の3つ目', 'ガレ沢のコルの上の岩の溝']) {
      expect(ways(n).length, n).toBeGreaterThan(0);
      const p = wayPoint(t, ways(n)[0], 0.5); expect(!!nearestTrail(t, p.x, p.z).pt.chain, n).toBe(true);
    }
    // 下から上へ、鎖場 → ラクダの背 → ガレ沢のコル → 氷河の跡 → ザンゲ岩 → 肩の広場 の順（西へ進む）
    const lon = [...['西黒尾根の1つ目', '西黒尾根の2つ目', '西黒尾根の3つ目'].map((n) => ends(n)[0][0].x), placeByName(t, 'ラクダの背')!.x, placeByName(t, 'ガレ沢のコル')!.x, ends('氷河の跡')[0][0].x, placeByName(t, '西黒尾根の分かれ')!.x];
    for (let i = 1; i < lon.length; i++) expect(lon[i], `${i}`).toBeLessThan(lon[i - 1]);
  });
});

describe('谷川岳：肩の小屋と山頂', () => {
  it('肩の広場は砂利の平地で、植物の扱いにしない。まわりのササの斜面は入らない', () => {
    for (const [la, lo] of [[36.83310, 138.93060], [36.83295, 138.93075]] as const) { expect(bareAt(t, ...xz(la, lo)), `${la}`).toBeGreaterThan(0.6); expect(yardAt(t, ...xz(la, lo)), `${la}`).toBeGreaterThan(0.25); }
    for (const [la, lo] of [[36.83230, 138.92980], [36.83380, 138.92980], [36.8300, 138.9305]] as const) expect(bareAt(t, ...xz(la, lo)), `${la}`).toBe(0);
  });
  it('肩の小屋は 2 棟で、ケルンとトイレは建物の外にある。熊穴沢の大きな外形は建てない', () => {
    expect(t.huts.filter((h) => h.name === '谷川岳肩ノ小屋').length).toBe(1);
    const b = t.blds.find((q) => q.own === 'katahut2')!, h = t.huts.find((q) => q.name === '谷川岳肩ノ小屋')!;
    expect(Math.hypot(b.x - h.x, b.z - h.z)).toBeGreaterThan(5); expect(Math.hypot(b.x - h.x, b.z - h.z)).toBeLessThan(13);
    for (const q of t.marks!.things) if (q.kind === 'cairn' || q.kind === 'drum') expect([b, h].some((o) => insideHut(o, q.x, q.z, 0.5)), q.kind).toBe(false);
    expect(t.blds.some((q) => !q.own && Math.hypot(q.x - 4544.9, q.z - 7204.3) < 12)).toBe(false);
  });
  it('道標の行き先は現地の写真のとおり。肩の広場の東の端は、間違えやすい分岐として知らせる', () => {
    const G = guideposts(t), near = (la: number, lo: number) => { const [x, z] = xz(la, lo); return G.filter((q) => Math.hypot(q.x - x, q.z - z) < 30).flatMap((q) => q.arms.map((a) => a.name)); };
    expect(near(36.823311, 138.936034)).toEqual(expect.arrayContaining(['天神平', '谷川岳']));
    expect(near(36.820339, 138.946780)).toEqual(expect.arrayContaining(['熊穴沢小屋', '土合（田尻尾根コース）']));
    expect(near(36.836656, 138.960512)).toEqual(expect.arrayContaining(['土合駅', '一ノ倉沢', '谷川岳山頂']));
    const q = G.find((p) => p.ink === 'iron')!;
    expect(q.tricky).toBeTruthy(); expect(q.arms.map((a) => a.name).sort()).toEqual(['西黒尾根', '谷川岳山頂']);
    for (const p of G) expect(trailDistAt(t, p.x, p.z), p.id).toBeGreaterThan(0.7);
  });
  it('コースの立ち寄り先・難所の区間の名前は、どれも場所の表にある', () => {
    const R = PRACTICE.find((r) => r.id === 'tanigawa')!;
    for (const c of R.courses) for (const n of c.stops) expect(placeByName(t, n), n).toBeTruthy();
    for (const z of R.zones) for (const n of [z.from, z.to]) expect(placeByName(t, n), n).toBeTruthy();
  });
  it('確認モードの見どころは登山道のそばに立て、根拠には確かな物と推定の物がある', () => {
    const S = checkSpots(t).filter((s) => s.group.startsWith('谷川岳：'));
    expect(S.length).toBeGreaterThan(30);
    for (const s of S) expect(s.stand, s.name).toBeTruthy();
    const E = evidenceNear(t, ...xz(36.8331, 138.9302), 120, 20);
    expect(E.some((e) => e.sure === 'verified')).toBe(true); expect(E.some((e) => e.sure === 'estimated')).toBe(true);
    expect(E.map((e) => e.name)).toEqual(expect.arrayContaining(['肩の小屋', '肩の広場', '肩の広場のケルン']));
  });
});
