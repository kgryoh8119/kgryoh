// ふもとの民家：形の割合、隣どうしの違い、外形、当てはまる範囲
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, fromLonLat, type HutBox, type Terrain } from '../src/sim/terrain.ts';
import { isTownHouse } from '../src/sim/buildings.ts';
import type { RegionId } from '../src/sim/regions.ts';
import { Buf } from '../src/render/landmarks.ts';
import { buildHouse } from '../src/render/houses.ts';
import { houseForm, houseFront } from '../src/sim/houseform.ts';

const world = (id: RegionId): Terrain => {
  const D = new URL(`../public/data/${id}/`, import.meta.url);
  return buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
};
const T = { tanzawa: world('tanzawa'), takao: world('takao'), alps: world('alps') };
const okura = (t: Terrain) => { const [cx, cz] = fromLonLat(t, 139.165, 35.4048); return t.blds.filter((h) => isTownHouse(t, h) && Math.hypot(h.x - cx, h.z - cz) < 560); };
const mesh = (h: HutBox, lod: 0 | 1, snow = false) => { const b = new Buf(); buildHouse(b, h, lod, snow, () => h.y); return b; };

describe('ふもとの民家', () => {
  it('大倉の家は、2 階建て・平屋・総 2 階・納屋が混ざる', () => {
    const L = okura(T.tanzawa), n: Record<string, number> = {};
    expect(L.length).toBeGreaterThan(50);
    for (const h of L) { const f = houseForm(h).form; n[f] = (n[f] ?? 0) + 1; }
    for (const k of ['two', 'flat', 'new', 'barn']) expect(n[k] ?? 0, k).toBeGreaterThan(2);
    expect(n.two).toBeGreaterThan(n.new);
    // 大きな外形は 2〜3 棟に分ける
    expect(L.filter((h) => houseForm(h).split > 0).length).toBeGreaterThan(5);
  });

  it('同じ形・同じ色の家が隣り合わない', () => {
    // 家（納屋のほか）と、いちばん近い 2 軒を比べる
    const L = okura(T.tanzawa).filter((h) => houseForm(h).form !== 'barn'), K = L.map((h) => { const b = mesh(h, 1); return b.pos.length + ':' + [...new Set(b.col.map((v) => v.toFixed(3)))].sort().join(); });
    L.forEach((h, i) => {
      const near = L.map((q, j) => [Math.hypot(q.x - h.x, q.z - h.z), j]).filter(([, j]) => j !== i).sort((a, b) => a[0] - b[0]).slice(0, 2);
      for (const [, j] of near) expect(K[j]).not.toBe(K[i]);
    });
  });

  it('壁は地理院の外形からはみ出さず、軒とひさしを入れても 1.6 m まで。遠くの形は近くの 1/4 より軽い', () => {
    let near = 0, far = 0;
    for (const h of okura(T.tanzawa)) {
      const cs = Math.cos(h.rot), sn = Math.sin(h.rot), b = mesh(h, 1);
      for (let i = 0; i < b.pos.length; i += 3) {
        const dx = b.pos[i] - h.x, dz = b.pos[i + 2] - h.z;
        expect(Math.abs(dx * cs - dz * sn)).toBeLessThan(h.hw + 1.6);
        expect(Math.abs(dx * sn + dz * cs)).toBeLessThan(h.hd + 1.6);
        expect(Number.isFinite(b.pos[i + 1])).toBe(true);
      }
      near += b.idx.length; far += mesh(h, 0).idx.length;
    }
    expect(far).toBeLessThan(near / 4);
  });

  it('正面は、いちばん南を向く面', () => {
    for (const h of okura(T.tanzawa)) expect(houseFront(h).nz).toBeGreaterThan(0.5);
  });

  it('上高地と北アルプスの山小屋には当てはめない。高尾のふもとの家は同じ部品で変わる', () => {
    expect(T.alps.blds.some((h) => isTownHouse(T.alps, h))).toBe(false);
    expect(T.takao.blds.filter((h) => isTownHouse(T.takao, h)).length).toBeGreaterThan(500);
    for (const t of [T.takao, T.tanzawa]) for (const h of t.blds) if (h.own || h.label === 'lodge') expect(isTownHouse(t, h)).toBe(false);
  });
});
