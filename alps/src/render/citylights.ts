// 夜の街明かりの点（1 回の描画）。町の場所と点の数は sim/towns.ts。山にさえぎられた点は、奥行きの判定で隠れる
import * as THREE from 'three';
import type { RingData } from '../sim/data.ts';
import type { Terrain } from '../sim/terrain.ts';
import { cityLights, lightsOn, lightsShare } from '../sim/towns.ts';
import { LAYER_FAR, U } from './shared.ts';

export function createCityLights() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, uOn: { value: 0 }, uDim: { value: 1 }, uShare: { value: 1 }, uSea: { value: new THREE.Vector2(-1, 0) }, uPx: { value: 1 }, uTw: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uOn, uDim, uShare, uPx, uTw, uCurv, uFogDen;
      uniform vec2 uSea;
      attribute vec4 aL; // 明るさ・橙か・消える順・ゆらぎ
      varying vec3 vC;
      void main() {
        vec3 w = position;
        vec2 dd = w.xz - cameraPosition.xz;
        float d = length(dd);
        w.y -= d * d * uCurv;
        // 粗い地面に埋まらないよう、少しだけ目の方へ寄せる
        w += normalize(cameraPosition - w) * min(d * 0.02, 900.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        float haze = exp(-pow(d * uFogDen, 1.6)) * exp(-d / 60000.0);
        float sea = position.y < uSea.x ? 1.0 - uSea.y : 1.0;
        float on = smoothstep(0.0, 0.25, uOn * 1.25 - aL.z) * step(aL.z, uShare);
        // 遠い明かりは、空気のゆれでちらちらする
        float tw = 0.88 + 0.12 * sin(uTw * (2.0 + aL.w * 4.0) + aL.w * 40.0);
        float near = clamp(9000.0 / max(d, 2500.0), 0.0, 1.6);
        vC = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.44, 0.1), aL.y) * (aL.x * haze * sea * on * uDim * tw * (0.75 + 0.9 * near));
        gl_PointSize = on * sea < 0.01 ? 0.0 : uPx * (2.0 + 1.7 * aL.x + 1.6 * near);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float r = dot(q, q) * 4.0;
        if (r > 1.0) discard;
        gl_FragColor = vec4(vC * exp(-r * 4.5) * 1.5, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(new THREE.BufferGeometry(), mat);
  pts.frustumCulled = false;
  pts.layers.set(LAYER_FAR);
  pts.visible = false;
  return {
    mesh: pts,
    /** 山域が変わったら、点を置き直す */
    set(t: Terrain, rings: RingData[]) {
      const L = cityLights(t.region.id, t.meta, t.width, t.depth, rings), g = new THREE.BufferGeometry();
      const pos = new Float32Array(L.length * 3), a = new Float32Array(L.length * 4);
      L.forEach((q, i) => { pos.set([q.x, q.y + 12, q.z], i * 3); a.set([q.k, q.warm ? 1 : 0, q.off, (q.off * 7.3) % 1], i * 4); });
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aL', new THREE.BufferAttribute(a, 4));
      pts.geometry.dispose();
      pts.geometry = g;
    },
    /** 毎フレーム。over は雲の多さ 0〜1、sea は雲海の高さと濃さ */
    update(o: { sunElev: number; clock: number; over: number; seaY: number; seaA: number; px: number; dt: number }) {
      const on = lightsOn(o.sunElev), dim = 1 - Math.min(1, Math.max(0, (o.over - 0.55) / 0.35));
      pts.visible = on * dim > 0.01;
      if (!pts.visible) return;
      const u = mat.uniforms;
      u.uOn.value = on; u.uDim.value = dim; u.uShare.value = lightsShare(o.clock); u.uPx.value = o.px;
      u.uTw.value = (u.uTw.value + o.dt) % 1000;
      u.uSea.value.set(o.seaY, o.seaA);
    },
  };
}
