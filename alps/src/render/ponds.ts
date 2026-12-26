// 山の池の水面（sim/ponds.ts の岸の線と高さ）。水面の作り方は大正池・明神池と同じ（lake.ts）。
// 雪にうまった時期は出さない。映り込みは、いちばん近い池に 60 m まで近づいたときだけ
import * as THREE from 'three';
import type { Terrain } from '../sim/terrain.ts';
import { TONES, pondDist, pondHeight, type Pond, type PondSet } from '../sim/ponds.ts';
import { createLake, type Lake } from './lake.ts';

/** 水面を描く距離と、映り込みを描く距離（m） */
const SEE = 2600, MIRROR = 60;

export interface Ponds {
  group: THREE.Group;
  setTerrain(t: Terrain): void;
  update(cam: THREE.PerspectiveCamera): void;
  /** 池のそばの水面を、近い順に渡す（映り込みを描くのは 1 つだけ） */
  mirror(rect: THREE.Vector4, renderer: THREE.WebGLRenderer, scene: THREE.Scene, far: THREE.PerspectiveCamera, near: THREE.PerspectiveCamera, scale: number, every: number): void;
}

export function createPonds(): Ponds {
  const group = new THREE.Group();
  let all: { p: Pond; lake: Lake }[] = [];
  const make = (S: PondSet, p: Pond) => createLake({
    key: `pond-${p.tone}`, any: true, x0: p.x0, z0: p.z0, x1: p.x1, z1: p.z1, step: Math.max(p.x1 - p.x0, p.z1 - p.z0) > 90 ? 1.5 : 1, level: p.level, near: MIRROR, body: TONES[p.tone].body,
    has: (x, z) => pondDist(p, x, z) <= 0.9,
    // 岸の外でも少し水があることにする（ふちは地面が隠す）
    at: (x, z) => [p.level, Math.max(0, p.level - pondHeight(S, x, z, p.level + 0.4)), 0],
  });
  return {
    group,
    setTerrain(t) {
      const S = t.ponds;
      if (S && all[0]?.p !== S.list[0]) {
        group.clear();
        // 水面の形は、雪のない時期の底から作る
        const was = S.list.map((p) => p.buried);
        for (const p of S.list) p.buried = false;
        all = S.list.map((p) => ({ p, lake: make(S, p) }));
        for (const a of all) { a.lake.setTerrain(t); group.add(a.lake.group); }
        S.list.forEach((p, i) => { p.buried = was[i]; });
      }
      group.visible = !!S;
      for (const a of all) a.lake.setDrop(a.p.drop);
    },
    update(cam) {
      const c = cam.position;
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
