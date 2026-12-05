// 空・太陽・遠くの山。
// 太陽：大会の日（12 月 7 日）の、時刻ごとの高さと方角（簡単な天文の式。誤差は 1° ほど）。冬の朝は低く南東から、影が長い。
// 遠くの山：国土地理院の標高タイル（600m 格子、data/far.json）から富士山・箱根・丹沢・伊豆・大島。12 月の富士山は上の方が雪。
// 遠いほど空の色にかすむ（霧とは別に、カメラからの距離で）。
import * as THREE from 'three';

export interface FarData { x0: number; y0: number; step: number; nx: number; ny: number; h: string }

/** 太陽の向き（world：x 東・y 上・z 南）と高度（ラジアン）。t は 0:00 からの秒（日本時間） */
export function sunDir(t: number, lat: number, lon: number, doy: number, out = new THREE.Vector3()) {
  const rad = Math.PI / 180;
  const decl = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10)) * rad;
  const B = 2 * Math.PI * (doy - 81) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // 分
  const solar = t / 60 + (lon - 135) * 4 + eot; // 地方の太陽時（分）
  const H = (solar / 60 - 12) * 15 * rad;
  const phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI; // 北から時計回り
  out.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
  return { dir: out, alt };
}

/** 上は濃い青、地平線は白っぽい空。太陽の方は明るく */
export function makeSky(): { mesh: THREE.Mesh; update: (sun: THREE.Vector3, alt: number) => void } {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uTop: { value: new THREE.Color(0x3f7fd0) }, uHor: { value: new THREE.Color(0xdbe7f0) }, uGlow: { value: new THREE.Color(0xfff1d6) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uSun, uTop, uHor, uGlow; varying vec3 vDir;
      void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(uHor, uTop, pow(h, 0.55));
        float s = max(dot(normalize(vDir), uSun), 0.0); c += uGlow * (pow(s, 12.0) * 0.35 + pow(s, 400.0) * 1.5);
        if (vDir.y < 0.0) c = uHor * 0.97; gl_FragColor = vec4(c, 1.0); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  mesh.onBeforeRender = (_r, _s, cam) => { mesh.position.copy(cam.position); mesh.scale.setScalar((cam as THREE.PerspectiveCamera).far * 0.9); };
  return {
    mesh,
    update: (sun, alt) => {
      mat.uniforms.uSun.value.copy(sun);
      const low = Math.max(0, Math.min(1, 1 - alt / 0.35)); // 低いほど地平線が暖かく
      mat.uniforms.uHor.value.setRGB(0.86 + 0.06 * low, 0.9 + 0.0 * low, 0.94 - 0.08 * low);
    },
  };
}

/** 遠くの山。近くの地形（box の中）は下げて隠す */
export function makeFar(far: FarData, box: { x0: number; y0: number; x1: number; y1: number }, haze: THREE.Color): THREE.Mesh {
  const bin = atob(far.h); const n = far.nx * far.ny;
  const dv = new DataView(new ArrayBuffer(n * 2));
  for (let i = 0; i < n * 2; i++) dv.setUint8(i, bin.charCodeAt(i));
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const c = new THREE.Color(), snow = new THREE.Color(0xf4f6f8), rock = new THREE.Color(0x6d665e), forest = new THREE.Color(0x3d5636), field = new THREE.Color(0x8e9a72);
  for (let j = 0; j < far.ny; j++) for (let i = 0; i < far.nx; i++) {
    const k = j * far.nx + i;
    const x = far.x0 + i * far.step, y = far.y0 + j * far.step;
    let h = dv.getInt16(k * 2, true);
    const inside = x > box.x0 - 300 && x < box.x1 + 300 && y > box.y0 - 300 && y < box.y1 + 300;
    if (inside) h = -60;
    pos[k * 3] = x; pos[k * 3 + 1] = h <= 0 ? -60 : h; pos[k * 3 + 2] = -y;
    if (h > 2350) c.copy(snow);
    else if (h > 1900) c.copy(rock).lerp(snow, (h - 1900) / 450);
    else if (h > 900) c.copy(forest).lerp(rock, (h - 900) / 1000);
    else if (h > 120) c.copy(field).lerp(forest, (h - 120) / 780);
    else c.copy(field);
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  const idx: number[] = [];
  for (let j = 0; j < far.ny - 1; j++) for (let i = 0; i < far.nx - 1; i++) {
    const a = j * far.nx + i, b = a + 1, d = a + far.nx, e = d + 1;
    if (pos[a * 3 + 1] < -50 && pos[b * 3 + 1] < -50 && pos[d * 3 + 1] < -50 && pos[e * 3 + 1] < -50) continue;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHaze = { value: haze };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uHaze;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float dd = length(vWP - cameraPosition);
        float f = 1.0 - exp(-dd / 70000.0);
        f = clamp(f * 1.15 - 0.05 + clamp((900.0 - vWP.y) / 3000.0, 0.0, 0.25) * f, 0.0, 0.9);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, f);`);
  };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return m;
}
