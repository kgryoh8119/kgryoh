// 大会ごとに違うもの。新しい大会は shonan/events/<id>/event.ts に MarathonEvent を書けば、同じ仕組みで動く（docs: shonan/events/README.md）
import type { MapData } from './world';
import type { Results } from './race';
import type * as THREE from 'three';
import type { Course } from './course';
import type { Ground } from './world';
import type { FarData } from './sky';

export interface StartBlock {
  name: string; n: number; where: string;
  /** 待つ場所の中心線（地図の座標 m、[x, y]）。先頭 → 最後尾の順 */
  path: [number, number][];
  /** 幅（m）・1 列の人数・会場から出る時刻（0:00 からの秒） */
  w: number; row: number; go: number;
  /** 先頭から列（queue）に入るまでの道（地図の座標 m）。最後の点に近い所から列に入り、自分の場所まで列の上を歩く */
  route?: [number, number][];
}
/** スタート前の列：スタートラインから後ろへの中心線（地図の座標 m）と、各点の幅（m） */
export interface StartQueue {
  path: [number, number][]; w: number[];
  /** 10km の部が、フルのスタートが閉まるまで止まって待つ所（列の上の、スタートからの距離 m） */
  hold10?: number;
  /** 10km の列が別の道に並ぶとき：その中心線と幅（スタートラインから後ろへ） */
  path10?: [number, number][]; w10?: number[];
}
/** ブロックごとの待機場所（東京など）：号砲までその場所に並び、号砲の後は前のブロックから順に、自分のスタートの時刻に
 *  間に合うように route を歩いてスタートラインへ。path は待つ場所の中心線（先頭 → 最後尾、地図の座標 m）、w は幅、
 *  route は先頭からスタートラインまでの道（先頭の点から始める）。人数は場所の広さの割合で分ける */
export interface Corral { name: string; path: [number, number][]; w: number; route: [number, number][]; ten?: boolean }
export interface DecorateCtx { scene: THREE.Scene; G: Ground; map: MapData; course: Course; nearSigns: THREE.Object3D[] }

export interface MarathonEvent {
  id: string;
  title: string; // 画面の見出し・テロップ（例「第20回 湘南国際マラソン」）
  date: string; // 表示用（例「2025年12月7日（日）」）
  route: string; // 表示用（例「大磯〜江の島〜二宮」）
  results: Results;
  map: MapData;
  /** 号砲・制限・スタート閉鎖（0:00 からの秒） */
  gun: number; limit: number; startClose: number;
  waterKm: number[];
  /** 給水ポイントの番号（waterKm と同じ並び）と、資料で分かる所は置いてある飲み物（12L ボトル本数・20L ジャグ個数） */
  waterInfo?: { n: number; known: boolean; drinks?: string }[];
  /** 給水所の机を道の両側に置く（東京） */
  waterBoth?: boolean;
  /** 給水タンク車を止めておく所（km） */
  waterTanks?: number[];
  food: { km: number; name: string; items: string }[];
  medic: { name: string; km: number[] }[];
  toiletKm: number[];
  /** スタート前の整列（無ければスタートラインの後ろにまっすぐ並ぶ） */
  blocks?: StartBlock[];
  /** 10km の部の待機場所（無ければ号砲の 50 分前から列に並ぶ） */
  blocks10?: StartBlock[];
  /** スタート前の列の形（無ければスタートラインの後ろへまっすぐ） */
  queue?: StartQueue;
  corrals?: Corral[];
  /** 地図の道路データに無い舗装（駐車場・構内の道）：外周（地図の座標 m）。dirt は土の広場 */
  paved?: { name: string; ring: [number, number][]; kind?: 'asphalt' | 'dirt' }[];
  /** 地図の木のデータに無い林（外周、地図の座標 m）：約 7m おきに松を植える */
  woods?: [number, number][][];
  /** 高台（まわりより高い駐車場など）：中は平ら。wall の番号の辺（ring[i]→ring[i+1]）は擁壁とフェンス、ほかの辺はなじませる */
  terraces?: { name: string; ring: [number, number][]; wall: number[] }[];
  /** スタートの形：'tower' 道の横の台（湘南）・'arch' 道をまたぐゲート。side は台の横の位置（m、左が＋） */
  start: { kind: 'tower' | 'arch'; side: number };
  /** 定点カメラにする地名（地図の注記の名前）と表示名 */
  cams: [string, string][];
  /** 「見る場所」のボタン：名前と、コース上の距離（m、地図の上）か特別な場所 */
  views: { label: string; d?: number; km?: number; turn?: number; dist: number; polar: number; az: number }[];
  /** 折り返しの看板（map.turns と同じ並び）・短い名前（グラフ・カメラ）・10km の部の折り返し */
  turnNames: string[]; turnShort: string[]; turnNames10?: string[];
  /** スタート地点の名前（画面の上の表示）・短い種目の名前（看板。無ければ「10km」） */
  startName: string; tenName?: string;
  /** 'shonan'：湘南だけの飾り・ミニ種目・説明を出す */
  extras?: 'shonan';
  /** 都心の大会：地面を舗装の色に */
  urban?: boolean;
  /** 説明の欄（ほかの大会）：出典と推定の注記（HTML の li の中身） */
  notes?: string[];
  /** トップ画面の説明と、見出しの下の 1 行 */
  sub?: string;
  /** 大会ごとの建物・飾り（水族館・駅など） */
  decorate?: (ctx: DecorateCtx) => void;
  /** 取り除く地図の建物（作った建物と重なる所） */
  dropBuildings?: (map: MapData) => void;
  /** 応援の多い所（緯度・経度、何倍か、広がり m）。コースがその近くを通るたびに多くする。cheerBase は 1m あたりの基本の人数 */
  cheerSpots?: { lat: number; lon: number; w: number; r: number }[];
  cheerBase?: number;
  /** 太陽の計算：緯度・経度・大会の日（1 月 1 日からの日数） */
  sun: { lat: number; lon: number; doy: number };
  /** 遠くの山（tools/build_far.py） */
  far?: FarData;
  sources: string; // 出典（説明の欄）
}
