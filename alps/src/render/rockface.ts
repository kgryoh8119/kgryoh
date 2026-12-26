// 岩壁：縦の割れ目と段で出入りする、1 枚につながった面。岩のないすき間には、溝の白いガレ（出口で扇に広がる）と、棚の草・低木の色も同じ面に塗る。
// ・もとの地面（heightBase）の上に、傾いた割れ目の面を重ねる。岩でない所では面を地面の下へ沈めるので、岩は草の斜面から頭を出す形になる
// ・遠くは 3 m 格子で壁の全体を 1 回だけ、近くは 0.75 m 格子で足もとのまわりだけ作る（遠い面からは、その四角を抜く）
// ・歩ける所と当たりは変えない。道・小屋の敷地・設備のまわりでは、面を地面より下に沈める
// 山ごとの違いは RockFace（範囲・色・岩の出やすさ）で渡す
import * as THREE from 'three';
import { siteRough } from '../sim/hutplace.ts';
import { dustOf } from '../sim/land.ts';
import { smoothstep } from '../sim/noise.ts';
import { detailAt, heightBase, S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { stairs } from './joints.ts';
import { LAYER_FAR, LAYER_NEAR, patchMaterial } from './shared.ts';

type RGB = readonly [number, number, number];
export interface RockFace {
  /** 範囲（m。3 の倍数に丸める） */
  x0: number; z0: number; x1: number; z1: number;
  /** 岩の色（線形）と、白いガレの色 */
  tones: readonly RGB[];
  scree: RGB;
  /** 棚の緑の色：標高と、まだらの値（0〜1）から */
  green(y: number, m: number, x: number, z: number): RGB;
  /** 岩にする道の両わき（鎖場の稜線）：0〜1 */
  ridge?(x: number, z: number, td: number): number;
  /** 岩のあいだを、緑でなく角石のガレにする所（岩の出ない所は面を沈め、地面の石を見せる） */
  loose?(x: number, z: number): boolean;
  /** 岩のくぼみにも緑を入れず、割れた石で埋める割合（山頂のまわり。0〜1） */
  bare?(x: number, z: number): number;
  /** いちばん近い小屋の壁までの距離（m）。小屋のまわりは砂れきの広場で、岩の面を沈める */
  open?(x: number, z: number): number;
  /** ほかの岩が立つ所。面を沈める [x, z, 半径] */
  keep?: readonly (readonly [number, number, number])[];
}

const F = 3, SUB = 4, HALF = 60, MOVE = 24;
/** 足もとのいちばん細かい面（0.375 m 格子）の広さの半分と、付け替える間隔 */
const SUB2 = 8, HALF2 = 15, MOVE2 = 6;
/** 面を地面の下へ沈める深さ */
const SINK = -0.45;

/** 花崗岩の肌：粒、縦の水の筋、黒と黄緑の地衣。vRock が 0 に近い所はガレか緑 */
const SKIN = `{
  float rk = smoothstep(0.35, 0.65, vRock), fd = length(vW - cameraPosition), near = 1.0 - smoothstep(14.0, 70.0, fd), mid = 1.0 - smoothstep(120.0, 1100.0, fd);
  vec3 fn = (normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * mat3(viewMatrix));
  vec2 q = abs(fn.y) > 0.62 ? vW.xz : abs(fn.x) > abs(fn.z) ? vW.zy : vW.xy;
  // 岩：縦の筋と、まだらの地衣
  float st = abs(fn.y) > 0.62 ? vnoise(q * 0.9) : vnoise(vec2(q.x * 1.9, q.y * 0.24));
  float li = vnoise(q * 1.3 + 7.3) * 0.6 + vnoise(q * 4.3) * 0.4;
  vec3 r = diffuseColor.rgb * (1.0 + mid * (0.30 * (st - 0.5) + 0.22 * (vnoise(q * 0.4 + 3.1) - 0.5)));
  r = mix(r, vec3(0.075, 0.074, 0.068), (0.35 * mid + 0.25 * near) * smoothstep(0.56, 0.80, li));
  if (near > 0.0) {
    r = mix(r, vec3(0.30, 0.31, 0.15), near * 0.34 * smoothstep(0.62, 0.82, vnoise(q * 3.1 + 11.0)));
    r *= 1.0 + near * (0.16 * (vnoise(q * 21.0) - 0.5) + 0.14 * (vnoise(q * 7.0) - 0.5));
  }
  float jt = 0.0, px = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)));
  if (rk > 0.02 && px < 0.6) { jN = joints(vW, normalize(normalize(vNormal) * mat3(viewMatrix)), px, jt, jWt); r *= (1.0 + 0.34 * jWt * jt) * (1.0 - 0.72 * jWt * jN.w); }
  // ガレ：角ばった石の明るい面と、すき間の影
  vec2 p = vW.xz * 1.1; float s1 = near > 0.0 ? vnoise(p * 1.9) : 0.5, s2 = near > 0.0 ? vnoise(p * 5.3 + 3.0) : 0.5;
  vec3 g = diffuseColor.rgb * (1.0 + mid * 0.30 * (vnoise(p * 0.55) - 0.5) + near * (0.55 * (s1 - 0.5) + 0.5 * (s2 - 0.5)));
  // 色みの強い所は草木、灰色の所はガレ
  float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), leafy = smoothstep(0.24, 0.42, (hi - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(hi, 1e-3));
  g = mix(g, pebble(g, vW.xz, 0.95, fd), smoothstep(0.62, 0.8, abs(fn.y))); // 急な面には、丸い小石の模様を出さない
  diffuseColor.rgb = mix(mix(g, diffuseColor.rgb * (1.0 + mid * (0.42 * (vnoise(vW.xz * 0.62) - 0.5) + 0.34 * (vnoise(vW.xz * 1.9) - 0.5)) + near * 0.3 * (s2 - 0.5)), leafy), r, rk);
}`;

export function rockMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRock; varying float vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = aRock;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRock;\nvec4 jN = vec4(0.0); float jWt = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SKIN}`)
      // 岩：遠くは面ごとの平らな陰、近くは割れ目で割れた塊の階段（joints.ts）。ガレと緑はなめらかな陰
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{ vec3 fl = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); if (dot(fl, normal) < 0.0) fl = -fl;
  float rk = smoothstep(0.3, 0.6, vRock); vec3 sm = normal; normal = normalize(mix(normal, fl, 0.25 + 0.75 * rk));
  if (rk > 0.02 && jWt > 0.0) normal = normalize(mix(normal, (viewMatrix * vec4(jN.xyz, 0.0)).xyz, 0.94 * rk * jWt));
}`);
  };
  return patchMaterial(m, { key: 'rockface', wet: 0.7, fade: true, fadeR: 0.45, snow: true, pebble: true, joint: true });
}

/** 3 m 格子の下ごしらえ：高さ、岩の出やすさ、ガレ、緑、道からの離れ */
interface Field {
  nx: number; nz: number; x0: number; z0: number;
  /** もとの地面、なめらかな勾配、岩 K（0.5 より大きいと岩が出る）、ガレ、緑、面を持ち上げてよい上限 */
  h: Float32Array; gx: Float32Array; gz: Float32Array; k: Float32Array; s: Float32Array; g: Float32Array; cap: Float32Array; crest: Float32Array; snow: Float32Array;
  on: Uint8Array;
}

function survey(t: Terrain, R: RockFace): Field {
  const x0 = Math.floor(R.x0 / F) * F, z0 = Math.floor(R.z0 / F) * F, nx = Math.ceil((R.x1 - x0) / F) + 1, nz = Math.ceil((R.z1 - z0) / F) + 1, N = nx * nz;
  const f = () => new Float32Array(N), h = f(), gx = f(), gz = f(), k = f(), s = f(), g = f(), cap = f(), crest = f(), snow = f(), on = new Uint8Array(N);
  for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) h[q] = heightBase(t, x0 + i * F, z0 + j * F);
  const at = (a: Float32Array, i: number, j: number) => a[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  /** 半径 r 格子の平均 */
  const blur = (a: Float32Array, r: number) => {
    const b = f(), c = f(), n = 2 * r + 1;
    for (let j = 0; j < nz; j++) { let v = 0; for (let i = -r; i <= r; i++) v += at(a, i, j); for (let i = 0; i < nx; i++) { b[j * nx + i] = v / n; v += at(a, i + r + 1, j) - at(a, i - r, j); } }
    for (let i = 0; i < nx; i++) { let v = 0; for (let j = -r; j <= r; j++) v += at(b, i, j); for (let j = 0; j < nz; j++) { c[j * nx + i] = v / n; v += at(b, i, j + r + 1) - at(b, i, j - r); } }
    return c;
  };
  const h1 = blur(h, 1), h3 = blur(h1, 2), h6 = blur(h1, 5), sl = f(), con = f();
  for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) {
    gx[q] = (at(h3, i + 1, j) - at(h3, i - 1, j)) / (2 * F); gz[q] = (at(h3, i, j + 1) - at(h3, i, j - 1)) / (2 * F);
    sl[q] = Math.hypot((at(h1, i + 1, j) - at(h1, i - 1, j)) / (2 * F), (at(h1, i, j + 1) - at(h1, i, j - 1)) / (2 * F));
    con[q] = h1[q] - h6[q]; // 正が尾根、負が溝
  }
  // 岩の出やすさ：急なほど、出っぱった所ほど。溝では消える
  const td = f();
  for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) {
    const x = x0 + i * F, z = z0 + j * F, n = t.noiseA(x / 31, z / 31) * 0.6 + t.noiseA(x / 11 + 5, z / 11) * 0.4;
    td[q] = trailDistAt(t, x, z);
    const steep = smoothstep(0.78, 1.45, sl[q] + 0.1 * con[q] + 0.42 * n), gully = smoothstep(-0.5, -2.2, con[q]) * smoothstep(2.4, 1.5, sl[q]);
    const G = t.ground[Math.round(z / t.cell) * t.nx + Math.round(x / t.cell)];
    k[q] = steep * (1 - 0.75 * gully) * smoothstep(0.66, 0.84, Math.max(sl[q], Math.hypot(gx[q], gz[q]))) * (G === S.FOREST ? 0.4 : 1);
    if (R.ridge) k[q] = Math.max(k[q], R.ridge(x, z, td[q]) * (0.75 + 0.3 * n));
    crest[q] = Math.max(0, con[q] - 0.5);
  }
  // ガレ：岩から落ちた石が、水の集まる線を下り、ゆるい所で扇に広がって止まる
  const ord = new Uint32Array(N).map((_, i) => i).sort((a, b) => h1[b] - h1[a]), st = f(), w = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const q of ord) {
    st[q] += 0.35 * smoothstep(0.35, 0.8, k[q]);
    const i = q % nx, j = (q - i) / nx;
    if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 || st[q] < 0.01) continue;
    const D = [-nx - 1, -nx, -nx + 1, -1, 1, nx - 1, nx, nx + 1];
    let sum = 0;
    for (let d = 0; d < 8; d++) { const e = (h1[q] - h1[q + D[d]]) / (d === 1 || d === 3 || d === 4 || d === 6 ? F : F * 1.414); sum += w[d] = e > 0 ? e ** 2.2 : 0; }
    if (!sum) continue;
    const keep = 1 - (sl[q] > 0.85 ? 0.012 : sl[q] > 0.62 ? 0.045 : sl[q] > 0.45 ? 0.11 : 0.25);
    for (let d = 0; d < 8; d++) if (w[d]) st[q + D[d]] += (st[q] * keep * w[d]) / sum;
  }
  const st1 = blur(st, 1);
  /** 広場のふちまでの距離（m。負なら中）：小屋の壁から 15 m（推定）。平らな所（乗越浄土の鞍部）では 40 m まで */
  const yard = (x: number, z: number, q: number) => R.open!(x, z) - 15 - 25 * smoothstep(0.55, 0.35, Math.hypot(gx[q], gz[q]));
  for (let q = 0; q < N; q++) {
    const i = q % nx, x = x0 + i * F, z = z0 + ((q - i) / nx) * F, n = t.noiseA(x / 8, z / 8);
    s[q] = smoothstep(3.4, 8.5, Math.max(st[q], st1[q] * 1.3) * (1 + 0.45 * n)) * (1 - smoothstep(0.5, 0.75, k[q]));
    if (R.loose?.(x, z)) s[q] = Math.max(s[q], smoothstep(0.7, 0.45, k[q]));
    if (R.bare) s[q] = Math.max(s[q], R.bare(x, z));
    g[q] = 1 - s[q];
    // 道のわきでは低く、道の上では地面の下へ
    let c = Math.min(5, (td[q] - 1.2) * 0.8);
    if (t.sites) { const r = siteRough(t.sites, x, z); if (r < 1) c = Math.min(c, SINK); }
    for (const [ax, az, r] of R.keep ?? []) { const d = Math.hypot(x - ax, z - az); if (d < r + 4) c = Math.min(c, (d - r) * 0.8); }
    if (R.open) { const d = yard(x, z, q); if (d < 5) { c = Math.min(c, Math.max(SINK, d * 0.8 - 0.45)); if (d < 0) k[q] = 0; } }
    if (k[q] < 0.42 && R.loose?.(x, z)) c = Math.min(c, SINK);
    cap[q] = c;
    // この面で描く所：岩とガレと、そのあいだの緑
    on[q] = (k[q] > 0.12 || s[q] > 0.2) && !(R.open && yard(x, z, q) < 0) ? 1 : 0;
    const ix = Math.min(t.nx - 2, x / t.cell), iz = Math.min(t.nz - 2, z / t.cell), a = Math.floor(ix), b = Math.floor(iz), u = ix - a, v = iz - b, o = b * t.nx + a, sn = (m: number) => Math.max(smoothstep(0.02, 0.38, t.snow[m]), dustOf(t, m));
    snow[q] = (sn(o) * (1 - u) + sn(o + 1) * u) * (1 - v) + (sn(o + t.nx) * (1 - u) + sn(o + t.nx + 1) * u) * v;
  }
  return { nx, nz, x0, z0, h, gx, gz, k, s, g, cap, crest, snow, on };
}

/** 割れ目の面の層：斜面を横切る向きに細く、下る向きに長い区画。区画ごとに傾いた面を 1 つ持つ */
function layer(D: Field, t: Terrain, sp: number, seed: number, real: boolean) {
  const mx = Math.ceil((D.nx * F) / sp) + 6, mz = Math.ceil((D.nz * F) / sp) + 6, A = new Float32Array(mx * mz * 11).fill(NaN);
  const read = (a: Float32Array, x: number, z: number) => { const i = Math.min(D.nx - 1, Math.max(0, Math.round((x - D.x0) / F))), j = Math.min(D.nz - 1, Math.max(0, Math.round((z - D.z0) / F))); return a[j * D.nx + i]; };
  const make = (o: number, a: number, b: number) => {
    const r = (n: number) => hash2(a, b, seed + n), x = D.x0 + (a - 3 + 0.5 + (r(0) - 0.5) * 0.9) * sp, z = D.z0 + (b - 3 + 0.5 + (r(1) - 0.5) * 0.9) * sp;
    const gx = read(D.gx, x, z), gz = read(D.gz, x, z), sl = Math.hypot(gx, gz), an = (r(2) - 0.5) * 0.7, c = Math.cos(an), s = Math.sin(an);
    // 下る向き（割れ目の群れの向きに寄せて、少しばらす）
    let dx = -gx / (sl || 1), dz = -gz / (sl || 1); [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
    const cr = Math.min(3, read(D.crest, x, z));
    A[o] = x; A[o + 1] = z; A[o + 2] = dx; A[o + 3] = dz; A[o + 4] = Math.min(sl, 2.2);
    A[o + 5] = 0.35 + 0.6 * r(3); // 上の面の、もとの斜面に対する傾き
    A[o + 6] = (r(4) - 0.5) * 1.1; // 横の傾き
    A[o + 7] = 0.12 + 0.8 * r(5) ** 1.8 + 0.3 * cr; // とがり
    A[o + 8] = (r(6) ** 2 * (0.8 + 0.7 * cr) - 0.14) * sp * (real ? 0.4 : 0.42); // 持ち上がり
    A[o + 9] = real ? heightBase(t, x, z) : 0; A[o + 10] = 0.75 + 0.6 * r(7);
  };
  /** 区画の面の高さ（もとの地面からの差）と、割れ目までの近さ、区画の番号 */
  return (x: number, z: number, y: number, out: number[]) => {
    const fx = (x - D.x0) / sp + 3, fz = (z - D.z0) / sp + 3, ia = Math.floor(fx), ib = Math.floor(fz);
    let b1 = 1e9, b2 = 1e9, bo = -1;
    for (let b = ib - 2; b <= ib + 2; b++) for (let a = ia - 2; a <= ia + 2; a++) {
      if (a < 0 || b < 0 || a >= mx || b >= mz) continue;
      const o = (b * mx + a) * 11; if (A[o] !== A[o]) make(o, a, b);
      const ex = x - A[o], ez = z - A[o + 1], down = ex * A[o + 2] + ez * A[o + 3], side = -ex * A[o + 3] + ez * A[o + 2], d = Math.hypot(side * 1.35, down * 0.62) * A[o + 10];
      if (d < b1) { b2 = b1; b1 = d; bo = o; } else if (d < b2) b2 = d;
    }
    const ex = x - A[bo], ez = z - A[bo + 1], down = ex * A[bo + 2] + ez * A[bo + 3], side = -ex * A[bo + 3] + ez * A[bo + 2], sl = A[bo + 4];
    const top = A[bo + 8] - sl * A[bo + 5] * down + A[bo + 6] * side - A[bo + 7] * Math.abs(side);
    out[0] = real ? A[bo + 9] + top - y : top + sl * down; out[1] = b2 - b1; out[2] = bo / 11;
  };
}

export function createRockFace(group: THREE.Group) {
  const mat = rockMaterial();
  const mesh = (far: boolean) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.frustumCulled = far; m.castShadow = !far; m.receiveShadow = true; m.layers.set(LAYER_NEAR); if (far) m.layers.enable(LAYER_FAR); m.visible = false; group.add(m); return m; };
  const far = mesh(true), near = mesh(false), close = mesh(false);
  let D: Field | null = null, R: RockFace | null = null, L1: ReturnType<typeof layer>, L2: ReturnType<typeof layer>, farY = new Float32Array(0);
  const o1 = [0, 0, 0], o2 = [0, 0, 0], v = new Float32Array(8);
  /** 面の、地面からの高さと、色・岩の割合。out = [高さ, r, g, b, 岩, 雪] */
  const sample = (t: Terrain, x: number, z: number, out: Float32Array, fine: boolean) => {
    const d = D!, r = R!, fx = Math.min(d.nx - 1.001, Math.max(0, (x - d.x0) / F)), fz = Math.min(d.nz - 1.001, Math.max(0, (z - d.z0) / F)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j, o = j * d.nx + i, n = d.nx;
    const b = (a: Float32Array) => (a[o] * (1 - u) + a[o + 1] * u) * (1 - w) + (a[o + n] * (1 - u) + a[o + n + 1] * u) * w;
    const k = b(d.k), s = b(d.s), cap = b(d.cap), y = b(d.h);
    const m1 = 0.5 + 0.5 * t.noiseA(x / 5.3 + 9, z / 5.3), m2 = 0.5 + 0.5 * t.noiseB(x / 2.1, z / 2.1);
    let up = -9, rock = 0;
    if (k > 0.08) {
      L1(x, z, y, o1); L2(x, z, y, o2);
      const big = Math.max(-1.6, Math.min(4.5, o1[0])), small = Math.max(-0.8, Math.min(1.2, o2[0]));
      up = big * (0.45 + 0.55 * k) + small + (k - 0.5) * 3.2 + 0.25;
      if (fine) up -= 0.6 * smoothstep(0.36, 0.05, o2[1]) + 0.7 * smoothstep(0.55, 0.1, o1[1]);
    }
    // ガレと緑は、地面のすぐ上
    const soft = 0.12 + (s > 0.4 ? 0.3 * (m2 - 0.4) : 0.75 * m1 * m2) * (fine ? 1 : 1.3);
    rock = smoothstep(-0.15, 0.35, up - soft);
    // 近くは、割れ目の段をつける
    if (fine && rock > 0.05) up += (stairs(x, y + up, z) - y - up) * 0.85 * rock;
    up = Math.min(Math.max(up, soft), Math.max(SINK, cap));
    out[0] = up; out[4] = rock; out[5] = b(d.snow);
    const gr = r.green(y, m1 * 0.6 + m2 * 0.4, x, z), sc = 0.86 + 0.24 * m2;
    for (let q = 0; q < 3; q++) out[1 + q] = gr[q] * (1 - s) * (0.8 + 0.4 * m2) + r.scree[q] * s * sc;
    if (rock > 0) {
      const id = o1[2] * 7 + 3, id2 = o2[2], c = r.tones[Math.floor(hash2(id, id2 >> 2, 71) * r.tones.length) % r.tones.length], e = (0.72 + 0.42 * hash2(id2, 5, 72)) * (1 - 0.55 * smoothstep(0.7, 0.05, o1[1])) * (1 - 0.42 * smoothstep(0.42, 0.05, o2[1]));
      for (let q = 0; q < 3; q++) out[1 + q] += (c[q] * e - out[1 + q]) * rock;
    }
  };
  const fill = (m: THREE.Mesh, pos: Float32Array, nor: Float32Array, col: Float32Array, rock: Float32Array, snow: Float32Array, idx: Uint32Array) => {
    m.geometry.dispose(); const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aRock', new THREE.BufferAttribute(rock, 1)); g.setAttribute('aSnow', new THREE.BufferAttribute(snow, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); m.geometry = g; m.visible = idx.length > 0;
  };
  /** 格子から面を作る。くぼみは暗く、出っぱりは明るく */
  const build = (m: THREE.Mesh, W: number, H: number, X0: number, Z0: number, st: number, ground: Float32Array, off: Float32Array, dat: Float32Array, use: (i: number, j: number) => boolean) => {
    const id = new Int32Array(W * H).fill(-1), tri: number[] = [], cell: number[] = [], list: number[] = [], vert = (q: number) => (id[q] < 0 ? (id[q] = list.push(q) - 1) : id[q]);
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      if (!use(i, j)) continue;
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      if (off[a] < 0 && off[b] < 0 && off[c] < 0 && off[d] < 0) continue;
      // 対角線は、段が切れて見える向きに
      const flip = Math.abs(off[a] + ground[a] - off[d] - ground[d]) > Math.abs(off[b] + ground[b] - off[c] - ground[c]);
      const A = vert(a), B = vert(b), C = vert(c), E = vert(d);
      cell.push(a); if (flip) tri.push(A, C, B, B, C, E); else tri.push(A, C, E, A, E, B);
    }
    const N = list.length, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), rock = new Float32Array(N), snow = new Float32Array(N * 2);
    const Y = (i: number, j: number) => { const q = Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i)); return ground[q] + off[q]; }, O = (i: number, j: number) => off[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))], wide = st < 2 ? 2 : 1;
    for (let n = 0; n < N; n++) {
      const q = list[n], i = q % W, j = (q - i) / W, gx = (Y(i + 1, j) - Y(i - 1, j)) / (2 * st), gz = (Y(i, j + 1) - Y(i, j - 1)) / (2 * st), l = Math.hypot(gx, 1, gz);
      pos[n * 3] = X0 + i * st; pos[n * 3 + 1] = ground[q] + off[q]; pos[n * 3 + 2] = Z0 + j * st;
      nor[n * 3] = -gx / l; nor[n * 3 + 1] = 1 / l; nor[n * 3 + 2] = -gz / l;
      const cav = off[q] - (O(i + wide, j) + O(i - wide, j) + O(i, j + wide) + O(i, j - wide)) / 4, ao = Math.min(1.16, Math.max(0.42, 1 + 0.26 * cav)), e = 1 + (ao - 1) * (0.3 + 0.7 * dat[q * 5 + 3]);
      // 切り立った面には、草も石も乗らない
      const bare = Math.max(dat[q * 5 + 3], smoothstep(1.15, 1.7, Math.hypot(gx, gz))), b = bare - dat[q * 5 + 3], tn = R!.tones[Math.floor(hash2(i >> 2, j >> 2, 73) * R!.tones.length) % R!.tones.length];
      for (let c = 0; c < 3; c++) col[n * 3 + c] = (dat[q * 5 + c] + (tn[c] * 0.8 - dat[q * 5 + c]) * b) * e;
      rock[n] = bare; snow[n * 2] = dat[q * 5 + 4]; snow[n * 2 + 1] = 1;
    }
    const idx = new Uint32Array(tri);
    fill(m, pos, nor, col, rock, snow, idx.slice());
    return { idx, cell };
  };
  /** 近い面の格子と、いちばん細かい面で抜く前の三角形 */
  let N1: { X0: number; Z0: number; W: number; st: number; gr: Float32Array; off: Float32Array; dt: Float32Array; tri: { idx: Uint32Array; cell: number[] }; use: (i: number, j: number) => boolean } | null = null, hole2 = '';
  let hole = '', dat = new Float32Array(0), ground = new Float32Array(0);
  /** 遠い面の三角形（格子の 1 ますに 2 つ）から、近い面の四角の中を抜く */
  let farAll: { idx: Uint32Array; cell: number[] } | null = null;
  const cutFar = (cx: number, cz: number) => {
    const d = D!, i0 = (cx - HALF - d.x0) / F, j0 = (cz - HALF - d.z0) / F, n = (2 * HALF) / F;
    farAll ??= build(far, d.nx, d.nz, d.x0, d.z0, F, ground, farY, dat, (i, j) => (d.on[j * d.nx + i] || d.on[j * d.nx + i + 1] || d.on[(j + 1) * d.nx + i] || d.on[(j + 1) * d.nx + i + 1]) > 0);
    const ix = far.geometry.index!, a = ix.array as Uint32Array; let q = 0;
    farAll.cell.forEach((c, k) => { const i = c % d.nx, j = (c - i) / d.nx; if (i >= i0 && i < i0 + n && j >= j0 && j < j0 + n) return; a.set(farAll!.idx.subarray(k * 6, k * 6 + 6), q); q += 6; });
    ix.needsUpdate = true; far.geometry.setDrawRange(0, q);
  };
  /** 自分のまわりの細かい面（0.75 m 格子） */
  const placeNear = (t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, key: string) => {
    const D0 = D!, cx = Math.round(px / MOVE) * MOVE, cz = Math.round(pz / MOVE) * MOVE, k = `${cx}:${cz}:${key}`;
    if (k === hole) return;
    hole = k;
    cutFar(cx, cz);
    const st = F / SUB, W = (2 * HALF) / st + 1, X0 = cx - HALF, Z0 = cz - HALF, gr = new Float32Array(W * W), off = new Float32Array(W * W).fill(SINK), dt = new Float32Array(W * W * 5), d = D0;
    const use = (i: number, j: number) => { const a = Math.floor((X0 + i * st - d.x0) / F + 1e-6), b = Math.floor((Z0 + j * st - d.z0) / F + 1e-6); return a >= 0 && b >= 0 && a < d.nx - 1 && b < d.nz - 1 && (d.on[b * d.nx + a] || d.on[b * d.nx + a + 1] || d.on[(b + 1) * d.nx + a] || d.on[(b + 1) * d.nx + a + 1]) > 0; };
    for (let j = 0, q = 0; j < W; j++) for (let i = 0; i < W; i++, q++) {
      if (!use(i, j) && !use(i - 1, j) && !use(i, j - 1) && !use(i - 1, j - 1)) continue;
      const x = X0 + i * st, z = Z0 + j * st, edge = i === 0 || j === 0 || i === W - 1 || j === W - 1;
      gr[q] = surf(x, z);
      if (edge) {
        // ふちは、遠い面の 3 m ごとの点のあいだをまっすぐつなぐ
        const fx = (x - d.x0) / F, fz = (z - d.z0) / F, a = Math.min(d.nx - 2, Math.floor(fx + 1e-6)), b = Math.min(d.nz - 2, Math.floor(fz + 1e-6)), u = fx - a, w = fz - b, o = b * d.nx + a, p = u > 1e-3 ? o + 1 : o + d.nx, e = u > 1e-3 ? u : w;
        off[q] = (ground[o] + farY[o]) * (1 - e) + (ground[p] + farY[p]) * e - gr[q];
        for (let c = 0; c < 5; c++) dt[q * 5 + c] = dat[o * 5 + c] * (1 - e) + dat[p * 5 + c] * e;
        continue;
      }
      sample(t, x, z, v, true); off[q] = v[0]; dt[q * 5] = v[1]; dt[q * 5 + 1] = v[2]; dt[q * 5 + 2] = v[3]; dt[q * 5 + 3] = v[4]; dt[q * 5 + 4] = v[5];
      // 描く範囲のふちでは、地面の下へ
      const a = Math.round((x - d.x0) / F), b = Math.round((z - d.z0) / F); if (!d.on[b * d.nx + a] && v[4] < 0.5) off[q] = Math.min(off[q], SINK);
    }
    // 道のすぐわき：3 m 格子では道の線を外すので、点ごとに測り直す
    for (let j = 1, q = W; j < W - 1; j++, q = j * W) for (let i = 1; i < W - 1; i++) { const p = q + i; if (off[p] > SINK && off[p] > -0.2) { const td = trailDistAt(t, X0 + i * st, Z0 + j * st); if (td < 6) off[p] = Math.min(off[p], Math.max(SINK, (td - 0.85) * 0.9)); } }
    N1 = { X0, Z0, W, st, gr, off, dt, tri: build(near, W, W, X0, Z0, st, gr, off, dt, use), use }; hole2 = '';
  };
  /** 足もとのいちばん細かい面（0.375 m 格子）。ふちは、近い面の辺の上に置く */
  const placeClose = (t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, key: string) => {
    const n1 = N1!, d = D!, cl = (v: number, o: number) => Math.min(o + 2 * HALF - HALF2 - n1.st, Math.max(o + HALF2 + n1.st, Math.round(v / MOVE2) * MOVE2)), cx = cl(px, n1.X0), cz = cl(pz, n1.Z0), k = `${cx}:${cz}:${key}`;
    if (k === hole2) return;
    hole2 = k;
    const st = F / SUB2, W = Math.round((2 * HALF2) / st) + 1, X0 = cx - HALF2, Z0 = cz - HALF2, gr = new Float32Array(W * W), off = new Float32Array(W * W).fill(SINK), dt = new Float32Array(W * W * 5), i0 = Math.round((X0 - n1.X0) / n1.st), j0 = Math.round((Z0 - n1.Z0) / n1.st), m = Math.round((2 * HALF2) / n1.st);
    const use = (i: number, j: number) => n1.use(i0 + (i >> 1), j0 + (j >> 1));
    for (let j = 0, q = 0; j < W; j++) for (let i = 0; i < W; i++, q++) {
      const a = i0 + (i >> 1), b = j0 + (j >> 1), o = b * n1.W + a, x = X0 + i * st, z = Z0 + j * st;
      if (i === 0 || j === 0 || i === W - 1 || j === W - 1) {
        const p = i & 1 ? o + 1 : j & 1 ? o + n1.W : o;
        gr[q] = surf(x, z); off[q] = (n1.gr[o] + n1.off[o] + n1.gr[p] + n1.off[p]) / 2 - gr[q];
        for (let c = 0; c < 5; c++) dt[q * 5 + c] = (n1.dt[o * 5 + c] + n1.dt[p * 5 + c]) / 2;
        continue;
      }
      if (!use(i, j) && !use(i - 1, j) && !use(i, j - 1) && !use(i - 1, j - 1)) continue;
      gr[q] = surf(x, z);
      if (!(i & 1) && !(j & 1)) { off[q] = n1.off[o]; for (let c = 0; c < 5; c++) dt[q * 5 + c] = n1.dt[o * 5 + c]; continue; }
      sample(t, x, z, v, true); off[q] = v[0]; dt[q * 5] = v[1]; dt[q * 5 + 1] = v[2]; dt[q * 5 + 2] = v[3]; dt[q * 5 + 3] = v[4]; dt[q * 5 + 4] = v[5];
      const e = Math.round((x - d.x0) / F), f = Math.round((z - d.z0) / F); if (!d.on[f * d.nx + e] && v[4] < 0.5) off[q] = Math.min(off[q], SINK);
      if (off[q] > -0.2) { const td = trailDistAt(t, x, z); if (td < 6) off[q] = Math.min(off[q], Math.max(SINK, (td - 0.85) * 0.9)); }
    }
    build(close, W, W, X0, Z0, st, gr, off, dt, use);
    const ix = near.geometry.index!, a = ix.array as Uint32Array; let q = 0;
    n1.tri.cell.forEach((c, k2) => { const i = c % n1.W, j = (c - i) / n1.W; if (i >= i0 && i < i0 + m && j >= j0 && j < j0 + m) return; a.set(n1.tri.idx.subarray(k2 * 6, k2 * 6 + 6), q); q += 6; });
    ix.needsUpdate = true; near.geometry.setDrawRange(0, q);
  };
  return {
    /** 山を読んだとき（季節が変わったときも）：遠い面を作る */
    setup(t: Terrain, face: RockFace) {
      R = face; D = survey(t, face); L1 = layer(D, t, 5.2, 401, true); L2 = layer(D, t, 1.9, 431, false);
      const N = D.nx * D.nz; farY = new Float32Array(N); dat = new Float32Array(N * 5); ground = new Float32Array(N); hole = ''; farAll = null;
      for (let j = 0, q = 0; j < D.nz; j++) for (let i = 0; i < D.nx; i++, q++) {
        const x = D.x0 + i * F, z = D.z0 + j * F; ground[q] = D.h[q] + detailAt(t, x, z);
        const near = D.on[q] || (i && D.on[q - 1]) || (j && D.on[q - D.nx]) || D.on[q + 1] || D.on[q + D.nx];
        if (!near) { farY[q] = SINK; continue; }
        sample(t, x, z, v, false); farY[q] = D.on[q] ? v[0] : SINK; dat.set([v[1], v[2], v[3], v[4], v[5]], q * 5);
      }
    },
    /** 自分のまわりの細かい面。on が false なら遠い面だけ */
    place(t: Terrain, px: number, pz: number, on: boolean, surf: (x: number, z: number) => number, key: string, cx = px, cz = pz) {
      if (!D) return;
      if (on) { placeNear(t, px, pz, surf, key); placeClose(t, cx, cz, surf, key); return; }
      if (hole === 'far') return;
      hole = 'far'; hole2 = ''; N1 = null; cutFar(1e9, 1e9); near.visible = close.visible = false;
    },
    clear() { D = null; hole = ''; hole2 = ''; N1 = null; far.visible = near.visible = close.visible = false; },
    /** 数（確かめ用） */
    size: () => [far, near, close].map((m) => Math.min(m.geometry.index?.count ?? 0, m.geometry.drawRange.count) / 3),
  };
}
