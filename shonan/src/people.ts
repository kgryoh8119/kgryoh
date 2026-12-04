// 人の形（ランナー・観客）と、服の色だけを人ごとに変える材質。
import * as THREE from 'three';

interface Part { g: THREE.BufferGeometry; c: [number, number, number]; mask: number }

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g.toNonIndexed();
}

function merge(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], mask: number[] = [];
  for (const p of parts) {
    const a = p.g.getAttribute('position'), n = p.g.getAttribute('normal');
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(...p.c); mask.push(p.mask);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 1));
  return g;
}

const SKIN: [number, number, number] = [0.93, 0.76, 0.62];
const DARK: [number, number, number] = [0.13, 0.13, 0.16];
const WHITE: [number, number, number] = [1, 1, 1];
const SHOE: [number, number, number] = [0.95, 0.95, 0.95];

/** 走る人（中ほどの歩幅の姿勢）。+Z が前 */
export function runnerGeometry(): THREE.BufferGeometry {
  return merge([
    { g: box(0.13, 0.78, 0.15, -0.1, 0.45, 0.16, -0.45), c: DARK, mask: 0 }, // 前の脚
    { g: box(0.13, 0.78, 0.15, 0.1, 0.45, -0.16, 0.45), c: DARK, mask: 0 }, // 後ろの脚
    { g: box(0.14, 0.09, 0.26, -0.1, 0.05, 0.36), c: SHOE, mask: 0 },
    { g: box(0.14, 0.09, 0.26, 0.1, 0.07, -0.36), c: SHOE, mask: 0 },
    { g: box(0.38, 0.56, 0.22, 0, 1.12, 0.04, 0.12), c: WHITE, mask: 1 }, // 胴（服の色）
    { g: box(0.09, 0.42, 0.1, -0.24, 1.12, -0.12, 0.7), c: WHITE, mask: 1 }, // 腕
    { g: box(0.09, 0.42, 0.1, 0.24, 1.12, 0.18, -0.7), c: WHITE, mask: 1 },
    { g: box(0.2, 0.22, 0.22, 0, 1.53, 0.08), c: SKIN, mask: 0 }, // 頭
    { g: box(0.22, 0.08, 0.24, 0, 1.66, 0.08), c: DARK, mask: 0.6 }, // 帽子・髪
  ]);
}

/** 立って応援する人（冬の上着） */
export function spectatorGeometry(): THREE.BufferGeometry {
  return merge([
    { g: box(0.32, 0.8, 0.2, 0, 0.4, 0), c: DARK, mask: 0 },
    { g: box(0.44, 0.62, 0.28, 0, 1.1, 0), c: WHITE, mask: 1 },
    { g: box(0.1, 0.55, 0.1, -0.28, 1.45, 0.05, -0.2), c: WHITE, mask: 1 }, // 上げた腕
    { g: box(0.1, 0.55, 0.1, 0.28, 1.45, 0.05, -0.2), c: WHITE, mask: 1 },
    { g: box(0.22, 0.24, 0.22, 0, 1.55, 0), c: SKIN, mask: 0 },
    { g: box(0.24, 0.1, 0.24, 0, 1.7, 0), c: DARK, mask: 0 },
  ]);
}

/** aMask の所だけ aTint（人ごとの色）をかける材質 */
export function tintMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMask;\nattribute vec3 aTint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_COLOR\n vColor.rgb = mix(vColor.rgb, vColor.rgb * aTint, aMask);\n#endif');
  };
  return m;
}

/** 人ごとの色をつけたインスタンス描画 */
export function crowdMesh(geo: THREE.BufferGeometry, n: number, colorOf: (i: number, c: THREE.Color) => void): THREE.InstancedMesh {
  const g = geo.clone();
  const tint = new Float32Array(n * 3); const c = new THREE.Color();
  for (let i = 0; i < n; i++) { colorOf(i, c); tint[i * 3] = c.r; tint[i * 3 + 1] = c.g; tint[i * 3 + 2] = c.b; }
  g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  const m = new THREE.InstancedMesh(g, tintMaterial(), n);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.castShadow = true;
  return m;
}

/** 行列を直接書く（Y 軸まわりの回転・一様な拡大・移動） */
export function setTRS(arr: Float32Array, i: number, x: number, y: number, z: number, cos: number, sin: number, s: number, sy = s) {
  const o = i * 16;
  arr[o] = cos * s; arr[o + 1] = 0; arr[o + 2] = -sin * s; arr[o + 3] = 0;
  arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = sin * s; arr[o + 9] = 0; arr[o + 10] = cos * s; arr[o + 11] = 0;
  arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}
