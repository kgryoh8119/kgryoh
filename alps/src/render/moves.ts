// 「動き」のコレクションの体の動き（11-2）を、骨の角度の数字から作る。
// 角度は、元の姿勢（T ポーズ・正面が +z・左腕が +x）での回し方で書き、親の骨の向きを打ち消して骨の座標に直す
import * as THREE from 'three';

type E3 = [number, number, number];
type Pose = Record<string, E3>;
const D = Math.PI / 180;
/** 左の形から右の形（鏡）を作る：y と z の回しを逆にする */
const mirror = ([x, y, z]: E3): E3 => [x, -y, -z];
const both = (k: string, e: E3): Pose => ({ [`Left${k}`]: e, [`Right${k}`]: mirror(e) });

const DOWN: Pose = { ...both('Arm', [0, 0, -72]), ...both('ForeArm', [0, -18, 0]) };
const UP: Pose = { ...both('Arm', [0, 0, 68]), ...both('ForeArm', [0, -8, 0]), Head: [-12, 0, 0] };
/** 腰に手 */
const HIP: Pose = { ...both('Arm', [90, 0, -48]), ...both('ForeArm', [0, -92, 0]) };
const STAND: Pose = { ...both('UpLeg', [0, 0, 0]), ...both('Leg', [0, 0, 0]) };
/** 右手のこぶし（指の骨がある人だけ） */
const FIST: Pose = Object.fromEntries(['Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((n) => [`RightHand${f}${n}`, [0, 0, 78]])));
const GUTS: Pose = { ...DOWN, ...FIST, RightArm: [0, 0, 42], RightForeArm: [0, 142, 32], Spine1: [8, 0, 0], Head: [6, 0, 0] };
const LIFT = (side: 'Left' | 'Right', up: number, knee: number): Pose => ({ ...STAND, [`${side}UpLeg`]: [-up, 0, 0], [`${side}Leg`]: [knee, 0, 0] });

interface Key { t: number; p: Pose; y?: number }
const BEAT = 0.42;
const FULL: Record<string, Key[]> = {
  // 3 回上げて、最後は写真を撮れるように上げたまま止まる
  banzaiM: [0, 1, 2].flatMap((i): Key[] => [{ t: i * 0.95, p: DOWN }, { t: i * 0.95 + 0.32, p: UP }, { t: i * 0.95 + (i === 2 ? 2.6 : 0.6), p: UP }]).concat({ t: 5, p: DOWN }),
  gutsM: [
    { t: 0, p: DOWN },
    { t: 0.3, p: { ...DOWN, RightArm: [0, 40, -5], RightForeArm: [0, 40, 0] } },
    { t: 0.55, p: GUTS },
    { t: 3, p: GUTS },
    { t: 3.5, p: DOWN },
  ],
  alpenM: Array.from({ length: 8 }, (_, i): Key[] => {
    const side = i % 2 ? 'Right' : 'Left', kick = i % 4 >= 2;
    const arms: Pose = i < 4 ? HIP : { ...HIP, [`${side}Arm`]: side === 'Left' ? [0, 0, 55] : [0, 0, -55], [`${side}ForeArm`]: side === 'Left' ? [0, -20, 0] : [0, 20, 0] };
    return [
      { t: i * BEAT, p: { ...arms, ...STAND, Hips: [0, 0, 0] }, y: 0 },
      { t: (i + 0.5) * BEAT, p: { ...arms, ...LIFT(side, kick ? 58 : 66, kick ? 12 : 88), Hips: [0, side === 'Left' ? -14 : 14, 0], Head: [0, 0, side === 'Left' ? 7 : -7] }, y: 0.045 },
    ];
  }).flat().concat({ t: 8 * BEAT, p: { ...HIP, ...STAND, Hips: [0, 0, 0] }, y: 0 }),
};

/** 元の姿勢の骨から、動きを作る */
export function makeMoves(scene: THREE.Object3D): THREE.AnimationClip[] {
  const bones = new Map<string, THREE.Object3D>();
  scene.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o); });
  const e = new THREE.Euler(), q = new THREE.Quaternion(), pw = new THREE.Quaternion();
  return Object.entries(FULL).map(([name, keys]) => {
    const tracks: THREE.KeyframeTrack[] = [];
    const times = keys.map((k) => k.t);
    for (const n of new Set(keys.flatMap((k) => Object.keys(k.p)))) {
      const b = bones.get(n);
      if (!b?.parent) continue;
      b.parent.getWorldQuaternion(pw);
      const inv = pw.clone().invert(), v: number[] = [];
      for (const k of keys) {
        const [x, y, z] = k.p[n] ?? [0, 0, 0];
        q.setFromEuler(e.set(x * D, y * D, z * D, 'ZYX'));
        v.push(...inv.clone().multiply(q).multiply(pw).multiply(b.quaternion).toArray());
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, v));
    }
    const hips = bones.get('Hips');
    if (hips?.parent && keys.some((k) => k.y !== undefined)) {
      // 上向きの動きを、親の座標（大きさも）に直す
      const up = new THREE.Vector3(0, 1, 0).transformDirection(hips.parent.matrixWorld.clone().invert()).divideScalar(hips.parent.getWorldScale(new THREE.Vector3()).y);
      tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, keys.flatMap((k) => hips.position.clone().addScaledVector(up, k.y ?? 0).toArray())));
    }
    return new THREE.AnimationClip(name, times[times.length - 1], tracks);
  });
}
