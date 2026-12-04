// v108：マラソンのランナーの装い（走る格好・仮装・招待選手・ペースランナー・完走のあと）。
// - 全員が走る格好：シングレットか T シャツ（大会 T シャツを着る人も）、ランニングパンツ（下にタイツの人が多い）、アームスリーブ、
//   明るい色のシューズと白い靴下、帽子・サンバイザー・ヘアバンド、胸のゼッケン（ゼッケンは形にいつも付いている）。
// - 招待選手（いちばん速い人たち）は、袖のないシングレットと短いパンツだけ。
// - 仮装ランナー：全体の 2〜5%（後ろのほうほど多い）。どれも一般的な仮装（実在のキャラクターは使わない）。
// - 決まり方：ゼッケンと街の seed のハッシュだけで決まる（同じ街・同じ大会なら同じ装い）。sim には何も足さない（保存の形は変わらない）。
import { makeLook, seeded, ACC, type Look } from './people';
import { CATS, CAT_TIME, type Field } from '../sim/marathon';

/** ランナーの形（people.ts の personGeometry(true)）の出し入れのビット。2048 は車いす（ACC.wheelchair と同じ） */
export const RB = {
  cap: 1, visor: 2, band: 4, hood: 8, ears: 16, tail: 32, banana: 64, helmet: 128, crest: 256, cape: 512, santa: 1024, wheelchair: ACC.wheelchair,
  veil: 4096, dress: 8192, tutu: 16384, afro: 32768, bighead: 65536, bowtie: 131072, balloon: 262144, medal: 524288, foil: 1048576, towel: 2097152,
  /** 形は無い：招待選手の短いパンツ（ももの下の帯を脚の色に） */
  elite: 4194304, mask: 8388608,
} as const;

export type Costume = 'panda' | 'bear' | 'dino' | 'banana' | 'samurai' | 'ninja' | 'hero' | 'santa' | 'bride' | 'groom' | 'tutu' | 'sentai' | 'afro' | 'mascot';
export const COSTUME_NAME: Record<Costume, string> = { panda: 'パンダの着ぐるみ', bear: 'クマの着ぐるみ', dino: '恐竜の着ぐるみ', banana: 'バナナ', samurai: '侍', ninja: '忍者', hero: 'マントのヒーロー', santa: 'サンタクロース', bride: '花嫁', groom: '花婿', tutu: 'チュチュ', sentai: '戦隊ふうのスーツ', afro: 'アフロのかつら', mascot: '街のゆるキャラふう' };
const COSTUMES: [Costume, number][] = [['panda', 1], ['bear', 0.7], ['dino', 1], ['banana', 1], ['samurai', 0.7], ['ninja', 0.8], ['hero', 1], ['santa', 1], ['bride', 0.6], ['groom', 0.4], ['tutu', 1], ['sentai', 1.2], ['afro', 1.2], ['mascot', 0.8]];

export type Top = 'singlet' | 'tee' | 'event';
export interface Kit {
  top: Top; elite: boolean; costume: Costume | null;
  shirt: number; shorts: number; legwear: number; tights: boolean; sleeves: boolean;
  /** 上腕（T シャツなら袖＝シャツの色、シングレットなら肌かアームスリーブ）・前腕（肌かアームスリーブ）・靴・頭や仮装の差し色 */
  armU: number; armA: number; shoe: number; accent: number;
  head: 'none' | 'cap' | 'visor' | 'band';
  bits: number; skin: number; hair: number; scale: number; width: number;
  /** 遠くの簡略な人の色：上（シャツ・仮装の色）と下（パンツ） */
  farTop: number; farLow: number;
}

/** 明るいランニングシャツの色 */
export const RUN_TOP = [0xf2c230, 0xff4f7a, 0x2fc4ff, 0x5fd35a, 0xff7a1a, 0xf4f4f2, 0x2b6ee0, 0xe0302a, 0x9a5ae0, 0x1f2a4a, 0x2ab8a0, 0xd8f040, 0xff9ad0, 0x2a2c33, 0x18c0c8, 0xffd84a];
export const RUN_SHORTS = [0x16161a, 0x16161a, 0x16161a, 0x16161a, 0x1f2a4a, 0x1f2a4a, 0x3a3e46, 0xe0302a, 0x2b6ee0, 0x2a2c33];
/** ランニングシューズ（明るい色が多い） */
export const RUN_SHOES = [0xff5a1a, 0x2fc4ff, 0xd8f040, 0xff3a8a, 0xf4f4f2, 0x3a7aff, 0xffd020, 0x5fd35a, 0xff7a5a, 0x9a6aff, 0x16161a];
const TIGHTS = [0x121216, 0x121216, 0x121216, 0x1f2a4a, 0x2a2c33];
const SLEEVES = [0x121216, 0xf4f4f2, 0x121216, 0xff4f7a, 0x2fc4ff];
const HEADC = [0xf4f4f2, 0xf4f4f2, 0x16161a, 0x1f2a4a, 0xff4f7a, 0x2fc4ff, 0xd8f040, 0xff7a1a];
/** 招待選手のユニフォーム（チームの色） */
const ELITE = [0xe0302a, 0x2b6ee0, 0xf2c230, 0x1f2a4a, 0x2ab8a0, 0xf4f4f2, 0xff7a1a];
/** ペースランナーの色（目標の時間ごと） */
export const PACER_COL = [0x2b6ee0, 0xff7a1a, 0x2ea84a, 0x9a4ad0];
/** スタッフ・ボランティアのベストの色 */
export const VEST = { volunteer: 0xc8e83a, aid: 0xe8452a, marshal: 0xff8a1a, staff: 0x2b5ea8 };

const pk = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length) % a.length];
function hsh(a: number, b: number): number { let x = Math.imul((a * 2654435761) ^ (b * 40503), 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; }
/** 大会 T シャツの色（年ごとに変わる。seed と年から） */
export function eventTee(seed: number, year: number): number { return [0xff7a1a, 0x2fc4ff, 0xd8f040, 0xff4f7a, 0x5fd35a, 0xffd020][Math.floor(hsh(seed >>> 0, year + 7) * 6)]; }
/** 仮装する見込み：遅い人ほど多い（rank は種目の中での完走の時間の順位 0＝先頭〜1＝最後）。全体の平均はおよそ 3% */
export const costumeP = (rank: number) => 0.004 + 0.072 * Math.max(0, rank - 0.25) / 0.75;

/** 種目の中の順位（完走の時間の順。0〜1） */
const rankCache = new WeakMap<Field, Float32Array>();
export function ranks(f: Field): Float32Array {
  const hit = rankCache.get(f); if (hit) return hit;
  const out = new Float32Array(f.n);
  for (let ci = 0; ci < CATS.length; ci++) { const idx: number[] = []; for (let k = 0; k < f.n; k++) if (f.cat[k] === ci) idx.push(k); idx.sort((a, b) => f.T[a] - f.T[b] || a - b); idx.forEach((k, r) => { out[k] = idx.length > 1 ? r / (idx.length - 1) : 0; }); }
  rankCache.set(f, out); return out;
}
/** 招待選手：フルの市外のランナーで、いちばん速い人の時間の 9% 以内（sim の招待選手は 2 時間 8〜18 分） */
export const isElite = (f: Field, k: number) => f.person[k] < 0 && CATS[f.cat[k]] === 'full' && f.T[k] <= CAT_TIME.full.best * 1.09;

/** ランナー k の装い（同じ大会なら同じ）。seed は街の seed、tee は大会 T シャツの色、kid はファミリーの子 */
export function kitOf(f: Field, k: number, seed: number, tee: number, kid = false): Kit {
  const r = seeded((f.bib[k] * 7919 + (seed >>> 0) * 31) >>> 0), base = makeLook('jogger', seeded(f.bib[k] + (seed >>> 0)), 1, false);
  const rank = ranks(f)[k], elite = isElite(f, k);
  const K: Kit = { top: 'tee', elite, costume: null, shirt: pk(r, RUN_TOP), shorts: pk(r, RUN_SHORTS), legwear: base.skin ?? 0xdbb291, tights: false, sleeves: false, armU: 0, armA: base.skin ?? 0xdbb291, shoe: pk(r, RUN_SHOES), accent: pk(r, HEADC), head: 'none', bits: 0, skin: base.skin ?? 0xdbb291, hair: base.hair, scale: base.scale, width: base.width, farTop: 0, farLow: 0 };
  const skin = K.skin;
  if (elite) { // 招待選手：シングレットと短いパンツ（同じ色）だけ。帽子は無し、たまにサンバイザー
    K.top = 'singlet'; K.shirt = pk(r, ELITE); K.shorts = K.shirt === 0xf4f4f2 ? 0x1f2a4a : K.shirt; K.shoe = pk(r, [0xff5a1a, 0xd8f040, 0xff3a8a, 0x2fc4ff, 0xf4f4f2]); K.bits |= RB.elite; K.width = 0.88 + r() * 0.06; K.scale = 0.97 + r() * 0.06;
    if (r() < 0.2) { K.head = 'visor'; K.accent = 0xf4f4f2; }
  } else {
    const u = r(); K.top = kid ? (u < 0.5 ? 'event' : 'tee') : u < 0.17 ? 'event' : u < 0.62 ? 'tee' : 'singlet';
    if (K.top === 'event') K.shirt = tee;
    if (!kid && r() < 0.5) { K.tights = true; K.legwear = pk(r, TIGHTS); } // 日本の市民ランナーはパンツの下にタイツの人が多い
    if (!kid && r() < (K.top === 'singlet' ? 0.3 : 0.16)) { K.sleeves = true; K.armA = pk(r, SLEEVES); if (K.armA === 0xff4f7a || K.armA === 0x2fc4ff) K.armA = K.shirt === 0xf4f4f2 ? 0x121216 : K.shirt; }
    const h = r(); K.head = h < 0.26 ? 'cap' : h < 0.38 ? 'visor' : h < 0.48 ? 'band' : 'none';
    if (r() < 0.25) K.accent = K.shirt;
  }
  K.armU = K.top === 'singlet' ? K.armA : K.shirt;
  // 仮装（招待選手は仮装しない）
  if (!elite && hsh(f.bib[k], (seed >>> 0) + 991) < costumeP(rank)) { let x = hsh(f.bib[k], (seed >>> 0) + 992) * COSTUMES.reduce((a, c) => a + c[1], 0); for (const [c, w] of COSTUMES) { x -= w; if (x <= 0) { K.costume = c; break; } } K.costume ??= 'afro'; dress(K, r, skin); }
  K.bits |= K.head === 'cap' ? RB.cap : K.head === 'visor' ? RB.visor : K.head === 'band' ? RB.band : 0;
  K.farTop ||= K.shirt; K.farLow ||= K.shorts;
  return K;
}
/** 仮装の色と形 */
function dress(K: Kit, r: () => number, skin: number): void {
  const suit = (c: number) => { K.shirt = K.shorts = K.legwear = K.armU = K.armA = c; K.tights = true; K.sleeves = true; };
  K.head = 'none'; K.top = 'tee';
  switch (K.costume) {
    case 'panda': suit(0x16161a); K.shirt = 0xf4f4f2; K.bits |= RB.hood | RB.ears; K.accent = 0x16161a; K.shoe = 0x16161a; K.farTop = 0xf4f4f2; K.farLow = 0x16161a; break;
    case 'bear': suit(0x7a4a26); K.bits |= RB.hood | RB.ears; K.accent = 0x5a3418; K.shoe = 0x3a2a1a; break;
    case 'dino': suit(0x3aa040); K.bits |= RB.hood | RB.tail; K.accent = 0xf2a020; break;
    case 'banana': K.accent = 0xffdc2a; K.legwear = 0xffdc2a; K.tights = true; K.bits |= RB.banana; K.farTop = 0xffdc2a; K.farLow = 0xffdc2a; break;
    case 'samurai': K.shirt = 0x8a1e1e; K.shorts = 0x16161a; K.legwear = 0x16161a; K.tights = true; K.armU = K.armA = 0x8a1e1e; K.bits |= RB.hood | RB.crest; K.accent = 0x2a2420; K.shoe = 0x16161a; break;
    case 'ninja': suit(0x141418); K.bits |= RB.hood | RB.mask; K.shoe = 0x141418; K.accent = 0x141418; K.farTop = 0x141418; break;
    case 'hero': suit(pk(r, [0x2b5ed8, 0x1f8a4a, 0x7a3ad0])); K.shorts = 0xe0302a; K.accent = 0xe0302a; K.shoe = 0xe0302a; K.bits |= RB.cape; K.farLow = 0xe0302a; break;
    case 'santa': suit(0xd82a2a); K.shorts = 0x16161a; K.accent = 0xd82a2a; K.shoe = 0x16161a; K.bits |= RB.santa; break;
    case 'bride': K.shirt = 0xfafafa; K.shorts = 0xfafafa; K.armU = K.armA = skin; K.legwear = 0xf4f4f2; K.tights = true; K.accent = 0xff9ad0; K.shoe = 0xf4f4f2; K.bits |= RB.veil | RB.dress; K.farLow = 0xfafafa; break;
    case 'groom': suit(0x16161a); K.accent = 0x16161a; K.shoe = 0x16161a; K.bits |= RB.bowtie; break;
    case 'tutu': K.accent = pk(r, [0xff9ad0, 0xff6ab0, 0xc89aff]); K.bits |= RB.tutu; K.farLow = K.accent; break;
    case 'sentai': { const c = pk(r, [0xe0302a, 0x2b5ed8, 0xf2c230, 0x2ea84a, 0xff7ab8]); suit(c); K.accent = c; K.shoe = 0xf4f4f2; K.bits |= RB.helmet; break; }
    case 'afro': K.accent = pk(r, [0x16161a, 0xff4f7a, 0x2fc4ff, 0xffd020, 0x9a5ae0, 0x5fd35a]); K.bits |= RB.afro; break;
    case 'mascot': { const c = pk(r, [0xffb03a, 0x6ac8f0, 0xf47a9a, 0x8ad05a]); suit(c); K.accent = c; K.shirt = c; K.bits |= RB.bighead; K.shoe = 0xf4f4f2; break; }
  }
  K.farTop = K.farTop || (K.bits & (RB.banana | RB.bighead) ? K.accent : K.shirt);
}

/** 装い → 精細な人の見た目（people.ts の Look。kit に上腕・靴・脚・差し色） */
export function kitLook(K: Kit): Look {
  return { t: 'jogger', skin: K.skin, shirt: K.shirt, pants: K.shorts, hair: K.hair, acc: K.armA, bits: K.bits, scale: K.scale, width: K.width, stoop: K.elite ? 0.11 : 0.07, speed: 2.6, amp: 1.5, kit: [K.armU, K.shoe, K.legwear, K.accent] };
}
/** 完走したあとの見た目：首にメダル、肩にアルミシートか完走タオル */
export function finisherLook(L: Look, k: number): Look { return { ...L, bits: (L.bits & ~RB.balloon) | RB.medal | (hsh(k, 55) < 0.6 ? RB.foil : RB.towel), stoop: 0.02, kit: L.kit ? [...L.kit] as [number, number, number, number] : undefined }; }
/** ペースランナーの見た目（目標の時間ごとの色の T シャツと風船） */
export function pacerLook(j: number, q: number, seed: number): Look {
  const base = makeLook('jogger', seeded(9000 + j * 7 + q + (seed >>> 0)), 1, false), c = PACER_COL[j % PACER_COL.length];
  return { t: 'jogger', skin: base.skin, shirt: c, pants: 0x16161a, hair: base.hair, acc: base.skin ?? 0xdbb291, bits: RB.balloon | RB.cap, scale: base.scale, width: base.width, stoop: 0.07, speed: 2.6, amp: 1.5, kit: [c, 0xf4f4f2, 0x121216, c] };
}
/** 車いすの部の選手 */
export function wheelLook(j: number, seed: number): Look {
  const base = makeLook('jogger', seeded(7000 + j + (seed >>> 0)), 1, false), c = pk(seeded(j * 31 + 5), ELITE);
  return { t: 'wheel', skin: base.skin, shirt: c, pants: 0x16161a, hair: base.hair, acc: 0x2a2c33, bits: RB.wheelchair | RB.helmet, scale: base.scale, width: base.width, stoop: 0.35, speed: 1, amp: 0.8, kit: [c, 0x16161a, 0x16161a, 0xf4f4f2] };
}
/** スタッフ（最後尾の係など。走る人の形で描く人） */
export function staffLook(j: number, vest: number, seed: number): Look {
  const base = makeLook('jogger', seeded(5000 + j + (seed >>> 0)), 1, false);
  return { t: 'jogger', skin: base.skin, shirt: vest, pants: 0x2a2c33, hair: base.hair, acc: vest, bits: RB.cap, scale: base.scale, width: base.width, stoop: 0.02, speed: 1.2, amp: 1, kit: [vest, 0x2a2a2a, 0x2a2c33, vest] };
}
