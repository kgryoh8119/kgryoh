// 装備（パッキング）。重さ・かさ・数と、持っていると使える行動
import type { SeasonId } from './season.ts';
import { gasOf, gasPlan } from './camp.ts';

export type ItemId =
  | 'water' | 'snack' | 'meal' | 'stove'
  | 'down' | 'rain' | 'winterwear' | 'helmet' | 'axe' | 'crampons' | 'wakan' | 'poles'
  | 'spikes' | 'rope' | 'gloves' | 'goggles' | 'balaclava' | 'knit' | 'boots' | 'sunglasses'
  | 'gasS' | 'gasL' | 'gasCold' | 'windscreen' | 'toiletkit' | 'leechspray'
  | 'tentLight' | 'tentWinter'
  | 'tsuelt' | 'tent' | 'sleeping' | 'sleepingWinter'
  | 'bell' | 'firstaid' | 'lamp' | 'phone' | 'battery' | 'map' | 'camera'
  | 'beacon' | 'probe' | 'shovel'
  | 'whistle' | 'firecracker' | 'spray' | 'nata' | 'rifle';

export type ItemCat = '食料・水' | '服装' | '安全' | '冬・雪' | '泊まり' | '害獣対策' | '小物';
export const ITEM_CATS: ItemCat[] = ['食料・水', '服装', '安全', '冬・雪', '泊まり', '害獣対策', '小物'];

/** 害獣対策の持ち物（ロッカーにあるものだけ持っていける。熊鈴は最初から持っている） */
export const WEAPONS: ItemId[] = ['bell', 'whistle', 'firecracker', 'spray', 'nata', 'rifle'];

export interface ItemDef {
  id: ItemId;
  name: string;
  cat: ItemCat;
  /** 1 単位の重さ（kg） */
  kg: number;
  /** 1 単位のかさ（L）。外付けできるものは 0 */
  liters: number;
  /** 数を選べるもの（単位と上限・刻み） */
  unit?: string;
  max?: number;
  step?: number;
  note: string;
}

export const ITEMS: ItemDef[] = [
  { id: 'water', name: '水', cat: '食料・水', kg: 1.0, liters: 1.05, unit: 'L', max: 4, step: 0.5, note: '汗で 1 時間に 0.3〜0.8 L 失う。足りないと脱水（尾根の小屋では 1 L 約 200 円）' },
  { id: 'snack', name: '行動食', cat: '食料・水', kg: 0.06, liters: 0.15, unit: '個', max: 20, step: 1, note: '1 個 約 240 kcal。こまめに食べないとシャリバテ（力が出なくなる）' },
  { id: 'meal', name: '山ごはん（フリーズドライ）', cat: '食料・水', kg: 0.15, liters: 0.5, unit: '食', max: 6, step: 1, note: '1 食 約 550 kcal。テント泊・野宿の夕食と朝食に。お湯にはバーナーが要る' },
  { id: 'stove', name: 'バーナー・コッヘル', cat: '食料・水', kg: 0.35, liters: 1.2, note: '温かい食事と飲み物。冬は雪を溶かして水を作れる。ガス缶が別に要る' },
  { id: 'gasS', name: 'ガス缶（小・110 g）', cat: '食料・水', kg: 0.21, liters: 0.4, unit: '缶', max: 3, step: 1, note: 'お湯を 10 回ほど沸かせる。10℃ より寒いと火が弱くなる' },
  { id: 'gasL', name: 'ガス缶（大・230 g）', cat: '食料・水', kg: 0.37, liters: 0.8, unit: '缶', max: 3, step: 1, note: '泊数の多い山行に。10℃ より寒いと火が弱くなる' },
  { id: 'gasCold', name: '寒冷地用ガス缶（230 g）', cat: '食料・水', kg: 0.37, liters: 0.8, unit: '缶', max: 3, step: 1, note: '10℃ より寒い所に向く。雪を溶かして水を作る冬は多めに' },
  { id: 'windscreen', name: 'バーナーの風よけ', cat: '食料・水', kg: 0.1, liters: 0.2, note: '風のある所でガスを節約できる' },
  { id: 'down', name: '防寒着（ダウン）', cat: '服装', kg: 0.35, liters: 4, note: '休憩・小屋・朝晩の冷え込みに。着ると冷えにくい' },
  { id: 'rain', name: 'レインウェア上下', cat: '服装', kg: 0.5, liters: 2, note: '雨で濡れない・風を防ぐ。濡れると体温が奪われる' },
  { id: 'winterwear', name: '冬用アウター（ハードシェル上下）', cat: '冬・雪', kg: 1.1, liters: 3.5, note: '冬山の強風と寒さに耐える（冬は必須）' },
  { id: 'gloves', name: '冬用グローブ（予備つき）', cat: '冬・雪', kg: 0.25, liters: 0.5, note: '指の凍傷を防ぐ。ないと冬は手がかじかみ、ピッケルやアイゼンの扱いも遅くなる' },
  { id: 'goggles', name: 'ゴーグル', cat: '冬・雪', kg: 0.15, liters: 0.4, note: '吹雪の中でも前が見える。雪の照り返しで目を傷める「雪目」も防ぐ' },
  { id: 'balaclava', name: 'バラクラバ（目出し帽）', cat: '冬・雪', kg: 0.08, liters: 0.2, note: '顔と首を覆って、強風での顔の凍傷を防ぐ' },
  { id: 'knit', name: 'ニット帽', cat: '冬・雪', kg: 0.06, liters: 0.2, note: '頭から逃げる熱を防ぐ。冬と朝晩の稜線で暖かい' },
  { id: 'boots', name: '冬靴（保温材入りの登山靴）', cat: '冬・雪', kg: 0.6, liters: 0, note: '足先が冷えにくく、12 本爪のアイゼンがしっかり付く。夏の靴は冬には冷たい（重さは夏靴との差）' },
  { id: 'rope', name: 'ロープ（30 m）・ハーネス', cat: '冬・雪', kg: 2.2, liters: 3, note: '仲間と結び合って、雪の急斜面や岩場で滑落を止める。1 人では使えない' },
  { id: 'helmet', name: 'ヘルメット', cat: '安全', kg: 0.35, liters: 0, note: '頭への落石ダメージを大きく減らす（大キレット・槍の穂先では必携）' },
  { id: 'axe', name: 'ピッケル', cat: '冬・雪', kg: 0.5, liters: 0, note: '雪の斜面の滑落停止に。残雪期・冬は必須' },
  { id: 'crampons', name: 'アイゼン（12本爪）', cat: '冬・雪', kg: 0.9, liters: 1.5, note: '凍った雪の上で滑りにくくなる（残雪期・冬は必須）' },
  { id: 'spikes', name: '軽アイゼン（6本爪）', cat: '冬・雪', kg: 0.45, liters: 0.8, note: '夏の雪渓や緩い雪の斜面で滑りにくい。急な雪・凍った雪には 12 本爪が必要' },
  { id: 'wakan', name: 'ワカン（スノーシュー）', cat: '冬・雪', kg: 1.4, liters: 0, note: '深い雪で沈みにくく、ラッセルが楽になる' },
  { id: 'beacon', name: 'ビーコン（雪崩トランシーバー）', cat: '冬・雪', kg: 0.25, liters: 0.4, note: '雪崩に埋まった人の位置を電波で探す。仲間も持ち、ゾンデ・スコップとそろえて使う' },
  { id: 'probe', name: 'ゾンデ（プローブ）', cat: '冬・雪', kg: 0.3, liters: 0.8, note: '雪に刺して、埋まった人の深さを確かめる長い棒' },
  { id: 'shovel', name: 'スコップ', cat: '冬・雪', kg: 0.7, liters: 1.5, note: '埋まった人を掘り出す。雪洞や、テントの整地にも使う' },
  { id: 'poles', name: 'ストック', cat: '安全', kg: 0.45, liters: 0, note: '下りの膝の負担と疲れを減らし、ふらつきにくい' },
  { id: 'tsuelt', name: 'ツェルト', cat: '泊まり', kg: 0.3, liters: 1, note: '非常用の簡易テント。ビバーク（野宿）で風雨をしのぐ' },
  { id: 'tent', name: '自立式テント（1〜2人用）', cat: '泊まり', kg: 1.5, liters: 6, note: 'テント場で泊まれる（1 人 1 泊 約 2,000 円）。ポールだけで立ち、岩や雪の上でも張りやすい' },
  { id: 'tentLight', name: '非自立式テント（1人用）', cat: '泊まり', kg: 0.95, liters: 4, note: '軽くて小さい。張り綱を留めて立てるので時間がかかり、強い風に弱い' },
  { id: 'tentWinter', name: '冬用テント（外張り付き・2人用）', cat: '泊まり', kg: 2.2, liters: 9, note: '外張りで寒さと風に強い。重い' },
  { id: 'sleeping', name: '寝袋・マット（3シーズン）', cat: '泊まり', kg: 0.9, liters: 8, note: '快適温度 約 3℃。テント泊・野宿に' },
  { id: 'sleepingWinter', name: '冬用寝袋・マット', cat: '泊まり', kg: 1.9, liters: 14, note: '快適温度 約 -15℃。冬のテント泊に' },
  { id: 'bell', name: '熊鈴', cat: '害獣対策', kg: 0.05, liters: 0, note: '樹林帯でクマに人の存在を知らせ、出会いにくくする' },
  { id: 'whistle', name: 'ホイッスル', cat: '害獣対策', kg: 0.02, liters: 0, note: '鋭い音でサル・シカを追い払う。クマには効きにくい。遭難の合図にも' },
  { id: 'firecracker', name: '爆竹', cat: '害獣対策', kg: 0.05, liters: 0.05, unit: '個', max: 6, step: 1, note: '大きな音で動物を追い払う（1 回 1 個）。乾いた日は火の始末に注意' },
  { id: 'spray', name: 'クマ撃退スプレー', cat: '害獣対策', kg: 0.33, liters: 0.4, note: 'トウガラシの成分の霧（届くのは 5 m ほど・2 回分）。クマにいちばん効く' },
  { id: 'nata', name: '鉈（なた）', cat: '害獣対策', kg: 0.6, liters: 0, note: '最後の手段。追い払えることもあるが、けがをしやすい' },
  { id: 'rifle', name: '猟銃（威嚇用）', cat: '害獣対策', kg: 3.4, liters: 0, note: '空に向けて撃って追い払う（猟友会のコネで許可を得た設定）。重い' },
  { id: 'firstaid', name: 'ファーストエイドキット', cat: '安全', kg: 0.35, liters: 1, note: '止血・骨折の固定（2 回分）' },
  { id: 'lamp', name: 'ヘッドランプ（予備電池つき）', cat: '安全', kg: 0.12, liters: 0.3, note: '暗い朝・夜に歩ける。ないと足もとが見えない' },
  { id: 'phone', name: 'スマートフォン', cat: '小物', kg: 0.2, liters: 0.2, note: '地図・GPS・緊急地震速報・救助要請（電波が要る）。寒いと電池が早く減る' },
  { id: 'battery', name: 'モバイルバッテリー', cat: '小物', kg: 0.2, liters: 0.2, note: 'スマートフォンを 2 回ほど満充電できる' },
  { id: 'map', name: '地図・コンパス', cat: '小物', kg: 0.1, liters: 0.2, note: '電池がなくても道がわかる（地図画面に道を表示）' },
  { id: 'camera', name: '一眼カメラ・三脚', cat: '小物', kg: 1.9, liters: 4, note: '絶景を撮れるが、ただ重い' },
  { id: 'toiletkit', name: '携帯トイレ', cat: '小物', kg: 0.05, liters: 0.15, unit: '個', max: 5, step: 1, note: 'トイレのない区間で使い、袋に入れて持ち帰る。小屋のトイレは有料が多いので、小銭も忘れずに' },
  { id: 'leechspray', name: 'ヤマビル用の忌避剤', cat: '害獣対策', kg: 0.1, liters: 0.2, note: '靴とズボンのすそに塗る（肌には使わない）。丹沢の森で、春から秋に' },
  { id: 'sunglasses', name: 'サングラス', cat: '小物', kg: 0.03, liters: 0.1, note: '強い日差しと雪の照り返しから目を守る（残雪の晴れた日は特に）' },
];

export const itemDef = (id: ItemId) => ITEMS.find((i) => i.id === id)!;

export interface PackDef {
  liters: number;
  kg: number;
  label: string;
}
/** ザックの大きさ（種類は wardrobe.ts。ロッカーにあるものだけ選べる） */
export const PACKS: PackDef[] = [
  { liters: 20, kg: 0.6, label: '20 L（日帰りの軽装）' },
  { liters: 30, kg: 1.0, label: '30 L（日帰り・小屋泊）' },
  { liters: 40, kg: 0.75, label: '40 L（軽量・小屋泊の縦走）' },
  { liters: 45, kg: 1.5, label: '45 L（小屋泊・軽いテント泊）' },
  { liters: 60, kg: 2.1, label: '60 L（テント泊・冬山）' },
  { liters: 80, kg: 2.7, label: '80 L（長い縦走・冬のテント泊）' },
];

export const PACK_LIMIT = { recommendKg: 12, maxKg: 25 } as const;

/** 選んだ装備（数つき） */
export type Packing = Partial<Record<ItemId, number>>;

export interface Loadout {
  pack: PackDef;
  /** 持っている数（水は L、食べ物は個・食。減っていく） */
  n: Record<ItemId, number>;
  /** 水筒の容量（L）。小屋で買い足せるのはここまで */
  bottleL: number;
  /** 応急処置の残り回数 */
  firstAidLeft: number;
  /** バーナーのガスの残り（g）と、そのうちの寒冷地用 */
  gasLeft: number;
  gasCold: number;
  /** テントのポールが折れている */
  tentBroken?: boolean;
  /** モバイルバッテリーの残り（%） */
  batteryLeft: number;
  /** ヘッドランプの電池の残り（時間） */
  lampHours: number;
  /** クマ撃退スプレー・猟銃の残り */
  sprayLeft: number;
  shotsLeft: number;
  /** 種類で変わる重さの差（kg。軽量ヘルメット・軽いカメラなど） */
  kgAdj: number;
}

export function makeLoadout(p: Packing, packLiters = 45, o: { kgAdj?: number; lampMul?: number } = {}): Loadout {
  const n = Object.fromEntries(ITEMS.map((i) => [i.id, p[i.id] ?? 0])) as Record<ItemId, number>;
  // ガス缶を分ける前の計画（バーナーだけ選んである）には、小さい缶を 1 つ付ける
  if (n.stove && p.gasS === undefined && p.gasL === undefined && p.gasCold === undefined) n.gasS = 1;
  const gas = gasOf(n);
  return {
    pack: PACKS.find((q) => q.liters === packLiters) ?? PACKS[3],
    n,
    bottleL: Math.max(1, n.water),
    firstAidLeft: n.firstaid ? 2 : 0,
    gasLeft: gas.left,
    gasCold: gas.cold,
    batteryLeft: n.battery ? 200 : 0,
    lampHours: n.lamp ? 14 * (o.lampMul ?? 1) : 0,
    sprayLeft: n.spray ? 2 : 0,
    shotsLeft: n.rifle ? 5 : 0,
    kgAdj: o.kgAdj ?? 0,
  };
}

export const has = (l: Loadout, id: ItemId) => l.n[id] > 0;

function sumOf(p: Packing | Record<ItemId, number>, key: 'kg' | 'liters') {
  let v = 0;
  for (const it of ITEMS) v += (p[it.id] ?? 0) * it[key];
  return v;
}

export function packKg(l: Loadout): number {
  return Math.max(0, l.pack.kg + sumOf(l.n, 'kg') + l.kgAdj);
}

export const packingKg = (p: Packing, packLiters: number, kgAdj = 0) => Math.max(0, (PACKS.find((q) => q.liters === packLiters)?.kg ?? 1.5) + sumOf(p, 'kg') + kgAdj);
export const packingLiters = (p: Packing) => sumOf(p, 'liters');

/** 背負う人に合わせた上限（kg） */
export interface PackLimit { maxKg: number; recommendKg: number }
export const packLimitFor = (maxKg?: number): PackLimit => {
  const m = maxKg ?? PACK_LIMIT.maxKg;
  return { maxKg: m, recommendKg: Math.min(PACK_LIMIT.recommendKg * (m / PACK_LIMIT.maxKg) ** 0.6 * 1.0, m * 0.7) };
};

/** kg を渡すと、その重さで調べる（道具の軽さ・赤ちゃんなどを入れた重さ） */
export function packCheck(p: Packing, packLiters: number, lim: PackLimit = PACK_LIMIT, kgIn?: number): { ok: boolean; level: 'ok' | 'warn' | 'bad'; msg: string } {
  const L = packingLiters(p), kg = kgIn ?? packingKg(p, packLiters);
  if (L > packLiters) return { ok: false, level: 'bad', msg: `ザックに入りきらない（${L.toFixed(1)} L / ${packLiters} L）` };
  if (kg > lim.maxKg) return { ok: false, level: 'bad', msg: `重すぎて背負えない（${kg.toFixed(1)} kg / この人の上限 ${Math.round(lim.maxKg)} kg）` };
  if (kg > lim.recommendKg) return { ok: true, level: 'warn', msg: `重め（${kg.toFixed(1)} kg）：疲れやすく、息が上がりやすく、滑りやすい` };
  return { ok: true, level: 'ok', msg: `${kg.toFixed(1)} kg・${L.toFixed(1)} L / ${packLiters} L` };
}

export type StayStyle = 'day' | 'hut' | 'tent' | 'bivy';
export const STAY_LABEL: Record<StayStyle, string> = {
  day: '日帰り',
  hut: '小屋泊',
  tent: 'テント泊',
  bivy: '野宿（ツェルト）',
};

/** 季節と泊まり方のおすすめの装備 */
export function recommendPacking(season: SeasonId, stay: StayStyle, nights: number): { packing: Packing; pack: number } {
  const p: Packing = {
    water: 1.5, snack: 4 + nights * 3, down: 1, rain: 1, firstaid: 1, lamp: 1, phone: 1, map: 1, bell: 1, helmet: 1, poles: 1,
  };
  if (season === 'summer') p.water = 2;
  if (stay !== 'day' && stay !== 'hut') {
    p.meal = nights * 2;
    p.stove = 1;
  }
  if (stay === 'tent') { p.tent = 1; p[season === 'winter' ? 'sleepingWinter' : 'sleeping'] = 1; }
  if (stay === 'bivy') { p.tsuelt = 1; p.sleeping = 1; }
  else p.tsuelt = 1;
  if (nights > 0) p.battery = 1;
  p.sunglasses = 1;
  p.toiletkit = 1 + nights;
  if (season === 'spring' || season === 'winter') { p.axe = 1; p.crampons = 1; p.winterwear = 1; p.gloves = 1; p.boots = 1; }
  if (season === 'winter') { p.wakan = 1; p.water = 1; p.stove = 1; p.meal = Math.max(p.meal ?? 0, nights * 2 + 1); p.goggles = 1; p.balaclava = 1; p.knit = 1; p.beacon = 1; p.probe = 1; p.shovel = 1; }
  if (p.stove) Object.assign(p, gasPlan(season, nights, stay === 'tent'));
  if (stay === 'tent' && season === 'winter') { delete p.tent; p.tentWinter = 1; }
  const pack = stay === 'tent' || season === 'winter' ? 60 : stay === 'day' ? 30 : 45;
  return { packing: p, pack };
}

/** 寝袋の快適温度（°C）。なしなら null */
export function sleepRating(l: Loadout): number | null {
  if (has(l, 'sleepingWinter')) return -15;
  if (has(l, 'sleeping')) return 3;
  return null;
}
