// 練習の山（高尾・陣馬、丹沢、谷川岳）の中身：山頂・小屋・登山口・峠・コース・難所と設備。
// 調べた結果と出典は data/sources/regions/<山域>.json（台帳）。ここはその中からゲームで使うものだけを書く。
// 座標は緯度・経度で持ち、地形を作るときに登山道の上へ寄せる（regionplaces.ts）
import type { Course, PeakDef } from './mountains.ts';
import type { HutInfo } from './huts.ts';
import type { Spot } from './features.ts';
import type { ZoneDef } from './zones.ts';
import type { PlaceKind } from './terrain.ts';
import type { RegionId } from './regions.ts';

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
  peaks: (PeakDef & At & { kana?: string; map?: string; open?: number })[];
  /** 小屋・茶屋（避難小屋は shelter） */
  huts: (HutInfo & At & { kind?: 'hut' | 'shelter'; map?: string })[];
  /** 登山口・下山口（駅・バス停） */
  heads: (At & { name: string; note: string })[];
  /** 峠・分かれ道など、コースや道標で使う地点 */
  points: (At & { name: string; kind: PlaceKind; map?: string })[];
  /** 地理院の地図の道が途中で切れている所をつなぐ線（緯度・経度）。OpenStreetMap の道の形から */
  links?: { note: string; sure: Sure; pts: [number, number][] }[];
  /** 階段・木道・鎖など（features.ts と同じ決め方） */
  spots: Spot[];
  /** ヘルメットの区間 */
  zones: ZoneDef[];
  courses: Course[];
}

/** 茶屋（休憩だけ）。値段・営業日は確かめられていないので目安（推定） */
const chaya = (name: string, lat: number, lon: number, sure: Sure, note: string, o: Partial<HutInfo> = {}): PracticeRegion['huts'][number] => ({
  name, lat, lon, sure, water: 200, shop: true, meal: 800, signal: true, open: [1, 1, 12, 31], restOnly: true, verified: [], note, ...o,
});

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
    { name: TAKAOGUCHI, lat: 35.63226, lon: 139.26997, sure: 'verified', note: '高尾山口駅。駅の前に食堂や売店がある' },
    { name: WADA, lat: 35.65768, lon: 139.16845, sure: 'verified', note: '和田峠。車で来られる峠で、バスは通っていない。陣馬高原下のバス停までは車道を下る' },
    { name: JINBASHITA, lat: 35.66354, lon: 139.18932, sure: 'verified', note: '陣馬高原下バス停。高尾駅へのバスは本数が少ない' },
    { name: KOBOTOKE, lat: 35.63972, lon: 139.23206, sure: 'verified', note: '小仏バス停。縦走の途中で下りるときに使える' },
  ],
  points: [
    { name: '高尾山駅', kind: 'landmark', lat: 35.63109, lon: 139.25609, sure: 'verified' },
    { name: '琵琶滝', kind: 'fall', lat: 35.62889, lon: 139.25924, sure: 'verified' },
    { name: '大山橋', kind: 'bridge', lat: 35.62281, lon: 139.25099, sure: 'verified' },
    { name: '稲荷山', kind: 'landmark', lat: 35.62748, lon: 139.25815, sure: 'verified' },
    { name: '一丁平', kind: 'area', lat: 35.62610, lon: 139.22778, sure: 'verified' },
    { name: '小仏峠', kind: 'col', lat: 35.63569, lon: 139.21667, sure: 'verified' },
    { name: '明王峠', kind: 'col', lat: 35.64498, lon: 139.18416, sure: 'verified' },
  ],
  // 薬王院の境内の石段（地理院の地図では、本堂の前後で道が切れている）
  links: [{ note: '薬王院の石段（OSM way 641458432・55946307）', sure: 'verified', pts: [[35.6265, 139.25017], [35.6263, 139.25006], [35.62635, 139.24999], [35.62646, 139.24982], [35.62651, 139.24977]] }],
  // 木の階段・木道のある所（指示書・OSM の steps から。細かい位置は勾配で決めた推定）
  spots: [
    { at: '高尾山', r: 420, y: [540, 598], kind: 'stairs', g: 0.2 },
    { at: '稲荷山', r: 500, y: [220, 420], kind: 'stairs', g: 0.28 },
    { at: '一丁平', r: 700, y: [530, 670], kind: 'stairs', g: 0.2 },
    { at: '一丁平', r: 700, y: [530, 670], kind: 'board', gMax: 0.06 },
    { at: '小仏峠', r: 500, y: [550, 670], kind: 'stairs', g: 0.28 },
    { at: '陣馬山', r: 650, y: [695, 850], kind: 'stairs', g: 0.22 },
  ],
  zones: [],
  courses: [
    {
      id: 'takao1', name: '高尾山（1号路から往復）', kind: 'ピストン', stars: 1, area: '高尾・陣馬',
      stops: [TAKAOGUCHI, '高尾山駅', '権現茶屋', '高尾山', '権現茶屋', '高尾山駅', TAKAOGUCHI], summits: ['高尾山'],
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

export const PRACTICE: PracticeRegion[] = [TAKAO];

export const practiceOf = (id: RegionId): PracticeRegion | undefined => PRACTICE.find((r) => r.id === id);
