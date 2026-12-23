// 足もとの崖の印（指示書 19-4、設定で選んだときだけ）：進めない崖との境に、白黒のしまの線と、崖の側へ出る歯を置く。
// 境は進めるかどうかの判定（offcourse.ts）と同じ。登山道から 4 m までは歩けるので出さない
import * as THREE from 'three';
import { cliffEdge, markY, PIECE } from '../sim/cliffmarks.ts';
import type { Terrain } from '../sim/terrain.ts';
import { LAYER_NEAR } from './shared.ts';

/** 出す範囲（人からの m）と、作り直すまでに動く距離（m） */
const R = 42, MOVE = 8;
const WHITE = [0.96, 0.96, 0.94], BLACK = [0.05, 0.05, 0.05];

export function createCliffEdge(scene: THREE.Scene) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'cliffEdge';
  mesh.layers.set(LAYER_NEAR);
  scene.add(mesh);
  let on = false, lx = Infinity, lz = Infinity, lt: Terrain | null = null;

  function build(t: Terrain, x: number, z: number, yOf: (x: number, z: number) => number) {
    const pos: number[] = [], col: number[] = [];
    const v = (a: number, b: number): [number, number, number] => [a, Math.max(markY(t, a, b), yOf(a, b) + 0.06), b];
    const quad = (p: [number, number, number][], c: number[]) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); col.push(...c); } };
    for (const e of cliffEdge(t, x, z, R)) {
      const h = PIECE / 2, W = 0.13;
      // しまの線：半分ずつ白と黒
      for (const [a, b, c] of [[-h, 0, WHITE], [0, h, BLACK]] as [number, number, number[]][])
        quad([v(e.x + e.tx * a - e.dx * W, e.z + e.tz * a - e.dz * W), v(e.x + e.tx * b - e.dx * W, e.z + e.tz * b - e.dz * W), v(e.x + e.tx * b + e.dx * W, e.z + e.tz * b + e.dz * W), v(e.x + e.tx * a + e.dx * W, e.z + e.tz * a + e.dz * W)], c);
      // 崖の側へ出る三角の歯
      const q = 0.3, A = v(e.x - e.tx * (h / 2 + q) + e.dx * W, e.z - e.tz * (h / 2 + q) + e.dz * W), B = v(e.x - e.tx * (h / 2 - q) + e.dx * W, e.z - e.tz * (h / 2 - q) + e.dz * W), C = v(e.x - e.tx * (h / 2) + e.dx * (W + 0.75), e.z - e.tz * (h / 2) + e.dz * (W + 0.75));
      for (const p of [A, B, C]) { pos.push(...p); col.push(...WHITE); }
    }
    mesh.geometry.dispose();
    const g = mesh.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }

  return {
    mesh,
    set(v: boolean) { on = v; if (!on) mesh.visible = false; lx = Infinity; },
    /** redo は地面を作り直したとき */
    update(t: Terrain, x: number, z: number, show: boolean, yOf: (x: number, z: number) => number, redo: boolean) {
      mesh.visible = on && show;
      if (!mesh.visible) return;
      if (t === lt && !redo && Math.hypot(x - lx, z - lz) < MOVE) return;
      lt = t; lx = x; lz = z;
      build(t, x, z, yOf);
    },
  };
}
