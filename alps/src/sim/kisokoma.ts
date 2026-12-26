// 中央アルプス（木曽駒ヶ岳・宝剣岳）の中身：地点・小屋・コース。
// 位置は国土地理院の地図と空中写真・標高データ、OpenStreetMap（© OpenStreetMap contributors）から読んだ。
// 小屋の料金・定員・水の値段はゲーム上の目安（推定）。営業の期間は hutopen.ts、ロープウェイの時刻は rides.ts
import type { PracticeRegion } from './practice.ts';

export const SENJO = '千畳敷駅（駒ヶ岳ロープウェイ）', NOKKOSHI = '乗越浄土', NAKADAKE = '中岳（中央アルプス）';

export const KISOKOMA: PracticeRegion = {
  id: 'kisokoma',
  peaks: [
    { name: '木曽駒ヶ岳', alt: 2956, rank: '百名山', area: '中央アルプス', note: '中央アルプスの最高峰。広い山頂に神社が 2 つあり、御嶽山・北アルプス・南アルプス・富士山をぐるりと見わたせる', kana: 'きそこまがたけ', map: '駒ヶ岳', lat: 35.789551, lon: 137.804563, sure: 'verified' },
    { name: '宝剣岳', alt: 2931, area: '中央アルプス', note: '千畳敷カールの上にそびえる岩の峰。山頂の岩の上に立てるのは数人で、北も南も鎖場が続く', kana: 'ほうけんだけ', fine: true, lat: 35.781423, lon: 137.809153, sure: 'verified' },
    { name: NAKADAKE, alt: 2925, area: '中央アルプス', note: '宝剣山荘と木曽駒ヶ岳のあいだの、丸い大岩が立ち並ぶ頂', kana: 'なかだけ', map: '中岳', fine: true, lat: 35.786168, lon: 137.807643, sure: 'verified' },
    { name: '伊那前岳', alt: 2884, area: '中央アルプス', note: '乗越浄土から東へのびる尾根の頂。千畳敷カールと宝剣岳の岩壁を見下ろす', kana: 'いなまえだけ', lat: 35.784051, lon: 137.819703, sure: 'verified' },
    { name: '和合山', alt: 2911, area: '中央アルプス', note: '乗越浄土と伊那前岳のあいだの頂', kana: 'わごうやま', lat: 35.784176, lon: 137.814164, sure: 'verified' },
  ],
  huts: [
    { name: 'ホテル千畳敷', lat: 35.777673, lon: 137.813802, sure: 'verified', lodge: 15000, cap: 80, water: 200, shop: true, meal: 1200, charge: 'guest', bath: '夕方', signal: true, cafe: '飲み物と軽食', verified: ['lodge', 'signal'], note: 'ロープウェイの駅とつながった、2,612 m のホテル。料金・定員はゲームの目安' },
    { name: '宝剣山荘', lat: 35.783111, lon: 137.808947, sure: 'verified', lodge: 15000, cap: 100, water: 300, shop: true, meal: 1200, signal: true, verified: ['lodge', 'meal'], note: '乗越浄土のすぐ先、宝剣岳の北の登り口に建つ小屋。ヘルメットを借りられる。料金・定員はゲームの目安' },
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
  zones: [],
  courses: [
    {
      id: 'kisokoma', name: '木曽駒ヶ岳（千畳敷カールから往復）', kind: 'ピストン', stars: 2, area: '中央アルプス',
      stops: [SENJO, '八丁坂分岐', NOKKOSHI, '宝剣山荘', NAKADAKE, '頂上山荘分岐', '木曽駒ヶ岳', '頂上山荘分岐', NAKADAKE, '宝剣山荘', NOKKOSHI, '八丁坂分岐', SENJO], summits: ['木曽駒ヶ岳', NAKADAKE],
      stay: 'day', nights: 0, start: 8.5, plan: '日帰り',
      note: 'ロープウェイで 2,612 m まで上がり、八丁坂の急な石の段を登って、白い砂れきの広い稜線を山頂へ', unlock: { level: 1 },
    },
  ],
};
