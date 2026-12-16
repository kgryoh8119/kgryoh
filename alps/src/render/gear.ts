// 人が身につける物の形：髪・耳と鼻・帽子とヘルメット・めがね・ヘッドランプ・ザック（肩ベルト・腰ベルト）・
// ストック・ピッケル・マット・ベビーキャリア。
// 形は人形の元の姿勢（T 字・+Z が前・メートル）で作り、骨ごと・材質ごとに 1 つにまとめて骨にくっつける。
// 体の表面の位置は、人形の三角形へ光線を当てて求める（肩ベルトや腰ベルトが体に沿うように）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { patchMaterial } from './shared.ts';
import type { HeadKind, HairKind } from '../sim/chara.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hashf = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- 体の形（光線を当てる）

export interface BodyData {
  /** 三角形ごとの 3 頂点（9 個ずつ） */
  tri: Float32Array;
  /** 頂点の法線（9 個ずつ） */
  nrm: Float32Array;
  head: Int32Array;
  torso: Int32Array;
}

export function makeBodyData(meshes: THREE.SkinnedMesh[]): BodyData {
  const T: number[] = [], N: number[] = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position.array, n = m.geometry.attributes.normal.array;
    const idx = m.geometry.index!.array;
    for (let i = 0; i < idx.length; i++) {
      const k = idx[i] * 3;
      T.push(p[k], p[k + 1], p[k + 2]);
      N.push(n[k], n[k + 1], n[k + 2]);
    }
  }
  const tri = new Float32Array(T), nrm = new Float32Array(N);
  const head: number[] = [], torso: number[] = [];
  for (let t = 0; t < tri.length / 9; t++) {
    const b = t * 9;
    const ymin = Math.min(tri[b + 1], tri[b + 4], tri[b + 7]), ymax = Math.max(tri[b + 1], tri[b + 4], tri[b + 7]);
    const xmax = Math.max(Math.abs(tri[b]), Math.abs(tri[b + 3]), Math.abs(tri[b + 6]));
    if (ymin > 1.5 && xmax < 0.16) head.push(t);
    if (ymax > 0.85 && ymin < 1.65 && xmax < 0.3) torso.push(t);
  }
  return { tri, nrm, head: new Int32Array(head), torso: new Int32Array(torso) };
}

/** 外から光線を当てて、最初に当たった体の表面（点と面の向き） */
function hit(bd: BodyData, list: Int32Array, o: THREE.Vector3, d: THREE.Vector3) {
  const tri = bd.tri;
  let best = Infinity, bt = -1;
  for (let i = 0; i < list.length; i++) {
    const b = list[i] * 9;
    const e1x = tri[b + 3] - tri[b], e1y = tri[b + 4] - tri[b + 1], e1z = tri[b + 5] - tri[b + 2];
    const e2x = tri[b + 6] - tri[b], e2y = tri[b + 7] - tri[b + 1], e2z = tri[b + 8] - tri[b + 2];
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = o.x - tri[b], ty = o.y - tri[b + 1], tz = o.z - tri[b + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 0 && t < best) { best = t; bt = list[i]; }
  }
  if (bt < 0) return null;
  const b = bt * 9;
  const n = V(tri[b + 3] - tri[b], tri[b + 4] - tri[b + 1], tri[b + 5] - tri[b + 2])
    .cross(V(tri[b + 6] - tri[b], tri[b + 7] - tri[b + 1], tri[b + 8] - tri[b + 2])).normalize();
  if (n.dot(d) > 0) n.negate();
  return { p: o.clone().addScaledVector(d, best), n };
}

/** 体の形の直し（cloth.ts の shapeBody と同じ：細い腰を楕円の外へ）＋上着の厚み */
function wearSurface(p: THREE.Vector3, n: THREE.Vector3, female: number) {
  const ax = Math.abs(p.x), y = p.y;
  const tw = Math.exp(-(((y - 1.2) / 0.11) ** 2)) * (1 - sm(0.16, 0.2, ax)) * (y <= 1.4 ? 1 : 0);
  const q = p.clone();
  const pw = Math.exp(-(((y - 0.94) / 0.1) ** 2)) * sm(0.11, 0.15, ax) * (y < 1.3 ? 1 : 0);
  if (tw > 0.002) {
    const hw = 0.122 + 0.026 * sm(1.17, 1.34, y) - 0.01 * female;
    const e = Math.hypot(p.x / hw, p.z / (p.z > 0 ? 0.104 : 0.098));
    if (e < 1) { const k = 1 + (1 / Math.max(e, 0.2) - 1) * tw; q.x *= k; q.z *= k; }
  }
  q.x *= 1 + ((0.11 + (ax - 0.11) * (0.5 + 0.12 * female)) / Math.max(ax, 0.11) - 1) * pw;
  return q.addScaledVector(n, 0.014);
}

/** 体の表面に沿う点の列（向きつき） */
function surfacePath(bd: BodyData, rays: { o: THREE.Vector3; d: THREE.Vector3 }[], female: number) {
  const out: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  for (const r of rays) {
    const h = hit(bd, bd.torso, r.o, r.d);
    if (h) out.push({ p: wearSurface(h.p, h.n, female), n: h.n });
  }
  return out;
}

// ---------------------------------------------------------------- 形をまとめる

export type GearCls = 'fab' | 'hard' | 'skin' | 'hair' | 'glow';
type ColorFn = (p: THREE.Vector3) => number | THREE.Color;

const tmpC = new THREE.Color();
function prep(g: THREE.BufferGeometry, color: number | THREE.Color | ColorFn, hairAttr = false) {
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const c = typeof color === 'function' ? color(v) : color;
    if (typeof c === 'number') tmpC.setHex(c); else tmpC.copy(c);
    col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (hairAttr) {
    const hs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      hs[i * 2] = Math.abs(Math.atan2(v.x, v.z - 0.003));
      hs[i * 2 + 1] = v.y;
    }
    g.setAttribute('aHS', new THREE.BufferAttribute(hs, 2));
  }
  return g;
}

/** 平行移動・回転・拡大をまとめて当てる */
function tf(g: THREE.BufferGeometry, p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) {
  g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
  return g;
}

export class Kit {
  groups = new Map<string, { bone: string; cls: GearCls; color: number; geos: THREE.BufferGeometry[] }>();
  add(bone: string, cls: GearCls, g: THREE.BufferGeometry, color: number | THREE.Color | ColorFn, clsColor = 0) {
    const key = `${bone}|${cls}|${clsColor}`;
    let e = this.groups.get(key);
    if (!e) { e = { bone, cls, color: clsColor, geos: [] }; this.groups.set(key, e); }
    e.geos.push(prep(g, color, cls === 'hair'));
  }
}

// ---------------------------------------------------------------- 材質

const mats = new Map<string, THREE.Material>();
export function gearMaterial(cls: GearCls, color = 0): THREE.Material {
  const key = `${cls}${cls === 'skin' || cls === 'hair' ? color : ''}`;
  let m = mats.get(key);
  if (m) return m;
  if (cls === 'fab') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { key: 'g-fab' });
  } else if (cls === 'hard') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }), { key: 'g-hard' });
  } else if (cls === 'skin') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), { key: 'g-skin' });
  } else if (cls === 'glow') {
    m = new THREE.MeshBasicMaterial({ vertexColors: true });
  } else {
    const hm = new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide });
    hm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aHS;\nvarying vec2 vHS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHS = aHS;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vHS;')
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float f = 1.0 - smoothstep(0.25, 1.0, fwidth(vHS.y) * 90.0);
  float s = mix(0.5, vnoise(vec2(vHS.x * 70.0, vHS.y * 9.0)) * 0.7 + vnoise(vec2(vHS.x * 23.0, vHS.y * 3.0)) * 0.3, f);
  diffuseColor.rgb *= 0.7 + 0.6 * s;
}`);
    };
    m = patchMaterial(hm, { key: 'g-hair' });
  }
  mats.set(key, m);
  return m;
}

// ---------------------------------------------------------------- 頭のまわり

/** 頭（髪込み）の大きさ：中心と半径 */
const HC = V(0, 1.675, 0.0035);

export type { HeadKind, HairKind };

/** かぶり物の下のふち（前からの角度 → 高さ）。null は頭を覆わない */
export function rimOf(k: HeadKind): ((at: number) => number) | null {
  switch (k) {
    case 'helmet': return (at) => 1.712 - 0.07 * sm(0.4, 2.6, at);
    case 'knit': return (at) => 1.70 - 0.075 * sm(0.5, 2.6, at);
    case 'cap': return (at) => 1.712 - 0.04 * sm(0.5, 2.6, at);
    case 'brim': return (at) => 1.706 - 0.012 * sm(0.5, 2.6, at);
    case 'tophat': return (at) => 1.72 - 0.012 * sm(0.5, 2.6, at);
    default: return null;
  }
}

/** 髪の生え際（cloth.ts と同じ） */
function hairline(at: number, style: HairKind) {
  let hl = 1.722 - 0.012 * sm(0.3, 0.9, at) - 0.045 * sm(1.0, 1.5, at) - 0.064 * sm(1.9, 2.6, at);
  hl -= 0.022 * sm(1.15, 1.3, at) * (1 - sm(1.4, 1.55, at));
  if (style === 'long') hl = Math.min(hl, 1.722 - 0.012 * sm(0.3, 0.9, at) - 0.12 * sm(0.95, 1.4, at) - 0.1 * sm(1.9, 2.6, at));
  return hl;
}

const hairCache = new Map<string, THREE.BufferGeometry>();

/** 髪：頭の三角形のうち髪の生えている所を、少し外へ浮かせた殻 */
export function hairGeometry(bd: BodyData, style: HairKind, head: HeadKind): THREE.BufferGeometry | null {
  if (style === 'buzz' || style === 'bald') return null;
  const key = `${style}|${head}`;
  const c = hairCache.get(key);
  if (c) return c.clone();
  const rim = rimOf(head);
  const tri = bd.tri, nrm = bd.nrm;
  const pos: number[] = [], nor: number[] = [];
  const ok = (x: number, y: number, z: number) => {
    const at = Math.abs(Math.atan2(x, z - 0.003));
    if (y < hairline(at, style) + 0.004) return false;
    if (rim && y > rim(at) + 0.014) return false;
    if (head === 'towel' && y > 1.69 && y < 1.725) return true;
    return true;
  };
  const off = (x: number, y: number, z: number) => {
    let o = 0.006 + 0.006 * sm(1.7, 1.79, y);
    if (style === 'messy') o = 0.01 + 0.026 * hashf(Math.round(x * 55), Math.round(y * 55), Math.round(z * 55)) * sm(1.64, 1.74, y);
    if (style === 'long' || style === 'pony' || style === 'bun') o = 0.005 + 0.004 * sm(1.7, 1.79, y);
    if (rim) o = Math.min(o, 0.006);
    return o;
  };
  for (let k = 0; k < bd.head.length; k++) {
    const b = bd.head[k] * 9;
    if (!ok(tri[b], tri[b + 1], tri[b + 2]) || !ok(tri[b + 3], tri[b + 4], tri[b + 5]) || !ok(tri[b + 6], tri[b + 7], tri[b + 8])) continue;
    for (let j = 0; j < 9; j += 3) {
      const o = off(tri[b + j], tri[b + j + 1], tri[b + j + 2]);
      pos.push(tri[b + j] + nrm[b + j] * o, tri[b + j + 1] + nrm[b + j + 1] * o, tri[b + j + 2] + nrm[b + j + 2] * o);
      nor.push(nrm[b + j], nrm[b + j + 1], nrm[b + j + 2]);
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const parts = [g];
  if (style === 'long') {
    // 肩までの髪：後ろと横に垂れる面
    const segU = 18, segV = 6;
    const pp: number[] = [];
    const idx: number[] = [];
    for (let v = 0; v <= segV; v++) {
      const tv = v / segV;
      for (let u = 0; u <= segU; u++) {
        const th = Math.PI * (0.42 + 1.16 * (u / segU));
        const len = 1 - 0.08 * hashf(u, 3) * tv;
        const y = 1.67 - (1.67 - 1.49) * tv * len;
        const sp = 1 + 0.18 * tv;
        pp.push(Math.sin(th) * 0.1 * sp, y, 0.0035 + Math.cos(th) * 0.132 * (1 + 0.1 * tv));
      }
    }
    for (let v = 0; v < segV; v++) for (let u = 0; u < segU; u++) {
      const a = v * (segU + 1) + u, b2 = a + 1, c2 = a + segU + 1, d = c2 + 1;
      idx.push(a, c2, b2, b2, c2, d);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    lg.setIndex(idx);
    lg.computeVertexNormals();
    parts[0] = prep(parts[0], 0);
    parts.push(prep(lg, 0));
  }
  if (style === 'pony') {
    const curve = new THREE.CatmullRomCurve3([V(0, 1.7, -0.118), V(0, 1.68, -0.16), V(0, 1.61, -0.178), V(0, 1.53, -0.168), V(0, 1.47, -0.15)]);
    const tg = new THREE.TubeGeometry(curve, 14, 0.022, 8, false);
    const p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 9) / 14;
      const cp = curve.getPoint(t);
      const k = 1 - 0.65 * t;
      p.setXYZ(i, cp.x + (p.getX(i) - cp.x) * k, cp.y + (p.getY(i) - cp.y) * k, cp.z + (p.getZ(i) - cp.z) * k);
    }
    tg.computeVertexNormals();
    parts[0] = prep(parts[0], 0);
    parts.push(prep(tg, 0));
  }
  if (style === 'bun') {
    const low = !!rim;
    const sg = new THREE.SphereGeometry(0.04, 12, 10);
    tf(sg, low ? [0, 1.655, -0.138] : [0, 1.735, -0.108], [0.3, 0, 0], [1, 0.85, 0.9]);
    parts[0] = prep(parts[0], 0);
    parts.push(prep(sg, 0));
  }
  if (parts.length > 1) {
    g = mergeGeometries(parts.map((x) => { x.deleteAttribute('color'); return x; }), false)!;
  }
  hairCache.set(key, g);
  return g.clone();
}

/** 耳と鼻 */
export function faceGeometry(longHair: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const nose = new THREE.SphereGeometry(1, 12, 10);
  // 鼻すじが通り、先が少し下がる
  const p = nose.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    p.setZ(i, z * (z > 0 ? 1 + 0.35 * (1 - y) : 0.6));
    p.setX(i, p.getX(i) * (0.75 + 0.35 * (1 - y) * 0.5));
  }
  nose.computeVertexNormals();
  parts.push(tf(nose, [0, 1.632, 0.121], [-0.12, 0, 0], [0.0095, 0.02, 0.0125]));
  if (!longHair) {
    for (const s of [-1, 1]) {
      const ear = new THREE.SphereGeometry(1, 10, 8);
      parts.push(tf(ear, [s * 0.087, 1.646, -0.012], [0.25, s * 0.35, s * 0.08], [0.012, 0.027, 0.018]));
    }
  }
  return mergeGeometries(parts, false)!;
}

/** 楕円体の帽子の形（前からの角度でふちの高さが変わる）。add は外へのふくらみ */
function capGeometry(c: THREE.Vector3, r: THREE.Vector3, rim: (at: number) => number, segU = 36, segV = 12, add?: (th: number, ph: number, v: number) => number) {
  const pos: number[] = [], idx: number[] = [];
  for (let v = 0; v <= segV; v++) {
    for (let u = 0; u <= segU; u++) {
      const th = -Math.PI + (u / segU) * Math.PI * 2;
      const ph = (v / segV) * Math.acos(Math.max(-1, Math.min(1, (rim(Math.abs(th)) - c.y) / r.y)));
      const a = add ? add(th, ph, v / segV) : 0;
      const dx = Math.sin(ph) * Math.sin(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.cos(th);
      pos.push(c.x + dx * (r.x + a), c.y + dy * (r.y + a), c.z + dz * (r.z + a));
    }
  }
  for (let v = 0; v < segV; v++) for (let u = 0; u < segU; u++) {
    const a = v * (segU + 1) + u, b = a + 1, cc = a + segU + 1, d = cc + 1;
    idx.push(a, cc, b, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 頭に沿う帯（バンダナ・ヘッドランプのゴム） */
function bandGeometry(cy: number, rx: number, rz: number, cz: number, w: number, tilt = 0) {
  const pos: number[] = [], idx: number[] = [];
  const seg = 40;
  for (let u = 0; u <= seg; u++) {
    const th = (u / seg) * Math.PI * 2;
    const x = Math.sin(th) * rx, z = cz + Math.cos(th) * rz;
    const y = cy - tilt * (1 - Math.cos(th)) * 0.5;
    pos.push(x, y - w / 2, z, x, y + w / 2, z);
  }
  for (let u = 0; u < seg; u++) { const a = u * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 回転体の帽子（つばの広い帽子・シルクハット）。横は頭に合わせて少し細く */
function latheHat(profile: [number, number][], baseY: number, ovalIn: number, ovalOut: number, tilt: number) {
  // 色の境目がにじまないよう、輪郭の点を細かくする
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < profile.length; i++) {
    const a = new THREE.Vector2(...profile[i]);
    if (i > 0) {
      const b = new THREE.Vector2(...profile[i - 1]);
      const n = Math.ceil(a.distanceTo(b) / 0.008);
      for (let k = 1; k < n; k++) pts.push(b.clone().lerp(a, k / n));
    }
    pts.push(a);
  }
  const g = new THREE.LatheGeometry(pts, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    p.setX(i, x * (ovalIn + (ovalOut - ovalIn) * sm(0.15, 0.2, r)));
  }
  g.computeVertexNormals();
  return tf(g, [0, baseY, 0.0035], [-tilt, 0, 0]);
}

/** かぶり物を作る。ランプの帯をかける高さと大きさを返す */
export function addHeadwear(kit: Kit, kind: HeadKind, color: number) {
  const dark = new THREE.Color(color).multiplyScalar(0.55);
  const lamp = { cy: 1.705, rx: 0.1, rz: 0.137, cz: 0.0035, front: V(0, 1.708, 0.142), tilt: 0.0 };
  if (kind === 'helmet') {
    const rim = rimOf('helmet')!;
    const c = V(0, 1.668, -0.002);
    const g = capGeometry(c, V(0.118, 0.152, 0.152), (at) => rim(at) - 0.004, 40, 14, (th, ph) => 0.003 * Math.max(0, Math.sin(th * 3)) * Math.sin(ph) * (ph > 0.25 ? 1 : 0));
    kit.add('Head', 'hard', g, (p) => {
      const at = Math.abs(Math.atan2(p.x, p.z));
      const ph = Math.acos(Math.min(1, (p.y - c.y) / 0.152));
      // 通気口・下のふちの黒い帯
      const vent = (Math.abs(Math.sin(at * 3.0)) > 0.86 && ph > 0.35 && ph < 0.95 && at > 0.3) ? 1 : 0;
      if (p.y < rim(at) + 0.008) return 0x26282b;
      return vent ? 0x1a1c1e : color;
    });
    // あごひも
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([V(s * 0.112, 1.655, 0.02), V(s * 0.1, 1.62, 0.035), V(s * 0.08, 1.58, 0.06), V(s * 0.04, 1.553, 0.085), V(0, 1.548, 0.09)]);
      kit.add('Head', 'fab', new THREE.TubeGeometry(curve, 10, 0.0035, 5, false), 0x1e1e22);
    }
    Object.assign(lamp, { cy: 1.735, rx: 0.123, rz: 0.156, cz: -0.002, front: V(0, 1.737, 0.158), tilt: 0.05 });
  } else if (kind === 'knit') {
    const rim = rimOf('knit')!;
    const c = V(0, 1.675, 0.0035);
    const g = capGeometry(c, V(0.104, 0.152, 0.142), rim, 48, 14, (th, ph, v) => (v > 0.72 ? 0.007 + 0.0016 * Math.sin(th * 44) : 0.0012 * Math.sin(th * 44)) + (ph < 0.5 ? 0.01 * (1 - ph / 0.5) : 0));
    const stripe = new THREE.Color(0xf2efe8);
    kit.add('Head', 'fab', g, (p) => {
      const at = Math.abs(Math.atan2(p.x, p.z));
      const d = p.y - rim(at);
      return d < 0.035 && d > 0.022 ? stripe : color;
    });
    const pom = new THREE.SphereGeometry(0.034, 10, 8);
    const pp = pom.attributes.position;
    for (let i = 0; i < pp.count; i++) { const k = 1 + 0.18 * (hashf(i, 7) - 0.5); pp.setXYZ(i, pp.getX(i) * k, pp.getY(i) * k, pp.getZ(i) * k); }
    pom.computeVertexNormals();
    kit.add('Head', 'fab', tf(pom, [0, 1.845, -0.012]), stripe);
    Object.assign(lamp, { cy: 1.712, rx: 0.112, rz: 0.15, front: V(0, 1.712, 0.153) });
  } else if (kind === 'cap') {
    const rim = rimOf('cap')!;
    const c = V(0, 1.675, 0.0035);
    kit.add('Head', 'fab', capGeometry(c, V(0.1, 0.146, 0.138), rim, 36, 12), (p) => {
      const at = Math.atan2(p.x, p.z);
      // 6 枚はぎの縫い目
      const seam = Math.abs(Math.sin(at * 3)) < 0.06 && p.y > rim(Math.abs(at)) + 0.02 ? 1 : 0;
      return seam ? dark : color;
    });
    kit.add('Head', 'fab', tf(new THREE.SphereGeometry(0.009, 8, 6), [0, 1.82, 0.0]), color);
    // つば：前へ張り出し、両端が少し下がる
    const segU = 16, segV = 5;
    const pos: number[] = [], idx: number[] = [];
    for (let v = 0; v <= segV; v++) for (let u = 0; u <= segU; u++) {
      const s = -1 + (2 * u) / segU, tv = v / segV;
      const th = s * 1.2;
      const ry = rim(Math.abs(th)) + 0.002;
      const bx = Math.sin(th) * 0.101, bz = 0.0035 + Math.cos(th) * 0.139;
      const L = 0.078 * Math.sqrt(Math.max(0, 1 - s * s * 0.92)) * tv;
      pos.push(bx * (1 + tv * 0.1), ry - 0.014 * s * s * tv - 0.012 * tv * tv, bz + L);
    }
    for (let v = 0; v < segV; v++) for (let u = 0; u < segU; u++) {
      const a = v * (segU + 1) + u, b = a + 1, cc = a + segU + 1, d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setIndex(idx);
    bg.computeVertexNormals();
    kit.add('Head', 'fab', bg, color);
    Object.assign(lamp, { cy: 1.735, rx: 0.106, rz: 0.144, front: V(0, 1.738, 0.146), tilt: 0.02 });
  } else if (kind === 'brim') {
    const g = latheHat([[0.21, -0.032], [0.19, -0.016], [0.165, -0.004], [0.147, 0], [0.146, 0.045], [0.138, 0.09], [0.11, 0.122], [0.06, 0.133], [0.0, 0.135]], 1.70, 0.74, 0.86, 0.06);
    const band = new THREE.Color(0x4a3426);
    kit.add('Head', 'fab', g, (p) => (p.y > 1.703 && p.y < 1.728 && Math.hypot(p.x / 0.74, p.z) < 0.16 ? band : color));
    Object.assign(lamp, { cy: 1.73, rx: 0.112, rz: 0.15, front: V(0, 1.73, 0.152) });
  } else if (kind === 'tophat') {
    const g = latheHat([[0.19, 0.014], [0.185, 0.004], [0.16, 0], [0.144, 0], [0.142, 0.02], [0.148, 0.2], [0.148, 0.208], [0.0, 0.208]], 1.712, 0.74, 0.84, 0.05);
    const band = new THREE.Color(0xa01020);
    kit.add('Head', 'fab', g, (p) => (p.y > 1.716 && p.y < 1.75 ? band : color));
    Object.assign(lamp, { cy: 1.735, rx: 0.112, rz: 0.152, front: V(0, 1.735, 0.155) });
  } else if (kind === 'towel') {
    const g = bandGeometry(1.703, 0.103, 0.139, 0.0035, 0.034, 0.02);
    const blue = new THREE.Color(0x2a4a8a);
    kit.add('Head', 'fab', g, (p) => (hashf(Math.round(p.x * 60), Math.round(p.y * 60), Math.round(p.z * 60)) > 0.8 ? blue : color));
    for (const s of [-1, 1]) kit.add('Head', 'fab', tf(new RoundedBoxGeometry(0.035, 0.022, 0.012, 2, 0.005), [s * 0.02, 1.70, -0.145], [0, s * 0.4, s * 0.5]), color);
    Object.assign(lamp, { cy: 1.735, rx: 0.1, rz: 0.137 });
  }
  return lamp;
}

/** ヘッドランプ：帯と本体（レンズは光るので別にする） */
export function addLamp(kit: Kit, lamp: ReturnType<typeof addHeadwear>, band: number) {
  kit.add('Head', 'fab', bandGeometry(lamp.cy, lamp.rx + 0.003, lamp.rz + 0.003, lamp.cz, 0.02, lamp.tilt), band);
  const f = lamp.front;
  const body = new RoundedBoxGeometry(0.052, 0.034, 0.026, 2, 0.008);
  kit.add('Head', 'hard', tf(body, [f.x, f.y, f.z + 0.012], [-0.15, 0, 0]), 0x2a2c30);
  const lens = new THREE.CircleGeometry(0.0115, 14);
  const lg = tf(lens, [f.x - 0.006, f.y + 0.001, f.z + 0.0265], [-0.15, 0, 0]);
  kit.add('Head', 'glow', lg, 0xffffff);
  const small = tf(new THREE.CircleGeometry(0.004, 8), [f.x + 0.016, f.y + 0.003, f.z + 0.0262], [-0.15, 0, 0]);
  kit.add('Head', 'glow', small, 0xff3020);
}

/** めがね（1）・サングラス（2） */
export function addGlasses(kit: Kit, kind: 1 | 2, frame: number) {
  const z = 0.131;
  for (const s of [-1, 1]) {
    const rim = new THREE.TorusGeometry(0.0172, 0.0017, 6, 22);
    kit.add('Head', 'hard', tf(rim, [s * 0.034, 1.665, z], [0, s * 0.12, 0], [1, 0.82, 1]), frame);
    if (kind === 2) kit.add('Head', 'hard', tf(new THREE.CircleGeometry(0.0172, 18), [s * 0.034, 1.665, z - 0.001], [0, s * 0.12, 0], [1, 0.82, 1]), 0x0c1014);
    const tc = new THREE.CatmullRomCurve3([V(s * 0.051, 1.668, z - 0.003), V(s * 0.08, 1.669, 0.105), V(s * 0.096, 1.667, 0.04), V(s * 0.095, 1.66, -0.01), V(s * 0.09, 1.642, -0.03)]);
    kit.add('Head', 'hard', new THREE.TubeGeometry(tc, 10, 0.0013, 4, false), frame);
  }
  const br = new THREE.CatmullRomCurve3([V(-0.0168, 1.668, z), V(0, 1.672, z + 0.002), V(0.0168, 1.668, z)]);
  kit.add('Head', 'hard', new THREE.TubeGeometry(br, 6, 0.0014, 4, false), frame);
}

// ---------------------------------------------------------------- ザック

/** 体に沿うベルト（帯の幅と厚みは場所ごとに変えられる） */
function strapGeometry(pts: THREE.Vector3[], nrm: THREE.Vector3[], width: (t: number) => number, thick: (t: number) => number, lift = 0.002) {
  const n = pts.length;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const T = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    const B = T.clone().cross(nrm[i]).normalize();
    const N = B.clone().cross(T).normalize();
    const w = width(t) / 2, h = thick(t);
    const c = pts[i].clone().addScaledVector(N, lift + h / 2);
    for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const q = c.clone().addScaledVector(B, a * w * (b < 0 ? 0.92 : 1)).addScaledVector(N, (b * h) / 2);
      pos.push(q.x, q.y, q.z);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 点列をなめらかにして、等間隔に取り直す */
function resample(src: { p: THREE.Vector3; n: THREE.Vector3 }[], count: number) {
  const curve = new THREE.CatmullRomCurve3(src.map((s) => s.p), false, 'centripetal');
  const pts: THREE.Vector3[] = [], nrm: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    pts.push(curve.getPointAt(t));
    const f = t * (src.length - 1), k = Math.min(src.length - 2, Math.floor(f));
    nrm.push(src[k].n.clone().lerp(src[k + 1].n, f - k).normalize());
  }
  return { pts, nrm };
}

export interface PackOpts {
  liters: number;
  color: number;
  axe: boolean;
  mat: boolean;
  baby: boolean;
  female: number;
  belly: boolean;
}

const strapCache = new Map<string, { pts: THREE.Vector3[]; nrm: THREE.Vector3[] }>();

function shoulderPath(bd: BodyData, side: number, female: number, vest: boolean) {
  const key = `${side}|${female}|${vest}`;
  const c = strapCache.get(key);
  if (c) return c;
  const rays: { o: THREE.Vector3; d: THREE.Vector3 }[] = [];
  const xs = 0.102 * side;
  for (const y of [1.36, 1.42]) rays.push({ o: V(xs, y, -1), d: V(0, 0, 1) });
  for (const ph of [-55, -30, -8, 14, 36]) {
    const r = (ph * Math.PI) / 180;
    const d = V(0, Math.cos(r), Math.sin(r));
    rays.push({ o: V(xs, 1.36, -0.015).addScaledVector(d, 0.6), d: d.clone().negate() });
  }
  const ys = vest ? [1.38, 1.32, 1.26, 1.2, 1.14] : [1.38, 1.32, 1.26, 1.2, 1.14, 1.09];
  for (const y of ys) {
    const x = side * (0.104 + (1.38 - y) * 0.08 + (female && y < 1.36 ? 0.012 : 0));
    rays.push({ o: V(x, y, 1), d: V(0, 0, -1) });
  }
  const path = surfacePath(bd, rays, female);
  const r = resample(path, 26);
  strapCache.set(key, r);
  return r;
}

function hipPath(bd: BodyData, y: number, from: number, to: number, female: number) {
  const key = `hip|${y}|${from}|${to}|${female}`;
  const c = strapCache.get(key);
  if (c) return c;
  const rays: { o: THREE.Vector3; d: THREE.Vector3 }[] = [];
  for (let i = 0; i <= 16; i++) {
    const th = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
    const d = V(Math.sin(th), 0, Math.cos(th));
    rays.push({ o: V(0, y, -0.005).addScaledVector(d, 0.6), d: d.clone().negate() });
  }
  const r = resample(surfacePath(bd, rays, female), 30);
  strapCache.set(key, r);
  return r;
}

/** ザック本体（膨らみ・すぼまりのある角丸の箱） */
function packBody(w: number, h: number, d: number, bulge: number, cx: number, cy: number, cz: number) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(0.055, d * 0.35));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    const y = p.getY(i);
    const t = (y + h / 2) / h;
    x *= 1 - 0.12 * t;
    // 背中と反対の側（-z）がふくらむ
    if (z < 0) z -= bulge * Math.sin(Math.PI * Math.min(1, t * 1.05)) * Math.max(0, 1 - (x / (w / 2)) ** 2);
    p.setXYZ(i, x + cx, y + cy, z + cz);
  }
  g.computeVertexNormals();
  return g;
}

export function addPack(kit: Kit, bd: BodyData, o: PackOpts) {
  if (o.liters <= 0 && !o.baby) return;
  const base = new THREE.Color(o.color);
  const dark = new THREE.Color(0x2a2c30);
  const meshC = new THREE.Color(0x33373c);
  const strapC = base.clone().multiplyScalar(0.45).lerp(dark, 0.4);
  const zf = -0.152;
  const vest = !o.baby && o.liters <= 20;
  // 肩ベルト・胸のベルト
  const sw = vest ? 0.062 : 0.056;
  for (const side of [-1, 1]) {
    const sp = shoulderPath(bd, side, o.female, vest);
    kit.add('Spine2', 'fab', strapGeometry(sp.pts, sp.nrm, (t) => sw * (1 - 0.25 * sm(0.85, 1, t)), (t) => (vest ? 0.006 : 0.014) * (1 - 0.6 * sm(0.88, 1, t))), (p) => (p.z > 0.05 && Math.abs(Math.abs(p.x) - 0.11) < 0.004 ? dark : strapC));
  }
  {
    const L = shoulderPath(bd, 1, o.female, vest), R = shoulderPath(bd, -1, o.female, vest);
    const pick = (s: typeof L) => s.pts.reduce((b, p) => (Math.abs(p.y - 1.31) < Math.abs(b.y - 1.31) && p.z > 0 ? p : b), s.pts[0]);
    const a = pick(L), b = pick(R);
    const zc = Math.max(a.z, b.z) + 0.016;
    const pts = [V(a.x, 1.31, zc), V((a.x + b.x) / 2, 1.312, zc + 0.008), V(b.x, 1.31, zc)];
    const nrm = pts.map(() => V(0, 0, 1));
    const sr = resample(pts.map((p, i) => ({ p, n: nrm[i] })), 8);
    kit.add('Spine2', 'fab', strapGeometry(sr.pts, sr.nrm, () => 0.017, () => 0.004), dark);
    kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.034, 0.024, 0.01, 2, 0.004), [0, 1.312, zc + 0.013]), 0x18191b);
  }
  if (vest) {
    // ランニング用ベスト：小さな背中の袋と、胸のボトル
    kit.add('Spine2', 'fab', packBody(0.25, 0.32, 0.075, 0.02, 0, 1.3, zf - 0.0375), (p) => (p.z > zf - 0.006 ? meshC : base));
    for (let i = 0; i < 4; i++) {
      const y = 1.2 + i * 0.06;
      const cord = new THREE.CatmullRomCurve3([V(-0.09, y, zf - 0.09), V(0, y + 0.03, zf - 0.1), V(0.09, y, zf - 0.09)]);
      kit.add('Spine2', 'fab', new THREE.TubeGeometry(cord, 8, 0.0025, 4, false), 0x111111);
    }
    for (const s of [-1, 1]) {
      const sp = shoulderPath(bd, s, o.female, vest);
      const at = sp.pts.reduce((b, p) => (p.z > 0 && Math.abs(p.y - 1.25) < Math.abs(b.y - 1.25) ? p : b), sp.pts[0]);
      const fl = new THREE.CapsuleGeometry(0.026, 0.07, 4, 10);
      kit.add('Spine2', 'hard', tf(fl, [at.x, at.y, at.z + 0.04]), 0xd6e4ec);
      kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.009, 0.011, 0.03, 8), [at.x, at.y + 0.075, at.z + 0.04]), 0x202428);
    }
    return;
  }
  // 腰ベルト（横はクッション、前は細いベルトとバックル）
  if (!o.belly) {
    const daypack = o.liters < 35 && !o.baby;
    const hp = hipPath(bd, 1.0, -150, 150, o.female);
    kit.add('Hips', 'fab', strapGeometry(hp.pts, hp.nrm,
      (t) => { const a = Math.abs(t - 0.5) * 300; return daypack ? 0.024 : 0.024 + 0.066 * sm(48, 70, a); },
      (t) => { const a = Math.abs(t - 0.5) * 300; return daypack ? 0.004 : 0.004 + 0.014 * sm(48, 70, a); }), (p) => (p.z < -0.06 ? strapC : p.z > 0.05 ? dark : strapC));
    const fr = hp.pts[Math.floor(hp.pts.length / 2)];
    kit.add('Hips', 'hard', tf(new RoundedBoxGeometry(0.05, 0.03, 0.012, 2, 0.005), [fr.x, fr.y, fr.z + 0.014]), 0x18191b);
  }
  // 腰の当て物（背中のくぼみを埋める）
  kit.add('Spine', 'fab', tf(new RoundedBoxGeometry(0.22, 0.15, 0.06, 2, 0.02), [0, 1.11, -0.125]), dark);
  if (o.baby) {
    addBabyCarrier(kit, base, zf);
    return;
  }
  const L = o.liters;
  const t = Math.min(1, Math.max(0, (L - 25) / 40));
  const h = 0.46 + 0.3 * t, w = 0.29 + 0.05 * t, d = 0.17 + 0.1 * t;
  const y0 = L < 35 ? 1.06 : 0.99;
  const cz = zf - d / 2;
  const bulge = 0.025 + 0.02 * t;
  const accent = base.clone().multiplyScalar(0.62);
  kit.add('Spine2', 'fab', packBody(w, h, d, bulge, 0, y0 + h / 2, cz), (p) => {
    const tt = (p.y - y0) / h;
    if (p.z > zf - 0.012) return meshC;
    if (tt < 0.1) return dark;
    return base;
  });
  const outer = (tt: number) => cz - d / 2 - bulge * Math.sin(Math.PI * Math.min(1, tt * 1.05));
  // 雨ぶた（雨よけのふた）
  if (L >= 35) {
    const lid = new RoundedBoxGeometry(w * 0.86, 0.1, d + 0.03, 2, 0.04);
    const lp = lid.attributes.position;
    for (let i = 0; i < lp.count; i++) { const z = lp.getZ(i); if (z < 0) lp.setY(i, lp.getY(i) - 0.025 * (-z / (d / 2))); }
    lid.computeVertexNormals();
    kit.add('Spine2', 'fab', tf(lid, [0, y0 + h - 0.015, cz - 0.02]), (p) => (Math.abs(p.y - (y0 + h + 0.02)) < 0.004 && p.z < cz ? dark : accent));
  } else {
    // 日帰り用：上のファスナーの線
    const zc = new THREE.CatmullRomCurve3([V(-w * 0.4, y0 + h - 0.03, cz - d * 0.3), V(0, y0 + h + 0.002, cz - d * 0.1), V(w * 0.4, y0 + h - 0.03, cz - d * 0.3)]);
    kit.add('Spine2', 'fab', new THREE.TubeGeometry(zc, 10, 0.003, 4, false), dark);
  }
  // 前のポケット（伸びる網）
  {
    const tt = 0.3;
    const pz = outer(tt);
    const pc = base.clone().multiplyScalar(0.7);
    kit.add('Spine2', 'fab', tf(new RoundedBoxGeometry(w * 0.62, h * 0.36, 0.03, 2, 0.012), [0, y0 + h * tt, pz - 0.002], [-0.08, 0, 0]), (p) => (p.y > y0 + h * (tt + 0.16) ? dark : pc));
  }
  // 横の締めベルト（2 本ずつ）
  for (const tt of [0.42, 0.72]) {
    const y = y0 + h * tt;
    const hx = (w / 2) * (1 - 0.12 * tt) + 0.004;
    for (const s of [-1, 1]) kit.add('Spine2', 'fab', tf(new THREE.BoxGeometry(0.005, 0.02, d * 0.85), [s * hx, y, cz - 0.005]), dark);
    kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.01, 0.028, 0.03, 1, 0.003), [-hx - 0.005, y, cz - d * 0.3]), 0x18191b);
  }
  // 横の水筒（右）と網のポケット
  {
    const x = -((w / 2) * 0.98 + 0.03);
    kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.033, 0.033, 0.19, 12), [x, y0 + 0.13, cz + 0.01]), 0x4f8fc8);
    kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.022, 0.026, 0.035, 10), [x, y0 + 0.24, cz + 0.01]), 0xf0f0f0);
    kit.add('Spine2', 'fab', tf(new RoundedBoxGeometry(0.075, 0.11, 0.08, 2, 0.02), [x + 0.004, y0 + 0.075, cz + 0.01]), meshC);
  }
  // 持ち手
  kit.add('Spine2', 'fab', tf(new THREE.TorusGeometry(0.02, 0.005, 5, 10, Math.PI), [0, y0 + h + (L >= 35 ? 0.03 : 0.005), zf - 0.02]), dark);
  // ピッケル（頭を下にして、ザックの外側に縛る）
  if (o.axe) {
    const pz = outer(0.45) - 0.022;
    const x = w * 0.18;
    kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.012, 0.013, 0.56, 8), [x, y0 + 0.07 + 0.28, pz]), 0x2a3a6a);
    kit.add('Spine2', 'hard', tf(new THREE.ConeGeometry(0.012, 0.05, 6), [x, y0 + 0.07 + 0.58, pz], [0, 0, 0]), 0x9aa0a6);
    const pick = new THREE.BoxGeometry(0.2, 0.024, 0.016);
    const pp = pick.attributes.position;
    for (let i = 0; i < pp.count; i++) { const xx = pp.getX(i); pp.setY(i, pp.getY(i) + 0.4 * xx * xx * (xx > 0 ? 1 : 0.2)); }
    pick.computeVertexNormals();
    kit.add('Spine2', 'hard', tf(pick, [x + 0.02, y0 + 0.06, pz]), 0xa8acb0);
  }
  // マット（テント泊・野宿）：ザックの下に横向き
  if (o.mat) {
    const mg = new THREE.CylinderGeometry(0.065, 0.065, w + 0.14, 16, 12);
    kit.add('Spine2', 'fab', tf(mg, [0, y0 - 0.06, cz - 0.01], [0, 0, Math.PI / 2]), (p) => (Math.floor((p.x + 1) * 22) % 2 ? 0xe2b81c : 0xb8b4a8));
    for (const s of [-1, 1]) kit.add('Spine2', 'fab', tf(new THREE.TorusGeometry(0.068, 0.004, 4, 16), [s * w * 0.3, y0 - 0.06, cz - 0.01], [0, Math.PI / 2, 0]), dark);
  }
}

function addBabyCarrier(kit: Kit, base: THREE.Color, zf: number) {
  const metal = 0x9aa0a8;
  const frame = new THREE.CatmullRomCurve3([V(0.17, 0.98, zf - 0.04), V(0.18, 1.3, zf - 0.07), V(0.17, 1.56, zf - 0.08), V(0.0, 1.62, zf - 0.09), V(-0.17, 1.56, zf - 0.08), V(-0.18, 1.3, zf - 0.07), V(-0.17, 0.98, zf - 0.04)]);
  kit.add('Spine2', 'hard', new THREE.TubeGeometry(frame, 40, 0.011, 6, false), metal);
  const arc = new THREE.CatmullRomCurve3([V(0.19, 1.5, zf - 0.08), V(0.17, 1.76, zf - 0.16), V(0, 1.86, zf - 0.2), V(-0.17, 1.76, zf - 0.16), V(-0.19, 1.5, zf - 0.08)]);
  kit.add('Spine2', 'hard', new THREE.TubeGeometry(arc, 30, 0.009, 6, false), metal);
  const dark = new THREE.Color(0x2a2c30);
  kit.add('Spine2', 'fab', packBody(0.31, 0.26, 0.25, 0.02, 0, 1.3, zf - 0.13), (p) => (p.y > 1.415 ? dark : base));
  kit.add('Spine2', 'fab', packBody(0.3, 0.2, 0.2, 0.02, 0, 1.08, zf - 0.1), base.clone().multiplyScalar(0.6));
  // 赤ちゃん（体・頭・帽子・目・腕・足）
  const bz = zf - 0.15;
  kit.add('Spine2', 'fab', tf(new THREE.SphereGeometry(1, 14, 10), [0, 1.47, bz], [0, 0, 0], [0.085, 0.115, 0.075]), 0xf2b8c8);
  kit.add('Spine2', 'skin', tf(new THREE.SphereGeometry(0.07, 16, 12), [0, 1.615, bz + 0.005]), 0xf2cdb0);
  kit.add('Spine2', 'fab', tf(new THREE.SphereGeometry(0.075, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), [0, 1.625, bz - 0.004], [-0.25, 0, 0]), 0x8ac4e8);
  kit.add('Spine2', 'fab', tf(new THREE.SphereGeometry(0.02, 8, 6), [0, 1.7, bz - 0.025]), 0xf2f2f2);
  for (const s of [-1, 1]) {
    kit.add('Spine2', 'hard', tf(new THREE.SphereGeometry(0.0075, 8, 6), [s * 0.024, 1.622, bz + 0.07]), 0x101010);
    kit.add('Spine2', 'fab', tf(new THREE.CapsuleGeometry(0.022, 0.09, 3, 8), [s * 0.1, 1.47, bz + 0.05], [1.0, 0, s * 0.5]), 0xf2b8c8);
    kit.add('Spine2', 'fab', tf(new THREE.CapsuleGeometry(0.024, 0.08, 3, 8), [s * 0.16, 1.24, bz + 0.07], [0.6, 0, s * 0.9]), 0xf2b8c8);
    kit.add('Spine2', 'skin', tf(new THREE.SphereGeometry(0.02, 8, 6), [s * 0.2, 1.2, bz + 0.1]), 0xf2cdb0);
  }
}

// ---------------------------------------------------------------- ストック

let poleGeo: THREE.BufferGeometry | null = null;
/** ストック 1 本（握りの上が原点、-Y へ 1.1 m） */
export function poleGeometry() {
  if (poleGeo) return poleGeo;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number) => parts.push(prep(g, c));
  add(tf(new THREE.CylinderGeometry(0.0165, 0.014, 0.13, 10), [0, -0.065, 0]), 0x1c1d20);
  add(tf(new THREE.CylinderGeometry(0.013, 0.0165, 0.018, 10), [0, -0.005, 0]), 0x30333a);
  add(tf(new THREE.TorusGeometry(0.03, 0.0035, 4, 12), [0, -0.035, 0.0], [0, Math.PI / 2, 0], [1, 1.6, 1]), 0x202024);
  add(tf(new THREE.CylinderGeometry(0.0095, 0.0095, 0.47, 8), [0, -0.365, 0]), 0x3f6f9f);
  add(tf(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 8), [0, -0.6, 0]), 0x18191b);
  add(tf(new THREE.CylinderGeometry(0.0075, 0.0075, 0.46, 8), [0, -0.845, 0]), 0xb4b8bc);
  add(tf(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12), [0, -1.04, 0]), 0x18191b);
  add(tf(new THREE.ConeGeometry(0.0065, 0.035, 6), [0, -1.085, 0], [Math.PI, 0, 0]), 0x303236);
  poleGeo = mergeGeometries(parts, false)!;
  return poleGeo;
}
export const POLE_LEN = 1.1;

/** まとめた形を骨にくっつける。作ったもの（あとで捨てる）を返す */
export function buildKit(kit: Kit, bones: Record<string, THREE.Bone>, bindInv: Record<string, THREE.Matrix4>, glow: THREE.Material) {
  const meshes: THREE.Mesh[] = [];
  for (const g of kit.groups.values()) {
    const merged = mergeGeometries(g.geos, false);
    for (const x of g.geos) x.dispose();
    if (!merged) continue;
    merged.applyMatrix4(bindInv[g.bone]);
    const mat = g.cls === 'glow' ? glow : gearMaterial(g.cls, g.color);
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = g.cls !== 'glow';
    m.frustumCulled = false;
    bones[g.bone].add(m);
    meshes.push(m);
  }
  return meshes;
}
