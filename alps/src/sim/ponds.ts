// 山の池：岸の線・水面の高さ・深さ・水の色。水面は render/ponds.ts（lake.ts の水面をそのまま使う）、足もとの色は render/ground.ts が描く。
// 出典：岸の線は国土地理院の空中写真、水面の高さは国土地理院の標高タイル（鏡平・双六池・蝶ヶ池は DEM1A。鷲羽池と妖精ノ池は DEM10B しかないので、岸のいちばん低い所）。
// 推定：深さ、水の色、夏の後半に水が減る量。蝶ヶ池は空中写真に水が写っていないので、1 m 標高に出るくぼ地（山荘のすぐ南）の底にした
import { smoothstep } from './noise.ts';
import { shoreField, type ShoreField } from './sdf.ts';
import type { Shore } from './kappabashi.ts';

/** 底と深い所の色（0〜255）と、水の色（リニア。lake.ts の body） */
export interface PondTone { bed: [number, number, number]; deep: [number, number, number]; body: string }
interface Def {
  name: string;
  /** 岸の線（緯度・経度） */
  at: [number, number][];
  /** 水面の標高（m） */
  level: number;
  /** いちばん深い所（m） */
  depth: number;
  /** 岸から底までの長さ（m） */
  shelf: number;
  tone: keyof typeof TONES;
  /** まわりの地面を岸になじませる幅（m）。10 m 標高しかない所は広く */
  blend: number;
  /** 岸の泥と石の幅（m） */
  mud: number;
  /** 夏の後半に下がる水面（m） */
  dry?: number;
  /** 地図の名前 */
  place?: string;
  kana?: string;
}
export const TONES = {
  /** 黒に近い茶：鏡平 */
  dark: { bed: [92, 80, 56], deep: [30, 27, 20], body: '0.020, 0.019, 0.012' },
  /** 浅く、茶色の底が見える：双六池 */
  shallow: { bed: [138, 118, 84], deep: [96, 84, 58], body: '0.052, 0.050, 0.030' },
  /** 青：鷲羽池 */
  blue: { bed: [148, 146, 122], deep: [30, 74, 84], body: '0.014, 0.075, 0.092' },
  /** 暗い緑：妖精ノ池 */
  green: { bed: [104, 96, 66], deep: [38, 46, 30], body: '0.020, 0.032, 0.016' },
} satisfies Record<string, PondTone>;

const DEFS: Record<string, Def[]> = { alps: [
  { name: '鏡池', place: '鏡池', kana: 'かがみいけ', level: 2280.95, depth: 0.9, shelf: 6, tone: 'dark', blend: 5, mud: 1.4, at: [[36.34532, 137.60344], [36.34533, 137.60357], [36.34527, 137.60365], [36.34514, 137.60364], [36.34505, 137.60358], [36.34493, 137.60352], [36.34501, 137.60348], [36.34512, 137.60339], [36.34524, 137.60340]] },
  { name: '鏡池の南の小池', level: 2280.93, depth: 0.5, shelf: 3, tone: 'dark', blend: 4, mud: 1, at: [[36.34492, 137.60326], [36.34493, 137.60332], [36.34488, 137.60339], [36.34482, 137.60333], [36.34486, 137.60327]] },
  { name: 'ひょうたん池', level: 2276.7, depth: 0.8, shelf: 6, tone: 'dark', blend: 5, mud: 1.2, at: [[36.34626, 137.60364], [36.34627, 137.60376], [36.34631, 137.60392], [36.34629, 137.60405], [36.34613, 137.60403], [36.34607, 137.60395], [36.34608, 137.60383], [36.34615, 137.60377], [36.34610, 137.60368], [36.34619, 137.60363]] },
  { name: 'ひょうたん池の東の池', level: 2276.72, depth: 0.6, shelf: 4, tone: 'dark', blend: 5, mud: 1.2, at: [[36.34614, 137.60405], [36.34612, 137.60414], [36.34598, 137.60421], [36.34585, 137.60421], [36.34586, 137.60413], [36.34598, 137.60405]] },
  { name: '双六池', place: '双六池', level: 2533.2, depth: 0.55, shelf: 9, tone: 'shallow', blend: 5, mud: 1.8, at: [[36.36823, 137.60094], [36.36823, 137.60108], [36.36820, 137.60125], [36.36814, 137.60134], [36.36797, 137.60124], [36.36789, 137.60126], [36.36780, 137.60116], [36.36775, 137.60101], [36.36791, 137.60099], [36.36802, 137.60092], [36.36815, 137.60091]] },
  // 火口の丸い池：まわりは水の引いた跡の淡い砂
  { name: '鷲羽池', place: '鷲羽池', level: 2722.7, depth: 2.4, shelf: 13, tone: 'blue', blend: 11, mud: 7, at: [[36.399355, 137.607272], [36.399391, 137.607283], [36.399423, 137.607334], [36.399460, 137.607390], [36.399517, 137.607423], [36.399562, 137.607430], [36.399607, 137.607468], [36.399640, 137.607535], [36.399658, 137.607624], [36.399656, 137.607724], [36.399611, 137.607791], [36.399562, 137.607880], [36.399526, 137.607992], [36.399503, 137.608126], [36.399467, 137.608237], [36.399436, 137.608326], [36.399400, 137.608405], [36.399346, 137.608438], [36.399292, 137.608433], [36.399247, 137.608393], [36.399214, 137.608304], [36.399175, 137.608193], [36.399135, 137.608081], [36.399112, 137.607970], [36.399103, 137.607858], [36.399106, 137.607724], [36.399124, 137.607590], [36.399160, 137.607457], [36.399211, 137.607345], [36.399265, 137.607289], [36.399310, 137.607272]] },
  { name: '妖精ノ池', place: '妖精ノ池', level: 2607.7, depth: 0.6, shelf: 5, tone: 'green', blend: 7, mud: 1.6, dry: 0.3, at: [[36.28468, 137.72187], [36.28475, 137.72198], [36.28476, 137.72211], [36.28471, 137.72218], [36.28462, 137.72214], [36.28456, 137.72200], [36.28461, 137.72188]] },
  // 1 m 標高のくぼ地の底は 2,652.3 m。ゲームのこのあたりは 10 m 標高で約 0.8 m 低いので、水面もその分下げてある（山荘の別棟が岸に埋まらないように）
  { name: '蝶ヶ池', place: '蝶ヶ池', level: 2651.55, depth: 0.4, shelf: 2.5, tone: 'shallow', blend: 5, mud: 1.2, dry: 0.42, at: [[36.288736, 137.725195], [36.288750, 137.725240], [36.288732, 137.725279], [36.288696, 137.725290], [36.288664, 137.725285], [36.288651, 137.725251], [36.288673, 137.725218], [36.288705, 137.725190]] },
  // 大滝山荘のわきの細長い池と、南峰の手前の林の池。名前のない池で、あることと見た目は記録の写真（と写真の座標）、形と水面の高さは 1 m 標高の平らな底から。深さは推定
  { name: '大滝山荘のわきの池', level: 2603.55, depth: 0.7, shelf: 3, tone: 'dark', blend: 3.5, mud: 1, at: [[36.273520, 137.742523], [36.273484, 137.742557], [36.273430, 137.742512], [36.273376, 137.742490], [36.273313, 137.742434], [36.273249, 137.742390], [36.273240, 137.742356], [36.273285, 137.742356], [36.273340, 137.742390], [36.273394, 137.742412], [36.273439, 137.742445], [36.273493, 137.742479]] },
  { name: '大滝山の南峰の手前の池', level: 2599.95, depth: 0.8, shelf: 3.5, tone: 'dark', blend: 3.5, mud: 1, at: [[36.272649, 137.741945], [36.272604, 137.741956], [36.272550, 137.741900], [36.272496, 137.741844], [36.272460, 137.741789], [36.272460, 137.741744], [36.272487, 137.741733], [36.272532, 137.741789], [36.272568, 137.741833], [36.272613, 137.741867], [36.272649, 137.741911]] },
], kisokoma: [
  // 岸の線は空中写真（南西の草の島を囲む「C」の形）、水面は 1 m 標高の平らな底から。深さは推定
  { name: '剣ヶ池', level: 2607.72, depth: 0.4, shelf: 2.2, tone: 'shallow', blend: 3, mud: 0.7, dry: 0.12, at: [[35.778756, 137.815005], [35.77875, 137.815045], [35.778698, 137.815043], [35.778687, 137.814997], [35.778656, 137.814991], [35.778607, 137.814997], [35.778557, 137.81499], [35.778516, 137.814963], [35.778507, 137.814905], [35.778523, 137.814844], [35.778556, 137.814809], [35.778597, 137.814802], [35.778596, 137.81483], [35.778564, 137.814836], [35.778556, 137.814874], [35.77857, 137.814919], [35.778615, 137.814927], [35.778646, 137.814905], [35.778646, 137.814859], [35.77862, 137.814834], [35.778607, 137.81483], [35.778608, 137.814802], [35.778656, 137.814822], [35.778684, 137.814854], [35.778702, 137.814905], [35.778721, 137.814945], [35.778742, 137.814975]] },
] };

export interface Pond extends Def {
  /** 範囲（m）と真ん中 */
  x0: number; z0: number; x1: number; z1: number; x: number; z: number;
  field: ShoreField;
  /** いま下がっている水面（m） */
  drop: number;
  /** 雪と氷にうまっている */
  buried: boolean;
}
export interface PondSet { list: Pond[]; cells: Uint8Array; near: Pond[][]; nx: number; nz: number }
const CELL = 64, EDGE = 14, NONE: Pond[] = [];

export function makePonds(region: string, m: { latN: number; lonW: number; mLat: number; mLon: number; width: number; depth: number }): PondSet | null {
  if (!DEFS[region]) return null;
  const list = DEFS[region].map((d): Pond => {
    const ring = d.at.map(([la, lo]): [number, number] => [(lo - m.lonW) * m.mLon, (m.latN - la) * m.mLat]), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    const x0 = Math.floor(Math.min(...xs) - EDGE), z0 = Math.floor(Math.min(...zs) - EDGE), x1 = Math.ceil(Math.max(...xs) + EDGE), z1 = Math.ceil(Math.max(...zs) + EDGE);
    return { ...d, x0, z0, x1, z1, x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, field: shoreField([ring.flat()], x0, z0, x1, z1, 0.5, EDGE, false), drop: 0, buried: false };
  });
  // 何もない所をすばやく外すための、64 m の升
  const nx = Math.ceil(m.width / CELL), nz = Math.ceil(m.depth / CELL), cells = new Uint8Array(nx * nz), near: Pond[][] = [NONE], key = new Map<string, number>();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const on = list.filter((p) => p.x0 < (i + 1) * CELL && p.x1 > i * CELL && p.z0 < (j + 1) * CELL && p.z1 > j * CELL);
    if (!on.length) continue;
    const k = on.map((p) => p.name).join();
    if (!key.has(k)) { key.set(k, near.length); near.push(on); }
    cells[j * nx + i] = key.get(k)!;
  }
  return { list, cells, near, nx, nz };
}

/** この点のそばの池（たいていは空） */
export function pondsNear(S: PondSet | null, x: number, z: number): readonly Pond[] {
  if (!S || x < 0 || z < 0) return NONE;
  const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
  return i < S.nx && j < S.nz ? S.near[S.cells[j * S.nx + i]] : NONE;
}
/** 岸の線からの距離（m。水の中は負、14 m で頭打ち） */
export const pondDist = (p: Pond, x: number, z: number) => (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 ? p.field.at(x, z) : EDGE);
/** いちばん近い池と、岸からの距離 */
function nearest(S: PondSet | null, x: number, z: number): { p: Pond; d: number } | null {
  let b: Pond | null = null, d = EDGE;
  for (const p of pondsNear(S, x, z)) { const q = pondDist(p, x, z); if (q < d) { d = q; b = p; } }
  return b && { p: b, d };
}
/** いっぱいのときの深さ（d は岸からの距離。負の数） */
const depthAt = (p: Pond, d: number) => 0.06 + (p.depth - 0.06) * smoothstep(0, p.shelf, -d);

/** 池の底と岸の高さ（y はもとの高さ） */
export function pondHeight(S: PondSet | null, x: number, z: number, y: number): number {
  const near = pondsNear(S, x, z);
  if (!near.length) return y;
  for (const p of near) { const d = pondDist(p, x, z); if (d < 0) return p.buried ? p.level : p.level - depthAt(p, d) * smoothstep(0, 0.4, -d) - 0.03; }
  for (const p of near) {
    const d = pondDist(p, x, z);
    if (d >= p.blend) continue;
    // 岸は水面のすぐ上から始め、まわりの地面へなじませる
    const land = p.level - 0.03 + 0.16 * smoothstep(0, 1.2, d) + 0.05 * d;
    // 谷の側でも、岸のすぐ外は水面より下げない
    y = land + (y - land) * smoothstep(y < land ? 2 : 0, y < land ? p.blend + 2 : p.blend, d);
  }
  return y;
}

/** 岸の様子。池から離れた所は null */
export function pondShore(S: PondSet | null, x: number, z: number): (Shore & { bed: number; tone: PondTone }) | null {
  const n = nearest(S, x, z);
  if (!n || n.d >= 7 + n.p.mud) return null;
  const { p, d } = n, wob = 0.3 * Math.sin(x * 0.9 + z * 0.5) + 0.25 * Math.sin(z * 1.13 - x * 0.41), bed = d < 0 ? depthAt(p, d) : 0;
  // 水が減ると、岸から底の泥が出る
  const wet = bed - p.drop, water = p.buried ? 0 : p.drop > 0.01 ? smoothstep(-0.05, 0.06, wet) * (d < 0 ? 1 : 0) : 1 - smoothstep(-0.35, 0.35, d);
  const mud = p.buried ? 0 : d < 0 ? 1 - water : (1 - smoothstep(p.mud * 0.55, p.mud * 1.2, d + wob)) * (1 - water);
  return { k: 1 - smoothstep(p.mud + 3.5, p.mud + 7, d), water, bank: 0, gravel: mud, d, bed: Math.max(0, wet), lawn: 0.35, tone: TONES[p.tone] };
}

/** 草・木・岩・株を置かない所（m は岸からの余白） */
export const pondNoPlant = (S: PondSet | null, x: number, z: number, m = 0.4) => pondsNear(S, x, z).some((p) => pondDist(p, x, z) < m);

/** 水の中へは歩いて入れない（雪にうまった時期は渡れる） */
export function pondBlock(S: PondSet | null, x0: number, z0: number, x1: number, z1: number): { x: number; z: number; why?: string } | null {
  for (const p of pondsNear(S, x1, z1)) {
    if (p.buried) continue;
    const lim = p.drop > 0.01 ? -p.shelf * 0.5 : -0.3, D = (x: number, z: number) => pondDist(p, x, z), d1 = D(x1, z1);
    // すでに水の中なら、岸へ向かう動きは止めない
    if (d1 > lim || d1 > D(x0, z0)) continue;
    const gx = D(x1 + 0.6, z1) - D(x1 - 0.6, z1), gz = D(x1, z1 + 0.6) - D(x1, z1 - 0.6), l = Math.hypot(gx, gz), why = '池の中には入れない。岸に沿って歩こう';
    if (l < 0.2) return { x: x0, z: z0, why };
    const x = x1 + (gx / l) * (lim + 0.01 - d1), z = z1 + (gz / l) * (lim + 0.01 - d1);
    return Math.hypot(x - x0, z - z0) > 0.35 * Math.hypot(x1 - x0, z1 - z0) ? { x, z } : { x: x0, z: z0, why };
  }
  return null;
}

/** 季節で変わる分：雪にうまるか、夏の後半にどれだけ水が減るか（doy は 1 月 1 日が 1。snow はその場所の雪の深さ） */
export function pondSeason(S: PondSet | null, doy: number, winter: boolean, snow: (x: number, z: number) => number) {
  for (const p of S?.list ?? []) {
    p.buried = winter || snow(p.x, p.z) > 0.4;
    // 梅雨明けから減り、秋の長雨で少し戻る
    p.drop = p.dry && !p.buried ? p.dry * smoothstep(200, 245, doy) * (1 - 0.6 * smoothstep(262, 290, doy)) : 0;
  }
}
