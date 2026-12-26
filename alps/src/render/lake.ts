// 大正池・田代池と、そのあいだの梓川・明神池の水面：水の底が透け、岸の林・焼岳・穂高が映る 1 枚の面。
// 映り込みは、水面で折り返したカメラで小さく描いた絵を使う（池のそばにいて、水面が画面に入るときだけ）。遠くや軽い画質では空と山の色で代える
import * as THREE from 'three';
import type { Terrain } from '../sim/terrain.ts';
import { TAISHO, taishoDist, taishoHeight, taishoLevel, inTaisho } from '../sim/taisho.ts';
import { OKU, okuDist, okuHeight } from '../sim/okumiya.ts';
import { smoothstep } from '../sim/noise.ts';
import { LAYER_FAR, LAYER_NEAR, U, patchMaterial } from './shared.ts';

/** 1 つの水面：範囲と升の大きさ、平らな所の高さ、水の深さ、映り込みを描く距離 */
export interface LakeSpec {
  key: string;
  /** 北アルプスのほかの山域でも描く */
  any?: boolean;
  x0: number; z0: number; x1: number; z1: number; step: number;
  /** 映り込みの水面の高さ */
  level: number;
  /** 映り込みを描く、池からの距離（m） */
  near: number;
  /** この升に水面を張るか（升の真ん中） */
  has(x: number, z: number): boolean;
  /** 水面の高さ・深さ・流れの速さ */
  at(x: number, z: number): [number, number, number];
  /** 深い所の水の色 */
  body: string;
  /** 濁りの割合（1 が普通。小さいほど底まで見える） */
  clear?: number;
  /** 真上から見たときの映り込みの強さ（水は 0.02） */
  gloss?: number;
  /** 凍らない度合い 0〜1（湧き水・流れ）。書かない池は氷を描かない */
  warm?(x: number, z: number): number;
}
export const TAISHO_LAKE: LakeSpec = {
  key: 'lake', x0: TAISHO.x0, z0: TAISHO.z0, x1: TAISHO.x1, z1: TAISHO.z1, step: 5, level: TAISHO.level, near: 650, body: '0.030, 0.082, 0.070',
  has: (x, z) => z > TAISHO.z0 + 45 && z <= 21872 && taishoDist(x, z) <= 4,
  // 深さは、岸の外でも少しあることにする（ふちは地面が隠す）
  at: (x, z) => { const y = taishoLevel(x, z); return [y, Math.max(0, y - taishoHeight(x, z, y + 0.4)), inTaisho(z) ? 1 - smoothstep(21190, 21290, z) : 1]; },
  // 梓川の流れこむ所と、湧き水の田代池は凍らない
  warm: (_x, z) => 1 - smoothstep(21230, 21340, z),
};
/** 明神池：湧き水で澄んでいる。二之池の小島のまわりまで細かい升で張る */
export const OKU_LAKE: LakeSpec = {
  key: 'oku', x0: OKU.x0, z0: OKU.z0, x1: OKU.x1, z1: OKU.z1, step: 2, level: OKU.level, near: 260, body: '0.034, 0.066, 0.046',
  has: (x, z) => okuDist(x, z) <= 2,
  at: (x, z) => [OKU.level, Math.max(0, OKU.level - okuHeight(x, z, OKU.level + 0.4)), 0],
  // 明神岳の側（北の岸）は、湧き水で凍らない
  warm: (x, z) => 0.95 * (1 - smoothstep(6, 26, z - 18738 - 0.12 * Math.abs(x - 9095))) * (1 - smoothstep(4, 14, -okuDist(x, z) - 3)),
};

export interface Lake {
  group: THREE.Group;
  setTerrain(t: Terrain): void;
  /** 近景の四角（近景と遠景で、水面を描き分ける） */
  setNearRect(r: THREE.Vector4): void;
  /** 映り込みを描く。scale は画面に対する絵の細かさ（0 なら描かない）、every は何コマに 1 回描き直すか */
  mirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene, far: THREE.PerspectiveCamera, near: THREE.PerspectiveCamera, scale: number, every: number): void;
  /** 水面を下げる（m。夏の後半に水の減る池） */
  setDrop(d: number): void;
  /** 氷 0〜1。melt：割れていく春 */
  setIce(ice: number, melt: boolean): void;
}

/** 池の氷：白く曇った灰色。全面に張ると、上に雪が積もる。水面の少し上に重ねる */
function makeIce(rect: { value: THREE.Vector4 }, near: boolean, spec: LakeSpec, uIce: { value: THREE.Vector3 }) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uIce = uIce;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', 'attribute vec2 aWater; attribute float aWarm; varying vec2 vIce; uniform vec3 uIce;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce = vec2(aWater.x, aWarm); transformed.y += 0.03 + 0.12 * uIce.y * smoothstep(0.05, 0.5, aWater.x);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', 'uniform vec3 uIce; uniform vec3 uSnowC; varying vec2 vIce;\n#include <common>')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // uIce：x 氷の広さ、y 上の雪、z 春に割れていく（1）
  vec2 p = vW.xz;
  float n = vnoise(p * 0.017 + 5.0) * 0.5 + vnoise(p * 0.07) * 0.3 + vnoise(p * 0.31) * 0.2, sh = 1.0 - smoothstep(0.1, 1.3, vIce.x);
  // 冬のはじめは岸の浅い所から張る。春は岸と流れの筋から開き、板に割れて浮く
  float s = mix(n * 0.62 + 0.38 * sh, n * 0.75 + 0.25 * (1.0 - sh), uIce.z) - vIce.y * 1.25;
  float k = s - (0.97 - 1.02 * uIce.x);
  if (uIce.z > 0.5 && uIce.x < 0.98) {
    // 割れた板：大きさのばらばらな多角形。残りが少なくなるほど、板も減って小さくなる
    vec2 c = p * 0.085 + vec2(vnoise(p * 0.05), vnoise(p * 0.05 + 9.0)) * 1.3, ci = floor(c), cf = fract(c);
    float d1 = 9.0, d2 = 9.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)), o = vec2(hash12(ci + g), hash12(ci + g + 31.7));
      float d = length(g + o - cf);
      if (d < d1) { d2 = d1; d1 = d; id = hash12(ci + g + 7.7); } else if (d < d2) d2 = d;
    }
    k = min(k, min((d2 - d1) * 0.6 - 0.03 - 0.22 * (1.0 - uIce.x) * (0.4 + id), uIce.x * 1.25 - id));
  }
  if (k < 0.0) discard;
  float rim = smoothstep(0.0, 0.05, k), m = vnoise(p * vec2(0.13, 0.05) + 2.0) * 0.7 + vnoise(p * vec2(0.5, 0.22)) * 0.3, bare = smoothstep(0.62, 0.8, vnoise(p * 0.028 + 8.0) * 0.7 + m * 0.3);
  vec3 ice = mix(vec3(0.24, 0.30, 0.33), vec3(0.50, 0.56, 0.60), 0.35 + 0.4 * m + 0.25 * vnoise(p * 0.9)) * (0.75 + 0.25 * rim);
  float sn = uIce.y * (1.0 - 0.75 * bare) * smoothstep(0.02, 0.10, k);
  diffuseColor.rgb = mix(ice, uSnowC * (0.90 + 0.12 * m), sn);
}`);
  };
  return patchMaterial(mat, { key: `${spec.key}-ice-${near ? 'near' : 'far'}`, curv: !near, fresh: 1, ...(near ? { keep: rect } : { hole: rect }) });
}

function makeMat(rect: { value: THREE.Vector4 }, near: boolean, spec: LakeSpec, uDrop: { value: number }, mir: { t: { value: THREE.Texture | null }; m: { value: THREE.Matrix4 }; k: { value: number } }) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uMirT = mir.t; sh.uniforms.uMirM = mir.m; sh.uniforms.uMirK = mir.k; sh.uniforms.uDrop = uDrop;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', 'attribute vec2 aWater; varying vec2 vWater; uniform float uDrop;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = vec2(aWater.x - uDrop, aWater.y); transformed.y -= uDrop;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', 'uniform sampler2D uMirT; uniform mat4 uMirM; uniform float uMirK; uniform vec2 uWindV; uniform float uTime; varying vec2 vWater;\n#include <common>')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // vWater：x は深さ、y は流れの速さ（池は 0）
  vec3 V = normalize(cameraPosition - vW);
  float dist = length(cameraPosition - vW), wind = length(uWindV);
  float amp = (0.010 + 0.055 * smoothstep(1.5, 13.0, wind) + 0.05 * vWater.y) / (1.0 + dist * 0.004);
  vec2 p = vW.xz, dr = uWindV * 0.05 * uTime;
  vec2 g = vec2(vnoise(p * 0.55 - dr + uTime * 0.11) - vnoise(p * 0.62 + 17.3 - uTime * 0.13), vnoise(p * 0.55 + 41.7 - dr) - vnoise(p * 0.6 + 7.9 + uTime * 0.12))
    + 0.5 * vec2(vnoise(p * 2.3 - dr * 2.0 + uTime * 0.4) - 0.5, vnoise(p * 2.3 + 9.1 - uTime * 0.37) - 0.5);
  // 風の当たる所と、なぎの所のまだら
  g *= 0.35 + 1.1 * smoothstep(0.35, 0.75, vnoise(p * 0.018 - dr * 0.12));
  vec3 N = normalize(vec3(g.x * amp, 1.0, g.y * amp));
  float F = ${(spec.gloss ?? 0.02).toFixed(3)} + ${(1 - (spec.gloss ?? 0.02)).toFixed(3)} * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  float light = (0.03 + 0.97 * uDay) * (1.0 - 0.45 * uOvercast);
  // 絵がないとき：低い向きは谷の林と山、その上は空
  vec3 refl = mix(vec3(0.055, 0.085, 0.07) * light, skyColor(R), smoothstep(0.16, 0.42, R.y + 0.05 * (vnoise(R.xz * 9.0) - 0.5)));
  if (uMirK > 0.0) {
    vec4 q = uMirM * vec4(vW, 1.0);
    vec2 uv = q.xy / q.w + N.xz * vec2(1.1, 2.2);
    refl = mix(refl, texture2D(uMirT, clamp(uv, 0.002, 0.998)).rgb, uMirK);
  }
  float ab = 1.0 - exp(-vWater.x * ${(0.55 * (spec.clear ?? 1)).toFixed(3)} / max(V.y, 0.22));
  vec3 body = vec3(${spec.body}) * light;
  float a = 1.0 - (1.0 - F) * (1.0 - ab);
  vec3 c = (refl * F + body * ab * (1.0 - F)) / max(a, 1e-3);
  diffuseColor = vec4(c, a * smoothstep(0.0, 0.1, vWater.x));
}`);
  };
  return patchMaterial(mat, { key: `${spec.key}-${near ? 'near' : 'far'}`, curv: !near, fresh: 'off', ...(near ? { keep: rect } : { hole: rect }) });
}

export function createLake(spec: LakeSpec = TAISHO_LAKE): Lake {
  const { step: STEP, near: NEAR_LAKE } = spec, uDrop = { value: 0 };
  let LEVEL = spec.level;
  const group = new THREE.Group();
  const rect = { value: new THREE.Vector4() };
  const mir = { t: { value: null as THREE.Texture | null }, m: { value: new THREE.Matrix4() }, k: { value: 0 } };
  const geo = new THREE.BufferGeometry();
  const nearM = new THREE.Mesh(geo, makeMat(rect, true, spec, uDrop, mir)), farM = new THREE.Mesh(geo, makeMat(rect, false, spec, uDrop, mir));
  nearM.layers.set(LAYER_NEAR); farM.layers.set(LAYER_FAR);
  nearM.frustumCulled = farM.frustumCulled = false;
  group.add(nearM, farM);
  // 氷は、凍る季節に初めて使うときに作る
  const uIce = { value: new THREE.Vector3() };
  let iceG: THREE.Group | null = null;
  group.visible = false;
  let rt: THREE.WebGLRenderTarget | null = null, frame = 0;
  const box = new THREE.Box3(), frustum = new THREE.Frustum(), pm = new THREE.Matrix4();
  const vf = new THREE.PerspectiveCamera(), vn = new THREE.PerspectiveCamera();
  vf.layers.set(LAYER_FAR); vn.layers.set(LAYER_NEAR);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q4 = new THREE.Vector4(), fwd = new THREE.Vector3(), at = new THREE.Vector3(), sz = new THREE.Vector2();

  function setTerrain(t: Terrain) {
    const on = !!t.kappa || !!spec.any;
    group.visible = on;
    if (!on || geo.index) return;
    const pos: number[] = [], w: number[] = [], warm: number[] = [], idx: number[] = [], id = new Map<number, number>();
    const nx = Math.floor((spec.x1 - spec.x0) / STEP), nz = Math.floor((spec.z1 - spec.z0) / STEP);
    const vert = (ix: number, iz: number) => {
      const k = iz * (nx + 1) + ix;
      let i = id.get(k);
      if (i === undefined) {
        const x = spec.x0 + ix * STEP, z = spec.z0 + iz * STEP, [y, depth, flow] = spec.at(x, z);
        id.set(k, (i = pos.length / 3));
        pos.push(x, y, z);
        w.push(depth, flow);
        warm.push(spec.warm?.(x, z) ?? 1);
      }
      return i;
    };
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      if (!spec.has(spec.x0 + (ix + 0.5) * STEP, spec.z0 + (iz + 0.5) * STEP)) continue;
      const a = vert(ix, iz), b = vert(ix + 1, iz), c = vert(ix, iz + 1), d = vert(ix + 1, iz + 1);
      idx.push(a, c, b, b, c, d);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aWater', new THREE.Float32BufferAttribute(w, 2));
    geo.setAttribute('aWarm', new THREE.Float32BufferAttribute(warm, 1));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex(idx);
    geo.computeBoundingBox();
    box.copy(geo.boundingBox!);
  }

  /** 水面で折り返したカメラ。水面より下は切る（three.js の Reflector と同じやり方） */
  function flip(v: THREE.PerspectiveCamera, c: THREE.PerspectiveCamera) {
    const L = LEVEL;
    v.position.set(c.position.x, 2 * L - c.position.y, c.position.z);
    fwd.set(0, 0, -1).applyQuaternion(c.quaternion);
    at.set(c.position.x + fwd.x, 2 * L - (c.position.y + fwd.y), c.position.z + fwd.z);
    v.up.set(0, 1, 0).applyQuaternion(c.quaternion);
    v.up.y *= -1;
    v.lookAt(at);
    v.near = c.near; v.far = c.far;
    v.updateMatrixWorld();
    v.projectionMatrix.copy(c.projectionMatrix);
    plane.setFromNormalAndCoplanarPoint(at.set(0, 1, 0), fwd.set(0, L - 0.05, 0)).applyMatrix4(v.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = v.projectionMatrix.elements;
    q4.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q4));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
  }

  return {
    group, setTerrain,
    setNearRect(r) { rect.value.copy(r); },
    setDrop(d) { uDrop.value = d; LEVEL = spec.level - d; },
    setIce(ice, melt) {
      if (!spec.warm) return;
      if (ice > 0.01 && !iceG && geo.index) {
        iceG = new THREE.Group();
        for (const near of [true, false]) {
          const m = new THREE.Mesh(geo, makeIce(rect, near, spec, uIce));
          m.layers.set(near ? LAYER_NEAR : LAYER_FAR);
          m.frustumCulled = false;
          m.receiveShadow = near;
          iceG.add(m);
        }
        group.add(iceG);
      }
      if (iceG) iceG.visible = ice > 0.01;
      uIce.value.set(ice, smoothstep(0.8, 1, ice), melt ? 1 : 0);
    },
    mirror(renderer, scene, far, near, scale, every) {
      const was = mir.k.value;
      mir.k.value = 0;
      // 全面に張っているときは、映り込みを描かない
      if (!scale || !group.visible || !geo.index || uIce.value.x > 0.97) return;
      const c = far.position, away = box.distanceToPoint(c);
      if (away > NEAR_LAKE || c.y < LEVEL + 0.3) return;
      far.updateMatrixWorld(); near.updateMatrixWorld();
      if (!frustum.setFromProjectionMatrix(pm.multiplyMatrices(near.projectionMatrix, pm.copy(near.matrixWorld).invert())).intersectsBox(box)) return;
      renderer.getDrawingBufferSize(sz);
      const W = Math.max(64, Math.round(sz.x * scale)), H = Math.max(64, Math.round(sz.y * scale));
      if (!rt) { rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }); mir.t.value = rt.texture; } else if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
      // 描かないコマは、前に描いた絵を、描いたときの向きのまま使う（水面の位置から絵の中の点を引くので、カメラが動いてもずれない）
      if (was > 0 && ++frame % every) { mir.k.value = was; return; }
      flip(vf, far); flip(vn, near);
      mir.m.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vf.projectionMatrix).multiply(vf.matrixWorldInverse);
      group.visible = false;
      const auto = renderer.shadowMap.needsUpdate, ty = U.uTarget.value.y;
      renderer.shadowMap.needsUpdate = false;
      U.uTarget.value.y = -1e6;
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, vf);
      renderer.clearDepth();
      renderer.render(scene, vn);
      renderer.setRenderTarget(null);
      renderer.shadowMap.needsUpdate = auto;
      U.uTarget.value.y = ty;
      group.visible = true;
      mir.k.value = 1 - smoothstep(NEAR_LAKE * 0.7, NEAR_LAKE, away);
    },
  };
}
