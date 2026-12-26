// 小屋の営業期間（季節の直し 10 通目・表10）。2026 年の案内の月日を、毎年そのまま使う例。
// もと：長野県の山小屋の一覧、燕山荘・合戦小屋・双六小屋グループ・槍平小屋の公式、上高地の営業終了日の一覧、富士登山オフィシャルサイトの供用期間、吉田口の山小屋の一覧。
// 終わりの日は「最後に泊まれる夜」とみる（推定）。その年だけの休み（改修や人数の制限）は入れない。画面には公式サイトで確かめる案内を出す
import { fujiOpen, FUJI_RULE, FUJI_ROUTES, type FujiRoute } from './fujirules.ts';
import type { RegionId } from './regions.ts';
import { dayOfYear, type SeasonDef } from './season.ts';

type MD = [number, number];
type Span = [MD, MD];
/** 確かさ：sure 案内のとおり・two 終わりの日に 2 つの案内がある・old 前の年の値・guess 推定 */
export type OpenSure = 'sure' | 'two' | 'old' | 'guess';
export interface HutDates {
  on: Span[];
  /** 土曜と日曜だけ開く期間（on の中） */
  weekend?: Span[];
  sure: OpenSure;
}

const span = (a: string, b: string): Span => [a, b].map((q) => q.split('/').map(Number)) as unknown as Span;
const D = (a: string, b: string, sure: OpenSure = 'sure'): HutDates => ({ on: [span(a, b)], sure });
const YEAR: HutDates = D('1/1', '12/31');
const VALLEY = D('4/27', '11/3');

/** 小屋の名前 → 営業期間。ここにない小屋（高尾・丹沢、案内の見つからない岩魚留小屋など）は、huts.ts の決まりのまま */
export const HUT_DATES: Record<string, HutDates> = {
  燕山荘: D('4/25', '11/22'),
  合戦小屋: { on: [span('4/25', '11/22')], weekend: [span('5/7', '5/31'), span('11/4', '11/22')], sure: 'sure' },
  大天荘: D('6/13', '11/3'),
  大天井ヒュッテ: D('7/11', '10/11'),
  ヒュッテ西岳: D('7/10', '10/11'),
  ヒュッテ大槍: D('7/1', '10/12'),
  殺生小屋: D('6/6', '10/11'),
  槍ヶ岳山荘: VALLEY, 穂高岳山荘: VALLEY, 涸沢小屋: VALLEY, 涸沢ヒュッテ: VALLEY, 岳沢小屋: VALLEY, 槍沢ロッヂ: VALLEY, 横尾山荘: VALLEY, 徳澤園: VALLEY,
  北穂高小屋: D('4/28', '11/3'),
  南岳小屋: D('7/11', '10/11'),
  常念小屋: D('4/25', '11/3'),
  蝶ヶ岳ヒュッテ: D('4/25', '11/3'),
  大滝山荘: D('7/20', '8/31'),
  西穂山荘: YEAR,
  焼岳小屋: D('6/21', '10/18'),
  徳沢ロッヂ: D('4/25', '11/4'),
  明神館: D('4/27', '10/31', 'two'),
  徳本峠小屋: D('7/18', '10/15'),
  三俣山荘: D('7/4', '10/15'),
  水晶小屋: D('7/10', '9/30', 'old'),
  雲ノ平山荘: D('7/1', '10/15'),
  双六小屋: D('7/10', '10/20'),
  ワサビ平小屋: D('7/10', '10/20'),
  鏡平山荘: D('7/10', '10/15'),
  黒部五郎小舎: D('7/10', '10/10', 'two'),
  槍平小屋: D('7/10', '10/12'),
  湯俣山荘: { on: [span('5/1', '5/6'), span('7/18', '11/7')], sure: 'sure' },
  晴嵐荘: D('7/17', '10/18'),
  // 中央アルプス：上旬・中旬とだけ案内される日は、日付を推定
  ホテル千畳敷: YEAR,
  宝剣山荘: { on: [span('1/1', '1/3'), span('4/5', '11/5'), span('12/28', '12/31')], sure: 'guess' },
  天狗荘: D('7/4', '10/8', 'guess'),
  駒ヶ岳頂上山荘: D('7/4', '10/8', 'guess'),
  頂上木曽小屋: D('7/11', '10/15', 'guess'),
  谷川岳肩ノ小屋: D('4/25', '11/5', 'guess'),
  // 富士山：ここにない小屋は、登山道の開山期間（fujirules.ts）に合わせる
  花小屋: D('7/1', '9/15'),
  太子館: D('7/1', '9/9'),
  元祖室: D('7/1', '9/9'),
  東洋館: D('7/1', '9/9'),
  大陽館: D('6/1', '9/10', 'guess'),
  下江戸屋: D('7/10', '8/29', 'guess'),
  雲海荘: D('7/10', '9/30', 'guess'),
  大石茶屋: D('7/10', '9/9', 'guess'),
  半蔵坊: D('7/10', '9/9', 'guess'),
  わらじ館: D('7/1', '9/9', 'guess'),
  砂走館: D('7/10', '9/9', 'guess'),
  赤岩八合館: D('7/1', '9/9', 'guess'),
};

/** 山域ぜんぶが一年中のところ（高尾・丹沢） */
export const ALL_YEAR: RegionId[] = ['takao', 'tanzawa'];

export type OpenDate = Pick<SeasonDef, 'id' | 'month' | 'day' | 'week'>;
type Named = { name: string; trail?: FujiRoute[] };
const num = ([m, d]: MD) => m * 100 + d;
const inside = (L: Span[] | undefined, n: number) => !!L?.some(([a, b]) => n >= num(a) && n <= num(b));
/** 出発の日から day 日目の、月と日（暦は 2026 年） */
export function dateOf(se: Pick<SeasonDef, 'month' | 'day'>, day = 0): MD {
  const q = new Date(Date.UTC(2026, se.month - 1, se.day + day));
  return [q.getUTCMonth() + 1, q.getUTCDate()];
}

/** その日に小屋が開いているか。day は出発の日からの日数 */
export function openOn(region: RegionId, se: OpenDate, h: Named | undefined, day = 0): boolean {
  if (ALL_YEAR.includes(region)) return true;
  const [m, d] = dateOf(se, day), t = h && HUT_DATES[h.name];
  if (t) return inside(t.on, m * 100 + d) && (!inside(t.weekend, m * 100 + d) || ((se.week ? se.week.dow : se.day) + day) % 7 >= 5);
  if (region === 'fuji') return (h?.trail ?? FUJI_ROUTES).some((r) => fujiOpen(r, m, d));
  return se.id !== 'winter';
}

/** 小屋の期間。わからない小屋は null */
export function spansOf(region: RegionId, h: Named): Span[] | null {
  if (ALL_YEAR.includes(region)) return null;
  const t = HUT_DATES[h.name];
  if (t) return t.on;
  return region === 'fuji' ? (h.trail ?? FUJI_ROUTES).map((r) => FUJI_RULE.open[r]) : null;
}
const jp = ([m, d]: MD) => `${m}月${d}日`;
/** 閉まっているわけ：これから開くなら「7月10日から」、終わったあとなら「11月3日まで」、土日だけの日なら「土曜と日曜だけ」。わからなければ空 */
export function closedWhy(region: RegionId, se: OpenDate, h: Named, day = 0): string {
  const L = spansOf(region, h), n = num(dateOf(se, day));
  if (!L?.length) return h.trail?.length === 0 ? '休業中' : '';
  if (inside(L, n)) return '土曜と日曜だけ';
  const next = L.map(([a]) => a).filter((a) => num(a) > n).sort((a, b) => num(a) - num(b))[0];
  return next ? `${jp(next)}から` : `${jp(L.map(([, b]) => b).sort((a, b) => num(b) - num(a))[0])}まで`;
}
/** 「この日は営業していません（7月10日から）」 */
export function closedText(region: RegionId, se: OpenDate, h: Named, day = 0): string {
  const w = closedWhy(region, se, h, day);
  return `この日は営業していません${w ? `（${w}）` : ''}`;
}
export const OPEN_NOTE = '営業期間は2026年の例です。実際の山行では、各小屋の公式サイトで確認してください。';

// ---------------------------------------------------------------- 小屋の外の物

/** 名前の点のない建物の持ち主 */
const OWNER: Record<string, string> = { myojinkan: '明神館', babahut: '槍沢ロッヂ', babawc: '槍沢ロッヂ' };
/** 建物の持ち主の小屋の名前 */
export const ownerOf = (hb: { name: string; own?: string }) => (hb.own && (OWNER[hb.own] ?? FUJI_OWNER[hb.own])) || hb.name;
/** 富士山の社・店・トイレは、近くの小屋と同じ期間だけ開く（推定） */
const FUJI_OWNER: Record<string, string> = { 'fj:kyugo': '御来光館', 'fj:kusushi': '頂上富士館', 'fj:shops': '頂上富士館', 'fj:wcn': '頂上富士館', 'fj:okumiya': '頂上富士館', 'fj:nana8': '砂走館', 'fj:center6': '花小屋', 'fj:white6': '花小屋', 'fj:sbn': '長田山荘', 'fj:sbs': '長田山荘', 'fj:gtw': '大石茶屋', 'fj:fmpre': '雲海荘' };
type Where = { region: { id: RegionId }; season: SeasonDef; /** いまの日（1 月 1 日が 1）。日付が変わると進む */ doy?: number; places?: { hut?: Named }[] };
const dayIn = (t: Where) => (t.doy === undefined ? 0 : t.doy - dayOfYear(t.season.month, t.season.day));
/** 山のその日に開いているか（建物の明かりや外の物に使う）。期間の決まっていない建物は、いつも開いているとみる */
export function openAt(t: Where, name: string): boolean {
  const h = t.places?.find((p) => p.hut?.name === name)?.hut;
  return h || HUT_DATES[name] ? openOn(t.region.id, t.season, h ?? { name }, dayIn(t)) : true;
}
/** 開いている小屋の印。変わったら、小屋の形を作り直す */
export const openKey = (t: Where): string => `${t.season.id === 'winter'}${(t.places ?? []).flatMap((p) => (p.hut ? [+openOn(t.region.id, t.season, p.hut, dayIn(t))] : [])).join('')}`;
/** 小屋の前に机・ベンチ・水場が出ているか：開いていて、雪に埋まらない季節（高尾・丹沢は一年中） */
export const outAt = (t: Where, name: string): boolean => openAt(t, name) && (t.season.id !== 'winter' || ALL_YEAR.includes(t.region.id));
/** テント場のテントの多さ（季節の混み具合に掛けた値）：小屋の人がいない間は 3 割（推定）、雪に埋まる季節はなし */
export const tentCrowd = (t: Where, hut: string | undefined): number => t.season.crowd * (!hut || openAt(t, hut) ? 1 : t.season.id === 'winter' ? 0 : 0.3);
