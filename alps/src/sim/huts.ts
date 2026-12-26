// 山小屋の設備（宿泊・テント場・水・売店・充電・風呂・診療所・冬期小屋）。
// 設備があることを公式サイトや山の情報サイトで確かめられたものは verified に入れ、それ以外は「ゲーム上の設定」として扱う。
// 実在の小屋の料金・時刻・決まり・名物は入れない（指示書 11-1）。料金はどの小屋も同じゲームの値。
// 営業期間は、本人の希望で実物の月日に合わせた（hutopen.ts。2026 年の例）。画面には「各小屋の公式サイトで確認してください」と出す

import { PRACTICE } from './practice.ts';
import type { FujiRoute } from './fujirules.ts';
import { openOn, type OpenDate } from './hutopen.ts';
import type { RegionId } from './regions.ts';
import type { SeasonDef } from './season.ts';

export type Facility = 'lodge' | 'tent' | 'water' | 'shop' | 'meal' | 'charge' | 'bath' | 'clinic' | 'winterRoom' | 'signal' | 'cafe';

export interface HutInfo {
  name: string;
  /** 1 泊 2 食（円、ゲームの値）。なければ泊まれない */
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
  /** 風呂 */
  bath?: string;
  /** お風呂のある月（書かなければ、開いている間はいつも） */
  bathMonths?: [number, number];
  /** 夏の診療所 */
  clinic?: string;
  /** 冬期小屋（1 泊、円） */
  winterRoom?: number;
  /** 携帯電話の電波（小屋の前） */
  signal: boolean;
  cafe?: string;
  /** 富士山：小屋のあるルート（開山期間に合わせる） */
  trail?: FujiRoute[];
  /** 確かめられた項目 */
  verified: Facility[];
  note?: string;
  /** はじめて着いたときに出す注意書き */
  arrive?: string;
  /** 休憩だけの小屋 */
  restOnly?: boolean;
}

/** 料金（円）：どの小屋も同じ、ゲームの値 */
const RIDGE_WATER = 200, LODGE = 15000, MEAL = 1200, TENT = 2000, WINTER_ROOM = 1000;

export const HUTS: HutInfo[] = [
  {
    name: '燕山荘', lodge: LODGE, cap: 600, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL,
    charge: 'guest', signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'tent', 'charge', 'cafe'],
  },
  {
    name: '合戦小屋', water: RIDGE_WATER, shop: true, meal: MEAL, signal: true, restOnly: true,
    verified: [], note: '宿泊はできない休憩小屋（ゲーム上の設定）',
  },
  { name: '大天荘', lodge: LODGE, cap: 200, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL, signal: true, verified: ['lodge', 'tent'] },
  { name: '大天井ヒュッテ', lodge: LODGE, cap: 60, water: RIDGE_WATER, shop: true, signal: false, verified: ['lodge'] },
  { name: 'ヒュッテ西岳', lodge: LODGE, cap: 80, tent: { price: TENT }, water: RIDGE_WATER, shop: true, signal: true, verified: ['lodge'] },
  {
    name: '槍ヶ岳山荘', lodge: LODGE, cap: 650, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL,
    clinic: '夏山のあいだだけ（ゲーム上の設定）', winterRoom: WINTER_ROOM, signal: true, cafe: '飲み物と軽食',
    verified: ['lodge', 'tent', 'winterRoom', 'clinic', 'signal'],
    note: 'テント場は小屋の南に約 40 張。満杯のときは殺生小屋のテント場へ',
  },
  { name: '殺生小屋', lodge: LODGE, cap: 100, tent: { price: TENT }, water: RIDGE_WATER, shop: true, signal: true, verified: ['lodge'] },
  { name: 'ヒュッテ大槍', lodge: LODGE, cap: 80, water: RIDGE_WATER, shop: true, signal: true, verified: ['lodge'] },
  {
    name: '南岳小屋', lodge: LODGE, cap: 100, tent: { price: TENT }, water: RIDGE_WATER, shop: true, signal: true,
    verified: ['lodge'], note: '大キレットの手前の最後の小屋',
  },
  {
    name: '北穂高小屋', lodge: LODGE, cap: 150, tent: { price: TENT, where: '北穂高岳南稜テント場' }, water: RIDGE_WATER, shop: true, meal: MEAL,
    signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'tent'], note: '北穂高岳の山頂まで約 10 分',
  },
  {
    name: '穂高岳山荘', lodge: LODGE, cap: 280, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL, winterRoom: WINTER_ROOM,
    signal: true, verified: ['lodge', 'signal'],
  },
  { name: '涸沢小屋', lodge: LODGE, cap: 300, tent: { price: TENT, where: '涸沢テント場' }, water: 0, shop: true, meal: MEAL, signal: true, verified: ['lodge'] },
  { name: '涸沢ヒュッテ', lodge: LODGE, /* 定員は公式の 140 人（指示書 18-10） */ cap: 140, tent: { price: TENT, where: '涸沢テント場' }, water: 0, shop: true, meal: MEAL, signal: true, cafe: '飲み物と軽食', verified: ['lodge'] },
  {
    name: '槍沢ロッヂ', lodge: LODGE, cap: 200, tent: { price: TENT, where: 'ババ平テント場' }, water: 0, shop: true, meal: MEAL,
    bath: '夕方', signal: false, verified: ['lodge', 'bath'],
  },
  { name: '横尾山荘', lodge: LODGE, cap: 250, tent: { price: TENT, where: '横尾キャンプ場' }, water: 0, shop: true, meal: MEAL, bath: '夕方', signal: false, verified: ['lodge'] },
  { name: '徳澤園', lodge: LODGE, cap: 120, tent: { price: TENT, where: '徳沢キャンプ場' }, water: 0, shop: true, meal: MEAL, bath: '夕方', signal: false, cafe: '飲み物と軽食', verified: ['lodge'] },
  { name: '徳沢ロッヂ', lodge: LODGE, cap: 80, water: 0, shop: true, meal: MEAL, bath: '夕方', signal: false, verified: ['lodge'] },
  { name: '常念小屋', lodge: LODGE, cap: 200, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL, signal: true, verified: ['lodge'] },
  { name: '蝶ヶ岳ヒュッテ', lodge: LODGE, cap: 200, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL, signal: true, verified: ['lodge'] },
  { name: '大滝山荘', lodge: LODGE, cap: 40, tent: { price: TENT }, water: RIDGE_WATER, shop: false, signal: true, verified: [] },
  { name: '岳沢小屋', lodge: LODGE, cap: 100, tent: { price: TENT }, water: 0, shop: true, meal: MEAL, signal: false, verified: ['lodge'] },
  { name: '西穂山荘', lodge: LODGE, cap: 150, tent: { price: TENT }, water: RIDGE_WATER, shop: true, meal: MEAL, signal: true, verified: [] },
  { name: '焼岳小屋', lodge: LODGE, cap: 25, water: RIDGE_WATER, shop: true, signal: true, verified: [], note: '中尾峠のそばの小さな小屋。水は貴重（ゲーム上の設定）' },
  { name: '徳本峠小屋', lodge: LODGE, cap: 30, tent: { price: TENT }, water: RIDGE_WATER, shop: true, signal: false, verified: [], note: '昔からの峠越えの道に建つ小さな小屋' },
  { name: '岩魚留小屋', water: 0, shop: false, signal: false, restOnly: true, verified: [], note: 'ゲームでは泊まれない建物（ゲーム上の設定）' },
  { name: '双六小屋', lodge: LODGE, cap: 200, tent: { price: TENT }, water: 0, shop: true, meal: MEAL, signal: false, verified: [] },
  { name: '三俣山荘', lodge: LODGE, cap: 100, tent: { price: TENT }, water: 0, shop: true, meal: MEAL, signal: false, verified: [] },
  { name: '鏡平山荘', lodge: LODGE, cap: 100, water: 0, shop: true, meal: MEAL, signal: false, verified: [] },
  { name: '槍平小屋', lodge: LODGE, cap: 100, tent: { price: TENT }, water: 0, shop: true, meal: MEAL, signal: false, verified: [] },
  { name: '黒部五郎小舎', lodge: LODGE, cap: 100, tent: { price: TENT }, water: 0, shop: true, meal: MEAL, signal: false, verified: [] },
  { name: '雲ノ平山荘', lodge: LODGE, cap: 70, tent: { price: TENT, where: '雲ノ平キャンプ場' }, water: RIDGE_WATER, shop: true, meal: MEAL, signal: false, verified: [], note: '雨水を使う高原の小屋（ゲーム上の設定）' },
  { name: '水晶小屋', lodge: LODGE, cap: 30, water: RIDGE_WATER, shop: true, signal: false, verified: [], note: '小さな稜線の小屋。水は貴重（ゲーム上の設定）' },
  { name: '晴嵐荘', lodge: LODGE, cap: 50, water: 0, shop: true, bath: '夕方（温泉）', signal: false, verified: [] },
  {
    name: '湯俣山荘', water: 0, shop: false, signal: false, restOnly: true, verified: [],
    note: 'ゲームでは泊まれない建物（ゲーム上の設定）',
  },
  { name: 'ワサビ平小屋', lodge: LODGE, cap: 100, tent: { price: TENT }, water: 0, shop: true, signal: false, verified: [] },
];

const byName = new Map(HUTS.map((h) => [h.name, h]));
export const hutInfo = (name: string): HutInfo | undefined => byName.get(name) ?? PRACTICE.flatMap((r) => r.huts).find((h) => h.name === name);

/**
 * 小屋に人がいるか（泊まる・買う・食べるができるか）。小屋ごとの営業期間（hutopen.ts）と、その日の日付で決める。
 * day は出発の日からの日数。高尾・丹沢は一年中、期間のわからない小屋は冬山のあいだだけ無人
 */
export const hutStaffed = (region: RegionId, se: OpenDate, h?: HutInfo, day = 0): boolean => openOn(region, se, h, day);

/** 診療所で手当てを受けられるか：夏山のあいだだけ（ゲームの決まり） */
export const clinicOpen = (h: HutInfo, se: Pick<SeasonDef, 'id'>) => !!h.clinic && se.id === 'summer';

export const PARK_RULE = '中部山岳国立公園では、決められたテント場以外でのキャンプは禁止（命を守るための緊急のビバークを除く）';

/** その月にお風呂に入れるか */
export const bathOpen = (h: HutInfo, month: number): h is HutInfo & { bath: string } => !!h.bath && (!h.bathMonths || (month >= h.bathMonths[0] && month <= h.bathMonths[1]));
