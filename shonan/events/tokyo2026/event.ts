// 東京マラソン 2026（2026年3月1日）
// 時刻・関門・給水・給食・救護・トイレ・ペースセッターは大会公式（コース・イベント情報、ガイドブック 2026、大会結果の発表）から。
import type { MarathonEvent } from '../../src/event-types';
import type { Results } from '../../src/race';
import type { MapData } from '../../src/world';
import results from '../../data/results_tokyo2026.json';
import mapJson from '../../data/tokyo2026/map.json';
import { buildTokyo, dropTokyo } from '../../src/tokyo';

const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; };
const map = mapJson as unknown as MapData;

// 給水所 15 か所（公式）：5・10・15… km はポカリスエットと水、ほかは水。20・25・30km はスポンジも。
// 1 か所は道に沿って長いので、机のまとまりを 12m おきに 8 つ並べる（並べ方は推定）
const STATIONS = [5, 7, 10, 12, 15, 17, 20, 22, 25, 27, 30, 32, 35, 38, 40];
const WATER: { km: number; n: number; drinks: string }[] = [];
STATIONS.forEach((km, i) => {
  const drinks = km % 5 === 0 ? `水・ポカリスエット${[20, 25, 30].includes(km) ? '・スポンジ' : ''}` : '水';
  for (let k = 0; k < 8; k++) WATER.push({ km: +(km + k * 0.012).toFixed(3), n: i + 1, drinks });
});

// ---- スタートの待機場所（ガイドブック 2026 のスタートエリアマップ）----
// 2F 都庁通り：スタートラインの北に A・B・C（都庁北まで）。1F 公園通り（新宿中央公園の東）：北から D・E・F（中央公園前〜南）、
// 中央公園南の交差点から西の道に 10.7km・G・K、南へ H（角筈区民センター前まで）、公園側の 2F に J、公園の南の広場に L。
// 号砲の後は A から順に前へ。D〜L は公園通りを北へ、北通りを東へ、都庁北から都庁通りを南へ歩いてスタートへ（図の矢印）。
// 道の位置は国土地理院の道路中心線から。待機場所の長さ・幅とブロックの人数（場所の広さの割合）は推定
const m = (lat: number, lon: number): [number, number] => [(lon - 139.755) * 90418.6, (lat - 35.685) * 111320];
type P2 = [number, number];
const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const dir = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const S0 = m(35.69015, 139.69225), TK = m(35.69218, 139.69171); // スタートライン、都庁北
const KN = m(35.69196, 139.69032), KF = m(35.69028, 139.69075), KS = m(35.68858, 139.69114), KC = m(35.68699, 139.69151); // 公園通り：中央公園北・前・南、角筈区民センター前
const toN = dir(S0, TK), park = dir(KN, KC), west: P2 = dir([0, 0], [-0.975, -0.22]); // 都庁通りを北へ、公園通りを南へ、中央公園南の道を西へ
const pW = (o: number): P2 => [park[1] * o, -park[0] * o]; // 公園通りから西（公園側）へ o m
const fromKN = (a: number) => add(KN, park, a), fromKS = (a: number) => add(KS, park, a);
const toStart = [KN, TK, S0];
const corrals = [
  { name: 'A', path: [add(S0, toN, 6), add(S0, toN, 65)], w: 20, route: [add(S0, toN, 6), S0] },
  { name: 'B', path: [add(S0, toN, 68), add(S0, toN, 125)], w: 20, route: [add(S0, toN, 68), S0] },
  { name: 'C', path: [add(S0, toN, 128), add(S0, toN, 224)], w: 20, route: [add(S0, toN, 128), S0] },
  { name: 'D', path: [fromKN(8), fromKN(95)], w: 14, route: [fromKN(8), ...toStart] },
  { name: 'E', path: [fromKN(98), KF], w: 14, route: [fromKN(98), ...toStart] },
  { name: 'F', path: [add(KF, park, 6), add(KS, park, -10)], w: 14, route: [add(KF, park, 6), ...toStart] },
  { name: '10.7km', ten: true, path: [add(KS, west, 13), add(KS, west, 30)], w: 12, route: [add(KS, west, 13), KS, ...toStart] },
  { name: 'G', path: [add(KS, west, 33), add(KS, west, 80)], w: 12, route: [add(KS, west, 33), KS, ...toStart] },
  { name: 'H', path: [fromKS(9), add(KC, park, -2)], w: 14, route: [fromKS(9), KS, ...toStart] },
  { name: 'J', path: [add(fromKS(16), pW(12)), add(fromKS(118), pW(12))], w: 8, route: [add(fromKS(16), pW(12)), add(KS, pW(9)), KS, ...toStart] },
  { name: 'K', path: [add(KS, west, 83), add(KS, west, 150)], w: 12, route: [add(KS, west, 83), KS, ...toStart] },
  { name: 'L', path: [add(KC, [-28, 36]), add(KC, [-78, 30])], w: 22, route: [add(KC, [-28, 36]), add(fromKS(150), pW(12)), add(fromKS(16), pW(12)), add(KS, pW(9)), KS, ...toStart] },
];

const EVENT: MarathonEvent = {
  id: 'tokyo2026',
  title: '東京マラソン 2026',
  date: '2026年3月1日（日）',
  route: '東京都庁〜浅草・門前仲町・銀座・田町〜東京駅前',
  sub: '2026年3月1日（日）都庁〜東京駅前　公式の時間帯別完走者数と上位 500 人の記録から再現（約 3.7 万人）',
  results: results as unknown as Results,
  map,
  gun: hm('9:10'), limit: hm('16:10'), startClose: hm('9:40'), // 号砲 9:10（車いす 9:05）、制限 7 時間、最後尾のスタートは 9:40 ごろ
  waterKm: WATER.map((w) => w.km),
  waterBoth: true,
  waterInfo: WATER.map(({ n, drinks }) => ({ n, known: true, drinks })),
  food: [ // 給食（公式）とおもてなしエイド
    { km: 17, name: 'おもてなしエイド 1', items: '（品目は大会公式を参照）' },
    { km: 22, name: '給食 22km', items: '干し梅・人形焼き' },
    { km: 27, name: '給食 27km', items: '干し梅・チョコ・クリームパン' },
    { km: 32, name: 'おもてなしエイド 4', items: '（品目は大会公式を参照）' },
    { km: 38, name: '給食 38km', items: '干し梅・チョコ' },
  ],
  medic: [5.1, 11.3, 15.5, 20.9, 23.2, 24.7, 27.0, 29.2, 31.4, 33.5, 35.9, 37.9, 40.5].map((km, i) => ({ name: `救護所 ${i + 1}（${km}km）`, km: [km] })),
  toiletKm: [0.9, 1, 1.7, 1.9, 2.8, 3.3, 3.9, 6, 7.6, 8.4, 10.4, 12.4, 12.6, 13.2, 13.7, 13.8, 15.2, 15.8, 16.3, 17, 17.8, 19.8, 20.1, 21.5, 21.8, 22.9, 23.8, 24.7, 25.2, 25.7, 26.9, 27.4, 27.6, 28.4, 30, 31.1, 32.2, 32.6, 32.7, 32.8, 35.6, 35.8, 36.4, 38.4, 38.7, 39.2, 40.5],
  // スタート前の列（ガイドブックのスタートエリアマップ）：スタートラインから都庁通りを北へ（A〜C）→ 北通りを西へ →
  // 公園通りを南へ（D〜K、新宿中央公園の東）。幅は道の幅、位置は国土地理院の道路中心線から
  queue: {
    path: [[-5674, 573], [-5723, 799], [-5848, 775], [-5813, 587], [-5774, 403], [-5740, 221]],
    w: [22, 22, 20, 20, 20, 20],
  },
  corrals,
  start: { kind: 'arch', side: 0 }, // 都庁の前（公園通り）。ゲートの形は推定
  cams: [
    ['市ヶ谷駅', '市ヶ谷'], ['飯田橋駅', '飯田橋'], ['水道橋駅', '水道橋'], ['秋葉原駅', '秋葉原'], ['上野広小路駅', '上野広小路'],
    ['浅草駅', '浅草・雷門'], ['蔵前橋', '蔵前橋'], ['門前仲町駅', '門前仲町'], ['日本橋駅', '日本橋'], ['銀座駅', '銀座'],
    ['日比谷駅', '日比谷'], ['芝公園駅', '芝公園'], ['田町駅', '田町'], ['東京駅', '東京駅前'],
  ],
  views: [
    { label: '浅草・雷門', km: 17.3, dist: 600, polar: 0.95, az: -0.4 },
    { label: '門前仲町', turn: 1, dist: 600, polar: 0.95, az: 0.4 },
    { label: '銀座', km: 33.2, dist: 600, polar: 0.95, az: -0.3 },
    { label: '田町', turn: 2, dist: 600, polar: 0.95, az: 0.3 },
  ],
  turnNames: ['折り返し 上野広小路', '折り返し 富岡八幡宮', '折り返し 田町'],
  turnShort: ['上野', '門前仲町', '田町'],
  startName: '東京都庁（公園通り）',
  tenName: '10.7km',
  urban: true,
  // 応援の多い所（推定）：都庁前、雷門、日本橋、銀座 4 丁目、富岡八幡宮（門前仲町）、日比谷
  cheerBase: 0.2,
  cheerSpots: [
    { lat: 35.68960, lon: 139.69250, w: 2.0, r: 500 },
    { lat: 35.71108, lon: 139.79630, w: 3.0, r: 500 },
    { lat: 35.68410, lon: 139.77420, w: 1.8, r: 400 },
    { lat: 35.67170, lon: 139.76500, w: 2.5, r: 450 },
    { lat: 35.67155, lon: 139.79960, w: 2.0, r: 400 },
    { lat: 35.67430, lon: 139.75800, w: 1.5, r: 500 },
  ],
  decorate: buildTokyo,
  dropBuildings: dropTokyo,
  sun: { lat: 35.68, lon: 139.75, doy: 59 }, // 3 月 1 日
  notes: [
    '号砲 9:10・制限 7 時間（16:10）・関門 9 か所の距離と閉鎖時刻、給水 15 か所・給食・救護所 13 か所・トイレの距離、折り返し（上野広小路・富岡八幡宮・田町）とコースの道すじ：大会公式（コース・イベント情報、ガイドブック 2026）。',
    'マラソンの出走・完走者数（男女・時間帯別）、天気（晴れ・スタート 16.6℃）、優勝タイム：大会公式の結果の発表。',
    '完走者一人ひとりのタイム：男女それぞれ上位 500 人は公式の結果のタイム（氏名・ゼッケンは使っていません）。それより後ろは、公式の時間帯別（3 時間未満・3〜4・4〜5・5〜6・6〜7 時間）の人数に合うように、なめらかな分布で割り振った推定。年代は公式の参加者の年代の割合から推定。',
    '10.7km の部（須田町から中央通りを日本橋へ）のタイムは、出走・完走数と制限時間から作った推定の分布。',
    'コースと街：国土地理院 地理院タイル（道路中心線・建物・標高）を加工。地図の道路の中心線で測るとコースは公式より約 2.5% 長いので、画面の距離・関門・給水の位置は比率で換算している。タイムは公式のまま。',
    'スタートラインを越えた時刻・途中の通過タイム・途中棄権の場所は非公開のため推定（全完走者が関門に間に合うことは確かめてある）。給水所の机の並び、スタートとフィニッシュのゲートの形、折り返しの看板とコーンは推定。',
    'スタート地点の並び（都庁通りのスタートから都庁南・議事堂南を回って北通りへ、A〜K ブロックの待機列）はガイドブックの会場図に合わせた。',
    '建物の高さ：国土交通省 PLATEAU（2025 年度・LOD1）の計測高さ。PLATEAU にない建物は種類と広さからの見積もり。',
    '沿道の地面は国土地理院の空中写真（シームレス）を貼っている。街路樹と公園の木は写真の緑から位置を推定（冬の大会なので街路樹は葉を落とした姿）。首都高は地図の高架道路の位置に、高さを決め打ちで描いた。',
    '応援の人数と多い所（都庁前・雷門・日本橋・銀座・門前仲町・日比谷）は推定。東京タワー・スカイツリー・雷門・都庁・東京駅・東京ドーム・日本橋の街灯・増上寺・富岡八幡宮の鳥居などは、位置は地図どおりで、形は大まかな模型（細部は推定）。両側に並ぶ給水の机も推定。',
  ],
  sources: '東京マラソン財団「東京マラソン 2026」公式サイト（コース・イベント情報、ガイドブック 2026、大会結果の発表）、国土地理院 地理院タイル（ベクトルタイル・標高タイル・シームレス空中写真）、国土交通省 PLATEAU（3D 都市モデル 2025 年度）',
};
export default EVENT;
