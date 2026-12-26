// 中央アルプス（木曽駒ヶ岳・宝剣岳）の土台：範囲と気候、公表の標高、数えた数、道の線、地点・小屋の設備・コース。
// 位置は国土地理院の地図と空中写真・標高データ、OpenStreetMap（© OpenStreetMap contributors）から読んだ。
// 小屋の料金・定員・水の値段はゲーム上の目安（推定）。営業の期間は huts.ts、ロープウェイの時刻は sim/rides.ts
import type { KitRegion, LL } from '../../src/sim/kit/format.ts';
import type { PracticeRegion } from '../../src/sim/practice.ts';
import type { RegionDef } from '../../src/sim/regions.ts';

export const SENJO = '千畳敷駅（駒ヶ岳ロープウェイ）', NOKKOSHI = '乗越浄土', NAKADAKE = '中岳（中央アルプス）';

/** 分岐と頂の点（道の線と items が使う） */
export const JINJA: LL = [35.777631, 137.813234], BUNKI: LL = [35.780682, 137.812556], JODO: LL = [35.783168, 137.810244], SANSO: LL = [35.782971, 137.808884], MAKIBUN: LL = [35.784445, 137.807869];
export const NAKA: LL = [35.786168, 137.807643], CHOJOBUN: LL = [35.787499, 137.806369], KEN: LL = [35.778645, 137.815093], SANNO: LL = [35.779163, 137.808611];

const official = [
  { name: '木曽駒ヶ岳', alt: 2956 }, { name: '宝剣岳', alt: 2931 }, { name: NAKADAKE, alt: 2925 }, { name: '伊那前岳', alt: 2884 }, { name: '和合山', alt: 2911 },
].map((q) => ({ ...q, src: '国土地理院の地図（電子国土 Web）の山頂の標高' }));
const alt = (name: string) => { const { alt } = official.find((q) => q.name === name)!; return { name, alt }; };

/** 往復の道の地点と、区間ごとの標準の時間（分）：駅→八丁坂分岐→宝剣山荘→巻き道の分岐→中岳→頂上山荘→山頂 */
const UP = [SENJO, '八丁坂分岐', '宝剣山荘', '中岳の巻き道の分岐', NAKADAKE, '頂上山荘分岐'], DOWN = [...UP].reverse();
const LEGS_UP = [30, 40, 15, 15, 10, 20], LEGS_DOWN = [15, 15, 10, 10, 30, 20];
/** 冬の日当たりの計算：下りの八丁坂は 14 時半ごろから日陰になる。凍るまでの早さは推定 */
const LEAVE = '下りの八丁坂は 14 時半ごろから日陰になり、雪がかたく凍る';
const WINTER = { stay: 'day' as const, nights: 0, start: 9.5, turnBack: 12.5, leave: LEAVE, plan: '冬も日帰り（ロープウェイの始発から最終まで）', hard: '冬の八丁坂は雪崩の通り道で、稜線は歩けないほどの風が吹く' };
const SPRING = { hard: '八丁坂は急な雪の斜面で、雪崩と滑落が起こる', turnBack: 13, back: { at: '宝剣山荘', to: '千畳敷', why: '八丁坂の雪がゆるむ前に下りる' } };
const ICE = '岩に雪と氷がつき、鎖も埋まる。冬の登攀の道具と技術がなければ登れない';

const practice: PracticeRegion = {
  id: 'kisokoma',
  peaks: [
    { ...alt('木曽駒ヶ岳'), rank: '百名山', area: '中央アルプス', note: '中央アルプスの最高峰。広い山頂に神社が 2 つあり、御嶽山・北アルプス・南アルプス・富士山をぐるりと見わたせる', kana: 'きそこまがたけ', map: '駒ヶ岳', lat: 35.789551, lon: 137.804563, sure: 'verified' },
    { ...alt('宝剣岳'), area: '中央アルプス', note: '千畳敷カールの上にそびえる岩の峰。山頂の岩の上に立てるのは数人で、北も南も鎖場が続く', kana: 'ほうけんだけ', fine: true, lat: 35.781423, lon: 137.809153, sure: 'verified' },
    { ...alt(NAKADAKE), area: '中央アルプス', note: '宝剣山荘と木曽駒ヶ岳のあいだの、丸い大岩が立ち並ぶ頂', kana: 'なかだけ', map: '中岳', fine: true, lat: 35.786168, lon: 137.807643, sure: 'verified' },
    { ...alt('伊那前岳'), area: '中央アルプス', note: '乗越浄土から東へのびる尾根の頂。千畳敷カールと宝剣岳の岩壁を見下ろす', kana: 'いなまえだけ', lat: 35.784051, lon: 137.819703, sure: 'verified' },
    { ...alt('和合山'), area: '中央アルプス', note: '乗越浄土と伊那前岳のあいだの頂', kana: 'わごうやま', lat: 35.784176, lon: 137.814164, sure: 'verified' },
  ],
  huts: [
    { name: 'ホテル千畳敷', lat: 35.777673, lon: 137.813802, sure: 'verified', lodge: 15000, cap: 80, water: 200, shop: true, meal: 1200, charge: 'guest', bath: '夕方', signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'signal'], note: 'ロープウェイの駅とつながった、2,612 m のホテル。料金・定員はゲームの目安' },
    { name: '宝剣山荘', lat: 35.783111, lon: 137.808947, sure: 'verified', lodge: 15000, cap: 100, tent: { price: 2000, where: '宝剣山荘のテント場' }, water: 300, shop: true, meal: 1200, signal: true, verified: ['lodge', 'meal'], note: '乗越浄土のすぐ先、宝剣岳の北の登り口に建つ小屋。ヘルメットを借りられる。北の砂地に小さなテント場がある。料金・定員はゲームの目安' },
    { name: '天狗荘', lat: 35.783808, lon: 137.808694, sure: 'verified', lodge: 15000, cap: 100, water: 300, shop: true, signal: true, verified: ['lodge'], note: '宝剣山荘のとなりの、えんじ色の屋根の小屋。料金・定員はゲームの目安' },
    { name: '駒ヶ岳頂上山荘', map: '頂上山荘', lat: 35.787854, lon: 137.806565, sure: 'verified', lodge: 15000, cap: 100, tent: { price: 2000, where: '頂上山荘のテント場' }, water: 200, shop: true, meal: 1200, signal: true, verified: ['lodge', 'tent', 'water'], note: '中岳と木曽駒ヶ岳の鞍部に建つ小屋。東に石で囲ったテント場がある。料金・定員はゲームの目安' },
    { name: '頂上木曽小屋', map: '木曽小屋', lat: 35.789598, lon: 137.80286, sure: 'verified', lodge: 15000, cap: 80, water: 300, shop: true, signal: false, verified: ['lodge'], note: '木曽駒ヶ岳の山頂のすぐ西の下。赤い屋根に石を並べた小屋。料金・定員はゲームの目安' },
  ],
  heads: [
    { name: SENJO, lat: 35.777529, lon: 137.813573, sure: 'verified', note: '日本でいちばん高い所にある駅（2,612 m）。着いたらすぐに急がず、20〜30 分ほど体を慣らしてから歩き出そう。最終の時刻は季節と天気で変わるので、その日の案内で' },
  ],
  points: [
    { name: '信州駒ヶ岳神社', kind: 'landmark', lat: 35.777628, lon: 137.813148, sure: 'verified' },
    { name: '剣ヶ池', kind: 'pond', lat: 35.778671, lon: 137.815068, sure: 'verified' },
    { name: '八丁坂分岐', kind: 'landmark', lat: 35.780682, lon: 137.812556, sure: 'verified' },
    { name: NOKKOSHI, kind: 'col', lat: 35.783168, lon: 137.810244, sure: 'verified' },
    { name: '中岳の巻き道の分岐', kind: 'landmark', lat: 35.784445, lon: 137.807869, sure: 'verified' },
    { name: '頂上山荘分岐', kind: 'landmark', lat: 35.787499, lon: 137.806369, sure: 'verified' },
    { name: '三ノ沢分岐', kind: 'landmark', lat: 35.779163, lon: 137.808611, sure: 'verified' },
    { name: '極楽平', kind: 'landmark', lat: 35.776024, lon: 137.809355, sure: 'verified' },
    { name: '駒飼ノ池', kind: 'pond', lat: 35.787721, lon: 137.812442, sure: 'verified' },
    { name: '濃ヶ池', kind: 'pond', lat: 35.79481, lon: 137.816326, sure: 'verified' },
    { name: '濃ヶ池分岐', kind: 'landmark', lat: 35.79805, lon: 137.8187, sure: 'estimated' },
  ],
  spots: [],
  // 協議会は、宝剣岳を歩くときのヘルメットをすすめている
  zones: [
    { name: '宝剣岳の北の岩場', level: 2, from: '宝剣山荘', to: '宝剣岳' },
    { name: '宝剣岳の南の岩場', level: 2, from: '宝剣岳', to: '三ノ沢分岐' },
  ],
  courses: [
    {
      id: 'senjojiki', name: '千畳敷カールの散策（一周）', kind: '周回', stars: 1, area: '中央アルプス',
      stops: [SENJO, '剣ヶ池', '八丁坂分岐', '信州駒ヶ岳神社', SENJO], summits: [],
      stay: 'day', nights: 0, start: 9, plan: '日帰り（1 時間ほど）',
      winter: { stay: 'day', nights: 0, start: 9.5, turnBack: 14, plan: '冬も日帰り（駅のまわりまで）', hard: 'カールの底は、まわりの斜面から雪崩が届く。係の人の案内に従い、雪の多い日は駅から離れない' },
      note: '氷河が削ったお椀の形のカールを、池と花を見ながら一周する。山頂はない', unlock: { level: 1 },
      std: { min: 40, km: 0.9, src: 'ロープウェイの会社の案内（花や池を見る時間を入れて約 40 分）', incl: '花や池を見る時間' },
    },
    {
      id: 'kisokoma', name: '木曽駒ヶ岳（千畳敷カールから往復）', kind: 'ピストン', stars: 2, area: '中央アルプス',
      stops: UP.concat('木曽駒ヶ岳', DOWN), summits: ['木曽駒ヶ岳'],
      stay: 'day', nights: 0, start: 8.5, plan: '日帰り', winter: WINTER, spring: SPRING,
      note: 'ロープウェイで 2,612 m まで上がり、八丁坂の急な石の段を登って、白い砂れきの広い稜線を山頂へ', unlock: { level: 1 },
      std: { min: 230, km: 3.75, src: '雑誌のコース案内（往復 3 時間 50 分）。会社の案内は約 4 時間', legs: [...LEGS_UP, ...LEGS_DOWN] },
    },
    {
      id: 'kisotent', name: '木曽駒ヶ岳（頂上山荘でテント泊）', kind: 'ピストン', stars: 2, area: '中央アルプス',
      stops: [...UP.slice(0, -1), '駒ヶ岳頂上山荘', '木曽駒ヶ岳', '駒ヶ岳頂上山荘', ...DOWN.slice(1)], summits: ['木曽駒ヶ岳'],
      stay: 'tent', nights: 1, start: 9, plan: '1泊2日：駒ヶ岳頂上山荘のテント場',
      winter: { ...WINTER, stay: 'tent', nights: 1, plan: '1泊2日：頂上山荘のテント場（小屋は閉まる）' }, spring: SPRING,
      note: '中岳と木曽駒ヶ岳のあいだのテント場に泊まり、日の出は歩いて 20 分ほどの山頂で', unlock: { level: 3, courses: ['kisokoma'] },
      std: { min: 230, km: 3.75, src: '往復のコースと同じ', legs: [...LEGS_UP, ...LEGS_DOWN] },
    },
    {
      id: 'nogaike', name: '濃ヶ池の周回（木曽駒ヶ岳→馬の背→濃ヶ池）', kind: '周回', stars: 3, area: '中央アルプス',
      stops: [...UP, '木曽駒ヶ岳', '濃ヶ池分岐', '濃ヶ池', '駒飼ノ池', NOKKOSHI, '八丁坂分岐', SENJO], summits: ['木曽駒ヶ岳'],
      stay: 'day', nights: 0, start: 8, plan: '日帰り',
      winter: { ...WINTER, hard: '濃ヶ池の下は、雪崩の多い急な斜面を横切り、途中で下りる道もない' },
      spring: { ...SPRING, hard: '濃ヶ池と駒飼ノ池のあいだは、7 月の中ごろまで急な雪の斜面を横切る' },
      note: '山頂から馬の背を北東へ下り、氷河の跡の濃ヶ池へ。人の少ない静かな道で、7 月の中ごろまで雪が残る', unlock: { level: 4, courses: ['kisokoma'] },
      std: { min: 330, km: 6.4, src: 'ロープウェイの会社の案内（約 5 時間 30 分）', legs: LEGS_UP },
    },
    {
      id: 'hoken', name: '木曽駒ヶ岳と宝剣岳（千畳敷カールから往復）', kind: 'ピストン', stars: 4, area: '中央アルプス', helmet: 'recommended',
      stops: [...UP, '木曽駒ヶ岳', ...DOWN.slice(0, 4), '宝剣岳', ...DOWN.slice(3)], summits: ['木曽駒ヶ岳', '宝剣岳'],
      stay: 'day', nights: 0, start: 8, plan: '日帰り', winter: { ...WINTER, hard: ICE }, spring: { ...SPRING, hard: ICE },
      note: '木曽駒ヶ岳の帰りに、宝剣山荘から鎖をつかんで宝剣岳の岩の頂へ。同じ道を下りる', unlock: { level: 6, courses: ['kisokoma'] },
      std: { min: 260, km: 4.1, src: '雑誌のコース案内（約 4 時間 20 分）', legs: LEGS_UP },
    },
    {
      id: 'gokuraku', name: '宝剣岳の岩稜（極楽平→宝剣岳→乗越浄土）', kind: '周回', stars: 5, area: '中央アルプス', helmet: 'recommended',
      stops: [SENJO, '極楽平', '三ノ沢分岐', '宝剣岳', '宝剣山荘', '八丁坂分岐', SENJO], summits: ['宝剣岳'],
      stay: 'day', nights: 0, start: 8, plan: '日帰り', winter: { ...WINTER, hard: ICE }, spring: { ...SPRING, hard: ICE },
      note: '極楽平から稜線に出て、長い鎖場が続く南の岩稜を宝剣岳へ。短いけれど、落ちれば助からない所が続く', unlock: { level: 9, courses: ['hoken'] },
      std: { min: 150, km: 2.5, src: '歩いた記録（2.4 km、登り 282 m）' },
    },
  ],
};

/** 範囲・標高のもと・天気・季節の説明 */
const def: RegionDef = {
  id: 'kisokoma', name: '中央アルプス', note: '千畳敷カールから木曽駒ヶ岳と宝剣岳へ。ロープウェイで 2,612 m まで上がり、白い花こう岩の稜線を歩く',
  lonW: 137.78, lonE: 137.85, latN: 35.812, latS: 35.757,
  // 範囲の全部に DEM5A がある（航空レーザ測量・写真測量）ので、全部を差し替える。もとの 10 m の標高は、ふちをまわりの山へつなぐ所だけ
  fine: [{ x0: 0, x1: 6315, z0: 0, z1: 6090, blend: 90 }], cell: 15, dem: { kind: 'dem_png', z: 14 },
  sun: { lat: 35.78, lon: 137.81 }, vegShift: 0, above: 'haimatsu', alpine: true, thinAir: 'quick', signalY: [2620, 2900], signalDir: [1, 0], signalHead: 260, ridgeY: 2700,
  climate: { storms: { 12: 0.04, 15: 0.17, 18: 0.05 }, noon: { 9: [0.25, 0], 12: [0.5, 0.35], 15: [0.45, 0.4] } },
  season: {
    spring: { note: 'まだ一面の雪で、千畳敷でも 3 m 前後。八丁坂は急な雪の斜面で、アイゼン・ピッケルが必要' },
    rainy: { note: '道の雪はほぼ消えるが、岩の溝やくぼ地には残る。雷鳥のひなや、早い花に会える' },
    summer: { note: 'カールの花の盛り。休日はロープウェイに長い列。午後はガスと雷、着いてすぐの高山病に注意' },
    autumn: { note: '9 月下旬から 10 月上旬がカールの紅葉の見ごろ。ロープウェイも混む。朝晩は氷点下になることも' },
    winter: { note: 'ロープウェイは冬も動くが、八丁坂は雪崩の通り道で、稜線は強い風と氷。上級者向け' },
  },
  parkRule: '中央アルプス国定公園では、決められたテント場以外でテントは張れない（命を守るための緊急のビバークを除く）',
};

const region: KitRegion = {
  id: 'kisokoma', name: '中央アルプス', scope: 'all', alpine: true, budgetMB: 1.5, official, def, practice,
  counts: { chain: 9, bridge: 2, way: 15, hut: 5, src: '鎖は山行記録 9 件の写真、橋は空中写真、小屋は国土地理院の地図' },
  lines: {
    west: { via: [JINJA, [35.779208, 137.812884], [35.780587, 137.812485], [35.782802, 137.81067], JODO] },
    east: { via: [[35.777719, 137.813492], KEN, [35.779564, 137.813498], [35.780587, 137.812485]] },
    ridge: { via: [JODO, SANSO, MAKIBUN, NAKA, CHOJOBUN, [35.789547, 137.804571]] },
    maki: { via: [CHOJOBUN, [35.7862, 137.806251], [35.785098, 137.807128], MAKIBUN] },
    ina: { via: [JODO, [35.784051, 137.819703]] },
    /** 三ノ沢分岐 → 宝剣岳 → 宝剣山荘の南 */
    hoken: { via: [SANNO, [35.781380, 137.809150], SANSO], smooth: 1.5 },
  },
};
export default region;
