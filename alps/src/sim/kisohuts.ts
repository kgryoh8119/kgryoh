// 中央アルプスの建物：千畳敷のホテルと駅、テラスの赤い板小屋、信州駒ヶ岳神社。形の描き方は render/kisohuts.ts。
// 棟の位置・大きさ・向きは国土地理院の空中写真、床の高さは 1 m 標高、形と色は山行記録の写真（写真は使わない。看板の字の形・紋は写さない）から。
// 推定：軒と棟の高さ、窓の数と割り付け、駅の塔の高さ、神社の寸法、テラスの机の数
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
const SALMON: Rgb = [224, 190, 168], RED: Rgb = [158, 52, 40], SASH: Rgb = [92, 78, 70], GREY: Rgb = [136, 138, 140], OLDW: Rgb = [156, 132, 102], BOARD: Rgb = [140, 48, 38];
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
};
/** 泊まれない建物 */
export const KISO_BLDS: Record<string, HutSite> = {
  // 千畳敷駅：灰色の屋根と、北西の端に高い四角い塔。南東の端がゴンドラの口で、壁は斜面の下まで届く
  'km:eki': site([['main', 3030.7, 3831.3, 23.5, 12, 120, 300, { form: 'romen', m: 'plain', w: SALMON, r: GREY, t: SASH, eave: 7, pitch: 0.1, raw: true, thru: false }, { y: SENJO_Y }]]),
  'km:akagoya': site([['main', 3033.3, 3804.3, 3.4, 2.8, 25.5, 295, { form: 'house', m: 'board', w: BOARD, r: RED, t: SASH, eave: 2.3, pitch: 0.3 }, { y: SENJO_Y }]]),
  // 裏（南東）の庭の、赤い屋根の小さな別棟
  'km:hanare': site([['main', 3051.9, 3815.6, 3.8, 3.8, 25.5, 115, { form: 'house', m: 'plain', w: SALMON, r: RED, t: SASH, eave: 2.6, pitch: 0.3 }]]),
  // 信州駒ヶ岳神社：東を向いた白木の小さな社。灰色の金属の屋根、格子戸、斜めの支え棒
  'km:yashiro': site([['main', 2991.6, 3813.6, 3, 2.7, 0, 90, { form: 'yashiro', m: 'vboard', w: OLDW, r: [150, 154, 156], t: [116, 94, 70], eave: 2.1, pitch: 0.7, raw: true }]]),
};
