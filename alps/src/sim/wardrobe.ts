// 身につける物の種類・色・サイズ（見た目が変わる）と、持っている物（ロッカー）。
// ザックは大きさで重さとかさが変わり、帽子とヘルメットは山の中でかぶり替える。ウェアは暖かさと風の通しにくさが変わる
import type { HeadKind } from './chara.ts';
import type { MedalId, ConnId } from './career.ts';

export type Slot = 'pack' | 'hat' | 'helmet' | 'wear' | 'rain' | 'down' | 'poles';

export const SLOT_LABEL: Record<Slot, string> = {
  pack: 'ザック', hat: '帽子', helmet: 'ヘルメット', wear: 'ウェア（上着）', rain: 'レインウェア', down: 'ダウン', poles: 'ストック',
};

export interface Unlock { level?: number; medal?: MedalId; conn?: ConnId }

export interface WearDef {
  id: string;
  slot: Slot;
  name: string;
  /** 0 なら最初から持っている */
  price: number;
  note: string;
  unlock?: Unlock;
  /** ザック：容量（L）と重さ（kg） */
  liters?: number;
  kg?: number;
  /** 帽子の形 */
  head?: HeadKind;
  /** ヘルメット：頭への落石のダメージの倍率 */
  protect?: number;
  /** ウェア：暖かさ（clo）と風の通しにくさ（倍率） */
  clo?: number;
  wind?: number;
}

export const WEARS: WearDef[] = [
  { id: 'pack20', slot: 'pack', name: 'デイパック 20 L', price: 8000, liters: 20, kg: 0.6, note: '日帰りの軽装に。小さくて体に沿う' },
  { id: 'pack30', slot: 'pack', name: 'ザック 30 L', price: 0, liters: 30, kg: 1.0, note: '日帰り・小屋泊' },
  { id: 'pack40', slot: 'pack', name: '軽量ザック 40 L', price: 26000, liters: 40, kg: 0.75, note: '軽い生地で小屋泊の縦走に', unlock: { level: 5 } },
  { id: 'pack45', slot: 'pack', name: 'ザック 45 L', price: 0, liters: 45, kg: 1.5, note: '小屋泊・軽いテント泊' },
  { id: 'pack60', slot: 'pack', name: 'ザック 60 L', price: 0, liters: 60, kg: 2.1, note: 'テント泊・冬山' },
  { id: 'pack80', slot: 'pack', name: '遠征ザック 80 L', price: 32000, liters: 80, kg: 2.7, note: '長い縦走・冬のテント泊', unlock: { level: 8 } },
  { id: 'hatnone', slot: 'hat', name: 'かぶらない', price: 0, head: 'none', note: '' },
  { id: 'cap', slot: 'hat', name: 'キャップ', price: 0, head: 'cap', note: '日差しを防ぐ' },
  { id: 'brim', slot: 'hat', name: 'ハット（つば広）', price: 3500, head: 'brim', note: '首のうしろまで日陰' },
  { id: 'knit', slot: 'hat', name: 'ニット帽', price: 2500, head: 'knit', note: '寒い朝・冬に' },
  { id: 'towel', slot: 'hat', name: '手ぬぐい', price: 800, head: 'towel', note: '汗をふける。山小屋の人の定番' },
  { id: 'tophat', slot: 'hat', name: 'シルクハット', price: 12000, head: 'tophat', note: '山頂の写真で目立つ', unlock: { level: 10 } },
  { id: 'helm', slot: 'helmet', name: 'ヘルメット', price: 0, kg: 0.35, protect: 0.35, note: '落石から頭を守る' },
  { id: 'helmlight', slot: 'helmet', name: '軽量ヘルメット', price: 11000, kg: 0.22, protect: 0.4, note: '軽い発泡素材。長くかぶっても疲れにくい' },
  { id: 'helmpro', slot: 'helmet', name: '岩場用ヘルメット', price: 16000, kg: 0.42, protect: 0.22, note: '硬い殻で大きな石にも強い', unlock: { medal: 'kiretto' } },
  { id: 'wearnone', slot: 'wear', name: 'いつもの服', price: 0, clo: 0, wind: 1, note: '主人公の服のまま' },
  { id: 'fleece', slot: 'wear', name: 'フリース', price: 7000, clo: 0.35, wind: 1, note: '暖かいが風は通す' },
  { id: 'softshell', slot: 'wear', name: 'ソフトシェル', price: 16000, clo: 0.2, wind: 0.75, note: '風を防ぎ、蒸れにくい' },
  { id: 'windshell', slot: 'wear', name: 'ウインドシェル', price: 9000, clo: 0.08, wind: 0.8, note: '薄くて軽い。稜線の風に' },
  { id: 'rain', slot: 'rain', name: 'レインウェア', price: 0, note: '色を選べる' },
  { id: 'down', slot: 'down', name: 'ダウン', price: 0, note: '色を選べる' },
  { id: 'poles', slot: 'poles', name: 'ストック', price: 0, note: '色を選べる' },
];

export const wearDef = (id: string) => WEARS.find((w) => w.id === id);
export const packByLiters = (L: number) => WEARS.find((w) => w.slot === 'pack' && w.liters === L);

export interface ColorDef { name: string; hex: number; unlock?: Unlock }

export const COLORS: ColorDef[] = [
  { name: '赤', hex: 0xd23a32 }, { name: 'オレンジ', hex: 0xf08a24 }, { name: '黄', hex: 0xf2c200 }, { name: '黄緑', hex: 0x8cc63f },
  { name: '緑', hex: 0x2d7a3e }, { name: '青緑', hex: 0x1fa3a3 }, { name: '水色', hex: 0x3aa0e0 }, { name: '青', hex: 0x2a5fb0 },
  { name: '紺', hex: 0x1f2d55 }, { name: '紫', hex: 0x7a4ab0 }, { name: 'ピンク', hex: 0xe86aa0 }, { name: '白', hex: 0xf2f2ee },
  { name: '灰', hex: 0x7a7f88 }, { name: '黒', hex: 0x24262a }, { name: 'ベージュ', hex: 0xc8b48a }, { name: '茶', hex: 0x7a5232 },
  { name: 'シルバー', hex: 0xc0c4ca, unlock: { level: 10 } }, { name: 'ゴールド', hex: 0xd4af37, unlock: { level: 15 } },
];

/** 害獣対策（持ち物に入れる。ロッカーにあるものだけ選べる） */
export const WEAPON_SHOP: { id: string; price: number; unlock?: Unlock }[] = [
  { id: 'whistle', price: 800 },
  { id: 'firecracker', price: 600 },
  { id: 'spray', price: 9000 },
  { id: 'nata', price: 6000 },
  { id: 'rifle', price: 180000, unlock: { conn: 'hunter' } },
];

/** 主人公ごとの、身につける物の選び方 */
export interface Sel {
  pack: string;
  packColor: number;
  hat: string;
  hatColor: number;
  helmet: string;
  helmetColor: number;
  wear: string;
  wearColor: number;
  rainColor: number;
  downColor: number;
  poleColor: number;
}

export interface Locker {
  /** 持っている物（WEARS の id と、害獣対策の持ち物の id） */
  owned: string[];
  sel: Record<string, Sel>;
}

export const FREE = WEARS.filter((w) => w.price === 0).map((w) => w.id);

export const emptyLocker = (): Locker => ({ owned: [...FREE, 'bell'], sel: {} });

const HEAD_TO_HAT: Record<HeadKind, string> = { none: 'hatnone', helmet: 'cap', knit: 'knit', cap: 'cap', brim: 'brim', tophat: 'tophat', towel: 'towel' };

/** 主人公の最初の見た目（持っていない帽子は、持っている物にする） */
export function defaultSel(look: { pack: number; hat: number; head: HeadKind; jacket: number }, owned: string[]): Sel {
  let hat = HEAD_TO_HAT[look.head];
  if (!owned.includes(hat)) hat = 'cap';
  return {
    pack: 'pack45', packColor: look.pack, hat, hatColor: look.head === 'helmet' ? 0x2b2f38 : look.hat,
    helmet: 'helm', helmetColor: look.head === 'helmet' ? look.hat : 0xf2c200,
    wear: 'wearnone', wearColor: look.jacket, rainColor: 0x2a5fb0, downColor: 0xe07020, poleColor: 0x9aa0a8,
  };
}

export function selFor(lk: Locker, charaId: string, look: Parameters<typeof defaultSel>[0]): Sel {
  let s = lk.sel[charaId];
  if (!s) { s = defaultSel(look, lk.owned); lk.sel[charaId] = s; }
  // 手放した物は、持っている物に戻す
  for (const k of ['pack', 'hat', 'helmet', 'wear'] as const) {
    if (!lk.owned.includes(s[k])) s[k] = FREE.find((id) => wearDef(id)!.slot === wearDef(s[k])?.slot) ?? s[k];
  }
  return s;
}

/** 持っているザックのうち、おすすめの大きさに近いもの（足りなければいちばん大きいもの） */
export function fitPack(owned: string[], liters: number): number {
  const mine = WEARS.filter((w) => w.slot === 'pack' && owned.includes(w.id)).map((w) => w.liters!).sort((a, b) => a - b);
  return mine.find((L) => L >= liters) ?? mine[mine.length - 1] ?? 45;
}

/** 選んだヘルメットの重さの差（持ち物の「ヘルメット」は 0.35 kg として数える） */
export function selKgAdj(s: Sel, helmetPacked: boolean): number {
  return helmetPacked ? (wearDef(s.helmet)?.kg ?? 0.35) - 0.35 : 0;
}

export const colorName = (hex: number) => COLORS.find((c) => c.hex === hex)?.name ?? '';

/** 山の中での見た目（描画とシミュレーションに渡す） */
export interface Cosmetic {
  packColor: number;
  hat: HeadKind;
  hatColor: number;
  helmetColor: number;
  /** ヘルメットの頭への落石ダメージの倍率 */
  helmetProtect: number;
  wear: string;
  wearColor: number;
  wearClo: number;
  wearWind: number;
  rainColor: number;
  downColor: number;
  poleColor: number;
}

export function cosmeticOf(s: Sel): Cosmetic {
  const hat = wearDef(s.hat), helm = wearDef(s.helmet), wear = wearDef(s.wear);
  return {
    packColor: s.packColor, hat: hat?.head ?? 'none', hatColor: s.hatColor, helmetColor: s.helmetColor, helmetProtect: helm?.protect ?? 0.35,
    wear: s.wear, wearColor: s.wearColor, wearClo: wear?.clo ?? 0, wearWind: wear?.wind ?? 1,
    rainColor: s.rainColor, downColor: s.downColor, poleColor: s.poleColor,
  };
}

/** 選べるかどうか（なければ理由） */
export function unlockReason(u: Unlock | undefined, level: number, medals: Partial<Record<string, number>>, conns: string[]): string | null {
  if (!u) return null;
  if (u.level && level < u.level) return `登山家レベル ${u.level}`;
  if (u.medal && !medals[u.medal]) return `勲章が要る`;
  if (u.conn && !conns.includes(u.conn)) return `コネが要る`;
  return null;
}
