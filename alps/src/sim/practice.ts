// 練習の山（高尾・陣馬、丹沢、谷川岳）の中身：山頂・小屋・登山口・峠・コース・難所と設備。
// 調べた結果と出典は data/sources/regions/<山域>.json（台帳）。ここはその中からゲームで使うものだけを書く。
// 座標は緯度・経度で持ち、地形を作るときに登山道の上へ寄せる（regionplaces.ts）
import type { Course, PeakDef } from './mountains.ts';
import type { HutInfo } from './huts.ts';
import type { Spot } from './features.ts';
import type { ZoneDef } from './zones.ts';
import type { PlaceKind } from './terrain.ts';
import type { RegionId } from './regions.ts';

/** 根拠の確かさ。verified：公式・地図で確かめた、estimated：記録からの推定 */
export type Sure = 'verified' | 'estimated';

export interface At {
  lat: number;
  lon: number;
  sure: Sure;
}

export interface PracticeRegion {
  id: Exclude<RegionId, 'alps'>;
  /** 山頂。map は地図の注記の名前（違うとき） */
  peaks: (PeakDef & At & { kana?: string; map?: string })[];
  /** 小屋・茶屋（避難小屋は shelter） */
  huts: (HutInfo & At & { kind?: 'hut' | 'shelter'; map?: string })[];
  /** 登山口・下山口（駅・バス停） */
  heads: (At & { name: string; note: string })[];
  /** 峠・分かれ道など、コースや道標で使う地点 */
  points: (At & { name: string; kind: PlaceKind; map?: string })[];
  /** 階段・木道・鎖など（features.ts と同じ決め方） */
  spots: Spot[];
  /** ヘルメットの区間 */
  zones: ZoneDef[];
  courses: Course[];
}

export const PRACTICE: PracticeRegion[] = [];

export const practiceOf = (id: RegionId): PracticeRegion | undefined => PRACTICE.find((r) => r.id === id);
