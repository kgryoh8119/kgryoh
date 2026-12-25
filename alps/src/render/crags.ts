// 岩峰の岩肌：槍ヶ岳の穂先は、斜めに割れた板のような岩が重なった急な岩壁。
// 地面（15 m・3 m の格子）だけではのっぺりした円錐になるので、割れた岩の塊を斜面に並べる。
// ・岩の割れ目（層）の向きは山ごとにそろえる（写真では、南から見て右上から左下へ斜めに走る）
// ・頂上は大きな角ばった岩の積み重なり（祠のまわり）
// 登山道の上には置かない（ハシゴ・クサリの道は岩の間を通る）
import * as THREE from 'three';
import { onSummitThing } from '../sim/summits.ts';
import { gradAt, nearestTrail, type Terrain } from '../sim/terrain.ts';
import { ledgeDist, topDist } from '../sim/yari.ts';
import type { SpireInfo } from '../sim/spire.ts';
import { hash2 } from '../sim/trees.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial, srgb } from './shared.ts';
import { shrineSpot } from './signs.ts';

/** 角を欠いた箱（割れた岩の塊）。seed ごとに形が変わる */
export function blockGeo(seed: number, chop: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const p = g.attributes.position;
  const key = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
    let o = key.get(k);
    if (!o) {
      const a = Math.round(x * 4 + 7), b = Math.round(y * 4 + 7), c = Math.round(z * 4 + 7);
      const j = (q: number) => (hash2(a * 13 + b, c * 7 + seed, q) - 0.5) * 0.22;
      let ox = x + j(1), oy = y + j(2), oz = z + j(3);
      // 角（3 つの座標がどれも端）を内へ欠く：割れた岩の面取り
      const corner = Math.abs(x) > 0.4 && Math.abs(y) > 0.4 && Math.abs(z) > 0.4;
      if (corner && hash2(a, b * 5 + c, seed) < chop) { ox *= 0.62; oy *= 0.7; oz *= 0.62; }
      o = [ox, oy, oz];
      key.set(k, o);
    }
    p.setXYZ(i, o[0], o[1], o[2]);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** 頂上の岩：角ばったごろた石 */
function boulderGeo(seed: number): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.78 + 0.44 * hash2(Math.round(p.getX(i) * 100) + seed, Math.round(p.getZ(i) * 100), Math.round(p.getY(i) * 100));
    p.setXYZ(i, p.getX(i) * k * 1.1, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

/** 岩の色：灰・茶がかった灰・紫がかった灰・白っぽい灰・地衣類で黄緑がかった灰 */
export const ROCK = [srgb(116, 113, 110), srgb(134, 126, 118), srgb(122, 116, 117), srgb(152, 149, 143), srgb(140, 139, 126)];
const SUMMIT = [srgb(168, 168, 160), srgb(150, 152, 146), srgb(156, 156, 140), srgb(138, 136, 130)];

/** 遠くで描く地面（15 m 格子の三角形。ground.ts の区画と同じ分け方）の高さ */
function coreY(t: Terrain, x: number, z: number) {
  const { nx, nz, cell, h } = t;
  const fx = Math.min(nx - 1.001, Math.max(0, x / cell)), fz = Math.min(nz - 1.001, Math.max(0, z / cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = h[j * nx + i], b = h[j * nx + i + 1], c = h[(j + 1) * nx + i], d = h[(j + 1) * nx + i + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export interface Crags {
  group: THREE.Group;
  /** 自分の位置が変わったとき（足もとの四角を作り直したとき） */
  rebuild(t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number): void;
  clear(): void;
}

export function createCrags(): Crags {
  const group = new THREE.Group();
  const mat = patchMaterial(new THREE.MeshLambertMaterial({ flatShading: true }), { key: 'crag', wet: 0.7, fade: true, fadeR: 0.45 });
  const geos = [blockGeo(1, 0.7), blockGeo(2, 0.45), blockGeo(3, 0.9), boulderGeo(4), boulderGeo(5)];
  const CAP = [1800, 1800, 1800, 260, 260];
  const meshes = geos.map((g, k) => {
    const m = new THREE.InstancedMesh(g, mat, CAP[k]);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP[k] * 3), 3);
    m.count = 0;
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  let builtFor = '';
  const M = new THREE.Matrix4(), S = new THREE.Matrix4(), col = new THREE.Color();
  const vs = new THREE.Vector3(), vn = new THREE.Vector3(), vd = new THREE.Vector3();

  function put(k: number, x: number, y: number, z: number, s: THREE.Vector3, n: THREE.Vector3, d: THREE.Vector3, L: number, T: number, W: number, c: THREE.Color) {
    const m = meshes[k];
    if (m.count >= CAP[k]) return;
    M.makeBasis(s, n, d);
    S.makeScale(L, T, W);
    M.multiply(S);
    M.setPosition(x, y, z);
    m.setMatrixAt(m.count, M);
    m.setColorAt(m.count, c);
    m.count++;
  }

  function buildSpire(t: Terrain, sp: SpireInfo, near: boolean, surf: (x: number, z: number) => number) {
    const gy = (x: number, z: number) => (near ? surf(x, z) : coreY(t, x, z));
    const winter = t.season.id === 'winter';
    const SP = 2.35, R = 92;
    const seed = sp.name.length * 31;
    // 岩の層：西へ 40° ほど傾く面（割れ目は南から見て右上から左下へ）
    const dipAz = Math.PI, dip = 0.7;
    const trailClear = (x: number, z: number, half: number) => nearestTrail(t, x, z).dist > 1.3 + half;
    // 槍ヶ岳を細かい地面で描いているとき：山頂の岩場は調べた形（南北に細長い岩場）に合わせる
    const Y = near && sp.name === '槍ヶ岳' && t.yari && t.patch ? t.yari : null;
    // 穂先のルート（ハシゴ・鎖）の中心線からの横の距離
    const ysegs: number[] = [];
    if (Y) for (const R of Y.routes) for (let i = 0; i + 1 < R.pts.length; i++) ysegs.push(R.pts[i].x, R.pts[i].z, R.pts[i + 1].x, R.pts[i + 1].z);
    const routeD = (x: number, z: number) => {
      let best = Infinity;
      for (let q = 0; q < ysegs.length; q += 4) {
        const ax = ysegs[q], az = ysegs[q + 1], ex = ysegs[q + 2] - ax, ez = ysegs[q + 3] - az, l2 = ex * ex + ez * ez;
        const u = l2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
        best = Math.min(best, Math.hypot(ax + ex * u - x, az + ez * u - z));
      }
      return best;
    };
    for (let gz = -Math.ceil(R / SP); gz <= Math.ceil(R / SP); gz++) for (let gx = -Math.ceil(R / SP); gx <= Math.ceil(R / SP); gx++) {
      const hx = hash2(gx + seed, gz, 61), hz = hash2(gx, gz + seed, 62);
      const x = sp.x + (gx + hx - 0.5) * SP, z = sp.z + (gz + hz - 0.5) * SP;
      const r = Math.hypot(x - sp.x, z - sp.z);
      // 槍ヶ岳（細かい地面）は頂上の岩場のすぐ下の岩壁にも岩を付ける（のっぺりした柱にしない）
      if (r > R || r < (Y ? 2 : 8)) continue;
      if (Y && topDist(Y, x, z) < 0.9) continue;
      const [gxs, gzs] = gradAt(t, x, z);
      const sl = Math.hypot(gxs, gzs);
      // 急な所ほどびっしり。ゆるい裾は少し
      const h1 = hash2(gx, gz, 63 + seed);
      if (sl < 0.5 || h1 > (sl - 0.4) * 1.5) continue;
      // 槍ヶ岳を細かい地面で描いているときは、岩の層の段が地面にあるので、塊は少なく小さく（瓦礫の山にしない）
      if (Y && h1 > (r < 12 ? 0.75 : 0.3)) continue;
      const g0 = gy(x, z);
      // 岩の段（層の縁）：高さ 4.5 m ごとの帯に、等高線に沿った長い岩を並べる
      const band = ((g0 + 2.2 * t.noiseA(x / 23, z / 23)) / 4.5) % 1;
      const ledge = sl > 0.9 && band < 0.26;
      const big = hash2(gx, gz, 64);
      const L = ledge ? 3.5 + 4 * big : 1.8 + 4.6 * big ** 1.3;
      const W = ledge ? 1.6 + 1.6 * hash2(gx, gz, 65) : 1.2 + 2.6 * hash2(gx, gz, 65);
      const T = (ledge ? 1.4 + 1.2 * hash2(gx, gz, 66) : 0.8 + 1.7 * hash2(gx, gz, 66)) * Math.min(1, 0.4 + sl / 2);
      // 道のすぐそば（6 m）は小さな岩だけ（登るときのカメラが岩に埋まらないように）
      const td = Y ? Math.min(nearestTrail(t, x, z).dist, routeD(x, z)) : nearestTrail(t, x, z).dist;
      const nearK = Math.min(1, Math.max(0.4, (td - 1.3) / 5));
      if (td < 1.3 + Math.max(L, W) * 0.4 * nearK || onSummitThing(t, x, z, Math.max(L, W) * 0.4 * nearK)) continue;
      // 面の向き
      vn.set(-gxs, 1, -gzs).normalize();
      const kind = ledge ? 2 : hash2(gx, gz, 67) < 0.55 ? 0 : 1;
      const jy = (hash2(gx, gz, 68) - 0.5) * 0.5;
      if (kind === 0) {
        // 層にそろった塊：走向（水平）・傾斜の向き
        const az = dipAz + jy;
        vd.set(Math.cos(az) * Math.cos(dip), -Math.sin(dip), Math.sin(az) * Math.cos(dip));
        vs.set(-Math.sin(az), 0, Math.cos(az));
        vn.crossVectors(vd, vs);
        if (vn.y < 0) vn.multiplyScalar(-1);
      } else {
        // 斜面に沿う板（等高線の向きに長い）。段は上の面を斜面より水平に近く起こす
        vs.set(-gzs, 0, gxs);
        if (vs.lengthSq() < 1e-6) vs.set(1, 0, 0);
        vs.normalize();
        if (kind === 2) vn.lerp(new THREE.Vector3(0, 1, 0), 0.55).normalize();
        vs.applyAxisAngle(vn, jy * (kind === 2 ? 0.3 : 1));
        vd.crossVectors(vs, vn).normalize();
        vs.crossVectors(vn, vd).normalize();
      }
      const y = g0 + T * nearK * (kind === 0 ? 0.05 : kind === 2 ? 0.1 : -0.15);
      const c = col.copy(ROCK[Math.floor(hash2(gx, gz, 69) * ROCK.length)]).multiplyScalar(0.82 + 0.3 * hash2(gx, gz, 70));
      if (winter && sl < 1.3) c.lerp(srgb(228, 232, 240), 0.35);
      const ys = Y ? 0.6 : 1;
      put(Math.floor(hash2(gx, gz, 71) * 3), x, y - (Y ? T * nearK * 0.2 : 0), z, vs, vn, vd, L * nearK * ys, T * nearK * ys, W * nearK * ys, c);
    }
    // 槍ヶ岳の頂上直下の岩壁：壁に張りつく割れた岩の板（細かく並べて、のっぺりした柱にしない）。ハシゴ・鎖の道は空ける
    if (Y) {
      const SC = 0.45, RR = 16;
      for (let gz = -Math.ceil(RR / SC); gz <= Math.ceil(RR / SC); gz++) for (let gx = -Math.ceil(RR / SC); gx <= Math.ceil(RR / SC); gx++) {
        const h0 = hash2(gx + 17, gz, 131);
        if (h0 > 0.42) continue;
        const x = sp.x + (gx + hash2(gx, gz, 132) - 0.5) * SC, z = sp.z + (gz + hash2(gx, gz, 133) - 0.5) * SC;
        if (Math.hypot(x - sp.x, z - sp.z) > RR || topDist(Y, x, z) < 0.35) continue;
        const e = 0.35;
        const gxs = (gy(x + e, z) - gy(x - e, z)) / (2 * e), gzs = (gy(x, z + e) - gy(x, z - e)) / (2 * e);
        const sl = Math.hypot(gxs, gzs);
        const y0 = gy(x, z);
        if (sl < 1.3 || y0 < 3148) continue;
        const L = 0.7 + 1.1 * hash2(gx, gz, 134), W = 0.5 + 0.8 * hash2(gx, gz, 135), T = 0.25 + 0.35 * hash2(gx, gz, 136);
        if (routeD(x, z) < 0.75 + Math.max(L, W) * 0.45) continue;
        // 壁の外向き：水平に近い向き（急な壁なので）＋少し上
        vn.set(-gxs, 1, -gzs).normalize();
        vn.lerp(new THREE.Vector3(0, 1, 0), 0.15 * hash2(gx, gz, 137)).normalize();
        // 板の長い向きは水平（層の向き）から少し傾ける
        vs.set(-gzs, 0, gxs).normalize().applyAxisAngle(vn, (hash2(gx, gz, 138) - 0.5) * 0.8);
        vd.crossVectors(vs, vn).normalize();
        vs.crossVectors(vn, vd).normalize();
        const c = col.copy(ROCK[Math.floor(hash2(gx, gz, 139) * ROCK.length)]).multiplyScalar(0.85 + 0.3 * hash2(gx, gz, 140));
        if (winter) c.lerp(srgb(228, 232, 240), 0.25);
        // 壁の面から少し外へ出す（半分は壁に埋まる）
        put(Math.floor(hash2(gx, gz, 141) * 3), x + vn.x * T * 0.1, y0 + vn.y * T * 0.1, z + vn.z * T * 0.1, vs, vn, vd, L, T, W, c);
      }
    }
    // ハシゴの間の岩棚：ふみならされた平たい岩の板。外のふちには低い岩を並べて、棚の縁をはっきり見せる
    if (Y) {
      const lx = Y.x + Y.fx * (Y.exit.r + Y.exit.dr * 2.3) + Y.rx * (Y.exit.u + Y.exit.du * 2.3);
      const lz = Y.z + Y.fz * (Y.exit.r + Y.exit.dr * 2.3) + Y.rz * (Y.exit.u + Y.exit.du * 2.3);
      for (let gz = -9; gz <= 9; gz++) for (let gx = -9; gx <= 9; gx++) {
        const x = lx + (gx + (hash2(gx, gz, 151) - 0.5) * 0.8) * 0.45, z = lz + (gz + (hash2(gx, gz, 152) - 0.5) * 0.8) * 0.45;
        const d = ledgeDist(Y, x, z);
        if (d > 0.1) continue;
        const rim = d > -0.25 && routeD(x, z) > 0.8;
        const sz = rim ? 0.45 + 0.35 * hash2(gx, gz, 153) : 0.6 + 0.4 * hash2(gx, gz, 153);
        vs.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), hash2(gx, gz, 154) * 6.28);
        vn.set((hash2(gx, gz, 155) - 0.5) * 0.16, 1, (hash2(gx, gz, 156) - 0.5) * 0.16).normalize();
        vd.crossVectors(vs, vn).normalize();
        vs.crossVectors(vn, vd).normalize();
        const c = col.copy(SUMMIT[Math.floor(hash2(gx, gz, 157) * SUMMIT.length)]).multiplyScalar(0.74 + 0.2 * hash2(gx, gz, 158));
        if (winter) c.lerp(srgb(232, 236, 244), 0.5);
        put(hash2(gx, gz, 159) < 0.5 ? 0 : 1, x, gy(x, z) - (rim ? 0 : 0.03), z, vs, vn, vd, sz * 1.2, rim ? 0.3 : 0.14, sz, c);
      }
    }
    // 頂上：角ばった大きな岩が積み重なる（真ん中と登山道は空ける）
    const SB = 1.25;
    const pl = t.places.find((p) => p.kind === 'peak' && p.name === sp.name);
    const shr = pl ? shrineSpot(t, pl) : null;
    const NB = Y ? 11 : 9;
    for (let gz = -NB; gz <= NB; gz++) for (let gx = -NB; gx <= NB; gx++) {
      const x = sp.x + (gx + hash2(gx, gz, 81) - 0.5) * SB, z = sp.z + (gz + hash2(gx, gz, 82) - 0.5) * SB;
      const r = Math.hypot(x - sp.x, z - sp.z);
      if (Y ? r > 13 : r < 2.1 || r > 10.5) continue;
      // 岩場のふちと、ふちの内側に低い岩（まん中の人が歩く所はあける。外の崖には積まない）
      let inner = false;
      if (Y) {
        const td = topDist(Y, x, z);
        if (td < -1.1 || td > 1.4 || gy(x, z) < Y.y - 2.5) continue;
        inner = td < -0.3;
        if (inner && hash2(gx, gz, 80) < 0.45) continue;
      }
      const sz = Y ? (inner ? 0.3 + 0.3 * hash2(gx, gz, 83) : 0.35 + 0.45 * hash2(gx, gz, 83)) : 0.45 + (0.35 + 0.6 * hash2(gx, gz, 83)) * Math.min(1, r / 6);
      if (!trailClear(x, z, sz * 0.2 - 0.5)) continue;
      // 祠と奉納の板のまわりも空ける
      if (shr && Math.hypot(x - shr.x, z - shr.z) < 1.3 + sz * 0.5) continue;
      vs.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), hash2(gx, gz, 84) * 6.28);
      vn.set((hash2(gx, gz, 85) - 0.5) * 0.6, 1, (hash2(gx, gz, 86) - 0.5) * 0.6).normalize();
      vd.crossVectors(vs, vn).normalize();
      vs.crossVectors(vn, vd).normalize();
      const c = col.copy(SUMMIT[Math.floor(hash2(gx, gz, 87) * SUMMIT.length)]).multiplyScalar(0.85 + 0.25 * hash2(gx, gz, 88));
      if (winter) c.lerp(srgb(232, 236, 244), 0.5);
      // 内側の岩は低く（人の足が埋まらないよう、くるぶしほどの高さまで）
      if (inner) put(3 + (hash2(gx, gz, 89) < 0.5 ? 0 : 1), x, gy(x, z) - 0.02, z, vs, vn, vd, sz * 1.5, sz * 0.4, sz * 1.2, c);
      else put(3 + (hash2(gx, gz, 89) < 0.5 ? 0 : 1), x, gy(x, z) + sz * 0.12, z, vs, vn, vd, sz * 1.3, sz, sz * 1.1, c);
    }
    // 頂上の真ん中：人が立つ平たい岩（薄いので道の上にも敷く）
    const NF = Y ? 10 : 4;
    for (let gz = -NF; gz <= NF; gz++) for (let gx = -NF; gx <= NF; gx++) {
      const x = sp.x + (gx + hash2(gx, gz, 91) - 0.5) * 0.95, z = sp.z + (gz + hash2(gx, gz, 92) - 0.5) * 0.95;
      const r = Math.hypot(x - sp.x, z - sp.z);
      if (Y ? topDist(Y, x, z) > 0.05 : r > 3.6) continue;
      if (shr && Math.hypot(x - shr.x, z - shr.z) < 0.8) continue;
      const sz = 0.7 + 0.5 * hash2(gx, gz, 93);
      vs.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), hash2(gx, gz, 94) * 6.28);
      vn.set((hash2(gx, gz, 95) - 0.5) * 0.2, 1, (hash2(gx, gz, 96) - 0.5) * 0.2).normalize();
      vd.crossVectors(vs, vn).normalize();
      vs.crossVectors(vn, vd).normalize();
      const c = col.copy(SUMMIT[Math.floor(hash2(gx, gz, 97) * SUMMIT.length)]).multiplyScalar(0.8 + 0.25 * hash2(gx, gz, 98));
      if (winter) c.lerp(srgb(232, 236, 244), 0.5);
      put(hash2(gx, gz, 99) < 0.5 ? 0 : 1, x, gy(x, z) - 0.02, z, vs, vn, vd, sz * 1.2, 0.16, sz, c);
    }
  }

  return {
    group,
    rebuild(t, px, pz, inNear, surf) {
      const list = t.spires.filter((sp) => Math.hypot(sp.x - px, sp.z - pz) < 3200);
      const near = list.map((sp) => inNear(sp.x, sp.z, 100));
      const key = list.map((sp, i) => `${sp.name}:${near[i]}${near[i] ? `:${Math.round(px / 48)}:${Math.round(pz / 48)}` : ''}`).join('|') + t.rev + t.season.id;
      if (key === builtFor) return;
      builtFor = key;
      for (const m of meshes) m.count = 0;
      // 近くの山は足もとの地面に合わせる（足もとの四角の中なら近景、外なら遠景で描く）
      const anyNear = near.some((v) => v);
      list.forEach((sp, i) => buildSpire(t, sp, near[i], surf));
      for (const m of meshes) {
        m.layers.set(anyNear ? LAYER_NEAR : LAYER_FAR);
        m.castShadow = anyNear;
        m.receiveShadow = anyNear;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      group.visible = list.length > 0;
    },
    clear() {
      builtFor = '';
      for (const m of meshes) m.count = 0;
    },
  };
}
