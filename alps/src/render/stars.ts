// 星（点）：赤経・赤緯の星を、日付と時刻の恒星時で回して空に置く（位置の計算は sim/stars.ts）。
// 明るさと大きさは等級から、色は色指数 B−V から。地平線の近くは大気で暗く、雲がかかる所は隠れる
import * as THREE from 'three';
import { makeStars } from '../sim/stars.ts';
import { LAYER_FAR, U } from './shared.ts';

const bvColor = (bv: number): [number, number, number] => {
  if (bv < 0) return [0.74, 0.83, 1.0];
  if (bv < 0.3) return [0.9, 0.94, 1.0];
  if (bv < 0.6) return [1.0, 0.98, 0.93];
  if (bv < 1.0) return [1.0, 0.91, 0.78];
  if (bv < 1.4) return [1.0, 0.84, 0.64];
  return [1.0, 0.74, 0.52];
};

export function createStars(): { points: THREE.Points; setFrame(m: number[], cam: THREE.Vector3): void } {
  const st = makeStars();
  const R = 900;
  const pos = new Float32Array(st.length * 3), mag = new Float32Array(st.length), col = new Float32Array(st.length * 3);
  st.forEach((q, i) => {
    pos.set([q.v[0] * R, q.v[1] * R, q.v[2] * R], i * 3);
    mag[i] = q.mag;
    col.set(bvColor(q.bv), i * 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uPx: { value: Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) } },
    vertexShader: /* glsl */ `
      attribute float aMag;
      attribute vec3 aCol;
      uniform float uPx;
      uniform float uTime;
      varying vec3 vCol;
      varying float vA;
      varying vec3 vDir;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vDir = normalize(w.xyz - cameraPosition);
        vec4 p = projectionMatrix * viewMatrix * w;
        gl_Position = p.xyww;
        // 等級：5 等級で明るさ 100 倍。3 等より明るい星は点を大きく、暗い星は薄く
        float a = clamp(pow(10.0, -0.4 * (aMag - 3.0)), 0.07, 1.0);
        float sz = clamp(1.5 + max(0.0, 3.2 - aMag) * 1.2, 1.5, 7.5);
        // 地平線の近くは大気で暗く（高度 15° より下で弱まる）
        a *= smoothstep(-0.01, 0.26, vDir.y);
        // またたき（明るい星ほど目立つ）
        a *= 0.85 + 0.15 * sin(uTime * 3.1 + position.x * 0.37 + position.z * 0.21);
        vA = a;
        vCol = aCol;
        gl_PointSize = sz * uPx;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uStars;
      uniform float uOvercast;
      uniform float uCloud;
      uniform float uTime;
      varying vec3 vCol;
      varying float vA;
      varying vec3 vDir;
      float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float disc = smoothstep(0.5, 0.15, length(q));
        // 空の球に描く雲（sky.ts）と同じ模様で隠す
        vec3 d = vDir;
        float cov = 0.0;
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.0012, uTime * 0.0005);
          cov = smoothstep(1.02 - uCloud * 0.75, 1.22 - uCloud * 0.6, fbm(p) + 0.25) * smoothstep(0.0, 0.1, d.y) * (1.0 - 0.5 * uOvercast);
        }
        float a = vA * disc * uStars * (1.0 - uOvercast) * (1.0 - cov);
        if (a < 0.003) discard;
        gl_FragColor = vec4(vCol * a * 2.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;
  points.renderOrder = -9;
  points.layers.set(LAYER_FAR);
  return {
    points,
    setFrame(m, cam) {
      points.matrix.set(m[0], m[1], m[2], cam.x, m[3], m[4], m[5], cam.y, m[6], m[7], m[8], cam.z, 0, 0, 0, 1);
      points.matrixWorldNeedsUpdate = true;
      points.visible = U.uStars.value > 0.01;
    },
  };
}
