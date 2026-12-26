// 花こう岩の割れ目：縦の割れ目 2 方向と、ゆるく寝た割れ目で、岩の面を角ばった塊の階段に見せる（写真：八丁坂の右の岩、宝剣岳の鎖場）。
// 面の三角形の向きではなく、世界の位置と、なめらかな面の傾きから、塊ごとの立ち上がりと上の面を決めるので、下の格子の三角形が見えない。
// 塊の大きさ（幅 約 1.35 m・高さ 約 2.3 m と、幅 0.55 m・高さ 0.8 m）と、割れ目の向き（全体で 1 つ）は写真の見た目からの推定
import * as THREE from 'three';
import { smoothstep } from '../sim/noise.ts';
import { hash2 } from '../sim/trees.ts';

/** 縦の割れ目の向き（世界の x, z）。山域で 1 つ */
const AX = [0.84, 0.5426] as const;

export const JOINT_GLSL = `
/** 1 つの大きさの塊。wp 世界の位置、N 面の向き、sz 塊の幅と高さ。戻り値は塊の面の向き、w は 割れ目の暗さ（0〜1）。tone は塊ごとの濃さ（-0.5〜0.5） */
vec4 jointFace(vec3 wp, vec3 N, vec2 sz, out float tone) {
  vec2 p = vec2(wp.x * ${AX[0]} + wp.z * ${AX[1]}, wp.z * ${AX[0]} - wp.x * ${AX[1]}), n = vec2(N.x * ${AX[0]} + N.z * ${AX[1]}, N.z * ${AX[0]} - N.x * ${AX[1]});
  // 柱は少し傾き、割れ目は少しだけゆらぐ
  p += wp.y * vec2(0.2, -0.13); p += sz.x * 0.22 * (vec2(vnoise(wp.zy * (0.7 / sz.x)), vnoise(wp.xy * (0.7 / sz.x) + 5.0)) - 0.5);
  bool side = abs(n.x) > abs(n.y); float u = (side ? p.y : p.x) / sz.x, q = (side ? p.x : p.y) / (sz.x * 2.6), dir = sign(side ? n.x : n.y);
  // 縦の割れ目の間は、ふぞろい
  float c = floor(u), fu = fract(u), b0 = 0.36 * hash12(vec2(c, 3.0)), b1 = 1.0 - 0.36 * hash12(vec2(c + 1.0, 7.0));
  if (fu < b0) { c -= 0.5; b1 = b0; b0 = -0.2; } else if (fu > b1) { c += 0.5; b0 = b1; b1 = 1.2; }
  float r1 = hash12(vec2(c * 2.0, floor(q) + (side ? 40.0 : 0.0)));
  // 段：柱ごとに高さをずらし、上の面を少し傾ける
  float v = wp.y / (sz.y * (0.6 + 0.8 * r1)) + 19.0 * r1 + (r1 - 0.5) * 0.9 * (fu - 0.5) + 0.1 * (vnoise(wp.xz * (0.9 / sz.x) + 9.0 * r1) - 0.5), lv = floor(v), fv = v - lv;
  float r2 = hash12(vec2(lv, c * 2.0 + 17.0)), r3 = hash12(vec2(c * 2.0 + 31.0, lv + 5.0));
  float rise = clamp(1.0 - N.y * N.y, 0.0, 1.0), soft = 0.07;
  vec2 h2 = side ? vec2(${AX[0]}, ${AX[1]}) * dir : vec2(${-AX[1]}, ${AX[0]}) * dir, s2 = vec2(-h2.y, h2.x);
  // 立ち上がりの面と、上の面
  vec3 R = normalize(vec3(h2.x + s2.x * (r2 - 0.5) * 0.7, 0.04 + 0.34 * r3, h2.y + s2.y * (r2 - 0.5) * 0.7)), T = normalize(vec3(h2.x * 0.3 * r2 + s2.x * (r3 - 0.5) * 0.5, 1.0, h2.y * 0.3 * r2 + s2.y * (r3 - 0.5) * 0.5));
  float k = smoothstep(rise - soft, rise + soft, fv);
  // 割れ目の暗さ：縦の割れ目と、立ち上がりの根もと
  float du = min(fu - b0, b1 - fu) * sz.x, dv = min(fv, 1.0 - fv) * sz.y, w = 0.03 * sz.x + 0.01;
  float dark = max((1.0 - smoothstep(w * 0.3, w * 1.8, du)) * (0.35 + 0.65 * r2) * smoothstep(0.08, 0.3, rise), (1.0 - smoothstep(w * 0.4, w * 2.6, dv)) * smoothstep(0.03, 0.2, rise) * 0.8 * smoothstep(0.25, 0.8, r3));
  tone = r2 - 0.5 + 0.25 * k;
  return vec4(normalize(mix(R, T, k)), dark);
}
/** 大小 2 段の割れ目を重ねる。戻り値は面の向き、w は 暗さ。wt は、遠くで細かすぎて見えない分を消した強さ */
vec4 joints(vec3 wp, vec3 N, float px, out float tone, out float wt) {
  float t1, t2 = 0.0; vec4 a = jointFace(wp, N, vec2(1.35, 2.3), t1);
  float k2 = 1.0 - smoothstep(0.04, 0.16, px); wt = 1.0 - smoothstep(0.16, 0.6, px); tone = t1;
  if (k2 > 0.0) { vec4 b = jointFace(wp * 1.01 + 3.3, normalize(mix(a.xyz, N, 0.3)), vec2(0.55, 0.8), t2); a.xyz = normalize(mix(a.xyz, b.xyz, 0.42 * k2)); a.w = max(a.w, 0.6 * k2 * b.w); tone += 0.35 * k2 * t2; }
  return a;
}`;

/** 面の形につける段：割れ目の柱（1.7×1.3 m）ごとに高さをずらした、高さ約 1.2 m の階段。y は世界の高さで、段にした高さを返す */
export function stairs(x: number, y: number, z: number): number {
  const a = (x * AX[0] + z * AX[1] + 0.2 * y) / 1.7, b = (z * AX[0] - x * AX[1] - 0.13 * y) / 1.3, i = Math.floor(a), j = Math.floor(b), r = hash2(i, j, 91), H = 0.8 + 0.7 * hash2(i, j, 92), v = y / H + r + 0.22 * (a - i - 0.5) * (r - 0.5), n = Math.floor(v), f = v - n;
  return (n + (f < 0.62 ? 0.16 * f : 0.1 + 0.9 * smoothstep(0.62, 1, f)) - v) * H + y;
}

/**
 * 角の丸い、割れた岩：中心から見た半径を、平面（割れ目）の集まりから、なめらかに求める。1×1×1 の箱に収まり、まん中が原点。
 * n は箱の 6 面のほかに切る面の数、chip は切りこみの深さ、soft は縁の丸さ（大きいほど丸い）、seg は 1 辺の分け方、taper は上の細さ（1 で同じ太さ）、dome は頂の丸さ
 */
export function roundRock(seed: number, o: { n?: number; chip?: number; soft?: number; seg?: number; taper?: number; dome?: number } = {}, rnd: (i: number, k: number) => number = (i, k) => { const s = Math.sin(seed * 78.233 + i * 12.9898 + k * 37.719) * 43758.5453; return s - Math.floor(s); }): THREE.BufferGeometry {
  const { n = 5, chip = 0.4, soft = 0.09, seg = 6, taper = 1, dome = 0 } = o, P: [number, number, number, number][] = [], e = 1 / soft;
  const add = (x: number, y: number, z: number, d: number) => { const l = Math.hypot(x, y, z); P.push([x / l, y / l, z / l, d]); };
  const w = 0.5 * (1 + taper) * 0.5, lean = (0.5 - 0.5 * taper) * 0.9;
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + (rnd(i, 1) - 0.5) * 0.24; add(Math.cos(a), lean + (rnd(i, 2) - 0.5) * 0.14, Math.sin(a), w * (0.94 + 0.12 * rnd(i, 3)) / Math.hypot(1, lean)); }
  add((rnd(5, 1) - 0.5) * 0.24, 1, (rnd(5, 2) - 0.5) * 0.24, 0.49); add(0, -1, 0, 0.5);
  for (let i = 0; i < n; i++) { const a = (i / n + 0.3 * rnd(i, 5)) * 6.283, y = (rnd(i, 6) - 0.25) * 1.3, c = [Math.cos(a), y, Math.sin(a)], l = Math.hypot(...c); add(c[0], c[1], c[2], ((Math.abs(c[0]) * w + Math.abs(y) * 0.5 + Math.abs(c[2]) * w) / l) * (1 - chip * (0.25 + 0.45 * rnd(i, 7)))); }
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg), p = g.attributes.position, v = new THREE.Vector3(), N: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let s = 0, gx = 0, gy = 0, gz = 0;
    for (const [x, y, z, d] of P) { const q = (x * v.x + y * v.y + z * v.z) / d; if (q > 0) { const f = q ** e; s += f; const m = f / q / d; gx += x * m; gy += y * m; gz += z * m; } }
    let r = s ** (-1 / e); if (dome) r *= 1 - dome * Math.max(0, v.y) ** 2 * (v.x * v.x + v.z * v.z);
    p.setXYZ(i, v.x * r, v.y * r, v.z * r); const l = Math.hypot(gx, gy, gz); N.push(gx / l, gy / l, gz / l);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.deleteAttribute('uv');
  return g;
}
