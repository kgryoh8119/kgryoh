// 森と道のまわり：道に沿った植生の帯（指示書「森と道のまわり」の 7 章）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeCore } from '../src/sim/data.ts';
import { planRoute } from '../src/sim/route.ts';
import { S, buildTerrain, nearestTrail, type Terrain } from '../src/sim/terrain.ts';
import { treesNear } from '../src/sim/trees.ts';
import { bandAt } from '../src/sim/coverbands.ts';
import { thicketAt, THICKET_SP } from '../src/sim/thicket.ts';

const cache = new Map<string, Terrain>();
const load = (r: string, season: 'summer' | 'winter' = 'summer') => {
  const k = r + season;
  if (!cache.has(k)) cache.set(k, buildTerrain(decodeCore(JSON.parse(readFileSync(`public/data/${r}/core.json`, 'utf8')), new Uint8Array(readFileSync(`public/data/${r}/core.bin.gz`))), season));
  return cache.get(k)!;
};
const at = (t: Terrain, a: string, b: string) => {
  const f = (n: string) => t.places.find((p) => p.name === n) ?? t.places.find((p) => p.name.startsWith(n))!;
  const P = planRoute(t, [f(a), f(b)])!.pts;
  return (s: number) => P.find((p) => p.s >= s)!;
};
const ground = (t: Terrain, p: { x: number; z: number }) => t.ground[Math.round(p.z / t.cell) * t.nx + Math.round(p.x / t.cell)];
const meanH = (t: Terrain, p: { x: number; z: number }) => { const q = treesNear(t, p.x, p.z, 30); return q.reduce((a, b) => a + b.h, 0) / Math.max(1, q.length); };

describe('北アルプスの森の終わり', () => {
  const t = load('alps');
  it('長塀尾根は妖精ノ池の先まで針葉樹の林', () => {
    const a = at(t, '徳澤園', '長塀山'), b = at(t, '長塀山', '蝶ヶ岳');
    for (const p of [a(2900), a(3600), b(400)]) expect(ground(t, p)).toBe(S.FOREST);
    expect(ground(t, b(950))).not.toBe(S.FOREST);
  });
  it('西穂山荘の手前は林、合戦尾根は 150 m が林で 500 m は林でない', () => {
    expect(ground(t, at(t, '西穂高口駅', '西穂山荘')(1750))).toBe(S.FOREST);
    const k = at(t, '合戦小屋', '燕山荘');
    expect(ground(t, k(150))).toBe(S.FOREST);
    expect(ground(t, k(500))).not.toBe(S.FOREST);
  });
  it('秩父沢は石の沢で、20 m 以内に木がない', () => {
    const p = at(t, 'ワサビ平小屋', '鏡平山荘')(2520);
    expect(ground(t, p)).not.toBe(S.FOREST);
    expect(treesNear(t, p.x, p.z, 20).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 20)).toEqual([]);
  });
  it('涸沢・槍沢・鏡平の手前は、背の低い木', () => {
    for (const p of [at(t, '横尾山荘', '涸沢ヒュッテ')(4400), at(t, '槍沢ロッヂ', '槍ヶ岳山荘')(1500), at(t, 'ワサビ平小屋', '鏡平山荘')(3500)]) expect(meanH(t, p)).toBeLessThanOrEqual(4);
  });
  it('森の道で、いちばん近い幹は中央値 5.5 m 以下。幹は道のふち（半分の幅 0.7 m）から 1 m 以上', () => {
    const d: number[] = [];
    for (const [a, b] of [['徳澤園', '長塀山'], ['横尾山荘', '涸沢ヒュッテ'], ['一ノ沢登山口', '常念小屋'], ['西穂高口駅', '西穂山荘']]) {
      const g = at(t, a, b);
      for (let s = 25; s < 1700; s += 25) {
        const p = g(s);
        if (ground(t, p) !== S.FOREST) continue;
        const near = treesNear(t, p.x, p.z, 30);
        d.push(Math.min(30, ...near.map((q) => Math.hypot(q.x - p.x, q.z - p.z))));
        for (const q of near) expect(nearestTrail(t, q.x, q.z).dist - 0.02 * q.h).toBeGreaterThan(1.7);
      }
    }
    expect(d.sort((x, y) => x - y)[d.length >> 1]).toBeLessThanOrEqual(5.5);
  });
  it('やぶの枝先は、道の線から 1 m より内へ入らない', () => {
    const p = at(t, '槍沢ロッヂ', '槍ヶ岳山荘')(1200);
    let n = 0;
    for (let j = Math.floor((p.z - 40) / THICKET_SP); j < (p.z + 40) / THICKET_SP; j++) for (let i = Math.floor((p.x - 40) / THICKET_SP); i < (p.x + 40) / THICKET_SP; i++) {
      const q = thicketAt(t, i, j);
      if (!q) continue;
      n++;
      expect(nearestTrail(t, q.x, q.z).dist - q.w / 2).toBeGreaterThan(1);
    }
    expect(n).toBeGreaterThan(150);
  });
});

describe('富士山・谷川岳・丹沢・高尾', () => {
  it('富士山：吉田は砂れき、須走は木のかたまり、御殿場の大石茶屋の先は草の株だけ', () => {
    const t = load('fuji');
    expect(ground(t, at(t, '富士スバルライン五合目', '泉ヶ滝')(660))).toBe(S.SCREE);
    const p = at(t, '長田山荘', '瀬戸館')(300);
    expect(treesNear(t, p.x, p.z, 60).length).toBeGreaterThan(0);
    const g = at(t, '大石茶屋', '半蔵坊');
    for (const s of [200, 600, 1200]) { const q = g(s); expect(treesNear(t, q.x, q.z, 40)).toEqual([]); expect(bandAt(t, q.x, q.z)?.b.kind).toBe('tuft'); }
  });
  it('谷川岳：一ノ倉沢への車道と西黒尾根の下はブナの森', () => {
    const t = load('tanigawa');
    for (const p of [at(t, '土合口駅', '一ノ倉沢出合')(1776), at(t, '西黒尾根登山口', 'トマの耳')(383)]) expect(ground(t, p)).toBe(S.FOREST);
  });
  it('塔ノ岳から丹沢山：背は草、40 m 横は森', () => {
    const t = load('tanzawa'), g = at(t, '塔ノ岳', '丹沢山'), a = g(1500), b = g(1515), l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    expect(ground(t, a)).toBe(S.MEADOW);
    expect([1, -1].some((k) => ground(t, { x: a.x + nx * 40 * k, z: a.z + nz * 40 * k }) === S.FOREST)).toBe(true);
  });
  it('高尾の 1 号路は、1 月も葉のあるカシが道のそばにある', () => {
    const t = load('takao', 'winter'), p = at(t, '高尾山口駅', '高尾山駅')(1500);
    expect(treesNear(t, p.x, p.z, 30).some((q) => q.kind === 'kashi')).toBe(true);
  });
  it('陣馬山から高尾の防火帯は、道の東側だけ木がない', () => {
    const t = load('takao'), g = at(t, '明王峠', '景信山');
    for (const s of [700, 800, 900]) { const p = g(s), h = bandAt(t, p.x + 6, p.z + 6); if (h && h.over <= 0) expect(h.b.kind).toBe('firebreak'); }
  });
});
