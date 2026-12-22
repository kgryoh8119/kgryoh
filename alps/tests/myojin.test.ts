// 明神橋：位置と寸法、歩いて渡れること、欄干と踊り場の縁、川岸の形、明神岳の見通し
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightAt, heightBase, nearestTrail, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { stepExtras } from '../src/sim/bodysound.ts';
import { treesNear } from '../src/sim/trees.ts';
import { MYO, MYO_PEOPLE, myoDeckY, myoShore, myoUV, myoWalkY, myoXZ } from '../src/sim/myojin.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const at = (u: number, v: number) => { const [x, z] = myoXZ(u, v); return { x, z }; };
/** 橋の座標の点から点へ、まっすぐ歩く。着いた所を返す */
function walk(from: [number, number], to: [number, number], sec = 110) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 });
  const p = s.player, a = at(...from), b = at(...to);
  Object.assign(p, { x: a.x, z: a.z, y: heightAt(s.terrain, a.x, a.z), onTrail: true });
  let y1 = -Infinity, plank = false;
  for (let i = 0; i < sec * 20; i++) {
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) break;
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
    y1 = Math.max(y1, p.y);
    plank ||= stepExtras(s, 1, false, 0).includes('plank');
  }
  const [u, v] = myoUV(p.x, p.z);
  return { u, v, y1, plank, hp: p.hp };
}

describe('橋の寸法', () => {
  it('地図の橋の線と 3 m 以内で重なり、長さは約 50 m。床は水面から 2 m 以上ある', () => {
    const b = t.bridges.filter((q) => q.name === '明神橋');
    expect(b.length).toBe(1);
    expect(b[0].len).toBe(52);
    // OpenStreetMap の橋の線の両端（way 150718336）
    for (const [x, z, e] of [[9319.5, 19011.8, -1], [9299.7, 18961.1, 1]]) { const [u, v] = myoUV(x, z); expect(Math.abs(v)).toBeLessThan(3); expect(Math.sign(u)).toBe(e); expect(Math.abs(Math.abs(u) - 26)).toBeLessThan(3); }
    for (let u = -22; u <= 22; u += 4) { const q = at(u, 0); expect(myoDeckY(t.myojin!, u) - heightBase(t, q.x, q.z), `u=${u}`).toBeGreaterThan(2); }
  });
  it('右岸に沿う流れと、左岸へ寄る流れのあいだに、白い川原がある', () => {
    const k = (u: number, v: number) => { const q = at(u, v); return myoShore(q.x, q.z)!; };
    expect(k(19, 0).water).toBeGreaterThan(0.9);
    expect(k(-8, 0).water).toBeGreaterThan(0.9);
    expect(k(5, 30).gravel).toBeGreaterThan(0.8);
    expect(k(-6, -45).gravel).toBeGreaterThan(0.8);
    expect(t.myojin!.steps).toBeGreaterThanOrEqual(4);
  });
});

describe('歩く', () => {
  it('左岸の石段の下から、右岸の道まで渡れる。逆も。床板の音がする', () => {
    const go = walk([-33, 0.6], [34, 0]), back = walk([34, 0], [-33, 0.6]);
    expect(go.u).toBeGreaterThan(33);
    expect(back.u).toBeLessThan(-32);
    expect(go.y1).toBeGreaterThan(1529.5);
    expect(go.plank).toBe(true);
    expect(go.hp).toBeGreaterThan(95);
  });
  it('左岸の坂からも踊り場に上がれる', () => { expect(walk([-35, -2.6], [-26.8, -1]).u).toBeGreaterThan(-27.6); });
  it('欄干は越えられず、踊り場の縁からも落ちない', () => {
    for (const s of [-1, 1]) expect(Math.abs(walk([4, 0], [4, s * 6], 12).v)).toBeLessThan(MYO.w / 2);
    expect(Math.abs(walk([-26.8, 0], [-26.8, 8], 12).v)).toBeLessThan(MYO.landV);
  });
  it('地図の道は橋の真ん中と石段を通り、段差の壁を横切らない', () => {
    for (let u = -32; u <= 29; u += 1) { const q = at(u, 0); expect(nearestTrail(t, q.x, q.z).dist, `u=${u}`).toBeLessThan(0.7); }
    for (const tr of t.trails) for (const p of tr.pts) {
      const [u, v] = myoUV(p.x, p.z);
      if (Math.abs(v) < MYO.landV && u > MYO.u0 - MYO.land && u < MYO.u1 + 1.5) expect(myoWalkY(t.myojin!, p.x, p.z), `${tr.name} ${u.toFixed(1)},${v.toFixed(1)}`).not.toBeNull();
    }
  });
});

describe('眺めとたもと', () => {
  it('橋の正面に明神岳が見える', () => {
    const p = t.places.find((q) => q.name === '明神岳')!, o = at(-20, 0), eye = myoDeckY(t.myojin!, -20) + 1.6, d = Math.hypot(p.x - o.x, p.z - o.z), [u, v] = myoUV(p.x, p.z);
    expect(Math.abs(Math.atan2(v, u))).toBeLessThan(0.35);
// 手前の低い尾根にさえぎられず、いちばん高く見えるのは明神岳の南の峰（主峰の 700 m ほど手前、2500 m より上）
    let best = -9, by = 0, bq = 0;
    for (let q = 60; q < d + 60; q += 15) { const f = q / d, y = heightAt(t, o.x + (p.x - o.x) * f, o.z + (p.z - o.z) * f), a = (y - eye) / q; if (a > best) { best = a; by = y; bq = q; } }
    expect(by).toBeGreaterThan(2500); expect(bq).toBeGreaterThan(1700);
  });
  it('橋の上と石段に木が生えない。人は橋の真ん中を空けて立つ', () => {
    for (const tr of treesNear(t, MYO.x, MYO.z, 45)) { const [u, v] = myoUV(tr.x, tr.z); expect(Math.abs(u) < 34 && Math.abs(v) < 3, `${u},${v}`).toBe(false); }
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = MYO.x; s.player.z = MYO.z;
    stepNpcs(s, 0.5);
    const st = s.npcs.filter((n) => n.still);
    expect(st.length).toBeGreaterThan(2);
    expect(st.length).toBeLessThanOrEqual(MYO_PEOPLE.length);
    for (const n of st) { const [u, v] = myoUV(n.x, n.z); if (Math.abs(u) < 26) { expect(Math.abs(v)).toBeGreaterThan(0.4); expect(n.y).toBeCloseTo(myoDeckY(t.myojin!, u), 1); } }
  });
});
