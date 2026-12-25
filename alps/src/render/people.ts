// 人物：Mixamo のキャラクターと動き。
// キャラは models/people/<名前>.glb（服・顔・髪は絵を貼った形。骨の名前はどのキャラも同じ）、
// 動きは models/people/anims.glb にまとめてあり、骨の名前でどのキャラにもそのまま当てる（腰の高さだけ人に合わせる）。
// 歩く・疲れて歩く・階段のように登る／下る・慎重に歩く・走る・足を引きずる・座る・倒れる・眠る・汗をふく、を状況で切り替え、
// 山頂で喜ぶ・水を飲む・手を振る・おじぎ・うなずき、を上に重ねる。
// 雨具・ダウンを着たときは上着の色を変えてふくらませる。ザック・帽子・ヘッドランプ・ギプスは gear.ts で作って骨にくっつけ、
// ストックは手と地面を毎フレーム結ぶ
import { makeMoves } from './moves.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bodyOffset, downhillGait, MAX_STEP_FAST } from './motion.ts';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import {
  addHeadwear, addHood, addLamp, addPack, addPackCover, buildKit, castGeometry, gearMaterial, Kit, makeFit, poleGeometry, POLE_LEN, rimParams,
  addEyewear, addCrampons, addIceAxe, addCamera, addSelfieStick, addGorillaHead,
  type Fit, type HeadKind,
} from './gear.ts';
import { fetchBytes } from '../sim/data.ts';
import { BearRig, type BearMode } from './bear.ts';
import { createRaicho } from './raicho.ts';
import type { Animal } from '../sim/state.ts';

// ---------------------------------------------------------------- 誰がどのキャラか

/** 主人公（キャラクターの id）→ モデル */
export const CHARA_MODEL: Record<string, string> = {
  salaryman: 'Josh', cook: 'Steve', runner: 'Sophie', lifter: 'Pete', scientist: 'Aj', rich: 'Joe',
  granny: 'Sporty_Granny', magician: 'Ty', injured: 'Remy', papa: 'Brian', guide: 'Kate',
  kid: 'Timmy', youtuber: 'Michelle', ultra: 'Bryce', giant: 'Brute', naked: 'Brute', porter: 'Peasant_Man', gorilla: 'Brute', bear: 'bear',
};
/** クマは読み込むモデルではなく、形を組み立てる（bear.ts） */
export const BEAR_MODEL = 'bear';
/** すれ違う人・仲間 */
export const HIKER_MODELS = ['Megan', 'Bryce', 'Adam', 'Leonard', 'David', 'Elizabeth', 'Jody', 'Shannon'];
export const RUNNER_MODELS = ['Jody', 'Shannon'];
export const GUIDE_MODELS = ['Adam', 'Leonard'];
export const STAFF_MODELS = ['Lewis', 'David'];
/** 自分の帽子・ヘルメットをかぶっているモデル（かぶり物を足さない） */
export const OWN_HAT = new Set(['Steve', 'Pete', 'Aj', 'Sporty_Granny']);

export interface Outfit {
  /** モデルの名前（models/people/ の中） */
  model: string;
  /** 上に羽織る上着の色。なければモデルの服のまま */
  jacket?: number;
  pack: number;
  packL: number;
  hat: number;
  head: HeadKind;
  poles: boolean;
  axe: boolean;
  /** マット（テント泊・野宿） */
  mat?: boolean;
  baby?: boolean;
  /** おなかが大きい（妊娠中） */
  belly?: boolean;
  /** 右脚のギプス */
  cast?: boolean;
  /** かぶっていないヘルメットをザックにかける（色） */
  helmetOnPack?: number;
  /** 腰・胸に見える害獣対策の道具 */
  extras?: string[];
  poleColor?: number;
  /** 雪山の道具：アイゼン（雪の上でだけ見せる）・手に持つピッケル（雪の上で）・ザックのロープ・胸のカメラ */
  crampons?: boolean;
  axeHand?: boolean;
  rope?: boolean;
  camera?: boolean;
  /** サングラス・ゴーグル */
  eyes?: 'sun' | 'goggles';
  /** 目出し帽・手袋・冬靴の色 */
  balaclava?: number;
  gloves?: number;
  boots?: number;
  /** 体の塗り方：裸族（ふんどし一丁）・ゴリラ（毛と頭）・半袖と短パン。skin はそのときの肌・毛の色 */
  body?: 'naked' | 'gorilla' | 'sport';
  skin?: number;
  /** 自撮り棒（配信） */
  selfie?: boolean;
  /** 歩荷の背負子 */
  porter?: boolean;
}

/** 見た目が同じかどうか（作り直すか決める） */
export const outfitKey = (o: Outfit) => JSON.stringify(o);

/** 1 人分の見た目の状態（毎フレーム渡す） */
export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  /** 登りの勾配（tan） */
  grade: number;
  fatigue: number;
  breath: number;
  /** 'walk' | 'careful' | 'gasp' | 'sit' | 'sleep' | 'down' | 'dead' | 'slide' | 'wait' */
  state: string;
  lamp: boolean;
  /** 防寒着・雨具を着て上着の色を変える */
  jacket?: number;
  /** ダウンを着ている（ふくらむ） */
  puffy?: boolean;
  /** 雨具を着ている（つやが出る・ズボンも雨具） */
  shiny?: boolean;
  /** 雨具のフードとザックカバー（色）。なければ出さない */
  cover?: number;
  /** 添え木（骨折の手当て済み） */
  splint?: boolean;
  /** 足を引きずる（骨折） */
  limp?: boolean;
  /** 早送りの倍率のうち、動きの時間（dt）に入っていない分。歩く動きだけこの分だけ速めて、足が地面の上を滑らないようにする */
  fast?: number;
  /** 雪の上：アイゼンを付け、ピッケルを手に持つ */
  snow?: boolean;
  /** ヘリのワイヤーに吊られている（足を地面に合わせず、両手でワイヤーをつかむ） */
  hang?: boolean;
  /** 小槍：ロープで登っている（地形の種類によらず手足で登る）・懸垂下降（壁に足をついて後ろへ体を倒す） */
  rope?: 'climb' | 'rappel';
  /** 強い風に、風上へ体を傾ける（向きと角度） */
  lean?: { dir: number; a: number };
}

export type Emote = 'cheer' | 'drink' | 'wave' | 'bow' | 'beer' | 'jug' | 'banzai' | 'guts' | 'alpen';

export interface Person {
  root: THREE.Group;
  outfit: Outfit;
  setOutfit(o: Outfit): void;
  update(p: Pose, dt: number, time: number): void;
  /** うなずき（あいさつ） */
  nod(): void;
  /** 喜ぶ・水を飲む・手を振る・おじぎ（歩いているときは上半身だけ） */
  emote(k: Emote): void;
  headWorld(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

// ---------------------------------------------------------------- 読み込み

interface Template {
  name: string;
  scene: THREE.Group;
  fit: Fit;
  clips: Map<string, THREE.AnimationClip>;
  /** 形ごとの「元の姿勢の座標」への行列（量子化の戻しを含む） */
  bind: Map<THREE.BufferGeometry, THREE.Matrix4>;
  /** 腰の下・首・手首（|x|）・足首の高さ */
  lm: THREE.Vector4;
}

/** 動きを作ったときの腰の高さ（anims.glb の Hips） */
const REF_HIPS = 1.0055;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// 絵（GLB に埋め込んだ WebP）は <img> で読む。公開ページでは blob: を fetch できないことがあるため、
// fetch を使う ImageBitmapLoader の代わりに TextureLoader を使わせる
loader.register((parser) => {
  parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
  return { name: 'img-texture' };
});
let base = '';
/** 足もとの高さ（描いている地面・登山道の段）。足を地面に合わせるのに使う */
let groundFn: ((x: number, z: number) => number) | null = null;
export function setPeopleGround(fn: ((x: number, z: number) => number) | null) { groundFn = fn; }
/** 足もとの設備（'ladder' | 'chain' など）。手足を使って登るかを決める */
let featFn: ((x: number, z: number) => string | null) | null = null;
export function setPeopleFeat(fn: ((x: number, z: number) => string | null) | null) { featFn = fn; }
let anims: THREE.AnimationClip[] | null = null;
let animsLoading: Promise<void> | null = null;
const templates = new Map<string, Template>();
const pending = new Map<string, Promise<void>>();

function parse(name: string): Promise<GLTF> {
  return fetchBytes(base + name).then((b) => loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, ''));
}

let kick: (() => void) | null = null;
/** 動き（anims.glb）の読み込みを用意する。dir は models/people/ の場所。読み込みは startPeople() から（地形を先に読むため） */
export function initPeople(dir: string): Promise<void> {
  base = dir;
  if (!animsLoading) animsLoading = new Promise<void>((ok) => { kick = ok; }).then(() => parse('anims.glb')).then((g) => { anims = g.animations; });
  return animsLoading;
}
/** 人の動きとモデルの読み込みを始める（地形を読み終えてから） */
export function startPeople() { kick?.(); kick = null; }

export const peopleReady = () => !!anims;
export const modelReady = (name: string) => name === BEAR_MODEL || templates.has(name);

// 読み込みの順番：自分と仲間（急ぎ）を先に。すれ違う人（あとで）は、急ぎがないときに 1 人ずつ
const waiting: string[] = [];
let active = 0;
function begin(name: string): Promise<void> {
  active++;
  const q = (animsLoading ?? Promise.resolve()).then(() => parse(`${name}.glb`)).then((g) => { templates.set(name, makeTemplate(name, g)); })
    .catch((e) => { console.warn(`人物モデル ${name} を読み込めない`, e); })
    .finally(() => { active--; pump(); });
  pending.set(name, q);
  return q;
}
function pump() {
  while (active === 0 && waiting.length) {
    const n = waiting.shift()!;
    if (!pending.has(n)) begin(n);
  }
}

/** キャラのモデルを読み込み始める（読み込み済み・読み込み中なら何もしない）。later なら急ぎのあとで */
export function loadModel(name: string, later = false): Promise<void> {
  if (name === BEAR_MODEL) return Promise.resolve();
  const p = pending.get(name);
  if (p) return p;
  if (later) {
    if (!waiting.includes(name)) waiting.push(name);
    pump();
    return Promise.resolve();
  }
  const i = waiting.indexOf(name);
  if (i >= 0) waiting.splice(i, 1);
  return begin(name);
}

/** 元のデータで体が後ろ（-z）を向いている動き：ほかの動きと同じ前向きに回してそろえる（ハシゴは、体の前がハシゴ側） */
const TURN = new Set(['ladder']);
const Y180 = new THREE.Quaternion(0, 1, 0, 0);
const qTurn = new THREE.Quaternion();

/** 腰の高さを下げる量（元の動きの単位）：ハシゴ・壁の動きは足が高い所にある */
const HIPS_SHIFT: Record<string, number> = { ladder: 0.765, climbDown: 1.215 };

const UPPER = /^(Spine1|Spine2|Neck|Head|HeadTop_End|(Left|Right)(Shoulder|Arm|ForeArm|Hand\w*))$/;
const boneOf = (track: string) => track.slice(0, track.lastIndexOf('.'));

function makeTemplate(name: string, g: GLTF): Template {
  const scene = g.scene as THREE.Group;
  scene.updateMatrixWorld(true);
  const bone: Record<string, THREE.Vector3> = {};
  scene.traverse((o) => { if ((o as THREE.Bone).isBone) bone[o.name] = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); });
  // 三角形を元の姿勢の座標で集める（体に沿う物を作るため）
  const tris: number[] = [], parts: number[] = [];
  const bind = new Map<THREE.BufferGeometry, THREE.Matrix4>();
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.frustumCulled = false;
    const sk = m.skeleton;
    const B = new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]).multiply(m.bindMatrix);
    const geo = m.geometry;
    bind.set(geo, B);
    const pos = geo.attributes.position;
    const part = geo.getAttribute('_part') ?? new THREE.BufferAttribute(new Uint8Array(pos.count), 1);
    // 手に持っている武器（Brute の大きな斧）は消す：右手の骨についた「その他」の部分
    if (name === 'Brute' && geo.index) {
      const si = geo.getAttribute('skinIndex'), rh = sk.bones.findIndex((b) => b.name === 'RightHand');
      const src = geo.index, keep: number[] = [];
      for (let i = 0; i + 2 < src.count; i += 3) {
        const a = src.getX(i);
        if (part.getX(a) === 6 && si && si.getX(a) === rh) continue;
        keep.push(a, src.getX(i + 1), src.getX(i + 2));
      }
      geo.setIndex(keep);
    }
    geo.deleteAttribute('_part');
    geo.setAttribute('aPart', part);
    const idx = geo.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(B);
        tris.push(v.x, v.y, v.z);
      }
      parts.push(part.getX(idx ? idx.getX(i) : i));
    }
  });
  const fit = makeFit(name, new Float32Array(tris), new Uint8Array(parts), bone);
  const hipsY = bone.Hips?.y ?? REF_HIPS;
  const lm = new THREE.Vector4(hipsY - 0.07, (bone.Neck?.y ?? 1.5) + 0.01, Math.abs(bone.LeftHand?.x ?? 0.7) - 0.03, (bone.LeftFoot?.y ?? 0.08) + 0.04);
  // 動きをこの人に合わせる：ない骨の分を除き、腰の上下の動きを背丈に合わせる
  const clips = new Map<string, THREE.AnimationClip>();
  const k = hipsY / REF_HIPS;
  for (const c of anims ?? []) {
    const tracks: THREE.KeyframeTrack[] = [];
    for (const t of c.tracks) {
      if (!bone[boneOf(t.name)]) continue;
      if (t.name === 'Hips.position') {
        const s = t.clone();
        for (let i = 0; i < s.values.length; i++) s.values[i] *= k;
        const v = s.values, n = v.length / 3;
        // 壁やハシゴの動きは、足が地面（今の足場）の高さに来るように下げる
        const dy = (HIPS_SHIFT[c.name] ?? 0) * k;
        // ベンチに座って飲む動き：歩いて座るまでの前後の動きを消し、その場で座る
        const ex = c.name === 'beer' ? v[(n - 1) * 3] : 0, ez = c.name === 'beer' ? v[(n - 1) * 3 + 2] : 0;
        if (dy || ex || ez) for (let i = 0; i < n; i++) { v[i * 3] -= ex; v[i * 3 + 1] -= dy; v[i * 3 + 2] -= ez; }
        if (TURN.has(c.name)) for (let i = 0; i < n; i++) { v[i * 3] = -v[i * 3]; v[i * 3 + 2] = -v[i * 3 + 2]; }
        tracks.push(s);
      } else if (t.name === 'Hips.quaternion' && TURN.has(c.name)) {
        const s = t.clone();
        for (let i = 0; i < s.values.length; i += 4) qTurn.fromArray(s.values, i).premultiply(Y180).toArray(s.values, i);
        tracks.push(s);
      } else tracks.push(t);
    }
    clips.set(c.name, new THREE.AnimationClip(c.name, c.duration, tracks));
  }
  for (const c of makeMoves(scene)) clips.set(c.name, c);
  // 歩きながら使う上半身だけの動き
  for (const n of ['cheer', 'drink', 'wave']) {
    const c = clips.get(n);
    if (c) clips.set(`${n}U`, new THREE.AnimationClip(`${n}U`, c.duration, c.tracks.filter((t) => UPPER.test(boneOf(t.name)))));
  }
  // うなずき（今の動きに重ねる）
  const nod = clips.get('nod');
  if (nod) {
    const c = new THREE.AnimationClip('nodA', nod.duration, nod.tracks.filter((t) => /^(Spine2|Neck|Head)$/.test(boneOf(t.name))).map((t) => t.clone()));
    THREE.AnimationUtils.makeClipAdditive(c);
    clips.set('nodA', c);
  }
  return { name, scene, fit, clips, bind, lm };
}

/** 350 mL の缶（銀に金の帯） */
function canGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.033, 0.033, 0.122, 12, 3);
  const pos = g.attributes.position, col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const c = Math.abs(y) > 0.055 ? [0.78, 0.79, 0.8] : y > -0.02 && y < 0.03 ? [0.86, 0.66, 0.16] : [0.82, 0.83, 0.85];
    col.push(...c);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** 中ジョッキ（小屋の中の生ビール）：厚いガラス・ビール・泡・取っ手。軸は y */
function jugGeometry(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, f: (y: number) => number[]) => {
    const pos = g.attributes.position, col: number[] = [];
    for (let i = 0; i < pos.count; i++) col.push(...f(pos.getY(i)));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const body = paint(new THREE.CylinderGeometry(0.043, 0.04, 0.15, 14, 6), (y) => (y > 0.045 ? [0.97, 0.95, 0.88] : y < -0.06 ? [0.8, 0.84, 0.86] : [0.93, 0.62, 0.12]));
  const foam = paint(new THREE.SphereGeometry(0.042, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(0, 0.073, 0), () => [0.98, 0.97, 0.92]);
  const grip = paint(new THREE.TorusGeometry(0.04, 0.0075, 6, 12, Math.PI).rotateZ(-Math.PI / 2).scale(0.85, 1.05, 1).translate(0.042, 0, 0), () => [0.82, 0.86, 0.88]);
  return mergeGeometries([body, foam, grip])!;
}

/** 座って飲むときのベンチ（人の足もとの座標。座面は腰の少し下・後ろ） */
function benchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  box(1.3, 0.05, 0.34, 0, 0.4, -0.12);
  for (const x of [-0.55, 0.55]) box(0.06, 0.38, 0.3, x, 0.19, -0.12);
  const n = parts.reduce((a, g) => a + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col: number[] = [];
  const idx: number[] = [];
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(0.45, 0.33, 0.22);
    for (const k of g.index!.array) idx.push(k + o);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- 材質

interface PersonUniforms {
  uLm: { value: THREE.Vector4 };
  /** 上着の色と、塗る量 */
  uJacket: { value: THREE.Vector4 };
  /** ズボン（雨具）の色と、塗る量 */
  uPants: { value: THREE.Vector4 };
  /** ふくらみ（ダウン）・おなか・おなかの高さ・つや */
  uShape: { value: THREE.Vector4 };
  /** かぶり物のふち（正面の高さ・下がり幅・下がり始める角度・あり）。この上の髪は隠す */
  uRim: { value: THREE.Vector4 };
  /** 元の姿勢 → 基準の頭の座標 */
  uHeadInv: { value: THREE.Matrix4 };
  /** 目出し帽・手袋・冬靴の色（w が 1 のとき塗る） */
  uFace: { value: THREE.Vector4 };
  uHands: { value: THREE.Vector4 };
  /** 体の塗り方（x：0 ふつう・1 裸族・2 ゴリラ・3 半袖と短パン、y：半袖の切れ目 |x|、z：短パンの裾の高さ）と、肌・毛の色 */
  uBody: { value: THREE.Vector4 };
  uSkin: { value: THREE.Vector4 };
  uShoes: { value: THREE.Vector4 };
}

function personMaterial(src: THREE.Material, u: PersonUniforms, bind: THREE.Matrix4) {
  const s = src as THREE.MeshStandardMaterial;
  const alpha = s.alphaTest > 0;
  const m = new THREE.MeshStandardMaterial({ map: s.map, roughness: 0.85, metalness: 0, side: s.side, alphaTest: s.alphaTest });
  const bu = { uBind: { value: bind }, uBindInv: { value: bind.clone().invert() } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, bu);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart;
uniform mat4 uBind;
uniform mat4 uBindInv;
uniform vec4 uLm;
uniform vec4 uShape;
varying vec3 vBP;
varying vec3 vBN;
varying float vPart;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // 元の姿勢（T 字・メートル）の座標で、上着の範囲を決めてふくらませる
  vec3 bp = (uBind * vec4(transformed, 1.0)).xyz;
  vPart = aPart;
  vBP = bp;
  vBN = normalize(mat3(uBind) * normal);
  if (uShape.x + uShape.y > 0.0) {
    vec3 bn = normalize(mat3(uBind) * normal);
    float reg = smoothstep(uLm.x - 0.03, uLm.x + 0.03, bp.y) * (1.0 - smoothstep(uLm.y - 0.04, uLm.y + 0.01, bp.y))
      * (1.0 - smoothstep(uLm.z - 0.1, uLm.z - 0.04, abs(bp.x)));
    if (aPart > 3.5 && aPart < 5.5) reg = 0.0;
    // ダウンの縫い目（横の段）
    float q = 0.72 + 0.28 * sin(bp.y * 75.0);
    bp += bn * (uShape.x * reg * 0.022 * q);
    // おなか
    float g = exp(-pow((bp.y - uShape.z) / 0.13, 2.0) - pow(bp.x / 0.15, 2.0)) * smoothstep(-0.02, 0.08, bp.z);
    bp.z += uShape.y * g * 0.12;
    bp.y -= uShape.y * g * 0.02;
    transformed = (uBindInv * vec4(bp, 1.0)).xyz;
  }
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uLm;
uniform vec4 uJacket;
uniform vec4 uPants;
uniform vec4 uShape;
uniform vec4 uRim;
uniform mat4 uHeadInv;
uniform vec4 uFace;
uniform vec4 uHands;
uniform vec4 uShoes;
uniform vec4 uBody;
uniform vec4 uSkin;
varying vec3 vBP;
varying vec3 vBN;
varying float vPart;`)
      .replace('#include <map_fragment>', `
// 帽子・ヘルメットの中に入る髪は描かない（はみ出さないように）
if (uRim.w > 0.5 && vPart > 3.5 && vPart < 4.5) {
  vec3 q = (uHeadInv * vec4(vBP, 1.0)).xyz;
  float at = abs(atan(q.x, q.z - 0.0035));
  float t = clamp((at - uRim.z) / (2.6 - uRim.z), 0.0, 1.0);
  if (q.y > uRim.x - uRim.y * t * t * (3.0 - 2.0 * t) - 0.006) discard;
}
// ゴリラ：人の頭は描かない（ゴリラの頭をかぶせる）
if (uBody.x > 1.5 && uBody.x < 2.5 && vBP.y > uLm.y + 0.03 && abs(vBP.x) < 0.25) discard;
#include <map_fragment>
float jReg = 0.0;
{
  // 上着：胴と腕（手と頭・髪は除く）。服の絵の明暗は少し残す
  float reg = step(uLm.x, vBP.y) * step(vBP.y, uLm.y) * step(abs(vBP.x), uLm.z - 0.05);
  if (vPart > 3.5 && vPart < 5.5) reg = 0.0;
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sh = 0.78 + 0.5 * sqrt(lum);
  jReg = reg * uJacket.a;
  diffuseColor.rgb = mix(diffuseColor.rgb, uJacket.rgb * sh, jReg);
  // 雨具のズボン：腰から足首まで（靴は除く）
  float leg = step(uLm.w, vBP.y) * step(vBP.y, uLm.x) * step(abs(vBP.x), 0.32);
  if (vPart > 2.5 && vPart < 5.5) leg = 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, uPants.rgb * sh, leg * uPants.a);
  jReg = max(jReg, leg * uPants.a);
  // 手袋：手首から先の肌
  if (uHands.w > 0.5 && vPart < 0.5 && abs(vBP.x) > uLm.z - 0.05 && vBP.y > uLm.x) diffuseColor.rgb = uHands.rgb * (0.85 + 0.3 * sqrt(lum));
  // 冬靴
  if (uShoes.w > 0.5 && vPart > 2.5 && vPart < 3.5) diffuseColor.rgb = mix(uShoes.rgb * sh, vec3(0.85, 0.35, 0.08), step(0.035, vBP.y) * step(vBP.y, 0.05));
  // 裸族：服を肌の色にして、腰にふんどし（白い帯と前の垂れ・後ろは細く）
  float hy = uLm.x + 0.07;
  if (uBody.x > 0.5 && uBody.x < 1.5) {
    if (vPart > 0.5 && vPart < 2.5) diffuseColor.rgb = uSkin.rgb * (0.9 + 0.2 * lum);
    bool band = vBP.y > hy - 0.03 && vBP.y < hy + 0.02 && abs(vBP.x) < 0.24;
    bool apron = vBP.y > hy - 0.3 && vBP.y < hy && abs(vBP.x) < 0.06 + 0.02 * smoothstep(hy - 0.12, hy, vBP.y) && vBP.z > 0.04 && vBN.z > 0.3;
    bool back = vBP.y > hy - 0.16 && vBP.y < hy && abs(vBP.x) < 0.025 && vBP.z < 0.0;
    if ((band || apron || back) && vPart < 3.5) diffuseColor.rgb = vec3(0.93, 0.92, 0.88) * (0.85 + 0.15 * vBN.y + 0.1 * vBN.z);
    jReg = 0.0;
  }
  // ゴリラ：全身の毛（細かいむら）。背中は銀色（シルバーバック）、手のひらと足の裏は黒い皮膚
  if (uBody.x > 1.5 && uBody.x < 2.5 && vPart < 4.5) {
    vec3 hp = floor(vBP * 160.0);
    float n = fract(sin(dot(hp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 fur = uSkin.rgb;
    float silver = smoothstep(-0.02, -0.08, vBP.z) * step(hy + 0.02, vBP.y) * step(vBP.y, uLm.y - 0.06) * step(abs(vBP.x), 0.2);
    fur = mix(fur, vec3(0.52, 0.52, 0.5), silver * 0.8);
    diffuseColor.rgb = fur * (0.72 + 0.5 * n);
    if (abs(vBP.x) > uLm.z - 0.02 && vBN.y < -0.4) diffuseColor.rgb = vec3(0.13, 0.12, 0.12);
    jReg = 0.0;
  }
  // 半袖と短パン：肘から先と膝から下は肌
  if (uBody.x > 2.5) {
    if (vPart > 0.5 && vPart < 1.5 && abs(vBP.x) > uBody.y) diffuseColor.rgb = uSkin.rgb * (0.9 + 0.2 * lum);
    if (vPart > 1.5 && vPart < 2.5 && vBP.y < uBody.z) diffuseColor.rgb = uSkin.rgb * (0.9 + 0.2 * lum);
  }
  // 目出し帽：首から上の肌と髪を覆い、目のまわりだけあける
  if (uFace.w > 0.5 && (vPart < 0.5 || (vPart > 3.5 && vPart < 4.5))) {
    vec3 q = (uHeadInv * vec4(vBP, 1.0)).xyz;
    bool eye = q.y > 1.632 && q.y < 1.69 && q.z > 0.05 && abs(q.x) < 0.07;
    if (q.y > 1.47 && abs(vBP.x) < uLm.z - 0.2 && !eye) diffuseColor.rgb = uFace.rgb * (0.8 + 0.4 * sqrt(lum));
  }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.3, jReg * uShape.w);`);
  };
  return patchMaterial(m, { key: alpha ? 'person-a' : 'person' });
}

// ---------------------------------------------------------------- 人

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftHand', 'RightHand', 'LeftHandMiddle1', 'RightHandMiddle1', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'] as const;
type BoneName = (typeof BONES)[number];

/** 歩く動きの、元の速さ（足が地面を後ろへ送る速さ m/s） */
const LOCO: Record<string, number> = { walk: 1.05, tired: 0.8, careful: 0.85, run: 1.9, limp: 1.2, up: 0.4, down: 0.6 };
/** 手足を使って登る動き：この速さ（斜めの道のり m/s）で 1 倍 */
const CLIMB: Record<string, number> = { ladder: 0.42, climb: 0.3, climbDown: 0.3 };
const BASE = ['idle', 'idle2', 'walk', 'tired', 'up', 'down', 'careful', 'run', 'limp', 'gasp', 'sit', 'lie', 'sleep', 'ladder', 'climb', 'climbDown'];

const gearMat = new Map<number, THREE.Material>();
function gm(c: number) {
  let m = gearMat.get(c);
  if (!m) { m = patchMaterial(new THREE.MeshLambertMaterial({ color: c }), { key: `gear${c}`, fresh: 'off' }); gearMat.set(c, m); }
  return m;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const castCache = new Map<Template, THREE.BufferGeometry | null>();
const tmpC = new THREE.Color();

export function createPerson(o: Outfit): Person {
  if (o.model === BEAR_MODEL) return createBearPerson(o);
  const t0 = templates.get(o.model);
  if (!t0) throw new Error(`人物のモデル ${o.model} がまだ読み込まれていない`);
  const tpl: Template = t0;
  const root = new THREE.Group();
  const body = SkeletonUtils.clone(tpl.scene) as THREE.Group;
  root.add(body);
  const u: PersonUniforms = {
    uLm: { value: tpl.lm.clone() },
    uJacket: { value: new THREE.Vector4(0, 0, 0, 0) },
    uPants: { value: new THREE.Vector4(0.12, 0.14, 0.2, 0) },
    uShape: { value: new THREE.Vector4(0, 0, tpl.fit.bone.Hips.y + 0.12, 0) },
    uRim: { value: new THREE.Vector4() },
    uHeadInv: { value: tpl.fit.head.clone().invert() },
    uFace: { value: new THREE.Vector4() },
    uHands: { value: new THREE.Vector4() },
    uShoes: { value: new THREE.Vector4() },
    uBody: { value: new THREE.Vector4() },
    uSkin: { value: new THREE.Vector4() },
  };
  const ownMats: THREE.Material[] = [];
  body.traverse((c) => {
    const m = c as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.material = personMaterial(m.material as THREE.Material, u, tpl.bind.get(m.geometry) ?? new THREE.Matrix4());
    ownMats.push(m.material);
    m.castShadow = true;
    m.frustumCulled = false;
  });
  const bones = {} as Record<BoneName, THREE.Bone>;
  body.traverse((c) => {
    const b = c as THREE.Bone;
    if (b.isBone && (BONES as readonly string[]).includes(b.name)) bones[b.name as BoneName] = b;
  });
  body.updateMatrixWorld(true);
  // 元の姿勢での骨の位置（物をくっつけるとき、元の姿勢の座標から骨の座標へ直す）
  const bindInv = {} as Record<string, THREE.Matrix4>;
  for (const k of Object.keys(bones)) bindInv[k] = bones[k as BoneName].matrixWorld.clone().invert();
  root.rotation.order = 'YXZ';
  // ビールの缶（右手に持つ）と、座って飲むときのベンチ。飲むときだけ見せる
  const can = new THREE.Mesh(canGeometry(), gearMaterial('hard')), jug = new THREE.Mesh(jugGeometry(), gearMaterial('hard'));
  let useJug = false;
  jug.visible = false;
  jug.frustumCulled = false;
  if (bones.RightHand) {
    const h = bones.RightHand.getWorldPosition(new THREE.Vector3());
    const m = bones.RightHandMiddle1 ? bones.RightHandMiddle1.getWorldPosition(new THREE.Vector3()) : h.clone().add(new THREE.Vector3(-0.08, 0, 0));
    // 元の姿勢（T ポーズ）は手のひらが下、指が外：缶は手のひらの下、親指の向き（前）に軸
    const c = h.clone().lerp(m, 0.75).add(new THREE.Vector3(0, -0.045, 0.01));
    for (const q of [can, jug]) { q.geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(c)).applyMatrix4(bindInv.RightHand); bones.RightHand.add(q); }
  }
  can.visible = false;
  can.frustumCulled = false;
  const bench = new THREE.Mesh(benchGeometry(), gearMaterial('hard'));
  bench.visible = false;
  root.add(bench);

  const lens = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x333333 });
  ownMats.push(lens);
  let gearMeshes: THREE.Mesh[] = [];
  let lampMeshes: THREE.Mesh[] = [];
  // 雨具のフードとザックカバー（雨のときだけ見せる。色は毎回変えられる）
  let coverMeshes: THREE.Mesh[] = [];
  // 雪の上でだけ見せる物（アイゼン・手に持つピッケル）
  let snowMeshes: THREE.Mesh[] = [];
  const coverMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x2a5fb0, roughness: 0.4, side: THREE.DoubleSide }), { key: 'g-cover' }) as THREE.MeshStandardMaterial;
  ownMats.push(coverMat);
  // ギプス（手当て済みの骨折でも出す）。いるときに作る
  let cast: THREE.Mesh | null = null;
  function showCast(on: boolean) {
    if (on && !cast && bones.RightLeg) {
      let cg = castCache.get(tpl);
      if (cg === undefined) { cg = castGeometry(tpl.fit); castCache.set(tpl, cg); }
      if (!cg) return;
      const g = cg.clone().applyMatrix4(bindInv.RightLeg);
      cast = new THREE.Mesh(g, gearMaterial('fab'));
      cast.castShadow = true;
      cast.frustumCulled = false;
      cast.layers.set(LAYER_NEAR);
      bones.RightLeg.add(cast);
    }
    if (cast) cast.visible = on;
  }
  // ストック（手と地面を結ぶので、骨ではなく場面に置く）
  const poleGroup = new THREE.Group();
  const poles = [new THREE.Mesh(poleGeometry(), gearMaterial('hard')), new THREE.Mesh(poleGeometry(), gearMaterial('hard'))];
  for (const p of poles) { p.castShadow = true; p.frustumCulled = false; poleGroup.add(p); }
  poleGroup.traverse((c) => c.layers.set(LAYER_NEAR));

  function setOutfit(no: Outfit) {
    api.outfit = no;
    for (const m of [...gearMeshes, ...lampMeshes, ...coverMeshes, ...snowMeshes]) { m.parent?.remove(m); m.geometry.dispose(); }
    // かぶり物と、ザック
    const kit = new Kit();
    kit.xf = tpl.fit.head;
    const lamp = addHeadwear(kit, no.head, no.hat);
    if (no.eyes) addEyewear(kit, no.eyes, no.head === 'helmet');
    addPack(kit, tpl.fit, { liters: no.packL, color: no.pack, axe: no.axe && !no.axeHand, mat: !!no.mat, baby: !!no.baby, belly: !!no.belly, helmet: no.helmetOnPack, extras: no.extras, rope: no.rope, porter: no.porter });
    if (no.camera) addCamera(kit, tpl.fit);
    if (no.selfie) addSelfieStick(kit, tpl.fit);
    if (no.body === 'gorilla') addGorillaHead(kit, tpl.fit, no.skin ?? 0x1e1c1c);
    gearMeshes = buildKit(kit, bones, bindInv, lens);
    const sk = new Kit();
    if (no.crampons) addCrampons(sk, tpl.fit);
    if (no.axeHand) addIceAxe(sk, tpl.fit);
    snowMeshes = buildKit(sk, bones, bindInv, lens);
    // ヘッドランプ（つけているときだけ見せる）
    const lk = new Kit();
    lk.xf = tpl.fit.head;
    addLamp(lk, lamp, 0x2a2c30);
    lampMeshes = buildKit(lk, bones, bindInv, lens);
    const ck = new Kit();
    ck.xf = tpl.fit.head;
    addHood(ck);
    addPackCover(ck, tpl.fit, no.packL, !!no.baby);
    coverMeshes = buildKit(ck, bones, bindInv, lens);
    for (const m of coverMeshes) { m.material = coverMat; m.visible = false; }
    for (const m of [...gearMeshes, ...lampMeshes, ...coverMeshes, ...snowMeshes]) m.layers.set(LAYER_NEAR);
    const col = (c: number | undefined, v: THREE.Vector4) => { if (c === undefined) v.w = 0; else { tmpC.setHex(c); v.set(tmpC.r, tmpC.g, tmpC.b, 1); } };
    col(no.balaclava, u.uFace.value);
    col(no.gloves, u.uHands.value);
    col(no.boots, u.uShoes.value);
    col(no.skin, u.uSkin.value);
    // 半袖の切れ目（肩と手首の間の 4 割）・短パンの裾（腰と足首の間の 4 割）
    const lm = tpl.lm;
    u.uBody.value.set(no.body === 'naked' ? 1 : no.body === 'gorilla' ? 2 : no.body === 'sport' ? 3 : 0, (tpl.fit.bone.LeftArm ? Math.abs(tpl.fit.bone.LeftArm.x) : 0.2) * 0.6 + lm.z * 0.4, lm.x - (lm.x - lm.w) * 0.4, 0);
    poles.forEach((p) => { p.visible = no.poles; p.geometry = poleGeometry(no.poleColor); });
    u.uShape.value.y = no.belly ? 1 : 0;
    const rim = rimParams(no.head);
    u.uRim.value.set(rim?.[0] ?? 0, rim?.[1] ?? 0, rim?.[2] ?? 0, rim ? 1 : 0);
    setJacket(no.jacket);
  }
  function setJacket(c: number | undefined) {
    const j = u.uJacket.value;
    if (c === undefined) { j.w = 0; return; }
    tmpC.setHex(c);
    j.set(tmpC.r, tmpC.g, tmpC.b, 1);
  }

  // ---- 動き
  const mixer = new THREE.AnimationMixer(body);
  const acts = new Map<string, THREE.AnimationAction>();
  // ゴリラは前かがみの重い歩き方。喜ぶときは吠える
  const remap: Record<string, string> = o.body === 'gorilla' ? { walk: 'mwalk' } : {};
  const act = (n: string) => {
    let a = acts.get(n);
    if (!a) {
      const c = tpl.clips.get(remap[n] ?? n);
      if (!c) return null;
      a = mixer.clipAction(c);
      acts.set(n, a);
    }
    return a;
  };
  const w = new Map<string, number>();
  let cur = 'idle';
  {
    const a = act('idle');
    if (a) { a.play(); a.time = Math.random() * a.getClip().duration; w.set('idle', 1); }
  }
  /** 上に重ねる 1 回きりの動き */
  let shot: { name: string; a: THREE.AnimationAction; upper: boolean; hold: boolean; t: number; len: number; w: number; out: boolean } | null = null;
  let lastState = 'walk', lastMoving = false, idleT = 0, nodA: THREE.AnimationAction | null = null;
  const qa = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();

  function playShot(name: string, o: { upper?: boolean; hold?: boolean; speed?: number; reps?: number; from?: number } = {}) {
    if (shot && shot.name === name && !shot.out) return;
    const a = act(name);
    if (!a) return;
    if (shot && shot.a !== a) shot.a.stop();
    const reps = o.reps ?? 1;
    a.reset();
    a.setLoop(reps > 1 ? THREE.LoopRepeat : THREE.LoopOnce, reps);
    a.clampWhenFinished = !!o.hold;
    a.timeScale = o.speed ?? 1;
    a.time = o.from ?? 0;
    a.setEffectiveWeight(0);
    a.play();
    const len = (a.getClip().duration * reps - (o.from ?? 0)) / (o.speed ?? 1);
    // 前の動きから途切れずにつなぐ（倒れた姿勢から起き上がる、など）
    shot = { name, a, upper: !!o.upper, hold: !!o.hold, t: 0, len, w: shot && shot.upper === !!o.upper ? shot.w : 0, out: false };
  }

  function updatePoles(show: boolean) {
    poleGroup.visible = show;
    if (!root.parent) return;
    if (poleGroup.parent !== root.parent) root.parent.add(poleGroup);
    if (!show) return;
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const hand = bones[i ? 'RightHand' : 'LeftHand'], mid = bones[i ? 'RightHandMiddle1' : 'LeftHandMiddle1'];
      if (!hand) continue;
      hand.getWorldPosition(v1);
      if (mid) v1.lerp(mid.getWorldPosition(v2), 0.55);
      // 先は手の少し外・少し後ろの地面
      v3.copy(v1);
      root.worldToLocal(v3);
      const s = v3.x >= 0 ? 1 : -1;
      v3.set(v3.x + s * 0.06, 0.02, v3.z - 0.14);
      root.localToWorld(v3);
      v4.copy(v3).sub(v1).normalize();
      const top = v2.copy(v1).addScaledVector(v4, -0.06);
      const len = v3.distanceTo(top);
      const p = poles[i];
      p.position.copy(top);
      p.quaternion.setFromUnitVectors(DOWN, v4);
      p.scale.set(1, Math.max(0.5, len / POLE_LEN), 1);
    }
  }

  // ---- 足を地面に合わせる
  // 動きは平らな地面の上で作ってあるので、坂や段では片足が浮き、片足がめりこむ。
  // 低いほうの足に合わせて体を下げ（上げ）、もう一方の足は膝を曲げて持ち上げる（2 本の骨の IK）
  let offY = 0, offInit = false, climbK = 0;
  const vB = new THREE.Vector3();
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qP = new THREE.Quaternion();
  const vH = new THREE.Vector3(), vK = new THREE.Vector3(), vA = new THREE.Vector3(), vT = new THREE.Vector3(), vN = new THREE.Vector3(), vU = new THREE.Vector3(), vV = new THREE.Vector3();
  /** 骨を世界の向きで回す（子の骨もついてくる） */
  function rotateWorld(b: THREE.Object3D, R: THREE.Quaternion) {
    b.parent!.getWorldQuaternion(qP);
    const inv = qP.clone().invert();
    b.quaternion.premultiply(inv.multiply(R).multiply(qP));
    b.updateMatrixWorld(true);
  }
  /** 片足を raise（m）だけ持ち上げる。足の裏の向きは変えない */
  function liftFoot(side: 'Left' | 'Right', raise: number) {
    const up = bones[`${side}UpLeg`], kn = bones[`${side}Leg`], ft = bones[`${side}Foot`];
    if (!up || !kn || !ft || raise < 0.004) return;
    up.getWorldPosition(vH); kn.getWorldPosition(vK); ft.getWorldPosition(vA);
    ft.getWorldQuaternion(qA);
    vT.copy(vA); vT.y += raise;
    const a = vH.distanceTo(vK), b = vK.distanceTo(vA);
    const c = clamp(vH.distanceTo(vT), Math.abs(a - b) + 1e-3, a + b - 1e-3);
    vU.copy(vH).sub(vK); vV.copy(vA).sub(vK);
    const cur = vU.angleTo(vV);
    const want = Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1));
    vN.crossVectors(vU, vV);
    // 脚がまっすぐ伸びきっているときは、膝が前に出る向きに曲げる
    if (vN.lengthSq() < 1e-8) vN.set(-1, 0, 0).applyQuaternion(root.quaternion);
    qB.setFromAxisAngle(vN.normalize(), want - cur);
    rotateWorld(kn, qB);
    ft.getWorldPosition(vA);
    qB.setFromUnitVectors(vU.copy(vA).sub(vH).normalize(), vV.copy(vT).sub(vH).normalize());
    rotateWorld(up, qB);
    ft.parent!.getWorldQuaternion(qP);
    ft.quaternion.copy(qP.invert().multiply(qA));
    ft.updateMatrixWorld(true);
  }
  /**
   * 足の裏を地面の傾きに合わせる。足首からつま先の向きの地面の傾きだけ、足を前後に傾ける（下り坂ではつま先が下がる）。
   * 地面に近い足ほど強く（上げている足はそのまま）。傾けなかったころは、下り坂でつま先が地面から 7 cm ほど浮いていた
   */
  function alignFoot(side: 'Left' | 'Right') {
    const ft = bones[`${side}Foot`], toe = bones[`${side}ToeBase`];
    if (!ft || !toe || !groundFn) return;
    ft.getWorldPosition(vA); toe.getWorldPosition(vT);
    const dx = vT.x - vA.x, dz = vT.z - vA.z, d = Math.hypot(dx, dz);
    if (d < 0.03) return;
    const gH = groundFn(vA.x, vA.z), gT = groundFn(vT.x, vT.z);
    const w = 1 - smoothstep(0.14, 0.3, vA.y - gH);
    const ang = clamp(Math.atan2(gT - gH, d), -0.6, 0.6) * w;
    if (Math.abs(ang) < 0.01) return;
    qB.setFromAxisAngle(vN.set(-dz / d, 0, dx / d), ang);
    rotateWorld(ft, qB);
  }
  /** 足が地面に着いているときの、足首の骨の高さ（体の基準から）。平らな所を歩く・立つあいだに覚える */
  let ankle0 = Infinity;
  /** 坂を下りるときに体を下げている量（m） */
  let crouch = 0, flip = 0;
  function plant(p: Pose, dt: number, feet: boolean) {
    if (!groundFn) return;
    let want: number, dl = 0, dr = 0, hl = 0, hr = 0;
    if (feet && bones.LeftFoot && bones.RightFoot) {
      root.updateMatrixWorld(true);
      // 動きの中で足が上がっている高さ（hl・hr）も見る。階段の上り下りの動きは、平らな坂でも足を段の高さに上げているので、
      // 足の位置だけで体の高さを決めると、両足が地面から浮いて見えた（10 倍の早送りの急な下りでは 30〜50 cm）
      bones.LeftFoot.getWorldPosition(vA);
      dl = groundFn(vA.x, vA.z) - p.y;
      const yl = vA.y - p.y;
      bones.RightFoot.getWorldPosition(vA);
      dr = groundFn(vA.x, vA.z) - p.y;
      const yr = vA.y - p.y;
      // 足首の高さは、平らな所を歩く・立つ動きで測る（階段の下りの動きは、足を体の基準より下へ出す）
      // 平らな所の歩きでは、いつもどちらかの足が着いているので、低いほうの足首の高さをならしたものを「着いている高さ」とする
      const lo = Math.min(yl, yr);
      if (!Number.isFinite(ankle0)) ankle0 = lo;
      else if (cur === 'walk' || cur === 'idle') ankle0 += (lo - ankle0) * Math.min(1, dt * 2);
      // 両足とも、歩くときの足の上がり（3 cm）より高く上がっている分だけ、体を下げる（平らな歩きでは今までどおり）
      hl = hr = Math.max(0, Math.min(yl, yr) - ankle0 - 0.03);
      want = Math.min(dl, dr) - hl - crouch;
    } else want = groundFn(p.x, p.z) - p.y;
    // 橋の上は川底の地面からずっと上になる
    const lim = featFn?.(p.x, p.z) === 'bridge' ? 4 : 0.5;
    want = clamp(want, -lim, lim);
    offY = offInit ? bodyOffset(offY, want, dt, p.fast ?? 1) : want;
    offInit = true;
    root.position.y = p.y + offY;
    if (!feet) return;
    root.updateMatrixWorld(true);
    liftFoot('Left', clamp(dl - offY - hl, 0, 0.5));
    liftFoot('Right', clamp(dr - offY - hr, 0, 0.5));
    alignFoot('Left');
    alignFoot('Right');
    // 坂を下りる歩き方で両足とも地面から離れているとき（体の高さが足の運びに追いつかないコマ）は、近いほうの足が着くまで体を下げる。
    // つま先は地面の高さ、足首は地面から 7 cm を「着いている」とする（平らな所の歩きで測った高さ）
    if (lim < 1 && p.speed > 0.05 && cur === 'walk' && downhillGait(p.grade).k > 0) {
      const gap = Math.min(footGap('Left'), footGap('Right'));
      if (gap > 0.015) {
        root.position.y -= Math.min(gap, 0.15);
        root.updateMatrixWorld(true);
      }
    }
  }
  /** 足が地面からどれだけ離れているか（つま先と、足首から 7 cm 下の低いほう） */
  function footGap(side: 'Left' | 'Right'): number {
    const ft = bones[`${side}Foot`], toe = bones[`${side}ToeBase`];
    if (!ft || !toe || !groundFn) return 0;
    ft.getWorldPosition(vA); toe.getWorldPosition(vT);
    return Math.min(vT.y - groundFn(vT.x, vT.z), vA.y - 0.07 - groundFn(vA.x, vA.z));
  }

  /** 足もとの上り坂の向き（x・z）と傾き。ハシゴの上ではハシゴを登る向き */
  function uphill(x: number, z: number): [number, number, number] {
    if (!groundFn) return [0, 1, 0];
    const e = 0.35;
    const gx = (groundFn(x + e, z) - groundFn(x - e, z)) / (2 * e), gz = (groundFn(x, z + e) - groundFn(x, z - e)) / (2 * e);
    return [gx, gz, Math.hypot(gx, gz)];
  }

  /** 手足を使って登る：ハシゴの上、または鎖場や岩場の急な所 */
  function climbOf(p: Pose): 'ladder' | 'rock' | null {
    const st = p.state;
    if (st !== 'walk' && st !== 'careful' && st !== 'gasp' && st !== 'wait') return null;
    if (p.rope) return p.rope === 'climb' && p.grade > 0.45 ? 'rock' : null;
    const f = featFn?.(p.x, p.z) ?? null;
    const g = Math.abs(p.grade);
    // ハシゴの上では、止まっていてもハシゴにつかまっている（登り切った端の平らな所は除く）
    if (f === 'ladder' && (g > 0.5 || uphill(p.x, p.z)[2] > 0.8)) return 'ladder';
    // ハシゴとハシゴの間の狭い足場：ハシゴから来たら、つかまったまま
    if (f === 'ledge' && climbing === 'ladder') return 'ladder';
    // 鎖場と、鎖のない岩場（槍の穂先のペンキの印をたどる所）の急な所は手足で登る
    if ((f === 'chain' || f === 'rock') && g > (climbing ? 0.72 : 0.8)) return 'rock';
    return null;
  }
  let climbing: 'ladder' | 'rock' | null = null;
  /** 登っている面の傾き（ラジアン）。止まっている間や、ハシゴの間の足場では前の値を使う */
  let climbTh = Math.PI / 2;

  /** 状態と速さから、土台の動きを選ぶ */
  function chooseBase(p: Pose, moving: boolean, dt: number) {
    const st = p.state;
    if (climbing) {
      idleT = 0;
      if (climbing === 'ladder') return 'ladder';
      return p.grade < 0 ? 'climbDown' : 'climb';
    }
    if (moving) {
      idleT = 0;
      if (st === 'careful') return 'careful';
      if (p.speed > 2.4) return 'run';
      if (p.limp) return 'limp';
      // 急な坂は、階段を上り下りする動き（切り替えに少し幅を持たせる）
      const up = cur === 'up' ? 0.26 : 0.32, dn = cur === 'down' ? -0.26 : -0.32;
      if (p.grade > up) return 'up';
      // 急な下り：本物の階段の上だけ段を下りる動き。ふつうの坂は、坂を下りる歩き方（歩く動き＋歩幅を詰めて膝を曲げる。downhillGait）
      if (p.grade < dn) return featFn?.(p.x, p.z) === 'stairs' ? 'down' : 'walk';
      if (st === 'gasp' || p.fatigue > 72) return 'tired';
      return 'walk';
    }
    switch (st) {
      case 'sit': return 'sit';
      case 'sleep': return 'sleep';
      case 'down': case 'dead': case 'slide': case 'guard': return 'lie';
      case 'gasp': return 'gasp';
      case 'wait': return 'idle2';
      default:
        // しばらく立っていると、まわりを見回す
        idleT += dt;
        if (idleT > 15) idleT = 0;
        return idleT > 10 ? 'idle2' : 'idle';
    }
  }

  const api: Person & { dbg(): unknown } = {
    dbg: () => ({ cur, shot: shot && { name: shot.name, w: shot.w, t: shot.t, len: shot.len, out: shot.out }, w: Object.fromEntries(w) }),
    root,
    outfit: o,
    setOutfit,
    nod() {
      if (!nodA) {
        nodA = act('nodA');
        if (!nodA) return;
        nodA.blendMode = THREE.AdditiveAnimationBlendMode;
        nodA.setLoop(THREE.LoopOnce, 1);
      }
      nodA.reset();
      nodA.setEffectiveWeight(1);
      nodA.play();
    },
    emote(k) {
      if (shot && !shot.out && shot.hold) return;
      const st = lastState;
      if (k === 'beer' || k === 'jug') {
        useJug = k === 'jug';
        // ベンチに座って缶ビールを飲む（座るところから）
        if (st === 'sleep' || st === 'down' || st === 'dead' || st === 'slide' || climbing) return;
        playShot('beer', { from: 3.3 });
        return;
      }
      if (st === 'sit' || st === 'sleep' || st === 'down' || st === 'dead' || st === 'slide') return;
      // ハシゴ・岩場では両手がふさがっている
      if (climbing) return;
      if (k === 'bow') { if (lastMoving) api.nod(); else playShot('bow', { speed: 1.2 }); return; }
      if (k === 'banzai' || k === 'guts' || k === 'alpen') {
        if (k === 'alpen' ? !lastMoving : true) playShot(`${k}M`, { upper: k !== 'alpen', reps: k === 'alpen' ? 2 : 1 });
        return;
      }
      const reps = k === 'wave' ? 4 : 1;
      const speed = k === 'drink' ? 1.6 : 1;
      if (lastMoving) playShot(`${k}U`, { upper: true, reps, speed });
      else if (k === 'cheer' && api.outfit.body === 'gorilla') playShot('roar', { from: 0.5 });
      else playShot(k, { reps, speed });
    },
    headWorld(out) { return (bones.Head ?? root).getWorldPosition(out); },
    update(p, dt, time) {
      root.position.set(p.x, p.y, p.z);
      const st = p.state;
      const moving = p.speed > 0.08 && (st === 'walk' || st === 'careful' || st === 'gasp');
      climbing = p.hang ? null : climbOf(p);
      // 向きはなめらかに。ハシゴでは登りも下りもハシゴ（岩壁）のほうを向く。下りの岩は、壁のほうを向いて後ろ向きに下りる
      const rappel = p.rope === 'rappel';
      let face = (climbing && p.grade < 0) || rappel ? p.heading + Math.PI : p.heading;
      if (climbing === 'ladder') {
        // ハシゴの上は、登る向き（壁のほう）。間の足場では向きを変えない
        const [ux, uz, us] = uphill(p.x, p.z);
        face = us > 0.5 ? Math.atan2(ux, uz) : root.rotation.y;
      }
      let d = face - root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      root.rotation.y += d * Math.min(1, dt * 8);
      // ---- 倒れる・滑る・起き上がる
      const lying = (s: string) => s === 'down' || s === 'dead' || s === 'slide';
      if (st !== lastState) {
        if (st === 'slide') playShot('slip', { hold: true });
        else if (st === 'down' && lastState !== 'slide' && lastState !== 'dead') playShot('knock', { hold: true, speed: 1.4 });
        else if (lying(lastState) && !lying(st) && st !== 'sleep') {
          if (shot?.hold) shot.out = true;
          playShot('getup', { speed: 2.2, from: 1.0 });
        }
      }
      // クマの前の防御姿勢：うつ伏せ（あお向けの動きを、体の長い向きのまわりに裏返す）
      flip += ((st === 'guard' ? 1 : 0) - flip) * Math.min(1, dt * 7);
      if (flip > 0.002 || body.rotation.z) { body.rotation.z = flip > 0.002 ? Math.PI * flip : 0; body.position.y = flip > 0.002 ? 0.26 * flip : 0; }
      lastState = st;
      lastMoving = moving;
      // ---- 土台の動き
      const want = chooseBase(p, moving, dt);
      if (want !== cur && act(want)) {
        const na = act(want)!, oa = act(cur);
        if (!na.isRunning()) {
          na.reset();
          na.play();
          // 歩く動き同士は、足の運びの段階をそろえる
          if (oa && LOCO[want] && LOCO[cur]) na.time = (oa.time / oa.getClip().duration) * na.getClip().duration;
          else if (!LOCO[want]) na.time = Math.random() * na.getClip().duration * 0.5;
        }
        cur = want;
      }
      if (LOCO[cur]) {
        // 早送りのときは足の運びも速める。ただし 1 コマで 3 割の歩幅より先へは進めない（それ以上はコマ落ちで足がばらばらに見える）
        const a = act(cur)!;
        // 坂を下りる歩き方は歩幅が短いので、同じ速さでも足の運びは速い
        const stride = cur === 'walk' && moving && !climbing ? downhillGait(p.grade).stride : 1;
        const k = clamp(p.speed / (LOCO[cur] * stride), 0.5, 1.8) * Math.min(Math.max(1, p.fast ?? 1), MAX_STEP_FAST);
        a.timeScale = dt > 0 ? Math.min(k, (0.3 * a.getClip().duration) / dt) : k;
      } else if (CLIMB[cur]) {
        // 登る動き：止まっていれば手足も止める。ハシゴを下りるときは登る動きを逆に回す
        const a = act(cur)!;
        const k = moving ? clamp(p.speed / CLIMB[cur], 0.4, 1.8) * Math.max(1, p.fast ?? 1) : 0;
        const ks = dt > 0 ? Math.min(k, (0.3 * a.getClip().duration) / dt) : k;
        a.timeScale = cur === 'ladder' && p.grade < 0 ? -ks : ks;
      }
      const kf = Math.min(1, dt * 6);
      // 1 回きりの動きの重み
      let full = 0, upper = 0;
      if (shot) {
        shot.t += dt;
        if (shot.hold && !lying(st)) shot.out = true;
        if (!shot.hold && shot.t > shot.len - 0.3) shot.out = true;
        shot.w = clamp(shot.w + (shot.out ? -dt : dt) * 4, 0, 1);
        if (shot.out && shot.w <= 0) { shot.a.stop(); shot = null; } else if (shot.upper) upper = shot.w; else full = shot.w;
      }
      for (const n of BASE) {
        const a = acts.get(n);
        if (!a) continue;
        const tg = n === cur ? 1 : 0;
        let ww = w.get(n) ?? 0;
        ww += (tg - ww) * kf;
        if (ww < 0.002 && tg === 0) { ww = 0; if (a.isRunning()) a.stop(); }
        w.set(n, ww);
        a.setEffectiveWeight(ww * (1 - full));
      }
      if (shot) shot.a.setEffectiveWeight(shot.upper ? upper * 12 : full);
      mixer.update(dt);
      // ゴリラ：長くて太い腕
      if (api.outfit.body === 'gorilla') for (const b of [bones.LeftArm, bones.RightArm]) b?.scale.setScalar(1.18);
      // 配信中：右腕を前に出して、自撮り棒のスマートフォンを顔の前に掲げる（立っている・歩いているとき）
      const aim = (b: THREE.Bone, c: THREE.Bone, dir: THREE.Vector3) => {
        b.getWorldPosition(v1); c.getWorldPosition(v2);
        qB.setFromUnitVectors(v3.copy(v2).sub(v1).normalize(), dir.applyQuaternion(root.quaternion).normalize());
        rotateWorld(b, qB);
      };
      if (api.outfit.selfie && !p.hang && !climbing && full < 0.3 && (st === 'walk' || st === 'careful' || st === 'wait' || st === 'gasp') && bones.RightArm && bones.RightForeArm && bones.RightHand) {
        root.updateMatrixWorld(true);
        aim(bones.RightArm, bones.RightForeArm, v4.set(-0.35, -0.75, 0.55));
        aim(bones.RightForeArm, bones.RightHand, v4.set(-0.05, 0.35, 0.95));
      }
      // 防御姿勢：両腕で頭と首のうしろを覆う
      if (st === 'guard' && flip > 0.6 && bones.Head && bones.Neck && bones.RightArm && bones.RightForeArm && bones.RightHand && bones.LeftArm && bones.LeftForeArm && bones.LeftHand) {
        root.updateMatrixWorld(true);
        const inv = root.quaternion.clone().invert();
        const at = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());
        const u = at(bones.Head).sub(at(bones.Neck)).applyQuaternion(inv).setY(0).normalize();
        const w = at(bones.RightArm).sub(at(bones.LeftArm)).applyQuaternion(inv).setY(0).normalize();
        for (const [a, f, h, k] of [[bones.RightArm, bones.RightForeArm, bones.RightHand, 1], [bones.LeftArm, bones.LeftForeArm, bones.LeftHand, -1]] as const) {
          aim(a, f, v4.copy(u).multiplyScalar(0.9).addScaledVector(w, 0.35 * k).setY(0.12));
          aim(f, h, v4.copy(u).multiplyScalar(-0.1).addScaledVector(w, -0.9 * k).setY(0.5));
        }
      }
      // ヘリのワイヤーに吊られている：両手を頭の上に上げてワイヤーをつかみ、足は少し前に
      if (p.hang && bones.RightArm && bones.RightForeArm && bones.RightHand && bones.LeftArm && bones.LeftForeArm && bones.LeftHand) {
        root.updateMatrixWorld(true);
        aim(bones.RightArm, bones.RightForeArm, v4.set(-0.25, 0.9, 0.2));
        aim(bones.RightForeArm, bones.RightHand, v4.set(0.2, 1, 0.05));
        aim(bones.LeftArm, bones.LeftForeArm, v4.set(0.25, 0.9, 0.2));
        aim(bones.LeftForeArm, bones.LeftHand, v4.set(-0.2, 1, 0.05));
      }
      // 懸垂下降：左手は体の前のロープ、右手は腰の後ろで下降器の先のロープを握る
      if (rappel && bones.RightArm && bones.RightForeArm && bones.RightHand && bones.LeftArm && bones.LeftForeArm && bones.LeftHand) {
        root.updateMatrixWorld(true);
        aim(bones.RightArm, bones.RightForeArm, v4.set(-0.35, -0.9, -0.1));
        aim(bones.RightForeArm, bones.RightHand, v4.set(-0.05, -0.75, -0.35));
        aim(bones.LeftArm, bones.LeftForeArm, v4.set(0.15, -0.35, 0.8));
        aim(bones.LeftForeArm, bones.LeftHand, v4.set(-0.25, 0.75, 0.5));
      }
      // ---- 動きに重ねる
      // ゆるい坂の前傾（登り）・後傾（下り）。急な坂は動きそのものが変わる
      if (moving && (cur === 'walk' || cur === 'tired' || cur === 'careful' || cur === 'limp') && bones.Spine) {
        const tired = smoothstep(35, 95, p.fatigue);
        qa.setFromAxisAngle(ax, clamp(p.grade, -0.35, 0.4) * 0.3 + tired * 0.05);
        bones.Spine.quaternion.multiply(qa);
      }
      // 息切れ：肩が上下する
      const br = Math.max(p.breath / 100, st === 'gasp' ? 1 : 0);
      if (br > 0.2 && bones.Spine2 && full < 0.5) {
        qa.setFromAxisAngle(ax, Math.sin(time * (5 + br * 4)) * 0.035 * br);
        bones.Spine2.quaternion.multiply(qa);
      }
      // 手足で登る：体を斜面と平行になるまで前に倒し、手がハシゴ・岩に届く所まで体を斜面から離す
      // 体を倒す角度は、歩いた坂ではなく登っている面（ハシゴ・岩）の傾きから。止まっても倒れ込まない
      if (climbing === 'ladder') { const us = uphill(p.x, p.z)[2]; if (us > 0.5) climbTh = Math.atan(us); }
      else if (climbing === 'rock') { const g = Math.max(Math.abs(p.grade), uphill(p.x, p.z)[2]); if (g > 0.5) climbTh = Math.atan(g); }
      const tiltT = climbing ? (Math.PI / 2 - climbTh) * (climbing === 'rock' ? 0.85 : 1) : rappel ? -0.62 : p.lean ? -Math.cos(p.lean.dir - root.rotation.y) * p.lean.a : 0;
      root.rotation.z += ((climbing || !p.lean ? 0 : Math.sin(p.lean.dir - root.rotation.y) * p.lean.a) - root.rotation.z) * Math.min(1, dt * 5);
      climbK += ((climbing ? 1 : 0) - climbK) * Math.min(1, dt * 5);
      root.rotation.x += (tiltT - root.rotation.x) * Math.min(1, dt * 5);
      if (climbK > 0.02) {
        const gy = groundFn ? groundFn(p.x, p.z) : p.y;
        const back = (climbing === 'rock' ? 0.24 : 0.33) * root.scale.y;
        // 後ろ（体の背中側）＝斜面から外へ向かう向き
        vB.set(0, 0, -1).applyEuler(root.rotation);
        const k = climbK;
        root.position.set(p.x + vB.x * back * k, p.y + (gy - p.y) * k + vB.y * back * k, p.z + vB.z * back * k);
        offY = gy - p.y;
        offInit = true;
      }
      // 足を地面に合わせる（坂・段・でこぼこ）。座る・倒れているときは体ごと地面の高さに合わせるだけ
      // 坂を下りる歩き方：膝を曲げて体を少し下げる（足は plant で地面に着ける）
      crouch += ((cur === 'walk' && moving && !climbing ? downhillGait(p.grade).crouch : 0) - crouch) * Math.min(1, dt * 4);
      if (climbK < 0.5 && !p.hang && !rappel) plant(p, dt, (moving || st === 'walk' || st === 'careful' || st === 'gasp' || st === 'wait') && full < 0.5 && !lying(st));
      else if (p.hang || rappel) { offY = 0; offInit = false; }
      // 缶ビールとベンチ
      const beer = !!shot && shot.name === 'beer' && shot.w > 0.25;
      can.visible = beer && !useJug;
      jug.visible = beer && useJug;
      bench.visible = beer && shot!.t > 0.3;
      // 着ている物
      if (p.jacket !== undefined) setJacket(p.jacket); else setJacket(api.outfit.jacket);
      u.uShape.value.x = p.puffy ? 1 : 0;
      u.uShape.value.w = p.shiny ? 1 : 0;
      u.uPants.value.w = p.shiny ? 1 : 0;
      for (const m of coverMeshes) m.visible = p.cover !== undefined;
      for (const m of snowMeshes) m.visible = !!p.snow;
      if (p.cover !== undefined) coverMat.color.setHex(p.cover);
      showCast(!!(api.outfit.cast || p.splint));
      // ヘッドランプ
      for (const m of lampMeshes) m.visible = p.lamp;
      lens.color.setHex(p.lamp ? 0xffffff : 0x2a2a2a);
      updatePoles(api.outfit.poles && root.visible && !!LOCO[cur] && full < 0.3 && w.get(cur)! > 0.5 && climbK < 0.3);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(body);
      poleGroup.parent?.remove(poleGroup);
      for (const m of [...gearMeshes, ...lampMeshes, ...coverMeshes, ...snowMeshes]) m.geometry.dispose();
      cast?.geometry.dispose();
      for (const m of ownMats) m.dispose();
    },
  };
  setOutfit(o);
  root.traverse((c) => c.layers.set(LAYER_NEAR));
  return api;
}

// ---------------------------------------------------------------- 主人公のクマ

/** 主人公がクマ：四つ足で歩き、休むと座り、寝るときは腹ばい。喜ぶと立ち上がって吠え、ベンチではビールを飲む */
function createBearPerson(o: Outfit): Person {
  const rig = new BearRig(1);
  const root = rig.root;
  let shot: { mode: BearMode; t: number } | null = null;
  let lastState = 'walk';
  const groundAtRig = (x: number, z: number, y: number) => (groundFn ? groundFn(x, z) : y);
  const api: Person = {
    root,
    outfit: o,
    setOutfit(no) {
      api.outfit = no;
      rig.setPack(no.packL > 0 ? no.pack : null, no.packL);
      root.traverse((c) => c.layers.set(LAYER_NEAR));
    },
    update(p, dt) {
      const st = p.state;
      const moving = p.speed > 0.08 && (st === 'walk' || st === 'careful' || st === 'gasp');
      if (st !== lastState && (st === 'down' || st === 'dead' || st === 'slide')) shot = null;
      lastState = st;
      let mode: BearMode = moving ? 'walk' : st === 'sit' ? 'sit' : st === 'sleep' ? 'lie' : st === 'down' || st === 'dead' || st === 'slide' || st === 'guard' ? 'down' : 'stand';
      if (shot) {
        shot.t -= dt;
        if (shot.t <= 0 || (moving && shot.mode !== 'beer')) shot = null;
        else if (!moving) mode = shot.mode;
      }
      // 向きと高さ（坂は前後の地面の高さから）
      let d = p.heading - root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      root.rotation.y += d * Math.min(1, dt * 6);
      const fx = Math.sin(root.rotation.y) * 0.5, fz = Math.cos(root.rotation.y) * 0.5;
      const gF = groundAtRig(p.x + fx, p.z + fz, p.y), gB = groundAtRig(p.x - fx, p.z - fz, p.y);
      const grade = Math.max(-1.5, Math.min(1.5, (gF - gB) / 1));
      root.position.set(p.x, Math.min(gF, gB) + Math.abs(gF - gB) * 0.15, p.z);
      // ヘリのワイヤーに吊られている：立ち上がった姿勢で宙に（前足でワイヤーにつかまる）
      if (p.hang) { root.position.y = p.y; mode = 'rear'; }
      // 早送りでは足の運びも速める
      rig.update({ mode, speed: moving ? p.speed * Math.max(1, p.fast ?? 1) : 0, grade }, dt);
      rig.setLamp(p.lamp);
      rig.setCover(p.cover);
    },
    nod() { rig.nod(); },
    emote(k) {
      if (lastState === 'sleep' || lastState === 'down' || lastState === 'dead' || lastState === 'slide') return;
      if (k === 'beer' || k === 'jug') shot = { mode: 'beer', t: 14 };
      else if (k === 'cheer' || k === 'banzai' || k === 'guts') shot = { mode: 'rear', t: 3 };
      else if (k === 'alpen') shot = { mode: 'wave', t: 6 };
      else if (k === 'wave') shot = { mode: 'wave', t: 2.5 };
      else rig.nod();
    },
    headWorld(out) { return rig.head.getWorldPosition(out); },
    dispose() { root.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); },
  };
  api.setOutfit(o);
  return api;
}

// ---------------------------------------------------------------- 動物（簡単な形）

export interface AnimalView {
  root: THREE.Group;
  /** doy：1 月 1 日から数えた日（ライチョウの羽の生え替わり） */
  update(a: Animal, dt: number, time: number, winter: boolean, doy?: number): void;
  /** できごと：襲いかかった・追い払われた（クマの動き） */
  act?(what: 'attack' | 'repelled'): void;
  dbg?(): unknown;
}

/** 野生のクマ：うろつく・近づく・突進する。突進が手前で止まる（威嚇）と、立ち上がって吠えてから去る。
 *  襲いかかるときは立ち上がって前足を振り下ろす。子連れの母グマには、子グマが後ろをついて歩く */
function createBearAnimal(): AnimalView {
  const rig = new BearRig(1);
  const root = new THREE.Group();
  root.add(rig.root);
  let last: Animal['state'] = 'idle', rearT = 0, swipeT = 0, py = NaN, px = 0, pz = 0, grade = 0;
  // 子グマ（母グマの後ろ 2〜4 m を、少し遅れてついていく）
  const cubs: { rig: BearRig; x: number; z: number; y: number; h: number; off: number; seed: number }[] = [];
  let lastMode: BearMode = 'stand';
  return {
    root,
    dbg: () => ({ lastMode, rearT, swipeT, last }),
    act(what) {
      if (what === 'attack') { swipeT = 1.4; rearT = 0; }
      else if (what === 'repelled') { rearT = Math.max(rearT, 1.0); swipeT = 0; }
    },
    update(a, dt) {
      if (last === 'charge' && a.state === 'flee' && swipeT <= 0) rearT = 2.2;
      if (last === 'idle' && a.state === 'approach') rearT = a.cubs ? 2.0 : 1.2;
      last = a.state;
      rearT -= dt;
      swipeT -= dt;
      const sp = Math.hypot(a.vx, a.vz);
      // 坂（動いた向きの高さの差）
      const dd = Math.hypot(a.x - px, a.z - pz);
      if (Number.isFinite(py) && dd > 0.05) grade += ((a.y - py) / dd - grade) * 0.2;
      if (!Number.isFinite(py) || dd > 0.05) { py = a.y; px = a.x; pz = a.z; }
      const br = rig.root;
      br.position.set(a.x, a.y, a.z);
      let d = a.heading - br.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      br.rotation.y += d * Math.min(1, dt * 6);
      const mode: BearMode = swipeT > 0 ? 'swipe' : rearT > 0 ? 'rear' : sp > 0.1 ? 'walk' : 'stand';
      lastMode = mode;
      rig.update({ mode, speed: mode === 'walk' ? sp : 0, grade }, dt);
      // ---- 子グマ
      while (cubs.length < (a.cubs ?? 0)) {
        const c = new BearRig(0.42);
        root.add(c.root);
        const k = cubs.length;
        cubs.push({ rig: c, x: a.x - Math.sin(a.heading) * (2.5 + k), z: a.z - Math.cos(a.heading) * (2.5 + k), y: a.y, h: a.heading, off: k ? -0.9 : 0.9, seed: k * 1.7 + 0.3 });
      }
      for (const c of cubs) {
        // 母グマの斜め後ろをねらって、追いつくように歩く（逃げるときは走る）
        const hb = br.rotation.y;
        const tx = a.x - Math.sin(hb + c.off * 0.5) * 2.6, tz = a.z - Math.cos(hb + c.off * 0.5) * 2.6;
        const dx = tx - c.x, dz = tz - c.z, dl = Math.hypot(dx, dz);
        const v = dl > 0.4 ? Math.min(sp * 1.15 + 0.6, dl * 1.8, 6.5) : 0;
        if (dl > 0.01) { c.x += (dx / dl) * v * dt; c.z += (dz / dl) * v * dt; }
        if (dl > 12) { c.x = tx; c.z = tz; }
        const gy = groundFn ? groundFn(c.x, c.z) : a.y;
        c.y = gy;
        if (v > 0.1) {
          let dh = Math.atan2(dx, dz) - c.h;
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          c.h += dh * Math.min(1, dt * 6);
        }
        c.rig.root.position.set(c.x, c.y, c.z);
        c.rig.root.rotation.y = c.h;
        // 母グマが立ち上がると、子グマも立ち止まって後ろ足で立つ
        const cm: BearMode = v > 0.1 ? 'walk' : rearT > 0 || swipeT > 0 ? 'rear' : 'stand';
        c.rig.update({ mode: cm, speed: v / 0.42, grade: 0 }, dt);
      }
      root.traverse((o) => o.layers.set(LAYER_NEAR));
    },
  };
}

export function createAnimal(kind: Animal['kind'], first?: Animal): AnimalView {
  if (kind === 'bear') return createBearAnimal();
  if (kind === 'raicho') {
    // ライチョウは render/raicho.ts（断面をつないだなめらかな形）
    const r = createRaicho(first?.sex ?? 'f');
    return { root: r.root, update: (a, dt, time, _w, doy) => r.update(a, dt, time, doy ?? 217, groundFn) };
  }
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const legs: THREE.Mesh[] = [];
  const mat = (c: number) => gm(c);
  {
    // 四つ足：丸い胴・頭・鼻先・耳・脚（種類ごとに形と色を変える）
    const S: Record<string, { c: number; c2: number; L: number; W: number; H: number; leg: number; head: number; snout: number; ear: number }> = {
      kamoshika: { c: 0x5a564f, c2: 0xb8b0a0, L: 1.05, W: 0.4, H: 0.5, leg: 0.58, head: 0.19, snout: 0.1, ear: 0.08 },
      inoshishi: { c: 0x4a3a2e, c2: 0x2a201a, L: 1.15, W: 0.46, H: 0.56, leg: 0.3, head: 0.22, snout: 0.2, ear: 0.07 },
      shika: { c: 0x8a5a36, c2: 0xf0ebe0, L: 1.05, W: 0.32, H: 0.44, leg: 0.74, head: 0.15, snout: 0.12, ear: 0.09 },
      saru: { c: 0x8a6a50, c2: 0xd88a80, L: 0.5, W: 0.3, H: 0.34, leg: 0.3, head: 0.13, snout: 0.04, ear: 0.03 },
    };
    const spec = S[kind] ?? S.saru;
    const m = mat(spec.c), m2 = mat(spec.c2), dark = mat(0x151312);
    const by = spec.leg + spec.H / 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12).scale(spec.W, spec.H, spec.L), m);
    b.position.y = by;
    root.add(b);
    // 首と頭
    const hy = spec.leg + spec.H * (kind === 'shika' ? 1.25 : kind === 'inoshishi' ? 0.55 : 0.9);
    const hz = spec.L / 2 + spec.head * (kind === 'shika' ? 0.3 : 0.45);
    if (kind === 'shika' || kind === 'kamoshika') {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(spec.head * 0.45, spec.head * 0.6, (hy - by) * 1.1, 8), m);
      neck.position.set(0, (hy + by) / 2, spec.L / 2 - 0.05);
      neck.rotation.x = 0.5;
      root.add(neck);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(spec.head, 12, 10).scale(0.9, 0.85, 1.1), kind === 'saru' ? m2 : m);
    head.position.set(0, hy, hz);
    root.add(head);
    if (spec.snout > 0.05) {
      const sn = new THREE.Mesh(new THREE.CylinderGeometry(spec.head * (kind === 'inoshishi' ? 0.42 : 0.32), spec.head * 0.5, spec.snout, 10), m);
      sn.rotation.x = Math.PI / 2 + (kind === 'inoshishi' ? 0.25 : 0.1);
      sn.position.set(0, hy - spec.head * 0.25, hz + spec.head * 0.8 + spec.snout / 2 - 0.03);
      root.add(sn);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(spec.head * (kind === 'inoshishi' ? 0.36 : 0.18), 8, 6).scale(1, 0.8, 0.5), kind === 'inoshishi' ? mat(0x6a4a3a) : dark);
      nose.position.set(0, hy - spec.head * 0.32, hz + spec.head * 0.8 + spec.snout - 0.02);
      root.add(nose);
    }
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(spec.ear * 0.6, spec.ear * (kind === 'shika' ? 1.8 : 1.2), 6), m);
      ear.position.set(sx * spec.head * 0.6, hy + spec.head * 0.75, hz - spec.head * 0.2);
      ear.rotation.z = -sx * (kind === 'shika' ? 0.9 : 0.35);
      root.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.012, spec.head * 0.1), 6, 5), dark);
      eye.position.set(sx * spec.head * 0.42, hy + spec.head * 0.2, hz + spec.head * 0.75);
      root.add(eye);
    }
    if (kind === 'kamoshika') {
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.13, 5), mat(0x1a1a1a));
        horn.position.set(sx * 0.05, hy + spec.head + 0.04, hz - 0.03);
        horn.rotation.x = -0.4;
        root.add(horn);
      }
      // ほおの白いひげ
      const beard = new THREE.Mesh(new THREE.SphereGeometry(spec.head * 0.55, 8, 6).scale(1, 0.9, 0.6), m2);
      beard.position.set(0, hy - spec.head * 0.6, hz + 0.02);
      root.add(beard);
    }
    if (kind === 'shika') {
      // 角（オス）と、白いおしり
      const am = mat(0xcab89a);
      for (const sx of [-1, 1]) {
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.34, 5), am);
        main.position.set(sx * 0.07, hy + spec.head + 0.15, hz - 0.06);
        main.rotation.set(-0.35, 0, -sx * 0.35);
        root.add(main);
        for (const k of [0.4, 0.75]) {
          const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.13, 4), am);
          tine.position.set(sx * (0.07 + 0.1 * k * 0.6), hy + spec.head + 0.04 + 0.3 * k, hz - 0.06 + 0.05);
          tine.rotation.set(0.5, 0, -sx * 0.2);
          root.add(tine);
        }
      }
      const rump = new THREE.Mesh(new THREE.SphereGeometry(spec.W * 0.42, 10, 8).scale(1, 1.1, 0.5), m2);
      rump.position.set(0, by + spec.H * 0.1, -spec.L / 2 + 0.03);
      root.add(rump);
    }
    if (kind === 'inoshishi') {
      // 牙と、背中のたてがみ
      for (const sx of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 5), mat(0xf2ead8));
        tusk.position.set(sx * spec.head * 0.42, hy - spec.head * 0.28, hz + spec.head * 0.9);
        tusk.rotation.set(-0.6, 0, sx * 0.5);
        root.add(tusk);
      }
      const mane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, spec.L * 0.75), m2);
      mane.position.set(0, spec.leg + spec.H * 0.98, 0.05);
      root.add(mane);
    }
    if (kind === 'saru') {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), m);
      tail.position.set(0, by + 0.08, -spec.L / 2 - 0.03);
      tail.rotation.x = -1.2;
      root.add(tail);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(spec.head * 1.08, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), m);
      hair.position.copy(head.position).add(new THREE.Vector3(0, 0.01, -0.02));
      root.add(hair);
    }
    const tailOf = kind === 'saru' ? null : new THREE.Mesh(new THREE.ConeGeometry(0.025, kind === 'inoshishi' ? 0.18 : 0.1, 5), kind === 'shika' ? m2 : m);
    if (tailOf) { tailOf.position.set(0, by + spec.H * 0.25, -spec.L / 2 - 0.04); tailOf.rotation.x = -2.4; root.add(tailOf); }
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const lw = spec.W * (kind === 'shika' || kind === 'kamoshika' ? 0.16 : 0.24);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(lw * 0.55, lw * 0.75, spec.leg + spec.H * 0.25, 7).translate(0, -(spec.leg + spec.H * 0.25) / 2, 0), m);
      l.position.set(sx * spec.W * 0.3, spec.leg + spec.H * 0.25, sz * spec.L * 0.3);
      legs.push(l);
      root.add(l);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(lw * 0.55, lw * 0.6, 0.04, 6).translate(0, -spec.leg - spec.H * 0.25 + 0.02, 0), dark);
      l.add(hoof);
    }
  }
  root.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return {
    root,
    update(a, dt, time, winter) {
      root.position.set(a.x, a.y, a.z);
      let d = a.heading - root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      root.rotation.y += d * Math.min(1, dt * 6);
      const sp = Math.hypot(a.vx, a.vz);
      // 突進は低く前のめり、警戒は頭を上げる
      root.rotation.x = a.state === 'charge' ? 0.12 : 0;
      legs.forEach((l, i) => { l.rotation.x = Math.sin(time * (4 + sp * 3) + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * Math.min(0.6, sp * 0.4); });
    },
  };
}
