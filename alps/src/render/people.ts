// 人物：Mixamo の骨組みと動き（three.js 付属の Xbot。立つ・歩く・走る・うなだれる・忍び足・うなずき）を使う。
// 服の色は骨組みの元の姿勢での高さで塗り分け、ザック・ヘルメット・ストック・ヘッドランプを骨にくっつける。
// 坂の前傾・疲れてうつむく・息切れで肩が上下する・休憩で座る・転倒で倒れる、を動きに重ねる
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { LAYER_NEAR, patchMaterial, srgb } from './shared.ts';
import { fetchBytes } from '../sim/data.ts';
import type { Animal } from '../sim/state.ts';

export interface Outfit {
  jacket: number;
  pants: number;
  pack: number;
  hat: number;
  /** 0 なし・1 ヘルメット・2 ニット帽・3 キャップ */
  head: 0 | 1 | 2 | 3;
  packL: number;
  poles: boolean;
  axe: boolean;
  skin?: number;
}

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
  /** 'walk' | 'rest' | 'down' | 'slide' | 'gasp' | 'sit' | 'careful' | 'bow' */
  state: string;
  lamp: boolean;
  /** 防寒着・雨具で上着の色を変える */
  jacket?: number;
}

export interface Person {
  root: THREE.Group;
  outfit: Outfit;
  setOutfit(o: Outfit): void;
  update(p: Pose, dt: number, time: number): void;
  /** うなずき（あいさつ） */
  nod(): void;
  headWorld(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

interface Template {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

let template: Template | null = null;
let loading: Promise<Template> | null = null;

export function loadPeople(url: string): Promise<Template> {
  if (loading) return loading;
  loading = fetchBytes(url).then((b) => new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')).then((g) => {
    const scene = g.scene as THREE.Group;
    scene.updateMatrixWorld(true);
    // 元の姿勢での高さ・横の位置を頂点に持たせる（服の塗り分け用）
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      const pos = m.geometry.attributes.position;
      const bind = new Float32Array(pos.count * 2);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).applyMatrix4(m.matrixWorld);
        bind[i * 2] = v.y; bind[i * 2 + 1] = Math.abs(v.x);
      }
      m.geometry.setAttribute('aBind', new THREE.BufferAttribute(bind, 2));
    });
    const clips = g.animations;
    // 姿勢の重ね合わせ用（うなだれる・忍び足・うなずき・首振り）
    for (const name of ['sad_pose', 'sneak_pose', 'agree', 'headShake']) {
      const c = clips.find((k) => k.name === name);
      if (c) THREE.AnimationUtils.makeClipAdditive(c);
    }
    for (const name of ['sad_pose', 'sneak_pose']) {
      const c = clips.find((k) => k.name === name);
      if (c) {
        const sub = THREE.AnimationUtils.subclip(c, c.name, 2, 3, 30);
        clips[clips.indexOf(c)] = sub;
      }
    }
    template = { scene, clips };
    return template;
  });
  return loading;
}

export const peopleReady = () => !!template;

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'] as const;
type BoneName = (typeof BONES)[number];

function clothMaterial(src: THREE.MeshStandardMaterial, joints: boolean, u: Record<string, { value: unknown }>) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  void src;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBind;\nvarying vec2 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = aBind;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vBind;
uniform vec3 uJacket; uniform vec3 uPants; uniform vec3 uBoots; uniform vec3 uSkin; uniform vec3 uHat; uniform vec3 uGlove;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float h = vBind.x, ax = vBind.y;
  vec3 c = uPants;
  if (h < 0.11) c = uBoots;
  else if (h > 1.47 && ax < 0.16) c = h > 1.70 ? uHat : uSkin;
  else if (ax > 0.66) c = uGlove;
  else if (h > 0.98 || ax > 0.24) c = uJacket;
  diffuseColor.rgb = c * ${joints ? '0.62' : '1.0'};
}`);
  };
  m.customProgramCacheKey = () => (joints ? 'cloth-j' : 'cloth');
  return patchMaterial(m, { key: joints ? 'cloth-j2' : 'cloth2' });
}

const gearMat = new Map<number, THREE.Material>();
function gm(c: number) {
  let m = gearMat.get(c);
  if (!m) { m = patchMaterial(new THREE.MeshLambertMaterial({ color: c }), { key: `gear${c}` }); gearMat.set(c, m); }
  return m;
}

export function createPerson(o: Outfit): Person {
  if (!template) throw new Error('人物のモデルがまだ読み込まれていない');
  const root = new THREE.Group();
  const body = SkeletonUtils.clone(template.scene) as THREE.Group;
  root.add(body);
  const u = {
    uJacket: { value: new THREE.Color() }, uPants: { value: new THREE.Color() }, uBoots: { value: srgb(70, 52, 40) },
    uSkin: { value: srgb(224, 180, 140) }, uHat: { value: new THREE.Color() }, uGlove: { value: srgb(50, 50, 56) },
  };
  body.traverse((c) => {
    const m = c as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const joints = (m.material as THREE.Material).name.includes('Joints');
    m.material = clothMaterial(m.material as THREE.MeshStandardMaterial, joints, u);
    m.castShadow = true;
    m.frustumCulled = false;
  });
  const bones = {} as Record<BoneName, THREE.Bone>;
  body.traverse((c) => {
    const b = c as THREE.Bone;
    if (!b.isBone) return;
    const n = b.name.replace(/^mixamorig:?/, '') as BoneName;
    if ((BONES as readonly string[]).includes(n)) bones[n] = b;
  });
  body.updateMatrixWorld(true);

  // 骨にくっつける：元の姿勢でのワールド位置を決めてから、骨の座標へ直す
  const attach = (boneName: BoneName, obj: THREE.Object3D, pos: THREE.Vector3, rot = new THREE.Euler()) => {
    const b = bones[boneName];
    const world = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(rot), new THREE.Vector3(1, 1, 1));
    const local = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(world);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    b.add(obj);
    return obj;
  };

  const gear = new THREE.Group();
  let packMesh: THREE.Mesh | null = null, headMesh: THREE.Mesh | null = null, lampMesh: THREE.Mesh | null = null;
  const poleMeshes: THREE.Object3D[] = [];
  let axeMesh: THREE.Object3D | null = null;

  function setOutfit(no: Outfit) {
    api.outfit = no;
    (u.uJacket.value as THREE.Color).setHex(no.jacket);
    (u.uPants.value as THREE.Color).setHex(no.pants);
    (u.uHat.value as THREE.Color).setHex(no.head === 0 ? 0x2b2018 : no.hat);
    if (no.skin) (u.uSkin.value as THREE.Color).setHex(no.skin);
    for (const m of [packMesh, headMesh, lampMesh, axeMesh, ...poleMeshes]) m?.parent?.remove(m);
    poleMeshes.length = 0;
    // ザック（容量で大きさが変わる）
    const k = clamp(no.packL / 45, 0.6, 1.35);
    const pg = new THREE.BoxGeometry(0.36, 0.5 * k, 0.2 * k);
    pg.translate(0, 0, 0);
    packMesh = new THREE.Mesh(pg, gm(no.pack));
    packMesh.castShadow = true;
    attach('Spine2', packMesh, new THREE.Vector3(0, 1.22 + 0.06 * k, -0.2 - 0.06 * k));
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.22 * k), gm(0x222428));
    lid.position.set(0, 0.27 * k, 0);
    packMesh.add(lid);
    // 頭
    if (no.head === 1) {
      headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), gm(no.hat));
      attach('Head', headMesh, new THREE.Vector3(0, 1.69, 0.01));
    } else if (no.head === 2) {
      headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), gm(no.hat));
      attach('Head', headMesh, new THREE.Vector3(0, 1.68, 0.0));
    } else if (no.head === 3) {
      headMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.07, 12), gm(no.hat));
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.1), gm(no.hat));
      brim.position.set(0, -0.03, 0.1);
      headMesh.add(brim);
      attach('Head', headMesh, new THREE.Vector3(0, 1.73, 0.0));
    }
    // ヘッドランプ
    lampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), new THREE.MeshBasicMaterial({ color: 0x333333 }));
    attach('Head', lampMesh, new THREE.Vector3(0, 1.64, 0.105));
    // ストック（両手）
    if (no.poles) {
      for (const side of ['LeftHand', 'RightHand'] as const) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.15, 5).translate(0, -0.55, 0), gm(0x9aa0a8));
        const x = side === 'LeftHand' ? 0.72 : -0.72;
        // T 字の姿勢で手の先から下へ
        attach(side, pole, new THREE.Vector3(x, 1.42, 0.02), new THREE.Euler(0, 0, 0));
        poleMeshes.push(pole);
      }
    }
    // ピッケル（ザックの横）
    if (no.axe) {
      const axe = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 5), gm(0x30343a));
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.03), gm(0xb0b4b8));
      head.position.y = -0.3;
      axe.add(shaft, head);
      axeMesh = attach('Spine2', axe, new THREE.Vector3(0.16, 1.18, -0.3));
    }
  }

  // ---- 動き
  const mixer = new THREE.AnimationMixer(body);
  const clip = (n: string) => template!.clips.find((c) => c.name === n)!;
  const idle = mixer.clipAction(clip('idle'));
  const walk = mixer.clipAction(clip('walk'));
  const run = mixer.clipAction(clip('run'));
  const sad = mixer.clipAction(clip('sad_pose'));
  const sneak = mixer.clipAction(clip('sneak_pose'));
  const agree = mixer.clipAction(clip('agree'));
  for (const a of [idle, walk, run, sad, sneak]) { a.play(); a.setEffectiveWeight(0); }
  sad.blendMode = THREE.AdditiveAnimationBlendMode;
  sneak.blendMode = THREE.AdditiveAnimationBlendMode;
  agree.blendMode = THREE.AdditiveAnimationBlendMode;
  agree.setLoop(THREE.LoopOnce, 1);
  agree.clampWhenFinished = false;
  idle.time = Math.random() * 3;
  walk.time = Math.random();
  let wIdle = 1, wWalk = 0, wRun = 0, wSad = 0, wSneak = 0, sitK = 0, downK = 0;
  const qa = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0), az = new THREE.Vector3(0, 0, 1);

  const api: Person = {
    root,
    outfit: o,
    setOutfit,
    nod() { agree.reset(); agree.setEffectiveWeight(1); agree.play(); },
    headWorld(out) { return bones.Head.getWorldPosition(out); },
    update(p, dt, time) {
      root.position.set(p.x, p.y, p.z);
      // 向きはなめらかに
      let d = p.heading - root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      root.rotation.y += d * Math.min(1, dt * 8);
      const moving = p.speed > 0.08 && (p.state === 'walk' || p.state === 'careful');
      const tgIdle = moving ? 0 : 1;
      const tgRun = moving && p.speed > 2.6 ? 1 : 0;
      const tgWalk = moving ? 1 - tgRun : 0;
      const k = Math.min(1, dt * 5);
      wIdle += (tgIdle - wIdle) * k; wWalk += (tgWalk - wWalk) * k; wRun += (tgRun - wRun) * k;
      const tired = smoothstep(35, 95, p.fatigue);
      const tgSad = p.state === 'gasp' ? 1 : p.state === 'rest' || p.state === 'sit' ? 0.4 : tired * 0.85;
      const tgSneak = p.state === 'careful' ? 0.75 : 0;
      wSad += (tgSad - wSad) * k; wSneak += (tgSneak - wSneak) * k;
      idle.setEffectiveWeight(wIdle); walk.setEffectiveWeight(wWalk); run.setEffectiveWeight(wRun);
      sad.setEffectiveWeight(wSad); sneak.setEffectiveWeight(wSneak);
      // 足の運び：登りは小股でゆっくり、速いほど回転を上げる
      const cad = clamp(0.45 + p.speed * 0.42, 0.5, 1.5);
      walk.timeScale = cad;
      run.timeScale = clamp(p.speed / 3.6, 0.7, 1.4);
      mixer.update(dt);
      // ---- 動きに重ねる
      const sitT = p.state === 'sit' || p.state === 'rest' ? 1 : 0;
      sitK += (sitT - sitK) * Math.min(1, dt * 3);
      const downT = p.state === 'down' || p.state === 'slide' ? 1 : 0;
      downK += (downT - downK) * Math.min(1, dt * 4);
      // 坂の前傾（登り）・後傾（下り）
      const lean = clamp(p.grade, -0.6, 0.8) * (moving ? 0.38 : 0.1) + tired * 0.08;
      qa.setFromAxisAngle(ax, lean);
      bones.Spine.quaternion.multiply(qa);
      // 息切れ：肩が上下する
      const br = Math.max(p.breath / 100, p.state === 'gasp' ? 1 : 0);
      if (br > 0.2) {
        const s = Math.sin(time * (5 + br * 4)) * 0.05 * br;
        qa.setFromAxisAngle(ax, s);
        bones.Spine2.quaternion.multiply(qa);
      }
      // 座る（腰を落とし、膝を曲げる）
      if (sitK > 0.01) {
        qa.setFromAxisAngle(ax, -1.45 * sitK);
        bones.LeftUpLeg.quaternion.multiply(qa);
        bones.RightUpLeg.quaternion.multiply(qa);
        qa.setFromAxisAngle(ax, 1.5 * sitK);
        bones.LeftLeg.quaternion.multiply(qa);
        bones.RightLeg.quaternion.multiply(qa);
      }
      body.position.y = -0.5 * sitK;
      // 倒れている・滑っている
      body.rotation.x = -1.35 * downK;
      body.position.z = -0.6 * downK;
      body.position.y += 0.18 * downK;
      void az;
      // ヘッドランプ
      if (lampMesh) (lampMesh.material as THREE.MeshBasicMaterial).color.setHex(p.lamp ? 0xfff4d0 : 0x333333);
      if (p.jacket !== undefined) (u.uJacket.value as THREE.Color).setHex(p.jacket);
    },
    dispose() {
      mixer.stopAllAction();
      root.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.geometry && !(m as THREE.SkinnedMesh).isSkinnedMesh) m.geometry.dispose(); });
    },
  };
  setOutfit(o);
  void gear;
  root.traverse((c) => c.layers.set(LAYER_NEAR));
  return api;
}

// ---------------------------------------------------------------- 動物（簡単な形）

export interface AnimalView {
  root: THREE.Group;
  update(a: Animal, dt: number, time: number, winter: boolean): void;
}

export function createAnimal(kind: Animal['kind']): AnimalView {
  const root = new THREE.Group();
  const legs: THREE.Mesh[] = [];
  const mat = (c: number) => gm(c);
  let bodyMat: THREE.MeshLambertMaterial | null = null;
  if (kind === 'raicho') {
    // ライチョウ：丸い体。夏は茶色、冬は白
    bodyMat = patchMaterial(new THREE.MeshLambertMaterial({ color: 0x8a7a66 }), { key: 'raicho' });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8).scale(1, 0.85, 1.3), bodyMat);
    b.position.y = 0.18;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), bodyMat);
    h.position.set(0, 0.32, 0.17);
    const comb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.03), mat(0xd02020));
    comb.position.set(0, 0.38, 0.19);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.1), mat(0x222222));
    tail.position.set(0, 0.2, -0.24);
    root.add(b, h, comb, tail);
  } else {
    const spec = kind === 'bear'
      ? { c: 0x1a1816, L: 1.3, W: 0.55, H: 0.6, leg: 0.42, head: 0.24 }
      : kind === 'kamoshika'
        ? { c: 0x5a564f, L: 1.1, W: 0.38, H: 0.5, leg: 0.6, head: 0.17 }
        : { c: 0x7a5a40, L: 0.55, W: 0.25, H: 0.3, leg: 0.3, head: 0.12 };
    const m = mat(spec.c);
    const b = new THREE.Mesh(new THREE.BoxGeometry(spec.W, spec.H, spec.L), m);
    b.position.y = spec.leg + spec.H / 2;
    const h = new THREE.Mesh(new THREE.BoxGeometry(spec.head * 1.4, spec.head * 1.4, spec.head * 1.8), m);
    h.position.set(0, spec.leg + spec.H * 0.95, spec.L / 2 + spec.head * 0.6);
    root.add(b, h);
    if (kind === 'kamoshika') {
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.12, 4), mat(0x1a1a1a));
        horn.position.set(s * 0.06, spec.leg + spec.H * 0.95 + 0.17, spec.L / 2 + 0.08);
        root.add(horn);
      }
    }
    if (kind === 'bear') {
      const moon = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.7, 0.07, 0.02), mat(0xe8e4d8));
      moon.position.set(0, spec.leg + spec.H * 0.75, spec.L / 2 + 0.01);
      root.add(moon);
    }
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(spec.W * 0.25, spec.leg, spec.W * 0.25).translate(0, -spec.leg / 2, 0), m);
      l.position.set(sx * spec.W * 0.32, spec.leg, sz * spec.L * 0.36);
      legs.push(l);
      root.add(l);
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
      legs.forEach((l, i) => { l.rotation.x = Math.sin(time * (4 + sp * 3) + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * Math.min(0.6, sp * 0.4); });
      if (kind === 'raicho') {
        bodyMat!.color.setHex(winter ? 0xf2f2f2 : 0x8a7a66);
        root.position.y += Math.abs(Math.sin(time * 9)) * Math.min(0.05, sp * 0.03);
      }
    },
  };
}
