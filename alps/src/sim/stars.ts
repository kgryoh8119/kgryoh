// 星の位置：赤経・赤緯（J2000）を、日付・時刻・場所（北アルプス）から地平線の向きへ変える。
// 描画は render/stars.ts。天の川も銀河面の向きから同じ変換で決める
import { CONSTELLATIONS, STARS_B64, STAR_COUNT } from './stardata.ts';
import { LAT, LON } from './season.ts';

const RAD = Math.PI / 180;

/** 名前のある明るい星（赤経 時・赤緯 度・V 等級・色指数 B−V）。空に描くのは stardata.ts の星で、これは位置の確かめと名前に使う */
export const BRIGHT_STARS: [string, number, number, number, number][] = [
  ['シリウス', 6.7525, -16.716, -1.46, 0.0], ['カノープス', 6.3992, -52.696, -0.74, 0.15], ['アークトゥルス', 14.261, 19.182, -0.05, 1.23],
  ['ベガ', 18.6156, 38.784, 0.03, 0.0], ['カペラ', 5.2782, 45.998, 0.08, 0.8], ['リゲル', 5.2423, -8.202, 0.13, -0.03],
  ['プロキオン', 7.655, 5.225, 0.34, 0.42], ['ベテルギウス', 5.9195, 7.407, 0.5, 1.85], ['アケルナル', 1.6286, -57.237, 0.46, -0.16],
  ['アルタイル', 19.8464, 8.868, 0.76, 0.22], ['アルデバラン', 4.5987, 16.509, 0.86, 1.54], ['アンタレス', 16.4901, -26.432, 0.96, 1.83],
  ['スピカ', 13.4199, -11.161, 0.97, -0.23], ['ポルックス', 7.7553, 28.026, 1.14, 1.0], ['フォーマルハウト', 22.9608, -29.622, 1.16, 0.09],
  ['デネブ', 20.6905, 45.28, 1.25, 0.09], ['レグルス', 10.1395, 11.967, 1.35, -0.11], ['カストル', 7.5767, 31.888, 1.58, 0.03],
  ['ベラトリックス', 5.4189, 6.35, 1.64, -0.22], ['エルナト', 5.4382, 28.608, 1.65, -0.13], ['アルニラム', 5.6036, -1.202, 1.69, -0.18],
  ['アルニタク', 5.6793, -1.943, 1.74, -0.21], ['ミンタカ', 5.5334, -0.299, 2.23, -0.22], ['サイフ', 5.7959, -9.67, 2.09, -0.17],
  ['アリオト', 12.9005, 55.96, 1.77, -0.02], ['ドゥーベ', 11.0621, 61.751, 1.79, 1.07], ['アルカイド', 13.7923, 49.313, 1.86, -0.19],
  ['ミザール', 13.3988, 54.925, 2.23, 0.02], ['メラク', 11.0307, 56.382, 2.37, -0.02], ['フェクダ', 11.8972, 53.695, 2.44, 0.0],
  ['メグレズ', 12.2571, 57.033, 3.31, 0.08], ['北極星', 2.5303, 89.264, 1.98, 0.6], ['ミルファク', 3.4054, 49.861, 1.79, 0.48],
  ['カウス・アウストラリス', 18.4029, -34.385, 1.85, -0.03], ['シャウラ', 17.5601, -37.104, 1.62, -0.22], ['サルガス', 17.622, -42.998, 1.86, 0.4],
  ['ヌンキ', 18.9211, -26.297, 2.05, -0.13], ['アルゴル', 3.1361, 40.956, 2.12, -0.05], ['デネボラ', 11.8177, 14.572, 2.14, 0.09],
  ['シェダル', 0.6751, 56.537, 2.24, 1.17], ['カフ', 0.153, 59.15, 2.28, 0.34], ['ツィー', 0.9451, 60.717, 2.47, -0.15],
  ['ルクバー', 1.4302, 60.235, 2.68, 0.13], ['セギン', 1.9066, 63.67, 3.38, -0.15], ['ハマル', 2.1196, 23.462, 2.0, 1.15],
  ['アルフェラッツ', 0.1398, 29.091, 2.06, -0.11], ['ミラク', 1.1622, 35.621, 2.05, 1.58], ['アルマク', 2.065, 42.33, 2.1, 1.37],
  ['マルカブ', 23.0793, 15.205, 2.49, -0.04], ['シェアト', 23.0629, 28.083, 2.42, 1.67], ['アルゲニブ', 0.2206, 15.184, 2.83, -0.23],
  ['アルビレオ', 19.512, 27.96, 3.08, 1.13], ['サドル', 20.3705, 40.257, 2.23, 0.68], ['ギェナー', 20.7702, 33.97, 2.48, 1.03],
  ['ラス・アルハゲ', 17.5822, 12.56, 2.08, 0.15], ['エルタニン', 17.9434, 51.489, 2.23, 1.52], ['コカブ', 14.8451, 74.156, 2.08, 1.47],
  ['アルフェッカ', 15.5781, 26.715, 2.23, -0.02], ['アルキオネ（すばる）', 3.7914, 24.105, 2.87, -0.09],
];

/** 銀河面：北銀極（赤経 192.859°・赤緯 +27.128°）と銀河中心（赤経 266.405°・赤緯 −28.936°） */
export const GAL_POLE: [number, number] = [192.859 / 15, 27.128];
export const GAL_CENTER: [number, number] = [266.405 / 15, -28.936];

/** 赤経（時）・赤緯（度）→ 赤道座標の単位ベクトル */
export function eqVec(raH: number, decD: number): [number, number, number] {
  const a = raH * 15 * RAD, d = decD * RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** 地方恒星時（ラジアン）。doy は 1 月 1 日が 1、hour は日本時間 */
export function localSidereal(doy: number, hour: number, lonDeg = LON): number {
  // 2026 年 1 月 1 日 0 時（世界時）のユリウス日 2461041.5 から（年が違っても 1 年で 1 分ほどしかずれない）
  const d = 2461041.5 + (doy - 1) + (hour - 9) / 24 - 2451545.0;
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  return ((gmst + lonDeg / 15) * 15 * RAD) % (2 * Math.PI);
}

/**
 * 赤道座標 → ゲームの向き（x が東、y が上、z が南）の 3×3 行列（行ごと）。
 * 時角 H = 恒星時 − 赤経、緯度 φ のとき、東 = −cosδ sinH、北 = cosφ sinδ − sinφ cosδ cosH、上 = sinφ sinδ + cosφ cosδ cosH
 */
export function eqToLocal(lst: number, latDeg = LAT): number[] {
  const c = Math.cos(lst), s = Math.sin(lst), cp = Math.cos(latDeg * RAD), sp = Math.sin(latDeg * RAD);
  // 時角で見た向き：x' = cosδ cosH = c·X + s·Y、東 = −cosδ sinH = −s·X + c·Y、z' = sinδ
  const r1 = [c, s, 0], r2 = [-s, c, 0], r3 = [0, 0, 1];
  // 上 = cosφ x' + sinφ z'、南 = −北 = sinφ x' − cosφ z'
  const E = r2, Up = [cp * r1[0] + sp * r3[0], cp * r1[1] + sp * r3[1], cp * r1[2] + sp * r3[2]];
  const S = [sp * r1[0] - cp * r3[0], sp * r1[1] - cp * r3[1], sp * r1[2] - cp * r3[2]];
  return [...E, ...Up, ...S];
}

export const applyM = (m: number[], v: [number, number, number]): [number, number, number] => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** 高度（度）。v はゲームの向き */
export const altitudeDeg = (v: [number, number, number]) => Math.asin(Math.max(-1, Math.min(1, v[1]))) / RAD;

export interface StarPt { v: [number, number, number]; mag: number; bv: number }

/** 空全体の星：6.5 等までの本物の星（stardata.ts）。明るい順 */
export function makeStars(): StarPt[] {
  const b = atob(STARS_B64), u16 = (i: number) => b.charCodeAt(i) | (b.charCodeAt(i + 1) << 8);
  return Array.from({ length: STAR_COUNT }, (_, k) => {
    const i = k * 6, d = u16(i + 2);
    return { v: eqVec((u16(i) / 65536) * 24, ((d > 32767 ? d - 65536 : d) / 32767) * 90), mag: b.charCodeAt(i + 4) / 30 - 1.5, bv: b.charCodeAt(i + 5) / 80 - 0.5 };
  });
}

export interface Constellation { id: string; name: string; v: [number, number, number]; /** 線の両端（赤道座標） */ seg: [number, number, number][] }
let cons: Constellation[] | null = null;
export const constellations = (): Constellation[] => (cons ??= CONSTELLATIONS.map(([id, name, ra, dec, lines]) => {
  const seg: Constellation['seg'] = [];
  for (const l of lines) for (let i = 2; i < l.length; i += 2) seg.push(eqVec(l[i - 2] / 15, l[i - 1]), eqVec(l[i] / 15, l[i + 1]));
  // 中心は線のまんなか（名前と、見つけたかどうかの判定に使う）
  const c = seg.reduce((a, q) => [a[0] + q[0], a[1] + q[1], a[2] + q[2]], [0, 0, 0]), n = Math.hypot(...c as [number, number, number]);
  return { id, name, v: n > 1e-6 ? [c[0] / n, c[1] / n, c[2] / n] : eqVec(ra / 15, dec), seg };
}));
/** この緯度で、高度 10° より上に中心が来ることのある星座（図鑑に載せる分） */
export const seenFrom = (c: Constellation, latDeg = LAT) => Math.asin(c.v[2]) / RAD > latDeg - 80;
/** 見ている向き（ゲームの向き）のまん中にある星座。空の低い所は除く */
export function constellationAt(m: number[], dir: [number, number, number], within = 13): Constellation | null {
  let best: Constellation | null = null, bd = Math.cos(within * RAD);
  for (const c of constellations()) {
    const v = applyM(m, c.v), d = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    if (v[1] > 0.17 && d > bd) { bd = d; best = c; }
  }
  return best;
}
