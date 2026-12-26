// 月の位置と満ち欠け、空の暗さ、流星の数（指示書 15-6・15-7）。
// 月は主な周期の項だけの近似式（天文計算の教科書にある低精度の式。位置の誤差は 0.5° ほど）。
// 山域ごとの空の暗さ（mag/□″）と街明かりの強さは推定。実測値で確かめたものではない
import { applyM, eqToLocal, eqVec, localSidereal } from './stars.ts';
import type { RegionId } from './regions.ts';
import type { SeasonId } from './season.ts';
import type { Terrain } from './terrain.ts';
import { hutStaffed } from './huts.ts';
import type { SeasonDef } from './season.ts';

const R = Math.PI / 180;
const sin = (d: number) => Math.sin(d * R), cos = (d: number) => Math.cos(d * R);

export interface Moon {
  /** ゲームの向き（x が東、y が上、z が南）の単位ベクトル */
  v: [number, number, number];
  /** 高度（度） */
  alt: number;
  /** 輝いている割合 0〜1 */
  lit: number;
  /** 月齢（日。新月が 0） */
  age: number;
}

/**
 * 月：doy は 1 月 1 日が 1、hour は日本時間、year は 2026 年から何年あとか。
 * 季節の日付は決まっているので、年を出発ごとに変えて、満月の夜も新月の夜もあるようにする
 */
export function moonAt(doy: number, hour: number, at?: { lat: number; lon: number }, year = 0): Moon {
  const d = 2461041.5 + (doy - 1) + (hour - 9) / 24 - 2451545.0 + Math.round(year * 365.2422);
  const L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d;
  const D = 297.85 + 12.190749 * d, Ms = 357.529 + 0.98560028 * d;
  const lon = L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(Ms) - 0.114 * sin(2 * F);
  const lat = 5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F);
  const sun = 280.46 + 0.9856474 * d + 1.915 * sin(Ms) + 0.02 * sin(2 * Ms);
  const e = 23.439;
  const x = cos(lat) * cos(lon), y = cos(lat) * sin(lon), z = sin(lat);
  const ye = y * cos(e) - z * sin(e), ze = y * sin(e) + z * cos(e);
  const q = applyM(eqToLocal(localSidereal(doy, hour, at?.lon), at?.lat), [x, ye, ze]);
  // 月は近いので、地上から見ると少し低い（視差）
  const a0 = Math.asin(q[1]) / R, alt = a0 - 0.95 * cos(a0);
  const k = Math.hypot(q[0], q[2]) || 1, c = cos(alt);
  const el = (((lon - sun) % 360) + 360) % 360;
  return { v: [(q[0] / k) * c, sin(alt), (q[2] / k) * c], alt, lit: (1 - cos(lat) * cos(lon - sun)) / 2, age: (el / 360) * 29.53 };
}

export function moonName(m: Pick<Moon, 'age'>): string {
  const a = m.age;
  if (a < 1.5 || a > 28) return '新月';
  if (a < 5.5) return '三日月のころ';
  if (a < 9.5) return '上弦の月のころ';
  if (a < 13.3) return '満月の前';
  if (a < 16.3) return '満月';
  if (a < 20) return '満月のあと';
  if (a < 24) return '下弦の月のころ';
  return '細い月（明け方）';
}

/** 月明かり 0〜1（満月が高い空にあるとき 1。雲で弱まる） */
export const moonlight = (m: Pick<Moon, 'alt' | 'lit'>, cloud = 0) =>
  m.alt <= 0 ? 0 : m.lit ** 2 * Math.min(1, sin(m.alt) * 1.6) * (1 - 0.9 * Math.min(1, Math.max(0, (cloud - 0.1) / 0.85)));

export interface Night {
  /** 月のない夜の空の暗さ（mag/□″。大きいほど暗い。推定） */
  mag: number;
  /** 街明かり：方位（北から時計回り、度）と強さ */
  glow: [number, number][];
}
/** 街に近い順に明るい：高尾 → 丹沢 → 富士山・谷川岳 → 中央アルプス → 北アルプス */
export const NIGHT: Record<RegionId, Night> = {
  takao: { mag: 19.3, glow: [[80, 1], [140, 0.7]] },
  tanzawa: { mag: 20, glow: [[65, 0.9], [130, 0.7]] },
  fuji: { mag: 20.9, glow: [[175, 0.5], [75, 0.45]] },
  tanigawa: { mag: 21.2, glow: [[165, 0.4], [345, 0.2]] },
  kisokoma: { mag: 21.4, glow: [[110, 0.3], [150, 0.22]] },
  // 西に諏訪と茅野、南東に甲府（方角は地図から、明るさは推定）
  akadake: { mag: 21.3, glow: [[285, 0.34], [150, 0.3]] },
  alps: { mag: 21.6, glow: [[125, 0.3], [320, 0.22]] },
};

/**
 * 肉眼で見える、いちばん暗い星の等級。sky は空の暗さ（mag/□″）、moon は月明かり 0〜1、eye は目の慣れ 0〜1。
 * 空の明るさと限界等級の関係は、よく使われる近似式
 */
export function limitMag(sky: number, moon: number, eye: number): number {
  // 満月の夜の空は 18 mag/□″ ほど。明るさどうしを足す
  const b = 10 ** (-0.4 * sky) + moon * 10 ** (-0.4 * 18);
  const m = -2.5 * Math.log10(b);
  return 7.93 - 5 * Math.log10(10 ** (4.316 - m / 5) + 1) - 1.4 * (1 - eye);
}

/**
 * 小屋の窓の明かり 0〜1（時刻で決まる）。消灯の 20 時から 4 時までは入口の小さな明かりだけ。
 * 富士山の小屋は、夜に登る人のために一晩中つけておく。明るさの割合は推定
 */
export const hutLit = (region: RegionId, hour: number): number => region === 'fuji' ? 0.8 : hour >= 20 || hour < 4 ? 0.025 : 1;

/** いちばん近い小屋の窓：明かり 0〜1（無人の小屋は 0）と距離（m） */
export function nearLight(t: Terrain, x: number, z: number, hour: number, se: SeasonDef, day = 0): { lit: number; d: number } {
  let d = Infinity, id = '';
  for (const h of t.huts) { const q = Math.hypot(h.x - x, h.z - z); if (q < d) { d = q; id = h.placeId; } }
  const hut = t.places.find((p) => p.id === id)?.hut;
  return { lit: hut && !hutStaffed(t.region.id, se, hut, day) ? 0 : hutLit(t.region.id, hour), d };
}
/** 小屋の明かりで目がくらむ割合 0〜1。10 m より近いといちばん強く、80 m 離れると効かない（推定） */
export const glare = (l: { lit: number; d: number }): number => {
  const u = Math.min(1, Math.max(0, (80 - l.d) / 70));
  return l.lit * u * u;
};

/** 夜の空気の湿りぐあい 0〜1：季節・雨の後の地面の湿り・雲。高い所ほど乾いている（推定） */
const DAMP: Record<SeasonId, number> = { spring: 0.3, rainy: 0.6, summer: 0.45, autumn: 0.2, winter: 0.08 };
export function nightDamp(season: SeasonId, soak: number, cloud: number, y: number): number {
  const k = DAMP[season] + 0.5 * soak + 0.2 * cloud;
  return Math.min(1, Math.max(0, k * (1.15 - Math.min(0.55, y / 5500))));
}

/** 流星群：極大の日、広がり（日）、暗い空で 1 時間に見える数の目安、放射点 */
const SHOWERS = [
  { doy: 4, w: 0.7, n: 40, ra: 15.3, dec: 49 },
  { doy: 225, w: 4.5, n: 40, ra: 3.2, dec: 58 },
  { doy: 348, w: 2, n: 45, ra: 7.5, dec: 33 },
];
/** 1 時間に見える流星の数。ペルセウス座流星群の極大で約 40 個（国立天文台の予想）を基準に、空の明るさで減らす */
export function meteorRate(doy: number, hour: number, lim: number, at?: { lat: number; lon: number }): number {
  const M = eqToLocal(localSidereal(doy, hour, at?.lon), at?.lat);
  let n = 6;
  for (const q of SHOWERS) {
    const dd = Math.min(Math.abs(doy + hour / 24 - q.doy), 365 - Math.abs(doy + hour / 24 - q.doy));
    n += q.n * Math.exp(-dd / q.w) * Math.max(0, applyM(M, eqVec(q.ra, q.dec))[1]);
  }
  return n * 2.3 ** Math.min(0, lim - 6.3);
}

/** その日の夜にいちばん月が細い年（確認モード用） */
export function darkYear(doy: number, at?: { lat: number; lon: number }): number {
  let best = 0, b = 2;
  for (let y = 0; y < 19; y++) { const q = moonAt(doy, 22, at, y).lit; if (q < b) { b = q; best = y; } }
  return best;
}
