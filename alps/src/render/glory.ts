// ブロッケン現象：太陽と反対の谷側の霧に、自分の影と虹色の輪を描く。出る条件は sim/cloudsea.ts
// 輪の大きさは角度で決まる（霧の粒が小さいほど大きい）。ここでは 1 つめの赤い輪を 3.4° ほどにする（推定）
import * as THREE from 'three';
import { LAYER_NEAR } from './shared.ts';

const DIST = 56, HALF = 52;
export function createGlory() {
  const u = { uA: { value: 0 }, uTime: { value: 0 }, uK: { value: HALF / DIST }, uSun: { value: new THREE.Color(1, 1, 1) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 v; uniform float uA, uTime, uK; uniform vec3 uSun;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float ring(float r, float c, float w) { float d = (r - c) / w; return exp(-d * d); }
      void main() {
        float r = length(v), deg = degrees(atan(r * uK));
        // 流れる霧
        float w = n(v * 5.0 + vec2(uTime * 0.09, uTime * 0.05)) * 0.6 + n(v * 13.0 + vec2(uTime * 0.16, -uTime * 0.04)) * 0.4;
        float mist = min(1.0, 0.66 + 0.5 * w) * (1.0 - smoothstep(0.25, 1.0, r + (w - 0.5) * 0.5)) * smoothstep(0.42, -0.02, v.y + (w - 0.5) * 0.35);
        mist = max(mist, 0.94 * (1.0 - smoothstep(5.0, 26.0, deg + (w - 0.5) * 16.0)));
        // 虹の輪：内側が青、外側が赤。2 つめは淡い
        vec3 g = vec3(ring(deg, 3.4, 0.55), ring(deg, 2.8, 0.5), ring(deg, 2.3, 0.5)) * 0.6
          + vec3(ring(deg, 6.2, 0.8), ring(deg, 5.3, 0.75), ring(deg, 4.5, 0.75)) * 0.17 + vec3(1.0, 0.96, 0.88) * 0.3 * exp(-deg * deg / 2.6);
        // 自分の影：頭が輪のまん中。体は下へ太く、ぼけてのびる
        vec2 q = v * degrees(uK);
        float head = 1.0 - smoothstep(0.24, 0.46, length(q * vec2(1.0, 0.86)));
        float k = clamp(-q.y / 5.5, 0.0, 1.0), wide = 0.3 + 0.62 * smoothstep(0.04, 0.16, k) + 0.5 * k;
        float body = (1.0 - smoothstep(wide * 0.72, wide * 1.25, abs(q.x))) * smoothstep(0.1, -0.25, q.y) * (1.0 - smoothstep(0.35, 1.0, k));
        float sh = max(head, body * 0.85);
        vec3 c = uSun * (vec3(0.6, 0.635, 0.69) * (0.8 + 0.2 * w) + g) * (1.0 - 0.58 * sh);
        gl_FragColor = vec4(c, mist * smoothstep(0.0, 0.55, uA));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.layers.set(LAYER_NEAR); m.frustumCulled = false; m.renderOrder = 6; m.visible = false;
  let a = 0;
  return {
    mesh: m,
    /** b：向きと濃さ（出ていなければ null）、at：頭の位置 */
    update(b: { a: number; x: number; y: number; z: number } | null, at: THREE.Vector3, dt: number, day: number) {
      a += ((b?.a ?? 0) - a) * Math.min(1, dt * 0.8);
      m.visible = a > 0.02;
      if (!m.visible) return;
      u.uA.value = a; u.uTime.value += dt; u.uSun.value.setRGB(1, 0.95, 0.87).multiplyScalar(0.35 + 0.75 * day);
      if (b) { m.position.set(at.x + b.x * DIST, at.y + b.y * DIST, at.z + b.z * DIST); m.lookAt(at); }
    },
    get a() { return a; },
  };
}
