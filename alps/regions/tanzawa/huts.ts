// 丹沢山の頂上の建物。棟の位置・大きさ・向きは国土地理院の建物の外形と空中写真、形と色は山行記録の写真から（写真は使わない）。
// 推定：軒と棟の高さ、窓の数、水場とボンベの細かい位置
import type { Certain, KitHut } from '../../src/sim/kit/format.ts';

const OK: Certain = { shape: 'verified', place: 'verified' };

const huts: KitHut[] = [
  {
    id: 'hut.miyama', name: 'みやま山荘', kind: 'hut', at: [35.474499, 139.163106], open: 'year',
    sure: OK, errM: 1, src: ['vector', 'photo', 'yamap'],
    note: '位置・大きさ（13.8×7.7 m）・向きは国土地理院の建物の外形と空中写真、焦げ茶の横板・くすんだ緑の金属の屋根・2 階の大きな窓 4 つ・切妻の玄関・屋根つきの水場・板の通路は記録の写真から。軒と棟の高さ、わきと裏の窓、ボンベとドラム缶の数は推定',
    paint: { wall: [78, 56, 42], trim: [52, 40, 32], roof: [96, 122, 104] },
    blocks: [{ e: 0, s: 0, L: 13.8, W: 7.7, az: 48, front: 318, board: true, look: { form: 'miyama', m: 'board', w: [94, 68, 52], r: [96, 122, 104], t: [52, 40, 32], eave: 5, pitch: 0.42, two: true } }],
  },
  {
    id: 'tz:wc', name: '丹沢山のトイレ', kind: 'bld', at: [35.474394, 139.162981], open: 'none',
    sure: OK, errM: 2, src: ['photo', 'yamap'],
    note: '濃い緑の波板とかまぼこ形の屋根は記録の写真、位置と大きさ（約 7×3 m）は空中写真から。戸と窓の並び、高さは推定',
    blocks: [{ e: 0, s: 0, L: 7, W: 3, az: 48, front: 318, h: 2.6, look: { form: 'barrel', m: 'tin', w: [52, 78, 62], r: [46, 72, 58], t: [40, 56, 46], eave: 1.5, pitch: 0, wc: true } }],
  },
];
export default huts;
