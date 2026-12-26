// 登山家としての記録：経験値と登山家レベル・勲章・特殊スキル・コネ・登った山。主人公を替えても引き継ぐ
import { clamp } from './noise.ts';
import { COURSES, PEAKS, courseById, courseLevel, coursesOf, peakDef, type Course } from './mountains.ts';
import type { SeasonId } from './season.ts';
import type { PlayMode } from './state.ts';
import type { StayStyle } from './gear.ts';
import type { Fitness } from './body.ts';
import type { TechId } from './offcourse.ts';

// ---------------------------------------------------------------- 1 回の山行のまとめ（終わったときに作る）

export type Outcome = 'full' | 'retreat' | 'rescued' | 'dead';

export interface TripSummary {
  courseId: string | null;
  outcome: Outcome;
  /** 立った山頂（目標以外も） */
  summits: string[];
  season: SeasonId;
  play: PlayMode;
  nights: { where: string; style: StayStyle }[];
  /** 歩いていた時間（時間）とコースタイム */
  walkHours: number;
  ct: number | null;
  /** 下りた時刻（時）と日数 */
  endClock: number;
  days: number;
  slips: number;
  slides: number;
  rockHits: number;
  maxKg: number;
  /** ヘルメット必携の区間にいた秒数と、かぶっていなかった秒数 */
  zoneT: number;
  helmetBad: number;
  /** 通った難所 */
  zones: string[];
  animals: string[];
  /** 追い払った動物 */
  repelled: string[];
  guarded?: boolean;
  koyari?: { down?: boolean; dance?: boolean };
  /** 驚かせてしまった保護動物 */
  disturbed: number;
  greeted: number;
  /** 困っている人に手を貸した回数（昔の呼び出しにはない） */
  helped?: number;
  /** 道をゆずった回数と、トイレの協力金を払った回数の合計 */
  manner?: number;
  photos: number;
  /** ご来光を見た山頂 */
  sunrise: string | null;
  /** 雲海・ブロッケン現象を写真に撮った */
  shots?: { sea?: boolean; brocken?: boolean };
  charaId: string;
  hazard: number;
  party: number;
  /** 歩いた経験（m）と、傷めた高山植物の上を歩いた距離（m）。昔の呼び出しにはない */
  exp?: Partial<Record<TechId, number>>;
  plants?: number;
  /** 決めた時刻を守って引き返した・連絡しないまま泊まらなかった小屋 */
  turnKept?: boolean;
  noshow?: string[];
}

// ---------------------------------------------------------------- 勲章

export type MedalId =
  | 'first' | 'yari' | 'okuho' | 'hyaku' | 'm3000' | 'kiretto' | 'jandarm' | 'omote' | 'yariho' | 'goraiko' | 'unkai' | 'brocken' | 'raicho' | 'bear' | 'bearguard'
  | 'winter' | 'noslip' | 'retreat' | 'huts' | 'tent' | 'early' | 'fast' | 'photo' | 'greet' | 'helmet' | 'bokka' | 'family' | 'rescue' | 'flora' | 'helper' | 'manner' | 'samaritan' | 'rock' | 'koyari';

export interface MedalDef {
  id: MedalId;
  name: string;
  icon: string;
  how: string;
  xp: number;
}

export const MEDALS: MedalDef[] = [
  { id: 'first', name: '初登頂', icon: '🥉', how: '山頂に立って、無事に下山する', xp: 60 },
  { id: 'yari', name: '槍の穂先', icon: '🗡️', how: '槍ヶ岳に登頂して下山する', xp: 120 },
  { id: 'okuho', name: '日本第三位の頂', icon: '🏔️', how: '奥穂高岳に登頂して下山する', xp: 120 },
  { id: 'm3000', name: '3000 m 峰 5 座', icon: '⛰️', how: '標高 3,000 m を超える山を 5 つ登る', xp: 150 },
  { id: 'hyaku', name: '百名山ハンター', icon: '📕', how: 'この地域の日本百名山（槍・奥穂・常念・鷲羽・焼岳）をすべて登る', xp: 200 },
  { id: 'kiretto', name: '大キレット踏破', icon: '⚔️', how: '南岳〜北穂高岳の大キレットを越えて下山する', xp: 200 },
  { id: 'jandarm', name: 'ジャンダルム越え', icon: '🛡️', how: '西穂高岳〜奥穂高岳の岩稜を越えて下山する', xp: 250 },
  { id: 'rock', name: '岩登り', icon: '🧗', how: '小槍に登り、懸垂下降で下りて、無事に下山する（槍ヶ岳山荘に泊まり、ガイドと登る）', xp: 90 },
  { id: 'koyari', name: '小槍のアルペン踊り', icon: '💃', how: '小槍の頂上でアルペン踊りをして、無事に下山する（ゲームのお遊びです。実際の小槍はロープとガイドが要ります）', xp: 220 },
  { id: 'omote', name: '表銀座 縦走', icon: '🌉', how: '表銀座コースを完登する', xp: 150 },
  { id: 'yariho', name: '槍・穂高 完全縦走', icon: '👑', how: '槍・穂高 完全縦走を完登する', xp: 400 },
  { id: 'goraiko', name: 'ご来光', icon: '🌅', how: '山頂や稜線、小屋の前で日の出を迎える', xp: 80 },
  { id: 'unkai', name: '雲海', icon: '🌊', how: '雲海を写真に撮って下山する（雨やガスのあと、晴れて風の弱い朝に出やすい）', xp: 60 },
  { id: 'brocken', name: 'ブロッケン現象', icon: '🌈', how: '自分の影のまわりの虹の輪を写真に撮って下山する（低い太陽を背に、谷側に霧があるとき）', xp: 100 },
  { id: 'raicho', name: 'ライチョウとの出会い', icon: '🐦', how: 'ライチョウに会う', xp: 30 },
  { id: 'bear', name: 'クマを追い払った', icon: '🐻', how: 'クマを撃退して、無事に下山する', xp: 80 },
  { id: 'bearguard', name: '防御姿勢で耐えた', icon: '🛡', how: 'クマに襲われたとき、うつ伏せで顔と頭を守り、無事に下山する', xp: 60 },
  { id: 'winter', name: '冬山', icon: '❄️', how: '冬山で山頂に立ち、無事に下山する', xp: 200 },
  { id: 'noslip', name: '無事故', icon: '🍀', how: '★3 以上のコースを、つまずき・滑落・落石なしで完登する', xp: 100 },
  { id: 'retreat', name: '撤退の勇気', icon: '🚩', how: '山頂をあきらめて無事に下山する。または、荒れる予報を見て出発を見送る', xp: 50 },
  { id: 'huts', name: '小屋めぐり', icon: '🏠', how: '5 つの山小屋に泊まる', xp: 80 },
  { id: 'tent', name: 'テント泊', icon: '⛺', how: 'テント場で泊まって下山する', xp: 50 },
  { id: 'early', name: '早出早着', icon: '🕒', how: '午後 3 時より前に下山する（山頂のあるコース）', xp: 40 },
  { id: 'fast', name: '健脚', icon: '💨', how: '歩いた時間がコースタイムの 8 割以下で完登する', xp: 80 },
  { id: 'photo', name: '山岳写真家', icon: '📷', how: '写真を 10 枚撮る', xp: 50 },
  { id: 'greet', name: 'あいさつ名人', icon: '👋', how: 'すれ違う人とあわせて 30 回あいさつする', xp: 40 },
  { id: 'helmet', name: '安全第一', icon: '🪖', how: 'ヘルメット必携の区間を、ずっとかぶって通る', xp: 60 },
  { id: 'bokka', name: '歩荷', icon: '🎒', how: '20 kg 以上を背負って下山する', xp: 60 },
  { id: 'family', name: '親子登山', icon: '👶', how: '赤ちゃんを背負って山頂に立ち、下山する', xp: 100 },
  { id: 'rescue', name: '生還', icon: '🚁', how: '救助されて生きて帰る', xp: 30 },
  { id: 'flora', name: '花を守る人', icon: '🌼', how: '2,500 m を超える山を、高山植物を踏まずに登って下山する', xp: 40 },
  { id: 'helper', name: '手を貸す人', icon: '🤝', how: '山で困っている人に声をかけて、手を貸す', xp: 40 },
  { id: 'manner', name: 'ゆずり合い', icon: '🙇', how: '登ってくる人に道をゆずる（立ち止まって待つ）か、トイレの協力金を払う。あわせて 15 回', xp: 60 },
  { id: 'samaritan', name: '山の助け合い', icon: '🌟', how: '困っている人に、あわせて 10 回手を貸す', xp: 120 },
];

export const medalDef = (id: MedalId) => MEDALS.find((m) => m.id === id)!;

// ---------------------------------------------------------------- 特殊スキル（登山家レベル・勲章で覚え、枠の数だけつける）

export type SpecialId =
  | 'navi' | 'forecast' | 'cook' | 'survival' | 'veteran' | 'rockwalk' | 'bearwise' | 'acclimate' | 'ironlegs' | 'photographer' | 'charm' | 'nightowl';

export interface SpecialDef {
  id: SpecialId;
  name: string;
  icon: string;
  note: string;
  /** 覚える条件 */
  level?: number;
  medal?: MedalId;
}

export const SPECIALS: SpecialDef[] = [
  { id: 'navi', name: '読図', icon: '🧭', note: '地図とコンパスで道迷いしにくい', level: 3 },
  { id: 'forecast', name: '観天望気', icon: '☁️', note: '雲の形で天気の崩れを前もって知る', level: 5 },
  { id: 'cook', name: '山ごはん名人', icon: '🍳', note: 'ごはんで戻る元気 1.4 倍', medal: 'huts' },
  { id: 'survival', name: '野営術', icon: '🔥', note: 'ビバーク・テントで冷えにくい', medal: 'tent' },
  { id: 'veteran', name: '山慣れ', icon: '🥾', note: '休むと早く回復・高山病になりにくい', level: 9 },
  { id: 'rockwalk', name: '岩稜歩き', icon: '🧗', note: '岩場・クサリ・ハシゴで滑りにくい（-30%）', medal: 'kiretto' },
  { id: 'bearwise', name: '野生の勘', icon: '🐾', note: '動物の気配に早く気づき、襲われにくい。撃退が決まりやすい', medal: 'bear' },
  { id: 'acclimate', name: '高所順応', icon: '🫁', note: '高山病になりにくい（半分）', medal: 'm3000' },
  { id: 'ironlegs', name: '鉄の脚', icon: '🦿', note: '疲れにくく、少し速い', level: 15 },
  { id: 'photographer', name: '写真家の目', icon: '🖼️', note: '写真で得る経験値が 2 倍', medal: 'photo' },
  { id: 'charm', name: '人たらし', icon: '😊', note: 'あいさつで元気が出る・小屋が 1 割安い', medal: 'greet' },
  { id: 'nightowl', name: '夜目', icon: '🌙', note: 'ヘッドランプの電池が 2 倍もつ・暗くても滑りにくい', medal: 'goraiko' },
];

export const specialDef = (id: SpecialId) => SPECIALS.find((s) => s.id === id)!;

/** つけられる特殊スキルの数 */
export const skillSlots = (level: number) => (level >= 20 ? 4 : level >= 12 ? 3 : level >= 6 ? 2 : level >= 2 ? 1 : 0);

// ---------------------------------------------------------------- コネ（人とのつながり）

export type ConnId = 'hut' | 'rescue' | 'hunter' | 'photo' | 'bokka' | 'guide' | 'weather';

export interface ConnDef {
  id: ConnId;
  name: string;
  icon: string;
  how: string;
  perk: string;
}

export const CONNS: ConnDef[] = [
  { id: 'hut', name: '山小屋の主人', icon: '🏠', how: '山小屋に 3 回泊まる', perk: '小屋の宿泊が 15% 安い' },
  { id: 'rescue', name: '山岳救助隊', icon: '🚁', how: '登山家レベル 8、救助されて生還する、または困っている人に 5 回手を貸す', perk: '救助が早く来る・救助の費用が半分' },
  { id: 'hunter', name: '猟友会', icon: '🦌', how: 'クマを追い払う', perk: '猟銃（威嚇射撃）を持てる・クマ撃退スプレーが半額' },
  { id: 'photo', name: '山岳写真家', icon: '📷', how: '勲章「山岳写真家」', perk: '一眼カメラ・三脚を 1 kg 軽いものに替えてくれる' },
  { id: 'bokka', name: '歩荷さん', icon: '🎒', how: '勲章「歩荷」', perk: '小屋で買う水・食べ物が半額' },
  { id: 'guide', name: '山岳ガイド協会', icon: '🧭', how: '登山家レベル 10', perk: 'コースの解放に要るレベルが 2 下がる' },
  { id: 'weather', name: '気象予報士', icon: '🌦️', how: '勲章「冬山」、または登山家レベル 12', perk: '天気の崩れを前もって教えてくれる' },
];

export const connDef = (id: ConnId) => CONNS.find((c) => c.id === id)!;

// ---------------------------------------------------------------- 記録

export interface CareerSave {
  xp: number;
  medals: Partial<Record<MedalId, number>>;
  /** 覚えた特殊スキルと、つけているもの */
  skills: SpecialId[];
  equip: SpecialId[];
  conns: ConnId[];
  /** 登った山（名前 → 回数） */
  climbed: Record<string, number>;
  /** コースの記録（完登・撤退の回数、いちばん短い歩行時間） */
  courses: Record<string, { full: number; retreat: number; best?: number }>;
  /** 泊まった小屋 */
  huts: string[];
  hutNights: number;
  trips: number;
  dist: number;
  up: number;
  photos: number;
  greeted: number;
  /** 歩いた経験（m）：歩行・岩稜・雪上・読図・バランス。昔の記録にはない（0 とみなす） */
  exp?: Partial<Record<TechId, number>>;
  /** 手を貸した回数。昔の記録にはない */
  helped?: number;
  /** 道をゆずった・協力金を払った回数。昔の記録にはない */
  manner?: number;
  /** 傷めた高山植物の上を歩いた距離の合計（m）。昔の記録にはない */
  plants?: number;
  /** 決めた時刻を守って引き返した回数・連絡しないまま泊まらなかった小屋。昔の記録にはない */
  turnKept?: number;
  noshow?: string[];
  /** 荒れる予報を見て出発を見送った回数。昔の記録にはない */
  waited?: number;
}

export const emptyCareer = (): CareerSave => ({
  xp: 0, medals: {}, skills: [], equip: [], conns: [], climbed: {}, courses: {}, huts: [], hutNights: 0, trips: 0, dist: 0, up: 0, photos: 0, greeted: 0,
});

// ---------------------------------------------------------------- 登山家レベル

/** レベル L から L+1 に上がるのに要る経験値 */
export const xpStep = (L: number) => Math.round(120 + 60 * L ** 1.3);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let L = 1, left = xp;
  while (L < 40 && left >= xpStep(L)) { left -= xpStep(L); L++; }
  return { level: L, into: left, need: xpStep(L) };
}

const TITLES: [number, string][] = [
  [1, 'ハイカー見習い'], [3, 'ハイカー'], [5, '山歩き'], [8, '岳人'], [11, '縦走の達人'], [14, '岩稜の人'], [18, 'アルピニスト'], [22, '山の主'], [26, '山の神'],
];
export const levelTitle = (L: number) => [...TITLES].reverse().find(([l]) => L >= l)![1];

// ---------------------------------------------------------------- 解放

export function courseLock(cr: CareerSave, c: Course): string | null {
  const L = levelOf(cr.xp).level;
  const need = Math.max(1, c.unlock.level - (cr.conns.includes('guide') ? 2 : 0));
  const miss: string[] = [];
  if (L < need) miss.push(`登山家レベル ${need}`);
  for (const id of c.unlock.courses ?? []) {
    const r = cr.courses[id];
    if (!r || r.full + r.retreat < 1) miss.push(`「${courseById(id)?.name.replace(/（.*/, '') ?? id}」を下山`);
  }
  return miss.length ? miss.join('・') : null;
}

/** 自分でコースを決めるのは、少し慣れてから */
export const CUSTOM_LEVEL = 3;

// ---------------------------------------------------------------- 特殊スキル・コネの効き目

/** 体の数字に、つけている特殊スキルとコネを入れる */
export function applyCareer(f: Fitness, cr: CareerSave | null): Fitness {
  if (!cr) return f;
  f.climbLevel = levelOf(cr.xp ?? 0).level;
  f.exp = { ...(cr.exp ?? {}) };
  const skills = new Set<string>(f.skills ?? []);
  for (const id of cr.equip) {
    if (!cr.skills.includes(id)) continue;
    skills.add(id);
    if (id === 'acclimate') f.altMul = (f.altMul ?? 1) * 0.5;
    if (id === 'ironlegs') { f.fatigueKJ *= 1.12; f.speedMul = (f.speedMul ?? 1) * 1.03; }
    if (id === 'rockwalk') f.rockSlipMul = 0.7;
    if (id === 'nightowl') { f.lampMul = 2; f.nightSlipMul = 0.8; }
    if (id === 'bearwise') { f.animalMul = Math.min(f.animalMul ?? 1, 0.4); f.repelBonus = 0.15; }
    if (id === 'charm') { f.hutMul = (f.hutMul ?? 1) * 0.9; f.greetMul = 2; }
    if (id === 'photographer') f.photoMul = 2;
    if (id === 'cook') f.foodMul = Math.max(f.foodMul ?? 1, 1.4);
  }
  for (const c of cr.conns) {
    if (c === 'hut') f.hutMul = (f.hutMul ?? 1) * 0.85;
    if (c === 'rescue') f.rescueMul = 0.6;
    if (c === 'bokka') f.buyMul = 0.5;
    if (c === 'photo') f.camKgMinus = 1;
    if (c === 'weather') skills.add('forecast');
  }
  f.skills = [...skills];
  f.conns = [...cr.conns];
  return f;
}

// ---------------------------------------------------------------- 山行を終えたとき

const STAR_XP = [0, 60, 100, 160, 240, 340];
const SEASON_XP: Record<string, number> = { summer: 1, rainy: 1.2, autumn: 1.1, spring: 1.3, winter: 1.8 };
const PLAY_XP: Record<string, number> = { real: 1, nofatigue: 0.7, fast: 0.5 };

export interface CareerResult {
  xp: number;
  lines: string[];
  levelBefore: number;
  levelAfter: number;
  medals: MedalId[];
  skills: SpecialId[];
  conns: ConnId[];
  newPeaks: string[];
  courses: Course[];
}

const safe = (o: Outcome) => o === 'full' || o === 'retreat';

/** 荒れる予報を見て、出発を見送った（13-7）。初めてなら勲章「撤退の勇気」 */
export function waitOut(cr: CareerSave): boolean {
  cr.waited = (cr.waited ?? 0) + 1;
  if (cr.medals.retreat) return false;
  cr.medals.retreat = Date.now();
  cr.xp += medalDef('retreat').xp;
  return true;
}

/** 山行の結果を記録に入れて、経験値・勲章・スキル・コネ・解放を返す */
export function settleCareer(cr: CareerSave, t: TripSummary, levelUpMsg = true): CareerResult {
  const before = levelOf(cr.xp).level;
  const lockedBefore = [...COURSES, ...coursesOf('kisokoma')].filter((c) => courseLock(cr, c));
  const lines: string[] = [];
  let xp = 0;
  const course = t.courseId ? courseById(t.courseId) ?? null : null;
  const mul = (SEASON_XP[t.season] ?? 1) * (PLAY_XP[t.play] ?? 1);
  cr.trips++;
  cr.greeted += t.greeted;
  if (t.manner) { cr.manner = (cr.manner ?? 0) + t.manner; const v = 5 * Math.min(6, t.manner); xp += v; lines.push(`山のマナー（ゆずり合い・トイレの協力金 ${t.manner} 回）：+${v}`); }
  if (t.helped) { cr.helped = (cr.helped ?? 0) + t.helped; const v = 15 * Math.min(5, t.helped); xp += v; lines.push(`困っている人に手を貸した（${t.helped} 回）：+${v}`); }
  cr.photos += t.photos;
  // 経験は、倒れた山行では残らない
  if (t.exp && t.outcome !== 'dead') {
    const e = (cr.exp ??= {});
    for (const [k, m] of Object.entries(t.exp) as [TechId, number][]) e[k] = Math.round((e[k] ?? 0) + m);
  }
  if (t.plants) cr.plants = Math.round((cr.plants ?? 0) + t.plants);
  for (const n of t.nights) if (n.style === 'hut') { cr.hutNights++; if (!cr.huts.includes(n.where)) cr.huts.push(n.where); }
  for (const h of t.noshow ?? []) { (cr.noshow ??= []).push(h); lines.push(`${h}に、連絡しないまま泊まらなかった（手帳に残る）`); }
  const newPeaks: string[] = [];
  if (safe(t.outcome)) {
    // コース
    const base = course ? STAR_XP[course.stars] : 100;
    const rec = course ? (cr.courses[course.id] ??= { full: 0, retreat: 0 }) : null;
    const first = rec ? rec.full + rec.retreat === 0 : false;
    if (t.outcome === 'full') {
      // 同じコースは、歩くたびに少しずつ減る（2 回目は 0.8 倍、3 回目からは 0.6 倍）
      const again = rec ? rec.full : 0;
      const k = first ? 1.5 : again >= 2 ? 0.6 : 0.8;
      const v = base * k;
      xp += v;
      lines.push(`${course ? `${course.name.replace(/（.*/, '')}（★${course.stars}）を完登` : '下山'}：+${Math.round(v)}${first ? '（はじめて ×1.5）' : `（${again + 1} 回目 ×${k}）`}`);
      if (rec) {
        rec.full++;
        if (t.walkHours > 0 && (!rec.best || t.walkHours < rec.best)) rec.best = t.walkHours;
      }
    } else {
      const v = base * 0.35;
      xp += v;
      lines.push(`撤退して無事に下山：+${Math.round(v)}（無事に下りるのがいちばん大事）`);
      if (rec) rec.retreat++;
      if (t.turnKept) {
        xp += 40; cr.turnKept = (cr.turnKept ?? 0) + 1;
        lines.push('決めた時刻を守って引き返した。よい判断：+40');
      }
    }
    // 山頂（ひとつ 1 回ずつ。はじめての山は 2 倍）
    for (const name of new Set(t.summits)) {
      const pd = peakDef(name);
      const alt = pd?.alt ?? 2500;
      const firstPeak = !cr.climbed[name];
      const v = Math.max(15, (alt - 2000) / 10) * (firstPeak ? 1.5 : 0.5);
      xp += v;
      cr.climbed[name] = (cr.climbed[name] ?? 0) + 1;
      if (firstPeak) newPeaks.push(name);
      lines.push(`${name}（${alt.toLocaleString()} m）${firstPeak ? 'はじめての登頂' : '登頂'}：+${Math.round(v)}`);
    }
    if (t.nights.length) { const v = 25 * t.nights.length; xp += v; lines.push(`山中 ${t.nights.length} 泊：+${v}`); }
  } else if (t.outcome === 'rescued') {
    xp += 20;
    lines.push('救助されて生還：+20（記録には残らない）');
  }
  if (t.photos) { const v = Math.min(10, t.photos) * 5; xp += v; lines.push(`写真 ${t.photos} 枚：+${v}`); }
  xp *= mul;
  if (mul !== 1) lines.push(`季節・遊び方：×${mul.toFixed(2)}`);

  // 勲章
  const has = (id: MedalId) => !!cr.medals[id];
  const got: MedalId[] = [];
  const give = (id: MedalId, ok: boolean) => { if (ok && !has(id)) { cr.medals[id] = Date.now(); got.push(id); } };
  const ok = safe(t.outcome);
  const sm = new Set(t.summits);
  give('first', ok && sm.size > 0);
  give('yari', ok && sm.has('槍ヶ岳'));
  give('okuho', ok && sm.has('奥穂高岳'));
  give('m3000', PEAKS.filter((p) => p.alt >= 3000 && cr.climbed[p.name]).length >= 5);
  give('hyaku', PEAKS.filter((p) => p.rank === '百名山').every((p) => cr.climbed[p.name]));
  give('kiretto', ok && t.zones.includes('大キレット'));
  give('jandarm', ok && t.zones.includes('ジャンダルム'));
  give('rock', ok && !!t.koyari?.down);
  give('koyari', ok && !!t.koyari?.dance && !!t.koyari.down);
  give('omote', t.outcome === 'full' && t.courseId === 'omote');
  give('yariho', t.outcome === 'full' && t.courseId === 'yariho');
  give('goraiko', !!t.sunrise);
  give('unkai', ok && !!t.shots?.sea);
  give('brocken', ok && !!t.shots?.brocken);
  give('raicho', t.animals.includes('ライチョウ'));
  give('bear', ok && t.repelled.includes('クマ'));
  give('bearguard', ok && !!t.guarded);
  give('winter', ok && t.season === 'winter' && sm.size > 0);
  give('noslip', t.outcome === 'full' && !!course && course.stars >= 3 && t.slips + t.slides + t.rockHits === 0);
  give('retreat', t.outcome === 'retreat' && !!course && course.summits.length > 0);
  give('huts', cr.huts.length >= 5);
  give('tent', ok && t.nights.some((n) => n.style === 'tent'));
  give('early', ok && sm.size > 0 && t.endClock < 15);
  give('fast', t.outcome === 'full' && !!t.ct && t.walkHours > 0 && t.walkHours <= t.ct * 0.8);
  give('photo', cr.photos >= 10);
  give('greet', cr.greeted >= 30);
  give('helmet', ok && t.zoneT > 60 && t.helmetBad < 5);
  give('bokka', ok && t.maxKg >= 20);
  give('family', ok && t.charaId === 'papa' && sm.size > 0);
  give('rescue', t.outcome === 'rescued');
  give('helper', ok && !!t.helped);
  give('manner', (cr.manner ?? 0) >= 15);
  give('samaritan', (cr.helped ?? 0) >= 10);
  give('flora', ok && t.plants !== undefined && t.plants < 1 && t.summits.some((n) => (peakDef(n)?.alt ?? 0) > 2500));
  for (const id of got) {
    const m = medalDef(id);
    xp += m.xp;
    lines.push(`勲章「${m.name}」：+${m.xp}`);
  }
  if (t.disturbed) { const v = Math.min(xp, 30 * t.disturbed); xp -= v; lines.push(`保護動物を驚かせた：-${Math.round(v)}`); }
  if (t.plants && t.plants >= 6) { const v = Math.min(xp, 20 + Math.min(80, t.plants / 5)); xp -= v; lines.push(`高山植物を傷めた（約 ${Math.round(t.plants)} m）：-${Math.round(v)}`); }
  xp = Math.max(0, Math.round(xp));
  cr.xp += xp;
  const after = levelOf(cr.xp).level;
  if (levelUpMsg && after > before) lines.push(`登山家レベル ${before} → ${after}（${levelTitle(after)}）`);

  // 特殊スキル（覚える）
  const skills: SpecialId[] = [];
  for (const s of SPECIALS) {
    if (cr.skills.includes(s.id)) continue;
    if ((s.level && after >= s.level) || (s.medal && cr.medals[s.medal])) {
      cr.skills.push(s.id);
      skills.push(s.id);
      if (cr.equip.length < skillSlots(after)) cr.equip.push(s.id);
    }
  }
  // コネ
  const conns: ConnId[] = [];
  const addConn = (id: ConnId, cond: boolean) => { if (cond && !cr.conns.includes(id)) { cr.conns.push(id); conns.push(id); } };
  addConn('hut', cr.hutNights >= 3);
  addConn('rescue', after >= 8 || t.outcome === 'rescued' || (cr.helped ?? 0) >= 5);
  addConn('hunter', t.repelled.includes('クマ'));
  addConn('photo', !!cr.medals.photo);
  addConn('bokka', !!cr.medals.bokka);
  addConn('guide', after >= 10);
  addConn('weather', !!cr.medals.winter || after >= 12);
  const courses = lockedBefore.filter((c) => !courseLock(cr, c));
  return { xp, lines, levelBefore: before, levelAfter: after, medals: got, skills, conns, newPeaks, courses };
}

/** 枠の数に合わせてつけ外しする */
export function toggleSkill(cr: CareerSave, id: SpecialId): boolean {
  if (!cr.skills.includes(id)) return false;
  const i = cr.equip.indexOf(id);
  if (i >= 0) { cr.equip.splice(i, 1); return true; }
  if (cr.equip.length >= skillSlots(levelOf(cr.xp).level)) return false;
  cr.equip.push(id);
  return true;
}

/** 昔の記録（下山回数だけ）からはじめる */
export function careerFromOld(clears: number, courses: Record<string, number>): CareerSave {
  const cr = emptyCareer();
  for (const [id, n] of Object.entries(courses)) cr.courses[id] = { full: n, retreat: 0 };
  cr.xp = clamp(clears, 0, 50) * 200;
  return cr;
}

export { courseLevel };
