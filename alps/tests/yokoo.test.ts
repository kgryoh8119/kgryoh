// 横尾大橋：位置と寸法、歩いて渡れること、石段と柵、川岸と対岸の平地の形、木と人の立つ所
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, fromLonLat, heightAt, heightBase, nearestTrail, standY, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { stepExtras } from '../src/sim/bodysound.ts';
import { treesNear } from '../src/sim/trees.ts';
import { YOK, YOK_FOOT, YOK_LOW, YOK_MID, YOK_PEOPLE, yokDeckY, yokShore, yokUV, yokWalkY, yokXZ } from '../src/sim/yokoo.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const at = (u: number, v: number) => { const [x, z] = yokXZ(u, v); return { x, z }; };
/** 橋の座標の点を順に、まっすぐ歩く。着いた所を返す */
function walk(route: [number, number][], sec = 160) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 });
  const p = s.player, a = at(...route[0]);
  Object.assign(p, { x: a.x, z: a.z, y: standY(s.terrain, a.x, a.z), onTrail: true });
  let y1 = -Infinity, plank = false, k = 1;
  for (let i = 0; i < sec * 20 && k < route.length; i++) {
    const b = at(...route[k]), dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { k++; continue; }
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
    y1 = Math.max(y1, p.y);
    plank ||= stepExtras(s, 1, false, 0).includes('plank');
  }
  const [u, v] = yokUV(p.x, p.z);
  return { u, v, y: p.y, y1, plank, hp: p.hp, done: k === route.length };
}

describe('橋の寸法とまわりの地形', () => {
  it('地図の橋の線と重なり、塔から塔まで 72 m。吊り材は 1.5 m おき', () => {
    const b = t.bridges.filter((q) => q.name === '横尾大橋');
    expect(b.length).toBe(1);
    expect(b[0].len).toBe(72);
    expect(YOK.len / YOK.panels).toBe(1.5);
    // OpenStreetMap の橋の線の両端（way 112764667。長さ 65 m）
    for (const [lat, lon, u1] of [[36.2934871, 137.6985643, 0], [36.2937954, 137.6979481, 72]]) { const [x, z] = fromLonLat(t, lon, lat), [u, v] = yokUV(x, z); expect(Math.abs(v)).toBeLessThan(2); expect(Math.abs(u - u1)).toBeLessThan(6); }
  });
  it('踊り場は広場から 4 m ほど上。橋の下は、川の上で 6 m 以上あく', () => {
    const p = at(-24, 3);
    expect(YOK.y0 - heightBase(t, p.x, p.z)).toBeGreaterThan(3.8);
    expect(YOK.y0 - heightBase(t, p.x, p.z)).toBeLessThan(4.5);
    for (let u = 6; u <= 66; u += 4) { const q = at(u, 0); expect(yokDeckY(u) - heightBase(t, q.x, q.z), `u=${u}`).toBeGreaterThan(u > 44 && u < 59 ? 6 : 2.5); }
  });
  it('対岸は平らな林で、斜面ではない（5 m の標高データどおり 1617〜1619 m）', () => {
    for (const [u, v] of [[86, 6], [90, 0], [92, 8]]) { const q = at(u, v), y = heightBase(t, q.x, q.z); expect(y, `${u},${v}`).toBeGreaterThan(1616.5); expect(y, `${u},${v}`).toBeLessThan(1620.5); }
  });
  it('橋の下に、白い川原にはさまれた流れがある', () => {
    const k = (u: number, v: number) => { const q = at(u, v); return yokShore(q.x, q.z)!; };
    expect(k(51.5, 0).water).toBeGreaterThan(0.9);
    expect(k(62, 0).gravel).toBeGreaterThan(0.8);
    expect(k(43, 3).gravel).toBeGreaterThan(0.5);
    expect(k(20, 0).water + k(20, 0).gravel).toBeLessThan(0.05);
  });
  it('石段の下に地面が出ない（踏む面より低い）', () => {
    let n = 0;
    for (let u = -15; u <= 0.4; u += 0.4) for (let v = -7.5; v <= 7.5; v += 0.5) { const q = at(u, v), y = yokWalkY(q.x, q.z); if (y === null) continue; n++; expect(heightAt(t, q.x, q.z), `${u.toFixed(1)},${v}`).toBeLessThan(y - 0.05); }
    expect(n).toBeGreaterThan(300);
    expect(YOK_MID).toBeCloseTo(1619.48, 2);
    expect(YOK_FOOT).toBeCloseTo(1617.86, 2);
  });
});

describe('歩く', () => {
  it('広場から石段を上がって対岸の道まで渡れる。逆も。床板の音がする', () => {
    const way: [number, number][] = [[-20, 6.6], [-12, 5.7], [-8.8, 4.2], [-6.5, 2], [-1.6, 0], [74, 0], [82, -1.4], [88, -6]];
    const go = walk(way), back = walk([...way].reverse());
    expect(go.done && back.done).toBe(true);
    expect(go.y1).toBeGreaterThan(1622);
    expect(go.plank).toBe(true);
    expect(Math.min(go.hp, back.hp)).toBeGreaterThan(95);
  });
  it('下流側の段からも上がれる', () => { const w = walk([[-15, -6.4], [-9.4, -4.1], [-6.5, -2], [-1, 0]]); expect(w.done).toBe(true); expect(w.y).toBeCloseTo(YOK.y0, 1); });
  it('欄干と踊り場・石段の柵は越えられない', () => {
    for (const s of [-1, 1]) {
      expect(Math.abs(walk([[20, 0], [20, s * 6]], 12).v)).toBeLessThan(YOK.w / 2);
      expect(Math.abs(walk([[-1, 0], [-1, s * 8]], 12).v)).toBeLessThan(YOK.landV);
      expect(Math.abs(walk([[-4, 0], [-4, s * 9]], 12).v)).toBeLessThan(4);
      expect(Math.abs(walk([[75, 0], [75, s * 8]], 12).v)).toBeLessThan(YOK.farV);
      // 外からも入れない
      expect(Math.abs(walk([[-4, s * 9], [-4, 0]], 12).v)).toBeGreaterThan(3);
    }
  });
  it('地図の道は石段と橋の真ん中を通る', () => {
    for (let u = -1; u <= 77; u += 1) { const q = at(u, 0); expect(nearestTrail(t, q.x, q.z).dist, `u=${u}`).toBeLessThan(0.7); }
    for (const tr of t.trails) for (const p of tr.pts) {
      const [u, v] = yokUV(p.x, p.z);
      if (u > YOK_LOW && u < YOK.far && Math.abs(v) < 6) expect(yokWalkY(p.x, p.z), `${tr.name} ${u.toFixed(1)},${v.toFixed(1)}`).not.toBeNull();
    }
  });
});

describe('たもと', () => {
  it('橋と石段と広場に木が生えない。人は橋の真ん中を空けて立つ', () => {
    for (const tr of treesNear(t, YOK.x, YOK.z, 95)) { const [u, v] = yokUV(tr.x, tr.z); expect(u > -24 && u < 88 && Math.abs(v) < 3, `${u},${v}`).toBe(false); }
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = YOK.x; s.player.z = YOK.z;
    stepNpcs(s, 0.5);
    const st = s.npcs.filter((n) => n.still);
    expect(st.length).toBeGreaterThan(2);
    expect(st.length).toBeLessThanOrEqual(YOK_PEOPLE.length);
    for (const n of st) { const [u, v] = yokUV(n.x, n.z); if (u > 0 && u < YOK.len) { expect(Math.abs(v)).toBeGreaterThan(0.4); expect(n.y).toBeCloseTo(yokDeckY(u), 1); } }
  });
});
