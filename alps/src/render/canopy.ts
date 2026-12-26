// ハイマツと低い落葉樹の茂み：株（sim/land.ts）を重ねて、つながった 1 枚の面にする。近くは 0.75 m 格子、その外側 190 m までは 3 m 格子。
// さらに遠くは、同じ区分の色を地面に塗る（landTexture。ground.ts の地面の材質が読む）。株の境は見えず、まだらの色と丸い盛り上がりだけが残る
// 区分のある山域だけで働く（covergrid.ts）。当たり・歩く速さは変えない
import * as THREE from 'three';
import { COVER } from '../sim/coverbands.ts';
import { graniteAt } from '../sim/granite.ts';
import { siteRough } from '../sim/hutplace.ts';
import { canopyAt, clumpAt, CLUMP_SP, gritAt, hokenRockAt, LAND, LAND_LOW, landAt, landBox, rillAt, talusAt, whiteOf, type Clump } from '../sim/land.ts';
import { smoothstep } from '../sim/noise.ts';
import { pondNoPlant } from '../sim/ponds.ts';
import { grassAt, leafAt } from '../sim/season.ts';
import { heightBase, S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { onYard } from '../sim/yards.ts';
import { pineGeo, thicketGeo } from './flora.ts';
import { LAYER_NEAR, landTex, patchMaterial, srgb } from './shared.ts';

type RGB = [number, number, number];
const C = (r: number, g: number, b: number): RGB => { const c = srgb(r, g, b); return [c.r, c.g, c.b]; };
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
// ハイマツは、日の当たる枝先が黄みのある灰緑（記録の写真）。すき間の暗さは、描くときに足す
const PINE: RGB[] = [C(74, 87, 55), C(87, 98, 62), C(67, 81, 55)], LEAF: RGB[] = [C(74, 100, 52), C(92, 116, 60), C(66, 94, 58), C(106, 124, 70)], RIME = C(222, 230, 240), YOUNG = C(124, 152, 78), TWIG = C(112, 96, 84);
/** 秋の色。沢すじと岩の棚：赤（ナナカマド）と黄（ダケカンバ）がかたまる。ほかの斜面：草紅葉とミネカエデの、くすんだ黄土と茶。割合は記録の写真の見た目からの推定 */
const RED: RGB[] = [C(158, 62, 40), C(176, 84, 44)], GOLD: RGB[] = [C(198, 158, 66), C(186, 146, 62)], DULL: RGB[] = [C(164, 140, 82), C(150, 124, 74), C(140, 128, 80), C(174, 148, 88), C(138, 110, 72)];
const fallOf = (q: number, zone: number): RGB => {
  const red = 0.012 + 0.42 * zone, gold = 0.1 + 0.42 * zone, w = (q * 97) % 1;
  return q < red ? RED[w < 0.6 ? 0 : 1] : q < red + gold ? GOLD[w < 0.5 ? 0 : 1] : DULL[Math.floor(w * 4.99)];
};

/** 低い落葉樹の色と、葉の量（q・q2 は株ごとの乱数、zone は沢すじと岩の棚の強さ） */
export function leafCol(t: Terrain, y: number, q: number, q2: number, zone = 0.45): { c: RGB; leaf: number } {
  const f = leafAt(t.season, y, { later: (q2 - 0.5) * 8 }), g = mix(LEAF[Math.floor(q * 3.99)], YOUNG, f.young);
  return { c: mix(TWIG, mix(g, fallOf(q2, zone), f.turn), f.leaf), leaf: f.leaf };
}
const GRASS = { green: C(130, 138, 88), turn: C(166, 134, 78), dead: C(150, 136, 110) }, STONE: RGB = C(176, 172, 162);
export const grassCol = (t: Terrain, y: number): RGB => { const g = grassAt(t.season, y, 0); return mix(mix(GRASS.dead, GRASS.green, g.green), mix(GRASS.turn, GRASS.dead, g.dead), g.turn); };

// ---------------------------------------------------------------- 遠くの地面の色

const TX = 3;
let texKey = '';
/** 区分の色を 3 m 間隔の絵にして、地面の材質に渡す。アルファは塗る強さ */
export function landTexture(t: Terrain) {
  const B = landBox(t), key = B ? `${t.region.id}:${t.season.id}:${t.season.month}:${t.season.day}` : '';
  if (key === texKey) return;
  texKey = key; if (landTex.uLand.value !== landTex.none) landTex.uLand.value.dispose(); landTex.uLand.value = landTex.none; if (landTex.uGrit.value !== landTex.none) landTex.uGrit.value.dispose(); landTex.uGrit.value = landTex.none; landTex.uLandBox.value.set(0, 0, 0, 0);
  if (!B) return;
  const w = Math.floor((B.x1 - B.x0) / TX), h = Math.floor((B.z1 - B.z0) / TX), D = new Uint8Array(w * h * 4), grit = new Uint8Array(w * h * 2), cols = new Map<number, RGB>(), { cell, nx } = t;
  const turf = (y: number) => { const k = Math.round(y / 50); let c = cols.get(k); if (!c) cols.set(k, (c = grassCol(t, k * 50))); return c; };
  const wh = whiteOf(t), lit = t.season.month === 10 || t.season.month === 11, lit0 = lit || t.season.month === 9;
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
    const x = B.x0 + (i + 0.5) * TX, z = B.z0 + (j + 0.5) * TX, m = Math.round(z / cell) * nx + Math.round(x / cell), g = t.ground[m], y = t.h[m];
    if (g !== S.WATER && g !== S.FOREST && y > 2560 && !pondNoPlant(t.ponds, x, z, 1.5)) grit[(j * w + i) * 2] = 255 * gritAt(t, x, z) * (1 - 0.85 * hokenRockAt(t, x, z)) * (1 - smoothstep(0.35, 0.8, t.snow[m]));
    let a = g === S.WATER || g === S.FOREST && t.shrub?.[m] !== COVER.LOW || pondNoPlant(t.ponds, x, z, 1.5) ? 0 : Math.min(1, Math.min(i, j, w - 1 - i, h - 1 - j) / 14) * smoothstep(LAND_LOW, LAND_LOW + 40, y);
    if (a > 0) {
      const sl = Math.hypot(t.h[m + 1] - t.h[m - 1], t.h[m + nx] - t.h[m - nx]) / (2 * cell);
      a *= 1 - smoothstep(1.05, 1.4, sl);
      if (t.trailDist[m] < 20) a *= smoothstep(0.6, talusAt(t, x, z) > 0.5 ? 1.4 : 3, trailDistAt(t, x, z));
      if (a > 0 && ((t.sites && siteRough(t.sites, x, z) < 0.7) || (sl < 0.6 && onYard(t, x, z)))) a = 0;
      if (a > 0) a *= 1 - smoothstep(0.2, 0.7, graniteAt(t, x, z));
    }
    if (a <= 0) continue;
    const k = landAt(t, x, z), q = hash2(i, j, 621), n = 0.5 + 0.5 * t.noiseB(x / 6, z / 6), zone = lit0 && k !== LAND.PINE ? rillAt(t, x, z) : 0;
    let c: RGB = k === LAND.PINE ? PINE[Math.floor(q * 2.99)] : k === LAND.SHRUB ? leafCol(t, y, q, hash2(i >> 1, j >> 1, 622), zone).c : k === LAND.STONE ? mix(STONE, turf(y), (0.12 + 0.3 * n) * (1 - 0.8 * talusAt(t, x, z))) : mix(mix(turf(y), leafCol(t, y, q, hash2(i >> 1, j >> 1, 622), zone).c, 0.45 * n * n), STONE, q < 0.12 ? 0.55 : 0.05);
    // 散った葉：10 月中ごろから、低木のまわりの地面に細かい色のむらで
    if (lit && k !== LAND.PINE && k !== LAND.STONE) { const f = leafAt(t.season, y), q2 = hash2(i, j, 623); c = mix(c, fallOf(q2, zone), (k === LAND.SHRUB ? 0.55 : 0.2) * f.turn * (1 - f.leaf) * hash2(i, j, 624)); }
    // 冬：ハイマツは雪の下。出ている所は霧氷で白い
    const under = wh > 0 && k === LAND.PINE && hash2(i >> 1, j >> 1, 625) < wh, tall = k === LAND.PINE || k === LAND.SHRUB;
    if (wh) c = k === LAND.PINE ? (under ? STONE : mix(c, RIME, 0.5)) : c;
    // 株のある所（起伏は、地面の材質の clumps() が描く）。冬の低木は枝だけなので、盛り上げない
    if (tall && !under && !(wh && k === LAND.SHRUB)) grit[(j * w + i) * 2 + 1] = 255;
    const s = (tall ? 0.86 : 0.88) * (0.84 + 0.32 * n);
    for (let p = 0; p < 3; p++) D[o + p] = Math.min(255, Math.sqrt(c[p] * s) * 255);
    D[o + 3] = a * 235;
  }
  const T = new THREE.DataTexture(D, w, h, THREE.RGBAFormat);
  const G = new THREE.DataTexture(grit, w, h, THREE.RGFormat); G.unpackAlignment = 1;
  for (const q of [T, G]) { q.minFilter = THREE.LinearMipmapLinearFilter; q.magFilter = THREE.LinearFilter; q.generateMipmaps = true; q.anisotropy = 8; q.needsUpdate = true; }
  landTex.uGrit.value = G;
  landTex.uLand.value = T; landTex.uLandBox.value.set(B.x0, B.z0, 1 / (w * TX), 1 / (h * TX));
}

// ---------------------------------------------------------------- 茂みの面

/** 茂みの色：近くの面（0.75 m 格子）は、上を向いた枝先の束と、そのあいだの暗いすき間。外側の面（3 m 格子）は、丸い株の重なり（shared.ts の clumps()） */
const LEAVES = (fine: boolean) => `{
  float fd = length(vW - cameraPosition), n1 = 1.0 - smoothstep(8.0, 45.0, fd), n2 = 1.0 - smoothstep(60.0, 260.0, fd);
  vec3 wn = normalize(vNormal) * mat3(viewMatrix), nn = abs((normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * mat3(viewMatrix))); vec2 q = nn.y > 0.6 ? vW.xz : nn.x > nn.z ? vW.zy : vW.xy;
  float b = vnoise(q * 7.1 + 3.0), c = vnoise(q * 24.0 + 9.0);
  diffuseColor.rgb = ${fine ? 'clumps(diffuseColor.rgb, wn, 0.3, 0.3, 1.2, 1.0, 1.0)' : 'clumps(diffuseColor.rgb, wn, 2.3, 1.1, 5.0, 0.0, 1.0)'};
  diffuseColor.rgb *= 1.0 + n2 * ${fine ? '0.25' : '0.6'} * (b - 0.5) + n1 * 0.7 * (c - 0.5);
}`;
/** 枝先のでこぼこ（近くだけ） */
const BUMP = `{
  float bd = length(vViewPosition), bk = 1.0 - smoothstep(25.0, 90.0, bd);
  if (bk > 0.02) {
    vec3 wn = abs((normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * mat3(viewMatrix))); vec2 q = wn.y > 0.6 ? vW.xz : wn.x > wn.z ? vW.zy : vW.xy;
    float b = 0.30 * vnoise(q * 1.9) + 0.13 * vnoise(q * 5.1 + 4.0) + 0.06 * (1.0 - smoothstep(8.0, 30.0, bd)) * vnoise(q * 14.0);
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1);
    vec3 gr = sign(dt) * (dFdx(b) * r1 + dFdy(b) * r2);
    normal = normalize(mix(normal, normalize(max(abs(dt), 1e-6) * normal - gr), bk));
  }
}`;
function leafMaterial(hole?: { value: THREE.Vector4 }) {
  const L = LEAVES(!hole);
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${L}`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${BUMP}`); };
  return patchMaterial(m, { key: hole ? 'canopy-w' : 'canopy', hole, snow: true, scour: true, fresh: 'tree', wet: 0.8, fade: true, fadeR: 0.5, clump: true });
}
/** 面の 1 枚：格子の間隔と、まん中からの広さ、作り直す距離 */
interface Sheet { step: number; half: number; move: number; mesh: THREE.Mesh | null; cx: number; cz: number; key: string }
export interface Canopy { group: THREE.Group; rebuild(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, inNear: (x: number, z: number, m?: number) => boolean, q: number, nx?: number, nz?: number): void; clear(): void }

/** 葉は薄いので、裏から見ても表と同じ明るさに見せる（裏だけが黒い四角にならない） */
function bothSides<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (!gl_FrontFacing) normal = -normal;'); };
  return m;
}

export function createCanopy(): Canopy {
  const group = new THREE.Group(), hole = { value: new THREE.Vector4(1, 1, 0, 0) }, mat = leafMaterial(), wide = leafMaterial(hole);
  const sheets: Sheet[] = [{ step: 0.75, half: 45, move: 15, mesh: null, cx: 1e9, cz: 1e9, key: '' }, { step: 3, half: 189, move: 36, mesh: null, cx: 1e9, cz: 1e9, key: '' }];
  const drop = (s: Sheet) => { if (s.mesh) { group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; } s.key = ''; };

  function build(t: Terrain, s: Sheet, surf: (x: number, z: number) => number) {
    const { step, half, cx, cz } = s, n = Math.round((half * 2) / step) + 1, x0 = cx - half, z0 = cz - half, lift = new Float32Array(n * n), who = new Array<Clump | null>(n * n), best: { c: Clump | null } = { c: null }, fine = step < 1;
    const W = t.width, D = t.depth, wh = whiteOf(t);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const x = x0 + i * step, z = z0 + j * step;
      lift[k] = x < 8 || z < 8 || x > W - 8 || z > D - 8 ? 0 : canopyAt(t, x, z, best); who[k] = best.c;
    }
    // 株のかかるマスだけに頂点を作る。ふちは地面の下まで下ろす
    const id = new Int32Array(n * n).fill(-1), idx: number[] = [], list: number[] = [], add = (k: number) => (id[k] >= 0 ? id[k] : (list.push(k), (id[k] = list.length - 1)));
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (!(lift[a] || lift[b] || lift[c] || lift[d])) continue;
      const A = add(a), B = add(b), E = add(c), F = add(d);
      if ((i + j) & 1) idx.push(A, E, B, B, E, F); else idx.push(A, E, F, A, F, B);
    }
    drop(s);
    if (!idx.length) return;
    const m = list.length, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), col = new Float32Array(m * 3), sn = new Float32Array(m * 2), Y = new Float32Array(m), sink = fine ? 0.25 : 0.7;
    const at = (k: number) => lift[k];
    for (let v = 0; v < m; v++) {
      const k = list[v], i = k % n, j = (k - i) / n, x = x0 + i * step, z = z0 + j * step, c = who[k], g = surf(x, z);
      Y[v] = g + (lift[k] > 0 ? lift[k] : -sink); pos[v * 3] = x; pos[v * 3 + 1] = Y[v]; pos[v * 3 + 2] = z;
      const hl = at(j * n + Math.max(0, i - 1)), hr = at(j * n + Math.min(n - 1, i + 1)), hu = at(Math.max(0, j - 1) * n + i), hd = at(Math.min(n - 1, j + 1) * n + i), e = fine ? 1.5 : 2;
      const gx = (surf(x + e, z) - surf(x - e, z)) / (2 * e) + ((hr - hl) / (2 * step)) * (fine ? 0.75 : 1), gz = (surf(x, z + e) - surf(x, z - e)) / (2 * e) + ((hd - hu) / (2 * step)) * (fine ? 0.75 : 1), l = Math.hypot(gx, 1, gz);
      nor[v * 3] = -gx / l; nor[v * 3 + 1] = 1 / l; nor[v * 3 + 2] = -gz / l;
      const gi = Math.round(x / 1.7), gj = Math.round(z / 1.7), q = c ? hash2(Math.round(c.x * 10), Math.round(c.z * 10), 631) : hash2(gi, gj, 631), q2 = c ? hash2(Math.round(c.x * 10), Math.round(c.z * 10), 632) : 0.5;
      const mi = Math.round(z / t.cell) * t.nx + Math.round(x / t.cell), y = t.h[mi], f = c && !c.pine ? leafCol(t, y, q, q2, rillAt(t, c.x, c.z)) : null, base = f ? f.c : wh ? mix(PINE[Math.floor(q * 2.99)], RIME, 0.62) : PINE[Math.floor(q * 2.99)];
      // 株の根もとと、すき間は暗い
      const s1 = (0.62 + 0.5 * Math.min(1, c ? lift[k] / c.h : 0)) * (0.88 + 0.24 * q2);
      col[v * 3] = base[0] * s1; col[v * 3 + 1] = base[1] * s1; col[v * 3 + 2] = base[2] * s1;
      sn[v * 2] = Math.max(smoothstep(0.02, 0.38, t.snow[mi]) * 0.8, wh ? 0.45 : 0); sn[v * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aSnow', new THREE.BufferAttribute(sn, 2));
    geo.setIndex(m > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1)); geo.computeBoundingSphere();
    s.mesh = new THREE.Mesh(geo, fine ? mat : wide); s.mesh.layers.set(LAYER_NEAR); s.mesh.receiveShadow = true; s.mesh.castShadow = fine; group.add(s.mesh);
  }

  // 低い落葉樹の葉と枝：足もとのまわりの株にだけ、葉の見える形をかぶせる。葉のない時期は枝だけ（少し遠くまで）
  const inst = (geo: THREE.BufferGeometry, cap: number) => {
    const m = new THREE.InstancedMesh(geo, patchMaterial(bothSides(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), { key: 'sprig', fade: true, fadeR: 0.5 }), cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.layers.set(LAYER_NEAR); group.add(m);
    return m;
  };
  const leafy = inst(thicketGeo(), 150), twigs = inst(thicketGeo(true), 300), thin = inst(thicketGeo(true, true), 900), tufts = inst(pineGeo(), 260), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  let lk = '', lq = 0, lx = 1e9, lz = 1e9;
  function sprigs(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, inNear: (x: number, z: number, m?: number) => boolean, q: number) {
    leafy.count = twigs.count = thin.count = tufts.count = 0;
    const R0 = 5 + 9 * q, R1 = (20 + 26 * q) * (whiteOf(t) ? 1.9 : 1);
    for (let j = Math.floor((pz - R1) / CLUMP_SP); j <= (pz + R1) / CLUMP_SP; j++) for (let i = Math.floor((px - R1) / CLUMP_SP); i <= (px + R1) / CLUMP_SP; i++) {
      const c = clumpAt(t, i, j), d = c ? Math.hypot(c.x - px, c.z - pz) : 1e9;
      if (!c || d > R1 || !inNear(c.x, c.z, 3)) continue;
      if (c.pine) {
        // ハイマツ：面の上へ、上を向いた枝先の束を出す
        if (d > R0 * 1.15 || tufts.count >= tufts.instanceMatrix.count) continue;
        const q1 = hash2(Math.round(c.x * 10), Math.round(c.z * 10), 631), q2 = hash2(Math.round(c.x * 10), Math.round(c.z * 10), 632), k = Math.min(1, (R0 * 1.15 - d) / 3), w = c.r * 2;
        M.compose(P.set(c.x, surf(c.x, c.z) - 0.1 * (1 - k), c.z), Q.setFromAxisAngle(UP, q1 * 40), V.set(w, c.h * (0.75 + 0.25 * k), w)); tufts.setMatrixAt(tufts.count, M);
        tufts.setColorAt(tufts.count++, whiteOf(t) ? col.setRGB(...mix(PINE[Math.floor(q1 * 2.99)], RIME, 0.62)) : col.setRGB(...PINE[Math.floor(q1 * 2.99)]).multiplyScalar(0.95 + 0.3 * q2));
        continue;
      }
      const y = t.h[Math.round(c.z / t.cell) * t.nx + Math.round(c.x / t.cell)], q1 = hash2(Math.round(c.x * 10), Math.round(c.z * 10), 631), q2 = hash2(Math.round(c.x * 10), Math.round(c.z * 10), 632), f = leafCol(t, y, q1, q2, rillAt(t, c.x, c.z)), bare = f.leaf < 0.35, m = !bare ? leafy : d < 15 && twigs.count < 300 ? twigs : thin;
      if ((!bare && d > R0) || m.count >= m.instanceMatrix.count) continue;
      const w = c.r * 2.1 * (bare ? 1 : 0.86 + 0.14 * Math.min(1, (R0 - d) / 3));
      M.compose(P.set(c.x, surf(c.x, c.z) - 0.05, c.z), Q.setFromAxisAngle(UP, q1 * 40), V.set(w, (c.h * 1.1) / 0.56, w)); m.setMatrixAt(m.count, M);
      m.setColorAt(m.count++, col.setRGB(...(bare ? TWIG : f.c)).multiplyScalar(1.05 + 0.25 * q2));
    }
    for (const m of [leafy, twigs, thin, tufts]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }
  const clear = () => { sheets.forEach(drop); leafy.count = twigs.count = thin.count = tufts.count = 0; leafy.visible = twigs.visible = thin.visible = tufts.visible = false; lk = ''; };

  return {
    group,
    rebuild(t, px, pz, surf, inNear, q, nx = px, nz = pz) {
      const B = landBox(t), [f, w] = sheets;
      if (!B || px < B.x0 - 200 || pz < B.z0 - 200 || px > B.x1 + 200 || pz > B.z1 + 200) { if (f.key || w.key) clear(); return; }
      const key = `${t.region.id}:${t.season.id}:${t.season.month}:${t.season.day}:${t.rev}`;
      const due = (s: Sheet, x: number, z: number) => s.key !== key || Math.max(Math.abs(x - s.cx), Math.abs(z - s.cz)) > s.move, set = (s: Sheet, x: number, z: number) => { s.cx = Math.round(x / 3) * 3; s.cz = Math.round(z / 3) * 3; };
      const a = due(f, nx, nz), b = due(w, px, pz);
      if (lk !== key || lq !== q || Math.hypot(nx - lx, nz - lz) > 2.5) { lk = key; lq = q; lx = nx; lz = nz; sprigs(t, nx, nz, surf, inNear, q); }
      if (!a && !b) return;
      if (!inNear(px - 189, pz - 189) || !inNear(px + 189, pz + 189)) return; // 足もとの地面が追いつくまで待つ
      if (a) { set(f, nx, nz); build(t, f, surf); f.key = key; hole.value.set(f.cx - f.half + 0.4, f.cz - f.half + 0.4, f.cx + f.half - 0.4, f.cz + f.half - 0.4); }
      if (b && (!a || !w.key)) { set(w, px, pz); build(t, w, surf); w.key = key; }
    },
    clear,
  };
}
