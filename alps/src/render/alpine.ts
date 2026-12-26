// 高山帯の足もとの見た目：近くのハイマツの針葉・草の株と、地面の細かい模様（砂礫・草）。
// 絵はすべてコードで描く。足もとの近く（ハイマツ 9〜16 m、草 7〜12 m）だけに置き、少し歩くごとに置き直す。
// 遠くのハイマツは props.ts の軽い塊のまま。近くではその塊の上に針葉の束をかぶせる（塊は株の中の暗がりになる）
import { plantLife } from '../sim/coverbands.ts';
import * as THREE from 'three';
import { fallAt } from '../sim/season.ts';
import { S, trailDistAt, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { inMarsh, taishoDist } from '../sim/taisho.ts';
import { inScrub, scrubAt, SCRUB_SP } from '../sim/scrub.ts';
import { clumpAt, CLUMP_SP, landAt, whiteOf } from '../sim/land.ts';
import { mayTread } from '../sim/yards.ts';
import { sugoStone, sugoTuft } from '../sim/sugoroku.ts';
import { wetNoPlant } from '../sim/falls.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';

const rnd = (seed: number) => { let s = seed; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

// ---------------------------------------------------------------- 葉の絵（4 コマ：針葉・新芽の付いた針葉・草・背の低い木の葉）

const CELL = 128;
function leafTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = CELL * 4; cv.height = CELL;
  const g = cv.getContext('2d');
  if (!g) return null;
  const r = rnd(7);
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, c: string, bend = 0) => {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 - Math.abs(bend) * 0.4, x1, y1); g.stroke();
  };
  for (let k = 0; k < 2; k++) {
    // ハイマツ：上を向いた枝に、5 本ずつの針葉がびっしり付く（内側の面が白っぽい → 青みのある緑に見える）
    const ox = k * CELL, cx = ox + CELL / 2;
    line(cx, CELL, cx, 34, 5, '#5a4630');
    for (let n = 0; n < 150; n++) {
      const f = n / 150, y = CELL - 6 - f * 88, a = (0.35 + 0.75 * (1 - f)) * (r() < 0.5 ? -1 : 1) * (0.35 + 0.65 * r());
      const L = 34 + 16 * r() - 10 * f, v = r();
      const c = v < 0.3 ? '#2c4a34' : v < 0.6 ? '#456a45' : v < 0.85 ? '#64875a' : '#93ab86';
      line(cx, y, cx + Math.sin(a) * L, Math.max(3, y - Math.cos(a) * L), 1.7, c, a * 3);
    }
    if (k) {
      // 新芽（明るい黄緑の穂）と、赤茶の雄花
      for (let n = 0; n < 5; n++) line(cx + (n - 2) * 5, 46, cx + (n - 2) * 9, 14 + Math.abs(n - 2) * 5, 5, n % 2 ? '#a3b56c' : '#90a75c');
      for (let n = 0; n < 9; n++) { g.fillStyle = n % 2 ? '#a4583a' : '#bd7a4c'; g.beginPath(); g.ellipse(cx + (r() - 0.5) * 26, 48 + r() * 14, 3, 4.5, 0, 0, 7); g.fill(); }
    }
  }
  // 草（イワノガリヤス・スゲのような細い葉）
  for (let n = 0; n < 46; n++) {
    const x = CELL * 2 + CELL / 2 + (r() - 0.5) * 46, a = (r() - 0.5) * 1.5, L = 60 + 58 * r(), v = r();
    line(x, CELL, Math.min(CELL * 3 - 4, Math.max(CELL * 2 + 4, x + Math.sin(a) * L * 0.75)), CELL - L * Math.cos(a * 0.7), 2, v < 0.35 ? '#4f6636' : v < 0.7 ? '#657d42' : v < 0.88 ? '#848a52' : '#a8996a', a * 9);
  }
  // 背の低い木（コケモモ・ガンコウランのような、小さなつやのある葉）
  for (let n = 0; n < 95; n++) {
    const y = 40 + 84 * Math.sqrt(r()), x = CELL * 3 + CELL / 2 + (r() - 0.5) * (y * 0.9), v = r();
    g.save(); g.translate(Math.min(CELL * 4 - 8, Math.max(CELL * 3 + 8, x)), y); g.rotate((r() - 0.5) * 2.6);
    g.fillStyle = v < 0.4 ? '#4c7040' : v < 0.75 ? '#668c4c' : '#93ad66';
    g.beginPath(); g.ellipse(0, 0, 3.4, 7, 0, 0, 7); g.fill(); g.restore();
  }
  // 透明な所の色も緑にしておく（縮小したときに黒いふちが出ないように）
  const im = g.getImageData(0, 0, cv.width, cv.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { const c = Math.floor((i / 4) % cv.width / CELL); d[i] = [62, 66, 110, 86][c]; d[i + 1] = [92, 94, 122, 112][c]; d[i + 2] = [62, 62, 66, 60][c]; d[i + 3] = 1; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- 地面の絵（赤：砂礫の明るさ、緑：草の明るさ、青：ゆるいむら）

/** 細かい模様を出す距離（m）。画質が低いときは短くして、画素の負担を減らす */
export const gndR = { value: 55 };
let gndTex: THREE.Texture | null = null;
export function groundTexture(): THREE.Texture {
  if (gndTex) return gndTex;
  const N = 512;
  const flat = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; };
  if (typeof document === 'undefined') return (gndTex = flat());
  const layer = (bg: string, draw: (g: CanvasRenderingContext2D, r: () => number) => void) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.fillStyle = bg; g.fillRect(0, 0, N, N);
    draw(g, rnd(31));
    return g.getImageData(0, 0, N, N).data;
  };
  /** 端をまたいで描く（くり返しの継ぎ目を消す） */
  const wrap = (g: CanvasRenderingContext2D, x: number, y: number, m: number, f: () => void) => {
    for (const ox of x < m ? [0, N] : x > N - m ? [0, -N] : [0]) for (const oy of y < m ? [0, N] : y > N - m ? [0, -N] : [0]) { g.save(); g.translate(x + ox, y + oy); f(); g.restore(); }
  };
  const stones = layer('#5e5e5e', (g, r) => {
    for (let n = 0; n < 5200; n++) {
      // 砂粒から、こぶしほどの石まで（小さいものほど多い）。下側に影、上の面は明るい
      const s = n < 60 ? 13 + 15 * r() : n < 700 ? 5 + 7 * r() : 1.4 + 3 * r();
      const a = r() * 6.3, e = 0.6 + 0.35 * r(), v = 95 + 120 * r(), x = r() * N, y = r() * N, k = 5 + Math.floor(r() * 3), jit = Array.from({ length: k }, () => 0.75 + 0.35 * r());
      const poly = () => { g.beginPath(); for (let q = 0; q < k; q++) { const b = (q / k) * 6.283; g.lineTo(Math.cos(b) * s * jit[q], Math.sin(b) * s * e * jit[q]); } g.closePath(); g.fill(); };
      wrap(g, x, y, 32, () => {
        g.save(); g.translate(s * 0.16, s * 0.2); g.rotate(a); g.fillStyle = 'rgba(38,38,38,0.75)'; poly(); g.restore();
        g.rotate(a); g.fillStyle = `rgb(${v},${v},${v})`; poly();
        if (s > 5) { g.scale(0.62, 0.62); g.translate(-s * 0.15, -s * 0.15); g.fillStyle = 'rgba(255,255,255,0.13)'; poly(); }
      });
    }
  });
  const grass = layer('#565656', (g, r) => {
    for (let n = 0; n < 14000; n++) {
      const x = r() * N, y = r() * N, a = r() * 6.3, L = 6 + 14 * r(), bend = (r() - 0.5) * 0.5, v = Math.min(215, 62 + 130 * (n / 14000) * (0.5 + 0.8 * r()));
      wrap(g, x, y, 26, () => { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 0.8 + 0.9 * r(); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a) * L * 0.6, Math.sin(a) * L * 0.6, Math.cos(a + bend) * L, Math.sin(a + bend) * L); g.stroke(); });
    }
  });
  const mott = layer('#808080', (g, r) => {
    for (let n = 0; n < 420; n++) {
      const x = r() * N, y = r() * N, s = 20 + 60 * r(), v = r() < 0.5 ? 0 : 255;
      wrap(g, x, y, 84, () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, s); q.addColorStop(0, `rgba(${v},${v},${v},0.3)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(-s, -s, 2 * s, 2 * s); });
    }
  });
  if (!stones || !grass || !mott) return (gndTex = flat());
  const px = new Uint8Array(N * N * 4);
  // 平均の明るさを 0.5 にそろえる（遠くの色と変わらないように）
  const mean = (d: Uint8ClampedArray) => { let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]; return s / (N * N); };
  const ms = 128 / mean(stones), mg = 128 / mean(grass), mm = 128 / mean(mott);
  for (let i = 0; i < px.length; i += 4) { px[i] = Math.min(255, stones[i] * ms); px[i + 1] = Math.min(255, grass[i] * mg); px[i + 2] = Math.min(255, mott[i] * mm); px[i + 3] = 255; }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (gndTex = t);
}

/**
 * 地面の材質に、近くだけ見える細かい模様を足す（patchMaterial の前に呼ぶ）。
 * 草の色の所は草の筋、灰色の所は砂礫。森林限界より上の草・ハイマツの所は、ところどころ砂礫の地面がのぞく。絵を引くのは 1 画素に 2 回
 */
/** wood：属性 aLit の w（森の中の割合）がある地面。森の中には、稜線の砂れきのまだらを出さない */
export function closeGround<T extends THREE.Material>(mat: T, wood = false): T {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGndTex = { value: groundTexture() };
    sh.uniforms.uGndR = gndR;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', 'uniform sampler2D uGndTex; uniform float uGndR;\n#include <common>')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float gd = length(vW - cameraPosition);
  vec2 gx = dFdx(vW.xz), gy = dFdy(vW.xz);
  // 遠い画素では絵を引かない
  if (gd < uGndR) {
  vec3 ga = textureGrad(uGndTex, vW.xz * 0.62, gx * 0.62, gy * 0.62).rgb;
  vec3 gb = textureGrad(uGndTex, vec2(vW.z, -vW.x) * 0.117 + 0.37, vec2(gx.y, -gx.x) * 0.117, vec2(gy.y, -gy.x) * 0.117).rgb;
  float gk = 1.0 - smoothstep(uGndR * 0.25, uGndR, gd);
  vec3 gc = diffuseColor.rgb;
  float gGreen = smoothstep(0.02, 0.22, (gc.g - max(gc.r * 0.96, gc.b)) / max(gc.g, 1e-3));
  float gHigh = smoothstep(2250.0, 2450.0, vW.y)${wood ? ' * (1.0 - vLit.w)' : ''};
  float gBare = gGreen * gHigh * smoothstep(0.50, 0.62, gb.b * 0.72 + ga.b * 0.28) * 0.85;
  float gSnow = smoothstep(0.55, 0.75, min(gc.r, min(gc.g, gc.b)));
  // 草の地面：暗いすき間と、枯れ葉まじりの明るい葉
  vec3 gGrass = mix(gc, vec3(0.110, 0.122, 0.048), 0.6 * gHigh) * (0.30 + 1.40 * ga.g) * (0.72 + 0.56 * gb.g);
  gGrass = mix(gGrass, vec3(0.30, 0.23, 0.115), 0.55 * smoothstep(0.66, 0.90, ga.g) * gHigh);
  vec3 gGrav = mix(gc, vec3(0.285, 0.262, 0.222), max(gBare, 0.0)) * (0.26 + 1.48 * ga.r) * (0.80 + 0.40 * gb.r);
  vec3 gn = mix(gGrav, gGrass, gGreen * (1.0 - gBare));
  diffuseColor.rgb = mix(gc, gn, gk * (1.0 - gSnow));
  }
}`);
  };
  return mat;
}

/**
 * 針葉の束を置かない少し遠いハイマツの塊に、葉むらの明暗と枝先の明るさを付ける（patchMaterial の後に呼ぶ）。
 * 面の向きに合わせて、上か横から絵を当てる
 */
export function needleSkin(mat: THREE.Material) {
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.uniforms.uGndTex = { value: groundTexture() };
    sh.uniforms.uGndR = gndR;
    sh.fragmentShader = 'uniform sampler2D uGndTex; uniform float uGndR;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  float nd = length(vW - cameraPosition);
  vec3 dx = dFdx(vW), dy = dFdy(vW);
  if (nd < uGndR * 2.5) {
    vec3 nn = abs(cross(dx, dy));
    bool top = nn.y > 0.8 * (nn.x + nn.z);
    vec2 sd = top ? vW.xz : nn.x > nn.z ? vW.zy : vW.xy, sx = top ? dx.xz : nn.x > nn.z ? dx.zy : dx.xy, sy = top ? dy.xz : nn.x > nn.z ? dy.zy : dy.xy;
    float a = textureGrad(uGndTex, sd * 0.8, sx * 0.8, sy * 0.8).g;
    float b = textureGrad(uGndTex, sd * 0.29 + 0.2, sx * 0.29, sy * 0.29).r;
    float nk = 1.0 - smoothstep(uGndR, uGndR * 2.5, nd);
    vec3 nc = diffuseColor.rgb * (0.25 + 1.5 * a) * (0.35 + 1.3 * b) + vec3(0.075, 0.085, 0.030) * smoothstep(0.62, 0.95, a) * smoothstep(0.45, 0.8, b);
    diffuseColor.rgb = mix(diffuseColor.rgb, nc, nk);
  }
}`);
  };
}

// ---------------------------------------------------------------- 針葉の束の形

class Cards {
  pos: number[] = []; nor: number[] = []; col: number[] = []; uv: number[] = [];
  /** 束 1 つ：根もと p、軸の向き d、高さ h・幅 w、外向きの法線 n。十字に組んだ 2 枚の板 */
  add(p: number[], d: number[], h: number, w: number, n: number[], cell: number, a0: number, lo: number, hi: number) {
    const D = new THREE.Vector3(...(d as [number, number, number])).normalize(), X = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0));
    X.addScaledVector(D, -X.dot(D)).normalize();
    const Z = new THREE.Vector3().crossVectors(D, X), u0 = cell / 4 + 0.004, u1 = (cell + 1) / 4 - 0.004;
    for (const A of [X, Z]) {
      const q = (s: number, t: number) => [p[0] + A.x * w * s + D.x * h * t, p[1] + A.y * w * s + D.y * h * t, p[2] + A.z * w * s + D.z * h * t];
      const c = [q(-0.5, 0), q(0.5, 0), q(0.5, 1), q(-0.5, 1)], tx = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], k = [lo, lo, hi, hi];
      for (const i of [0, 1, 2, 0, 2, 3]) { this.pos.push(...c[i]); this.nor.push(...n); this.col.push(k[i], k[i], k[i]); this.uv.push(...tx[i]); }
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
/** 株の大きさ 3 段（props.ts の塊の倍率）。束の大きさはどの株でも同じ（20〜30 cm） */
const CLS = [1.6, 2.2, 2.9], CLS_Y = 0.65;
function pineGeo(sz: number, seed: number): THREE.BufferGeometry {
  const r = rnd(seed), c = new Cards();
  // props.ts の shrubGeo と同じ 3 つの塊（中心と半径）
  const B = [[0, 0.12, 0, 0.5, 0.25, 0.42], [0.42, 0.06, 0.18, 0.32, 0.175, 0.35], [-0.36, 0.05, -0.2, 0.33, 0.15, 0.27]];
  const n = Math.round(72 * sz * sz);
  for (let k = 0; k < n; k++) {
    const b = B[r() < 0.5 ? 0 : r() < 0.55 ? 1 : 2];
    const a = r() * Math.PI * 2, u = Math.pow(r(), 1.15) - 0.06, s = Math.sqrt(1 - u * u);
    const nx = Math.cos(a) * s, ny = u, nz = Math.sin(a) * s;
    const x = b[0] + nx * b[3], y = b[1] + ny * b[4], z = b[2] + nz * b[5];
    // ほかの塊の中に埋もれる束は置かない
    if (B.some((o) => o !== b && ((x - o[0]) / o[3]) ** 2 + ((y - o[1]) / o[4]) ** 2 + ((z - o[2]) / o[5]) ** 2 < 0.8)) continue;
    const h = 0.23 + 0.13 * r(), w = h * 1.05, q = 0.8 + 0.4 * r();
    const p = [x * sz - nx * 0.05, y * sz * CLS_Y - 0.09, z * sz - nz * 0.05];
    c.add(p, [nx * 0.75 + (r() - 0.5) * 0.5, 0.75 + 0.3 * ny, nz * 0.75 + (r() - 0.5) * 0.5], h, w, [nx * 0.55, 0.55 + 0.45 * ny, nz * 0.55], r() < 0.1 ? 1 : 0, r() * 3, 0.34 * q, (0.78 + 0.2 * ny) * q);
  }
  return c.geo();
}
function turfGeo(cell: number): THREE.BufferGeometry {
  const c = new Cards();
  c.add([0, -0.02, 0], [0, 1, 0], 1, 1, [0, 1, 0], cell, 0.4, 0.4, 0.92);
  return c.geo();
}

/** 葉の材質：裏表とも同じ明るさ（板の向きで明暗がばらつかないように） */
function leafMat(tex: THREE.Texture | null, key: string): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return patchMaterial(m, { key: `${key}-sway`, sway: 'leaf' });
}

export interface Alpine {
  group: THREE.Group;
  /** 確認用 */
  tex: () => THREE.Texture;
  range: { value: number };
  /** q：0.35〜1（画質）。force：地形が変わったとき */
  update(t: Terrain, px: number, pz: number, surf: (x: number, z: number) => number, inNear: (x: number, z: number, m?: number) => boolean, q: number, force: boolean): void;
}

export function createAlpine(): Alpine {
  const group = new THREE.Group();
  const tex = leafTexture();
  const inst = (g: THREE.BufferGeometry, cap: number, key: string) => {
    const m = new THREE.InstancedMesh(g, leafMat(tex, key), cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0; m.visible = false;
    m.frustumCulled = false;
    m.layers.set(LAYER_NEAR);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const pines = CLS.map((s, k) => inst(pineGeo(s, 11 + k), 128, 'pine'));
  const grass = inst(turfGeo(2), 2400, 'turf'), dwarf = inst(turfGeo(3), 1100, 'turf');
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color(), col2 = new THREE.Color();
  const put = (m: THREE.InstancedMesh, x: number, y: number, z: number, rot: number, sx: number, sy: number, sz: number) => {
    if (m.count >= m.instanceMatrix.count) return;
    m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, rot), s3.set(sx, sy, sz));
    m.setMatrixAt(m.count, m4); m.setColorAt(m.count, col); m.count++;
  };
  let lx = 1e9, lz = 1e9, lt: Terrain | null = null, lq = 0;
  return {
    group, tex: groundTexture, range: gndR,
    update(t, px, pz, surf, inNear, k, force) {
      if (k !== lq) {
        // 画質に合わせて、模様の範囲と、絵の引き方の細かさを変える
        gndR.value = k < 0.5 ? 20 : k < 0.9 ? 38 : 55;
        const g = groundTexture(), an = k < 0.9 ? 1 : 4;
        if (g.anisotropy !== an) { g.anisotropy = an; g.minFilter = an === 1 ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter; g.needsUpdate = true; }
      }
      if (!force && t === lt && k === lq && Math.hypot(px - lx, pz - lz) < 2.5) return;
      lx = px; lz = pz; lt = t; lq = k;
      const all = [...pines, grass, dwarf];
      for (const m of all) m.count = 0;
      const i0 = Math.min(t.nz - 1, Math.max(0, Math.round(pz / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(px / t.cell)));
      const ONE = new THREE.Color(1, 1, 1);
      if (t.h[i0] > 1900) {
        // ---- ハイマツの針葉
        const land = landAt(t, px, pz) >= 0 && !whiteOf(t), R = land ? 4 + 7 * k : 6 + 10 * k;
        if (land) for (let gz = Math.floor((pz - R) / CLUMP_SP) - 1; gz <= (pz + R) / CLUMP_SP; gz++) for (let gx = Math.floor((px - R) / CLUMP_SP) - 1; gx <= (px + R) / CLUMP_SP; gx++) {
          const b = clumpAt(t, gx, gz), d = b ? Math.hypot(b.x - px, b.z - pz) : 1e9;
          if (!b?.pine || d > R || !inNear(b.x, b.z, 3)) continue;
          const w = b.r * 1.25, c = w < 1.9 ? 0 : 1, e = 0.86 + 0.14 * Math.min(1, (R - d) / 3);
          col.setScalar(0.82 + 0.36 * hash2(gx, gz, 14));
          put(pines[c], b.x, surf(b.x, b.z) - 0.05, b.z, gx * 7 + gz * 3, (w / CLS[c]) * e, (b.h * 2.7 / (CLS[c] * CLS_Y)) * e, (w / CLS[c]) * e * 1.2);
        }
        for (let gz = Math.floor((pz - R) / SCRUB_SP) - 1; gz <= (pz + R) / SCRUB_SP; gz++) for (let gx = Math.floor((px - R) / SCRUB_SP) - 1; gx <= (px + R) / SCRUB_SP; gx++) {
          const b = scrubAt(t, gx, gz);
          if (land || !b || b.kind !== 'pine' || !inNear(b.x, b.z, 3)) continue;
          const d = Math.hypot(b.x - px, b.z - pz);
          if (d > R) continue;
          const c = b.sx < 1.9 ? 0 : b.sx < 2.55 ? 1 : 2;
          // 遠いふちの株は、塊の中から少しずつ出す（急に現れないように）
          const e = 0.86 + 0.14 * Math.min(1, (R - d) / 3);
          col.setScalar(0.82 + 0.36 * hash2(gx, gz, 14));
          col.r *= 0.94 + 0.12 * hash2(gx, gz, 24);
          put(pines[c], b.x, surf(b.x, b.z) - 0.1, b.z, b.rot, (b.sx / CLS[c]) * e, (b.sy / (CLS[c] * CLS_Y)) * e, (b.sz / CLS[c]) * e);
        }
        // ---- 草と、背の低い木（道と株をよけて）
        const shingle = sugoStone(t, px, pz) > 0.3, R2 = 4 + (shingle ? 16 : 8) * k, SP = 0.42; // 見通しのよい台地は、少し遠くまで
        for (let gz = Math.floor((pz - R2) / SP); gz <= (pz + R2) / SP; gz++) for (let gx = Math.floor((px - R2) / SP); gx <= (px + R2) / SP; gx++) {
          const x = (gx + hash2(gx, gz, 41)) * SP, z = (gz + hash2(gx, gz, 42)) * SP, d = Math.hypot(x - px, z - pz);
          if (d > R2 || x < 0 || z < 0 || x > t.width || z > t.depth) continue;
          const i = Math.min(t.nz - 1, Math.round(z / t.cell)) * t.nx + Math.min(t.nx - 1, Math.round(x / t.cell)), g = t.ground[i];
          if ((g !== S.HAIMATSU && g !== S.MEADOW && g !== S.SCREE) || t.snow[i] > 0.05 || t.h[i] < 2100) continue;
          // まとまって生える（むら）
          if (sugoStone(t, x, z) > 0.5) {
            // 双六岳の台地：小石の間に、イネの仲間の草がまるい株になって生える
            if (hash2(gx, gz, 43) > 0.95 * sugoTuft(t, x, z) || !inNear(x, z, 2) || (t.trailDist[i] < 14 && trailDistAt(t, x, z) < 0.7) || inScrub(t, x, z, -0.12) || mayTread(t, x, z)) continue;
            const h = (0.13 + 0.12 * hash2(gx, gz, 45)) * Math.min(1, (R2 - d) / 1.5 + 0.3); col.setScalar(0.8 + 0.4 * hash2(gx, gz, 46)); col.multiply(col2.setRGB(1.9, 1.35, 0.75).lerp(ONE, 1 - fallAt(t.season, t.h[i], -5).turn));
            put(grass, x, surf(x, z), z, hash2(gx, gz, 48) * 6.3, h * 1.5, h, h * 1.5); continue;
          }
          const patch = Math.max(0, 0.42 + 0.75 * t.noiseB(x / 2.1 + 40, z / 2.1)) * plantLife(t.region.id, t.h[i]), r = hash2(gx, gz, 43);
          if (r > (g === S.SCREE ? 0.05 : g === S.MEADOW ? 0.95 : 0.8) * patch * 1.25) continue;
          if (!inNear(x, z, 2) || (t.trailDist[i] < 14 && trailDistAt(t, x, z) < 1.1) || inScrub(t, x, z, -0.12) || mayTread(t, x, z) || wetNoPlant(t, x, z)) continue;
          const isG = hash2(gx, gz, 44) < (g === S.MEADOW ? 0.75 : 0.5), h = (isG ? 0.09 + 0.1 * hash2(gx, gz, 45) : 0.07 + 0.06 * hash2(gx, gz, 45)) * Math.min(1, (R2 - d) / 1.5 + 0.3);
          col.setScalar(0.75 + 0.45 * hash2(gx, gz, 46));
          // 秋：草もみじと、赤く色づく背の低い木（ウラシマツツジなど）
          col.multiply((isG ? col2.copy(srgb(255, 214, 150)) : hash2(gx, gz, 47) < 0.55 ? col2.setRGB(2.6, 0.42, 0.45) : col2.setRGB(1.3, 0.95, 0.6)).lerp(ONE, 1 - fallAt(t.season, t.h[i], -5).turn));
          put(isG ? grass : dwarf, x, surf(x, z), z, hash2(gx, gz, 48) * 6.3, h * 1.5, h, h * 1.5);
        }
      }
      if (t.kappa && t.season.id !== 'winter' && inMarsh(px, pz, 40)) {
        // ---- 田代湿原の草：ひざ下ほどの株。まとまって生え、秋は黄金色になる
        const R3 = 7 + 13 * k, SP = 0.55, marsh = fallAt(t.season, 1500, -5);
        for (let gz = Math.floor((pz - R3) / SP); gz <= (pz + R3) / SP; gz++) for (let gx = Math.floor((px - R3) / SP); gx <= (px + R3) / SP; gx++) {
          const x = (gx + hash2(gx, gz, 51)) * SP, z = (gz + hash2(gx, gz, 52)) * SP, d = Math.hypot(x - px, z - pz);
          if (d > R3 || !inMarsh(x, z) || !inNear(x, z, 2)) continue;
          const patch = 0.6 + 0.6 * t.noiseB(x / 5.3 + 11, z / 5.3);
          if (hash2(gx, gz, 53) > patch || trailDistAt(t, x, z) < 1.6 || taishoDist(x, z) < 0.6) continue;
          const h = (0.26 + 0.42 * hash2(gx, gz, 54) * patch) * Math.min(1, (R3 - d) / 2.5 + 0.25);
          col.setScalar(0.85 + 0.5 * hash2(gx, gz, 55));
          // 秋の黄金色・夏の枯れ葉まじりの緑
          col.multiply(col2.setRGB(1.5 + 1.9 * marsh.turn, 1.35 + 0.75 * marsh.turn, 1.1));
          put(grass, x, surf(x, z) - 0.02, z, hash2(gx, gz, 56) * 6.3, h * 1.7, h, h * 1.7);
        }
      }
      for (const m of all) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    },
  };
}
