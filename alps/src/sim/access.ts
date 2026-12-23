// 登山口までの乗り物・帰りのバス・下山後の温泉（指示書 13-2）。
// 上高地は一般の車が年中入れず、沢渡（長野県側）か あかんだな（岐阜県側）でバスに乗り換える。道が開くのは 5 時、閉まるのは 7・8 月が 20 時・ほかは 19 時。
// 冬（11 月から 4 月）は全面通行止め（長野県の上高地交通規制、令和 8 年の情報）。シャトルバスは往復 2,800 円。
// 中房温泉への県道（槍ヶ岳矢村線）も冬は通行止め：宮城ゲートから中房ゲートまでの 12.2 km。2024〜25 年の冬は 11 月 29 日から 4 月 18 日まで
// （長野県の山岳情報 https://www.pref.nagano.lg.jp/kankoki/sangaku/20250418_nakabusa.html を検索の要約で確認。年によって変わり、雨や土石流で閉まることもある）
// 前泊・夜行バス・タクシー・入浴の値段、乗っている時間、最終バスの時刻は、ゲームの値（推定）
import type { SeasonId } from './season.ts';

export type WayId = 'bus' | 'night' | 'stay' | 'car' | 'walk';
export interface Way {
  id: WayId; name: string;
  /** いちばん早く歩き出せる時刻 */
  from: number;
  yen: number;
  note: string;
  /** 歩き出すときの気分の減り（寝不足） */
  tired?: number;
}
const KAMI = /^(上高地|大正池)/, NAKA = /^中房温泉/;
const SHUTTLE = 2800;

export function waysTo(head: string, season: SeasonId): Way[] {
  if (KAMI.test(head)) {
    if (season === 'winter') return [{ id: 'walk', name: '前の日に歩いて入る', from: 0, yen: 0, note: '冬は道路が全面通行止め。前の日に釜トンネルから歩いて入り、上高地で夜を明かした所から始めます。帰りも歩きです' }];
    return [
      { id: 'bus', name: '始発のシャトルバス', from: 5.5, yen: SHUTTLE, note: '沢渡（長野県側）か あかんだな（岐阜県側）に車を置いて乗り換え。道路が開くのは朝 5 時' },
      { id: 'night', name: '夜行バス', from: 5.5, yen: 9000, note: '寝ている間に着く。眠りが浅く、少し疲れた気分で始まる', tired: 12 },
      { id: 'stay', name: '上高地に前の日から泊まる', from: 0, yen: SHUTTLE + 5000, note: '暗いうちから歩き出せる。早く着けて、午後の雷を避けやすい' },
    ];
  }
  if (NAKA.test(head) && season === 'winter') return [{ id: 'walk', name: '前の日に歩いて入る', from: 0, yen: 0, note: '冬は県道が通行止め（11 月末ごろ〜4 月中旬ごろ）。前の日に宮城ゲートから約 12 km の車道を歩いて入り、登山口で夜を明かした所から始めます。帰りも歩きです' }];
  return [
    { id: 'car', name: '車', from: 0, yen: 0, note: '登山口の近くの駐車場に置く。週末は夜明け前にいっぱいになることがある' },
    { id: 'bus', name: '始発のバス', from: 6.5, yen: 1500, note: '運転しなくてよく、下山口が別の縦走にも向く' },
  ];
}
/** 選んだ乗り物。間に合わない・選んでいないときは、その時刻に歩き出せる物でいちばん安い物 */
export function wayFor(head: string, season: SeasonId, startHour: number, pick?: WayId): Way {
  const ok = waysTo(head, season).filter((w) => w.from <= startHour + 1e-6);
  return ok.find((w) => w.id === pick) ?? ok.sort((a, b) => a.yen - b.yen)[0];
}

export interface Home { text: string; yen: number }
/** 下りてきた時刻で決まる帰り方。上高地のほかは車かバスで帰れる */
export function homeFrom(foot: string, season: SeasonId, clock: number): Home | null {
  if (NAKA.test(foot) && season === 'winter') return { text: '県道は冬の通行止め。宮城ゲートまで、約 12 km の車道を 3 時間ほど歩いて帰った', yen: 0 };
  if (!KAMI.test(foot)) return null;
  if (season === 'winter') return { text: '道路は冬の通行止め。釜トンネルまで、あと 2 時間ほど歩いて帰った', yen: 0 };
  const shut = season === 'summer' ? 20 : 19, last = 17;
  if (clock >= 5 && clock < last) return { text: 'シャトルバスで帰った', yen: 0 };
  if (clock >= last && clock < shut) return { text: `最終バス（${last} 時ごろ）に間に合わず、道が閉まる ${shut} 時までにタクシーで帰った`, yen: 5000 };
  return { text: `道が閉まる時刻（${shut} 時）を過ぎていて、もう 1 泊した`, yen: 9000 };
}

export interface Spa { name: string; yen: number }
/** 下山後の湯。施設の名前は出さない（入れる時間と料金は、本当に行くときに各施設の公式で確かめる） */
export function spaAt(foot: string, region: string): Spa {
  const name = region === 'takao' ? '高尾の湯' : region === 'tanzawa' ? '丹沢のふもとの湯' : region === 'tanigawa' ? '水上の湯' : region === 'fuji' ? '富士のふもとの湯'
    : /中房/.test(foot) ? '中房温泉の湯' : KAMI.test(foot) ? '上高地の湯' : /新穂高|西穂高口/.test(foot) ? '新穂高温泉の湯' : '安曇野の湯';
  return { name, yen: 800 };
}
export const SPA_XP = 15;
