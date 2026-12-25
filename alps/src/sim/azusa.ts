// 梓川の水面と白い川原（大正池の上〜横尾）。形は scripts/azusa-bed.mjs が国土地理院のデータから 5 m 間隔で読んだもの。
// 橋のまわり（kappabashi.ts・myojin.ts・yokoo.ts・shinmura.ts）と大正池（taisho.ts）は、それぞれの細かい線を上に重ねる
import { AZUSA, AZUSA_AL, AZUSA_RLE } from './azusa-bed.ts';
import type { Shore } from './kappabashi.ts';
import { okuNear } from './okumiya.ts';
import { REGIONS } from './regions.ts';

const { x0: X0, z0: Z0, step: ST, nx: NX, nz: NZ, r: R } = AZUSA;
const LINE = REGIONS.find((r) => r.id === 'alps')!.fineLine!.line;
let grid: Uint8Array | null = null;
function bed(): Uint8Array {
  if (grid) return grid;
  const g = new Uint8Array(NX * NZ), code = new Uint8Array(128);
  for (let i = 0; i < AZUSA_AL.length; i++) code[AZUSA_AL.charCodeAt(i)] = i;
  let k = 0;
  for (let i = 0; i < AZUSA_RLE.length; i++) {
    const v = code[AZUSA_RLE.charCodeAt(i)], c = Math.floor(v / 28);
    let n = (v % 28) + 1;
    if (n === 28) { n = code[AZUSA_RLE.charCodeAt(i + 1)] * 84 + code[AZUSA_RLE.charCodeAt(i + 2)]; i += 2; }
    if (c) g.fill(c, k, k + n);
    k += n;
  }
  return (grid = g);
}
/** いちばん近い 5 m の点の種類（0 岸・1 川原・2 水）。調べた範囲の外も 0 */
export function azusaAt(x: number, z: number): 0 | 1 | 2 {
  const i = Math.round((x - X0) / ST), j = Math.round((z - Z0) / ST);
  return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : (bed()[j * NX + i] as 0 | 1 | 2);
}
/** 川の形を調べた範囲（谷の真ん中の線から 450 m）の中か */
export function azusaIn(x: number, z: number): boolean {
  if (x < X0 || z < Z0 + 10 || x > X0 + NX * ST || z > Z0 + NZ * ST) return false;
  for (let i = 1; i < LINE.length; i++) {
    const [ax, az] = LINE[i - 1], ex = LINE[i][0] - ax, ez = LINE[i][1] - az, f = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    if (Math.hypot(ax + ex * f - x, az + ez * f - z) < R - 12) return true;
  }
  return false;
}
/** 15 m の升の種類：9 点の多い方 */
export function azusaCell(x: number, z: number): 0 | 1 | 2 {
  let w = 0, b = 0;
  for (const a of [-ST, 0, ST]) for (const c of [-ST, 0, ST]) { const v = azusaAt(x + a, z + c); if (v) b++; if (v === 2) w++; }
  return w >= 5 ? 2 : b >= 5 ? 1 : 0;
}
const ss = (a: number, b: number, v: number) => { const f = Math.max(0, Math.min(1, (v - a) / (b - a))); return f * f * (3 - 2 * f); };
/** 川岸の様子（なめらかに）。川から離れた所は null。f：濃さ。lvl：描くときだけの、水の多さ（正で川原へ広がり、負で細くなる。細い流れは変えない） */
export function azusaShore(x: number, z: number, f = 1, lvl = 0): Shore | null {
  if (okuNear(x, z)) return null; // 明神池のまわりは okumiya.ts の岸の線だけを使う（ここの点には、池の岸の林も混じる）
  const u = (x - X0) / ST, v = (z - Z0) / ST;
  if (u < 4 || v < 4 || u > NX - 5 || v > NZ - 5) return null;
  const g = bed(), i0 = Math.floor(u), j0 = Math.floor(v);
  // 狭い窓（半径 8 m）で岸の線を、広い窓（半径 19 m）で岸からの近さと水の深さを読む
  let w = 0, b = 0, s = 0, W = 0, B = 0, Q = 0;
  for (let j = j0 - 3; j <= j0 + 4; j++) {
    const dz = Math.abs(j - v), hz = 1 - dz / 3.8, nz = 1 - dz / 1.6;
    if (hz <= 0) continue;
    for (let i = i0 - 3; i <= i0 + 4; i++) {
      const dx = Math.abs(i - u), hx = 1 - dx / 3.8;
      if (hx <= 0) continue;
      const c = g[j * NX + i], k = hx * hz;
      Q += k; if (c) B += k; if (c === 2) W += k;
      if (nz > 0 && dx < 1.6) { const q = (1 - dx / 1.6) * nz; s += q; if (c) b += q; if (c === 2) w += q; }
    }
  }
  if (!B) return null;
  // 岸の線が 5 m の升の形に見えないように、少しだけ揺らす
  const n = 0.07 * Math.sin(x * 0.61 + z * 0.27) + 0.06 * Math.sin(z * 0.83 - x * 0.35), on = ss(0.36, 0.62, b / s + n), water = Math.min(on, ss(0.3, 0.5, w / s + n + (lvl && lvl * ss(0.12, 0.4, W / Q))));
  return { k: Math.max(on, ss(0.02, 0.25, B / Q)) * f, water, gravel: Math.max(0, on - water), bank: 0, d: (0.32 - W / Q) * 11, lawn: 0.45 };
}
