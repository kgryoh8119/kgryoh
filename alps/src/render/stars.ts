// 星（点）：赤経・赤緯の星を、日付と時刻の恒星時で回して空に置く（位置の計算は sim/stars.ts）。
// 明るさと大きさは等級から、色は色指数 B−V から。地平線の近くは大気で暗く、雲がかかる所は隠れる
import { onLang, tr } from '../i18n/index.ts';
import * as THREE from 'three';
import { constellations, makeStars } from '../sim/stars.ts';
import { PLANETS, planetsAt, type Planet } from '../sim/planets.ts';
import { LAYER_FAR, U } from './shared.ts';

const bvColor = (bv: number): [number, number, number] => {
  if (bv < 0) return [0.74, 0.83, 1.0];
  if (bv < 0.3) return [0.9, 0.94, 1.0];
  if (bv < 0.6) return [1.0, 0.98, 0.93];
  if (bv < 1.0) return [1.0, 0.91, 0.78];
  if (bv < 1.4) return [1.0, 0.84, 0.64];
  return [1.0, 0.74, 0.52];
};

/** 星座線と名前。名前は 1 枚の絵に並べて、点として貼る */
function createLines() {
  // 惑星の名前は、星座のうしろに並べる（位置は setPlanets が入れる）
  const R = 890, cons = [...constellations(), ...PLANETS.map((p) => ({ id: p.id, name: p.name, v: [0, 0, -1] as [number, number, number], seg: [] as [number, number, number][] }))], N = 10, CELL = 128;
  const seg = new Float32Array(cons.reduce((n, c) => n + c.seg.length, 0) * 3);
  let k = 0;
  for (const c of cons) for (const q of c.seg) { seg[k++] = q[0] * R; seg[k++] = q[1] * R; seg[k++] = q[2] * R; }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(seg, 3));
  const cv = document.createElement('canvas');
  cv.width = cv.height = N * CELL;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const draw = () => { g.clearRect(0, 0, cv.width, cv.height); cons.forEach((c, i) => {
    let px = 24;
    const name = tr(c.name);
    do g.font = `600 ${px}px sans-serif`; while (g.measureText(name).width > CELL - 6 && --px > 9);
    g.fillText(name, ((i % N) + 0.5) * CELL, (Math.floor(i / N) + 0.5) * CELL);
  }); };
  draw();
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  onLang(() => { draw(); tex.needsUpdate = true; });
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cons.flatMap((c) => c.v.map((q) => q * R))), 3));
  ng.setAttribute('aCell', new THREE.BufferAttribute(new Float32Array(cons.flatMap((_, i) => [i % N, Math.floor(i / N)])), 2));
  const mk = (name: boolean) => new THREE.ShaderMaterial({
    uniforms: { ...U, uTex: { value: tex }, uPx: { value: Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) } },
    vertexShader: `
      ${name ? 'attribute vec2 aCell; varying vec2 vCell; uniform float uPx;' : ''}
      varying float vUp;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vUp = normalize(w.xyz - cameraPosition).y;
        gl_Position = (projectionMatrix * viewMatrix * w).xyww;
        ${name ? 'vCell = aCell; gl_PointSize = 88.0 * uPx;' : ''}
      }`,
    fragmentShader: `
      uniform float uStars; uniform float uOvercast; varying float vUp;
      ${name ? 'uniform sampler2D uTex; varying vec2 vCell;' : ''}
      void main() {
        float a = uStars * (1.0 - uOvercast) * smoothstep(0.0, 0.2, vUp) * ${name ? `0.75 * texture2D(uTex, (vCell + gl_PointCoord) / ${N}.0).a` : '0.3'};
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.5, 0.7, 1.0) * a, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  return [new THREE.LineSegments(lg, mk(false)), new THREE.Points(ng, mk(true))];
}

export interface Stars { points: THREE.Points; lines: THREE.Object3D[]; /** 星座線を出す */ showLines: boolean; setFrame(m: number[], cam: THREE.Vector3): void; /** 惑星をその日時の所へ */ setPlanets(doy: number, hour: number, year: number): void; planets: Planet[]; /** 流れ星を 1 つ流す */ meteor(cam: THREE.Vector3): void; /** 流れ星を進める */ step(dt: number): void; trail: THREE.Object3D }
export function createStars(): Stars {
  // 最後の 4 つは惑星（位置と明るさは setPlanets が入れる）
  const fixed = makeStars(), st = [...fixed, ...PLANETS.map((p) => ({ v: [0, 0, -1] as [number, number, number], mag: 9, bv: p.bv }))];
  const R = 900;
  const still = new Float32Array(st.length).fill(0, 0, fixed.length).fill(1, fixed.length);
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
  geo.setAttribute('aStill', new THREE.BufferAttribute(still, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uPx: { value: Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) } },
    vertexShader: /* glsl */ `
      attribute float aMag;
      attribute vec3 aCol;
      attribute float aStill;
      uniform float uStars;
      uniform vec3 uSunDir;
      uniform float uPx;
      uniform float uTime;
      uniform float uLim;
      uniform float uDamp;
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
        // 空の明るさ・目の慣れで、暗い星から見えなくなる
        a *= smoothstep(uLim + 0.25, uLim - 0.9, aMag);
        // 地平線の近くは大気で暗く（高度 15° より下で弱まる）
        a *= smoothstep(-0.01, 0.26, vDir.y);
        // 湿気の多い夜は、低い星から消える（いちばん湿った夜で高度 25° ほどまで）
        a *= mix(1.0, smoothstep(0.02, 0.45, vDir.y), uDamp);
        // またたき（明るい星ほど目立つ。惑星はほとんどまたたかない）
        a *= 1.0 - mix(0.15, 0.02, aStill) + mix(0.15, 0.02, aStill) * sin(uTime * 3.1 + position.x * 0.37 + position.z * 0.21);
        // 明るい星と惑星は、空が暗くなりきる前から見える（始まる高さは sim/planets.ts の duskElev と同じ）
        float el = degrees(asin(clamp(uSunDir.y, -1.0, 1.0))), e0 = -1.5 - max(0.0, aMag + 4.4);
        vA = a * max(uStars, aMag < 1.6 ? smoothstep(e0, e0 - 4.0, el) : 0.0);
        vCol = aCol;
        gl_PointSize = sz * uPx;
      }`,
    fragmentShader: /* glsl */ `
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
        float a = vA * disc * (1.0 - uOvercast) * (1.0 - cov);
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
  const lines = createLines();
  // 流れ星：短い線が 0.4〜0.9 秒で走って消える
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0.95]), 3));
  const tm = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const trail = new THREE.Line(tg, tm);
  trail.frustumCulled = false; trail.renderOrder = -9; trail.layers.set(LAYER_FAR); trail.visible = false;
  const m0 = new THREE.Vector3(), m1 = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  let mt = 1, ml = 1, pk = NaN;
  for (const o of lines) { o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = -9; o.layers.set(LAYER_FAR); }
  return {
    points, lines, showLines: false, trail, planets: [],
    setPlanets(doy, hour, year) {
      // 惑星は 1 時間に 0.1° も動かないので、30 分ごとに計算し直す
      const k = year * 1e5 + doy * 48 + Math.floor(hour * 2);
      if (k === pk) return;
      pk = k;
      this.planets = planetsAt(doy, hour, year);
      const names = (lines[1] as THREE.Points).geometry.attributes.position as THREE.BufferAttribute, n0 = names.count - PLANETS.length;
      this.planets.forEach((p, i) => {
        const [x, y, z] = p.eq, j = fixed.length + i;
        geo.attributes.position.setXYZ(j, x * R, y * R, z * R);
        geo.attributes.aMag.setX(j, p.mag);
        // 名前は点に重ならないよう、少し北へずらす
        const q = new THREE.Vector3(x, y, z + 0.06).normalize().multiplyScalar(890);
        names.setXYZ(n0 + i, q.x, q.y, q.z);
      });
      geo.attributes.position.needsUpdate = geo.attributes.aMag.needsUpdate = names.needsUpdate = true;
    },
    meteor(cam) {
      const az = Math.random() * Math.PI * 2, el = 0.35 + Math.random() * 0.8, d = Math.random() * Math.PI * 2;
      m0.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
      m1.copy(m0).add(new THREE.Vector3(Math.cos(d) * 0.25, -0.12 - Math.random() * 0.12, Math.sin(d) * 0.25)).normalize();
      mt = 0; ml = 0.4 + Math.random() * 0.5;
      trail.position.copy(cam);
    },
    step(dt) {
      if (mt >= 1) { trail.visible = false; return; }
      mt += dt / ml;
      const u = Math.min(1, mt);
      a.lerpVectors(m0, m1, Math.max(0, u - 0.35)).normalize().multiplyScalar(880);
      b.lerpVectors(m0, m1, u).normalize().multiplyScalar(880);
      const p = tg.attributes.position as THREE.BufferAttribute;
      p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true;
      tm.opacity = Math.sin(Math.PI * u) * U.uStars.value * (1 - U.uOvercast.value);
      trail.visible = tm.opacity > 0.02;
    },
    setFrame(m, cam) {
      points.matrix.set(m[0], m[1], m[2], cam.x, m[3], m[4], m[5], cam.y, m[6], m[7], m[8], cam.z, 0, 0, 0, 1);
      points.matrixWorldNeedsUpdate = true;
      points.visible = U.uSunDir.value.y < -0.02;
      for (const o of lines) { o.matrix.copy(points.matrix); o.matrixWorldNeedsUpdate = true; o.visible = points.visible && this.showLines; }
    },
  };
}
