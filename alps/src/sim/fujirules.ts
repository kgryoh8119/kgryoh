// 富士山に入る決まり（指示書 11-4）。年ごとに変わるので、年のついた表にして、計画の条件に使う。
// もと：「富士登山の準備ガイド」2026 年の開山期間と規制。実際に登るときは、公式の富士登山オフィシャルサイトで確かめる
import { YOSHIDA, FUJINOMIYA, SUBASHIRI, GOTEMBA } from './fuji.ts';
import type { SeasonId } from './season.ts';

export type FujiRoute = 'yoshida' | 'subashiri' | 'fujinomiya' | 'gotemba';
export const FUJI_ROUTES: FujiRoute[] = ['yoshida', 'subashiri', 'fujinomiya', 'gotemba'];
type MD = [number, number];

export interface FujiYear {
  year: number;
  /** ルートごとの開山期間 */
  open: Record<FujiRoute, [MD, MD]>;
  /** 通行料・入山料（円、1 人） */
  fee: number;
  /** 山小屋を予約していない人が入れない時間（from 時〜翌 to 時） */
  shut: { from: number; to: number };
  /** 1 日の上限（人）。山小屋に泊まる人は数えない */
  cap: Partial<Record<FujiRoute, number>>;
}

export const FUJI_YEARS: FujiYear[] = [
  {
    year: 2026, fee: 4000, shut: { from: 14, to: 3 }, cap: { yoshida: 4000 },
    open: { yoshida: [[7, 1], [9, 10]], subashiri: [[7, 1], [9, 10]], fujinomiya: [[7, 10], [9, 10]], gotemba: [[7, 10], [9, 10]] },
  },
];
/** いま使う年 */
export const FUJI_RULE = FUJI_YEARS[FUJI_YEARS.length - 1];

/** 開山期の外は、冬山の上級コースとして扱う。登るのに要る登山家レベル（ゲームの決まり） */
export const OFF_LEVEL = 8;
/** 吉田のゲートが上限で閉まる時刻（ゲーム上の推定。混む日だけ） */
const CAP_HOUR = 11;

const HEAD: Record<string, FujiRoute> = { [YOSHIDA]: 'yoshida', [SUBASHIRI]: 'subashiri', [FUJINOMIYA]: 'fujinomiya', [GOTEMBA]: 'gotemba' };
const NAME: Record<FujiRoute, string> = { yoshida: '吉田', subashiri: '須走', fujinomiya: '富士宮', gotemba: '御殿場' };
const num = ([m, d]: MD) => m * 100 + d;
const jp = ([m, d]: MD) => `${m}月${d}日`;

export const fujiRouteOf = (stops: string[]): FujiRoute | null => HEAD[stops[0]] ?? null;
export const fujiOpen = (r: FujiRoute, month: number, day: number, y = FUJI_RULE) => { const [a, b] = y.open[r], n = month * 100 + day; return n >= num(a) && n <= num(b); };

export interface FujiEntry {
  /** 払う通行料（円、1 人） */
  fee: number;
  /** 入れない理由（入れるなら null） */
  block: string | null;
  /** 開山期の外 */
  closed: boolean;
  /** 計画の画面に出す文 */
  lines: string[];
}

/** その計画で富士山に入れるか。weekend は混む日（吉田の上限に早く達する） */
export function fujiEntry(o: { stops: string[]; season: SeasonId; month: number; day: number; startHour: number; hut: boolean; level: number; money: number; people: number; weekend: boolean }): FujiEntry | null {
  const r = fujiRouteOf(o.stops), Y = FUJI_RULE;
  if (!r) return null;
  const [a, b] = Y.open[r], top = o.stops.includes('剣ヶ峰');
  if (!fujiOpen(r, o.month, o.day)) {
    // 宝永山だけなら、雪のない秋は体力の山として歩ける
    if (!top && o.season === 'autumn') return { fee: 0, block: null, closed: true, lines: [`${NAME[r]}ルートの山頂への道は通行止め（開山は ${jp(a)}〜${jp(b)}）。宝永山までの行程です`, '山小屋は閉まっています。水と食べ物は全部持っていきましょう'] };
    return {
      fee: 0, closed: true, block: o.level >= OFF_LEVEL ? null : `開山期の外の富士山は上級者向けです（登山家レベル ${OFF_LEVEL} から）`,
      lines: [
        `開山期の外です（${NAME[r]}ルートは ${jp(a)}〜${jp(b)}）。本当の富士山では登山道が通行止めで、山小屋・トイレ・救護所も閉まっています`,
        'ゲームでは、雪と氷・強い風の上級コースとして歩けます',
      ],
    };
  }
  const fee = top ? Y.fee : 0, lines: string[] = [];
  lines.push(fee ? `通行料・入山料 1 人 ${fee.toLocaleString()} 円（出発のときに払う）` : '山頂へ行かない行程なので、通行料はかからないものとしています');
  lines.push(`${Y.shut.from} 時から翌 ${Y.shut.to} 時までは、山小屋に泊まる人だけが入れます`);
  if (Y.cap[r]) lines.push(`1 日 ${Y.cap[r]!.toLocaleString()} 人で五合目のゲートが閉まります（山小屋に泊まる人は別）`);
  let block: string | null = null;
  if (!o.hut && (o.startHour >= Y.shut.from || o.startHour < Y.shut.to)) block = `${Y.shut.from} 時〜翌 ${Y.shut.to} 時は、山小屋に泊まらない人は入れません。出発時刻を変えるか、小屋に泊まる計画にしましょう`;
  else if (!o.hut && Y.cap[r] && o.weekend && top && o.startHour >= CAP_HOUR) block = `今日の ${NAME[r]}ルートは上限の人数に達して、ゲートが閉まっています。${CAP_HOUR} 時より前に出るか、小屋に泊まる計画にしましょう`;
  else if (o.money < fee * o.people) block = `通行料が足りません（${(fee * o.people).toLocaleString()} 円）`;
  return { fee, block, closed: false, lines };
}
