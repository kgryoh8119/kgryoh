// 花の形（種ごとに、花びらの数・形・色・草丈を変える）。軽くするため、形ごとに InstancedMesh 1 つにまとめる（props.ts）。
// 種の表（色・草丈・大きさ・咲く月・標高・場所）は sim/zukan.ts の SPECIES。
import * as THREE from 'three';
import { FLOWER_SHAPES } from '../sim/zukan.ts';

type Shape = (typeof FLOWER_SHAPES)[number];

/** 花びら 1 枚（中心から外へのひし形。上向きに少し反る） */
function petals(n: number, pos: number[], col: number[], cx = 0, cy = 0, cz = 0, r = 1, tilt = 0.25) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * 0.42 * r, pz = dx * 0.42 * r;
    const mx = cx + dx * 0.55 * r, mz = cz + dz * 0.55 * r, my = cy + tilt * 0.55 * r;
    const tx = cx + dx * r, tz = cz + dz * r, ty = cy + tilt * r;
    pos.push(cx, cy, cz, mx + px, my, mz + pz, tx, ty, tz, cx, cy, cz, tx, ty, tz, mx - px, my, mz - pz);
    for (let i = 0; i < 6; i++) col.push(1, 1, 1);
  }
  // 花の中心（やや黄みの小さな三角）
  const c = 0.16 * r;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, b = ((k + 1) / 3) * Math.PI * 2;
    pos.push(cx, cy + 0.08 * r, cz, cx + Math.cos(a) * c, cy + 0.05 * r, cz + Math.sin(a) * c, cx + Math.cos(b) * c, cy + 0.05 * r, cz + Math.sin(b) * c);
    for (let i = 0; i < 3; i++) col.push(0.95, 0.85, 0.45);
  }
}

function build(shape: Shape): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  if (shape === 'star5') petals(5, pos, col);
  else if (shape === 'star6') petals(6, pos, col);
  else if (shape === 'cluster') {
    // 小さな花が 3 つ寄り集まる
    petals(5, pos, col, 0, 0, 0, 0.62);
    petals(5, pos, col, 0.8, -0.15, 0.2, 0.55);
    petals(5, pos, col, -0.35, -0.3, -0.7, 0.55);
  } else if (shape === 'bell') {
    // うつむく釣り鐘：上がすぼまり、下が開く 6 角の筒
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const t = 0.35, b = 1;
      const A = [Math.cos(a0) * t, 1.3, Math.sin(a0) * t], B = [Math.cos(a1) * t, 1.3, Math.sin(a1) * t];
      const C = [Math.cos(a0) * b, 0, Math.sin(a0) * b], D = [Math.cos(a1) * b, 0, Math.sin(a1) * b];
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
      for (let i = 0; i < 6; i++) col.push(i < 3 ? 1 : 0.85, i < 3 ? 1 : 0.85, i < 3 ? 1 : 0.85);
    }
  } else {
    // 穂（コバイケイソウ）：下が太く先が細い 6 角の円すい（y 0〜1、半径 1 → 0.2）
    const n = 6;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      pos.push(Math.cos(a0), 0, Math.sin(a0), 0, 1, 0, Math.cos(a1), 0, Math.sin(a1));
      const k2 = 0.8 + 0.2 * (k % 2);
      col.push(k2, k2, k2, 1, 1, 1, k2, k2, k2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 花の形（FLOWER_SHAPES の順） */
export const flowerGeos = (): THREE.BufferGeometry[] => FLOWER_SHAPES.map(build);
