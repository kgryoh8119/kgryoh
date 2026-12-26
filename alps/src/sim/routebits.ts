// 2 つのルート（大倉尾根・槍沢）と谷川岳などの道ばたの小物：番号標識、ベンチ、登山口の門柱と案内板、配水場の柵と蛇口、
// 石を詰めた護岸、低い石垣、渡し板、岩のペンキの印。並ぶ順と形は記録と案内の写真から、細かい位置（道のどちら側か、数 m のずれ）と寸法は推定。
// 番号標識は、2026 年 5 月の記録の撮影時刻と県警の図から割り出した 25 本（±25 m）と、小屋や分岐で場所の分かる 0・2・5・13・22・28・32・38・43 番を置き、
// 残り（1・3・4・6〜11・19・35・41 番）は両どなりの間を等間隔に割った。電話番号と団体名は入れない
import { nearestTrail, trailDistAt, heightBase, insideHut, type Terrain } from './terrain.ts';
import { bldsNear } from './buildings.ts';
import { fujiBits } from './fujiroad.ts';
import { takaoBits, takaoSolid } from './takaoroad.ts';
import { ichinokuraBits } from './ichinokura.ts';
import { hokenSolid } from './hoken.ts';
import { placeKit } from './kit/place.ts';

/** 緯度・経度と、登りの向き（方位、度） */
type At = readonly [lat: number, lon: number, az: number];

/** 大倉尾根の番号標識：番号・緯度・経度・登りの向き */
export const NUMBERS: readonly (readonly [n: number, lat: number, lon: number, az: number])[] = [
  [0, 35.407332, 139.165124, 331], [1, 35.408819, 139.163777, 306], [2, 35.410500, 139.163006, 317], [3, 35.411487, 139.161830, 310], [4, 35.412699, 139.161714, 338], [5, 35.413739, 139.162411, 330],
  [6, 35.414608, 139.162227, 15], [7, 35.414965, 139.161997, 26], [8, 35.415473, 139.162857, 5], [9, 35.416327, 139.162750, 339], [10, 35.417172, 139.162471, 314], [11, 35.418064, 139.162262, 356],
  [12, 35.418982, 139.162108, 342], [13, 35.419793, 139.162073, 13], [14, 35.420220, 139.162313, 18], [15, 35.420685, 139.162428, 25], [16, 35.421198, 139.162776, 49], [17, 35.422118, 139.163637, 50],
  [18, 35.423277, 139.165199, 19], [19, 35.424800, 139.166194, 18], [20, 35.426464, 139.166777, 350], [21, 35.427972, 139.166411, 315], [22, 35.428477, 139.165734, 310], [23, 35.429962, 139.164569, 330],
  [24, 35.432220, 139.163830, 22], [25, 35.432816, 139.164095, 2], [26, 35.434605, 139.163628, 324], [27, 35.436303, 139.162791, 282], [28, 35.436202, 139.162320, 257], [29, 35.437060, 139.162337, 350],
  [30, 35.437651, 139.162230, 4], [31, 35.439055, 139.163062, 41], [32, 35.439760, 139.163323, 359], [33, 35.440330, 139.163068, 321], [34, 35.442086, 139.162277, 11], [35, 35.442805, 139.162558, 14],
  [36, 35.443550, 139.162591, 359], [37, 35.444077, 139.162671, 9], [38, 35.445740, 139.162583, 353], [39, 35.446280, 139.162534, 330], [40, 35.447123, 139.161855, 332], [41, 35.448150, 139.161725, 345],
  [42, 35.449153, 139.161628, 348], [43, 35.449831, 139.160924, 2], [44, 35.450851, 139.161106, 29], [45, 35.452600, 139.162290, 18],
];
/** 槍沢の上のつづら折り（道のり 17.3〜19.5 km）の、岩のペンキの印 */
const PAINT: readonly At[] = [
  [36.332704, 137.659720, 260], [36.332872, 137.659493, 332], [36.333004, 137.659258, 256], [36.333141, 137.659229, 338], [36.333205, 137.659026, 25], [36.333308, 137.658788, 270],
  [36.333429, 137.658580, 351], [36.333509, 137.658232, 279], [36.333641, 137.657929, 31], [36.333853, 137.657801, 7], [36.334069, 137.657629, 290], [36.334134, 137.657295, 350],
  [36.334391, 137.657355, 33], [36.334532, 137.657056, 290], [36.334484, 137.656746, 289], [36.334663, 137.656558, 37], [36.334904, 137.656380, 296], [36.335146, 137.656221, 273],
  [36.335191, 137.655851, 274], [36.335194, 137.655491, 226], [36.335009, 137.655184, 251], [36.334798, 137.654910, 194], [36.334538, 137.654695, 260], [36.334712, 137.654397, 325],
  [36.334957, 137.654135, 305], [36.335056, 137.653775, 307], [36.335297, 137.653536, 339], [36.335512, 137.653335, 284], [36.335627, 137.652995, 315], [36.335709, 137.652608, 271],
  [36.335897, 137.652337, 322], [36.336151, 137.652089, 319], [36.336270, 137.651781, 299], [36.336545, 137.651590, 282], [36.336734, 137.651285, 275], [36.336737, 137.650895, 298],
  [36.336972, 137.650637, 330], [36.337228, 137.650422, 331], [36.337516, 137.650289, 356], [36.337812, 137.650281, 314], [36.337998, 137.649946, 293], [36.338101, 137.649607, 5],
  [36.338415, 137.649572, 358], [36.338684, 137.649360, 320], [36.338809, 137.649009, 291], [36.338978, 137.648670, 301], [36.339183, 137.648454, 257], [36.339317, 137.648282, 277],
  [36.339475, 137.648033, 351], [36.339600, 137.647806, 25], [36.339773, 137.647664, 21], [36.340071, 137.647771, 303], [36.340067, 137.647361, 278], [36.340024, 137.646999, 350],
  [36.340135, 137.646857, 220], [36.340357, 137.646812, 7], [36.340497, 137.646711, 244], [36.340404, 137.646456, 357], [36.340494, 137.646294, 293], [36.340768, 137.646249, 8],
  [36.341068, 137.646391, 40],
  // 大槍から槍の肩への道の、白い丸の印（あることは道案内の写真から、場所は推定）
  [36.3411285, 137.6470039, 273], [36.3410934, 137.6474806, 281], [36.3410344, 137.6478640, 281], [36.3409006, 137.6486263, 270], [36.3407046, 137.6491043, 280], [36.3405761, 137.6496353, 286], [36.3403458, 137.6500925, 276], [36.3402033, 137.6505750, 291], [36.3398942, 137.6509479, 336],
];

/** 岩稜の道のペンキの印：[始まり, 終わり, 間隔（m）, 岩場でない所にも]。あることは記録から */
const PAINT_RUNS: [a: [number, number], b: [number, number], gap: number, all?: boolean][] = [
  [[36.289160, 137.647641], [36.279120, 137.629570], 20, true], // 奥穂高岳〜西穂高岳
  [[36.288540, 137.649280], [36.281268, 137.658067], 14], // 吊尾根
  [[36.301860, 137.650820], [36.294790, 137.647650], 13], // 北穂高岳〜涸沢岳
  [[36.308550, 137.648950], [36.304700, 137.653100], 13], // 長谷川ピーク〜北穂高小屋
  [[36.277600, 137.651800], [36.280000, 137.656500], 14], // 重太郎新道
  [[36.334924, 137.740928], [36.334868, 137.736545], 45, true], // 一ノ沢：笠原沢〜胸突八丁
  [[36.321126, 137.739363], [36.322900, 137.738300], 22, true], // 前常念岳の下の大岩
  [[36.271989, 137.626094], [36.279120, 137.629570], 22, true], // 西穂独標の手前〜西穂高岳
];

/**
 * num 番号標識　low 背のない低いベンチ　log 半割りの丸太のベンチ　pillar 石の門柱　guide 案内板　fence 金網の柵　tap 蛇口
 * gabion 金網に石を詰めた護岸　wall 低い石積み　plank 渡し板　paint 岩のペンキの印（○ と ↑）
 * stick 石で囲んで立てた白木の棒と、小さな板　seat 背のない長い木のベンチ　desk 木の机
 * board 字の板（柱つき。hang は壁に掛けた、柱のない板）　mark 太い木の柱の名札　nobori のぼり　postbox 登山ポスト　sankaku 石で囲んだ三角点　logrow 土留めの丸太　cairn 石を積んだ塔の上に黒い鉄の柱と札　pylon 送電線の鉄塔（len は脚の間隔）　drum 円筒のトイレ　natural 自然石に板　cable 荷揚げケーブル（2 本の線）
 * gate 林道の門（灰色の柱 2 本と、黄色い帯の低い鉄の扉）　net 青緑の獣よけの網　trisign 三角形の大きな木の看板　depot 小屋へ運ぶ水の置き場
 * relief 岩に埋めた、横顔の浮き彫りの銅板（字は入れない）　falls 岩の壁を落ちる細い滝　statue 台の上の銅像　treetag マツの幹に付けた札　stake 赤い杭
 */
/** disc 杭に打った丸い木の番号札　letters 平たい岩に白いペンキの字　brace ハシゴの根元の丸太とワイヤー　pegs 岩に打ったコの字の鉄（h 本）　ring 岩の面の白い丸　blades 縦に薄く割れた岩の並び（道の両わき） */
/** 富士山（fujiroad.ts）：rope 鉄の杭と綱・鎖の 1 スパン　rail 鉄の手すり　ifence 傾いた鉄柵　crib 土留めの箱　steel 鋼の壁　steps 道を横切る段（len 幅・h 長さ・up 段の数）　pave 敷石　torii 鳥居（道をまたぐ）　koma 狛犬　lantern 石灯籠　boulder 大岩 */
/** 高尾（takaoroad.ts）：toro 朱の灯籠　jomon 浄心門　hashira 柱　fuda 木札の板塀　jizo 石像の列（up 段の数）　tako たこの像　tenchu 天狗をのせた石柱　tengu 天狗の像　osugi 大杉（len 幹の太さ、look red たこの足の根・white しめ縄）　tanuki たぬき
 * sekihi 石碑　sharin 石の玉の柱　ishimon 石の門　tamagaki 石の柵　ishigaki 低い石積み　kuruma 車止め　guard ガードレール　lamp 街灯　benchi 水色のベンチ　kirikabu 切り株のいす　koro 香炉　dai 丸い石積みの台　iwaya 岩の洞　kurosaku 黒い板塀　tobi 沢の飛び石（h 流れの幅）
 * yuka 木のデッキ（h 奥行き）　mokusaku 縦格子の木の柵　rokkaku 低い六角のベンチ　table 机とベンチ　kitsune 白いきつね */
export type TakaoBitKind = 'toro' | 'jomon' | 'hashira' | 'fuda' | 'jizo' | 'tako' | 'tenchu' | 'tengu' | 'osugi' | 'tanuki' | 'sekihi' | 'sharin' | 'ishimon' | 'tamagaki' | 'ishigaki' | 'kuruma' | 'guard' | 'lamp' | 'benchi' | 'kirikabu' | 'koro' | 'dai' | 'iwaya' | 'kurosaku' | 'tobi' | 'yuka' | 'mokusaku' | 'rokkaku' | 'table' | 'kitsune';
/** 千畳敷の看板・白木の標柱・丸太の鳥居・動物の形に見える岩（regions/kisokoma） */
export type KisoBitKind = 'senjo' | 'hyochu' | 'marutorii' | 'ottosei' | /** 字の読めない石碑・石を積んだ祠のあと */ 'sekihi' | 'hokoraato' | /** 宝剣岳（hoken.ts）：石を積んだ上に黒い板の碑・岩の間の祠・道の両わきの岩・頭の上に大岩のかぶさる所・岩に張ったロープ */ 'himon' | 'hokora' | 'wareme' | 'iwatunnel' | 'nawa';
/** 八ヶ岳（regions/akadake）：御柱・頭が金色の青い円柱・赤い板の祠・石の祠 */
export type AkaBitKind = 'onbashira' | 'iyasaka' | 'akahokora' | 'ishihokora' | /** 赤岳鉱泉の人工の氷の壁：up 0 足場だけ・1 薄い氷・2 厚い氷 */ 'koori';
export type RouteBitKind = TakaoBitKind | KisoBitKind | AkaBitKind | 'rope' | 'rail' | 'ifence' | 'crib' | 'steel' | 'steps' | 'pave' | 'torii' | 'koma' | 'lantern' | 'boulder' | 'disc' | 'letters' | 'brace' | 'pegs' | 'ring' | 'blades' | 'gate' | 'net' | 'trisign' | 'depot' | 'falls' | 'statue' | 'treetag' | 'relief' | 'stake' | 'stick' | 'seat' | 'desk' | 'board' | 'mark' | 'nobori' | 'postbox' | 'sankaku' | 'logrow' | 'cable' | 'num' | 'low' | 'log' | 'pillar' | 'guide' | 'fence' | 'tap' | 'gabion' | 'wall' | 'plank' | 'paint' | 'cairn' | 'pylon' | 'drum' | 'natural' | 'dial' | 'spring' | 'stump';
/** yaw は正面の向き（道の側）。長い物（len）は、正面に向かって横に長い */
export interface RouteBit { /** 板の下の、ルートの色の帯 */ band?: string; /** この小屋が開いている日だけ出す */ hut?: string; kind: RouteBitKind; x: number; z: number; yaw: number; len: number; text?: string; /** 壁に掛けた板（柱なし） */ hang?: boolean; /** 板の地の色 */ look?: BoardLook; /** 板の高さ（m）と、まん中の地面からの高さ */ h?: number; up?: number; /** ケーブル：両端の標高 */ y0?: number; y1?: number }
export type BoardLook = 'green' | 'brown' | 'wood' | 'white' | 'yellow' | 'red' | 'warn' | 'plate' | 'gray' | 'black' | 'log' | /** 丹沢の鹿柵の黒い網・花びらの形の碑 */ 'net' | 'flower' | /** えんじ色の注意板・焦げ茶に金の字・さびた金網 */ 'enji' | 'dark' | 'rust' | /** 白地に赤い字 */ 'akaji' | /** 青地に白い字 */ 'ao';

interface Def { hut?: string; /** 道の曲がりに沿って置く（on は道の上の距離） */ bend?: boolean; kind: RouteBitKind; at: At; /** 登りで右へ（負は左へ、m） */ off: number; /** 登りの先へ（m） */ on?: number; len?: number; text?: string; hang?: boolean; /** 正面を道の向きにそろえる（門柱・渡し板） */ along?: boolean; /** 正面の方位（度）。なければ道の側 */ face?: number; look?: BoardLook; h?: number; up?: number }
const DEFS: Record<string, Def[]> = {
  tanigawa: [
    // 肩の広場のケルン（位置は空中写真の影から推定）。上の矢羽は 5 枚
    { kind: 'cairn', at: [36.833202, 138.930376, 0], off: 0, len: 1.9, h: 2.5, face: 126 },
    // 小屋の北西の、クリーム色の円筒のトイレ 3 基（並びは推定。建て替えの工事の様子は作らない）
    ...[-2.1, 0, 2.1].map((on): Def => ({ kind: 'drum', at: [36.833109, 138.929599, 40], off: 0, on, len: 1.6, h: 2.8, face: 130 })),
    // 肩の小屋の入口の縦の木札、避難小屋の壁の字
    { kind: 'board', at: [36.8331, 138.9303, 0], off: -44.36, on: -6.16, len: 0.3, h: 1.6, up: 1.1, face: 56, look: 'wood', hang: true, text: '谷\n川\n岳\n肩\nの\n小\n屋' },
    { kind: 'board', at: [36.823223, 138.936072, 0], off: -2.33, on: 2.2, len: 2.1, h: 0.42, up: 1.7, face: 311.8, look: 'red', hang: true, text: '← ロープウェイ' },
    // 天神平駅の入口の上の茶色の札
    { kind: 'board', at: [36.81831, 138.95031, 0], off: -15.05, on: -13.5, len: 4.2, h: 0.62, up: 5.1, face: 180, look: 'brown', hang: true, text: '谷川岳ロープウェイ 天神平駅' },
    // 名前の白木の棒（石で囲む）
    { kind: 'stick', at: [36.827690, 138.933171, 316], off: -3, on: -1, len: 0.62, h: 0.16, up: 1.1, face: 100, look: 'wood', text: '天狗の留まり場' },
    { kind: 'stick', at: [36.830830, 138.930503, 355], off: 1.75, on: -1.5, len: 0.6, h: 0.16, up: 1.1, face: 215, look: 'wood', text: '天神ザンゲ' },
    { kind: 'stick', at: [36.831760, 138.933470, 265], off: -1.7, on: 1, len: 0.5, h: 0.16, up: 1.1, face: 40, look: 'wood', text: 'ザンゲ岩' },
    { kind: 'stick', at: [36.831283, 138.942078, 280], off: 1.6, len: 0.56, h: 0.16, up: 1.1, face: 100, look: 'wood', text: 'ラクダの背' },
    // ガレ沢のコル：三角の自然石に「巌剛新道」
    { kind: 'natural', at: [36.831440, 138.940930, 280], off: -1.9, len: 0.7, h: 1.15, face: 40, text: '巌剛新道' },
    // 西黒尾根：送電線の鉄塔（道は 4 本の脚のあいだを通る）と、白木の矢羽
    { kind: 'pylon', at: [36.838015, 138.958819, 268], off: 0, len: 6.4, h: 34, face: 178 },
    { kind: 'board', at: [36.835249, 138.951057, 233], off: 1.6, len: 0.95, h: 0.19, up: 1.55, face: 143, look: 'wood', text: '← 谷川岳山頂 3時間' },
    { kind: 'board', at: [36.835249, 138.951057, 233], off: 1.6, len: 0.8, h: 0.19, up: 1.3, face: 143, look: 'wood', hang: true, text: '土合 1時間 →' },
    // 田尻尾根の分かれの白い紙札、天神峠の分かれの黄色い地図の板
    { kind: 'board', at: [36.820339, 138.946780, 300], off: -2.4, on: -2.6, len: 0.42, h: 0.3, up: 1.05, face: 40, look: 'white', text: 'ロープウェイ\n10分' },
    { kind: 'board', at: [36.819974, 138.943985, 300], off: 2.2, on: -1.4, len: 0.8, h: 0.55, up: 1.15, face: 200, look: 'yellow', text: '谷川岳\n天神尾根コース' },
  ],
  tanzawa: [
    // 登山口：石の門柱と案内板、配水場の柵と蛇口
    { kind: 'pillar', at: [35.407915, 139.164866, 345], off: -3.1, along: true, text: '丹沢大山国定公園' }, { kind: 'pillar', at: [35.407915, 139.164866, 345], off: 3.1, along: true },
    { kind: 'guide', at: [35.407915, 139.164866, 345], off: 4.9, on: 0.8, len: 2, text: '登山道案内図' },
    { kind: 'fence', at: [35.409545, 139.163717, 11], off: -4.2, on: 3, len: 7 }, { kind: 'tap', at: [35.409545, 139.163717, 11], off: -3.1, on: -2 },
    // 雑事場ノ平の低いベンチ 2 台、駒止茶屋の上の両側
    { kind: 'low', at: [35.418070, 139.162262, 356], off: 2.9, on: -1.3 }, { kind: 'low', at: [35.418070, 139.162262, 356], off: 2.9, on: 1.3 },
    { kind: 'low', at: [35.428986, 139.165108, 332], off: 1.9 }, { kind: 'low', at: [35.428986, 139.165108, 332], off: -1.9, on: 0.6 },
    // 西山林道の門と、門の手前の杉林：丸太の土止めと、青緑の獣よけの網（2026 年 12 月の写真。網の続く長さと、道のどちら側かは推定）
    { kind: 'gate', at: [35.406321, 139.159396, 335], off: -2.27, len: 3.1, along: true },
    { kind: 'board', at: [35.406321, 139.159396, 335], off: 2.8, on: -2.3, len: 0.95, h: 0.2, up: 1.5, face: 262, text: '← 大倉バス停 20分' },
    { kind: 'trisign', at: [35.406321, 139.159396, 335], off: 3.95, on: 1.4, len: 2.6, face: 172, text: '丹沢大山国定公園' },
    ...Array.from({ length: 26 }, (_, i): Def => ({ kind: 'net', bend: true, at: [35.405700, 139.159800, 320], off: 1.75, on: -30 + i * 4, len: 4 })),
    ...Array.from({ length: 26 }, (_, i): Def => ({ kind: 'logrow', bend: true, at: [35.405700, 139.159800, 320], off: 1, on: -30 + i * 4, len: 3.9 })),
    // 二俣の手前の銅像と案内板、低いベンチ（位置は ±80 m の推定。像の姿は写さない）
    { kind: 'statue', at: [35.425236, 139.156281, 254], off: -2.9 }, { kind: 'board', at: [35.425236, 139.156281, 254], off: -2.8, on: 1.9, len: 1.1, h: 0.75, up: 1.15, look: 'wood', text: 'ご案内' }, { kind: 'low', at: [35.425236, 139.156281, 254], off: -2.6, on: -2.2 },
    // 西山林道の終点：小屋へ運ぶ水の置き場。うしろに白い案内の板
    { kind: 'depot', at: [35.432053, 139.149226, 281], off: -3.1, len: 5.2 },
    { kind: 'board', at: [35.432053, 139.149226, 281], off: -4.3, len: 1.7, h: 0.95, up: 1.75, look: 'white', text: '鍋割山荘へ運ぶ水です\nご協力をお願いします' },
    // ミズヒ沢の先、右わきの岩の壁を落ちる細い滝（位置は推定）
    { kind: 'falls', at: [35.431735, 139.148735, 217], off: 5.4, len: 4.4, h: 1.9 },
    // 後沢乗越の赤い杭と、その上のマツの幹の黄色い札
    { kind: 'stake', at: [35.430862, 139.143700, 5], off: 1.8, on: -0.6 }, { kind: 'treetag', at: [35.431119, 139.143619, 5], off: -1.7, face: 185, text: '分岐に注意' },
    // 鍋割山荘の入口の右の、縦の木札
    { kind: 'board', at: [35.44388, 139.14155, 0], off: 3.72, on: -2.44, len: 0.3, h: 1.4, up: 0.45, face: 223, look: 'wood', hang: true, text: '鍋\n割\n山\n荘' },
    // 鍋割山の北の道標の左右：木の説明の板と、赤と黄の注意の札
    { kind: 'board', at: [35.444289, 139.141820, 43], off: 1.75, on: -1.7, len: 0.95, h: 0.62, up: 1.2, face: 250, look: 'wood', text: '鍋割山' },
    { kind: 'board', at: [35.444289, 139.141820, 43], off: 1.75, on: 1.5, len: 0.42, h: 0.56, up: 1.25, face: 250, look: 'warn', text: '注意' },
    // 小丸の休み場：丸太の土止めの上に、低い板の台 2 つ。小丸尾根の分かれの注意の板
    { kind: 'logrow', at: [35.444790, 139.150536, 86], off: -1.35, len: 4.4, face: 176 }, { kind: 'low', at: [35.444790, 139.150536, 86], off: -2.2, on: -1.15 }, { kind: 'low', at: [35.444790, 139.150536, 86], off: -2.2, on: 1.15 },
    { kind: 'board', at: [35.445042, 139.154593, 61], off: 2.1, on: 1.6, len: 1, h: 0.66, up: 1.45, face: 275, look: 'warn', text: 'ご注意！\n小丸尾根方面は\n遭難の多い道です' },
  ],
  alps: [
    // 焼岳の上高地側の登山口：丸太の柱の、赤茶の大きな案内板（あることは記録の写真。字は写さず、どちら側かは推定）
    { kind: 'board', at: [36.239850, 137.617350, 235], off: 2.6, len: 1.7, h: 1.05, up: 1.55, look: 'brown', text: '焼岳登山口\nこの先 ハシゴと岩場' },
    // 表銀座と東鎌尾根：切通岩の銅のレリーフ、赤岩岳の小さい札、つづら折りの上の平場の札、水俣乗越の丸太のベンチ（物は確か。位置は ±40 m、赤岩岳は ±150 m の推定）
    { kind: 'relief', at: [36.368123, 137.702749, 222], off: -1.95, len: 1.5, h: 1.75, face: 322 },
    { kind: 'board', at: [36.346591, 137.685384, 180], off: 1.4, len: 0.5, h: 0.17, up: 0.85, face: 60, look: 'wood', text: '赤岩岳' },
    { kind: 'board', at: [36.337480, 137.662246, 90], off: -1.5, len: 0.85, h: 0.19, up: 1.2, face: 200, look: 'wood', text: '← ヒュッテ大槍 40分' },
    { kind: 'log', at: [36.336875, 137.670150, 97], off: -1.75, on: -2.6 }, { kind: 'log', at: [36.336875, 137.670150, 97], off: -1.75, on: 0.2 },
    // 東鎌尾根：細い尾根の両わきの、丸太の土留め
    ...[-1, 1].flatMap((s) => [...[0, 4, 8, 12, 16].map((on): Def => ({ kind: 'logrow', bend: true, at: [36.337263, 137.665602, 82], off: s * 0.95, on: -on - 2, len: 3.9 })), { kind: 'logrow', bend: true, at: [36.337462, 137.666039, 23], off: s * 0.95, on: 2.4, len: 3.9 } as Def]),
    // 二ノ俣橋の先：川の側に、金網へ石を詰めた護岸 約 30 m
    ...[-13.5, -10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5, 13.5].map((on): Def => ({ kind: 'gabion', at: [36.315886, 137.693993, 260], off: -1.75, on, len: 3 })),
    // 槍沢ロッヂの下：低い石積みの平らな広場と、丸太のベンチ
    { kind: 'log', at: [36.318227, 137.683238, 305], off: -4.3, on: -1.6 }, { kind: 'log', at: [36.318227, 137.683238, 305], off: -4.3, on: 1.6 },
    { kind: 'wall', at: [36.318227, 137.683238, 305], off: -5.4, on: 0, len: 7.6 },
    // 中房温泉の登山口：太い木の柱の名札と、右に登山ポスト
    { kind: 'mark', at: [36.392770, 137.747140, 270], off: 1.9, on: 1.5, face: 90, text: '燕岳登山口\n1462M' }, { kind: 'postbox', at: [36.392770, 137.747140, 270], off: 3, on: 1.7, len: 0.6, face: 100, text: '登山ポスト' },
    // 第一ベンチの北側の水場、合戦小屋の手前の「あと 10 分・5 分」（位置は推定）
    { kind: 'board', at: [36.391240, 137.742644, 220], off: 2.3, on: -4.6, len: 0.5, h: 0.26, up: 1, look: 'wood', text: '水場' },
    { kind: 'board', at: [36.391523, 137.727397, 318], off: 1.6, len: 0.62, h: 0.34, up: 1.05, face: 150, look: 'white', text: '合戦小屋まで\nあと10分' },
    { kind: 'board', at: [36.392697, 137.727147, 344], off: 1.6, len: 0.62, h: 0.34, up: 1.05, face: 178, look: 'white', text: '合戦小屋まで\nあと5分' },
    // 合戦小屋の前：緑の案内の板と、青いのぼり
    { kind: 'board', at: [36.393574, 137.726924, 0], off: 7.4, on: 2.9, face: 38, len: 1.9, h: 1.1, up: 1.45, look: 'green', text: '中房温泉 3.8KM 下り約2.5時間\n合戦小屋 2350米\n燕山荘 1.7KM 上り約1.5時間' },
    { kind: 'nobori', at: [36.393574, 137.726924, 0], off: 6.1, on: 3.4, face: 38, text: 'うどん', hut: '合戦小屋' },
    // 合戦沢ノ頭：石で囲んだ三角点（2488 m）
    { kind: 'sankaku', at: [36.395371, 137.725384, 291], off: 2.3 },
    // 燕山荘のテント場：段の土留めの丸太（空中写真の濃い線）
    ...([[2.5, 17, 11.5, 16], [2, 11.8, 6.5, 3], [3, 10.1, 7, 0], [2.8, 7.9, 7, -8], [2, 4.9, 4.5, 10], [1.2, 1.3, 3.8, 0]] as const).map(([off, on, len, face]): Def => ({ kind: 'logrow', at: [36.40016, 137.71544, 0], off, on, len, face })),
    // 燕岳の山頂の下の分かれ道の右わき（登り）の土留め
    { kind: 'logrow', at: [36.406013, 137.712773, 326], off: 2.2, on: 0.4, len: 2, face: 150 }, { kind: 'logrow', at: [36.406013, 137.712773, 326], off: 2.3, on: 2.4, len: 1.8, face: 142 },
    // 横尾〜涸沢：地名の小さな板（並ぶ順は 2026 年 6 月の記録、位置は撮影時刻を歩いた時間で割ったもので ±80 m）
    { kind: 'board', at: [36.301542, 137.691484, 353], off: 1.55, on: 0.9, len: 0.62, h: 0.17, up: 1.15, face: 215, text: '岩小屋跡' },
    ...([[36.305926, 137.688328, 276, '製材所跡'], [36.306693, 137.686352, 272, '2のガリー'], [36.307149, 137.683463, 288, '3のガリー'], [36.305983, 137.673036, 253, '屏風沢'], [36.303705, 137.671262, 180, '青ガレ'], [36.299838, 137.670605, 195, 'ヒシ岩']] as const)
      .map(([lat, lon, az, text]): Def => ({ kind: 'board', at: [lat, lon, az], off: text === '青ガレ' ? 1.9 : 1.35, len: 0.5, h: 0.17, up: 0.82, face: az + 212, text })),
    { kind: 'stick', at: [36.298345, 137.670690, 205], off: 2.2, len: 0.46, h: 0.16, up: 1.05, face: 40, look: 'wood', text: 'Sガレ' },
    // 南稜：クロユリスラブ、ハシゴの下、標高 3000 m（1 m 標高で 2,998 m）の板と、ペンキの印
    { kind: 'board', at: [36.298800, 137.658935, 310], off: -2.4, len: 0.8, h: 0.17, up: 0.75, face: 100, look: 'wood', text: 'クロユリスラブ' },
    { kind: 'board', at: [36.299323, 137.655823, 205], off: 1.15, on: 1.6, len: 0.72, h: 0.17, up: 1, face: 50, look: 'wood', text: '南稜ハシゴ場' },
    { kind: 'stick', at: [36.301165, 137.653713, 272], off: 1.25, len: 0.5, h: 0.17, up: 0.8, face: 120, look: 'wood', text: '標高3000m' },
    ...([[36.298870, 137.658900, 20, -4.1, '↑'], [36.298985, 137.658880, 10, 4.5, '○'], [36.299599, 137.656247, 320, 1.15, '○'], [36.299642, 137.656122, 280, 1.15, '↑'], [36.299544, 137.656006, 220, 1.15, '○'], [36.299466, 137.655908, 230, 1.15, '↑'],
      [36.299420, 137.655865, 205, -1.1, '○'], [36.300525, 137.654266, 310, 1.15, '↑'], [36.300606, 137.654167, 320, -1.1, '○'], [36.301186, 137.653574, 290, 1.2, '↑']] as const)
      .map(([lat, lon, az, off, text]): Def => ({ kind: 'paint', at: [lat, lon, az], off, len: 0.5, face: az + 180 + (off > 0 ? 30 : -30), text })),
    // 北穂高小屋の前の砂利のテラス：長い白木のベンチ 2 台と机、入口の右の縦の木札（2021 年 8 月の写真。位置は推定）
    { kind: 'seat', at: [36.30375, 137.65275, 0], off: 10.8, on: 10.4, len: 3.4, face: 235 }, { kind: 'seat', at: [36.30375, 137.65275, 0], off: 13.6, on: 6.5, len: 3.4, face: 235 },
    { kind: 'desk', at: [36.30375, 137.65275, 0], off: 10.6, on: 7.3, len: 1.8, face: 235 },
    { kind: 'board', at: [36.30375, 137.65275, 0], off: 5.86, on: 8.74, len: 0.24, h: 1.15, up: 1.5, face: 55, look: 'wood', hang: true, text: '北\n穂\n高\n小\n屋' },
    // 岳沢の道：登山口の 10 番から小屋の手前の 1 番へ減っていく、丸い木の番号札（記録の文。7 番は風穴。ほかは 10・7・1 番の間を等間隔に割った推定）
    ...([[10, 36.255680, 137.638920, 43], [9, 36.258177, 137.640388, 19], [8, 36.260498, 137.642447, 23], [7, 36.262657, 137.643291, 36], [6, 36.264069, 137.643562, 3],
      [5, 36.265411, 137.643330, 10], [4, 36.266827, 137.644117, 1], [3, 36.268427, 137.644241, 6], [2, 36.269915, 137.644658, 32], [1, 36.271536, 137.644570, 13]] as const)
      .map(([n, lat, lon, az]): Def => ({ kind: 'disc', at: [lat, lon, az], off: 1.3, len: 0.24, face: az + 215, text: String(n) })),
    { kind: 'board', at: [36.255632, 137.638860, 43], off: -1.9, on: 1.5, len: 1.1, h: 0.42, up: 1.3, face: 200, look: 'wood', text: '岳沢・天狗のコル\n7km 5時間' },
    { kind: 'board', at: [36.262661, 137.643316, 36], off: -3.05, on: -0.25, len: 0.62, h: 0.36, up: 0.85, face: 190, look: 'white', text: '岳沢名所\n天然クーラー 風穴' },
    // 重太郎新道：平たい岩に白いペンキの字（あることは記録、置いた岩と向きは推定）
    { kind: 'letters', at: [36.279712, 137.656342, 276], off: 2, len: 1.5, face: 186, text: '雷鳥広場' }, { kind: 'letters', at: [36.278434, 137.654433, 55], off: 1.9, len: 1.7, face: 325, text: '岳沢パノラマ' },
    { kind: 'letters', at: [36.278021, 137.652302, 94], off: 2.4, len: 1.7, face: 4, text: 'カモシカの立場' }, { kind: 'stick', at: [36.279712, 137.656342, 276], off: 2.2, on: 1.5, len: 0.4, h: 0.15, up: 0.6, face: 186, look: 'wood', text: '2750m' },
    // 長いハシゴの根元：丸太とワイヤーの補強
    { kind: 'brace', at: [36.277681, 137.652082, 48], off: 0, on: -0.4, len: 1.7, face: 228 },
    // 大キレットの飛騨泣きと、涸沢岳のチムニー：岩に打った足場の鉄（数と場所は推定）
    { kind: 'pegs', at: [36.306640, 137.650571, 160], off: 0, len: 4, h: 6 }, { kind: 'pegs', at: [36.306395, 137.650689, 162], off: 0, len: 3.4, h: 5 }, { kind: 'pegs', at: [36.296740, 137.646850, 194], off: 0, len: 4, h: 6 },
    // 奥穂高岳からジャンダルムへ向かう所：灰色の板に注意書き、赤茶の柱
    { kind: 'board', at: [36.288941, 137.647309, 251], off: 1.8, len: 1.0, h: 0.5, up: 1.05, face: 45, look: 'gray', text: '奥穂高岳⇔西穂高岳\n一般登山道では\nありません' },
    // 馬の背：縦に薄く割れた灰緑の岩が、刃のように並ぶ（鎖はない）。1 枚ずつの形は推定
    ...([[36.288316, 137.645802, 262], [36.288311, 137.645758, 263], [36.288307, 137.645711, 263], [36.288302, 137.645663, 263], [36.288299, 137.645616, 258], [36.288288, 137.645571, 250], [36.288274, 137.645529, 247], [36.288260, 137.645487, 247]] as const).map(([lat, lon, az]): Def => ({ kind: 'blades', at: [lat, lon, az], off: 0, len: 4.3 })),
    // 間ノ岳：赤茶の四角い大岩に、白いペンキの丸が 1 つ
    { kind: 'ring', at: [36.281531, 137.633611, 255], off: 1.12, on: -0.45, len: 0.5, up: 1.25, face: 170 },
    // 涸沢ヒュッテ：石段の上のテント場への矢羽、宿泊受付の札
    { kind: 'board', at: [36.293889, 137.662988, 329], off: 1.5, on: -0.6, len: 0.62, h: 0.2, up: 1.5, face: 330, look: 'black', text: '← テント場' }, { kind: 'board', at: [36.293889, 137.662988, 329], off: -1.9, on: -4.2, len: 0.56, h: 0.2, up: 1.4, face: 335, look: 'black', text: '宿泊受付 →' },
    // 三股の登山口：届け箱と、白い決まりの板。沢を渡って登り始めた所の力水（白い管）と、立ち枯れの根株
    { kind: 'mark', at: [36.303409, 137.757132, 49], off: 2.6, on: -4, face: 60, text: '三股登山口' }, { kind: 'postbox', at: [36.303409, 137.757132, 49], off: 2.6, on: -5.4, len: 0.6, face: 135, text: '登山届' },
    { kind: 'board', at: [36.303409, 137.757132, 49], off: 2.8, on: -8.2, len: 2, h: 1, up: 1.45, face: 100, look: 'white', text: '登山のきまり\nごみは持ち帰る\n道を外れない\n動植物を採らない' },
    { kind: 'spring', at: [36.301187, 137.750929, 294], off: 1.9, len: 1 }, { kind: 'board', at: [36.301187, 137.750929, 294], off: 1.9, on: 1.7, len: 0.42, h: 0.28, up: 0.75, look: 'white', text: '力水' },
    { kind: 'stump', at: [36.301574, 137.750211, 285], off: 1.9, len: 1 },
    // まめうち平のベンチ、標高 2000 m の板、上の 2 つのベンチ（場所は記録の写真の座標。2 つ目は標識の距離と標高から）
    { kind: 'log', at: [36.297790, 137.742317, 182], off: 2.6, on: -1.4 }, { kind: 'log', at: [36.297790, 137.742317, 182], off: 2.6, on: 1.4 }, { kind: 'log', at: [36.297790, 137.742317, 182], off: -2.4, on: 2 },
    { kind: 'stick', at: [36.293570, 137.738587, 210], off: 1.4, len: 0.46, h: 0.16, up: 1, look: 'wood', text: '標高2000m' },
    { kind: 'log', at: [36.290240, 137.731028, 290], off: 1.9, on: 3.2 }, { kind: 'seat', at: [36.288664, 137.729897, 232], off: 1.7, on: 2.4, len: 2.2 },
    // 一ノ沢：烏帽子沢の札、胸突八丁の桟橋の手前の注意の板
    { kind: 'board', at: [36.335385, 137.749946, 284], off: 1.7, on: 7.5, len: 0.9, h: 0.5, up: 1.15, face: 130, look: 'wood', text: '烏帽子沢\n常念小屋 2.9km\n登山口 2.8km' },
    { kind: 'board', at: [36.334800, 137.734650, 270], off: 1.4, len: 0.62, h: 0.46, up: 1.05, face: 110, look: 'warn', text: '滑落注意\n足もとに\n気をつけて' },
    // 蝶ヶ岳：瞑想の丘の丸い石の方位盤と、北の尾根のケルン（方位盤は写真の座標。ケルンは並びも大きさも推定）
    { kind: 'dial', at: [36.289609, 137.724850, 345], off: -4.4, len: 1.1 },
    ...([[36.290497, 137.724316, 326, -3.2, 1.2], [36.291020, 137.723760, 330, 2.6, 0.9], [36.291951, 137.723143, 355, -2.8, 1.1], [36.292560, 137.722900, 330, -3, 0.8], [36.293205, 137.721986, 306, 2.4, 1]] as const).map(([lat, lon, az, off, h]): Def => ({ kind: 'cairn', at: [lat, lon, az], off, len: h * 1.15, h })),
    // 東天井岳の手前の鞍部：風をよける低い石の囲い（場所は推定）
    ...([[-7.2, 0, 90], [-5.6, 1.7, 0], [-5.6, -1.7, 180]] as const).map(([off, on, face]): Def => ({ kind: 'wall', at: [36.350910, 137.720630, 0], off, on, len: 3, face })),
    // 新穂高〜わさび平：お助け風穴（道の右の土手の石のすき間。±150 m の推定）、笠新道の登り口の水場と案内板
    { kind: 'wall', at: [36.296552, 137.575713, 74], off: 2.45, len: 2.6 }, { kind: 'board', at: [36.296552, 137.575713, 74], off: 2.7, on: 2.1, len: 0.62, h: 0.34, up: 0.95, look: 'wood', text: 'お助け風穴\n天然の涼しい風' },
    { kind: 'spring', at: [36.306459, 137.589032, 52], off: -3.2, on: -3.4, len: 1 }, { kind: 'board', at: [36.306459, 137.589032, 52], off: -3.2, on: -5, len: 0.42, h: 0.26, up: 0.8, look: 'wood', text: '水場' },
    { kind: 'guide', at: [36.306459, 137.589032, 52], off: -3.7, on: 3, len: 1.8, text: '笠新道案内図' },
    // 小池新道：登り口の次の秩父沢の札、熊の踊り場、シシウドヶ原の丸太のベンチ（形と細かい位置は推定）
    { kind: 'board', at: [36.330104, 137.593519, 39], off: 2.1, on: 9.5, len: 0.9, h: 0.4, up: 1.15, face: 210, look: 'wood', text: '鏡平 2時間半\nわさび平 1時間' },
    { kind: 'stick', at: [36.342965, 137.600247, 15], off: 1.6, len: 0.6, h: 0.17, up: 1, face: 200, look: 'wood', text: '熊の踊り場' },
    { kind: 'log', at: [36.341386, 137.594831, 341], off: 4, on: -2.3, face: 341 }, { kind: 'log', at: [36.341386, 137.594831, 341], off: 3.2, on: 2.1, face: 161 }, { kind: 'log', at: [36.341386, 137.594831, 341], off: -2.6, on: 2, face: 161 },
    // 鏡池のデッキの手前の札、弓折乗越の低いベンチ 2 台
    { kind: 'board', at: [36.345245, 137.603337, 0], off: -4.6, on: 5.2, len: 0.5, h: 0.2, up: 1.05, face: 60, look: 'black', text: '鏡池' },
    { kind: 'low', at: [36.35117, 137.59728, 271], off: -4.6, on: 2.4, face: 0 }, { kind: 'low', at: [36.35117, 137.59728, 271], off: -7, on: 6, face: 10 },
    // 樅沢岳から西鎌尾根へ下った所の「くろゆりベンチ」（物は記録から、位置は推定）
    { kind: 'log', at: [36.366471, 137.6096, 303], off: -2, on: -1 }, { kind: 'board', at: [36.366471, 137.6096, 303], off: -2, on: 1.2, len: 0.86, h: 0.34, up: 1, look: 'wood', text: '← くろゆりベンチ →\n双六小屋　槍ヶ岳' },
    // 西穂の岩稜：ピラミッドピーク（8 峰）の札と、岩に白い字の峰の番号
    { kind: 'stick', at: [36.275914, 137.626901, 29], off: -1.3, on: 0.6, len: 0.72, h: 0.17, up: 1, face: 160, look: 'brown', text: 'ピラミッドピーク' },
    { kind: 'letters', at: [36.275914, 137.626901, 29], off: -1.5, on: -2, len: 0.8, face: 150, text: '8峰' }, { kind: 'letters', at: [36.277208, 137.628241, 335], off: 1.5, on: -0.5, len: 0.8, face: 245, text: '7峰' },
    // 赤沢の押し出し：えぐれた所の渡し板
    { kind: 'plank', at: [36.320738, 137.679333, 349], off: 0, len: 3.4, along: true },
  ],
};
/** 荷揚げケーブル（合戦小屋の北の平らな所 → 有明荘の側）。第一・第二ベンチの間で道の上を越える。線の向きと高さは推定：両端の標高をまっすぐ結ぶと、どこも地面より 8 m 以上高い */
const CABLE = { from: [36.39383, 137.72689], over: [36.390876, 137.741656], y0: 2390, y1: 1734, len: 1880, step: 58.75 } as const;
/** 燕山荘のテント場の土留め（テントを張らない所） */
export const onLogRow = (t: Terrain, x: number, z: number, m = 1.3) => t.region.id === 'alps' && DEFS.alps.some((q) => {
  if (q.kind !== 'logrow') return false;
  const p = besideXZ(t.meta, q.at, q.off, q.on), a = ((q.face ?? 0) * Math.PI) / 180, dx = x - p.x, dz = z - p.z;
  return Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < q.len! / 2 + 0.6 && Math.abs(dx * Math.sin(a) - dz * Math.cos(a)) < m;
});
/** 道のわきの、平らな広場：道の点、登りで右へ off・先へ on（m）、横と縦の広さの半分、道の点の地面からの高さ（どれも推定） */
export const ROUTE_YARDS: { region: string; at: At; off: number; on: number; hw: number; hd: number; dy: number; /** 先へ 1 m で上がる高さ */ g?: number }[] = [
  // 雑事場ノ平のベンチの所
  { region: 'tanzawa', at: [35.418070, 139.162262, 356], off: 2.8, on: 0, hw: 1.3, hd: 2.7, dy: -0.35 },
  // 槍沢ロッヂの下の、低い石積みの広場（谷側へ張り出す）
  { region: 'alps', at: [36.318227, 137.683238, 305], off: -3.4, on: 0, hw: 1.8, hd: 3.6, dy: -0.3 },
  // 水俣乗越と、つづら折りの上の平場
  { region: 'alps', at: [36.336875, 137.670150, 97], off: 0, on: -1, hw: 2.3, hd: 4, dy: 0 },
  { region: 'alps', at: [36.337480, 137.662246, 90], off: 0, on: 0, hw: 2, hd: 3, dy: 0 },
  // 燕山荘のテント場：北へゆるく下る段（空中写真の白い砂地。高さと傾きは推定）
  { region: 'alps', at: [36.40016, 137.71544, 0], off: 3.4, on: 9, hw: 5.2, hd: 10, dy: -3, g: -0.2 },
];
type Meta = { lonW: number; latN: number; mLon: number; mLat: number };
/** 道の点から、登りで右へ off・先へ on（m）の所 */
export function besideXZ(m: Meta, at: At, off: number, on = 0) {
  const a = (at[2] * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a);
  return { x: (at[1] - m.lonW) * m.mLon + dx * on - dz * off, z: (m.latN - at[0]) * m.mLat + dz * on + dx * off, dx, dz };
}

/** 人が通れない物の、横と奥行きの半分（m） */
export function bitSolid(q: RouteBit): [hw: number, hd: number] | null {
  switch (q.kind) {
    case 'num': case 'nobori': return [0.08, 0.08];
    case 'mark': return [0.16, 0.16];
    case 'rope': return null;
    case 'postbox': return [0.32, 0.24];
    case 'sankaku': return [0.55, 0.55];
    case 'cairn': return [q.len / 2, q.len / 2];
    case 'drum': return [q.len / 2, q.len / 2];
    case 'natural': return [q.len / 2, 0.25];
    case 'dial': return [0.6, 0.6];
    case 'spring': return [0.5, 0.35];
    case 'stump': return [0.55, 0.5];
    case 'board': return [q.len / 2 + 0.05, 0.08];
    case 'stick': return [0.4, 0.4];
    case 'seat': return [q.len / 2, 0.2];
    case 'desk': return [q.len / 2, 0.45];
    case 'low': return [0.8, 0.2];
    case 'log': return [q.len / 2, 0.24];
    case 'pillar': return [0.24, 0.24];
    case 'guide': return [q.len / 2 + 0.1, 0.12];
    case 'fence': return [q.len / 2, 0.06];
    case 'tap': return [0.35, 0.3];
    case 'gabion': return [q.len / 2, 0.45];
    case 'wall': return [q.len / 2, 0.3];
    case 'gate': return [q.len / 2 + 0.1, 0.12];
    case 'net': return [q.len / 2, 0.06];
    case 'trisign': return [q.len / 2, 0.15];
    case 'depot': return [q.len / 2, 0.6];
    case 'falls': return [q.len / 2 + 0.3, 0.7];
    case 'statue': return [0.5, 0.5];
    case 'relief': return [q.len / 2, 0.55];
    case 'treetag': return [0.2, 0.2];
    case 'rail': if (q.look === 'white') return null; return [q.len / 2, 0.12]; // 銀色の手すり（高尾の石段のわき）は、歩く幅の中にあるので当たらない
    case 'ifence': return [q.len / 2, 0.12];
    case 'crib': case 'steel': return [q.len / 2, 0.45];
    case 'koma': return [0.4, 0.55];
    case 'lantern': return [0.3, 0.3];
    case 'boulder': return [q.len * 0.4, q.len * 0.4];
    case 'stake': case 'disc': return [0.05, 0.05];
    case 'letters': return [q.len / 2, 0.45];
    case 'koori': return [q.len / 2 + 0.6, 4];
    case 'onbashira': return [q.len / 2 + 0.05, q.len / 2 + 0.05];
    case 'iyasaka': return [q.len / 2 + 0.05, q.len / 2 + 0.05];
    case 'akahokora': case 'ishihokora': return [q.len * 0.58, q.len * 0.5];
    default: return takaoSolid(q) ?? hokenSolid(q) ?? null;
  }
}

/** 山域の小物をまとめて作る（addLandmarks から） */
/** 道の曲がりに沿って置く（護岸）：道の上を on だけ進んだ所の、わき off */
function along(t: Terrain, q: Def) {
  const c = besideXZ(t.meta, q.at, 0), h = nearestTrail(t, c.x, c.z), P = h.trail.pts;
  const at = (s: number) => { const i = Math.max(1, P.findIndex((p) => p.s >= s)), a = P[i - 1], b = P[i], f = (s - a.s) / (b.s - a.s || 1); return [a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f]; };
  const up = P[P.length - 1].y > P[0].y ? 1 : -1, s = h.pt.s + (q.on ?? 0) * up, m = at(s), a = at(s - 1.5 * up), b = at(s + 1.5 * up), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
  return { x: m[0] - dz * q.off, z: m[1] + dx * q.off, dx, dz };
}
export function routeBits(t: Terrain): RouteBit[] {
  const out: RouteBit[] = [], R = t.region.id;
  if (R === 'fuji') return fujiBits(t);
  if (R === 'takao') return takaoBits(t);
  for (const q of placeKit(t)) out.push(...q.bits);
  if (R === 'tanigawa') out.push(...ichinokuraBits(t));
  const free = (x: number, z: number) => !t.huts.some((h) => insideHut(h, x, z, 0.6)) && !bldsNear(t, x, z, 1).some((h) => insideHut(h, x, z, 0.6));
  for (const q of DEFS[R] ?? []) {
    const p = q.kind === 'gabion' || q.bend ? along(t, q) : besideXZ(t.meta, q.at, q.off, q.on);
    // 正面：道の側。along は登ってくる人の側
    const f = q.face !== undefined ? [Math.sin((q.face * Math.PI) / 180), -Math.cos((q.face * Math.PI) / 180)] : q.along ? [-p.dx, -p.dz] : q.off > 0 ? [p.dz, -p.dx] : [-p.dz, p.dx];
    out.push({ kind: q.kind, x: p.x, z: p.z, yaw: Math.atan2(f[0], f[1]), len: q.len ?? 1.8, text: q.text, look: q.look, h: q.h, up: q.up, hang: q.hang, hut: q.hut });
  }
  if (R === 'alps') {
    const a = besideXZ(t.meta, [...CABLE.from, 0], 0), b = besideXZ(t.meta, [...CABLE.over, 0], 0), l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, y = (d: number) => CABLE.y0 + ((CABLE.y1 - CABLE.y0) * d) / l;
    // 正面は線に直角。右の端が谷の側
    for (let d = 0; d < CABLE.len - 1; d += CABLE.step) out.push({ kind: 'cable', x: a.x + dx * (d + CABLE.step / 2), z: a.z + dz * (d + CABLE.step / 2), yaw: Math.atan2(-dz, dx), len: CABLE.step, y0: y(d), y1: y(d + CABLE.step), text: d ? undefined : 'end' });
  }
  // 番号標識：道のはし。右（登り）がふさがっていれば左へ。登ってくる人の方へ少し向ける
  if (R === 'tanzawa') for (const [n, lat, lon, az] of NUMBERS) {
    let best: RouteBit | null = null, bs = -Infinity;
    for (const side of [1, -1]) for (const off of [1.5, 1.9, 2.4, 3, 3.6]) {
      const p = besideXZ(t.meta, [lat, lon, az], side * off), d = trailDistAt(t, p.x, p.z);
      const near = out.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 1.4) || t.bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.len / 2 + 1);
      const drop = Math.abs(heightBase(t, p.x, p.z) - heightBase(t, p.x + p.dz * side * off, p.z - p.dx * side * off));
      const s = (free(p.x, p.z) ? 0 : -9) - (near ? 5 : 0) - (d < 1.35 || (nearestTrail(t, p.x, p.z).trail.kind !== 'path' && d < 2.6) ? 6 : 0) - off - drop * 0.8 - (side < 0 ? 0.3 : 0);
      if (s > bs) { bs = s; best = { kind: 'num', x: p.x, z: p.z, yaw: Math.atan2(-p.dx + side * p.dz * 0.7, -p.dz - side * p.dx * 0.7), len: 0.4, text: String(n) }; }
    }
    out.push(best!);
  }
  // ペンキの印：道のわきの岩に、左右かわるがわる
  if (R === 'alps') PAINT.forEach((q, i) => {
    const side = i % 2 ? 1 : -1, p = besideXZ(t.meta, q, side * 1.15);
    // 4 つに 1 つは、下りてくる人に見える向き（○ だけ）
    const f = i % 4 === 3 ? -1 : 1;
    if (free(p.x, p.z) && trailDistAt(t, p.x, p.z) > 0.8) out.push({ kind: 'paint', x: p.x, z: p.z, yaw: Math.atan2(-p.dx * f + side * p.dz * 0.5, -p.dz * f - side * p.dx * 0.5), len: 0.5, text: f > 0 && i % 3 === 1 ? '↑' : '○' });
  });
  // 岩稜のペンキの印：岩場の道のわきに、○ と ↑ を同じくらいの間隔で（間隔は推定）
  if (R === 'alps') for (const [a, b, gap, all] of PAINT_RUNS) {
    const A = besideXZ(t.meta, [...a, 0], 0), B = besideXZ(t.meta, [...b, 0], 0), h = nearestTrail(t, A.x, A.z), P = h.trail.pts;
    let e = 0; P.forEach((p, i) => { if (Math.hypot(p.x - B.x, p.z - B.z) < Math.hypot(P[e].x - B.x, P[e].z - B.z)) e = i; });
    const d = e > h.index ? 1 : -1;
    for (let i = h.index + d, last = P[h.index].s, k = 0; i !== e; i += d) {
      const p = P[i], q = P[i + d];
      if (Math.abs(p.s - last) < gap || p.feat || !(all || p.chain || p.rock)) continue;
      const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / l, dz = (q.z - p.z) / l;
      const side = k % 2 ? 1 : -1, x = p.x - dz * side * 1.15, z = p.z + dx * side * 1.15;
      last = p.s; k++;
      if (Math.abs(heightBase(t, x, z) - p.y) > 1.1 || trailDistAt(t, x, z) < 0.8 || !free(x, z) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 1.6)) continue;
      const f = k % 4 === 3 ? -1 : 1;
      out.push({ kind: 'paint', x, z, yaw: Math.atan2(-dx * f + side * dz * 0.5, -dz * f - side * dx * 0.5), len: 0.5, text: f > 0 && k % 3 === 1 ? '↑' : '○' });
    }
  }
  return out;
}
