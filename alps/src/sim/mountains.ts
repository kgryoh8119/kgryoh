// 山とコース。ゴールはいつも下山口（登山口・ロープウェイの駅）。山頂は途中の目標で、無事に下りるまでが登山
import { placeByName, type Place, type Terrain } from './terrain.ts';
import type { StayStyle } from './gear.ts';
import { PRACTICE } from './practice.ts';
import type { RegionId } from './regions.ts';

/** 山（地図の山頂）。標高は公式の数字（地形データの高さとは少し違う） */
export interface PeakDef {
  name: string;
  alt: number;
  /** 日本百名山・二百名山 */
  rank?: '百名山' | '二百名山';
  area: string;
  note: string;
}

export const PEAKS: PeakDef[] = [
  { name: '燕岳', alt: 2763, rank: '二百名山', area: '常念山脈', note: '白い花崗岩とイルカ岩。「北アルプスの女王」' },
  { name: '大天井岳', alt: 2922, rank: '二百名山', area: '常念山脈', note: '表銀座・パノラマ銀座の分かれ道にそびえる' },
  { name: '東天井岳', alt: 2814, area: '常念山脈', note: '大天井岳と常念岳のあいだ' },
  { name: '横通岳', alt: 2767, area: '常念山脈', note: '常念乗越の北' },
  { name: '常念岳', alt: 2857, rank: '百名山', area: '常念山脈', note: '安曇野から見えるピラミッド。槍・穂高の大展望' },
  { name: '有明山', alt: 2268, rank: '二百名山', area: '常念山脈', note: '安曇野の側に独立してそびえる、信濃富士と呼ばれる山。中房温泉から急な登り' },
  { name: '鍋冠山', alt: 2194, area: '常念山脈', note: '大滝山から東へのびる尾根の、林に囲まれた静かな頂' },
  { name: '蝶槍', alt: 2664, area: '常念山脈', note: '蝶ヶ岳の北のとがった岩峰' },
  { name: '蝶ヶ岳', alt: 2677, area: '常念山脈', note: 'なだらかな稜線から穂高の大パノラマ' },
  { name: '大滝山', alt: 2616, area: '常念山脈', note: '蝶ヶ岳の南の静かな山' },
  { name: '西岳', alt: 2758, area: '表銀座', note: '東鎌尾根の入り口' },
  { name: '赤岩岳', alt: 2769, area: '表銀座', note: '西岳の北' },
  { name: '槍ヶ岳', alt: 3180, rank: '百名山', area: '槍・穂高', note: '日本の山のシンボル。最後はハシゴとクサリの穂先' },
  { name: '大喰岳', alt: 3101, area: '槍・穂高', note: '日本で 10 番目に高い山' },
  { name: '中岳', alt: 3084, area: '槍・穂高', note: '槍と南岳のあいだ' },
  { name: '南岳', alt: 3033, area: '槍・穂高', note: '大キレットの北の入り口' },
  { name: '北穂高岳', alt: 3106, area: '槍・穂高', note: '頂上直下に北穂高小屋。大キレットの南の出口' },
  { name: '涸沢岳', alt: 3110, area: '槍・穂高', note: '穂高岳山荘の北の岩峰' },
  { name: '奥穂高岳', alt: 3190, rank: '百名山', area: '槍・穂高', note: '日本で 3 番目に高い山（穂高岳）' },
  { name: '前穂高岳', alt: 3090, area: '槍・穂高', note: '上高地から見上げる岩峰。重太郎新道の急登' },
  { name: 'ジャンダルム', alt: 3163, area: '槍・穂高', note: '奥穂と西穂のあいだの岩の衛兵。一般登山道で最難関' },
  { name: '西穂高岳', alt: 2909, area: '西穂', note: '独標から先は岩稜の連続' },
  { name: '西穂独標', alt: 2701, area: '西穂', note: 'ロープウェイから日帰りできる岩の頂' },
  { name: '西穂丸山', alt: 2452, area: '西穂', note: '西穂山荘から 30 分ほどの、なだらかな丸い頂。笠ヶ岳や焼岳が見える' },
  { name: '焼岳', alt: 2455, rank: '百名山', area: '上高地の南', note: '山頂の近くで今も噴気の上がる活火山。道が通じているのは北峰。大正 4 年の噴火で梓川をせき止め、大正池を作った。登る前に噴火警戒レベルを確かめる' },
  { name: '霞沢岳', alt: 2646, rank: '二百名山', area: '上高地の南', note: '徳本峠から尾根をたどる静かな山。穂高を正面から見られる' },
  { name: '樅沢岳', alt: 2755, area: '裏銀座', note: '双六小屋の上。西鎌尾根の入り口' },
  { name: '弓折岳', alt: 2592, area: '裏銀座', note: '鏡平から稜線に出たところ' },
  { name: '鷲羽岳', alt: 2924, rank: '百名山', area: '裏銀座', note: '黒部川の源流。鷲羽池を抱く' },
  { name: 'ワリモ岳', alt: 2888, area: '裏銀座', note: '鷲羽岳と水晶岳のあいだ' },
];

/** 山の定義。練習の山（practice.ts）も引ける。PEAKS は北アルプスだけ（勲章の条件に使う） */
export const peakDef = (name: string): PeakDef | undefined => PEAKS.find((p) => p.name === name) ?? PRACTICE.flatMap((r) => r.peaks).find((p) => p.name === name);

export type CourseKind = 'ピストン' | '縦走' | '周回';
export type CourseLevel = '初級' | '中級' | '上級';

export interface Course {
  id: string;
  name: string;
  kind: CourseKind;
  /** むずかしさ ★1〜5 */
  stars: 1 | 2 | 3 | 4 | 5;
  /** 立ち寄る地点の名前。最初は登山口、最後は下山口 */
  stops: string[];
  /** 目指す山頂（ここに立って無事に下りると「完登」） */
  summits: string[];
  /** おすすめの泊まり方・泊数・出発時刻 */
  stay: StayStyle;
  nights: number;
  start: number;
  plan: string;
  /**
   * 冬の行程。冬は日が短く（12 月末の日の出 7 時・日の入り 16 時半ごろ）、雪で夏の 1.7 倍ほどかかり、小屋は無人（ゲームの決まり）。
   * 明るくなってから出て、15 時までに泊まる所（テント場・冬期小屋）に着くように泊数を増やした。
   * turnBack はその日の泊まる所に着いていなければ引き返す時刻。hard は途中に泊まれる所がなく、それでも 1 日が長くなる区間（冬は上級者向けと示す）
   */
  winter?: { stay: StayStyle; nights: number; start: number; turnBack: number; plan: string; hard?: string;
    /** turnBack を「山頂を出る時刻」として案内する日帰りの山の、わけ */
    leave?: string };
  /**
   * 残雪期（5 月上旬）に上級者向けと示すコース。行程と判定は変えず、計画の画面で理由を示し、
   * turnBack 時を過ぎたら知らせ、難しい区間の手前の小屋（back.at）で引き返す案内を出す
   */
  spring?: { hard: string; turnBack: number; back: { at: string; to: string; why: string } };
  /** 夏のほかは、どの季節もこの行程（富士山の開山期の外） */
  off?: { stay: StayStyle; nights: number; start: number; turnBack: number; plan: string; hard: string };
  note: string;
  /** ヘルメット必携の区間がある・あった方がいい */
  helmet?: 'required' | 'recommended';
  /** 解放の条件：登山家レベルと、先に下りておくコース */
  unlock: { level: number; courses?: string[] };
  area: string;
  /** 練習の山のコース：何の練習になるか */
  purpose?: string;
  /** ボッカ（荷物運び）の練習：from で kg の水を背負い、to で小屋に届ける（bokka.ts） */
  bokka?: { from: string; to: string; kg: number };
  /** 練習の山のコース：公表されている標準の時間（分、休憩なし）・距離（km）。to があればその地点まで（片道）。legs は時間の分かっている区間（はじめから順に、分）。テストでゲームのコースタイムと比べる */
  std?: { min: number; km?: number; src: string; to?: string; down?: number; legs?: number[]; /** 公表の時間に入っている、歩く以外の時間（あれば、短いほうの検査はしない） */ incl?: string };
}

export const courseLevel = (c: Course): CourseLevel => (c.stars <= 2 ? '初級' : c.stars === 3 ? '中級' : '上級');

const NAKA = '中房温泉（燕岳登山口）';
const KAMI = '上高地バスターミナル';
const TAISHO = '大正池バス停';
const ICHI = '一ノ沢登山口';
const MITA = '三股登山口';
const SHIN = '新穂高温泉';
const NISHI = '西穂高口駅（新穂高ロープウェイ）';

export const COURSES: Course[] = [
  {
    id: 'maruyama', name: '西穂丸山（ロープウェイから往復）', kind: 'ピストン', stars: 1, area: '西穂',
    stops: [NISHI, '西穂山荘', '西穂丸山', '西穂山荘', NISHI], summits: ['西穂丸山'],
    stay: 'day', nights: 0, start: 9, plan: '日帰り（往復 2 時間ほど）',
    winter: { stay: 'day', nights: 0, start: 7, turnBack: 13, plan: '冬も日帰り（明るいうちに往復）' },
    note: 'チュートリアルのコース。ロープウェイの駅から樹林を登って西穂山荘へ、その先のなだらかな丸い頂まで', unlock: { level: 1 },
  },
  {
    id: 'kamikochi', name: '上高地・徳沢（上高地から往復）', kind: 'ピストン', stars: 1, area: '上高地',
    stops: [KAMI, '明神', '徳澤園', '明神', KAMI], summits: [],
    stay: 'day', nights: 0, start: 7, plan: '日帰り',
    winter: { stay: 'day', nights: 0, start: 7, turnBack: 13, plan: '冬も日帰り（明るいうちに往復）' },
    note: '梓川沿いの平らな道。穂高を見上げながら歩く練習。山頂はない', unlock: { level: 1 },
  },
  {
    id: 'taisho', name: '大正池〜河童橋（自然研究路）', kind: '縦走', stars: 1, area: '上高地',
    stops: [TAISHO, '田代池', '田代橋', '河童橋', KAMI], summits: [],
    stay: 'day', nights: 0, start: 7, plan: '日帰り（片道 1 時間ほど）',
    winter: { stay: 'day', nights: 0, start: 8, turnBack: 13, plan: '冬も日帰り（明るいうちに）' },
    note: '焼岳と穂高の映る大正池から、田代湿原を通って河童橋へ。ほとんど平らな散策の道。朝の風のない時間がいちばんよく映る。山頂はない', unlock: { level: 1 },
  },
  {
    id: 'enzan', name: '燕岳（中房温泉から往復）', kind: 'ピストン', stars: 2, area: '常念山脈',
    stops: [NAKA, '合戦小屋', '燕山荘', '燕岳', '燕山荘', '合戦小屋', NAKA], summits: ['燕岳'],
    stay: 'hut', nights: 1, start: 5.5, plan: '1泊2日（健脚なら日帰り）',
    winter: { stay: 'hut', nights: 1, start: 7, turnBack: 13, plan: '1泊2日：燕山荘' },
    note: '北アルプス三大急登の合戦尾根を登り、白い花崗岩の燕岳へ。燕山荘から槍ヶ岳がよく見える', unlock: { level: 1 },
  },
  {
    id: 'nishiho', name: '西穂独標（ロープウェイから往復）', kind: 'ピストン', stars: 2, area: '西穂', helmet: 'recommended',
    stops: [NISHI, '西穂山荘', '西穂独標', '西穂山荘', NISHI], summits: ['西穂独標'],
    stay: 'day', nights: 0, start: 8, plan: '日帰り',
    winter: { stay: 'day', nights: 0, start: 7, turnBack: 13, plan: '冬も日帰り（明るいうちに往復）' },
    note: 'ロープウェイで標高 2,156 m まで。独標の手前は岩場で、ヘルメットがあると安心', unlock: { level: 1 },
  },
  {
    id: 'chogatake', name: '蝶ヶ岳（上高地→長塀尾根→三股）', kind: '縦走', stars: 2, area: '常念山脈',
    stops: [KAMI, '徳澤園', '長塀山', '蝶ヶ岳', '蝶ヶ岳ヒュッテ', MITA], summits: ['蝶ヶ岳'],
    stay: 'hut', nights: 1, start: 6, plan: '1泊2日',
    winter: { stay: 'tent', nights: 2, start: 7, turnBack: 13, plan: '2泊3日：徳澤園→蝶ヶ岳ヒュッテ（テント・冬期小屋に泊まる）' },
    note: '徳沢から樹林の長塀尾根を登ると、目の前に穂高・槍の大パノラマ。東の三股へ下る', unlock: { level: 2 },
  },
  {
    id: 'jonen', name: '常念岳（一ノ沢から往復）', kind: 'ピストン', stars: 3, area: '常念山脈',
    stops: [ICHI, '常念小屋', '常念岳', '常念小屋', ICHI], summits: ['常念岳'],
    stay: 'hut', nights: 1, start: 5.5, plan: '1泊2日',
    winter: { stay: 'tent', nights: 1, start: 7, turnBack: 13, plan: '1泊2日：常念小屋（テント・冬期小屋に泊まる）' },
    note: '沢沿いを常念乗越へ。山頂までは大きな岩の積み重なった急な登り', unlock: { level: 3 },
  },
  {
    id: 'karasawa', name: '涸沢・北穂高岳（上高地から往復）', kind: 'ピストン', stars: 3, area: '槍・穂高', helmet: 'recommended',
    stops: [KAMI, '徳澤園', '横尾山荘', '涸沢ヒュッテ', '北穂高小屋', '北穂高岳', '北穂高小屋', '涸沢ヒュッテ', '横尾山荘', KAMI], summits: ['北穂高岳'],
    stay: 'hut', nights: 2, start: 6, plan: '2泊3日',
    winter: { stay: 'tent', nights: 4, start: 7, turnBack: 13, plan: '4泊5日：横尾山荘→涸沢ヒュッテ→北穂高小屋→涸沢ヒュッテ（テント・冬期小屋に泊まる）' },
    note: '屏風岩を見ながら涸沢カールへ。秋は紅葉の名所。北穂の南稜はクサリ場', unlock: { level: 4 },
  },
  {
    id: 'yarisawa', name: '槍ヶ岳（槍沢から往復）', kind: 'ピストン', stars: 3, area: '槍・穂高', helmet: 'required',
    stops: [KAMI, '明神', '徳澤園', '横尾山荘', '槍沢ロッヂ', '槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘', '槍沢ロッヂ', '横尾山荘', KAMI], summits: ['槍ヶ岳'],
    stay: 'hut', nights: 2, start: 6, plan: '2泊3日',
    winter: { stay: 'tent', nights: 3, start: 7, turnBack: 13, plan: '3泊4日：槍沢ロッヂ→槍ヶ岳山荘→槍沢ロッヂ（テント・冬期小屋に泊まる）' },
    note: '梓川沿いの平らな道から槍沢を詰め、最後は穂先の岩場とハシゴ。夏も雪渓が残る', unlock: { level: 4, courses: ['enzan'] },
  },
  {
    id: 'panorama', name: 'パノラマ銀座（燕岳→大天井岳→常念岳→一ノ沢）', kind: '縦走', stars: 3, area: '常念山脈',
    stops: [NAKA, '合戦小屋', '燕山荘', '燕岳', '燕山荘', '大天荘', '大天井岳', '常念小屋', '常念岳', '常念小屋', ICHI], summits: ['燕岳', '大天井岳', '常念岳'],
    stay: 'hut', nights: 2, start: 5.5, plan: '2泊3日',
    winter: { stay: 'tent', nights: 3, start: 7, turnBack: 13, plan: '3泊4日：燕山荘→大天荘→常念小屋（テント・冬期小屋に泊まる）' },
    note: '槍・穂高を横に見ながら常念山脈の稜線を南へ。ライチョウに会いやすい', unlock: { level: 5, courses: ['enzan'] },
  },
  {
    id: 'okuho', name: '奥穂高岳・前穂高岳（涸沢→吊尾根→岳沢）', kind: '周回', stars: 4, area: '槍・穂高', helmet: 'required',
    stops: [KAMI, '徳澤園', '横尾山荘', '涸沢ヒュッテ', '穂高岳山荘', '奥穂高岳', '前穂高岳', '岳沢小屋', KAMI], summits: ['奥穂高岳', '前穂高岳'],
    stay: 'hut', nights: 2, start: 6, plan: '2泊3日',
    winter: { stay: 'tent', nights: 4, start: 7, turnBack: 13, plan: '4泊5日：横尾山荘→涸沢ヒュッテ→穂高岳山荘→岳沢小屋（テント・冬期小屋に泊まる）', hard: '穂高岳山荘から岳沢小屋まで泊まれる所がなく、冬は 1 日が長い（見込み約 12.5 時間）' },
    note: 'ザイテングラートから日本 3 位の奥穂へ。吊尾根で前穂を越え、重太郎新道を岳沢へ下る', unlock: { level: 6, courses: ['karasawa'] },
  },
  {
    id: 'omote', name: '表銀座（燕岳→東鎌尾根→槍ヶ岳→上高地）', kind: '縦走', stars: 4, area: '表銀座', helmet: 'required',
    stops: [NAKA, '合戦小屋', '燕山荘', '燕岳', '燕山荘', '大天荘', 'ヒュッテ西岳', 'ヒュッテ大槍', '槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘', '槍沢ロッヂ', '横尾山荘', KAMI],
    summits: ['燕岳', '槍ヶ岳'],
    stay: 'hut', nights: 3, start: 5.5, plan: '3泊4日',
    winter: { stay: 'tent', nights: 5, start: 7, turnBack: 13, plan: '5泊6日：燕山荘→大天荘→ヒュッテ西岳→槍ヶ岳山荘→槍沢ロッヂ（テント・冬期小屋に泊まる）' },
    note: '槍ヶ岳を正面に見ながら稜線を歩く人気の縦走路。東鎌尾根はハシゴが続く', unlock: { level: 7, courses: ['yarisawa'] },
  },
  {
    id: 'nishikama', name: '西鎌尾根（新穂高→双六→槍ヶ岳→上高地）', kind: '縦走', stars: 4, area: '裏銀座', helmet: 'required',
    stops: [SHIN, 'ワサビ平小屋', '鏡平山荘', '双六小屋', '樅沢岳', '槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘', '槍沢ロッヂ', '横尾山荘', KAMI], summits: ['樅沢岳', '槍ヶ岳'],
    stay: 'hut', nights: 2, start: 5.5, plan: '2泊3日',
    winter: { stay: 'tent', nights: 4, start: 7, turnBack: 13, plan: '4泊5日：ワサビ平小屋→双六小屋→槍ヶ岳山荘→槍沢ロッヂ（テント・冬期小屋に泊まる）' },
    note: '鏡平の池に映る槍・穂高。双六から西鎌尾根を槍へ。岐阜から長野へ山を越える', unlock: { level: 8, courses: ['yarisawa'] },
  },
  {
    id: 'sugoroku', name: '双六岳・三俣蓮華岳（新穂高→鏡平→天空の滑走路）', kind: 'ピストン', stars: 3, area: '裏銀座',
    stops: [SHIN, 'ワサビ平小屋', '鏡平山荘', '双六小屋', '双六岳', '三俣蓮華岳', '双六岳', '双六小屋', '鏡平山荘', SHIN], summits: ['双六岳', '三俣蓮華岳'],
    stay: 'hut', nights: 2, start: 5.5, plan: '2泊3日：双六小屋→鏡平山荘',
    winter: { stay: 'tent', nights: 4, start: 7, turnBack: 13, plan: '4泊5日：ワサビ平小屋→双六小屋→三俣蓮華岳→双六小屋（テント・冬期小屋に泊まる）' },
    spring: { hard: '双六から先は残雪の広い稜線で、ガスに巻かれると道を失いやすい', turnBack: 14, back: { at: '双六小屋', to: '鏡平山荘', why: '双六岳から先は残雪の広い稜線で、道を失いやすい' } },
    note: '双六小屋に泊まり、朝の稜線へ。双六岳の広い台地は、道のまっすぐ先に槍ヶ岳が立ち、「天空の滑走路」と呼ばれる', unlock: { level: 6 },
  },
  {
    id: 'washiba', name: '鷲羽岳（新穂高→双六→三俣→往復）', kind: 'ピストン', stars: 4, area: '裏銀座',
    stops: [SHIN, 'ワサビ平小屋', '鏡平山荘', '双六小屋', '三俣山荘', '鷲羽岳', '三俣山荘', '双六小屋', '鏡平山荘', SHIN], summits: ['鷲羽岳'],
    stay: 'hut', nights: 2, start: 5.5, plan: '2泊3日',
    winter: { stay: 'tent', nights: 4, start: 7, turnBack: 13, plan: '4泊5日：ワサビ平小屋→双六小屋→三俣山荘→双六小屋（テント・冬期小屋に泊まる）' },
    spring: { hard: '双六から先は残雪の急な斜面が続き、滑落が重なりやすい', turnBack: 14, back: { at: '双六小屋', to: '鏡平山荘', why: '三俣・鷲羽岳は残雪の急な斜面が続く' } },
    note: '北アルプスの最奥。黒部川の源流に立つ百名山。長い道のり', unlock: { level: 8 },
  },
  {
    id: 'kiretto', name: '大キレット（槍ヶ岳→南岳→北穂高岳→涸沢）', kind: '周回', stars: 5, area: '槍・穂高', helmet: 'required',
    stops: [KAMI, '徳澤園', '横尾山荘', '槍沢ロッヂ', '槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘', '中岳', '南岳小屋', '大切戸', '北穂高小屋', '北穂高岳', '北穂高小屋', '涸沢ヒュッテ', '横尾山荘', KAMI],
    summits: ['槍ヶ岳', '南岳', '北穂高岳'],
    stay: 'hut', nights: 3, start: 6, plan: '3泊4日',
    winter: { stay: 'tent', nights: 5, start: 7, turnBack: 13, plan: '5泊6日：槍沢ロッヂ→槍ヶ岳山荘→南岳小屋→北穂高小屋→涸沢ヒュッテ（テント・冬期小屋に泊まる）' , hard: '大キレットの岩稜が凍り、滑落が重なりやすい'},
    spring: { hard: '残雪の大キレットは、滑れば止まれない岩と雪の稜線。滑落が重なりやすい', turnBack: 14, back: { at: '南岳小屋', to: '槍ヶ岳山荘', why: '大キレットは岩に雪と氷が残る' } },
    note: '長谷川ピーク・飛騨泣きなど、落ちれば助からない岩場の連続。ヘルメット必携', unlock: { level: 10, courses: ['yarisawa', 'karasawa'] },
  },
  {
    id: 'jandarm', name: 'ジャンダルム（西穂高岳→奥穂高岳→上高地）', kind: '縦走', stars: 5, area: '槍・穂高', helmet: 'required',
    stops: [NISHI, '西穂山荘', '西穂独標', '西穂高岳', 'ジャンダルム', '奥穂高岳', '穂高岳山荘', '涸沢ヒュッテ', '横尾山荘', KAMI],
    summits: ['西穂高岳', 'ジャンダルム', '奥穂高岳'],
    stay: 'hut', nights: 2, start: 5, plan: '2泊3日',
    winter: { stay: 'tent', nights: 3, start: 7, turnBack: 13, plan: '3泊4日：西穂山荘→穂高岳山荘→涸沢ヒュッテ（テント・冬期小屋に泊まる）', hard: '西穂山荘から穂高岳山荘まで泊まれる所がなく、冬は 1 日が長い（見込み約 16.7 時間）。凍った岩稜がいちばん長く続き、滑落が重なりやすい' },
    spring: { hard: '残雪の岩稜がいちばん長く続き、途中に逃げ道も小屋もない', turnBack: 14, back: { at: '西穂山荘', to: '西穂高口駅', why: '独標から先は岩に雪と氷が残り、穂高岳山荘まで小屋がない' } },
    note: '一般登山道で日本一むずかしいと言われる岩稜。逆層スラブ・馬の背。引き返せる場所も少ない', unlock: { level: 14, courses: ['okuho', 'nishiho'] },
  },
  {
    id: 'yariho', name: '槍・穂高 完全縦走（上高地→槍→大キレット→奥穂→前穂→岳沢）', kind: '周回', stars: 5, area: '槍・穂高', helmet: 'required',
    stops: [KAMI, '徳澤園', '横尾山荘', '槍沢ロッヂ', '槍ヶ岳山荘', '槍ヶ岳', '槍ヶ岳山荘', '南岳小屋', '大切戸', '北穂高小屋', '北穂高岳', '涸沢岳', '穂高岳山荘', '奥穂高岳', '前穂高岳', '岳沢小屋', KAMI],
    summits: ['槍ヶ岳', '南岳', '北穂高岳', '涸沢岳', '奥穂高岳', '前穂高岳'],
    stay: 'hut', nights: 4, start: 5.5, plan: '4泊5日',
    winter: { stay: 'tent', nights: 6, start: 7, turnBack: 13, plan: '6泊7日：槍沢ロッヂ→槍ヶ岳山荘→南岳小屋→北穂高小屋→穂高岳山荘→岳沢小屋（テント・冬期小屋に泊まる）', hard: '大キレットの凍った岩稜で滑落が重なりやすく、穂高岳山荘から岳沢小屋までは泊まれる所がなく 1 日が長い（見込み約 12.5 時間）' },
    spring: { hard: '大キレットと穂高の岩稜に雪が残り、滑落が重なりやすい', turnBack: 14, back: { at: '南岳小屋', to: '槍ヶ岳山荘', why: '大キレットは岩に雪と氷が残る' } },
    note: '日本の岩稜の頂点を一筆書き。3,000 m 峰を 6 つ越える', unlock: { level: 18, courses: ['kiretto', 'okuho'] },
  },
];

/** 山域のコース。COURSES は北アルプスだけ（解放・勲章の条件に使う） */
export const coursesOf = (region: RegionId): Course[] => (region === 'alps' ? COURSES : PRACTICE.find((r) => r.id === region)?.courses ?? []);
export const courseById = (id: string): Course | undefined => COURSES.find((c) => c.id === id) ?? PRACTICE.flatMap((r) => r.courses).find((c) => c.id === id);
/** コースのある山域 */
export const regionOfCourse = (id: string): RegionId => PRACTICE.find((r) => r.courses.some((c) => c.id === id))?.id ?? 'alps';

/** その季節の行程（泊まり方・泊数・出発時刻）。冬は冬用の行程があればそれ。残雪期は行程はそのままで、上級者向けの理由だけ足す */
export function seasonPlan(c: Course, season: string): { stay: StayStyle; nights: number; start: number; plan: string; turnBack?: number; hard?: string; leave?: string } {
  if (season !== 'summer' && c.off) return { ...c.off };
  if (season === 'winter' && c.winter) return { ...c.winter };
  const base = { stay: c.stay, nights: c.nights, start: c.start, plan: c.plan };
  return season === 'spring' && c.spring ? { ...base, turnBack: c.spring.turnBack, hard: c.spring.hard } : base;
}

export function courseStops(t: Terrain, c: Course): Place[] {
  return c.stops.map((n) => placeByName(t, n)).filter((p): p is Place => !!p);
}

/** 下山口（登山口・ロープウェイの駅） */
export const isTrailhead = (p: Place | undefined | null) => !!p && p.kind === 'trailhead';
