// 塔ノ岳の山頂（2026 年の秋に整備された物）と、大倉〜西山林道〜鍋割山〜塔ノ岳の道：段・敷石・方位盤・塚、別館と足場、沢の渡り、水の置き場、道標
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { guideposts } from '../src/sim/guideposts.ts';
import { ANNEX_SCAFFOLD, ROUTE_BLDS, routeSolids } from '../src/sim/routehuts.ts';
import type { RouteBit } from '../src/sim/routebits.ts';
import { buildTerrain, fromLonLat, heightAt, insideHut, placeByName, trailDistAt } from '../src/sim/terrain.ts';
import { TABLE_TIER, laneAt, moundY, paveAt, rimDist } from '../src/sim/tonodake.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/tanzawa/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const q = t.marks!.tono!;
const ll = (lat: number, lon: number) => { const [x, z] = fromLonLat(t, lon, lat); return { x, z }; };
const near = (kind: string) => (t.marks!.things as RouteBit[]).filter((b) => b.kind === kind);

describe('塔ノ岳の山頂の新しい物', () => {
  it('西と東のまっすぐな段は、外へ下がり、建物・方位盤・塚にかからない', () => {
    expect(q.lanes.map((w) => [w.s, w.n])).toEqual([[-1, 8], [1, 5]]);
    for (const [l, w] of q.lanes.entries()) {
      const zm = (w.z0 + w.z1) / 2, X = (a: number) => w.x0 + w.s * w.d * a;
      expect(heightAt(t, X(0), zm) - heightAt(t, X(w.n), zm)).toBeGreaterThan(0.6);
      for (let i = 0; i < w.n; i++) for (const z of [w.z0 + 0.2, zm, w.z1 - 0.2]) {
        const x = X(i + 0.5), a = laneAt(q, x, z)!;
        expect([a.l, a.i]).toEqual([l, i]);
        expect(a.u).toBeCloseTo(0.5, 5);
        expect([...t.huts, ...t.blds.filter((b) => b.own)].some((h) => insideHut(h, x, z, 0.3))).toBe(false);
        expect(Math.hypot(x - q.table.x, z - q.table.z)).toBeGreaterThan(TABLE_TIER[0].r);
        expect(moundY(q, x, z)).toBe(0);
      }
    }
    expect(laneAt(q, q.x, q.z)).toBeNull();
  });
  it('山頂標は東向きで、正面から見ると後ろに富士山が来る', () => {
    const f = { x: Math.sin(q.marker.yaw), z: Math.cos(q.marker.yaw) }, fuji = ll(35.36063, 138.72743), dx = fuji.x - q.marker.x, dz = fuji.z - q.marker.z, d = Math.hypot(dx, dz);
    expect(f.x).toBeGreaterThan(0.98);
    // 看板の裏の向きと富士山の向きの差は 25 度まで
    expect((-f.x * dx - f.z * dz) / d).toBeGreaterThan(Math.cos((25 * Math.PI) / 180));
  });
  it('方位盤と塚は通り抜けられず、登山道をふさがない。石碑と石仏は塚の上に並ぶ', () => {
    for (const p of [q.table, q.mound]) {
      expect(t.blds.some((b) => insideHut(b, p.x, p.z))).toBe(true);
      expect(trailDistAt(t, p.x, p.z)).toBeGreaterThan(2.5);
    }
    for (const p of [...q.steles, ...q.buddhas, ...q.lamps]) expect(moundY(q, p.x, p.z)).toBeGreaterThan(0.7);
    expect(q.steles.length + q.buddhas.length).toBe(5);
  });
  it('敷石は広場の北だけで、南の弧の段と広場の外には無い', () => {
    expect(paveAt(q, q.x - 1, q.z - 25)).toBeGreaterThan(0.9);
    expect(paveAt(q, q.x, q.z + 4)).toBe(0);
    for (const s of q.stones) if (rimDist(q.rim, s.x, s.z) < -1) expect(paveAt(q, s.x, s.z)).toBe(0);
  });
  it('別館とトイレは山荘と重ならず、別館の足場は登山道をふさがない', () => {
    const own = (n: string) => t.blds.find((b) => b.own === n)!, A = own('sonannex'), W = own('sonwc');
    expect(ROUTE_BLDS.filter((b) => b.own.startsWith('son')).length).toBe(2);
    for (const [a, b] of [[A, q.hut!], [W, q.hut!], [A, W], [q.solar, q.hut!]]) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
      const cs = Math.cos(a.rot), sn = Math.sin(a.rot), x = a.x + u * a.hw * cs + v * a.hd * sn, z = a.z - u * a.hw * sn + v * a.hd * cs;
      expect(insideHut(b, x, z, -0.25), `${a.own} ${u},${v}`).toBe(false);
    }
    expect(ANNEX_SCAFFOLD).toBe(true);
    const S = routeSolids(A);
    expect(S.length).toBeGreaterThan(2);
    for (const s of S) expect(trailDistAt(t, s.x, s.z)).toBeGreaterThan(1);
  });
  it('黒い道標が 3 本立ち、丹沢山 2.6 km・水場 0.3 km を指す', () => {
    const G = guideposts(t).filter((g) => g.ink === 'black' && Math.hypot(g.x - q.x, g.z - q.z) < 45), arms = G.flatMap((g) => g.arms.map((a) => `${a.name} ${a.km}`));
    expect(G.length).toBe(3);
    expect(arms).toEqual(expect.arrayContaining(['丹沢山 2.6', '水場 0.3', '丹沢山・蛭ヶ岳 0', 'ユーシン・玄倉 0', '新大日・三ノ塔 0']));
    for (const g of G) expect(trailDistAt(t, g.x, g.z)).toBeGreaterThan(0.7);
  });
});

describe('西山林道から鍋割山', () => {
  it('二俣が先、西山林道の終点はミズヒ沢の手前。水の置き場は終点にある', () => {
    const at = (n: string) => placeByName(t, n)!, end = at('西山林道の終点'), S = Object.fromEntries(t.spans.map((s) => [s.name, s]));
    expect(['勘七ノ沢の渡り', '本沢の細い橋', 'ミズヒ沢の橋'].map((n) => S[n]?.style)).toEqual(['ford', 'yoko', 'yoko']);
    expect(Math.hypot(end.x - S['ミズヒ沢の橋'].x, end.z - S['ミズヒ沢の橋'].z)).toBeLessThan(60);
    expect(Math.hypot(end.x - at('二俣').x, end.z - at('二俣').z)).toBeGreaterThan(700);
    expect(near('depot').length).toBe(1);
    expect(Math.hypot(near('depot')[0].x - end.x, near('depot')[0].z - end.z)).toBeLessThan(15);
  });
  it('区間ごとの道の形：砂利の林道、木のはしご階段、すのこの階段、鍋割山稜の土の道', () => {
    const f = (n: string) => t.ways.find((w) => w.name === n)?.form;
    expect(f('西山林道の砂利の道')).toBe('track');
    expect(f('鍋割山荘の下のすのこの階段')).toBe('slat');
    expect(f('木のはしご階段')).toBeTruthy();
    expect(f('鍋割山から金冷シの稜線の土の道')).toBe('path');
  });
  it('確認モードの一覧から見られ、根拠の表に載る', () => {
    const names = checkSpots(t).map((s) => s.name);
    for (const n of ['小屋へ運ぶ水の置き場', '本沢の渡りと細い橋', '鍋割山荘の正面', '塔ノ岳の山頂標', '塔ノ岳の西のまっすぐな段', '尊仏山荘と別館とトイレ']) expect(names).toContain(n);
    const E = evidenceNear(t, q.marker.x, q.marker.z).map((e) => e.name);
    expect(E).toContain('塔ノ岳の山頂標');
    const d = near('depot')[0];
    expect(evidenceNear(t, d.x, d.z).some((e) => e.name === '小屋へ運ぶ水の置き場')).toBe(true);
  });
});
