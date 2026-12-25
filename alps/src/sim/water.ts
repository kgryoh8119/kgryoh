// 池と沢の、季節で変わる水：沢の水の量・大雨の濁り・池の氷。見た目と音だけに使う（渡る所の歩く速さと滑りやすさは spell.ts のまま）
import { smoothstep } from './noise.ts';
import { dayOfYear } from './season.ts';

const YEAR = 365;
/** 1〜365 に直す（山行の途中で年が変わるとき） */
const wrap = (doy: number) => ((doy - 1) % YEAR + YEAR) % YEAR + 1;

/** 沢の水の量（ふだんを 1）。1〜12 月。全部推定（雪解けの 5〜6 月と梅雨に多く、冬は少ない） */
const HIGH = [0.4, 0.4, 0.4, 1.0, 1.7, 1.8, 1.4, 0.9, 1.0, 0.8, 0.6, 0.5], LOW = [0.5, 0.5, 0.5, 0.8, 0.9, 1.3, 1.3, 1.0, 1.3, 1.0, 0.7, 0.5];
/** その日の水の量 */
export const flowOf = (region: string, doy: number): number => monthly(region === 'takao' || region === 'tanzawa' ? LOW : HIGH, doy);
/** 1〜12 月の値を、月の真ん中のあいだでなめらかにつなぐ */
export function monthly(T: number[], doy: number): number {
  const m = ((((doy - 15.5) / YEAR) * 12) % 12 + 12) % 12, i = Math.floor(m), f = m - i;
  return T[i] + (T[(i + 1) % 12] - T[i]) * (f * f * (3 - 2 * f));
}
/** 上高地の池の氷 0〜1：12/15 から凍り、1/5 に全面（1 月はじめの全面は確か）、3/20 から割れて 4/5 に水面へ戻る（ほかの日は推定） */
export function iceOf(doy: number): { ice: number; melt: boolean } {
  const d = wrap(doy), a = dayOfYear(12, 15), b = YEAR + 5;
  if (d >= a) return { ice: smoothstep(a, b, d), melt: false };
  if (d <= 5) return { ice: smoothstep(a, b, d + YEAR), melt: false };
  return { ice: 1 - smoothstep(dayOfYear(3, 20), dayOfYear(4, 5), d), melt: d >= dayOfYear(3, 20) };
}

/** 滝の両わきの氷 0〜1。1〜2 月に、いちばん暖かい時間も 0℃ より寒い日が続く標高で付く。低い山の滝は半分まで（全面が凍るのはまれ）。推定 */
export function fallIce(region: string, doy: number, dayMax: number): number {
  const d = wrap(doy);
  return smoothstep(6.5, -2, dayMax) * smoothstep(2, 20, d) * (1 - smoothstep(55, 70, d)) * (region === 'takao' || region === 'tanzawa' ? 0.5 : 1);
}

/** 地形が持つ、いまの水の様子 */
export interface Water {
  /** 季節の水の量 */
  base: number;
  /** 大雨のあとの増え方 0〜1（1 で水は 1.8 倍、茶色に濁る。2 日ほどで戻る） */
  rain: number;
  ice: number; melt: boolean;
}
export const waterOf = (region: string, doy: number, rain = 0): Water => ({ base: flowOf(region, doy), rain, ...iceOf(doy) });
/** 雨の合計（mm、1 日で 1/3 に減る）から。小さな雨では変わらない。描き直しを減らすため 0.25 きざみ */
export const rainStep = (mm: number) => Math.round(smoothstep(5, 50, mm) * 4) / 4;
export const flowNow = (w: Water) => w.base * (1 + 0.8 * w.rain);

/** 雪の下になった小さい沢：0.8 m より深いと見えず、0.3 m からは所々に穴のように見える。k は沢ぞいの場所で決まる 0〜1 の数 */
export const creekOpen = (snow: number, k: number) => snow <= 0.3 || (snow < 0.8 && k > (snow - 0.3) / 0.5);

/** 湧き水で、冬も水が減らず凍らない沢（上高地の清水川）か */
export const springFed = (region: string, x: number, z: number) => region === 'alps' && x > 6717 && x < 7175 && z > 19072 && z < 19450;
/** そこの沢の水の量 */
export const creekFlow = (region: string, w: Water, x: number, z: number) => (springFed(region, x, z) ? 1 : flowNow(w));
