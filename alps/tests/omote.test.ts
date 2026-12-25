// 表銀座と東鎌尾根：道ぞいの地面が細かい標高に合い、鎖・ハシゴ・階段・岩・小屋が実物の順に並ぶこと
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RISERS } from '../src/sim/alpsgear.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { gearEnds, RIDGE_GEAR } from '../src/sim/ridgegear.ts';
import { besideXZ } from '../src/sim/routebits.ts';
import { scrubAt, SCRUB_SP } from '../src/sim/scrub.ts';
import { buildTerrain, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };

describe('表銀座と東鎌尾根', () => {
  it('地面は国土地理院の細かい標高と 2 m 以内。根拠にも書く', () => {
    for (const [la, lo, y, from] of [[36.336873, 137.670171, 2474.3, 'dem1'], [36.33774, 137.6577, 2783.4, 'dem1'], [36.33566, 137.68001, 2680, 'dem1'], [36.33869, 137.65065, 2862.9, 'dem5'], [36.36288, 137.69564, 2644.1, 'dem1']] as const) {
      const p = xz(la, lo);
      expect(Math.abs(heightBase(t, ...p) - y), `${la},${lo}`).toBeLessThan(2);
      expect(groundEvidence(t, ...p).from[0], `${la},${lo}`).toBe(from);
    }
    // 切通岩のハシゴの段は作った形なので、測った標高とは書かない
    const k = RISERS.find((q) => q.name === '切通岩のハシゴ')!.P;
    expect(groundEvidence(t, (k[1][0] + k[2][0]) / 2, (k[1][1] + k[2][1]) / 2).text).toContain('推定');
  });
  it('岩の段に立てるハシゴは、下から上へ登り、寝ていない', () => {
    for (const g of RIDGE_GEAR.filter((q) => q.on)) {
      const [a, b] = gearEnds(t, g), h = heightBase(t, b.x, b.z) - heightBase(t, a.x, a.z);
      // D 沢のコルの手前の上の 1 本は、記録の写真でも短い
      expect(h, g.name).toBeGreaterThan(g.name === 'D 沢のコルの手前のハシゴ（上）' ? 1.4 : 1.8);
      expect(h / Math.hypot(b.x - a.x, b.z - a.z), g.name).toBeGreaterThan(0.95);
      for (const q of [a, b]) expect(nearestTrail(t, q.x, q.z).dist, g.name).toBeLessThan(1.2);
      expect(evidenceNear(t, (a.x + b.x) / 2, (a.z + b.z) / 2).some((e) => e.name === g.name), g.name).toBe(true);
    }
  });
  it('東鎌尾根のハシゴは、西岳から大槍へ、案内の順に並ぶ', () => {
    const x = ['西岳の下り始めの短いハシゴ（上）', '西岳の下り始めの短いハシゴ（下）', '西岳の下の長いハシゴ', '小さな鞍部から登る丸太のハシゴ', '東鎌尾根の丸太のハシゴ（下）', '東鎌尾根の三連ハシゴ', '三連ハシゴの先のハシゴ'].map((n) => RISERS.find((q) => q.name === n)!.P[1][0]);
    for (let i = 1; i < x.length; i++) expect(x[i], String(i)).toBeLessThan(x[i - 1]);
  });
  it('大下りの頭と水俣乗越に道標がある', () => {
    const G = guideposts(t);
    for (const [la, lo] of [[36.385635, 137.706253], [36.336873, 137.670171]] as const) { const p = xz(la, lo); expect(G.some((g) => Math.hypot(g.x - p[0], g.z - p[1]) < 25), `${la}`).toBe(true); }
  });
  it('5 軒の小屋は棟が分かれ、前庭にハイマツが生えない', () => {
    for (const n of ['殺生小屋', 'ヒュッテ大槍', 'ヒュッテ西岳', '大天荘', '大天井ヒュッテ']) {
      const p = placeByName(t, n)!;
      expect(t.huts.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < 45).length, n).toBeGreaterThanOrEqual(3);
      expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
    }
    const [cx, cz] = xz(36.363655, 137.70322); let pine = 0;
    for (let j = Math.floor((cz - 12) / SCRUB_SP); j < (cz + 12) / SCRUB_SP; j++) for (let i = Math.floor((cx - 12) / SCRUB_SP); i < (cx + 12) / SCRUB_SP; i++) { const q = scrubAt(t, i, j); if (q?.kind === 'pine' && Math.hypot(q.x - cx, q.z - cz) < 11) pine++; }
    expect(pine).toBe(0);
  });
  it('確認モードから、新しい場所を見られる', () => {
    const N = checkSpots(t).map((s) => s.name);
    for (const n of ['切通岩の鎖とハシゴ', '切通岩のレリーフ', '蛙岩', 'カブリ岩', '東鎌尾根の丸太のハシゴ', '西岳の下の長いハシゴ']) expect(N, n).toContain(n);
  });
});
