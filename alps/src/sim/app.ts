// 山アプリ「Mt.app」（指示書 17-3）と、出発前の確かめ・遭難の重さ（17-2）。
// 道を外れたとき・予定より遅れたとき・日没が近いときの知らせ、機内モード、地図の事前の保存、家族への下山予定。
// 知らせる距離・遅れの幅・家族が通報するまでの時間は、ゲームの値（推定）
import { lastRide } from './access.ts';
import { packsTent } from './camp.ts';
import { has, type Packing } from './gear.ts';
import { sunTimes } from './season.ts';
import { ENDED, type GameState } from './state.ts';
import { signalAt, trailDistAt } from './terrain.ts';
import type { Route } from './route.ts';
import type { Booking, TurnPlan } from './safety.ts';

/** 出発前に済ませたこと */
export interface Prep { /** 登山計画書 */ file: boolean; /** オフラインの地図 */ map: boolean; /** 家族に下山の予定 */ family: boolean }
export const READY: Prep = { file: true, map: true, family: true };

export interface AppState {
  airplane: boolean;
  /** 地図を保存してある（圏外でも見られる） */
  map: boolean;
  /** 家族に伝えた下山の予定（s.hours と同じ、初日の 0 時からの時間）。伝えていなければ null */
  due: number | null;
  /** 予定を過ぎて、家族が通報した：捜索が近くへ来るまで（秒）。0 以下で近くにいる */
  search: number | null;
  /** 予定の基準：その日に歩き始めた時刻と、そこまでのコースタイム */
  base: { h: number; c: number; route: Route | null; nights: number };
  /** 出した知らせ */
  off: boolean; late: boolean; duskDay: number; near: boolean;
  /** 救助を呼んだ時刻（s.hours） */
  called: number | null;
  t: number;
  /** 計画した泊数と、帰りの乗り物の最終を知らせた日 */
  nights?: number; rideDay?: number;
  /** 小屋の予約（safety.ts）。null は、予約の仕組みを使わない（チュートリアル・確認モード） */
  book: Booking[] | null;
  /** 引き返す時刻の決めごと */
  turn: TurnPlan | null;
  /** 「この先、下りる道なし」を知らせた区間（ルートの点の番号） */
  gaps: number[];
  /** 下山口の近くで、残っている予約を知らせた */
  bookTold: boolean;
  /** 計画書を出していない知らせを出した（出してあれば、初めから true） */
  fileTold: boolean;
}

export const OFF_ALERT = 30, OFF_CLEAR = 12;
/** 予定を過ぎてから、家族が通報するまで（時間） */
export const FAMILY_WAIT = 3;
const LATE = 1;

export function newApp(prep: Prep | undefined, route: Route | null, startHour: number): AppState {
  return {
    airplane: false, map: prep?.map ?? true, due: prep?.family && route ? dueOf(route.hours, startHour) : null, search: null,
    base: { h: startHour, c: 0, route, nights: 0 }, off: false, late: false, duskDay: -1, near: false, called: null, t: 0, book: null, turn: null, gaps: [], bookTold: false, fileTold: !prep || prep.file,
  };
}

/** 下山の予定：コースタイムに休憩を 3 割足し、毎日 17 時までに切り上げて翌朝 6 時に出る */
export function dueOf(hours: number, startHour: number): number {
  let t = startHour, left = hours * 1.3;
  for (let i = 0; i < 30; i++) {
    const room = Math.max(0, 17 - (t % 24));
    // 出発が遅い日（夜に歩く計画）は、その日のうちに歩き切るとみる
    if (left <= room || (room <= 0 && i === 0 && left < 12)) return Math.ceil(t + left);
    left -= room;
    t = (Math.floor(t / 24) + 1) * 24 + 6;
  }
  return Math.ceil(t);
}

export const phoneOn = (s: GameState) => has(s.gear, 'phone') && s.player.phone > 0;
/** 小さい地図に出す物：現在地つきの地図／コンパス（紙の地図・コンパスで歩くとき）／何も分からない。
 *  電池が切れたり、スマートフォンがなかったりすると、現在地は出ない。確認モードはいつも地図 */
export const miniMode = (s: GameState, nogps: boolean): 'map' | 'compass' | 'none' => {
  if (s.sandbox) return 'map';
  if (has(s.gear, 'map') && (nogps || !phoneOn(s))) return 'compass';
  return phoneOn(s) ? 'map' : 'none';
};
/** スマートフォンの電波（機内モードなら 0） */
export const signalOf = (s: GameState) => (s.app.airplane ? 0 : signalAt(s.terrain, s.player.x, s.player.z));
/** アプリの地図が出るか：保存してあるか、電波がある */
export const appMap = (s: GameState) => phoneOn(s) && (s.app.map || signalOf(s) >= 0.2);

/** いまいる所までのコースタイム（時間） */
export function courseH(r: Route, idx: number): number {
  for (let i = 1; i < r.stopIdx.length; i++) {
    const a = r.stopIdx[i - 1], b = r.stopIdx[i];
    if (idx <= b) return r.stopH[i - 1] + (r.stopH[i] - r.stopH[i - 1]) * (b > a ? Math.max(0, idx - a) / (b - a) : 1);
  }
  return r.hours;
}
/** 予定（コースタイム）との差（時間。＋は遅れ） */
export function lagOf(s: GameState): number | null {
  const b = s.app.base;
  return s.route && b.route === s.route ? s.hours - b.h - (courseH(s.route, s.routeIdx) - b.c) : null;
}
/** 日没まで（時間） */
export function toSunset(s: GameState): number {
  const d = new Date(Date.UTC(2026, s.season.month - 1, s.season.day + s.day));
  return sunTimes(Math.round((d.getTime() - Date.UTC(2026, 0, 0)) / 864e5)).set - s.clock;
}

type Say = (s: GameState, text: string, level: 'info' | 'good' | 'warn' | 'danger', hold?: number) => void;
/** 毎秒くらい：知らせと、家族の通報 */
export function stepApp(s: GameState, dt: number, say: Say) {
  const a = s.app, p = s.player;
  if (s.sandbox || ENDED.includes(p.mode)) return;
  if (a.search !== null) {
    if (a.search > 0 && s.light > 0.45) a.search -= dt;
    if (a.search <= 0 && !a.near) {
      a.near = true;
      say(s, '捜索隊が近くまで来ている。「救助を呼ぶ」で、電波がなくても声と笛で知らせられる', 'good', 4);
    }
  }
  a.t += dt;
  if (a.t < 1) return;
  a.t = 0;
  if (!a.fileTold && s.stats.dist > 250) {
    a.fileTold = true;
    if (!s.filed) say(s, s.terrain.region.id === 'alps' ? '登山計画書を出していない。北アルプスの登山道は、県の条例で届け出が決まっている。電波のある所で「山アプリ」から出せる' : s.terrain.region.id === 'kisokoma' ? '登山計画書を出していない。中央アルプスの登山道は、県の条例で届け出が決まっている。電波のある所で「山アプリ」から出せる' : s.terrain.region.id === 'akadake' ? '登山計画書を出していない。八ヶ岳の登山道は、県の条例で届け出が決まっている。電波のある所で「山アプリ」から出せる' : '登山計画書を出していない。もしものとき、どこを探せばよいか分からない。電波のある所で「山アプリ」から出せる', 'warn', 3);
  }
  if (a.due !== null && a.search === null && s.hours > a.due + FAMILY_WAIT) {
    // 計画書があると、探す範囲が狭い
    a.search = (s.filed ? 3 : 9) * 3600;
    say(s, `下山の予定を ${FAMILY_WAIT} 時間過ぎた。家族が警察に通報し、捜索が始まった${s.filed ? '（計画書があるので、探す範囲が狭い）' : '（計画書がなく、どこを探せばよいか分からない）'}`, 'danger', 4);
    s.events.push({ type: 'app', what: 'family' });
  }
  // 日が変わる・道を選び直す・泊まる：予定を今から数え直す
  if (a.base.route !== s.route || a.base.nights !== s.stats.nights.length) {
    a.base = { h: s.hours, c: s.route ? courseH(s.route, s.routeIdx) : 0, route: s.route, nights: s.stats.nights.length };
    a.late = false;
  }
  if (!phoneOn(s) || s.inside) return;
  const tell = (what: 'off' | 'late' | 'dusk' | 'ride', text: string) => { say(s, `📱 ${text}`, 'warn', 3); s.events.push({ type: 'app', what }); };
  const d = trailDistAt(s.terrain, p.x, p.z);
  if (d < OFF_CLEAR) a.off = false;
  else if (d > OFF_ALERT && !a.off && appMap(s)) { a.off = true; tell('off', `登山道から ${Math.round(d)} m 離れています。来た道を戻って確かめましょう`); }
  const lag = lagOf(s);
  if (lag !== null && lag > LATE && !a.late) { a.late = true; tell('late', `予定より ${lagText(lag)} 遅れています。引き返す時刻も考えましょう`); }
  // 帰りのロープウェイ：残りのコースタイムと休憩で、最終に間に合わなくなりそうなとき（最後の日だけ、1 回）
  const last = lastRide(s.route?.stops.at(-1)?.name, s.season, s.day);
  if (last !== null && a.rideDay !== s.day && !s.atHut && s.stats.nights.length >= (a.nights ?? 0) && s.clock < last + 0.2) {
    const left = Math.max(0, s.route!.hours - courseH(s.route!, s.routeIdx)), slack = last - s.clock - left * 1.15;
    if (slack < 0.5 && left > 0.1) { a.rideDay = s.day; tell('ride', `下りのロープウェイの最終は ${Math.floor(last)}:${String(Math.round((last % 1) * 60)).padStart(2, '0')}。${slack < 0 ? '今の歩き方では間に合いません。無理に急がず、泊まる所を考えましょう' : 'そろそろ下りないと間に合いません'}`); }
  }
  const sun = toSunset(s);
  if (sun < 2 && sun > 0 && a.duskDay !== s.day && !s.atHut) { a.duskDay = s.day; tell('dusk', `日没まで ${lagText(sun)}。明るいうちに着ける所を確かめましょう`); }
}
export const lagText = (h: number) => { const m = Math.round(Math.abs(h) * 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`; };

/** 家族に連絡する：遅れる（予定を 6 時間のばす）・無事（捜索を止める） */
export function tellFamily(s: GameState, say: Say) {
  const a = s.app;
  if (!phoneOn(s)) { say(s, 'スマートフォンが使えない', 'warn'); return; }
  if (signalOf(s) < 0.3) { say(s, a.airplane ? '機内モードでは連絡できない' : '圏外で、家族に連絡できない', 'warn', 2); return; }
  const was = a.search !== null;
  a.search = null; a.near = false;
  a.due = Math.ceil(Math.max(s.hours, a.due ?? 0) + 6);
  say(s, was ? '家族と警察に無事を伝えた。捜索は終わり、心配をかけたことをわびた' : `家族に連絡した。新しい下山の予定：${dueText(a.due)}`, 'good', 3);
}
export const dueText = (h: number) => `${Math.floor(h / 24) + 1} 日目 ${Math.floor(h % 24)} 時ごろ`;

// ---------------------------------------------------------------- 出発前の確かめ（17-2）

/** 登山相談所の人のひとこと。足りない物ごとに、何が危ないかを言う（出発は止めない） */
export function counsel(o: { p: Packing; season: string; needL?: number; needSnack?: number; stay?: string; helmet?: boolean; money: number }): string[] {
  const p = o.p, out: string[] = [], snow = o.season === 'winter' || o.season === 'spring';
  if (!p.rain && !p.winterwear) out.push('レインウェアがありませんね。ぬれて風に吹かれると、夏でも体が冷えて動けなくなります。');
  if (!p.lamp) out.push('ヘッドランプがありませんね。日が暮れると、一歩も進めなくなります。');
  if (snow && !(p.crampons && p.axe)) out.push('アイゼンとピッケルがありませんね。凍った雪の斜面は、すべると止まれません。');
  if (o.season === 'winter' && !p.boots) out.push('冬靴ではありませんね。足の指が凍傷になるおそれがあります。');
  if (!p.down && !p.winterwear) out.push('防寒着がありませんね。山の上は、ふもとより 15 度ほど低いことがあります。');
  if ((p.water ?? 0) < Math.max(1, (o.needL ?? 0) * 0.8)) out.push('水が少ないです。のどが渇いてからでは、足がつったり、ふらついたりします。');
  if (o.needSnack && (p.snack ?? 0) < o.needSnack * 0.6) out.push('食べ物が少ないです。急に力が入らなくなることがあります。');
  if (o.helmet && !p.helmet) out.push('ヘルメットをかぶってほしい区間があります。落石は小さくても大けがになります。');
  if (!p.map && !p.phone) out.push('地図がありませんね。分かれ道で、どちらへ行けばよいか分からなくなります。');
  else if (!p.map) out.push('紙の地図とコンパスもあると安心です。スマートフォンは、寒さや電池切れで使えなくなります。');
  if (o.stay === 'tent' && !packsTent(p)) out.push('テント泊の予定なのに、テントがありませんね。');
  if (o.stay === 'hut' && o.money < 15000) out.push('小屋で使う現金が少なめです。カードが使えない小屋もあります。');
  return out;
}

// ---------------------------------------------------------------- 遭難の重さ（17-2）

/** 長野県警「令和 6 年 山岳遭難発生状況」 */
export const RESCUE_FACT = '2024 年の長野県では、321 件の遭難に、延べ 3,400 人が救助に出ました（長野県警の発表）。';
/** 警察庁「令和 7 年における山岳遭難の概況等」（2026 年 6 月 18 日） */
export const CAUSE_FACT = '2025 年の全国の遭難は 3,122 件・3,623 人。原因は道迷いが 30.9%、転倒が 19.2%、滑落が 17.3% でした（警察庁の発表）。';
/** 救助されたときに動いた人・時間・家族（人数はゲームの目安） */
export function rescueWeight(s: GameState): [string, string][] {
  const a = s.app, wait = a.called !== null ? s.hours - a.called : null, searched = a.search !== null;
  return [
    ['動いた人', `ヘリの乗員と救助隊員 およそ 6 人・病院の人たち${searched ? '・地上の捜索隊 およそ 20 人' : ''}`],
    ...(wait !== null ? [['呼んでから吊り上げまで', lagText(wait)] as [string, string]] : []),
    ['家族へ', searched ? '予定を過ぎても帰らず、家族が通報した。夜どおし連絡を待っていた' : a.due !== null ? '警察から「救助した」と電話が入った。予定を聞いていたので、すぐに話が通じた' : '警察からの電話で、山にいたことを初めて知った'],
  ];
}
