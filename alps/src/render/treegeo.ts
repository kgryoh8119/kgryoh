// 木の形。種類ごとに、近くで使う細かい形（hi）と、遠くで使う軽い形（lo）を作る。
// どれも高さ 1・幅も木の高さを 1 とした大きさで作り、置くときに (高さ × 幅のゆらぎ, 高さ, 高さ × 幅のゆらぎ) で伸ばす。
// 色は頂点の色（明るさ）× 置くときの色。遠くの形は幹も同じ物に入れ、幹は暗くしておく（描く回数を減らすため）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../sim/noise.ts';
import { hash2 } from '../sim/trees.ts';
import { srgb } from './shared.ts';

export function colored(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const n = ng.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'color'].includes(k)) ng.deleteAttribute(k);
  return ng;
}

/** 下ほど暗く（木の内側の影）。y0〜y1 の高さで lo〜hi 倍 */
export function shadeByHeight(g: THREE.BufferGeometry, y0: number, y1: number, lo = 0.55, hi = 1.1) {
  const p = g.attributes.position, c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = lo + (hi - lo) * clamp((p.getY(i) - y0) / (y1 - y0), 0, 1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** 丸い塊：法線を中心からの向きにして、なめらかに見せる。lo なら八面体（三角形 8 枚） */
export function blob(r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, seed: number, lo = false) {
  const g = lo ? new THREE.OctahedronGeometry(r, 0) : new THREE.IcosahedronGeometry(r, 0);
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

const WHITE = srgb(255, 255, 255);
const gray = (k: number) => new THREE.Color(k, k, k);

/** 2 点を結ぶ枝（筒）。radial 面、根もと r0・先 r1 */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, radial: number, c: THREE.Color = WHITE) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(a.x, a.y, a.z);
  return colored(g, c);
}

/** 円錐の枝の段（針葉樹）。下の輪をぎざぎざにして少し垂らす */
function tier(r: number, h: number, y0: number, radial: number, seed: number, droop = 0.02) {
  const g = new THREE.ConeGeometry(r, h, radial, 1, true);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    if (p.getY(k) > -h / 2 + 1e-4) continue;
    const a = Math.atan2(p.getZ(k), p.getX(k));
    const j = 0.72 + 0.56 * hash2(Math.round(a * 10), seed, 81);
    p.setXYZ(k, p.getX(k) * j, p.getY(k) - droop * hash2(Math.round(a * 10), seed, 82), p.getZ(k) * j);
  }
  g.translate(0, y0 + h / 2, 0);
  g.computeVertexNormals();
  return colored(g, WHITE);
}

/** 幹（近くの木は別の物で描く。高さ 1、根もと半径 1） */
export function trunkGeo() {
  return colored(new THREE.CylinderGeometry(0.3, 1, 1, 6, 1, true).translate(0, 0.5, 0), WHITE);
}

// ---------------------------------------------------------------- シラビソ・オオシラビソ
/** 細くとがった円錐。段が密で、先が尖る */
export function firGeo(lo: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const n = lo ? 4 : 10, radial = lo ? 6 : 9;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const y0 = 0.16 + f * 0.76;
    const r = 0.165 * Math.pow(1 - f, 0.95) * (0.9 + 0.2 * hash2(i, 7, 80)) + 0.012;
    const h = lo ? 0.28 : 0.13;
    parts.push(tier(r, h, y0, radial, i, lo ? 0.01 : 0.025));
  }
  // 頂の芽（まっすぐ上へ）
  parts.push(colored(new THREE.ConeGeometry(0.02, 0.09, lo ? 3 : 5, 1, true).translate(0, 0.955, 0), WHITE));
  if (lo) parts.push(colored(new THREE.CylinderGeometry(0.006, 0.02, 0.25, 3, 1, true).translate(0, 0.125, 0), gray(0.45)));
  return shadeByHeight(mergeGeometries(parts), 0.15, 1.0, 0.5, 1.1);
}

// ---------------------------------------------------------------- スギ・ヒノキ（植林）
/** まっすぐな幹が見え、上半分に細くこんもりした枝ぶり。てっぺんは少し丸い */
export function sugiGeo(lo: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const n = lo ? 3 : 8, radial = lo ? 6 : 9;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const r = 0.125 * Math.pow(1 - f * 0.86, 0.8) * (0.85 + 0.3 * hash2(i, 9, 80));
    parts.push(tier(r, lo ? 0.27 : 0.16, 0.4 + f * 0.5, radial, 20 + i, lo ? 0.01 : 0.03));
  }
  if (lo) parts.push(colored(new THREE.CylinderGeometry(0.008, 0.016, 0.45, 3, 1, true).translate(0, 0.225, 0), srgb(150, 112, 88)));
  return shadeByHeight(mergeGeometries(parts), 0.35, 1.0, 0.5, 1.1);
}

// ---------------------------------------------------------------- コメツガ
/** 枝が横に張り、層が平たく重なる。てっぺんは丸く、少し傾く */
export function hemlockGeo(lo: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const n = lo ? 3 : 8;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const y = 0.24 + f * 0.64;
    const r = 0.2 * (1 - f * 0.72) * (0.85 + 0.3 * hash2(i, 3, 60));
    const ox = (hash2(i, 4, 60) - 0.5) * 0.06 + f * 0.03, oz = (hash2(i, 5, 60) - 0.5) * 0.06;
    parts.push(blob(r, 1.1, lo ? 0.75 : 0.62, 1, ox, y, oz, 40 + i, lo));
  }
  if (lo) parts.push(colored(new THREE.CylinderGeometry(0.008, 0.025, 0.3, 3, 1, true).translate(0, 0.15, 0), gray(0.45)));
  return shadeByHeight(mergeGeometries(parts), 0.2, 0.95, 0.5, 1.1);
}

// ---------------------------------------------------------------- カラマツ
/** 段の間があいて幹が見える、明るく軽い円錐。冬は葉が落ちて小枝だけ（bare） */
export function larchGeo(lo: boolean, bare = false) {
  const parts: THREE.BufferGeometry[] = [];
  if (bare) {
    // 幹＋横に出る細い枝
    parts.push(limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.022, 0.004, lo ? 3 : 5));
    const nb = lo ? 6 : 16;
    for (let i = 0; i < nb; i++) {
      const f = i / nb, y = 0.25 + f * 0.7, a = i * 2.4 + hash2(i, 1, 70);
      const len = 0.17 * (1 - f) + 0.03;
      parts.push(limb(new THREE.Vector3(0, y, 0), new THREE.Vector3(Math.cos(a) * len, y - 0.02, Math.sin(a) * len), 0.006, 0.002, 3));
    }
    return mergeGeometries(parts);
  }
  const n = lo ? 3 : 9, radial = lo ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const y0 = 0.28 + f * 0.64;
    const r = 0.15 * Math.pow(1 - f, 0.9) * (0.8 + 0.4 * hash2(i, 9, 70)) + 0.015;
    parts.push(tier(r, lo ? 0.22 : 0.13, y0, radial, 20 + i, 0.06));
  }
  parts.push(colored(new THREE.CylinderGeometry(0.004, 0.024, 1, lo ? 3 : 5, 1, true).translate(0, 0.5, 0), gray(lo ? 0.5 : 0.55)));
  return shadeByHeight(mergeGeometries(parts), 0.25, 1.0, 0.65, 1.1);
}

// ---------------------------------------------------------------- 広葉樹の枝ぶり（冬の裸の木・夏の幹）
function branches(seed: number, n: number, radial: number, spread: number, rise: number, twigs: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const top = new THREE.Vector3(0, 0.38, 0);
  parts.push(limb(new THREE.Vector3(0, 0, 0), top, 0.05, 0.035, radial));
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + hash2(k, seed, 1), lean = spread * (0.6 + 0.5 * hash2(k, seed, 2));
    const end = new THREE.Vector3(Math.cos(a) * lean, 0.38 + rise * (0.7 + 0.4 * hash2(k, seed, 3)), Math.sin(a) * lean);
    const mid = top.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.05, 0));
    parts.push(limb(top, mid, 0.03, 0.02, radial), limb(mid, end, 0.02, 0.006, radial));
    if (twigs) for (let j = 0; j < 3; j++) {
      const b = j * 2.1 + a, tl = 0.1 + 0.06 * hash2(k, j, seed);
      const tip = end.clone().add(new THREE.Vector3(Math.cos(b) * tl, 0.06 + 0.05 * hash2(j, k, seed), Math.sin(b) * tl));
      parts.push(limb(mid.clone().lerp(end, 0.6), tip, 0.008, 0.002, 3));
    }
  }
  return parts;
}

// ---------------------------------------------------------------- ブナ・ミズナラ・ハルニレ
/** 太い幹から枝が分かれ、でこぼこの丸い樹冠。冬は葉のない枝だけ */
export function beechGeo(lo: boolean, bare = false) {
  if (bare) return mergeGeometries(branches(5, lo ? 3 : 5, lo ? 3 : 4, 0.3, 0.45, !lo));
  // 近くの木の幹と太い枝は別の物（limbsGeo）で、幹の色で描く
  const parts: THREE.BufferGeometry[] = lo ? [colored(new THREE.CylinderGeometry(0.035, 0.05, 0.45, 3, 1, true).translate(0, 0.225, 0), gray(0.55))] : [];
  const n = lo ? 3 : 7;
  for (let k = 0; k < n; k++) {
    const a = k * 2.399 + 0.5, rr = k === 0 ? 0 : 0.17 + 0.07 * hash2(k, 1, 50);
    const y = k === 0 ? 0.72 : 0.55 + 0.25 * hash2(k, 2, 50);
    const r = k === 0 ? 0.26 : 0.17 + 0.07 * hash2(k, 3, 50);
    parts.push(blob(r, 1.05, 0.82, 1.05, Math.cos(a) * rr, y, Math.sin(a) * rr, 60 + k, lo));
  }
  return shadeByHeight(mergeGeometries(parts), 0.35, 0.95, 0.6, 1.12);
}

/** 広葉樹（夏）の幹と太い枝。葉の塊の中へ伸びる */
export function limbsGeo() {
  return mergeGeometries(branches(5, 3, 4, 0.2, 0.25, false));
}

// ---------------------------------------------------------------- ケショウヤナギ
/** 河原の細長い木：細い樹冠が上へ伸びる。冬は枝だけ（若い枝が赤みを帯びる） */
export function willowGeo(lo: boolean, bare = false) {
  if (bare) return mergeGeometries(branches(9, lo ? 3 : 6, lo ? 3 : 4, 0.14, 0.58, !lo));
  const parts: THREE.BufferGeometry[] = lo ? [colored(new THREE.CylinderGeometry(0.025, 0.04, 0.5, 3, 1, true).translate(0, 0.25, 0), gray(0.6))] : [];
  // 枝が斜め上に伸びて、細長いけれど先の丸い樹冠になる
  const n = lo ? 3 : 7;
  for (let k = 0; k < n; k++) {
    const f = k / Math.max(1, n - 1);
    const a = k * 2.4, rr = k === n - 1 ? 0 : 0.07 + 0.05 * hash2(k, 1, 72);
    parts.push(blob(lo ? 0.15 : 0.11 + 0.03 * hash2(k, 2, 72), 1, 1.35, 1, Math.cos(a) * rr, 0.45 + f * 0.42, Math.sin(a) * rr, 70 + k, lo));
  }
  return shadeByHeight(mergeGeometries(parts), 0.35, 1.0, 0.65, 1.12);
}

// ---------------------------------------------------------------- ダケカンバ
/** 白い幹が 2〜3 本、くねって斜めに伸びる。黒い横すじ */
export function birchTrunkGeo(lo: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + 0.4, lean = 0.12 + 0.1 * k;
    const P3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const pts = [P3(0, 0, 0), P3(Math.cos(a) * lean * 0.4, 0.25, Math.sin(a) * lean * 0.4), P3(Math.cos(a) * lean * 0.9 - 0.03, 0.5, Math.sin(a) * lean * 0.9 + 0.02), P3(Math.cos(a) * lean * 1.2, 0.72 - k * 0.06, Math.sin(a) * lean * 1.2)];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), lo ? 3 : 6, 0.022 - k * 0.004, lo ? 3 : 5, false);
    const ng = colored(g, srgb(236, 232, 222));
    if (!lo) {
      const pp = ng.attributes.position, c = ng.attributes.color;
      for (let i = 0; i < pp.count; i++) {
        const band = Math.sin(pp.getY(i) * 60 + k) > 0.82 ? 0.35 : 1;
        c.setXYZ(i, c.getX(i) * band, c.getY(i) * band, c.getZ(i) * band);
      }
    }
    parts.push(ng);
  }
  return mergeGeometries(parts);
}

/** ダケカンバの葉：まばらな小さな塊 */
export function birchCrownGeo(lo: boolean) {
  // 3 本の幹の先と途中に、まばらな葉の塊。幹の高さの 4 割から上
  const parts: THREE.BufferGeometry[] = [];
  const n = lo ? 4 : 10;
  for (let k = 0; k < n; k++) {
    const stem = k % 3, a = stem * 2.1 + 0.4 + (hash2(k, 4, 85) - 0.5) * 0.9, lean = 0.12 + 0.1 * stem;
    const f = 0.55 + 0.45 * hash2(k, 5, 85);
    const r = lean * 1.2 * f + 0.05 * hash2(k, 1, 85);
    parts.push(blob((lo ? 0.17 : 0.11) + 0.06 * hash2(k, 2, 85), 1.2, 0.7, 1.2, Math.cos(a) * r, 0.42 + 0.4 * f + 0.06 * hash2(k, 3, 85), Math.sin(a) * r, 10 + k, lo));
  }
  return shadeByHeight(mergeGeometries(parts), 0.4, 0.95, 0.6, 1.1);
}

/** 三角形の数（計測用） */
export const triCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
