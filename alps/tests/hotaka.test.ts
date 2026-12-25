// 穂高：岩稜と重太郎新道・岳沢の地面が 1 m 標高に合い、ハシゴ・平場・標識・涸れ沢・小屋の前庭が実物の並びであること
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gareAt } from '../src/sim/bare.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { goodParts, HUT_GOODS } from '../src/sim/hutgoods.ts';
import { gearEnds, RIDGE_GEAR } from '../src/sim/ridgegear.ts';
import { besideXZ, bitSolid, routeBits } from '../src/sim/routebits.ts';
import { FLATS } from '../src/sim/routeground.ts';
import { summitSpots } from '../src/sim/summits.ts';
import { buildTerrain, heightAt, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const LADDERS = ['中岳の直下のハシゴ（下）', '中岳の直下のハシゴ（上）', 'D 沢のコルの手前のハシゴ（下）', 'D 沢のコルの手前のハシゴ（上）', '岳沢パノラマの上のハシゴ（下）', '岳沢パノラマの上のハシゴ（上）', '重太郎新道の長いハシゴ', '紀美子平の下の短いハシゴ'];

describe('穂高', () => {
  it('道ぞいの地面は 1 m 標高と 2 m 以内。根拠にも書く', () => {
    for (const [la, lo, y] of [[36.259887, 137.642066, 1583.6], [36.26862, 137.644242, 1882.1], [36.274339, 137.647423, 2117.4], [36.277572, 137.650592, 2296.7], [36.296145, 137.655008, 2565.3], [36.294284, 137.652982, 2667.5]]) {
      const p = xz(la, lo);
      expect(Math.abs(heightBase(t, ...p) - y), `${la},${lo}`).toBeLessThan(2);
      expect(['dem1', 'dem5'], `${la},${lo}`).toContain(groundEvidence(t, ...p).from[0]);
    }
  });
  it('8 本のハシゴは道の上にあり、下から上へ急に登る', () => {
    for (const n of LADDERS) {
      const g = RIDGE_GEAR.find((q) => q.name === n)!;
      expect(g, n).toBeTruthy();
      const [a, b] = gearEnds(t, g), h = heightBase(t, b.x, b.z) - heightBase(t, a.x, a.z);
      expect(h, n).toBeGreaterThan(1.4);
      expect(h / Math.hypot(b.x - a.x, b.z - a.z), n).toBeGreaterThan(0.95);
      for (const q of [a, b]) expect(nearestTrail(t, q.x, q.z).dist, n).toBeLessThan(1.2);
      expect(evidenceNear(t, (a.x + b.x) / 2, (a.z + b.z) / 2).some((e) => e.name === n), n).toBe(true);
    }
  });
  it('馬の背に鎖はなく、薄い岩は道をふさがない', () => {
    const B = routeBits(t).filter((q) => q.kind === 'blades');
    expect(B.length).toBeGreaterThanOrEqual(6);
    for (const q of B) {
      const l = nearestTrail(t, q.x, q.z); expect(l.dist).toBeLessThan(1.5);
      for (const g of RIDGE_GEAR.filter((k) => k.kind === 'chain')) { const [a, b] = gearEnds(t, g); for (const e of [a, b]) expect(Math.hypot(e.x - q.x, e.z - q.z), g.name).toBeGreaterThan(8); }
    }
  });
  it('休める平場は、まん中が平ら', () => {
    expect(FLATS.length).toBeGreaterThanOrEqual(7);
    for (const [n, la, lo, az, half, w] of FLATS) {
      const [x, z] = xz(la, lo), a = (az * Math.PI) / 180, H: number[] = [];
      for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const du = u * half * 0.7, dv = v * w * 0.7; H.push(heightBase(t, x + Math.sin(a) * du + Math.cos(a) * dv, z - Math.cos(a) * du + Math.sin(a) * dv)); }
      expect(Math.max(...H) - Math.min(...H), n).toBeLessThan(0.45);
    }
  });
  it('紀美子平・天狗のコル・吊尾根の最低コルに道標がある。立つ所は道のわき', () => {
    const G = guideposts(t);
    for (const [la, lo] of [[36.281268, 137.658067], [36.284568, 137.637696], [36.284845, 137.654933]] as const) {
      const p = xz(la, lo), g = G.filter((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 14);
      expect(g.length, `${la}`).toBe(1); expect(nearestTrail(t, g[0].x, g[0].z).dist, `${la}`).toBeGreaterThan(0.6);
    }
  });
  it('ジャンダルムの標識は頂上にあり、間ノ岳に標柱はない', () => {
    const j = summitSpots(t, placeByName(t, 'ジャンダルム')!), h = heightAt(t, j.x, j.z);
    expect(j.form).toBe('box');
    for (let r = 4; r <= 12; r += 4) for (let k = 0; k < 8; k++) expect(heightAt(t, j.x + Math.cos(k * 0.785) * r, j.z + Math.sin(k * 0.785) * r)).toBeLessThan(h + 0.6);
    expect(summitSpots(t, placeByName(t, '間ノ岳')!).form).toBe('none');
  });
  it('岳沢小屋の両側は木のない白い石の沢。登山口の道は水の中を通らない', () => {
    const p = placeByName(t, '岳沢小屋')!; for (const e of [-110, 40]) expect(gareAt(t, p.x + e, p.z), String(e)).toBeGreaterThan(0.3); expect(gareAt(t, p.x, p.z)).toBe(0);
    const [x, z] = [6844, 18629]; const l = nearestTrail(t, x, z); expect(l.dist).toBeLessThan(8);
  });
  it('番号札は 10 番から 1 番まで、小屋へ向かって高くなる', () => {
    const d = routeBits(t).filter((q) => q.kind === 'disc').map((q) => ({ n: Number(q.text), y: heightBase(t, q.x, q.z) })).sort((a, b) => b.n - a.n);
    expect(d.map((q) => q.n)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    for (let i = 1; i < d.length; i++) expect(d[i].y).toBeGreaterThan(d[i - 1].y);
  });
  it('小屋 5 軒の机・石積み・タンクは道をふさがず、棟に重ならない', () => {
    for (const n of ['穂高岳山荘', '涸沢小屋', '涸沢ヒュッテ', '南岳小屋', '岳沢小屋']) {
      const p = placeByName(t, n)!; expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
      if (!HUT_GOODS[n]) continue;
      for (const q of goodParts(t, n)) {
        if (q.g.k === 'roof' || q.g.k === 'solar') continue;
        expect(nearestTrail(t, q.x, q.z).dist, `${n} ${q.g.k} ${q.g.e},${q.g.s}`).toBeGreaterThan(Math.min(q.hw, q.hd) + 0.3);
      }
    }
  });
  it('道わきの物は、道に張り出して人を止めない', () => {
    for (const q of routeBits(t)) { if (!['disc', 'letters', 'brace', 'pegs', 'ring'].includes(q.kind)) continue; const s = bitSolid(q); if (s) expect(nearestTrail(t, q.x, q.z).dist, q.kind + q.text).toBeGreaterThan(Math.min(...s) + 0.25); }
  });
  it('確認モードから、新しい場所を見られる', () => {
    const N = checkSpots(t).map((s) => s.name);
    for (const n of ['岳沢の登山口', '岳沢小屋の先の涸れ沢', '重太郎新道の長いハシゴ', '紀美子平', '吊尾根の最低コル', '馬の背', 'ジャンダルムの頂上', '間ノ岳の赤茶の岩', '天狗ノ頭の逆層スラブ', '中岳の直下の 2 連のハシゴ', 'D 沢のコルの手前の 2 連のハシゴ', '岳沢パノラマの上の 2 連のハシゴ']) expect(N, n).toContain(n);
  });
});
