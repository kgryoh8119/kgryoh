// 雨・雪：カメラのまわりの箱の中で降らせる（計算はシェーダーで行う）
import * as THREE from 'three';
import { LAYER_NEAR } from './shared.ts';

export interface Precip {
  group: THREE.Group;
  update(cam: THREE.Vector3, time: number, o: { rain: number; snow: number; wind: number; windDir: number; day: number }): void;
}

const BOX = 36;

export function createPrecip(): Precip {
  const group = new THREE.Group();
  const N = 4000;
  // 雨：線（上の点と下の点）
  const rp = new Float32Array(N * 2 * 3), re = new Float32Array(N * 2), ri = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const x = Math.random() * BOX, y = Math.random() * BOX, z = Math.random() * BOX, r = Math.random();
    for (let e = 0; e < 2; e++) {
      const k = i * 2 + e;
      rp[k * 3] = x; rp[k * 3 + 1] = y; rp[k * 3 + 2] = z;
      re[k] = e; ri[k] = r;
    }
  }
  const uni = {
    uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uAmt: { value: 0 }, uWind: { value: new THREE.Vector2() },
    uBright: { value: 1 },
  };
  const vs = (snow: boolean) => /* glsl */ `
    attribute float aEnd;
    attribute float aRnd;
    uniform vec3 uCam;
    uniform float uTime;
    uniform float uAmt;
    uniform vec2 uWind;
    varying float vA;
    void main() {
      float fall = ${snow ? '1.1 + aRnd * 0.6' : '9.0 + aRnd * 3.0'};
      vec3 p = position;
      vec2 drift = uWind * uTime * ${snow ? '0.8' : '0.6'};
      ${snow ? 'drift += vec2(sin(uTime * 0.9 + aRnd * 30.0), cos(uTime * 0.7 + aRnd * 20.0)) * 0.6;' : ''}
      p.y = mod(p.y - uTime * fall, ${BOX.toFixed(1)});
      p.x = mod(p.x + drift.x - uCam.x, ${BOX.toFixed(1)});
      p.z = mod(p.z + drift.y - uCam.z, ${BOX.toFixed(1)});
      vec3 w = uCam + p - vec3(${(BOX / 2).toFixed(1)});
      ${snow ? '' : 'w -= vec3(uWind.x, -fall, uWind.y) * 0.045 * aEnd;'}
      vA = aRnd < uAmt ? 1.0 : 0.0;
      vec4 mv = viewMatrix * vec4(w, 1.0);
      gl_Position = projectionMatrix * mv;
      ${snow ? 'gl_PointSize = clamp(90.0 / -mv.z, 1.0, 9.0);' : ''}
    }`;
  const fs = (snow: boolean) => /* glsl */ `
    varying float vA;
    uniform float uBright;
    void main() {
      if (vA < 0.5) discard;
      ${snow ? 'vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;' : ''}
      gl_FragColor = vec4(vec3(${snow ? '0.95, 0.96, 1.0' : '0.75, 0.8, 0.88'}) * uBright, ${snow ? '0.9' : '0.35'});
    }`;
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  rg.setAttribute('aEnd', new THREE.BufferAttribute(re, 1));
  rg.setAttribute('aRnd', new THREE.BufferAttribute(ri, 1));
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: uni, vertexShader: vs(false), fragmentShader: fs(false), transparent: true, depthWrite: false }));
  const sp = new Float32Array(N * 3), sr = new Float32Array(N), se = new Float32Array(N);
  for (let i = 0; i < N; i++) { sp[i * 3] = Math.random() * BOX; sp[i * 3 + 1] = Math.random() * BOX; sp[i * 3 + 2] = Math.random() * BOX; sr[i] = Math.random(); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aEnd', new THREE.BufferAttribute(se, 1));
  sg.setAttribute('aRnd', new THREE.BufferAttribute(sr, 1));
  const snowU = { ...uni, uAmt: { value: 0 } };
  const snow = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: snowU, vertexShader: vs(true), fragmentShader: fs(true), transparent: true, depthWrite: false }));
  for (const m of [rain, snow]) { m.frustumCulled = false; m.layers.set(LAYER_NEAR); group.add(m); }
  return {
    group,
    update(cam, time, o) {
      uni.uCam.value.copy(cam);
      uni.uTime.value = time;
      uni.uWind.value.set(Math.sin(o.windDir) * o.wind, Math.cos(o.windDir) * o.wind);
      uni.uAmt.value = Math.min(1, o.rain);
      snowU.uAmt.value = Math.min(1, o.snow);
      uni.uBright.value = 0.15 + 0.85 * o.day;
      rain.visible = o.rain > 0.01;
      snow.visible = o.snow > 0.01;
    },
  };
}
