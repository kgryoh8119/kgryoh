// 地面の上の物：木・ハイマツ・岩・山小屋・テント場のテント・登山道（足もとの帯）・鎖場・落石・ルートの目印
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { S, V, heightAt, heightBase, type Terrain, type HutBox } from '../sim/terrain.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const hash2 = (x: number, z: number, k = 0) => {
  let h = Math.imul(x * 73856093 ^ z * 19349663 ^ k * 83492791, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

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

function coniferGeo() {
  // 底のふたは見えないので付けない（三角形を減らす）
  const trunk = colored(new THREE.CylinderGeometry(0.035, 0.07, 0.3, 4, 1, true).translate(0, 0.15, 0), srgb(84, 62, 44));
  const c1 = colored(new THREE.ConeGeometry(0.36, 0.5, 7, 1, true).translate(0, 0.42, 0), srgb(255, 255, 255));
  const c2 = colored(new THREE.ConeGeometry(0.28, 0.42, 7, 1, true).translate(0, 0.66, 0), srgb(255, 255, 255));
  const c3 = colored(new THREE.ConeGeometry(0.17, 0.34, 6, 1, true).translate(0, 0.86, 0), srgb(255, 255, 255));
  return shadeByHeight(mergeGeometries([trunk, c1, c2, c3]), 0.15, 1.0);
}

function broadGeo() {
  const trunk = colored(new THREE.CylinderGeometry(0.04, 0.07, 0.5, 4, 1, true).translate(0, 0.25, 0), srgb(96, 80, 66));
  const b1 = blob(0.38, 1, 0.85, 1, 0.03, 0.66, 0, 1);
  const b2 = blob(0.26, 1.1, 0.9, 1, -0.17, 0.52, -0.08, 2);
  return shadeByHeight(mergeGeometries([trunk, b1, b2]), 0.3, 0.95);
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

function tentGeo() {
  const g = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.1, 0.95, 0.8);
  return colored(g, srgb(255, 255, 255));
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
  rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean): void;
  update(s: GameState, dt: number, inNear: (x: number, z: number, m?: number) => boolean): void;
  /** 小屋の窓の明かり（夜） */
  setNight(k: number): void;
  /** 木などの量（0.5〜1）。スマホでは少なめ */
  setDensity(k: number): void;
  lastCenter: THREE.Vector2;
}

export function createProps(): Props {
  const group = new THREE.Group();
  const conifer = makeScatter(coniferGeo(), 9000, 'conifer', false, true);
  const broad = makeScatter(broadGeo(), 6000, 'broad', false, true);
  const shrub = makeScatter(shrubGeo(), 9000, 'shrub');
  const rocks = makeScatter(rockGeo(), 5000, 'rock');
  const tents = makeScatter(tentGeo(), 600, 'tent');
  for (const sc of [conifer, broad, shrub, rocks, tents]) group.add(sc.near, sc.far);
  const shelterMesh = makeScatter(rockGeo(), 800, 'shelter', true);
  group.add(shelterMesh.near);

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
  const chainMat = new THREE.LineBasicMaterial({ color: 0x2a2a2a });
  const chainMesh = new THREE.LineSegments(new THREE.BufferGeometry(), chainMat);
  chainMesh.layers.set(LAYER_NEAR);
  chainMesh.frustumCulled = false;
  group.add(chainMesh);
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

  // ---- 山小屋
  function hutGeo(hb: HutBox): THREE.BufferGeometry {
    const W = hb.hw * 2, L = hb.hd * 2, H = hb.height;
    const base = hb.y - 1.5;
    const wallH = H - 2 + 1.5 + (hb.yTop - hb.y) * 0.4;
    const winter = terrain?.season.id === 'winter';
    const ROOF = winter ? srgb(232, 236, 244) : [srgb(150, 52, 40), srgb(52, 96, 70), srgb(54, 84, 128), srgb(70, 70, 76)][hb.roof % 4];
    const parts: THREE.BufferGeometry[] = [];
    // 石垣の土台
    parts.push(withGlow(colored(new THREE.BoxGeometry(W + 0.6, 1.8, L + 0.6).translate(0, base + 0.9, 0), srgb(120, 116, 110)), 0));
    // 壁（木の板）
    parts.push(withGlow(colored(new THREE.BoxGeometry(W, wallH, L).translate(0, base + 1.8 + wallH / 2, 0), srgb(150, 118, 86)), 0));
    // 窓（夜に光る）
    const floors = H >= 7 ? 2 : 1;
    for (let f = 0; f < floors; f++) {
      const wy = base + 1.8 + 1.4 + f * 2.6;
      for (let k = -L / 2 + 2; k <= L / 2 - 2; k += 3.2) {
        for (const side of [-1, 1]) {
          parts.push(withGlow(colored(new THREE.BoxGeometry(0.08, 0.9, 1.3).translate(side * (W / 2 + 0.02), wy, k), srgb(255, 214, 140)), 1));
        }
      }
    }
    // 切妻の屋根
    const top = base + 1.8 + wallH, ridge = Math.min(3.5, W * 0.32), ov = 0.6;
    const hw = W / 2 + ov, hl = L / 2 + ov;
    const rp = new Float32Array([
      // 両側の屋根面（2 枚 × 2 三角形）
      -hw, top, -hl, 0, top + ridge, -hl, 0, top + ridge, hl,
      -hw, top, -hl, 0, top + ridge, hl, -hw, top, hl,
      hw, top, -hl, hw, top, hl, 0, top + ridge, hl,
      hw, top, -hl, 0, top + ridge, hl, 0, top + ridge, -hl,
      // 妻側の三角
      -W / 2, top, -L / 2, W / 2, top, -L / 2, 0, top + ridge, -L / 2,
      -W / 2, top, L / 2, 0, top + ridge, L / 2, W / 2, top, L / 2,
    ]);
    const roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    roof.computeVertexNormals();
    const rc = new Float32Array(rp.length);
    for (let i = 0; i < rp.length / 3; i++) {
      const c = i < 12 ? ROOF : srgb(150, 118, 86);
      rc[i * 3] = c.r; rc[i * 3 + 1] = c.g; rc[i * 3 + 2] = c.b;
    }
    roof.setAttribute('color', new THREE.BufferAttribute(rc, 3));
    parts.push(withGlow(roof, 0));
    const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
    return g;
  }

  function buildHuts(t: Terrain) {
    for (const h of hutMeshes) { group.remove(h.mesh); h.mesh.geometry.dispose(); }
    hutMeshes = t.huts.map((hb) => {
      const mesh = new THREE.Mesh(hutGeo(hb), hutMat);
      mesh.position.set(hb.x, 0, hb.z);
      mesh.rotation.y = hb.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.set(LAYER_FAR);
      group.add(mesh);
      return { mesh, hb };
    });
  }

  function rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean) {
    lastCenter.set(px, pz);
    for (const sc of [conifer, broad, shrub, rocks, tents, shelterMesh]) { sc.near.count = 0; sc.far.count = 0; }
    const { nx, cell } = t;
    const season = t.season.id;
    const winter = season === 'winter';
    const cellAt = (x: number, z: number) => clamp(Math.round(z / cell), 0, t.nz - 1) * nx + clamp(Math.round(x / cell), 0, nx - 1);
    // 木（650 m 以内、7 m 間隔。画質が低いと狭く）
    const R = Math.round(650 * (0.45 + 0.55 * density)), SP = 7;
    const gx0 = Math.floor((px - R) / SP), gx1 = Math.ceil((px + R) / SP), gz0 = Math.floor((pz - R) / SP), gz1 = Math.ceil((pz + R) / SP);
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      const r1 = hash2(gx, gz, 1);
      const x = (gx + hash2(gx, gz, 2)) * SP, z = (gz + hash2(gx, gz, 3)) * SP;
      const d = Math.hypot(x - px, z - pz);
      if (d > R || x < 0 || z < 0 || x > t.width || z > t.depth) continue;
      const i = cellAt(x, z);
      const g = t.ground[i], v = t.veg[i];
      if (g !== S.FOREST || t.trailDist[i] < 4) continue;
      if (r1 > 0.82) continue;
      // 遠くは間引く
      if (d > 380 * (0.5 + 0.5 * density) && r1 > 0.42) continue;
      const near = inNear(x, z, 4);
      const y = near ? heightAt(t, x, z) - 0.2 : heightBase(t, x, z) - 0.3;
      const tall = 15 - 11 * smoothstep(1700, 2450, y);
      const hgt = tall * (0.65 + 0.6 * hash2(gx, gz, 4));
      const rot = r1 * 40;
      const snowy = t.snow[i] > 0.3 && winter;
      if (v === V.BROAD && !(y > 2300)) {
        if (season === 'autumn') {
          const pick = hash2(gx, gz, 5);
          col.copy(pick < 0.3 ? srgb(196, 70, 36) : pick < 0.65 ? srgb(222, 150, 40) : pick < 0.85 ? srgb(206, 188, 70) : srgb(110, 130, 60));
          if (y < 1300) col.lerp(srgb(100, 128, 60), 0.6);
        } else if (winter) col.copy(srgb(120, 108, 98));
        else if (season === 'spring') col.copy(y < 1600 ? srgb(150, 186, 90) : srgb(128, 112, 96));
        else col.copy(srgb(88, 128, 56)).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 6));
        put(broad, near, x, y, z, rot, hgt * 0.75, hgt * (winter ? 0.8 : 1), hgt * 0.75, col);
      } else {
        col.copy(srgb(60, 94, 56)).multiplyScalar(0.8 + 0.35 * hash2(gx, gz, 6));
        if (snowy) col.lerp(srgb(220, 226, 236), 0.55);
        put(conifer, near, x, y, z, rot, hgt * 0.55, hgt, hgt * 0.55, col);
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
        if (t.huts.some((hb) => Math.hypot(hb.x - x, hb.z - z) < hb.hd + 3)) continue;
        const near = inNear(x, z, 2);
        put(tents, near, x, (near ? heightAt(t, x, z) : heightBase(t, x, z)) - 0.05, z, ang, 1, 1, 1, TENT_COL[k % TENT_COL.length]);
        k++;
      }
    }
    for (const sc of [conifer, broad, shrub, rocks, tents, shelterMesh]) {
      sc.near.instanceMatrix.needsUpdate = true; sc.far.instanceMatrix.needsUpdate = true;
      if (sc.near.instanceColor) sc.near.instanceColor.needsUpdate = true;
      if (sc.far.instanceColor) sc.far.instanceColor.needsUpdate = true;
    }
    buildTrailRibbon(t, inNear);
  }

  // ---- 登山道の帯
  function buildTrailRibbon(t: Terrain, inNear: (x: number, z: number, m?: number) => boolean) {
    const pos: number[] = [], nor: number[] = [], cols: number[] = [], idx: number[] = [];
    const chain: number[] = [];
    const cPath = srgb(150, 128, 98), cRoad = srgb(140, 136, 128), cRock = srgb(130, 118, 104), cSnow = srgb(220, 222, 228);
    const addStrip = (pts: { x: number; z: number; chain?: boolean }[], width: number, c0: THREE.Color, lift: number) => {
      if (pts.length < 2) return;
      const base = pos.length / 3;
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
        if (i > 0) {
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
      for (let i = 0; i < tr.pts.length; i++) {
        const p = tr.pts[i];
        if (!inNear(p.x, p.z, 3)) { flush(); continue; }
        // 2.5 m ごとに細かく
        const nxp = tr.pts[i + 1];
        seg.push({ x: p.x, z: p.z, chain: p.chain });
        if (nxp && inNear(nxp.x, nxp.z, 3)) {
          const d = Math.hypot(nxp.x - p.x, nxp.z - p.z);
          const n = Math.floor(d / 2.5);
          for (let k = 1; k < n; k++) seg.push({ x: p.x + ((nxp.x - p.x) * k) / n, z: p.z + ((nxp.z - p.z) * k) / n, chain: p.chain });
        }
        if (p.chain && nxp?.chain && inNear(nxp.x, nxp.z, 3)) {
          chain.push(p.x + 0.7, heightAt(t, p.x + 0.7, p.z) + 0.8, p.z, nxp.x + 0.7, heightAt(t, nxp.x + 0.7, nxp.z) + 0.8, nxp.z);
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
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(chain, 3));
    chainMesh.geometry.dispose();
    chainMesh.geometry = cg;
  }

  function update(s: GameState, _dt: number, inNear: (x: number, z: number, m?: number) => boolean) {
    const t = s.terrain;
    // 小屋：近景の四角の中なら近景で描く
    for (const h of hutMeshes) {
      const near = inNear(h.hb.x, h.hb.z, Math.max(h.hb.hw, h.hb.hd) + 2);
      h.mesh.layers.set(near ? LAYER_NEAR : LAYER_FAR);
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
  };
}
