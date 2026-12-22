// 人が身につける物の形：帽子とヘルメット・ヘッドランプ・ザック（肩ベルト・腰ベルト）・
// ストック・ピッケル・マット・ベビーキャリア・ギプス。
// 形は基準の人形の元の姿勢（T 字・+Z が前・メートル）で作り、人ごとに測った体形（Fit）でその人の座標へ移して、
// 骨ごと・材質ごとに 1 つにまとめて骨にくっつける。
// 肩ベルトや腰ベルトは、その人の体の三角形へ光線を当てて表面に沿わせる
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { patchMaterial } from './shared.ts';
import type { HeadKind } from '../sim/chara.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hashf = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// ---------------------------------------------------------------- 体の形（光線を当てる）

export interface BodyData {
  /** 三角形ごとの 3 頂点（9 個ずつ・元の姿勢の座標） */
  tri: Float32Array;
  head: Int32Array;
  torso: Int32Array;
  all: Int32Array;
}

/** 三角形の部位：0 肌・体 1 上着 2 ズボン 3 靴 4 髪 5 目 6 その他 */
export function makeBodyData(tri: Float32Array, part: Uint8Array, lm: { hips: number; neck: number; arm: number; top: number }): BodyData {
  const head: number[] = [], torso: number[] = [], all: number[] = [];
  const hw = 0.6 * (lm.top - lm.neck);
  for (let t = 0; t < tri.length / 9; t++) {
    const b = t * 9;
    const ymin = Math.min(tri[b + 1], tri[b + 4], tri[b + 7]), ymax = Math.max(tri[b + 1], tri[b + 4], tri[b + 7]);
    const xmax = Math.max(Math.abs(tri[b]), Math.abs(tri[b + 3]), Math.abs(tri[b + 6]));
    all.push(t);
    if (ymin > lm.neck + 0.02 && xmax < hw) head.push(t);
    if (ymax > lm.hips - 0.2 && ymin < lm.neck + 0.15 && xmax < 2 * lm.arm && part[t] !== 4 && part[t] !== 5) torso.push(t);
  }
  return { tri, head: new Int32Array(head), torso: new Int32Array(torso), all: new Int32Array(all) };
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

/**
 * 体形に合わせる：装備の形は基準の人形（身長 1.8 m ほど・頭のてっぺん 1.806 m）の座標で作ってあるので、
 * 人ごとに胴（ザック）と頭（帽子・ランプ）の寸法を測り、基準から人の座標へ直す行列を作る
 */
const REF = {
  hips: 1.040, neck: 1.500, head: 1.596, arm: 0.152, top: 1.8056,
  hSide: 0.0879, hFront: 0.1264, hBack: -0.1205,
  /** 背中（肩甲骨のあたり）とおしりのいちばん後ろ */
  upper: -0.1262, butt: -0.1437,
};

/** 基準の頭蓋の半径（頭の中心 (0, 1.675, 0.0035) から。帽子はこれより外に作ってある） */
const SKULL = V(0.097, 0.142, 0.133);

export interface Fit {
  key: string;
  body: BodyData;
  /** 基準の胴の座標 → この人の座標 */
  torso: THREE.Matrix4;
  /** 基準の頭の座標 → この人の座標 */
  head: THREE.Matrix4;
  /** 骨の元の位置 */
  bone: Record<string, THREE.Vector3>;
  /** 基準の高さ → この人の高さ（胴） */
  ty(y: number): number;
}

export function makeFit(key: string, tri: Float32Array, part: Uint8Array, bone: Record<string, THREE.Vector3>): Fit {
  const hips = bone.Hips.y, neck = bone.Neck.y, arm = Math.abs(bone.LeftArm.x), hy = bone.Head.y;
  const top0 = bone.HeadTop_End?.y ?? hy + 0.2;
  const body = makeBodyData(tri, part, { hips, neck, arm, top: top0 });
  const cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  // 胴
  const sy = cl((neck - hips) / (REF.neck - REF.hips), 0.6, 1.4);
  const sx = cl(arm / REF.arm, 0.75, 1.35);
  const ty = (y: number) => hips + (y - REF.hips) * sy;
  const back = (ys: number[]) => {
    let m = Infinity;
    for (const y of ys) { const h = hit(body, body.torso, V(0, ty(y), -2), V(0, 0, 1)); if (h) m = Math.min(m, h.p.z); }
    return m;
  };
  const upper = back([1.25, 1.3, 1.35, 1.4, 1.42]), butt = back([0.96, 0.98, 1.0, 1.02, 1.04]);
  let dz = Math.min(upper - REF.upper, butt - REF.butt);
  if (!Number.isFinite(dz)) dz = 0;
  const torso = new THREE.Matrix4().set(sx, 0, 0, 0, 0, sy, 0, hips - REF.hips * sy, 0, 0, 1, dz, 0, 0, 0, 1);
  // 頭（髪・かぶり物を含む）
  const cz0 = bone.Head.z + 0.0135, cx = bone.Head.x;
  const th = hit(body, body.head, V(cx, hy + 2, cz0), V(0, -1, 0));
  const top = th ? th.p.y : top0;
  const syh = cl((top - hy) / (REF.top - REF.head), 0.7, 2.2);
  const yc = hy + (1.70 - REF.head) * syh;
  const r = hit(body, body.head, V(cx + 2, yc, cz0), V(-1, 0, 0)), l = hit(body, body.head, V(cx - 2, yc, cz0), V(1, 0, 0));
  const f = hit(body, body.head, V(cx, yc, 2), V(0, 0, -1)), b = hit(body, body.head, V(cx, yc, -2), V(0, 0, 1));
  const side = r && l ? (r.p.x - l.p.x) / 2 : REF.hSide * syh;
  const sxh = cl(side / REF.hSide, 0.7, 2.4);
  const front = f ? f.p.z : cz0 + REF.hFront * sxh, bk = b ? b.p.z : cz0 + REF.hBack * sxh;
  const szh = cl((front - bk) / (REF.hFront - REF.hBack), sxh * 0.85, sxh * 1.3);
  const mid = (front + bk) / 2, rmid = (REF.hFront + REF.hBack) / 2;
  const head = new THREE.Matrix4().set(sxh, 0, 0, cx, 0, syh, 0, hy - REF.head * syh, 0, 0, szh, mid - rmid * szh, 0, 0, 0, 1);
  // 頭の上半分が、基準の頭蓋（少しゆとりのある楕円体）に収まるように広げる（漫画のような大きな頭でも帽子からはみ出さない）
  {
    const inv = head.clone().invert();
    const q = new THREE.Vector3();
    let e = 0;
    for (let i = 0; i < body.head.length; i++) {
      const t = body.head[i];
      if (part[t] === 4) continue;
      for (let j = 0; j < 9; j += 3) {
        q.set(tri[t * 9 + j], tri[t * 9 + j + 1], tri[t * 9 + j + 2]).applyMatrix4(inv);
        // ヘルメットのふちより上（顔・耳は除く）
        if (q.y < 1.722 - 0.07 * sm(0.4, 2.6, Math.abs(Math.atan2(q.x, q.z - 0.0035)))) continue;
        e = Math.max(e, Math.hypot(q.x / SKULL.x, (q.y - 1.675) / SKULL.y, (q.z - 0.0035) / SKULL.z));
      }
    }
    const k = Math.min(1.35, Math.max(1, e));
    if (k > 1) {
      const c = V(0, 1.675, 0.0035);
      head.multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    }
  }
  return { key, body, torso, head, bone, ty };
}

/** 上着の表面から少し浮かせる */
function wearSurface(p: THREE.Vector3, n: THREE.Vector3) {
  return p.clone().addScaledVector(n, 0.008);
}

/** 体の表面に沿う点の列（向きつき） */
function surfacePath(bd: BodyData, rays: { o: THREE.Vector3; d: THREE.Vector3 }[]) {
  const out: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  for (const r of rays) {
    const h = hit(bd, bd.torso, r.o, r.d);
    if (h) out.push({ p: wearSurface(h.p, h.n), n: h.n });
  }
  return out;
}

// ---------------------------------------------------------------- 形をまとめる

export type GearCls = 'fab' | 'hard' | 'skin' | 'glow';
type ColorFn = (p: THREE.Vector3) => number | THREE.Color;

const tmpC = new THREE.Color();
function prep(g: THREE.BufferGeometry, color: number | THREE.Color | ColorFn) {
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
  return g;
}

/** 平行移動・回転・拡大をまとめて当てる */
function tf(g: THREE.BufferGeometry, p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) {
  g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
  return g;
}

export class Kit {
  groups = new Map<string, { bone: string; cls: GearCls; color: number; geos: THREE.BufferGeometry[] }>();
  /** 基準の座標で作った形を、この人の座標へ直す行列（null ならそのまま） */
  xf: THREE.Matrix4 | null = null;
  add(bone: string, cls: GearCls, g: THREE.BufferGeometry, color: number | THREE.Color | ColorFn, clsColor = 0) {
    const key = `${bone}|${cls}|${clsColor}`;
    let e = this.groups.get(key);
    if (!e) { e = { bone, cls, color: clsColor, geos: [] }; this.groups.set(key, e); }
    // 色は基準の座標で決めてから、形を移す
    const pg = prep(g, color);
    if (this.xf) pg.applyMatrix4(this.xf);
    e.geos.push(pg);
  }
}

// ---------------------------------------------------------------- 材質

const mats = new Map<string, THREE.Material>();
export function gearMaterial(cls: GearCls, color = 0): THREE.Material {
  const key = `${cls}${cls === 'skin' ? color : ''}`;
  let m = mats.get(key);
  if (m) return m;
  if (cls === 'fab') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { key: 'g-fab' });
  } else if (cls === 'hard') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }), { key: 'g-hard' });
  } else if (cls === 'skin') {
    m = patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), { key: 'g-skin' });
  } else {
    m = new THREE.MeshBasicMaterial({ vertexColors: true });
  }
  mats.set(key, m);
  return m;
}

// ---------------------------------------------------------------- 頭のまわり

export type { HeadKind };

/** かぶり物の下のふち：正面の高さ・後ろへの下がり幅・下がり始める角度（基準の頭の座標）。null は頭を覆わない */
export function rimParams(k: HeadKind): [number, number, number] | null {
  switch (k) {
    case 'helmet': return [1.712, 0.07, 0.4];
    case 'knit': return [1.70, 0.075, 0.5];
    case 'cap': return [1.712, 0.04, 0.5];
    case 'brim': return [1.706, 0.012, 0.5];
    case 'tophat': return [1.72, 0.012, 0.5];
    default: return null;
  }
}

/** かぶり物の下のふち（前からの角度 → 高さ）。null は頭を覆わない */
export function rimOf(k: HeadKind): ((at: number) => number) | null {
  const r = rimParams(k);
  return r ? (at) => r[0] - r[1] * sm(r[2], 2.6, at) : null;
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

/** サングラス・ゴーグル（基準の頭の座標）。ゴーグルの帯はヘルメットの上にもかける */
export function addEyewear(kit: Kit, kind: 'sun' | 'goggles', overHelmet: boolean) {
  if (kind === 'sun') {
    const frame = 0x1a1a1c;
    for (const s of [-1, 1]) {
      const lens = new RoundedBoxGeometry(0.046, 0.03, 0.006, 2, 0.008);
      kit.add('Head', 'hard', tf(lens, [s * 0.034, 1.659, 0.131], [0.08, s * 0.28, 0]), 0x23262e);
      // つる（耳まで）
      kit.add('Head', 'hard', tf(new THREE.BoxGeometry(0.004, 0.005, 0.11), [s * 0.071, 1.664, 0.072], [0, s * 0.18, 0]), frame);
    }
    kit.add('Head', 'hard', tf(new THREE.BoxGeometry(0.02, 0.005, 0.005), [0, 1.668, 0.139]), frame);
    return;
  }
  // ゴーグル：顔の前に回り込む大きなレンズと枠、頭の後ろへ回るゴムの帯
  const seg = 18, pos: number[] = [], idx: number[] = [];
  const ry = 1.66, hh = 0.03;
  for (let u = 0; u <= seg; u++) {
    const th = -0.95 + (1.9 * u) / seg;
    const x = Math.sin(th) * 0.104, z = 0.012 + Math.cos(th) * 0.135;
    pos.push(x, ry - hh, z, x, ry + hh, z);
  }
  for (let u = 0; u < seg; u++) { const a = u * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const lens = new THREE.BufferGeometry();
  lens.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lens.setIndex(idx);
  lens.computeVertexNormals();
  kit.add('Head', 'hard', lens, (p) => (p.y > ry + 0.012 ? 0xe07a20 : p.y < ry - 0.012 ? 0x8a4ab8 : 0xd0582c));
  // 枠（上下のふち）
  for (const dy of [-hh, hh]) {
    const pts: THREE.Vector3[] = [];
    for (let u = 0; u <= 12; u++) { const th = -1.0 + (2.0 * u) / 12; pts.push(V(Math.sin(th) * 0.106, ry + dy, 0.012 + Math.cos(th) * 0.137)); }
    kit.add('Head', 'fab', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.006, 5, false), 0x1c1d20);
  }
  const strap = overHelmet ? bandGeometry(1.7, 0.123, 0.156, -0.002, 0.034, 0.03) : bandGeometry(1.672, 0.103, 0.14, 0.0035, 0.034, 0.02);
  kit.add('Head', 'fab', strap, (p) => (p.z > 0.06 ? 0x1c1d20 : 0x2a2c30));
}

/** アイゼン（12 本爪）：靴の底の枠と、下と前に出る爪。元の姿勢の足の座標で作る */
export function addCrampons(kit: Kit, fit: Fit) {
  kit.xf = null;
  for (const side of ['Left', 'Right'] as const) {
    const ankle = fit.bone[`${side}Foot`], toe = fit.bone[`${side}ToeBase`] ?? fit.bone[`${side}Foot`]?.clone().add(V(0, -0.06, 0.12));
    if (!ankle || !toe) continue;
    const heelZ = ankle.z - 0.07, toeZ = toe.z + 0.075, x = (ankle.x + toe.x) / 2, y = 0.012;
    const L = toeZ - heelZ;
    // 枠（前と後ろの板、つなぐ棒）
    kit.add(`${side}Foot`, 'hard', tf(new THREE.BoxGeometry(0.085, 0.006, L * 0.38), [x, y, heelZ + L * 0.19]), 0x9ea4aa);
    kit.add(`${side}Foot`, 'hard', tf(new THREE.BoxGeometry(0.09, 0.006, L * 0.45), [x, y, toeZ - L * 0.225]), 0x9ea4aa);
    kit.add(`${side}Foot`, 'hard', tf(new THREE.BoxGeometry(0.012, 0.006, L * 0.3), [x, y + 0.002, heelZ + L * 0.5]), 0x9ea4aa);
    // ひも（足首に回す赤いベルト）
    kit.add(`${side}Foot`, 'fab', tf(new THREE.TorusGeometry(0.06, 0.007, 4, 14), [ankle.x, ankle.y - 0.02, ankle.z + 0.005], [Math.PI / 2, 0, 0], [0.8, 1, 1.1]), 0xc02828);
    // 下向きの爪 10 本と、前向きの爪 2 本
    const spikes: [number, number][] = [[-0.035, 0.05], [0.035, 0.05], [-0.035, 0.2], [0.035, 0.2], [-0.04, 0.55], [0.04, 0.55], [-0.04, 0.72], [0.04, 0.72], [-0.038, 0.87], [0.038, 0.87]];
    for (const [ox, f] of spikes) kit.add(`${side}Foot`, 'hard', tf(new THREE.ConeGeometry(0.007, 0.035, 4), [x + ox, y - 0.02, heelZ + L * f], [Math.PI, 0, 0]), 0xb8bec4);
    for (const ox of [-0.018, 0.018]) kit.add(`${side}Foot`, 'hard', tf(new THREE.ConeGeometry(0.007, 0.04, 4), [x + ox, y - 0.002, toeZ + 0.016], [Math.PI / 2, 0, 0]), 0xb8bec4);
  }
}

/** 手に持つピッケル：頭を手のひらで握り、柄は腕の先（下）へ。元の姿勢は手のひらが下・指が外 */
export function addIceAxe(kit: Kit, fit: Fit) {
  kit.xf = null;
  const hand = fit.bone.RightHand, mid = fit.bone.RightHandMiddle1;
  if (!hand) return;
  const out = mid ? Math.sign(mid.x - hand.x) || -1 : -1;
  const c = hand.clone().lerp(mid ?? hand, 0.7).add(V(0, -0.03, 0));
  // 柄（指の先の向きへ 0.6 m）
  kit.add('RightHand', 'hard', tf(new THREE.CylinderGeometry(0.013, 0.012, 0.6, 8), [c.x + out * 0.3, c.y, c.z], [0, 0, Math.PI / 2]), (p) => (Math.abs(p.x - c.x) > 0.45 ? 0x1c1e22 : 0x2a5aa8));
  kit.add('RightHand', 'hard', tf(new THREE.ConeGeometry(0.012, 0.05, 6), [c.x + out * 0.625, c.y, c.z], [0, 0, -out * Math.PI / 2]), 0x9aa0a6);
  // 頭：前へピック、後ろへブレード（手のひらの中）
  const pick = new THREE.BoxGeometry(0.022, 0.016, 0.28);
  const pp = pick.attributes.position;
  for (let i = 0; i < pp.count; i++) { const zz = pp.getZ(i); pp.setY(i, pp.getY(i) - 0.5 * zz * zz * (zz > 0 ? 1 : 0.15)); }
  pick.computeVertexNormals();
  kit.add('RightHand', 'hard', tf(pick, [c.x, c.y, c.z + 0.03]), 0xa8acb0);
}

/** 胸に下げた一眼カメラ（基準の胴の座標） */
export function addCamera(kit: Kit, fit: Fit) {
  kit.xf = fit.torso;
  const z = 0.135, y = 1.24;
  kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.13, 0.09, 0.07, 2, 0.012), [0, y, z + 0.02]), 0x1a1b1e);
  kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.034, 0.036, 0.08, 14), [0.01, y - 0.005, z + 0.09], [Math.PI / 2, 0, 0]), 0x26282c);
  kit.add('Spine2', 'hard', tf(new THREE.CircleGeometry(0.026, 14), [0.01, y - 0.005, z + 0.131]), 0x3a4a70);
  kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.05, 0.03, 0.04, 2, 0.006), [0, y + 0.055, z + 0.01]), 0x1a1b1e);
  // 首にかけたストラップ
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([V(s * 0.06, y + 0.03, z + 0.03), V(s * 0.09, 1.36, 0.1), V(s * 0.085, 1.47, 0.04), V(s * 0.06, 1.52, -0.02)]);
    kit.add('Spine2', 'fab', new THREE.TubeGeometry(curve, 10, 0.006, 4, false), 0x202020);
  }
  kit.xf = null;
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
  belly: boolean;
  /** かぶっていないヘルメットをザックにかける（色） */
  helmet?: number;
  /** 害獣対策の道具（腰・胸・ザックの横に見える物） */
  extras?: string[];
  /** ザックの上に巻いたロープ */
  rope?: boolean;
  /** 歩荷の背負子（木の枠に、ビールの箱・段ボール・ガスボンベを高く積む） */
  porter?: boolean;
}

/** ザックの外にかけたヘルメット（丸い面を後ろへ） */
function hungHelmet(kit: Kit, color: number, x: number, y: number, z: number) {
  // 実物の大きさ（幅 21 cm・長さ 26 cm ほど）。ザックの外に、頭の側を外に向けてかける
  const g = new THREE.SphereGeometry(0.112, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.92, 0.9, 1.14);
  kit.add('Spine2', 'hard', tf(g, [x, y, z], [-Math.PI / 2, 0, 0]), (p) => (Math.abs(p.z - z) < 0.012 ? 0x26282b : color));
  // かけるひも（カラビナ）
  kit.add('Spine2', 'hard', tf(new THREE.TorusGeometry(0.016, 0.0035, 5, 12), [x, y + 0.115, z + 0.02], [0, Math.PI / 2, 0]), 0x9aa0a6);
}

/** 腰・胸の害獣対策の道具（胴の基準の座標） */
function addExtras(kit: Kit, fit: Fit, extras: string[], packW: number, packTop: number, packZ: number) {
  const prev = kit.xf;
  kit.xf = fit.torso;
  if (extras.includes('flag')) {
    // ツアーの旗：ザックの横から立てた細い棒と、三角の小旗（文字なし）
    kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.005, 0.006, 1.05, 6), [0.14, 1.72, packZ]), 0xdadada);
    kit.add('Spine2', 'fab', tf(new THREE.CylinderGeometry(0.15, 0.15, 0.006, 3).scale(1, 1, 0.7), [0.24, 2.14, packZ], [Math.PI / 2, 0, -Math.PI / 2]), 0xf0c020);
  }
  if (extras.includes('spray')) {
    // クマ撃退スプレー：左の腰のホルスター
    kit.add('Hips', 'fab', tf(new RoundedBoxGeometry(0.068, 0.15, 0.06, 2, 0.015), [0.175, 1.0, 0.03], [0, 0, 0.12]), 0x1c1d20);
    kit.add('Hips', 'hard', tf(new THREE.CylinderGeometry(0.027, 0.027, 0.07, 12), [0.18, 1.105, 0.03], [0, 0, 0.12]), 0xe86a1a);
    kit.add('Hips', 'hard', tf(new THREE.BoxGeometry(0.03, 0.02, 0.04), [0.183, 1.15, 0.03], [0, 0, 0.12]), 0x111111);
  }
  if (extras.includes('nata')) {
    // 鉈：右の腰の木の鞘
    kit.add('Hips', 'hard', tf(new RoundedBoxGeometry(0.06, 0.26, 0.022, 2, 0.008), [-0.185, 0.93, -0.03], [0, 0, -0.18]), 0x6a4426);
    kit.add('Hips', 'hard', tf(new THREE.CylinderGeometry(0.016, 0.018, 0.12, 8), [-0.165, 1.11, -0.03], [0, 0, -0.18]), 0x2a1a10);
  }
  if (extras.includes('whistle')) {
    kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.045, 0.016, 0.016, 2, 0.006), [0.11, 1.36, 0.12]), 0xf05a1a);
  }
  if (extras.includes('bell')) {
    // 熊鈴：腰ベルトの左後ろ
    kit.add('Hips', 'hard', tf(new THREE.SphereGeometry(0.02, 10, 8), [0.16, 0.95, -0.1]), 0xd4af37);
    kit.add('Hips', 'hard', tf(new THREE.TorusGeometry(0.008, 0.002, 4, 8), [0.16, 0.975, -0.1]), 0x8a7a40);
  }
  if (extras.includes('rifle') && packW > 0) {
    // 猟銃：ザックの左横に縛る（銃口は上）
    const x = packW / 2 + 0.05, zc = packZ;
    kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.011, 0.012, 0.62, 8), [x, packTop - 0.05, zc], [0.12, 0, 0]), 0x1c1d20);
    kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.045, 0.36, 0.08, 2, 0.015), [x, packTop - 0.52, zc - 0.03], [0.12, 0, 0]), 0x5a3a22);
  }
  kit.xf = prev;
}

const strapCache = new Map<string, { pts: THREE.Vector3[]; nrm: THREE.Vector3[] }>();

/** 基準の座標の点を、この人の胴の座標へ */
const mp = (fit: Fit, x: number, y: number, z: number) => V(x, y, z).applyMatrix4(fit.torso);

function shoulderPath(fit: Fit, side: number, vest: boolean) {
  const key = `${fit.key}|${side}|${vest}`;
  const c = strapCache.get(key);
  if (c) return c;
  const rays: { o: THREE.Vector3; d: THREE.Vector3 }[] = [];
  const xs = 0.102 * side;
  for (const y of [1.36, 1.42]) rays.push({ o: mp(fit, xs, y, -1), d: V(0, 0, 1) });
  const ctr = mp(fit, xs, 1.36, -0.015);
  for (const ph of [-55, -30, -8, 14, 36]) {
    const r = (ph * Math.PI) / 180;
    const d = V(0, Math.cos(r), Math.sin(r));
    rays.push({ o: ctr.clone().addScaledVector(d, 0.6), d: d.clone().negate() });
  }
  const ys = vest ? [1.38, 1.32, 1.26, 1.2, 1.14] : [1.38, 1.32, 1.26, 1.2, 1.14, 1.09];
  for (const y of ys) {
    const x = side * (0.104 + (1.38 - y) * 0.08);
    rays.push({ o: mp(fit, x, y, 1), d: V(0, 0, -1) });
  }
  const path = surfacePath(fit.body, rays);
  const r = path.length >= 2 ? resample(path, 26) : { pts: [mp(fit, xs, 1.42, -0.13), mp(fit, xs, 1.1, 0.12)], nrm: [V(0, 0, -1), V(0, 0, 1)] };
  strapCache.set(key, r);
  return r;
}

function hipPath(fit: Fit, y: number, from: number, to: number) {
  const key = `${fit.key}|hip|${y}|${from}|${to}`;
  const c = strapCache.get(key);
  if (c) return c;
  const rays: { o: THREE.Vector3; d: THREE.Vector3 }[] = [];
  const ctr = mp(fit, 0, y, -0.005);
  for (let i = 0; i <= 16; i++) {
    const th = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
    const d = V(Math.sin(th), 0, Math.cos(th));
    rays.push({ o: ctr.clone().addScaledVector(d, 0.6), d: d.clone().negate() });
  }
  const path = surfacePath(fit.body, rays);
  const r = path.length >= 2 ? resample(path, 30) : null;
  strapCache.set(key, r!);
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

export function addPack(kit: Kit, fit: Fit, o: PackOpts) {
  if (o.liters <= 0 && !o.baby) {
    if (o.extras?.length) addExtras(kit, fit, o.extras, 0, 0, 0);
    return;
  }
  kit.xf = null;
  const base = new THREE.Color(o.color);
  const dark = new THREE.Color(0x2a2c30);
  const meshC = new THREE.Color(0x33373c);
  const strapC = base.clone().multiplyScalar(0.45).lerp(dark, 0.4);
  const zf = -0.152;
  const vest = !o.baby && o.liters <= 20;
  // 肩ベルト・胸のベルト
  const sw = vest ? 0.062 : 0.056;
  for (const side of [-1, 1]) {
    const sp = shoulderPath(fit, side, vest);
    kit.add('Spine2', 'fab', strapGeometry(sp.pts, sp.nrm, (t) => sw * (1 - 0.25 * sm(0.85, 1, t)), (t) => (vest ? 0.006 : 0.014) * (1 - 0.6 * sm(0.88, 1, t))), (p) => (p.z > 0.05 && Math.abs(Math.abs(p.x) - 0.11) < 0.004 ? dark : strapC));
  }
  {
    const L = shoulderPath(fit, 1, vest), R = shoulderPath(fit, -1, vest);
    const ys = fit.ty(1.31);
    const pick = (s: typeof L) => s.pts.reduce((b, p) => (Math.abs(p.y - ys) < Math.abs(b.y - ys) && p.z > 0 ? p : b), s.pts[s.pts.length - 1]);
    const a = pick(L), b = pick(R);
    const zc = Math.max(a.z, b.z) + 0.016;
    const pts = [V(a.x, ys, zc), V((a.x + b.x) / 2, ys + 0.002, zc + 0.008), V(b.x, ys, zc)];
    const nrm = pts.map(() => V(0, 0, 1));
    const sr = resample(pts.map((p, i) => ({ p, n: nrm[i] })), 8);
    kit.add('Spine2', 'fab', strapGeometry(sr.pts, sr.nrm, () => 0.017, () => 0.004), dark);
    kit.add('Spine2', 'hard', tf(new RoundedBoxGeometry(0.034, 0.024, 0.01, 2, 0.004), [(a.x + b.x) / 2, ys + 0.002, zc + 0.013]), 0x18191b);
  }
  if (vest) {
    // ランニング用ベスト：小さな背中の袋と、胸のボトル
    kit.xf = fit.torso;
    kit.add('Spine2', 'fab', packBody(0.25, 0.32, 0.075, 0.02, 0, 1.3, zf - 0.0375), (p) => (p.z > zf - 0.006 ? meshC : base));
    for (let i = 0; i < 4; i++) {
      const y = 1.2 + i * 0.06;
      const cord = new THREE.CatmullRomCurve3([V(-0.09, y, zf - 0.09), V(0, y + 0.03, zf - 0.1), V(0.09, y, zf - 0.09)]);
      kit.add('Spine2', 'fab', new THREE.TubeGeometry(cord, 8, 0.0025, 4, false), 0x111111);
    }
    kit.xf = null;
    const yb = fit.ty(1.25);
    for (const s of [-1, 1]) {
      const sp = shoulderPath(fit, s, vest);
      const at = sp.pts.reduce((b, p) => (p.z > 0 && Math.abs(p.y - yb) < Math.abs(b.y - yb) ? p : b), sp.pts[sp.pts.length - 1]);
      const fl = new THREE.CapsuleGeometry(0.026, 0.07, 4, 10);
      kit.add('Spine2', 'hard', tf(fl, [at.x, at.y, at.z + 0.04]), 0xd6e4ec);
      kit.add('Spine2', 'hard', tf(new THREE.CylinderGeometry(0.009, 0.011, 0.03, 8), [at.x, at.y + 0.075, at.z + 0.04]), 0x202428);
    }
    kit.xf = fit.torso;
    if (o.helmet !== undefined) hungHelmet(kit, o.helmet, 0, 1.28, zf - 0.17);
    if (o.extras?.length) addExtras(kit, fit, o.extras, 0.25, 1.46, zf - 0.04);
    return;
  }
  // 腰ベルト（横はクッション、前は細いベルトとバックル）
  const hp = o.belly ? null : hipPath(fit, 1.0, -150, 150);
  if (hp) {
    const daypack = o.liters < 35 && !o.baby;
    kit.add('Hips', 'fab', strapGeometry(hp.pts, hp.nrm,
      (t) => { const a = Math.abs(t - 0.5) * 300; return daypack ? 0.024 : 0.024 + 0.066 * sm(48, 70, a); },
      (t) => { const a = Math.abs(t - 0.5) * 300; return daypack ? 0.004 : 0.004 + 0.014 * sm(48, 70, a); }), (p) => (p.z < -0.06 ? strapC : p.z > 0.05 ? dark : strapC));
    const fr = hp.pts[Math.floor(hp.pts.length / 2)];
    kit.add('Hips', 'hard', tf(new RoundedBoxGeometry(0.05, 0.03, 0.012, 2, 0.005), [fr.x, fr.y, fr.z + 0.014]), 0x18191b);
  }
  // ここからは形の決まった物：基準の座標で作って移す
  kit.xf = fit.torso;
  // 腰の当て物（背中のくぼみを埋める）
  kit.add('Spine', 'fab', tf(new RoundedBoxGeometry(0.22, 0.15, 0.06, 2, 0.02), [0, 1.11, -0.125]), dark);
  if (o.porter) {
    addPorterLoad(kit, zf);
    return;
  }
  if (o.baby) {
    addBabyCarrier(kit, base, zf);
    if (o.extras?.length) addExtras(kit, fit, o.extras.filter((e) => e !== 'rifle'), 0, 0, 0);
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
  // ロープ：輪にまとめて雨蓋の上に縛る
  if (o.rope) {
    const ry = y0 + h + (L >= 35 ? 0.05 : 0.025);
    for (let i = 0; i < 4; i++) {
      const rr = w * 0.36 + (i % 2) * 0.012;
      kit.add('Spine2', 'fab', tf(new THREE.TorusGeometry(rr, 0.011, 6, 24), [((i % 3) - 1) * 0.008, ry + i * 0.014, cz + (i % 2 ? 0.006 : -0.004)], [Math.PI / 2, 0, (i - 1.5) * 0.05], [1, 0.72, 1]), (p) => (Math.floor((Math.atan2(p.z - cz, p.x) + 4) * 9) % 3 === 0 ? 0xf0f0e8 : 0xc8282c));
    }
    kit.add('Spine2', 'fab', tf(new THREE.BoxGeometry(0.02, 0.07, w * 0.8), [0, ry + 0.02, cz]), dark);
  }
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
  // かぶっていないヘルメット：前のポケットの上にかける
  if (o.helmet !== undefined) hungHelmet(kit, o.helmet, 0, y0 + h * 0.62, outer(0.62) - 0.06);
  if (o.extras?.length) addExtras(kit, fit, o.extras, w, y0 + h, cz);
  // マット（テント泊・野宿）：ザックの下に横向き
  if (o.mat) {
    const mg = new THREE.CylinderGeometry(0.065, 0.065, w + 0.14, 16, 12);
    kit.add('Spine2', 'fab', tf(mg, [0, y0 - 0.06, cz - 0.01], [0, 0, Math.PI / 2]), (p) => (Math.floor((p.x + 1) * 22) % 2 ? 0xe2b81c : 0xb8b4a8));
    for (const s of [-1, 1]) kit.add('Spine2', 'fab', tf(new THREE.TorusGeometry(0.068, 0.004, 4, 16), [s * w * 0.3, y0 - 0.06, cz - 0.01], [0, Math.PI / 2, 0]), dark);
  }
}

/** 歩荷の背負子：木の枠と、ひもで縛った荷（ビールの箱・段ボール・米袋・ガスボンベ）。基準の胴の座標 */
function addPorterLoad(kit: Kit, zf: number) {
  const wood = 0x8a6238, rope = 0xd8c8a0;
  const x0 = 0.17, zb = zf - 0.02, y0 = 0.86, y1 = 2.05;
  // 枠：縦の 2 本・横木・下の台
  for (const s of [-1, 1]) kit.add('Spine2', 'hard', tf(new THREE.BoxGeometry(0.035, y1 - y0, 0.035), [s * x0, (y0 + y1) / 2, zb]), wood);
  for (const y of [1.05, 1.35, 1.65, 1.95]) kit.add('Spine2', 'hard', tf(new THREE.BoxGeometry(x0 * 2 + 0.03, 0.03, 0.025), [0, y, zb]), wood);
  kit.add('Spine2', 'hard', tf(new THREE.BoxGeometry(x0 * 2 + 0.06, 0.035, 0.36), [0, y0 + 0.02, zb - 0.17]), wood);
  for (const s of [-1, 1]) kit.add('Spine2', 'hard', tf(new THREE.BoxGeometry(0.03, 0.03, 0.4), [s * x0, y0 + 0.2, zb - 0.16], [0.75, 0, 0]), wood);
  // 荷：下からビールの箱 2 つ・段ボール・米袋、いちばん上にガスボンベ
  const box = (w: number, h: number, d: number, y: number, c: (p: THREE.Vector3) => number, r = 0) =>
    kit.add('Spine2', 'fab', tf(new RoundedBoxGeometry(w, h, d, 1, 0.01), [0, y + h / 2, zb - 0.03 - d / 2], [0, r, 0]), c);
  let y = y0 + 0.04;
  for (let i = 0; i < 2; i++) {
    const h = 0.24;
    const yb = y;
    // 缶ビールの箱：金色に、横に青い帯
    box(0.42, h, 0.3, y, (p) => (Math.abs(p.y - (yb + h * 0.55)) < 0.03 ? 0x1c3c8a : 0xd8b040), i * 0.04);
    y += h + 0.005;
  }
  box(0.44, 0.3, 0.34, y, (p) => (Math.abs(p.x) < 0.02 ? 0x8a6a40 : 0xb08a58));
  y += 0.305;
  // 米袋（白くて丸い）
  kit.add('Spine2', 'fab', tf(new THREE.CapsuleGeometry(0.11, 0.24, 4, 10), [0, y + 0.1, zb - 0.18], [0, 0, Math.PI / 2], [1, 0.9, 1.2]), (p) => (Math.abs(p.x) < 0.05 ? 0x3a7a3a : 0xf2f0ea));
  y += 0.2;
  // ガスボンベ（横に寝かせる）
  kit.add('Spine2', 'hard', tf(new THREE.CapsuleGeometry(0.09, 0.26, 4, 12), [0, y + 0.09, zb - 0.16], [0, 0, Math.PI / 2]), (p) => (Math.abs(p.x) > 0.2 ? 0x707478 : 0xc8c8c4));
  // 縛るひも
  for (const yy of [y0 + 0.17, y0 + 0.62, y0 + 0.95, y - 0.05]) kit.add('Spine2', 'fab', tf(new THREE.BoxGeometry(0.47, 0.016, 0.4), [0, yy, zb - 0.2]), rope);
  kit.add('Spine2', 'fab', tf(new THREE.BoxGeometry(0.02, y - y0, 0.39), [0.08, (y + y0) / 2, zb - 0.2]), rope);
}

/** 自撮り棒とスマートフォン（配信用）。右手で握り、指の先の向きへ伸ばす（元の姿勢は手のひらが下・指が外） */
export function addSelfieStick(kit: Kit, fit: Fit) {
  kit.xf = null;
  const hand = fit.bone.RightHand, mid = fit.bone.RightHandMiddle1;
  if (!hand) return;
  const out = mid ? Math.sign(mid.x - hand.x) || -1 : -1;
  const c = hand.clone().lerp(mid ?? hand, 0.7).add(V(0, -0.03, 0));
  // 柄は前（親指の向き）と上へ斜めに 0.75 m。先にスマートフォン（画面は自分のほう）
  const dir = V(out * 0.35, 0.35, 0.87).normalize();
  const len = 0.75;
  const mid2 = c.clone().addScaledVector(dir, len / 2);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
  const e = new THREE.Euler().setFromQuaternion(q);
  kit.add('RightHand', 'hard', tf(new THREE.CylinderGeometry(0.008, 0.012, len, 8), [mid2.x, mid2.y, mid2.z], [e.x, e.y, e.z]), (p) => (p.distanceTo(c) < 0.12 ? 0x1a1a1a : 0x9aa0a6));
  const tip = c.clone().addScaledVector(dir, len + 0.02);
  kit.add('RightHand', 'hard', tf(new RoundedBoxGeometry(0.075, 0.15, 0.012, 2, 0.006), [tip.x, tip.y, tip.z], [e.x, e.y, e.z]), 0x1c1c22);
  kit.add('RightHand', 'glow', tf(new THREE.CircleGeometry(0.008, 10), [tip.x, tip.y + 0.05, tip.z], [e.x, e.y, e.z]), 0xff3030);
}

/** ゴリラの頭：大きな頭と頭のてっぺんの盛り上がり、黒い顔・張り出した眉・低い鼻・小さな耳（基準の頭の座標。人の頭は描かずにこれをかぶせる） */
export function addGorillaHead(kit: Kit, fit: Fit, fur: number) {
  kit.xf = fit.head;
  const furC = new THREE.Color(fur), face = 0x45403c, dark = 0x1c1816;
  const furFn = (p: THREE.Vector3) => furC.clone().multiplyScalar(0.78 + 0.45 * hashf(p.x * 90, p.y * 90, p.z * 90));
  const ell = (r: [number, number, number], c: [number, number, number], col: number | ((p: THREE.Vector3) => THREE.Color), seg = 18) =>
    kit.add('Head', 'fab', tf(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), c, [0, 0, 0], r), col);
  ell([0.122, 0.13, 0.13], [0, 1.69, -0.012], furFn, 22);
  ell([0.05, 0.075, 0.105], [0, 1.79, -0.035], furFn);
  ell([0.128, 0.095, 0.11], [0, 1.59, 0.012], furFn);
  ell([0.15, 0.1, 0.13], [0, 1.49, -0.02], furFn);
  // 顔（毛のない黒い皮膚）
  ell([0.088, 0.1, 0.06], [0, 1.635, 0.083], face);
  ell([0.085, 0.058, 0.062], [0, 1.585, 0.105], face);
  kit.add('Head', 'fab', tf(new THREE.CapsuleGeometry(0.027, 0.12, 4, 10), [0, 1.706, 0.108], [0, 0, Math.PI / 2], [1, 1, 0.9]), 0x34302c);
  ell([0.046, 0.03, 0.022], [0, 1.626, 0.146], dark, 12);
  for (const sx of [-1, 1]) {
    ell([0.009, 0.007, 0.006], [sx * 0.017, 1.617, 0.165], 0x050505, 8);
    ell([0.0135, 0.0135, 0.0135], [sx * 0.037, 1.672, 0.118], 0x2a1608, 10);
    ell([0.004, 0.004, 0.004], [sx * 0.033, 1.676, 0.13], 0xd0c8c0, 6);
    ell([0.013, 0.024, 0.02], [sx * 0.123, 1.665, 0.0], face, 10);
  }
  kit.add('Head', 'fab', tf(new THREE.BoxGeometry(0.075, 0.005, 0.012), [0, 1.56, 0.162]), 0x0e0c0c);
  kit.xf = null;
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

// ---------------------------------------------------------------- 雨具（フードとザックカバー）

/** 雨具のフード（基準の頭の座標）。かぶり物の内側・髪の外側に入り、顔の前だけあける */
export function addHood(kit: Kit) {
  const prev = kit.xf;
  const c = V(0, 1.652, -0.008);
  const r = V(0.117, 0.15, 0.153);
  // 下のふち：おでこ（前）から、あご・首（横と後ろ）へ下がる
  const rim = (at: number) => 1.738 - 0.215 * sm(0.62, 1.4, at);
  kit.add('Head', 'fab', capGeometry(c, r, rim, 36, 12, (th, ph, v) => 0.006 * v * v), 0xffffff);
  // 顔のまわりの縁（ドローコード）
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const th = -1.45 + (i / 24) * 2.9;
    const y = rim(Math.abs(th));
    const ph = Math.acos(Math.max(-1, Math.min(1, (y - c.y) / r.y)));
    ring.push(V(c.x + Math.sin(ph) * Math.sin(th) * (r.x + 0.006), y, c.z + Math.sin(ph) * Math.cos(th) * (r.z + 0.006)));
  }
  kit.add('Head', 'fab', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring), 24, 0.006, 5, false), 0xffffff);
  kit.xf = prev;
}

/** ザックカバー：ザックを上からすっぽり包む（背中の側はあける）。日帰りの小さなベストには付けない */
export function addPackCover(kit: Kit, fit: Fit, liters: number, baby: boolean) {
  if (baby || liters <= 20) return;
  const prev = kit.xf;
  kit.xf = fit.torso;
  const zf = -0.152;
  const L = liters;
  const t = Math.min(1, Math.max(0, (L - 25) / 40));
  const h = 0.46 + 0.3 * t, w = 0.29 + 0.05 * t, d = 0.17 + 0.1 * t;
  const y0 = L < 35 ? 1.06 : 0.99;
  const cz = zf - d / 2;
  const bulge = 0.025 + 0.02 * t;
  const top = L >= 35 ? 0.06 : 0.025;
  const ch = h + top + 0.03;
  const g = packBody(w + 0.045, ch, d + 0.05, bulge + 0.012, 0, y0 - 0.03 + ch / 2, cz - 0.012);
  const p = g.attributes.position;
  // 背中の側はザックの中に引っこめる（見えない）。ふちは少し絞る
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (z > zf - 0.03) p.setZ(i, zf - 0.03 - (z - (zf - 0.03)) * 0.15);
  }
  g.computeVertexNormals();
  kit.add('Spine2', 'fab', g, 0xffffff);
  kit.xf = prev;
}

// ---------------------------------------------------------------- ギプス

/** 右のすねを包むギプス（元の姿勢の座標）。ひざから足首まで */
export function castGeometry(fit: Fit) {
  const knee = fit.bone.RightLeg, ankle = fit.bone.RightFoot;
  if (!knee || !ankle) return null;
  const axis = ankle.clone().sub(knee);
  const len = axis.length();
  axis.normalize();
  // すねの太さを測る（4 方向から光線を当てる）
  const rad = (t: number) => {
    const c = knee.clone().lerp(ankle, t);
    let r = 0;
    for (const d of [V(1, 0, 0), V(-1, 0, 0), V(0, 0, 1), V(0, 0, -1)]) {
      const h = hit(fit.body, fit.body.all, c.clone().addScaledVector(d, -0.3), d);
      if (h) r = Math.max(r, Math.min(0.12, h.p.distanceTo(c)));
    }
    return (r || 0.055) + 0.012;
  };
  const r0 = rad(0.18), r1 = rad(0.85);
  const g = new THREE.CylinderGeometry(r0, r1, len * 0.86, 16, 6, false);
  // 包帯の巻き目
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 1 + 0.035 * Math.max(0, Math.sin(y * 90));
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  g.translate(0, -len * 0.5, 0);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), axis)));
  g.translate(knee.x + axis.x * len * 0.02, knee.y + axis.y * len * 0.02, knee.z + axis.z * len * 0.02);
  return prep(g, 0xf0eee6);
}

// ---------------------------------------------------------------- ストック

const poleGeos = new Map<number, THREE.BufferGeometry>();
/** ストック 1 本（握りの上が原点、-Y へ 1.1 m） */
export function poleGeometry(color = 0x3f6f9f) {
  const hit = poleGeos.get(color);
  if (hit) return hit;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number) => parts.push(prep(g, c));
  add(tf(new THREE.CylinderGeometry(0.0165, 0.014, 0.13, 10), [0, -0.065, 0]), 0x1c1d20);
  add(tf(new THREE.CylinderGeometry(0.013, 0.0165, 0.018, 10), [0, -0.005, 0]), 0x30333a);
  add(tf(new THREE.TorusGeometry(0.03, 0.0035, 4, 12), [0, -0.035, 0.0], [0, Math.PI / 2, 0], [1, 1.6, 1]), 0x202024);
  add(tf(new THREE.CylinderGeometry(0.0095, 0.0095, 0.47, 8), [0, -0.365, 0]), color);
  add(tf(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 8), [0, -0.6, 0]), 0x18191b);
  add(tf(new THREE.CylinderGeometry(0.0075, 0.0075, 0.46, 8), [0, -0.845, 0]), 0xb4b8bc);
  add(tf(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12), [0, -1.04, 0]), 0x18191b);
  add(tf(new THREE.ConeGeometry(0.0065, 0.035, 6), [0, -1.085, 0], [Math.PI, 0, 0]), 0x303236);
  const g = mergeGeometries(parts, false)!;
  poleGeos.set(color, g);
  return g;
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
