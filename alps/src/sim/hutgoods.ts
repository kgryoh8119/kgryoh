// 穂高の小屋の前庭に置く物：机、石で囲んだ丸い席、石積みの塀と風よけ、水場、貯水タンク、案内板、太陽光の板、東屋。
// 位置と数は空中写真（±1 m）と、山行記録の写真から。1 台ずつの細かな向きと、東屋・水場の寸法は推定。
// 描くのは render/hutgoods.ts、通れない所は landmarks.ts（どちらもこの表から）
import { heightAt, trailDistAt, type Terrain } from './terrain.ts';
import { azRot, siteDeckY } from './hutplace.ts';
import { outAt } from './hutopen.ts';

/**
 * table 長いす付きの机　ring 石の机を、丸太のいすと低い石の輪で囲んだ席　wall 石積み　tank 白い貯水タンク　board 案内板（絵は架空の色面）
 * solar 架台に載せた太陽光の板　tap 石の水場　roof 柱と赤い波板の屋根だけの東屋　panel 石垣の途中の白い壁
 */
export type GoodKind = 'table' | 'ring' | 'wall' | 'tank' | 'board' | 'solar' | 'tap' | 'roof' | 'panel';
/** e・s は小屋の基準点から東・南へ（m）、az は長い辺の方位。L 長さ・W 奥行き・h 高さ */
export interface HutGood { k: GoodKind; e: number; s: number; az: number; L: number; W: number; h: number; /** 机の色 */ col?: 'orange' | 'dark' | 'grey' | 'teal' }

const good = (k: GoodKind, e: number, s: number, az: number, L: number, W: number, h: number, col?: HutGood['col']): HutGood => ({ k, e, s, az, L, W, h, col });
/** 方位 az の向きを u、その右を v とした目盛りから、東・南へ */
const grid = (az: number) => { const a = (az * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a); return (u: number, v: number): [number, number] => [u * n + v * c, -u * c + v * n]; };
const rows = (f: (u: number, v: number) => [number, number], uv: readonly (readonly [number, number])[], az: number, L: number, col: HutGood['col']) => uv.map(([u, v]) => good('table', ...f(u, v), az, L, 1.5, 0.72, col));
const hyu = grid(55), koy = grid(50), min = grid(22);

export const HUT_GOODS: Record<string, HutGood[]> = {
  // 涸沢ヒュッテ：テラスの北西に明るい橙の机 12 台、まん中に暗い机、東の一段高い台に 1 列、売店の北の端に赤い波板の東屋、石段の左に石積みの塀
  涸沢ヒュッテ: [
    ...rows(hyu, [9.2, 11.8, 14.4, 17].flatMap((u) => [9.2, 12.4, 15.6].map((v) => [u, v] as const)), 145, 2, 'orange'),
    ...rows(hyu, [[19.2, 20.4], [19.2, 24], [19.2, 27.6]], 145, 1.9, 'dark'),
    ...rows(hyu, [9.6, 12.2, 14.8, 17.4, 20, 22.6, 25.2, 27.8].map((v) => [22.5, v] as const), 55, 1.6, 'orange'),
    good('wall', -4.1, -7.6, 149, 19, 0.7, 0.9),
    good('roof', 23.1, 6.6, 142, 4.6, 3, 2.5),
  ],
  // 涸沢小屋：谷側のふちに 1 列、東の広い所にもう 1 列
  涸沢小屋: [
    ...rows(koy, [-10.6, -7.9, -5.2, -2.5, 0.2, 2.9, 5.6, 8.3, 11, 13.7, 16.4, 19.1, 21.8].map((u) => [u, 12] as const), 140, 1.8, 'orange'),
    ...rows(koy, [12.4, 15.1, 17.8, 20.5].map((u) => [u, 9.2] as const), 140, 1.7, 'dark'),
    ...rows(koy, [[21.8, 6.2]], 140, 1.7, 'dark'),
    good('panel', ...koy(4.6, 13.42), 50, 8, 0.12, 2.1),
  ],
  // 穂高岳山荘：前庭の東のふちの石積み、丸い石の席、水場、西の壁ぎわと北西の太陽光の板、北のテント場の段の石積み
  穂高岳山荘: [
    good('wall', 16.1, -7.4, 176, 9.4, 0.8, 1.2), good('wall', 15.3, 1.2, 176, 8.4, 0.8, 1.35), good('wall', 14.9, 10, 180, 9.4, 0.8, 1.2),
    good('ring', 12.9, -2.6, 0, 2.5, 2.5, 0.62), good('ring', 12.5, 2.6, 40, 2.5, 2.5, 0.62), good('ring', 12.4, 7.8, 80, 2.5, 2.5, 0.62), good('ring', 12.5, 12.6, 10, 2.5, 2.5, 0.62),
    good('table', 4.6, -4.5, 0, 1.8, 1.5, 0.72, 'dark'), good('table', 4.6, 2.6, 0, 1.8, 1.5, 0.72, 'dark'),
    good('tap', 4.2, 11.6, 0, 1.5, 0.7, 0.8),
    good('solar', -9.5, 12, 0, 17.6, 1.7, 0.6), good('solar', -14.2, -27, 140, 11, 2.6, 0.6),
    ...[0, 1, 2, 3, 4, 5].map((i) => good('wall', -5 - 0.55 * i, -32.4 + 1.75 * i, 105, 8.6, 0.45, 0.55)),
  ],
  // 南岳小屋：玄関の前の、一段高い石敷きに机 3 台。道の両わきと小屋の裏に、人の背より高い石積みの風よけ
  南岳小屋: [
    ...[-3.2, 0, 3.2].map((u) => { const [e, s] = min(u, 0); return good('table', 8.6 + e, 11.5 + s, 22, 2, 1.5, 0.72, 'orange'); }),
    good('wall', 23.6, -3.6, 25, 16.5, 1, 1.9), good('wall', 3.3, -18.4, 28, 13, 1, 1.9), good('wall', -16.8, 3.7, 35, 21, 1, 1.9),
    good('tank', 11.6, 14.6, 22, 1.7, 1.7, 1.7), good('tank', 7.6, 20, 22, 1.7, 1.7, 1.7),
    good('board', 14.6, 6.6, 20, 1.6, 0.16, 1.9),
  ],
  // 蝶ヶ岳ヒュッテ：北の砂れきの広場に、枯れた色の机 3 台と赤茶の机 1 台。西の土手を押さえる石積み（数は写真、場所は推定）
  蝶ヶ岳ヒュッテ: [
    good('table', -23.5, -18.6, 60, 2.2, 1.5, 0.72, 'grey'), good('table', -28.4, -15.4, 64, 2.2, 1.5, 0.72, 'grey'), good('table', -30.6, -20, 58, 2.2, 1.5, 0.72, 'grey'), good('table', -26.2, -21.6, 66, 1.9, 1.5, 0.72, 'dark'),
    good('wall', -28.3, -4.6, 160, 12, 0.8, 1.7), good('tank', -12.2, -9.2, 66, 0.9, 0.9, 1.3),
  ],
  // 常念小屋：石畳の両わきの石垣、南の青緑の水タンク 2 つ、乗越の広場の机 3 台
  常念小屋: [
    good('wall', 0.8, 12.6, 27, 8, 0.8, 1.05), good('wall', 2.4, 0.4, 13, 5.6, 0.8, 0.85),
    good('tank', 2.2, 21.6, 0, 2.5, 2.5, 1.9, 'teal'), good('tank', 1.6, 24.8, 0, 2.5, 2.5, 1.9, 'teal'),
    good('table', 27.4, 5.2, 13, 1.9, 1.5, 0.72, 'grey'), good('table', 28.4, 8.6, 18, 1.9, 1.5, 0.72, 'grey'), good('table', 28.8, 12.2, 10, 1.9, 1.5, 0.72, 'grey'),
  ],
};

/** 描く・当たる 1 区切り。壁は約 1.2 m ごとに地面にそって段をつける */
export interface GoodPart { g: HutGood; x: number; z: number; /** 向き（長い辺が sin/cos） */ rot: number; hw: number; hd: number; y: number; i: number }
/** 登山道とのあいだに空ける幅（m） */
const GAP = { wall: 1.15, table: 1.6, ring: 1.6 } as const;
export function goodParts(t: Terrain, hut: string): GoodPart[] {
  const list = HUT_GOODS[hut], site = t.huts.find((h) => h.name === hut && h.block?.def.main)?.block?.site;
  if (!list || !site) return [];
  const X = (site.lon - t.meta.lonW) * t.meta.mLon, Z = (t.meta.latN - site.lat) * t.meta.mLat, out: GoodPart[] = [];
  for (const g of list) {
    const rot = azRot(g.az), dx = Math.sin(rot), dz = Math.cos(rot), n = g.k === 'wall' ? Math.max(1, Math.round(g.L / 1.2)) : 1, l = g.L / n;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) * l - g.L / 2, x = X + g.e + dx * a, z = Z + g.s + dz * a;
      const y = siteDeckY(t.sites, x, z) ?? heightAt(t, x, z);
      const near = GAP[g.k as keyof typeof GAP];
      if (near && trailDistAt(t, x, z) < near + (g.k === 'ring' ? 0.9 : 0)) continue;
      out.push({ g, x, z, rot, hw: g.W / 2, hd: l / 2, y, i });
    }
  }
  return out;
}
/** 外に出ているか：机と丸い石の席は、小屋が開いている日だけ */
export const goodShown = (t: Terrain, hut: string, g: HutGood) => (g.k !== 'table' && g.k !== 'ring') || outAt(t, hut);
