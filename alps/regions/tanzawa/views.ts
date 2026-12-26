// 丹沢山の見る場所：確認モードの一覧と、見比べの画面（npx tsx scripts/kit/shots.mts tanzawa）
import type { View } from '../../src/sim/kit/format.ts';

const A = { group: '丹沢山：塔ノ岳からの稜線とみやま山荘', place: '丹沢山' };
const DAY: View['when'] = [{ season: 'summer', hour: 10 }];

const views: View[] = [
  { id: 'stairs', ...A, name: '日高の手前の手すりつきの木の階段', from: [35.46005, 139.16516, 2.1], to: [35.4605, 139.16518, 2], when: DAY, photo: 'yamap', look: ['手すりの高さと段'] },
  { id: 'hidaka', ...A, name: '日高の標柱', from: [35.46208, 139.16564, 1.7], to: [35.46225, 139.16589, 1.1], when: DAY, photo: 'yamap', look: ['柱の字と形'] },
  { id: 'ryu', ...A, name: '竜ヶ馬場の角材の段と白いロープ', from: [35.46755, 139.1652, 1.8], to: [35.4682, 139.16515, 0.5], when: DAY, photo: 'yamap', look: ['白いロープと角材'] },
  { id: 'twin', ...A, name: '竜ヶ馬場の先の二またの木道', from: [35.46935, 139.16422, 1.8], to: [35.4697, 139.1637, 0], when: DAY, photo: 'yamap', look: ['二またの分かれ方'] },
  { id: 'top', ...A, name: '丹沢山の頂上の標識', from: [35.47427, 139.16277, 1.6], to: [35.47435, 139.16268, 1.3], when: DAY, photo: 'yamap', look: ['丸太 2 本と板屋根'] },
  { id: 'sekihi', ...A, name: '丹沢山の石碑と石仏', from: [35.47434, 139.16275, 1.6], to: [35.47438, 139.16273, 0.6], when: DAY, photo: 'yamap', look: ['碑の形'] },
  { id: 'desk', ...A, name: '丹沢山の頂上の机とみやま山荘', from: [35.47425, 139.1627, 1.7], to: [35.47433, 139.16283, 0.5], when: DAY, photo: 'yamap', look: ['机の数と向き'] },
  { id: 'miyama', ...A, name: 'みやま山荘の正面', from: [35.47466, 139.16292, 1.8], to: [35.47452, 139.16309, 2], when: DAY, photo: 'yamap', look: ['2 階の窓 4 つと玄関'] },
  { id: 'wc', ...A, name: '丹沢山のトイレ', from: [35.4745, 139.16285, 1.7], to: [35.47439, 139.16298, 1], when: DAY, photo: 'yamap', look: ['かまぼこ形の屋根'] },
];
export default views;
