// 宝剣岳と千畳敷カールの岩壁：縦の割れ目で割れた、灰色の花崗岩。壁は 1 枚につながった面（rockface.ts）、名前のある岩と狭いすき間は割れた塊（graniteblock.ts）で作る。
// 岩壁が灰色で縦に割れていること、溝が白いガレで、出口で扇に広がること、棚と肩にハイマツと低木の緑が入ることは記録の写真から。1 つずつの割れ目と、緑とガレの境は、国土地理院の標高の形から決めた推定。
// 登山道と小屋の敷地には置かない。歩ける所と当たりは変えない
import * as THREE from 'three';
import { fineWeight } from '../sim/finedem.ts';
import { heightBase, nearestTrail, placeByName, type Terrain } from '../sim/terrain.ts';
import { finsOf, rockMid, rockXZ, rocksOf } from '../sim/granite.ts';
import { smoothstep } from '../sim/noise.ts';
import { hash2 } from '../sim/trees.ts';
import { graniteBlock } from './graniteblock.ts';
import { createRockFace, type RockFace } from './rockface.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const R = 74, CAP = 120;
/** 岩壁の範囲（緯度・経度） */
const BOX = [35.7762, 35.7840, 137.8052, 137.8172] as const;
const TONE = [srgb(158, 156, 149), srgb(141, 139, 133), srgb(172, 169, 161), srgb(122, 120, 115), srgb(150, 144, 131)], SNOW = srgb(230, 234, 242);

/** 花崗岩の肌：粒、縦の水の筋、黒と黄緑の地衣 */
const SKIN = `{
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  // 面の向きは 3 つに分ける（向きをそのまま使うと、座標が大きいので画素ごとにちらつく）
  vec2 q = abs(fn.y) > 0.62 ? vW.xz : abs(fn.x) > abs(fn.z) ? vW.zy : vW.xy;
  float near = 1.0 - smoothstep(18.0, 90.0, length(vW - cameraPosition)), st = abs(fn.y) > 0.62 ? vnoise(q * 0.9) : vnoise(vec2(q.x * 2.3, q.y * 0.28));
  diffuseColor.rgb *= 1.0 + 0.30 * (st - 0.5) + 0.24 * (vnoise(q * 0.45 + 3.1) - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.074, 0.068), (0.3 + 0.25 * near) * smoothstep(0.56, 0.80, vnoise(q * 1.3 + 7.3) * 0.6 + vnoise(q * 4.3) * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.15), near * 0.34 * smoothstep(0.62, 0.82, vnoise(q * 3.1 + 11.0)));
  diffuseColor.rgb *= 1.0 + near * (0.16 * (vnoise(q * 21.0) - 0.5) + 0.14 * (vnoise(q * 7.0) - 0.5));
}`;
const HAI = srgb(52, 80, 42), BUSH = srgb(84, 112, 50), TURF = srgb(118, 134, 72), SCREE = srgb(180, 176, 166), FROST = srgb(92, 95, 86), DEAD = srgb(120, 114, 100);

export function createHokenRock() {
  const group = new THREE.Group(), face = createRockFace(group);
  const base = new THREE.MeshLambertMaterial({ flatShading: true });
  base.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${SKIN}`); };
  const mat = patchMaterial(base, { key: 'hokenrock', wet: 0.7, fade: true, fadeR: 0.45 });
  // 上の面が原点、下へ -1 まで。前の 4 つは角ばった塊、後ろの 2 つは先の細い岩
  const make = () => [...[3, 5, 8, 14].map((s) => graniteBlock(s, 9, 0.42)), graniteBlock(5, 7, 0.4, 1), graniteBlock(9, 7, 0.4, 0.5)].map((g) => {
    const m = new THREE.InstancedMesh(g.translate(0, -0.5, 0), mat, CAP);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.layers.set(LAYER_NEAR);
    group.add(m);
    return m;
  });
  let blocks: THREE.InstancedMesh[] | null = null, key = '', wall = '';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  const reset = (L: THREE.InstancedMesh[] | null) => { for (const m of L ?? []) { m.count = 0; m.visible = false; } };
  const show = (L: THREE.InstancedMesh[]) => { for (const m of L) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } };

  /** 決まった岩：狭いすき間の両わきと、岩のトンネル（sim/hoken.ts の wareme・iwatunnel）。[横, 前後, 幅, 奥行き, 上の面の高さ, 厚さ, 横の傾き] */
  function named(L: THREE.InstancedMesh[], t: Terrain, px: number, pz: number) {
    for (const q of t.marks?.things ?? []) {
      const roof = q.kind === 'iwatunnel';
      if ((!roof && q.kind !== 'wareme') || Math.hypot(q.x - px, q.z - pz) > R + 20) continue;
      const fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), y = nearestTrail(t, q.x, q.z).pt.y, H = q.h ?? 2;
      const list = roof
        ? [[-1.95, -0.7, 2, 1.7, H * 1.12, 6, 0.04], [-1.8, 0.9, 1.7, 1.6, H * 1.02, 6, -0.03], [1.75, -0.8, 1.5, 1.5, H * 0.98, 6, -0.05], [1.9, 0.75, 1.7, 1.7, H * 0.9, 6, 0.05], [-0.25, 0.1, 5, 3.3, H + 1.25, 1.15, 0.13], [-0.9, -0.3, 3.2, 2.4, H + 2, 1, 0.09], [-2.9, 1.9, 1.8, 1.6, H * 1.2, 6, 0]]
        : [[-1.25, -0.6, 1.3, 1.3, H * 0.95, 5, 0.03], [-1.35, 0.8, 1.5, 1.4, H * 0.7, 5, -0.04], [1.25, -0.5, 1.3, 1.5, H * 0.8, 5, -0.03], [1.4, 0.95, 1.5, 1.2, H * 1.05, 5, 0.05]];
      list.forEach(([o, d, w, l, up, h, tilt], i) => {
        const x = q.x + fz * o + fx * d, z = q.z - fx * o + fz * d, m = L[i % 4];
        if (m.count >= m.instanceMatrix.count) return;
        E.set(0, q.yaw + 0.12 * (hash2(i, 5, 3) - 0.5), tilt);
        M.compose(P.set(x, y + up, z), Q.setFromEuler(E), V.set(w, h, l)); m.setMatrixAt(m.count, M);
        m.setColorAt(m.count++, col.copy(TONE[i % TONE.length]).multiplyScalar(0.72 + 0.14 * hash2(i, 9, 3)));
      });
    }
  }
  /** 名前のある岩（sim/granite.ts の ROCKS_KISO で joint の群れ）：先の細い柱と、岩壁から突き出した平たい岩 */
  function own(L: THREE.InstancedMesh[], t: Terrain) {
    const add = (m: THREE.InstancedMesh, x: number, y: number, z: number, az: number, w: number, h: number, d: number, tilt: number, i: number) => {
      if (m.count >= m.instanceMatrix.count) return;
      M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, az, tilt)), V.set(w, h, d)); m.setMatrixAt(m.count, M); m.setColorAt(m.count++, col.copy(TONE[(i * 2) % TONE.length]).multiplyScalar(0.84 + 0.1 * hash2(i, 4, 7)));
    };
    for (const q of rocksOf(t)) if (q.joint) {
      finsOf(t, q).forEach(([e, s, a, b, az, h, , , k = 0.5], i) => { const [x, z] = rockXZ(t, q, e, s), y = heightBase(t, x, z); add(L[k < 0.5 ? 4 : 5], x, y + h, z, Math.PI / 2 - (az * Math.PI) / 180, a * 2, h + 1.6, b * 2, 0, i); });
      if (!q.slab) continue;
      // 根もとの岩、その上から東の空へ約 4 m 突き出した平たい岩、根もとの重しの岩
      const [x0, z0] = rockXZ(t, q, q.slab.e, q.slab.s), y = heightBase(t, x0, z0), az = (q.slab.az * Math.PI) / 180, ux = Math.sin(az), uz = -Math.cos(az), r = Math.atan2(-uz, ux), at = (u: number) => [x0 + ux * u, z0 + uz * u] as const;
      const [[ax, az0], [bx, bz], [cx, cz]] = [at(-0.6), at(1.2), at(-1.2)];
      add(L[1], ax, y + 2.35, az0, r, 2.6, 5, 2.3, 0, 1); add(L[2], bx, y + 3.05, bz, r, 5.6, 0.78, 1.7, -0.05, 2); add(L[0], cx, y + 4.1, cz, r, 1.7, 1.3, 1.9, 0.1, 3);
    }
  }
  /** 岩壁の範囲と色 */
  function wallOf(t: Terrain): RockFace {
    const X = (lon: number) => (lon - t.meta.lonW) * t.meta.mLon, Z = (lat: number) => (t.meta.latN - lat) * t.meta.mLat, rgb = (c: THREE.Color) => [c.r, c.g, c.b] as const, cold = t.season.id === 'winter', a = rgb(cold ? FROST : HAI), b = rgb(cold ? DEAD : BUSH), c = rgb(cold ? DEAD : TURF);
    const keep = rocksOf(t).flatMap((q) => (q.joint ? [...finsOf(t, q).map((f) => [...rockXZ(t, q, f[0], f[1]), 1] as const), ...(q.slab ? [[...rockMid(t, q), 2] as const] : [])] : []));
    return {
      x0: X(BOX[2]), x1: X(BOX[3]), z0: Z(BOX[1]), z1: Z(BOX[0]), tones: TONE.map(rgb), scree: rgb(SCREE), keep,
      green: (_y, m) => { const [p, q, k] = m < 0.5 ? [a, b, smoothstep(0.3, 0.5, m)] : [b, c, smoothstep(0.55, 0.8, m)]; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; },
      // 鎖場の道の両わきは、傾きがゆるくても岩
      ridge: (x, z, td) => (t.ridge ? smoothstep(18, 9, td) * smoothstep(0.15, 0.5, fineWeight(t.ridge, x, z)) : 0),
    };
  }

  /** 毎フレーム呼んでよい（動いたときだけ作り直す） */
  function rebuild(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number) {
    const top = t.region.id === 'kisokoma' ? placeByName(t, '宝剣岳') : undefined;
    if (!top) { if (wall) { wall = key = ''; face.clear(); reset(blocks); } return; }
    const w = `${t.season.id}:${t.season.month}:${t.season.day}`, on = Math.hypot(px - top.x, pz - top.z) < 1100;
    if (w !== wall) { wall = w; key = ''; face.setup(t, wallOf(t)); }
    face.place(t, px, pz, on, surf, `${t.rev}:${w}`);
    const k = on ? `${Math.round(px / 18)}:${Math.round(pz / 18)}:${t.rev}:${w}` : 'off';
    if (k === key) return;
    key = k; blocks ??= make(); reset(blocks);
    if (!on) return;
    named(blocks, t, px, pz); own(blocks, t);
    show(blocks);
  }
  return { group, rebuild, clear() { key = wall = ''; face.clear(); reset(blocks); }, size: face.size };
}
