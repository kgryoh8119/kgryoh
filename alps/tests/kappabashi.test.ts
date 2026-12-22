// 河童橋：寸法、歩いて渡れること、欄干と橋台、岸の形、橋からの見通し、たもとの人
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, heightAt, heightBase, hutsNear, insideHut, nearestTrail, type Terrain } from '../src/sim/terrain.ts';
import { cloneTerrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { treesNear } from '../src/sim/trees.ts';
import { FAR_PEAKS } from '../src/sim/farpeaks.ts';
import { KAPPA, KAPPA_BENCHES, KAPPA_PEOPLE, KAPPA_WILLOWS, kappaDeckY, kappaPaved, kappaShore, kappaUV, kappaWalkY, kappaXZ } from '../src/sim/kappabashi.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
const at = (u: number, v: number) => { const [x, z] = kappaXZ(u, v); return { x, z }; };
/** 橋の座標の点から点へ、まっすぐ歩く。着いた所を返す */
function walk(from: [number, number], to: [number, number], sec = 90) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 });
  const p = s.player, a = at(...from), b = at(...to);
  Object.assign(p, { x: a.x, z: a.z, y: heightAt(s.terrain, a.x, a.z), onTrail: true });
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < sec * 20; i++) {
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) break;
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const [u, v] = kappaUV(p.x, p.z);
  return { u, v, y0, y1, hp: p.hp };
}

describe('橋の寸法', () => {
  it('長さ 36.6 m・幅 3.1 m。床は水面から 2 m 以上ある', () => {
    const b = t.bridges.find((q) => q.name === '河童橋')!;
    expect(b.len).toBeCloseTo(36.6, 5);
    expect(b.w).toBe(3.1);
    for (let u = -2; u <= 14; u += 2) { const q = at(u, 0); expect(kappaDeckY(t.kappa!, u) - heightBase(t, q.x, q.z), `u=${u}`).toBeGreaterThan(2); }
  });
  it('橋の下は水が流れ、両岸に川原か土手がある', () => {
    const k = (u: number, v: number) => { const q = at(u, v); return kappaShore(q.x, q.z)!; };
    expect(k(6, 0).water).toBeGreaterThan(0.9);
    expect(k(-10, 20).gravel).toBeGreaterThan(0.8);
    for (const e of t.kappa!.ends) { expect(e.steps).toBeGreaterThanOrEqual(2); expect((e.y - e.foot) / e.steps).toBeLessThan(0.21); expect((e.y - e.foot) / e.steps).toBeGreaterThan(0.1); }
  });
});

describe('歩く', () => {
  it('右岸の階段の下から、左岸の階段の下まで渡れる。逆も', () => {
    const go = walk([-24, 0], [27.5, 0]), back = walk([27.5, 0], [-24, 0]);
    expect(go.u).toBeGreaterThan(26.5);
    expect(back.u).toBeLessThan(-23);
    expect(go.y1).toBeGreaterThan(1508);
    expect(go.hp).toBeGreaterThan(95);
  });
  it('横の坂からも踊り場に上がれる', () => {
    const r = walk([-18.6, -12.5], [-18.6, -1]), l = walk([23.6, 12.4], [23.6, 1]);
    expect(Math.abs(r.v + 1)).toBeLessThan(0.8);
    expect(Math.abs(l.v - 1)).toBeLessThan(0.8);
  });
  it('欄干は越えられず、踊り場の縁からも落ちない', () => {
    for (const s of [-1, 1]) expect(Math.abs(walk([4, 0], [4, s * 6], 12).v)).toBeLessThan(KAPPA.w / 2);
    expect(Math.abs(walk([-18, 0], [-18, 9], 12).v)).toBeLessThan(KAPPA.landV);
  });
  it('地図の道は、橋の上と階段を通り、段差の壁を横切らない', () => {
    let on = 0;
    for (let u = KAPPA.u0 - 6; u <= KAPPA.u1 + 5; u += 1) { const q = at(u, 0); if (nearestTrail(t, q.x, q.z).dist < 1) on++; }
    expect(on).toBeGreaterThan(44);
    for (const tr of t.trails) for (let i = 1; i < tr.pts.length; i++) {
      const [u, v] = kappaUV(tr.pts[i].x, tr.pts[i].z);
      const E = u < KAPPA.u0 ? t.kappa!.ends[0] : t.kappa!.ends[1], side = Math.sign(v) === E.ramp ? KAPPA.landV + KAPPA.ramp : KAPPA.landV;
      if (Math.abs(v) > side || u < -20 || u > 25) continue;
      expect(kappaWalkY(t.kappa!, tr.pts[i].x, tr.pts[i].z), `${tr.name} ${u.toFixed(1)},${v.toFixed(1)}`).not.toBeNull();
    }
  });
});

describe('橋からの眺め', () => {
  const see = (name: string, v: number) => {
    const p = t.places.find((q) => q.name === name)!, o = at(2.5, v), eye = kappaDeckY(t.kappa!, 2.5) + 1.6, d = Math.hypot(p.x - o.x, p.z - o.z);
    // 地球の丸みは 5 km で 2 m なので数えない。山頂の手前 60 m までで、さえぎる尾根がないか
    for (let q = 30; q < d - 60; q += 15) { const f = q / d; if (heightAt(t, o.x + (p.x - o.x) * f, o.z + (p.z - o.z) * f) > eye + (p.y + 3 - eye) * f) return null; }
    return kappaUV(p.x, p.z)[1];
  };
  it('上流の側に穂高、下流の側に焼岳が見える', () => {
    expect(see('奥穂高岳', -1)).toBeLessThan(-1000);
    expect(see('前穂高岳', -1)).toBeLessThan(-1000);
    // 焼岳は地形の外（遠くの山）なので、向きだけ
    const y = FAR_PEAKS.find((q) => q[0] === '焼岳')!;
    expect(kappaUV((y[2] - t.meta.lonW) * t.meta.mLon, (t.meta.latN - y[1]) * t.meta.mLat)[1]).toBeGreaterThan(1000);
  });
});

describe('たもと', () => {
  it('ベンチとヤナギは、道・建物・水の中にない。石畳に木が生えない', () => {
    for (const [i, q] of [...KAPPA_BENCHES, ...KAPPA_WILLOWS].entries()) {
      const p = at(q.u, q.v), w = kappaShore(p.x, p.z);
      expect(nearestTrail(t, p.x, p.z).dist, `${i}`).toBeGreaterThan(1.6);
      expect(hutsNear(t, p.x, p.z, 1).some((h) => insideHut(h, p.x, p.z, 0.5)), `${i}`).toBe(false);
      expect(w?.water ?? 0, `${i}`).toBeLessThan(0.1);
    }
    for (const tr of treesNear(t, KAPPA.x, KAPPA.z, 45)) expect(kappaPaved(tr.x, tr.z), `${kappaUV(tr.x, tr.z)}`).toBeLessThan(0.3);
  });
  it('人は欄干のそばとたもとに立ち、橋の真ん中は通れる。冬の夜明け前はいない', () => {
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = KAPPA.x; s.player.z = KAPPA.z;
    stepNpcs(s, 0.5);
    const st = s.npcs.filter((n) => n.still);
    expect(st.length).toBeGreaterThan(6);
    for (const n of st) { const [u, v] = kappaUV(n.x, n.z); if (u > KAPPA.u0 && u < KAPPA.u1 && Math.abs(v) < 3) { expect(Math.abs(v)).toBeGreaterThan(0.8); expect(n.y).toBeCloseTo(kappaDeckY(t.kappa!, u), 1); } }
    expect(KAPPA_PEOPLE.length).toBe(13);
    const w = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 3, seed: 4, season: 'winter' });
    w.player.x = KAPPA.x; w.player.z = KAPPA.z;
    stepNpcs(w, 0.5);
    expect(w.npcs.filter((n) => n.still).length).toBe(0);
  });
});
