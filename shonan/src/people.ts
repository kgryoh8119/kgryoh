// 人：13 本の骨（腰・胸・頭・腿・すね・足・上腕・前腕）を、モーションキャプチャの周期で動かす。
// 走る・ジョグ・歩くは CMU モーションキャプチャ（data/motion.json）。立つ・座る・飲む・食べる・応援・拍手・手渡し・準備運動は、同じ骨に角度を与えて作る。
// 服装（上下の色と丈・帽子・手袋・アームカバー・ゲイター・靴・ベスト・仮装）は人ごとに変え、全員を 1 回のインスタンス描画で。
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import motion from '../data/motion.json';

/** 撮影用デバッグ: #pdetail=0.15 で人のジオメトリの分割数を落とす（GPUの無い機械での素材撮影用。既定1=通常） */
export const PEOPLE_DETAIL = (() => {
  try { const v = new URLSearchParams(location.hash.slice(1)).get('pdetail'); return v ? Math.max(0.05, Math.min(1, +v)) : 1; } catch { return 1; }
})();

/** 動きの種類（aAnim.y） */
export const enum Mode { Stand = 0, Walk = 1, Run = 2, SitGround = 3, Drink = 4, Eat = 5, Cheer = 6, Clap = 7, HandOut = 8, SitCurb = 9, Stretch = 10, Pistol = 11, Wheel = 12 }

/** 服装 */
export interface Style {
  top: THREE.Color; bottom: THREE.Color; shoe: THREE.Color; accent: THREE.Color;
  sleeve: number; // 0 袖なし 1 半袖 2 長袖
  legs: number; // 0 短パン 1 ハーフタイツ 2 ロングタイツ 3 長ズボン
  head: number; // 0 なし 1 キャップ 2 サンバイザー 3 ニット帽 4 ヘアバンド
  costume: number; // 0 なし 1 サンタ 2 チュチュ 3 マント 4 耳 5 アフロ
  skin: number; hair: number; // 0〜1
  flags: number; // F_* の和
  female: number; height: number; // 身長の倍率（1 = 1.72m）
}
export const F_GLOVE = 1, F_ARMW = 2, F_CALF = 4, F_VEST = 8, F_BELT = 16, F_BIB = 32, F_COAT = 64, F_SCARF = 128, F_LONGSOCK = 256, F_DARKSOLE = 512, F_TOWEL = 1024; // F_TOWEL: ゴール後のメダル・タオルポンチョ（aAnim.z>=2.4 でメダル、>=2.9 でタオルも）
export function newStyle(): Style {
  return { top: new THREE.Color(1, 1, 1), bottom: new THREE.Color(0.1, 0.1, 0.1), shoe: new THREE.Color(1, 1, 1), accent: new THREE.Color(0.1, 0.1, 0.1), sleeve: 1, legs: 0, head: 0, costume: 0, skin: 0.3, hair: 0, flags: 0, female: 0, height: 1 };
}

// ---- 骨と動き -------------------------------------------------------------------
const NB = 13; // hips chest head thighL thighR shinL shinR footL footR armL armR foreL foreR
const PARENT: number[] = motion.parent;
const NF = motion.N; // 1 周期のフレーム数
const ARM_UP = 0.09; // BVH の肩は低めなので、上腕・前腕の付け根を胸の向きに沿って 9cm 上げる
const REST = motion.rest.map((p: number[]) => new THREE.Vector3(p[0], p[1], p[2]));
for (const b of [9, 10, 11, 12]) REST[b].y += ARM_UP;
// 立った時の足首の高さ（靴底から）
const ANKLE = 0.075;

// クリップの並び（シェーダーと同じ）
const C_WALK = 0, C_JOG = 1, C_RUN = 2, C_STAND = 3, C_SITG = 4, C_DRINK = 5, C_EAT = 6, C_CHEER = 7, C_CLAP = 8, C_HAND = 9, C_SITC = 10, C_STRETCH = 11, C_PISTOL = 12, C_WHEEL = 13;
const NCLIP = 14;
/** 走り（mocap）の 1 周期で進む距離（m、身長 1.72m のとき）：歩く・ジョグ・走る */
export const CYCLE = { walk: motion.clips[0].cycle, jog: motion.clips[1].cycle, run: motion.clips[2].cycle };
export const CLIP_SPEED = { walk: motion.clips[0].cycle / motion.clips[0].T, jog: motion.clips[1].cycle / motion.clips[1].T, run: motion.clips[2].cycle / motion.clips[2].T };

// ---- 速度帯・疲労によるフォーム（東京のみ aAnim.w に詰めて渡す。ほかの大会は従来どおり）----
// aAnim.w = 人ごとの乱数（0〜1）+ 10×(1+round(form×8))。form 0=フレッシュ〜1=崩れたフォーム。
// エリート（s=2、約2:50/km）はストライド+10%・前傾約4.6°、30km以降の遅い市民は
// ストライド最大-22%・前傾+約9°・頭が下がり腕振りが落ちる（シェーダー側で骨を変形）。
/** 距離と記録から疲労フォーム 0〜1（28kmから効き始め、記録が遅い人ほど崩れる） */
export function formOf(dKm: number, netSec: number, rnd: number): number {
  const u = Math.min(1, Math.max(0, (dKm - 28) / 10));
  const slow = Math.min(1, Math.max(0, (netSec - 12600) / 7200)); // 3:30 以下 0 〜 5:30 以上 1
  return u * u * (3 - 2 * u) * (0.25 + 0.75 * slow) * (0.65 + 0.35 * rnd);
}
/** ストライドの倍率（s: 0 歩く〜2 走る）。位相の進み（loco の周期長）にも同じ倍率を掛けて足滑りを防ぐ */
export function strideFactor(s: number, form: number): number {
  return 1 + 0.10 * Math.max(0, s - 1) - form * (0.12 + 0.10 * Math.min(1, s));
}
/** 前傾（rad）。エリートは速さで、疲労では猫背で増える */
export function leanAngle(s: number, form: number, walk: boolean): number {
  return walk ? 0.14 * form : 0.03 + 0.05 * Math.max(0, s - 1) + 0.16 * form;
}

type Frame = { q: THREE.Quaternion[]; p: THREE.Vector3[] };
const tmpV = new THREE.Vector3();

function mocapFrames(ci: number): Frame[] {
  const c = motion.clips[ci];
  const out: Frame[] = [];
  for (let k = 0; k < NF; k++) {
    const q = c.q[k].map((a: number[]) => new THREE.Quaternion(a[0], a[1], a[2], a[3]));
    const p = c.p[k].map((a: number[]) => new THREE.Vector3(a[0], a[1], a[2]));
    const up = new THREE.Vector3(0, ARM_UP, 0).applyQuaternion(q[1]);
    for (const b of [9, 10, 11, 12]) p[b].add(up);
    out.push({ q, p });
  }
  return out;
}

const eul = new THREE.Euler();
/** 角度（x 曲げ、z 開く、y ひねり の順）→ 四元数 */
function E(x = 0, z = 0, y = 0) { eul.set(x, y, z, 'YZX'); return new THREE.Quaternion().setFromEuler(eul); }
type Pose = { root: THREE.Vector3; rootQ: THREE.Quaternion; L: (THREE.Quaternion | undefined)[]; snap: boolean };
const SOLE = [new THREE.Vector3(0, -ANKLE, -0.07), new THREE.Vector3(0, -ANKLE, 0.21)];
function fkPose(ps: Pose): Frame {
  const q: THREE.Quaternion[] = [], p: THREE.Vector3[] = [];
  q[0] = ps.rootQ.clone(); p[0] = ps.root.clone();
  for (let b = 1; b < NB; b++) {
    const pa = PARENT[b];
    q[b] = q[pa].clone().multiply(ps.L[b] ?? new THREE.Quaternion());
    p[b] = p[pa].clone().add(tmpV.copy(REST[b]).sub(REST[pa]).applyQuaternion(q[pa]));
  }
  if (ps.snap) {
    let lo = Infinity;
    for (const b of [7, 8]) for (const s of SOLE) lo = Math.min(lo, p[b].y + tmpV.copy(s).applyQuaternion(q[b]).y);
    for (const v of p) v.y -= lo;
  }
  return { q, p };
}
function standBase(): Pose {
  const L: THREE.Quaternion[] = [];
  L[3] = E(0, 0.03); L[4] = E(0, -0.03);
  L[9] = E(0.02, 0.1); L[10] = E(0.02, -0.1); L[11] = E(-0.25); L[12] = E(-0.25); L[2] = E(0.05);
  return { root: REST[0].clone(), rootQ: new THREE.Quaternion(), L, snap: true };
}
const TAU = Math.PI * 2;
function procFrames(f: (u: number) => Pose): Frame[] { const o: Frame[] = []; for (let k = 0; k < NF; k++) o.push(fkPose(f(k / NF))); return o; }

function buildClips(): Frame[][] {
  const clips: Frame[][] = [];
  clips[C_WALK] = mocapFrames(0); clips[C_JOG] = mocapFrames(1); clips[C_RUN] = mocapFrames(2);
  clips[C_STAND] = procFrames((u) => { const s = standBase(); s.L[1] = E(0.03 + 0.012 * Math.sin(TAU * u)); s.rootQ = E(0, 0.015 * Math.sin(TAU * u)); return s; });
  clips[C_SITG] = procFrames((u) => {
    const L: THREE.Quaternion[] = [];
    L[3] = E(-1.3, 0.14); L[4] = E(-1.05, -0.12); L[5] = E(0.35); L[6] = E(1.15); L[7] = E(0.2); L[8] = E(-0.25);
    L[1] = E(0.12 + 0.015 * Math.sin(TAU * u)); L[2] = E(0.12);
    L[9] = E(0.6, 0.3); L[10] = E(0.6, -0.3); L[11] = E(0.05); L[12] = E(0.05);
    return { root: new THREE.Vector3(0, 0.2, 0), rootQ: E(-0.28), L, snap: false };
  });
  clips[C_DRINK] = procFrames((u) => {
    const s = standBase(); const sip = 0.5 + 0.5 * Math.sin(TAU * u);
    s.L[10] = E(-1.45 - 0.3 * sip, -0.05, -0.5); s.L[12] = E(-1.95); s.L[2] = E(-0.28 * sip); s.L[9] = E(-0.3, 0.12); s.L[11] = E(-0.7);
    return s;
  });
  clips[C_EAT] = clips[C_WALK].map((fr, k) => {
    const u = k / NF, bite = Math.max(0, Math.sin(TAU * 2 * u));
    const q = fr.q.map((x) => x.clone()), p = fr.p.map((x) => x.clone());
    q[10] = q[1].clone().multiply(E(-1.2 - 0.35 * bite, -0.05, -0.55));
    p[10] = p[1].clone().add(tmpV.copy(REST[10]).sub(REST[1]).applyQuaternion(q[1]));
    q[12] = q[10].clone().multiply(E(-2.0));
    p[12] = p[10].clone().add(tmpV.copy(REST[12]).sub(REST[10]).applyQuaternion(q[10]));
    return { q, p };
  });
  clips[C_CHEER] = procFrames((u) => {
    const s = standBase(); const w = Math.sin(TAU * 3 * u), b = Math.max(0, Math.sin(TAU * 3 * u + 1));
    s.L[9] = E(-0.25, 2.65 + 0.3 * w); s.L[10] = E(-0.25, -2.65 + 0.3 * w); s.L[11] = E(-0.25); s.L[12] = E(-0.25);
    s.L[3] = E(-0.35 * b, 0.04); s.L[4] = E(-0.35 * b, -0.04); s.L[5] = E(0.7 * b); s.L[6] = E(0.7 * b); s.L[7] = E(-0.35 * b); s.L[8] = E(-0.35 * b);
    return s;
  });
  clips[C_CLAP] = procFrames((u) => {
    const s = standBase(); const c = 0.5 + 0.5 * Math.cos(TAU * 6 * u);
    s.L[9] = E(-1.1, 0, -(0.2 + 0.4 * c)); s.L[10] = E(-1.1, 0, 0.2 + 0.4 * c); s.L[11] = E(-0.9); s.L[12] = E(-0.9);
    return s;
  });
  clips[C_HAND] = procFrames((u) => {
    const s = standBase();
    s.L[10] = E(-1.3 + 0.1 * Math.sin(TAU * u), -0.05); s.L[12] = E(-0.2); s.L[9] = E(-0.55, 0.05); s.L[11] = E(-1.3); s.L[1] = E(0.12);
    return s;
  });
  clips[C_SITC] = procFrames((u) => {
    const L: THREE.Quaternion[] = [];
    L[3] = E(-1.5, 0.08); L[4] = E(-1.5, -0.08); L[5] = E(1.45); L[6] = E(1.4); L[7] = E(0.05); L[8] = E(0.1);
    L[1] = E(0.22 + 0.015 * Math.sin(TAU * u)); L[2] = E(0.05);
    L[9] = E(-0.55, 0.08); L[10] = E(-0.55, -0.08); L[11] = E(-0.8); L[12] = E(-0.8);
    return { root: new THREE.Vector3(0, 0.56, 0), rootQ: new THREE.Quaternion(), L, snap: false };
  });
  clips[C_STRETCH] = procFrames((u) => {
    const s = standBase(); const q = 0.5 - 0.5 * Math.cos(TAU * u);
    s.L[3] = E(-1.35 * q, 0.06); s.L[4] = E(-1.35 * q, -0.06); s.L[5] = E(2.2 * q); s.L[6] = E(2.2 * q); s.L[7] = E(-0.85 * q); s.L[8] = E(-0.85 * q);
    s.L[1] = E(0.45 * q); s.L[9] = E(-1.4 * q, 0.1); s.L[10] = E(-1.4 * q, -0.1);
    return s;
  });
  // スターター：右手（ピストル）を真上に挙げ、左手で左の耳をふさぐ
  clips[C_PISTOL] = procFrames((u) => {
    const s = standBase();
    s.L[10] = E(-0.15, -2.95 + 0.01 * Math.sin(TAU * u)); s.L[12] = E(-0.05);
    s.L[9] = E(-0.9, 0.95); s.L[11] = E(-2.3); s.L[2] = E(0.03, 0, 0.12); s.L[1] = E(-0.02);
    return s;
  });
  // 車いすレーサー：低いシートに座り、体を前に倒して両腕でリムを押す（両腕同時、押す→戻すの周期）
  clips[C_WHEEL] = procFrames((u) => {
    const L: THREE.Quaternion[] = [];
    const a = Math.sin(TAU * u), b = Math.cos(TAU * u);
    L[3] = E(-1.95, 0.05); L[4] = E(-1.95, -0.05); // 腿は膝を上げて前へ（レーサーの座り方）
    L[5] = E(1.55); L[6] = E(1.55); // すねは前下がり、足首は高さ約0.16m・前方0.58m（フットレストの上）
    L[7] = E(-0.2); L[8] = E(-0.2);
    L[1] = E(0.82 + 0.10 * a); // 胸を前に倒し、押すたびに揺れる
    L[2] = E(-0.52 - 0.06 * a); // 顔は前へ
    L[9] = E(-0.72 + 0.48 * a, 0.24 + 0.08 * b); L[10] = E(-0.72 + 0.48 * a, -0.24 - 0.08 * b);
    L[11] = E(-0.55 + 0.38 * b); L[12] = E(-0.55 + 0.38 * b); // 肘の曲げ伸ばしで円を描く
    return { root: new THREE.Vector3(0, 0.42 + 0.012 * a, -0.04), rootQ: E(0.12), L, snap: false };
  });
  return clips;
}

function motionTexture(): THREE.DataTexture {
  const clips = buildClips();
  const W = NB * 2, H = NCLIP * NF;
  const data = new Float32Array(W * H * 4);
  for (let c = 0; c < NCLIP; c++) {
    for (let b = 0; b < NB; b++) {
      let prev: THREE.Quaternion | null = null;
      for (let k = 0; k < NF; k++) {
        const fr = clips[c][k];
        const q = fr.q[b].clone(); if (prev && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev = q;
        const o = ((c * NF + k) * W + b * 2) * 4;
        data[o] = q.x; data[o + 1] = q.y; data[o + 2] = q.z; data[o + 3] = q.w;
        data[o + 4] = fr.p[b].x; data[o + 5] = fr.p[b].y; data[o + 6] = fr.p[b].z; data[o + 7] = 1;
      }
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// ---- 形 ------------------------------------------------------------------------
// 部位（aBP.y）。服装で色・見える見えないが変わる
const P = {
  SKIN: 0, HAIR: 1, TOP: 2, UPARM: 3, FOREARM: 4, HAND: 5, SHORTS: 6, THIGHLO: 7, SHINUP: 8, SOCK: 9, SHOE: 10, SOLE: 11,
  CAP: 12, BEANIE: 14, SANTAHAT: 15, BIB: 16, TUTU: 17, CAPE: 18, BEARD: 19, EARS: 20, AFRO: 21, PONY: 22, COAT: 23, SCARF: 24,
  VEST: 25, BELT: 26, VISOR: 27, HEADBAND: 28, POM: 29, CHAIR: 30, EYE: 31, SHOELACE: 32, BROW: 33, MOUTH: 34, MOUTHO: 35, WHITE: 36, LIP: 37, TOWEL: 38, MEDAL: 39,
};

class Builder {
  pos: number[] = []; nor: number[] = []; bp: number[] = []; idx: number[] = [];
  /** 頂点を共有して法線をなめらかに（flat：箱など、角を立てたい物は面ごとの法線のまま） */
  private add(g: THREE.BufferGeometry, bone: number, part: number, flat = false) {
    // 撮影LOD（#pdetail<0.5）: 顔・仮装・小物など遠景で見えない部位は作らない（頂点削減）
    if (PEOPLE_DETAIL < 0.5 && [14, 15, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 39].includes(part)) return;
    let ng = g;
    if (!flat) {
      ng = g.clone(); ng.deleteAttribute('uv'); ng.deleteAttribute('normal');
      ng = mergeVertices(ng, 1e-4); ng.computeVertexNormals();
    }
    const a = ng.getAttribute('position'), n = ng.getAttribute('normal'), o = this.pos.length / 3;
    for (let i = 0; i < a.count; i++) { this.pos.push(a.getX(i), a.getY(i), a.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.bp.push(bone, part); }
    const ix = ng.index;
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(o + ix.getX(i));
    else for (let i = 0; i < a.count; i++) this.idx.push(o + i);
  }
  /** a から c へ、楕円の断面（幅 w・奥行き d）がしだいに変わる筒 */
  tube(bone: number, part: number, a: THREE.Vector3, c: THREE.Vector3, wa: number, da: number, wc: number, dc: number, sides = 8, cz = 0) {
    sides = Math.max(PEOPLE_DETAIL < 1 ? 4 : 12, Math.round(sides * 1.6 * PEOPLE_DETAIL));
    const g = new THREE.CylinderGeometry(1, 1, 1, sides, PEOPLE_DETAIL < 0.5 ? 1 : 2, PEOPLE_DETAIL < 0.5);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5; // 0 下 1 上
      const w = wa + (wc - wa) * (1 - t), d = da + (dc - da) * (1 - t);
      // 下が a、上が c とする（a.y > c.y でも同じ式）
      const base = new THREE.Vector3().lerpVectors(c, a, t);
      p.setXYZ(i, base.x + p.getX(i) * w / 2, base.y, base.z + p.getZ(i) * d / 2 + cz);
    }
    this.add(g, bone, part);
  }
  ball(bone: number, part: number, c: THREE.Vector3, rx: number, ry: number, rz: number, wS = 10, hS = 7, phiLen = Math.PI) {
    const g = new THREE.SphereGeometry(1, Math.max(PEOPLE_DETAIL < 1 ? 4 : 8, Math.round(wS * 1.6 * PEOPLE_DETAIL)), Math.max(PEOPLE_DETAIL < 1 ? 3 : 5, Math.round(hS * 1.6 * PEOPLE_DETAIL)), 0, Math.PI * 2, 0, phiLen); g.scale(rx, ry, rz); g.translate(c.x, c.y, c.z); this.add(g, bone, part);
  }
  box(bone: number, part: number, c: THREE.Vector3, w: number, h: number, d: number, rotX = 0) {
    const g = new THREE.BoxGeometry(w, h, d); if (rotX) g.rotateX(rotX); g.translate(c.x, c.y, c.z); this.add(g, bone, part, true);
  }
  cone(bone: number, part: number, c: THREE.Vector3, r: number, h: number, sides = 8, rotX = 0, rotZ = 0, open = false) {
    const g = new THREE.ConeGeometry(r, h, Math.max(4, Math.round(sides * PEOPLE_DETAIL)), 1, open); if (rotX) g.rotateX(rotX); if (rotZ) g.rotateZ(rotZ); g.translate(c.x, c.y, c.z); this.add(g, bone, part);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aBP', new THREE.Float32BufferAttribute(this.bp, 2));
    g.setIndex(this.idx);
    return g;
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** 人の形（気をつけの姿勢、+Z が前、左が +X、足元が y=0、身長 1.72m）。服・帽子・仮装は全部入れておき、人ごとに見せる物を選ぶ */
export function personGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  const R = REST;
  const hipY = R[0].y; // 1.02
  // 腰（短パン）と胴
  b.tube(0, P.SHORTS, V(0, hipY - 0.15, 0), V(0, hipY + 0.06, 0), 0.33, 0.21, 0.31, 0.19, 10);
  b.tube(1, P.TOP, V(0, hipY + 0.04, -0.005), V(0, 1.22, -0.01), 0.30, 0.19, 0.31, 0.2, 10);
  b.tube(1, P.TOP, V(0, 1.2, -0.01), V(0, 1.43, -0.02), 0.31, 0.2, 0.37, 0.21, 10);
  b.ball(1, P.TOP, V(0, 1.43, -0.02), 0.19, 0.045, 0.105, 10, 4); // 肩の丸み
  // ゼッケン（胸の前）
  b.box(1, P.BIB, V(0, 1.27, 0.103), 0.2, 0.15, 0.008);
  // 首と頭
  b.tube(2, P.SKIN, V(0, 1.4, -0.01), V(0, 1.5, 0), 0.1, 0.1, 0.09, 0.095, 7);
  const hc = V(0, 1.585, 0.012);
  b.ball(2, P.SKIN, hc, 0.082, 0.112, 0.098, 10, 8);
  b.ball(2, P.HAIR, V(0, hc.y + 0.012, hc.z - 0.008), 0.088, 0.108, 0.1, 10, 5, Math.PI * 0.55);
  // 顔：白目・黒目・眉・鼻・耳・口（口は閉じた口と開いた口を持っておき、動きで選ぶ）
  for (const sx of [-1, 1]) {
    b.ball(2, P.WHITE, V(sx * 0.03, hc.y + 0.006, hc.z + 0.084), 0.016, 0.009, 0.01, 8, 5);
    b.ball(2, P.EYE, V(sx * 0.029, hc.y + 0.006, hc.z + 0.092), 0.0075, 0.0078, 0.004, 7, 5);
    b.ball(2, P.BROW, V(sx * 0.031, hc.y + 0.029, hc.z + 0.086), 0.018, 0.0038, 0.006, 7, 4);
    b.ball(2, P.SKIN, V(sx * 0.081, hc.y - 0.004, hc.z - 0.004), 0.013, 0.027, 0.02, 7, 5); // 耳
  }
  b.ball(2, P.SKIN, V(0, hc.y - 0.016, hc.z + 0.092), 0.0095, 0.018, 0.013, 7, 5); // 鼻
  b.ball(2, P.MOUTH, V(0, hc.y - 0.047, hc.z + 0.083), 0.017, 0.0032, 0.007, 8, 4);
  b.ball(2, P.MOUTHO, V(0, hc.y - 0.048, hc.z + 0.083), 0.016, 0.012, 0.007, 8, 5);
  b.ball(2, P.PONY, V(0, hc.y - 0.02, hc.z - 0.12), 0.04, 0.075, 0.04, 7, 5);
  // 帽子など
  b.ball(2, P.CAP, V(0, hc.y + 0.04, hc.z - 0.005), 0.094, 0.085, 0.104, 10, 5, Math.PI * 0.5);
  b.box(2, P.CAP, V(0, hc.y + 0.045, hc.z + 0.135), 0.15, 0.012, 0.09, 0.15); // つば
  b.box(2, P.VISOR, V(0, hc.y + 0.045, hc.z + 0.135), 0.15, 0.012, 0.09, 0.15);
  b.tube(2, P.VISOR, V(0, hc.y + 0.025, hc.z), V(0, hc.y + 0.06, hc.z), 0.178, 0.208, 0.176, 0.206, 10);
  b.ball(2, P.BEANIE, V(0, hc.y + 0.02, hc.z - 0.005), 0.097, 0.118, 0.106, 10, 6, Math.PI * 0.55);
  b.tube(2, P.HEADBAND, V(0, hc.y + 0.035, hc.z), V(0, hc.y + 0.07, hc.z), 0.176, 0.205, 0.172, 0.2, 10);
  b.tube(2, P.SANTAHAT, V(0, hc.y + 0.04, hc.z), V(0, hc.y + 0.08, hc.z), 0.2, 0.22, 0.2, 0.22, 10); // 白い縁は POM の色で
  b.cone(2, P.SANTAHAT, V(0.04, hc.y + 0.2, hc.z - 0.03), 0.095, 0.24, 9, 0, -0.5);
  b.ball(2, P.POM, V(0.12, hc.y + 0.3, hc.z - 0.03), 0.035, 0.035, 0.035, 6, 4);
  b.ball(2, P.BEARD, V(0, hc.y - 0.08, hc.z + 0.05), 0.085, 0.085, 0.07, 9, 6);
  b.cone(2, P.EARS, V(-0.06, hc.y + 0.12, hc.z), 0.035, 0.08, 4); b.cone(2, P.EARS, V(0.06, hc.y + 0.12, hc.z), 0.035, 0.08, 4);
  b.ball(2, P.AFRO, V(0, hc.y + 0.05, hc.z - 0.01), 0.16, 0.15, 0.16, 10, 7);
  b.tube(1, P.SCARF, V(0, 1.38, -0.01), V(0, 1.46, -0.005), 0.16, 0.16, 0.15, 0.15, 9);
  // ベスト（給水ボトルつき）・ウエストポーチ・コート・マント・チュチュ
  b.tube(1, P.VEST, V(0, 1.12, -0.012), V(0, 1.42, -0.022), 0.315, 0.215, 0.38, 0.225, 10);
  b.box(1, P.VEST, V(-0.07, 1.28, 0.12), 0.05, 0.11, 0.04); b.box(1, P.VEST, V(0.07, 1.28, 0.12), 0.05, 0.11, 0.04);
  b.tube(0, P.BELT, V(0, hipY - 0.03, 0), V(0, hipY + 0.03, 0), 0.345, 0.225, 0.345, 0.225, 10);
  b.box(0, P.BELT, V(0, hipY, -0.12), 0.15, 0.07, 0.05);
  b.tube(0, P.COAT, V(0, hipY - 0.37, -0.01), V(0, hipY + 0.07, -0.005), 0.42, 0.3, 0.34, 0.22, 10);
  b.box(1, P.CAPE, V(0, 1.02, -0.14), 0.42, 0.78, 0.015, -0.12);
  b.cone(0, P.TUTU, V(0, hipY - 0.06, 0), 0.32, 0.16, 12, 0, 0, true);
  // 完走タオルポンチョ（肩に羽織る布：肩・前・後ろ）と完走メダル。ゴール後だけ見せる（F_TOWEL）
  b.box(1, P.TOWEL, V(0, 1.42, -0.02), 0.46, 0.09, 0.32);
  b.box(1, P.TOWEL, V(0, 1.17, 0.145), 0.37, 0.44, 0.03, 0.06);
  b.box(1, P.TOWEL, V(0, 1.15, -0.175), 0.37, 0.48, 0.03, -0.06);
  b.ball(1, P.MEDAL, V(0, 1.24, 0.17), 0.036, 0.042, 0.012, 8, 6);
  // 脚
  for (const s of [1, -1]) {
    const L = s > 0;
    const th = L ? 3 : 4, sh = L ? 5 : 6, ft = L ? 7 : 8;
    const hj = R[th], kn = R[sh], an = R[ft];
    const x = hj.x;
    b.tube(th, P.SHORTS, V(x, hj.y + 0.03, hj.z - 0.01), V(x * 1.02, 0.7, hj.z - 0.005), 0.165, 0.18, 0.15, 0.155, 8);
    b.tube(th, P.THIGHLO, V(x * 1.02, 0.71, hj.z - 0.005), V(x, kn.y - 0.01, kn.z), 0.145, 0.15, 0.115, 0.12, 8);
    b.tube(sh, P.SHINUP, V(x, kn.y, kn.z), V(x, 0.2, an.z - 0.01), 0.112, 0.118, 0.085, 0.09, 8, 0);
    b.ball(sh, P.SHINUP, V(x, 0.36, kn.z - 0.03), 0.05, 0.1, 0.05, 7, 5); // ふくらはぎ
    b.tube(sh, P.SOCK, V(x, 0.205, an.z - 0.01), V(x, 0.085, an.z - 0.005), 0.085, 0.09, 0.075, 0.08, 8);
    // 靴（足首から前へ）
    b.box(ft, P.SHOE, V(x, 0.055, an.z + 0.065), 0.098, 0.07, 0.27);
    b.box(ft, P.SHOE, V(x, 0.095, an.z + 0.0), 0.09, 0.04, 0.12);
    b.box(ft, P.SOLE, V(x, 0.014, an.z + 0.065), 0.104, 0.028, 0.28);
    b.box(ft, P.SHOELACE, V(x, 0.093, an.z + 0.11), 0.05, 0.012, 0.09);
  }
  // 腕
  for (const s of [1, -1]) {
    const L = s > 0;
    const ua = L ? 9 : 10, fa = L ? 11 : 12;
    const sj = R[ua], ej = R[fa];
    const x = sj.x;
    b.ball(ua, P.UPARM, V(x, sj.y - 0.01, sj.z), 0.055, 0.055, 0.058, 7, 5);
    b.tube(ua, P.UPARM, V(x, sj.y, sj.z), V(x, ej.y, ej.z), 0.095, 0.1, 0.075, 0.078, 7);
    b.tube(fa, P.FOREARM, V(x, ej.y, ej.z), V(x, ej.y - 0.25, ej.z + 0.005), 0.074, 0.076, 0.055, 0.05, 7);
    b.ball(fa, P.HAND, V(x, ej.y - 0.3, ej.z + 0.01), 0.033, 0.065, 0.045, 7, 5);
  }
  // 折りたたみ椅子（縁に座るとき）：座った時の腰の高さ 0.56 に合わせる
  const sy = hipY - 0.56; // 基準の姿勢と座った姿勢の腰の高さの差
  b.box(0, P.CHAIR, V(0, 0.43 + sy, 0.05), 0.42, 0.03, 0.38);
  b.box(0, P.CHAIR, V(0, 0.68 + sy, -0.17), 0.42, 0.42, 0.03, -0.12);
  for (const [cx, cz] of [[-0.19, -0.12], [0.19, -0.12], [-0.19, 0.22], [0.19, 0.22]]) b.box(0, P.CHAIR, V(cx, 0.215 + sy, cz), 0.025, 0.43, 0.025);
  return b.geometry();
}

// ---- シェーダー ------------------------------------------------------------------
const VS_PARS = /* glsl */`
uniform sampler2D uMotion;
uniform vec3 uRest[${NB}];
in vec2 aBP;
in vec4 aAnim; // x 位相（rad、1 周期 2π）, y 動き Mode, z 走りの強さ s（0 歩く 1 ジョグ 2 走る。ゴール後は 2.5 メダル 3 タオル）, w 乱数+10×(1+疲労フォーム×8)（東京のランナーのみ）
in vec4 aCol; // 上・下・靴・小物の色（RGB を 1 つの数に）
in vec4 aSty; // x 袖+4×脚+16×頭+128×仮装, y 肌, z 髪, w フラグ+2048×女性
vec3 unpackRGB(float f) { float r = floor(f / 65536.0); float g = floor((f - r * 65536.0) / 256.0); float b = f - r * 65536.0 - g * 256.0; return vec3(r, g, b) / 255.0; }
const int MODECLIP[13] = int[13](${C_STAND}, ${C_WALK}, ${C_RUN}, ${C_SITG}, ${C_DRINK}, ${C_EAT}, ${C_CHEER}, ${C_CLAP}, ${C_HAND}, ${C_SITC}, ${C_STRETCH}, ${C_PISTOL}, ${C_WHEEL});
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void boneAt(int clip, float u, int b, out vec4 q, out vec3 p) {
  float f = u * ${NF}.0; int f0 = int(floor(f)); float t = f - float(f0); f0 = f0 % ${NF}; int f1 = (f0 + 1) % ${NF};
  int r0 = clip * ${NF} + f0, r1 = clip * ${NF} + f1;
  vec4 qa = texelFetch(uMotion, ivec2(b * 2, r0), 0), qb = texelFetch(uMotion, ivec2(b * 2, r1), 0);
  if (dot(qa, qb) < 0.0) qb = -qb;
  q = normalize(mix(qa, qb, t));
  p = mix(texelFetch(uMotion, ivec2(b * 2 + 1, r0), 0).xyz, texelFetch(uMotion, ivec2(b * 2 + 1, r1), 0).xyz, t);
}
bool hasF(int f, int bit) { return (f / bit) % 2 == 1; }
// 部位の色。見せない部位は hide
vec3 partColor(int part, out bool hide) {
  hide = false;
  int sc = int(aSty.x + 0.5);
  int sleeve = sc % 4, legs = (sc / 4) % 4, head = (sc / 16) % 8, cos_ = sc / 128;
  int fw = int(aSty.w + 0.5); int fl = fw % 2048; float female = float(fw / 2048);
  vec3 aTop = unpackRGB(aCol.x), aBottom = unpackRGB(aCol.y), aShoe = unpackRGB(aCol.z), aAcc = unpackRGB(aCol.w);
  vec3 skin = mix(vec3(0.97, 0.80, 0.66), vec3(0.60, 0.42, 0.30), aSty.y);
  vec3 hair = aSty.z > 0.85 ? vec3(0.62, 0.6, 0.58) : mix(vec3(0.07, 0.06, 0.05), vec3(0.42, 0.28, 0.16), aSty.z);
  vec3 tights = legs == 3 ? aBottom : vec3(0.07, 0.07, 0.08);
  if (part == 0) return skin;
  if (part == 1) { hide = head == 3 || cos_ == 5; return hair; }
  if (part == 2) return aTop;
  if (part == 3) return sleeve >= 1 ? aTop : skin;
  if (part == 4) return sleeve >= 2 ? aTop : (hasF(fl, 2) ? aAcc * 0.25 + 0.05 : skin);
  if (part == 5) return hasF(fl, 1) ? (cos_ == 1 ? vec3(0.95) : aAcc * 0.5 + 0.1) : skin;
  if (part == 6) return aBottom;
  if (part == 7) return legs >= 1 ? tights : skin;
  if (part == 8) return legs >= 2 ? tights : (hasF(fl, 4) ? aAcc : skin);
  if (part == 9) return legs == 3 ? aBottom : (hasF(fl, 256) ? aAcc : vec3(0.93));
  if (part == 10) return aShoe;
  if (part == 11) return hasF(fl, 512) ? aShoe * 0.4 : vec3(0.95);
  if (part == 32) return aShoe * 0.6 + 0.35;
  if (part == 12) { hide = head != 1 || cos_ == 1 || cos_ == 5; return aAcc; }
  if (part == 27) { hide = head != 2 || cos_ == 1; return aAcc; }
  if (part == 14) { hide = head != 3 || cos_ == 1 || cos_ == 5; return aAcc; }
  if (part == 28) { hide = head != 4 || cos_ == 1; return aAcc; }
  if (part == 15) { hide = cos_ != 1; return vec3(0.85, 0.08, 0.1); }
  if (part == 29) { hide = cos_ != 1; return vec3(0.97); }
  if (part == 19) { hide = cos_ != 1; return vec3(0.97); }
  if (part == 16) { hide = !hasF(fl, 32); return vec3(0.98); }
  if (part == 17) { hide = cos_ != 2; return aAcc; }
  if (part == 18) { hide = cos_ != 3; return aAcc; }
  if (part == 20) { hide = cos_ != 4; return aAcc; }
  if (part == 21) { hide = cos_ != 5; return aAcc; }
  if (part == 22) { hide = female < 0.5 || head == 3 || cos_ == 5 || cos_ == 1; return hair; }
  if (part == 23) { hide = !hasF(fl, 64); return aTop * 0.92; }
  if (part == 24) { hide = !hasF(fl, 128); return aAcc; }
  if (part == 25) { hide = !hasF(fl, 8); return aAcc; }
  if (part == 26) { hide = !hasF(fl, 16); return vec3(0.1); }
  if (part == 30) { hide = int(aAnim.y + 0.5) != ${Mode.SitCurb}; return vec3(0.15, 0.3, 0.55); }
  if (part == 38) { hide = !hasF(fl, 1024) || aAnim.z < 2.9; return mix(vec3(0.96), aAcc, 0.35); }
  if (part == 39) { hide = !hasF(fl, 1024) || aAnim.z < 2.4; return vec3(0.85, 0.66, 0.22); }
  if (part == 31) return vec3(0.06, 0.05, 0.05);
  if (part == 36) return vec3(0.93, 0.92, 0.9);
  if (part == 33) return hair * 0.85;
  // 口：全力で走る人・疲れて歩く人・応援する人は口を開ける（人ごとの乱数でばらつき）
  if (part == 34 || part == 35) {
    int md = int(aAnim.y + 0.5);
    float rnd_ = fract(aAnim.w);
    bool open_ = (md == ${Mode.Run} && aAnim.z > 1.2 + rnd_ * 0.7) || md == ${Mode.Cheer} || (md == ${Mode.Walk} && rnd_ > 0.7) || md == ${Mode.Drink};
    hide = (part == 35) != open_;
    return part == 35 ? vec3(0.3, 0.09, 0.09) : mix(skin, vec3(0.7, 0.33, 0.32), 0.55);
  }
  return vec3(1.0, 0.0, 1.0);
}
`;

function patch(sh: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, withColor: boolean, tex: THREE.DataTexture) {
  sh.uniforms.uMotion = { value: tex };
  sh.uniforms.uRest = { value: REST };
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\n' + VS_PARS)
    .replace('#include <begin_vertex>', /* glsl */`
      int bone = int(aBP.x + 0.5), part = int(aBP.y + 0.5);
      bool hideP; vec3 pcol = partColor(part, hideP);
      int mode = int(aAnim.y + 0.5);
      float u = fract(aAnim.x / 6.2831853);
      int ca; int cb = -1; float w = 0.0;
      if (mode == ${Mode.Run}) { float s = clamp(aAnim.z, 0.0, 1.999); ca = int(floor(s)); cb = ca + 1; w = s - float(ca); }
      else ca = MODECLIP[mode];
      vec4 bq; vec3 bpos; boneAt(ca, u, bone, bq, bpos);
      if (w > 0.002) { vec4 q2; vec3 p2; boneAt(cb, u, bone, q2, p2); if (dot(bq, q2) < 0.0) q2 = -q2; bq = normalize(mix(bq, q2, w)); bpos = mix(bpos, p2, w); }
      vec3 local = hideP ? uRest[bone] : position;
      // フォーム変形（東京のランナーのみ aAnim.w に疲労フォームが入る。入っていない人は従来どおり）
      float formQ = floor(aAnim.w / 10.0);
      float formOn = step(0.5, formQ);
      float form = clamp((formQ - 1.0) / 8.0, 0.0, 1.0) * formOn;
      float sForm = mode == ${Mode.Run} ? clamp(aAnim.z, 0.0, 2.0) : 0.0;
      if (bone >= 3 && bone <= 8) bpos.z *= 1.0 + formOn * (0.10 * max(0.0, sForm - 1.0) - form * (0.12 + 0.10 * min(1.0, sForm))); // ストライド
      vec3 transformed = qrot(bq, local - uRest[bone]) + bpos;
      if (formOn > 0.5 && (mode == ${Mode.Run} || mode == ${Mode.Walk})) {
        if (bone >= 9) { // 腕振りの低下：疲労で腕が下がり肘が伸びる（エリートは少し前へ）
          float aArm = 0.32 * form - 0.06 * max(0.0, sForm - 1.0);
          vec2 yz = vec2(transformed.y - bpos.y, transformed.z - bpos.z);
          float ca2 = cos(aArm), sa2 = sin(aArm);
          transformed.y = bpos.y + yz.x * ca2 - yz.y * sa2;
          transformed.z = bpos.z + yz.x * sa2 + yz.y * ca2;
        }
        if (bone == 0 || bone == 1 || bone == 2 || bone >= 9) { // 前傾・猫背（腰を軸に上体を倒す）
          float lean = mode == ${Mode.Walk} ? 0.14 * form : 0.03 + 0.05 * max(0.0, sForm - 1.0) + 0.16 * form;
          vec2 yz = vec2(transformed.y - 1.02, transformed.z);
          float cl2 = cos(lean), sl2 = sin(lean);
          transformed.y = 1.02 + yz.x * cl2 - yz.y * sl2;
          transformed.z = yz.x * sl2 + yz.y * cl2;
        }
        if (bone == 2) { // 頭が下がる
          float droop = 0.20 * form;
          vec2 yz = vec2(transformed.y - 1.45, transformed.z);
          float cd2 = cos(droop), sd2 = sin(droop);
          transformed.y = 1.45 + yz.x * cd2 - yz.y * sd2;
          transformed.z = yz.x * sd2 + yz.y * cd2;
        }
      }
      #ifdef USE_COLOR
      vColor = vec4(pcol, 1.0);
      #endif
    `);
  if (withColor) sh.vertexShader = sh.vertexShader
    .replace('#include <beginnormal_vertex>', /* glsl */`
      int bone_n = int(aBP.x + 0.5); int mode_n = int(aAnim.y + 0.5);
      float u_n = fract(aAnim.x / 6.2831853); int ca_n; int cb_n = -1; float w_n = 0.0;
      if (mode_n == ${Mode.Run}) { float s = clamp(aAnim.z, 0.0, 1.999); ca_n = int(floor(s)); cb_n = ca_n + 1; w_n = s - float(ca_n); } else ca_n = MODECLIP[mode_n];
      vec4 nq; vec3 np_; boneAt(ca_n, u_n, bone_n, nq, np_);
      if (w_n > 0.002) { vec4 q2; vec3 p2; boneAt(cb_n, u_n, bone_n, q2, p2); if (dot(nq, q2) < 0.0) q2 = -q2; nq = normalize(mix(nq, q2, w_n)); }
      vec3 objectNormal = qrot(nq, normal);
      float formQn = floor(aAnim.w / 10.0);
      if (formQn > 0.5 && (mode_n == ${Mode.Run} || mode_n == ${Mode.Walk})) {
        float formN = clamp((formQn - 1.0) / 8.0, 0.0, 1.0);
        float sN = mode_n == ${Mode.Run} ? clamp(aAnim.z, 0.0, 2.0) : 0.0;
        float ang = 0.0;
        if (bone_n >= 9) ang += 0.32 * formN - 0.06 * max(0.0, sN - 1.0);
        if (bone_n == 0 || bone_n == 1 || bone_n == 2 || bone_n >= 9) ang += mode_n == ${Mode.Walk} ? 0.14 * formN : 0.03 + 0.05 * max(0.0, sN - 1.0) + 0.16 * formN;
        if (bone_n == 2) ang += 0.20 * formN;
        float cn2 = cos(ang), sn2 = sin(ang);
        objectNormal = vec3(objectNormal.x, objectNormal.y * cn2 - objectNormal.z * sn2, objectNormal.y * sn2 + objectNormal.z * cn2);
      }
    `);
}

const motionTex = motionTexture();

/** 動く人々（インスタンス描画）。見える人だけを前に詰めて count を変える */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private st: Float32Array[]; // 服装（人ごと、固定）：aCol, aSty
  private at: THREE.InstancedBufferAttribute[]; // 描画用（詰めたもの）
  private anim: THREE.InstancedBufferAttribute;
  private hgt: Float32Array;
  private M: Float32Array;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, max: number, styleOf: (i: number, s: Style) => void) {
    const g = geo.clone();
    this.st = [new Float32Array(max * 4), new Float32Array(max * 4)];
    this.hgt = new Float32Array(max);
    const s = newStyle();
    const pack = (c: THREE.Color) => Math.round(Math.min(1, Math.max(0, c.r)) * 255) * 65536 + Math.round(Math.min(1, Math.max(0, c.g)) * 255) * 256 + Math.round(Math.min(1, Math.max(0, c.b)) * 255);
    for (let i = 0; i < max; i++) {
      Object.assign(s, newStyle()); styleOf(i, s);
      this.st[0].set([pack(s.top), pack(s.bottom), pack(s.shoe), pack(s.accent)], i * 4);
      this.st[1].set([s.sleeve + 4 * s.legs + 16 * s.head + 128 * s.costume, s.skin, s.hair, s.flags + 2048 * (s.female ? 1 : 0)], i * 4);
      this.hgt[i] = s.height;
    }
    this.at = ['aCol', 'aSty'].map((name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; });
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.anim.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAnim', this.anim);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => patch(sh, true, motionTex);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => patch(sh, false, motionTex);
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.customDepthMaterial = depth;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.M = this.mesh.instanceMatrix.array as Float32Array;
  }
  begin() { this.n = 0; }
  /** 人 i を置く。向き（cos, sin）は +Z を進む向きへ回す。s は遠くで大きく見せる倍率（身長はこちらで掛ける） */
  put(i: number, x: number, y: number, z: number, cos: number, sin: number, s: number, phase: number, mode: number, k: number, rnd: number) {
    const j = this.n++;
    const M = this.M, o = j * 16;
    s *= this.hgt[i];
    M[o] = cos * s; M[o + 1] = 0; M[o + 2] = -sin * s; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = sin * s; M[o + 9] = 0; M[o + 10] = cos * s; M[o + 11] = 0;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    for (let a = 0; a < 2; a++) {
      const src = this.st[a], dst = this.at[a].array as Float32Array;
      dst[j * 4] = src[i * 4]; dst[j * 4 + 1] = src[i * 4 + 1]; dst[j * 4 + 2] = src[i * 4 + 2]; dst[j * 4 + 3] = src[i * 4 + 3];
    }
    const A = this.anim.array as Float32Array;
    A[j * 4] = phase; A[j * 4 + 1] = mode; A[j * 4 + 2] = k; A[j * 4 + 3] = rnd;
  }
  end() {
    this.mesh.count = this.n;
    const all = [this.mesh.instanceMatrix, this.anim, ...this.at];
    for (const a of all) {
      a.needsUpdate = true; a.clearUpdateRanges();
      if (this.n) a.addUpdateRange(0, this.n * a.itemSize);
    }
  }
  get count() { return this.n; }
  height(i: number) { return this.hgt[i]; }
}
