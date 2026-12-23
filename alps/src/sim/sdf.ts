// 岸の線（閉じた多角形）からの距離の格子。大正池（taisho.ts）と明神池（okumiya.ts）で使う
import { clamp } from './noise.ts';

export interface ShoreField {
  /** 岸からの距離（m。水の中は負、上限 far） */
  at(x: number, z: number): number;
}

/** rings は [x, z, x, z, …]。重なりは引き算（池の中の島は、池の輪の中の輪）。cut なら、範囲の端で切った辺を岸と見ない */
export function shoreField(rings: readonly (readonly number[])[], x0: number, z0: number, x1: number, z1: number, step: number, far: number, cut: boolean): ShoreField {
  const NX = (x1 - x0) / step + 1, NZ = (z1 - z0) / step + 1;
  const g = new Float32Array(NX * NZ).fill(far), inside = new Uint8Array(NX * NZ);
  for (const R of rings) {
    const n = R.length / 2;
    const cuts: number[][] = Array.from({ length: NZ }, () => []);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = (R[i * 2] - x0) / step, az = (R[i * 2 + 1] - z0) / step, bx = (R[j * 2] - x0) / step, bz = (R[j * 2 + 1] - z0) / step;
      for (let iz = Math.max(0, Math.ceil(Math.min(az, bz))); iz <= Math.min(NZ - 1, Math.floor(Math.max(az, bz))); iz++) if (az > iz !== bz > iz) cuts[iz].push(ax + ((bx - ax) * (iz - az)) / (bz - az));
      // 範囲の端で切った辺は、岸ではない
      const edge = (a: number, b: number, hi: number) => (a <= 0.2 && b <= 0.2) || (a >= hi - 0.2 && b >= hi - 0.2);
      if (cut && (edge(ax, bx, NX - 1) || edge(az, bz, NZ - 1))) continue;
      const m = far / step, ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1e-9;
      for (let iz = Math.max(0, Math.floor(Math.min(az, bz) - m)); iz <= Math.min(NZ - 1, Math.ceil(Math.max(az, bz) + m)); iz++) {
        for (let ix = Math.max(0, Math.floor(Math.min(ax, bx) - m)); ix <= Math.min(NX - 1, Math.ceil(Math.max(ax, bx) + m)); ix++) {
          const f = clamp(((ix - ax) * ex + (iz - az) * ez) / L2, 0, 1), d = Math.hypot(ax + ex * f - ix, az + ez * f - iz) * step, k = iz * NX + ix;
          if (d < g[k]) g[k] = d;
        }
      }
    }
    cuts.forEach((c, iz) => {
      c.sort((a, b) => a - b);
      for (let i = 0; i + 1 < c.length; i += 2) for (let ix = Math.max(0, Math.ceil(c[i])); ix <= Math.min(NX - 1, Math.floor(c[i + 1])); ix++) inside[iz * NX + ix] ^= 1;
    });
  }
  for (let k = 0; k < g.length; k++) if (inside[k]) g[k] = -g[k];
  return {
    at(x, z) {
      const fx = clamp((x - x0) / step, 0, NX - 1.001), fz = clamp((z - z0) / step, 0, NZ - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, k = iz * NX + ix;
      return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + NX] * (1 - u) + g[k + NX + 1] * u) * v;
    },
  };
}
