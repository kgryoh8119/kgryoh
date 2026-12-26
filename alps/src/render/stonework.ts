// 自然石を積んだ低い石垣：段の高さも石の幅もそろえず、すき間の奥は暗い。八丁坂の石積みと、木曽駒ヶ岳の山頂の社の石垣で使う
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';

type V3 = [number, number, number];
interface Buf { pos: number[]; idx: number[]; v(p: V3, c: THREE.Color): unknown }

/** 角を落とした、いびつな石 1 つ（round が大きいほど丸みのある自然石） */
export function lump(b: Buf, c: V3, hx: number, hy: number, hz: number, yaw: number, col: THREE.Color, seed: number, round = 0.5) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), i = b.pos.length / 3, N = 6, r = (k: number) => hash2(seed, k, 731);
  // 横に寝た六角の筒を 3 つの輪でふくらませる：上下の輪は小さい
  const rings: [number, number][] = [[-1, 1 - 0.55 * round], [-0.15 + 0.3 * (r(1) - 0.5), 1.06], [1, 1 - 0.6 * round]];
  rings.forEach(([v, k], j) => { for (let n = 0; n < N; n++) { const a = ((n + 0.5 * (r(9 + n) - 0.5)) / N) * 6.2832 + r(2) * 2, q = k * (0.9 + 0.22 * r(20 + j * N + n)), m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** (0.8 * (1 - round)), x = (Math.cos(a) / m) * hx * q, z = (Math.sin(a) / m) * hz * q, y = (v + 0.22 * (r(40 + j * N + n) - 0.5)) * hy; b.v([c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs], col); } });
  for (let j = 0; j < 2; j++) for (let n = 0; n < N; n++) { const m = (n + 1) % N, a = i + j * N + n, d = i + j * N + m; b.idx.push(a, a + N, d, d, a + N, d + N); }
  for (let n = 1; n < N - 1; n++) b.idx.push(i + 2 * N, i + 2 * N + n + 1, i + 2 * N + n, i, i + n, i + n + 1);
}

/** 石垣の 1 面：P は [横, 高さ, 手前] から場所、lo・top は横の位置ごとの下と上の高さ。size は石の大きさの目安（m） */
export function rubbleFace(b: Buf, P: (o: number, y: number, d: number) => V3, L: number, lo: (o: number) => number, top: (o: number) => number, o: { yaw: number; seed: number; size: number; depth?: number; tones: readonly THREE.Color[]; round?: number; near: boolean; lean?: number }) {
  const col = new THREE.Color(), size = o.size * (o.near ? 1 : 1.45), D = o.depth ?? 0.2, H = Math.max(top(-L) - lo(-L), top(0) - lo(0), top(L) - lo(L));
  for (let y = 0, r = 0; y < H - 0.03; r++) {
    const rh = Math.min(H - y, size * (0.5 + 0.45 * hash2(o.seed, r, 741)));
    for (let x = -L - size * 0.4 * hash2(o.seed, r, 742), i = 0; x < L; i++) {
      const h = (k: number) => hash2(o.seed + r * 31, i, 743 + k), w = size * (0.6 + 1.0 * h(0)), c = Math.min(L - w * 0.3, x + w / 2), a = lo(c), t = top(c);
      x += w * 0.96;
      if (a + y > t - 0.04) continue;
      const hh = Math.min(rh * (0.84 + 0.4 * h(1)), t - a - y + 0.05);
      col.copy(o.tones[Math.floor(h(2) * o.tones.length)]).multiplyScalar(0.7 + 0.42 * h(3));
      lump(b, P(c, a + y + hh / 2 + (h(4) - 0.5) * 0.04, -(o.lean ?? 0.12) * y + (h(5) - 0.5) * 0.07), (w / 2) * 1.02, (hh / 2) * 1.06, D * (0.8 + 0.4 * h(6)), o.yaw + (h(7) - 0.5) * 0.24, col, o.seed + r * 97 + i * 7, o.round ?? 0.45);
    }
    y += rh;
  }
}
