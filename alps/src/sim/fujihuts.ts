// 富士山の小屋の棟と色。斜面を切った段に横長に建つ、低い平屋（軒 2.2〜2.6 m）。谷側は黒い溶岩の石垣、前は細い通路、屋根には石と角材の重し。
// 隣り合う棟の床の差（dy）は 1 m 標高に出ている段の高さから。棟のまん中・長さ・幅・向きは空中写真で測った値（±1.5 m）、色と材は 2017〜2025 年の山行記録の写真を見て決めた。
// 七合目・本八合目の棟と名前の組み合わせは、登り道で出会う順からの推定。窓・戸の数、石垣の高さ、通路の幅、重しの数、タンクの場所は推定
import type { HutSite, Rgb, SiteBlock } from './hutsites.ts';

export interface FujiLook {
  /** 壁の材と色、屋根、窓枠と軒のふち */
  m: 'tin' | 'board' | 'vboard' | 'log' | 'plain';
  w: Rgb;
  r: Rgb;
  t: Rgb;
  /** 正面の、溶岩を積んだ腰の高さ（m）。side は両わきと裏も軒まで石積み */
  waist?: number;
  side?: boolean;
  /** 屋根の重し：s 石・t 角材・st 両方 */
  wt?: 's' | 't' | 'st' | '';
  eave?: number;
  pitch?: number;
  /** 片流れ：低い側（F 正面・B 裏） */
  shed?: 'F' | 'B';
  /** 床の下の脚の高さ（m） */
  legs?: number;
  /** 戸の位置（正面から見て右へ m）。null は戸なし */
  door?: number | null;
  win?: 'wide' | 'small' | 'none';
  /** 前の通路の幅（m。0 はなし）・床・谷側のふち */
  pass?: number;
  ground?: 'soil' | 'mesh' | 'wood' | 'pave' | 'stone';
  edge?: 'rope' | 'wall' | 'rail' | 'bar' | 'none';
  /** 壁ぎわの長いすの数・裏の水タンクの数 */
  bench?: number;
  tank?: number;
  /** 長いすの色 */
  bc?: Rgb;
  /** 白木の看板 */
  wood?: boolean;
  /** 閉じたままの建物 */
  shut?: boolean;
  /** 形を全部、専用の描き方で作る（render/fujihuts.ts の EXTRA） */
  raw?: boolean;
  // ---- ここから下は高尾（takaohuts.ts）
  /** 形の種類（render/takaohuts.ts の FORMS） */
  form?: /** 八ヶ岳の小屋（render/akahuts.ts） */ 'kosen' | 'gyoja' | 'tenbo' | 'itadaki' | 'senjo' | 'romen' | 'yashiro' | /** 中央アルプスの稜線の山荘と、山頂の 2 つの神社 */ 'hoken' | 'tengu' | 'chojo' | 'kisogoya' | 'okusha' | 'inasha' | 'house' | 'chaya' | 'open' | 'temple' | 'gate' | 'stupa' | 'dome' | 'agable' | 'kuma' | 'pergola' | 'box' | 'hogyo' | /** みやま山荘 */ 'miyama' | /** かまぼこ屋根の波板の小屋 */ 'barrel' | /** 谷川岳：土合口駅・山岳資料館・登山指導センター・一ノ倉沢の避難小屋 */ 'eki' | 'shiryo' | 'center' | 'bunker';
  /** 千畳敷のホテル：となりの棟と継ぐ端（1 右、-1 左）と、前のテラスの奥行き（m） */
  bend?: 1 | -1;
  terrace?: number;
  /** 柱の間（m）・のぼりの数・店の前の骨組みの奥行き・斜面へ張り出すデッキの奥行き */
  bay?: number;
  nobori?: number;
  frame?: number;
  balcony?: number;
  /** 寄棟・丸太の柱・鉄骨・2 階建て・壁に木の骨組み・1 階が店・大きなガラス・外の階段・お手洗い・太陽光・目隠しの格子・シャッター・縦の大看板・向拝・彩色 */
  hip?: boolean;
  log?: boolean;
  steel?: boolean;
  two?: boolean;
  timber?: boolean;
  shop?: boolean;
  glass?: boolean;
  stair?: boolean;
  wc?: boolean;
  solar?: boolean;
  fence?: boolean;
  shutter?: boolean;
  big?: boolean;
  porch?: boolean;
  ornate?: boolean;
  /** くぐれる・下を歩ける（壁の当たりなし。場所も道からずらさない） */
  thru?: boolean;
}

const M = { x: 90779.401, z: 110950 };
/** 火口のまん中。小屋の正面は、ここから離れる向き（谷側） */
const PIT = [35.3628, 138.7308];
export type FujiBlock = [part: string, lat: number, lon: number, L: number, W: number, az: number, look: FujiLook, o?: Partial<SiteBlock>];

const BR: Rgb = [84, 62, 52], INK: Rgb = [58, 48, 46], PURPLE: Rgb = [78, 62, 66], RUST: Rgb = [122, 72, 58], GREY: Rgb = [138, 138, 136], BLUEG: Rgb = [112, 124, 134], WEATHER: Rgb = [164, 156, 146];
const ROOF: Rgb = [92, 84, 80], ROOFG: Rgb = [128, 130, 132], ROOFB: Rgb = [104, 116, 128], WHITE: Rgb = [214, 214, 210], FR: Rgb = [52, 42, 38], SASH: Rgb = [172, 174, 176];

function site(blocks: FujiBlock[]): HutSite {
  const [, lat, lon] = blocks[0], q = blocks[0][6];
  return {
    lat, lon, kind: 'metal', wall: q.w, trim: q.t, roof: q.r, style: 'fuji',
    blocks: blocks.map(([part, la, lo, L, W, az, look, o], i) => {
      // 正面：長い辺のうち、火口から遠い側
      const n = ((Math.atan2((lo - PIT[1]) * M.x, (la - PIT[0]) * M.z) * 180) / Math.PI + 360) % 360, a = (az + 90) % 360, b = (az + 270) % 360, off = (p: number) => Math.abs(((p - n + 540) % 360) - 180);
      return { e: (lo - lon) * M.x, s: (lat - la) * M.z, L, W, az, fl: 1, h: look.eave ?? 2.4, front: off(a) < off(b) ? a : b, main: i === 0 || undefined, board: i === 0 || undefined, small: undefined, part, fj: look, ...o } as SiteBlock;
    }),
  };
}

/** 小屋の名前 → 棟。最初の棟が本館 */
export const FUJI_SITES: Record<string, HutSite> = {
  // ---------------------------------------------------------------- 吉田
  花小屋: site([
    ['main', 35.378935, 138.744516, 18, 11, 122, { m: 'board', w: [82, 54, 46], r: ROOF, t: FR, waist: 0.7, wt: 'st', pass: 3.2, ground: 'soil', edge: 'wall', bench: 2, tank: 2, door: -1.5 }],
    ['west', 35.379023, 138.744327, 22, 6, 112, { m: 'tin', w: INK, r: ROOF, t: FR, waist: 0.8, wt: 's', pass: 2, edge: 'rope', door: null, win: 'small' }, { dy: 0 }],
  ]),
  日の出館: site([['main', 35.378713, 138.744279, 23, 9, 119, { m: 'board', w: [80, 62, 54], r: [122, 116, 112], t: SASH, waist: 1.25, side: true, wt: 'st', pass: 3, edge: 'rope', bench: 2, tank: 3, door: 5 }]]),
  七合目トモエ館: site([
    ['main', 35.378309, 138.743961, 28, 8, 115, { m: 'log', w: [206, 116, 58], r: [132, 104, 92], t: [66, 46, 38], wt: 'st', pass: 3.2, edge: 'rail', bench: 4, tank: 2, door: -2, wood: true }],
    ['legs', 35.378449, 138.743864, 10, 6, 94, { m: 'tin', w: [112, 66, 56], r: [116, 78, 68], t: FR, legs: 2.4, eave: 4.6, pass: 0, door: null }, { fl: 2, h: 4.6, dy: -2.6 }],
  ]),
  鎌岩館: site([
    ['main', 35.377610, 138.743613, 19, 9, 124, { m: 'tin', w: PURPLE, r: ROOF, t: FR, waist: 0.5, wt: 's', pass: 3, edge: 'rope', bench: 3, tank: 2, door: 0 }],
    ['back', 35.377798, 138.743641, 11, 5, 137, { m: 'tin', w: INK, r: ROOFG, t: FR, wt: 's', pass: 1.6, door: null, win: 'small' }, { dy: -8.8 }],
  ]),
  富士一館: site([['main', 35.377333, 138.743320, 25, 8, 136, { m: 'tin', w: [72, 60, 60], r: [142, 142, 140], t: [96, 74, 62], waist: 0.5, wt: 's', pass: 3, edge: 'rope', bench: 3, tank: 3, door: 2 }]]),
  鳥居荘: site([
    ['main', 35.376663, 138.742773, 29, 8, 141, { m: 'plain', w: [66, 54, 50], r: ROOF, t: [96, 72, 60], waist: 0.5, wt: 's', pass: 3.2, edge: 'rope', bench: 4, tank: 2, door: -3, wood: true }],
    ['south', 35.376514, 138.742994, 16, 5, 132, { m: 'tin', w: GREY, r: ROOFG, t: FR, wt: 's', pass: 2, door: null, win: 'small' }, { dy: -2.8 }],
  ]),
  // 上は灰白に枯れた横板、下は赤と黒の混じったれんが。前は板のデッキと赤茶の手すり。東の棟は高い脚の上に建つ
  東洋館: site([
    ['main', 35.375876, 138.742904, 38, 9, 131, { m: 'board', w: [186, 184, 178], r: [96, 92, 90], t: [70, 64, 60], waist: 0.95, wt: '', eave: 2.6, pass: 3.6, ground: 'wood', edge: 'rail', bench: 3, tank: 2, door: -4 }],
    ['legs', 35.375754, 138.743215, 15, 6, 148, { m: 'tin', w: [118, 68, 58], r: [128, 126, 122], t: FR, legs: 2.2, eave: 4.4, pass: 0, door: null }, { fl: 2, h: 4.4, dy: -3.4 }],
  ]),
  太子館: site([
    ['main', 35.374035, 138.741426, 31, 13, 146, { m: 'tin', w: [82, 66, 56], r: ROOF, t: FR, wt: 's', eave: 2.5, pass: 3.6, ground: 'mesh', edge: 'bar', bench: 5, tank: 3, door: 1 }],
    ['east', 35.373911, 138.741628, 18, 4, 161, { m: 'tin', w: [104, 92, 84], r: [206, 206, 202], t: FR, eave: 2, pass: 0, door: null, win: 'small' }, { dy: -0.9 }],
  ]),
  // 2〜3 棟が段に重なる：前の低い棟と、奥の高い棟に分けて建てる
  蓬莱館: site([
    ['main', 35.373310, 138.741085, 34, 6.5, 158, { m: 'tin', w: BLUEG, r: ROOFB, t: FR, waist: 0.6, wt: 's', pass: 3, edge: 'rope', bench: 4, tank: 2, door: -3 }],
    ['back', 35.373372, 138.740997, 26, 6, 158, { m: 'tin', w: [102, 112, 120], r: ROOFG, t: FR, wt: 's', pass: 0, door: null, win: 'small' }, { dy: 0.6 }],
  ]),
  // 長さ 62 m。赤黒い縦の波板の平屋の上に、奥へ引いた 2 階
  白雲荘: site([['main', 35.371494, 138.739698, 62, 11, 121, { m: 'tin', w: [118, 62, 50], r: [120, 86, 74], t: [74, 48, 42], waist: 1, wt: 's', eave: 2.5, pass: 4, edge: 'wall', bench: 8, tank: 5, door: 6 }]]),
  元祖室: site([
    ['main', 35.370973, 138.739180, 16, 12, 100, { m: 'board', w: [96, 78, 66], r: [116, 112, 108], t: FR, waist: 0.6, wt: 's', pass: 3.4, edge: 'bar', bench: 3, tank: 2, door: 1 }],
    ['mid', 35.371064, 138.739024, 15, 5, 102, { m: 'plain', w: [142, 138, 130], r: ROOFG, t: FR, waist: 0.7, wt: 's', pass: 2.4, edge: 'bar', door: null }, { dy: 0 }],
    ['west', 35.371084, 138.738867, 6, 5, 104, { m: 'board', w: BR, r: ROOFG, t: FR, wt: 's', pass: 0, door: 0, win: 'none' }, { dy: -0.4 }],
  ]),
  // ---------------------------------------------------------------- 吉田・須走の合流（本八合目）
  本八合目富士山ホテル: site([
    ['main', 35.369248, 138.738950, 23, 10, 118, { m: 'board', w: [48, 44, 44], r: ROOF, t: [38, 34, 34], wt: 's', eave: 2.5, pass: 6, ground: 'pave', edge: 'bar', bench: 4, tank: 2, door: 0 }],
    ['east', 35.369089, 138.739164, 20, 8, 136, { m: 'tin', w: [56, 48, 46], r: [102, 96, 94], t: FR, wt: 's', pass: 3, ground: 'mesh', edge: 'bar', door: 4 }, { dy: 5.9 }],
    ['upper', 35.369022, 138.738835, 24, 10, 126, { m: 'tin', w: [96, 82, 74], r: [188, 186, 180], t: FR, wt: 's', pass: 2, ground: 'mesh', door: null }, { dy: 16.9 }],
  ]),
  本八合目トモエ館: site([['main', 35.369101, 138.738959, 38, 8, 124, { m: 'log', w: [152, 146, 138], r: [112, 104, 100], t: [66, 52, 44], wt: 'st', pass: 2.6, ground: 'mesh', edge: 'bar', bench: 4, tank: 2, door: -4, wood: true }]]),
  胸突江戸屋: site([['main', 35.368842, 138.738950, 23, 12, 176, { m: 'board', w: [136, 118, 100], r: [116, 106, 100], t: [70, 52, 42], waist: 0.6, wt: 'st', pass: 3.4, edge: 'rope', bench: 3, tank: 3, door: 2, wood: true }]]),
  御来光館: site([
    ['main', 35.368062, 138.737394, 30, 9, 178, { m: 'tin', w: [116, 104, 104], r: [110, 78, 72], t: [92, 60, 56], waist: 0.9, wt: 's', pass: 3, ground: 'mesh', edge: 'rope', bench: 4, tank: 3, door: 3 }],
    ['north', 35.368247, 138.737363, 9, 9, 164, { m: 'tin', w: GREY, r: ROOFG, t: FR, waist: 0.9, wt: 's', pass: 2, door: null }, { dy: 0 }],
  ]),
  // ---------------------------------------------------------------- 須走
  長田山荘: site([['main', 35.369790, 138.761489, 16, 10, 178, { m: 'tin', w: [66, 52, 46], r: [98, 84, 78], t: [48, 38, 34], wt: 's', pass: 8, ground: 'stone', edge: 'none', bench: 1, tank: 1, door: -1, wood: true }]]),
  瀬戸館: site([['main', 35.369655, 138.756441, 15, 6, 18, { m: 'board', w: [84, 66, 56], r: [98, 86, 80], t: [56, 44, 38], waist: 0.4, wt: 's', pass: 4, ground: 'stone', edge: 'wall', bench: 2, tank: 1, door: 0, wood: true }]]),
  大陽館: site([['main', 35.369516, 138.749311, 33, 8, 152, { m: 'vboard', w: [96, 62, 60], r: [92, 78, 80], t: [62, 44, 42], waist: 0.8, wt: '', pass: 6, ground: 'soil', edge: 'wall', bench: 4, tank: 2, door: 3 }]]),
  見晴館: site([
    ['main', 35.369106, 138.744336, 15, 9, 173, { m: 'tin', w: [140, 146, 152], r: ROOFB, t: [150, 66, 52], waist: 1, wt: 's', pass: 3.4, ground: 'mesh', edge: 'wall', bench: 2, tank: 1, door: 1 }],
    ['s1', 35.368972, 138.744444, 6, 4, 173, { m: 'tin', w: BR, r: ROOFG, t: FR, eave: 2.2, wt: 's', pass: 0, door: 0, win: 'none' }, { dy: -4.5 }],
    ['s2', 35.369004, 138.744489, 6, 5, 173, { m: 'tin', w: BLUEG, r: ROOFB, t: FR, eave: 2.2, wt: 's', pass: 0, door: 0, win: 'none' }, { dy: -5.6 }],
    ['s3', 35.369000, 138.744266, 6, 4, 173, { m: 'board', w: BR, r: ROOF, t: FR, eave: 2.2, wt: 's', pass: 0, door: null, win: 'small' }, { dy: 1.3 }],
  ]),
  下江戸屋: site([
    ['main', 35.369470, 138.741175, 21, 8, 171, { m: 'tin', w: [84, 66, 72], r: [106, 98, 98], t: FR, waist: 0.7, wt: 's', pass: 3.6, edge: 'wall', bench: 4, tank: 2, door: 1 }],
    ['north', 35.369605, 138.741149, 9, 8, 171, { m: 'tin', w: [94, 78, 80], r: ROOFG, t: FR, waist: 0.7, wt: 's', pass: 2.4, door: null }, { dy: -0.4 }],
  ]),
  吉野屋: site([['main', 35.367896, 138.767841, 10, 6, 141, { m: 'tin', w: [126, 118, 108], r: [122, 102, 90], t: [80, 66, 56], wt: 't', eave: 2.3, pass: 6, ground: 'soil', edge: 'none', bench: 2, tank: 1, door: 0, wood: true }]]),
  // ---------------------------------------------------------------- 富士宮
  // 灰色の波板の屋根に、小さな換気の箱が並ぶ。前に赤い長いす
  雲海荘: site([
    ['main', 35.339251, 138.738011, 16, 11, 83, { m: 'tin', w: [96, 78, 70], r: [112, 98, 92], t: FR, waist: 0, wt: '', pass: 4.4, edge: 'bar', bench: 3, tank: 2, door: -2, bc: [168, 62, 52] }],
    ['west', 35.339247, 138.737858, 10, 8, 83, { m: 'plain', w: [168, 162, 152], r: [156, 158, 160], t: SASH, wt: '', pass: 4.4, edge: 'bar', door: 0 }, { dy: 0 }],
  ]),
  宝永山荘: site([['main', 35.339261, 138.738189, 14, 11, 90, { m: 'vboard', w: [92, 62, 62], r: [156, 134, 126], t: [66, 48, 46], wt: '', pass: 4.4, edge: 'bar', bench: 2, tank: 2, door: 0, wood: true, bc: [96, 128, 96] }]]),
  御来光山荘: site([['main', 35.344749, 138.736929, 20, 10, 60, { m: 'tin', w: [104, 78, 70], r: [100, 86, 80], t: [112, 66, 56], waist: 1.05, wt: '', pass: 4, edge: 'rope', bench: 3, tank: 3, door: -5, wood: true, bc: [92, 122, 92] }]]),
  // 石の台の上。青灰の鉄板、富士山の絵の看板、赤い長いす
  山口山荘: site([['main', 35.348577, 138.735631, 26, 9, 80, { m: 'tin', w: [126, 136, 144], r: [134, 140, 146], t: [84, 88, 92], waist: 0.8, wt: 's', pass: 4, edge: 'wall', bench: 5, tank: 3, door: 3, bc: [168, 62, 52] }]]),
  池田館: site([
    ['main', 35.351664, 138.735254, 21, 7, 60, { m: 'log', w: [86, 66, 56], r: [96, 80, 74], t: [58, 44, 38], waist: 0.6, wt: '', pass: 4, edge: 'rope', bench: 4, tank: 2, door: 2 }],
    ['west', 35.351540, 138.735079, 11, 7, 74, { m: 'tin', w: [150, 62, 50], r: [98, 82, 76], t: FR, waist: 0.6, wt: 's', pass: 2.4, door: null }, { dy: -3.4 }],
    ['clinic', 35.351850, 138.735600, 23, 8, 60, { m: 'plain', w: [226, 224, 216], r: [192, 194, 194], t: [120, 122, 124], waist: 0.5, wt: '', pass: 3, edge: 'rope', door: -4 }, { dy: 0 }],
  ]),
  // 灰色に枯れた横板。斜めの太い丸太 5 本で支える
  万年雪山荘: site([
    ['main', 35.354606, 138.733020, 20, 10, 70, { m: 'board', w: [148, 142, 132], r: [126, 124, 122], t: [82, 72, 64], waist: 0.6, wt: 'st', pass: 3.6, edge: 'wall', bench: 3, tank: 3, door: 1 }],
    ['west', 35.354571, 138.732840, 15, 10, 72, { m: 'board', w: [136, 128, 118], r: [134, 130, 126], t: [82, 72, 64], waist: 0.6, wt: 'st', pass: 3, edge: 'wall', door: null }, { dy: 0.2 }],
    ['front', 35.354420, 138.732793, 10, 5, 82, { m: 'board', w: WEATHER, r: ROOFG, t: FR, eave: 2.1, wt: 's', pass: 0, door: 0, win: 'small' }, { dy: -3 }],
  ]),
  // 赤黒い溶岩の石積みに埋まる。屋根に白い角材の格子と石
  胸突山荘: site([
    ['main', 35.356644, 138.731158, 10, 10, 90, { m: 'board', w: [92, 72, 64], r: [138, 128, 118], t: [70, 54, 48], waist: 1.2, side: true, wt: 'st', eave: 2.2, pass: 3, edge: 'wall', bench: 1, tank: 2, door: 2 }],
    ['east1', 35.356650, 138.731250, 8, 6, 90, { m: 'board', w: [92, 72, 64], r: [138, 128, 118], t: FR, waist: 2.2, side: true, wt: 'st', eave: 2.2, pass: 0, door: null, win: 'none' }, { dy: -1.2 }],
    ['east2', 35.356656, 138.731350, 10, 6, 90, { m: 'tin', w: GREY, r: ROOFG, t: FR, waist: 1.4, side: true, wt: 'st', eave: 2.2, pass: 0, door: null, win: 'small' }, { dy: -4.4 }],
    ['west', 35.356640, 138.731064, 7, 5, 90, { m: 'board', w: BR, r: ROOFG, t: FR, waist: 1.4, side: true, wt: 'st', eave: 2.1, pass: 0, door: 0, win: 'none' }, { dy: 0 }],
  ]),
  // 山頂の広い小屋：青灰の大屋根、錆びた赤茶の帯に看板、白いシャッターが並ぶ。両わきは石積み
  頂上富士館: site([
    ['main', 35.359543, 138.730975, 24, 19, 94, { m: 'plain', w: [206, 206, 200], r: [118, 130, 142], t: [116, 62, 50], side: true, wt: '', eave: 2.7, pitch: 0.2, pass: 5, ground: 'soil', edge: 'none', bench: 4, tank: 2, door: 0 }, { front: 4 }],
    ['wc', 35.359450, 138.730753, 13, 11, 78, { m: 'plain', w: [150, 146, 138], r: [124, 132, 140], t: FR, side: true, wt: 's', pass: 2, door: 0, win: 'small' }, { front: 348, dy: -0.4 }],
  ]),
  // ---------------------------------------------------------------- 御殿場
  // 焦茶の低い壁、大きく開いた間口、白い波板の屋根に青緑のふち
  大石茶屋: site([
    ['main', 35.337016, 138.790429, 23, 11, 18, { m: 'tin', w: [96, 72, 62], r: WHITE, t: [92, 132, 134], wt: '', eave: 2.5, pitch: 0.14, pass: 7, ground: 'soil', edge: 'none', bench: 0, tank: 1, door: 0 }],
    ['north', 35.337150, 138.790482, 8, 8, 18, { m: 'tin', w: [96, 72, 62], r: WHITE, t: FR, wt: '', pass: 3, door: null }, { dy: 0 }],
  ]),
  半蔵坊: site([['main', 35.350993, 138.755268, 13, 5, 5, { m: 'board', w: [124, 92, 68], r: [116, 104, 94], t: [78, 58, 46], waist: 1.1, wt: 'st', eave: 2.2, shed: 'F', pass: 4, edge: 'wall', bench: 2, tank: 1, door: 2 }]]),
  // 水色のトタンと丸石の腰。屋根に古い角材、戸の前に日よけ
  わらじ館: site([['main', 35.352809, 138.742873, 18, 7, 25, { m: 'tin', w: [98, 142, 152], r: [136, 142, 146], t: [66, 70, 74], waist: 0.9, wt: 't', eave: 2.3, pass: 4, edge: 'none', bench: 2, tank: 2, door: -1, wood: true }]]),
  砂走館: site([
    ['main', 35.352203, 138.742105, 18, 9, 4, { m: 'tin', w: [70, 58, 52], r: ROOF, t: FR, waist: 0.7, wt: 's', pass: 8, ground: 'soil', edge: 'none', bench: 1, tank: 3, door: 0 }],
    ['north', 35.352326, 138.742116, 9, 5, 4, { m: 'tin', w: BR, r: ROOFG, t: FR, wt: 's', pass: 2, door: null, win: 'small' }, { dy: 0 }],
    ['south', 35.352093, 138.742096, 6, 5, 4, { m: 'board', w: BR, r: ROOFG, t: FR, wt: 's', pass: 0, door: 0, win: 'none' }, { dy: 0 }],
  ]),
  赤岩八合館: site([
    ['main', 35.354756, 138.738641, 21, 8, 24, { m: 'plain', w: [222, 222, 216], r: [204, 206, 206], t: [120, 142, 156], waist: 0.8, wt: '', pass: 4.4, ground: 'soil', edge: 'none', bench: 0, tank: 3, door: 3 }],
    ['south', 35.354644, 138.738580, 6, 6, 24, { m: 'plain', w: [206, 206, 200], r: [196, 198, 198], t: FR, wt: '', pass: 0, door: 0, win: 'none' }, { dy: 0 }],
  ]),
  // 休業中（御殿場ルート七合四勺）：溶岩の石積みに包まれた、青灰のトタンの低い小屋。戸は閉めたまま
  '日の出館（御殿場ルート）': site([
    ['main', 35.354198, 138.744840, 17, 9, 34, { m: 'tin', w: [118, 128, 134], r: [118, 122, 126], t: FR, waist: 1.5, side: true, wt: 'st', eave: 2.2, pass: 3, edge: 'none', bench: 0, tank: 0, door: 1, shut: true }],
    ['blue', 35.354025, 138.744734, 9, 5, 35, { m: 'tin', w: [120, 126, 130], r: [84, 120, 160], t: FR, waist: 0.8, wt: 's', eave: 2.2, pass: 0, door: 0, win: 'none', shut: true }, { dy: 0 }],
  ]),
};

const ORG: Rgb = [198, 112, 62], RED: Rgb = [164, 66, 52], TEAL: Rgb = [92, 138, 132], CREAM: Rgb = [214, 208, 194];
/** 泊まれない建物（山頂の社と店・測候所、道の途中と五合目の建物）。名前は t.blds の own */
export const FUJI_BLDS: Record<string, HutSite> = {
  // 石垣に埋まる朱の板壁の小社（九合目）
  'fj:kyugo': site([['main', 35.366946, 138.735119, 8, 4, 144, { m: 'board', w: [168, 74, 54], r: ROOF, t: FR, waist: 0.6, side: true, wt: 's', eave: 2.1, pass: 0, door: 0, win: 'none' }]]),
  // 吉田・須走の山頂。登り着く北の端に神社、その南に、石だらけの屋根の店が細い通りをはさんで並ぶ
  'fj:kusushi': site([['main', 35.365791, 138.732784, 17, 5, 167, { m: 'vboard', w: [122, 78, 60], r: [142, 142, 138], t: [104, 60, 46], waist: 0.7, side: true, wt: 's', eave: 2.4, pitch: 0.34, pass: 2.4, ground: 'pave', edge: 'none', door: 1.5, win: 'none' }, { front: 77 }]]),
  'fj:shops': site([
    ['wn', 35.365589, 138.732888, 30, 9, 161, { m: 'board', w: WEATHER, r: [116, 110, 106], t: ORG, waist: 0.4, side: true, wt: 's', eave: 2.4, pass: 1.4, edge: 'none', bench: 5, door: -4 }, { front: 71 }],
    ['ws', 35.365153, 138.733001, 46, 11, 141, { m: 'board', w: [142, 128, 114], r: [126, 114, 108], t: ORG, waist: 0.4, side: true, wt: 's', eave: 2.4, pass: 1.4, edge: 'none', bench: 7, door: 6 }, { front: 51, dy: -1.3 }],
    ['en', 35.365541, 138.733080, 21, 7, 149, { m: 'tin', w: [128, 122, 116], r: [108, 102, 100], t: ORG, waist: 0.4, side: true, wt: 's', eave: 2.4, pass: 1.2, edge: 'none', bench: 3, door: 2 }, { front: 239, dy: -1 }],
    ['es', 35.365209, 138.733130, 46, 8, 154, { m: 'board', w: [150, 136, 122], r: [120, 112, 108], t: ORG, waist: 0.4, side: true, wt: 's', eave: 2.4, pass: 1.2, edge: 'none', bench: 7, door: -7 }, { front: 244, dy: -1.3 }],
  ]),
  'fj:wcn': site([['main', 35.364999, 138.733451, 15, 10, 52, { m: 'plain', w: [196, 194, 186], r: WHITE, t: [120, 122, 124], waist: 0.8, wt: '', pass: 2, ground: 'pave', edge: 'none', door: 2, win: 'small' }, { front: 322 }]]),
  // 奥宮：溶岩の石垣の囲いの中の、小さい赤い屋根の社殿と、左右の石垣に埋まる細い棟
  'fj:okumiya': site([
    ['main', 35.359814, 138.731217, 8, 7, 90, { m: 'vboard', w: [118, 134, 142], r: [150, 62, 50], t: [96, 58, 46], waist: 0.5, wt: '', eave: 2.7, pitch: 0.42, pass: 2.4, ground: 'pave', edge: 'none', door: 0, win: 'none' }, { front: 180 }],
    ['right', 35.359750, 138.731296, 23, 5, 13, { m: 'board', w: WEATHER, r: [110, 104, 100], t: FR, side: true, waist: 0.5, wt: 's', eave: 2.2, pass: 0, door: -6, win: 'small' }, { front: 283 }],
    ['left', 35.359750, 138.731079, 20, 5, 159, { m: 'board', w: WEATHER, r: [110, 104, 100], t: FR, side: true, waist: 0.5, wt: 's', eave: 2.2, pass: 0, door: 5, win: 'small' }, { front: 69, dy: -0.5 }],
  ]),
  // 銀明館（閉鎖。戸は閉めたまま）
  'fj:ginmei': site([
    ['main', 35.359927, 138.731869, 19, 5, 5, { m: 'tin', w: GREY, r: ROOFG, t: FR, side: true, waist: 0.7, wt: 's', eave: 2.2, pass: 0, door: 2, shut: true }, { front: 275 }],
    ['back', 35.359921, 138.731948, 19, 5, 5, { m: 'tin', w: [122, 112, 104], r: [122, 116, 112], t: FR, side: true, waist: 0.7, wt: 's', eave: 2.2, pass: 0, door: null, win: 'none', shut: true }, { front: 275 }],
  ]),
  // 剣ヶ峰の旧測候所：角の多い円筒の塔（丸いドームは 2001 年に下りた）と、白い屋根の棟 3 つ
  'fj:obs': site([
    ['tower', 35.360530, 138.727281, 6.5, 6.5, 0, { m: 'tin', w: [142, 122, 104], r: [150, 148, 144], t: FR, raw: true, eave: 6.2 }, { fl: 2, front: 90 }],
    ['long', 35.360661, 138.727243, 19, 9, 164, { m: 'tin', w: [164, 160, 152], r: WHITE, t: [120, 120, 118], waist: 0, wt: '', eave: 3.4, pitch: 0.12, pass: 0, door: 3, win: 'small', shut: true }, { front: 74 }],
    ['north', 35.360835, 138.727146, 11, 8, 90, { m: 'tin', w: [156, 150, 142], r: [204, 204, 200], t: [120, 120, 118], wt: '', eave: 3, pitch: 0.12, pass: 0, door: null, win: 'small', shut: true }, { front: 0, dy: -2.5 }],
    ['ew', 35.360433, 138.727421, 27, 7, 83, { m: 'tin', w: [160, 156, 148], r: WHITE, t: [120, 120, 118], wt: '', eave: 3.2, pitch: 0.12, pass: 0, door: -8, win: 'small', shut: true }, { front: 353, dy: -3.4 }],
  ]),
  // 御殿場ルート：七合八勺の白い屋根、見晴館の跡の石積み
  'fj:nana8': site([['main', 35.354027, 138.739665, 8, 6, 11, { m: 'plain', w: [190, 188, 180], r: WHITE, t: [130, 130, 128], waist: 0.6, wt: '', eave: 2.3, pass: 1.6, edge: 'none', door: 0, win: 'small' }]]),
  'fj:miharuins': site([['main', 35.355879, 138.736891, 22, 4, 25, { m: 'plain', w: GREY, r: GREY, t: FR, raw: true, eave: 1.4 }]]),
  // 吉田口の六合目：安全指導センター（灰白のコンクリートの平屋）と、下の白い細長い棟
  'fj:center6': site([
    ['main', 35.385281, 138.747215, 22, 16, 0, { m: 'plain', w: [188, 184, 176], r: [142, 142, 140], t: [96, 84, 74], wt: '', eave: 3.2, pitch: 0.05, pass: 4, ground: 'pave', edge: 'none', bench: 2, door: 0, wood: true }, { front: 90 }],
  ]),
  'fj:white6': site([['main', 35.384398, 138.747067, 18, 7, 0, { m: 'plain', w: [214, 212, 204], r: WHITE, t: [124, 126, 128], wt: '', eave: 2.7, pitch: 0.14, pass: 2, edge: 'none', door: 3 }, { front: 90 }]]),
  // 富士スバルライン五合目：ロータリーのまわりの大きな店（外形は地図、屋根の色は空中写真、階数と窓は推定）
  'fj:sb1': site([['main', 35.394541, 138.733194, 38, 24, 105, { m: 'plain', w: CREAM, r: RED, t: [96, 60, 48], wt: '', eave: 7.4, pitch: 0.34, pass: 3, ground: 'pave', edge: 'none', door: 0 }, { fl: 2, h: 7.4, front: 195 }]]),
  'fj:sb2': site([['main', 35.394412, 138.733493, 16, 9.5, 12, { m: 'plain', w: [206, 196, 178], r: TEAL, t: [72, 92, 90], wt: '', eave: 5.6, pitch: 0.4, pass: 2, ground: 'pave', edge: 'none', door: 0 }, { fl: 2, h: 5.6, front: 102 }]]),
  'fj:sb3': site([['main', 35.393946, 138.732492, 28.7, 20, 109, { m: 'plain', w: [198, 188, 172], r: [122, 72, 62], t: [84, 60, 50], wt: '', eave: 6.6, pitch: 0.32, pass: 3, ground: 'pave', edge: 'none', door: 0 }, { fl: 2, h: 6.6, front: 19 }]]),
  'fj:sb4': site([['main', 35.394871, 138.733013, 16, 9, 166, { m: 'board', w: [164, 132, 98], r: [96, 88, 84], t: [82, 60, 46], wt: '', eave: 5.4, pitch: 0.4, pass: 2, ground: 'pave', edge: 'none', door: 0 }, { fl: 2, h: 5.4, front: 256 }]]),
  'fj:sb5': site([['main', 35.393859, 138.733508, 12.7, 8.6, 173, { m: 'plain', w: [204, 200, 190], r: [104, 112, 116], t: [96, 98, 100], wt: '', eave: 3, pitch: 0.2, pass: 2, ground: 'pave', edge: 'none', door: 0 }, { front: 263 }]]),
  // 富士宮口五合目：レストハウスは解体されて囲いの中。登山道の途中の公衆トイレと、バス乗り場の休憩所のプレハブ
  'fj:fmruin': site([['main', 35.336566, 138.733533, 54, 14, 105, { m: 'plain', w: GREY, r: GREY, t: FR, raw: true, eave: 1.8 }]]),
  'fj:fmwc': site([['main', 35.336894, 138.734554, 11, 7, 0, { m: 'plain', w: [204, 198, 186], r: [206, 120, 66], t: [120, 84, 62], wt: '', eave: 2.6, pitch: 0.35, pass: 2, ground: 'pave', edge: 'none', door: 0, win: 'small' }, { front: 270 }]]),
  'fj:fmpre': site([['main', 35.336330, 138.734230, 10, 5, 105, { m: 'plain', w: [226, 226, 220], r: [206, 208, 208], t: [112, 128, 142], wt: '', eave: 2.6, pitch: 0.04, pass: 1.6, ground: 'wood', edge: 'none', bench: 2, door: 0 }, { front: 195 }]]),
  // 須走口五合目：緑の日よけの店 2 軒と、赤い屋根のトイレ、少し登った所の古御嶽神社
  'fj:sbn': site([['main', 35.366361, 138.778350, 16, 13, 169, { m: 'plain', w: [206, 196, 176], r: [110, 78, 66], t: [92, 66, 52], wt: '', eave: 5.4, pitch: 0.34, pass: 3, ground: 'stone', edge: 'none', bench: 3, door: 0 }, { fl: 2, h: 5.4, front: 259 }]]),
  'fj:sbs': site([['main', 35.366227, 138.778313, 16, 10, 79, { m: 'board', w: [150, 118, 88], r: [104, 92, 84], t: [80, 58, 46], wt: '', eave: 5.2, pitch: 0.34, pass: 3, ground: 'stone', edge: 'none', bench: 3, door: 0 }, { fl: 2, h: 5.2, front: 169 }]]),
  'fj:sbwc': site([['main', 35.365555, 138.778445, 9, 9, 0, { m: 'plain', w: [210, 204, 192], r: RED, t: [110, 76, 60], wt: '', eave: 2.7, pitch: 0.4, pass: 2, ground: 'pave', edge: 'none', door: 0, win: 'small' }, { front: 270 }]]),
  'fj:komitake': site([['main', 35.368063, 138.777370, 6, 5, 90, { m: 'vboard', w: [138, 92, 66], r: [92, 80, 74], t: [122, 56, 44], waist: 0.5, wt: '', eave: 2.6, pitch: 0.6, pass: 2, ground: 'stone', edge: 'none', door: 0, win: 'none' }, { front: 180 }]]),
  // 御殿場口新五合目：駐車場のわきの白い細長い棟と、灰色のトイレ
  'fj:gtw': site([['main', 35.335417, 138.794950, 21, 3, 47, { m: 'plain', w: [226, 224, 216], r: WHITE, t: [130, 134, 138], wt: '', eave: 2.6, pitch: 0.06, pass: 2.4, ground: 'pave', edge: 'none', bench: 3, door: 0 }, { front: 137 }]]),
  'fj:gtwc': site([['main', 35.335459, 138.794884, 13, 9, 47, { m: 'plain', w: [150, 148, 144], r: [122, 124, 126], t: [96, 98, 100], wt: '', eave: 2.7, pitch: 0.2, pass: 2, ground: 'pave', edge: 'none', door: 0, win: 'small' }, { front: 317 }]]),
};

/**
 * 地図の道が建物を突き抜けている所の付け替え（世界の x・z）。空中写真の道に合わせた：
 * 本八合目は棟と棟のあいだの段を折り返して上がり、下山道は胸突江戸屋の南を回る。胸突山荘は前を通って東の端から上がる。
 * from と to のあいだ（両端を含む）を pts に入れ替える
 */
const REROUTE: { from: [number, number]; to: [number, number]; pts: [number, number][] }[] = [
  { from: [4266.6, 3656.9], to: [4245.1, 3617.6], pts: [[4276, 3692], [4275.4, 3671], [4272.6, 3664.6], [4268.5, 3661.4], [4255, 3652.3], [4242.2, 3643.7], [4240.6, 3639.4], [4242.6, 3635], [4247, 3634.3], [4258.5, 3641], [4269.9, 3647.2], [4274.6, 3640], [4277.4, 3633.2], [4265.8, 3627], [4253.4, 3620.4], [4245.1, 3617.6]] },
  { from: [4266.6, 3656.9], to: [4240.8, 3681.2], pts: [[4276, 3692], [4268, 3694.2], [4255, 3693.6], [4247, 3689], [4240.8, 3681.2]] },
  { from: [4277.3, 3707.9], to: [4266.6, 3656.9], pts: [[4277.3, 3707.9], [4276, 3692]] },
  { from: [3565.8, 5007.2], to: [3558.5, 5054.8], pts: [[3565.8, 5007.2], [3576, 5016], [3581.4, 5026], [3581, 5034.5], [3573, 5041.8], [3561, 5043.6], [3553, 5044.4], [3558.5, 5054.8]] },
];
export function fujiPath(L: [number, number][]): [number, number][] {
  const at = (q: [number, number]) => L.findIndex((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.8);
  for (const r of REROUTE) {
    const a = at(r.from), b = at(r.to);
    if (a < 0 || b < 0 || a === b) continue;
    return a < b ? [...L.slice(0, a), ...r.pts, ...L.slice(b + 1)] : [...L.slice(0, b), ...[...r.pts].reverse(), ...L.slice(a + 1)];
  }
  return L;
}
