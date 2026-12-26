// 季節と日付：太陽の位置（日の出・日の入り）、月ごとの気温、積雪、混み具合
import { clamp } from './noise.ts';

export type SeasonId = 'spring' | 'rainy' | 'summer' | 'autumn' | 'winter';

export interface SeasonDef {
  id: SeasonId;
  label: string;
  /** 出発日（月・日） */
  month: number;
  day: number;
  note: string;
  /** 登山者の多さ 0〜1 */
  crowd: number;
  /** 出発日の曜日（crowd.ts。なければ日付から決めた仮の曜日） */
  week?: import('./crowd.ts').Week;
  /** 稜線の雪が締まって凍っているか（アイゼンが要る） */
  icy: boolean;
}

export const SEASONS: Record<SeasonId, SeasonDef> = {
  spring: {
    id: 'spring', label: '残雪期（5月上旬）', month: 5, day: 4, crowd: 0.45,
    note: '稜線や沢にまだ雪が多く、アイゼン・ピッケルが必要',
    icy: true,
  },
  rainy: {
    // 関東甲信の梅雨は平年 6 月 7 日ごろから 7 月 19 日ごろまで（気象庁の 1991〜2020 年の平年）
    id: 'rainy', label: '梅雨（6月下旬）', month: 6, day: 25, crowd: 0.35,
    note: '雨が続く。沢の水が増え、雪渓もまだ大きい。雷鳥のひなや、早い花に会える',
    icy: false,
  },
  summer: {
    id: 'summer', label: '夏山（8月上旬）', month: 8, day: 5, crowd: 1,
    note: 'いちばんにぎわう季節。午後の雷雨と熱中症・脱水に注意。槍沢・涸沢に雪渓が残る',
    icy: false,
  },
  autumn: {
    id: 'autumn', label: '秋山（10月上旬・紅葉）', month: 10, day: 3, crowd: 0.8,
    note: '紅葉の見ごろ。朝晩は氷点下になることも。日が短い',
    icy: false,
  },
  winter: {
    id: 'winter', label: '冬山（12月末）', month: 12, day: 30, crowd: 0.12,
    note: 'ほとんどの小屋は閉まり、冬期小屋かテントに泊まる。深い雪と強い冷え込み。上級者向け',
    icy: true,
  },
};

/** 秋の日付（指示書 13-4）。涸沢は 9 月中旬に色づき始め、見頃は 9 月下旬〜10 月上旬。山肌を 1 日に約 50 m ずつ下りる（目安） */
export type Fall = 0 | 1 | 2 | 3;
type FallDate = { label: string; short: string; note: string; def: Partial<SeasonDef> };
export const FALLS: FallDate[] = [
  { label: '秋山（9月中旬・色づき始め）', short: '9/15〜 色づき始め', note: '高い稜線の草もみじから始まる。ナナカマドとダケカンバはこれから', def: { month: 9, day: 15, crowd: 0.75 } },
  { label: '秋山（10月上旬・紅葉）', short: '10/3〜 涸沢の見頃', note: '標高 2,000〜2,500 m のカールが見頃。週末はとても混む', def: {} },
  { label: '秋山（10月中旬・紅葉は中腹へ）', short: '10/18〜 中腹の見頃', note: '稜線は葉が落ち、1,500〜2,000 m の森が見頃', def: { month: 10, day: 18, crowd: 0.5 } },
  { label: '晩秋（11月上旬・初雪のあと）', short: '11/1〜 上高地のカラマツ', note: '谷のカラマツが金色。稜線はうっすら雪で凍る', def: { month: 11, day: 1, crowd: 0.25, icy: true } },
];
/** 山域ごとの秋の日付（紅葉の案内・山行記録の見頃に合わせた）。base は、何も選ばないときの 10/3 */
const FALL_AT: Record<string, { list: FallDate[]; base: Fall }> = {
  alps: { list: FALLS, base: 1 },
  // 会社の案内と 2026 年の記録：9 月下旬〜10 月上旬が千畳敷の見頃、10/13 には葉が落ち、初雪は 10 月中旬
  kisokoma: { base: 1, list: [
    { label: '秋山（9月中旬・草もみじ）', short: '9/16〜 草もみじ', note: 'チングルマの葉が赤くなり、カールの草から色づき始める', def: { month: 9, day: 16, crowd: 0.8 } },
    { label: '秋山（10月上旬・紅葉）', short: '10/3〜 千畳敷の見頃', note: 'ナナカマドの赤とダケカンバの黄がカールを染める。休日のロープウェイは長い列', def: {} },
    { label: '秋山（10月中旬・初雪のころ）', short: '10/16〜 中腹の見頃', note: 'カールの葉は落ち、ロープウェイの途中の森が見頃。稜線には初雪', def: { month: 10, day: 16, crowd: 0.5 } },
    { label: '晩秋（11月上旬・冬のはじめ）', short: '11/1〜 うっすら雪', note: '小屋の多くが閉まる。朝の岩と道は凍る', def: { month: 11, day: 1, crowd: 0.2, icy: true } },
  ] },
  // 稜線は 9 月下旬、堰堤広場〜赤岳鉱泉〜行者小屋は 10 月上旬、美濃戸のカラマツは 10 月下旬〜11 月中旬（記録と小屋の案内）。2026 年の初冠雪は 10 月 28 日
  akadake: { base: 1, list: [
    { label: '秋山（9月下旬・稜線の紅葉）', short: '9/26〜 稜線の見頃', note: '稜線のウラシマツツジとナナカマドが赤く、ダケカンバが黄色くなり始める', def: { month: 9, day: 26, crowd: 0.8 } },
    { label: '秋山（10月上旬・紅葉）', short: '10/4〜 赤岳鉱泉の見頃', note: '赤岳鉱泉と行者小屋のまわりのダケカンバが金色。朝は氷点下になる', def: { month: 10, day: 4 } },
    { label: '秋山（10月下旬・カラマツ）', short: '10/24〜 美濃戸のカラマツ', note: '美濃戸のカラマツが金色。稜線は葉が落ち、初雪が来るころ', def: { month: 10, day: 24, crowd: 0.45, icy: true } },
    { label: '晩秋（11月上旬・冬のはじめ）', short: '11/2〜 稜線の小屋じまい', note: '稜線の小屋が閉まる。朝の橋と階段は凍る。赤岳鉱泉は開いている', def: { month: 11, day: 2, crowd: 0.25, icy: true } },
  ] },
  tanigawa: { base: 1, list: [
    { label: '秋山（9月下旬・色づき始め）', short: '9/28〜 稜線の色づき', note: '山頂のまわりの草もみじと、低い木の赤が始まる', def: { month: 9, day: 28 } },
    { label: '秋山（10月上旬・紅葉）', short: '10/3〜 稜線の見頃', note: '肩の小屋のまわりが見頃。ロープウェイは混む', def: {} },
    { label: '秋山（10月中旬・紅葉）', short: '10/14〜 天神平の見頃', note: '天神尾根から天神平が見頃。稜線は葉が落ち始める', def: { month: 10, day: 14 } },
    { label: '秋山（10月下旬・紅葉は中腹へ）', short: '10/25〜 中腹の見頃', note: '稜線は葉が落ち、西黒尾根の下のブナが見頃', def: { month: 10, day: 25, crowd: 0.55 } },
  ] },
  fuji: { base: 1, list: [
    { label: '秋（9月下旬・閉山中）', short: '9/20〜 五合目の色づき', note: '五合目のカラマツとダケカンバが色づき始める', def: { month: 9, day: 20 } },
    { label: '秋（10月上旬・閉山中）', short: '10/3〜 五合目の見頃', note: '五合目のまわりが見頃に入る', def: {} },
    { label: '秋（10月中旬・閉山中）', short: '10/15〜 森の見頃', note: '見頃は五合目の下の森へ下りる。山頂は一日じゅう氷点下の日もある', def: { month: 10, day: 15, crowd: 0.03 } },
  ] },
  tanzawa: { base: 0, list: [
    { label: '秋（10月上旬）', short: '10/3〜 まだ緑', note: '涼しくなり歩きやすい。葉はまだ緑が多い', def: {} },
    { label: '秋（10月下旬・山頂の紅葉）', short: '10/20〜 山頂の見頃', note: '塔ノ岳や丹沢山の山頂のまわりが色づく', def: { month: 10, day: 20 } },
    { label: '秋（11月上旬・紅葉）', short: '11/8〜 中腹の見頃', note: '1,000 m のあたりのブナとカエデが見頃', def: { month: 11, day: 8, crowd: 0.9 } },
    { label: '晩秋（11月下旬・ふもとの紅葉）', short: '11/24〜 ふもとの見頃', note: '1,000 m より上は葉が落ち、大倉尾根の下が見頃', def: { month: 11, day: 24, crowd: 0.8 } },
  ] },
  takao: { base: 0, list: [
    { label: '秋（10月上旬）', short: '10/3〜 まだ緑', note: '涼しくなり歩きやすい。葉はまだ緑', def: {} },
    { label: '秋（11月上旬・色づき始め）', short: '11/8〜 色づき始め', note: '山頂のカエデから色づき始める', def: { month: 11, day: 8 } },
    { label: '秋（11月下旬・紅葉）', short: '11/22〜 紅葉の見頃', note: 'カエデの見頃。休日は一年でいちばん混み、ケーブルカーも並ぶ', def: { month: 11, day: 22, crowd: 1.3 } },
    { label: '晩秋（12月上旬・紅葉の終わり）', short: '12/3〜 ふもとの見頃', note: 'ふもとのカエデが最後の見頃。朝は霜がおりる', def: { month: 12, day: 3, crowd: 1.1 } },
  ] },
};
export const fallsOf = (region: string): { list: FallDate[]; base: Fall } => FALL_AT[region] ?? FALL_AT.alps;
export const withFall = (se: SeasonDef, f: Fall | undefined, region = 'alps'): SeasonDef => {
  const q = fallsOf(region), x = f === undefined || f === q.base ? undefined : q.list[f];
  return se.id === 'autumn' && x ? { ...se, ...x.def, label: x.label } : se;
};

/** 決まった日付にする（本物の天気で、選んだ日を歩くとき） */
export type OnDate = { month: number; day: number };
export const withDate = (se: SeasonDef, on: OnDate | undefined): SeasonDef => (on ? { ...se, ...on, label: `${se.label.replace(/（.*/, '')}（${on.month}月${on.day}日）` } : se);
/** その日付に近い「秋の日付」 */
export const fallOfDate = (m: number, d: number, region = 'alps'): Fall => {
  const q = fallsOf(region), at = (f: FallDate) => dayOfYear(f.def.month ?? 10, f.def.day ?? 3), x = dayOfYear(m, d);
  return q.list.reduce((best, f, i) => (Math.abs(at(f) - x) < Math.abs(at(q.list[best]) - x) ? i : best), 0 as number) as Fall;
};

const sm = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/** 秋の進み：0 が見頃、+1 で 12 日後。1〜3 月は、前の秋の続き */
const fallP = (doy: number, y: number, later: number) => ((doy < 80 ? doy + 365 : doy) - (273 + (2300 - y) / 50 + Math.max(0, 1200 - y) / 40 + later)) / 12;
/**
 * 木の葉の秋の進み具合。turn：色づき 0〜1、drop：散った割合 0〜1。y は標高（山域のずれを足したもの）、later は遅れる日数（カラマツは 12 日ほど遅い）。
 * 見頃は 2,300 m で 9 月 30 日、50 m 下がるごとに 1 日おそい。1,200 m より下はさらに遅い（高尾山は 11 月下旬）。日数は目安
 */
export function fallAt(se: Pick<SeasonDef, 'month' | 'day'>, y: number, later = 0): { turn: number; drop: number } {
  const doy = dayOfYear(se.month, se.day);
  if (doy >= 80 && doy < 200) return { turn: 0, drop: 0 };
  const p = fallP(doy, y, later);
  return { turn: sm(-1.4, -0.1, p), drop: sm(0.7, 1.7, p) };
}
/** 芽が開き始める日（年の初めからの日数）：300 m で 4 月 14 日、100 m 上がるごとに 2.3 日おそい（推定） */
export const budDay = (y: number) => 104 + ((y - 300) / 100) * 2.3;
/**
 * 落葉樹の葉の一年。leaf：葉の量 0〜1（芽吹きから散るまで）、young：若葉の色 0〜1、turn：色づき 0〜1。
 * spring・fall は、雪の多い山域で春を遅く・秋を早くする標高のずれ、early・later はその木の早さ・遅さ（日）
 */
export function leafAt(se: Pick<SeasonDef, 'month' | 'day'>, y: number, o: { spring?: number; fall?: number; early?: number; later?: number } = {}): { leaf: number; young: number; turn: number } {
  const doy = dayOfYear(se.month, se.day), n = doy - (budDay(y + (o.spring ?? 0)) - (o.early ?? 0)), f = fallAt(se, y + (o.fall ?? 0), o.later);
  return { leaf: clamp((n + 6) / 16, 0, 1) * (1 - f.drop), young: 1 - clamp((n - 14) / 16, 0, 1), turn: f.turn };
}
/** 草の一年：green は芽ぶいた割合、turn は草もみじ、dead は枯れ草の色 */
export function grassAt(se: Pick<SeasonDef, 'month' | 'day'>, y: number, shift = 0): { green: number; turn: number; dead: number } {
  const doy = dayOfYear(se.month, se.day), p = fallP(doy, y + shift * 0.5, -5);
  if (doy >= 80 && doy < 200) return { green: sm(-5, 25, doy - budDay(y + shift * 0.6)), turn: 0, dead: 0 };
  return { green: 1, turn: sm(-1.4, -0.1, p), dead: sm(1.7, 4.5, p) };
}
/** 残雪の色：5 月は白く、7 月は土ぼこりで灰色（推定）。冬は白 */
export function snowTone(doy: number): [number, number, number] {
  const T: [number, number, number, number][] = [[121, 236, 240, 248], [166, 214, 214, 210], [196, 196, 194, 186]];
  if (doy <= 121 || doy > 280) return [236, 240, 248];
  if (doy >= 196) return [196, 194, 186];
  const i = doy < 166 ? 0 : 1, a = T[i], b = T[i + 1], k = (doy - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((n) => a[n] + (b[n] - a[n]) * k) as [number, number, number];
}

export const SEASON_ORDER: SeasonId[] = ['spring', 'rainy', 'summer', 'autumn', 'winter'];

const DAYS_BEFORE = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
export const dayOfYear = (month: number, day: number) => DAYS_BEFORE[month - 1] + day;

/** 日付の表示（day は出発日からの日数） */
export function dateText(season: SeasonDef, dayIndex: number): string {
  let doy = dayOfYear(season.month, season.day) + dayIndex;
  if (doy > 365) doy -= 365;
  let m = 12;
  for (let i = 11; i >= 0; i--) if (doy > DAYS_BEFORE[i]) { m = i + 1; break; }
  return `${m}月${doy - DAYS_BEFORE[m - 1]}日`;
}

export const LAT = 36.33, LON = 137.68;
const RAD = Math.PI / 180;

/**
 * 太陽の高度・方位（度）。hour は日本時間。方位は北 0°・東 90°。
 * 簡易式（誤差は数分程度）。at は見る所（なければ北アルプス）
 */
export function sunPosition(doy: number, hour: number, at: { lat: number; lon: number } = { lat: LAT, lon: LON }): { elev: number; azim: number } {
  const g = ((2 * Math.PI) / 365) * (doy - 1 + (hour - 12) / 24);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tst = hour * 60 + eqt + 4 * at.lon - 60 * 9; // 真太陽時（分）
  const ha = (tst / 4 - 180) * RAD;
  const lat = at.lat * RAD;
  const cosZ = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const zen = Math.acos(clamp(cosZ, -1, 1));
  let az = Math.acos(clamp((Math.sin(lat) * Math.cos(zen) - Math.sin(decl)) / (Math.cos(lat) * Math.sin(zen) || 1e-6), -1, 1)) / RAD;
  az = ha > 0 ? (az + 180) % 360 : (540 - az) % 360;
  return { elev: 90 - zen / RAD, azim: az };
}

/** 日の出・日の入り（時）。y は標高：高い所ほど地平線が低く見え、3,000 m で 7〜9 分早い（山にさえぎられる分は shade.ts） */
export function sunTimes(doy: number, y = 0, at?: { lat: number; lon: number }): { rise: number; set: number } {
  const low = -(0.83 + 0.0293 * Math.sqrt(Math.max(0, y)));
  let rise = 6, set = 18;
  for (let h = 2; h < 12; h += 1 / 60) if (sunPosition(doy, h, at).elev > low) { rise = h; break; }
  for (let h = 22; h > 12; h -= 1 / 60) if (sunPosition(doy, h, at).elev > low) { set = h; break; }
  return { rise, set };
}

/** 明るさ 0（夜）〜1（昼）。太陽高度から（薄明を含む） */
export function daylight(elev: number): number {
  return clamp((elev + 7) / 13, 0, 1);
}

/**
 * 標高 2000 m の月平均気温（°C）と、1,000 m 上がるごとに下がる気温。
 * 気象庁の記録（2022〜26 年。松本・富士山頂・上空の観測）との差が、春〜秋でおおむね ±1.5℃ になる値。10 月はじめの富士山頂だけ約 2℃ 低い
 */
const MONTH_T2000 = [-8, -8, -4, 3.5, 8.5, 12.5, 16.5, 18, 13.5, 7.5, 1.5, -5], LAPSE = 5.6;
/** 一日の気温差の半分（°C）：高い所ほど小さい */
export const dayRange = (elev: number) => (elev < 1600 ? 4.5 : elev < 2500 ? 4.5 - 1.3 * (elev - 1600) / 900 : Math.max(2.6, 3.2 - 0.6 * (elev - 2500) / 500));

/** 一日の平均気温（°C） */
export function baseMean(doy: number, elev: number): number {
  // 月の中ごろの値を線形にならす（年をまたいでつなぐ）
  const m = (((doy - 15) / 30.4167) % 12 + 12) % 12, i = Math.floor(m), f = m - i;
  const mean = MONTH_T2000[i] * (1 - f) + MONTH_T2000[(i + 1) % 12] * f;
  return mean - (LAPSE * (elev - 2000)) / 1000;
}
/** 気温（°C）：月平均 + 日変化。日の出前が最も低く、14 時ごろ最も高い */
export const baseTemp = (doy: number, hour: number, elev: number): number => baseMean(doy, elev) + dayRange(elev) * Math.cos((2 * Math.PI * (hour - 14)) / 24);
