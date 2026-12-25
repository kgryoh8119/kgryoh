// 地図（陰影つきの地表の色分け）を RGBA の画素として作る。ブラウザの地図画面と、Node での確認用画像で共用
import { F, S, type SurfaceId, type Terrain } from './terrain.ts';

export const SURF_RGB: Record<SurfaceId, [number, number, number]> = {
  [S.FOREST]: [62, 102, 60],
  [S.MEADOW]: [150, 165, 105],
  [S.HAIMATSU]: [88, 118, 66],
  [S.SCREE]: [176, 168, 152],
  [S.ROCK]: [132, 126, 122],
  [S.SNOW]: [240, 243, 248],
  [S.TRAIL]: [214, 186, 132],
  [S.CHAIN]: [230, 120, 60],
  [S.ROAD]: [200, 200, 200],
  [S.WATER]: [80, 140, 205],
};

export interface Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** 陰影図。step 格子ごとに 1 画素 */
export function reliefImage(t: Terrain, step = 2): Img {
  const w = Math.floor((t.nx - 1) / step), hgt = Math.floor((t.nz - 1) / step);
  const data = new Uint8ClampedArray(w * hgt * 4);
  const L = [-0.55, 0.62, -0.55];
  const Ln = Math.hypot(L[0], L[1], L[2]);
  const { nx, h, cell } = t;
  for (let j = 0; j < hgt; j++) for (let i = 0; i < w; i++) {
    const ix = i * step, iz = j * step, k = iz * nx + ix;
    const gx = (h[k + 1] - h[k]) / cell, gz = (h[k + nx] - h[k]) / cell;
    const n = Math.hypot(gx, 1, gz);
    const shade = Math.max(0, (-gx * L[0] + L[1] - gz * L[2]) / (n * Ln));
    const g = t.snow[k] > 0.12 ? S.SNOW : t.flags[k] & F.WATER ? S.WATER : (t.ground[k] as SurfaceId);
    const c = SURF_RGB[g];
    const f = 0.35 + 0.85 * shade;
    const o = (j * w + i) * 4;
    data[o] = c[0] * f; data[o + 1] = c[1] * f; data[o + 2] = c[2] * f; data[o + 3] = 255;
  }
  return { w, h: hgt, data };
}
