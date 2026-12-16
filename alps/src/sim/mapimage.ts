// 地図（陰影つきの地表の色分け）を RGBA の画素として作る。ブラウザのミニマップと、Node での確認用画像で共用
import { S, type SurfaceId, type Terrain } from './terrain.ts';

export const SURF_RGB: Record<SurfaceId, [number, number, number]> = {
  [S.FOREST]: [52, 92, 54],
  [S.MEADOW]: [150, 160, 105],
  [S.HAIMATSU]: [74, 110, 62],
  [S.SCREE]: [170, 160, 146],
  [S.ROCK]: [118, 112, 108],
  [S.SNOW]: [236, 240, 245],
  [S.TRAIL]: [214, 186, 132],
  [S.CHAIN]: [230, 120, 60],
};

export interface Img {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** 1 頂点 = 1 画素の陰影図。mode='slope' で傾斜の段彩 */
export function reliefImage(t: Terrain, mode: 'surface' | 'slope' = 'surface'): Img {
  const { nx, nz } = t;
  const data = new Uint8ClampedArray(nx * nz * 4);
  const L = [-0.55, 0.62, -0.55];
  const Ln = Math.hypot(L[0], L[1], L[2]);
  for (let i = 0; i < nx * nz; i++) {
    const gx = t.gx[i], gz = t.gz[i];
    const n = Math.hypot(gx, 1, gz);
    const shade = Math.max(0, (-gx * L[0] + L[1] - gz * L[2]) / (n * Ln));
    let rgb: [number, number, number];
    if (mode === 'slope') {
      const deg = Math.atan(t.slope[i]) * 57.3;
      rgb = deg < 20 ? [120, 200, 120] : deg < 30 ? [220, 220, 110] : deg < 38 ? [240, 160, 80] : deg < 45 ? [220, 80, 60] : [120, 40, 90];
    } else {
      rgb = SURF_RGB[t.surf[i] as SurfaceId];
    }
    const k = 0.42 + 0.78 * shade;
    data[i * 4] = rgb[0] * k;
    data[i * 4 + 1] = rgb[1] * k;
    data[i * 4 + 2] = rgb[2] * k;
    data[i * 4 + 3] = 255;
  }
  return { w: nx, h: nz, data };
}

/** 登山道と地点を画素に描き込む（確認用） */
export function drawOverlay(img: Img, t: Terrain) {
  const put = (x: number, z: number, rgb: [number, number, number], r = 0) => {
    const cx = Math.round(x / t.cell), cz = Math.round(z / t.cell);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = cx + dx, pz = cz + dz;
        if (px < 0 || pz < 0 || px >= img.w || pz >= img.h) continue;
        const o = (pz * img.w + px) * 4;
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2];
      }
    }
  };
  for (const tr of t.trails) for (const p of tr.pts) put(p.x, p.z, p.chain ? [255, 60, 30] : tr.id === 'yarisawa' ? [40, 120, 255] : [255, 230, 0]);
  for (const s of t.shelters) put(s.x, s.z, [0, 0, 0]);
  for (const p of t.places) put(p.x, p.z, p.kind === 'hut' ? [255, 0, 255] : [255, 255, 255], 2);
}
