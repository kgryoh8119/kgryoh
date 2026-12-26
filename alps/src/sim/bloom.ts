// 花の時期と場所：上高地・高尾・丹沢・谷川岳・富士山の花（日付と場所で咲く）、雪が消えた日から数える高山の花、
// チングルマの綿毛と赤い葉、ナナカマドの実。時期は指示書の表 9、日の細かい所と群れの広さは推定
import { clamp, smoothstep } from './noise.ts';
import { SHIMO_AT } from './frost.ts';
import type { RegionId } from './regions.ts';
import { dayOfYear } from './season.ts';
import type { Terrain } from './terrain.ts';
import { hash2 } from './trees.ts';
import type { Species } from './zukan.ts';

export { SHIMO_AT };
/** 南・北の緯度、西・東の経度 */
type Box = [number, number, number, number];
export const KAMI: Box = [36.225, 36.300, 137.600, 137.735], TASH: Box = [36.2330, 36.2425, 137.6120, 137.6260];
export const ICHO: Box = [35.6250, 35.6300, 139.2210, 139.2320], ROKU: Box = [35.6240, 35.6320, 139.2470, 139.2690];

// 中央アルプス：千畳敷カール・剣ヶ池・極楽平・木曽駒ヶ岳のまわり（会社の図鑑にある「見られる所」。囲みの広さは推定）
export const CARL: Box = [35.7768, 35.7835, 137.8095, 137.8175], KEN: Box = [35.7772, 35.7800, 137.8130, 137.8170];
export const GOKU: Box = [35.7735, 35.7795, 137.8068, 137.8108], KOMA: Box = [35.7862, 35.7915, 137.8000, 137.8085], MAEDAKE: Box = [35.7825, 35.7860, 137.8095, 137.8200];
// 八ヶ岳：赤岳〜硫黄岳の稜線、横岳の岩場、硫黄岳山荘〜台座ノ頭の砂れき、南沢（指示書の表10。囲みの広さは推定。ホテイランの細かい場所は出さない）
export const AKA_RIDGE: Box = [35.9690, 36.0000, 138.3640, 138.3780], AKA_YOKO: Box = [35.9800, 35.9905, 138.3685, 138.3760], AKA_IOU: Box = [35.9895, 35.9965, 138.3695, 138.3760], AKA_MINAMI: Box = [35.9740, 35.9830, 138.3290, 138.3470];

export interface Bloom {
  in: RegionId[];
  /** 1 つの囲みか、いくつかの囲みのどれか */
  box?: Box | Box[];
  /** 決まった点のまわり 12 m */
  at?: [number, number][];
  /** 咲く日（月, 日）から・まで */
  days: [[number, number], [number, number]];
  /** 群れの中の、道ばた 1 か所あたりの割合 */
  p: number;
  /** 群れの広さ 0〜1（7 m のまだら） */
  patch: number;
  /** 1 か所の数と、葉の株の大きさ（m） */
  n: number; leaf: number;
  /** 杉の幹に着く */
  trunk?: boolean;
}

const D = dayOfYear;
export const inBox = (b: Box | Box[], lat: number, lon: number) => (Array.isArray(b[0]) ? b as Box[] : [b as Box]).some((q) => lat > q[0] && lat < q[1] && lon > q[2] && lon < q[3]);
/** 咲き具合 0〜1（始めと終わりの 5 日で変わる） */
export function wildAmt(b: Bloom, doy: number): number {
  const d = ((doy - 1) % 365 + 365) % 365 + 1, a = D(...b.days[0]), z = D(...b.days[1]);
  return d < a || d > z ? 0 : Math.min(1, 0.3 + 0.7 * smoothstep(0, 5, d - a)) * Math.min(1, 0.3 + 0.7 * smoothstep(0, 5, z - d));
}
export function wildAt(list: Species[], t: Terrain, x: number, z: number, alt: number, doy: number, hab: string, r: number): Species | null {
  let sum = 0, lat = 0, lon = 0;
  for (const [k, sp] of list.entries()) {
    const b = sp.bloom!;
    if (b.trunk || !b.in.includes(t.region.id) || alt < sp.alt[0] || alt > sp.alt[1] || !(sp.habitat as string[]).includes(hab)) continue;
    const a = wildAmt(b, doy);
    if (a <= 0) continue;
    if (!lat) { lat = t.meta.latN - z / t.meta.mLat; lon = t.meta.lonW + x / t.meta.mLon; }
    if (b.box && !inBox(b.box, lat, lon)) continue;
    if (b.at && !b.at.some(([la, lo]) => Math.hypot((la - lat) * t.meta.mLat, (lo - lon) * t.meta.mLon) < 25)) continue;
    if (hash2(Math.floor(x / 7), Math.floor(z / 7), 500 + k) >= b.patch) continue;
    sum += b.p * a;
    if (r < sum) return sp;
  }
  return null;
}

/** 雪が消えた日 gone と、その日 doy で、高山の花が咲いているか：消えて 10 日目から。遅くまで雪の残った草地は、35 日目まで（推定） */
export function inBloom(sp: Species, gone: number, doy: number): boolean {
  const d = ((doy - 1) % 365 + 365) % 365 + 1, a = D(sp.months[0], 1), z = D(sp.months[1], 30), late = gone + 10 > a && sp.habitat.some((h) => h === 'wet' || h === 'meadow');
  return d >= Math.max(a, gone + 10) && d <= (late ? gone + 35 : Math.max(z, gone > a ? gone + 35 : 0));
}

/** チングルマの花のあと：綿毛（7 月下旬から）、赤い葉（9 月中旬から、雪が来るまで） */
export function chinguAfter(t: Terrain, sp: Species, hab: string, alt: number, gone: number, doy: number, r: number): 'fluff' | 'red' | null {
  const d = ((doy - 1) % 365 + 365) % 365 + 1, y = alt + t.region.vegShift;
  if ((!t.region.alpine && t.region.id !== 'tanigawa') || r > 0.4 || (hab !== 'wet' && hab !== 'meadow') || y < sp.alt[0] || y > sp.alt[1] || inBloom(sp, gone, d) || d < Math.max(D(7, 20), gone + 35)) return null;
  return d >= D(9, 14) ? (d <= D(10, 25) ? 'red' : null) : 'fluff';
}
/** ナナカマドの赤い実 0〜1：9 月中旬〜11 月 */
export const berryAmt = (doy: number) => { const d = ((doy - 1) % 365 + 365) % 365 + 1; return clamp(smoothstep(D(9, 8), D(9, 22), d) * (1 - smoothstep(D(11, 10), D(11, 30), d)), 0, 1); };
/** シカの出やすさ：朝 5〜7 時と夕方 16〜19 時に 2 倍、昼は半分 */
export const deerHour = (clock: number) => { const h = ((clock % 24) + 24) % 24; return (h >= 5 && h < 7) || (h >= 16 && h < 19) ? 2 : h >= 7 && h < 16 ? 0.5 : 1; };

/** 杉の幹の、高さ y での半径 */
export const trunkR = (h: number, y: number) => 0.021 * h * (1 - y / h);

/** 薬王院（高尾山）のムササビ：日が沈んで 30 分後から 2 時間、まわり 260 m で 1 時間に 2 回ほど（割合は推定） */
export function musasabiRate(t: Terrain, x: number, z: number, clock: number, set: number): number {
  if (t.region.id !== 'takao') return 0;
  const X = (139.2502 - t.meta.lonW) * t.meta.mLon, Z = (t.meta.latN - 35.6262) * t.meta.mLat;
  return Math.hypot(X - x, Z - z) < 260 && clock > set + 0.5 && clock < set + 2.5 ? 2.2 : 0;
}
