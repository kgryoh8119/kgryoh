// すれ違う登山者の顔ぶれと、困っている人・危なっかしい人（指示書 11-3）。
// 迷惑な人・遭難しそうな人は「何をしているか」だけで描く（国籍・年齢・性別では描かない）。
// 手を貸すと、何が危ないのかが分かり、コネや勲章になる。割合はすべてゲーム上の推定
import { KAPPA, KAPPA_PEOPLE, kappaXZ } from './kappabashi.ts';
import { MYO, MYO_PEOPLE, myoXZ } from './myojin.ts';
import { OKU_PEOPLE } from './okumiya.ts';
import { TERM_PEOPLE, VC_PEOPLE } from './kamiterm.ts';
import { YOK, YOK_PEOPLE, yokXZ } from './yokoo.ts';
import { SHI, SHI_PEOPLE, shiXZ } from './shinmura.ts';
import { chance, pick } from './rng.ts';
import { signalOf } from './app.ts';
import { type Terrain } from './terrain.ts';
import { has } from './gear.ts';
import { fallAt, type SeasonDef } from './season.ts';
import { sunriseJam } from './fujiplay.ts';
import { diamondCrowd } from './skyshow.ts';
import { dayMul, dayOf } from './crowd.ts';
import type { GameState, Npc } from './state.ts';

export type NpcKind = 'hiker' | 'guide' | 'runner' | 'staff' | 'solo' | 'tour' | 'student' | 'family' | 'photo' | 'porter' | 'rescue' | 'abroad' | 'tourist';

export const KIND_NAME: Record<NpcKind, string> = {
  hiker: '登山者', guide: 'ガイド', runner: 'トレイルランナー', staff: '小屋の人', solo: 'ベテランの登山者', tour: 'ツアーのガイド', student: '山岳部の学生',
  family: '家族連れ', photo: '写真を撮る人', porter: '歩荷さん', rescue: '山岳救助隊員', abroad: '海外からの登山者', tourist: '観光の人',
};

interface KindDef {
  /** 出やすさ（北アルプス・練習の山） */
  w: number; low: number;
  /** 冬も来る（冬は経験者だけ） */
  winter?: boolean;
  size: [number, number];
  v: [number, number];
  up: string[]; down: string[];
}
const K = (w: number, low: number, size: [number, number], v: [number, number], up: string[], down: string[], winter = false): KindDef => ({ w, low, size, v, up, down, winter });

export const KINDS: Record<NpcKind, KindDef> = {
  hiker: K(44, 40, [1, 4], [0.75, 1.15], ['こんにちは！', 'こんにちは〜', 'お疲れさまです', 'がんばってください！'], ['こんにちは！ どうぞお先に', 'こんにちは。足もと、気をつけて', 'こんにちは〜 いい天気が続くといいですね', 'お先にどうぞ！'], true),
  solo: K(14, 6, [1, 1], [1.05, 1.35], ['こんにちは。昼までに稜線を抜けるといいですよ', 'こんにちは。今日は風が変わりそうですね'], ['こんにちは。登りの人が優先です、どうぞ', 'こんにちは。この先、浮き石が多いですよ'], true),
  tour: K(8, 6, [5, 7], [0.6, 0.75], ['こんにちは！ 団体で通ります、すみません', 'こんにちは！ 後ろに続きます'], ['こんにちは！ お先にどうぞ。みなさん、山側に寄って〜', 'こんにちは。登りの方が通りまーす']),
  student: K(6, 3, [4, 6], [0.95, 1.2], ['こんにちはーっ！', 'ちわーっす！', 'お疲れさまです！'], ['こんにちはーっ！ お先にどうぞっ！', 'お疲れさまです！']),
  family: K(5, 26, [3, 4], [0.55, 0.75], ['こんにちは！ ほら、ごあいさつは？', 'こんにちは〜 ゆっくり行きます'], ['こんにちは！ もうすぐ下だよ、がんばろう', 'こんにちは〜 お先にどうぞ']),
  photo: K(7, 6, [1, 1], [0.6, 0.85], ['こんにちは。いま光がきれいですよ', 'こんにちは。あの雲、待っているんです'], ['こんにちは。朝はよく見えましたよ', 'こんにちは。いい写真が撮れました'], true),
  porter: K(4, 1, [1, 1], [0.7, 0.85], ['こんにちは。荷物が大きいので、広い所ですれ違いましょう'], ['こんにちは。空荷なので、先にどうぞ']),
  rescue: K(2, 1, [2, 3], [1.1, 1.3], ['こんにちは。山岳救助隊です。登山届は出しましたか？', 'こんにちは。見回り中です。早めに小屋へ着いてくださいね'], ['こんにちは。救助隊です。ヘッドランプはお持ちですか？'], true),
  abroad: K(6, 6, [1, 3], [0.8, 1.15], ['Hello! コンニチハ！', 'Hi! Have a nice hike!', 'Hello! Beautiful day, isn’t it?'], ['Hello! After you!', 'Hi! The view up there is amazing!', 'コンニチハ！ Take care!']),
  guide: K(5, 2, [2, 4], [0.75, 0.95], ['こんにちは。落石に気をつけて、間をあけて登りましょう'], ['こんにちは。お先にどうぞ。ここで待ちます'], true),
  runner: K(6, 8, [1, 1], [1.8, 2.6], ['こんにちは！ 失礼します！'], ['こんにちは！ ゆっくり通ります！']),
  staff: K(1, 1, [1, 1], [0.95, 1.1], ['こんにちは。小屋はもうすぐですよ'], ['こんにちは。小屋でお待ちしています']),
  tourist: K(0, 0, [2, 3], [0.6, 0.8], ['こんにちは〜 山頂はまだですか？', 'こんにちは！ お団子、おいしかったですよ'], ['こんにちは〜 帰りはケーブルカーにします']),
};

const isLow = (t: Terrain) => t.region.id !== 'alps' && t.region.id !== 'fuji';

/** 顔ぶれを選ぶ */
export function pickKind(s: GameState): NpcKind {
  const winter = s.season.id === 'winter' && !['takao', 'tanzawa'].includes(s.terrain.region.id), low = isLow(s.terrain);
  const list = (Object.keys(KINDS) as NpcKind[]).map((k) => {
    const d = KINDS[k];
    let w = low ? d.low : d.w;
    if (winter && !d.winter) w = 0;
    // 富士山は、海外からの人とガイドつきのツアーが多い（割合は推定）
    if (s.terrain.region.id === 'fuji' && !winter) w *= k === 'abroad' ? 5 : k === 'tour' ? 2 : k === 'student' ? 0.5 : 1;
    // 高尾山のまわりは、観光の人と家族連れが多い
    if (k === 'tourist' && s.terrain.region.id === 'takao' && nearTakaoTop(s)) w = 40;
    // ツアー・家族連れは、暗いうちや夕方にはいない
    if ((k === 'tour' || k === 'family' || k === 'tourist') && (s.clock < 6 || s.clock > 16)) w = 0;
    return [k, w] as const;
  });
  let r = s.rng() * list.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of list) { r -= w; if (r < 0) return k; }
  return 'hiker';
}

// ---------------------------------------------------------------- 人だかり（高尾山）

interface Crowd { name: string; at: [number, number]; r: number; n: number; /** 立つ所と向きが決まっている（河童橋・明神橋） */ spots?: { x: number; z: number; heading: number }[] }
/** 高尾山の人だかり：山頂とケーブルカー・リフトの駅。人数は推定（見える人数はスマホの負担で決まる） */
const CROWDS: Partial<Record<string, Crowd[]>> = {
  takao: [
    { name: '高尾山', at: [35.62512, 139.24363], r: 13, n: 9 },
    { name: '清滝駅', at: [35.6312, 139.26727], r: 9, n: 8 },
    { name: '高尾山駅', at: [35.63108, 139.25615], r: 9, n: 7 },
    { name: 'リフト山上駅', at: [35.63247, 139.25763], r: 7, n: 5 },
  ],
  // 富士山：開山期の五合目と山頂（人数は推定）
  fuji: [
    { name: '富士スバルライン五合目', at: [35.39405, 138.7328], r: 16, n: 9 },
    { name: '富士宮口五合目', at: [35.33665, 138.73395], r: 10, n: 5 },
    { name: '久須志神社', at: [35.36575, 138.73315], r: 9, n: 7 },
    { name: '奥宮', at: [35.3595, 138.7313], r: 8, n: 5 },
    { name: '剣ヶ峰', at: [35.36062, 138.72733], r: 6, n: 5 },
  ],
};
const xz = (t: Terrain, [lat, lon]: [number, number]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
export function crowdsOf(t: Terrain): (Crowd & { x: number; z: number })[] {
  if (t.kappa) {
    const on = (P: typeof KAPPA_PEOPLE, f: typeof kappaXZ) => P.map((p) => { const [x, z] = f(p.u, p.v), [ax, az] = f(p.u + p.to[0], p.v + p.to[1]); return { x, z, heading: Math.atan2(ax - x, az - z) }; });
    const see = (P: readonly { x: number; z: number; to: [number, number] }[]) => P.map((p) => ({ x: p.x, z: p.z, heading: Math.atan2(p.to[0] - p.x, p.to[1] - p.z) }));
    return [
      { name: '河童橋', at: [0, 0], r: 32, n: KAPPA_PEOPLE.length, spots: on(KAPPA_PEOPLE, kappaXZ), x: KAPPA.x, z: KAPPA.z },
      { name: '明神橋', at: [0, 0], r: 36, n: MYO_PEOPLE.length, spots: on(MYO_PEOPLE, myoXZ), x: MYO.x, z: MYO.z },
      { name: '穂高神社奥宮', at: [0, 0], r: 40, n: OKU_PEOPLE.length, spots: see(OKU_PEOPLE), x: 9127, z: 18873 },
      { name: '上高地バスターミナル', at: [0, 0], r: 45, n: TERM_PEOPLE.length, spots: see(TERM_PEOPLE), x: 6543, z: 19668 },
      { name: '上高地ビジターセンター', at: [0, 0], r: 30, n: VC_PEOPLE.length, spots: see(VC_PEOPLE), x: 6876, z: 19283 },
      { name: '横尾大橋', at: [0, 0], r: 60, n: YOK_PEOPLE.length, spots: on(YOK_PEOPLE, yokXZ), x: YOK.x, z: YOK.z },
      { name: '新村橋', at: [0, 0], r: 60, n: SHI_PEOPLE.length, spots: on(SHI_PEOPLE, shiXZ), x: SHI.x, z: SHI.z },
    ];
  }
  return (CROWDS[t.region.id] ?? []).map((c) => {
    const pk = t.places.find((p) => p.kind === 'peak' && p.name === c.name);
    return { ...c, ...(pk ? { x: pk.x, z: pk.z } : xz(t, c.at)) };
  });
}
/** 高尾山の山頂から駅までのあたり（1 号路のまわり） */
function nearTakaoTop(s: GameState) {
  return crowdsOf(s.terrain).some((c) => Math.hypot(c.x - s.player.x, c.z - s.player.z) < 900);
}
/** 人の多さの倍率：高尾山のまわりは多い。土日にあたる日（7 日のうち 2 日。日数から決める）はもっと多い */
export function crowdMul(s: GameState): number {
  if (s.terrain.region.id === 'fuji') return s.season.id !== 'summer' ? 1 : sunriseJam(s) ? 2.2 : isWeekend(s) ? 1.6 : 1.2;
  if (leafCrowd(s.season, s.day)) {
    const k = s.terrain.places.find((p) => p.name === '涸沢ヒュッテ');
    if (k && Math.hypot(k.x - s.player.x, k.z - s.player.z) < 1200) return leafCrowd(s.season, s.day) + 0.2;
  }
  if (s.terrain.region.id !== 'takao' || !nearTakaoTop(s)) return dayMul(s);
  // ダイヤモンド富士の夕方：紅葉の休日と同じ混み方（1.3 × 3。冬の人出の少なさを打ち消す）
  if (diamondCrowd(s)) return 3.9 / Math.max(0.1, s.season.crowd);
  return isWeekend(s) ? 3 : 1.8;
}
/** 紅葉の涸沢の混み方（0 はふだんどおり）。見頃の週末はテントがふだんの 2 倍をこえる（倍率は推定） */
export function leafCrowd(se: SeasonDef, day: number): number {
  const f = fallAt(se, 2300);
  if (f.turn < 0.7 || f.drop > 0.6) return 0;
  return dayOf(se, day).off ? 2.2 : 1.4;
}
export const isWeekend = (s: GameState) => dayOf(s.season, s.day).off;

// ---------------------------------------------------------------- 困っている人・危なっかしい人

export type TroubleId = 'sneaker' | 'nolamp' | 'nowater' | 'late' | 'lost' | 'jam' | 'block' | 'litter' | 'norain' | 'hurt' | 'offtrail';

export interface HelpOption {
  id: string; label: string; sub: string;
  /** できない理由（できるなら null） */
  need?: (s: GameState) => string | null;
  use?: (s: GameState) => void;
  /** 相手の返事と、分かったこと */
  reply: string; learn: string;
  /** 手を貸したことになるか */
  good: boolean;
  /** そのあと引き返す・動きだす */
  after?: 'back' | 'go' | 'stay';
}
export interface TroubleDef {
  id: TroubleId; w: number;
  /** 見て分かること（板の見出しの下に出す） */
  sees: string; says: string;
  /** 出る条件 */
  when?: (s: GameState) => boolean;
  /** 立ち止まっている */
  still: boolean;
  options: HelpOption[];
}

const WATER = 0.5;
const giveWater: HelpOption = {
  id: 'water', label: '水を分ける', sub: `水 ${WATER} L`, need: (s) => (s.gear.n.water >= WATER + 0.3 ? null : '自分の分が足りない'), use: (s) => { s.gear.n.water -= WATER; },
  reply: 'ありがとうございます、生き返りました！ 次の水場で必ず足します', learn: '水は 1 時間に体重×5 mL が目安。足りなくなると、足がつり、判断もにぶる', good: true, after: 'go',
};
const advise = (label: string, reply: string, learn: string, after: HelpOption['after'] = 'back'): HelpOption => ({ id: 'advise', label, sub: '声をかける', reply, learn, good: true, after });
const callHelp: HelpOption = {
  id: 'call', label: '救助を呼ぶ', sub: 'スマホで通報する',
  need: (s) => (!has(s.gear, 'phone') ? 'スマートフォンがない' : s.player.phone <= 3 ? '電池がない' : s.app.airplane ? '機内モード' : signalOf(s) < 0.4 ? '圏外' : null),
  use: (s) => { s.player.phone = Math.max(0, s.player.phone - 2); },
  reply: '助かりました…。ここで動かずに待ちます', learn: '通報では、場所（標高・GPS の数字）・人数・けがの様子・天気を伝える。待つあいだは防寒着を着て、動かない', good: true, after: 'stay',
};

export const TROUBLES: TroubleDef[] = [
  {
    id: 'sneaker', w: 14, still: false, sees: '街歩きの軽い靴のまま。ザックも持っていない', says: 'ちょっと上まで行ってみようと思って…',
    options: [advise('靴と装備のことを伝える', 'そうなんですね…。今日はここまでにして、装備をそろえて出直します', '底のうすい靴は岩や濡れた木で滑り、足首をひねりやすい。軽装で上まで行かない')],
  },
  {
    id: 'nolamp', w: 12, still: true, sees: '日が傾いてきたのに、ヘッドランプを出していない', says: 'ライト、家に置いてきちゃって…',
    when: (s) => s.clock >= 15 && s.clock < 20,
    options: [
      { id: 'lamp', label: '予備のライトを貸す', sub: 'ヘッドランプの予備', need: (s) => (has(s.gear, 'lamp') ? null : '自分も持っていない'), reply: '本当に助かります。下りたら受付に預けておきますね', learn: '日帰りでもヘッドランプは必ず持つ。山の中は日の入りより早く暗くなる', good: true, after: 'go' },
      advise('明るいうちに小屋へと伝える', '分かりました。いちばん近い小屋へ急ぎます', '日帰りでもヘッドランプは必ず持つ。山の中は日の入りより早く暗くなる', 'go'),
    ],
  },
  { id: 'nowater', w: 14, still: true, sees: '空のペットボトルを手に、座りこんでいる', says: '水が、もうなくて…', when: (s) => s.season.id !== 'winter', options: [giveWater, advise('近くの水場・小屋を教える', 'ありがとうございます。ゆっくり行ってみます', '水場は枯れることがある。出発の前に、どこで足せるかを確かめておく', 'go')] },
  {
    id: 'late', w: 12, still: false, sees: '午後遅くなのに、これから登っていくところ', says: '日の入りまでには、なんとかなるかなと…', when: (s) => s.clock >= 13.5 && s.clock < 17,
    options: [advise('今日はやめたほうがよいと伝える', 'やっぱりそうですよね。今日は引き返します', '山は早く出て早く着く。午後は雷と霧が出やすく、遅い出発は道迷いと日没につながる')],
  },
  {
    id: 'lost', w: 10, still: true, sees: '地図を回しながら、きょろきょろしている', says: 'すみません、この道で合ってますか？',
    options: [
      { id: 'map', label: '地図で今いる所を教える', sub: '地図か GPS を見せる', need: (s) => (has(s.gear, 'map') || (has(s.gear, 'phone') && s.player.phone > 3) ? null : '地図もスマホもない'), reply: 'ひとつ手前の分かれ道でまちがえていました！ 戻ってみます', learn: '迷ったら下らずに、分かる所まで戻る。沢へ下りると滝や崖で動けなくなる', good: true, after: 'back' },
    ],
  },
  {
    id: 'offtrail', w: 9, still: true, sees: '道を外れて、草や花の中へ入りこんでいる', says: 'こっちのほうが近そうだなと思って…', when: (s) => s.season.id === 'summer' || s.season.id === 'autumn',
    options: [advise('道に戻るように伝える', 'すみません、すぐ戻ります！', '近道やお花畑への踏みこみは、植物を傷め、道迷いや滑落のもとになる。山の植物は、元に戻るまで何十年もかかる', 'go')],
  },
  {
    id: 'jam', w: 8, still: true, sees: '岩場の手前で足がすくんで、動けなくなっている', says: 'こ、こわくて…足が出ないんです', when: (s) => s.terrain.region.id === 'alps' && s.player.y > 2300,
    options: [advise('手と足の置き場を声で教える', 'はい、右足…、左手…。できました！ ありがとうございます', '三点支持（手足 4 つのうち 3 つを着けておく）で、1 人ずつ通る。こわいときは早めに引き返してよい', 'go'),
      { id: 'wait', label: '後ろで静かに待つ', sub: 'あわてさせない', reply: '…お待たせしました。先にどうぞ', learn: '岩場では間をあけて待つ。せかすと事故につながる', good: false, after: 'go' }],
  },
  {
    id: 'block', w: 8, still: true, sees: '道のまん中に三脚を立てて、写真を撮っている', says: 'もう 1 枚だけ…',
    options: [advise('通り道をあけてほしいと伝える', 'あっ、すみません！ 気がつきませんでした', '写真や休憩は、道をふさがない広い所で。すれ違う人がよけて、道の外へ落ちることもある', 'stay')],
  },
  {
    id: 'litter', w: 7, still: false, sees: 'おかしの袋が、ザックの口から道に落ちた', says: 'あれ、何か落としました？',
    options: [
      { id: 'pick', label: '拾って渡す', sub: '「落としましたよ」', reply: 'すみません、ありがとうございます！ ちゃんと持って帰ります', learn: 'ごみはすべて持ち帰る。食べ物のにおいは、クマやサルを登山道へ引きよせる', good: true, after: 'go' },
    ],
  },
  {
    id: 'norain', w: 8, still: false, sees: '雨の中、綿のシャツのまま濡れて震えている', says: 'すぐやむと思ったんですけど…', when: (s) => s.weather.now.rain > 0.2,
    options: [
      { id: 'warmer', label: 'カイロを分ける', sub: 'あたたかくする', need: (s) => ((s.warmUntil ?? -1) > s.hours ? null : 'カイロを使っていない'), reply: 'あったかい…。小屋まで行けそうです', learn: '夏でも、濡れて風に吹かれると低体温症になる。震えが出たら、すぐに雨と風をよける', good: true, after: 'go' },
      advise('雨と風をよけて小屋へと伝える', '分かりました。寒くて頭が回ってなくて…急ぎます', '夏でも、濡れて風に吹かれると低体温症になる。レインウェアは晴れの日も持つ', 'go'),
    ],
  },
  {
    id: 'hurt', w: 7, still: true, sees: '足首を押さえて、道ばたに座っている', says: '下りで足をひねって、歩けないんです',
    options: [
      { id: 'aid', label: '手当てをする', sub: 'ファーストエイドキット 1 回分', need: (s) => (has(s.gear, 'firstaid') && s.gear.firstAidLeft > 0 ? null : 'キットがない'), use: (s) => { s.gear.firstAidLeft--; }, reply: '固定してもらったら、ゆっくり歩けそうです。本当にありがとう！', learn: 'ひねったら、靴は脱がずに上から固定する（脱ぐと腫れて履けなくなる）。事故は疲れた下りに多い', good: true, after: 'go' },
      callHelp,
    ],
  },
];
export const troubleDef = (id: TroubleId) => TROUBLES.find((q) => q.id === id)!;

/** 困っている人にするか（ふつうの登山者・観光の人・家族連れだけ。冬山には来ない） */
export function pickTrouble(s: GameState, kind: NpcKind): TroubleId | undefined {
  if (!['hiker', 'tourist', 'photo'].includes(kind) || s.season.id === 'winter') return undefined;
  // 続けて出ると、うその山になる。前の人から 40 分は出さない
  if (s.hours - (s.troubleAt ?? -99) < 0.67 || !chance(s.rng, kind === 'photo' ? 0.12 : 0.16)) return undefined;
  const list = TROUBLES.filter((q) => (kind === 'photo' ? q.id === 'block' : q.id !== 'block') && !(s.stats.helpSeen ?? []).includes(q.id) && (!q.when || q.when(s)));
  if (!list.length) return undefined;
  let r = s.rng() * list.reduce((a, q) => a + q.w, 0);
  for (const q of list) { r -= q.w; if (r < 0) return q.id; }
  return list[0].id;
}

/** いま声をかけられる人（近くの、まだ話していない困っている人） */
export function helpTarget(s: GameState, r = 6): Npc | null {
  if (s.inside || (s.player.mode !== 'walk' && s.player.mode !== 'rest')) return null;
  let best: Npc | null = null, bd = r;
  for (const n of s.npcs) {
    if (!n.trouble || n.helped) continue;
    const d = Math.hypot(n.x - s.player.x, n.z - s.player.z);
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

/** 手を貸す。結果の文（相手の返事と、分かったこと）を返す。できないときは null */
export function giveHelp(s: GameState, opt: string): { reply: string; learn: string; good: boolean } | null {
  const n = helpTarget(s, 10), d = n && troubleDef(n.trouble!), q = d?.options.find((k) => k.id === opt);
  if (!n || !d || !q || q.need?.(s)) return null;
  q.use?.(s);
  n.helped = true;
  n.greeted = true;
  n.speech = q.reply; n.speechT = 6;
  n.wait = q.after === 'stay' ? 1e9 : 4;
  if (q.after === 'back') n.dir = -n.dir as 1 | -1;
  if (q.good) {
    s.stats.helped = (s.stats.helped ?? 0) + 1;
    s.player.mental = Math.min(100, s.player.mental + 5);
  }
  return { reply: q.reply, learn: q.learn, good: q.good };
}

export const greeting = (s: GameState, n: Npc, goingDown: boolean) => pick(s.rng, goingDown ? KINDS[n.kind].down : KINDS[n.kind].up);
