// 山の陰：粗い高さの格子を太陽の側から 1 列ずつ見て、「この高さより下は陰」の高さを出す。
// 描画（render/shade.ts）は格子の全部を、遊びの側は 1 点だけ（sunlitAt）を使う
import { clamp, smoothstep } from './noise.ts';
import type { RingData } from './data.ts';
import type { RegionId } from './regions.ts';
import type { Terrain } from './terrain.ts';

/** lift・soft：ゆるす高さと、ふちのぼかし（m） */
export interface ShadeGrid { lift: number; soft: number; x0: number; z0: number; cell: number; w: number; h: number; y: Float32Array }
export interface Rings3 { near: RingData; mid: RingData; far: RingData }

/** 格子の細かさと、地図の外へ足す幅（m）。狭い谷の高尾は細かく（粗いと琵琶滝の谷の時刻が合わない） */
const GRID: Record<RegionId, { cell: number; pad: number; lift?: number; soft?: number }> = {
  alps: { cell: 100, pad: 8000 }, tanzawa: { cell: 50, pad: 8000 }, tanigawa: { cell: 50, pad: 8000 }, fuji: { cell: 50, pad: 8000 }, // 中央アルプス：山のすぐ下の陰る時刻を表に合わせるため、細かくして、ゆるす高さを小さく
  akadake: { cell: 50, pad: 8000 }, kisokoma: { cell: 25, pad: 4000, lift: 4, soft: 4 }, takao: { cell: 25, pad: 1500 },
};

const ringY = (r: RingData, x: number, z: number): number | null => {
  const fx = (x - r.x0) / r.cell, fz = (z - r.z0) / r.cell;
  if (fx < 0 || fz < 0 || fx > r.n - 1 || fz > r.n - 1) return null;
  const i = Math.min(r.n - 2, Math.floor(fx)), k = Math.min(r.n - 2, Math.floor(fz)), u = fx - i, v = fz - k, q = k * r.n + i;
  return (r.h[q] * (1 - u) + r.h[q + 1] * u) * (1 - v) + (r.h[q + r.n] * (1 - u) + r.h[q + r.n + 1] * u) * v;
};

/** 高さの格子を作る。coarse は画質「低」（2 倍の粗さ）。地図の外は、広い標高（なければ、ふちの高さ） */
export function buildShadeGrid(t: Terrain, rings: Rings3 | null, coarse = false): ShadeGrid {
  const g = GRID[t.region.id], cell = g.cell * (coarse ? 2 : 1), W = (t.nx - 1) * t.cell, D = (t.nz - 1) * t.cell;
  const x0 = -g.pad, z0 = -g.pad, w = Math.ceil((W + 2 * g.pad) / cell) + 1, h = Math.ceil((D + 2 * g.pad) / cell) + 1, y = new Float32Array(w * h);
  for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
    const x = x0 + i * cell, z = z0 + k * cell, inside = x >= 0 && z >= 0 && x <= W && z <= D;
    let v: number | null = null;
    if (!inside && rings) v = ringY(rings.near, x, z) ?? ringY(rings.mid, x, z) ?? ringY(rings.far, x, z);
    if (v === null) {
      const fx = clamp(x / t.cell, 0, t.nx - 1.0001), fz = clamp(z / t.cell, 0, t.nz - 1.0001), a = Math.floor(fx), b = Math.floor(fz), u = fx - a, q = fz - b, n = b * t.nx + a;
      v = (t.h[n] * (1 - u) + t.h[n + 1] * u) * (1 - q) + (t.h[n + t.nx] * (1 - u) + t.h[n + t.nx + 1] * u) * q;
    }
    y[k * w + i] = v;
  }
  return { lift: g.lift ?? SHADE_LIFT, soft: g.soft ?? SHADE_SOFT, x0, z0, cell, w, h, y };
}

/** 見かけの太陽の高さ：空気の曲がり（地平線で約 0.57°）と、太陽の半分の大きさを足す */
export const sunSeen = (elev: number) => elev + 0.26 + 0.57 * Math.exp(-Math.max(0, elev) / 4);
/** 地平線より下の太陽が見え始める高さ（m）。高い所ほど早い：沈みの角度は 0.0293°×√標高 */
export const horizonY = (seen: number) => (seen >= 0 ? -1e4 : (seen / 0.0293) ** 2);

/** 太陽がこれより低いと、どこにも日が当たらない（度。富士山頂の沈みの角度まで） */
export const SUN_OFF = -2.7;

/**
 * 陰の高さを全部の格子で出す。自分の地面は入れない（粗い格子と細かい地面のずれで、日なたの斜面が陰にならないように）。
 * elev・azim は度（方位は北から時計回り）
 */
export function sweepShade(g: ShadeGrid, elev: number, azim: number, out: Float32Array): Float32Array {
  const a = azim * Math.PI / 180, sx = Math.sin(a), sz = -Math.cos(a), seen = sunSeen(elev), tan = Math.tan(seen * Math.PI / 180), low = horizonY(seen);
  const alongX = Math.abs(sx) >= Math.abs(sz), { w, h, y } = g;
  // 列（太陽の側から順に見る向き）と行
  const N = alongX ? w : h, M = alongX ? h : w, dir = (alongX ? sx : sz) > 0 ? -1 : 1, shift = alongX ? sz / Math.abs(sx) : sx / Math.abs(sz);
  const drop = g.cell * Math.hypot(1, shift) * tan, stepN = alongX ? 1 : w, stepM = alongX ? w : 1;
  const cur = new Float32Array(M), prev = new Float32Array(M);
  const s0 = Math.floor(shift), f = shift - s0;
  for (let n = 0; n < N; n++) {
    const col = dir > 0 ? n : N - 1 - n, base = col * stepN;
    for (let m = 0; m < M; m++) {
      let sh = low;
      if (n) {
        const p = m + s0, p0 = p < 0 ? 0 : p > M - 1 ? M - 1 : p, p1 = p + 1 < 0 ? 0 : p + 1 > M - 1 ? M - 1 : p + 1;
        const v = prev[p0] * (1 - f) + prev[p1] * f - drop;
        if (v > sh) sh = v;
      }
      const q = base + m * stepM;
      out[q] = sh;
      cur[m] = y[q] > sh ? y[q] : sh;
    }
    prev.set(cur);
  }
  return out;
}

/** 粗い格子と細かい地面のずれをゆるす高さと、陰のふちのぼかし（m） */
export const SHADE_LIFT = 12, SHADE_SOFT = 8;

/** その点に日が当たるか 0〜1（雲は見ない）。太陽の側へ、山にさえぎられるまで見ていく */
export function sunlitAt(g: ShadeGrid, x: number, z: number, y: number, elev: number, azim: number): number {
  if (elev < SUN_OFF) return 0;
  const a = azim * Math.PI / 180, sx = Math.sin(a), sz = -Math.cos(a), seen = sunSeen(elev), tan = Math.tan(seen * Math.PI / 180);
  let sh = horizonY(seen);
  const far = Math.min(24000, tan > 0.001 ? (4000 - y) / tan : 24000);
  for (let d = g.cell; d < far; d += g.cell) {
    const fx = (x + sx * d - g.x0) / g.cell, fz = (z + sz * d - g.z0) / g.cell;
    if (fx < 0 || fz < 0 || fx >= g.w - 1 || fz >= g.h - 1) break;
    const i = Math.floor(fx), k = Math.floor(fz), u = fx - i, v = fz - k, q = k * g.w + i;
    const e = (g.y[q] * (1 - u) + g.y[q + 1] * u) * (1 - v) + (g.y[q + g.w] * (1 - u) + g.y[q + g.w + 1] * u) * v - d * tan;
    if (e > sh) sh = e;
  }
  return smoothstep(sh - g.soft, sh + g.soft, y + g.lift);
}

// ---- 遊びの側で使う格子。描画が広い標高つきで作ったものがあれば、それを使う（なければ地図の範囲だけで作る）
const GRIDS = new WeakMap<Float32Array, ShadeGrid>();
export const keepShade = (t: Terrain, g: ShadeGrid) => { GRIDS.set(t.h, g); };
export function shadeOf(t: Terrain): ShadeGrid {
  let g = GRIDS.get(t.h);
  if (!g) GRIDS.set(t.h, (g = buildShadeGrid(t, null)));
  return g;
}
/** 目の高さに日が当たっているか 0〜1（雲は見ない） */
export const litAt = (t: Terrain, p: { x: number; y: number; z: number }, sun: { elev: number; azim: number }) => sunlitAt(shadeOf(t), p.x, p.z, p.y + 1.5, sun.elev, sun.azim);
