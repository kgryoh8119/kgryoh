// 塔ノ岳〜丹沢山の稜線と頂上：みやま山荘・トイレ・標識、区間ごとの段と木道、道ばたの杭と柵（sim/tanzawasan.ts・ways.ts）
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { bitSolid, type RouteBit } from '../src/sim/routebits.ts';
import { summitSpots } from '../src/sim/summits.ts';
import { buildTerrain, fromLonLat, insideHut, nearestTrail, placeByName, trailDistAt } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/tanzawa/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const ll = (lat: number, lon: number) => { const [x, z] = fromLonLat(t, lon, lat); return { x, z }; };
const north = (t.marks!.things as RouteBit[]).filter((b) => b.z < 4080 && b.x > 3800 && b.x < 5200);

describe('丹沢山と、塔ノ岳からの稜線', () => {
  it('みやま山荘とトイレは、空中写真の場所と大きさで、道にかからない', () => {
    const hut = t.huts.find((h) => h.name === 'みやま山荘')!, wc = t.blds.find((b) => b.own === 'tz:wc')!, p = ll(35.474499, 139.163106), q = ll(35.474394, 139.162981);
    expect(Math.hypot(hut.x - p.x, hut.z - p.z)).toBeLessThan(3);
    expect(Math.hypot(wc.x - q.x, wc.z - q.z)).toBeLessThan(3);
    expect([hut.hd * 2, hut.hw * 2].map((v) => +v.toFixed(1))).toEqual([13.8, 7.7]);
    expect(hut.block?.def.fj?.form).toBe('miyama');
    for (const tr of t.trails) for (const v of tr.pts) for (const b of [hut, wc]) expect(insideHut(b, v.x, v.z, 0.3)).toBe(false);
  });
  it('段と木道は、区間ごとの表どおりに付く（勾配だけの自動の段はない）', () => {
    const W = t.ways.filter((w) => /日高|ササ原|竜ヶ馬場|丹沢山の|塔ノ岳の北/.test(w.name));
    expect(W.map((w) => w.form)).toEqual(['log', 'box', 'board', 'box', 'box', 'box', 'box', 'box', 'board', 'log', 'board']);
    const tr = t.trails.find((q) => q.id === W[0].trail)!, end = W[W.length - 1].s1;
    for (const p of tr.pts) if (p.s > W[0].s0 && p.s < end && (p.feat === 'stairs' || p.feat === 'board')) expect(W.some((w) => p.s >= w.s0 - 6 && p.s <= w.s1 + 6)).toBe(true);
  });
  it('道ばたの物は種類がそろい、当たる物は道をふさがない', () => {
    const n = (k: string) => north.filter((b) => b.kind === k).length;
    expect([n('mark'), n('sekihi'), n('jizo'), n('desk')]).toEqual([1, 1, 1, 2]);
    expect(n('seat')).toBeGreaterThanOrEqual(6);
    expect(n('rope')).toBeGreaterThan(60);
    expect(n('kurosaku')).toBeGreaterThan(20);
    for (const b of north) if (bitSolid(b)) expect(trailDistAt(t, b.x, b.z), `${b.kind} ${b.x.toFixed(0)},${b.z.toFixed(0)}`).toBeGreaterThan(1);
    const s = summitSpots(t, placeByName(t, '丹沢山')!);
    expect(s.form).toBe('twin');
    expect(nearestTrail(t, s.x, s.z).dist).toBeGreaterThan(1.2);
  });
  it('確認モードと根拠の表から見られる', () => {
    expect(JSON.stringify(checkSpots(t))).toContain('みやま山荘の正面');
    const h = ll(35.474499, 139.163106), e = evidenceNear(t, h.x, h.z, 30).map((q) => q.name);
    expect(e).toContain('みやま山荘');
  });
});
