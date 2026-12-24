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
  /** 積雪：この標高より上に雪（m）。Infinity なら万年雪（雪渓）だけ */
  snowline: number;
  /** 雪の深さ（m）：snowline から 1000 m 上がるごとに増える量 */
  snowPer1000: number;
  /** 稜線の雪が締まって凍っているか（アイゼンが要る） */
  icy: boolean;
  /** 雪渓（万年雪）の大きさ（m、まわりに広げる幅） */
  snowfieldGrow: number;
}

export const SEASONS: Record<SeasonId, SeasonDef> = {
  spring: {
    id: 'spring', label: '残雪期（5月上旬）', month: 5, day: 4, crowd: 0.45,
    note: '稜線や沢にまだ雪が多く、アイゼン・ピッケルが必要',
    snowline: 2050, snowPer1000: 2.2, icy: true, snowfieldGrow: 90,
  },
  rainy: {
    // 関東甲信の梅雨は平年 6 月 7 日ごろから 7 月 19 日ごろまで（気象庁の 1991〜2020 年の平年）
    id: 'rainy', label: '梅雨（6月下旬）', month: 6, day: 25, crowd: 0.35,
    note: '雨が続く。沢の水が増え、雪渓もまだ大きい。雷鳥のひなや、早い花に会える',
    snowline: Infinity, snowPer1000: 0, icy: false, snowfieldGrow: 50,
  },
  summer: {
    id: 'summer', label: '夏山（8月上旬）', month: 8, day: 5, crowd: 1,
    note: 'いちばんにぎわう季節。午後の雷雨と熱中症・脱水に注意。槍沢・涸沢に雪渓が残る',
    snowline: Infinity, snowPer1000: 0, icy: false, snowfieldGrow: 10,
  },
  autumn: {
    id: 'autumn', label: '秋山（10月上旬・紅葉）', month: 10, day: 3, crowd: 0.8,
    note: '紅葉の見ごろ。朝晩は氷点下になることも。日が短い',
    snowline: Infinity, snowPer1000: 0, icy: false, snowfieldGrow: 0,
  },
  winter: {
    id: 'winter', label: '冬山（12月末）', month: 12, day: 30, crowd: 0.12,
    note: '小屋は無人で、冬期小屋かテントに泊まる（ゲームの設定）。深い雪と強い冷え込み。上級者向け',
    snowline: 1050, snowPer1000: 1.6, icy: true, snowfieldGrow: 0,
  },
};

/** 秋の日付（指示書 13-4）。涸沢は 9 月中旬に色づき始め、見頃は 9 月下旬〜10 月上旬。山肌を 1 日に約 50 m ずつ下りる（目安） */
export type Fall = 0 | 1 | 2 | 3;
export const FALLS: { label: string; short: string; note: string; def: Partial<SeasonDef> }[] = [
  { label: '秋山（9月中旬・色づき始め）', short: '9/15〜 色づき始め', note: '高い稜線の草もみじから始まる。ナナカマドとダケカンバはこれから', def: { month: 9, day: 15, crowd: 0.75 } },
  { label: '秋山（10月上旬・紅葉）', short: '10/3〜 涸沢の見頃', note: '標高 2,000〜2,500 m のカールが見頃。週末はとても混む', def: {} },
  { label: '秋山（10月中旬・紅葉は中腹へ）', short: '10/18〜 中腹の見頃', note: '稜線は葉が落ち、1,500〜2,000 m の森が見頃', def: { month: 10, day: 18, crowd: 0.5 } },
  { label: '晩秋（11月上旬・初雪のあと）', short: '11/1〜 上高地のカラマツ', note: '谷のカラマツが金色。稜線はうっすら雪で凍る', def: { month: 11, day: 1, crowd: 0.25, snowline: 2700, snowPer1000: 0.4, icy: true } },
];
export const withFall = (se: SeasonDef, f: Fall | undefined): SeasonDef => (se.id === 'autumn' && f !== undefined && f !== 1 ? { ...se, ...FALLS[f].def, label: FALLS[f].label } : se);

/** 決まった日付にする（本物の天気で、選んだ日を歩くとき） */
export type OnDate = { month: number; day: number };
export const withDate = (se: SeasonDef, on: OnDate | undefined): SeasonDef => (on ? { ...se, ...on, label: `${se.label.replace(/（.*/, '')}（${on.month}月${on.day}日）` } : se);
/** その日付に近い「秋の日付」 */
export const fallOfDate = (m: number, d: number): Fall => { const x = m * 100 + d; return x >= 1028 ? 3 : x >= 1011 ? 2 : x >= 924 ? 1 : 0; };

const sm = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
/**
 * 木の葉の秋の進み具合。turn：色づき 0〜1、drop：散った割合 0〜1。y は標高（山域のずれを足したもの）、later は遅れる日数（カラマツは 12 日ほど遅い）。
 * 見頃は 2,300 m で 9 月 30 日、50 m 下がるごとに 1 日おそい。1,200 m より下はさらに遅い（高尾山は 11 月下旬）。日数は目安
 */
export function fallAt(se: SeasonDef, y: number, later = 0): { turn: number; drop: number } {
  if (se.id !== 'autumn') return { turn: 0, drop: 0 };
  const peak = 273 + (2300 - y) / 50 + Math.max(0, 1200 - y) / 40 + later, p = (dayOfYear(se.month, se.day) - peak) / 12;
  return { turn: sm(-1.4, -0.1, p), drop: sm(0.7, 1.7, p) };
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

/** 気温（°C）：月平均 + 日変化。日の出前が最も低く、14 時ごろ最も高い */
export function baseTemp(doy: number, hour: number, elev: number): number {
  // 月の中ごろの値を線形にならす（年をまたいでつなぐ）
  const m = (((doy - 15) / 30.4167) % 12 + 12) % 12, i = Math.floor(m), f = m - i;
  const mean = MONTH_T2000[i] * (1 - f) + MONTH_T2000[(i + 1) % 12] * f;
  return mean + dayRange(elev) * Math.cos((2 * Math.PI * (hour - 14)) / 24) - (LAPSE * (elev - 2000)) / 1000;
}
