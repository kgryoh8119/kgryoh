// ゲームの状態（描画・DOM には依存しない）
import type { Terrain } from './terrain.ts';
import type { Loadout } from './gear.ts';
import type { Weather } from './weather.ts';
import type { Rng } from './rng.ts';

export type Mode =
  | 'walk'
  | 'down' // 転倒・滑落のあと起き上がるまで
  | 'slide' // 滑落中
  | 'treat' // 応急処置中
  | 'bivouac' // ビバーク中
  | 'dead'
  | 'goal' // 北穂高小屋に到着
  | 'escaped' // エスケープルートで下山
  | 'rescued'; // 救助された

export const ENDED: Mode[] = ['dead', 'goal', 'escaped', 'rescued'];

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
}

export interface Player {
  x: number;
  z: number;
  y: number;
  heading: number;
  hp: number;
  stamina: number;
  /** 体の中心の温度（°C） */
  core: number;
  mental: number;
  mode: Mode;
  modeT: number;
  careful: boolean;
  hurry: boolean;
  wearDown: boolean;
  wearRain: boolean;
  /** 0 なし / 1 骨折（未処置）/ 2 固定済み */
  fracture: 0 | 1 | 2;
  /** 出血（1 秒あたりに減る体力。0 なら出血なし） */
  bleeding: number;
  /** 遭難（登山道から外れた） */
  lost: boolean;
  /** 服の濡れ 0〜1 */
  wet: number;
  slide: Slide | null;
  /** 表示用：直前の移動 */
  speed: number;
  grade: number;
  metabolicW: number;
  moving: boolean;
  /** 直前に移動を止められた理由 */
  blocked: string | null;
  /** 低体温の段階（知らせを一度だけ出す） */
  hypo: string | null;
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
  text: string;
  level: 'info' | 'good' | 'warn' | 'danger';
}

export type GameEvent =
  | { type: 'log'; entry: LogEntry }
  | { type: 'banner'; text: string; level: LogEntry['level']; dur: number }
  | { type: 'hit'; dmg: number; head: boolean }
  | { type: 'terrain' }
  | { type: 'end'; mode: Mode };

export interface GameState {
  terrain: Terrain;
  gear: Loadout;
  player: Player;
  weather: Weather;
  quake: Quake | null;
  rocks: Rock[];
  collapses: Collapse[];
  /** 崩落後に提案する迂回ルート（なければ null） */
  detour: { x: number; y: number; z: number }[] | null;
  rescue: { eta: number; waitingMsg: boolean } | null;
  /** 経過時間（実時間の秒） */
  t: number;
  /** 時刻（時） */
  clock: number;
  rng: Rng;
  events: GameEvent[];
  log: LogEntry[];
  nextRockId: number;
  /** 自動の地震（テスト用タイマー） */
  autoQuake: boolean;
  nextQuakeAt: number;
  /** 自動の滑落判定テスト（一定間隔で強制的に足を滑らせる） */
  stats: { slips: number; slides: number; rockHits: number; dist: number; maxAlt: number; minHp: number };
  /** 今いる地点（小屋など）の名前 */
  near: string | null;
  atHut: boolean;
  /** 1 フレームの環境（表示用） */
  env: { airC: number; feelC: number; wind: number; signal: number; surfName: string; slopeDeg: number; exposure: number };
}

export type { Loadout, Terrain, Weather };
