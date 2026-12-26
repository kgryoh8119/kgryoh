// 丹沢山と、塔ノ岳から丹沢山への稜線（丹沢の山域のうち、この書式で書いた所）。範囲・ほかの山と小屋・コースは src/sim/regions.ts と practice.ts
import type { KitRegion } from '../../src/sim/kit/format.ts';

const region: KitRegion = {
  id: 'tanzawa', name: '丹沢山', scope: 'part', alpine: false, budgetMB: 0.3,
  official: [{ name: '丹沢山', alt: 1567, src: '国土地理院の地図（電子国土 Web）の山頂の標高' }],
  counts: { chain: 0, bridge: 0, way: 11, hut: 1, src: '小屋は国土地理院の地図、道の段と木道は山行記録の写真' },
  /** 塔ノ岳の北の下り口 → 丹沢山の頂上のすぐ手前 */
  lines: { ryosen: { via: [[35.4549, 139.16354], [35.474, 139.163]] } },
};
export default region;
