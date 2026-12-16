// 2 次元の勾配ノイズ（Perlin 型）。地形の起伏・ガレの凹凸・突風などに使う
import { mulberry32 } from './rng.ts';

export interface Noise2 {
  /** およそ -1〜1 */
  (x: number, y: number): number;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function makeNoise2(seed: number): Noise2 {
  const rng = mulberry32(seed);
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rng() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const dot = (h: number, x: number, y: number) => gx[h] * x + gy[h] * y;
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const aa = p[p[X] + Y], ab = p[p[X] + Y + 1], ba = p[p[X + 1] + Y], bb = p[p[X + 1] + Y + 1];
    const u = fade(xf), v = fade(yf);
    const x1 = dot(aa, xf, yf) + u * (dot(ba, xf - 1, yf) - dot(aa, xf, yf));
    const x2 = dot(ab, xf, yf - 1) + u * (dot(bb, xf - 1, yf - 1) - dot(ab, xf, yf - 1));
    return (x1 + v * (x2 - x1)) * 1.42;
  };
}

/** 重ね合わせ（fBm）。およそ -1〜1 */
export function fbm(n: Noise2, x: number, y: number, octaves = 4, lac = 2, gain = 0.5): number {
  let s = 0, a = 1, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * n(x * f + i * 17.3, y * f - i * 9.1);
    norm += a;
    a *= gain;
    f *= lac;
  }
  return s / norm;
}

/** 尖った尾根形のノイズ。0〜1（1 が尖り） */
export function ridged(n: Noise2, x: number, y: number, octaves = 3): number {
  let s = 0, a = 1, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const v = 1 - Math.abs(n(x * f + i * 31.7, y * f + i * 7.3));
    s += a * v * v;
    norm += a;
    a *= 0.5;
    f *= 2.1;
  }
  return s / norm;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** なめらかな max（k は丸める幅） */
export const smax = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  return lerp(b, a, h) + k * h * (1 - h);
};
/** なめらかな min */
export const smin = (a: number, b: number, k: number) => -smax(-a, -b, k);
