// 大倉尾根の茶屋・小屋と、谷川岳の小屋の敷地：前の広場とデッキを平らにする所と、床の高さ。形は render/routehuts.ts で描く。
// 建物の位置・大きさ・向きは地理院の外形（buildings.ts の realHut）。広場とデッキの位置は空中写真を見て決めた。床と広場の高さは 1 m 標高（花立山荘は 5 m 標高）で測った地面に合わせた。広さは推定
import type { RegionId } from './regions.ts';

/** 平らにする所。u・v は建物の座標（長い辺が v）、y は標高。ふちの外 2.4 m までは平らなまま（hutplace.ts）なので、デッキは内側に縮めた大きさで書く。c は土の色 */
export interface Terrace { u: number; v: number; hw: number; hd: number; y: number; kind: 'gravel' | 'deck'; c?: [number, number, number] }
export interface RouteHut {
  region: RegionId;
  /** 建物のまん中（山域の座標、m）と向き。realHut の結果と同じ（tests/routehuts.test.ts で確かめる） */
  x: number;
  z: number;
  rot: number;
  hw: number;
  hd: number;
  /** 床の標高（m） */
  floor: number;
  /** 階数 */
  fl: number;
  /** 正面の向き（建物の座標） */
  front: [number, number];
  yards: Terrace[];
}

export const ROUTE_HUTS: Record<string, RouteHut> = {
  // 南が正面。前は砂利の広場。東のわきを登山道が通る
  花立山荘: { region: 'tanzawa', x: 4305.9, z: 5138.4, rot: 0.2443, hw: 5.75, hd: 6.8, floor: 1302.9, fl: 2, front: [0, 1], yards: [{ u: -1, v: 11, hw: 4.9, hd: 3.9, y: 1302.45, kind: 'gravel' }] },
  // 南東に、石積みにのった木のデッキ
  見晴茶屋: { region: 'tanzawa', x: 4260.7, z: 8009.6, rot: 2.1991, hw: 3.75, hd: 6.5, floor: 613.9, fl: 2, front: [-1, 0], yards: [{ u: -4.05, v: -1.5, hw: 0.3, hd: 2.4, y: 613.75, kind: 'deck' }] },
  // 長い階段を登り切った所の、道の左。北（尾根の道の側）が正面。空中写真では木の陰で見えないので、位置は地図の外形だけから
  駒止茶屋: { region: 'tanzawa', x: 4569.1, z: 7040.8, rot: 1.5708, hw: 3.75, hd: 4.85, floor: 895.05, fl: 2, front: [1, 0], yards: [{ u: 5.8, v: 0, hw: 0.4, hd: 3.4, y: 894.9, kind: 'gravel' }] },
  // 尾根の道より 9 m 低い棚（1 m 標高で 946〜948 m）にある。南西の短い辺が正面で、前に机とベンチを並べる広場。登山道は谷側のわきから広場へ入る
  堀山の家: { region: 'tanzawa', x: 4295.3, z: 6183.1, rot: 2.0944, hw: 2.85, hd: 7.3, floor: 947.2, fl: 2, front: [0, -1], yards: [{ u: -0.6, v: -11.6, hw: 1.6, hd: 1.6, y: 947.05, kind: 'gravel', c: [142, 122, 98] }, { u: -4.75, v: 0.5, hw: 0.3, hd: 4.5, y: 946.3, kind: 'gravel', c: [142, 122, 98] }] },
  // 鍋割山荘：かぎの手の平屋。外形は地図どおりで、空中写真の赤い屋根（南東〜北西 約 13 m と、北東へ出た棟）と合う。登山道と広場のある南西が正面
  鍋割山荘: { region: 'tanzawa', x: 2416.3, z: 5334.4, rot: 0.8203, hw: 6.65, hd: 8.15, floor: 1272.9, fl: 1, front: [-1, 0], yards: [{ u: -8.9, v: 0.9, hw: 0.4, hd: 4.4, y: 1272.72, kind: 'gravel', c: [150, 132, 104] }] },
  // 尊仏山荘：位置と大きさは空中写真の屋根。広場のある南の妻が正面で、入口もここ（2023〜2026 年の記録の写真）
  尊仏山荘: { region: 'tanzawa', x: 4392.05, z: 4165.53, rot: 2.7925, hw: 4.25, hd: 7.3, floor: 1489.42, fl: 2, front: [0, -1], yards: [] },
  // 谷川岳の肩の小屋：2 棟のうち南東の 2 階建て（位置・大きさは空中写真の屋根 ±1.5 m、床は 1 m 標高から）。登山道の来る北東の妻が入口で、前は砂利
  谷川岳肩ノ小屋: { region: 'tanigawa', x: 3988.3, z: 6101.7, rot: 2.1642, hw: 3.1, hd: 4.8, floor: 1916.6, fl: 2, front: [0, 1], yards: [{ u: 0.3, v: 6.5, hw: 2.4, hd: 0.5, y: 1916.45, kind: 'gravel', c: [168, 156, 138] }] },
  // 天神尾根の無人の避難小屋：茶色の石の土台に、赤い横板の壁と低い片流れの屋根。北西（登山道の側）が正面
  熊穴沢避難小屋: { region: 'tanigawa', x: 4550, z: 7187, rot: -0.7295, hw: 2.5, hd: 3.5, floor: 1473.3, fl: 1, front: [-1, 0], yards: [] },
};

/** 平らにした所の、床の高さ（デッキは板の上）。なければ null */
export const terracesOf = (region: string) => Object.values(ROUTE_HUTS).filter((h) => h.region === region);

// ---------------------------------------------------------------- 地図に外形のない建物・外形が粗い建物

type LL = [number, number];
/** 専用の形で描く建物。at（緯度・経度）から東へ e、北へ n（m）の所。L は長い辺で az がその方位、front は正面の方位（度）。floor がなければ地面に合わせる */
export interface RouteBld {
  own: string; region: RegionId; at: LL; e: number; n: number; L: number; W: number; az: number; h: number; front: number; floor?: number;
  /** 置きかえる地図の外形のまん中（山域の座標） */
  from?: [number, number];
  /** 前の平らな所（建物の座標。u は幅、v は長さの向き） */
  pads?: Terrace[];
}

const BABA: LL = [36.3232, 137.67575], TONO: LL = [35.45407, 139.163317], KANNON: LL = [35.413765, 139.162473], MYOJIN: LL = [36.25012, 137.66732];
/** 高さは推定。位置は、ババ平・明神館が空中写真、観音茶屋が空中写真の屋根と案内記事、丹沢ベースが道のりからの推定 */
export const ROUTE_BLDS: RouteBld[] = [
  // ババ平のテント場：丸石とモルタルの平屋と、赤い屋根のトイレ
  { own: 'babahut', region: 'alps', at: BABA, e: -9.8, n: 4.4, L: 8, W: 5, az: 143, h: 2.6, front: 53, floor: 1996.7 },
  { own: 'babawc', region: 'alps', at: BABA, e: 3.6, n: 11.2, L: 6, W: 3, az: 40, h: 2.4, front: 130, floor: 1997.8 },
  // 明神館：西（広場の側）の大きな棟と、東へのびる 2 棟
  { own: 'myojinkan', region: 'alps', at: MYOJIN, e: -4.9, n: -5.9, L: 28, W: 14, az: 164, h: 5.6, front: 254, from: [9400.4, 19236.8] },
  { own: 'myojinkan2', region: 'alps', at: MYOJIN, e: 10.4, n: 1.5, L: 17, W: 12.5, az: 75, h: 5.2, front: 345, from: [9397, 19249.3] },
  { own: 'myojinkan3', region: 'alps', at: MYOJIN, e: 19.8, n: -10.3, L: 26, W: 8, az: 70, h: 5.2, front: 160, from: [9422.5, 19247.1] },
  // 燕山荘のテント場のトイレ（2023 年に建て替わった）：位置と向きは空中写真の屋根、形は 2023 年 7 月の記録の写真から。寸法は推定
  { own: 'tsubawc', region: 'alps', at: [36.40016, 137.71544], e: -8.7, n: 18.8, L: 6.2, W: 4.2, az: 141, h: 2.8, front: 141, floor: 2693 },
  // 中房温泉の登山口の日帰り湯：橙がかった茶の板壁に暗い屋根、丸い大石の石垣（地図の外形のうち、道の北の大きいほう）
  { own: 'nakabusa', region: 'alps', at: [36.392869, 137.746947], e: 0, n: 2, L: 12, W: 10, az: 168, h: 3.4, front: 180, from: [16541.1, 3398.5] },
  // 新穂高の登山センター：棟が南北の、大きな切妻。空中写真の屋根は東西 約 25 m・南北 約 15 m（地図の外形は、軒の庇の分だけずれている）
  { own: 'shinhotaka', region: 'alps', at: [36.28361, 137.57489], e: -6.4, n: -3.2, L: 14.4, W: 24.6, az: 0, h: 5.6, front: 180, floor: 1079.62, from: [1111.1, 15521.3] },
  // 観音茶屋：道の左（山側）に小屋、右（谷側）に板のデッキとトイレ
  { own: 'kannon', region: 'tanzawa', at: KANNON, e: -10.1, n: -7.8, L: 6, W: 4, az: 0, h: 2.4, front: 90, floor: 474, from: [4293.2, 8690.1] },
  { own: 'kannonwc', region: 'tanzawa', at: KANNON, e: 2.6, n: -8.8, L: 5, W: 3, az: 0, h: 2.4, front: 270, floor: 473.9, pads: [{ u: 0.6, v: -2.2, hw: 0.4, hd: 3, y: 473.65, kind: 'deck' }] },
  // 尊仏山荘の西の新しい別館（2026 年 12 月は建設中。春ごろ完成の見込み）：前の西の棟の所に、約 8×10 m の 2 階建て。大きさと位置は ±1.5 m の推定
  { own: 'sonannex', region: 'tanzawa', at: TONO, e: -4.3, n: 44.8, L: 9.8, W: 7.8, az: 20, h: 6.2, front: 200, floor: 1489.2, from: [4377.7, 4161] },
  // 山荘の西の壁につながる公衆トイレ：茶色の平屋。大きさは 2023 年と 2026 年の写真で山荘の妻の幅と比べた推定
  { own: 'sonwc', region: 'tanzawa', at: TONO, e: 2.85, n: 41.65, L: 5.6, W: 3.7, az: 20, h: 3, front: 200, floor: 1489.15 },
  // 丹沢ベースの小屋
  { own: 'tanbase', region: 'tanzawa', at: [35.411395, 139.161858], e: 31.4, n: -13.9, L: 6, W: 4, az: 135, h: 2.5, front: 225, floor: 420.3 },
  // 谷川岳の肩の小屋の北西の棟：黒い横板の平屋に、赤い四角すいの屋根（空中写真と記録の写真）
  { own: 'katahut2', region: 'tanigawa', at: [36.8331, 138.9303], e: -54.4, n: -4.6, L: 9, W: 8.6, az: 56, h: 3, front: 56, floor: 1916.6 },
  // 天神平駅：空中写真の屋根は L 字の 2 棟。南（登山道の側）が正面で、北は斜面に張り出す。色は 2025 年 10 月の記録から
  { own: 'tenjin', region: 'tanigawa', at: [36.81831, 138.95031], e: -0.2, n: 0, L: 44.2, W: 26.7, az: 90, h: 8.5, front: 180, floor: 1311.9 },
];
/** 上の建物に含めた、地図の外形（まん中。山域の座標） */
export const ROUTE_DROP: { region: RegionId; x: number; z: number }[] = [
  { region: 'alps', x: 1110.9, z: 15514.8 }, { region: 'alps', x: 9411.5, z: 19251.2 }, { region: 'alps', x: 9418, z: 19253.1 },
  // 熊穴沢の避難小屋の南の、18×10 m の外形：空中写真には建物がなく、低い木の茂みだけ
  { region: 'tanigawa', x: 4544.9, z: 7204.3 },
  // 土合口駅のまわりと一ノ倉沢出合の外形は、空中写真とずれて森の中にある。空中写真の位置へ作り直す（ichinokura.ts）
  { region: 'tanigawa', x: 6816, z: 5715 }, { region: 'tanigawa', x: 6774, z: 5750 }, { region: 'tanigawa', x: 6793, z: 5685 }, { region: 'tanigawa', x: 5154, z: 4557 },
];

type Meta = { lonW: number; latN: number; mLon: number; mLat: number };
export const bldXZ = (b: RouteBld, m: Meta) => ({ x: (b.at[1] - m.lonW) * m.mLon + b.e, z: (m.latN - b.at[0]) * m.mLat - b.n });
/** 正面の向き（建物の座標。±u か ±v） */
export function frontSide(rot: number, az: number): [number, number] {
  const a = (az * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a), cs = Math.cos(rot), sn = Math.sin(rot);
  const S: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]], dot = ([u, v]: [number, number]) => (u * cs + v * sn) * dx + (-u * sn + v * cs) * dz;
  return S.sort((p, q) => dot(q) - dot(p))[0];
}
export const routeBld = (own?: string) => ROUTE_BLDS.find((b) => b.own === own);

// ---------------------------------------------------------------- 小屋の前の机・ベンチ・手すり・祠（描くのも、通れない所もこの表から）

/** 建物の正面から見て右 u・手前 v（建物のまん中から、m）、向き a、長さ len。y は床からの高さ（なければ地面） */
export interface Seat { kind: 'table' | 'bench' | /** 電線の巻き枠の丸い机（len は直径） */ 'round'; u: number; v: number; a: number; len: number; y?: number }
const tables = (len: number, L: [number, number, number][], y?: number): Seat[] => L.map(([u, v, a]) => ({ kind: 'table', u, v, a, len, y }));
const benches = (len: number, L: [number, number, number][], y?: number): Seat[] => L.map(([u, v, a]) => ({ kind: 'bench', u, v, a, len, y }));
const rounds = (len: number, L: [number, number, number][], y?: number): Seat[] => L.map(([u, v, a]) => ({ kind: 'round', u, v, a, len, y }));
/** 小屋の名前（棟ごとは 名前:役）か own → 正面の幅の半分 hu と奥行きの半分 hv から */
export const SEATS: Record<string, (hu: number, hv: number) => Seat[]> = {
  花立山荘: () => benches(1.9, [[-4.6, 11.4, 0.1], [-2.2, 13.6, 0], [1.2, 13.4, 0], [2.8, 10.6, -0.12]]),
  // 正面の右の壁ぎわに長いす 2 台
  鍋割山荘: (_, hv) => benches(1.9, [[3.5, hv + 0.5, 0], [5.7, hv + 0.5, 0]]),
  見晴茶屋: (_, hv) => tables(1.6, [[-4.4, hv + 1.85, 0], [-2, hv + 1.85, 0]], -0.1),
  駒止茶屋: (_, hv) => [...benches(1.9, [[0.9, hv + 0.85, 0]]), ...tables(1.7, [[-2.9, hv + 3.3, 0.1]])],
  // 机つきのベンチ 6 組
  堀山の家: (_, hv) => [...benches(1.2, [[-0.05, hv + 0.42, 0]]), ...tables(1.8, [[-3.1, 10.3, 0.05], [-0.7, 9.8, -0.06], [3, 15, 0.6], [0.3, 16, 0.5], [1.4, 18.3, 0.45], [-1.7, 18.7, 0.55]])],
  '槍沢ロッヂ:main': (_, hv) => tables(1.8, ([[-3.6, 10], [-1.2, 10.3], [-3.5, 13.4], [-1, 13.6], [-2.4, 16.6]] as const).map(([u, v], i) => [u, hv + v, Math.PI / 2 + (i % 2 ? 0.04 : -0.03)])),
  '徳澤園:honkan': (_, hv) => tables(1.7, [[-4.8, hv + 3.2, 0], [4.2, hv + 2.7, 0]], -0.1),
  myojinkan: (_, hv) => tables(1.8, [[-7.4, hv + 2.9, 0.05], [-3.6, hv + 3.1, -0.04], [3.4, hv + 3, 0.05], [7.2, hv + 2.8, -0.03]]),
  // 合戦小屋：開いた所の中の机と、右の壁の前の低い長いす、前の広場の緑の机
  '合戦小屋:main': (_, hv) => [...benches(3.2, [[2.7, hv + 0.45, 0]]), ...tables(1.8, [[-3.6, hv + 1.9, 0.05], [-0.9, hv + 2.1, -0.04], [3.2, hv + 2.3, 0.06]])],
  // 表銀座の 5 軒（数と場所は写真と空中写真、細かな向きは推定）
  '殺生小屋:main': (_, hv) => tables(1.5, [[-8.4, hv + 1.15, 0], [-5.6, hv + 1.15, 0]]),
  'ヒュッテ大槍:west': (_, hv) => tables(1.7, [[-3.6, hv + 1.7, 0.05], [-1, hv + 1.8, -0.04]]),
  'ヒュッテ西岳:main': () => tables(1.8, [[7.6, -7.4, Math.PI / 2], [7.8, -10.4, Math.PI / 2 + 0.05]]),
  '大天荘:main': (_, hv) => [...benches(2, [[-4.1, hv + 0.42, 0]]), ...tables(1.8, [[7.2, 1.2, Math.PI / 2], [-8.6, hv + 9.4, 0.04], [-8.8, hv + 11.8, -0.03]])],
  '大天井ヒュッテ:front': (hu) => [...benches(1.5, [[hu - 1.15, 0.62, 0]], 0), ...tables(1.8, [[7.6, -1.7, 0], [7.5, 1.3, 0.04], [1.6, 5.4, -0.03], [-1.4, 5.5, 0.05]])],
  // 岳沢小屋：石畳に巻き枠の机 1 つ、谷側のデッキに丸い机 5 つと長いす（数と並びは写真から、細かな場所は推定）
  '岳沢小屋:main': () => [...rounds(1.25, [[1.2, 10.4, 0]], -0.18), ...rounds(1.1, [[-4.3, 4.4, 0.4], [-6.6, 6.4, 1.1], [-4.4, 8.3, 0.2], [-6.7, 10.2, 0.8], [-4.4, 11.8, 0.5]], 0.18), ...benches(1.8, [[-7.9, 3.2, 1.57], [-7.9, 8.4, 1.57]], 0.18)],
  // 大滝山荘：戸の左右の長いすと、左の空き地の机（写真）
  '大滝山荘:main': (_, hv) => [...benches(1.4, [[-3.5, hv + 0.8, 0], [-1.7, hv + 0.7, 0]]), ...tables(1.8, [[-6.6, hv + 1.8, 0.2]])],
  kannon: (_, hv) => benches(1.8, [[-1.3, hv + 1.1, 0]]),
  kannonwc: (hu) => [...benches(1.9, [[-hu - 3, -0.6, 0]], -0.1), ...benches(1.6, [[-hu - 4.8, 0.4, Math.PI / 2]], -0.1)],
  // 正面の前の、背のない太い木の長いす 4 台（空中写真の影と、記録の写真）
  shinhotaka: (_, hv) => benches(2.1, [[1.6, hv + 2.6, 0], [4.4, hv + 2.6, 0], [7.2, hv + 2.6, 0], [10, hv + 2.6, 0]]),
  nakabusa: (_, hv) => benches(1.8, [[-3.2, hv + 0.7, 0], [3.2, hv + 0.7, 0]], -0.06),
  tanbase: (hu, hv) => benches(1.9, [[-1.7, hv + 0.75, 0], [hu + 1.6, hv - 0.4, 0]]),
  // 富士山の小屋の前の長いすと机（写真と空中写真の並び。数は推定）
  '長田山荘:main': (_, hv) => [...benches(2.6, [[-5, hv + 3.2, 0], [-1.8, hv + 3.2, 0], [1.4, hv + 3.2, 0], [4.6, hv + 3.2, 0], [-5, hv + 4.9, 0], [-1.8, hv + 4.9, 0], [1.4, hv + 4.9, 0], [4.6, hv + 4.9, 0], [-5, hv + 6.6, 0], [-1.8, hv + 6.6, 0], [1.4, hv + 6.6, 0]])],
  '大石茶屋:main': (_, hv) => tables(2.2, [[-8.6, hv + 2, 0], [-5.4, hv + 2, 0], [5.4, hv + 2, 0], [8.6, hv + 2, 0], [-8.6, hv + 5.4, 0], [-5.4, hv + 5.4, 0], [-2, hv + 5.4, 0], [2, hv + 5.4, 0], [5.4, hv + 5.4, 0], [8.6, hv + 5.4, 0]]),
  '砂走館:main': (_, hv) => benches(3.4, [[-6, hv + 3.2, 0], [-1.8, hv + 3.2, 0], [2.4, hv + 3.2, 0], [6.4, hv + 3.2, 0], [-6, hv + 5.1, 0], [-1.8, hv + 5.1, 0], [2.4, hv + 5.1, 0], [6.4, hv + 5.1, 0], [-1.8, hv + 7, 0], [2.4, hv + 7, 0]]),
  '赤岩八合館:main': (_, hv) => benches(3.6, [[-8, hv + 3.6, 0], [-4, hv + 3.6, 0], [0, hv + 3.6, 0], [4, hv + 3.6, 0], [8, hv + 3.6, 0]]),
  '大陽館:main': (_, hv) => benches(2.4, [[-9, hv + 4.6, 0], [-5.6, hv + 4.6, 0], [2, hv + 4.6, 0], [5.4, hv + 4.6, 0]]),
  '頂上富士館:main': (_, hv) => benches(2.4, [[-7, hv + 3.4, 0], [-3.6, hv + 3.4, 0], [3.6, hv + 3.4, 0], [7, hv + 3.4, 0]]),
};
/** 登山道からこれより近い机は置かない（m） */
export const SEAT_GAP = 1.6;
/** 塀・柱・手すりは、これより近ければ通れない物にしない（m） */
export const SOLID_GAP = 1;
/** 尊仏山荘の別館のまわりの工事の足場。完成したら false にすれば、足場と通れない所がなくなる */
export const ANNEX_SCAFFOLD = true;
/** 足場の、壁からの離れ（m） */
export const SCAFFOLD_GAP = 0.75;
/** 堀山の家の、谷側の低い柵（登山道の外側） */
export const horiFence = (hu: number): [number, number, number, number] => [hu + 4, -5, hu + 4, 6.5];
/** 殺生小屋の、谷側の壁を支える丸太の並び（u）・玄関の張り出し 2 つ（u0, u1, 出）・庭のふちの石積みの塀（u0, u1, v） */
export const SESSHO = {
  props: [-17.6, -15.2, -12.8, -10.4, -7, -4.2, -2.2, 3.4, 5.6, 7.8, 10, 12, 16.4, 18.4],
  porch: [[-1.4, 2.6, 1.7], [12.5, 15.7, 1.4]] as [number, number, number][],
  wall: [[-3.4, 1, 6.1], [1, 5, 5.9], [5, 9, 5.6], [9, 13, 5.3]] as [number, number, number][],
};
/** 大天荘の本館の、入口の側の低い張り出し：幅と、奥行きの両端 */
export const DAITENSO_LEAN = { w: 2.6, v0: -3, v1: 5.2 };
/** 岳沢小屋の石畳の山側の石垣（u, v0, v1, 高さ）と、上の棟へ上がる木の階段（v, u0, u1, 上がる高さ） */
export const DAKESAWA = { wall: [4.2, 5.3, 12, 1.3], stair: [6.3, 4.7, 7, 2.4] } as const;
/** デッキの手すりと柵、観音茶屋の祠：[u0, v0, u1, v1] */
const RAILS: Record<string, (hu: number, hv: number) => [number, number, number, number][]> = {
  見晴茶屋: (_, hv) => { const q = ROUTE_HUTS['見晴茶屋'].yards[0], a = q.v - q.hd - 2.4, b = q.v + q.hd + 2.4; return [[a, hv + 3, b, hv + 3], [a, hv, a, hv + 3], [b, hv, b, hv + 1.6]]; },
  堀山の家: (hu) => [horiFence(hu)],
  '殺生小屋:main': (_, hv) => [
    ...SESSHO.props.map((u) => [u - 0.12, hv + 0.2, u + 0.12, hv + 1.2] as [number, number, number, number]),
    ...SESSHO.porch.map(([a, b, d]) => [a, hv, b, hv + d] as [number, number, number, number]),
    ...SESSHO.wall.map(([a, b, v]) => [a, hv + v - 0.35, b, hv + v + 0.35] as [number, number, number, number]),
  ],
  '大天荘:main': (hu, hv) => [[-hu - DAITENSO_LEAN.w, DAITENSO_LEAN.v0, -hu, DAITENSO_LEAN.v1], [-3.4, hv, -1.6, hv + 0.9]],
  'ヒュッテ西岳:main': () => [[7.4, -3.9, 9.2, 1.3], [-2.4, 12.2, 6.4, 13]],
  '岳沢小屋:main': (hu, hv) => { const [u, a, b] = DAKESAWA.wall, [v, c, d] = DAKESAWA.stair; return [[u - 0.7, a, u + 0.35, b], [c, v - 0.5, d, v + 0.5], ...[-hu + 0.15, -1.1, 1.75].map((q) => [q - 0.1, hv + 1.4, q + 0.1, hv + 1.6] as [number, number, number, number])]; },
  sonannex: (hu, hv) => { const u = hu + SCAFFOLD_GAP, v = hv + SCAFFOLD_GAP; return ANNEX_SCAFFOLD ? [[-u, v, u, v], [-u, -v, u, -v], [-u, -v, -u, v], [u, -v, u, v]] : []; },
  // 肩の小屋：2 棟のあいだをふさぐ波板と、黄色いタンク
  谷川岳肩ノ小屋: (hu) => [[hu, 2.2, hu + 1.6, 2.2], [hu + 0.35, 3.1, hu + 1.45, 3.1]],
  kannon: (hu, hv) => [[hu + 1.65, hv - 5.6, hu + 3.55, hv - 4]],
  kannonwc: (hu, hv) => [[-hu - 5.4, -hv + 0.2, -hu, -hv + 0.2], [-hu - 5.4, -hv + 0.2, -hu - 5.4, hv + 2.2], [hu + 0.6, hv, hu + 0.6, hv + 2.2]],
};
type Frame = { x: number; z: number; rot: number; hw: number; hd: number; name: string; own?: string; annex?: number; block?: { front: [number, number]; def: { part?: string } } };
export const seatKey = (hb: Pick<Frame, 'name' | 'own' | 'block'>) => hb.own ?? (hb.block?.def.part && SEATS[`${hb.name}:${hb.block.def.part}`] ? `${hb.name}:${hb.block.def.part}` : hb.name);
/** 人が通れない物：山域の座標の中心、向き、横と奥行きの半分 */
export function routeSolids(hb: Frame): { x: number; z: number; yaw: number; hw: number; hd: number; kind?: Seat['kind'] }[] {
  const k = seatKey(hb), own = routeBld(hb.own), f = own ? frontSide(hb.rot, own.front) : hb.block ? hb.block.front : ROUTE_HUTS[hb.name]?.front;
  if (!f || (!SEATS[k] && !RAILS[k])) return [];
  const hu = f[0] ? hb.hd : hb.hw, hv = f[0] ? hb.hw : hb.hd, th = Math.atan2(f[0], f[1]), cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const at = (u: number, v: number, a: number, hw: number, hd: number) => { const x = u * f[1] + v * f[0], z = -u * f[0] + v * f[1]; return { x: hb.x + x * cs + z * sn, z: hb.z - x * sn + z * cs, yaw: hb.rot + th + a, hw, hd }; };
  return [
    ...(SEATS[k]?.(hu, hv) ?? []).map((q) => ({ ...at(q.u, q.v, q.a, q.len / 2, q.kind === 'table' ? 0.78 : q.kind === 'round' ? q.len / 2 : 0.18), kind: q.kind })),
    ...(RAILS[k]?.(hu, hv) ?? []).map(([a, b, c, d]) => at((a + c) / 2, (b + d) / 2, 0, Math.max(0.05, Math.abs(c - a) / 2), Math.max(0.05, Math.abs(d - b) / 2))),
  ];
}
