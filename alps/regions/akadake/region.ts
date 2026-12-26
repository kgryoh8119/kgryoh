// 八ヶ岳（赤岳）の土台：範囲と気候、公表の標高、数えた数、道の線、地点・小屋の設備・コース。
// 位置は国土地理院の地図・空中写真・標高データから読んだ（道の線の下書きは data/sources/regions/akadake.json）。
// 小屋の料金・定員・水の値段はゲーム上の目安（推定）。営業の期間は huts.ts
import type { KitRegion, LL } from '../../src/sim/kit/format.ts';
import type { PracticeRegion } from '../../src/sim/practice.ts';
import type { RegionDef } from '../../src/sim/regions.ts';

export const MINOTO = '美濃戸口', ENTEI = '堰堤広場', NAKAYAMA = '中山乗越', JIZO = '地蔵の頭', BUNZA = '文三郎尾根分岐';

/** 分岐と頂の点（道の線と items が使う） */
export const HEAD: LL = [35.982134, 138.301314], SANSO: LL = [35.981247, 138.32764], DAM: LL = [35.986143, 138.344156], KOSEN: LL = [35.986767, 138.360267];
export const NOKKOSHI: LL = [35.982418, 138.363679], GYOJA: LL = [35.978897, 138.364415], JIZOP: LL = [35.976631, 138.372014], TOP: LL = [35.97083, 138.37005];
export const RYUTO: LL = [35.970354, 138.370118], KIRETTO: LL = [35.970315, 138.368755], BUNZAP: LL = [35.971095, 138.367801], GORYU: LL = [35.97589, 138.364664];

const official = [
  { name: '赤岳', alt: 2899 }, { name: '阿弥陀岳', alt: 2805 }, { name: '横岳', alt: 2829 }, { name: '硫黄岳', alt: 2760 },
].map((q) => ({ ...q, src: '国土地理院の地図（電子国土 Web）の山頂の標高' }));
const alt = (name: string) => ({ name, alt: official.find((q) => q.name === name)!.alt });
const area = '八ヶ岳';

const practice: PracticeRegion = {
  id: 'akadake',
  peaks: [
    { ...alt('赤岳'), rank: '百名山', area, note: '八ヶ岳の最高峰（2,899 m）。赤茶の岩の頂に三角点と神社があり、北の頂に頂上山荘が建つ。富士山・南アルプス・北アルプスをぐるりと見わたせる', kana: 'あかだけ', fine: true, lat: TOP[0], lon: TOP[1], sure: 'verified' },
    { ...alt('阿弥陀岳'), area, note: '赤岳の西に向かい合う、とがった岩の峰。急なガレとはしごの道が上がる', kana: 'あみだだけ', lat: 35.972353, lon: 138.358793, sure: 'verified' },
    { ...alt('横岳'), area, note: '赤岳と硫黄岳のあいだに岩峰が続く頂。最高点は奥ノ院とよばれる', kana: 'よこだけ', lat: 35.985955, lon: 138.372836, sure: 'verified' },
    { ...alt('硫黄岳'), area, note: '広く平らな石の頂。北側は爆裂火口の崖で、風が強い', kana: 'いおうだけ', lat: 35.998421, lon: 138.36744, sure: 'verified' },
  ],
  huts: [
    { name: '八ヶ岳山荘', lat: 35.981837, lon: 138.301368, sure: 'verified', lodge: 15000, cap: 40, water: 200, shop: true, meal: 1200, bath: '夕方', signal: true, verified: ['lodge', 'signal'], note: '美濃戸口のバス停の前の山荘。登山届の箱がある。料金・定員はゲームの目安' },
    { name: '赤岳山荘', lat: 35.982236, lon: 138.325048, sure: 'verified', lodge: 15000, cap: 40, water: 200, shop: true, meal: 1200, signal: false, verified: ['lodge'], note: '美濃戸の道ばたの山荘。向かいに広い駐車場がある。料金・定員はゲームの目安' },
    { name: '美濃戸山荘', lat: 35.98133, lon: 138.327865, sure: 'verified', lodge: 15000, cap: 50, water: 0, shop: true, meal: 1200, signal: false, verified: ['lodge'], note: '北沢と南沢の道が分かれる所の、赤い屋根の山荘。料金・定員はゲームの目安' },
    { name: '赤岳鉱泉', lat: KOSEN[0], lon: KOSEN[1], sure: 'verified', lodge: 15000, cap: 160, tent: { price: 2000, where: '赤岳鉱泉のテント場' }, water: 0, shop: true, meal: 1200, charge: 'guest', bath: '夕方', bathMonths: [5, 10], signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'tent', 'meal', 'water'], note: '横岳と大同心を見上げる森の中の小屋。一年中開いていて、冬は人工の氷の壁「アイスキャンディ」が立つ。料金・定員はゲームの目安' },
    { name: '行者小屋', lat: 35.978959, lon: 138.364545, sure: 'verified', lodge: 15000, cap: 100, tent: { price: 2000, where: '行者小屋のテント場' }, water: 0, shop: true, meal: 1200, signal: true, verified: ['lodge', 'tent', 'water'], note: '赤岳の西の壁のま下の小屋。地蔵尾根と文三郎尾根の登り口にあたる。料金・定員はゲームの目安' },
    { name: '赤岳天望荘', lat: 35.975209, lon: 138.371866, sure: 'verified', lodge: 15000, cap: 150, water: 300, shop: true, meal: 1200, charge: 'guest', signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'signal'], note: '赤岳と横岳のあいだの稜線に建つ小屋。日の出と夜の町の灯がよく見える。料金・定員はゲームの目安' },
    { name: '赤岳頂上山荘', lat: 35.971236, lon: 138.370444, sure: 'verified', lodge: 15000, cap: 80, water: 400, shop: true, meal: 1200, signal: true, verified: ['lodge', 'signal'], note: '赤岳の北の頂に建つ小屋。水場はない。料金・定員はゲームの目安' },
    { name: '硫黄岳山荘', lat: 35.993948, lon: 138.372346, sure: 'verified', lodge: 15000, cap: 100, water: 300, shop: true, meal: 1200, charge: 'guest', signal: true, verified: ['lodge'], note: '硫黄岳と横岳のあいだの、広い砂礫の鞍部に建つ小屋。料金・定員はゲームの目安' },
  ],
  heads: [
    { name: MINOTO, lat: HEAD[0], lon: HEAD[1], sure: 'verified', note: '茅野駅からのバスの終点（標高 1,490 m）。ここから美濃戸までは、車も通る砂利の林道を 1 時間ほど歩く。バスは土日祝と夏休みの期間が中心なので、その日の案内で確かめる' },
  ],
  points: [
    { name: ENTEI, kind: 'landmark', lat: DAM[0], lon: DAM[1], sure: 'verified' },
    { name: NAKAYAMA, kind: 'col', lat: NOKKOSHI[0], lon: NOKKOSHI[1], sure: 'estimated' },
    { name: JIZO, kind: 'landmark', map: '地蔵ノ頭', lat: JIZOP[0], lon: JIZOP[1], sure: 'verified' },
    { name: BUNZA, kind: 'landmark', lat: BUNZAP[0], lon: BUNZAP[1], sure: 'verified' },
    { name: '竜頭峰分岐', kind: 'landmark', lat: RYUTO[0], lon: RYUTO[1], sure: 'estimated' },
    { name: 'キレット分岐', kind: 'landmark', lat: KIRETTO[0], lon: KIRETTO[1], sure: 'estimated' },
    { name: '中岳のコル', kind: 'col', lat: 35.971945, lon: 138.361076, sure: 'verified' },
    { name: '中ノ行者小屋跡', kind: 'landmark', lat: 35.977733, lon: 138.345701, sure: 'estimated' },
    { name: '赤岩ノ頭', kind: 'landmark', lat: 35.995569, lon: 138.364296, sure: 'verified' },
  ],
  spots: [],
  // 県は、八ヶ岳の岩場を「ヘルメットを着ける山」に入れている
  zones: [
    { name: '地蔵尾根', level: 2, from: '行者小屋', to: JIZO },
    { name: '赤岳と文三郎尾根', level: 2, from: '赤岳', to: BUNZA },
  ],
  courses: [
    {
      id: 'akadake', name: '赤岳の周回（北沢→地蔵尾根→赤岳→文三郎尾根→南沢）', kind: '周回', stars: 3, area, helmet: 'recommended',
      stops: [MINOTO, '美濃戸山荘', ENTEI, '赤岳鉱泉', NAKAYAMA, '行者小屋', JIZO, '赤岳', BUNZA, '行者小屋', '美濃戸山荘', MINOTO], summits: ['赤岳'],
      stay: 'hut', nights: 1, start: 9.5, plan: '1泊2日：赤岳鉱泉',
      winter: { stay: 'hut', nights: 1, start: 9.5, turnBack: 15, plan: '1泊2日：赤岳鉱泉（冬も開いている）', hard: '地蔵尾根と文三郎尾根は、鎖が埋まる氷と雪の急斜面。アイゼンとピッケルを使える人だけ' },
      spring: { hard: '地蔵尾根と文三郎尾根の上は、雪と岩がまじる急斜面で、滑ると止まらない', turnBack: 13, back: { at: '行者小屋', to: '赤岳鉱泉', why: '午後は雪がゆるみ、踏み抜きと落石が増える' } },
      note: '苔の森と何本もの橋の北沢を赤岳鉱泉へ。次の日は鉄の階段と鎖の地蔵尾根から稜線に出て、赤岳の頂へ。文三郎尾根の長い階段を下り、南沢の川原と苔の森を帰る', unlock: { level: 4 },
      std: { min: 583, km: 17.6, src: '公開の標準時間（9 時間 43 分、17.6 km。休みを含まない）', legs: [60, 48, 70, 35, 10, 85, 45, 30, 50, 100, 50] },
    },
  ],
};

/** 範囲・標高のもと・天気・季節の説明 */
const def: RegionDef = {
  id: 'akadake', name: '八ヶ岳（赤岳）', note: '苔の森と橋の北沢から赤岳鉱泉へ。鉄の階段と鎖の地蔵尾根を登り、赤茶の岩の稜線を八ヶ岳の最高峰へ',
  lonW: 138.285, lonE: 138.395, latN: 36.012, latS: 35.955,
  // 範囲の全部に 5 m 標高（航空レーザ測量）がある。もとの 10 m の標高は、ふちをまわりの山へつなぐ所と、赤岳の南西の谷（5 m 標高が測れていない。まわりから埋めると 145 m ちがった）だけ
  fine: [{ x0: 0, x1: 9900, z0: 0, z1: 6315, blend: 90, holes: 'base' }], cell: 15, dem: { kind: 'dem_png', z: 14 },
  sun: { lat: 35.98, lon: 138.35 }, vegShift: -100, above: 'haimatsu', alpine: true, signalY: [1900, 2600], signalDir: [-1, 0], signalHead: 500, ridgeY: 2500,
  // 太平洋側の気候で、冬は晴れる日が多く雪は少ない（割合は推定）
  climate: {
    weights: {
      spring: { clear: 4.5, cloudy: 3, fog: 1.5, rain: 1.2, snow: 0.8, blizzard: 0.2 },
      rainy: { clear: 1.2, cloudy: 3.4, fog: 3, rain: 3.4, thunder: 0.1 },
      summer: { clear: 4, cloudy: 3.2, fog: 2.6, rain: 1.2, thunder: 0.12, storm: 0.15 },
      autumn: { clear: 5, cloudy: 2.6, fog: 1.4, rain: 1.2, storm: 0.3, snow: 0.2 },
      winter: { clear: 5, cloudy: 2.5, snow: 1.8, blizzard: 0.7, fog: 0.7 },
    },
  },
  fauna: { shika: 0.15, kamoshika: 0.1, bear: 0.01 },
  season: {
    spring: { note: '赤岳鉱泉のまわりは残雪がまだら。森の中の道は踏み固められた雪と氷、稜線は雪と岩がまじる。アイゼンが要る' },
    rainy: { note: '稜線の雪はほぼ消える。雨で北沢と南沢の橋と木道がぬれて滑る。横岳の岩場に早い花が咲く' },
    summer: { note: '稜線の花の季節。午後はガスと雷に注意。朝の赤岳鉱泉は、東の稜線の陰になって日の出から 2 時間半ほど日が当たらない' },
    autumn: { note: '稜線と赤岳鉱泉のまわりのダケカンバとナナカマドが色づく。朝は氷点下になり、10 月下旬には初雪が来る' },
    winter: { note: '雪は少ないが寒さが厳しく、−15℃ を下回る。沢は凍り、稜線は強い西風で岩と氷が出る。赤岳鉱泉は冬も開いている' },
  },
  parkRule: '八ヶ岳中信高原国定公園では、決められたテント場以外でテントは張れない（命を守るための緊急のビバークを除く）',
};

const region: KitRegion = {
  id: 'akadake', name: '八ヶ岳（赤岳）', scope: 'part', alpine: true, budgetMB: 0.9, official, def, practice,
  counts: { chain: 11, bridge: 19, way: 88, hut: 8, src: '橋・鎖・階段の順番と数は写真つきの山行記録、小屋は国土地理院の地図' },
  lines: {
    /** 北沢の登山道（赤い橋の先〜赤岳鉱泉の手前）。林道とは道の端でつながらないので、登山道の中だけ */
    kita: { via: [[35.98634, 138.34437], [35.98672, 138.36012]] },
    naka: { via: [KOSEN, NOKKOSHI, GYOJA] },
    jizo: { via: [GYOJA, JIZOP] },
    ryo: { via: [JIZOP, TOP] },
    /** 赤岳 → 文三郎尾根 → 行者小屋（下り） */
    bunza: { via: [TOP, RYUTO, BUNZAP, GORYU, GYOJA], smooth: 1.5 },
    /** 南沢（下り）：川原と苔の森、橋1〜5、岩場と橋6・7 */
    kawara: { via: [GYOJA, [35.980947, 138.358441]] },
    minami: { via: [[35.98088, 138.35715], [35.97775, 138.34158]] },
    shimo: { via: [[35.97775, 138.34145], [35.98112, 138.32812]] },
  },
};
export default region;
