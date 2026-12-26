// 八ヶ岳の、名前のある岩塔（大同心・小同心）と、縞枯れの白い立ち木。
// 岩塔の場所と大きさは標高データと空中写真、丸くふくらんだ礫岩の形は記録の写真から（こまかい凹凸は推定）。登山道から離れていて、当たりはない
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { akaRed } from '../sim/akawood.ts';
import { smoothstep } from '../sim/noise.ts';
import { heightAt, heightBase, S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { graniteMaterial } from './graniteblock.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

/** 緯度・経度、頂の高さ（標高データの頂への上乗せ m）、半径（東西・南北 m）、足もとまでの深さ、丸み */
const TOWERS: [number, number, number, number, number, number][] = [
  // 大同心：太い頭と、南の肩
  [35.98773, 138.37108, 9, 17, 22, 92], [35.98752, 138.37106, 5, 13, 15, 70], [35.98786, 138.37100, 2, 11, 13, 66],
  // 小同心：2 つ並ぶ、細めの頭
  [35.98603, 138.37170, 8, 13, 13, 74], [35.98625, 138.37166, 4, 10, 12, 60], [35.98588, 138.37163, 0, 10, 10, 56],
];
const GREY = srgb(150, 143, 134), DARK = srgb(112, 106, 100), RED = srgb(146, 112, 94), SNOW = srgb(228, 233, 242), TURF = srgb(98, 112, 62);

/** 指のように丸い塔：上は半球、下はほぼまっすぐ。縦の溝と、横の浅い棚が入る */
function tower(t: Terrain, x: number, z: number, top: number, rx: number, rz: number, deep: number, seed: number, snow: boolean) {
  const N = 56, M = 40, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
  for (let j = 0; j <= M; j++) for (let i = 0; i < N; i++) {
    const f = j / M, a = (i / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), y = top - deep * f ** 1.25;
    const X = ca * 2.2 + seed, Z = sa * 2.2, prof = Math.min(1, Math.sqrt(1 - (1 - Math.min(1, f / 0.24)) ** 2)) * (1 + 0.28 * f);
    const groove = -0.13 * Math.exp(-((t.noiseA(X * 1.7, Z * 1.7 + f * 0.6) / 0.09) ** 2)), bump = 0.17 * t.noiseB(X * 1.1 + f * 1.6, Z * 1.1 - f * 1.3) + 0.075 * t.noiseA(X * 3 + 9, f * 9 + Z * 3) + 0.035 * t.noiseB(X * 8, f * 26 + Z * 8);
    const r = prof * (1 + groove + bump);
    pos.push(x + ca * rx * r, y + 1.4 * t.noiseA(X * 3, Z * 3 + 5) * (1 - f), z + sa * rz * r);
    c.copy(DARK).lerp(GREY, 0.5 + 0.9 * t.noiseB(X * 2, f * 5 + Z * 2) - 1.6 * Math.max(0, -groove)).lerp(RED, 0.75 * akaRed(t, x + ca * 30, z + sa * 30 + f * 40, 2700));
    // 頭と棚に、わずかな草（冬は雪）
    const cap = (1 - smoothstep(0.03, 0.13, f)) * smoothstep(-0.2, 0.25, t.noiseB(X * 3, Z * 3)) + 0.7 * smoothstep(0.3, 0.42, t.noiseA(X * 2 + 4, f * 11));
    col.push(...c.lerp(snow ? SNOW : TURF, Math.min(snow ? 0.85 : 0.5, cap)).toArray());
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const p = j * N + i, q = j * N + ((i + 1) % N); idx.push(p, q, p + N, q, q + N, p + N); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** 立ち枯れ：先の折れた白い幹に、短い枝の跡 */
function snag(seed: number) {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.004, 0.017, 1, 6, 4, true).translate(0, 0.5, 0)];
  for (let i = 0; i < 13; i++) {
    const h = 0.28 + 0.66 * hash2(i, seed, 5), l = 0.035 + 0.075 * hash2(i, seed, 6) * (1.2 - h), g = new THREE.CylinderGeometry(0.0008, 0.003, l, 3, 1, true);
    g.translate(0, l / 2, 0).rotateZ(-1.25 - 0.5 * hash2(i, seed, 7)).rotateY(hash2(i, seed, 8) * 6.28).translate(0, h, 0); parts.push(g);
  }
  return mergeVertices(mergeGeometries(parts.map((g) => g.deleteAttribute('uv')))!);
}
/** 縞枯れの帯：赤岳鉱泉のまわりの、2,260〜2,480 m の斜面に、等高線に沿って白い縞が入る（帯の間隔と数は推定） */
const KOSEN = [35.98668, 138.36024] as const, STRIPE_R = 900, SP = 8;
const stripe = (t: Terrain, x: number, z: number, y: number) => {
  const v = (((y + 16 * t.noiseA(x / 190, z / 190)) / 58) % 1 + 1) % 1;
  return y > 2270 && y < 2490 && v < 0.16 && t.noiseB(x / 260 + 3, z / 260) > -0.05;
};

export function createAkaRocks() {
  const group = new THREE.Group(), rock = graniteMaterial('akarock') as THREE.MeshLambertMaterial;
  rock.vertexColors = true; rock.flatShading = false;
  const wood = patchMaterial(new THREE.MeshLambertMaterial({ color: srgb(186, 180, 170) }), { key: 'akasnag', wet: 0.6 });
  let towers: THREE.Mesh | null = null, snags: THREE.InstancedMesh[] = [], key = '';
  const clear = () => { if (towers) { group.remove(towers); towers.geometry.dispose(); towers = null; } for (const m of snags) { group.remove(m); m.geometry.dispose(); m.dispose(); } snags = []; };
  return {
    group,
    update(t: Terrain) {
      const k = t.region.id === 'akadake' ? `${t.season.id}:${t.season.month}` : '';
      if (k === key) return;
      key = k; clear();
      if (!k) return;
      const X = (lon: number) => (lon - t.meta.lonW) * t.meta.mLon, Z = (lat: number) => (t.meta.latN - lat) * t.meta.mLat;
      const geo = mergeGeometries(TOWERS.map(([la, lo, up, rx, rz, deep], i) => tower(t, X(lo), Z(la), heightBase(t, X(lo), Z(la)) + up, rx, rz, deep, i * 7.3 + 2, t.season.id === 'winter')))!;
      towers = new THREE.Mesh(geo, rock); towers.castShadow = towers.receiveShadow = true; towers.layers.set(LAYER_FAR); towers.layers.enable(LAYER_NEAR); group.add(towers);
      const cx = X(KOSEN[1]), cz = Z(KOSEN[0]), M: THREE.Matrix4[][] = [[], [], []], Q = new THREE.Quaternion(), E = new THREE.Euler();
      for (let b = -STRIPE_R; b < STRIPE_R; b += SP) for (let a = -STRIPE_R; a < STRIPE_R; a += SP) {
        const i = (a + STRIPE_R) / SP, j = (b + STRIPE_R) / SP, x = cx + a + SP * hash2(i, j, 1), z = cz + b + SP * hash2(i, j, 2), y = heightBase(t, x, z);
        if (Math.hypot(a, b) > STRIPE_R || !stripe(t, x, z, y) || t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)] !== S.FOREST || trailDistAt(t, x, z) < 5) continue;
        const h = 5 + 6 * hash2(i, j, 3);
        M[(i + j) % 3].push(new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(t, x, z) - 0.3, z), Q.setFromEuler(E.set(0.12 * (hash2(i, j, 4) - 0.5), hash2(i, j, 5) * 6.28, 0.12 * (hash2(i, j, 6) - 0.5))), new THREE.Vector3(h * 1.25, h, h * 1.25)));
      }
      snags = M.map((L, n) => { const m = new THREE.InstancedMesh(snag(n + 1), wood, Math.max(1, L.length)); m.count = L.length; L.forEach((q, i) => m.setMatrixAt(i, q)); m.computeBoundingSphere(); m.layers.set(LAYER_FAR); m.layers.enable(LAYER_NEAR); group.add(m); return m; });
    },
  };
}
