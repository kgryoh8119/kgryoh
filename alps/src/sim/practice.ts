// 練習の山（高尾・陣馬、丹沢、谷川岳）の中身：山頂・小屋・登山口・峠・コース・難所と設備。
// 調べた結果と出典は data/sources/regions/<山域>.json（台帳）。ここはその中からゲームで使うものだけを書く。
// 座標は緯度・経度で持ち、地形を作るときに登山道の上へ寄せる（regionplaces.ts）
import type { Course, PeakDef } from './mountains.ts';
import type { HutInfo } from './huts.ts';
import type { Spot } from './features.ts';
import type { ZoneDef } from './zones.ts';
import type { PlaceKind } from './terrain.ts';
import type { RegionId } from './regions.ts';
import { FUJI } from './fuji.ts';
import { kitPractice } from './kit/index.ts';

/** 塔ノ岳の山頂（OpenStreetMap の点）。広場の物はここからの東・南 m で置く（tonodake.ts） */
export const TONO_AT: [number, number] = [35.45407, 139.163317];

/** 根拠の確かさ。verified：公式・地図で確かめた、estimated：記録からの推定 */
export type Sure = 'verified' | 'estimated';

export interface At {
  lat: number;
  lon: number;
  sure: Sure;
}

export interface PracticeRegion {
  id: Exclude<RegionId, 'alps'>;
  /** 山頂。map は地図の注記の名前（違うとき）。open は木のない広場・草地の半径（m、推定） */
  /** fine：頂のまわりに細かい標高（ridge.ts・routedem.ts）があるので、fitPeaks で高さを合わせない。点は書いた座標のまま */
  peaks: (PeakDef & At & { kana?: string; map?: string; open?: number; fine?: true })[];
  /** 小屋・茶屋（避難小屋は shelter） */
  /** box は空中写真の屋根から決めた外形（at から東・南 m、長さ・幅、長い辺の方位。at がなければ塔ノ岳の山頂の点から）。地理院の外形の代わりに使う */
  huts: (HutInfo & At & { kind?: 'hut' | 'shelter'; map?: string; box?: { at?: [number, number]; dx: number; dz: number; L: number; W: number; az: number } })[];
  /** 登山口・下山口（駅・バス停） */
  heads: (At & { name: string; note: string })[];
  /** 峠・分かれ道など、コースや道標で使う地点 */
  points: (At & { name: string; kind: PlaceKind; map?: string })[];
  /** 地理院の地図の道が途中で切れている所をつなぐ線（緯度・経度）。OpenStreetMap の道の形から */
  links?: { note: string; sure: Sure; pts: [number, number][] }[];
  /** 階段・木道・鎖の区間（両端の緯度・経度と長さ m）。台帳の features から */
  /**
   * 植生の上書き（地図の植生記号は 260 m まで広げて塗ってあるので、違う所だけ直す）。上から順にかける。at を中心に東西 rx・南北 rz m の楕円。
   * - forest：荒地の記号が広がった草地を林に戻す（pine はマツなど針葉樹の割合）
   * - plant：植林（高さのそろったスギ・ヒノキ）
   * - shrub：背の低い木（2〜5 m。low なら 1〜3 m）と草
   * - open：草地。bare：土と石の裸地
   */
  cover?: { kind: 'forest' | 'plant' | 'shrub' | 'open' | 'bare'; at: [number, number]; rx: number; rz: number; pine?: number; low?: boolean; note: string }[];
  /** 火山の砂れきだけの斜面（木も草もない。緯度・経度の多角形） */
  ash?: [number, number][];
  /** 砂走り：道に沿った折れ線（この線から 14 m の内の道） */
  sand?: [number, number][][];
  segs?: { kind: 'stairs' | 'board' | 'rope' | 'chain'; a: [number, number]; b: [number, number]; len: number; sure: Sure; /** 両端からの距離の和の、余りの長さ（m） */ tol?: number }[];
  /** 地点のまわりの勾配で決める設備（features.ts と同じ決め方。区間の資料がない所。推定） */
  spots: Spot[];
  /** ヘルメットの区間 */
  zones: ZoneDef[];
  courses: Course[];
}

/** 茶屋（休憩だけ）。値段はどこも同じゲームの値。営業日は入れない（指示書 11-1） */
const chaya = (name: string, lat: number, lon: number, sure: Sure, note: string, o: Partial<HutInfo> = {}): PracticeRegion['huts'][number] => ({
  name, lat, lon, sure, water: 200, shop: true, meal: 800, signal: true, restOnly: true, verified: [], note, ...o,
});

/** 堀山の家の注意書き。着いたとき・立ち寄ったときの説明と README に出す（本人の決定：建物は火災の前の姿で残す） */
export const HORIYAMA_NOTE = '現実の堀山の家は、2026年1月の火災で焼失しました。ゲームでは、火災の前の姿を再現しています。';

// ---------------------------------------------------------------- 高尾・陣馬

const TAKAOGUCHI = '高尾山口駅', WADA = '和田峠', JINBASHITA = '陣馬高原下バス停', KOBOTOKE = '小仏バス停';

const TAKAO: PracticeRegion = {
  id: 'takao',
  peaks: [
    { name: '高尾山', alt: 599, area: '高尾・陣馬', note: '東京の西のはしの、一年中にぎわう山。薬王院の参道と自然研究路がある', kana: 'たかおさん', lat: 35.62523, lon: 139.24369, sure: 'verified', open: 45 },
    { name: '小仏城山', alt: 670, area: '高尾・陣馬', note: '高尾山と景信山のあいだ。広い山頂に茶屋がある', kana: 'こぼとけしろやま', map: '城山', lat: 35.62987, lon: 139.22117, sure: 'verified', open: 40 },
    { name: '景信山', alt: 727, area: '高尾・陣馬', note: '小仏峠の北。関東平野がよく見え、茶屋がある', kana: 'かげのぶやま', lat: 35.64601, lon: 139.21589, sure: 'verified', open: 40 },
    { name: '陣馬山', alt: 855, area: '高尾・陣馬', note: '白い馬の像が立つ草原の山頂（854.8 m）。富士山がよく見える', kana: 'じんばさん', lat: 35.65217, lon: 139.16651, sure: 'verified', open: 85 },
  ],
  huts: [
    chaya('やまびこ茶屋', 35.62551, 139.24385, 'verified', '高尾山の山頂の茶屋。食べ物と飲み物がある'),
    chaya('権現茶屋', 35.62749, 139.25032, 'verified', '薬王院の山門の近くの茶屋'),
    chaya('城山茶屋', 35.62988, 139.22101, 'verified', '小仏城山の山頂の茶屋。平日や天気の悪い日は休むことがある'),
    chaya('景信山の茶屋', 35.64597, 139.21587, 'estimated', '景信山の山頂の茶屋。平日は休むことがある'),
    chaya('明王峠の茶屋', 35.64496, 139.18424, 'estimated', '明王峠の茶屋。開くのは休日が中心', { water: null, shop: false, meal: undefined }),
    chaya('清水茶屋', 35.65210, 139.16633, 'estimated', '陣馬山の山頂の茶屋（位置は山頂の広場の茶屋の点から推定）'),
  ],
  heads: [
    { name: TAKAOGUCHI, lat: 35.63226, lon: 139.26997, sure: 'verified', note: '高尾山口駅。駅の前に食堂や売店がある。ケーブルカーとリフトの最終の時刻は季節で変わるので、その日の案内で確かめる' },
    { name: WADA, lat: 35.65768, lon: 139.16845, sure: 'verified', note: '和田峠。車で来られる峠で、バスは通っていない。陣馬高原下のバス停までは車道を下る' },
    { name: JINBASHITA, lat: 35.66354, lon: 139.18932, sure: 'verified', note: '陣馬高原下バス停。高尾駅へのバスは本数が少ない' },
    { name: KOBOTOKE, lat: 35.63972, lon: 139.23206, sure: 'verified', note: '小仏バス停。縦走の途中で下りるときに使える' },
  ],
  points: [
    { name: '高尾山駅', kind: 'landmark', lat: 35.63109, lon: 139.25609, sure: 'verified' },
    { name: '男坂', kind: 'landmark', lat: 35.62842, lon: 139.25176, sure: 'verified' },
    { name: '薬王院', kind: 'landmark', lat: 35.62577, lon: 139.25028, sure: 'verified' },
    { name: '琵琶滝', kind: 'fall', lat: 35.62889, lon: 139.25924, sure: 'verified' },
    { name: '大山橋', kind: 'bridge', lat: 35.62281, lon: 139.25099, sure: 'verified' },
    { name: '稲荷山', kind: 'landmark', lat: 35.62748, lon: 139.25815, sure: 'verified' },
    { name: '一丁平', kind: 'area', lat: 35.62610, lon: 139.22778, sure: 'verified' },
    { name: '小仏峠', kind: 'col', lat: 35.63569, lon: 139.21667, sure: 'verified' },
    { name: '明王峠', kind: 'col', lat: 35.64498, lon: 139.18416, sure: 'verified' },
  ],
  // 薬王院の境内の石段（地理院の地図では、本堂の前後で道が切れている）
  links: [{ note: '薬王院の石段（OSM way 641458432・55946307）', sure: 'verified', pts: [[35.6265, 139.25017], [35.6263, 139.25006], [35.62635, 139.24999], [35.62646, 139.24982], [35.62651, 139.24977]] },
    // 参道から四天王門・仁王門をくぐって本堂の前へ、本堂の西の石段を上がって本社の前、奥之院の道へ（地図では切れている。空中写真に写る石畳と、木の間の石段。細かい線は推定）
    { note: '四天王門の手前', sure: 'estimated', pts: [[35.6261254, 139.2509591], [35.6260865, 139.2508883]] },
    { note: '本堂の前〜本社〜奥之院の道', sure: 'estimated', pts: [[35.6257594, 139.2501046], [35.6257837, 139.250014], [35.6258783, 139.2499366], [35.6259865, 139.2498924], [35.6260586, 139.2498703], [35.6260901, 139.2497819], [35.6261127, 139.2496713], [35.6261938, 139.249594], [35.626329, 139.2495774], [35.6264745, 139.2495199]] }],
  // 稲荷山コース・高尾山〜もみじ台の階段（OSM の steps）
  segs: [
    { kind: 'stairs', a: [35.62989, 139.25757], b: [35.63007, 139.25723], len: 36, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62888, 139.25186], b: [35.62846, 139.25176], len: 48, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.63092, 139.26702], b: [35.63077, 139.26689], len: 21, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.63068, 139.26767], b: [35.62998, 139.26743], len: 81, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62909, 139.26620], b: [35.62898, 139.26523], len: 88, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62752, 139.26105], b: [35.62724, 139.26046], len: 62, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62727, 139.26020], b: [35.62744, 139.25948], len: 68, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62698, 139.25745], b: [35.62625, 139.25721], len: 84, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62620, 139.25718], b: [35.62593, 139.25708], len: 32, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62357, 139.25286], b: [35.62269, 139.25248], len: 104, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62161, 139.25056], b: [35.62147, 139.25035], len: 25, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62144, 139.24993], b: [35.62127, 139.24923], len: 66, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62125, 139.24914], b: [35.62124, 139.24891], len: 21, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62136, 139.24835], b: [35.62167, 139.24742], len: 91, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62186, 139.24669], b: [35.62315, 139.24367], len: 308, sure: 'verified' }, // 稲荷山線歩道
    { kind: 'stairs', a: [35.62356, 139.24364], b: [35.62460, 139.24329], len: 119, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62597, 139.23532], b: [35.62577, 139.23621], len: 84, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62576, 139.23779], b: [35.62495, 139.23936], len: 169, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62481, 139.24077], b: [35.62465, 139.24143], len: 62, sure: 'verified' }, // 階段
    { kind: 'stairs', a: [35.62468, 139.24169], b: [35.62487, 139.24266], len: 89, sure: 'verified' }, // 階段
  ],
  // 奥高尾の階段・木道（指示書の「階段」から。細かい位置は勾配で決めた推定）
  spots: [
    { at: '一丁平', r: 700, y: [530, 670], kind: 'stairs', g: 0.2 },
    { at: '一丁平', r: 700, y: [530, 670], kind: 'board', gMax: 0.06 },
    { at: '小仏峠', r: 500, y: [550, 670], kind: 'stairs', g: 0.28 },
    { at: '陣馬山', r: 650, y: [695, 850], kind: 'stairs', g: 0.22 },
  ],
  zones: [],
  courses: [
    {
      id: 'takao1', name: '高尾山（1号路から往復）', kind: 'ピストン', stars: 1, area: '高尾・陣馬',
      stops: [TAKAOGUCHI, '高尾山駅', '男坂', '権現茶屋', '薬王院', '高尾山', '権現茶屋', '高尾山駅', TAKAOGUCHI], summits: ['高尾山'],
      stay: 'day', nights: 0, start: 9, plan: '日帰り',
      note: '薬王院の参道を通る、ほとんどが舗装された道。はじめの登りがいちばん急', unlock: { level: 1 },
      purpose: 'はじめての人向け。歩き方・ペース・水と食べ物のとり方',
      std: { min: 180, km: 7.6, src: '1号路 3.8 km・上り 100 分・下り 80 分' },
    },
    {
      id: 'takao6', name: '高尾山（6号路を登り稲荷山コースを下る）', kind: '周回', stars: 1, area: '高尾・陣馬',
      stops: [TAKAOGUCHI, '琵琶滝', '大山橋', '高尾山', '稲荷山', TAKAOGUCHI], summits: ['高尾山'],
      stay: 'day', nights: 0, start: 9, plan: '日帰り',
      note: '沢ぞいの 6号路を登り、尾根の稲荷山コースを下る。ぬれた岩と木の根、長い下りの階段がある', unlock: { level: 1 },
      purpose: 'ぬれた岩や木の根の歩き方と、下りのひざのいたわり方',
    },
    {
      id: 'jinba', name: '陣馬山（和田峠から往復）', kind: 'ピストン', stars: 1, area: '高尾・陣馬',
      stops: [WADA, '陣馬山', WADA], summits: ['陣馬山'],
      stay: 'day', nights: 0, start: 10, plan: '日帰り（短い）',
      note: '和田峠から階段の道を登って、白い馬の像の山頂へ。標高差は約 160 m', unlock: { level: 1 },
      purpose: 'いちばん短い山歩き。階段の上り下りに慣れる',
    },
    {
      id: 'jinbatakao', name: '陣馬山〜高尾山の縦走', kind: '縦走', stars: 2, area: '高尾・陣馬',
      stops: [JINBASHITA, '陣馬山', '明王峠', '景信山', '小仏峠', '小仏城山', '高尾山', '権現茶屋', '高尾山駅', TAKAOGUCHI], summits: ['陣馬山', '景信山', '小仏城山', '高尾山'],
      stay: 'day', nights: 0, start: 7, plan: '日帰り（長い）',
      note: 'なだらかな尾根を東へ。途中の小仏峠から小仏バス停へ下りられる。山頂を通らない巻き道が何本もある', unlock: { level: 1 },
      purpose: '長めの縦走。巻き道と、途中で下りる（エスケープ）判断',
      std: { min: 430, km: 18.5, src: '高尾山口〜陣馬高原下 約 18.5 km・標準 7 時間 10 分（逆向きの記録）' },
    },
  ],
};

// ---------------------------------------------------------------- 丹沢

const OKURA = '大倉バス停';

/** 塔ノ岳〜丹沢山の道 */
const TO_TANZAWASAN: [number, number][] = [[35.45417, 139.16318], [35.45634, 139.16492], [35.46215, 139.16578], [35.46383, 139.1661], [35.46675, 139.1656], [35.4682, 139.1651], [35.46972, 139.16373], [35.47189, 139.16357], [35.47436, 139.16269]];
const TANZAWA: PracticeRegion = {
  id: 'tanzawa',
  peaks: [
    { name: '塔ノ岳', alt: 1491, area: '丹沢', note: '表丹沢の中心の山。広い山頂から富士山と相模湾が見える', kana: 'とうのだけ', lat: 35.45407, lon: 139.16332, sure: 'verified' },
    { name: '鍋割山', alt: 1272, area: '丹沢', note: '鍋焼きうどんで知られる鍋割山荘が立つ、山頂だけが開けた草地で、手前の尾根は広葉樹とマツの林', kana: 'なべわりやま', lat: 35.44385, lon: 139.14153, sure: 'verified' },
    { name: '丹沢山', alt: 1567, rank: '百名山', area: '丹沢', note: '丹沢の山なみの中央。山頂にみやま山荘がある', kana: 'たんざわさん', lat: 35.47436, lon: 139.16269, sure: 'verified', open: 25 },
  ],
  huts: [
    chaya('見晴茶屋', 35.41982, 139.16198, 'verified', '大倉尾根の下の茶屋。相模湾が見える'),
    chaya('駒止茶屋', 35.42854, 139.16538, 'verified', '長い階段の上の茶屋'),
    chaya('堀山の家', 35.43627, 139.16235, 'verified', '尾根の途中の小屋。売店はない（ゲーム上の設定）', { water: null, shop: false, meal: undefined, arrive: HORIYAMA_NOTE }),
    chaya('花立山荘', 35.44571, 139.16246, 'verified', '急な階段を登り切った所の山荘。ここで一息つける'),
    { name: '尊仏山荘', box: { dx: 9.8, dz: -42.8, L: 14.6, W: 8.5, az: 20 }, lat: 35.45447, lon: 139.16335, sure: 'verified', lodge: 9000, cap: 150, water: 300, shop: true, meal: 1000, signal: true, verified: [], note: '塔ノ岳の山頂の山小屋（料金・定員はゲームの目安）' },
    { name: 'みやま山荘', lat: 35.47449, lon: 139.16313, sure: 'verified', lodge: 9000, cap: 40, water: 300, shop: true, meal: 1000, signal: true, verified: [], note: '丹沢山の山頂の山小屋（料金・定員はゲームの目安）' },
    chaya('鍋割山荘', 35.44392, 139.14161, 'verified', '鍋割山の山頂の山荘。ひと休みできる'),
  ],
  heads: [
    { name: OKURA, lat: 35.40469, lon: 139.16909, sure: 'verified', note: '大倉バス停。渋沢駅へのバスが出ている。戸川公園のとなりで、水場とトイレがある' },
  ],
  points: [
    // 二俣：勘七ノ沢を渡るすぐ手前（順番は 2020〜2026 年の記録から確か、位置は ±30 m）
    { name: '二俣', kind: 'area', lat: 35.42718, lon: 139.15579, sure: 'estimated' },
    // 沢の先の、小丸尾根の道が分かれる点（地理院の道の交わる点）
    { name: '小丸尾根の登り口', kind: 'landmark', lat: 35.42664, lon: 139.15506, sure: 'verified' },
    // 二俣から約 1.2 km 先、ミズヒ沢を渡る手前（記録 4 件と地理院の地図）。小屋へ運ぶ水の置き場
    { name: '西山林道の終点', kind: 'landmark', lat: 35.432039, lon: 139.149175, sure: 'verified' },
    // 後沢乗越・金冷シは地図に名前の注記がない。位置は地理院の道の交わる点（確か）で、名前との対応は推定
    // 栗ノ木洞・鍋割山・二俣からの道が集まる鞍部（地理院の道の交わる点、標高 806 m）
    { name: '後沢乗越', kind: 'col', lat: 35.43085, lon: 139.14368, sure: 'estimated' },
    { name: '金冷シ', kind: 'col', lat: 35.44983, lon: 139.16092, sure: 'estimated' },
  ],
  // 丹沢山の山頂の広場（地理院の地図では、山頂の道とみやま山荘の前の道が切れている）
  links: [{ note: '丹沢山の山頂〜みやま山荘', sure: 'estimated', pts: [[35.47436, 139.16269], [35.47468, 139.16307]] }],
  // 範囲は国土地理院の空中写真（seamlessphoto）を見て決めた。半径は読み取りの推定。花立の肩〜金冷シは地図どおり開けたまま
  cover: [
    { kind: 'plant', at: [35.40565, 139.16000], rx: 95, rz: 100, note: '西山林道の門の手前の杉林（2026 年 12 月の記録の写真）' },
    { kind: 'forest', at: [35.44385, 139.14153], rx: 900, rz: 900, pine: 0.22, note: '鍋割山のまわり：後沢乗越からの尾根も鍋割山稜も林' },
    { kind: 'shrub', at: [35.4434, 139.1419], rx: 60, rz: 62, note: '鍋割山の広場のふちと、南東の斜面の低木' },
    { kind: 'open', at: [35.44384, 139.14155], rx: 27, rz: 25, note: '鍋割山の山頂の広場' },
    { kind: 'shrub', at: [35.45402, 139.16332], rx: 60, rz: 70, low: true, note: '塔ノ岳の広場の外の低木' },
    { kind: 'bare', at: [35.4541, 139.16332], rx: 23, rz: 36, note: '塔ノ岳の山頂の裸地' },
    { kind: 'open', at: [35.47452, 139.16292], rx: 36, rz: 36, note: '丹沢山の山頂とみやま山荘の前の、木のない広場' },
    { kind: 'bare', at: [35.47436, 139.16272], rx: 11, rz: 12, note: '丹沢山の山頂の裸地' },
    { kind: 'bare', at: [35.47456, 139.163], rx: 11, rz: 10, note: 'みやま山荘の前の裸地' },
    // 大倉尾根の上のほう（国土地理院の空中写真から）：天神尾根分岐の上下は植林のあいだの切り開き、花立の階段から上は開けた草地
    { kind: 'plant', at: [35.43905, 139.16165], rx: 34, rz: 130, note: '天神尾根分岐の下、西の植林' },
    { kind: 'plant', at: [35.43925, 139.16445], rx: 75, rz: 110, note: '天神尾根分岐の東の植林' },
    { kind: 'plant', at: [35.4404, 139.1631], rx: 165, rz: 85, note: '茅場平の下、両側の植林' },
    { kind: 'plant', at: [35.44165, 139.16185], rx: 55, rz: 160, note: '茅場平の西の植林' },
    { kind: 'plant', at: [35.4419, 139.16305], rx: 46, rz: 110, note: '茅場平の上、東の植林' },
    { kind: 'plant', at: [35.44545, 139.16325], rx: 34, rz: 95, note: '花立の階段の東の植林' },
    { kind: 'shrub', at: [35.4389, 139.1628], rx: 20, rz: 95, note: '天神尾根分岐の下の、植林の切れ目' },
    { kind: 'open', at: [35.44015, 139.16318], rx: 12, rz: 28, note: '天神尾根分岐の上の切り開き' },
    { kind: 'open', at: [35.4405, 139.16288], rx: 16, rz: 24, note: '茅場平' },
    { kind: 'open', at: [35.4409, 139.16262], rx: 14, rz: 26, note: '茅場平' },
    { kind: 'open', at: [35.4414, 139.16238], rx: 11, rz: 26, note: '茅場平の上' },
    { kind: 'open', at: [35.4422, 139.1624], rx: 9, rz: 62, note: '植林のあいだの道' },
    { kind: 'shrub', at: [35.4432, 139.16255], rx: 45, rz: 62, note: '花立の階段の下の、まばらな低木' },
    { kind: 'open', at: [35.4447, 139.16245], rx: 26, rz: 118, note: '花立の階段の開けた斜面' },
    { kind: 'shrub', at: [35.4474, 139.1612], rx: 45, rz: 75, low: true, note: '花立ノ頭の西の低木' },
    { kind: 'open', at: [35.4463, 139.1622], rx: 17, rz: 75, note: '花立山荘の上' },
    { kind: 'open', at: [35.4477, 139.16172], rx: 13, rz: 70, note: '花立ノ頭' },
  ],
  // 大倉尾根の階段と木道は、区間ごとの形の表（ways.ts）
  segs: [
    // 鍋割山の手前の尾根（後沢乗越の側）の丸太の階段。短い木道はその間の緩い所。どちらも細かい位置は推定
    { kind: 'stairs', a: [35.44104, 139.14164], b: [35.44173, 139.14145], len: 80, sure: 'estimated' },
    { kind: 'board', a: [35.44205, 139.14126], b: [35.44238, 139.14115], len: 38, sure: 'estimated' }, // 短い木道
    { kind: 'stairs', a: [35.44275, 139.14123], b: [35.44362, 139.14144], len: 100, sure: 'estimated' },
  ],
  // 塔ノ岳〜丹沢山の道の階段と木道は、区間ごとの形の表（ways.ts）。ここはほかの尾根の道だけ
  spots: [
    { at: '丹沢山', r: 1700, y: [1430, 1566], kind: 'board', gMax: 0.05, off: TO_TANZAWASAN },
    { at: '丹沢山', r: 1700, y: [1430, 1566], kind: 'stairs', g: 0.32, off: TO_TANZAWASAN },
    // 鍋割山稜の丸太の階段は、区間ごとの形の表（ways.ts）
  ],
  zones: [],
  courses: [
    {
      id: 'okura', name: '塔ノ岳（大倉尾根の往復）', kind: 'ピストン', stars: 2, area: '丹沢',
      stops: [OKURA, '見晴茶屋', '駒止茶屋', '堀山の家', '花立山荘', '金冷シ', '塔ノ岳', '金冷シ', '花立山荘', '堀山の家', '駒止茶屋', '見晴茶屋', OKURA], summits: ['塔ノ岳'],
      stay: 'day', nights: 0, start: 7, plan: '日帰り（長い）',
      note: '階段が延々と続き「バカ尾根」とも呼ばれる。標高差は約 1,200 m', unlock: { level: 1 },
      purpose: '長い階段と大きな標高差。体力のペース配分と、下りのひざ',
      std: { min: 500, km: 13.28, src: 'YAMA HACK 塔ノ岳 大倉尾根：往復 13.28 km・約 8 時間 20 分（登りの区間の時間も同じ記事）', legs: [85, 65, 30, 75, 25, 30] },
    },
    {
      id: 'nabewari', name: '鍋割山（ボッカの水を運ぶ）', kind: 'ピストン', stars: 2, area: '丹沢',
      stops: [OKURA, '二俣', '西山林道の終点', '後沢乗越', '鍋割山', '後沢乗越', '西山林道の終点', '二俣', OKURA], summits: ['鍋割山'],
      stay: 'day', nights: 0, start: 7, plan: '日帰り',
      note: '長い林道で沢を 2 つ渡り、林道の終点から杉の急登へ。後沢乗越から先は両側が切れ落ちた所がある。林道の終点で、小屋へ届ける水を 4 kg 背負う', unlock: { level: 1 },
      purpose: '沢の渡り方と、荷物を足して歩く練習（ボッカの水で重さとバランス）',
      bokka: { from: '西山林道の終点', to: '鍋割山', kg: 4 },
      std: { min: 375, km: 16.63, src: 'YAMA HACK 鍋割山：二俣・後沢乗越経由 16.63 km・6 時間 15 分' },
    },
    {
      id: 'nabetou', name: '鍋割山〜塔ノ岳の周回', kind: '周回', stars: 3, area: '丹沢',
      stops: [OKURA, '二俣', '西山林道の終点', '後沢乗越', '鍋割山', '金冷シ', '塔ノ岳', '花立山荘', '堀山の家', '駒止茶屋', '見晴茶屋', OKURA], summits: ['鍋割山', '塔ノ岳'],
      stay: 'day', nights: 0, start: 6, plan: '日帰り（長い）',
      note: '鍋割山からブナ林の鍋割山稜を通って塔ノ岳へ。帰りは長い階段の大倉尾根', unlock: { level: 1 },
      purpose: '長い 1 日の時間と水の管理。疲れたあとの階段の下り',
      std: { min: 445, km: 17.66, src: 'YAMA HACK 鍋割山：周回 17.66 km・7 時間 25 分' },
    },
    {
      id: 'tanzawasan', name: '丹沢山（塔ノ岳から縦走して往復）', kind: 'ピストン', stars: 3, area: '丹沢',
      stops: [OKURA, '見晴茶屋', '堀山の家', '花立山荘', '塔ノ岳', '丹沢山', 'みやま山荘', '塔ノ岳', '花立山荘', '堀山の家', '見晴茶屋', OKURA], summits: ['塔ノ岳', '丹沢山'],
      stay: 'hut', nights: 1, start: 7, plan: '1泊2日：みやま山荘',
      note: '塔ノ岳から先は、アップダウンのある静かな稜線。山頂のみやま山荘に泊まる', unlock: { level: 1 },
      purpose: 'はじめての山小屋泊。2 日間歩くペースと荷物',
    },
  ],
};

// ---------------------------------------------------------------- 谷川岳

const TENJIN = '天神平駅（谷川岳ロープウェイ）', DOAIGUCHI = '土合口駅（谷川岳ロープウェイ）', NISHIKURO = '西黒尾根登山口';

const TANIGAWA: PracticeRegion = {
  id: 'tanigawa',
  peaks: [
    { name: 'トマの耳', alt: 1963, rank: '百名山', area: '谷川岳', note: '谷川岳の南の頂。2 つの頂が耳のように並ぶ', kana: 'とまのみみ', map: 'トマノ耳', lat: 36.83440, lon: 138.93021, sure: 'verified' },
    { name: 'オキの耳', alt: 1977, rank: '百名山', area: '谷川岳', note: '谷川岳の北の頂で、いちばん高い所。東は一ノ倉沢の岩壁に切れ落ちる', kana: 'おきのみみ', map: 'オキノ耳', lat: 36.83711, lon: 138.93018, sure: 'verified' },
    { name: '一ノ倉岳', alt: 1974, area: '谷川岳', note: '一ノ倉沢の上の、ササの広がる丸い山頂', kana: 'いちのくらだけ', lat: 36.84711, lon: 138.92437, sure: 'verified' },
  ],
  huts: [
    { name: '谷川岳肩ノ小屋', map: '肩ノ小屋', lat: 36.83304, lon: 138.92971, sure: 'verified', box: { at: [36.8331, 138.9303], dx: -47.4, dz: 10.6, L: 9.6, W: 6.2, az: 56 }, lodge: 9000, cap: 40, water: 300, shop: true, meal: 1000, signal: true, verified: [], note: 'トマの耳のすぐ下の小屋（料金・定員はゲームの目安）' },
    { name: '熊穴沢避難小屋', kind: 'shelter', lat: 36.82325, lon: 138.93605, sure: 'verified', water: null, shop: false, signal: false, restOnly: true, verified: [], note: '天神尾根の無人の避難小屋。積雪の時期は雪に埋まる' },
  ],
  heads: [
    { name: TENJIN, lat: 36.81811, lon: 138.94911, sure: 'verified', note: 'ロープウェイの山頂駅（1,319 m）。最終の時刻は季節と天気で変わるので、その日の案内で確かめる' },
    { name: DOAIGUCHI, lat: 36.83636, lon: 138.96190, sure: 'verified', note: 'ロープウェイの山麓駅。すぐ上に登山指導センターがある。始発と最終の時刻は、その日の案内で確かめる' },
    { name: NISHIKURO, lat: 36.83666, lon: 138.96051, sure: 'verified', note: '西黒尾根の登り口。登山指導センターの少し上' },
  ],
  points: [
    // 岩は、空中写真に写る大きな岩の所（天神ザンゲ岩は標高の記録 1,820 m と合う。天狗の留まり場は記録 1,665 m に対し約 1,678 m）
    { name: '天狗の留まり場', kind: 'rock', lat: 36.827799, lon: 138.933079, sure: 'estimated' },
    { name: '天神ザンゲ岩', kind: 'rock', lat: 36.830916, lon: 138.930510, sure: 'verified' },
    { name: '西黒尾根の分かれ', kind: 'landmark', lat: 36.83295, lon: 138.93100, sure: 'verified' },
    { name: 'ラクダの背', kind: 'landmark', lat: 36.831283, lon: 138.942078, sure: 'verified' },
    // 巌剛新道（マチガ沢の側の道）が分かれる
    { name: 'ガレ沢のコル', kind: 'landmark', lat: 36.83145, lon: 138.94092, sure: 'verified' },
    // 東尾根と一ノ倉尾根のあいだで、地理院の地図の車道が終わる所（標高 879 m）
    { name: '一ノ倉沢出合', kind: 'landmark', lat: 36.84748, lon: 138.94279, sure: 'verified' },
  ],
  // 鎖場：天神尾根は 2 つ（と、谷側の崩れた所の短い鎖）、西黒尾根はラクダの背の手前に 3 つと、ガレ沢のコルの上に 1 つ。
  // 数と順番、長さは記録の写真で確かめた。端は推定（道の形は ways.ts）
  segs: [
    { kind: 'chain', a: [36.821396, 138.941772], b: [36.821455, 138.941510], len: 25, tol: 2, sure: 'estimated' },
    { kind: 'chain', a: [36.82468, 138.93467], b: [36.82561, 138.93412], len: 114, sure: 'estimated' },
    { kind: 'chain', a: [36.826340, 138.933777], b: [36.827657, 138.933202], len: 160, sure: 'estimated' },
    { kind: 'chain', a: [36.832136, 138.945374], b: [36.832102, 138.945251], len: 12, tol: 6, sure: 'estimated' },
    { kind: 'chain', a: [36.832028, 138.944764], b: [36.831916, 138.944564], len: 22, tol: 4, sure: 'estimated' },
    { kind: 'chain', a: [36.831395, 138.942904], b: [36.831357, 138.942779], len: 12, tol: 4, sure: 'estimated' },
    { kind: 'chain', a: [36.831463, 138.940254], b: [36.831436, 138.939864], len: 35, tol: 4, sure: 'estimated' },
  ],
  cover: [
    { kind: 'open', at: [36.84712, 138.9432], rx: 26, rz: 18, note: '一ノ倉沢出合の、ベンチの並ぶ草地と避難小屋のまわり' },
  ],
  // 階段と木道は、標高では決めない（天神尾根の区間は ways.ts。西黒尾根にはどちらもない）
  spots: [],
  zones: [
    { name: '天神尾根の鎖場', level: 1, from: '熊穴沢避難小屋', to: '谷川岳肩ノ小屋' },
    { name: '西黒尾根の岩場', level: 1, from: 'ラクダの背', to: '西黒尾根の分かれ' },
  ],
  courses: [
    {
      id: 'tenjin', name: '谷川岳（天神尾根の往復）', kind: 'ピストン', stars: 3, area: '谷川岳', helmet: 'recommended',
      stops: [TENJIN, '熊穴沢避難小屋', '谷川岳肩ノ小屋', 'トマの耳', 'オキの耳', 'トマの耳', '谷川岳肩ノ小屋', '熊穴沢避難小屋', TENJIN], summits: ['トマの耳', 'オキの耳'],
      stay: 'day', nights: 0, start: 8.5, plan: '日帰り',
      note: 'ロープウェイで 1,319 m まで上がり、木道の先で鎖場と岩の道を登る。下りは肩ノ小屋の上で、西黒尾根へ入り込まないように', unlock: { level: 1 },
      purpose: '鎖場・岩場の歩き方と、天気の急変。5 月は残雪の歩き方',
      std: { min: 146, km: 3.42, to: 'オキの耳', legs: [45, 83, 10, 8], src: 'YAMA HACK 谷川岳 天神尾根：往復 6.84 km、天神平→熊穴沢 45 分→肩ノ小屋 83 分→両耳 18 分' },
    },
    {
      id: 'nishikuro', name: '谷川岳（西黒尾根を登り天神平へ）', kind: '縦走', stars: 4, area: '谷川岳', helmet: 'recommended',
      stops: [NISHIKURO, 'ガレ沢のコル', 'トマの耳', 'オキの耳', 'トマの耳', '谷川岳肩ノ小屋', '熊穴沢避難小屋', TENJIN], summits: ['トマの耳', 'オキの耳'],
      stay: 'day', nights: 0, start: 6, plan: '日帰り（長い）',
      note: '標高差 1,100 m あまりの急な尾根。樹林を抜けるとラクダの背まで鎖場が 3 つ、その先も、ぬれると滑る岩が続く', unlock: { level: 1 },
      purpose: '急登と長い岩場。天神尾根に慣れてから',
    },
    {
      id: 'ichinokura', name: '一ノ倉沢出合（土合口から往復）', kind: 'ピストン', stars: 1, area: '谷川岳',
      stops: [DOAIGUCHI, '一ノ倉沢出合', DOAIGUCHI], summits: [],
      stay: 'day', nights: 0, start: 9, plan: '日帰り（車道の散歩）',
      note: '昔の国道を歩いて、高さ約 1,000 m の岩壁の下へ。岩壁では多くの人が亡くなっている。登らずに、見上げて引き返す。道の工事で通れない時期があるので、出かける前に確かめる', unlock: { level: 1 },
      purpose: '岩壁を見上げて、なぜ危ないか（落石・雪崩・天気の急変）を知る',
    },
  ],
};

export const PRACTICE: PracticeRegion[] = [TAKAO, TANZAWA, TANIGAWA, FUJI, ...kitPractice()];

export const practiceOf = (id: RegionId): PracticeRegion | undefined => PRACTICE.find((r) => r.id === id);
