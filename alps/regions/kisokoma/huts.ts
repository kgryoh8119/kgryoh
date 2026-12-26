// 中央アルプスの小屋と建物：千畳敷のホテルと駅、神社、稜線の山荘 4 軒、山頂の 2 つの神社。形の描き方は src/render/kisohuts.ts。
// 棟の位置・大きさ・向きは国土地理院の空中写真、床の高さは 1 m 標高、形と色は山行記録の写真（写真は使わない。看板の字の形・紋は写さない）から。
// 推定：軒と棟の高さ、窓の数と割り付け、駅の塔の高さ、神社の寸法、テラスの机の数、山荘の窓と戸の割り付け・入口の向き、山頂の神社の向き
import type { FujiLook } from '../../src/sim/fujihuts.ts';
import type { Certain, KitHut } from '../../src/sim/kit/format.ts';

type Rgb = [number, number, number];
const OK: Certain = { shape: 'verified', place: 'verified' };
const SALMON: Rgb = [240, 188, 152], RED: Rgb = [158, 52, 40], SASH: Rgb = [92, 78, 70], GREY: Rgb = [136, 138, 140], OLDW: Rgb = [156, 132, 102], IVORY: Rgb = [224, 218, 196], BOARD: Rgb = [140, 48, 38];
/** 千畳敷の広場の高さ（1 m 標高） */
const SENJO_Y = 2644.5;
const hotel = (bend: 1 | -1, terrace: number): FujiLook => ({ form: 'senjo', m: 'plain', w: SALMON, r: RED, t: SASH, eave: 6.2, pitch: 0.42, bend, terrace, pass: terrace, raw: true, glass: true });

const huts: KitHut[] = [
  // 「く」の字に 40° 折れた 2 棟。折れ目は、北東の棟の右の端と、南西の棟の左の端（正面のテラスから見て）
  {
    id: 'hut.hotel', name: 'ホテル千畳敷', kind: 'hut', at: [35.77773952, 137.81383414], open: { on: [[[1, 1], [12, 31]]], sure: 'sure' },
    sure: OK, errM: 1.5, src: ['photo', 'dem1', 'yamap'],
    note: '折れ曲がった棟の位置・向き・大きさ（±1.5 m）は空中写真、床の標高（約 2,644 m）は 1 m 標高、サーモン色の壁・赤い屋根・ガラスの 1 階・板のテラスは記録の写真から。軒の高さ、窓の数、テラスの物の数は推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 24.7, W: 12.5, az: 65.4, front: 335, y: SENJO_Y, look: hotel(1, 5.5) },
      { part: 'wing', e: -15.5, s: 14.5, L: 21, W: 13.5, az: 25.5, front: 295, y: SENJO_Y, look: hotel(-1, 9.5) },
    ],
  },
  // 明るい空色の急な屋根に小窓が並ぶ。1 階はクリーム色の波板、2 階は灰色の板で、柱と窓枠は青緑。東の庭に入口。北東の角に灰色の低い棟
  {
    id: 'hut.hoken', name: '宝剣山荘', kind: 'hut', at: [35.78311041, 137.80894627], open: { on: [[[1, 1], [1, 3]], [[4, 5], [11, 5]], [[12, 28], [12, 31]]], sure: 'guess' },
    sure: OK, errM: 2, src: ['photo', 'dem1', 'yamap'],
    note: '棟の位置・向き・大きさは空中写真、床の標高（約 2,867 m）は 1 m 標高、明るい空色の急な屋根、灰色の板と青緑の枠の 2 階、クリーム色の 1 階、屋根の小窓は記録の写真から。窓の数、軒の高さ、前の机と石は推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 22.8, W: 13.2, az: 0, front: 90, y: 2867.4, look: { form: 'hoken', m: 'tin', w: IVORY, r: [112, 172, 210], t: [62, 122, 120], eave: 3.9, pitch: 0.66, raw: true } },
      { part: 'annex', e: 8.4, s: -14.7, L: 8.4, W: 5.4, az: 0, front: 90, y: 2866.6, look: { form: 'house', m: 'tin', w: [92, 96, 102], r: [118, 130, 138], t: [70, 72, 76], eave: 2.4, pitch: 0.12 } },
    ],
  },
  // えんじの急な屋根が西へ長く下り、東は窓の並ぶ高い壁。クリーム色の縦板。北に小さな別棟
  {
    id: 'hut.tengu', name: '天狗荘', kind: 'hut', at: [35.78380802, 137.80869380], open: { on: [[[7, 4], [10, 8]]], sure: 'guess' },
    sure: OK, errM: 2, src: ['photo', 'dem1', 'yamap'],
    note: '棟の位置・向き・大きさは空中写真、西へ長く下るえんじの屋根は空中写真と記録の写真、クリーム色の縦板の壁、斜めの支え、低い下屋は記録の写真から。棟の位置（東の高い壁から約 1.4 m）、下屋の奥行き、入口、窓の割り付け、軒の高さは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 21.6, W: 13.2, az: 156, front: 66, y: 2866.4, look: { form: 'tengu', m: 'plain', w: IVORY, r: [134, 48, 46], t: [226, 224, 216], eave: 3.6, pitch: 0.78, raw: true } },
      { part: 'annex', e: -5.6, s: -19.5, L: 8, W: 5, az: 156, front: 66, y: 2866.2, look: { form: 'house', m: 'plain', w: IVORY, r: [146, 60, 54], t: [226, 224, 216], eave: 2.3, pitch: 0.3 } },
    ],
  },
  // 明るい青の、段ちがいの屋根。南東のテント場の側に入口。東の角に白い屋根の別棟
  {
    id: 'hut.chojo', name: '駒ヶ岳頂上山荘', kind: 'hut', at: [35.78785309, 137.80656546], open: { on: [[[7, 4], [10, 8]]], sure: 'guess' },
    sure: OK, errM: 2, src: ['photo', 'dem1', 'yamap'],
    note: '段ちがいの青い屋根の棟と別棟の位置・大きさ、赤と青のタンクは空中写真、長い面の青みがかった灰色の波板とクリーム色の妻は記録の写真から。窓の割り付けと軒の高さは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 23, W: 8.6, az: 24.5, front: 114.5, y: 2866.9, look: { form: 'chojo', m: 'tin', w: IVORY, r: [44, 142, 190], t: [70, 98, 124], eave: 2.7, pitch: 0.3, raw: true } },
      { part: 'annex', e: 8.7, s: -5.7, L: 10.6, W: 4.6, az: 24.5, front: 114.5, y: 2866.6, look: { form: 'house', m: 'tin', w: [150, 154, 156], r: [206, 210, 214], t: [150, 156, 162], eave: 2.4, pitch: 0.24 } },
    ],
  },
  // 赤い屋根に、重しの石を並べた 2 棟。山頂の西の下の、斜面を切った所
  {
    id: 'hut.kiso', name: '頂上木曽小屋', kind: 'hut', at: [35.78964849, 137.80279823], open: { on: [[[7, 11], [10, 15]]], sure: 'guess' },
    sure: OK, errM: 2, src: ['photo', 'dem1', 'yamap'],
    note: '2 つの棟の位置・大きさと、石を並べた赤い屋根は空中写真と記録の写真から。壁の色、窓、入口の向きは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 13.4, W: 7.8, az: 128.7, front: 218.7, y: 2906.3, look: { form: 'kisogoya', m: 'board', w: [126, 104, 84], r: [176, 72, 66], t: [92, 72, 58], eave: 2.4, pitch: 0.36, raw: true } },
      { part: 'wing', e: 10.1, s: 11.2, L: 11, W: 8.6, az: 128.7, front: 218.7, y: 2906.3, look: { form: 'kisogoya', m: 'board', w: [126, 104, 84], r: [184, 82, 74], t: [92, 72, 58], eave: 2.4, pitch: 0.34, raw: true, door: null } },
    ],
  },
  // 千畳敷駅：灰色の屋根と、北西の端に高い四角い塔。南東の端がゴンドラの口で、壁は斜面の下まで届く
  {
    id: 'km:eki', name: '千畳敷駅', kind: 'bld', at: [35.77746823, 137.81356062], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '棟の位置と大きさは空中写真、灰色の屋根と、ゴンドラが入る東の大きな口は記録の写真から。階の高さと窓は推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 23.5, W: 12, az: 120, front: 300, y: SENJO_Y, look: { form: 'romen', m: 'plain', w: SALMON, r: GREY, t: SASH, eave: 7, pitch: 0.1, raw: true, thru: false } },
    ],
  },
  {
    id: 'km:akagoya', name: 'テラスの赤い板の小屋', kind: 'bld', at: [35.77771158, 137.81358941], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: 'テラスのわきに赤い板壁の小さな小屋があることは記録の写真、場所は空中写真から。大きさと高さは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 3.4, W: 2.8, az: 25.5, front: 295, y: SENJO_Y, look: { form: 'house', m: 'board', w: BOARD, r: RED, t: SASH, eave: 2.3, pitch: 0.3 } },
    ],
  },
  // 裏（南東）の庭の、赤い屋根の小さな別棟
  {
    id: 'km:hanare', name: 'ホテルの裏の別棟', kind: 'bld', at: [35.77760973, 137.81379538], open: 'none',
    sure: OK, errM: 2, src: ['photo'],
    note: '裏の庭の小さな別棟の場所と大きさは空中写真から。壁と窓、高さは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 3.8, W: 3.8, az: 25.5, front: 115, look: { form: 'house', m: 'plain', w: SALMON, r: RED, t: SASH, eave: 2.6, pitch: 0.3 } },
    ],
  },
  // 乗越浄土から宝剣山荘へ向かう道の左の、赤い屋根の小さな小屋。壁は薄いクリーム色の波板
  {
    id: 'km:akayane', name: '赤い屋根の小さな小屋', kind: 'bld', at: [35.78308968, 137.80964391], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '乗越浄土と宝剣山荘のあいだにあり、位置と大きさは空中写真、壁と屋根の形は記録の写真から。使い道は確かめられていない',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 6, W: 4.8, az: 75, front: 345, y: 2863.6, look: { form: 'house', m: 'tin', w: [206, 198, 164], r: [170, 78, 72], t: [172, 52, 44], eave: 2.7, pitch: 0.2, shut: true } },
    ],
  },
  // 木曽駒ヶ岳の山頂の神社：花こう岩の石積みの段と玉垣、石段、奥に小さな社
  {
    id: 'km:okusha', name: '木曽駒ヶ岳の山頂の神社（石段と玉垣）', kind: 'bld', at: [35.78965300, 137.80439947], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '石の囲いの場所と大きさ（±2 m）は空中写真、丸太の鳥居、6 段の石段、地衣の付いた石の角柱の玉垣、大きさの違う切石の石垣、両わきの積み石の山、小さな木の社は記録の写真から。向き、石 1 つずつの大きさ、社の寸法は推定。神紋と、奉納した人の名前は写していない',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 9.4, W: 6.4, az: 62, front: 152, y: 2955.3, look: { form: 'okusha', m: 'vboard', w: OLDW, r: [168, 172, 170], t: [128, 108, 84], eave: 1.35, pitch: 0.62, raw: true } },
    ],
  },
  // もう 1 つの神社：人の背より高い石積みに囲まれた、こけら葺きの木の社。山頂の側があく
  {
    id: 'km:inasha', name: '木曽駒ヶ岳の山頂の神社（石積みの囲い）', kind: 'bld', at: [35.78949437, 137.80468295], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '丸い石積みの場所と大きさ（±2 m）は空中写真、人の背より高い自然石の石積みと、横長のこけら葺きの社は記録の写真から。向き、石積みの高さ（約 2.1 m）、社の寸法は推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 6.6, W: 6.2, az: 5, front: 275, y: 2954.6, look: { form: 'inasha', m: 'vboard', w: [146, 124, 98], r: [132, 124, 112], t: [108, 90, 72], eave: 1.12, pitch: 0.62, raw: true } },
    ],
  },
  // 信州駒ヶ岳神社：東を向いた白木の小さな社。灰色の金属の屋根、格子戸、斜めの支え棒
  {
    id: 'km:yashiro', name: '信州駒ヶ岳神社', kind: 'bld', at: [35.77762776, 137.81312765], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '社の場所（±2 m）は空中写真、灰色の金属の屋根、格子戸、斜めの支え棒、丸太の鳥居、石畳、白木の標柱は記録の写真から。寸法は推定。神紋は描いていない',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 3, W: 2.7, az: 0, front: 90, look: { form: 'yashiro', m: 'vboard', w: [178, 170, 156], r: [98, 102, 106], t: [150, 140, 124], eave: 1.55, pitch: 0.62, raw: true } },
    ],
  },
];
export default huts;
