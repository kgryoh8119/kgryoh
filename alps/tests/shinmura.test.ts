// 新村橋（架け替え前の吊り橋）：位置と寸法、歩いて渡れること、欄干と塔、川の形、道と木
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { F, buildTerrain, cloneTerrain, fromLonLat, heightBase, nearestTrail, standY, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { stepExtras } from '../src/sim/bodysound.ts';
import { treesNear } from '../src/sim/trees.ts';
import { SHI, SHI_PEOPLE, shiDeckY, shiShore, shiUV, shiWalkY, shiXZ } from '../src/sim/shinmura.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const at = (u: number, v: number) => { const [x, z] = shiXZ(u, v); return { x, z }; };
function walk(route: [number, number][], sec = 160) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 });
  const p = s.player, a = at(...route[0]);
  Object.assign(p, { x: a.x, z: a.z, y: standY(s.terrain, a.x, a.z), onTrail: true });
  let plank = false, k = 1, jump = 0, py = p.y;
  for (let i = 0; i < sec * 20 && k < route.length; i++) {
    const b = at(...route[k]), dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { k++; continue; }
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
    jump = Math.max(jump, Math.abs(p.y - py)); py = p.y;
    plank ||= stepExtras(s, 1, false, 0).includes('plank');
  }
  const [u, v] = shiUV(p.x, p.z);
  return { u, v, y: p.y, plank, jump, hp: p.hp, done: k === route.length };
}

describe('橋の寸法と川', () => {
  it('地図の橋の線と重なり、塔から塔まで 80 m', () => {
    const b = t.bridges.filter((q) => q.name === '新村橋');
    expect(b.length).toBe(1);
    expect(b[0].len).toBe(80);
    expect(SHI.len / SHI.panels).toBe(2);
    // OpenStreetMap の橋の線の両端（way 150718107。長さ 85 m）
    for (const [lat, lon, u1] of [[36.2730475, 137.6904458, 0], [36.2734918, 137.6896778, 80]]) { const [x, z] = fromLonLat(t, lon, lat), [u, v] = shiUV(x, z); expect(Math.abs(v)).toBeLessThan(2.5); expect(Math.abs(u - u1)).toBeLessThan(6); }
  });
  it('床は両岸の地面とつながり、川の上では 3 m 以上あく', () => {
    for (const u of [-1.6, 81.6]) { const q = at(u, 0); expect(Math.abs(shiDeckY(u) - heightBase(t, q.x, q.z)), `u=${u}`).toBeLessThan(0.25); }
    for (let u = 14; u <= 66; u += 4) { const q = at(u, 0); expect(shiDeckY(u) - heightBase(t, q.x, q.z), `u=${u}`).toBeGreaterThan(3); }
  });
  it('左岸寄りに本流、右岸寄りに細い流れ、あいだは白い川原', () => {
    const k = (u: number, v: number) => { const q = at(u, v); return shiShore(q.x, q.z)!; };
    expect(k(16, 0).water).toBeGreaterThan(0.9);
    expect(k(40, 0).gravel).toBeGreaterThan(0.9);
    expect(k(55, 40).water).toBeGreaterThan(0.8);
    expect(k(-12, 0).water + k(-12, 0).gravel).toBeLessThan(0.05);
    const w = at(16, 0), g = at(40, 0), flag = (q: { x: number; z: number }) => t.flags[Math.round(q.z / t.cell) * t.nx + Math.round(q.x / t.cell)] & F.WATER;
    expect(flag(w)).not.toBe(0);
    expect(flag(g)).toBe(0);
  });
});

describe('歩く', () => {
  it('左岸の道から右岸の道まで渡れる。逆も。床板の音がして、足もとが急に跳ばない', () => {
    const way: [number, number][] = [[-20, -0.3], [-6, 0], [0, 0], [80, 0], [88, 0], [104, -0.8]];
    const go = walk(way), back = walk([...way].reverse());
    expect(go.done && back.done).toBe(true);
    expect(go.plank && back.plank).toBe(true);
    expect(Math.max(go.jump, back.jump)).toBeLessThan(0.45);
    expect(Math.min(go.hp, back.hp)).toBeGreaterThan(95);
  });
  it('欄干は越えられず、川の側から橋の上へも入れない', () => {
    for (const s of [-1, 1]) {
      expect(Math.abs(walk([[40, 0], [40, s * 6]], 12).v)).toBeLessThan(SHI.railV);
      expect(Math.abs(walk([[40, s * 6], [40, 0]], 12).v)).toBeGreaterThan(SHI.railV - 0.25);
      // 台の横から、川の側へは落ちない
      const w = walk([[-0.8, 0], [3, s * 1.6]], 12);
      expect(w.y).toBeGreaterThan(SHI.y0 - 0.3);
    }
  });
  it('地図の道は橋の真ん中を通る', () => {
    for (let u = -1; u <= 81; u += 1) { const q = at(u, 0); expect(nearestTrail(t, q.x, q.z).dist, `u=${u}`).toBeLessThan(0.4); expect(shiWalkY(q.x, q.z), `u=${u}`).not.toBeNull(); }
  });
});

describe('たもと', () => {
  it('川原と橋と、たもとの道に木が生えない。人は橋の真ん中を空けて立つ', () => {
    for (const tr of treesNear(t, ...shiXZ(40, 0), 100)) { const [u, v] = shiUV(tr.x, tr.z); expect(u > -16 && u < 96 && Math.abs(v) < 1.8, `${u},${v}`).toBe(false); expect(u > 10 && u < 66 && Math.abs(v) < 30, `${u},${v}`).toBe(false); }
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = SHI.x; s.player.z = SHI.z;
    stepNpcs(s, 0.5);
    const st = s.npcs.filter((n) => n.still);
    expect(st.length).toBeGreaterThan(0);
    expect(st.length).toBeLessThanOrEqual(SHI_PEOPLE.length);
    for (const n of st) { const [u, v] = shiUV(n.x, n.z); if (u > 0 && u < SHI.len) { expect(Math.abs(v)).toBeGreaterThan(0.2); expect(n.y).toBeCloseTo(shiDeckY(u), 1); } }
  });
});
