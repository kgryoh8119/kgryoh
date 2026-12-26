// 山域（地図の範囲）の表。地形データ（scripts/build-data.mjs）とゲームの両方が使う。
// 北アルプス（alps）は最初からある山域で、値を変えると地形も遊びの結果も変わるので動かさない。
// ほかの山域は「練習の山」（指示書 8 章）。山・小屋・コースの中身は practice.ts
import { SEASONS, type SeasonDef, type SeasonId } from './season.ts';
import { KISO_NOON, LOW_THUNDER, type Noon, type Storms, type WeatherKind } from './weather.ts';

export type RegionId = 'alps' | 'takao' | 'tanzawa' | 'tanigawa' | 'fuji' | 'kisokoma';

export interface RegionDef {
  id: RegionId;
  name: string;
  /** 計画の画面の説明 */
  note: string;
  /** 範囲（西・東の経度、北・南の緯度） */
  lonW: number;
  lonE: number;
  latN: number;
  latS: number;
  /** 経度 1 度の長さを決める緯度（なければ範囲のまん中）。範囲をあとで広げても、前からある所の座標が動かないように決めておく */
  lat0?: number;
  /** 谷に沿う帯で細かい標高（DEM5A）に差し替える所：真ん中の線（ゲームの座標、m）、線からの幅、ふちをつなぐ幅。土手がとぎれないよう 15 m 四方の平均を使う */
  fineLine?: { line: [number, number][]; r: number; blend: number };
  /** 細かい標高（DEM5A）に差し替える所：ゲームの座標（格子の間隔の倍数、m）と、ふちをつなぐ幅。fineLine の上に重ねる */
  fine?: { x0: number; x1: number; z0: number; z1: number; blend: number }[];
  /** 高さの格子の間隔（m） */
  cell: number;
  /** 高さのもと（国土地理院の標高タイル） */
  dem: { kind: string; z: number };
  /** 太陽の位置を計算する所（緯度・経度。時刻はどこでも日本時間） */
  sun: { lat: number; lon: number };
  /**
   * 植生の高さのずれ（m）。北アルプスの標高に直すときに足す。
   * 谷川岳は豪雪と強い風で森林限界が低く（1,500〜1,600 m）、北アルプスの 2,450 m あたりにあたる
   */
  vegShift: number;
  /** 森林限界より上：ハイマツ（北アルプス）か、ササの草原（谷川岳）か、溶岩と砂れき（富士山。ハイマツは生えていない） */
  above: 'haimatsu' | 'sasa' | 'lava';
  /** 高い山（森林限界より上を歩く本番の山域）の見た目と決まり：木の低くなり方、ハイマツの根もとの草木、霜、動物、小屋の形、計画書の届け出など。上高地や槍だけの物は id で見る */
  alpine?: true;
  /** 高山病の強い山域：登る速さと、体の慣れで決める（physio.ts） */
  thinAir?: boolean | 'quick';
  /** この高さ（m）より下のゆるい所は、町と畑で森ではない（地図の植生は町の中まで広がって入るため。推定） */
  townY?: number;
  /** 携帯電話の電波：尾根で届き始める高さと、よく届く高さ（m） */
  signalY: [number, number];
  /** 登山口のまわりで電波が届く半径（m。なければ 700） */
  signalHead?: number;
  /** 町の側（電波が届く向き。x 東・z 南の単位ベクトル） */
  signalDir: [number, number];
  /** 雷が鳴ったら危ない稜線の高さ（m） */
  ridgeY: number;
  /** テント場以外で野宿するときに出すきまり（なければ中部山岳国立公園のもの） */
  parkRule?: string;
  /** 動物の出やすさ（1 時間あたり。目安＝推定）。なければ北アルプスの標高ごとの決まり（party.ts） */
  fauna?: Partial<Record<'kamoshika' | 'bear' | 'saru' | 'inoshishi' | 'shika', number>>;
  /** 季節の違い（雪の付き方・説明） */
  season?: Partial<Record<SeasonId, Partial<SeasonDef>>>;
  /** 天気の出やすさの違いと、変わりやすさ（3 時間ごとに変わる割合。北アルプスは 0.35） */
  climate?: { weights?: Record<SeasonId, Partial<Record<WeatherKind, number>>>; change?: number; /** 夏の昼の雲のわき方 */ noon?: Noon; /** 夏の午後の雷（なければ北アルプス） */ storms?: Storms };
  /** おまかせの持ち物をどの季節のものにするか（雪のない低い山の春・冬に、アイゼンを持たせない） */
  gear?: Partial<Record<SeasonId, SeasonId>>;
}

/** 関東の低い山の天気（雪はまれ。目安＝推定） */
const KANTO: RegionDef['climate'] = {
  change: 0.3, storms: LOW_THUNDER,
  weights: {
    spring: { clear: 5.5, cloudy: 3, fog: 1, rain: 1.5 },
    rainy: { clear: 1.5, cloudy: 5, fog: 1.5, rain: 2, thunder: 0.1 },
    summer: { clear: 5, cloudy: 4.5, fog: 0.2, rain: 0.9, thunder: 0.05, storm: 0.15 },
    autumn: { clear: 5, cloudy: 3, fog: 1, rain: 1.5, storm: 0.2 },
    winter: { clear: 8, cloudy: 2, snow: 0.2 },
  },
};

export const REGIONS: RegionDef[] = [
  {
    id: 'alps', name: '北アルプス', note: '燕岳・常念岳・槍ヶ岳・穂高。日本の高い山の本番',
    // 中房温泉・北燕岳・燕岳〜槍ヶ岳〜穂高〜上高地、西は新穂高温泉・双六岳・三俣蓮華岳まで。南は大正池・焼岳のまわりまで（あとから広げた）
    lonW: 137.5625, lonE: 137.7905, latN: 36.4235, latS: 36.21, lat0: 36.33175,
    // 上高地（大正池）〜明神〜徳沢〜横尾の谷。10 m の標高は谷の底で 2〜10 m 高い
    fineLine: { line: [[5250, 20500], [5590, 19920], [6400, 19600], [6755, 19378], [7900, 18950], [9311, 18985], [10200, 18330], [11430, 17640], [11440, 16670], [11800, 15500], [12230, 14430]], r: 660, blend: 210 },
    fine: [{ x0: 3900, x1: 6300, z0: 20430, z1: 22500, blend: 180 }, { x0: 11820, x1: 12525, z0: 13995, z1: 14805, blend: 90 }, { x0: 11145, x1: 11745, z0: 16365, z1: 16965, blend: 90 }], cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 36.33, lon: 137.68 }, vegShift: 0, above: 'haimatsu', alpine: true, signalY: [2250, 2950], signalDir: [1, 0], ridgeY: 2400,
  },
  {
    id: 'takao', name: '高尾・陣馬（練習の山）', note: 'はじめての山歩きに。高尾山口から小仏城山・景信山を通って陣馬山・和田峠まで。東京と神奈川の境の低い山',
    lonW: 139.148, lonE: 139.285, latN: 35.676, latS: 35.606, cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 35.64, lon: 139.21 }, vegShift: 0, townY: 340, above: 'haimatsu', signalY: [150, 450], signalDir: [1, 0], ridgeY: 550,
    parkRule: '明治の森高尾国定公園と都立・県立の自然公園では、決められた場所以外でテントは張れない（命を守るための緊急のビバークを除く）',
    fauna: { inoshishi: 0.02, saru: 0.03, bear: 0.002 },
    season: {
      spring: { label: '春（5月上旬・新緑）', note: '新緑のさわやかな季節。雪はない', icy: false, crowd: 1 },
      summer: { label: '夏（8月上旬）', note: '標高が低く、とても蒸し暑い。熱中症と午後の雷雨に注意。水を多めに', crowd: 0.7 },
      autumn: { label: '秋（10月上旬）', note: '涼しくなり歩きやすい。低い山の紅葉は 11 月中ごろから', crowd: 1 },
      winter: { label: '冬（12月末）', note: '晴れる日が多く空気が澄む。日が短く、朝は霜や凍った所がある', icy: false, crowd: 0.7 },
    },
    climate: KANTO, gear: { spring: 'autumn', winter: 'autumn' },
  },
  {
    id: 'tanzawa', name: '丹沢（練習の山）', note: '長い階段の大倉尾根で塔ノ岳へ。鍋割山・丹沢山まで。体力とペース配分の練習に',
    lonW: 139.115, lonE: 139.235, latN: 35.492, latS: 35.383, cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 35.44, lon: 139.17 }, vegShift: 0, townY: 330, above: 'haimatsu', signalY: [500, 1100], signalDir: [0, 1], ridgeY: 1100,
    parkRule: '丹沢大山国定公園では、決められたキャンプ場以外でテントは張れない（命を守るための緊急のビバークを除く）',
    fauna: { shika: 0.45, inoshishi: 0.03, saru: 0.05, bear: 0.02, kamoshika: 0.03 },
    season: {
      spring: { label: '春（5月上旬・新緑）', note: '新緑の季節。雪はない。暖かくなるとヤマビルが出る', icy: false, crowd: 0.9 },
      summer: { label: '夏（8月上旬）', note: '標高が低く、日かげの少ない尾根は暑い。熱中症・雷雨・ヤマビルに注意', crowd: 0.6 },
      autumn: { label: '秋（10月上旬）', note: '涼しくなり歩きやすい。沢ぞいはまだヤマビルに注意', crowd: 0.8 },
      winter: { label: '冬（12月末）', note: '晴れる日が多い。高い所はうっすら雪が積もり、朝は道が凍る。日が短い', icy: true, crowd: 0.6 },
    },
    climate: KANTO, gear: { spring: 'autumn' },
  },
  {
    id: 'tanigawa', name: '谷川岳（練習の山）', note: '天神平からトマの耳・オキの耳へ。鎖場・岩場と、変わりやすい天気の練習に。東の一ノ倉沢は高さ約 1,000 m の岩壁',
    lonW: 138.885, lonE: 139.005, latN: 36.888, latS: 36.795, cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 36.83, lon: 138.94 }, vegShift: 880, above: 'sasa', signalY: [900, 1700], signalDir: [0, 1], ridgeY: 1400,
    parkRule: '上信越高原国立公園では、決められた場所以外でテントは張れない（命を守るための緊急のビバークを除く）',
    fauna: { kamoshika: 0.12, bear: 0.05, saru: 0.1 },
    season: {
      spring: { label: '残雪期（5月上旬）', note: '豪雪の山で、天神平から上はまだ雪が多く残る。アイゼン・ピッケルが必要' },
      summer: { label: '夏山（8月上旬）', note: '天気が変わりやすい。午後の雷雨・ガスと、ぬれた岩（蛇紋岩）の滑りに注意' },
      autumn: { label: '秋山（10月上旬・紅葉）', note: '稜線から紅葉が下りてくる。風が強い日は冬のように寒い' },
      winter: { label: '冬山（12月末）', note: '日本でも有数の豪雪。深い雪と吹雪・雪崩。上級者向け' },
    },
    // 日本海と太平洋の境の山で、天気が急に変わりやすい（指示書 8 章「天候急変を強めに」。割合は推定）
    climate: {
      change: 0.55, storms: LOW_THUNDER,
      weights: {
        spring: { clear: 3.5, cloudy: 3, fog: 2.5, rain: 1.5, snow: 1, blizzard: 0.3 },
        rainy: { clear: 1, cloudy: 3, fog: 3.5, rain: 4, thunder: 0.12 },
        summer: { clear: 3.5, cloudy: 3.2, fog: 3, rain: 1.8, thunder: 0.1, storm: 0.3 },
        autumn: { clear: 4, cloudy: 3, fog: 2.5, rain: 1.6, storm: 0.4, snow: 0.3 },
        winter: { clear: 2.2, cloudy: 2.6, snow: 3, blizzard: 1.3, fog: 1.2 },
      },
    },
  },
  {
    id: 'fuji', name: '富士山', note: '日本一高い 3,776 m。吉田・富士宮・須走・御殿場の 4 つのルート。五合目から一気に登るので高山病に注意',
    lonW: 138.692, lonE: 138.806, latN: 35.402, latS: 35.328, cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 35.36, lon: 138.73 }, vegShift: 0, above: 'lava', thinAir: true, signalY: [1300, 2300], signalDir: [0, 1], ridgeY: 2500,
    parkRule: '富士山（富士箱根伊豆国立公園）では、五合目から上でテントは張れない（命を守るための緊急のビバークを除く）',
    // 五合目から下の林だけ（森の外では出ない。割合は推定）
    fauna: { shika: 0.05, kamoshika: 0.03, bear: 0.004 },
    season: {
      spring: { label: '春（5月上旬・閉山中）', note: '雪と氷が残り、滑ると止まらない。登山道は通行止めの時期。上級者向け', crowd: 0.03 },
      summer: { label: '夏（8月上旬・開山中）', note: '山小屋が開く季節。山頂は真夏でも朝は 5℃ 前後。高山病・渋滞・雷に注意' },
      autumn: { label: '秋（10月上旬・閉山中）', note: '山小屋は閉まり、登山道は通行止めの時期。山頂は氷点下で風が強い。上級者向け', crowd: 0.04 },
      winter: { label: '冬（12月末・閉山中）', note: '岩のように硬い氷と、人が飛ばされるほどの風。日本でいちばん厳しい冬山のひとつ。上級者向け', crowd: 0.02 },
    },
    // ほかの山から離れた高い山で、雲より上に出ることも多いが、風が強い（割合は推定）
    climate: {
      change: 0.4,
      weights: {
        spring: { clear: 4, cloudy: 2.5, fog: 1.5, rain: 1, snow: 1, storm: 0.8, blizzard: 0.5 },
        rainy: { clear: 1.5, cloudy: 3, fog: 3, rain: 3.5, storm: 0.6 },
        summer: { clear: 4, cloudy: 2.6, fog: 4.2, rain: 1.1, thunder: 0.1, storm: 0.2 },
        autumn: { clear: 5, cloudy: 2.5, fog: 1.2, rain: 1, storm: 0.9, snow: 0.3 },
        winter: { clear: 5, cloudy: 2, snow: 1.2, blizzard: 2 },
      },
    },
  },
  {
    id: 'kisokoma', name: '中央アルプス', note: '千畳敷カールから木曽駒ヶ岳と宝剣岳へ。ロープウェイで 2,612 m まで上がり、白い花こう岩の稜線を歩く',
    lonW: 137.78, lonE: 137.85, latN: 35.812, latS: 35.757,
    // 範囲の全部に DEM5A がある（航空レーザ測量・写真測量）ので、全部を差し替える。もとの 10 m の標高は、ふちをまわりの山へつなぐ所だけ
    fine: [{ x0: 0, x1: 6315, z0: 0, z1: 6090, blend: 90 }], cell: 15, dem: { kind: 'dem_png', z: 14 },
    sun: { lat: 35.78, lon: 137.81 }, vegShift: 0, above: 'haimatsu', alpine: true, thinAir: 'quick', signalY: [2620, 2900], signalDir: [1, 0], signalHead: 260, ridgeY: 2700,
    climate: { storms: { 12: 0.04, 15: 0.17, 18: 0.05 }, noon: KISO_NOON },
    season: {
      spring: { note: 'まだ一面の雪で、千畳敷でも 3 m 前後。八丁坂は急な雪の斜面で、アイゼン・ピッケルが必要' },
      rainy: { note: '道の雪はほぼ消えるが、岩の溝やくぼ地には残る。雷鳥のひなや、早い花に会える' },
      summer: { note: 'カールの花の盛り。休日はロープウェイに長い列。午後はガスと雷、着いてすぐの高山病に注意' },
      autumn: { note: '9 月下旬から 10 月上旬がカールの紅葉の見ごろ。ロープウェイも混む。朝晩は氷点下になることも' },
      winter: { note: 'ロープウェイは冬も動くが、八丁坂は雪崩の通り道で、稜線は強い風と氷。上級者向け' },
    },
    parkRule: '中央アルプス国定公園では、決められたテント場以外でテントは張れない（命を守るための緊急のビバークを除く）',
  },
];

const byId = new Map(REGIONS.map((r) => [r.id, r]));
/** 山域。わからないもの（前の記録など）は北アルプス */
export const regionById = (id: string | undefined | null): RegionDef => byId.get(id as RegionId) ?? REGIONS[0];

const seasons = new Map<string, SeasonDef>();
/** その山域の季節（雪の付き方・説明）。違いがなければ SEASONS のまま */
export function seasonOf(r: RegionDef, id: SeasonId): SeasonDef {
  const d = r.season?.[id];
  if (!d) return SEASONS[id];
  const k = `${r.id}:${id}`;
  let s = seasons.get(k);
  if (!s) seasons.set(k, (s = { ...SEASONS[id], ...d }));
  return s;
}
