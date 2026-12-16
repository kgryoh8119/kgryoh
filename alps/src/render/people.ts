// 人物：Mixamo の骨組みと動き（three.js 付属の Xbot。立つ・歩く・走る・うなだれる・忍び足・うなずき）を使う。
// 服・顔・髪は cloth.ts で人形の表面に描き、髪の膨らみ・帽子・めがね・ヘッドランプ・ザックは gear.ts で作って骨にくっつける。
// ストックは手と地面を毎フレーム結ぶ。
// 坂の前傾・疲れてうつむく・息切れで肩が上下する・休憩で座る・転倒で倒れる、を動きに重ねる
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp, smoothstep } from '../sim/noise.ts';
import { LAYER_NEAR, patchMaterial } from './shared.ts';
import { clothMaterial, clothUniforms, HAIR_ID, type ClothUniforms } from './cloth.ts';
import {
  addGlasses, addHeadwear, addLamp, addPack, buildKit, faceGeometry, gearMaterial, hairGeometry, Kit, makeBodyData, poleGeometry, POLE_LEN,
  type BodyData, type HairKind, type HeadKind,
} from './gear.ts';
import { fetchBytes } from '../sim/data.ts';
import type { Animal } from '../sim/state.ts';

export interface Outfit {
  jacket: number;
  /** 肩の切り替え・袖口などの色（なければ上着を暗くした色） */
  accent?: number;
  pants: number;
  pack: number;
  hat: number;
  head: HeadKind;
  hair?: HairKind;
  hairColor?: number;
  /** 1 めがね・2 サングラス */
  glasses?: 0 | 1 | 2;
  /** 1 口ひげ・2 短いあごひげ */
  beard?: 0 | 1 | 2;
  /** 手袋の色（なければ素手） */
  gloves?: number;
  boots?: number;
  skin?: number;
  female?: boolean;
  child?: boolean;
  /** 0 若い〜1 年配 */
  age?: number;
  packL: number;
  poles: boolean;
  axe: boolean;
  /** マット（テント泊・野宿） */
  mat?: boolean;
  baby?: boolean;
  belly?: boolean;
  /** 右脚のギプス */
  cast?: boolean;
  shorts?: boolean;
  /** 長い上着（白衣のような） */
  coat?: boolean;
  /** 冬のスパッツ */
  gaiters?: boolean;
  shortSleeve?: boolean;
  bowtie?: boolean;
  /** 0〜1 腕や胸が太い */
  muscle?: number;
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
  /** ダウンを着ている（ふくらむ） */
  puffy?: boolean;
  /** 雨具を着ている（つやが出る） */
  shiny?: boolean;
  /** 添え木（骨折の手当て済み） */
  splint?: boolean;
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
  body: BodyData;
}

let template: Template | null = null;
let loading: Promise<Template> | null = null;

export function loadPeople(url: string): Promise<Template> {
  if (loading) return loading;
  loading = fetchBytes(url).then((b) => new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '')).then((g) => {
    const scene = g.scene as THREE.Group;
    scene.updateMatrixWorld(true);
    // 人形の頂点は元の姿勢のままメートル単位で入っている（服の塗り分け・体に沿う形づくりに使う）
    const meshes: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    const body = makeBodyData(meshes);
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
    template = { scene, clips, body };
    return template;
  });
  return loading;
}

export const peopleReady = () => !!template;

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftHand', 'RightHand', 'LeftHandMiddle1', 'RightHandMiddle1', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'] as const;
type BoneName = (typeof BONES)[number];

const gearMat = new Map<number, THREE.Material>();
function gm(c: number) {
  let m = gearMat.get(c);
  if (!m) { m = patchMaterial(new THREE.MeshLambertMaterial({ color: c }), { key: `gear${c}` }); gearMat.set(c, m); }
  return m;
}

const DOWN = new THREE.Vector3(0, -1, 0);

export function createPerson(o: Outfit): Person {
  if (!template) throw new Error('人物のモデルがまだ読み込まれていない');
  const tpl = template;
  const root = new THREE.Group();
  const body = SkeletonUtils.clone(tpl.scene) as THREE.Group;
  root.add(body);
  const u = clothUniforms();
  const ownMats: THREE.Material[] = [];
  body.traverse((c) => {
    const m = c as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const joints = (m.material as THREE.Material).name.includes('Joints');
    m.material = clothMaterial(joints, u);
    ownMats.push(m.material);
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
  // 元の姿勢での骨の位置（物をくっつけるとき、元の姿勢の座標から骨の座標へ直す）
  const bindInv = {} as Record<string, THREE.Matrix4>;
  for (const k of Object.keys(bones)) bindInv[k] = bones[k as BoneName].matrixWorld.clone().invert();

  const lens = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x333333 });
  ownMats.push(lens);
  let gearMeshes: THREE.Mesh[] = [];
  // ストック（手と地面を結ぶので、骨ではなく場面に置く）
  const poleGroup = new THREE.Group();
  const poles = [new THREE.Mesh(poleGeometry(), gearMaterial('hard')), new THREE.Mesh(poleGeometry(), gearMaterial('hard'))];
  for (const p of poles) { p.castShadow = true; p.frustumCulled = false; poleGroup.add(p); }
  poleGroup.traverse((c) => c.layers.set(LAYER_NEAR));

  function setOutfit(no: Outfit) {
    api.outfit = no;
    const col = (k: keyof ClothUniforms, hex: number) => (u[k].value as THREE.Color).setHex(hex);
    col('uJacket', no.jacket);
    if (no.accent !== undefined) col('uAccent', no.accent); else (u.uAccent.value as THREE.Color).setHex(no.jacket).multiplyScalar(0.5);
    col('uPants', no.pants);
    col('uBoots', no.boots ?? 0x5a4030);
    col('uSkin', no.skin ?? 0xe0b48c);
    col('uHair', no.hairColor ?? 0x1c1612);
    col('uGlove', no.gloves ?? 0x2a2a30);
    col('uGaiterC', 0x26282c);
    const hairK: HairKind = no.hair ?? 'short';
    u.uF1.value.set(no.female ? 1 : 0, no.beard ?? 0, no.gloves !== undefined ? 1 : 0, no.age ?? 0);
    u.uF2.value.set(no.shorts ? 1 : 0, no.coat ? 1 : 0, no.gaiters ? 1 : 0, no.shortSleeve ? 1 : 0);
    u.uF3.value.set(no.cast ? 1 : 0, no.belly ? 1 : 0, 0, 0);
    u.uF4.value.set(no.muscle ?? 0, no.bowtie ? 1 : 0, HAIR_ID[hairK], no.child ? 1 : 0);
    for (const m of gearMeshes) { m.parent?.remove(m); m.geometry.dispose(); }
    const kit = new Kit();
    const hg = hairGeometry(tpl.body, hairK, no.head);
    if (hg) kit.add('Head', 'hair', hg, 0, no.hairColor ?? 0x1c1612);
    kit.add('Head', 'skin', faceGeometry(hairK === 'long'), 0, no.skin ?? 0xe0b48c);
    const lamp = addHeadwear(kit, no.head, no.hat);
    addLamp(kit, lamp, 0x2a2c30);
    if (no.glasses) addGlasses(kit, no.glasses, no.glasses === 2 ? 0x1a1a1c : 0x3a2c24);
    addPack(kit, tpl.body, { liters: no.packL, color: no.pack, axe: no.axe, mat: !!no.mat, baby: !!no.baby, female: no.female ? 1 : 0, belly: !!no.belly });
    gearMeshes = buildKit(kit, bones, bindInv, lens);
    for (const m of gearMeshes) m.layers.set(LAYER_NEAR);
    poles.forEach((p) => { p.visible = no.poles; });
  }

  // ---- 動き
  const mixer = new THREE.AnimationMixer(body);
  const clip = (n: string) => tpl.clips.find((c) => c.name === n)!;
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
  const qa = new THREE.Quaternion(), ax = new THREE.Vector3(1, 0, 0);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();

  function updatePoles() {
    const show = api.outfit.poles && root.visible && sitK < 0.3 && downK < 0.3 && !!root.parent;
    poleGroup.visible = show;
    if (!root.parent) return;
    if (poleGroup.parent !== root.parent) root.parent.add(poleGroup);
    if (!show) return;
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const hand = bones[i ? 'RightHand' : 'LeftHand'], mid = bones[i ? 'RightHandMiddle1' : 'LeftHandMiddle1'];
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
      // 子どもは頭が大きめ
      bones.Head.scale.setScalar(api.outfit.child ? 1.12 : 1);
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
      // ヘッドランプ
      lens.color.setHex(p.lamp ? 0xffffff : 0x2a2a2a);
      // 着ている物
      if (p.jacket !== undefined && p.jacket !== api.outfit.jacket) {
        (u.uJacket.value as THREE.Color).setHex(p.jacket);
        (u.uAccent.value as THREE.Color).setHex(p.jacket).multiplyScalar(0.55);
      } else if (p.jacket !== undefined) {
        (u.uJacket.value as THREE.Color).setHex(api.outfit.jacket);
        if (api.outfit.accent !== undefined) (u.uAccent.value as THREE.Color).setHex(api.outfit.accent);
        else (u.uAccent.value as THREE.Color).setHex(api.outfit.jacket).multiplyScalar(0.5);
      }
      u.uF3.value.x = api.outfit.cast || p.splint ? 1 : 0;
      u.uF3.value.z = p.puffy ? 1 : 0;
      u.uF3.value.w = p.shiny ? 1 : 0;
      updatePoles();
    },
    dispose() {
      mixer.stopAllAction();
      poleGroup.parent?.remove(poleGroup);
      for (const m of gearMeshes) m.geometry.dispose();
      for (const m of ownMats) m.dispose();
    },
  };
  setOutfit(o);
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
