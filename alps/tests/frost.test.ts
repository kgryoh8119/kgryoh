import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { eavesOf, shimoSpot } from '../src/render/coldfx.ts';
import { setSky } from '../src/sim/cover.ts';
import { breathK, frostSlip, icicleAmt, litterOf, litterUnder, nightFrost, SHIMO_AT, shimoAmt, stepFrost } from '../src/sim/frost.ts';
import { dayOfYear } from '../src/sim/season.ts';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { newGame, setHour } from '../src/sim/game.ts';
import { recommendPacking } from '../src/sim/gear.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';

const T = new Map<string, Terrain>();
const regionTerrain = (id: string): Terrain => {
  let t = T.get(id);
  if (!t) { const D = new URL(`../public/data/${id}/`, import.meta.url); T.set(id, t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer')); }
  return t;
};
const makeGame = (o: { region: string; date: [number, number]; hour: number }) => {
  const season = o.date[0] === 12 || o.date[0] < 3 ? 'winter' as const : 'autumn' as const, r = recommendPacking(season, 'day', 0);
  const s = newGame({ terrain: regionTerrain(o.region), season, date: `2026-${String(o.date[0]).padStart(2, '0')}-${String(o.date[1]).padStart(2, '0')}`, play: 'nofatigue', fitness: 'normal', packing: r.packing, pack: r.pack, partySize: 1, stops: [o.region === 'takao' ? '高尾山' : '横尾山荘'], startHour: o.hour, weather: 'clear', hazard: 0, quiet: true });
  setHour(s, o.hour);
  return s;
};

const on = (m: number, d: number) => ({ month: m, day: d });
describe('秋の終わりと冬の、足もとと木', () => {
  it('落ち葉は、散った分だけ積もり、3〜4月に減って、5月には無い', () => {
    const y = 1500, a = [on(9, 20), on(10, 25), on(11, 20), on(2, 1), on(4, 1), on(5, 1), on(7, 20)].map((q) => litterOf(q, y));
    expect(a[0]).toBeLessThan(0.05); expect(a[1]).toBeGreaterThan(a[0]); expect(a[2]).toBeGreaterThan(0.85); expect(a[3]).toBeGreaterThan(0.85);
    expect(a[4]).toBeGreaterThan(0.2); expect(a[4]).toBeLessThan(0.8); expect(a[5]).toBe(0); expect(a[6]).toBe(0);
  });
  it('霜は、上高地では10月下旬から。夏と、高尾の10月には無い', () => {
    expect(nightFrost('alps', dayOfYear(10, 28), 1500)).toBeGreaterThan(0.2);
    expect(nightFrost('alps', dayOfYear(9, 20), 1500)).toBe(0);
    expect(nightFrost('alps', dayOfYear(8, 5), 3000)).toBe(0);
    expect(nightFrost('takao', dayOfYear(10, 20), 500)).toBe(0);
    expect(nightFrost('takao', dayOfYear(1, 15), 500)).toBeGreaterThan(0.5);
  });
  it('日の当たった霜は、30分ほどで消える。日陰には残る', () => {
    const s = makeGame({ region: 'takao', date: [1, 10], hour: 8 });
    setSky(s, 'frost', 500);
    expect(s.cover.frost.shade).toBeGreaterThan(0.6);
    s.cover.frost.sun = s.cover.frost.shade;
    s.sun.elev = 0.3;
    for (let i = 0; i < 6; i++) stepFrost(s, 0.1, 0.6);
    expect(s.cover.frost.sun).toBe(0); expect(s.cover.frost.shade).toBeGreaterThan(0.3);
  });
  it('高尾の冬：朝は霜柱、昼はぬかるみ。北アルプスには出ない', () => {
    const s = makeGame({ region: 'takao', date: [1, 10], hour: 7 });
    setSky(s, 'frost', 500);
    expect(s.cover.frost.pillar).toBeGreaterThan(0.6); expect(s.cover.frost.mud).toBe(0);
    s.clock = 13; setSky(s, 'frost', 500);
    expect(s.cover.frost.pillar).toBe(0); expect(s.cover.frost.mud).toBeGreaterThan(0.6);
    const a = makeGame({ region: 'alps', date: [1, 10], hour: 7 });
    setSky(a, 'frost', 1500);
    expect(a.cover.frost.pillar + a.cover.frost.mud).toBe(0);
    expect(frostSlip(s, false)).toBe(1); expect(frostSlip(a, true)).toBeGreaterThan(1.3); expect(frostSlip(a, true)).toBeLessThan(2);
  });
  it('シモバシラの氷の花は、12/10〜1/15 の朝だけ。場所は道のそば', () => {
    const at = (m: number, d: number, h: number) => { const s = makeGame({ region: 'takao', date: [m, d], hour: h }); setSky(s, 'frost', 500); return shimoAmt(s); };
    expect(at(12, 20, 7)).toBe(1); expect(at(1, 10, 8)).toBe(1); expect(at(1, 10, 12)).toBe(0); expect(at(11, 20, 7)).toBe(0); expect(at(2, 10, 7)).toBe(0);
    const t = regionTerrain('takao');
    for (const [la, lo] of SHIMO_AT) expect(shimoSpot(t, la, lo)).not.toBeNull();
  });
  it('つららは、屋根に雪があり、昼に融けて夜に凍る日だけ', () => {
    expect(icicleAmt(dayOfYear(3, 20), 1500, true)).toBeGreaterThan(0.4);
    expect(icicleAmt(dayOfYear(3, 20), 1500, false)).toBe(0);
    expect(icicleAmt(dayOfYear(1, 25), 3000, true)).toBe(0);
    expect(icicleAmt(dayOfYear(7, 20), 1500, true)).toBe(0);
  });
  it('白い息は、10℃より下で薄く、0℃より下ではっきり', () => {
    expect(breathK(12, 1)).toBe(0);
    expect(breathK(6, 1)).toBeGreaterThan(0.1); expect(breathK(6, 1)).toBeLessThan(0.35);
    expect(breathK(-3, 1)).toBeGreaterThan(0.9);
  });
  it('落ち葉の量は、道の外でも 0〜1', () => {
    const t = regionTerrain('takao');
    for (let i = 0; i < 200; i++) { const v = litterUnder(t, (i * 97) % t.width, (i * 211) % t.depth); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it('屋根の形から、いちばん外の軒だけを見つける', () => {
    // 切妻：棟が z 方向、軒は x = ±3。面は縦に 2 つに割ってある
    const P: number[] = [];
    for (const s of [-1, 1]) for (const [x0, y0, x1, y1] of [[0, 5, 1.5, 4], [1.5, 4, 3, 3]]) {
      const a = [x0 * s, y0, -4], b = [x0 * s, y0, 4], c = [x1 * s, y1, 4], d = [x1 * s, y1, -4];
      for (const v of s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) P.push(...v);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const e = eavesOf(g);
    expect(e.length).toBe(2);
    for (const q of e) { expect(Math.abs(q.ax)).toBeCloseTo(3); expect(q.y).toBeCloseTo(3); expect(Math.sign(q.nx)).toBe(Math.sign(q.ax)); }
  });
});
