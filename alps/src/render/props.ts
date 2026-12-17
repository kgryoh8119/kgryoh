// 地面の上の物：木・ハイマツ・岩・山小屋・テント場のテント・登山道（足もとの帯）・鎖場・落石・ルートの目印
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { S, V, heightAt, heightBase, insideHut, type Terrain, type HutBox } from '../sim/terrain.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

import { hash2, treeAt, TREE_SP } from '../sim/trees.ts';
import { buildTrailDetail, DETAIL_R, type DecoList, type TrailDetail } from './trail.ts';
import { boardTexture, hutGeometry } from './huts.ts';

function colored(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const n = ng.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'color'].includes(k)) ng.deleteAttribute(k);
  return ng;
}

function withGlow(g: THREE.BufferGeometry, v: number) {
  const n = g.attributes.position.count;
  g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1));
  return g;
}

// ---------------------------------------------------------------- 形

/** 下ほど暗く（木の内側の影）。y0〜y1 の高さで 0.55〜1.1 倍 */
function shadeByHeight(g: THREE.BufferGeometry, y0: number, y1: number, lo = 0.55, hi = 1.1) {
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = lo + (hi - lo) * clamp((p.getY(i) - y0) / (y1 - y0), 0, 1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** 丸い塊：法線を中心からの向きにして、なめらかに見せる */
function blob(r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const k = 0.86 + 0.28 * hash2(Math.round(vx * 97), Math.round(vy * 97), Math.round(vz * 97) + seed);
    p.setXYZ(i, vx * k * sx + x, vy * k * sy + y, vz * k * sz + z);
    const l = Math.hypot(vx, vy * 1.4, vz) || 1;
    n.setXYZ(i, vx / l, (vy * 1.4) / l, vz / l);
  }
  return colored(g, srgb(255, 255, 255));
}

/** 亜高山の針葉樹（オオシラビソ・コメツガ）：細い円錐の枝の段が重なる。下のほうは枝が枯れて幹が見える。幹は別（coniferTrunkGeo） */
function coniferGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const y0 = 0.22 + i * 0.105;
    const r = 0.3 * (1 - i / (tiers + 0.6)) * (0.9 + 0.2 * hash2(i, 7, 80));
    const h = 0.2 + 0.03 * (i === tiers - 1 ? 1 : 0);
    const g = new THREE.ConeGeometry(r, h, 8, 1, true);
    // 枝先をぎざぎざに（下の輪の点を出し入れし、少し垂らす）
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      if (p.getY(k) > -h / 2 + 1e-4) continue;
      const a = Math.atan2(p.getZ(k), p.getX(k));
      const j = 0.75 + 0.5 * hash2(Math.round(a * 10), i, 81);
      p.setXYZ(k, p.getX(k) * j, p.getY(k) - 0.02 * hash2(Math.round(a * 10), i, 82), p.getZ(k) * j);
    }
    g.translate(0, y0 + h / 2, 0);
    g.computeVertexNormals();
    parts.push(colored(g, srgb(255, 255, 255)));
  }
  return shadeByHeight(mergeGeometries(parts), 0.2, 1.0, 0.5, 1.1);
}

/** 針葉樹の幹（根もとから上まで。灰色がかった茶） */
function coniferTrunkGeo() {
  return colored(new THREE.CylinderGeometry(0.008, 0.03, 0.75, 5, 1, true).translate(0, 0.375, 0), srgb(255, 255, 255));
}

function broadGeo() {
  const trunk = colored(new THREE.CylinderGeometry(0.04, 0.07, 0.5, 4, 1, true).translate(0, 0.25, 0), srgb(96, 80, 66));
  const b1 = blob(0.38, 1, 0.85, 1, 0.03, 0.66, 0, 1);
  const b2 = blob(0.26, 1.1, 0.9, 1, -0.17, 0.52, -0.08, 2);
  return shadeByHeight(mergeGeometries([trunk, b1, b2]), 0.3, 0.95);
}

/** ダケカンバの幹：白い幹が 2〜3 本、くねって斜めに伸びる。黒い横すじ */
function birchTrunkGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + 0.4, lean = 0.12 + 0.1 * k;
    const P3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const pts = [P3(0, 0, 0), P3(Math.cos(a) * lean * 0.4, 0.25, Math.sin(a) * lean * 0.4), P3(Math.cos(a) * lean * 0.9 - 0.03, 0.5, Math.sin(a) * lean * 0.9 + 0.02), P3(Math.cos(a) * lean * 1.2, 0.72 - k * 0.06, Math.sin(a) * lean * 1.2)];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.022 - k * 0.004, 5, false);
    const ng = colored(g, srgb(236, 232, 222));
    const pp = ng.attributes.position, c = ng.attributes.color;
    for (let i = 0; i < pp.count; i++) {
      const band = Math.sin(pp.getY(i) * 60 + k) > 0.82 ? 0.35 : 1;
      c.setXYZ(i, c.getX(i) * band, c.getY(i) * band, c.getZ(i) * band);
    }
    parts.push(ng);
  }
  return mergeGeometries(parts);
}

/** ダケカンバの葉：まばらな小さな塊 */
function birchCrownGeo() {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.7, r = 0.1 + 0.12 * hash2(k, 1, 85);
    parts.push(blob(0.13 + 0.06 * hash2(k, 2, 85), 1.1, 0.75, 1.1, Math.cos(a) * r, 0.62 + 0.22 * hash2(k, 3, 85), Math.sin(a) * r, 10 + k));
  }
  return shadeByHeight(mergeGeometries(parts), 0.45, 0.95, 0.6, 1.1);
}

/** ハイマツ：低く横に広がる丸いかたまりが 3 つ */
function shrubGeo() {
  const a = blob(0.42, 1.25, 0.62, 1.05, 0, 0.12, 0, 4);
  const b = blob(0.3, 1.1, 0.6, 1.2, 0.42, 0.06, 0.18, 5);
  const c = blob(0.28, 1.2, 0.55, 1, -0.36, 0.05, -0.2, 6);
  return shadeByHeight(mergeGeometries([a, b, c]), -0.1, 0.38, 0.6, 1.15);
}

function rockGeo() {
  const g = new THREE.DodecahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.8 + 0.4 * hash2(Math.round(p.getX(i) * 100), Math.round(p.getZ(i) * 100), Math.round(p.getY(i) * 100));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.75, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return colored(g, srgb(255, 255, 255));
}

/** ドーム型のテント（フライシート）と、入口の前室 */
function tentGeo() {
  const g = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.9, 0.75);
  const v = new THREE.ConeGeometry(0.55, 0.75, 6, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1.1, 1).translate(0, 0.28, 0.72);
  // 張り綱をとめる裾（少し暗い）
  const a = colored(g, srgb(255, 255, 255)), b = colored(v, srgb(225, 225, 225));
  const p = a.attributes.position, c = a.attributes.color;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.12) c.setXYZ(i, 0.7, 0.7, 0.7);
  return mergeGeometries([a, b]);
}

/** ササ：枝先に広い葉が 3 枚ずつ、斜め上や横を向く（高さ 1） */
function sasaGeo() {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < 11; k++) {
    const a0 = k * 2.39996;
    const r0 = 0.3 * Math.sqrt(hash2(k, 1, 90));
    const bx = Math.cos(a0) * r0, bz = Math.sin(a0) * r0;
    const top = 0.45 + 0.55 * hash2(k, 2, 90);
    for (let l = 0; l < 3; l++) {
      const a = a0 + (l - 1) * 1.3 + hash2(k, l, 91);
      const dx = Math.cos(a), dz = Math.sin(a);
      const len = 0.24 + 0.1 * hash2(k, l, 92), wid = 0.055;
      const droop = -0.08 - 0.12 * hash2(k, l, 93);
      const y0 = top - l * 0.07;
      const sx = bx + dx * 0.02, sz = bz + dz * 0.02;
      const tx = sx + dx * len, tz = sz + dz * len, ty = y0 + droop;
      const mx = sx + dx * len * 0.45, mz = sz + dz * len * 0.45, my = y0 + 0.02;
      const px = -dz * wid, pz = dx * wid;
      // ひし形の葉（2 枚の三角形）
      const v = [sx, y0, sz, mx + px, my, mz + pz, tx, ty, tz, sx, y0, sz, tx, ty, tz, mx - px, my, mz - pz];
      pos.push(...v);
      for (let i = 0; i < 6; i++) { const k2 = i === 2 || i === 4 ? 1.15 : i === 0 || i === 3 ? 0.7 : 0.95; col.push(k2, k2, k2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // 葉は上から光が当たるように
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { const y = Math.abs(n.getY(i)); n.setXYZ(i, n.getX(i) * 0.4, Math.max(0.6, y), n.getZ(i) * 0.4); }
  return g;
}

/** 草の株：細い葉が 9 本（高さ 1） */
function grassGeo() {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996, lean = 0.15 + 0.3 * hash2(k, 3, 94);
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = 0.65 + 0.35 * hash2(k, 4, 94), w = 0.035;
    pos.push(-dz * w, 0, dx * w, dz * w, 0, -dx * w, dx * lean, h, dz * lean);
    col.push(0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 1.15, 1.15, 1.15);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nn: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) nn.push(0, 1, 0);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  return g;
}

// ---------------------------------------------------------------- 散らす物（木など）

interface Scatter {
  near: THREE.InstancedMesh;
  far: THREE.InstancedMesh;
  cap: number;
}

function makeScatter(geo: THREE.BufferGeometry, cap: number, key: string, shadow = false, fade = false): Scatter {
  const mk = (layer: number) => {
    const mat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: `sc-${key}-${layer}`, fade: fade && layer === LAYER_NEAR });
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0;
    m.frustumCulled = false;
    m.layers.set(layer);
    m.castShadow = shadow && layer === LAYER_NEAR;
    return m;
  };
  return { near: mk(LAYER_NEAR), far: mk(LAYER_FAR), cap };
}

export interface Props {
  group: THREE.Group;
  setTerrain(t: Terrain): void;
  /** 足もとの四角が変わったとき・大きく動いたとき */
  rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf?: (x: number, z: number) => number): void;
  update(s: GameState, dt: number, inNear: (x: number, z: number, m?: number) => boolean): void;
  /** 小屋の窓の明かり（夜） */
  setNight(k: number): void;
  /** 木などの量（0.5〜1）。スマホでは少なめ */
  setDensity(k: number): void;
  /** 登山道の上なら、描いている道の面の高さ（段を含む）。道の外なら null */
  groundY(x: number, z: number): number | null;
  /** 足もとの設備（ハシゴ・階段・木道・橋・鎖場） */
  featAt(x: number, z: number): string | null;
  lastCenter: THREE.Vector2;
}

export function createProps(): Props {
  const group = new THREE.Group();
  const conifer = makeScatter(coniferGeo(), 9000, 'conifer', false, true);
  const coniferTrunk = makeScatter(coniferTrunkGeo(), 9000, 'ctrunk', false, true);
  const broad = makeScatter(broadGeo(), 6000, 'broad', false, true);
  const birch = makeScatter(birchTrunkGeo(), 4000, 'birch', false, true);
  const birchCrown = makeScatter(birchCrownGeo(), 4000, 'birchc', false, true);
  for (const sc of [coniferTrunk, birch, birchCrown]) group.add(sc.near, sc.far);
  const shrub = makeScatter(shrubGeo(), 9000, 'shrub');
  const rocks = makeScatter(rockGeo(), 5000, 'rock');
  const tents = makeScatter(tentGeo(), 600, 'tent');
  for (const sc of [conifer, broad, shrub, rocks, tents]) group.add(sc.near, sc.far);
  const shelterMesh = makeScatter(rockGeo(), 800, 'shelter', true);
  group.add(shelterMesh.near);
  // 足もとの登山道（段・丸太・石・根・道ばたの草）
  const detailMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { key: 'trail-d' });
  const detailMesh = new THREE.Mesh(new THREE.BufferGeometry(), detailMat);
  detailMesh.layers.set(LAYER_NEAR);
  detailMesh.receiveShadow = true;
  detailMesh.frustumCulled = false;
  group.add(detailMesh);
  let detail: TrailDetail | null = null;
  const logGeo = colored(new THREE.CylinderGeometry(1, 1, 1, 8, 1).rotateZ(Math.PI / 2), srgb(255, 255, 255));
  const decoLog = makeScatter(logGeo, 3000, 'log', true);
  const decoStake = makeScatter(colored(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0), srgb(255, 255, 255)), 6000, 'stake');
  const decoStone = makeScatter(rockGeo(), 7000, 'stone', true);
  const decoRoot = makeScatter(logGeo, 2000, 'root');
  const decoSasa = makeScatter(sasaGeo(), 9000, 'sasa', false, true);
  const decoGrass = makeScatter(grassGeo(), 9000, 'grass', false, true);
  const decoFlower = makeScatter(colored(new THREE.OctahedronGeometry(1, 0), srgb(255, 255, 255)), 6000, 'flower');
  const decos = [decoLog, decoStake, decoStone, decoRoot, decoSasa, decoGrass, decoFlower];
  for (const d of decos) group.add(d.near);
  for (const d of [decoSasa, decoGrass]) (d.near.material as THREE.Material).side = THREE.DoubleSide;

  const glow = { value: 0 };
  const hutMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'hut', glow });
  let hutMeshes: { mesh: THREE.Mesh; hb: HutBox }[] = [];

  // 登山道の帯・鎖・ルートの目印
  const trailMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { key: 'trail' });
  const trailMesh = new THREE.Mesh(new THREE.BufferGeometry(), trailMat);
  trailMesh.layers.set(LAYER_NEAR);
  trailMesh.receiveShadow = true;
  trailMesh.frustumCulled = false;
  group.add(trailMesh);
  // ハシゴ・鎖・階段・木道・柵・橋・ベンチ・ヘリポート（trail.ts が作る）
  const structMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), { key: 'struct' });
  const structMesh = new THREE.Mesh(new THREE.BufferGeometry(), structMat);
  structMesh.layers.set(LAYER_NEAR);
  structMesh.castShadow = true;
  structMesh.receiveShadow = true;
  structMesh.frustumCulled = false;
  group.add(structMesh);
  // 川の水面
  const waterMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { key: 'water' });
  const waterMesh = new THREE.Mesh(new THREE.BufferGeometry(), waterMat);
  waterMesh.layers.set(LAYER_NEAR);
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 1;
  group.add(waterMesh);
  const markGeo = new THREE.CircleGeometry(0.22, 10).rotateX(-Math.PI / 2);
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.85, depthWrite: false });
  const marks = new THREE.InstancedMesh(markGeo, markMat, 80);
  marks.layers.set(LAYER_NEAR);
  marks.frustumCulled = false;
  marks.count = 0;
  group.add(marks);
  const detourMat = new THREE.MeshBasicMaterial({ color: 0x48d0ff, transparent: true, opacity: 0.9, depthWrite: false });
  const detourMarks = new THREE.InstancedMesh(markGeo, detourMat, 120);
  detourMarks.layers.set(LAYER_NEAR);
  detourMarks.frustumCulled = false;
  detourMarks.count = 0;
  group.add(detourMarks);

  // 落石
  const rockMat = patchMaterial(new THREE.MeshLambertMaterial({ color: 0x8a837c, flatShading: true }), { key: 'fallrock' });
  const fallGeo = new THREE.DodecahedronGeometry(1, 0);
  const fall = new THREE.InstancedMesh(fallGeo, rockMat, 200);
  fall.layers.set(LAYER_NEAR);
  fall.castShadow = true;
  fall.frustumCulled = false;
  fall.count = 0;
  group.add(fall);
  // 崩落の通行止め（ロープの杭）
  const poleMat = patchMaterial(new THREE.MeshLambertMaterial({ color: 0xff6a1a }), { key: 'pole' });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 5).translate(0, 0.55, 0), poleMat, 120);
  poles.layers.set(LAYER_NEAR);
  poles.frustumCulled = false;
  poles.count = 0;
  group.add(poles);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc3 = new THREE.Vector3(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const lastCenter = new THREE.Vector2(-1e9, -1e9);
  let terrain: Terrain | null = null;
  let density = 1;

  function put(scat: Scatter, near: boolean, x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number, c: THREE.Color) {
    const m = near ? scat.near : scat.far;
    if (m.count >= scat.cap) return;
    q.setFromAxisAngle(up, rotY);
    m4.compose(v3.set(x, y, z), q, sc3.set(sx, sy, sz));
    m.setMatrixAt(m.count, m4);
    m.setColorAt(m.count, c);
    m.count++;
  }

  // ---- 山小屋（形は huts.ts）
  function buildHuts(t: Terrain) {
    for (const h of hutMeshes) {
      group.remove(h.mesh);
      h.mesh.geometry.dispose();
      for (const c of h.mesh.children) { const m = c as THREE.Mesh; m.geometry.dispose(); const mm = m.material as THREE.MeshLambertMaterial; mm.map?.dispose(); mm.dispose(); }
    }
    hutMeshes = t.huts.map((hb) => {
      const b = hutGeometry(hb, t);
      const mesh = new THREE.Mesh(b.geo, hutMat);
      mesh.position.set(hb.x, 0, hb.z);
      mesh.rotation.y = hb.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(LAYER_FAR);
      // 名前の看板
      if (hb.name && b.board) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.board.w, b.board.h), patchMaterial(new THREE.MeshLambertMaterial({ map: boardTexture(hb.name) }), { key: 'hut-board' }));
        plane.position.set(b.board.x, b.board.y, b.board.z);
        plane.rotation.y = b.board.ry;
        plane.layers.set(LAYER_FAR);
        mesh.add(plane);
      }
      // 透ける所（入口の風よけの波板）
      if (b.clear) {
        const cm = new THREE.Mesh(b.clear, patchMaterial(new THREE.MeshLambertMaterial({ color: 0xe4ecf0, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }), { key: 'hut-clear' }));
        cm.layers.set(LAYER_FAR);
        mesh.add(cm);
      }
      group.add(mesh);
      return { mesh, hb };
    });
  }

  function fillDeco(sc: Scatter, L: DecoList) {
    const m = sc.near;
    m.count = 0;
    for (let o = 0; o + 9 < L.length + 1 && m.count < sc.cap; o += 10) {
      q.setFromAxisAngle(up, L[o + 3]);
      m4.compose(v3.set(L[o], L[o + 1], L[o + 2]), q, sc3.set(L[o + 4], L[o + 5], L[o + 6]));
      m.setMatrixAt(m.count, m4);
      m.setColorAt(m.count, col.setRGB(L[o + 7], L[o + 8], L[o + 9]));
      m.count++;
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  function rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf?: (x: number, z: number) => number) {
    lastCenter.set(px, pz);
    // 足もとの登山道
    detail = buildTrailDetail(t, px, pz, density, inNear, surf ?? ((x, z) => heightAt(t, x, z)));
    detailMesh.geometry.dispose();
    detailMesh.geometry = detail.geo;
    structMesh.geometry.dispose();
    structMesh.geometry = detail.structGeo;
    waterMesh.geometry.dispose();
    waterMesh.geometry = detail.waterGeo;
    fillDeco(decoLog, detail.logs);
    fillDeco(decoStake, detail.stakes);
    fillDeco(decoStone, detail.stones);
    fillDeco(decoRoot, detail.roots);
    fillDeco(decoSasa, detail.sasa);
    fillDeco(decoGrass, detail.grass);
    fillDeco(decoFlower, detail.flowers);
    for (const sc of [conifer, coniferTrunk, broad, birch, birchCrown, shrub, rocks, tents, shelterMesh]) { sc.near.count = 0; sc.far.count = 0; }
    const { nx, cell } = t;
    const season = t.season.id;
    const winter = season === 'winter';
    const cellAt = (x: number, z: number) => clamp(Math.round(z / cell), 0, t.nz - 1) * nx + clamp(Math.round(x / cell), 0, nx - 1);
    // 木（650 m 以内、7 m 間隔。画質が低いと狭く）
    const R = Math.round(650 * (0.45 + 0.55 * density)), SP = TREE_SP;
    const gx0 = Math.floor((px - R) / SP), gx1 = Math.ceil((px + R) / SP), gz0 = Math.floor((pz - R) / SP), gz1 = Math.ceil((pz + R) / SP);
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      // 先に距離で間引く（木の判定は少し重い）
      const r1 = hash2(gx, gz, 1);
      const cx = (gx + 0.5) * SP, cz = (gz + 0.5) * SP;
      const d = Math.hypot(cx - px, cz - pz);
      if (d > R + SP) continue;
      if (d > 380 * (0.5 + 0.5 * density) && r1 > 0.42) continue;
      const tr = treeAt(t, gx, gz);
      if (!tr) continue;
      const { x, z } = tr;
      const i = cellAt(x, z);
      const near = inNear(x, z, 4);
      const y = near ? heightAt(t, x, z) - 0.2 : tr.y - 0.3;
      const hgt = tr.h;
      const rot = r1 * 40;
      const snowy = t.snow[i] > 0.3 && winter;
      if (tr.broad && tr.y > 1750) {
        // ダケカンバ（亜高山の白い幹の木）。秋は黄葉、冬は葉がない
        col.copy(srgb(226, 222, 212)).multiplyScalar(0.9 + 0.15 * hash2(gx, gz, 7));
        if (snowy) col.lerp(srgb(240, 242, 246), 0.3);
        put(birch, near, x, y, z, rot, hgt * 0.8, hgt, hgt * 0.8, col);
        if (!winter) {
          if (season === 'autumn') col.copy(hash2(gx, gz, 5) < 0.7 ? srgb(222, 176, 52) : srgb(196, 120, 44));
          else if (season === 'spring') col.copy(y < 2000 ? srgb(150, 186, 90) : srgb(138, 124, 104));
          else col.copy(srgb(104, 140, 62)).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 6));
          put(birchCrown, near, x, y, z, rot, hgt * 0.8, hgt, hgt * 0.8, col);
        }
      } else if (tr.broad) {
        if (season === 'autumn') {
          const pick = hash2(gx, gz, 5);
          col.copy(pick < 0.3 ? srgb(196, 70, 36) : pick < 0.65 ? srgb(222, 150, 40) : pick < 0.85 ? srgb(206, 188, 70) : srgb(110, 130, 60));
          if (y < 1300) col.lerp(srgb(100, 128, 60), 0.6);
        } else if (winter) col.copy(srgb(120, 108, 98));
        else if (season === 'spring') col.copy(y < 1600 ? srgb(150, 186, 90) : srgb(128, 112, 96));
        else col.copy(srgb(88, 128, 56)).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 6));
        put(broad, near, x, y, z, rot, hgt * 0.75, hgt * (winter ? 0.8 : 1), hgt * 0.75, col);
      } else {
        // 高いところほど黒っぽい青緑（オオシラビソ）
        col.copy(y > 1900 ? srgb(44, 78, 58) : srgb(56, 90, 54)).multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 6));
        if (snowy) col.lerp(srgb(220, 226, 236), 0.55);
        put(conifer, near, x, y, z, rot, hgt * 0.55, hgt, hgt * 0.55, col);
        col.copy(srgb(104, 92, 80)).multiplyScalar(0.8 + 0.3 * hash2(gx, gz, 8));
        put(coniferTrunk, near, x, y, z, rot, hgt * 0.55, hgt, hgt * 0.55, col);
      }
    }
    // ハイマツ・岩（320 m 以内、4 m 間隔）
    const R2 = Math.round(320 * (0.5 + 0.5 * density)), SP2 = 4;
    for (let gz = Math.floor((pz - R2) / SP2); gz <= Math.ceil((pz + R2) / SP2); gz++) for (let gx = Math.floor((px - R2) / SP2); gx <= Math.ceil((px + R2) / SP2); gx++) {
      const r1 = hash2(gx, gz, 11);
      const x = (gx + hash2(gx, gz, 12)) * SP2, z = (gz + hash2(gx, gz, 13)) * SP2;
      if (Math.hypot(x - px, z - pz) > R2 || x < 0 || z < 0 || x > t.width || z > t.depth) continue;
      const i = cellAt(x, z);
      const g = t.ground[i];
      if (t.trailDist[i] < 2.5) continue;
      const near = inNear(x, z, 3);
      if (g === S.HAIMATSU && r1 < 0.72) {
        if (t.snow[i] > 0.6) continue; // 冬は雪の下
        col.copy(srgb(58, 94, 46)).multiplyScalar(0.8 + 0.4 * hash2(gx, gz, 14));
        const y = (near ? heightAt(t, x, z) : heightBase(t, x, z)) - 0.1;
        const sz = 1.3 + 1.9 * hash2(gx, gz, 15);
        put(shrub, near, x, y, z, r1 * 30, sz, sz * (0.45 + 0.4 * hash2(gx, gz, 16)), sz * (0.8 + 0.4 * hash2(gx, gz, 19)), col);
      } else if ((g === S.SCREE || g === S.ROCK) && r1 < 0.3) {
        const y = (near ? heightAt(t, x, z) : heightBase(t, x, z)) - 0.1;
        const sz = 0.4 + 1.4 * hash2(gx, gz, 17) ** 2;
        col.copy(g === S.ROCK ? srgb(128, 120, 112) : srgb(156, 148, 136)).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 18));
        if (t.snow[i] > 0.3) col.lerp(srgb(230, 234, 242), 0.6);
        put(rocks, near, x, y, z, r1 * 50, sz, sz, sz, col);
      }
    }
    // 落石から身を守れる大岩
    for (const sh of t.shelters) {
      if (!inNear(sh.x, sh.z, sh.r)) continue;
      col.copy(srgb(116, 110, 104));
      if (t.snow[cellAt(sh.x, sh.z)] > 0.3) col.lerp(srgb(230, 234, 242), 0.4);
      put(shelterMesh, true, sh.x, heightAt(t, sh.x, sh.z) - sh.r * 0.25, sh.z, sh.x, sh.r * 2.1, sh.r * 2.0, sh.r * 2.1, col);
    }
    // テント場のテント（季節の混み具合で数が変わる）
    const TENT_COL = [srgb(236, 190, 40), srgb(226, 96, 40), srgb(60, 150, 90), srgb(60, 110, 200), srgb(200, 50, 60), srgb(230, 230, 220)];
    for (const p of t.places) {
      if (p.kind !== 'tentsite' || Math.hypot(p.x - px, p.z - pz) > 900) continue;
      const n = Math.round((/槍|涸沢|穂高|燕/.test(p.name) ? 40 : 18) * 0.6 * t.season.crowd);
      let k = 0;
      for (let a = 0; a < n * 4 && k < n; a++) {
        const ang = hash2(a, p.id.length, 21) * Math.PI * 2, rr = 6 + 28 * Math.sqrt(hash2(a, 3, 22));
        const x = p.x + Math.cos(ang) * rr, z = p.z + Math.sin(ang) * rr;
        if (t.trailDist[cellAt(x, z)] < 2) continue;
        const sl = Math.abs(heightBase(t, x + 1, z) - heightBase(t, x - 1, z)) + Math.abs(heightBase(t, x, z + 1) - heightBase(t, x, z - 1));
        if (sl > 0.9) continue;
        if (t.huts.some((hb) => insideHut(hb, x, z, hb.annex ? 2.5 : 11))) continue;
        const near = inNear(x, z, 2);
        const ty = (near ? heightAt(t, x, z) : heightBase(t, x, z)) - 0.05;
        put(tents, near, x, ty, z, ang, 1, 1, 1, TENT_COL[k % TENT_COL.length]);
        // 稜線のテント場：風上に石を積んだ風よけ
        if (p.y > 2300 && hash2(a, 5, 23) < 0.6) {
          for (let r = 0; r < 7; r++) {
            const aa = ang + Math.PI + (r - 3) * 0.32;
            const sx = x + Math.cos(aa) * 1.55, sz = z + Math.sin(aa) * 1.55;
            const sy = (near ? heightAt(t, sx, sz) : heightBase(t, sx, sz));
            const sz2 = 0.35 + 0.2 * hash2(a, r, 24);
            col.copy(srgb(132, 126, 118)).multiplyScalar(0.85 + 0.3 * hash2(a, r, 25));
            put(rocks, near, sx, sy + sz2 * 0.2, sz, r * 1.3, sz2 * 1.3, sz2, sz2, col);
            if (r % 2 === 0) put(rocks, near, sx, sy + sz2 * 0.75, sz, r * 2.1, sz2 * 1.1, sz2 * 0.8, sz2 * 0.9, col);
          }
        }
        k++;
      }
    }
    for (const sc of [conifer, coniferTrunk, broad, birch, birchCrown, shrub, rocks, tents, shelterMesh]) {
      sc.near.instanceMatrix.needsUpdate = true; sc.far.instanceMatrix.needsUpdate = true;
      if (sc.near.instanceColor) sc.near.instanceColor.needsUpdate = true;
      if (sc.far.instanceColor) sc.far.instanceColor.needsUpdate = true;
    }
    buildTrailRibbon(t, px, pz, inNear);
  }

  // ---- 登山道の帯
  function buildTrailRibbon(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean) {
    const pos: number[] = [], nor: number[] = [], cols: number[] = [], idx: number[] = [];
    const cPath = srgb(150, 128, 98), cRoad = srgb(140, 136, 128), cRock = srgb(130, 118, 104), cSnow = srgb(220, 222, 228);
    const addStrip = (pts: { x: number; z: number; chain?: boolean }[], width: number, c0: THREE.Color, lift: number) => {
      if (pts.length < 2) return;
      const base = pos.length / 3;
      // 橋の上は帯を張らない（橋の床がある）
      const onBridge = pts.map((p) => !!detail && detail.featAt(p.x, p.z) === 'bridge');
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b.x - a.x, dz = b.z - a.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        const p = pts[i];
        const w = width * (0.85 + 0.3 * hash2(Math.round(p.x), Math.round(p.z), 31));
        const ci = clamp(Math.round(p.z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(p.x / t.cell), 0, t.nx - 1);
        const c = t.snow[ci] > 0.25 ? cSnow : p.chain ? cRock : c0;
        for (const side of [-1, 1]) {
          const x = p.x - dz * w * side, z = p.z + dx * w * side;
          pos.push(x, heightAt(t, x, z) + lift, z);
          nor.push(0, 1, 0);
          cols.push(c.r, c.g, c.b);
        }
        if (i > 0 && !(onBridge[i] && onBridge[i - 1])) {
          const k = base + i * 2;
          idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
      }
    };
    for (const tr of t.trails) {
      let seg: { x: number; z: number; chain?: boolean }[] = [];
      const width = tr.kind === 'path' ? 0.55 : 1.5;
      const c0 = tr.kind === 'path' ? cPath : cRoad;
      const flush = () => { addStrip(seg, width, c0, 0.05); seg = []; };
      // 近くの登山道は trail.ts で細かく作る（同じ条件の区間はここでは描かない）
      const det = (i: number) => {
        if (tr.kind !== 'path' || i < 0 || i + 1 >= tr.pts.length) return false;
        const a = tr.pts[i], b = tr.pts[i + 1];
        return Math.min(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz)) < DETAIL_R && inNear(a.x, a.z, 3) && inNear(b.x, b.z, 3);
      };
      for (let i = 0; i < tr.pts.length; i++) {
        const p = tr.pts[i];
        if (!inNear(p.x, p.z, 3)) { flush(); continue; }
        const dPrev = det(i - 1), dNext = det(i);
        const nxp = tr.pts[i + 1];
        if (dPrev && dNext) { flush(); continue; }
        // 2.5 m ごとに細かく
        seg.push({ x: p.x, z: p.z, chain: p.chain });
        if (dNext) { flush(); continue; }
        if (nxp && inNear(nxp.x, nxp.z, 3)) {
          const d = Math.hypot(nxp.x - p.x, nxp.z - p.z);
          const n = Math.floor(d / 2.5);
          for (let k = 1; k < n; k++) seg.push({ x: p.x + ((nxp.x - p.x) * k) / n, z: p.z + ((nxp.z - p.z) * k) / n, chain: p.chain });
        }
      }
      flush();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    trailMesh.geometry.dispose();
    trailMesh.geometry = g;
  }

  function update(s: GameState, _dt: number, inNear: (x: number, z: number, m?: number) => boolean) {
    const t = s.terrain;
    // 小屋：近景の四角の中なら近景で描く
    for (const h of hutMeshes) {
      const near = inNear(h.hb.x, h.hb.z, Math.max(h.hb.hw, h.hb.hd) + 2);
      h.mesh.layers.set(near ? LAYER_NEAR : LAYER_FAR);
      for (const c of h.mesh.children) c.layers.set(near ? LAYER_NEAR : LAYER_FAR);
    }
    // 落石
    let n = 0;
    for (const r of s.rocks) {
      if (n >= 200) break;
      q.setFromEuler(new THREE.Euler(r.rx, r.id, r.rz));
      m4.compose(v3.set(r.x, r.y, r.z), q, sc3.set(r.r, r.r * 0.85, r.r));
      fall.setMatrixAt(n++, m4);
    }
    fall.count = n;
    fall.instanceMatrix.needsUpdate = true;
    // 崩落の通行止め
    n = 0;
    for (const c of s.collapses) {
      for (let k = 0; k < 8 && n < 120; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x = c.x + Math.cos(a) * (c.r + 1.5), z = c.z + Math.sin(a) * (c.r + 1.5);
        m4.makeTranslation(x, heightAt(t, x, z), z);
        poles.setMatrixAt(n++, m4);
      }
    }
    poles.count = n;
    poles.instanceMatrix.needsUpdate = true;
    // ルートの目印（これから 150 m 先まで、10 m ごと）
    n = 0;
    const r = s.route;
    if (r && s.auto !== undefined) {
      let acc = 0;
      for (let i = Math.max(1, s.routeIdx); i < r.pts.length && n < 80; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        acc += Math.hypot(b.x - a.x, b.z - a.z);
        if (acc < 8) continue;
        acc = 0;
        if (!inNear(b.x, b.z, 2)) break;
        if (Math.hypot(b.x - s.player.x, b.z - s.player.z) > 160) break;
        m4.makeTranslation(b.x, heightAt(t, b.x, b.z) + 0.12, b.z);
        marks.setMatrixAt(n++, m4);
      }
    }
    marks.count = n;
    marks.instanceMatrix.needsUpdate = true;
    n = 0;
    if (s.detour) {
      for (let i = 0; i < s.detour.length && n < 120; i += 2) {
        const p = s.detour[i];
        m4.makeTranslation(p.x, heightAt(t, p.x, p.z) + 0.15, p.z);
        detourMarks.setMatrixAt(n++, m4);
      }
    }
    detourMarks.count = n;
    detourMarks.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    lastCenter,
    setTerrain(t) { terrain = t; buildHuts(t); lastCenter.set(-1e9, -1e9); },
    rebuild,
    update,
    setNight(k) { glow.value = k; },
    setDensity(k) { if (k !== density) { density = k; lastCenter.set(-1e9, -1e9); } },
    groundY: (x, z) => detail?.groundY(x, z) ?? null,
    featAt: (x, z) => detail?.featAt(x, z) ?? null,
  };
}
