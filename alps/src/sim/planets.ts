// 惑星（金星・火星・木星・土星）の位置と明るさ（指示書 15-5）。描画は render/stars.ts。
// 位置は、軌道の 6 つの数字を時刻の 1 次式で表す近似式（NASA JPL が公開している 1800〜2050 年用の表）。
// 明るさは、太陽と地球からの距離と、欠けぐあいから出す近似式。土星は輪の傾きも入れる
import { applyM, eqToLocal, localSidereal } from './stars.ts';

const R = Math.PI / 180;
const sin = (d: number) => Math.sin(d * R), cos = (d: number) => Math.cos(d * R);

/** 長半径（天文単位）・離心率・傾き・平均黄経・近日点黄経・昇交点黄経（度）と、それぞれの 100 年あたりの変化 */
type Orbit = [number, number, number, number, number, number, number, number, number, number, number, number];
const EARTH: Orbit = [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0];
export type PlanetId = 'venus' | 'mars' | 'jupiter' | 'saturn';
export const PLANETS: { id: PlanetId; name: string; bv: number; orb: Orbit }[] = [
  { id: 'venus', name: '金星', bv: 0.5, orb: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418] },
  { id: 'mars', name: '火星', bv: 1.45, orb: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343] },
  { id: 'jupiter', name: '木星', bv: 0.83, orb: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106] },
  { id: 'saturn', name: '土星', bv: 1.04, orb: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794] },
];

/** 太陽を中心にした位置（J2000 の黄道座標、天文単位） */
function helio(o: Orbit, T: number): [number, number, number] {
  const [a, e, i, L, w, n] = [0, 1, 2, 3, 4, 5].map((k) => o[k] + o[k + 6] * T);
  const M = ((L - w) % 360) * R;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), p = w - n;
  const u = cos(p) * x - sin(p) * y, v = sin(p) * x + cos(p) * y;
  return [cos(n) * u - sin(n) * cos(i) * v, sin(n) * u + cos(n) * cos(i) * v, sin(i) * v];
}

export interface Planet { id: PlanetId; name: string; /** 赤道座標（J2000）の向き */ eq: [number, number, number]; mag: number; bv: number }

/** 惑星。doy は 1 月 1 日が 1、hour は日本時間、year は 2026 年から何年あとか（月と同じ年を使う） */
export function planetsAt(doy: number, hour: number, year = 0): Planet[] {
  const d = 2461041.5 + (doy - 1) + (hour - 9) / 24 - 2451545.0 + Math.round(year * 365.2422), T = d / 36525;
  const s = helio(EARTH, T), e = 23.43928, S = Math.hypot(...s);
  return PLANETS.map((q) => {
    const h = helio(q.orb, T), g = [h[0] - s[0], h[1] - s[1], h[2] - s[2]], r = Math.hypot(...h), D = Math.hypot(...g);
    // 位相角：惑星から見た、太陽と地球の開き
    const i = Math.acos(Math.max(-1, Math.min(1, (r * r + D * D - S * S) / (2 * r * D)))) / R, far = 5 * Math.log10(r * D);
    let mag = far;
    if (q.id === 'venus') mag += -4.34 + 0.013 * i + 4.2e-7 * i ** 3;
    else if (q.id === 'mars') mag += -1.51 + 0.016 * i;
    else if (q.id === 'jupiter') mag += -9.25 + 0.014 * i;
    else {
      // 輪がどれだけ開いて見えるか
      const lon = Math.atan2(g[1], g[0]) / R, B = Math.abs((g[2] / D) * cos(28.06) - Math.sqrt(1 - (g[2] / D) ** 2) * sin(28.06) * sin(lon - 169.51 - 3.82e-5 * d));
      mag += -9 + 0.044 * i - 2.6 * B + 1.2 * B * B;
    }
    return { id: q.id, name: q.name, mag, bv: q.bv, eq: [g[0] / D, (g[1] * cos(e) - g[2] * sin(e)) / D, (g[1] * sin(e) + g[2] * cos(e)) / D] };
  });
}

/** 見ている向き（ゲームの向き）のまん中にある惑星。m は赤道座標からゲームの向きへの行列 */
export function planetNear(doy: number, hour: number, year: number, m: number[], dir: [number, number, number], within = 4): Planet | null {
  let best: Planet | null = null, bd = cos(within);
  for (const p of planetsAt(doy, hour, year)) {
    const v = applyM(m, p.eq), k = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    if (v[1] > 0.1 && k > bd) { bd = k; best = p; }
  }
  return best;
}

/** 薄明の空で見え始める太陽の高さ（度）。明るい星ほど早い。ここから 4° 沈むとはっきり見える（目安は推定） */
export const duskElev = (mag: number) => -1.5 - Math.max(0, mag + 4.4);

/** 日の入りのあとの「一番星」になる惑星：西か南の、高さ 6° より上で、いちばん明るい物。太陽の高さは度 */
export function eveningStar(doy: number, hour: number, year: number, sunElev: number, at?: { lat: number; lon: number }): (Planet & { v: [number, number, number] }) | null {
  const M = eqToLocal(localSidereal(doy, hour, at?.lon), at?.lat);
  return planetsAt(doy, hour, year).map((p) => ({ ...p, v: applyM(M, p.eq) }))
    .filter((p) => p.v[1] > 0.105 && sunElev < duskElev(p.mag) - 1.5).sort((a, b) => a.mag - b.mag)[0] ?? null;
}
