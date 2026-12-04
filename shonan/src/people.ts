// 人：関節（腿・すね・上腕・前腕）を頂点シェーダーで動かす。走る・歩く・立つ・座る・飲む・食べる・応援・手渡し。
// 1 体 約 170 三角形。全員を 1 回のインスタンス描画で。
import * as THREE from 'three';

/** 動きの種類（aAnim.y） */
export const enum Mode { Stand = 0, Walk = 1, Run = 2, SitGround = 3, Drink = 4, Eat = 5, Cheer = 6, Clap = 7, HandOut = 8, SitCurb = 9, Stretch = 10 }

// 骨：0 胴・頭、1 左腿、2 右腿、3 左すね、4 右すね、5 左上腕、6 右上腕、7 左前腕、8 右前腕
interface Part { g: THREE.BufferGeometry; c: [number, number, number]; mask: number; bone: number }

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g.toNonIndexed();
}

function merge(parts: Part[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], mask: number[] = [], bone: number[] = [];
  for (const p of parts) {
    const a = p.g.getAttribute('position'), n = p.g.getAttribute('normal');
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(...p.c); mask.push(p.mask); bone.push(p.bone);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 1));
  g.setAttribute('aBone', new THREE.Float32BufferAttribute(bone, 1));
  return g;
}

const SKIN: [number, number, number] = [0.93, 0.76, 0.62];
const HAIR: [number, number, number] = [0.12, 0.1, 0.09];
const W: [number, number, number] = [1, 1, 1];

/**
 * 人の形（+Z が前、足元が原点、背 1.7m）。mask 1 は服（人ごとの色 aTint）、0.55 は下（色を半分）。
 * kind 'runner' はショートパンツと脚、マイボトルを右手に。'person' は長ズボンと上着。
 */
export function personGeometry(kind: 'runner' | 'person'): THREE.BufferGeometry {
  const r = kind === 'runner';
  const leg: [number, number, number] = r ? SKIN : [0.22, 0.22, 0.26];
  const shorts: [number, number, number] = r ? [0.12, 0.12, 0.15] : [0.22, 0.22, 0.26];
  const shoe: [number, number, number] = r ? [0.95, 0.95, 0.95] : [0.18, 0.15, 0.13];
  const parts: Part[] = [
    // 胴・頭（骨 0）
    { g: box(0.36, 0.5, 0.21, 0, 1.2, 0), c: W, mask: 1, bone: 0 },
    { g: box(0.34, 0.16, 0.2, 0, 0.93, 0), c: shorts, mask: 0, bone: 0 }, // 腰
    { g: box(0.19, 0.23, 0.21, 0, 1.56, 0.01), c: SKIN, mask: 0, bone: 0 },
    { g: box(0.21, 0.08, 0.23, 0, 1.7, 0), c: HAIR, mask: r ? 0.4 : 0, bone: 0 }, // 帽子・髪
    // 腿（腰 0.95 → 膝 0.52）
    { g: box(0.14, 0.43, 0.15, -0.09, 0.735, 0), c: r ? shorts : leg, mask: 0, bone: 1 },
    { g: box(0.14, 0.43, 0.15, 0.09, 0.735, 0), c: r ? shorts : leg, mask: 0, bone: 2 },
    // すね（膝 0.52 → 足首）と靴
    { g: box(0.11, 0.46, 0.12, -0.09, 0.29, 0), c: leg, mask: 0, bone: 3 },
    { g: box(0.11, 0.46, 0.12, 0.09, 0.29, 0), c: leg, mask: 0, bone: 4 },
    { g: box(0.12, 0.08, 0.25, -0.09, 0.04, 0.05), c: shoe, mask: 0, bone: 3 },
    { g: box(0.12, 0.08, 0.25, 0.09, 0.04, 0.05), c: shoe, mask: 0, bone: 4 },
    // 上腕（肩 1.42 → 肘 1.15）
    { g: box(0.09, 0.28, 0.1, -0.235, 1.285, 0), c: W, mask: 1, bone: 5 },
    { g: box(0.09, 0.28, 0.1, 0.235, 1.285, 0), c: W, mask: 1, bone: 6 },
    // 前腕（肘 1.15 → 手）
    { g: box(0.08, 0.27, 0.09, -0.235, 1.01, 0), c: r ? SKIN : W, mask: r ? 0 : 1, bone: 7 },
    { g: box(0.08, 0.27, 0.09, 0.235, 1.01, 0), c: r ? SKIN : W, mask: r ? 0 : 1, bone: 8 },
  ];
  if (r) parts.push({ g: box(0.07, 0.16, 0.07, 0.235, 0.86, 0.04), c: [0.55, 0.8, 0.95], mask: 0, bone: 8 }); // マイボトル
  return merge(parts);
}

// 頂点シェーダーの部品：骨ごとの角度を動きの種類から計算し、腿→すね、上腕→前腕の順に回す
const ANIM_PARS = /* glsl */`
attribute float aBone;
attribute vec4 aAnim; // x 位相, y 動き, z 強さ（跳ねる・疲れ）, w 人ごとの乱数
vec3 rotX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 rotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
// 角度：thighL, thighR, kneeL, kneeR, armL, armR, elbowL, elbowR, lean, drop(y), bob(y), twist
void poseAngles(out float th[2], out float kn[2], out float ar[2], out float el[2], out float lean, out float drop, out float bob, out float side[2]) {
  float ph = aAnim.x; int m = int(aAnim.y + 0.5); float k = aAnim.z; float rnd = aAnim.w;
  th[0] = 0.0; th[1] = 0.0; kn[0] = 0.0; kn[1] = 0.0; ar[0] = 0.0; ar[1] = 0.0; el[0] = 0.15; el[1] = 0.15;
  lean = 0.0; drop = 0.0; bob = 0.0; side[0] = 0.0; side[1] = 0.0;
  float s = sin(ph), c = cos(ph);
  if (m == 2) { // 走る：腿 ±、膝は後ろへ振るときに大きく曲がる、腕は逆位相で肘を曲げる
    float amp = 0.55 + 0.35 * k;
    th[0] = -amp * s - 0.12; th[1] = amp * s - 0.12;
    kn[0] = 0.25 + (0.9 + 0.5 * k) * max(0.0, sin(ph + 1.9)); kn[1] = 0.25 + (0.9 + 0.5 * k) * max(0.0, sin(ph + 1.9 + 3.14159));
    ar[0] = 0.55 * s; ar[1] = -0.55 * s; el[0] = -1.45; el[1] = -1.45;
    lean = 0.14 + 0.06 * k; bob = (0.035 + 0.04 * k) * abs(sin(ph + 0.4));
  } else if (m == 1) { // 歩く
    th[0] = -0.38 * s; th[1] = 0.38 * s;
    kn[0] = 0.55 * max(0.0, sin(ph + 1.6)); kn[1] = 0.55 * max(0.0, sin(ph + 1.6 + 3.14159));
    ar[0] = 0.32 * s; ar[1] = -0.32 * s; el[0] = -0.35; el[1] = -0.35; lean = 0.04 + 0.08 * k; bob = 0.02 * abs(s);
  } else if (m == 0) { // 立つ（少し揺れる）
    ar[0] = 0.05 * sin(ph * 0.5 + rnd * 6.0); ar[1] = -0.05 * sin(ph * 0.5 + rnd * 6.0); el[0] = -0.2; el[1] = -0.2;
    side[0] = -0.08; side[1] = 0.08;
  } else if (m == 3) { // 地面に座る（脚を前へ、手を後ろにつく）
    th[0] = -1.5; th[1] = -1.35; kn[0] = 0.25 + 0.5 * rnd; kn[1] = 0.6; ar[0] = 0.55; ar[1] = 0.55; el[0] = 0.0; el[1] = 0.0;
    lean = -0.18; drop = 0.86;
  } else if (m == 9) { // 縁石・椅子に座る
    th[0] = -1.5; th[1] = -1.5; kn[0] = 1.5; kn[1] = 1.45; ar[0] = -0.35; ar[1] = -0.35; el[0] = -0.9; el[1] = -0.9; lean = 0.12; drop = 0.47;
  } else if (m == 4) { // 飲む：マイボトルを口へ（ジャグから注ぐ・飲む）
    float sip = 0.5 + 0.5 * sin(ph * 0.35);
    ar[1] = -1.2 - 0.9 * sip; el[1] = -1.5 - 0.5 * sip; ar[0] = -0.5; el[0] = -1.2; lean = -0.12 * sip;
  } else if (m == 5) { // 食べながら歩く
    th[0] = -0.25 * s; th[1] = 0.25 * s; kn[0] = 0.4 * max(0.0, sin(ph + 1.6)); kn[1] = 0.4 * max(0.0, sin(ph + 1.6 + 3.14159));
    float bite = max(0.0, sin(ph * 0.45));
    ar[1] = -0.9 - 1.0 * bite; el[1] = -1.6 - 0.4 * bite; ar[0] = 0.15 * s; el[0] = -0.5; bob = 0.015 * abs(s);
  } else if (m == 6) { // 応援：両手を上げて振る、跳ねる
    float wv = sin(ph * 2.2);
    ar[0] = -2.75 + 0.25 * wv; ar[1] = -2.75 - 0.25 * wv; el[0] = -0.2; el[1] = -0.2;
    side[0] = -0.35 - 0.2 * wv; side[1] = 0.35 - 0.2 * wv;
    bob = 0.12 * k * max(0.0, sin(ph * 2.0));
    kn[0] = 0.25 * k * max(0.0, -sin(ph * 2.0)); kn[1] = kn[0]; th[0] = -kn[0] * 0.5; th[1] = th[0];
  } else if (m == 7) { // 拍手
    float cl = 0.5 + 0.5 * sin(ph * 5.0);
    ar[0] = -1.1; ar[1] = -1.1; el[0] = -0.7; el[1] = -0.7; side[0] = 0.25 * cl; side[1] = -0.25 * cl;
  } else if (m == 8) { // 手渡し（ボランティア）
    ar[1] = -1.35 + 0.15 * sin(ph); el[1] = -0.15; ar[0] = -0.2; el[0] = -0.4; lean = 0.08;
  } else if (m == 10) { // 準備運動（屈伸・伸び）
    float q = 0.5 + 0.5 * sin(ph * 0.7);
    th[0] = -0.9 * q; th[1] = -0.9 * q; kn[0] = 1.6 * q; kn[1] = 1.6 * q; drop = 0.32 * q; lean = 0.4 * q;
    ar[0] = -1.2 * q - 1.6 * (1.0 - q); ar[1] = ar[0];
  }
}
vec3 animate(vec3 p, bool isNormal) {
  float th[2]; float kn[2]; float ar[2]; float el[2]; float lean; float drop; float bob; float side[2];
  poseAngles(th, kn, ar, el, lean, drop, bob, side);
  int b = int(aBone + 0.5);
  vec3 q = p;
  vec3 hip = vec3(0.0, 0.95, 0.0), knee = vec3(0.0, 0.52, 0.0), sh = vec3(0.0, 1.42, 0.0), elb = vec3(0.0, 1.15, 0.0);
  if (b == 3 || b == 4) { int i = b - 3; q = isNormal ? rotX(q, kn[i]) : rotX(q - knee, kn[i]) + knee; b = b - 2; }
  if (b == 1 || b == 2) { int i = b - 1; q = isNormal ? rotX(q, th[i]) : rotX(q - hip, th[i]) + hip; }
  if (b == 7 || b == 8) { int i = b - 7; q = isNormal ? rotX(q, el[i]) : rotX(q - elb, el[i]) + elb; b = b - 2; }
  if (b == 5 || b == 6) {
    int i = b - 5;
    vec3 o = vec3(i == 0 ? -0.235 : 0.235, 1.42, 0.0);
    // 横へ開く（z 軸まわり）→ 前後に振る（x 軸まわり）
    float a = side[i]; float c = cos(a), s = sin(a);
    vec3 v = isNormal ? q : q - o;
    v = vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
    v = rotX(v, ar[i]);
    q = isNormal ? v : v + o;
  }
  // 前傾（腰まわり）・座る・跳ねる
  q = isNormal ? rotX(q, lean) : rotX(q - hip, lean) + hip;
  if (!isNormal) q.y += bob - drop;
  return q;
}
`;

function patch(sh: { vertexShader: string }, withNormal: boolean) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aMask;\nattribute vec3 aTint;\n' + ANIM_PARS)
    .replace('#include <begin_vertex>', 'vec3 transformed = animate(vec3(position), false);');
  if (withNormal) sh.vertexShader = sh.vertexShader
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = animate(vec3(normal), true);')
    .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_COLOR\n vColor.rgb = mix(vColor.rgb, vColor.rgb * aTint, aMask);\n#endif');
}

/** 動く人々（インスタンス描画）。見える人だけを前に詰めて count を変える */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private tintBase: Float32Array;
  private tint: THREE.InstancedBufferAttribute;
  private anim: THREE.InstancedBufferAttribute;
  private M: Float32Array;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, max: number, colorOf: (i: number, c: THREE.Color) => void) {
    const g = geo.clone();
    this.tintBase = new Float32Array(max * 3);
    const c = new THREE.Color();
    for (let i = 0; i < max; i++) { colorOf(i, c); this.tintBase[i * 3] = c.r; this.tintBase[i * 3 + 1] = c.g; this.tintBase[i * 3 + 2] = c.b; }
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.tint.setUsage(THREE.DynamicDrawUsage);
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.anim.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aTint', this.tint); g.setAttribute('aAnim', this.anim);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => patch(sh, true);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => patch(sh, false);
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.customDepthMaterial = depth;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.M = this.mesh.instanceMatrix.array as Float32Array;
  }
  begin() { this.n = 0; }
  /** 人 i を置く。向き（cos, sin）は +Z を進む向きへ回す。scale は遠くで大きく見せる倍率 */
  put(i: number, x: number, y: number, z: number, cos: number, sin: number, s: number, phase: number, mode: number, k: number, rnd: number) {
    const j = this.n++;
    const M = this.M, o = j * 16;
    M[o] = cos * s; M[o + 1] = 0; M[o + 2] = -sin * s; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = sin * s; M[o + 9] = 0; M[o + 10] = cos * s; M[o + 11] = 0;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    const T = this.tint.array as Float32Array, B = this.tintBase;
    T[j * 3] = B[i * 3]; T[j * 3 + 1] = B[i * 3 + 1]; T[j * 3 + 2] = B[i * 3 + 2];
    const A = this.anim.array as Float32Array;
    A[j * 4] = phase; A[j * 4 + 1] = mode; A[j * 4 + 2] = k; A[j * 4 + 3] = rnd;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true; this.tint.needsUpdate = true; this.anim.needsUpdate = true;
    this.mesh.instanceMatrix.clearUpdateRanges(); this.tint.clearUpdateRanges(); this.anim.clearUpdateRanges();
    if (this.n) { this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16); this.tint.addUpdateRange(0, this.n * 3); this.anim.addUpdateRange(0, this.n * 4); }
  }
  get count() { return this.n; }
}
