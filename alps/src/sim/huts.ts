// 山小屋の設備（宿泊・テント場・水・売店・充電・風呂・診療所・冬期小屋）と営業期間。
// 公式サイトや山の情報サイトで確かめられたものは verified に入れ、それ以外は「ゲーム上の設定」として扱う。
// 料金はすべて目安。実際の営業期間・料金・予約の要否は各小屋の公式情報で確認すること。

import { PRACTICE } from './practice.ts';

export type Facility = 'lodge' | 'tent' | 'water' | 'shop' | 'meal' | 'charge' | 'bath' | 'clinic' | 'winterRoom' | 'signal' | 'cafe';

export interface HutInfo {
  name: string;
  /** 1 泊 2 食（円、目安）。なければ泊まれない */
  lodge?: number;
  /** 収容人数の目安（混み具合と眠りの質に使う） */
  cap?: number;
  /** テント場 1 人 1 泊（円）。where は小屋から離れているときの名前 */
  tent?: { price: number; where?: string };
  /** 水 1 L（円、0 は水場で無料）。null は売っていない */
  water: number | null;
  shop: boolean;
  /** 軽食・弁当（円） */
  meal?: number;
  /** 充電：guest＝宿泊者のみ、paid＝有料（1 回、円） */
  charge?: 'guest' | number;
  /** 風呂（入れる時間の目安など） */
  bath?: string;
  /** 夏の診療所（期間） */
  clinic?: string;
  /** 冬期小屋（1 泊、円） */
  winterRoom?: number;
  /** 携帯電話の電波（小屋の前） */
  signal: boolean;
  cafe?: string;
  /** 営業期間 [開始月, 日, 終了月, 日] */
  open: [number, number, number, number];
  /** 期間外の特別営業（年末年始など） */
  extraOpen?: { from: [number, number]; to: [number, number]; note: string };
  /** 確かめられた項目 */
  verified: Facility[];
  note?: string;
  /** 休憩だけの小屋 */
  restOnly?: boolean;
}

const RIDGE_WATER = 200;

export const HUTS: HutInfo[] = [
  {
    name: '燕山荘', lodge: 16000, cap: 600, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1300,
    charge: 'guest', signal: true, cafe: '喫茶室（ケーキ・コーヒー）', open: [4, 25, 11, 23],
    extraOpen: { from: [12, 24], to: [1, 3], note: '年末年始営業（予約制）' },
    verified: ['lodge', 'tent', 'charge', 'cafe'],
    note: '館内のコンセントは宿泊者のみ。モバイルバッテリーの充電は屋外で',
  },
  {
    name: '合戦小屋', water: RIDGE_WATER, shop: true, meal: 900, signal: true, open: [4, 25, 11, 23], restOnly: true,
    verified: [], note: '宿泊はできない休憩小屋（ゲーム上の設定）。夏はスイカが名物',
  },
  { name: '大天荘', lodge: 15500, cap: 200, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1200, signal: true, open: [6, 20, 10, 20], verified: ['lodge', 'tent'] },
  { name: '大天井ヒュッテ', lodge: 14000, cap: 60, water: RIDGE_WATER, shop: true, signal: false, open: [7, 15, 10, 10], verified: ['lodge'] },
  { name: 'ヒュッテ西岳', lodge: 15000, cap: 80, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, signal: true, open: [7, 1, 10, 10], verified: ['lodge'] },
  {
    name: '槍ヶ岳山荘', lodge: 17000, cap: 650, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1300,
    clinic: '7月20日〜8月20日ごろ（大学の医師ボランティア）', winterRoom: 1000, signal: true, cafe: 'カフェ（槍を見上げて）',
    open: [4, 25, 11, 3], verified: ['lodge', 'tent', 'winterRoom', 'clinic', 'signal'],
    note: 'テント場は小屋の南に約 40 張。満杯のときは殺生ヒュッテのテント場へ',
  },
  { name: '殺生ヒュッテ', lodge: 15000, cap: 100, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, signal: true, open: [7, 1, 10, 15], verified: ['lodge'] },
  { name: 'ヒュッテ大槍', lodge: 15500, cap: 80, water: RIDGE_WATER, shop: true, signal: true, open: [7, 1, 10, 15], verified: ['lodge'] },
  {
    name: '南岳小屋', lodge: 16000, cap: 100, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, signal: true,
    open: [7, 11, 10, 11], verified: ['lodge'], note: '2026 年は 7/11〜10/11 の予約制。大キレットの手前の最後の小屋',
  },
  {
    name: '北穂高小屋', lodge: 16500, cap: 150, tent: { price: 2000, where: '北穂高岳南稜テント場' }, water: RIDGE_WATER, shop: true, meal: 1200,
    signal: true, cafe: '展望テラス', open: [4, 27, 11, 3], verified: ['lodge', 'tent'], note: '北穂高岳の山頂まで約 10 分',
  },
  {
    name: '穂高岳山荘', lodge: 16500, cap: 280, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1200, winterRoom: 1000,
    signal: true, open: [4, 27, 11, 3], verified: ['lodge', 'signal'], note: '小屋の一部で無料 Wi-Fi',
  },
  { name: '涸沢小屋', lodge: 16000, cap: 300, tent: { price: 2000, where: '涸沢テント場' }, water: 0, shop: true, meal: 1200, signal: true, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '涸沢ヒュッテ', lodge: 16000, cap: 400, tent: { price: 2000, where: '涸沢テント場' }, water: 0, shop: true, meal: 1200, signal: true, cafe: '売店（おでん・ビール）', open: [4, 27, 11, 3], verified: ['lodge'] },
  {
    name: '槍沢ロッヂ', lodge: 15000, cap: 200, tent: { price: 2000, where: 'ババ平テント場' }, water: 0, shop: true, meal: 1100,
    bath: '15:00〜17:00（石けん・シャンプーは使えない）', signal: false, open: [4, 27, 11, 3], verified: ['lodge', 'bath'],
  },
  { name: '横尾山荘', lodge: 15000, cap: 250, tent: { price: 2000, where: '横尾キャンプ場' }, water: 0, shop: true, meal: 1100, bath: '夕方', signal: false, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '徳澤園', lodge: 16000, cap: 120, tent: { price: 2000, where: '徳沢キャンプ場' }, water: 0, shop: true, meal: 1200, bath: '夕方', signal: false, cafe: 'ソフトクリーム', open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '徳沢ロッヂ', lodge: 16000, cap: 80, water: 0, shop: true, meal: 1200, bath: '夕方', signal: false, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '常念小屋', lodge: 15500, cap: 200, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1200, signal: true, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '蝶ヶ岳ヒュッテ', lodge: 15500, cap: 200, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1200, signal: true, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '大滝山荘', lodge: 12000, cap: 40, water: RIDGE_WATER, shop: false, signal: true, open: [7, 15, 9, 15], verified: [] },
  { name: '岳沢小屋', lodge: 15000, cap: 100, tent: { price: 2000 }, water: 0, shop: true, meal: 1200, signal: false, open: [4, 27, 11, 3], verified: ['lodge'] },
  { name: '西穂山荘', lodge: 15000, cap: 150, tent: { price: 2000 }, water: RIDGE_WATER, shop: true, meal: 1100, signal: true, open: [1, 1, 12, 31], verified: [], note: '冬も営業（ゲーム上の設定）' },
  { name: '双六小屋', lodge: 15500, cap: 200, tent: { price: 2000 }, water: 0, shop: true, meal: 1200, signal: false, open: [7, 1, 10, 20], verified: [] },
  { name: '三俣山荘', lodge: 15500, cap: 100, tent: { price: 2000 }, water: 0, shop: true, meal: 1200, signal: false, open: [7, 1, 10, 15], verified: [] },
  { name: '鏡平山荘', lodge: 15500, cap: 100, water: 0, shop: true, meal: 1200, signal: false, open: [7, 1, 10, 15], verified: [] },
  { name: '槍平小屋', lodge: 15000, cap: 100, tent: { price: 2000 }, water: 0, shop: true, meal: 1100, signal: false, open: [7, 1, 10, 15], verified: [] },
  // 以下 5 軒は営業期間・料金とも、確かめられていないゲーム上の設定（目安）
  { name: '黒部五郎小舎', lodge: 15500, cap: 100, tent: { price: 2000 }, water: 0, shop: true, meal: 1200, signal: false, open: [7, 1, 10, 10], verified: [] },
  { name: '雲ノ平山荘', lodge: 16000, cap: 70, tent: { price: 2000, where: '雲ノ平キャンプ場' }, water: RIDGE_WATER, shop: true, meal: 1200, signal: false, open: [7, 1, 9, 30], verified: [], note: '雨水を使う高原の小屋（ゲーム上の設定）' },
  { name: '水晶小屋', lodge: 15500, cap: 30, water: RIDGE_WATER, shop: true, signal: false, open: [7, 1, 9, 30], verified: [], note: '小さな稜線の小屋。水は貴重（ゲーム上の設定）' },
  { name: '晴嵐荘', lodge: 13000, cap: 50, water: 0, shop: true, bath: '湯俣温泉の内湯', signal: false, open: [7, 1, 10, 15], verified: [] },
  {
    name: '湯俣山荘', water: 0, shop: false, signal: false, open: [7, 1, 10, 15], restOnly: true, verified: [],
    note: '長く休業していると言われる建物。ゲームでは泊まれない（営業していれば要見直し）',
  },
  { name: 'ワサビ平小屋', lodge: 14000, cap: 100, tent: { price: 2000 }, water: 0, shop: true, signal: false, open: [7, 1, 10, 20], verified: [] },
];

const byName = new Map(HUTS.map((h) => [h.name, h]));
export const hutInfo = (name: string): HutInfo | undefined => byName.get(name) ?? PRACTICE.flatMap((r) => r.huts).find((h) => h.name === name);

const md = (m: number, d: number) => m * 100 + d;

/** その日に営業しているか（期間外でも冬期小屋は使える） */
export function hutOpen(h: HutInfo, month: number, day: number): boolean {
  const v = md(month, day);
  const [m1, d1, m2, d2] = h.open;
  if (v >= md(m1, d1) && v <= md(m2, d2)) return true;
  if (h.extraOpen) {
    const a = md(...h.extraOpen.from), b = md(...h.extraOpen.to);
    if (a <= b ? v >= a && v <= b : v >= a || v <= b) return true;
  }
  return false;
}

export const openText = (h: HutInfo) => `${h.open[0]}/${h.open[1]}〜${h.open[2]}/${h.open[3]}${h.extraOpen ? `・${h.extraOpen.note}` : ''}`;

/** 夏の診療所が開いているか（槍ヶ岳山荘の目安：7/20〜8/20） */
export const clinicOpen = (h: HutInfo, month: number, day: number) => !!h.clinic && md(month, day) >= md(7, 20) && md(month, day) <= md(8, 20);

export const PARK_RULE = '中部山岳国立公園では、決められたテント場以外でのキャンプは禁止（命を守るための緊急のビバークを除く）';
