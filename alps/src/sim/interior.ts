// 山小屋の中。実在の小屋の間取り・内装は再現せず、小屋の大きさから 4 つの共用の内装を選ぶ：
// 大型の山荘（lodge）・中くらいの小屋（hut）・小さな小屋（cottage）・無人の避難小屋／冬期小屋（shelter）。
// 外の位置（小屋の中心・床の高さ）だけは実際の小屋に合わせ、部屋の奥の窓を見晴らしのよい側へ向ける。
// そのため、窓の外には本物の地形の稜線が、正しい方角と高さで見える（描き方は render/interior.ts）。
import type { GameState } from './state.ts';
import type { Input } from './game.ts';
import { heightBase, inField, type HutBox, type Place, type Terrain } from './terrain.ts';
import type { HutInfo } from './huts.ts';

export type RoomKind = 'lodge' | 'hut' | 'cottage' | 'shelter';
export type SpotId = 'door' | 'desk' | 'shop' | 'stove' | 'table' | 'window' | 'post' | 'packs' | 'hall' | 'bench' | 'board';

/** 部屋の中の座標：戸口に立って奥を見て、z が奥（＋）、x は左（＋） */
export interface Furn {
  k: 'counter' | 'backshelf' | 'shelf' | 'island' | 'stove' | 'lowtable' | 'bench' | 'shoes' | 'packs' | 'post' | 'board' | 'noren' | 'windowseat' | 'broom' | 'wood';
  x: number; z: number;
  /** 半分の幅（x）・奥行き（z）と高さ */
  w: number; d: number; h: number;
  /** ぶつからない（壁に掛かっている物など） */
  open?: boolean;
}
export interface RoomSpot { id: SpotId; name: string; icon: string; x: number; z: number; r: number; /** 向く方（部屋の中の向き。0 が奥） */ face: number }
export interface RoomWin { side: 'back' | 'left' | 'right'; /** 壁に沿った中心と幅の半分 */ a: number; w: number; y0: number; y1: number }
export interface Seat { x: number; z: number; face: number; /** 立っている（ストーブのまわり） */ stand?: boolean }
export interface RoomDef {
  kind: RoomKind; label: string;
  hw: number; hd: number; h: number;
  /** 土間と床の境の z と、床の高さ（土間が 0） */
  doma: number; step: number;
  furn: Furn[]; spots: RoomSpot[]; wins: RoomWin[]; seats: Seat[];
  /** 受付の人の立つ所 */
  staff?: Seat;
}

const L = Math.PI / 2, R = -Math.PI / 2, F = Math.PI;

export const ROOMS: Record<RoomKind, RoomDef> = {
  lodge: {
    kind: 'lodge', label: '大型の山荘', hw: 7.6, hd: 5.4, h: 3.1, doma: -3.3, step: 0.18,
    furn: [
      { k: 'counter', x: -5.1, z: -0.5, w: 0.36, d: 1.75, h: 1.02 },
      { k: 'backshelf', x: -7.35, z: -0.5, w: 0.22, d: 1.7, h: 2.1 },
      { k: 'shelf', x: -7.32, z: 3.35, w: 0.25, d: 1.75, h: 1.95 },
      { k: 'island', x: -4.6, z: 3.5, w: 0.5, d: 1.0, h: 0.86 },
      { k: 'stove', x: -0.7, z: 0.1, w: 0.72, d: 0.62, h: 1.0 },
      { k: 'bench', x: -0.7, z: -1.75, w: 0.95, d: 0.2, h: 0.42 },
      { k: 'bench', x: 1.0, z: 0.1, w: 0.2, d: 0.9, h: 0.42 },
      { k: 'lowtable', x: 4.6, z: 3.1, w: 1.35, d: 0.46, h: 0.36 },
      { k: 'lowtable', x: 4.6, z: 0.2, w: 1.35, d: 0.46, h: 0.36 },
      { k: 'windowseat', x: 0.2, z: 5.12, w: 2.4, d: 0.22, h: 0.44 },
      { k: 'shoes', x: 3.3, z: -5.17, w: 1.6, d: 0.2, h: 1.35 },
      { k: 'packs', x: 6.2, z: -4.7, w: 1.2, d: 0.55, h: 1.5 },
      { k: 'bench', x: 3.3, z: -4.1, w: 1.1, d: 0.2, h: 0.42 },
      { k: 'post', x: -2.5, z: -5.1, w: 0.34, d: 0.24, h: 1.3 },
      { k: 'board', x: -4.7, z: -5.36, w: 1.3, d: 0.04, h: 2.2, open: true },
      { k: 'noren', x: 7.56, z: -2.0, w: 0.04, d: 0.75, h: 2.1, open: true },
      { k: 'wood', x: -2.0, z: 0.1, w: 0.25, d: 0.45, h: 0.5 },
    ],
    spots: [
      { id: 'door', name: '外に出る', icon: '🚪', x: 0, z: -4.9, r: 1.15, face: F },
      { id: 'desk', name: '受付', icon: '🛎', x: -4.2, z: -0.5, r: 1.5, face: R },
      { id: 'shop', name: '売店', icon: '🛍', x: -6.05, z: 3.4, r: 1.6, face: R },
      { id: 'stove', name: 'ストーブ', icon: '🔥', x: -0.7, z: -1.1, r: 1.2, face: 0 },
      { id: 'table', name: '食卓', icon: '🍛', x: 4.6, z: 1.65, r: 1.7, face: 0 },
      { id: 'window', name: '窓の外を見る', icon: '🏔', x: 0.2, z: 4.6, r: 1.35, face: 0 },
      { id: 'post', name: '登山届ポスト', icon: '📮', x: -2.5, z: -4.45, r: 1.0, face: F },
      { id: 'board', name: '掲示板', icon: '📋', x: -4.8, z: -4.6, r: 1.2, face: F },
      { id: 'packs', name: 'ザック置き場', icon: '🎒', x: 6.1, z: -3.6, r: 1.2, face: F },
      { id: 'hall', name: '廊下（客室・洗面所）', icon: '🚻', x: 6.9, z: -2.0, r: 1.2, face: L },
    ],
    wins: [
      { side: 'back', a: 0.2, w: 2.3, y0: 0.95, y1: 2.45 }, { side: 'back', a: 4.7, w: 1.6, y0: 0.95, y1: 2.45 }, { side: 'back', a: -4.4, w: 1.1, y0: 1.25, y1: 2.45 },
      { side: 'left', a: 3.0, w: 1.1, y0: 0.95, y1: 2.35 }, { side: 'left', a: 0.3, w: 1.1, y0: 0.95, y1: 2.35 },
    ],
    seats: [
      { x: 3.9, z: 2.2, face: 0 }, { x: 5.4, z: 1.1, face: F }, { x: 1.0, z: -1.15, face: -0.7, stand: true }, { x: 5.3, z: 4.05, face: F }, { x: 3.8, z: -0.7, face: 0 }, { x: 4.7, z: 2.2, face: 0 },
    ],
    staff: { x: -6.2, z: -0.4, face: L },
  },
  hut: {
    kind: 'hut', label: '中くらいの小屋', hw: 5.0, hd: 4.0, h: 2.65, doma: -2.3, step: 0.18,
    furn: [
      { k: 'counter', x: -3.1, z: -0.7, w: 0.32, d: 1.15, h: 1.0 },
      { k: 'backshelf', x: -4.8, z: -0.7, w: 0.18, d: 1.1, h: 1.9 },
      { k: 'shelf', x: -4.76, z: 2.4, w: 0.22, d: 1.35, h: 1.8 },
      { k: 'stove', x: -0.4, z: -0.2, w: 0.62, d: 0.56, h: 0.95 },
      { k: 'bench', x: -0.4, z: -1.75, w: 0.8, d: 0.19, h: 0.42 },
      { k: 'lowtable', x: 2.9, z: 1.9, w: 1.15, d: 0.42, h: 0.36 },
      { k: 'windowseat', x: -0.6, z: 3.74, w: 1.5, d: 0.2, h: 0.44 },
      { k: 'shoes', x: 2.2, z: -3.79, w: 1.0, d: 0.18, h: 1.2 },
      { k: 'packs', x: 4.2, z: -3.4, w: 0.75, d: 0.5, h: 1.4 },
      { k: 'post', x: -1.8, z: -3.72, w: 0.32, d: 0.22, h: 1.3 },
      { k: 'board', x: -3.4, z: -3.96, w: 0.9, d: 0.04, h: 2.0, open: true },
      { k: 'noren', x: 4.96, z: -1.3, w: 0.04, d: 0.65, h: 2.0, open: true },
      { k: 'wood', x: -1.55, z: -0.1, w: 0.22, d: 0.4, h: 0.45 },
    ],
    spots: [
      { id: 'door', name: '外に出る', icon: '🚪', x: 0, z: -3.5, r: 1.0, face: F },
      { id: 'desk', name: '受付', icon: '🛎', x: -2.35, z: -0.7, r: 1.2, face: R },
      { id: 'shop', name: '売店', icon: '🛍', x: -3.9, z: 2.4, r: 1.4, face: R },
      { id: 'stove', name: 'ストーブ', icon: '🔥', x: -0.4, z: -1.25, r: 1.0, face: 0 },
      { id: 'table', name: '食卓', icon: '🍛', x: 2.9, z: 0.95, r: 1.4, face: 0 },
      { id: 'window', name: '窓の外を見る', icon: '🏔', x: -0.6, z: 3.2, r: 1.2, face: 0 },
      { id: 'post', name: '登山届ポスト', icon: '📮', x: -1.8, z: -3.05, r: 0.9, face: F },
      { id: 'board', name: '掲示板', icon: '📋', x: -3.5, z: -3.2, r: 1.0, face: F },
      { id: 'packs', name: 'ザック置き場', icon: '🎒', x: 4.1, z: -2.5, r: 0.9, face: F },
      { id: 'hall', name: '廊下（客室・洗面所）', icon: '🚻', x: 4.3, z: -1.3, r: 1.0, face: L },
    ],
    wins: [
      { side: 'back', a: -0.6, w: 1.6, y0: 0.95, y1: 2.15 }, { side: 'back', a: 3.0, w: 1.2, y0: 0.95, y1: 2.15 }, { side: 'left', a: 1.6, w: 1.0, y0: 0.95, y1: 2.1 },
    ],
    seats: [{ x: 2.4, z: 2.8, face: F }, { x: 3.6, z: 0.95, face: 0 }, { x: 0.75, z: -0.9, face: -0.8, stand: true }, { x: 2.3, z: 0.95, face: 0 }],
    staff: { x: -4.0, z: -0.6, face: L },
  },
  cottage: {
    kind: 'cottage', label: '小さな小屋', hw: 3.7, hd: 3.2, h: 2.4, doma: -1.5, step: 0.16,
    furn: [
      { k: 'counter', x: -2.2, z: 0.2, w: 0.28, d: 0.85, h: 0.98 },
      { k: 'shelf', x: -3.48, z: 2.1, w: 0.2, d: 0.95, h: 1.65 },
      { k: 'stove', x: 0.2, z: 0.2, w: 0.55, d: 0.5, h: 0.9 },
      { k: 'lowtable', x: 2.1, z: 1.7, w: 0.85, d: 0.4, h: 0.36 },
      { k: 'bench', x: 2.2, z: -2.85, w: 1.1, d: 0.19, h: 0.42 },
      { k: 'post', x: -1.6, z: -2.93, w: 0.3, d: 0.2, h: 1.3 },
      { k: 'board', x: -2.75, z: -3.16, w: 0.6, d: 0.04, h: 1.9, open: true },
      { k: 'noren', x: 3.66, z: -0.5, w: 0.04, d: 0.55, h: 1.95, open: true },
      { k: 'wood', x: 1.2, z: 0.3, w: 0.2, d: 0.35, h: 0.4 },
    ],
    spots: [
      { id: 'door', name: '外に出る', icon: '🚪', x: 0, z: -2.7, r: 0.9, face: F },
      { id: 'desk', name: '受付', icon: '🛎', x: -1.5, z: 0.2, r: 1.0, face: R },
      { id: 'shop', name: '売店', icon: '🛍', x: -2.7, z: 2.0, r: 1.1, face: R },
      { id: 'stove', name: 'ストーブ', icon: '🔥', x: 0.2, z: -0.75, r: 0.9, face: 0 },
      { id: 'table', name: '食卓', icon: '🍛', x: 2.1, z: 0.85, r: 1.0, face: 0 },
      { id: 'window', name: '窓の外を見る', icon: '🏔', x: -0.3, z: 2.65, r: 1.1, face: 0 },
      { id: 'post', name: '登山届ポスト', icon: '📮', x: -1.6, z: -2.3, r: 0.8, face: F },
      { id: 'hall', name: '廊下（客室・洗面所）', icon: '🚻', x: 3.1, z: -0.5, r: 0.8, face: L },
    ],
    wins: [{ side: 'back', a: -0.3, w: 1.15, y0: 0.95, y1: 2.0 }, { side: 'left', a: 1.7, w: 0.8, y0: 0.95, y1: 1.95 }],
    seats: [{ x: 1.7, z: 2.6, face: F }, { x: 2.6, z: 0.85, face: 0 }],
    staff: { x: -3.0, z: 0.25, face: L },
  },
  // 土間と板張りの床だけ
  shelter: {
    kind: 'shelter', label: '無人の避難小屋', hw: 2.7, hd: 2.2, h: 2.35, doma: -0.7, step: 0.42,
    furn: [{ k: 'broom', x: -2.45, z: -2.0, w: 0.12, d: 0.1, h: 1.3, open: true }],
    spots: [
      { id: 'door', name: '外に出る', icon: '🚪', x: 0, z: -1.75, r: 0.75, face: F },
      { id: 'bench', name: '板の間', icon: '🪵', x: 1.5, z: 0.5, r: 1.1, face: 0 },
      { id: 'window', name: '窓の外を見る', icon: '🏔', x: -0.6, z: 1.65, r: 0.95, face: 0 },
    ],
    wins: [{ side: 'back', a: -0.6, w: 0.62, y0: 1.2, y1: 2.0 }],
    seats: [{ x: 2.0, z: 1.3, face: -2.2 }, { x: 1.2, z: 1.6, face: F }],
  },
};

export interface Inside {
  placeId: string;
  /** 小屋の名前（文字だけ） */
  name: string;
  room: RoomKind;
  /** 人がいる小屋か（無人の避難小屋・冬期小屋なら false） */
  manned: boolean;
  /** 冬期小屋として使っている */
  winter: boolean;
  /** 部屋の中心と床（土間）の高さ、奥の向き（ワールド） */
  cx: number; cz: number; y: number; yaw: number;
  /** 部屋の中の自分 */
  x: number; z: number; heading: number;
  moving: boolean; speed: number;
  /** いちばん近い所 */
  near: SpotId | null;
  /** 窓の正面のあたりに見える山（地形で隠れない物だけ。近い順ではなく目立つ順） */
  sights: { name: string; km: number; off: number; /** 見上げる角（tan） */ el: number }[];
}

// ---------------------------------------------------------------- どの部屋にするか

/** 小屋の大きさから部屋を選ぶ。入れないときは null */
export function roomFor(place: Pick<Place, 'kind'>, hut: HutInfo | undefined, open: boolean): { room: RoomKind; manned: boolean; winter: boolean } | null {
  if (place.kind === 'shelter') return { room: 'shelter', manned: false, winter: false };
  if (place.kind !== 'hut' || !hut) return null;
  // 泊まれず売店もない建物（休業中とされる所など）は、中を作らない
  if (!hut.lodge && !hut.shop && !hut.meal) return null;
  if (!open) return hut.winterRoom ? { room: 'shelter', manned: false, winter: true } : null;
  const cap = hut.cap ?? 0;
  return { room: cap >= 180 ? 'lodge' : cap >= 60 ? 'hut' : 'cottage', manned: true, winter: false };
}

/** 中に入る建物の箱（本館のうち、いちばん大きい棟） */
export function roomBox(t: Terrain, placeId: string): HutBox | null {
  let best: HutBox | null = null;
  for (const h of t.huts) if (h.placeId === placeId && !h.annex && (!best || h.hw * h.hd > best.hw * best.hd)) best = h;
  return best;
}

const FAMOUS = /^(槍ヶ岳|奥穂高岳|北穂高岳|前穂高岳|燕岳|大天井岳|常念岳|笠ヶ岳|双六岳|鷲羽岳|水晶岳|薬師岳|塔ノ岳|丹沢山|蛭ヶ岳|大山|谷川岳|高尾山|焼岳)$/;
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const CURV = 1 / (2 * (6371000 / 0.87));

/** 目の高さ ey から方角 yaw の、地形の作る見通しの線の上がり角（tan）。maxR まで */
function skyline(t: Terrain, x: number, z: number, ey: number, yaw: number, r0: number, maxR: number): number {
  let top = -1;
  for (let r = r0; r < maxR; r *= 1.09) {
    const px = x + Math.sin(yaw) * r, pz = z + Math.cos(yaw) * r;
    if (!inField(t, px, pz)) break;
    top = Math.max(top, (heightBase(t, px, pz) - r * r * CURV - ey) / r);
  }
  return top;
}

/** 部屋の奥（大きな窓）を向ける方角と、そこから見える山。建物の向きの 4 通りから、見晴らしのよい側を選ぶ */
export function outlook(t: Terrain, hb: Pick<HutBox, 'x' | 'z' | 'rot' | 'floor'>): { yaw: number; sights: Inside['sights'] } {
  const ey = hb.floor + 1.55;
  let best = { yaw: hb.rot, score: -1e9, sights: [] as Inside['sights'] };
  const peaks = t.places.filter((p) => p.kind === 'peak').map((p) => {
    const q = p.top ?? p, d = Math.hypot(q.x - hb.x, q.z - hb.z), az = Math.atan2(q.x - hb.x, q.z - hb.z);
    const el = (q.y - d * d * CURV - ey) / Math.max(d, 1);
    return { name: p.name, d, az, el, seen: d > 120 && el >= skyline(t, hb.x, hb.z, ey, az, 8, d * 0.96) - 0.004 };
  }).filter((p) => p.seen);
  for (let k = 0; k < 4; k++) {
    const yaw = hb.rot + (k * Math.PI) / 2;
    let score = 0;
    // 近くの斜面で窓がふさがらない（15 度おきの 7 本）
    for (let i = -3; i <= 3; i++) {
      const s = skyline(t, hb.x, hb.z, ey, yaw + i * 0.2, 7, 220);
      score -= Math.max(0, s + 0.05) * 6;
    }
    const sights = peaks.map((p) => ({ name: p.name, km: p.d / 1000, el: p.el, off: angDiff(p.az, yaw), w: (FAMOUS.test(p.name) ? 2 : 0.4) * Math.min(1, 6 * Math.max(0.05, p.el + 0.12)) * (p.name === '槍ヶ岳' ? 2.2 : 1) }))
      .filter((p) => Math.abs(p.off) < 0.75);
    score += Math.min(6, sights.reduce((a, p) => a + p.w * (1 - Math.abs(p.off) * 0.6), 0));
    // 槍ヶ岳がすぐ目の前の小屋では、いちばん大きな窓を槍に向ける
    if (sights.some((p) => p.name === '槍ヶ岳' && p.km < 1.2 && Math.abs(p.off) < 0.72)) score += 14;
    if (score > best.score) best = { yaw, score, sights: sights.sort((a, b) => b.w - a.w).slice(0, 4).map(({ name, km, off, el }) => ({ name, km, off, el })) };
  }
  return { yaw: Math.atan2(Math.sin(best.yaw), Math.cos(best.yaw)), sights: best.sights };
}

// ---------------------------------------------------------------- 出入りと歩き

/** 部屋の中の座標からワールドへ */
export const roomToWorld = (i: Pick<Inside, 'cx' | 'cz' | 'yaw'>, x: number, z: number): [number, number] => {
  const c = Math.cos(i.yaw), s = Math.sin(i.yaw);
  return [i.cx + x * c + z * s, i.cz - x * s + z * c];
};
/** ワールドの向き（dx, dz）を部屋の中の向きへ */
export const dirToRoom = (yaw: number, dx: number, dz: number): [number, number] => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [dx * c - dz * s, dx * s + dz * c];
};
/** 床の高さ（土間が 0。段はなめらかに上がる） */
export function floorAt(d: RoomDef, z: number): number {
  const u = (z - d.doma + 0.12) / 0.24;
  return d.step * Math.max(0, Math.min(1, u));
}

export function makeInside(t: Terrain, place: Place, hut: HutInfo | undefined, open: boolean): Inside | null {
  const r = roomFor(place, hut, open), hb = r && roomBox(t, place.id);
  if (!r || !hb) return null;
  const o = outlook(t, hb), d = ROOMS[r.room];
  return {
    placeId: place.id, name: place.name, room: r.room, manned: r.manned, winter: r.winter,
    cx: hb.x, cz: hb.z, y: hb.floor, yaw: o.yaw, x: 0, z: -d.hd + 1.4, heading: 0, moving: false, speed: 0, near: 'door', sights: o.sights,
  };
}

const BODY = 0.24;
/** そこに立てるか（壁・家具・ついたて） */
export function canStand(d: RoomDef, x: number, z: number, m = BODY): boolean {
  if (Math.abs(x) > d.hw - m || Math.abs(z) > d.hd - m) return false;
  return !d.furn.some((f) => !f.open && Math.abs(x - f.x) < f.w + m && Math.abs(z - f.z) < f.d + m);
}

export function nearSpot(d: RoomDef, x: number, z: number): SpotId | null {
  let best: SpotId | null = null, bd = 1;
  for (const s of d.spots) {
    const u = Math.hypot(s.x - x, s.z - z) / s.r;
    if (u < bd) { bd = u; best = s.id; }
  }
  return best;
}

/** 部屋の中を歩く。山の時間の早送りとは別に、画面の上の秒で動く */
export function stepInside(s: GameState, input: Input, dtReal: number) {
  const i = s.inside!, d = ROOMS[i.room], p = s.player;
  const [mx, mz] = dirToRoom(i.yaw, input.mx, input.mz);
  const l = Math.hypot(mx, mz);
  i.moving = l > 0.05;
  i.speed = 0;
  if (i.moving) {
    if (p.mode === 'rest') p.mode = 'walk';
    const v = (input.hurry ? 2.1 : 1.45) * Math.min(1, l) * (p.fracture === 1 ? 0.4 : 1), step = v * Math.min(dtReal, 0.1);
    const nx = i.x + (mx / l) * step, nz = i.z + (mz / l) * step;
    // 家具や壁に当たったら、沿ってすべる
    if (canStand(d, nx, nz)) { i.x = nx; i.z = nz; }
    else if (canStand(d, nx, i.z)) i.x = nx;
    else if (canStand(d, i.x, nz)) i.z = nz;
    i.speed = v;
    const want = Math.atan2(mx, mz);
    i.heading += angDiff(want, i.heading) * Math.min(1, dtReal * 10);
  }
  i.near = nearSpot(d, i.x, i.z);
}

/** その所へ行く（部屋の一覧から選んだとき） */
export function goSpot(i: Inside, id: SpotId): boolean {
  const q = ROOMS[i.room].spots.find((s) => s.id === id);
  if (!q) return false;
  i.x = q.x; i.z = q.z; i.heading = q.face; i.near = id; i.moving = false;
  return true;
}
