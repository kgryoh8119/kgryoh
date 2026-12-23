// 大正池の立ち枯れの木：樹皮の落ちた灰色の幹と、折れた枝の跡
import type { V3 } from './landmarks.ts';
import { Buf } from './landmarks.ts';
import * as THREE from 'three';
import { TAISHO, taishoHeight, type DeadTree } from '../sim/taisho.ts';
import { hash2 } from '../sim/trees.ts';

const GREY = new THREE.Color().setRGB(132 / 255, 126 / 255, 116 / 255, THREE.SRGBColorSpace);

/** at：ほかの池（明神池）の水面と底の高さ */
export function buildDeadTree(b: Buf, q: DeadTree, near: boolean, w?: { level: number; bed: number }) {
  const L = w?.level ?? TAISHO.level, y0 = (w?.bed ?? taishoHeight(q.x, q.z, L)) - 0.4, top = L + q.h, H = top - y0;
  const dx = Math.cos(q.yaw) * q.lean, dz = Math.sin(q.yaw) * q.lean;
  const at = (f: number): V3 => {
    const w = (hash2(q.seed, Math.round(f * 8), 5) - 0.5) * 0.12 * f;
    return [q.x + dx * H * f + w, y0 + H * f, q.z + dz * H * f - w];
  };
  const F = near ? [0, 0.3, 0.55, 0.78, 0.93, 1] : [0, 0.6, 1];
  b.tube(F.map(at), F.map((f) => q.r * (1 - 0.72 * f)), near ? 7 : 4, GREY);
  if (!near) return;
  // 折れた枝の跡
  const n = 2 + Math.floor(hash2(q.seed, 1, 6) * 5);
  for (let i = 0; i < n; i++) {
    const f = 0.5 + 0.46 * hash2(q.seed, i, 7), p = at(f);
    if (p[1] < L + 0.4) continue;
    const a = hash2(q.seed, i, 8) * Math.PI * 2, l = 0.15 + 0.75 * hash2(q.seed, i, 9) ** 2;
    b.bar(p, [p[0] + Math.cos(a) * l, p[1] + l * (0.15 + 0.4 * hash2(q.seed, i, 10)), p[2] + Math.sin(a) * l], 0.012 + q.r * 0.1, GREY, 0.92);
  }
}
