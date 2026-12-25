// 空の細かい現象の絵：富士山の笠雲（1 回の描画）と、大正池・梓川の川霧（1 回の描画）。出る条件は sim/skyshow.ts
// 虹と、日の出前・日没後の反対側の空は、空の色の式（shared.ts の SKY_GLSL）の中
import * as THREE from 'three';
import { capCloud, mistWater, rainbow, riverMist } from '../sim/skyshow.ts';
import type { GameState } from '../sim/state.ts';
import { TAISHO } from '../sim/taisho.ts';
import { LAYER_FAR, LAYER_NEAR, SKY_GLSL, SUNLIT_GLSL, U } from './shared.ts';

const NOISE = /* glsl */ `
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }`;

/** 富士山の頂上（お鉢の真ん中）。笠雲の半分の大きさ（m）：横と縦（推定） */
const FUJI = { lat: 35.3628, lon: 138.7308, y: 3800 }, CAP = [2300, 300, 1900];
/** 川霧の絵の数の上限 */
const MAX = 260;

export function createSkyShow(ground: { surfaceY(x: number, z: number): number; inNear(x: number, z: number, m?: number): boolean }) {
  const group = new THREE.Group();
  // ---- 笠雲：平たいレンズ形。厚みの分だけ濃く、ふちは薄い
  const capU = { uA: { value: 0 }, uC: { value: new THREE.Vector3() }, uR: { value: new THREE.Vector3(...CAP) } };
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1.04, 40, 16), new THREE.ShaderMaterial({
    uniforms: { ...U, ...capU }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vW; uniform float uCurv; uniform vec3 uC, uR;
      void main() { vW = uC + position * uR; vec3 w = vW; vec2 dd = w.xz - cameraPosition.xz; w.y -= dot(dd, dd) * uCurv; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; uniform float uA, uFogDen; uniform vec3 uC, uR;
      ${SKY_GLSL}
      ${SUNLIT_GLSL}
      ${NOISE}
      void main() {
        vec3 o = (cameraPosition - uC) / uR, d = (vW - cameraPosition) / uR;
        float dl = length(d); vec3 n0 = d / dl;
        float b = dot(o, n0), q = 1.0 - (dot(o, o) - b * b);
        // 風に流される筋：横に長いむら
        vec3 p = (vW - uC) / uR;
        float w = vn(vec2(p.x * 2.2 + p.z * 1.7, p.y * 5.0)) * 0.6 + vn(vec2(p.x * 7.0 - p.z * 5.0, p.y * 11.0 + 4.0)) * 0.4;
        q -= 0.22 * w;
        if (q <= 0.0) discard;
        float a = smoothstep(0.0, 0.42, sqrt(q)) * 0.96;
        vec3 hit = o + n0 * (-b - sqrt(q)), n = normalize(hit / uR);
        vec3 sunc = mix(vec3(1.02, 1.0, 0.97), vec3(1.35, 0.68, 0.42), uGlow);
        float li = smoothstep(-0.25, 0.8, dot(n, uSunDir)) * smoothstep(-0.05, 0.02, uSunDir.y) * (1.0 - 0.8 * uOvercast);
        vec3 c = (vec3(0.63, 0.68, 0.77) * (0.84 + 0.16 * n.y) * (0.92 + 0.12 * w) + sunc * 0.42 * li) * (0.03 + 0.97 * uDay);
        vec3 vd = vW - cameraPosition; float fd = length(vd), f = 1.0 - exp(-pow(fd * uFogDen, 1.6));
        c = mix(c, skyColor(normalize(vec3(vd.x, abs(vd.y) * 0.25 + 0.01, vd.z))), clamp(f, 0.0, 1.0));
        gl_FragColor = vec4(c, a * uA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  cap.layers.set(LAYER_FAR); cap.frustumCulled = false; cap.renderOrder = 4; cap.visible = false;
  // ---- 川霧：水面の上にただよう、うすい霧の固まり（いつもカメラを向く）。高さ 2〜5 m
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), size = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  g.setAttribute('aAt', at); g.setAttribute('aSize', size);
  const mistU = { uA: { value: 0 }, uT: { value: 0 } };
  const mist = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, ...mistU }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aAt; attribute vec2 aSize; varying vec3 vW; varying vec2 vQ; varying float vS, vK; uniform float uT;
      void main() {
        vec3 c = aAt.xyz; float s = aAt.w * 6.2832;
        c.x += sin(uT * 0.05 + s) * 5.0; c.z += cos(uT * 0.043 + s * 1.7) * 5.0;
        c.y += aSize.y * 0.5;
        vec3 to = cameraPosition - c; float d = max(length(to), 0.01), dh = max(length(to.xz), 0.01); vec3 r = vec3(to.z, 0.0, -to.x) / dh, up = normalize(cross(to / d, r));
        // 上から見下ろすときは、水面にねかせて広げる
        float hh = aSize.y * 0.5 + aSize.x * 0.3 * (1.0 - up.y);
        vW = c + r * position.x * aSize.x * 0.5 + up * position.y * hh;
        vQ = vec2(position.x, position.y); vS = aAt.w;
        vK = smoothstep(4.0, 24.0, d) * (1.0 - smoothstep(190.0, 250.0, d));
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec2 vQ; varying float vS, vK; uniform float uA, uT;
      ${SKY_GLSL}
      ${SUNLIT_GLSL}
      ${NOISE}
      void main() {
        vec2 p = vec2(vQ.x * 1.8 + vS * 31.0 + uT * 0.02, vQ.y * 0.9 - uT * 0.035 + vS * 17.0);
        float n = vn(p) * 0.6 + vn(p * 2.7 + 3.0) * 0.4;
        float a = (1.0 - smoothstep(0.05, 1.0, length(vQ) + (n - 0.5) * 0.5 * (1.0 - length(vQ)))) * (0.4 + 0.8 * n) * 0.5 * uA * vK;
        if (a < 0.004) discard;
        vec3 c = mix(vec3(0.54, 0.60, 0.70), mix(vec3(1.0), vec3(1.25, 0.86, 0.62), uGlow), 0.12 + 0.6 * sunlit(vW) * smoothstep(-0.02, 0.05, uSunDir.y)) * (0.03 + 0.97 * uDay);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mist.layers.set(LAYER_NEAR); mist.frustumCulled = false; mist.renderOrder = 5; mist.visible = false;
  group.add(cap, mist);

  let bow = 0, capK = 0, mistK = 0, bowTo = 0, capTo = 0, mistTo = 0, wait = 0, key = '', last: unknown = null, mx = 1e9, mz = 1e9;
  const h = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  /** 川霧を置き直す：近くは 14 m おき、遠くは 28 m おきに、水の上だけ */
  const place = (px: number, pz: number, low: boolean) => {
    let n = 0;
    const cap = low ? MAX / 2 : MAX;
    for (const [st, r0, r1, w] of [[14, 0, 84, 26], [28, 84, 240, 48]] as const) {
      const i0 = Math.floor((px - r1) / st), j0 = Math.floor((pz - r1) / st), m = Math.ceil((2 * r1) / st);
      for (let j = j0; j <= j0 + m; j++) for (let i = i0; i <= i0 + m; i++) {
        if (n >= cap) break;
        const x = (i + 0.2 + 0.6 * h(i, j)) * st, z = (j + 0.2 + 0.6 * h(j, i + 9)) * st, d = Math.hypot(x - px, z - pz);
        if (d < r0 || d > r1 || (low && h(i + 3, j) > 0.55)) continue;
        const k = mistWater(x, z);
        if (!k || !ground.inNear(x, z)) continue;
        at.setXYZW(n, x, (k === 2 ? TAISHO.level : ground.surfaceY(x, z)) - 0.1, z, h(i, j + 5));
        size.setXY(n++, w * (0.8 + 0.4 * h(i + 1, j)), 2 + 3 * h(i, j + 2) ** 1.4);
      }
    }
    g.instanceCount = n; at.needsUpdate = size.needsUpdate = true;
  };
  return {
    group,
    get bow() { return bow; },
    get cap() { return capK; },
    get mist() { return mistK; },
    /** px, pz：見ている人の足もと。room：小屋の中 */
    update(s: GameState | null, cam: THREE.Vector3, px: number, pz: number, dt: number, low: boolean, room: boolean) {
      if (!s) { cap.visible = mist.visible = false; U.uBow.value = bow = 0; return; }
      wait -= dt;
      const kk = `${s.season.month}/${s.season.day}/${s.weather.now.rain > 0.01}/${s.weather.override?.kind}/${Math.floor(s.hours * 20)}`, cut = last !== s || (s.sandbox && kk !== key);
      if (wait <= 0 || cut) {
        wait = 1; key = kk;
        bowTo = rainbow(s.weather, s.sun.elev); capTo = capCloud(s);
        const y = s.terrain.region.id === 'alps' ? ground.surfaceY(px, pz) : 9999;
        mistTo = riverMist(s, px, pz, y);
        const m = s.terrain.meta;
        capU.uC.value.set((FUJI.lon - m.lonW) * m.mLon, FUJI.y, (m.latN - FUJI.lat) * m.mLat);
      }
      const e = cut ? 1 : Math.min(1, dt * 0.5);
      last = s;
      bow += (bowTo - bow) * e; capK += (capTo - capK) * e; mistK += (mistTo - mistK) * e;
      U.uBow.value = bow < 0.01 || room ? 0 : bow;
      // 雲の中まで登ったら消す（頂上は、雲の中では霧の天気になる）
      const o = Math.hypot((cam.x - capU.uC.value.x) / CAP[0], (cam.y - capU.uC.value.y) / CAP[1], (cam.z - capU.uC.value.z) / CAP[2]), t = Math.max(0, Math.min(1, (o - 1.15) / 1.1));
      capU.uA.value = capK * t * t * (3 - 2 * t);
      cap.visible = capU.uA.value > 0.01 && !room;
      mistU.uA.value = mistK; mistU.uT.value += dt;
      mist.visible = mistK > 0.01 && !room;
      if (mist.visible && (cut || Math.hypot(px - mx, pz - mz) > 18)) { mx = px; mz = pz; place(px, pz, low); }
      if (!mist.visible) mx = 1e9; else if (!g.instanceCount) mist.visible = false;
    },
  };
}
