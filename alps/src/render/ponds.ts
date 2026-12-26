// 山の池の水面（sim/ponds.ts の岸の線と高さ）。水面の作り方は大正池・明神池と同じ（lake.ts）。
// 雪にうまった時期は出さない。映り込みは、いちばん近い池に 60 m まで近づいたときだけ
import * as THREE from 'three';
import type { Terrain } from '../sim/terrain.ts';
import { TONES, crisp, pondDist, pondHeight, type Pond, type PondSet } from '../sim/ponds.ts';
import { heightBase, trailDistAt } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { grassCol } from './canopy.ts';
import { createLake, type Lake } from './lake.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';
import { lump } from './stonework.ts';

/** 水面を描く距離と、映り込みを描く距離（m） */
const SEE = 2600, MIRROR = 60;
let rimMat: THREE.Material | null = null;

export interface Ponds {
  group: THREE.Group;
  setTerrain(t: Terrain): void;
  update(cam: THREE.PerspectiveCamera): void;
  /** 池のそばの水面を、近い順に渡す（映り込みを描くのは 1 つだけ） */
  mirror(rect: THREE.Vector4, renderer: THREE.WebGLRenderer, scene: THREE.Scene, far: THREE.PerspectiveCamera, near: THREE.PerspectiveCamera, scale: number, every: number): void;
}

/** 岸の縁：水に半分つかった石と、垂れたスゲの株。季節の草の色で描く */
function rimGeo(t: Terrain, list: Pond[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], stones = [srgb(170, 166, 156), srgb(148, 144, 134), srgb(188, 184, 172)], g = new THREE.Color(), c = new THREE.Color();
  const v = (p: [number, number, number], k: THREE.Color) => { pos.push(...p); col.push(k.r, k.g, k.b); };
  for (const p of list) {
    if (p.buried) continue;
    const [r0, g0, b0] = grassCol(t, p.level); g.setRGB(r0, g0, b0);
    const st = 0.42;
    for (let j = 0; j < (p.z1 - p.z0) / st; j++) for (let i = 0; i < (p.x1 - p.x0) / st; i++) {
      const h = (k: number) => hash2(i, j, 820 + k), x = p.x0 + (i + h(0)) * st, z = p.z0 + (j + h(1)) * st, d = pondDist(p, x, z);
      if (d < -0.45 || d > 0.9 || trailDistAt(t, x, z) < 1.3) continue;
      const lake = p.level - p.drop, y = Math.max(heightBase(t, x, z), d < 0.25 ? p.level - 0.12 : -1);
      if (d < 0.45 && h(2) < (p.tone === 'sand' ? 0.1 : 0.16)) { const s = 0.1 + 0.2 * h(3) ** 1.6; lump({ pos, idx, v: (q, k) => v(q, k) }, [x, Math.max(y, lake - 0.05) + s * 0.25, z], s * 1.3, s * 0.62, s, h(4) * 6.3, c.copy(stones[Math.floor(h(5) * 3)]).multiplyScalar(0.8 + 0.3 * h(6)), i * 31 + j, 0.45); }
      else if (d > -0.15 && h(2) > (p.tone === 'sand' ? 0.86 : 0.5)) {
        // 株：外へ曲がって垂れる葉を 7 枚
        const L = 0.2 + 0.24 * h(3);
        for (let n = 0; n < 7; n++) {
          const a = (n + hash2(i * 7 + n, j, 831)) * 0.9, e = L * (0.7 + 0.5 * hash2(i, j * 7 + n, 832)), o = Math.cos(a), f = Math.sin(a), w = 0.014, b = pos.length / 3;
          c.copy(g).multiplyScalar(0.62 + 0.3 * hash2(i + n, j, 833)); v([x - f * w, y - 0.03, z + o * w], c); v([x + f * w, y - 0.03, z - o * w], c);
          c.multiplyScalar(1.45); v([x + o * e * 0.42 - f * w, y + e * 0.85, z + f * e * 0.42 + o * w], c); v([x + o * e * 0.42 + f * w, y + e * 0.85, z + f * e * 0.42 - o * w], c); v([x + o * e, y + e * 0.72, z + f * e], c);
          idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

export function createPonds(): Ponds {
  let rim: THREE.Mesh | null = null, rimKey = '';
  const group = new THREE.Group();
  let all: { p: Pond; lake: Lake }[] = [];
  const make = (S: PondSet, p: Pond) => createLake({
    key: `pond-${p.tone}`, any: true, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, step: Math.max(p.x1 - p.x0, p.z1 - p.z0) > 90 ? 1.5 : 1, level: p.level, near: MIRROR, body: TONES[p.tone].body, clear: p.tone === 'clear' ? 0.75 : 1, gloss: crisp(p) ? 0.06 : 0.02,
    has: (x, z) => pondDist(p, x, z) <= 0.9,
    // 岸の外でも少し水があることにする（ふちは地面が隠す）
    at: (x, z) => [p.level, Math.max(0, p.level - pondHeight(S, x, z, p.level + 0.4)), 0],
  });
  return {
    group,
    setTerrain(t) {
      const S = t.ponds;
      if (S && all[0]?.p !== S.list[0]) {
        group.clear(); rim?.geometry.dispose(); rim = null; rimKey = '';
        // 水面の形は、雪のない時期の底から作る
        const was = S.list.map((p) => p.buried);
        for (const p of S.list) p.buried = false;
        all = S.list.map((p) => ({ p, lake: make(S, p) }));
        for (const a of all) { a.lake.setTerrain(t); group.add(a.lake.group); }
        S.list.forEach((p, i) => { p.buried = was[i]; });
      }
      group.visible = !!S;
      const L = (S?.list ?? []).filter(crisp), key = L.length ? `${t.region.id}:${t.season.month}:${t.season.day}:${L.map((p) => +p.buried).join('')}` : '';
      if (key !== rimKey) {
        rimKey = key; if (rim) { group.remove(rim); rim.geometry.dispose(); rim = null; }
        if (key) { rim = new THREE.Mesh(rimGeo(t, L), (rimMat ??= patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'pond-rim' }))); rim.layers.set(LAYER_FAR); rim.layers.enable(LAYER_NEAR); rim.frustumCulled = false; rim.receiveShadow = true; group.add(rim); }
      }
      for (const a of all) a.lake.setDrop(a.p.drop);
    },
    update(cam) {
      const c = cam.position;
      if (rim) rim.visible = all.some(({ p }) => crisp(p) && Math.hypot(p.x - c.x, p.z - c.z) < 180);
      for (const { p, lake } of all) lake.group.visible = !p.buried && p.drop < p.depth && Math.hypot(p.x - c.x, p.z - c.z) < SEE;
    },
    mirror(rect, renderer, scene, far, near, scale, every) {
      if (!group.visible) return;
      const c = far.position, on = all.filter((a) => a.lake.group.visible);
      let best = -1, bd = Infinity;
      on.forEach(({ p }, i) => { const d = Math.hypot(Math.max(p.x0 - c.x, 0, c.x - p.x1), Math.max(p.z0 - c.z, 0, c.z - p.z1)); if (d < bd) { bd = d; best = i; } });
      on.forEach(({ lake }, i) => { lake.setNearRect(rect); lake.mirror(renderer, scene, far, near, i === best && bd < MIRROR ? scale : 0, every); });
    },
  };
}
