// 大正池・田代池・田代湿原と、そのあいだの梓川：岸の線、水面の高さ、湖底、立ち枯れの木、湿原の草地。
// 出典：水面のふちは国土地理院のベクトルタイル（taishogsi.ts）、水面と岸の高さは国土地理院の標高タイル（DEM5A。湖のふちで 1,487.9 m）、
// 湿原の草地・西の岸の林・焼岳の沢の土砂は国土地理院のシームレス空中写真から読み取った。
// 推定：水の深さ（土砂がたまって浅くなった池とだけ決めた）、立ち枯れの木の数と場所、岸の砂利の幅。
import { clamp, smoothstep } from './noise.ts';
import { hash2 } from './trees.ts';
import type { Shore } from './kappabashi.ts';
import { TAISHO_WATER } from './taishogsi.ts';

/** 形を使う範囲（ゲームの座標、m） */
export const TAISHO = { x0: 4600, z0: 20600, x1: 5900, z1: 21900, level: 1487.9 } as const;
/** 岸の線からの距離を持つ格子の間隔と、数える上限（m） */
const STEP = 4, FAR = 24;
const NX = (TAISHO.x1 - TAISHO.x0) / STEP + 1, NZ = (TAISHO.z1 - TAISHO.z0) / STEP + 1;

let sdf: Float32Array | null = null;
/** 岸の線からの距離（水の中は負）。初めて使うときに 1 回だけ作る */
function field(): Float32Array {
  if (sdf) return sdf;
  const g = new Float32Array(NX * NZ).fill(FAR), inside = new Uint8Array(NX * NZ);
  for (const R of TAISHO_WATER) {
    const n = R.length / 2;
    const cuts: number[][] = Array.from({ length: NZ }, () => []);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = (R[i * 2] - TAISHO.x0) / STEP, az = (R[i * 2 + 1] - TAISHO.z0) / STEP, bx = (R[j * 2] - TAISHO.x0) / STEP, bz = (R[j * 2 + 1] - TAISHO.z0) / STEP;
      for (let iz = Math.max(0, Math.ceil(Math.min(az, bz))); iz <= Math.min(NZ - 1, Math.floor(Math.max(az, bz))); iz++) if (az > iz !== bz > iz) cuts[iz].push(ax + ((bx - ax) * (iz - az)) / (bz - az));
      // 範囲の端で切った辺は、岸ではない
      const edge = (a: number, b: number, hi: number) => (a <= 0.2 && b <= 0.2) || (a >= hi - 0.2 && b >= hi - 0.2);
      if (edge(ax, bx, NX - 1) || edge(az, bz, NZ - 1)) continue;
      const m = FAR / STEP, ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1e-9;
      for (let iz = Math.max(0, Math.floor(Math.min(az, bz) - m)); iz <= Math.min(NZ - 1, Math.ceil(Math.max(az, bz) + m)); iz++) {
        for (let ix = Math.max(0, Math.floor(Math.min(ax, bx) - m)); ix <= Math.min(NX - 1, Math.ceil(Math.max(ax, bx) + m)); ix++) {
          const f = clamp(((ix - ax) * ex + (iz - az) * ez) / L2, 0, 1), d = Math.hypot(ax + ex * f - ix, az + ez * f - iz) * STEP, k = iz * NX + ix;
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
  return (sdf = g);
}

/** 範囲の中か（ほかの場所では何もしない） */
export const taishoNear = (x: number, z: number) => x > TAISHO.x0 && x < TAISHO.x1 && z > TAISHO.z0 && z < TAISHO.z1;
/** 岸の線からの距離（m。水の中は負、24 m で頭打ち） */
export function taishoDist(x: number, z: number): number {
  if (!taishoNear(x, z)) return FAR;
  const g = field(), fx = clamp((x - TAISHO.x0) / STEP, 0, NX - 1.001), fz = clamp((z - TAISHO.z0) / STEP, 0, NZ - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, k = iz * NX + ix;
  return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + NX] * (1 - u) + g[k + NX + 1] * u) * v;
}
/** 範囲の端で、もとの地図の形へつなぐ（池の堰から下流も、もとの形） */
export const taishoEdge = (x: number, z: number) => Math.min(smoothstep(TAISHO.x0, TAISHO.x0 + 40, x), 1 - smoothstep(TAISHO.x1 - 40, TAISHO.x1, x), smoothstep(TAISHO.z0, TAISHO.z0 + 50, z), 1 - smoothstep(21852, 21880, z));

/** 田代池（浅い湧き水の池）と、道の東の小さな池か */
const marshPond = (x: number, z: number) => x > 5440 && z < 21100;
/** 大正池（流れの止まった所）か */
export const inTaisho = (z: number) => z > 21190;
/** 川の水面の高さ：[z, 高さ]。DEM5A の谷底のいちばん低い所をつないだもの */
const RIVER: [number, number][] = [[20600, 1490.1], [20700, 1489.7], [20900, 1488.9], [21050, 1488.5], [21200, TAISHO.level]];
/** 水面の高さ */
export function taishoLevel(x: number, z: number): number {
  if (marshPond(x, z)) return z > 20940 ? 1494.3 : 1491.7;
  if (z >= 21200) return TAISHO.level;
  for (let i = 1; i < RIVER.length; i++) if (z <= RIVER[i][0]) { const [a, p] = RIVER[i - 1], [b, q] = RIVER[i]; return p + ((q - p) * clamp(z - a, 0, b - a)) / (b - a); }
  return TAISHO.level;
}
/** 水の深さ（d は岸からの距離。負の数）。池は岸から少しずつ深くなり 2.2 m まで、川は 0.7 m、田代池は 0.35 m まで（推定） */
const depthAt = (x: number, z: number, d: number) => {
  const o = Math.max(0, -d);
  if (marshPond(x, z)) return Math.min(0.35, 0.08 + 0.09 * o);
  return Math.min(0.7, 0.08 + 0.12 * o) + 1.5 * smoothstep(21180, 21330, z) * smoothstep(5, 24, o);
};

/** 岸の様子。範囲の外と、岸から離れた所は null */
export function taishoShore(x: number, z: number): (Shore & { bed: number }) | null {
  if (!taishoNear(x, z)) return null;
  const d = taishoDist(x, z);
  if (d >= 14) return null;
  const k = taishoEdge(x, z) * (1 - smoothstep(8, 14, d));
  if (k <= 0) return null;
  const pond = marshPond(x, z), wob = 0.8 * Math.sin(x * 0.31 + z * 0.17) + 0.6 * Math.sin(z * 0.43 - x * 0.12);
  const water = 1 - smoothstep(-0.5, 0.5, d), beach = pond ? 0 : z > 21330 ? 0.5 * (1 - smoothstep(0.8, 2.6, d + wob * 0.6)) : 1 - smoothstep(2.5, 5, d + wob);
  return { k, water, bank: 0, gravel: beach * (1 - water), d, bed: depthAt(x, z, d) };
}

/** 湖底・川底・岸の高さ（y はもとの高さ） */
export function taishoHeight(x: number, z: number, y: number): number {
  if (!taishoNear(x, z)) return y;
  const d = taishoDist(x, z);
  if (d > 9) return y;
  const k = taishoEdge(x, z);
  if (k <= 0) return y;
  const L = taishoLevel(x, z);
  const g = d < 0 ? L - depthAt(x, z, d) : L - 0.08 + (Math.max(y, L + (marshPond(x, z) ? 0.2 : 0.45)) - L + 0.08) * smoothstep(-0.3, 3.2, d);
  return y + (g - y) * k * (1 - smoothstep(6, 9, d) * 0.999);
}

// ---------------------------------------------------------------- 入り江を渡る木道

/** 自然研究路が池の北東の入り江を渡る所（地形データの道の線。自動歩行が床から外れないよう、同じ線にする）。床の高さと幅は推定 */
const PIER: [number, number][] = [[5211, 21529], [5214.1, 21525.6], [5236.7, 21469.9], [5229, 21446.8], [5229.5, 21434.4], [5231.9, 21427.2], [5236.2, 21421.4], [5249.7, 21415.2]];
export function pierDist(x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < PIER.length; i++) {
    const [ax, az] = PIER[i - 1], ex = PIER[i][0] - ax, ez = PIER[i][1] - az, f = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
    best = Math.min(best, Math.hypot(ax + ex * f - x, az + ez * f - z));
  }
  return best;
}
/** まっすぐな区間ごとの床（角ですき間ができないように、両端を少しのばす） */
export const pierSpans = () => PIER.slice(1).map(([bx, bz], i) => {
  const [ax, az] = PIER[i], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
  return { x: (ax + bx) / 2, z: (az + bz) / 2, dx, dz, len: l + 0.7, y: TAISHO.level + 0.55 };
});

// ---------------------------------------------------------------- 田代湿原

/** 木の生えていない草地（空中写真から）：[x, z] */
const MARSH: [number, number][][] = [
  [[5432, 20722], [5505, 20706], [5512, 20792], [5442, 20800]],
  [[5300, 20736], [5352, 20746], [5372, 20884], [5324, 20904], [5300, 20952], [5352, 20972], [5306, 20826]],
  [[5480, 20884], [5575, 20842], [5612, 20938], [5506, 21000], [5414, 20980]],
  [[5626, 20592], [5696, 20650], [5688, 20730], [5650, 20716]],
];
const inside = (P: [number, number][], px: number, pz: number) => {
  let on = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > pz !== P[j][1] > pz && px < ((P[j][0] - P[i][0]) * (pz - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) on = !on;
  return on;
};
/** 湿原の草地か（ふちは入り組ませる）。near を付けると、まわり near m までの大まかな四角 */
export function inMarsh(x: number, z: number, near = 0): boolean {
  if (x < 5280 - near || x > 5720 + near || z < 20580 - near || z > 21010 + near) return false;
  if (near) return true;
  const px = x + 7 * Math.sin(z * 0.11) + 4 * Math.sin(z * 0.23 + x * 0.1), pz = z + 7 * Math.sin(x * 0.12);
  return MARSH.some((P) => inside(P, px, pz));
}
/** 大正池の西の岸の林（空中写真から）と、その中の、焼岳の沢（上堀沢）から押し出した土砂 */
const WOOD: [number, number][] = [[3820, 20860], [4900, 20930], [5140, 21250], [5120, 21480], [4960, 21660], [4700, 21860], [4560, 21960], [3820, 21980]];
const FAN: [number, number][] = [[4400, 21320], [4660, 21445], [4790, 21520], [4880, 21640], [4862, 21716], [4826, 21712], [4745, 21570], [4640, 21500], [4390, 21350]];
export const inTaishoWood = (x: number, z: number) => x < 5140 && z > 20860 && z < 21980 && x > 3820 && inside(WOOD, x, z);
export const inTaishoFan = (x: number, z: number) => x > 4380 && x < 4890 && z > 21310 && z < 21730 && inside(FAN, x + 9 * Math.sin(z * 0.07), z + 7 * Math.sin(x * 0.09));

// ---------------------------------------------------------------- 立ち枯れの木

export interface DeadTree { x: number; z: number; /** 水面から上の高さ・根元の太さ・傾き・向き */ h: number; r: number; lean: number; yaw: number; seed: number }
let dead: DeadTree[] | null = null;
/** 池の中の立ち枯れの木（大正 4 年の焼岳の噴火で川がせき止められて沈んだ林の名残り。いまは数が少ない。数と場所は推定） */
export function deadTrees(): DeadTree[] {
  if (dead) return dead;
  dead = [];
  for (let i = 0; i < 900 && dead.length < 15; i++) {
    const x = 4760 + 430 * hash2(i, 1, 71), z = 21330 + 480 * hash2(i, 2, 71), d = taishoDist(x, z);
    if (d > -4 || d < -20 || dead.some((q) => Math.hypot(q.x - x, q.z - z) < 11)) continue;
    // 岸に近い所に 2〜3 本ずつ固まる
    if (dead.length > 4 && !dead.some((q) => Math.hypot(q.x - x, q.z - z) < 48)) continue;
    dead.push({ x, z, h: 1.6 + 4.6 * hash2(i, 3, 71) ** 1.6, r: 0.09 + 0.09 * hash2(i, 4, 71), lean: 0.02 + 0.16 * hash2(i, 5, 71) ** 2, yaw: hash2(i, 6, 71) * Math.PI * 2, seed: i });
  }
  return dead;
}

/** 池の中へは歩いて入れない（川は、ほかの沢と同じように渡れる）。止まる理由を返す */
export function taishoBlock(x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why: string } | null {
  if (!taishoNear(x1, z1) || !(inTaisho(z1) || marshPond(x1, z1))) return null;
  const d1 = taishoDist(x1, z1);
  if (d1 > -0.8 || taishoEdge(x1, z1) < 0.5 || pierDist(x1, z1) < 1.2) return null;
  // すでに水の中なら、岸へ向かう動きは止めない
  return d1 > taishoDist(x0, z0) ? null : { x: x0, z: z0, why: '池の中には入れない。岸に沿って歩こう' };
}
