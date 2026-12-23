// 穂高神社奥宮と明神池：池の形と水面、桟橋を歩けること、池へ入れないこと、鳥居と境内の道をふさがないこと
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, cloneTerrain, heightAt, heightBase, nearestTrail, trailDistAt, type Terrain } from '../src/sim/terrain.ts';
import { NO_INPUT, newGame, step } from '../src/sim/game.ts';
import { stepNpcs } from '../src/sim/party.ts';
import { stepExtras } from '../src/sim/bodysound.ts';
import { treesNear } from '../src/sim/trees.ts';
import { insideHut } from '../src/sim/terrain.ts';
import { BOATS, HAISHO, ISLETS, OKU, OKU_BLDS, OKU_DEAD, OKU_PEOPLE, PIER, TORII, haiXZ, okuDist, okuHeight, okuSolids, okuWalkY, pierUV, pierXZ } from '../src/sim/okumiya.ts';

const D = new URL('../public/data/alps/', import.meta.url);
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer'); }, 60_000);
/** 点から点へ、まっすぐ歩く */
function walk(a: [number, number], b: [number, number], sec = 60) {
  const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 9, seed: 4 }), p = s.player;
  Object.assign(p, { x: a[0], z: a[1], y: heightAt(s.terrain, ...a), onTrail: true });
  let plank = false, wet = 9, n = 0;
  for (; n < sec * 20; n++) {
    const dx = b[0] - p.x, dz = b[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.4) break;
    s.npcs.length = 0;
    step(s, { ...NO_INPUT, mx: dx / d, mz: dz / d }, 0.05);
    plank ||= stepExtras(s, 1, false, 0).includes('plank');
    if (okuWalkY(p.x, p.z) === null) wet = Math.min(wet, okuDist(p.x, p.z));
  }
  return { x: p.x, z: p.z, y: p.y, hp: p.hp, plank, wet, sec: n / 20 };
}

describe('池の形', () => {
  it('水面は平らで、岸は水より高い。広さは 1.4〜1.9 ha', () => {
    let wet = 0;
    for (let z = OKU.z0 + 1; z < OKU.z1; z += 2) for (let x = OKU.x0 + 1; x < OKU.x1; x += 2) {
      const d = okuDist(x, z);
      if (d < 0) wet += 4;
      if (d < -1) expect(heightBase(t, x, z), `${x},${z}`).toBeLessThan(OKU.level - 0.05);
      else if (d > 1.6 && d < 5) expect(heightBase(t, x, z), `${x},${z}`).toBeGreaterThan(OKU.level);
    }
    expect(wet).toBeGreaterThan(14000); expect(wet).toBeLessThan(19000);
  });
  it('岩の小島は水の上に出ていて、二之池に 10 以上ある。立ち枯れの木は水の中に立つ', () => {
    for (const [x, z] of ISLETS) expect(okuHeight(x, z, OKU.level), `${x},${z}`).toBeGreaterThan(OKU.level - 0.1);
    expect(ISLETS.filter(([x, z]) => x < 9066 && z > 18824).length).toBeGreaterThanOrEqual(10);
    for (const [x, z] of OKU_DEAD) expect(okuDist(x, z), `${x},${z}`).toBeLessThan(0.3);
  });
  it('地図の道は水の中を通らない', () => {
    for (const tr of t.trails) for (let i = 1; i < tr.pts.length; i++) {
      const a = tr.pts[i - 1], b = tr.pts[i];
      for (const f of [0, 0.5]) expect(okuDist(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f), `${tr.name} ${a.x},${a.z}`).toBeGreaterThan(0.8);
    }
  });
});

describe('歩く', () => {
  it('道から桟橋へ下り、先の賽銭箱の手前まで行ける。床板の音がする', () => {
    const w = walk([9118, 18872], pierXZ(PIER.len + 4, 0), 40), [u, v] = pierUV(w.x, w.z);
    expect(u).toBeGreaterThan(PIER.len - 2.2); expect(u).toBeLessThan(PIER.len - 1.2); expect(Math.abs(v)).toBeLessThan(PIER.w / 2);
    expect(w.y).toBeCloseTo(PIER.y, 1); expect(w.plank).toBe(true); expect(w.hp).toBeGreaterThan(99);
    // 桟橋は道と同じ速さで歩ける（水の中の扱いにならない）
    expect(walk(pierXZ(0.5, 0), pierXZ(8, 0)).sec).toBeLessThan(9);
  });
  it('桟橋の両わきから落ちない。戻って来られる', () => {
    for (const s of [-1, 1]) { const w = walk(pierXZ(6, 0), pierXZ(6, s * 5), 8), [, v] = pierUV(w.x, w.z); expect(Math.abs(v)).toBeLessThan(PIER.w / 2); expect(w.y).toBeCloseTo(PIER.y, 1); }
    const back = walk(pierXZ(8, 0.3), [9118, 18872], 30);
    expect(Math.hypot(back.x - 9118, back.z - 18872)).toBeLessThan(1);
  });
  it('岸からまっすぐ池へは入れない', () => {
    for (const [a, b] of [[[9104, 18866], [9100, 18830]], [[9062, 18868], [9050, 18845]], [[9128, 18858], [9120, 18840]]] as [[number, number], [number, number]][]) expect(walk(a, b, 20).wet).toBeGreaterThan(-1);
  });
  it('鳥居の間を通って、社務所の前から拝所の前まで行ける', () => {
    const q = t.marks!.okuTorii!;
    expect(nearestTrail(t, q.x, q.z).dist).toBeLessThan(0.6);
    expect(Math.hypot(q.x - TORII.x, q.z - TORII.z)).toBeLessThan(0.1);
    const f: [number, number] = [q.x + Math.sin(q.yaw) * 8, q.z + Math.cos(q.yaw) * 8], b: [number, number] = [q.x - Math.sin(q.yaw) * 8, q.z - Math.cos(q.yaw) * 8], w = walk(b, f, 20);
    expect(Math.hypot(w.x - f[0], w.z - f[1])).toBeLessThan(1);
    const h = walk([9147, 18902], haiXZ(0, 2), 40);
    expect(Math.hypot(h.x - haiXZ(0, 2)[0], h.z - haiXZ(0, 2)[1])).toBeLessThan(1);
  });
});

describe('建物と人', () => {
  it('社務所・休憩所・本殿は 1 棟ずつで、道と桟橋への枝道をふさがない', () => {
    for (const q of OKU_BLDS) expect(t.blds.filter((h) => h.own === q.own).length, q.own).toBe(1);
    for (const h of t.blds) if (h.own && h.label !== 'open') for (const tr of t.trails) for (const p of tr.pts) expect(insideHut(h, p.x, p.z, 0.4), `${h.own} ${p.x},${p.z}`).toBe(false);
    for (const [x, z] of okuSolids()) expect(trailDistAt(t, x, z), `${x},${z}`).toBeGreaterThan(1.2);
  });
  it('御船は水に浮かび、桟橋にもう 1 艘にも重ならない', () => {
    for (const q of BOATS.at) { for (const s of [-1, 0, 1]) expect(okuDist(...pierXZ(q.u + s * BOATS.len * 0.4, q.v)), `${q.u} ${s}`).toBeLessThan(0.4); expect(q.v - BOATS.w / 2).toBeGreaterThan(PIER.w / 2); }
    expect(BOATS.at[1].v - BOATS.at[0].v).toBeGreaterThan(BOATS.w);
  });
  it('池と境内に木が生えない。人は桟橋と拝所のまわりに立つ', () => {
    for (const tr of treesNear(t, OKU.x, OKU.z, 130)) expect(okuDist(tr.x, tr.z), `${tr.x},${tr.z}`).toBeGreaterThan(1);
    const s = newGame({ terrain: cloneTerrain(t), weather: 'clear', startHour: 10, seed: 4 });
    s.player.x = HAISHO.x; s.player.z = HAISHO.z + 8;
    stepNpcs(s, 0.5);
    const st = s.npcs.filter((n) => n.still && Math.hypot(n.x - HAISHO.x, n.z - HAISHO.z) < 45);
    expect(st.length).toBeGreaterThan(1); expect(st.length).toBeLessThanOrEqual(OKU_PEOPLE.length);
    for (const n of st) expect(okuDist(n.x, n.z) > 0.2 || okuWalkY(n.x, n.z) !== null, `${n.x},${n.z}`).toBe(true);
  });
});
