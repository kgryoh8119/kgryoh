// 高尾・陣馬の茶屋・お堂・駅などの棟と色。位置・大きさ・向きは国土地理院の建物の外形を空中写真に重ねて確かめた値（±1.5 m）。
// 色と形は 2019〜2026 年の山行記録の写真を見て決めた（写真は使わない。看板の字の形・紋・人の名前は写さない）。
// 推定：軒と棟の高さ、窓・戸・柱の数、正面の向きの一部、お堂の彫刻のかわりの色の帯、駅と大きな建物の中のつくり、清水茶屋がどちらの棟か、仏舎利塔の大きさ
import type { FujiLook } from './fujihuts.ts';
import type { HutSite, Rgb, SiteBlock } from './hutsites.ts';

const M = { lon: 139.148, lat: 35.676, x: 90467.982, z: 110950 };
/** x・z は山域の座標（東へ・南へ m）、az は長い辺の方位、front は正面の方位（度） */
type Row = [part: string, x: number, z: number, L: number, W: number, az: number, front: number, look: FujiLook, o?: Partial<SiteBlock>];
function site(rows: Row[]): HutSite {
  const [, x0, z0] = rows[0], q = rows[0][7];
  return {
    lat: M.lat - z0 / M.z, lon: M.lon + x0 / M.x, kind: 'board', wall: q.w, trim: q.t, roof: q.r, style: 'takao',
    blocks: rows.map(([part, x, z, L, W, az, front, look, o], i) => ({ e: x - x0, s: z - z0, L, W, az, fl: 1, h: look.eave ?? 2.7, front, main: i === 0 || undefined, board: i === 0 || undefined, small: undefined, part, fj: look, ...o }) as SiteBlock),
  };
}

const CREAM: Rgb = [214, 200, 168], WHITE: Rgb = [226, 224, 216], BR: Rgb = [92, 66, 48], DK: Rgb = [58, 46, 40], RED: Rgb = [168, 62, 42], COPPER: Rgb = [116, 160, 142], TILE: Rgb = [84, 88, 94], GREY: Rgb = [138, 142, 146], LGREY: Rgb = [176, 180, 182], RUST: Rgb = [132, 74, 56], PALE: Rgb = [178, 196, 206], GREEN: Rgb = [92, 124, 98], OLD: Rgb = [116, 104, 90];

/** 茶屋の名前 → 棟 */
export const TAKAO_SITES: Record<string, HutSite> = {
  やまびこ茶屋: site([['main', 8670.4, 5601.2, 21.9, 11.8, 100, 190, { form: 'chaya', m: 'board', w: BR, r: GREY, t: DK, eave: 2.9, pitch: 0.32, bay: 2.6, wood: true, nobori: 4 }]]),
  権現茶屋: site([['main', 9255.8, 5383.1, 13.3, 9.4, 59, 329, { form: 'chaya', m: 'vboard', w: DK, r: LGREY, t: CREAM, eave: 2.9, pitch: 0, bay: 1.6, nobori: 2 }]]),
  // 黒い丸太の柱と波板のひさしだけの、開け放しの店
  城山茶屋: site([['main', 6603.3, 5115.7, 12.5, 6.8, 137, 47, { form: 'chaya', m: 'tin', w: [122, 158, 152], r: GREY, t: DK, eave: 2.45, pitch: 0.2, bay: 2, log: true, nobori: 2 }]]),
  景信山の茶屋: site([['main', 6141.3, 3335.6, 10.4, 6.6, 59, 149, { form: 'chaya', m: 'tin', w: [92, 118, 142], r: RUST, t: DK, eave: 2.5, pitch: 0.3, bay: 2, log: true }]]),
  明王峠の茶屋: site([['main', 3275, 3444, 7.2, 3.2, 145, 55, { form: 'house', m: 'board', w: BR, r: RUST, t: DK, eave: 2.3, pitch: 0.34, shut: true, frame: 1.8 }]]),
  清水茶屋: site([['main', 1667.8, 2649.3, 10.8, 8, 147, 57, { form: 'chaya', m: 'plain', w: CREAM, r: GREY, t: BR, eave: 2.7, pitch: 0.36, bay: 2.2, big: true, nobori: 1 }]]),
};

const temple = (r: Rgb, w: Rgb, t: Rgb, eave: number, rise: number, o: Partial<FujiLook> = {}): FujiLook => ({ form: 'temple', m: 'board', w, r, t, eave, pitch: rise, ...o });
const open = (r: Rgb, t: Rgb, eave = 2.5, pitch = 0.3, o: Partial<FujiLook> = {}): FujiLook => ({ form: 'open', m: 'board', w: t, r, t, eave, pitch, ...o });
/** 金比羅台の広場のまん中（1 m 標高の平らな所。takaoroad.ts と hutplace.ts で使う） */
export const KINPIRA: readonly [number, number] = [35.635495, 139.261645];
/** 泊まれない建物 */
export const TAKAO_BLDS: Record<string, HutSite> = {
  // ---------------------------------------------------------------- 薬王院
  'tk:shiten': site([['main', 9304, 5547.8, 12.4, 7.6, 112, 22, { form: 'gate', m: 'board', w: [66, 50, 42], r: TILE, t: [54, 42, 36], eave: 6.4, pitch: 3.4, two: true, thru: true }]]),
  'tk:nio': site([['main', 9253.6, 5579.7, 9, 5.4, 81, 171, { form: 'gate', m: 'board', w: RED, r: COPPER, t: RED, eave: 4.4, pitch: 2.9, thru: true }]]),
  'tk:hondo': site([
    ['main', 9249.8, 5557.6, 15.6, 17, 81, 171, temple(COPPER, [72, 54, 44], [64, 48, 40], 5.4, 5.6, { porch: true })],
    ['east', 9261.6, 5556.6, 17.6, 8.6, 171, 171, { form: 'house', m: 'board', w: [84, 62, 50], r: [112, 98, 88], t: DK, eave: 3.8, pitch: 0.3 }],
    ['west', 9238, 5561, 14.4, 8, 171, 171, { form: 'house', m: 'board', w: [84, 62, 50], r: [98, 90, 88], t: DK, eave: 3.4, pitch: 0.3 }],
  ]),
  'tk:honsha': site([
    ['main', 9210.6, 5524.8, 13, 8.4, 70, 160, temple(COPPER, RED, [150, 54, 40], 4, 4, { porch: true, ornate: true })],
    ['rear', 9206.6, 5513.8, 12, 7.6, 160, 250, temple(COPPER, RED, [150, 54, 40], 4.4, 4.2, { ornate: true })],
  ]),
  'tk:daishi': site([['main', 9275.2, 5542, 13, 8.4, 87, 177, temple(COPPER, [104, 78, 58], [90, 66, 50], 3.6, 3.2)]]),
  'tk:hall2': site([['main', 9277.5, 5555.8, 7, 6, 83, 263, temple(TILE, [96, 72, 56], [84, 62, 48], 3.1, 2.6)]]),
  'tk:nofuda': site([['main', 9277.1, 5570.2, 8, 7, 175, 265, temple(TILE, [104, 82, 64], [84, 62, 48], 3, 2.6)]]),
  'tk:fudo': site([['main', 9164.3, 5512.9, 10.6, 9, 72, 162, temple(COPPER, [160, 60, 44], [150, 54, 40], 3.4, 3.4)]]),
  'tk:asama': site([['main', 9149, 5518, 3, 2.6, 78, 168, temple(COPPER, RED, [150, 54, 40], 2.1, 1.3)]]),
  // 白い壁に黒い木の、売店と客殿（鉄道の駅のように長い棟）
  'tk:shop': site([['main', 9278, 5601, 34, 11, 75, 345, { form: 'house', m: 'plain', w: WHITE, r: TILE, t: DK, eave: 5.6, pitch: 0.42, two: true, timber: true, shop: true }, { fl: 2 }]]),
  'tk:jimu': site([['main', 9239.5, 5583.4, 14, 6.6, 108, 18, { form: 'house', m: 'plain', w: WHITE, r: TILE, t: DK, eave: 3, pitch: 0.42, timber: true, shop: true }]]),
  'tk:stupa': site([['main', 9337.7, 5300.5, 7.6, 6.5, 102, 282, { form: 'stupa', raw: true, m: 'plain', w: WHITE, r: WHITE, t: WHITE, eave: 4 }]]),
  // ---------------------------------------------------------------- 駅と茶屋
  'tk:eki': site([['main', 9784.5, 4998, 41.5, 9.7, 90, 180, { form: 'house', m: 'plain', w: [206, 196, 176], r: [92, 84, 80], t: BR, eave: 4.2, pitch: 0.34, two: true, shop: true, timber: true }, { fl: 2 }]]),
  'tk:dome': site([['main', 9789, 5016.5, 18, 18, 90, 180, { form: 'dome', raw: true, m: 'plain', w: [222, 220, 212], r: WHITE, t: [96, 100, 104], eave: 4.6 }]]),
  'tk:juicho': site([['main', 9718.3, 5079.2, 21.6, 11.6, 65, 335, { form: 'chaya', m: 'plain', w: [196, 180, 150], r: LGREY, t: BR, eave: 3, pitch: 0, bay: 2.4 }]]),
  'tk:kiyotaki': site([['main', 10763.9, 4970.1, 23.7, 18.4, 0, 90, { form: 'agable', raw: true, m: 'plain', w: [198, 182, 154], r: [118, 88, 70], t: BR, eave: 3.6, pitch: 0.72 }]]),
  'tk:guchi': site([['main', 11045.2, 4831.4, 20, 13, 28, 118, { form: 'kuma', raw: true, m: 'board', w: [186, 148, 104], r: [92, 94, 98], t: [196, 156, 110], eave: 4.4, thru: true }]]),
  // ---------------------------------------------------------------- 高尾山の頂上
  'tk:vc': site([['main', 8613.6, 5656.7, 23.5, 15, 28, 118, { form: 'house', m: 'board', w: [150, 122, 92], r: GREY, t: [104, 86, 68], eave: 3.6, pitch: 0.5, hip: true, glass: true }]]),
  'tk:vcyard': site([['main', 8601, 5675.5, 12.6, 12.6, 28, 298, { form: 'pergola', raw: true, m: 'plain', w: WHITE, r: DK, t: WHITE, eave: 2.9, thru: true }]]),
  'tk:red': site([['main', 8617.5, 5674.3, 7.3, 6.9, 30, 120, { form: 'chaya', m: 'board', w: BR, r: [176, 62, 48], t: DK, eave: 2.6, pitch: 0.36, bay: 1.8, nobori: 1 }]]),
  'tk:redyard': site([['main', 8614, 5680.6, 7.1, 6.2, 122, 122, open([150, 154, 156], DK, 2.4, 0.12, { thru: true })]]),
  'tk:chaya3': site([['main', 8639.3, 5642.8, 11, 6.1, 16, 106, { form: 'chaya', m: 'board', w: BR, r: [120, 112, 104], t: DK, eave: 2.7, pitch: 0.34, bay: 2.2, nobori: 2 }]]),
  'tk:azuma': site([['main', 8660.8, 5621.8, 9.1, 7.7, 34, 124, open([140, 136, 126], BR, 2.6, 0.42, { hip: true, thru: true })]]),
  'tk:wc': site([['main', 8732.5, 5573.3, 19.6, 9.9, 65, 155, { form: 'house', m: 'plain', w: WHITE, r: GREY, t: DK, eave: 5.4, pitch: 0.4, two: true, timber: true, stair: true }, { fl: 2 }]]),
  // ---------------------------------------------------------------- 奥高尾
  'tk:momijiwc': site([['main', 8271.3, 5669, 6.8, 4.5, 67, 157, { form: 'house', m: 'board', w: BR, r: GREY, t: DK, eave: 2.6, pitch: 0.34, wc: true }]]),
  'tk:itchoazuma': site([['main', 7217.9, 5515.1, 12, 6.6, 108, 198, open(GREEN, BR, 2.6, 0.4, { hip: true, thru: true })]]),
  'tk:itchowc': site([['main', 7350.5, 5482.9, 6.9, 6.3, 102, 192, { form: 'house', m: 'board', w: [122, 88, 64], r: [128, 116, 104], t: BR, eave: 2.7, pitch: 0.34, wc: true }]]),
  'tk:itcho2': site([['main', 7383.4, 5494.1, 5.8, 5.3, 103, 193, open([120, 108, 96], BR, 2.5, 0.44, { hip: true, thru: true })]]),
  'tk:shiro2': site([['main', 6586.2, 5094.5, 15.5, 8.4, 68, 158, { form: 'chaya', m: 'tin', w: [150, 156, 154], r: [150, 154, 156], t: DK, eave: 2.6, pitch: 0.22, bay: 2.4, log: true }]]),
  'tk:shiro3': site([['main', 6628.2, 5091, 11.1, 6.6, 80, 170, { form: 'house', m: 'tin', w: [196, 198, 194], r: [172, 70, 56], t: GREY, eave: 2.7, pitch: 0.3 }]]),
  'tk:denpa1': site([['main', 6625.5, 5061.2, 14, 11, 87, 177, { form: 'box', m: 'plain', w: WHITE, r: LGREY, t: GREY, eave: 6.6, pitch: 0 }]]),
  'tk:denpa2': site([['main', 6626.2, 5074.6, 12.4, 10, 87, 177, { form: 'box', m: 'plain', w: WHITE, r: LGREY, t: GREY, eave: 4.6, pitch: 0 }]]),
  'tk:kobo1': site([['main', 6215.2, 4434.7, 9.3, 4.4, 174, 84, open([96, 104, 74], OLD, 2.3, 0.4, { thru: true })]]),
  'tk:kobo2': site([['main', 6221.5, 4468.6, 8.2, 4.4, 80, 350, open([100, 104, 80], OLD, 2.3, 0.4, { thru: true })]]),
  'tk:kobo3': site([['main', 6223.7, 4489.4, 8.4, 4.6, 85, 355, { form: 'house', m: 'board', w: OLD, r: [104, 98, 84], t: DK, eave: 2.3, pitch: 0.36, shut: true }]]),
  'tk:aoki': site([['main', 6157.5, 3364.1, 19.6, 7.1, 82, 172, { form: 'chaya', m: 'tin', w: [118, 128, 126], r: [138, 112, 98], t: DK, eave: 2.5, pitch: 0.24, bay: 2.4, log: true }]]),
  'tk:kage2': site([['main', 6136.2, 3327.6, 10, 5, 150, 60, open([150, 152, 150], DK, 2.3, 0.14, { log: true, thru: true })]]),
  'tk:kagewc': site([['main', 6215.3, 3369.4, 8.6, 4.5, 35, 305, { form: 'house', m: 'board', w: BR, r: GREY, t: DK, eave: 2.6, pitch: 0.34, wc: true }]]),
  // ---------------------------------------------------------------- 陣馬山と和田峠
  'tk:shingen': site([['main', 1679.5, 2596.8, 15.2, 10.4, 155, 65, { form: 'chaya', m: 'plain', w: CREAM, r: [146, 66, 52], t: [70, 104, 78], eave: 2.7, pitch: 0.34, bay: 2.4 }]]),
  'tk:shinyard': site([['main', 1670.6, 2605.1, 6.7, 6.3, 57, 147, open([110, 146, 112], DK, 2.4, 0.12, { thru: true })]]),
  'tk:fujimi': site([['main', 1631.4, 2643.8, 16.8, 9.4, 29, 299, { form: 'chaya', m: 'plain', w: CREAM, r: PALE, t: BR, eave: 2.8, pitch: 0.28, bay: 2.4, balcony: 3.2 }]]),
  'tk:nagaya': site([['main', 1660, 2660, 13, 4.6, 123, 33, { form: 'house', m: 'board', w: [150, 132, 106], r: GREY, t: BR, eave: 2.5, pitch: 0.3 }]]),
  'tk:jinwc': site([['main', 1699.5, 2614.8, 10.6, 6.7, 154, 64, { form: 'house', m: 'board', w: [140, 82, 60], r: [86, 128, 96], t: BR, eave: 2.8, pitch: 0.42, hip: true, wc: true, solar: true, fence: true }]]),
  'tk:jinpale': site([['main', 1707.3, 2585.9, 7.8, 6.9, 156, 66, open(PALE, BR, 2.5, 0.16, { thru: true })]]),
  'tk:wada': site([['main', 1857.6, 2049.6, 8, 4.6, 55, 325, { form: 'house', m: 'tin', w: [70, 112, 164], r: [128, 134, 138], t: GREY, eave: 2.6, pitch: 0.2, shutter: true }]]),
  'tk:wadaroof': site([['main', 1853.6, 2042.6, 8.4, 6.2, 55, 325, open([166, 172, 174], [40, 40, 42], 3, 0.1, { shed: 'F', steel: true, thru: true })]]),
  // ---------------------------------------------------------------- 琵琶滝・旭稲荷
  'tk:biwa': site([['main', 10053, 5222.5, 4.4, 4.4, 90, 90, { form: 'hogyo', raw: true, m: 'board', w: [96, 68, 50], r: [116, 84, 64], t: [84, 58, 44], eave: 2.9 }]]),
  // 金比羅台の奥の小さい社（あることは案内と記録から。大きさ・向き・細かい場所は推定）
  'tk:kinpira': site([['main', 10262, 4487, 3, 2.6, 0, 90, temple([104, 96, 88], [128, 100, 74], [112, 84, 62], 1.9, 1.1)]]),
  'tk:inari': site([['main', 10802, 5052, 3, 2.6, 90, 180, temple([108, 96, 86], [150, 120, 88], [136, 104, 76], 1.9, 1.1)]]),
};
/** 空中写真と記録で、いまは無いと分かった外形（もみじ台の茶屋は 2025 年に取り壊し）と、上の表で作り直した棟の外形 */
export const TAKAO_GONE: readonly (readonly [x: number, z: number])[] = [[8398.4, 5668.5], [9808.3, 4984.5], [10747.6, 4982.1], [11029.5, 4827.8], [9239.5, 5582.7], [9264.8, 5587.3], [9304, 5562.7]];
