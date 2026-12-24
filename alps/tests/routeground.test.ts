// 2 つのルート（上高地〜槍ヶ岳の槍沢、大倉〜塔ノ岳）の道ぞいの地面・橋・小屋が、国土地理院の 1 m 標高（DEM1A）で測った高さに合っていること
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { buildTerrain, heightAt, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';

const load = (id: string): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const T: Record<string, Terrain> = {};
beforeAll(() => { for (const id of ['alps', 'tanzawa']) T[id] = load(id); }, 60_000);
const xz = (t: Terrain, lat: number, lon: number) => [(lon - t.meta.lonW) * t.meta.mLon, (t.meta.latN - lat) * t.meta.mLat] as const;

/** 前の道の線の上の点（緯度・経度）と、そこの 1 m 標高 */
const AT: [string, number, number, number][] = [
  ['tanzawa', 35.411741, 139.161823, 436.8], ['tanzawa', 35.422663, 139.164409, 734.3], ['tanzawa', 35.427727, 139.166624, 841.7], ['tanzawa', 35.428647, 139.165481, 892.7],
  ['tanzawa', 35.432041, 139.163757, 928.7], ['tanzawa', 35.438572, 139.162616, 1041.1],
  ['alps', 36.299807, 137.699686, 1635.3], ['alps', 36.316731, 137.688619, 1749.6], ['alps', 36.319865, 137.681141, 1868.3], ['alps', 36.331571, 137.669198, 2115], ['alps', 36.335876, 137.652338, 2712.6],
];

describe('道ぞいの地面', () => {
  it('測った点で、1 m 標高と 1.5 m 以内（前は最大 9 m 高かった）', () => {
    for (const [id, la, lo, y] of AT) expect(Math.abs(heightBase(T[id], ...xz(T[id], la, lo)) - y), `${id} ${la},${lo}`).toBeLessThan(1.5);
  });
  it('道の上の高さは、細かい標高と 1.5 m 以内（橋の上を除く）、まん中は 0.3 m 以内', () => {
    for (const id of ['alps', 'tanzawa']) {
      const t = T[id], d: number[] = [];
      expect(t.way).toBeTruthy();
      for (const [i, la, lo, y] of AT) if (i === id) {
        // 道は、測った段の線へ寄せてある
        const n = nearestTrail(t, ...xz(t, la, lo));
        expect(n.dist, `${la},${lo}`).toBeLessThan(12.5);
        d.push(Math.abs(heightAt(t, n.pt.x, n.pt.z) - heightBase(t, n.pt.x, n.pt.z)));
        expect(Math.abs(n.pt.y - y), `${la},${lo}`).toBeLessThan(6);
      }
      expect(d.sort((a, b) => a - b)[d.length >> 1]).toBeLessThan(0.3);
    }
  });
  it('確認モードの「地形の根拠」が、道ぞいでは 1 m 標高になる', () => {
    for (const [id, la, lo] of AT) expect(groundEvidence(T[id], ...xz(T[id], la, lo)).from[0], `${la},${lo}`).toBe('dem1');
    expect(groundEvidence(T.tanzawa, 200, 200).from[0]).toBe('dem10');
  });
});

describe('橋と小屋の高さ', () => {
  it('一ノ俣橋 1706.3 m、二ノ俣橋 1708 m、槍見沢の橋は沢の筋（±10 m）', () => {
    const t = T.alps, S = (n: string) => t.spans.find((s) => s.name === n)!;
    expect(Math.abs(S('一ノ俣橋').y0 - 1706.3)).toBeLessThan(0.3);
    expect(Math.abs(S('二ノ俣橋').y0 - 1708)).toBeLessThan(0.4);
    const [x, z] = xz(t, 36.310137, 137.700786), s = S('槍見沢の橋');
    expect(Math.hypot(s.x + (s.dx * s.len) / 2 - x, s.z + (s.dz * s.len) / 2 - z)).toBeLessThan(10);
  });
  it('やせた鞍部の橋は、尾根のいちばん低い所（±8 m）', () => {
    const t = T.tanzawa, s = t.spans.find((q) => q.name === 'やせた鞍部の橋')!, [x, z] = xz(t, 35.449446, 139.161311);
    expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(8);
    expect(Math.abs(s.y0 - 1358.4)).toBeLessThan(1.5);
  });
  it('小屋の床は、測った地面より 0〜0.8 m 高い（浮かない・埋まらない）', () => {
    const f: [string, string, number][] = [['tanzawa', '駒止茶屋', 894.9], ['tanzawa', '堀山の家', 947], ['tanzawa', '花立山荘', 1302.1]];
    for (const [id, n, y] of f) { const h = T[id].huts.find((q) => q.name === n)!; expect(h.floor! - y, n).toBeGreaterThan(-0.05); expect(h.floor! - y, n).toBeLessThan(0.85); }
    const b = T.alps.blds.find((q) => q.own === 'babahut')!;
    expect(Math.abs(b.floor! - 1996.6)).toBeLessThan(0.3);
  });
});

describe('根拠の文', () => {
  it('測って確かめた所は「確かめた」、残りは推定と書いてある', () => {
    const near = (id: string, la: number, lo: number) => evidenceNear(T[id], ...xz(T[id], la, lo), 60, 12);
    const pick = (id: string, la: number, lo: number, re: RegExp) => near(id, la, lo).find((e) => re.test(e.name + e.text))!;
    for (const [id, la, lo, re] of [
      ['alps', 36.310137, 137.700786, /槍見沢の橋/], ['alps', 36.3145, 137.6986, /一ノ俣橋/], ['tanzawa', 35.449446, 139.161311, /やせた鞍部の橋/],
      ['tanzawa', 35.447879, 139.161729, /花立ノ頭の木道/], ['tanzawa', 35.4449, 139.16263, /花立の階段/],
    ] as const) { const e = pick(id, la, lo, re); expect(e, String(re)).toBeTruthy(); expect(e.sure, e.name).toBe('verified'); expect(e.text).toMatch(/推定/); expect(e.from.some((q) => q === 'dem1' || q === 'dem5' || q === 'photo'), e.name).toBe(true); }
    const k = placeByName(T.tanzawa, '駒止茶屋')!;
    expect(evidenceNear(T.tanzawa, k.x, k.z, 40, 9).some((e) => e.sure === 'verified' && /2 階建て/.test(e.text))).toBe(true);
  });
});
