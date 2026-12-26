// 宝剣岳と千畳敷カールの岩壁：縦の割れ目で角ばった柱に割れた、灰色の花崗岩。
// 割れ目の向きをそろえた石の柱を斜面に深く埋め、上の面と谷側の面だけを見せる（急な所ほど高い段になる）。大きい柱はいつも、小さい柱は足もとのまわりだけ。
// 岩壁が灰色の柱状であることは記録の写真から。1 つずつの並びと、割れ目の向き（25° と 115°）は推定。登山道と小屋の敷地には置かない。歩ける所と当たりは変えない
import * as THREE from 'three';
import { siteRough } from '../sim/hutplace.ts';
import { fineWeight } from '../sim/finedem.ts';
import { gradAt, heightBase, nearestTrail, placeByName, S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { finsOf, rockMid, rockXZ, rocksOf } from '../sim/granite.ts';
import { smoothstep } from '../sim/noise.ts';
import { hash2 } from '../sim/trees.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const R = 74, SP = 1.9, CAP = 1500, MOVE = 18, FAR_SP = 4.8, FAR_CAP = 3600;
/** 岩壁の範囲（緯度・経度） */
const BOX = [35.7762, 35.7834, 137.8062, 137.8172] as const;
const TONE = [srgb(168, 164, 154), srgb(150, 146, 137), srgb(180, 176, 165), srgb(136, 132, 125), srgb(160, 151, 136)], SNOW = srgb(230, 234, 242);

/** 柱：上の角を少し欠き、面を少しゆがめる。高さは 0（上）〜−1（下） */
function pillar(seed: number, thin = 1, rings = 3): THREE.BufferGeometry {
  const h = (i: number, k: number) => hash2(seed, i, k) - 0.5, C: [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], pos: number[] = [];
  // 上の面は 5〜6 角形：2 つの角を落とす
  const top: [number, number, number][] = [], low: [number, number, number][] = [];
  C.forEach(([x, z], i) => {
    const y = 0.1 * h(i, 1), jx = 0.12 * h(i, 2), jz = 0.12 * h(i, 3), cut = i === seed % 4 || i === (seed * 3 + 1) % 4 ? 0.16 + 0.2 * (h(i, 4) + 0.5) : 0;
    const [px, pz] = C[(i + 3) % 4], [nx, nz] = C[(i + 1) % 4];
    if (!cut) { top.push([x + jx, y, z + jz]); low.push([x * 1.06, -1, z * 1.06]); return; }
    top.push([x + (px - x) * cut + jx, y - 0.02, z + (pz - z) * cut + jz], [x + (nx - x) * cut + jx, y - 0.05, z + (nz - z) * cut + jz]);
    low.push([(x + (px - x) * cut * 0.6) * 1.06, -1, (z + (pz - z) * cut * 0.6) * 1.06], [(x + (nx - x) * cut * 0.6) * 1.06, -1, (z + (nz - z) * cut * 0.6) * 1.06]);
  });
  for (const p of top) { p[0] = p[0] * thin + (1 - thin) * 0.12; p[2] = p[2] * thin; if (thin < 1) p[1] -= 0.16 * (1 - thin) * (p[0] > 0 ? 1 : 0); }
  const n = top.length, tri = (...v: [number, number, number][]) => { for (const q of v) pos.push(...q); };
  for (let i = 1; i < n - 1; i++) { tri(top[0], top[i + 1], top[i]); tri(low[0], low[i], low[i + 1]); }
  // 横の割れ目で段になり、面ごとに少し出入りする。rings は段の数（遠くは 1 段）
  let up = top;
  for (let r = 1; r <= rings; r++) {
    const f = r === rings ? 1 : (r / rings) * 0.62 + 0.1 * h(r, 5), at = (p: number[], i: number, k: number): [number, number, number] => { const m = 1 + k + 0.13 * h(i + r * 7, 6); return [(p[0] + (low[i][0] - p[0]) * f) * m, p[1] - (1 + p[1]) * f + (r < rings ? 0.05 * h(i + r * 7, 8) : 0), (p[2] + (low[i][2] - p[2]) * f) * m]; };
    const edge = top.map((p, i) => at(p, i, 0)), step = r < rings ? edge.map((p): [number, number, number] => [p[0] * 1.06, p[1] - 0.02, p[2] * 1.06]) : null;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (const [u, v] of step ? [[up, edge], [edge, step]] : [[up, edge]]) { tri(u[i], u[j], v[i]); tri(u[j], v[j], v[i]); } }
    up = step ?? edge;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

/** 花崗岩の肌：粒、縦の水の筋、黒い地衣、細い割れ目 */
const SKIN = `{
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  // 面の向きは 3 つに分ける（向きをそのまま使うと、座標が大きいので画素ごとにちらつく）
  vec2 q = abs(fn.y) > 0.62 ? vW.xz : abs(fn.x) > abs(fn.z) ? vW.zy : vW.xy;
  float fd = length(vW - cameraPosition), near = 1.0 - smoothstep(18.0, 90.0, fd), mid = 1.0 - smoothstep(120.0, 900.0, fd);
  float st = abs(fn.y) > 0.62 ? vnoise(q * 0.9) : vnoise(vec2(q.x * 2.3, q.y * 0.28));
  float bl = vnoise(q * 0.9 + 7.3) * 0.7 + vnoise(q * 3.1) * 0.3;
  diffuseColor.rgb *= 1.0 + mid * (0.34 * (st - 0.5) + 0.26 * (vnoise(q * 0.45 + 3.1) - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.083, 0.076), mid * 0.5 * smoothstep(0.55, 0.82, bl));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.31, 0.17), near * 0.3 * smoothstep(0.62, 0.86, vnoise(q * 2.7 + 11.0)));
  // 割れ目は、離れて見ても太らないように、画面での太さ（約 2 cm）で引く
  float v1 = vnoise(vec2(q.x * 1.25 + 0.3 * vnoise(q * 0.6), q.y * 0.13) + 21.0), v2 = vnoise(vec2(q.x * 0.16, q.y * 1.1 + 0.2 * vnoise(q * 0.9)) + 43.0), px = clamp(0.007 / (fd * 0.0014), 0.55, 5.0);
  float ck = abs(v1 - 0.5) / max(fwidth(v1), 1e-5) / px, ch = abs(v2 - 0.5) / max(fwidth(v2), 1e-5) / px;
  diffuseColor.rgb *= 1.0 - near * 0.42 * max(1.0 - smoothstep(0.4, 1.0, ck), 0.8 - 0.8 * smoothstep(0.4, 1.0, ch));
  diffuseColor.rgb *= 1.0 + near * 0.09 * (vnoise(q * 26.0) - 0.5) + near * 0.12 * (vnoise(q * 9.0) - 0.5);
}`;

export function createHokenRock() {
  const group = new THREE.Group();
  const base = new THREE.MeshLambertMaterial({ flatShading: true });
  base.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${SKIN}`); };
  const mat = patchMaterial(base, { key: 'hokenrock', wet: 0.7, fade: true, fadeR: 0.45 });
  const geos = (rings: number) => [...[3, 5, 8, 14].map((s) => pillar(s, 1, rings)), pillar(5, 0.42, 4), pillar(9, 0.66, 4)];
  const make = (cap: number, far: boolean) => geos(far ? 1 : 3).map((g) => {
    const m = new THREE.InstancedMesh(g, mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = !far; m.receiveShadow = true;
    m.layers.set(LAYER_NEAR); if (far) m.layers.enable(LAYER_FAR);
    group.add(m);
    return m;
  });
  let near: THREE.InstancedMesh[] | null = null, far: THREE.InstancedMesh[] | null = null, key = '', farKey = '';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  const reset = (L: THREE.InstancedMesh[] | null) => { for (const m of L ?? []) { m.count = 0; m.visible = false; } };
  const show = (L: THREE.InstancedMesh[]) => { for (const m of L) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } };

  /** 1 本。sp は並べる間隔、dist は道からの離れ（遠い柱は粗い値でよい） */
  function put(L: THREE.InstancedMesh[], t: Terrain, x: number, z: number, y: number, gx: number, gz: number, seed: number, w: number, d: number, up: number, sl: number) {
    const m = L[Math.floor(hash2(gx, gz, seed + 1) * 4) % 4];
    if (m.count >= m.instanceMatrix.count) return;
    const az = 0.44 + (hash2(gx, gz, seed + 2) < 0.5 ? 0 : Math.PI / 2) + (hash2(gx, gz, seed + 3) - 0.5) * 0.3, H = up + sl * Math.max(w, d) * 0.8 + 1.4;
    E.set((hash2(gx, gz, seed + 4) - 0.5) * 0.24, az, (hash2(gx, gz, seed + 5) - 0.5) * 0.24);
    M.compose(P.set(x, y + up, z), Q.setFromEuler(E), V.set(w, H, d));
    m.setMatrixAt(m.count, M);
    col.copy(TONE[Math.floor(hash2(gx, gz, seed + 6) * TONE.length) % TONE.length]).multiplyScalar(0.76 + 0.24 * hash2(gx, gz, seed + 7));
    if (t.season.id === 'winter') col.lerp(SNOW, smoothstep(1.5, 0.7, sl) * 0.45);
    m.setColorAt(m.count++, col);
  }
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
  /** 岩の出やすさ 0〜1：急なほど多く、ゆるい所と草の帯では少ない */
  const bare = (t: Terrain, x: number, z: number) => { const g = t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)]; return g === S.ROCK || g === S.SCREE || g === S.CHAIN || g === S.TRAIL; };
  const rocky = (t: Terrain, x: number, z: number, sl: number) => (t.season.id === 'winter' ? smoothstep(0.85, 1.35, sl) : bare(t, x, z) ? smoothstep(0.55, 0.95, sl) : smoothstep(0.9, 1.3, sl)) * // 冬は、ゆるい所の岩が雪に埋まる。草やハイマツの斜面では、急な所だけ岩が出る
     (0.24 + 0.76 * smoothstep(-0.35, 0.02, t.noiseA(x / 23, z / 23) + 0.32 * smoothstep(1, 1.7, sl)));
  /** とがり具合（m）：まわり 7 m より高い所ほど大きい。尾根の岩を空へ立てる */
  const crest = (t: Terrain, x: number, z: number) => Math.min(2.2, Math.max(0, heightBase(t, x, z) - (heightBase(t, x + 7, z) + heightBase(t, x - 7, z) + heightBase(t, x, z + 7) + heightBase(t, x, z - 7)) / 4 - 0.8));

  function rebuild(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number) {
    const top = t.region.id === 'kisokoma' ? placeByName(t, '宝剣岳') : undefined;
    if (!top) { if (key || farKey) { key = farKey = ''; reset(near); reset(far); } return; }
    const fk = `${t.season.id}`;
    if (fk !== farKey) {
      farKey = fk; far ??= make(FAR_CAP, true); reset(far);
      const x0 = (BOX[2] - t.meta.lonW) * t.meta.mLon, x1 = (BOX[3] - t.meta.lonW) * t.meta.mLon, z0 = (t.meta.latN - BOX[1]) * t.meta.mLat, z1 = (t.meta.latN - BOX[0]) * t.meta.mLat;
      for (let gz = Math.ceil(z0 / FAR_SP); gz * FAR_SP < z1; gz++) for (let gx = Math.ceil(x0 / FAR_SP); gx * FAR_SP < x1; gx++) {
        const x = (gx + hash2(gx, gz, 301) - 0.5) * FAR_SP, z = (gz + hash2(gx, gz, 302) - 0.5) * FAR_SP, [sx, sz] = gradAt(t, x, z), sl = Math.hypot(sx, sz);
        if (sl < 0.7 || hash2(gx, gz, 303) > rocky(t, x, z, sl)) continue;
        const w = 2.8 + 3.6 * hash2(gx, gz, 304) ** 1.4, d = 2.2 + 2.6 * hash2(gx, gz, 305);
        if (trailDistAt(t, x, z) < 1.6 + Math.hypot(w, d) * 0.55 || (t.sites && siteRough(t.sites, x, z) < 1)) continue;
        put(far, t, x, z, heightBase(t, x, z), gx, gz, 310, w, d, 0.25 + (1.1 + 0.9 * crest(t, x, z)) * hash2(gx, gz, 306) ** 2, sl);
      }
      own(far, t);
      show(far);
    }
    const cx = Math.round(px / MOVE) * MOVE, cz = Math.round(pz / MOVE) * MOVE, on = Math.hypot(px - top.x, pz - top.z) < 700;
    const k = on ? `${cx}:${cz}:${t.rev}:${t.season.id}` : '';
    if (k === key) return;
    key = k; near ??= make(CAP, false); reset(near);
    if (!on) return;
    const n = Math.ceil(R / SP), gx0 = Math.round(cx / SP), gz0 = Math.round(cz / SP), mid = rocksOf(t).flatMap((q) => (q.joint ? [...finsOf(t, q).map((f) => rockXZ(t, q, f[0], f[1])), ...(q.slab ? [rockMid(t, q)] : [])] : []));
    for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) {
      const gx = gx0 + a, gz = gz0 + b, x = (gx + (hash2(gx, gz, 321) - 0.5) * 0.9) * SP, z = (gz + (hash2(gx, gz, 322) - 0.5) * 0.9) * SP;
      if (Math.hypot(x - cx, z - cz) > R) continue;
      const [sx, sz] = gradAt(t, x, z), sl = Math.hypot(sx, sz), r = hash2(gx, gz, 323);
      if (r > 0.62 && r > rocky(t, x, z, sl)) continue;
      // 鎖場の道の両わきは、傾きがゆるくても岩にする
      const td = nearestTrail(t, x, z).dist, ridge = td < 16 && sl > 0.35 && !!t.ridge && fineWeight(t.ridge, x, z) > 0.3;
      if (!ridge && r > rocky(t, x, z, sl)) continue;
      const f = Math.min(1, Math.max(0.36, (td - 0.4) / 2.6)), w = (1.3 + 2.1 * hash2(gx, gz, 324) ** 1.3) * f, d = (1.1 + 1.5 * hash2(gx, gz, 325)) * f;
      if (td < 0.62 + Math.hypot(w, d) * 0.46 || mid.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < 1.9) || (t.sites && siteRough(t.sites, x, z) < 1)) continue;
      put(near, t, x, z, surf(x, z), gx, gz, 330, w, d, (0.1 + (0.8 * (0.5 + Math.min(1, sl)) + 0.6 * crest(t, x, z)) * hash2(gx, gz, 326) ** 2) * f, sl);
    }
    named(near, t, cx, cz);
    show(near);
  }
  return { group, rebuild, clear() { key = farKey = ''; reset(near); reset(far); } };
}
