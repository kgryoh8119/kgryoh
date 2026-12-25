// 空：時刻と季節から太陽の位置を決め、青空・朝焼け・夕焼け・星空・雲・雲海をつくる。光（太陽・空の明るさ・月明かり）も
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import type { WeatherKind } from '../sim/weather.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR, SKY_GLSL, SUNLIT_GLSL, U } from './shared.ts';
import { createStars, type Stars } from './stars.ts';
import { limitMag, meteorRate, moonAt, moonlight, NIGHT, nightDamp } from '../sim/moon.ts';
import { hazeSeason } from '../sim/skyshow.ts';
import { applyM, eqToLocal, eqVec, GAL_CENTER, GAL_POLE, localSidereal } from '../sim/stars.ts';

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
  /** いまの雲海（sim/cloudsea.ts）：上の面の高さと濃さ */
  seaNow?: { y: number; a: number } | null;
  /** 日付（1 月 1 日が 1）。星の向きに使う。ないときは 8 月 5 日 */
  doy?: number;
}

export interface Sky {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  moon: THREE.DirectionalLight;
  /** 雲海の高さ（なければ -1） */
  seaY: number;
  /** 雲海の濃さ 0〜1 */
  seaK: number;
  stars: Stars;
  /** 赤道座標 → ゲームの向き（いまの空） */
  eq: number[] | null;
  update(s: GameState | null, cam: THREE.Vector3, opts: SkyOpts): void;
  /** 近景の四角（雲海を近景・遠景に分ける） */
  setNearRect(r: THREE.Vector4): void;
}


export function createSky(): Sky {
  const group = new THREE.Group();
  const galN = { value: new THREE.Vector3(0, 1, 0) }, galC = { value: new THREE.Vector3(0, 0, 1) };
  const stars = createStars();
  const moonD = { value: new THREE.Vector3(0, -1, 0) }, moonL = { value: 0 }, milky = { value: 1 };
  const town = { value: [new THREE.Vector3(), new THREE.Vector3()] };
  let lastT = -1;

  // ---- 空の球
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uGalN: galN, uGalC: galC, uMoonDir: moonD, uMoonL: moonL, uMilky: milky, uTown: town },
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
      uniform vec3 uGalN;
      uniform vec3 uGalC;
      uniform vec3 uMoonDir;
      uniform float uMoonL;
      uniform float uMilky;
      uniform vec3 uTown[2];
      ${SKY_GLSL}
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        float cs = dot(d, uSunDir);
        float sunVis = (1.0 - 0.9 * uOvercast) * smoothstep(-0.03, 0.01, uSunDir.y + d.y * 0.0);
        c += vec3(1.0, 0.86, 0.62) * smoothstep(0.99980, 0.99988, cs) * 40.0 * sunVis;
        // 街明かり：その方角の低い空がほんのり明るい（xy が向き、z が強さ）
        vec2 hd = normalize(d.xz + vec2(1e-5));
        for (int i = 0; i < 2; i++) c += vec3(0.034, 0.027, 0.018) * uTown[i].z * exp(-max(d.y, 0.0) * 7.0) * pow(max(dot(hd, uTown[i].xy), 0.0), 3.0) * uStars * (1.0 - 0.5 * uOvercast);
        // 月：丸い球に太陽の光が当たった形（満ち欠けと傾きがそのまま出る）。大きさは太陽と同じく見やすいように少し大きめ
        float cm = dot(d, uMoonDir);
        if (uMoonDir.y > -0.02) {
          float moonVis = (1.0 - 0.95 * uOvercast) * smoothstep(-0.02, 0.04, uMoonDir.y);
          c += vec3(0.05, 0.06, 0.08) * uMoonL * (pow(max(cm, 0.0), 300.0) + 0.25 * pow(max(cm, 0.0), 8.0)) * (1.0 - uDay) * moonVis;
          if (cm > 0.9998) {
            vec3 off = (d - uMoonDir * cm) / 0.0175;
            float r2 = dot(off, off);
            vec3 ma = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
            vec3 n = off - uMoonDir * sqrt(max(0.0, 1.0 - r2));
            float li = smoothstep(-0.04, 0.12, dot(n, uSunDir)) * (0.72 + 0.28 * smoothstep(0.35, 0.6, vn(vec2(dot(off, ma), dot(off, cross(uMoonDir, ma))) * 2.2 + 5.0)));
            float edge = smoothstep(1.0, 0.9, r2);
            c += (vec3(1.0, 0.97, 0.88) * mix(1.5, 0.35, uDay) * li + vec3(0.006, 0.007, 0.01) * (1.0 - uDay)) * edge * moonVis;
          }
        }
        // 天の川：銀河面（uGalN が北銀極、uGalC が銀河中心の向き）に沿った帯。中心（いて座）ほど明るく太く、暗黒帯で割れる。
        // 星は render/stars.ts の点で描く
        if (uStars > 0.01 && d.y > -0.02) {
          float gb = dot(d, uGalN);
          vec3 ip = normalize(d - uGalN * gb + 1e-5);
          float cl = dot(ip, uGalC);
          float gl = atan(dot(ip, cross(uGalN, uGalC)), cl);
          float wid = 0.11 + 0.08 * max(cl, 0.0);
          float band = exp(-pow(gb / wid, 2.0));
          float bright = 0.3 + 0.7 * pow(cl * 0.5 + 0.5, 3.0);
          float mott = 0.35 + 1.1 * fbm(vec2(gl * 7.0, gb * 9.0) + 3.1) * fbm(vec2(gl * 13.0, gb * 17.0) + 8.7);
          float rift = 1.0 - 0.55 * exp(-pow((gb - 0.02 + 0.02 * sin(gl * 5.0)) / 0.035, 2.0)) * smoothstep(-0.3, 0.7, cl) * smoothstep(0.3, 0.7, fbm(vec2(gl * 6.0, gb * 12.0)));
          float horizon = smoothstep(-0.01, 0.3, d.y);
          c += vec3(0.042, 0.042, 0.05) * band * bright * mott * rift * horizon * uMilky * uStars * (1.0 - uOvercast);
        }
        // 雲（高さ 6 km の板に描いた模様）
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.06) * 1.6 + vec2(uTime * 0.0012, uTime * 0.0005);
          float n = fbm(p);
          float cov = smoothstep(1.02 - uCloud * 0.75, 1.22 - uCloud * 0.6, n + 0.25);
          float shade = 0.55 + 0.45 * smoothstep(0.3, 0.9, fbm(p * 1.7 + 3.0));
          vec3 lit = mix(vec3(0.9, 0.92, 0.95), vec3(1.25, 0.70, 0.42), uGlow * (0.4 + 0.6 * pow(max(cs, 0.0), 2.0)));
          // 夜の雲は星を隠す暗い影（以前は 0.03 の明るさが残り、夜も灰色に光って見えた。指示書 18-9）
          vec3 cc = lit * (0.004 + 0.996 * uDay) * shade * (1.0 - 0.45 * uOvercast);
          c = mix(c, cc, cov * smoothstep(0.0, 0.1, d.y) * (1.0 - 0.5 * uOvercast) * (1.0 - uWhite));
        }
        if (uBow > 0.0 && d.y > -0.05) c = max(c + bowColor(d), vec3(0.0));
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
  group.add(dome, stars.trail, stars.points, ...stars.lines);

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
    ${SUNLIT_GLSL}
    ${NOISE_GLSL}
    void main() {
      bool inR = vW.x > uRect.x && vW.x < uRect.z && vW.z > uRect.y && vW.z < uRect.w;
      if (${inside ? '!inR' : 'inR'}) discard;
      vec2 p = vW.xz / 2600.0 + vec2(uTime * 0.00003, uTime * 0.00001);
      float n = fbm(p) * 0.65 + fbm(p * 4.0) * 0.35;
      float a = smoothstep(0.28, 0.62, n) * uSeaA;
      vec3 sunc = mix(vec3(1.0), vec3(1.3, 0.75, 0.45), uGlow);
      float lit = 0.62 + 0.38 * smoothstep(0.35, 0.8, fbm(p * 7.0 + 2.0));
      // 日の当たらない所は、空の青い光だけ
      vec3 c = mix(vec3(0.50, 0.58, 0.74), sunc, 0.25 + 0.75 * sunlit(vW)) * (0.05 + 0.95 * uDay) * lit * vec3(0.95, 0.96, 1.0);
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
    group, sun, hemi, moon, seaY: -1, seaK: 0, stars, eq: null,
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
      // 星と天の川の向き：日付と時刻の恒星時で、赤道座標をこの場所の空へ回す
      // 場所は山域ごと（練習の山はその山の緯度・経度）
      const at = s?.terrain.region.sun;
      const M = eqToLocal(localSidereal(o.doy ?? 217, o.hour, at?.lon), at?.lat);
      api.eq = M;
      stars.setPlanets(o.doy ?? 217, o.hour, s?.moonYear ?? 0);
      stars.setFrame(M, cam);
      galN.value.set(...applyM(M, eqVec(...GAL_POLE)));
      galC.value.set(...applyM(M, eqVec(...GAL_CENTER)));
      // 月と、空の暗さ（山域の街明かり・月明かり・目の慣れ）
      const doy = o.doy ?? 217, mo = s ? s.moon : moonAt(doy, o.hour);
      const ml = moonlight(mo, o.cloud), nt = NIGHT[s?.terrain.region.id ?? 'alps'];
      moonD.value.set(...mo.v);
      moonL.value = mo.lit ** 2;
      const lim = U.uLim.value = limitMag(nt.mag, ml, s ? s.eye : 1);
      const damp = U.uDamp.value = s ? nightDamp(s.season.id, s.soak, o.cloud, o.py) : 0.2;
      milky.value = smoothstep(4.4, 6.2, lim) * (1 - 0.35 * damp);
      // 雲海の上では、街明かりが雲に隠れる
      nt.glow.forEach(([a, k], i) => { const r = THREE.MathUtils.degToRad(a); town.value[i].set(Math.sin(r), -Math.cos(r), k * (api.seaY > 0 ? 0.35 : 1)); });
      if (s && U.uStars.value > 0.9 && over < 0.5) {
        const g = lastT >= 0 ? s.t - lastT : 0;
        if (g > 0 && g < 120 && Math.random() < meteorRate(doy, o.hour, lim, at) * (g / 3600)) stars.meteor(cam);
      }
      lastT = s ? s.t : -1;
      // 見通し：晴れでも昼過ぎは少しかすむ
      // 冬は澄み、春と夏はかすむ（倍率は推定。sim/skyshow.ts）
      const haze = (1 + 0.6 * smoothstep(10, 15, o.hour) - 0.3 * smoothstep(16, 19, o.hour)) * hazeSeason(doy, o.fog);
      U.uFogDen.value = Math.max(o.fog, 1 / 110000) * haze;
      U.uFogLight.value = 1;
      // 太陽の光
      // 高い山には、太陽が地平線の下にあるうちから当たる。低い太陽ほど赤い：0° で (1, 0.45, 0.30)、3° で (1, 0.66, 0.42)（値は推定）
      const up = smoothstep(-2.8, 9, o.sunElev);
      const warm = smoothstep(3, 25, o.sunElev), dawn = clamp(o.sunElev / 3, 0, 1);
      sun.color.setRGB(1, 0.45 + 0.21 * dawn + 0.32 * warm, 0.30 + 0.12 * dawn + 0.52 * warm);
      // 日の出・日の入りの前後は、日の当たる岩壁が赤く浮き上がるように、少し強める（谷は山の陰になる）
      sun.intensity = 3.2 * Math.max(up, 0.5 * smoothstep(-2.8, 0.8, o.sunElev)) * (1 - 0.82 * over);
      const p = s ? new THREE.Vector3(s.player.x, s.player.y, s.player.z) : cam;
      sun.position.copy(p).addScaledVector(sd, 200);
      sun.target.position.copy(p);
      // 空の明るさ
      hemi.intensity = 0.08 + 1.5 * day * (1 - 0.35 * over);
      hemi.color.setRGB(0.55 + 0.25 * over, 0.68 + 0.12 * over, 1.0 - 0.05 * over);
      hemi.groundColor.setRGB(0.5, 0.45, 0.38);
      // 月明かり（夜でも稜線がうっすら見える）
      const night = 1 - day;
      // 月が出ていれば月の向きから。出ていなければ、星明かりだけが上から弱く
      moon.intensity = (0.1 + 0.5 * ml) * night * (1 - 0.75 * over);
      if (ml > 0.03) moon.position.copy(p).addScaledVector(moonD.value, 160); else moon.position.copy(p).add(new THREE.Vector3(-60, 120, 80));
      moon.target.position.copy(p);
      // 雲海：晴れか曇りの朝、プレイヤーより十分下にあるときだけ。出る日と時刻は sim/cloudsea.ts
      let seaY = -1;
      if (o.seaNow) {
        seaY = o.seaNow.y;
        seaA.value = 0.94 * o.seaNow.a * smoothstep(seaY + 60, seaY + 260, o.py);
      }
      if (!s && o.sea != null) {
        seaY = 1650 + o.sea * 300;
        seaA.value = 0.92 * smoothstep(seaY + 60, seaY + 260, o.py);
      }
      if (seaY < 0 || seaA.value < 0.01) { seaY = -1; seaA.value = 0; }
      api.seaY = seaY;
      api.seaK = seaA.value;
      seaFar.visible = seaNear.visible = seaA.value > 0.01;
      seaFar.position.set(cam.x, seaY, cam.z);
      seaNear.position.set(cam.x, seaY, cam.z);
    },
  };
  return api;
}
