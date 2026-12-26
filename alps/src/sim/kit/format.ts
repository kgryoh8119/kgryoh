// 山を 1 つ増やすときの書式。regions/<id>/ の region・items・huts・views を、この形で書く。
// どの物にも、種類・場所・大きさ・形・季節・確かさ・誤差・出どころを書く。足りなければ、型の検査か、npm run check:region（scripts/kit/faults.mts）が 1 行ずつ出して止まる。
// ここは型だけ。ゲームの部品へ渡すのは index.ts（表の形）と place.ts（道の線の上へ置く）
import type { FujiLook } from '../fujihuts.ts';
import type { RockSet } from '../granite.ts';
import type { LandDef } from '../landmarks.ts';
import type { HutDates } from '../hutopen.ts';
import type { SiteBlock } from '../hutsites.ts';
import type { PondDef } from '../ponds.ts';
import type { PracticeRegion } from '../practice.ts';
import type { RegionDef, RegionId } from '../regions.ts';
import type { Gear } from '../ridgegear.ts';
import type { BoardLook, RouteBit, RouteBitKind } from '../routebits.ts';
import type { SpanDef } from '../spans.ts';
import type { WayDef } from '../ways.ts';
import type { SourceId } from '../evidence.ts';

/** 緯度・経度。1e-5 度が約 1 m */
export type LL = [lat: number, lon: number];
export type Level = 'verified' | 'estimated';
/** 確かさ：形と場所を別々に */
export interface Certain { shape: Level; place: Level }
/** 1 年中あるか、ある月日の間だけか（[4, 25] = 4 月 25 日）、その小屋が開いている日だけか */
export type When = 'all' | [on: [number, number], off: [number, number]] | { hut: string };

/** 道の線：region.ts の lines。点を通る、登山道の上のいちばん短い道。smooth は、向きをならす前後の長さ（m） */
export interface Line { via: LL[]; smooth?: number }
/** 線の上の距離（m）：始まりから、または、この点にいちばん近い所から */
export type S = number | { near: LL; plus?: number };
/** 向き：path 道を向く・comer 線を進んで来る人を向く・goer 線の先を向く・数字は方位（度、北から時計回り） */
export type Face = 'path' | 'comer' | 'goer' | number;

/** 点に置く。spots は点から [東, 南, 方位, 長さ]（m・度） */
export interface AtPlace { at: LL; az?: number; spots?: [e: number, s: number, az?: number, L?: number][] }
/** 線のわきに 1 つ。side は線の進む向きの右が 1、左が -1。o は道のまん中からの離れ。straight は、道の側へ傾けない。spots は s から [先へ, 横へ（右が正）, 方位, 長さ] */
export interface LinePlace { line: string; s: S; side: 1 | -1; o: number; on?: number; face?: Face; straight?: true; spots?: [ds: number, o: number, az?: number, L?: number][] }
/** 線に沿って、長さ size.L の物を続けて並べる。both は両わき。gap は道からあける幅。bend は、曲がり角の内がわにも置く */
export interface RunPlace { line: string; runs: [S, S][]; side: 1 | -1 | 'both'; o: number; gap: number; bend?: true }
/** 線に沿って、every m ごとに。alt は左右かわるがわる（side から） */
export interface EveryPlace { line: string; from: S; to: S; every: number; side: 1 | -1; alt?: true; o: number; gap?: number }
/** 点からの [東, 南] を結ぶ折れ線に沿って */
export interface PolyPlace { at: LL; poly: [number, number][] }
/** その山のファイル（extra.ts）の専用のコードが置く。at は、だいたいのまん中 */
export interface CodePlace { at: LL; code: string }
export type BitPlace = AtPlace | LinePlace | RunPlace | EveryPlace | PolyPlace | CodePlace;
export interface Ends { a: LL; b: LL }

interface Base {
  id: string;
  /** 根拠の表に出す名前 */
  name: string;
  /** 長さ・幅・高さ（m）。1 つは書く */
  size: { L?: number; W?: number; H?: number };
  season: When;
  sure: Certain;
  /** 場所の誤差（±m） */
  errM: number;
  src: SourceId[];
  /** 根拠の文。「…は推定」の文が、README の「推定」の列になる。同じ根拠の物が別にあれば with にその id */
  note: string | { with: string };
  /** 直した記録（あれば） */
  fix?: string;
}
type On<K extends string, P, D> = Base & { kind: K; place: P } & (object extends D ? { part?: D } : { part: D });
export type BitItem = On<RouteBitKind, BitPlace, Partial<Pick<RouteBit, 'text' | 'look' | 'up' | 'hang' | 'band'>>>;
export type PostItem = On<'post', AtPlace | LinePlace, { look: BoardLook; rows: [text: string, L: number][]; gap?: number; h?: number }>;
export type Item =
  | On<'bridge', Ends, Omit<SpanDef, 'a' | 'b' | 'w' | 'lift' | 'name'> & { name?: string }>
  | On<'way', Ends, Omit<WayDef, 'a' | 'b' | 'hw' | 'name'> & { name?: string }>
  | On<'chain', Ends, Pick<Gear, 'pin' | 'twin' | 'hang' | 'rust' | 'both'>>
  | On<'pond', { ring: LL[] }, Omit<PondDef, 'at' | 'name'>>
  | On<'rock', { at: LL }, Omit<RockSet, 'at' | 'name'> & { name?: string }>
  | On<'ropeway', { via: LL[] }, Omit<NonNullable<LandDef['ropes']>[number], 'posts' | 'h' | 'note'>>
  | On<'plaza', { at: LL }, Omit<NonNullable<LandDef['plazas']>[number], 'at' | 'r'>>
  | On<'station', { at: LL }, object>
  | PostItem | BitItem;

/** 小屋と建物。hut は泊まれる小屋（name は地点の名前）、bld は泊まれない建物 */
export interface KitHut {
  id: string;
  name: string;
  kind: 'hut' | 'bld';
  /** いちばん大きい棟のまん中 */
  at: LL;
  /** 棟：at から東・南（m）、長さ・幅、長い辺の方位、正面の方位、床の標高、形 */
  blocks: ({ e: number; s: number; L: number; W: number; az: number; front: number; look: FujiLook } & Partial<Omit<SiteBlock, 'fj' | 'fl'>>)[];
  /** 描き方の土台の色（なければ、はじめの棟の色） */
  paint?: { wall: [number, number, number]; trim: [number, number, number]; roof: [number, number, number] };
  /** 開いている期間。year は一年中（山域ぜんぶが一年中の所）、none は人が泊まらない建物 */
  open: HutDates | 'year' | 'none';
  sure: Certain;
  errM: number;
  src: SourceId[];
  note: string;
  fix?: string;
}

export interface View {
  id: string;
  /** 確認モードの一覧の見出しと名前、近くの地点の名前 */
  group: string; name: string; place: string;
  /** 目の位置と見る先：緯度・経度・地面からの高さ（m） */
  from: [number, number, number]; to: [number, number, number];
  when: { season: 'spring' | 'rainy' | 'summer' | 'autumn' | 'winter'; hour: number }[];
  /** 見比べた写真の出どころ（写真は入れない） */
  photo: SourceId;
  /** 見比べる所 */
  look: string[];
}

export interface KitRegion {
  id: RegionId;
  name: string;
  /** 道の設備と小屋の調べがすんだ範囲（part は山域の一部だけ） */
  scope: 'all' | 'part';
  alpine: boolean;
  /** この山で増えてよい容量（MB） */
  budgetMB: number;
  /** 公表の標高 */
  official: { name: string; alt: number; src: string }[];
  /** 記録で数えた数。items と huts がこれと違えば止まる */
  counts: { chain: number; bridge: number; way: number; hut: number; src: string };
  lines: Record<string, Line>;
  def?: RegionDef;
  /** 地点・小屋の設備と値段・コース */
  practice?: PracticeRegion;
}
export interface Kit { region: KitRegion; items: Item[]; huts: KitHut[]; views: View[] }
