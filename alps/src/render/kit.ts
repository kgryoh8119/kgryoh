// 建物の部品：向きのある箱・梁・板壁・切妻の屋根・反りのある屋根・丸石積み・窓・×の手すり。
// 奥宮（okumiya.ts）と、上高地のバスターミナル・ビジターセンター（kamiterm.ts）で使う
import * as THREE from 'three';
import { hash2 } from '../sim/trees.ts';
import type { Buf, V3 } from './landmarks.ts';

export const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
export const SNOW = C(232, 236, 244), GLASS = C(52, 62, 72);
/** 建物の中の点：[u 右, y 高さ, v 前（向きの方位）] */
export type Q = [number, number, number];

export interface RoofOpt {
  /** 棟の u と高さ、左右の軒の u と高さ、v の範囲 */
  ru: number; ry: number; ul: number; yl: number; ur: number; yr: number; v0: number; v1: number;
  col: THREE.Color; /** 軒裏・破風の色 */ under: THREE.Color; th?: number;
  /** たてはぜ葺きの筋の間隔（m）。なければ筋なし */
  seam?: number; snow?: boolean;
}

export function kit(b: Buf, x: number, z: number, az: number, hi: boolean) {
  const a = (az * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a), rx = Math.cos(a), rz = Math.sin(a);
  const P = (u: number, y: number, v: number): V3 => [x + rx * u + fx * v, y, z + rz * u + fz * v];
  const p = (q: Q) => P(q[0], q[1], q[2]);
  const U = (k: number): V3 => [rx * k, 0, rz * k], V = (k: number): V3 => [fx * k, 0, fz * k], Y = (k: number): V3 => [0, k, 0];
  const box = (u: number, y: number, v: number, hu: number, hy: number, hv: number, col: THREE.Color, k = 1, bottom = false) => b.box(P(u, y, v), U(hu), Y(hy), V(hv), col, k, bottom);
  const quad = (q0: Q, q1: Q, q2: Q, q3: Q, col: THREE.Color, k = 1, g = 0) => b.quad(p(q0), p(q1), p(q2), p(q3), col, k, g);
  const tri = (q0: Q, q1: Q, q2: Q, col: THREE.Color, k = 1) => b.tri(p(q0), p(q1), p(q2), col, k);
  /** 角材：高さ hh・幅 hw は半分の値 */
  const beam = (q0: Q, q1: Q, hh: number, hw: number, col: THREE.Color, k = 1) => {
    const s = p(q0), e = p(q1), d = new THREE.Vector3(e[0] - s[0], e[1] - s[1], e[2] - s[2]), l = d.length();
    if (l < 1e-4) return;
    d.divideScalar(l);
    const side = Math.abs(d.y) > 0.98 ? new THREE.Vector3(rx, 0, rz) : new THREE.Vector3(-d.z, 0, d.x).normalize(), up = new THREE.Vector3().crossVectors(side, d);
    if (up.y < 0) up.negate();
    b.box([(s[0] + e[0]) / 2, (s[1] + e[1]) / 2, (s[2] + e[2]) / 2], [(e[0] - s[0]) / 2, (e[1] - s[1]) / 2, (e[2] - s[2]) / 2], [up.x * hh, up.y * hh, up.z * hh], [side.x * hw, side.y * hw, side.z * hw], col, k, true);
  };
  const log = (q0: Q, q1: Q, r0: number, r1: number, col: THREE.Color, n = hi ? 9 : 5) => b.tube([p(q0), p(q1)], [r0, r1], n, col);
  /** 2 点の間の、下 y0〜上 y1 の壁 */
  const wall = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, col: THREE.Color, k = 1) => quad([u0, y0, v0], [u0, y1, v0], [u1, y1, v1], [u1, y0, v1], col, k);
  /** 壁の外側（o m）に張る板や窓：f0〜f1 は壁の上の割合でなく m */
  const on = (u0: number, v0: number, u1: number, v1: number, o: number) => {
    const l = Math.hypot(u1 - u0, v1 - v0), du = (u1 - u0) / l, dv = (v1 - v0) / l, nu = dv * o, nv = -du * o;
    return { l, at: (s: number, y: number, e = 0): Q => [u0 + du * s + nu + dv * e, y, v0 + dv * s + nv - du * e] };
  };
  /** 窓：桟を n 本。灯りは夜につく */
  const glass = (w: ReturnType<typeof on>, s0: number, s1: number, y0: number, y1: number, n: number, frame: THREE.Color | null, glow = 0.7) => {
    quad(w.at(s0, y0), w.at(s0, y1), w.at(s1, y1), w.at(s1, y0), GLASS, 1, glow);
    if (!hi || !frame) return;
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; beam(w.at(s, y0, 0.02), w.at(s, y1, 0.02), 0.04, 0.04, frame); }
    for (const y of [y0, y1]) beam(w.at(s0, y, 0.02), w.at(s1, y, 0.02), 0.045, 0.045, frame);
  };
  /** 切妻の屋根：棟は v の向き。左右で軒の高さが違ってもよい */
  const roof = (o: RoofOpt) => {
    const th = o.th ?? 0.18, top = o.snow ? SNOW : o.col;
    for (const s of [-1, 1] as const) {
      const eu = s < 0 ? o.ul : o.ur, ey = s < 0 ? o.yl : o.yr, k = s < 0 ? 1 : 0.94;
      quad([eu, ey, o.v0], [o.ru, o.ry, o.v0], [o.ru, o.ry, o.v1], [eu, ey, o.v1], top, k);
      if (!hi) continue;
      quad([eu, ey - th, o.v0], [o.ru, o.ry - th, o.v0], [o.ru, o.ry - th, o.v1], [eu, ey - th, o.v1], o.under, 0.8);
      quad([eu, ey - th, o.v0], [eu, ey, o.v0], [eu, ey, o.v1], [eu, ey - th, o.v1], o.under);
      for (const v of [o.v0, o.v1]) quad([eu, ey - th * 1.5, v], [eu, ey + 0.02, v], [o.ru, o.ry + 0.02, v], [o.ru, o.ry - th * 1.5, v], o.under, 0.9);
      if (o.seam && !o.snow) {
        // 筋は、新しい雪が積もると雪に隠れる（aGlow が負の面は、向きによらず白くなる）
        const n = Math.round((o.v1 - o.v0) / o.seam), g0 = b.glow.length;
        for (let i = 1; i < n; i++) { const v = o.v0 + ((o.v1 - o.v0) * i) / n; beam([eu, ey + 0.015, v], [o.ru, o.ry + 0.015, v], 0.022, 0.014, top, 0.86); }
        b.glow.fill(-1, g0);
      }
    }
    if (hi) beam([o.ru, o.ry + 0.03, o.v0], [o.ru, o.ry + 0.03, o.v1], 0.06, 0.16, top, 0.82);
  };
  /**
   * 反りのある屋根：棟は u の向き。prof は [v, 高さ] を前の軒から後ろの軒まで。half は半分の間口、lift は両端の反り（m）
   */
  const curved = (prof: [number, number][], half: number, lift: number, th: number, col: THREE.Color, under: THREE.Color, snow: boolean) => {
    const n = hi ? 8 : 2, top = snow ? SNOW : col, up = (f: number) => lift * Math.abs(f) ** 3, at = (i: number, f: number, dy = 0): Q => [half * f, prof[i][1] + up(f) + dy, prof[i][0]];
    for (let i = 1; i < prof.length; i++) for (let j = 0; j < n; j++) {
      const f0 = -1 + (2 * j) / n, f1 = -1 + (2 * (j + 1)) / n, k = 0.94 + 0.1 * hash2(i, j, 7);
      quad(at(i - 1, f0), at(i, f0), at(i, f1), at(i - 1, f1), top, k);
      if (hi) quad(at(i - 1, f0, -th), at(i, f0, -th), at(i, f1, -th), at(i - 1, f1, -th), under, 0.85);
    }
    if (!hi) return;
    for (const i of [0, prof.length - 1]) for (let j = 0; j < n; j++) { const f0 = -1 + (2 * j) / n, f1 = -1 + (2 * (j + 1)) / n; quad(at(i, f0, -th), at(i, f0), at(i, f1), at(i, f1, -th), under); }
    for (const f of [-1, 1]) for (let i = 1; i < prof.length; i++) quad(at(i - 1, f, -th * 1.4), at(i - 1, f, 0.01), at(i, f, 0.01), at(i, f, -th * 1.4), under, 0.92);
  };
  /** 丸石積みの面：1 個ずつ明るさを変え、まん中をふくらませる。外は (u0,v0)→(u1,v1) の右側 */
  const cobble = (u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, col: THREE.Color, s = 0.42, seed = 1) => {
    const w = on(u0, v0, u1, v1, 0.015);
    quad(w.at(0, y0), w.at(0, y1), w.at(w.l, y1), w.at(w.l, y0), col, hi ? 0.72 : 0.95);
    if (!hi) return;
    const nr = Math.max(1, Math.round((y1 - y0) / (s * 0.82))), hy = (y1 - y0) / nr, nc = Math.max(1, Math.round(w.l / s)), hs = w.l / nc;
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      const o = (r & 1 ? 0.25 : -0.25) * hs, j = (k: number) => hash2(c * 7 + r * 131, seed + k, 57), g = 0.03;
      const a0 = Math.max(0, c * hs + o + g), a1 = Math.min(w.l, (c + 1) * hs + o - g), b0 = y0 + r * hy + g, b1 = b0 + hy - 2 * g, m0 = (a0 + a1) / 2 + (j(1) - 0.5) * hs * 0.3, m1 = (b0 + b1) / 2 + (j(2) - 0.4) * hy * 0.3;
      if (a1 - a0 < 0.08) continue;
      const i0 = b.pos.length / 3, k = 0.8 + 0.42 * j(3), e = 0.035 + 0.025 * j(4), cx = (a1 - a0) * 0.2, cy = (b1 - b0) * 0.24;
      // 角を落とした 8 角形
      for (const [q, y] of [[a0 + cx, b0], [a1 - cx, b0], [a1, b0 + cy], [a1, b1 - cy], [a1 - cx, b1], [a0 + cx, b1], [a0, b1 - cy], [a0, b0 + cy]] as const) b.v(p(w.at(q, y, 0.012)), col, k * 0.93);
      const m = b.v(p(w.at(m0, m1, e)), col, k * 1.06);
      for (let i = 0; i < 8; i++) b.idx.push(i0 + i, i0 + ((i + 1) % 8), m);
    }
  };
  /** 丸石の柱（四角。su・sv は半分の幅） */
  const stonePost = (u: number, v: number, su: number, sv: number, y0: number, y1: number, col: THREE.Color, seed: number) => {
    const c: [number, number][] = [[u - su, v - sv], [u - su, v + sv], [u + su, v + sv], [u + su, v - sv]];
    for (let i = 0; i < 4; i++) { const s = c[i], e = c[(i + 1) % 4]; cobble(e[0], e[1], s[0], s[1], y0, y1, col, 0.36, seed + i * 5); }
    quad([u - su, y1, v - sv], [u - su, y1, v + sv], [u + su, y1, v + sv], [u + su, y1, v - sv], col, 0.95);
  };
  /** ×の手すり：間ごとに柱と ×。下端 y */
  const xrail = (u0: number, v0: number, u1: number, v1: number, y: number, h: number, step: number, col: THREE.Color, r = 0.05) => {
    const l = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(l / step)), q = (i: number, dy: number): Q => [u0 + ((u1 - u0) * i) / n, y + dy, v0 + ((v1 - v0) * i) / n];
    beam(q(0, h), q(n, h), r, r * 1.2, col);
    beam(q(0, 0.14), q(n, 0.14), r * 0.8, r * 0.8, col, 0.92);
    for (let i = 0; i <= n; i++) {
      beam(q(i, 0), q(i, h), r * 1.1, r * 1.1, col, 0.96);
      if (i && hi) { beam(q(i - 1, 0.16), q(i, h - 0.04), r * 0.6, r * 0.6, col, 0.9); beam(q(i - 1, h - 0.04), q(i, 0.16), r * 0.6, r * 0.6, col, 1.04); }
    }
  };
  return { b, P, U, V, Y, box, quad, tri, beam, log, wall, on, glass, roof, curved, cobble, stonePost, xrail };
}
export type Kit = ReturnType<typeof kit>;
