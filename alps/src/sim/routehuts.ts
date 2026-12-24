// 大倉尾根の茶屋・小屋の敷地：前の広場とデッキを平らにする所と、床の高さ。形は render/routehuts.ts で描く。
// 建物の位置・大きさ・向きは地理院の外形（buildings.ts の realHut）。広場とデッキの位置は空中写真を見て決めた。床の高さと広さは推定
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
  見晴茶屋: { region: 'tanzawa', x: 4257.93, z: 8008.45, rot: 2.1991, hw: 3.75, hd: 6.5, floor: 613.9, fl: 2, front: [-1, 0], yards: [{ u: -4.05, v: -1.5, hw: 0.3, hd: 2.4, y: 613.75, kind: 'deck' }] },
  // 長い階段を登り切った所の、道の左。北（尾根の道の側）が正面。空中写真では木の陰で見えないので、位置は地図の外形だけから
  駒止茶屋: { region: 'tanzawa', x: 4569.1, z: 7040.8, rot: 1.5708, hw: 3.75, hd: 4.85, floor: 896.9, fl: 1, front: [1, 0], yards: [{ u: 5.8, v: 0, hw: 0.4, hd: 3.4, y: 896.72, kind: 'gravel' }] },
  // 北西（尾根の道の側）が正面。前に机とベンチを並べる広場
  堀山の家: { region: 'tanzawa', x: 4295.3, z: 6183.1, rot: 2.0944, hw: 2.85, hd: 7.3, floor: 956.5, fl: 2, front: [1, 0], yards: [{ u: 5.95, v: 0, hw: 2.9, hd: 6.9, y: 956.3, kind: 'gravel', c: [142, 122, 98] }] },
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

const BABA: LL = [36.3232, 137.67575], KANNON: LL = [35.413765, 139.162473], MYOJIN: LL = [36.25012, 137.66732];
/** 高さは推定。位置は、ババ平・明神館が空中写真、観音茶屋が空中写真の屋根と案内記事、丹沢ベースが道のりからの推定 */
export const ROUTE_BLDS: RouteBld[] = [
  // ババ平のテント場：丸石とモルタルの平屋と、赤い屋根のトイレ
  { own: 'babahut', region: 'alps', at: BABA, e: -9.8, n: 4.4, L: 8, W: 5, az: 143, h: 2.6, front: 53, floor: 1997.55 },
  { own: 'babawc', region: 'alps', at: BABA, e: 3.6, n: 11.2, L: 6, W: 3, az: 40, h: 2.4, front: 130, floor: 1998.9 },
  // 明神館：西（広場の側）の大きな棟と、東へのびる 2 棟
  { own: 'myojinkan', region: 'alps', at: MYOJIN, e: -4.9, n: -5.9, L: 28, W: 14, az: 164, h: 5.6, front: 254, from: [9400.4, 19236.8] },
  { own: 'myojinkan2', region: 'alps', at: MYOJIN, e: 10.4, n: 1.5, L: 17, W: 12.5, az: 75, h: 5.2, front: 345, from: [9397, 19249.3] },
  { own: 'myojinkan3', region: 'alps', at: MYOJIN, e: 19.8, n: -10.3, L: 26, W: 8, az: 70, h: 5.2, front: 160, from: [9422.5, 19247.1] },
  // 観音茶屋：道の左（山側）に小屋、右（谷側）に板のデッキとトイレ
  { own: 'kannon', region: 'tanzawa', at: KANNON, e: -5.4, n: 0.2, L: 6, W: 4, az: 0, h: 2.4, front: 90, floor: 471.8, from: [4293.2, 8690.1] },
  { own: 'kannonwc', region: 'tanzawa', at: KANNON, e: 5.6, n: -1.4, L: 5, W: 3, az: 0, h: 2.4, front: 270, floor: 471.3, pads: [{ u: 0.6, v: -2.2, hw: 0.4, hd: 3, y: 471.05, kind: 'deck' }] },
  // 丹沢ベースの小屋
  { own: 'tanbase', region: 'tanzawa', at: [35.411395, 139.161858], e: -4.6, n: -4.6, L: 6, W: 4, az: 135, h: 2.5, front: 45, floor: 435.1 },
];
/** 上の建物に含めた、地図の外形（まん中。山域の座標） */
export const ROUTE_DROP: { region: RegionId; x: number; z: number }[] = [
  { region: 'alps', x: 9411.5, z: 19251.2 }, { region: 'alps', x: 9418, z: 19253.1 },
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
