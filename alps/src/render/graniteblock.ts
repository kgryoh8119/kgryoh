// 割れた花崗岩の塊：箱を、ななめの割れ目の面で何度も切り落とした凸多面体。角が大きく欠け、面の大きさがふぞろいになる
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import { patchMaterial } from './shared.ts';

/** 花崗岩の肌：粒、縦の水の筋、黒と黄緑の地衣 */
const SKIN = `{
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  // 面の向きは 3 つに分ける（向きをそのまま使うと、座標が大きいので画素ごとにちらつく）
  vec2 q = abs(fn.y) > 0.62 ? vW.xz : abs(fn.x) > abs(fn.z) ? vW.zy : vW.xy;
  float near = 1.0 - smoothstep(18.0, 90.0, length(vW - cameraPosition)), st = abs(fn.y) > 0.62 ? vnoise(q * 0.9) : vnoise(vec2(q.x * 2.3, q.y * 0.28));
  diffuseColor.rgb *= 1.0 + 0.30 * (st - 0.5) + 0.24 * (vnoise(q * 0.45 + 3.1) - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.074, 0.068), (0.3 + 0.25 * near) * smoothstep(0.56, 0.80, vnoise(q * 1.3 + 7.3) * 0.6 + vnoise(q * 4.3) * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.15), near * 0.34 * smoothstep(0.62, 0.82, vnoise(q * 3.1 + 11.0)));
  diffuseColor.rgb *= 1.0 + near * (0.16 * (vnoise(q * 21.0) - 0.5) + 0.14 * (vnoise(q * 7.0) - 0.5));
}`;

/** 割れた花崗岩の材質（色は塊ごとの色に掛ける） */
export function graniteMaterial(key: string): THREE.Material {
  const base = new THREE.MeshLambertMaterial({ flatShading: true });
  base.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${SKIN}`); };
  return patchMaterial(base, { key, wet: 0.7, fade: true, fadeR: 0.45 });
}

type P3 = [number, number, number];
/** 平面 n・p = d の外側を切り落とす。切り口には新しい面を張る */
function cut(faces: P3[][], n: P3, d: number): P3[][] {
  const out: P3[][] = [], rim: P3[] = [], D = (p: P3) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d;
  for (const f of faces) {
    const g: P3[] = [];
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length], u = D(a), v = D(b);
      if (u <= 0) g.push(a);
      if (u <= 0 !== v <= 0) { const k = u / (u - v), p: P3 = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; g.push(p); if (!rim.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-5)) rim.push(p); }
    });
    if (g.length > 2) out.push(g);
  }
  if (rim.length > 2) {
    const c = rim.reduce((s, p) => [s[0] + p[0] / rim.length, s[1] + p[1] / rim.length, s[2] + p[2] / rim.length] as P3, [0, 0, 0] as P3);
    const a = new THREE.Vector3(rim[0][0] - c[0], rim[0][1] - c[1], rim[0][2] - c[2]).normalize(), b = new THREE.Vector3(...n).cross(a), q = new THREE.Vector3();
    out.push(rim.map((p) => { q.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]); return { p, w: Math.atan2(q.dot(b), q.dot(a)) }; }).sort((x, y) => x.w - y.w).map((x) => x.p));
  }
  return out;
}

/**
 * 1×1×1 の箱（まん中が原点）を切った塊。n は切る回数、chip は切りこみの深さ（0〜1）。
 * tip を渡すと、上へ向かって細くとがる（0 はとがらない）
 */
export function graniteBlock(seed: number, n = 9, chip = 0.5, tip = 0): THREE.BufferGeometry {
  const h = 0.5, v = (x: number, y: number, z: number): P3 => [x * h, y * h, z * h], r = (i: number, k: number) => hash2(seed * 13 + 5, i, k);
  let F: P3[][] = [
    [v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)], [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)],
    [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)], [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)],
    [v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1)], [v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)],
  ];
  for (let i = 0; i < n; i++) {
    // 角と縁を、ふぞろいな向きに落とす。深さは、その向きの箱の出っぱりから測る
    const az = (i / n + 0.35 * (r(i, 1) - 0.5)) * Math.PI * 2 * 1.62, el = (r(i, 2) - 0.32) * 1.5, c = Math.cos(el), q: P3 = [Math.cos(az) * c, Math.sin(el), Math.sin(az) * c];
    F = cut(F, q, h * (Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2])) * (1 - chip * (0.22 + 0.42 * r(i, 3))));
  }
  if (tip > 0) for (let i = 0; i < 4; i++) { const az = i * 1.57 + r(i, 7) * 0.9, q = new THREE.Vector3(Math.cos(az), 0.35 + 0.5 * tip * r(i, 8) + 0.25 * tip, Math.sin(az)).normalize(); F = cut(F, [q.x, q.y, q.z], q.dot(new THREE.Vector3(Math.cos(az) * (0.24 - 0.13 * tip), 0.42, Math.sin(az) * (0.24 - 0.13 * tip)))); }
  const pos: number[] = [];
  for (const f of F) for (let i = 1; i < f.length - 1; i++) pos.push(...f[0], ...f[i], ...f[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
