// 常念と蝶：小屋 4 軒、三股の橋と沢、一ノ沢の橋、頂上の標識、岩の尾根が実物の並びで、道をふさがないこと
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gareAt } from '../src/sim/bare.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear, groundEvidence } from '../src/sim/evidence.ts';
import { jonenBoulders } from '../src/sim/granite.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { goodParts, HUT_GOODS } from '../src/sim/hutgoods.ts';
import { karasuDist, KARASU } from '../src/sim/ichi.ts';
import { besideXZ, bitSolid, routeBits } from '../src/sim/routebits.ts';
import { scrubAt } from '../src/sim/scrub.ts';
import { spanXZ } from '../src/sim/spans.ts';
import { summitSpots } from '../src/sim/summits.ts';
import { buildTerrain, F, heightAt, heightBase, nearestTrail, placeByName, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/alps/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
const HUTS = ['蝶ヶ岳ヒュッテ', '常念小屋', '大滝山荘', '前常念岳避難小屋'];
const near = (x: number, z: number) => x > 11500 && z > 7500;

describe('常念と蝶', () => {
  it('小屋 4 軒は、棟・机・石積みが道をふさがない', () => {
    for (const n of HUTS) {
      const p = placeByName(t, n)!; expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
      expect(t.huts.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 60), n).toBe(true);
      if (HUT_GOODS[n]) for (const q of goodParts(t, n)) if (q.g.k !== 'roof' && q.g.k !== 'solar') expect(nearestTrail(t, q.x, q.z).dist, `${n} ${q.g.k} ${q.g.e},${q.g.s}`).toBeGreaterThan(Math.min(q.hw, q.hd) + 0.3);
    }
  });
  it('蝶ヶ岳の尾根と常念乗越は、砂れきの広場', () => {
    for (const [la, lo] of [[36.28955, 137.72475], [36.3334, 137.72728]] as const) expect(gareAt(t, ...xz(la, lo)), `${la}`).toBeGreaterThan(0.5);
  });
  it('三股の沢は谷の底の細い流れで、池のような水のます目はない', () => {
    for (const [x, z] of KARASU) expect(karasuDist(x, z)).toBeLessThan(0.1);
    let wet = 0; const c = t.cell;
    for (let x = 17380; x < 17590; x += c) for (let z = 13275; z < 13385; z += c) if (t.flags[Math.round(z / c) * t.nx + Math.round(x / c)] & F.WATER) wet++;
    expect(wet).toBe(0);
  });
  it('橋と桟橋は道の上。根拠は場所ごとに違う', () => {
    for (const [n, w] of [['三股のつり橋', 'つり橋'], ['烏帽子沢の丸太の橋', '丸太'], ['笠原沢の丸太の橋', '丸太'], ['胸突八丁の上の桟橋（手前）', '桟橋'], ['胸突八丁の上の桟橋（先）', '桟橋']] as const) {
      const s = t.spans.find((q) => q.name === n)!; expect(s, n).toBeTruthy();
      const [x, z] = spanXZ(s, s.len / 2, 0); expect(nearestTrail(t, x, z).dist, n).toBeLessThan(1.5);
      expect(evidenceNear(t, x, z).find((e) => e.name === n)?.text, n).toContain(w);
    }
  });
  it('頂上の標識は、まわりでいちばん高い所に立つ', () => {
    for (const n of ['蝶ヶ岳', '蝶槍', '常念岳']) {
      const j = summitSpots(t, placeByName(t, n)!), h = heightAt(t, j.x, j.z);
      for (let r = 6; r <= 24; r += 6) for (let k = 0; k < 8; k++) expect(heightAt(t, j.x + Math.cos(k * 0.785) * r, j.z + Math.sin(k * 0.785) * r), `${n} ${r}`).toBeLessThan(h + 2.2);
    }
  });
  it('前常念岳の尾根は岩が積み重なる。大きい岩は道の上にない', () => {
    let big = 0;
    for (let gx = 15300 >> 2; gx < 15760 >> 2; gx++) for (let gz = 10950 >> 2; gz < 11200 >> 2; gz++) {
      const b = scrubAt(t, gx, gz); if (!b?.heap) continue;
      big++; expect(jonenBoulders(t, b.x, b.z)).toBe(true); expect(nearestTrail(t, b.x, b.z).dist).toBeGreaterThan(1 + 0.4 * b.sx);
    }
    expect(big).toBeGreaterThan(300);
  });
  it('道標は 7 か所に 1 本ずつ、道のわきに立つ', () => {
    const G = guideposts(t);
    for (const [la, lo] of [[36.303460, 137.756600], [36.297790, 137.742317], [36.290240, 137.731028], [36.288664, 137.729897], [36.278948, 137.716093], [36.325004, 137.732159], [36.350910, 137.720630]] as const) {
      const p = xz(la, lo), g = G.filter((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 18);
      expect(g.length, `${la}`).toBe(1); expect(nearestTrail(t, g[0].x, g[0].z).dist, `${la}`).toBeGreaterThan(0.6);
    }
  });
  it('道わきの物は、道に張り出して人を止めない', () => {
    for (const q of routeBits(t)) { if (!near(q.x, q.z)) continue; const s = bitSolid(q); if (s) expect(nearestTrail(t, q.x, q.z).dist, q.kind + q.text).toBeGreaterThan(Math.min(...s) + 0.25); }
  });
  it('道ぞいの地面は 5 m か 1 m の標高から', () => {
    for (const [la, lo] of [[36.297790, 137.742317], [36.32298, 137.738256], [36.266366, 137.694305]] as const) expect(['dem1', 'dem5'], `${la}`).toContain(groundEvidence(t, ...xz(la, lo)).from[0]);
    expect(heightBase(t, ...xz(36.28746, 137.72596))).toBeGreaterThan(2665);
  });
  it('確認モードから、新しい場所を見られる', () => {
    const N = checkSpots(t).map((s) => s.name);
    for (const n of ['三股のつり橋', '三股の力水', 'まめうち平', '瞑想の丘の方位盤', '前常念岳の石室', '前常念岳の岩の尾根', '長塀尾根の木のハシゴ', '一ノ沢の丸太の橋', '一ノ沢の上の桟橋']) expect(N, n).toContain(n);
  });
});
