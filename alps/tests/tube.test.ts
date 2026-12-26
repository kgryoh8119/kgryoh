// 管（丸太・手すりなど）の断面：どの向きに置いても、途中でねじれて細く見えたりしない
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Buf } from '../src/render/landmarks.ts';

describe('管の断面', () => {
  it('南北にぴったり向いた横木や、その向きをまたぐ横木も、太さが保たれる', () => {
    for (const deg of [0, 45, 89, 90, 90.5, 135]) {
      const a = (deg * Math.PI) / 180, n = 8, at = (o: number, y: number): [number, number, number] => [Math.cos(a) * o, y, Math.sin(a) * o], b = new Buf();
      b.tube([at(-1.6, 2.7), at(0, 2.66), at(1.6, 2.7)], [0.12, 0.12, 0.12], n, new THREE.Color(1, 1, 1));
      const v = (i: number) => new THREE.Vector3(b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]);
      for (let r = 0; r < 3; r++) expect(v(r * n).distanceTo(v(r * n + n / 2)), `${deg}° の ${r} 番目の輪`).toBeCloseTo(0.24, 3);
      // となりの輪の同じ番号どうしが、ほぼ真横に並ぶ（ねじれない。90° ねじれると 1.609 m、裏返ると 1.618 m）
      for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) expect(v(r * n + k).distanceTo(v((r + 1) * n + k)), `${deg}°`).toBeLessThan(1.604);
    }
  });
});
