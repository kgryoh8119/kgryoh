// 装備（パッキング）。重さ・かさと、持っていると使える行動
export type ItemId =
  | 'water' | 'food' | 'down' | 'rain' | 'helmet' | 'axe' | 'tsuelt' | 'bell'
  | 'firstaid' | 'lamp' | 'phone' | 'tent' | 'map' | 'camera';

export interface ItemDef {
  id: ItemId;
  name: string;
  /** kg */
  kg: number;
  /** ザックの中で使う容量（L）。外付けできるものは 0 */
  liters: number;
  note: string;
}

export const ITEMS: ItemDef[] = [
  { id: 'water', name: '水 2L', kg: 2.0, liters: 2.2, note: '飲むとスタミナの回復が早まる（今回は重さのみ）' },
  { id: 'food', name: '行動食・食料', kg: 1.2, liters: 3, note: '同上（今回は重さのみ）' },
  { id: 'down', name: '防寒着（ダウン）', kg: 0.4, liters: 4, note: '着ると冷えにくい（G で着脱）' },
  { id: 'rain', name: 'レインウェア上下', kg: 0.5, liters: 2, note: '雨で濡れない・風を防ぐ（R で着脱）' },
  { id: 'helmet', name: 'ヘルメット', kg: 0.35, liters: 0, note: '頭への落石ダメージを大きく減らす' },
  { id: 'axe', name: 'ピッケル', kg: 0.5, liters: 0, note: '滑落停止の成功率が大きく上がる' },
  { id: 'tsuelt', name: 'ツェルト', kg: 0.3, liters: 1, note: 'ビバーク（B）で風雨をしのぐ' },
  { id: 'bell', name: '熊鈴', kg: 0.05, liters: 0, note: '樹林帯でクマを遠ざける（今後の版で）' },
  { id: 'firstaid', name: 'ファーストエイドキット', kg: 0.4, liters: 1, note: '応急処置（H）：止血・骨折の固定（2 回分）' },
  { id: 'lamp', name: 'ヘッドランプ', kg: 0.1, liters: 0.3, note: '夜に歩ける（今後の版で）' },
  { id: 'phone', name: 'スマートフォン・予備電池', kg: 0.3, liters: 0.3, note: '電波があれば救助要請（T）・緊急地震速報' },
  { id: 'tent', name: 'テント・寝袋', kg: 2.6, liters: 14, note: 'ビバークがずっと暖かい（重い）' },
  { id: 'map', name: '地図・コンパス', kg: 0.1, liters: 0.2, note: 'ミニマップに道を表示（M）' },
  { id: 'camera', name: '一眼カメラ・三脚', kg: 1.9, liters: 4, note: '思い出は増えるが、ただ重い' },
];

export const PACK = { baseKg: 1.4, capacity: 30, recommendKg: 10, maxKg: 18 } as const;

export const DEFAULT_LOADOUT: ItemId[] = ['water', 'food', 'down', 'rain', 'helmet', 'firstaid', 'phone', 'map', 'tsuelt'];

export interface Loadout {
  items: Set<ItemId>;
  /** 応急処置の残り回数 */
  firstAidLeft: number;
}

export function makeLoadout(ids: Iterable<ItemId>): Loadout {
  const items = new Set(ids);
  return { items, firstAidLeft: items.has('firstaid') ? 2 : 0 };
}

export const has = (l: Loadout, id: ItemId) => l.items.has(id);

export function packKg(l: Loadout | Set<ItemId>): number {
  const set = l instanceof Set ? l : l.items;
  let kg: number = PACK.baseKg;
  for (const it of ITEMS) if (set.has(it.id)) kg += it.kg;
  return kg;
}

export function packLiters(l: Loadout | Set<ItemId>): number {
  const set = l instanceof Set ? l : l.items;
  let v = 0;
  for (const it of ITEMS) if (set.has(it.id)) v += it.liters;
  return v;
}

export function packCheck(set: Set<ItemId>): { ok: boolean; msg: string } {
  const L = packLiters(set), kg = packKg(set);
  if (L > PACK.capacity) return { ok: false, msg: `ザックに入りきらない（${L.toFixed(1)}L / ${PACK.capacity}L）` };
  if (kg > PACK.maxKg) return { ok: false, msg: `重すぎて背負えない（${kg.toFixed(1)}kg / 上限 ${PACK.maxKg}kg）` };
  if (kg > PACK.recommendKg) return { ok: true, msg: `重め（${kg.toFixed(1)}kg）：疲れやすく、滑りやすい` };
  return { ok: true, msg: `${kg.toFixed(1)}kg・${L.toFixed(1)}L` };
}
