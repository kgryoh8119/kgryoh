// 調べたルート（横尾〜槍ヶ岳山荘、大倉バス停〜塔ノ岳、合戦尾根、小池新道など）の道ぞいの細かい地形を、国土地理院の DEM1A（航空レーザ測量・1 m 格子）から作る。
// DEM1A が欠ける点（大倉尾根の花立から上など）は DEM5A で補う。合戦尾根は DEM5A だけ（1 m 標高は公開されていない）。
//   npx tsx scripts/route-dem.mts [キャッシュの置き場所] [山域]
//   山域を書くと、その山域だけを作り直す（ほかの山域の行は、いまのファイルのまま写す）
// 出力：src/sim/routedem.ts
//   ・道の両側 40 m の標高（3 m 間隔。足もとの地面を描く網目と同じ点）
//   ・実物の道の段に乗せた線。地図の道の線は、1 m 標高に出る道の段（斜面を横切る細い平らな筋）から 1〜10 m 横にずれているので、±12 m の中でいちばん段に合う所へ寄せる
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'fflate';
import { PNG } from 'pngjs';
import { decodeCore } from '../src/sim/data.ts';

const ONLY = process.argv[3], CACHE = process.argv[2] ?? '.cache/gsi', STEP = 3, R = 40, DS = 4, MAX = 12;
mkdirSync(CACHE, { recursive: true });
/** 標高から読んで置きかえた沢の線の番号（赤岳だけ） */
const OWN_RIVER: Record<string, Set<number>> = { akadake: new Set(Object.keys(JSON.parse(readFileSync('data/sources/akadake-lines.json', 'utf8')).river).map(Number)) };
type P2 = [number, number];
type LL = [number, number];

// ---------------------------------------------------------------- 標高タイル
const tiles = new Map<string, Buffer | null>();
let fetched = 0;
async function tile(k: string, z: number, tx: number, ty: number) {
  const key = `${k}_${z}_${tx}_${ty}`, have = tiles.get(key);
  if (have !== undefined) return have;
  const f = `${CACHE}/${key}.png`;
  if (!existsSync(f)) {
    const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/${k}/${z}/${tx}/${ty}.png`);
    if (!r.ok && r.status !== 404) throw new Error(`${r.status} ${key}`);
    writeFileSync(f, r.ok ? Buffer.from(await r.arrayBuffer()) : '');
    fetched++;
  }
  const b = readFileSync(f), v = b.length ? PNG.sync.read(b).data : null;
  tiles.set(key, v);
  return v;
}
async function px(k: string, z: number, i: number, j: number) {
  const d = await tile(k, z, i >> 8, j >> 8);
  if (!d) return NaN;
  const o = ((j & 255) * 256 + (i & 255)) * 4, x = d[o] * 65536 + d[o + 1] * 256 + d[o + 2];
  return x === 8388608 ? NaN : (x < 8388608 ? x : x - 16777216) * 0.01;
}
async function at(k: string, z: number, lat: number, lon: number) {
  const N = 256 * 2 ** z, fx = ((lon + 180) / 360) * N - 0.5, fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N - 0.5;
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  return ((await px(k, z, i, j)) * (1 - u) + (await px(k, z, i + 1, j)) * u) * (1 - v) + ((await px(k, z, i, j + 1)) * (1 - u) + (await px(k, z, i + 1, j + 1)) * u) * v;
}

// ---------------------------------------------------------------- ルート
interface Def {
  /** 山域（同じ山域に何本あってもよい。先に書いた線の上に、あとの線を重ねる） */
  id: string;
  /** ルートの名前（記録用） */
  name: string;
  /** 線を寄せない。1 m 標高がなく、道の段が読めない所（地図の線は空中写真と合う） */
  still?: boolean;
  /** 通る点（緯度・経度）。地図の道の上で、いちばん近い点をつなぐ */
  via: LL[];
  /** 線を寄せない区間（道のり、m）：横尾の広場、山荘の敷地 */
  keep: [number, number][];
  /** ここから先は、±3 m の中だけで寄せる（つづら折り。となりの段と 10 m ほどしか離れていない） */
  tight?: number;
  /** 地図の線が実物と違う所を、先に直しておく。数字の組は、もとの線の点を残す範囲（始め〜終わりの前） */
  edit?: { line: number; kind?: 'path' | 'road'; pts: (LL | { keep: [number, number] })[] }[];
  /** 線を寄せない所（小屋のわきなど）。まん中と半径（m） */
  hold?: [LL, number][];
  /** 地面だけを 1 m 標高にする、道のほかの線（バス停の広場など） */
  also?: LL[][];
  /** 道に関係なく、この円の中だけを細かい標高にする（滝のまわり）。まん中と半径（m） */
  spot?: [LL, number];
}
const TONO: LL = [35.453785, 139.163309];
const HEAD_A: LL = [35.982134, 138.301314], SANSO_A: LL = [35.981247, 138.32764], GYOJA_A: LL = [35.978897, 138.364415], TOP_A: LL = [35.97083, 138.37005];
const DEFS: Def[] = [
  { id: 'alps', name: '横尾〜槍ヶ岳山荘', via: [[36.29693, 137.69922], [36.318267, 137.683625], [36.34115, 137.64595]], keep: [[0, 60], [-90, 0]], tight: 6900, hold: [[[36.316001, 137.695284], 26]], edit: [
    // 二ノ俣橋の手前：地図の線は沢のふち（1705 m）を通るが、橋の床は約 1708 m。道の段は、その山側の棚（1707〜1708.5 m）にある
    { line: 173, pts: [{ keep: [0, 133] }, [36.316053, 137.695031], [36.316081, 137.695087], [36.316116, 137.695145], [36.316118, 137.695183], [36.316040, 137.695374], [36.316006, 137.695393], [36.315965, 137.695402], [36.315929, 137.695405], [36.315884, 137.695411], [36.315830, 137.695409], { keep: [137, 255] }] },
  ] },
  // 山頂直下の階段：地図の線は東へ 10〜20 m ずれている。空中写真の線（±2 m）は 35.453486,139.163153 → 35.453674,139.163314（折れる）→ 35.453892,139.163304。
  // 東から来る表尾根の道は、折れた先で合わさる
  { id: 'tanzawa', name: '大倉バス停〜塔ノ岳', via: [[35.40553, 139.16816], [35.42854, 139.16538], [35.45440, 139.163197]], keep: [[0, 495]], hold: [[[35.436271, 139.162358], 17]], also: [[[35.40466, 139.16901], [35.40466, 139.16866], [35.40498, 139.16842], [35.40553, 139.16816]]], edit: [
    { line: 127, pts: [TONO, [35.453674, 139.163314], [35.453486, 139.163153], { keep: [2, 24] }] },
    { line: 126, pts: [TONO, [35.453892, 139.163304], { keep: [3, 5] }] },
    { line: 131, pts: [{ keep: [0, 13] }, TONO] },
    // 堀山の家：地図の線は斜面を横切るが、そこに道の段はない。段は小屋のある棚へ東から上がり、谷側のわきと前の広場（南西）を通って、小屋の裏の急な斜面にえぐれた筋を尾根へ登る（1 m 標高と、2019 年の記録の写真）
    { line: 134, pts: [{ keep: [0, 34] }, [35.436286, 139.162719], [35.436281, 139.162587], [35.436283, 139.162498], [35.436269, 139.162461], [35.436233, 139.162388], [35.436202, 139.162320], [35.436206, 139.162250], [35.436241, 139.162187], [35.436295, 139.162192], [35.436326, 139.162223], [35.436358, 139.162278], [35.436394, 139.162311], [35.436434, 139.162344], [35.436507, 139.162355], [35.436597, 139.162355], { keep: [38, 50] }] },
  ] },
  // 北穂高岳：横尾から本谷橋・涸沢・南稜を通って、山頂の下の分かれまで（その先の稜線には、岩稜の 1 m 標高がある。ridgedem.ts）。
  // 橋のまわり、テント場の両端は寄せない。南稜のつづら折りは細かく
  { id: 'alps', name: '横尾〜涸沢〜北穂高岳の分かれ', via: [[36.293315, 137.698871], [36.294846, 137.664297], [36.295577, 137.660741], [36.302230, 137.652206]], keep: [[0, 130], [-20, 0]], tight: 5600, hold: [[[36.307322, 137.677889], 26], [[36.294846, 137.664297], 24], [[36.295600, 137.660700], 30]], edit: [
    // 南峰と北峰の間のコル：分かれから岩壁の下を回って来る道（routeground.ts の EXTRA）のつなぎ目を足す
    { line: 153, pts: [{ keep: [0, 102] }, [36.303200, 137.652398], { keep: [102, 105] }] },
  ] },
  // 谷川岳：1 m 標高は熊穴沢のあたりだけ。ほかは 5 m 標高なので、線は動かさない。2 つの山頂は、標識の標高に合わせた形のまま（肩の広場まで）
  { id: 'tanigawa', name: '天神尾根（天神平駅〜肩の広場）', still: true, via: [[36.818286, 138.949142], [36.820339, 138.946780], [36.832779, 138.930197], [36.833375, 138.930448]], keep: [] },
  { id: 'tanigawa', name: '西黒尾根（登山口〜肩の広場）', still: true, via: [[36.836656, 138.960512], [36.832875, 138.931289]], keep: [] },
  // 鍋割山への道：二俣の沢の渡り（1 m 標高がある）と、本沢〜ミズヒ沢〜後沢乗越の杉の急登（5 m 標高。もとの 10 m 標高とは 13 m ちがう所がある）
  // 西山林道：地図の線は、実物の道の段から 10 m ほどずれる所がある（1 m 標高の段に寄せる）。勘七ノ沢の渡りのまわりと、1 m 標高のない本沢の手前は寄せない。
  // 二俣の約 600 m 手前では、地図の線が急な斜面を 25 m 登って上の林道へ出ていたが、1 m 標高では、下の林道の段がそのまま北へ続いて、約 130 m 先で上の道と合わさる
  { id: 'tanzawa', name: '西山林道（大倉〜本沢の手前）', via: [[35.404940, 139.160801], [35.4235, 139.158207], [35.424691, 139.157493], [35.426638, 139.155064], [35.431000, 139.151200]], keep: [[0, 60], [-30, 0]], hold: [[[35.427383, 139.155449], 30], [[35.426638, 139.155064], 10]], edit: [
    { kind: 'road', line: 158, pts: [[35.424586, 139.157780], [35.424530, 139.157849], [35.424428, 139.157931], [35.424327, 139.158006], [35.424225, 139.158061], [35.424124, 139.158110], [35.424000, 139.158154], [35.423865, 139.158187], [35.423730, 139.158209], [35.423606, 139.158212], [35.4235, 139.158207], { keep: [2, 173] }] },
    { kind: 'road', line: 207, pts: [{ keep: [0, 2] }, [35.424586, 139.157780], { keep: [2, 9] }] },
  ] },
  { id: 'tanzawa', name: '本沢〜後沢乗越', still: true, via: [[35.431000, 139.151200], [35.430848, 139.143680]], keep: [] },
  { id: 'tanzawa', name: '後沢乗越〜鍋割山〜金冷シ', still: true, via: [[35.430848, 139.143680], [35.437163, 139.141420], [35.444082, 139.141497], [35.444790, 139.150536], [35.449829, 139.160922]], keep: [] },
  // 小池新道：ワサビ平小屋から鏡平・弓折乗越を通って双六小屋まで（全部に 1 m 標高がある。10 m 標高は、鏡平と双六池のまわりで 4 m ほど高かった）。
  // 小屋の前、池のあいだの木の橋は寄せない。池（sim/ponds.ts）と双六のテント場は、道から 40 m より外の所も足す
  { id: 'alps', name: '小池新道（ワサビ平小屋〜双六小屋）', via: [[36.310569, 137.595610], [36.345797, 137.603825], [36.369475, 137.601680]], keep: [[0, 40], [-40, 0]], hold: [[[36.345750, 137.603950], 26], [[36.346180, 137.604040], 24]], also: [[[36.34500, 137.60335], [36.34487, 137.60330]], [[36.34620, 137.60400], [36.34610, 137.60380]], [[36.34590, 137.60420], [36.34610, 137.60415]], [[36.36900, 137.60125], [36.36840, 137.60095], [36.36785, 137.60105]]] },
  // 滝のまわり（sim/falls.ts）と、高尾の 2 つの橋と金比羅台のまわり（10 m 標高では、大山橋の沢底が 約 12 m 高く、沢の筋も出ない）。10 m 標高では崖がならされて、水の落ちる段が出ない。有明山の不動滝だけは 5 m 標高
  ...([['alps', '白出大滝', 36.292777, 137.631006, 45], ['alps', '不動滝', 36.403781, 137.772255, 45], ['tanzawa', '早戸大滝', 35.488182, 139.160493, 48], ['takao', '琵琶滝', 35.628814, 139.259211, 40], ['takao', '蛇滝', 35.631798, 139.254093, 40], ['takao', '大山橋', 35.62274, 139.25099, 75], ['takao', '稲荷山コースの入口の橋', 35.63094, 139.26697, 45], ['takao', '金比羅台', 35.635495, 139.261645, 48]] as [string, string, number, number, number][])
    .map(([id, name, lat, lon, rad]): Def => ({ id, name, still: true, via: [], keep: [], spot: [[lat, lon], rad] })),
  // 道の両側 40 m に入らないか、細かい標高のない所を通っていて、15 m 格子で頂が丸まり、公表より 5〜8 m 低く出ていた山頂（1 m 標高、欠けは 5 m 標高）。
  // 有明山は、三角点のある峰と、その北 72 m の峰の両方を入れる
  ...([['横通岳の頂', 36.34263, 137.72698, 66], ['有明山の頂', 36.39136, 137.77056, 88], ['西岳の頂', 36.33726, 137.67955, 66], ['赤岩岳の頂', 36.34333, 137.68404, 60], ['ワリモ岳の頂', 36.40824, 137.60388, 66]] as [string, number, number, number][])
    .map(([name, lat, lon, rad]): Def => ({ id: 'alps', name, still: true, via: [], keep: [], spot: [[lat, lon], rad] })),
  // 燕岳の合戦尾根：中房温泉の登山口から、燕山荘の庭の下まで。その先の稜線には、大天荘まで 5 m 標高もない
  { id: 'alps', name: '合戦尾根（中房温泉〜燕山荘の下）', still: true, via: [[36.39277, 137.74714], [36.399500, 137.715760]], keep: [] },
  // 表銀座の南の半分と東鎌尾根：1 m 標高がある（燕山荘から大天荘までの稜線には、切通岩も含めて、5 m 標高もない）。
  // もとの 10 m 標高とは、尾根の頭で 10〜15 m ちがう所がある。沢からの道と合わさる水俣乗越と、殺生小屋への分かれ道は寄せない
  { id: 'alps', name: '大天荘〜大天井ヒュッテ〜ヒュッテ西岳', via: [[36.363877, 137.703206], [36.362848, 137.695948], [36.336078, 137.680063]], keep: [[0, 30], [-30, 0]] },
  { id: 'alps', name: '東鎌尾根（ヒュッテ西岳〜水俣乗越〜ヒュッテ大槍〜槍の肩）', via: [[36.336078, 137.680063], [36.336873, 137.670171], [36.338073, 137.654855], [36.339560, 137.651476], [36.341140, 137.646946]], keep: [[0, 30], [-30, 0]], hold: [[[36.336873, 137.670171], 14], [[36.339560, 137.651476], 16]] },
  // 穂高：大キレット〜奥穂〜西穂と吊尾根は、前から細かい標高（ridge）がある。その前後の、10 m 標高のままだった所を足す（1 m 標高がある）。
  // 前は、重太郎新道と岳沢で中央 4 m（いちばん違う所で 19 m）、ザイテングラートで中央 4.5 m ずれていた。ハシゴと鎖のある岩場は、線を寄せない
  { id: 'alps', name: '飛騨乗越〜中岳〜南岳〜南岳小屋', via: [[36.338986, 137.645666], [36.322832, 137.651964], [36.31685, 137.650715]], keep: [[0, 20], [-90, 0]], hold: [[[36.33027, 137.64622], 45]], edit: [
    // 小屋のまわりの線は、空中写真の踏み跡と 5〜6 m ちがっていた（南岳小屋の前の分かれと、穂高岳山荘の前庭）
    { line: 152, pts: [{ keep: [0, 24] }, [36.317229, 137.650928], [36.317186, 137.650902], [36.317170, 137.650827], [36.317128, 137.650819], [36.317060, 137.650834], [36.317001, 137.650829], [36.316955, 137.650782], [36.316850, 137.650715]] },
    { line: 153, pts: [[36.316850, 137.650715], [36.316791, 137.650746], [36.316726, 137.650749], [36.316607, 137.650715], [36.316572, 137.650698], [36.316530, 137.650590], { keep: [3, 105] }] },
    { line: 115, pts: [[36.316850, 137.650715], [36.316818, 137.650605], [36.316858, 137.650559], [36.316909, 137.650497], [36.316943, 137.650372], { keep: [3, 177] }] },
    { line: 157, pts: [{ keep: [0, 1] }, [36.293757, 137.647731], [36.293707, 137.647705], [36.293608, 137.647702], [36.293554, 137.647716], [36.293500, 137.647734], [36.293450, 137.647760], [36.293401, 137.647794], { keep: [4, 24] }] },
  ] },
  { id: 'alps', name: '南岳小屋〜南岳新道〜槍平小屋', still: true, via: [[36.31685, 137.650779], [36.32005, 137.6297]], keep: [] },
  { id: 'alps', name: '涸沢小屋〜ザイテングラート〜穂高岳山荘', still: true, via: [[36.295771, 137.660848], [36.296212, 137.656079], [36.293804, 137.64779]], keep: [], also: [[[36.294600, 137.662264], [36.294272, 137.661471], [36.293921, 137.660707], [36.293397, 137.660113], [36.293094, 137.659496], [36.293104, 137.658690], [36.292991, 137.657932], [36.293131, 137.657326], [36.293708, 137.657163], [36.294260, 137.656860], [36.294790, 137.656396], [36.295499, 137.656198], [36.296212, 137.656079], [36.296212, 137.656079]]] },
  { id: 'alps', name: '紀美子平〜重太郎新道〜岳沢小屋〜岳沢の登山口', via: [[36.281134, 137.658117], [36.279707, 137.656283], [36.255599, 137.638822]], keep: [[0, 1330], [-60, 0]], hold: [[[36.27660, 137.64725], 45]] },
  // 常念山脈：長塀尾根と稜線は 1 m 標高、一ノ沢・三股・前常念岳の側は 5 m 標高（線は寄せない）。10 m 標高とは、尾根と沢で 8〜14 m ちがう所がある。
  // 妖精ノ池のわきと、小屋の前の広場は寄せない
  { id: 'alps', name: '徳澤園〜長塀山〜蝶ヶ岳', via: [[36.265422, 137.690432], [36.279020, 137.716150], [36.287392, 137.725440]], keep: [[0, 80], [-60, 0]], hold: [[[36.28465, 137.72204], 45]] },
  { id: 'alps', name: '蝶ヶ岳〜蝶槍〜常念岳〜常念乗越', via: [[36.287392, 137.725440], [36.288381, 137.725725], [36.300004, 137.721852], [36.326509, 137.728188], [36.333412, 137.727507]], keep: [[0, 260], [-60, 0]], hold: [[[36.32545, 137.72756], 40]] },
  { id: 'alps', name: '常念乗越〜横通岳〜東天井岳〜大天荘', via: [[36.333412, 137.727507], [36.363877, 137.703206]], keep: [[0, 60], [-40, 0]] },
  { id: 'alps', name: '一ノ沢登山口〜常念乗越', still: true, via: [[36.332655, 137.776655], [36.335374, 137.749999], [36.333412, 137.727507]], keep: [] },
  // 双六と西穂：左俣林道・鷲羽岳・西穂高口は 5 m 標高、樅沢岳〜双六岳〜三俣蓮華岳は 1 m 標高がほぼそろう。10 m 標高とは、ふつう 1〜3 m、いちばん違う所で 9 m ちがう。
  // 岩稜の西鎌尾根は、鎖のある所の並びがずれないように、線は寄せない
  { id: 'alps', name: '新穂高温泉〜ワサビ平小屋', still: true, via: [[36.28477, 137.57465], [36.310569, 137.595610]], keep: [] },
  { id: 'alps', name: '双六小屋〜樅沢岳〜硫黄乗越', via: [[36.369475, 137.601680], [36.366500, 137.608600], [36.365976, 137.616661]], keep: [[0, 60], [-20, 0]] },
  { id: 'alps', name: '西鎌尾根（硫黄乗越〜千丈乗越〜槍の肩）', still: true, via: [[36.365976, 137.616661], [36.342409, 137.635984], [36.341427, 137.646053]], keep: [] },
  { id: 'alps', name: '双六小屋〜双六岳〜三俣蓮華岳〜三俣山荘', still: true, via: [[36.369475, 137.601680], [36.371960, 137.587230], [36.389596, 137.5872], [36.394942, 137.595848]], keep: [],
    // 双六岳の東の広い台地（「天空の滑走路」）は、道から 40 m より外も
    also: [[[36.37131, 137.58679], [36.37115, 137.58719], [36.37100, 137.58760], [36.37085, 137.58800], [36.37070, 137.58840], [36.37055, 137.58880], [36.37040, 137.58920], [36.37025, 137.58960], [36.37009, 137.59000], [36.36994, 137.59041], [36.36979, 137.59081], [36.36964, 137.59121], [36.36949, 137.59161], [36.36934, 137.59201], [36.36919, 137.59241], [36.36903, 137.59281], [36.36888, 137.59322], [36.36873, 137.59362], [36.36858, 137.59402], [36.36843, 137.59442]]] },
  { id: 'alps', name: '三俣山荘〜鷲羽岳', still: true, via: [[36.394942, 137.595848], [36.402996, 137.605250]], keep: [] },
  { id: 'alps', name: '西穂高口駅〜西穂山荘', still: true, via: [[36.26818, 137.6019], [36.265582, 137.617901]], keep: [] },
  { id: 'alps', name: '蝶ヶ岳ヒュッテ〜三股', still: true, via: [[36.288381, 137.725725], [36.287690, 137.727833], [36.302909, 137.752686]], keep: [] },
  { id: 'alps', name: '三股〜前常念岳〜常念岳', still: true, via: [[36.302909, 137.752686], [36.304699, 137.752660], [36.326509, 137.728188]], keep: [] },
  { id: 'alps', name: '蝶ヶ岳〜大滝山荘', still: true, via: [[36.287690, 137.727833], [36.275672, 137.743525], [36.271977, 137.741124]], keep: [] },
  // 焼岳：上高地側はほぼ 1 m 標高。10 m 標高では、長いハシゴの岩壁（12 m）がならされて、まわりが最大 19 m ちがっていた
  { id: 'alps', name: '焼岳上高地登山口〜焼岳小屋', via: [[36.239880, 137.617400], [36.236700, 137.594060]], keep: [[0, 20], [-30, 0]] },
  { id: 'alps', name: '焼岳小屋〜焼岳の北峰', still: true, via: [[36.236700, 137.594060], [36.228680, 137.589600]], keep: [] },
  // 中央アルプス：千畳敷カールは全体を 5 m 標高の 3 m 間隔に（モレーンの高まりと、宝剣岳へ上がる岩壁）。道の線は data/sources/kisokoma-lines.json で直してある。
  // 八丁坂と千畳敷は 5 m 標高だけなので線は寄せない。宝剣山荘から先の稜線は 1 m 標高がある。宝剣岳の岩稜は ridgedem-kisokoma.ts
  { id: 'kisokoma', name: '千畳敷カール', still: true, via: [], keep: [], spot: [[35.7801, 137.8118], 330] },
  { id: 'kisokoma', name: '千畳敷〜八丁坂〜乗越浄土〜宝剣山荘', still: true, via: [[35.777631, 137.813234], [35.780682, 137.812556], [35.783168, 137.810244], [35.782971, 137.808884]], keep: [] },
  { id: 'kisokoma', name: '剣ヶ池の道', still: true, via: [[35.777631, 137.813234], [35.778711, 137.8151], [35.780682, 137.812556]], keep: [] },
  { id: 'kisokoma', name: '宝剣山荘〜中岳〜木曽駒ヶ岳', via: [[35.782971, 137.808884], [35.784445, 137.807869], [35.786168, 137.807643], [35.787499, 137.806369], [35.789547, 137.804571]], keep: [[0, 30], [-20, 0]], hold: [[[35.784445, 137.807869], 8], [[35.786168, 137.807643], 16], [[35.787499, 137.806369], 10], [[35.788142, 137.805691], 6]] },
  { id: 'kisokoma', name: '中岳の巻き道', via: [[35.784445, 137.807869], [35.7861, 137.8061], [35.787499, 137.806369]], keep: [[0, 10], [-10, 0]] },
  { id: 'kisokoma', name: '頂上山荘と頂上木曽小屋', still: true, via: [[35.787499, 137.806369], [35.787854, 137.806565]], keep: [], also: [[[35.789547, 137.804571], [35.7898, 137.8036], [35.789598, 137.80286]], [[35.788, 137.8066], [35.7883, 137.8073]]] },
  { id: 'kisokoma', name: '千畳敷〜極楽平', still: true, via: [[35.777631, 137.813234], [35.776024, 137.809355]], keep: [] },
  { id: 'kisokoma', name: '極楽平〜三ノ沢分岐', via: [[35.776024, 137.809355], [35.779159, 137.808605]], keep: [[0, 10], [-40, 0]] },
  { id: 'kisokoma', name: '乗越浄土〜伊那前岳', still: true, via: [[35.783168, 137.810244], [35.784051, 137.819703]], keep: [] },
  { id: 'kisokoma', name: '乗越浄土〜駒飼ノ池〜濃ヶ池〜分岐', still: true, via: [[35.783169, 137.809691], [35.78679, 137.81197], [35.79481, 137.816326], [35.79870, 137.82005]], keep: [] },
  { id: 'kisokoma', name: '木曽駒ヶ岳〜馬の背〜濃ヶ池分岐', via: [[35.789547, 137.804571], [35.79079, 137.80883], [35.79864, 137.81986]], keep: [[0, 20], [-30, 0]] },
  // 八ヶ岳（赤岳）：美濃戸の林道・北沢・稜線は 1 m 標高、赤岳鉱泉・行者小屋・文三郎尾根の下半分・南沢の上は 5 m 標高だけ（1 m 標高のない所では、線は動かない）。
  // 階段と鎖の続く地蔵尾根・赤岳の下り・文三郎尾根は、道の段がなく鉄の階段がまっすぐ上がるので、線は寄せない（地図の線は、GPS の線と中央 1〜2 m で合う）
  { id: 'akadake', name: '美濃戸口〜美濃戸山荘', via: [HEAD_A, SANSO_A], keep: [[0, 60], [-60, 0]], hold: [[[35.982236, 138.325048], 40]] },
  { id: 'akadake', name: '北沢（美濃戸山荘〜赤岳鉱泉）', via: [SANSO_A, [35.986143, 138.344156], [35.986767, 138.360267]], keep: [[0, 40], [-60, 0]] },
  { id: 'akadake', name: '赤岳鉱泉〜中山乗越〜行者小屋', still: true, via: [[35.986767, 138.360267], [35.982418, 138.363679], GYOJA_A], keep: [], also: [[[35.98676, 138.36010], [35.98640, 138.35960]], [[35.97890, 138.36440], [35.97850, 138.36500]]] },
  // 南沢の橋1・橋4・橋5 のあたりは、地図の線が沢の筋そのものを通る。沢の底を歩かないよう、記録の向き（右岸・左岸）の岸へ 4〜5 m よけた
  { id: 'akadake', name: '南沢（美濃戸山荘〜行者小屋）', via: [SANSO_A, [35.978156, 138.346515], GYOJA_A], keep: [[0, 40], [-60, 0]], hold: [[[35.97934, 138.35335], 28], [[35.97743, 138.34485], 30]], edit: [
    { line: 103, pts: [{ keep: [0, 14] }, [35.977385, 138.344480], [35.977398, 138.344540], [35.977345, 138.344745], [35.977385, 138.344810], [35.977434, 138.344889], [35.977437, 138.344973], [35.977540, 138.345112], { keep: [16, 51] }, [35.979262, 138.353150], [35.979385, 138.353235], [35.979395, 138.353389], [35.979395, 138.353460], [35.979300, 138.353620], { keep: [54, 72] }] },
  ] },
  { id: 'akadake', name: '地蔵尾根（行者小屋〜地蔵の頭）', still: true, via: [GYOJA_A, [35.976631, 138.372014]], keep: [] },
  { id: 'akadake', name: '稜線（地蔵の頭〜赤岳天望荘〜赤岳）', still: true, via: [[35.976631, 138.372014], [35.975209, 138.371866], TOP_A], keep: [], also: [[TOP_A, [35.971236, 138.370444], [35.97160, 138.37060]]] },
  { id: 'akadake', name: '赤岳〜文三郎尾根〜行者小屋', still: true, via: [TOP_A, [35.970354, 138.370118], [35.971095, 138.367801], [35.97589, 138.364664], GYOJA_A], keep: [] },
  // 道の両側 40 m に入らない赤岳の頂の東と南、赤岳鉱泉から見上げる 2 つの岩塔（15 m 格子では丸い塔の形が出ない）
  ...([['赤岳の頂', 35.97083, 138.37005, 75], ['大同心', 35.98767, 138.37099, 90], ['小同心', 35.98603, 138.37170, 80]] as [string, number, number, number][])
    .map(([name, lat, lon, rad]): Def => ({ id: 'akadake', name, still: true, via: [], keep: [], spot: [[lat, lon], rad] })),
];

const out: Record<string, string[]> = {};
for (const D of DEFS) {
  if (ONLY && D.id !== ONLY) continue;
  const dir = `public/data/${D.id}/`;
  const J = decodeCore(JSON.parse(readFileSync(dir + 'core.json', 'utf8')), new Uint8Array(readFileSync(dir + 'core.bin.gz'))).json;
  const orig = new Map(D.edit?.map(({ line: l, kind = 'path' }) => [`${kind},${l}`, J.lines[kind][l]]));
  const xz = ([lat, lon]: LL): P2 => [(lon - J.lonW) * J.mLon, (J.latN - lat) * J.mLat];
  for (const { line: l, kind = 'path', pts } of D.edit ?? []) { const L = J.lines[kind][l]; J.lines[kind][l] = pts.flatMap((p) => (Array.isArray(p) ? [xz(p)] : L.slice(...p.keep))); }
  let holes5 = 0, filled = 0;
  const memo = new Map<string, [number, boolean]>();
  /** 標高と、1 m 標高かどうか */
  const demK = async (x: number, z: number): Promise<[number, boolean]> => {
    const key = `${x.toFixed(2)},${z.toFixed(2)}`, m = memo.get(key);
    if (m) return m;
    const lat = J.latN - z / J.mLat, lon = J.lonW + x / J.mLon;
    let h = await at('dem1a_png', 17, lat, lon), fine = true;
    if (Number.isNaN(h)) { h = await at('dem5a_png', 15, lat, lon); fine = false; }
    // どちらも欠ける所（沢の水面など）：まわりの測れた点からの重みつき平均
    if (Number.isNaN(h)) {
      let q = 0, w = 0;
      for (let d = 1.5; d <= 24 && w < 1.5; d += 1.5) for (let a = 0; a < 12; a++) { const v = await at('dem1a_png', 17, lat + (d * Math.sin((a * Math.PI) / 6)) / J.mLat, lon + (d * Math.cos((a * Math.PI) / 6)) / J.mLon); if (!Number.isNaN(v)) { q += v / d; w += 1 / d; } }
      if (!w) for (let d = 3; d <= 60 && w < 0.6; d += 3) for (let a = 0; a < 12; a++) { const v = await at('dem5a_png', 15, lat + (d * Math.sin((a * Math.PI) / 6)) / J.mLat, lon + (d * Math.cos((a * Math.PI) / 6)) / J.mLon); if (!Number.isNaN(v)) { q += v / d; w += 1 / d; } }
      if (!w) throw new Error(`欠け ${lat} ${lon}`);
      h = q / w; filled++;
    }
    const r: [number, boolean] = [h, fine];
    memo.set(key, r);
    return r;
  };
  const dem = async (x: number, z: number) => (await demK(x, z))[0];

  // ---- 地図の道の線をつないだ網の上で、通る点を結ぶ
  const kinds = ['path', 'track', 'road'] as const, N: { x: number; z: number; k: number; l: number; i: number }[] = [], link: [number, number][][] = [], cell = new Map<string, number[]>();
  const cx = (v: number) => Math.floor(v / 4);
  kinds.forEach((kind, k) => J.lines[kind].forEach((L, l) => L.forEach(([x, z], i) => {
    const n = N.length;
    N.push({ x, z, k, l, i }); link.push([]);
    if (i) { const d = Math.hypot(x - L[i - 1][0], z - L[i - 1][1]); link[n].push([n - 1, d]); link[n - 1].push([n, d]); }
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of cell.get(`${cx(x) + a},${cx(z) + b}`) ?? []) {
      const d = Math.hypot(N[m].x - x, N[m].z - z);
      if (d < 1.5 && (N[m].l !== l || N[m].k !== k)) { link[n].push([m, d + 0.01]); link[m].push([n, d + 0.01]); }
    }
    const key = `${cx(x)},${cx(z)}`, c = cell.get(key);
    if (c) c.push(n); else cell.set(key, [n]);
  })));
  const nearN = ([x, z]: P2) => N.reduce((b, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(N[b].x - x, N[b].z - z) ? i : b), 0);
  const route: number[] = [];
  for (let q = 1; q < D.via.length; q++) {
    const a = nearN(xz(D.via[q - 1])), b = nearN(xz(D.via[q])), dist = new Float64Array(N.length).fill(Infinity), from = new Int32Array(N.length).fill(-1), heap: [number, number][] = [[0, a]];
    dist[a] = 0;
    while (heap.length) {
      let m = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[m][0]) m = i;
      const [d, n] = heap[m];
      heap[m] = heap[heap.length - 1]; heap.pop();
      if (n === b) break;
      if (d > dist[n]) continue;
      for (const [o, w] of link[n]) if (d + w < dist[o]) { dist[o] = d + w; from[o] = n; heap.push([d + w, o]); }
    }
    const S = [b];
    while (S[S.length - 1] !== a) { const f = from[S[S.length - 1]]; if (f < 0) throw new Error('つながらない'); S.push(f); }
    S.reverse();
    route.push(...(route.length ? S.slice(1) : S));
  }

  if (!D.spot) console.log('始まり', N[route[0]].x, N[route[0]].z, '終わり', N[route[route.length - 1]].x, N[route[route.length - 1]].z);
  // ---- 4 m おきの点
  const raw: { x: number; z: number; s: number; node: number }[] = [];
  let len = 0;
  route.forEach((n, i) => {
    const p = N[n];
    if (i) {
      const a = N[route[i - 1]], l = Math.hypot(p.x - a.x, p.z - a.z), c = Math.max(1, Math.round(l / DS));
      if (l < 0.05) return;
      for (let k = 1; k < c; k++) raw.push({ x: a.x + ((p.x - a.x) * k) / c, z: a.z + ((p.z - a.z) * k) / c, s: len + (l * k) / c, node: -1 });
      len += l;
    }
    raw.push({ x: p.x, z: p.z, s: len, node: n });
  });
  const n = raw.length, hold = (D.hold ?? []).map(([p, r]) => [...xz(p), r]), kept = ({ s, x, z }: { s: number; x: number; z: number }) => D.keep.some(([a, b]) => (a < 0 ? s >= len + a : s >= a && s <= b)) || hold.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);
  /** 線を、道に直角に ±max m の中で、道の段（まわりは急なのに、そこだけ細く平ら・少しえぐれた筋）へ寄せる。4 m おきのずれを動的計画法で選ぶ */
  const pull = async (L: P2[], max: number): Promise<{ line: P2[]; was: number[]; now: number[] }> => {
    const nrm = L.map((_, i): P2 => { const a = L[Math.max(0, i - 3)], b = L[Math.min(n - 1, i + 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    // 曲がり角（前後 10 m の向きの差、ラジアン）
    const turn = L.map((p, i) => { const a = L[Math.max(0, i - 3)], b = L[Math.min(n - 1, i + 3)], t = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); });
    const E = 5, K = 2 * max + 1, H: Float64Array[] = [], fine: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const h = new Float64Array(K + 2 * E);
      let f = true;
      for (let o = -max - E; o <= max + E; o++) { const [v, g] = await demK(L[i][0] + nrm[i][0] * o, L[i][1] + nrm[i][1] * o); h[o + max + E] = v; f &&= g; }
      H.push(h); fine.push(f);
    }
    const lim = raw.map((p, i) => {
      // 1 m 標高のない所では、道の段が読めない（寄せない）
      let m = kept(p) || !fine[i] ? 0 : D.tight && p.s >= D.tight ? Math.min(max, 3) : max;
      for (let k = -8; k <= 8; k++) { const q = raw[i + k]; if (!q) continue; if (kept(q) || !fine[i + k]) m = Math.min(m, Math.abs(k) * 1.2); if (Math.abs(k) < 5 && turn[i + k] > 0.9) m = Math.min(m, 2 + Math.abs(k) * 0.6); }
      return m;
    });
    const loc = (i: number, c: number) => Math.abs(H[i][c + 1] - H[i][c - 1]) / 2;
    const cost = (i: number, q: number) => {
      const o = q - max, c = q + E, h = H[i];
      if (Math.abs(o) > lim[i] + 1e-6) return Infinity;
      const l = loc(i, c), wide = Math.min(Math.abs(h[c + E] - h[c - E]) / (2 * E), Math.abs(h[c + 3] - h[c - 3]) / 6), sink = (h[c + 2] + h[c - 2]) / 2 - h[c];
      return 2.2 * Math.max(0, Math.min(2, l) - 0.09) - 1.8 * Math.min(0.5, Math.max(0, wide - l - 0.06)) - 0.8 * Math.min(0.35, Math.max(0, sink - 0.05)) + 0.4 * (o / 8) ** 2;
    };
    let cur = Array.from({ length: K }, (_, q) => cost(0, q));
    const from: Int8Array[] = [];
    for (let i = 1; i < n; i++) {
      const nx = new Array<number>(K).fill(Infinity), f = new Int8Array(K), ds = Math.max(1, raw[i].s - raw[i - 1].s);
      for (let q = 0; q < K; q++) {
        const c = cost(i, q);
        if (c === Infinity) continue;
        for (let r = Math.max(0, q - 3); r <= Math.min(K - 1, q + 3); r++) {
          if (cur[r] === Infinity) continue;
          const g = Math.abs(H[i][q + E] - H[i - 1][r + E]) / Math.hypot(ds, q - r), v = cur[r] + c + (0.5 * (q - r) ** 2) / ds + 1.6 * Math.max(0, g - 0.45) ** 2;
          if (v < nx[q]) { nx[q] = v; f[q] = r; }
        }
      }
      if (nx.every((v) => v === Infinity)) throw new Error(`寄せられない ${raw[i].s}`);
      cur = nx; from.push(f);
    }
    let q = 0;
    cur.forEach((v, k) => { if (v < cur[q]) q = k; });
    let off = new Array<number>(n);
    for (let i = n - 1; i >= 0; i--) { off[i] = q - max; if (i) q = from[i - 1][q]; }
    const now = off.map((o, i) => loc(i, Math.round(o) + max + E));
    off = off.map((v, i) => (lim[i] > 0 && i && i < n - 1 ? (off[i - 1] + 2 * v + off[i + 1]) / 4 : v));
    return { line: L.map((p, i): P2 => [p[0] + nrm[i][0] * off[i], p[1] + nrm[i][1] * off[i]]), was: raw.map((_, i) => loc(i, max + E)), now };
  };
  // 1 回目は広く、2 回目は寄せた線に直角に測り直して細かく
  const as = raw.map((p): P2 => [p.x, p.z]), p1 = D.still ? { line: as, was: [0], now: [0] } : await pull(as, MAX), p2 = D.still ? p1 : await pull(p1.line, 4), line = p2.line;
  const pc = (v: number[]) => { const a = [...v].sort((x, y) => x - y); return [0.5, 0.75, 0.9].map((c) => a[Math.floor(c * (a.length - 1))].toFixed(2)).join(' '); };
  const gone = line.map((p, i) => Math.hypot(p[0] - raw[i].x, p[1] - raw[i].z));
  if (!D.spot) console.log(D.name, '道のり', len.toFixed(0), '横の傾き（中央・75%・90%）', pc(p1.was), '→', pc(p2.now), 'ずらした幅', pc(gone), '最大', Math.max(...gone).toFixed(1));

  // ---- 線の書き出し：ルートの線は新しい点に置きかえ、点を共有するほかの道は、つなぎ目から 30 m で戻す
  const key = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const moved = new Map<string, P2>();
  raw.forEach((p, i) => { if (p.node >= 0) { const m = N[p.node]; moved.set(key(m.x, m.z), line[i]); } });
  route.forEach((r) => { const m = N[r]; if (!moved.has(key(m.x, m.z))) { let b = 0; raw.forEach((p, i) => { if (Math.hypot(p.x - m.x, p.z - m.z) < Math.hypot(raw[b].x - m.x, raw[b].z - m.z)) b = i; }); moved.set(key(m.x, m.z), line[b]); } });
  const on = new Map<string, Map<number, number>>(); // 線 → 点の番号 → raw の番号
  raw.forEach((p, i) => { if (p.node < 0) return; const m = N[p.node], k = `${m.k},${m.l}`; (on.get(k) ?? on.set(k, new Map()).get(k)!).set(m.i, i); });
  const R1 = (v: number) => Math.round(v * 10), recs: string[] = [];
  const nearLine = (L: P2[]) => L.some(([x, z]) => moved.has(key(x, z)));
  if (!D.still) kinds.forEach((kind, k) => J.lines[kind].forEach((L, l) => {
    const was = orig.get(`${kind},${l}`), L0 = was ?? L;
    if (!nearLine(L) && !was) return;
    const own = on.get(`${k},${l}`), pts: P2[] = [];
    // もとの線を 4 m おきに分け、ルートの区間は新しい線の点を、ほかは近いつなぎ目のずれを弱めて足す
    const S = [0];
    for (let i = 1; i < L.length; i++) S.push(S[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const pins = L.map(([x, z], i) => ({ s: S[i], m: moved.get(key(x, z)), x, z })).filter((p) => p.m);
    if (pins.every((p) => Math.hypot(p.m![0] - p.x, p.m![1] - p.z) < 0.15) && !own && !was) return;
    const shift = (s: number, x: number, z: number): P2 => { if (!pins.length) return [x, z]; let b = pins[0]; for (const p of pins) if (Math.abs(p.s - s) < Math.abs(b.s - s)) b = p; const d = Math.abs(b.s - s), w = d < 30 ? 1 - (d / 30) ** 2 * (3 - (2 * d) / 30) : 0; return [x + (b.m![0] - b.x) * w, z + (b.m![1] - b.z) * w]; };
    for (let i = 0; i < L.length; i++) {
      if (i) {
        const a = own?.get(i - 1), b = own?.get(i);
        if (a !== undefined && b !== undefined && Math.abs(raw[a].s - raw[b].s) < S[i] - S[i - 1] + 0.5) for (let r = a; r !== b; r += Math.sign(b - a)) { if (r !== a) pts.push(line[r]); }
        else { const c = Math.max(1, Math.round((S[i] - S[i - 1]) / DS)); for (let r = 1; r < c; r++) { const u = r / c, s = S[i - 1] + (S[i] - S[i - 1]) * u, x = L[i - 1][0] + (L[i][0] - L[i - 1][0]) * u, z = L[i - 1][1] + (L[i][1] - L[i - 1][1]) * u, q = shift(s, x, z); if (Math.hypot(q[0] - x, q[1] - z) > 0.05) pts.push(q); } }
      }
      pts.push(moved.get(key(...L[i])) ?? shift(S[i], ...L[i]));
    }
    // 0.12 m より小さな曲がりの点は省く
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const dp = (a: number, b: number) => { let m = -1, md = 0.12; for (let i = a + 1; i < b; i++) { const dx = pts[b][0] - pts[a][0], dz = pts[b][1] - pts[a][1], u = Math.min(1, Math.max(0, ((pts[i][0] - pts[a][0]) * dx + (pts[i][1] - pts[a][1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(pts[a][0] + dx * u - pts[i][0], pts[a][1] + dz * u - pts[i][1]); if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = 1; dp(a, m); dp(m, b); } };
    dp(0, pts.length - 1);
    const Q = pts.filter((_, i) => keep[i]), d: number[] = [];
    let ox = 0, oz = 0;
    for (const [x, z] of Q) { d.push(R1(x) - ox, R1(z) - oz); ox = R1(x); oz = R1(z); }
    recs.push(`['${kind}', ${l}, ${L0.length}, ${R1(L0[0][0])}, ${R1(L0[0][1])}, '${d.join(' ')}']`);
  }));
  // ---- 沢の線：道から 40 m までの所を、水の筋（1 m 標高の欠け＝水面、なければいちばん低い所）へ寄せる。橋の座標で決めた沢はあとで上書きされる（sim/spans.ts）
  const RIV = 20, nearT = (x: number, z: number) => line.reduce((b, p) => Math.min(b, Math.hypot(p[0] - x, p[1] - z)), Infinity);
  for (const [l, L] of D.still ? [] : J.lines.river.entries()) {
    if (OWN_RIVER[D.id]?.has(l)) continue; // 標高から読んだ沢の線（data/sources/<山域>-lines.json）は、もう谷底にある
    const P: { x: number; z: number; nx: number; nz: number; w: number }[] = [];
    for (let i = 0; i + 1 < L.length; i++) {
      const [ax, az] = L[i], [bx, bz] = L[i + 1], d = Math.hypot(bx - ax, bz - az);
      if (d < 0.05) continue;
      const c = Math.max(1, Math.round(d / DS));
      for (let k = 0; k < c; k++) P.push({ x: ax + ((bx - ax) * k) / c, z: az + ((bz - az) * k) / c, nx: -(bz - az) / d, nz: (bx - ax) / d, w: 0 });
    }
    const e = L[L.length - 1];
    P.push({ ...P[P.length - 1], x: e[0], z: e[1] });
    for (const p of P) { const d = nearT(p.x, p.z); p.w = d < 26 ? 1 : d < R + 4 ? 1 - (d - 26) / (R + 4 - 26) : 0; }
    if (P.every((p) => p.w === 0)) continue;
    // 角で向きが急に変わらないように、向きをならす
    const nr = P.map((_, i) => { let a = 0, b = 0; for (let k = -3; k <= 3; k++) { const q = P[i + k]; if (q) { a += q.nx; b += q.nz; } } const m = Math.hypot(a, b) || 1; return [a / m, b / m]; });
    const K = 2 * RIV + 1, H = await Promise.all(P.map(async (p, i) => {
      if (!p.w) return null;
      const h: number[] = [], w: boolean[] = [];
      for (let o = -RIV; o <= RIV; o++) { const x = p.x + nr[i][0] * o, z = p.z + nr[i][1] * o, v = await at('dem1a_png', 17, J.latN - z / J.mLat, J.lonW + x / J.mLon); w.push(Number.isNaN(v)); h.push(Number.isNaN(v) ? NaN : v); }
      const lo = Math.min(...h.filter((v) => !Number.isNaN(v)));
      return h.map((v, q) => { let c = 0; for (let k = -3; k <= 3; k++) if (w[q + k]) c++; return (Number.isNaN(v) ? 0 : Math.min(3, v - lo)) - c * 0.25; });
    }));
    const cost = (i: number, q: number) => { const o = Math.abs(q - RIV); return o > RIV * P[i].w + 1e-6 ? Infinity : (H[i]?.[q] ?? 0) + o * 0.03; };
    let cur = Array.from({ length: K }, (_, q) => cost(0, q));
    const from: Int8Array[] = [];
    for (let i = 1; i < P.length; i++) {
      const nxt = new Array<number>(K).fill(Infinity), f = new Int8Array(K);
      for (let q = 0; q < K; q++) { const c = cost(i, q); if (c === Infinity) continue; for (let r = Math.max(0, q - 4); r <= Math.min(K - 1, q + 4); r++) { const v = cur[r] + c + 0.12 * (q - r) ** 2; if (v < nxt[q]) { nxt[q] = v; f[q] = r; } } }
      if (nxt.every((v) => v === Infinity)) nxt[RIV] = Math.min(...cur), f[RIV] = cur.indexOf(Math.min(...cur));
      cur = nxt; from.push(f);
    }
    let q = cur.indexOf(Math.min(...cur));
    const off = new Array<number>(P.length);
    for (let i = P.length - 1; i >= 0; i--) { off[i] = q - RIV; if (i) q = from[i - 1][q]; }
    // 両端は、つながるほかの沢と離れないように動かさない
    const sm = off.map((_, i) => { let a = 0, c = 0; for (let k = -2; k <= 2; k++) if (off[i + k] !== undefined) { a += off[i + k]; c++; } return (a / c) * Math.min(1, i / 4, (P.length - 1 - i) / 4); }), top = Math.max(...sm.map(Math.abs));
    if (top < 1.5) continue;
    const pts = P.map((p, i): P2 => [p.x + nr[i][0] * sm[i], p.z + nr[i][1] * sm[i]]), keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const dp = (a: number, b: number) => { let m = -1, md = 0.4; for (let i = a + 1; i < b; i++) { const dx = pts[b][0] - pts[a][0], dz = pts[b][1] - pts[a][1], u = Math.min(1, Math.max(0, ((pts[i][0] - pts[a][0]) * dx + (pts[i][1] - pts[a][1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(pts[a][0] + dx * u - pts[i][0], pts[a][1] + dz * u - pts[i][1]); if (d > md) { md = d; m = i; } } if (m >= 0) { keep[m] = 1; dp(a, m); dp(m, b); } };
    dp(0, pts.length - 1);
    const d: number[] = [];
    let ox = 0, oz = 0;
    for (const [x, z] of pts.filter((_, i) => keep[i])) { d.push(R1(x) - ox, R1(z) - oz); ox = R1(x); oz = R1(z); }
    recs.push(`['river', ${l}, ${L.length}, ${R1(L[0][0])}, ${R1(L[0][1])}, '${d.join(' ')}']`);
    console.log('沢', l, '点', L.length, '→', d.length / 2, 'いちばん大きなずれ', top.toFixed(1));
  }
  console.log('書きかえた線', recs.length, '本、', (recs.join('').length / 1024).toFixed(1), 'KB');

  // ---- 3 m 間隔の標高
  const all: P2[] = [...line, ...(D.also ?? []).flat().map(xz)], spot = D.spot && [...xz(D.spot[0]), D.spot[1]];
  if (spot) for (const k of [-1, 1]) all.push([spot[0] + k * (spot[2] - R), spot[1] + k * (spot[2] - R)]);
  const x0 = Math.floor((Math.min(...all.map((p) => p[0])) - R) / STEP) * STEP, z0 = Math.floor((Math.min(...all.map((p) => p[1])) - R) / STEP) * STEP;
  const nx = Math.ceil((Math.max(...all.map((p) => p[0])) + R - x0) / STEP) + 1, nz = Math.ceil((Math.max(...all.map((p) => p[1])) + R - z0) / STEP) + 1;
  // 道の上の高さ：1 m ごとに 1 m 標高を読み、前後 3 m でならす
  const Y: { x: number; z: number; y: number }[] = [];
  for (let i = 1; i < n; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], c = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az))); for (let k = i === 1 ? 0 : 1; k <= c; k++) { const x = ax + ((bx - ax) * k) / c, z = az + ((bz - az) * k) / c; Y.push({ x, z, y: await dem(x, z) }); } }
  const ys = Y.map((_, i) => { let a = 0, w = 0; for (let k = -3; k <= 3; k++) { const p = Y[i + k]; if (p) { const c = 4 - Math.abs(k); a += p.y * c; w += c; } } return a / w; });
  // 道のほかの線は、範囲だけに使う（高さは 1 m 標高のまま）
  const extra: P2[] = [];
  for (const L of D.also ?? []) { const P = L.map(xz); for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); for (let k = 0; k <= l; k += 1) extra.push([P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * k) / l, P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * k) / l]); } }
  const mask = new Uint8Array(nx * nz), near = new Float32Array(nx * nz).fill(1e9), ny = new Float32Array(nx * nz);
  Y.forEach((p, i) => {
    const ci = Math.round((p.x - x0) / STEP), cj = Math.round((p.z - z0) / STEP), r = Math.ceil(R / STEP);
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const u = ci + a, v = cj + b;
      if (u < 0 || v < 0 || u >= nx || v >= nz) continue;
      const d = Math.hypot(x0 + u * STEP - p.x, z0 + v * STEP - p.z), k = v * nx + u;
      if (d <= R) mask[k] = 1;
      if (d < near[k]) { near[k] = d; ny[k] = ys[i]; }
    }
  });
  for (const [ex, ez] of extra) {
    const ci = Math.round((ex - x0) / STEP), cj = Math.round((ez - z0) / STEP), r = Math.ceil(R / STEP);
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (ci + a >= 0 && cj + b >= 0 && ci + a < nx && cj + b < nz && Math.hypot(x0 + (ci + a) * STEP - ex, z0 + (cj + b) * STEP - ez) <= R) mask[(cj + b) * nx + ci + a] = 1;
  }
  if (spot) for (let k = 0; k < mask.length; k++) if (Math.hypot(x0 + (k % nx) * STEP - spot[0], z0 + Math.floor(k / nx) * STEP - spot[1]) <= spot[2]) mask[k] = 1;
  // 詰め方は scripts/ridge-dem.mjs と同じ
  const runs: number[] = [], val = new Int32Array(nx * nz).fill(-1), diffs: number[] = [];
  const put = (v: number) => { while (v > 127) { runs.push((v & 127) | 128); v >>>= 7; } runs.push(v); };
  let count = 0, last = 0;
  for (let j = 0; j < nz; j++) {
    let run = 0, sw = 0;
    for (let i = 0; i <= nx; i++) { const m = i < nx ? mask[j * nx + i] : -1; if (m === sw) { run++; continue; } put(run); run = 1; sw = m; }
    runs.push(255, 0);
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!mask[k]) continue;
      const x = x0 + i * STEP, z = z0 + j * STEP, [h0, g] = await demK(x, z);
      if (!g) holes5++;
      // 道の幅は 3 m の網目より細い：道から 2.2 m までの点は道の高さに合わせ、その外は急な斜面でもとの地面へ
      const d = near[k], lim = Math.max(0, d - 2.2) * 1.6, h = d < 7 ? Math.min(ny[k] + lim, Math.max(ny[k] - lim, h0)) : h0;
      const v = Math.round(h * 10), a = i ? val[k - 1] : -1, b = j ? val[k - nx] : -1, c = i && j ? val[k - nx - 1] : -1;
      const p = a >= 0 && b >= 0 && c >= 0 ? a + b - c : a >= 0 ? a : b >= 0 ? b : last;
      diffs.push(v - p);
      val[k] = last = v;
      count++;
    }
  }
  const body = new Uint8Array(runs.length + diffs.length * 2);
  body.set(runs);
  diffs.forEach((d, i) => { const v = ((d << 1) ^ (d >> 31)) & 0xffff; body[runs.length + i] = v & 255; body[runs.length + diffs.length + i] = v >> 8; });
  const zip = deflateSync(body, { level: 9 });
  console.log(`${nx}×${nz}、点 ${count}、DEM5A で補った点 ${holes5}、まわりから埋めた点 ${filled}、取得 ${fetched} 枚、${(zip.length / 1024).toFixed(0)} KB（base64 で ${((zip.length * 4) / 3 / 1024).toFixed(0)} KB）`);
  const b64 = Buffer.from(zip).toString('base64').match(/.{1,200}/g)!.map((s) => `'${s}'`).join(' +\n    ');
  (out[D.id] ??= []).push(`    // ${D.name}\n    { x0: ${x0}, z0: ${z0}, nx: ${nx}, nz: ${nz}, step: ${STEP}, count: ${count}, runs: ${runs.length}, dem5: ${D.spot ? holes5 > count / 2 : !!D.still}, lines: [${recs.length ? `\n    ${recs.join(',\n    ')},\n  ` : ''}], b64:\n    ${b64} },`);
}
const blocks = new Map(Object.entries(out).map(([k, v]) => [k, `  ${k}: [\n${v.join('\n')}\n  ],`]));
if (ONLY) { const had = [...readFileSync('src/sim/routedem.ts', 'utf8').matchAll(/^  (\w+): \[\n[^]*?\n  \],$/gm)].map((m): [string, string] => [m[1], m[0]]), mine = blocks.get(ONLY)!; blocks.clear(); had.forEach(([k, v]) => blocks.set(k, v)); blocks.set(ONLY, mine); }
writeFileSync('src/sim/routedem.ts', `// 自動生成（scripts/route-dem.mts）。手で直さない
// 調べたルートの道の両側 ${R} m の標高（3 m 間隔、0.1 m 単位）と、実物の道の段に乗せた線。出典：国土地理院（標高タイル DEM1A、欠けは DEM5A）
import type { DemPack } from './finedem.ts';

/** [種類, もとの線の番号, もとの点の数, もとの始めの点 x・z（0.1 m）, 新しい点（前の点からの差、0.1 m）] */
export type RouteLine = [kind: 'path' | 'track' | 'road' | 'river', index: number, n: number, x: number, z: number, pts: string];
export const ROUTE_DEM: Record<string, (DemPack & { lines: RouteLine[]; /** 5 m 標高（DEM5A）だけで作った */ dem5: boolean })[]> = {
${[...blocks.values()].join('\n')}
};
`);
