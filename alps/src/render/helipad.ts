// ヘリポートの形（位置と作りは sim/hutsites.ts の HELIPADS）。地面はその半径でならしてある（sim/hutplace.ts）
import * as THREE from 'three';
import type { Helipad } from '../sim/features.ts';
import { hash2 } from '../sim/trees.ts';
import type { GeoBuf } from './structs.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const CONC = C(196, 190, 180), RING = C(178, 172, 162), WHITE = C(236, 234, 226), GRAVEL = C(146, 138, 126), PLANK = C(186, 178, 164), BLUE = C(120, 178, 206);

/** 描いて、床の高さを返す。y はならした地面の高さ */
export function buildHelipad(g: GeoBuf, h: Helipad, y: number, /** 雪の下で、印も小石も見えない */ buried = false): number {
  const { x, z, r } = h;
  const UP: [number, number, number] = [0, 1, 0];
  /** 平らな円の輪（内 r0・外 r1） */
  const ring = (r0: number, r1: number, top: number, th: number, c: THREE.Color, shade = (_i: number) => 1) => {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, m = (r0 + r1) / 2;
      g.box([x + Math.cos(a) * m, top - th / 2, z + Math.sin(a) * m], [-Math.sin(a), 0, Math.cos(a)], UP, r1 * Math.tan(Math.PI / n) * 1.02, th / 2, (r1 - r0) / 2, c, shade(i));
    }
  };
  /** H の印：縦の棒は (dx, dz) の向き */
  const mark = (len: number, gap: number, w: number, top: number, dx: number, dz: number, c: THREE.Color, th = 0.03) => {
    if (buried) return;
    for (const s of [-1, 1]) g.box([x + dz * s * gap, top, z - dx * s * gap], [dx, 0, dz], UP, len / 2, th, w / 2, c);
    g.box([x, top, z], [dz, 0, -dx], UP, gap, th, w / 2, c);
  };
  if (h.style === 'disc') {
    // 石を敷いた円盤：外の輪と、少し暗い内の輪、まん中に H
    ring(0, r * 0.55, y + 0.13, 0.3, RING, (i) => 0.95 + 0.08 * hash2(i, 1, 2));
    ring(r * 0.55, r, y + 0.13, 0.3, CONC, (i) => 0.95 + 0.08 * hash2(i, 3, 2));
    mark(2.6, 0.75, 0.42, y + 0.15, 1, 0.1, WHITE);
    return y + 0.13;
  }
  // 砂利をならした面（周りより明るい）。地面とほぼ同じ高さ
  if (h.style === 'gravel' || h.style === 'lines' || h.style === 'blue') {
    if (buried) return y;
    // 印のない砂利の平地：円盤にせず、小石をまばらに散らす（ふちほど少ない）。平地そのものは、ならした地面の色で見せる
    for (let i = 0; i < 90; i++) {
      const a = hash2(i, 11, 2) * 6.283, d = r * 1.15 * Math.sqrt(hash2(i, 12, 2)), q = hash2(i, 13, 2);
      if (q < (d / r) * 0.55) continue;
      const w = 0.07 + 0.16 * hash2(i, 14, 2), c = Math.cos(a * 3), s = Math.sin(a * 3);
      g.box([x + Math.cos(a) * d, y + w * 0.12, z + Math.sin(a) * d], [c, 0, s], UP, w, w * 0.3, w * (0.6 + 0.4 * q), GRAVEL, 0.72 + 0.3 * hash2(i, 15, 2));
    }
    // 白線の H：穂先の取り付き（北東）から見て正しく読める向き（向きと大きさは推定）
    if (h.style === 'blue') { ring(2.3, 2.6, y + 0.05, 0.06, BLUE); mark(2.6, 0.7, 0.34, y + 0.03, 0.94, 0.34, BLUE, 0.03); }
    if (h.style === 'lines') mark(3.2, 1.05, 0.4, y + 0.02, 0.72, -0.69, WHITE, 0.025);
    return y;
  }
  ring(0, r * 0.5, y + 0.09, 0.3, GRAVEL, (i) => 0.9 + 0.16 * hash2(i, 5, 2));
  ring(r * 0.5, r, y + 0.08, 0.3, GRAVEL, (i) => 0.86 + 0.18 * hash2(i, 7, 2));
  if (h.style === 'painted') mark(2.6, 0.8, 0.45, y + 0.1, 0.55, 0.83, WHITE);
  if (h.style === 'planks') mark(2.4, 0.85, 0.22, y + 0.13, 1, 0.15, PLANK, 0.05);
  return y + 0.09;
}
