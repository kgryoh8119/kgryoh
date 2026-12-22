// 動きのコレクション（11-2）
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { learned, MOVES } from '../src/sim/moves.ts';
import { medalDef } from '../src/sim/career.ts';
import { makeMoves } from '../src/render/moves.ts';

it('はじめは 3 つ。勲章をもらうと増える', () => {
  expect(learned({}).map((m) => m.id)).toEqual(['cheer', 'wave', 'bow']);
  expect(learned({ yari: 1 }).map((m) => m.id)).toContain('alpen');
  for (const m of MOVES) if (m.medal) expect(medalDef(m.medal)).toBeTruthy();
});
describe('体の動き', () => {
  // T ポーズの左腕（肩 → ひじ）だけの骨組み。骨の座標はわざと回しておく
  const root = new THREE.Bone(), arm = new THREE.Bone(), fore = new THREE.Bone();
  root.name = 'Spine2'; arm.name = 'LeftArm'; fore.name = 'LeftForeArm';
  root.rotation.set(0.3, 0.5, 0.2); root.add(arm); arm.add(fore); fore.position.set(0, 0.3, 0);
  root.updateMatrixWorld(true);
  arm.quaternion.copy(root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2)));
  root.updateMatrixWorld(true);
  const at = (clip: string, t: number) => {
    const c = makeMoves(root).find((x) => x.name === clip)!, q = arm.quaternion.clone();
    const tr = c.tracks.find((x) => x.name === 'LeftArm.quaternion')!;
    arm.quaternion.fromArray(tr.InterpolantFactoryMethodLinear(new Float32Array(4)).evaluate(t) as unknown as number[]);
    root.updateMatrixWorld(true);
    const d = fore.getWorldPosition(new THREE.Vector3()).sub(arm.getWorldPosition(new THREE.Vector3())).normalize();
    arm.quaternion.copy(q); root.updateMatrixWorld(true);
    return d;
  };
  it('万歳：腕が下から上へ上がり、最後は上げたまま', () => {
    expect(at('banzaiM', 0).y).toBeLessThan(-0.9);
    expect(at('banzaiM', 0.4).y).toBeGreaterThan(0.9);
    expect(at('banzaiM', 3.5).y).toBeGreaterThan(0.9);
  });
});
