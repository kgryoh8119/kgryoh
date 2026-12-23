// 服装の割り振り。当日の写真（ランナーのブログ・会場）から：
// 参加賞のベージュの T シャツが 4 割ほど、黒いタイツ・アームカバー・白黒のキャップ・手袋・ランニングベスト・ウエストポーチが多い。
// 野球やサッカーのユニフォーム、オレンジのアフロ、サンタなどの仮装も少し。ボランティアは黄緑のジャンパー。
import { F_ARMW, F_BELT, F_BIB, F_CALF, F_COAT, F_DARKSOLE, F_GLOVE, F_LONGSOCK, F_SCARF, F_TOWEL, F_VEST, type Style } from './people';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 重みつきで選ぶ：[値, 重み][] */
function pick<T>(R: () => number, list: [T, number][]): T {
  let tot = 0; for (const [, w] of list) tot += w;
  let x = R() * tot; for (const [v, w] of list) { if ((x -= w) <= 0) return v; }
  return list[list.length - 1][0];
}
function gauss(R: () => number) { return Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(2 * Math.PI * R()); }

const BEIGE = 0xd9cba0; // 第20回の参加賞 T シャツ
const TOPS: [number, number][] = [
  [0x1b1b1d, 12], [0xf4f4f2, 8], [0x1f2d4f, 7], [0xc8f03c, 6], [0xff7a2a, 4], [0xff5fa2, 4], [0x5ab4f0, 5], [0xd8312f, 5], [0x2fae4a, 3],
  [0x8a8d92, 6], [0x7b4fc8, 2], [0x15a39a, 3], [0xf7d43a, 3], [0x2a62c9, 5], [0x3c5a3a, 2], [0xe9e3d0, 2], [0xff9f1c, 1],
];
const SHORTS: [number, number][] = [[0x151517, 55], [0x1e2a45, 10], [0x55585e, 10], [0x2a5ac8, 4], [0xd8312f, 3], [0x3c6e3c, 3], [0xc9b48a, 4], [0xf2f2f2, 2], [0xff5fa2, 2]];
const SHOES: [number, number][] = [
  [0xff6a2a, 10], [0xff4f9a, 8], [0xf3f3f1, 14], [0x202022, 10], [0xd6f53a, 10], [0x2f7de1, 8], [0x6fe3c8, 6], [0x8a5cf0, 4], [0xe23b3b, 5], [0xffc93a, 4], [0x9aa3ad, 4],
];
const HATS: [number, number][] = [[0xf6f6f4, 50], [0x18181a, 35], [0x2a62c9, 4], [0xff5fa2, 3], [0xc8f03c, 3], [0xd9cba0, 3], [0xd8312f, 2]];
const ACCS: [number, number][] = [[0x18181a, 45], [0xf6f6f4, 25], [0xc8f03c, 8], [0x5ab4f0, 6], [0xff5fa2, 5], [0xff7a2a, 5], [0x6a6f76, 6]];
const COATS: [number, number][] = [[0x1b1d22, 18], [0x2b3550, 12], [0x6b6f75, 9], [0xb9a98a, 8], [0x4e5a3a, 6], [0x6b4a33, 5], [0xb8322d, 5], [0xeeeeea, 7], [0x2f6fb0, 5], [0x7a2f4f, 3], [0xe2b33a, 2], [0x3f8a7a, 3]];
const PANTS: [number, number][] = [[0x34466e, 30], [0x18181a, 30], [0xb8a684, 12], [0x5a5d63, 14], [0x3e4a32, 6], [0x7a6a58, 6]];

interface RunnerInfo { sex: number; age: number; elite: boolean; ten: boolean }
/** ランナーの服装。tokyo：仮装は顔を覆う着ぐるみ禁止・ワンポイント中心（サンタ全身は出さない）、ゴール後のメダル・タオル付き */
export function runnerStyle(i: number, r: RunnerInfo, s: Style, tokyo = false) {
  const R = rng(i * 7919 + 17);
  s.female = r.sex;
  s.height = (r.sex ? 1.585 + 0.055 * gauss(R) : 1.71 + 0.06 * gauss(R)) / 1.72;
  s.skin = 0.12 + R() * 0.3 + (R() < 0.04 ? 0.4 : 0);
  s.hair = r.age >= 5 && R() < 0.3 ? 0.9 : R() * (r.sex ? 0.45 : 0.25);
  s.flags = F_BIB | (tokyo ? F_TOWEL : 0);
  if (r.elite) {
    // 上位の選手：ランシャツ・短パン・帽子なし（またはサンバイザー）
    s.top.setHex(pick(R, [[0x1f4fb5, 3], [0xd8312f, 3], [0xf4f4f2, 2], [0x1b1b1d, 2], [0x15a39a, 1], [0xff7a2a, 1], [0x7b4fc8, 1]]));
    s.bottom.setHex(pick(R, SHORTS)); s.sleeve = 0; s.legs = 0; s.head = R() < 0.2 ? 2 : 0;
    s.shoe.setHex(pick(R, [[0xff6a2a, 3], [0xd6f53a, 3], [0xff4f9a, 2], [0xf3f3f1, 2]])); s.accent.setHex(0xf6f6f4);
    if (R() < 0.2) s.flags |= F_CALF;
    return;
  }
  const beige = !r.ten && R() < 0.38;
  s.top.setHex(beige ? BEIGE : pick(R, TOPS));
  if (!beige && R() < 0.06) s.top.setHex(pick(R, [[0xeeeeee, 2], [0x9aa0a8, 1]])); // 野球のユニフォーム（白・グレー）
  s.sleeve = beige ? 1 : pick(R, [[0, 12], [1, 55], [2, 33]]);
  s.legs = pick(R, [[0, 50], [1, 15], [2, 35]]);
  s.bottom.setHex(pick(R, SHORTS));
  s.shoe.setHex(pick(R, SHOES));
  if (R() < 0.15) s.flags |= F_DARKSOLE;
  s.head = pick(R, [[0, 36], [1, 46], [2, r.sex ? 12 : 4], [3, 4], [4, 4]]);
  s.accent.setHex(s.head === 1 || s.head === 2 ? pick(R, HATS) : pick(R, ACCS));
  if (R() < 0.32) s.flags |= F_GLOVE;
  if (s.sleeve < 2 && R() < 0.2) s.flags |= F_ARMW;
  if (s.legs < 2 && R() < 0.15) s.flags |= F_CALF;
  if (s.legs < 2 && R() < 0.06) s.flags |= F_LONGSOCK;
  if (R() < 0.12) s.flags |= F_VEST;
  if (R() < 0.25) s.flags |= F_BELT;
  // 仮装（東京はワンポイントのみ約3%：耳カチューシャ・アフロ・チュチュ・マント。サンタ全身は湘南の12月向け）
  const c = R();
  if (tokyo) {
    if (c < 0.014) { s.costume = 4; s.accent.setHex(pick(R, [[0x2a2a2a, 2], [0xf7c8d8, 2], [0xe6a23a, 1], [0xffffff, 1]])); }
    else if (c < 0.020) { s.costume = 5; s.accent.setHex(pick(R, [[0xff7a1a, 3], [0x2a2a2a, 1], [0xffd23a, 1], [0x3ad06a, 1]])); }
    else if (c < 0.025) { s.costume = 2; s.accent.setHex(pick(R, [[0xff8ac4, 3], [0xffffff, 1], [0x8fd3ff, 1]])); }
    else if (c < 0.030) { s.costume = 3; s.accent.setHex(pick(R, [[0xd21f26, 3], [0x1f3fb5, 1], [0x1b1b1d, 1]])); }
    return;
  }
  if (c < 0.022) { // サンタ（12 月 7 日）
    s.costume = 1; s.top.setHex(0xd21f26); s.sleeve = 2; s.bottom.setHex(0xd21f26); s.legs = R() < 0.5 ? 3 : 0; s.flags |= F_GLOVE;
  } else if (c < 0.036) { s.costume = 4; s.accent.setHex(pick(R, [[0x2a2a2a, 2], [0xf7c8d8, 2], [0xe6a23a, 1], [0xffffff, 1]])); }
  else if (c < 0.042) { s.costume = 5; s.accent.setHex(pick(R, [[0xff7a1a, 3], [0x2a2a2a, 1], [0xffd23a, 1], [0x3ad06a, 1]])); }
  else if (c < 0.047) { s.costume = 2; s.accent.setHex(pick(R, [[0xff8ac4, 3], [0xffffff, 1], [0x8fd3ff, 1]])); }
  else if (c < 0.052) { s.costume = 3; s.accent.setHex(pick(R, [[0xd21f26, 3], [0x1f3fb5, 1], [0x1b1b1d, 1]])); }
}

/** 沿道の人（12 月の朝：上着・長ズボン） */
export function spectatorStyle(i: number, s: Style) {
  const R = rng(i * 104729 + 3);
  s.female = R() < 0.5 ? 1 : 0;
  s.height = (s.female ? 1.58 + 0.06 * gauss(R) : 1.7 + 0.065 * gauss(R)) / 1.72;
  if (R() < 0.08) s.height *= 0.7; // 子ども
  s.skin = 0.12 + R() * 0.3; s.hair = R() < 0.25 ? 0.9 : R() * 0.4;
  s.top.setHex(pick(R, COATS)); s.sleeve = 2; s.legs = 3; s.bottom.setHex(pick(R, PANTS));
  s.shoe.setHex(pick(R, [[0x222222, 4], [0xf1f1ef, 3], [0x6b4a33, 2], [0x8a8d92, 1]])); s.flags = F_DARKSOLE;
  s.head = pick(R, [[0, 62], [1, 14], [3, 20], [4, 4]]);
  s.accent.setHex(pick(R, [[0x18181a, 3], [0xb8322d, 2], [0xe8e2d0, 2], [0x2f6fb0, 1], [0x6b4a33, 1], [0x4e5a3a, 1]]));
  if (R() < 0.35) s.flags |= F_COAT;
  if (R() < 0.25) s.flags |= F_SCARF;
  if (R() < 0.2) s.flags |= F_GLOVE;
}

/** ボランティア（黄緑のジャンパー） */
export function staffStyle(i: number, s: Style) {
  spectatorStyle(i, s);
  s.top.setHex(0x6fd14a); s.flags &= ~F_COAT; s.flags &= ~F_SCARF;
  s.bottom.setHex(pick(rng(i), [[0x18181a, 2], [0x1e2a45, 1]]));
  if (s.head === 1) s.accent.setHex(0x6fd14a);
}

/** 東京のボランティア（帽子は黄）。kind 3 = スポーツドリンク・給食（青）、4 = 水（エメラルドグリーン）、それ以外は黄 */
export function tokyoStaffStyle(i: number, s: Style, kind: number) {
  spectatorStyle(i, s);
  if (s.height < 0.85 && i % 4) s.height /= 0.7; // 子どもは少なめに
  s.top.setHex(kind === 3 ? 0x1e7fd9 : kind === 4 ? 0x12a594 : 0xf2c230); s.flags &= ~F_COAT; s.flags &= ~F_SCARF;
  s.bottom.setHex(pick(rng(i), [[0x22242a, 2], [0x1e2a45, 1]]));
  s.head = 1; s.accent.setHex(0xf7d117); // 黄色い帽子
}

/** スタート台の上の来賓（大人だけ・身長をそろえる）。濃い色のコートかジャンパー、帽子なし */
export function guestStyle(i: number, s: Style) {
  spectatorStyle(i, s);
  const R = rng(i * 7919 + 11);
  s.female = i % 5 === 3 ? 1 : 0;
  s.height = (s.female ? 1.62 : 1.72) / 1.72 * (1 + 0.02 * (R() - 0.5));
  s.top.setHex(pick(R, [[0x1d2333, 3], [0x2b2b2e, 2], [0x3a4a6b, 1], [0xf2f2ee, 1]]));
  s.bottom.setHex(0x22242a); s.shoe.setHex(0x1a1a1a);
  s.head = 0; s.flags = F_DARKSOLE | F_COAT;
}

/** 警備員（紺の制服に黄色の反射ベスト・帽子） */
export function guardStyle(i: number, s: Style) {
  spectatorStyle(i, s);
  if (s.height < 0.85) s.height /= 0.7; // 子どもにしない
  s.top.setHex(0x1f2b4a); s.bottom.setHex(0x1f2b4a); s.shoe.setHex(0x111111);
  s.flags = F_DARKSOLE | F_VEST; s.accent.setHex(0xe6f23a); s.head = 1;
}
/** 救護スタッフ（赤いジャンパー） */
export function medicStyle(i: number, s: Style) {
  spectatorStyle(i, s);
  if (s.height < 0.85) s.height /= 0.7;
  s.top.setHex(0xd23a2e); s.flags &= ~(F_COAT | F_SCARF); s.bottom.setHex(0x1b1d22); s.head = 0;
}

/** 2km の部・ラン＆ウォーク：子ども（小・中学生）と、親子の親。kid：0 大人 1 小学生低学年 2 小学生高学年 3 中学生 */
export function kidStyle(i: number, kid: number, s: Style) {
  const R = rng(i * 4241 + 5);
  runnerStyle(i + 900000, { sex: R() < 0.45 ? 1 : 0, age: 4, elite: false, ten: true }, s);
  s.costume = 0;
  if (kid) s.height *= kid === 1 ? 0.72 + 0.05 * R() : kid === 2 ? 0.8 + 0.06 * R() : 0.9 + 0.06 * R();
  if (kid) { s.sleeve = R() < 0.6 ? 2 : 1; s.legs = R() < 0.5 ? 2 : 0; }
}
