/**
 * 頂上に何が立っているか。
 *
 * 前はどの山にも同じ木の柱・小石・三角点を置いていた。実物は山ごとに違うので、写真で確かめた山はその形にし、
 * 三角点の石は、国土地理院の地図に三角点の記号がある山だけ、その記号の場所に置く（2026 年 12 月に地理院のベクトルタイルで全部の山を確かめた）
 */
import { trailDistAt, type Place, type Terrain } from './terrain.ts';

type LL = [lat: number, lon: number];

/** 三角点のある山と、その場所（国土地理院の地図の記号）。標高点しかない山（槍ヶ岳・奥穂高岳・常念岳など）には石を置かない */
export const SANKAKUTEN: Record<string, Record<string, LL>> = {
  alps: {
    三俣蓮華岳: [36.389989, 137.587734], 双六岳: [36.371858, 137.587133], 抜戸岳: [36.327666, 137.575134], 中崎山: [36.298277, 137.587685],
    焼岳: [36.226864, 137.587067], 鷲羽岳: [36.402996, 137.605250], 弓折岳: [36.349398, 137.595001], 割谷山: [36.245841, 137.600721],
    奥丸山: [36.324111, 137.619306], 西穂高岳: [36.278994, 137.629061], 硫黄岳: [36.380615, 137.650609], 南岳: [36.319012, 137.650731],
    六百山: [36.239524, 137.647598], 霞沢岳: [36.221206, 137.640600], 湯俣岳: [36.410498, 137.660908], 赤沢山: [36.329193, 137.679753],
    前穂高岳: [36.281980, 137.660573], 牛首山: [36.365531, 137.684796], 大天井岳: [36.364990, 137.701124], 赤岩岳: [36.343339, 137.684049],
    中山: [36.325283, 137.704623], 長塀山: [36.278979, 137.716116], 東餓鬼岳: [36.419449, 137.739942], 横通岳: [36.342610, 137.726983],
    前常念岳: [36.323034, 137.738101], 大滝山: [36.271977, 137.741124], 馬羅尾山: [36.415882, 137.770380], 有明山: [36.391088, 137.770678],
    鍋冠山: [36.277344, 137.783764], 黒沢山: [36.243125, 137.788074], 涸沢岳: [36.296579, 137.646703], 蝶槍: [36.298316, 137.721743],
    屏風ノ頭: [36.297672, 137.677718],
  },
  takao: {
    高尾山: [35.625167, 139.243611], 小仏城山: [35.629855, 139.221173], 景信山: [35.646001, 139.215881], 孫山: [35.626823, 139.187494],
    嵐山: [35.611554, 139.198707],
  },
  tanzawa: {
    丹沢山: [35.474294, 139.162680], 檜岳: [35.431380, 139.115960], シダンゴ山: [35.408395, 139.123499], 三ノ塔: [35.436519, 139.191568],
    大山: [35.440813, 139.231419], 鍋割山: [35.443785, 139.141409],
  },
  tanigawa: {
    一ノ倉岳: [36.847111, 138.924363], 川棚ノ頭: [36.816050, 138.903735], 小出俣山: [36.797355, 138.889384], 阿能川岳: [36.796951, 138.914003],
    朝日岳: [36.880662, 138.972624], 笠ヶ岳: [36.869776, 138.962975], 高倉山: [36.815674, 138.957129], 赤沢山: [36.832928, 138.985865],
  },
  // 一等三角点は、空中写真と 1 m 標高で山頂のいちばん高い所（指示書の表。±2 m）
  kisokoma: { 木曽駒ヶ岳: [35.789547, 137.804540] },
  fuji: {
    剣ヶ峰: [35.360628, 138.727365], 白山岳: [35.366672, 138.729563],
  },
};

/** 地図の注記の点が、本当の頂上から離れている山（51〜112 m）。三角点の場所を頂上にする */
export const PEAK_AT: Record<string, LL> = {
  三俣蓮華岳: [36.389989, 137.587734], 前常念岳: [36.323034, 137.738101], 有明山: [36.391088, 137.770678],
  // 5 m 間隔の標高でいちばん高い所（注記の点から 14〜18 m）。常念岳は、岩を積んだ狭い頂の上
  常念岳: [36.325564, 137.727493],
  蝶ヶ岳: [36.287460, 137.725960], 蝶槍: [36.300090, 137.721900],
  // 注記の点が 3〜30 m 横の肩にあったもの。横通岳と赤岩岳は三角点、西岳とワリモ岳は 1 m・5 m 標高でいちばん高い所。
  // 有明山は三角点（地形図の 2268.3 m）のまま：5 m 標高では北 72 m の峰が 0.5 m 高く出るが、公表の標高は三角点の物
  横通岳: [36.342610, 137.726983], 赤岩岳: [36.343339, 137.684049], 西岳: [36.337273, 137.679469], ワリモ岳: [36.408258, 137.603912],
};

/**
 * post 木の柱（写真で確かめていない山も、これ）　small 腰の高さの小さい木の標識　shrine 石の台の上の小さい木の祠と、丸い石の台の方位盤
 * tower 石を積んだ高い台の上の祠と、となりの方位盤　pillar 字を彫った石の柱
 */
export type SummitForm = /** 標識はない */ 'none' | /** 焦げ茶の低い箱。斜めの上の面に字と黄色い帯 */ 'box' | 'post' | 'small' | 'shrine' | 'tower' | 'pillar' | /** 太い木の角柱（高尾） */ 'square' | /** 赤茶の自然石の碑と、わきの丸い木の柱（陣馬山） */ 'rock' | /** 枯れた丸い柱に、濃い灰色の横板 1 枚（双六岳） */ 'board' | /** 灰色の丸太 2 本に厚い板。上に板屋根、うしろに支え（丹沢山） */ 'twin';
interface SummitDef { form: SummitForm; /** 山頂の点（道の上）からの東・南（m）。無ければ 1.4・0.9 */ at?: [number, number]; dial?: [number, number]; text?: string }
const D: Record<string, SummitDef> = {
  // 穂高の稜線：石を積んだ高い台の上に木の小さい祠。となりに方位盤（写真）。台は道の北の高い側に寄せる
  奥穂高岳: { form: 'tower', at: [4.6, -3.6], dial: [-1.2, -3.4] },
  // 灰色の木の小さい祠（高さ約 1 m）、金属の輪が 2 本かかる方位盤、黒い矢羽の道標（写真）
  常念岳: { form: 'shrine', at: [3.1, 0.6], dial: [5.9, -1.1] },
  // 西穂〜奥穂：間ノ岳と天狗ノ頭に標識はない（写真）。ジャンダルムは焦げ茶の箱形の標識、高さ約 0.6 m
  間ノ岳: { form: 'none' }, 天狗ノ頭: { form: 'none' }, ジャンダルム: { form: 'box', at: [-3.4, -9.4] },
  // 丹沢山は、灰色の丸太の柱 2 本に厚い板を渡し、細い板の屋根をのせた標識（写真。寸法は推定）
  丹沢山: { form: 'twin', at: [-3.4, -3.2] },
  // 双六岳は、枯れた丸い柱に濃い灰色の板 1 枚。となりに白っぽい木の道標（写真）
  双六岳: { form: 'board' },
  大喰岳: { form: 'small' }, 中岳: { form: 'small' }, 南岳: { form: 'small' }, 長塀山: { form: 'small' },
  // 蝶槍は低い柱に白い板、前常念岳は石室の前の灰色の板、大滝山は小さい板（写真）
  蝶槍: { form: 'small' }, 前常念岳: { form: 'small' }, 大滝山: { form: 'small' },
  // 中央アルプス：木曽駒ヶ岳の角柱と板、中岳・伊那前岳の焦げ茶の板は sim/kisoroad.ts で置く
  木曽駒ヶ岳: { form: 'none', /** 石を積んだ台の方位盤（写真）。場所は推定 */ dial: [-1.4, -4.8] }, '中岳（中央アルプス）': { form: 'none' }, 伊那前岳: { form: 'none' }, 宝剣岳: { form: 'none' }, 和合山: { form: 'small' },
  // 高尾・陣馬：太い角柱（高尾山は灰色に枯れた木に黒い金属の帽子と赤茶の板、城山と景信山は薄茶の木）、陣馬山は赤茶の自然石の碑（写真。寸法は推定）
  高尾山: { form: 'square', text: '高尾山頂|599.15m|#8a4632|2.7' }, 小仏城山: { form: 'square', text: '小仏城山|670.3m|#6b4a30|1.7' }, 景信山: { form: 'square', text: '景信山|727.1m|#e8e4d8|2.1' }, 陣馬山: { form: 'rock' },
  剣ヶ峰: { form: 'pillar', at: [-2.7, 1.2], text: '日本最高峰富士山剣ヶ峰' },
};

export interface SummitSpots { form: SummitForm; text?: string; x: number; z: number; /** 正面（道の側）の向き */ yaw: number; dial: { x: number; z: number } | null; stone: { x: number; z: number } | null }

/** 頂上標は山頂の点から 1.7 m。道の真ん中に立たない側へ */
function side(t: Terrain, top: { x: number; z: number }): [number, number] {
  const S: [number, number][] = [[1.4, 0.9], [1.4, -0.9], [-1.4, 0.9], [-1.4, -0.9]], d = S.map(([e, s]) => trailDistAt(t, top.x + e, top.z + s));
  return S[Math.max(0, d.findIndex((v) => v > 1.1 || v === Math.max(...d)))];
}

export function summitSpots(t: Terrain, pl: Place): SummitSpots {
  const top = pl.top ?? pl, d = D[pl.name] ?? { form: 'post' as const }, [e, s] = d.at ?? side(t, top);
  const go = (q?: [number, number]) => (q ? { x: top.x + q[0], z: top.z + q[1] } : null);
  const x = top.x + e, z = top.z + s;
  return { form: d.form, text: d.text, x, z, yaw: Math.atan2(top.x - x, top.z - z), dial: go(d.dial), stone: stoneSpot(t, pl) };
}

/** 三角点の石の場所。地図の記号の点が道の上に来る山では、道のわきへ寄せる */
export function stoneSpot(t: Terrain, pl: Place): { x: number; z: number } | null {
  const q = SANKAKUTEN[t.region.id]?.[pl.name];
  if (!q) return null;
  const x = (q[1] - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - q[0]) * t.meta.mLat;
  if (trailDistAt(t, x, z) > 0.9) return { x, z };
  for (const r of [0.8, 1.2, 1.6, 2, 2.6]) for (let k = 0; k < 12; k++) {
    const u = x + Math.sin((k * Math.PI) / 6) * r, v = z + Math.cos((k * Math.PI) / 6) * r;
    if (trailDistAt(t, u, v) > 0.9) return { x: u, z: v };
  }
  return { x, z };
}

/** 体が当たる物（祠の台・方位盤・石の柱）：中心と向きと半分の大きさ */
export function summitSolids(t: Terrain, pl: Place): { x: number; z: number; yaw: number; hw: number; hd: number }[] {
  const q = summitSpots(t, pl), out: { x: number; z: number; yaw: number; hw: number; hd: number }[] = [];
  if (q.form === 'tower') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 1.6, hd: 1.4 });
  if (q.form === 'shrine') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 0.6, hd: 0.5 });
  if (q.form === 'pillar') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 0.45, hd: 0.45 });
  if (q.form === 'square') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 0.24, hd: 0.24 });
  if (q.form === 'twin') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 0.85, hd: 0.2 });
  if (q.form === 'rock') out.push({ x: q.x, z: q.z, yaw: q.yaw, hw: 0.75, hd: 0.35 });
  if (q.dial) out.push({ ...q.dial, yaw: q.yaw, hw: 0.5, hd: 0.5 });
  return out;
}

const things = new WeakMap<object, { x: number; z: number; r: number }[]>();
/** 祠の台・方位盤・石の柱と、そのまわり（岩や草を重ねない所） */
export function onSummitThing(t: Terrain, x: number, z: number, m = 0): boolean {
  let q = things.get(t.graph);
  if (!q) things.set(t.graph, q = t.places.filter((p) => p.kind === 'peak').flatMap((p) => summitSolids(t, p)).map((s) => ({ x: s.x, z: s.z, r: Math.hypot(s.hw, s.hd) + 1.2 })));
  return q.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + m);
}
