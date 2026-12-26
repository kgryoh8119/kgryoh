// 近くで見た花こう岩：割れた塊の形、割れ目の段、小屋のまわりの広場、鎖場の道に岩の面がかぶさらないこと
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type * as THREE from 'three';
import { createHokenRock } from '../src/render/hokenrock.ts';
import { roundRock, stairs } from '../src/render/joints.ts';
import { decodeCore } from '../src/sim/data.ts';
import { applySeason, buildTerrain, heightAt, heightBase, placeByName, trailDistAt } from '../src/sim/terrain.ts';

const D = 'public/data/kisokoma', t = buildTerrain(decodeCore(JSON.parse(readFileSync(`${D}/core.json`, 'utf8')), new Uint8Array(readFileSync(`${D}/core.bin.gz`))));
applySeason(t, 'summer', undefined, { month: 8, day: 5 });
const surf = (x: number, z: number) => heightBase(t, x, z);

/** その場所に立ったときの、岩の面の頂点（描いている三角形のものだけ）[x, 地面からの高さ, z, 岩の割合] */
function skin(px: number, pz: number) {
  const h = createHokenRock(); h.rebuild(t, px, pz, surf);
  const out: number[][] = [];
  h.group.traverse((o) => {
    const m = o as THREE.Mesh, g = m.geometry, r = g?.attributes.aRock, p = g?.attributes.position;
    if (!r || !m.visible || !g.index) return;
    const seen = new Set<number>(), n = Math.min(g.index.count, g.drawRange.start + g.drawRange.count);
    for (let i = g.drawRange.start; i < n; i++) seen.add(g.index.getX(i));
    for (const i of seen) out.push([p.getX(i), p.getY(i) - surf(p.getX(i), p.getZ(i)), p.getZ(i), r.getX(i)]);
  });
  return out;
}

describe('近くで見た花こう岩', () => {
  it('塊は 1 m の箱におさまり、面の向きは外を向く', () => {
    for (const s of [1, 7, 41]) {
      const g = roundRock(s, { seg: 4 }), p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        expect(Math.max(Math.abs(p.getX(i)), Math.abs(p.getY(i)), Math.abs(p.getZ(i)))).toBeLessThan(0.66);
        expect(p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)).toBeGreaterThan(0);
      }
    }
  });
  it('段は、元の高さから 1.6 m より離れず、棚と立ち上がりができる', () => {
    let flat = 0, steep = 0;
    for (let i = 0; i < 4000; i++) {
      const x = (i % 40) * 1.7, z = Math.floor(i / 40) * 1.3, y = 2800 + (i % 97) * 0.13, a = stairs(x, y, z), b = stairs(x, y + 0.05, z);
      expect(Math.abs(a - y)).toBeLessThan(1.6);
      if ((b - a) / 0.05 < 0.4) flat++; else if ((b - a) / 0.05 > 1.6) steep++;
    }
    expect(flat).toBeGreaterThan(1200); expect(steep).toBeGreaterThan(400);
  });
  it('宝剣山荘の壁から 15 m は、岩の面が地面より上に出ない', () => {
    const h = t.huts.find((q) => q.name?.includes('宝剣山荘')) ?? (() => { const p = placeByName(t, '宝剣山荘')!; return [...t.huts, ...t.blds].filter((q) => q.hw * q.hd > 20).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; })();
    const V = skin(h.x, h.z), R = Math.min(h.hw, h.hd) + 14;
    expect(V.length).toBeGreaterThan(500);
    expect(V.filter((v) => Math.hypot(v[0] - h.x, v[2] - h.z) < R && v[1] > 0.02)).toEqual([]);
  });
  it('宝剣岳の道の上には岩の面がかぶさらず、山頂のまわりには岩がある', () => {
    const p = placeByName(t, '宝剣岳')!, V = skin(p.x, p.z);
    expect(V.filter((v) => v[1] > 0.12 && trailDistAt(t, v[0], v[2]) < 0.7).length).toBe(0);
    expect(V.filter((v) => v[3] > 0.6 && v[1] > 0.3 && Math.hypot(v[0] - p.x, v[2] - p.z) < 30).length).toBeGreaterThan(300);
    expect(Math.abs(heightAt(t, p.x, p.z) - 2931)).toBeLessThan(6);
  });
});
