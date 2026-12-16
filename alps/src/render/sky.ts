// 空：時刻と季節から太陽の位置を決め、青空・朝焼け・夕焼け・星空・雲・雲海をつくる。光（太陽・空の明るさ・月明かり）も
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import type { WeatherKind } from '../sim/weather.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR, SKY_GLSL, U } from './shared.ts';

const NOISE_GLSL = /* glsl */ `
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
`;

export interface SkyOpts {
  hour: number;
  sunElev: number;
  sunAzim: number;
  kind: WeatherKind;
  /** 霧の濃さ（天気の now.fog）と雲の量（now.cloud） */
  fog: number;
  cloud: number;
  /** プレイヤーの標高 */
  py: number;
  /** タイトル画面などで雲海を出す（雲海の高さを決める数 0〜1） */
  sea?: number | null;
}

export interface Sky {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  moon: THREE.DirectionalLight;
  /** 雲海の高さ（なければ -1） */
  seaY: number;
  update(s: GameState | null, cam: THREE.Vector3, opts: SkyOpts): void;
  /** 近景の四角（雲海を近景・遠景に分ける） */
  setNearRect(r: THREE.Vector4): void;
}


export function createSky(): Sky {
  const group = new THREE.Group();

  // ---- 空の球
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 0.0)).xyz;
        vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(position, 1.0)).xyz, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime;
      uniform float uCloud;
      uniform float uStars;
      ${SKY_GLSL}
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float cs = dot(d, uSunDir);
        float sunVis = (1.0 - 0.9 * uOvercast) * smoothstep(-0.03, 0.01, uSunDir.y + d.y * 0.0);
        c += vec3(1.0, 0.86, 0.62) * smoothstep(0.99968, 0.99988, cs) * 40.0 * sunVis;
        // 星
        if (uStars > 0.01 && d.y > -0.02) {
          vec3 p = d * 380.0;
          vec3 ci = floor(p);
          float h = h13(ci);
          if (h > 0.9965) {
            vec3 f = fract(p) - 0.5;
            float b = smoothstep(0.32, 0.0, length(f)) * (h - 0.9965) / 0.0035;
            float tw = 0.75 + 0.25 * sin(uTime * 2.0 + h * 400.0);
            c += vec3(0.85, 0.9, 1.0) * b * b * 3.0 * tw * uStars * (1.0 - uOvercast);
          }
          // 天の川（ぼんやり）
          float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.55, -0.76))) / 0.16, 2.0));
          c += vec3(0.05, 0.055, 0.07) * band * fbm(d.xz * 9.0 + d.y * 3.0) * uStars * (1.0 - uOvercast);
        }
        // 雲（高さ 6 km の板に描いた模様）
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.0012, uTime * 0.0005);
          float n = fbm(p);
          float cov = smoothstep(1.02 - uCloud * 0.75, 1.22 - uCloud * 0.6, n + 0.25);
          float shade = 0.55 + 0.45 * smoothstep(0.3, 0.9, fbm(p * 1.7 + 3.0));
          vec3 lit = mix(vec3(0.9, 0.92, 0.95), vec3(1.25, 0.70, 0.42), uGlow * (0.4 + 0.6 * pow(max(cs, 0.0), 2.0)));
          vec3 cc = lit * (0.03 + 0.97 * uDay) * shade * (1.0 - 0.45 * uOvercast);
          c = mix(c, cc, cov * smoothstep(0.0, 0.1, d.y) * (1.0 - 0.5 * uOvercast));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), skyMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.layers.set(LAYER_FAR);
  group.add(dome);

  // ---- 雲海（谷を埋める雲の海。朝に多い）
  const rectNear = { value: new THREE.Vector4() };
  const seaVS = /* glsl */ `
    varying vec3 vW;
    uniform float uCurv;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz;
      vec2 dd = w.xz - cameraPosition.xz;
      w.y -= dot(dd, dd) * uCurv;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const seaFS = (inside: boolean) => /* glsl */ `
    varying vec3 vW;
    uniform float uTime;
    uniform float uFogDen;
    uniform vec4 uRect;
    uniform float uSeaA;
    ${SKY_GLSL}
    ${NOISE_GLSL}
    void main() {
      bool inR = vW.x > uRect.x && vW.x < uRect.z && vW.z > uRect.y && vW.z < uRect.w;
      if (${inside ? '!inR' : 'inR'}) discard;
      vec2 p = vW.xz / 2600.0 + vec2(uTime * 0.00003, uTime * 0.00001);
      float n = fbm(p) * 0.65 + fbm(p * 4.0) * 0.35;
      float a = smoothstep(0.28, 0.62, n) * uSeaA;
      vec3 sunc = mix(vec3(1.0), vec3(1.3, 0.75, 0.45), uGlow);
      float lit = 0.62 + 0.38 * smoothstep(0.35, 0.8, fbm(p * 7.0 + 2.0));
      vec3 c = sunc * (0.05 + 0.95 * uDay) * lit * vec3(0.95, 0.96, 1.0);
      vec3 vd = vW - cameraPosition;
      float fd = length(vd);
      float f = 1.0 - exp(-pow(fd * uFogDen, 1.6));
      c = mix(c, skyColor(normalize(vec3(vd.x, abs(vd.y) * 0.25 + 0.01, vd.z))), clamp(f, 0.0, 1.0));
      gl_FragColor = vec4(c, a * (1.0 - smoothstep(30000.0, 42000.0, length(vW.xz - cameraPosition.xz))));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const seaA = { value: 0 };
  const mkSea = (inside: boolean) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(90000, 90000, 60, 60).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { ...U, uRect: rectNear, uSeaA: seaA },
        vertexShader: seaVS, fragmentShader: seaFS(inside), transparent: true, depthWrite: false,
      }),
    );
    m.frustumCulled = false;
    m.layers.set(inside ? LAYER_NEAR : LAYER_FAR);
    m.renderOrder = 5;
    return m;
  };
  const seaFar = mkSea(false), seaNear = mkSea(true);
  group.add(seaFar, seaNear);

  // ---- 光
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.layers.enableAll();
  sun.castShadow = false;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  const hemi = new THREE.HemisphereLight(0x9fc0ff, 0x6b5a48, 1);
  hemi.layers.enableAll();
  const moon = new THREE.DirectionalLight(0x8ea8d8, 0.1);
  moon.layers.enableAll();
  group.add(sun, sun.target, hemi, moon, moon.target);

  const api: Sky = {
    group, sun, hemi, moon, seaY: -1,
    setNearRect(r) { rectNear.value.copy(r); },
    update(s, cam, o) {
      dome.position.copy(cam);
      const el = THREE.MathUtils.degToRad(o.sunElev), az = THREE.MathUtils.degToRad(o.sunAzim);
      // 方位は北から時計回り。x が東、z が南
      const sd = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      U.uSunDir.value.copy(sd);
      const over = clamp((o.cloud - 0.1) / 0.85, 0, 1);
      const day = smoothstep(-9, 8, o.sunElev);
      U.uDay.value = day;
      U.uOvercast.value = over;
      U.uCloud.value = clamp(0.25 + o.cloud * 0.75, 0, 1);
      U.uGlow.value = Math.exp(-(((o.sunElev - 1.5) / 7) ** 2)) * (1 - 0.8 * over);
      U.uStars.value = smoothstep(-6, -14, o.sunElev);
      // 見通し：晴れでも昼過ぎは少しかすむ
      const haze = 1 + 0.6 * smoothstep(10, 15, o.hour) - 0.3 * smoothstep(16, 19, o.hour);
      U.uFogDen.value = Math.max(o.fog, 1 / 110000) * haze;
      U.uFogLight.value = 1;
      // 太陽の光
      const up = smoothstep(-2, 9, o.sunElev);
      const warm = smoothstep(2, 25, o.sunElev);
      sun.color.setRGB(1, 0.62 + 0.36 * warm, 0.38 + 0.56 * warm);
      sun.intensity = 3.2 * up * (1 - 0.82 * over);
      const p = s ? new THREE.Vector3(s.player.x, s.player.y, s.player.z) : cam;
      sun.position.copy(p).addScaledVector(sd, 200);
      sun.target.position.copy(p);
      // 空の明るさ
      hemi.intensity = 0.06 + 1.25 * day * (1 - 0.35 * over);
      hemi.color.setRGB(0.55 + 0.25 * over, 0.68 + 0.12 * over, 1.0 - 0.05 * over);
      hemi.groundColor.setRGB(0.42, 0.36, 0.3);
      // 月明かり（夜でも稜線がうっすら見える）
      const night = 1 - day;
      moon.intensity = 0.22 * night * (1 - 0.75 * over);
      moon.position.copy(p).add(new THREE.Vector3(-60, 120, 80));
      moon.target.position.copy(p);
      // 雲海：晴れか曇りの朝、プレイヤーより十分下にあるときだけ
      let seaY = -1;
      if (s && (o.kind === 'clear' || o.kind === 'cloudy')) {
        const dayIdx = s.day + 1;
        const r = Math.abs(Math.sin(dayIdx * 12.9898 + s.season.month * 78.233) * 43758.5453) % 1;
        const morning = 1 - smoothstep(9.5, 11.5, o.hour) + smoothstep(17, 19, o.hour) * 0.5;
        if (r < (s.season.id === 'winter' ? 0.35 : 0.65) && morning > 0.05) {
          seaY = 1500 + r * 900;
          seaA.value = clamp(morning, 0, 1) * (0.94 - 0.4 * (o.kind === 'cloudy' ? 1 : 0)) * smoothstep(seaY + 60, seaY + 260, o.py);
        }
      }
      if (!s && o.sea != null) {
        seaY = 1650 + o.sea * 300;
        seaA.value = 0.92 * smoothstep(seaY + 60, seaY + 260, o.py);
      }
      if (seaY < 0) seaA.value = 0;
      api.seaY = seaY;
      seaFar.visible = seaNear.visible = seaA.value > 0.01;
      seaFar.position.set(cam.x, seaY, cam.z);
      seaNear.position.set(cam.x, seaY, cam.z);
    },
  };
  return api;
}
