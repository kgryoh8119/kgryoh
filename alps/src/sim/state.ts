// ゲームの状態（描画・DOM には依存しない）
import type { Cover } from './cover.ts';
import type { Watch } from './watch.ts';
import type { Trip } from './trip.ts';
import type { Heat } from './heat.ts';
import type { Legs } from './legs.ts';
import type { Koyari } from './koyari.ts';
import type { Hive } from './hive.ts';
import type { MapRead } from './mapread.ts';
import type { AppState } from './app.ts';
import type { Ghost } from './ghost.ts';
import type { NpcKind, TroubleId } from './folk.ts';
import type { Inside } from './interior.ts';
import type { Heli } from './heli.ts';
import type { Terrain } from './terrain.ts';
import type { Loadout, StayStyle } from './gear.ts';
import type { Weather } from './weather.ts';
import type { Rng } from './rng.ts';
import type { SeasonDef } from './season.ts';
import type { Fitness, FitnessId, Pace } from './body.ts';
import type { Route } from './route.ts';
import type { Cosmetic } from './wardrobe.ts';
import type { OffState } from './offcourse.ts';
import type { SnowState } from './snowpack.ts';
import type { WindState } from './wind.ts';

export type Mode =
  | 'walk'
  | 'rest' // 休憩（座る）
  | 'down' // 転倒・滑落のあと起き上がるまで
  | 'slide' // 滑落中
  | 'treat' // 応急処置中
  | 'bivouac' // ツェルトをかぶって待つ
  | 'dead'
  | 'goal' // 目的地に着いた
  | 'rescued'; // 救助された

export const ENDED: Mode[] = ['dead', 'goal', 'rescued'];

/** 遊び方：リアル／疲れない／疲れない＋速い */
export type PlayMode = 'real' | 'nofatigue' | 'fast';
export const PLAY_MODES: Record<PlayMode, { label: string; note: string }> = {
  real: { label: 'リアル', note: '息切れ・疲労・空腹・のどの渇き・寒さがすべて効く' },
  nofatigue: { label: '無疲労', note: '疲れ・空腹・のどの渇きなし（寒さ・けがは効く）' },
  fast: { label: '快速', note: '無疲労で、歩く速さが 2.5 倍' },
};

/** 滑落停止のタイミング操作（QTE） */
export interface Qte {
  /** 針の位置 0〜1 */
  needle: number;
  dir: 1 | -1;
  /** 狙う窓の中心と幅（0〜1） */
  center: number;
  width: number;
  /** 押し損ねたあと、次に押せるまでの秒数 */
  cooldown: number;
  tries: number;
  tool: 'axe' | 'hand';
  /** 直前の結果の表示用 */
  last: 'ok' | 'miss' | null;
  lastT: number;
}

export interface Slide {
  vx: number;
  vz: number;
  /** 滑った距離（斜面に沿って） */
  dist: number;
  /** 岩・ガレの上を滑った距離（出血しやすい） */
  roughDist: number;
  maxSpeed: number;
  startY: number;
  /** >0 のあいだ、ピッケル・手で止めようとしている（摩擦が増える） */
  arrest: number;
  impacts: number;
  lastSlopeDeg: number;
  qte: Qte;
  t: number;
  /** コース外で落ちた（頭のけがも判定する）・雪崩に流されている */
  off?: boolean;
  avalanche?: 'surface' | 'full';
  /** 練習（チュートリアル）：けがをせず、終わったら滑り出した所へ戻る */
  drill?: { x: number; y: number; z: number; hp: number; mental: number; dx: number; dz: number };
}

/** 体の状態（プレイヤーと仲間で共通） */
export interface Body {
  hp: number;
  /** 息切れ 0〜100（100 で立ち止まる） */
  breath: number;
  /** 疲労 0〜100（寝ると回復） */
  fatigue: number;
  /** 使える糖（kcal）。少ないとシャリバテ */
  energy: number;
  /** 胃の中の食べ物（kcal、少しずつ吸収） */
  gut: number;
  /** 水分の不足（L） */
  thirst: number;
  /** 体の中心の温度（°C） */
  core: number;
  mental: number;
  /** 体重（kg） */
  kg: number;
  /** 心拍数 */
  hr: number;
  /** 高山病 0〜100 */
  ams: number;
  /** 高い所への体の慣れ（時間。高山病の強い山域だけ） */
  acclim?: number;
  /** 代謝（W） */
  metabolicW: number;
  /** 最大の何割で動いているか */
  intensity: number;
}

export interface Player extends Body {
  x: number;
  z: number;
  y: number;
  heading: number;
  mode: Mode;
  modeT: number;
  pace: Pace;
  careful: boolean;
  wearDown: boolean;
  wearRain: boolean;
  /** ヘルメットをかぶっている（かぶっていないときは帽子） */
  helmetOn: boolean;
  lampOn: boolean;
  /** ヘッドランプの赤い光（目の慣れを保つ。足もとは見えにくい） */
  lampRed: boolean;
  /** 0 なし / 1 骨折（未処置）/ 2 固定済み */
  fracture: 0 | 1 | 2;
  /** 骨折の部位（なければ足） */
  broken?: 'leg' | 'arm';
  /** ねんざ（足首）と頭のけがの重さ 0〜1（コース外の転倒・滑落。なければ 0） */
  hurt?: { ankle: number; head: number };
  /** 出血（1 秒あたりに減る体力。0 なら出血なし） */
  bleeding: number;
  /** 遭難（登山道から外れた） */
  lost: boolean;
  /** 服の濡れ 0〜1 */
  wet: number;
  slide: Slide | null;
  /** 表示用：直前の移動（m/s） */
  speed: number;
  grade: number;
  moving: boolean;
  /** 直前に移動を止められた理由 */
  blocked: string | null;
  /** 低体温の段階（知らせを一度だけ出す） */
  hypo: string | null;
  /** 息が上がって立ち止まっている残り秒数 */
  gasp: number;
  /** スマートフォンの電池（%） */
  phone: number;
  money: number;
  fit: Fitness;
  fitId: FitnessId;
  /** 主人公の種類（chara.ts の id）と名前 */
  charaId: string;
  charaName: string;
  /** 赤ちゃんのご機嫌 0〜100（赤ちゃんを背負っているとき） */
  baby?: number;
  /** 雪目（雪の照り返しで目を傷める）0〜100。サングラス・ゴーグルで防ぐ */
  snowEye?: number;
  /** 日焼け 0〜100（uv.ts）。帽子で減る */
  sunburn?: number;
  /** 靴に入った砂 0〜100（富士山の砂走り） */
  shoeSand?: number;
}

/** 仲間 */
export interface Member extends Body {
  id: number;
  name: string;
  color: number;
  fit: Fitness;
  packKg: number;
  x: number;
  z: number;
  y: number;
  heading: number;
  speed: number;
  moving: boolean;
  /** 最後にしゃべった時刻（秒） */
  talkT: number;
}

/** すれ違う登山者 */
export interface Npc {
  id: number;
  x: number;
  z: number;
  y: number;
  heading: number;
  /** 歩く経路（登山道の点） */
  path: { x: number; z: number }[];
  /** 経路の上の位置（m） */
  s: number;
  len: number;
  dir: 1 | -1;
  /** m/s */
  v: number;
  /** 道を譲って脇に寄っている量（m） */
  aside: number;
  /** あいさつ済み */
  greeted: boolean;
  /** 主人公が立ち止まって待っていてくれた時間（秒）と、お礼を言ったか */
  met?: number; thanked?: boolean;
  /** 立ち止まっている残り秒数 */
  wait: number;
  look: number;
  party: number;
  kind: NpcKind;
  /** 組の番号（先頭の人の id）と、組の中で何番目か */
  gid: number;
  nth: number;
  /** 動かずにいる人（山頂や駅の人だかり） */
  still?: boolean;
  /** ハシゴ待ちの列に並んでいる（crowd.ts） */
  queue?: boolean;
  /** 困っていること・危なっかしいこと（folk.ts）と、声をかけたか */
  trouble?: TroubleId;
  helped?: boolean;
  speech: string | null;
  speechT: number;
}

/** 動物 */
export type AnimalKind = 'raicho' | 'kamoshika' | 'bear' | 'saru' | 'inoshishi' | 'shika';

export interface Animal {
  id: number;
  kind: AnimalKind;
  x: number;
  z: number;
  y: number;
  heading: number;
  vx: number;
  vz: number;
  t: number;
  life: number;
  seen: boolean;
  /** うろつく・近づく・突進・逃げる */
  state: 'idle' | 'approach' | 'charge' | 'flee';
  stateT: number;
  /** 子グマの数（子連れの母グマは子を守ろうとして気が立っている） */
  cubs?: number;
  /** 個体の大きさ（図鑑の記録。ライチョウ・けものは体長、鳥は全長 cm）。sim/zukan.ts の rollSize で決める */
  size?: number;
  /** ライチョウの体重（g） */
  weight?: number;
  /** ライチョウ：オス・メス、いまの動き（歩く・ついばむ・警戒・うずくまる・低く飛ぶ・滑空）、飛んでいる高さ（m）、連れているヒナの数 */
  sex?: 'm' | 'f';
  mode?: 'walk' | 'peck' | 'alert' | 'crouch' | 'fly' | 'glide';
  modeT?: number;
  air?: number;
  brood?: number;
}

export interface Rock {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  mass: number;
  /** 止まっている時間 */
  still: number;
  resting: boolean;
  age: number;
  /** プレイヤーに当たった（同じ石で何度も当たらない） */
  hit: boolean;
  nearMiss: boolean;
  /** 描画用の回転 */
  rx: number;
  rz: number;
}

export interface Quake {
  t: number;
  /** 揺れ始めるまで（緊急地震速報・P 波） */
  warn: number;
  dur: number;
  /** 震度（数値。4.5〜6.9） */
  intensity: number;
  label: string;
  /** 狙って落とす石・周りに落とす石の残り */
  aimed: number;
  ambient: number;
  spawnT: number;
  collapsed: boolean;
  /** ハシゴ・鎖場でしがみついているときの握力の残り（0〜100）。手が離れたら -1 */
  grip?: number;
  /** いましがみついている（歩けない） */
  clinging?: boolean;
  /** 穂先で上から落ちてくる小石の間隔 */
  pebT?: number;
  pebSaid?: boolean;
}

export interface Collapse {
  x: number;
  z: number;
  /** 通れない半径 */
  r: number;
  trailId: string;
}

export interface LogEntry {
  t: number;
  clock: number;
  day: number;
  text: string;
  level: 'info' | 'good' | 'warn' | 'danger';
}

export interface SleepReport {
  where: string;
  style: StayStyle;
  from: number;
  to: number;
  hours: number;
  quality: number;
  minTemp: number;
  notes: string[];
}

export type GameEvent =
  | { type: 'log'; entry: LogEntry }
  | { type: 'banner'; text: string; level: LogEntry['level']; dur: number }
  | { type: 'hit'; dmg: number; head: boolean }
  | { type: 'terrain' }
  | { type: 'gust' }
  | { type: 'arrive'; placeId: string }
  | { type: 'summit'; name: string; y: number }
  | { type: 'speech'; who: 'npc' | 'member' | 'me'; id: number; text: string }
  /** 水を飲む・食べる（見た目の動きのため） */
  | { type: 'hive'; what: 'near' | 'click' | 'attack' | 'sting' }
  | { type: 'act'; what: 'drink' | 'eat' | 'beer'; jug?: boolean }
  /** 小屋に入った・出た */
  | { type: 'inside'; on: boolean }
  /** おみやげを買った */
  | { type: 'help'; good: boolean }
  | { type: 'souvenir'; id: string; hut: string }
  /** ヘルメットの区間に入った・出た（level 2 必携・1 推奨） */
  | { type: 'zone'; name: string; level: 1 | 2; enter: boolean }
  | { type: 'helmet'; on: boolean }
  /** ご来光（山頂・小屋の前・稜線） */
  | { type: 'sunrise'; peak: string; at?: 'top' | 'hut' | 'ridge' }
  /** 動物：見つけた・突進してきた・追い払った・襲われた */
  | { type: 'animal'; id: number; kind: AnimalKind; what: 'seen' | 'charge' | 'repelled' | 'attack' | 'steal' }
  /** 害獣対策の道具を使った */
  | { type: 'repel'; weapon: string; ok: boolean; targetId: number | null }
  | { type: 'photo' }
  | { type: 'drill'; ok: boolean; tries: number }
  | { type: 'app'; what: 'off' | 'late' | 'dusk' | 'family' | 'ride' }
  | { type: 'rescueDrill'; ok: boolean; why: string }
  | { type: 'sleep'; report: SleepReport }
  | { type: 'end'; mode: Mode };

import type { newSpell } from './spell.ts';
import type { Held, HoldState } from './hold.ts';
import type { newLost } from './lost.ts';
import type { BearState } from './bear.ts';
import type { Moon } from './moon.ts';
export interface GameState {
  terrain: Terrain;
  gear: Loadout;
  player: Player;
  party: Member[];
  npcs: Npc[];
  /** 困っている人が最後に出た時刻（s.hours） */
  troubleAt?: number;
  animals: Animal[];
  weather: Weather;
  season: SeasonDef;
  /** 雲海の日と高さを決める数（cloudsea.ts） */
  skySeed: number;
  /** 本物の天気で歩いているとき、出発の日（YYYY-MM-DD） */
  realDate?: string;
  /** 歩いた道と、地点に着いた時刻（trip.ts） */
  trip: Trip;
  /** 小槍を登っているあいだ（koyari.ts）。canLead：勲章「岩登り」があり、ガイドなしで登れる */
  koyari: Koyari | null;
  canLead?: boolean;
  play: PlayMode;
  /** 1 実秒あたりのゲーム秒（早送り） */
  timeScale: number;
  /** 事故などで ×1 に落としている */
  slowReason: string | null;
  /** 見る・選ぶできごとのあいだ、×1 に留めている（hold.ts） */
  held: Held | null;
  hold: HoldState;
  /** ×1 の歩きを早める倍率（hold.ts の strollRate）と、いまの実際の早さ（1 実秒あたりのゲーム秒） */
  stroll: number;
  rate: number;
  route: Route | null;
  /** 経路の上の進み（pts の番号） */
  routeIdx: number;
  /** 山行記録（GPX）から作った「あの日の自分」と、次に差を知らせる立ち寄り先の番号 */
  ghost?: Ghost;
  ghostStop?: number;
  /** 自動で歩く */
  auto: boolean;
  /** 着いた地点（id）。次の目的地を決めるのに使う */
  visited: Set<string>;
  quake: Quake | null;
  /** 大きなできごとのあとの静かな時間（現実の秒）。0 になるまで次のできごとを起こさない（incident.ts） */
  calm: number;
  rocks: Rock[];
  collapses: Collapse[];
  /** 崩落後に提案する迂回ルート（なければ null） */
  detour: { x: number; y: number; z: number }[] | null;
  rescue: { eta: number; waitingMsg: boolean; said?: number; /** 場所を伝えた */ told?: boolean } | null;
  /** 季節の天気の型・エビの尻尾（spell.ts） */
  spell: ReturnType<typeof newSpell>;
  /** 道迷い・救助の記録（lost.ts） */
  lost: ReturnType<typeof newLost>;
  /** 紙の地図で現在地を探す（mapread.ts） */
  read: MapRead;
  /** 飛んでいるヘリ（荷揚げ・救助） */
  helis: Heli[];
  /** 次にヘリを出すか決めるまで（ゲーム内の秒） */
  heliCheck: number;
  /** 近くまで来たことのあるヘリポートの小屋（1 回は荷揚げを見られる） */
  heliMet: string[];
  /** 早送りの上限（ヘリを見せるとき）。なければ null */
  scaleCap: number | null;
  /** 経過したゲーム内の時間（秒） */
  t: number;
  /** 実時間の経過（秒） */
  realT: number;
  /** 時刻（時） */
  clock: number;
  /** 出発日からの日数 */
  day: number;
  /** 積雪を計算し直した日（day と同じ数え方） */
  snowDay: number;
  /** 出発日 0 時からの時間（時） */
  hours: number;
  /** 太陽の高度・方位（度） */
  sun: { elev: number; azim: number };
  /** 月（moon.ts）と、2026 年から何年あとの月か（出発ごとに変わる） */
  moon: Moon;
  moonYear: number;
  /** 暗さへの目の慣れ 0〜1 */
  eye: number;
  /** 明るさ 0〜1 */
  light: number;
  rng: Rng;
  events: GameEvent[];
  log: LogEntry[];
  nextId: number;
  /** ハプニングの多さ 0：なし 1：ふつう 2：多い */
  hazardLevel: 0 | 1 | 2;
  /** 地震の自動発生（テスト用） */
  autoQuake: boolean;
  nextQuakeAt: number;
  stats: {
    slips: number; slides: number; rockHits: number; dist: number; up: number; down: number; maxAlt: number; minHp: number;
    summits: string[]; nights: { where: string; style: StayStyle }[]; spent: number; greeted: number; animals: string[];
    /** 歩いていた時間（秒）・背負った最大の重さ */
    walkT: number; maxKg: number;
    /** ヘルメット必携の区間にいた秒数・かぶらずにいた秒数・入った難所 */
    zoneT: number; helmetBad: number; zones: string[];
    repelled: string[]; disturbed: number; photos: number;
    /** 手を貸した回数と、これまでに会った困りごと */
    helped?: number; helpSeen?: TroubleId[];
    /** 道をゆずった回数・トイレの協力金を払った回数（13-3） */
    /** ハシゴ待ちで並んだ時間（秒） */
    queued?: number;
    yielded?: number; tipped?: number;
    /** クマに襲われて、防御姿勢で耐えた */
    guarded?: boolean;
    /** 小槍：頂上に立った・懸垂下降で下りた・頂上で踊った・自分たちだけで登った */
    koyari?: { top?: boolean; down?: boolean; dance?: boolean; lead?: boolean };
    /** ご来光を見た山頂 */
    sunrise: string | null;
    /** 雲海・ブロッケン現象を見た・写真に撮った（cloudsea.ts） */
    sea?: boolean; brocken?: boolean; /** 虹・笠雲・川霧・ダイヤモンド富士を知らせたか */ shows?: { bow?: boolean; cap?: boolean; mist?: boolean; diamond?: boolean }; shots?: { sea?: boolean; brocken?: boolean };
  };
  /** 通った地点の名前（難所を越えたかの判定） */
  touched: Set<string>;
  /** コース（mountains.ts の id）と目指す山頂 */
  courseId: string | null;
  /** 運んでいる荷物（kg）。練習の山のボッカ（bokka.ts） */
  bokkaKg?: number;
  bokkaDone?: boolean;
  targets: string[];
  /** 身につけている物の見た目 */
  look: Cosmetic;
  /** 今いるヘルメットの区間 */
  zone: { name: string; level: 1 | 2 } | null;
  /** 今いる地点の名前 */
  near: string | null;
  /** 今いる小屋（place の id） */
  atHut: string | null;
  /** 小屋の中にいる（interior.ts）。外の自分は入口に立ったまま */
  inside?: Inside | null;
  /** 登山届を出した */
  filed?: boolean;
  /** カイロがあたたかい間（この時刻まで。s.hours） */
  warmUntil?: number;
  /** 泊まった小屋（その夜の夕食・風呂など） */
  checkedIn: string | null;
  /** 足あと（仲間がたどる） */
  crumbs: { x: number; z: number; y: number }[];
  /** 1 フレームの環境（表示用） */
  env: { airC: number; feelC: number; /** 画面に出す体感温度（外の風のまま。服の分は入れない） */ feelOut: number; wind: number; /** 外の風（服で弱める前。画面の表示・音・雨の向き） */ windOut: number; signal: number; surfName: string; slopeDeg: number; exposure: number; snow: number; capacityW: number };
  /** 目的地（ゴール）に着いたあとも歩き続ける */
  freeRoam: boolean;
  /** コース外の歩行（offcourse.ts） */
  off: OffState;
  /** 雪庇・割れ目・踏み跡（snowpack.ts） */
  snow: SnowState;
  /** 新しい雪とぬれた地面（見た目） */
  cover: Cover;
  /** 風の向きと突風（wind.ts） */
  wind: WindState;
  /** 山アプリ（app.ts） */
  app: AppState;
  /** トイレに行きたい度合い（0〜1。1 でがまん。toilet.ts） */
  toilet: number;
  /** ヤマビル（leech.ts）。on：付いている、t：付いてからの秒、told：気づいた、n：回数 */
  leech: { on: number; t: number; told: boolean; n: number };
  /** 暑さ（heat.ts）と、スズメバチの巣（hive.ts）。stung：刺された痛みが続く時刻（s.t） */
  heat: Heat;
  /** 膝・筋肉痛・靴擦れ（legs.ts） */
  legs: Legs;
  /** 穂先のハシゴ待ち（crowd.ts）と、並び終えた時刻 */
  queue?: import('./crowd.ts').Queue | null;
  queueDone?: Record<number, number>;
  hives: Hive[];
  stung?: number;
  /** クマに会ったときの行動（bear.ts） */
  bear: BearState;
  /** 虫・ヒルのできごとを出すか（苦手な人は切れる） */
  bugs: boolean;
  /** 地面の湿りぐあい 0〜1（雨でたまり、半日ほどで乾く） */
  soak: number;
  /** 自然の落石：予告の声から落ちるまでの秒（なければ 0 以下） */
  fallT: number;
  /** 読んだ道標（間違えやすい分岐） */
  readPosts: string[];
  /** 確認モード（場所を選んで見て回る）：道から離れても道迷いにならない */
  sandbox?: boolean;
  /** 「眺める」モード（watch.ts） */
  watch?: Watch | null;
}

export type { Loadout, Terrain, Weather };
