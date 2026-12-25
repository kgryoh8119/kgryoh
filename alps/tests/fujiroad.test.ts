// 富士山の小屋 35 軒と山頂・五合目の建物、道の設備、砂れきの道
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { plantLife } from '../src/sim/coverbands.ts';
import { decodeCore } from '../src/sim/data.ts';
import { evidenceNear } from '../src/sim/evidence.ts';
import { FUJI_BLDS, FUJI_SITES } from '../src/sim/fujihuts.ts';
import { fujiWay } from '../src/sim/fujiroad.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { courseById } from '../src/sim/mountains.ts';
import { besideXZ, type RouteBit } from '../src/sim/routebits.ts';
import { buildTerrain, heightAt, insideHut, nearestTrail, placeByName, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { checkSpots } from '../src/ui/check.ts';

const D = new URL('../public/data/fuji/', import.meta.url);
const t: Terrain = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const B = t.marks!.things!, kind = (k: RouteBit['kind']) => B.filter((b) => b.kind === k), NAMES = Object.keys(FUJI_SITES);
const own = (k: string) => t.blds.filter((b) => b.own === `fj:${k}`);

describe('富士山の小屋と建物', () => {
  it('小屋はどれも地図の小屋に結び付き、道をふさがず、床は地面に合う', () => {
    expect(NAMES.length).toBe(35);
    for (const n of NAMES) {
      const p = placeByName(t, n)!; expect(p, n).toBeTruthy();
      const mine = t.huts.filter((h) => h.name === n || h.placeId === p.id); expect(mine.length, n).toBeGreaterThan(0);
      for (const h of mine) expect(Math.abs(h.floor - heightAt(t, h.x, h.z)), `${n} の床`).toBeLessThan(5.5); // 脚で立つ棟は谷側で 5 m ほど浮く
      expect(evidenceNear(t, p.x, p.z).some((e) => e.name === '建物' && e.sure === 'verified'), n).toBe(true);
    }
    const bad: string[] = [];
    for (const tr of t.trails) for (const q of tr.pts) for (const h of [...t.huts, ...t.blds.filter((b) => b.own)]) if (Math.hypot(h.x - q.x, h.z - q.z) < 60 && insideHut(h, q.x, q.z, 0.3)) bad.push(`${h.name || h.own} ${tr.id} ${q.s.toFixed(0)}`);
    expect(bad).toEqual([]);
  });
  it('山頂と五合目の建物がそろい、想像の箱は残らない', () => {
    for (const k of Object.keys(FUJI_BLDS)) expect(own(k.replace(/^fj:/, '')).length, k).toBeGreaterThan(0);
    const obs = own('obs')[0], ken = placeByName(t, '剣ヶ峰')!; expect(Math.hypot(obs.x - ken.x, obs.z - ken.z)).toBeLessThan(60);
    // 本八合目より上にあるのは、作った建物だけ
    expect(t.blds.filter((b) => (b.label === 'lodge' || b.label === 'big') && !b.own && heightAt(t, b.x, b.z) > 2500).map((b) => `${b.x.toFixed(0)},${b.z.toFixed(0)}`)).toEqual([]);
  });
});

describe('富士山の道', () => {
  it('柵・壁・階段・鳥居は道のわきか道の上にあり、道をふさがない', () => {
    for (const k of ['rope', 'ifence', 'crib', 'steel', 'steps', 'pave', 'torii', 'koma', 'boulder', 'board'] as const) expect(kind(k).length, k).toBeGreaterThan(0);
    for (const b of [...kind('steps'), ...kind('pave')]) expect(trailDistAt(t, b.x, b.z), `${b.kind} ${b.x.toFixed(0)}`).toBeLessThan(3);
    for (const b of [...kind('steel'), ...kind('boulder'), ...kind('koma'), ...kind('pillar')]) expect(trailDistAt(t, b.x, b.z), `${b.kind} ${b.x.toFixed(0)},${b.z.toFixed(0)}`).toBeGreaterThan(0.7);
    const bad: string[] = [];
    for (const tr of t.trails) for (const q of tr.pts) for (const h of t.blds) if (h.label === 'statue' && Math.hypot(h.x - q.x, h.z - q.z) < 9 && insideHut(h, q.x, q.z, 0.2)) bad.push(`${tr.id} ${q.s.toFixed(0)} ${q.x.toFixed(0)},${q.z.toFixed(0)}`);
    expect(bad).toEqual([]);
  });
  it('砂れきの道には段がなく、岩場と敷石だけ別の作り', () => {
    const xz = (lat: number, lon: number) => { const p = besideXZ(t.meta, [lat, lon, 0], 0); return [p.x, p.z] as const; };
    expect(fujiWay(...xz(35.3454, 138.7756))).toBe('ash'); // 御殿場 次郎坊のあたり
    expect(fujiWay(...xz(35.3663, 138.7784))).toBe('pave');
    expect(fujiWay(...xz(35.3775, 138.7435))).toBe('rock'); // 吉田 七合目
    expect(plantLife('fuji', 2400)).toBe(1); expect(plantLife('fuji', 3600)).toBe(0); expect(plantLife('alps', 3000)).toBe(1);
  });
  it('合目の板はルートの色で、標高が登る順に増える', () => {
    const b = kind('board').filter((q) => q.band && /合/.test(q.text ?? '')); expect(b.length).toBeGreaterThan(20);
    for (const q of b) { const m = /([\d,]+) ?m/.exec(q.text!); if (m) expect(Math.abs(+m[1].replace(',', '') - heightAt(t, q.x, q.z)), q.text).toBeLessThan(12); }
  });
  it('細い柱に正面から当たっても、止まらず横を抜ける', () => {
    const post = kind('pillar')[0], h = nearestTrail(t, post.x, post.z), d = Math.hypot(post.x - h.pt.x, post.z - h.pt.z);
    expect(d).toBeGreaterThan(0.7);
    const c = courseById('fuji_fujinomiya')!, s = newGame({ terrain: t, stops: c.stops, course: c.id, money: 60000 }), p = s.player, P = h.trail.pts, a = P[Math.max(0, h.index - 1)], b = P[h.index + 1] ?? P[h.index], l = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / l, uz = (b.z - a.z) / l; // 道と同じ向きに歩く
    p.x = post.x - ux * 1.6; p.z = post.z - uz * 1.6; const x0 = p.x, z0 = p.z;
    let near = 9, far = 0;
    for (let i = 0; i < 900; i++) { p.mode = 'walk'; step(s, { ...NO_INPUT, mx: ux + uz * 0.05, mz: uz - ux * 0.05 }, 1 / 30); near = Math.min(near, Math.hypot(p.x - post.x, p.z - post.z)); far = Math.max(far, (p.x - x0) * ux + (p.z - z0) * uz); }
    expect(near).toBeGreaterThan(0.4); expect(far).toBeGreaterThan(2.6);
  });
  it('確認モードの見どころ', () => {
    const G = (g: string) => checkSpots(t).filter((s) => s.group === g).map((s) => s.name);
    for (const n of NAMES) expect(G('富士山の小屋'), n).toContain(`${n}の正面`);
    expect(G('富士山の道').length).toBeGreaterThanOrEqual(15); expect(G('富士山の山頂').length).toBeGreaterThan(3); expect(G('富士山の五合目').length).toBeGreaterThan(3);
  });
});
