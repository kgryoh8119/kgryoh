// 地面の描画：
// ・広い地形（15 m 格子）を 128 格子の区画に分け、遠い区画ほど粗く描く（遠景カメラ）
// ・足もと（3 m 格子・岩のでこぼこ・崩落のくぼみ入り）は近景カメラで描く
// ・その外側の山並み（250 m・1 km 格子、±170 km）。地球の丸みで遠い山は沈む
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import { S, V, F, heightAt, heightBase, detailAt, type Terrain } from '../sim/terrain.ts';
import type { RingData } from '../sim/data.ts';

export interface Rings { near: RingData; mid: RingData; far: RingData }
import type { SeasonId } from '../sim/season.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const CH = 128;
/** 足もとの細かい地形：3 m 格子 × 256 */
export const NEAR_CELL = 3;
export const NEAR_N = 256;
export const NEAR_H = (NEAR_CELL * NEAR_N) / 2;

type RGB = [number, number, number];
const C = (r: number, g: number, b: number): RGB => { const c = srgb(r, g, b); return [c.r, c.g, c.b]; };

/** 季節ごとの地表の色 */
function palette(season: SeasonId) {
  const base = {
    conifer: C(48, 76, 44), broad: C(76, 112, 50), haimatsu: C(60, 94, 50), sasa: C(96, 126, 58), meadow: C(128, 142, 88),
    scree: C(150, 143, 132), rock: C(118, 111, 104), cliff: C(100, 96, 93), gravel: C(186, 181, 170), water: C(62, 104, 116),
    snow: C(236, 240, 248), road: C(150, 148, 142), trail: C(160, 138, 104), field: C(112, 124, 84), town: C(128, 126, 116),
  };
  if (season === 'autumn') {
    return { ...base, broad: C(176, 92, 38), broad2: C(206, 150, 46), meadow: C(158, 126, 76), sasa: C(110, 118, 60), field: C(140, 126, 80) };
  }
  if (season === 'winter') {
    return { ...base, broad: C(96, 86, 76), broad2: C(110, 98, 84), meadow: C(150, 136, 110), sasa: C(96, 104, 70), field: C(160, 160, 150) };
  }
  if (season === 'spring') {
    return { ...base, broad: C(112, 140, 62), broad2: C(124, 112, 84), meadow: C(132, 128, 92), field: C(120, 130, 86) };
  }
  return { ...base, broad2: C(80, 112, 48) };
}
type Pal = ReturnType<typeof palette>;

const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** 15 m 格子の 1 つの色 */
function cellColor(t: Terrain, pal: Pal, i: number, slope: number, out: number[]) {
  const g = t.ground[i], v = t.veg[i], y = t.h[i], f = t.flags[i];
  let c: RGB;
  const r = hash(i);
  if (g === S.WATER) c = pal.water;
  else if (f & F.GRAVEL) c = pal.gravel;
  else if (g === S.ROCK) c = (f & F.CLIFF) || slope > 1.4 ? pal.cliff : pal.rock;
  else if (g === S.SCREE) c = pal.scree;
  else if (g === S.FOREST) {
    if (v === V.BROAD) {
      // 紅葉は標高 1500〜2400 m ごろ。低いところはまだ緑が残る
      const k = t.season.id === 'autumn' ? smoothstep(1250, 1650, y) : t.season.id === 'spring' ? 1 - smoothstep(1500, 1800, y) : 0.5;
      const b2 = r > 0.55 ? pal.broad2 : pal.broad;
      c = t.season.id === 'autumn' || t.season.id === 'spring' ? mix3(pal.conifer, b2, k * 0.85 + 0.1) : mix3(pal.broad, pal.broad2, r);
    } else c = pal.conifer;
  } else if (g === S.HAIMATSU) c = pal.haimatsu;
  else if (g === S.MEADOW) c = v === V.SASA ? pal.sasa : pal.meadow;
  else c = pal.meadow;
  const k = 0.9 + r * 0.2;
  out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
  // 岩：格子ごとに少し茶色・紫がかった灰色に振る（一色の岩壁にしない）
  if (g === S.ROCK) {
    const q = hash(i + 7919);
    if (q < 0.3) { out[0] *= 1.08; out[1] *= 1.0; out[2] *= 0.92; } else if (q > 0.8) { out[0] *= 1.02; out[1] *= 0.96; out[2] *= 1.03; }
  }
  // 雪（急な岩壁には少なめ）
  const sn = t.snow[i];
  if (sn > 0.04) {
    let a = smoothstep(0.04, 0.35, sn) * (slope > 1.1 ? 0.35 : 1);
    if (g === S.FOREST) a *= t.season.id === 'winter' ? 0.55 : 0.4;
    out[0] += (pal.snow[0] - out[0]) * a; out[1] += (pal.snow[1] - out[1]) * a; out[2] += (pal.snow[2] - out[2]) * a;
  }
  // 登山道（遠くからはうっすら）
  const td = t.trailDist[i];
  if (td < 9 && g !== S.WATER) {
    const a = (1 - td / 9) * 0.25;
    out[0] += (pal.trail[0] - out[0]) * a; out[1] += (pal.trail[1] - out[1]) * a; out[2] += (pal.trail[2] - out[2]) * a;
  }
}

const mix3 = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function cellSlope(t: Terrain, ix: number, iz: number, s = 1) {
  const { nx, nz, h, cell } = t;
  const x0 = Math.max(0, ix - s), x1 = Math.min(nx - 1, ix + s), z0 = Math.max(0, iz - s), z1 = Math.min(nz - 1, iz + s);
  const gx = (h[iz * nx + x1] - h[iz * nx + x0]) / ((x1 - x0) * cell);
  const gz = (h[z1 * nx + ix] - h[z0 * nx + ix]) / ((z1 - z0) * cell);
  return [gx, gz];
}

// ---------------------------------------------------------------- 広い地形（区画ごとの LOD）

interface Chunk {
  cx: number;
  cz: number;
  mesh: THREE.Mesh;
  step: number;
  cache: Map<number, THREE.BufferGeometry>;
  center: THREE.Vector3;
  radius: number;
}

export interface Ground {
  group: THREE.Group;
  /** 足もとの四角（近景）の中心 */
  nearCenter: THREE.Vector2;
  /** 足もとの四角の外側だけを描くための穴 */
  holeCore: { value: THREE.Vector4 };
  /** 近景の四角の範囲（木などを近景・遠景に分ける） */
  inNear(x: number, z: number, m?: number): boolean;
  /** 描いている足もとの地面の高さ（3 m 格子の三角形の上。人の足を地面に合わせる） */
  surfaceY(x: number, z: number): number;
  setTerrain(t: Terrain): void;
  /** 毎フレーム：区画の細かさを選び、足もとを付け替える */
  update(camPos: THREE.Vector3, px: number, pz: number, force?: boolean): boolean;
  /** 崩落でくぼんだときなど、足もとを作り直す */
  refreshNear(): void;
  setRings(r: Rings): void;
  /** 区画の細かさ（1 = 標準、小さいほど粗い） */
  setDetail(k: number): void;
  dispose(): void;
}

export function createGround(): Ground {
  const group = new THREE.Group();
  const holeCore = { value: new THREE.Vector4(1, 1, 0, 0) };
  const holeRing = { value: new THREE.Vector4() };
  const holeMid = { value: new THREE.Vector4() };
  const holeFar = { value: new THREE.Vector4() };
  const coreMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'core', curv: true, hole: holeCore, detail: true });
  const nearMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'near', detail: true });
  const ringMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'ring', curv: true, hole: holeRing, detail: true });
  const midMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'mid', curv: true, hole: holeMid });
  const farMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'far', curv: true, hole: holeFar });

  let t: Terrain | null = null;
  let pal: Pal = palette('summer');
  let chunks: Chunk[] = [];
  const nearCenter = new THREE.Vector2(-1e9, -1e9);
  let nearMesh: THREE.Mesh | null = null;
  let nearRev = -1;

  // ---- 区画

  function chunkGeo(ch: Chunk, step: number): THREE.BufferGeometry {
    const tt = t!;
    const { nx, nz, cell, h } = tt;
    const ix0 = ch.cx * CH, iz0 = ch.cz * CH;
    const cw = Math.min(CH, nx - 1 - ix0), chh = Math.min(CH, nz - 1 - iz0);
    const xs: number[] = [], zs: number[] = [];
    for (let k = 0; k < cw; k += step) xs.push(ix0 + k);
    xs.push(ix0 + cw);
    for (let k = 0; k < chh; k += step) zs.push(iz0 + k);
    zs.push(iz0 + chh);
    // 外周にもう 1 列（スカート：段差の隙間を隠すため下へ垂らす）
    const W = xs.length + 2, Hh = zs.length + 2;
    const pos = new Float32Array(W * Hh * 3), nor = new Float32Array(W * Hh * 3), col = new Float32Array(W * Hh * 3);
    const tmp = [0, 0, 0];
    const skirt = 6 + step * 6;
    for (let j = 0; j < Hh; j++) {
      const jj = clamp(j - 1, 0, zs.length - 1), iz = zs[jj];
      for (let i = 0; i < W; i++) {
        const ii = clamp(i - 1, 0, xs.length - 1), ix = xs[ii];
        const k = iz * nx + ix, o = (j * W + i) * 3;
        const edge = i === 0 || j === 0 || i === W - 1 || j === Hh - 1;
        pos[o] = ix * cell; pos[o + 1] = h[k] - (edge ? skirt : 0); pos[o + 2] = iz * cell;
        const [gx, gz] = cellSlope(tt, ix, iz, Math.max(1, step >> 1));
        const nl = Math.hypot(gx, 1, gz);
        nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
        cellColor(tt, pal, k, Math.hypot(gx, gz), tmp);
        col[o] = tmp[0]; col[o + 1] = tmp[1]; col[o + 2] = tmp[2];
      }
    }
    const idx = new Uint32Array((W - 1) * (Hh - 1) * 6);
    let q = 0;
    for (let j = 0; j < Hh - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  function setTerrain(nt: Terrain) {
    for (const ch of chunks) { group.remove(ch.mesh); for (const g of ch.cache.values()) g.dispose(); }
    chunks = [];
    t = nt;
    pal = palette(nt.season.id);
    const ncx = Math.ceil((nt.nx - 1) / CH), ncz = Math.ceil((nt.nz - 1) / CH);
    for (let cz = 0; cz < ncz; cz++) for (let cx = 0; cx < ncx; cx++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), coreMat);
      mesh.layers.set(LAYER_FAR);
      mesh.matrixAutoUpdate = false;
      const x0 = cx * CH * nt.cell, z0 = cz * CH * nt.cell, size = CH * nt.cell;
      let ymin = 1e9, ymax = -1e9;
      for (let iz = cz * CH; iz <= Math.min(nt.nz - 1, (cz + 1) * CH); iz += 8) for (let ix = cx * CH; ix <= Math.min(nt.nx - 1, (cx + 1) * CH); ix += 8) {
        const y = nt.h[iz * nt.nx + ix];
        ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      }
      const ch: Chunk = {
        cx, cz, mesh, step: 0, cache: new Map(),
        center: new THREE.Vector3(x0 + size / 2, (ymin + ymax) / 2, z0 + size / 2),
        radius: Math.hypot(size / 2, size / 2, (ymax - ymin) / 2),
      };
      chunks.push(ch);
      group.add(mesh);
    }
    const W = nt.width, D = nt.depth;
    holeRing.value.set(2, 2, W - 2, D - 2);
    nearCenter.set(-1e9, -1e9);
    nearRev = -1;
  }

  // 画質が低いほど、近くから粗くする
  let lodK = 1;
  function pickStep(d: number) {
    d /= lodK;
    return d < 1700 ? 1 : d < 4200 ? 2 : d < 9000 ? 4 : 8;
  }

  // ---- 足もと（近景）

  function buildNear(px: number, pz: number) {
    const tt = t!;
    const cx = Math.round(px / 48) * 48, cz = Math.round(pz / 48) * 48;
    nearCenter.set(cx, cz);
    const N = NEAR_N + 1;
    if (!nearMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      const idx = new Uint32Array(NEAR_N * NEAR_N * 6);
      let q = 0;
      for (let j = 0; j < NEAR_N; j++) for (let i = 0; i < NEAR_N; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        // 対角線の向きを交互に（格子模様を目立たせない）
        if ((i + j) & 1) { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
        else { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
      }
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      nearMesh = new THREE.Mesh(g, nearMat);
      nearMesh.layers.set(LAYER_NEAR);
      nearMesh.receiveShadow = true;
      group.add(nearMesh);
    }
    const g = nearMesh.geometry;
    const pos = g.attributes.position.array as Float32Array;
    const nor = g.attributes.normal.array as Float32Array;
    const col = g.attributes.color.array as Float32Array;
    const x0 = cx - NEAR_H, z0 = cz - NEAR_H;
    const hs = new Float32Array(N * N);
    const hasCr = tt.craters.length > 0;
    for (let j = 0; j < N; j++) {
      const z = z0 + j * NEAR_CELL;
      for (let i = 0; i < N; i++) {
        const x = x0 + i * NEAR_CELL;
        // 端では細かな凹凸を消して、外側の地形とつなぐ
        const e = Math.min(i, j, N - 1 - i, N - 1 - j);
        const fade = smoothstep(0, 10, e);
        let y = heightBase(tt, x, z) + detailAt(tt, x, z) * fade;
        if (hasCr) for (const c of tt.craters) {
          const dx = x - c.x, dz = z - c.z, q = dx * dx + dz * dz;
          if (q < c.r * c.r) y -= c.depth * (1 - q / (c.r * c.r));
        }
        hs[j * N + i] = y;
        const o = (j * N + i) * 3;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      }
    }
    const tmp = [0, 0, 0], acc = [0, 0, 0];
    const { nx, cell } = tt;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, o = k * 3;
      const hl = hs[j * N + Math.max(0, i - 1)], hr = hs[j * N + Math.min(N - 1, i + 1)];
      const hu = hs[Math.max(0, j - 1) * N + i], hd = hs[Math.min(N - 1, j + 1) * N + i];
      const gx = (hr - hl) / (2 * NEAR_CELL), gz = (hd - hu) / (2 * NEAR_CELL);
      const nl = Math.hypot(gx, 1, gz);
      nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
      // 15 m 格子の色を 4 つ混ぜる
      const fx = clamp(pos[o] / cell, 0, tt.nx - 1.001), fz = clamp(pos[o + 2] / cell, 0, tt.nz - 1.001);
      const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
      acc[0] = acc[1] = acc[2] = 0;
      const ww = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      const ks = [iz * nx + ix, iz * nx + ix + 1, (iz + 1) * nx + ix, (iz + 1) * nx + ix + 1];
      const sl = Math.hypot(gx, gz);
      for (let q = 0; q < 4; q++) {
        cellColor(tt, pal, ks[q], sl, tmp);
        acc[0] += tmp[0] * ww[q]; acc[1] += tmp[1] * ww[q]; acc[2] += tmp[2] * ww[q];
      }
      // 急なところは岩が出る
      const rk = smoothstep(0.9, 1.5, sl) * 0.6;
      col[o] = acc[0] + (pal.rock[0] - acc[0]) * rk;
      col[o + 1] = acc[1] + (pal.rock[1] - acc[1]) * rk;
      col[o + 2] = acc[2] + (pal.rock[2] - acc[2]) * rk;
      // 岩壁のまだら（明るい面・暗い割れ目）
      if (sl > 0.8) {
        const m = 1 + smoothstep(0.8, 1.3, sl) * (0.34 * tt.noiseA(pos[o] / 4.3, pos[o + 2] / 4.3) + 0.14 * tt.noiseB(pos[o] / 1.7, pos[o + 2] / 1.7));
        col[o] *= m; col[o + 1] *= m; col[o + 2] *= m;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.computeBoundingSphere();
    const m = 2;
    holeCore.value.set(cx - NEAR_H + m, cz - NEAR_H + m, cx + NEAR_H - m, cz + NEAR_H - m);
    nearRev = tt.rev;
  }

  // ---- 遠景の山並み

  let rings: THREE.Mesh[] = [];
  /** fineR：中心からこの距離（m、四角）より外は 2 マスずつまとめて粗くする */
  function ringMesh(r: RingData, mat: THREE.Material, inner: { minX: number; minZ: number; maxX: number; maxZ: number }, fineR: number) {
    const n = r.n;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3);
    const se = t?.season.id ?? 'summer';
    const snowline = t ? t.season.snowline : Infinity;
    const P = pal;
    const hAt = (i: number, j: number) => {
      const v = r.h[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
      return v < 0 ? -2 : v;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 3, y = hAt(i, j);
      pos[o] = r.x0 + i * r.cell; pos[o + 1] = y; pos[o + 2] = r.z0 + j * r.cell;
      const gx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * r.cell), gz = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * r.cell);
      const nl = Math.hypot(gx, 1, gz);
      nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
      const sl = Math.hypot(gx, gz) * (r.cell > 500 ? 2.2 : r.cell > 200 ? 1.4 : 1.1);
      let c: RGB;
      if (y < 0) c = C(54, 84, 112);
      else if (y < 700) c = mix3(P.town, P.field, hash(j * n + i + 7));
      else if (y < 1600) c = mix3(P.field, P.broad, smoothstep(700, 1000, y));
      else if (y < 2450) c = se === 'autumn' && y < 2300 ? mix3(P.conifer, P.broad, 0.45) : P.conifer;
      else c = mix3(P.haimatsu, P.scree, smoothstep(2450, 2900, y));
      if (sl > 0.9) c = mix3(c, P.rock, smoothstep(0.9, 1.6, sl));
      let snowK = 0;
      if (y > snowline) snowK = smoothstep(snowline, snowline + 300, y) * (sl > 1.3 ? 0.4 : 1);
      // 夏でも 3000 m 級の北向きの谷にはわずかに雪が残る
      if (se === 'summer' && y > 2700 && gz > 0.15) snowK = Math.max(snowK, 0.25);
      c = mix3(c, P.snow, snowK * (y < 1600 ? 0.6 : 1));
      const k = 0.92 + hash(j * 977 + i) * 0.16;
      col[o] = c[0] * k; col[o + 1] = c[1] * k; col[o + 2] = c[2] * k;
    }
    const idx: number[] = [];
    const cx = r.x0 + ((n - 1) * r.cell) / 2, cz = r.z0 + ((n - 1) * r.cell) / 2;
    const cell1 = (i: number, j: number) => {
      const xa = r.x0 + i * r.cell, xb = xa + r.cell, za = r.z0 + j * r.cell, zb = za + r.cell;
      // 内側の地形がある範囲は飛ばす（境目は少し重ねて隙間をなくす）
      if (xa > inner.minX && xb < inner.maxX && za > inner.minZ && zb < inner.maxZ) return;
      const a = j * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    };
    // 2×2 マスごと。外側は 1 枚にまとめ、辺の中点の高さを両端の平均にして細かい側との隙間をなくす
    const setMid = (m: number, a: number, b: number) => { pos[m * 3 + 1] = (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2; };
    for (let j = 0; j + 2 < n; j += 2) for (let i = 0; i + 2 < n; i += 2) {
      const xa = r.x0 + i * r.cell, xb = xa + 2 * r.cell, za = r.z0 + j * r.cell, zb = za + 2 * r.cell;
      const outside = Math.max(Math.min(Math.abs(xa - cx), Math.abs(xb - cx)), Math.min(Math.abs(za - cz), Math.abs(zb - cz))) > fineR;
      if (!outside) { cell1(i, j); cell1(i + 1, j); cell1(i, j + 1); cell1(i + 1, j + 1); continue; }
      const a = j * n + i, b = a + 2, c2 = a + 2 * n, d = c2 + 2;
      idx.push(a, c2, b, b, c2, d);
      setMid(a + 1, a, b); setMid(c2 + 1, c2, d); setMid(a + n, a, c2); setMid(b + n, b, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.layers.set(LAYER_FAR);
    m.frustumCulled = false;
    return m;
  }

  let lastRings: Rings | null = null;
  const rectOf = (r: RingData, m: number) => ({ minX: r.x0 + m, minZ: r.z0 + m, maxX: r.x0 + (r.n - 1) * r.cell - m, maxZ: r.z0 + (r.n - 1) * r.cell - m });
  function setRings(rs: Rings) {
    for (const m of rings) { group.remove(m); m.geometry.dispose(); }
    lastRings = rs;
    const W = t ? t.width : 0, D = t ? t.depth : 0;
    const coreIn = { minX: 0, minZ: 0, maxX: W, maxZ: D };
    const nIn = rectOf(rs.near, 250), mIn = rectOf(rs.mid, 1000);
    const nh = rectOf(rs.near, 120), mh = rectOf(rs.mid, 300);
    holeMid.value.set(nh.minX, nh.minZ, nh.maxX, nh.maxZ);
    holeFar.value.set(mh.minX, mh.minZ, mh.maxX, mh.maxZ);
    // 画質が低いと、遠くを粗く
    const coarse = lodK < 0.9;
    rings = [
      ringMesh(rs.near, ringMat, coreIn, 1e9),
      ringMesh(rs.mid, midMat, nIn, coarse ? 24000 : 1e9),
      ringMesh(rs.far, farMat, mIn, coarse ? 60000 : 90000),
    ];
    for (const m of rings) group.add(m);
  }

  let frameN = 0;
  function update(cam: THREE.Vector3, px: number, pz: number, force = false) {
    if (!t) return false;
    let changed = false;
    // 足もと：中心から 96 m 離れたら付け替え
    if (force || nearRev !== t.rev || Math.abs(px - nearCenter.x) > 96 || Math.abs(pz - nearCenter.y) > 96) {
      buildNear(px, pz);
      changed = true;
    }
    // 区画の細かさ（1 フレームに作り直すのは 2 つまで）
    frameN++;
    let built = 0;
    const order = chunks.map((ch) => ({ ch, d: Math.max(0, cam.distanceTo(ch.center) - ch.radius * 0.7) })).sort((a, b) => a.d - b.d);
    for (const { ch, d } of order) {
      const want = pickStep(d);
      if (want === ch.step) continue;
      let g = ch.cache.get(want);
      if (!g) {
        if (built >= 2 && ch.step !== 0) continue;
        g = chunkGeo(ch, want);
        ch.cache.set(want, g);
        built++;
        // 細かい形は場所を取るので、離れたら捨てる
        for (const [s, og] of ch.cache) if (s < want && s <= 2) { og.dispose(); ch.cache.delete(s); }
      }
      ch.mesh.geometry = g;
      ch.step = want;
    }
    return changed;
  }

  return {
    group,
    nearCenter,
    holeCore,
    inNear: (x, z, m = 0) => Math.abs(x - nearCenter.x) < NEAR_H - m && Math.abs(z - nearCenter.y) < NEAR_H - m,
    surfaceY(x, z) {
      // 足もとの三角形をそのまま補間する（細かな凹凸の関数とは、格子のあいだで数十 cm ずれることがある）
      const N = NEAR_N + 1;
      const fx = (x - (nearCenter.x - NEAR_H)) / NEAR_CELL, fz = (z - (nearCenter.y - NEAR_H)) / NEAR_CELL;
      if (!nearMesh || !t || fx < 0 || fz < 0 || fx >= NEAR_N || fz >= NEAR_N) return t ? heightAt(t, x, z) : 0;
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const p = nearMesh.geometry.attributes.position.array as Float32Array;
      const ya = p[(j * N + i) * 3 + 1], yb = p[(j * N + i + 1) * 3 + 1], yc = p[((j + 1) * N + i) * 3 + 1], yd = p[((j + 1) * N + i + 1) * 3 + 1];
      // 三角形の分け方は buildNear と同じ（対角線の向きを交互に）
      if ((i + j) & 1) return u + v < 1 ? ya + (yb - ya) * u + (yc - ya) * v : yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
      return v > u ? ya + (yd - yc) * u + (yc - ya) * v : ya + (yb - ya) * u + (yd - yb) * v;
    },
    setTerrain(nt) {
      setTerrain(nt);
      if (lastRings) setRings(lastRings);
    },
    update,
    refreshNear() { nearRev = -1; },
    setDetail(k) {
      if (k === lodK) return;
      lodK = k;
      if (lastRings) setRings(lastRings);
    },
    setRings,
    dispose() {
      for (const ch of chunks) for (const g of ch.cache.values()) g.dispose();
      for (const m of rings) m.geometry.dispose();
      nearMesh?.geometry.dispose();
    },
  };
}
