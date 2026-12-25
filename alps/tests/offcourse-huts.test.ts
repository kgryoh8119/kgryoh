// コース外の小屋：小屋 11 軒、焼岳の上高地側の橋・ハシゴ・鎖とササの斜面、大滝山の池とテント場、滝谷の橋
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RISERS } from '../src/sim/alpsgear.ts';
import { gareAt } from '../src/sim/bare.ts';
import { bandAt } from '../src/sim/coverbands.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { goodParts, HUT_GOODS } from '../src/sim/hutgoods.ts';
import { TENT_SITES } from '../src/sim/hutsites.ts';
import { gearEnds, RIDGE_GEAR } from '../src/sim/ridgegear.ts';
import { besideXZ, routeBits } from '../src/sim/routebits.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { buildTerrain, heightAt, insideHut, nearestTrail, placeByName, S, V, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const HUTS = ['黒部五郎小舎', '雲ノ平山荘', '水晶小屋', '槍平小屋', '晴嵐荘', '焼岳小屋', '徳本峠小屋', '穂高平小屋', '滝谷避難小屋', '徳沢ロッヂ', '横尾避難小屋'];

describe('コース外の小屋', () => {
  it('小屋 11 軒は写真と空中写真の形。棟も外の物も道をふさがない', () => {
    for (const n of HUTS) {
      const p = placeByName(t, n)!; expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
      const mine = t.huts.filter((h) => Math.hypot(h.x - p.x, h.z - p.z) < 45); expect(mine.length, n).toBeGreaterThan(0);
      for (const tr of t.trails) for (const q of tr.pts) if (Math.hypot(q.x - p.x, q.z - p.z) < 60) expect(mine.some((h) => insideHut(h, q.x, q.z, 0.2)), `${n} ${q.x.toFixed(1)},${q.z.toFixed(1)}`).toBe(false);
      if (HUT_GOODS[n]) for (const q of goodParts(t, n)) if (q.g.k !== 'roof' && q.g.k !== 'solar') expect(nearestTrail(t, q.x, q.z).dist, `${n} ${q.g.k}`).toBeGreaterThan(1);
    }
  });
  it('焼岳の上高地側：橋 2 本、ハシゴ 5 本、鎖 2 本が道の上に、記録の順に並ぶ', () => {
    const at: number[] = [], add = (x: number, z: number, n: string) => { const h = nearestTrail(t, x, z); expect(h.dist, n).toBeLessThan(1.5); at.push(h.trail.pts[h.index].s); };
    const sp = (n: string) => { const s = t.spans.find((q) => q.name === n)!; expect(s, n).toBeTruthy(); add(...spanXZ(s, s.len / 2, 0), n); };
    const g = (n: string) => { const e = gearEnds(t, RIDGE_GEAR.find((q) => q.name === n)!)!; add((e[0].x + e[1].x) / 2, (e[0].z + e[1].z) / 2, n); expect(evidenceNear(t, (e[0].x + e[1].x) / 2, (e[0].z + e[1].z) / 2).some((q) => q.name === n && q.sure === 'verified'), n).toBe(true); };
    sp('焼岳の上高地側の、かれ沢の板の橋'); g('焼岳の上高地側の最初のハシゴ'); sp('焼岳の岩壁のわきのハシゴの橋');
    for (const n of ['焼岳の橋の先の鉄のハシゴ', '焼岳の笹の斜面の鉄のハシゴ', '焼岳の笹の斜面のアルミのハシゴ', '焼岳の岩壁の長いハシゴ', '焼岳の一枚岩の鎖（下）', '焼岳の一枚岩の鎖（上）']) g(n);
    const up = at[0] > at[at.length - 1] ? at : at.map((q) => -q);
    for (let i = 1; i < up.length; i++) expect(up[i], `${i}`).toBeLessThan(up[i - 1]);
    const L = RISERS.find((r) => r.name === '焼岳の岩壁の長いハシゴ')!; expect(L.h![2] - L.h![1]).toBeGreaterThan(8);
  });
  it('焼岳小屋の先から長いハシゴの下まで、ササの斜面', () => {
    const [x, z] = xz(36.2351, 137.5966), i = Math.round(z / t.cell) * t.nx + Math.round(x / t.cell);
    expect(bandAt(t, x, z)?.b.sasa).toBe(true); expect([t.ground[i], t.veg[i]]).toEqual([S.MEADOW, V.SASA]);
  });
  it('大滝山：池 2 つは道にかからず、テント場は北峰の頂', () => {
    for (const n of ['大滝山荘のわきの池', '大滝山の南峰の手前の池']) {
      const p = t.ponds!.list.find((q) => q.name === n)!; expect(p, n).toBeTruthy(); expect(evidenceNear(t, p.x, p.z).some((e) => e.name === n && e.sure === 'verified'), n).toBe(true);
    }
    const s = TENT_SITES['大滝山荘']!, [x, z] = xz(s.lat, s.lon), h = placeByName(t, '大滝山荘')!;
    expect(gareAt(t, x, z)).toBeGreaterThan(0.5); expect(heightAt(t, x, z)).toBeGreaterThan(heightAt(t, h.x, h.z)); expect(t.places.some((p) => p.kind === 'tentsite' && p.tentOf === '大滝山荘' && Math.hypot(p.x - x, p.z - z) < 12)).toBe(true);
  });
  it('滝谷の渡りの橋は川の上。川原と、晴嵐荘の前は白い石', () => {
    const s = t.spans.find((q) => q.style === 'hari')!; expect(nearestTrail(t, ...spanXZ(s, s.len / 2, 0)).dist).toBeLessThan(1);
    for (const [a, b] of [[36.31197, 137.6321], [36.3970, 137.6812]] as const) expect(gareAt(t, ...xz(a, b)), `${a}`).toBeGreaterThan(0.5);
  });
  it('焼岳の登山口の案内板と、確認モードの見どころ', () => {
    expect(routeBits(t).some((b) => b.text?.startsWith('焼岳登山口'))).toBe(true);
    const N = checkSpots(t).filter((s) => s.group === 'コース外の小屋').map((s) => s.name); for (const n of HUTS) expect(N, n).toContain(`${n}の正面`);
  });
});
