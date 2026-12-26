// 中央アルプスの建物：千畳敷のホテルと駅、テラスの赤い板小屋、信州駒ヶ岳神社、稜線の山荘 4 軒、木曽駒ヶ岳の山頂の 2 つの神社。形の描き方は render/kisohuts.ts。
// 棟の位置・大きさ・向きは国土地理院の空中写真、床の高さは 1 m 標高、形と色は山行記録の写真（写真は使わない。看板の字の形・紋は写さない）から。
// 推定：軒と棟の高さ、窓の数と割り付け、駅の塔の高さ、神社の寸法、テラスの机の数、山荘の窓と戸の割り付け・入口の向き、山頂の神社の向き
import type { FujiLook } from './fujihuts.ts';
import type { HutSite, SiteBlock } from './hutsites.ts';

type Rgb = [number, number, number];
const M = { lon: 137.78, lat: 35.812, x: 90305.237, z: 110950 };
type Row = [part: string, x: number, z: number, L: number, W: number, az: number, front: number, look: FujiLook, o?: Partial<SiteBlock>];
function site(rows: Row[]): HutSite {
  const [, x0, z0] = rows[0], q = rows[0][7];
  return {
    lat: M.lat - z0 / M.z, lon: M.lon + x0 / M.x, kind: 'board', wall: q.w, trim: q.t, roof: q.r, style: 'takao',
    blocks: rows.map(([part, x, z, L, W, az, front, look, o], i) => ({ e: x - x0, s: z - z0, L, W, az, fl: 1, h: look.eave ?? 2.7, front, main: i === 0 || undefined, part, fj: look, ...o }) as SiteBlock),
  };
}
const SALMON: Rgb = [224, 190, 168], RED: Rgb = [158, 52, 40], SASH: Rgb = [92, 78, 70], GREY: Rgb = [136, 138, 140], OLDW: Rgb = [156, 132, 102], IVORY: Rgb = [224, 218, 196], BOARD: Rgb = [140, 48, 38];
/** 千畳敷の広場の高さ（1 m 標高） */
export const SENJO_Y = 2644.5;
const hotel = (bend: 1 | -1, terrace: number): FujiLook => ({ form: 'senjo', m: 'plain', w: SALMON, r: RED, t: SASH, eave: 6.2, pitch: 0.42, bend, terrace, pass: terrace, raw: true, glass: true });

/** 小屋の名前 → 棟 */
export const KISO_SITES: Record<string, HutSite> = {
  // 「く」の字に 40° 折れた 2 棟。折れ目は、北東の棟の右の端と、南西の棟の左の端（正面のテラスから見て）
  ホテル千畳敷: site([
    ['main', 3055.4, 3801.2, 24.7, 12.5, 65.4, 335, hotel(1, 5.5), { y: SENJO_Y }],
    ['wing', 3039.9, 3815.7, 21, 13.5, 25.5, 295, hotel(-1, 9.5), { y: SENJO_Y }],
  ]),
  // 青い急な屋根に小窓が並ぶ。1 階は白いクリーム色、2 階は茶色の板。東の庭に入口。北東の角に灰色の低い棟
  宝剣山荘: site([
    ['main', 2614, 3205.3, 22.8, 13.2, 0, 90, { form: 'hoken', m: 'tin', w: IVORY, r: [66, 122, 178], t: [112, 82, 66], eave: 3.9, pitch: 0.66, raw: true }, { y: 2867.4 }],
    ['annex', 2622.4, 3190.6, 8.4, 5.4, 0, 90, { form: 'house', m: 'tin', w: [92, 96, 102], r: [118, 130, 138], t: [70, 72, 76], eave: 2.4, pitch: 0.12 }, { y: 2866.6 }],
  ]),
  // えんじの急な屋根、クリーム色の壁。北に小さな別棟
  天狗荘: site([
    ['main', 2591.2, 3127.9, 21.6, 13.2, 156, 66, { form: 'tengu', m: 'plain', w: IVORY, r: [134, 48, 46], t: [226, 224, 216], eave: 3.6, pitch: 0.78, raw: true }, { y: 2866.4 }],
    ['annex', 2585.6, 3108.4, 8, 5, 156, 66, { form: 'house', m: 'plain', w: IVORY, r: [146, 60, 54], t: [226, 224, 216], eave: 2.3, pitch: 0.3 }, { y: 2866.2 }],
  ]),
  // 明るい青の、段ちがいの屋根。南東のテント場の側に入口。東の角に白い屋根の別棟
  駒ヶ岳頂上山荘: site([
    ['main', 2399, 2679.1, 23, 8.6, 24.5, 114.5, { form: 'chojo', m: 'tin', w: IVORY, r: [44, 142, 190], t: [70, 98, 124], eave: 2.7, pitch: 0.3, raw: true }, { y: 2866.9 }],
    ['annex', 2407.7, 2673.4, 10.6, 4.6, 24.5, 114.5, { form: 'house', m: 'tin', w: IVORY, r: [206, 210, 214], t: [150, 156, 162], eave: 2.4, pitch: 0.24 }, { y: 2866.6 }],
  ]),
  // 赤い屋根に、重しの石を並べた 2 棟。山頂の西の下の、斜面を切った所
  頂上木曽小屋: site([
    ['main', 2058.8, 2479.9, 13.4, 7.8, 128.7, 218.7, { form: 'kisogoya', m: 'board', w: [126, 104, 84], r: [176, 72, 66], t: [92, 72, 58], eave: 2.4, pitch: 0.36, raw: true }, { y: 2906.3 }],
    ['wing', 2068.9, 2491.1, 11, 8.6, 128.7, 218.7, { form: 'kisogoya', m: 'board', w: [126, 104, 84], r: [184, 82, 74], t: [92, 72, 58], eave: 2.4, pitch: 0.34, raw: true, door: null }, { y: 2906.3 }],
  ]),
};
/** 泊まれない建物 */
export const KISO_BLDS: Record<string, HutSite> = {
  // 千畳敷駅：灰色の屋根と、北西の端に高い四角い塔。南東の端がゴンドラの口で、壁は斜面の下まで届く
  'km:eki': site([['main', 3030.7, 3831.3, 23.5, 12, 120, 300, { form: 'romen', m: 'plain', w: SALMON, r: GREY, t: SASH, eave: 7, pitch: 0.1, raw: true, thru: false }, { y: SENJO_Y }]]),
  'km:akagoya': site([['main', 3033.3, 3804.3, 3.4, 2.8, 25.5, 295, { form: 'house', m: 'board', w: BOARD, r: RED, t: SASH, eave: 2.3, pitch: 0.3 }, { y: SENJO_Y }]]),
  // 裏（南東）の庭の、赤い屋根の小さな別棟
  'km:hanare': site([['main', 3051.9, 3815.6, 3.8, 3.8, 25.5, 115, { form: 'house', m: 'plain', w: SALMON, r: RED, t: SASH, eave: 2.6, pitch: 0.3 }]]),
  // 乗越浄土から宝剣山荘へ向かう道の左の、赤い屋根の小さな小屋。壁は薄いクリーム色の波板
  'km:akayane': site([['main', 2677, 3207.6, 6, 4.8, 75, 345, { form: 'house', m: 'tin', w: [206, 198, 164], r: [170, 78, 72], t: [120, 112, 96], eave: 2.7, pitch: 0.2, shut: true }, { y: 2863.6 }]]),
  // 木曽駒ヶ岳の山頂の神社：花こう岩の石積みの段と玉垣、石段、奥に小さな社
  'km:okusha': site([['main', 2203.4, 2479.4, 9.4, 6.4, 62, 152, { form: 'okusha', m: 'vboard', w: OLDW, r: [168, 172, 170], t: [128, 108, 84], eave: 1.35, pitch: 0.62, raw: true }, { y: 2955.3 }]]),
  // もう 1 つの神社：人の背より高い石積みに囲まれた、こけら葺きの木の社。山頂の側があく
  'km:inasha': site([['main', 2229, 2497, 6.6, 6.2, 5, 275, { form: 'inasha', m: 'vboard', w: [146, 124, 98], r: [132, 124, 112], t: [108, 90, 72], eave: 1.5, pitch: 0.66, raw: true }, { y: 2954.6 }]]),
  // 信州駒ヶ岳神社：東を向いた白木の小さな社。灰色の金属の屋根、格子戸、斜めの支え棒
  'km:yashiro': site([['main', 2991.6, 3813.6, 3, 2.7, 0, 90, { form: 'yashiro', m: 'vboard', w: OLDW, r: [150, 154, 156], t: [116, 94, 70], eave: 2.1, pitch: 0.7, raw: true }]]),
};
