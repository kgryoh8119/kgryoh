// 八ヶ岳の小屋：赤岳鉱泉と行者小屋、稜線の山荘 3 軒、美濃戸と美濃戸口の山荘。大きな形は src/render/akahuts.ts。
// 棟の位置・大きさ・向きは国土地理院の地図の外形と空中写真、色と屋根の形は写真つきの記録から（写真は使わない。看板の字の形は写さない）。
// 推定：軒と棟の高さ、窓と戸の割り付け、入口の向き、机の数。営業の期間は、公式と県の表（2026 年度）から
import type { FujiLook } from '../../src/sim/fujihuts.ts';
import type { Certain, KitHut } from '../../src/sim/kit/format.ts';

type Rgb = [number, number, number];
const OK: Certain = { shape: 'verified', place: 'verified' }, EST: Certain = { shape: 'estimated', place: 'verified' };
const OCHRE: Rgb = [184, 142, 84], SLATE: Rgb = [70, 72, 76], BLACKW: Rgb = [58, 50, 46], RED: Rgb = [160, 58, 46], DARKB: Rgb = [84, 62, 50], ENJI: Rgb = [126, 44, 42], REDR: Rgb = [172, 80, 58];
const SASH: Rgb = [206, 204, 196], BLUE: Rgb = [58, 104, 164], GREEN: Rgb = [112, 146, 128], CREAM: Rgb = [212, 200, 172], BROWN: Rgb = [126, 92, 62], GREY: Rgb = [128, 130, 134];
const kosen = (eave: number, pitch: number, terrace?: number): FujiLook => ({ form: 'kosen', m: 'vboard', w: OCHRE, r: SLATE, t: SASH, eave, pitch, terrace, pass: terrace });
const gyoja = (eave: number, porch = false): FujiLook => ({ form: 'gyoja', m: 'board', w: BLACKW, r: RED, t: SASH, eave, pitch: 0.55, porch });
const tenbo = (eave: number, porch = false): FujiLook => ({ form: 'tenbo', m: 'vboard', w: DARKB, r: [96, 92, 90], t: BLUE, eave, pitch: 0.26, porch });
const itadaki = (eave: number, porch = false): FujiLook => ({ form: 'itadaki', m: 'tin', w: ENJI, r: REDR, t: SASH, eave, pitch: 0.36, porch });
const house = (w: Rgb, r: Rgb, o: Partial<FujiLook> = {}): FujiLook => ({ form: 'house', m: 'board', w, r, t: SASH, eave: 5, pitch: 0.42, two: true, ...o });
const MUNE = '棟の位置・大きさ・向き（±2 m）は地図の外形と空中写真';

const huts: KitHut[] = [
  {
    id: 'hut.kosen', name: '赤岳鉱泉', kind: 'hut', at: [35.986652, 138.360213], open: { on: [[[1, 1], [12, 31]]], sure: 'sure' },
    sure: OK, errM: 2, src: ['vector', 'photo', 'yamap', 'hutinfo'],
    note: `${MUNE}、黄土色の板壁・黒っぽい三角屋根・出窓・前のテラスは記録の写真から。軒の高さ、窓の割り付け、机の数は推定`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 26, W: 8.6, az: 162, front: 252, look: kosen(5.1, 0.62, 4) },
      { part: 'wing', e: 1.4, s: -24.2, L: 25, W: 15, az: 72, front: 342, look: kosen(5.1, 0.5) },
      { part: 'annex', e: 15.4, s: -5.6, L: 21, W: 6.6, az: 162, front: 72, look: kosen(2.9, 0.42) },
      { part: 'wc', e: 23.8, s: 12.2, L: 8, W: 6.6, az: 72, front: 162, look: house(OCHRE, SLATE, { eave: 2.5, two: false, pitch: 0.4, wc: true }) },
    ],
  },
  {
    id: 'hut.gyoja', name: '行者小屋', kind: 'hut', at: [35.978858, 138.364508], open: { on: [[[1, 1], [1, 2]], [[5, 30], [10, 31]], [[12, 26], [12, 31]]], sure: 'sure' },
    sure: OK, errM: 2, src: ['vector', 'photo', 'yamap', 'hutinfo'],
    note: `${MUNE}、赤い金属の屋根・出窓・黒い板壁・前の石の庭・外のトイレは記録の写真から。軒の高さ、窓の割り付け、机と水場の位置は推定`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 18, W: 8.6, az: 97, front: 187, look: gyoja(4.9, true) },
      { part: 'wing', e: 8.6, s: -14.6, L: 18, W: 11, az: 12, front: 102, look: gyoja(4.9) },
      { part: 'annex', e: -5, s: -12.4, L: 11, W: 8, az: 12, front: 282, look: gyoja(2.8) },
      { part: 'wc', e: -5, s: -27.5, L: 5.4, W: 4.6, az: 12, front: 282, look: house(CREAM, GREY, { eave: 2.4, two: false, pitch: 0.3, wc: true }) },
    ],
  },
  {
    id: 'hut.tenbo', name: '赤岳天望荘', kind: 'hut', at: [35.975205, 138.371866], open: { on: [[[1, 1], [1, 11]], [[4, 24], [11, 3]], [[12, 24], [12, 31]]], sure: 'guess' },
    sure: OK, errM: 4, src: ['vector', 'photo', 'yamap', 'hutinfo'],
    note: '棟の大きさと向きは空中写真、位置（±4 m）は地図の外形と道の線に合わせた。黒茶の 2 階建てと青い窓は記録の写真から。軒の高さ、窓の割り付け、入口の向きは推定。冬の営業は 2026 年度、夏の日付は 2025 年の物',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 25, W: 8.4, az: 33, front: 123, look: tenbo(5.2, true) },
      { part: 'annex', e: 14, s: 9.4, L: 9, W: 6.6, az: 125, front: 35, look: tenbo(2.6) },
      { part: 'south', e: -23.9, s: 23.2, L: 20, W: 7.6, az: 10, front: 100, look: tenbo(2.9) },
    ],
  },
  {
    id: 'hut.itadaki', name: '赤岳頂上山荘', kind: 'hut', at: [35.971255, 138.370515], open: { on: [[[7, 4], [10, 25]]], sure: 'sure' },
    sure: OK, errM: 4, src: ['photo', 'dem1', 'yamap', 'hutinfo'],
    note: '棟の大きさと向きは空中写真、位置（±4 m）は 1 m 標高の平らな所と道の線に合わせた。えんじ色の壁・赤い屋根・石積みの土台は記録の写真から。軒の高さ、窓の割り付け、入口の向きは推定',
    blocks: [
      { part: 'main', e: 0, s: 0, L: 15, W: 9, az: 37, front: 307, look: itadaki(2.9, true) },
      { part: 'west', e: -8.8, s: 9, L: 14, W: 7, az: 30, front: 300, look: itadaki(2.7) },
    ],
  },
  {
    id: 'hut.iou', name: '硫黄岳山荘', kind: 'hut', at: [35.993956, 138.372346], open: { on: [[[4, 25], [11, 3]]], sure: 'guess' },
    sure: EST, errM: 3, src: ['photo', 'vector', 'hutinfo'],
    note: '棟の位置・大きさ・向き（±3 m）と灰色の屋根は空中写真から。壁の色、軒の高さ、窓、営業の日付（4 月下旬〜11 月上旬）は推定',
    blocks: [
      { part: 'main', e: 0, s: 8.6, L: 20, W: 14, az: 92, front: 182, look: house(BROWN, SLATE, { eave: 3, two: false, pitch: 0.3 }) },
      { part: 'north', e: 0, s: -6, L: 22, W: 10.4, az: 92, front: 2, look: house(BROWN, SLATE, { eave: 3, two: false, pitch: 0.3 }) },
    ],
  },
  {
    id: 'hut.minoto', name: '美濃戸山荘', kind: 'hut', at: [35.981301, 138.327841], open: { on: [[[4, 24], [10, 13]]], sure: 'guess' },
    sure: OK, errM: 2, src: ['photo', 'yamap', 'hutinfo'],
    note: `棟の位置・大きさ・向き（±2 m）と赤い屋根は空中写真から。壁の色、軒の高さ、窓、入口の向き、前の水場は推定。営業の日付は 2025 年の物`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 13, W: 10, az: 56, front: 146, look: house(BROWN, RED) },
      { part: 'wing', e: -8, s: -10.4, L: 17, W: 8.4, az: 141, front: 231, look: house(BROWN, RED) },
    ],
  },
  {
    id: 'hut.akadakesanso', name: '赤岳山荘', kind: 'hut', at: [35.982245, 138.325081], open: { on: [[[1, 1], [12, 31]]], sure: 'sure' },
    sure: OK, errM: 2, src: ['photo', 'hutinfo'],
    note: `棟の位置・大きさ・向き（±2 m）と赤い屋根は空中写真から。壁の色、軒の高さ、窓、入口の向きは推定`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 19, W: 12, az: 3, front: 273, look: house(CREAM, RED) },
      { part: 'annex', e: -11.6, s: -5.6, L: 8, W: 7, az: 93, front: 183, look: house(CREAM, RED, { eave: 2.7, two: false }) },
    ],
  },
  {
    id: 'hut.yatsu', name: '八ヶ岳山荘', kind: 'hut', at: [35.981848, 138.301376], open: { on: [[[1, 1], [12, 31]]], sure: 'sure' },
    sure: OK, errM: 2, src: ['photo', 'hutinfo'],
    note: `棟の位置・大きさ・向き（±2 m）と緑がかった屋根は空中写真から。壁の色、軒の高さ、窓、入口の向きは推定`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 27, W: 12.5, az: 10, front: 280, look: house(CREAM, GREEN) },
      { part: 'annex', e: -9.2, s: -6.6, L: 13, W: 4.6, az: 10, front: 280, look: house(CREAM, GREEN, { eave: 2.6, two: false, pitch: 0.2 }) },
    ],
  },
  {
    id: 'bld.yamanoko', name: 'やまのこ村', kind: 'bld', at: [35.982316, 138.324174], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'hutinfo'],
    note: `棟の位置・大きさ・向き（±2 m）と赤い屋根は空中写真から。壁の色、軒の高さ、窓、入口の向きは推定。2026 年は休み（県の表と食い違うので推定）`,
    blocks: [
      { part: 'main', e: 0, s: 0, L: 18, W: 12, az: 120, front: 210, look: house(BROWN, RED, { shut: true }) },
      { part: 'annex', e: 9.6, s: 7, L: 16, W: 6.6, az: 30, front: 120, look: house(BROWN, RED, { shut: true, eave: 2.8, two: false }) },
    ],
  },
];
export default huts;
