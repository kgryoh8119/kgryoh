// 岩とザレの急斜面に架けた、鉄の階段（八ヶ岳の地蔵尾根・文三郎尾根・南沢）と、階段のまん中で上りと下りを分ける杭と鎖。
// 確か：3 つの作り（銀の丸い手すり・赤茶の桁・黄色い段の端／金網の段と管の手すり／赤い鉄の枠と板の段）は、写真つきの記録から。
// 推定：段の高さ（21 cm、はしごに近い所は 27 cm）、手すりの高さ（95 cm）と柱の間（1.6 m）、桁と板の太さ。
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import { eachTread, meanWalk, P, type GeoBuf, type RunArrays } from './structs.ts';

type V3 = [number, number, number];
const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const SILVER = C(190, 195, 198), BEAM = C(120, 66, 48), PLATE = C(128, 118, 110), NOSE = C(214, 176, 44), MESH = C(160, 166, 168), RED = C(162, 54, 42), BOARD = C(150, 124, 92), POST = C(112, 100, 90), CHAIN = C(150, 154, 156);

export function buildIronStairs(g: GeoBuf, R: RunArrays, a: number, b: number, hw: number, look: 'steel' | 'mesh' | 'red', steep: boolean, surf: (x: number, z: number) => number) {
  /** 登りの向き（点の並ぶ向きに登るなら 1） */
  const up = R.walk[b] >= R.walk[a] ? 1 : -1, beam = look === 'steel' ? BEAM : look === 'mesh' ? MESH : RED;
  // 両わきの桁：段をならした高さに沿わせる。途中に、地面へ下りる短い脚
  for (let k = a; k < b; k += 6) {
    const k1 = Math.min(b, k + 6), y0 = meanWalk(R, a, b, k) - 0.05, y1 = meanWalk(R, a, b, k1) - 0.05;
    for (const sd of [-hw, hw]) {
      g.bar(P(R, k, y0, sd), P(R, k1, y1, sd), 0.022, beam, [0, 1, 0], 4);
      const p = P(R, k, y0 - 0.06, sd), gy = surf(p[0], p[2]);
      if ((k - a) % 12 === 0 && p[1] - gy > 0.08) g.bar(p, [p[0], gy - 0.12, p[2]], 0.028, beam);
    }
  }
  eachTread(R, a, b, (k0, k1, y, i) => {
    const p = P(R, k0, y - 0.02), q = P(R, k1, y - 0.02), d: V3 = [q[0] - p[0], 0, q[2] - p[2]], L = Math.hypot(d[0], d[2]);
    if (L < 0.05) return;
    const m = Math.min(b, k0 + 1), across: V3 = [-R.DZ[m], 0, R.DX[m]], at = (f: number, h = 0): V3 => [p[0] + d[0] * f, p[1] + h, p[2] + d[2] * f], n = hash2(Math.round(p[0] * 9), Math.round(p[2] * 9), i);
    // 踏み面は 30 cm まで。それより長い段は、登りの手前へ寄せる（奥は空いている）
    const T = Math.min(L, look === 'red' ? 0.36 : 0.3) / L, f0 = up > 0 ? 0 : 1 - T, front = up > 0 ? f0 : f0 + T;
    if (look === 'mesh') {
      for (let j = 0; j < 5; j++) g.box(at(f0 + (T * (j + 0.5)) / 5), across, [0, 1, 0], hw, 0.012, 0.008, MESH, 0.86 + 0.14 * n);
      for (const s of [-0.66, -0.33, 0, 0.33, 0.66]) { const u = at(f0), v = at(f0 + T); for (const w of [u, v]) { w[0] += across[0] * hw * s; w[2] += across[2] * hw * s; } g.bar(u, v, 0.008, MESH); }
      g.box(at(front), across, [0, 1, 0], hw, 0.024, 0.014, MESH);
    } else if (look === 'steel') {
      g.box(at(f0 + T / 2), across, [0, 1, 0], hw, 0.016, (L * T) / 2, PLATE, 0.86 + 0.2 * n);
      g.box(at(front, 0.006), across, [0, 1, 0], hw, 0.024, 0.026, NOSE, 0.84 + 0.2 * n);
    } else {
      for (const f of [0.26, 0.74]) g.box(at(f0 + T * f), across, [0, 1, 0], hw - 0.03, 0.022, (L * T) * 0.225, BOARD, 0.78 + 0.34 * hash2(Math.round(p[0] * 9), Math.round(p[2] * 9), i * 2 + (f > 0.5 ? 1 : 0)));
      g.box(at(front, -0.012), across, [0, 1, 0], hw, 0.03, 0.012, RED);
    }
  });
  if (look === 'red') return;
  // 丸い管の手すり：上と中の 2 本。はしごに近い所は、登りの右だけ
  const top = 0.95, step = 8, ks: number[] = [];
  for (let k = a; k < b - 3; k += step) ks.push(k);
  ks.push(b);
  for (const sd of steep ? [up * (hw + 0.03)] : [-(hw + 0.03), hw + 0.03]) ks.forEach((k, i) => {
    const y = meanWalk(R, a, b, k) - 0.05, foot = P(R, k, y, sd), head = P(R, k, y + top, sd);
    g.log(foot, head, 0.019, SILVER, SILVER, 6);
    if (i) { const j = ks[i - 1], z = meanWalk(R, a, b, j) - 0.05; for (const h of [top, 0.5]) g.log(P(R, j, z + h, sd), P(R, k, y + h, sd), 0.019, SILVER, SILVER, 6); }
  });
}

/** 階段のまん中の、低い杭と鎖（上りと下りを分ける） */
export function buildMidChain(g: GeoBuf, R: RunArrays, a: number, b: number, surf: (x: number, z: number) => number) {
  let last: V3 | null = null;
  for (let k = a; ; k += 11) {
    const q = Math.min(b, k), p = P(R, q, 0), y = Math.max(surf(p[0], p[2]), R.walk[q] - 0.05), head: V3 = [p[0], y + 0.85, p[2]];
    g.log([p[0], y - 0.2, p[2]], [p[0], y + 0.9, p[2]], 0.03, POST, POST, 6);
    if (last) for (let i = 0; i < 8; i++) {
      const at = (f: number): V3 => [last![0] + (head[0] - last![0]) * f, last![1] + (head[1] - last![1]) * f - 0.6 * f * (1 - f), last![2] + (head[2] - last![2]) * f];
      g.bar(at(i / 8), at((i + 1) / 8), 0.011, CHAIN);
    }
    last = head;
    if (q === b) break;
  }
}
