// 丹沢山と、塔ノ岳からの稜線の、道の段と道ばたの物。書式は src/sim/kit/format.ts。
// 道の設備の並ぶ順は山行記録の写真と、その撮影場所（±10〜20 m）から。写真は使わない
import type { Certain, Item, LL } from '../../src/sim/kit/format.ts';

const OK: Certain = { shape: 'verified', place: 'verified' }, EST: Certain = { shape: 'verified', place: 'estimated' }, NONE: Certain = { shape: 'estimated', place: 'estimated' };
/** 竜ヶ馬場の手前と、頂上の広場のまん中 */
const RYU: LL = [35.46752, 139.16521], TOP: LL = [35.47431, 139.16275];
const WAYNOTE = '階段と木道の形と、並ぶ順は記録の写真から。区間の端は、写真の撮影場所と道の勾配から（±20 m）。幅と段の高さは推定', GUESS = '勾配の急な所に、丸太の段を置いた。段があることも、場所も推定';

const items: Item[] = [
  // ---------------------------------------------------------------- 塔ノ岳から丹沢山への、段と木道（塔ノ岳の北の下りと、丹沢山の手前の段は推定）
  { id: 'way.1', kind: 'way', name: '塔ノ岳の北へ下る丸太の階段', place: { a: [35.454941, 139.163574], b: [35.455698, 139.164163] }, size: { L: 100, W: 1.2 }, season: 'all', sure: NONE, errM: 40, src: ['yamap', 'pics'], note: GUESS, part: { form: 'log' } },
  { id: 'way.2', kind: 'way', name: '日高の手前の手すりつきの木の階段', place: { a: [35.459689, 139.165102], b: [35.460096, 139.165142] }, size: { L: 45.6 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box', rail: true } },
  { id: 'way.3', kind: 'way', name: '日高の手前の木のデッキ', place: { a: [35.460096, 139.165142], b: [35.460186, 139.165150] }, size: { L: 10, W: 1.2 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'board' } },
  { id: 'way.4', kind: 'way', name: '日高の手前の手すりつきの木の階段', place: { a: [35.460186, 139.165150], b: [35.461216, 139.165212] }, size: { L: 114.5 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box', rail: true } },
  { id: 'way.5', kind: 'way', name: 'ササ原の角材の段', place: { a: [35.463382, 139.166055], b: [35.463781, 139.166093] }, size: { L: 44.4, W: 1.2 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box' } },
  { id: 'way.6', kind: 'way', name: 'ササ原の角材の段', place: { a: [35.464271, 139.166035], b: [35.464880, 139.165904] }, size: { L: 70.2, W: 1.2 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box' } },
  { id: 'way.7', kind: 'way', name: 'ササ原の角材の段', place: { a: [35.465650, 139.166060], b: [35.466187, 139.165858] }, size: { L: 61.7, W: 1.2 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box' } },
  { id: 'way.8', kind: 'way', name: 'ササ原の角材の段', place: { a: [35.466770, 139.165562], b: [35.467440, 139.165245] }, size: { L: 80.2, W: 1.2 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'box' } },
  { id: 'way.9', kind: 'way', name: '竜ヶ馬場の先の、二またの木道', place: { a: [35.469152, 139.164563], b: [35.469854, 139.163684] }, size: { L: 115.3 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'board', twin: true, rope: false } },
  { id: 'way.10', kind: 'way', name: '丹沢山の手前の丸太の段', place: { a: [35.472060, 139.163586], b: [35.472503, 139.163587] }, size: { L: 49.6, W: 1.2 }, season: 'all', sure: NONE, errM: 40, src: ['yamap', 'pics'], note: GUESS, part: { form: 'log' } },
  { id: 'way.11', kind: 'way', name: '丹沢山の頂上の手前の木道', place: { a: [35.473626, 139.163203], b: [35.474300, 139.162800] }, size: { L: 95.9, W: 0.84 }, season: 'all', sure: EST, errM: 20, src: ['yamap', 'pics'], note: WAYNOTE, part: { form: 'board' } },
  // ---------------------------------------------------------------- 日高から竜ヶ馬場
  { id: 'hidaka', kind: 'mark', place: { line: 'ryosen', s: { near: [35.4622, 139.16586] }, side: 1, o: 1.8 }, size: { L: 1 }, season: 'all', errM: 15, name: '日高の標柱', sure: EST, src: ['yamap'], note: '小さな頂に標柱が立つことは記録の写真から。位置（±15 m）と大きさ、字の並びは推定', part: { text: '日高\n1461m' } },
  { id: 'ryu.seat', kind: 'seat', place: { line: 'ryosen', s: { near: RYU }, side: 1, o: 2.3, spots: [[-32, 2.3], [6, 2.3], [48, 2.3]] }, size: { L: 1.8 }, season: 'all', errM: 20, name: '竜ヶ馬場の手前のベンチと、丹沢山の頂上の長いす', sure: EST, src: ['yamap'], note: 'ササ原にベンチが 3 台、頂上に低く長い机といすがあることは記録の写真から。細かい位置は推定' },
  { id: 'ryu.rope', kind: 'rope', place: { line: 'ryosen', runs: [[{ near: RYU, plus: -34 }, { near: RYU, plus: 200 }]], side: 'both', o: 1.15, gap: 0.7, bend: true }, size: { L: 5 }, season: 'all', errM: 20, name: '竜ヶ馬場と丹沢山の頂上の低い杭とロープ', sure: EST, src: ['yamap'], note: '道の両わきに低い木の杭と白っぽいロープが続くことは記録の写真から。始まりと終わり、杭の間（約 5 m）は推定', part: { look: 'wood' } },
  { id: 'ryu.fence', kind: 'kurosaku', place: { line: 'ryosen', runs: [[{ near: RYU, plus: 30 }, { near: RYU, plus: 170 }]], side: 1, o: 7.5, gap: 5, bend: true }, size: { L: 4, H: 1.7 }, season: 'all', errM: 20, name: '竜ヶ馬場の鹿柵', sure: EST, src: ['yamap'], note: '道の東のササ原に、黒い網の柵が見えることは記録の写真から。道からの離れ（7.5 m）と長さは推定', part: { look: 'net' } },
  { id: 'ryu.board', kind: 'board', place: { line: 'ryosen', s: { near: RYU, plus: 60 }, side: 1, o: 2.9 }, size: { L: 0.9, H: 0.6 }, season: 'all', errM: 20, name: '竜ヶ馬場の白い板と、丹沢山の案内板', sure: EST, src: ['yamap'], note: '白い案内の板と、頂上の案内板があることは記録の写真から。板の字、大きさ、細かい位置は推定', part: { text: '植生保護柵', look: 'white', up: 1.1 } },
  // ---------------------------------------------------------------- 頂上のまわり
  { id: 'top.sekihi', kind: 'sekihi', place: { at: TOP, az: 150, spots: [[-1.2, -6.8]] }, size: { L: 0.95, H: 1.05 }, season: 'all', errM: 3, name: '丹沢山の花びら形の石碑', sure: OK, src: ['yamap'], note: '頂上の標識の奥に、花びらのような形の高さ約 1 m の石碑があることは記録の写真から。位置（±3 m）は推定。碑の字は写していない', part: { look: 'flower' } },
  { id: 'top.jizo', kind: 'jizo', place: { at: TOP, az: 150, spots: [[-3.4, -9.6]] }, size: { L: 0.5, H: 0.5 }, season: 'all', errM: 3, name: '丹沢山の石仏', sure: OK, src: ['yamap'], note: '頂上の奥に小さな石仏があることは記録の写真から。位置（±3 m）は推定', part: { up: 1 } },
  { id: 'top.desk', kind: 'desk', place: { at: TOP, az: 138, spots: [[6.6, -3.6], [9.2, 1.4]] }, size: { L: 1.8 }, season: 'all', errM: 3, name: '丹沢山の頂上の机', sure: EST, src: ['yamap'], note: '低く長い木の机があることは記録の写真から。数と位置（±3 m）は推定' },
  { id: 'top.seat', kind: 'seat', place: { at: TOP, az: 138, spots: [[6.031, -4.232], [7.169, -2.968], [8.631, 0.768], [9.769, 2.032]] }, size: { L: 1.8 }, season: 'all', errM: 3, name: '丹沢山の頂上の長いす', sure: EST, src: ['yamap'], note: { with: 'ryu.seat' } },
  { id: 'top.board', kind: 'board', place: { at: TOP, az: 80, spots: [[-6.4, 1.6]] }, size: { L: 1.6, H: 0.9 }, season: 'all', errM: 3, name: '丹沢山の案内板', sure: EST, src: ['yamap'], note: { with: 'ryu.board' }, part: { text: '丹沢大山国定公園', look: 'wood', up: 1.35 } },
  // ササのふちの、低い杭と白いロープ
  { id: 'top.rope', kind: 'rope', place: { at: TOP, poly: [[-9, 5.5], [-9.6, 0.5], [-8.6, -4.4], [-6.4, -9], [-3, -12]] }, size: { L: 5 }, season: 'all', errM: 3, name: '丹沢山の頂上の低い杭とロープ', sure: EST, src: ['yamap'], note: { with: 'ryu.rope' }, part: { look: 'wood' } },
];
export default items;
