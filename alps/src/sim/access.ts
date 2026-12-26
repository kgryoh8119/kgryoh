// 登山口までの乗り物・帰りのバス・下山後の温泉（指示書 13-2）。
// 上高地は一般の車が年中入れず、沢渡（長野県側）か あかんだな（岐阜県側）でバスに乗り換える。道が開くのは 5 時、閉まるのは 7・8 月が 20 時・ほかは 19 時。
// 冬（11 月から 4 月）は全面通行止め（長野県の上高地交通規制、令和 8 年の情報）。シャトルバスは往復 2,800 円。
// 中房温泉への県道（槍ヶ岳矢村線）も冬は通行止め：宮城ゲートから中房ゲートまでの 12.2 km。2024〜25 年の冬は 11 月 29 日から 4 月 18 日まで
// （長野県の山岳情報 https://www.pref.nagano.lg.jp/kankoki/sangaku/20250418_nakabusa.html を検索の要約で確認。年によって変わり、雨や土石流で閉まることもある）
// 一ノ沢・三股への林道（一ノ沢線・烏川線）も、毎年 11 月下旬から翌年 4 月下旬まで冬の閉鎖（安曇野市の道路状況の案内を検索の要約で確認。2026 年は 11 月 27 日から）。
// 歩く長さ：一ノ沢は、林道の延長 5.4 km と、報道の「ゲートから崩落の所まで 3.2 km・そこから登山口まで 1.5 km」から約 5 km。
// 三股は、須砂渡ゲートから雪のある時期に歩いて 2 時間半という記録から（距離の公式の数字は見つからない）。歩く時間はどちらもおよその値
// 一ノ沢線は 2024 年 8 月の大雨で崩れ、一般の車の通行止めが長く続いた（安曇野市・報道の要約）。
// 新穂高温泉は、ロープウェイが冬も動く（12〜3 月の営業時間が案内にある）ので、冬も車とバスで入れるとする。県道の除雪とバスの冬の便数は未確認
// 前泊・夜行バス・タクシー・入浴の値段、乗っている時間、最終バスの時刻は、ゲームの値（推定）
import type { SeasonDef, SeasonId } from './season.ts';
import { dayOf } from './crowd.ts';
import { SENJO } from '../../regions/kisokoma/region.ts';
import { KOMA_ROPE, rideHours, ropeResting, ropeWait } from './rides.ts';

export type WayId = 'bus' | 'night' | 'stay' | 'car' | 'walk';
export interface Way {
  id: WayId; name: string;
  /** いちばん早く歩き出せる時刻 */
  from: number;
  yen: number;
  note: string;
  /** 歩き出すときの気分の減り（寝不足） */
  tired?: number;
  /** 乗り物を待って、歩き出しが遅れる時間（時間） */
  wait?: number;
  /** 高い所で一晩すごして、体が慣れている */
  slept?: true;
}
/** 出発の日（ロープウェイの時刻と待ち時間に使う） */
export type WayDay = Pick<SeasonDef, 'month' | 'day' | 'crowd' | 'week'>;
const KAMI = /^(上高地|大正池)/;
/** 冬に道が閉まる登山口（上高地のほか）：ゲートから歩いて入る */
const GATES: { at: RegExp; note: string; home: string }[] = [
  { at: /^中房温泉/, note: '冬は県道が通行止め（11 月末ごろ〜4 月中旬ごろ）。前の日に宮城ゲートから約 12 km の車道を歩いて入り、登山口で夜を明かした所から始めます。帰りも歩きです', home: '県道は冬の通行止め。宮城ゲートまで、約 12 km の車道を 3 時間ほど歩いて帰った' },
  { at: /^一ノ沢/, note: '冬は林道が通行止め（11 月下旬〜4 月下旬ごろ）。前の日に入口のゲートから約 5 km の車道を歩いて入り、登山口で夜を明かした所から始めます。帰りも歩きです', home: '林道は冬の通行止め。入口のゲートまで、約 5 km の車道を 1 時間半ほど歩いて帰った' },
  { at: /^三股/, note: '冬は林道が通行止め（11 月下旬〜4 月下旬ごろ）。前の日に須砂渡のゲートから 2 時間半ほど林道を歩いて入り、登山口で夜を明かした所から始めます。帰りも歩きです', home: '林道は冬の通行止め。須砂渡のゲートまで、2 時間半ほど林道を歩いて帰った' },
];
const gateOf = (place: string, season: SeasonId) => (season === 'winter' ? GATES.find((g) => g.at.test(place)) : undefined);
const SHUTTLE = 2800;

const hhmm = (h: number) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** 千畳敷まで：菅の台・駒ヶ根駅からバス、しらび平からロープウェイ。車はしらび平まで入れない */
const HOTEL = 14300;
function ropeWays(on: WayDay | undefined, hour: number): Way[] {
  const [m, d] = on ? [on.month, on.day] : [8, 5], w = on ? dayOf(on as SeasonDef, 0) : { off: false, kind: 'week' as const };
  const H = rideHours('kisokoma', 'gondola', m, d, w.off), from = Math.ceil((H[0] + KOMA_ROPE.ride) * 2) / 2, wait = ropeWait(on?.crowd ?? 0, w.kind, hour), winter = KOMA_ROPE.every(m, d) === 60;
  return [
    { id: 'bus', name: 'バスとロープウェイ', from, yen: winter ? 4390 : 4840, ...(wait ? { wait } : {}),
      note: `車は菅の台の駐車場（1日 800 円）まで。始発は ${hhmm(H[0])}、千畳敷を出る最終は ${hhmm(H[1])}。強い風の日は止まる${wait >= 0.25 ? `。この日は混んでいて、乗るまで ${Math.round(wait * 60)} 分ほど待つ` : ''}` },
    { id: 'stay', name: 'ホテル千畳敷に前の日から泊まる', from: 0, yen: HOTEL + (winter ? 4390 : 4840), slept: true, note: '暗いうちから歩き出せる。一晩で体が高さに慣れ、高山病になりにくい' },
  ];
}
/** ロープウェイが点検で動かない日は、千畳敷に上がれない */
export const ropeShut = (head: string, on: WayDay): string | null => (head === SENJO && ropeResting(on.month, on.day) ? `${on.month}月${on.day}日は、ロープウェイが点検で運休の日です（2026年度の案内の例）。ほかの日を選んでください` : null);
/** 帰りのロープウェイの最終（時）。ロープウェイで下りる登山口でなければ null */
export const lastRide = (foot: string | undefined, on: WayDay, day = 0): number | null => {
  if (foot !== SENJO) return null;
  const t = new Date(Date.UTC(2026, on.month - 1, on.day + day));
  return rideHours('kisokoma', 'gondola', t.getUTCMonth() + 1, t.getUTCDate(), dayOf(on as SeasonDef, day).off)[1];
};

/** 美濃戸口：茅野駅からのバス（2026 年の時刻表。土日祝と、8/1〜8/30・12/29〜1/4 だけ走る。片道 1,900 円・約 40 分）と、車（駐車場 1 日 1,000 円） */
const MINOTO = '美濃戸口';
export function minotoBus(on: WayDay): { up: number; last: number } | null {
  const md = on.month * 100 + on.day, summer = md >= 502 && md <= 1025;
  if (!dayOf(on as SeasonDef, 0).off && !(md >= 801 && md <= 830) && md < 1229 && md > 104) return null;
  return summer ? { up: 9 + 35 / 60, last: 16 } : { up: 9 + 40 / 60, last: 15.25 };
}
function minotoWays(on: WayDay | undefined, season: SeasonId): Way[] {
  const b = minotoBus(on ?? { month: 8, day: 5, crowd: 0 });
  return [
    { id: 'car', name: '車', from: 0, yen: 1000, note: season === 'winter' ? '美濃戸口の駐車場（約 150 台、1 日 1,000 円）に置く。道は凍るので冬用のタイヤで。美濃戸までの林道は、四駆に冬用のタイヤとチェーンがないと入れない' : '美濃戸口の駐車場（約 150 台、1 日 1,000 円）に置く。美濃戸まで車で入る人もいるが、林道は細くて荒れている' },
    ...(b ? [{ id: 'bus' as const, name: '茅野駅からのバス', from: 10.5, yen: 1900, note: `始発は茅野駅西口 ${hhmm(b.up)}、約 40 分。帰りの最終は美濃戸口 ${hhmm(b.last)}。土日祝と夏休み・年末年始だけ走る（2026 年の時刻表）` }] : []),
    { id: 'stay', name: '八ヶ岳山荘に前の日から泊まる', from: 0, yen: 15000, note: '美濃戸口のバス停の前の山荘。暗いうちから歩き出せる' },
  ];
}

export function waysTo(head: string, season: SeasonId, on?: WayDay, hour = 8): Way[] {
  if (head === SENJO) return ropeWays(on, hour);
  if (head === MINOTO) return minotoWays(on, season);
  if (KAMI.test(head)) {
    if (season === 'winter') return [{ id: 'walk', name: '前の日に歩いて入る', from: 0, yen: 0, note: '冬は道路が全面通行止め。前の日に釜トンネルから歩いて入り、上高地で夜を明かした所から始めます。帰りも歩きです' }];
    return [
      { id: 'bus', name: '始発のシャトルバス', from: 5.5, yen: SHUTTLE, note: '沢渡（長野県側）か あかんだな（岐阜県側）に車を置いて乗り換え。道路が開くのは朝 5 時' },
      { id: 'night', name: '夜行バス', from: 5.5, yen: 9000, note: '寝ている間に着く。眠りが浅く、少し疲れた気分で始まる', tired: 12 },
      { id: 'stay', name: '上高地に前の日から泊まる', from: 0, yen: SHUTTLE + 5000, note: '暗いうちから歩き出せる。早く着けて、午後の雷を避けやすい' },
    ];
  }
  const g = gateOf(head, season);
  if (g) return [{ id: 'walk', name: '前の日に歩いて入る', from: 0, yen: 0, note: g.note }];
  const snow = season === 'winter' && /^(新穂高|西穂高口)/.test(head);
  const car = snow ? '冬も新穂高温泉まで車で入れる。雪の間は使えない駐車場があるので、先に確かめる'
    : /^一ノ沢/.test(head) ? '登山口の近くの駐車場に置く。林道は大雨で崩れて長く通れなくなることがある。本当に行くときは、安曇野市の道路情報で確かめる'
      : '登山口の近くの駐車場に置く。週末は夜明け前にいっぱいになることがある';
  return [
    { id: 'car', name: '車', from: 0, yen: 0, note: car },
    { id: 'bus', name: '始発のバス', from: 6.5, yen: 1500, note: snow ? '運転しなくてよい。冬は便が変わることがあるので、公式の時刻表で確かめる' : '運転しなくてよく、下山口が別の縦走にも向く' },
  ];
}
/** 選んだ乗り物。間に合わない・選んでいないときは、その時刻に歩き出せる物でいちばん安い物 */
export function wayFor(head: string, season: SeasonId, startHour: number, pick?: WayId, on?: WayDay): Way {
  const ok = waysTo(head, season, on, startHour).filter((w) => w.from <= startHour + 1e-6);
  return ok.find((w) => w.id === pick) ?? ok.sort((a, b) => a.yen - b.yen)[0];
}

export interface Home { text: string; yen: number }
/** 下りてきた時刻で決まる帰り方。上高地のほかは車かバスで帰れる */
export function homeFrom(foot: string, season: SeasonId, clock: number, o?: { on: WayDay; day: number; /** 稜線の風が強くて、ロープウェイが止まっている */ windy: boolean }): Home | null {
  if (foot === SENJO) {
    const last = lastRide(foot, o?.on ?? { month: 8, day: 5, crowd: 0 }, o?.day ?? 0)!;
    if (o?.windy) return { text: '強い風でロープウェイが止まっていて、ホテル千畳敷に泊まった', yen: HOTEL };
    return clock <= last && clock >= 4 ? { text: 'ロープウェイとバスで帰った', yen: 0 } : { text: `ロープウェイの最終（${hhmm(last)}）に間に合わず、ホテル千畳敷に泊まった`, yen: HOTEL };
  }
  const g = gateOf(foot, season);
  if (g) return { text: g.home, yen: 0 };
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
  const name = region === 'takao' ? '高尾の湯' : region === 'tanzawa' ? '丹沢のふもとの湯' : region === 'tanigawa' ? '水上の湯' : region === 'fuji' ? '富士のふもとの湯' : region === 'kisokoma' ? '早太郎温泉郷の湯' : region === 'akadake' ? '八ヶ岳のふもとの湯'
    : /中房/.test(foot) ? '中房温泉の湯' : KAMI.test(foot) ? '上高地の湯' : /新穂高|西穂高口/.test(foot) ? '新穂高温泉の湯' : '安曇野の湯';
  return { name, yen: 800 };
}
export const SPA_XP = 15;
