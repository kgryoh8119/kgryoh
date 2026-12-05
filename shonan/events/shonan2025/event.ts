// 第20回 湘南国際マラソン（2025年12月7日）
import type { MarathonEvent } from '../../src/event-types';
import type { Results } from '../../src/race';
import type { MapData } from '../../src/world';
import results from '../../data/results2025.json';
import mapJson from '../../data/map.json';
import far from '../../data/far.json';
import { buildLandmarks, dropOverlaps } from '../../src/landmarks';

const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 3600 + m * 60; };
const map = mapJson as unknown as MapData;

const EVENT: MarathonEvent = {
  id: 'shonan2025',
  title: '第20回 湘南国際マラソン',
  date: '2025年12月7日（日）',
  route: '大磯〜江の島〜二宮',
  results: results as unknown as Results,
  map,
  gun: hm('9:00'), limit: hm('15:30'), startClose: hm('9:30'),
  // 給水ポイント（マイボトルに注ぐジャグの並ぶ所）：公式は「約200か所」。2.5km ごとと仮定（推定）
  waterKm: Array.from({ length: 16 }, (_, i) => 2.5 * (i + 1)),
  food: [ // 公式の給食リスト
    { km: 10.8, name: '第1給食 茅ヶ崎公園', items: 'ハニードーナツ・レーズン' },
    { km: 14.2, name: '第2給食 辻堂海浜公園西駐車場', items: '不二家チョコ・レーズン' },
    { km: 19.2, name: '第3給食 中部バス駐車場', items: 'エナジージェル・レーズン' },
    { km: 23.9, name: '第4給食 浜須賀', items: 'ういろう・レーズン' },
    { km: 28.3, name: '第5給食 相模川流域下水道左岸処理場', items: 'バナナ・MANABAR' },
    { km: 33.9, name: '第6給食 唐ケ原', items: 'バナナ・湘南バターどら焼き' },
  ],
  medic: [ // 救護所（公式：往路・復路の距離）
    { name: '大磯港駐車場', km: [2.2, 35.0] }, { name: '湘南ひらつかビーチセンター', km: [6, 30.8] },
    { name: '相模川流域下水道左岸処理場', km: [8.5, 28.3] }, { name: '茅ヶ崎公園', km: [10.8, 26.2] },
    { name: '辻堂海浜公園西駐車場', km: [14.4, 22.5] }, { name: '中部バス駐車場', km: [17.7, 19.2] },
  ],
  toiletKm: [5.1, 10.8, 14.2, 19.2, 20.2, 21.9, 28.3, 35.0, 35.3], // 仮設トイレ：関門を中心に（公式）。20.2・35.3 は当日の距離看板の写真（「20km 次のトイレまで 200m」「35km … 300m」）から
  // 「大磯会場 スタート誘導」資料：8:00〜8:35 は会場内（第3駐車場・カーブ・くず川沿い・ホテル会場内山側）、8:35 から順にバイパスへ。
  // 人数・幅・長さ・1 列の人数・出る順は資料どおり、位置（後ろ・左）は資料の航空写真からの推定
  blocks: [
    { n: 1800, name: 'A', where: '第3駐車場', b: 30, l: 34, w: 6, len: 90, row: 12, go: hm('8:35') },
    { n: 2700, name: 'B', where: '第3駐車場', b: 25, l: 48, w: 10, len: 100, row: 20, go: hm('8:36') + 30 },
    { n: 1800, name: 'C', where: '第3駐車場手前のカーブ', b: 150, l: 40, w: 6, len: 120, row: 12, go: hm('8:38') },
    { n: 4200, name: 'D', where: 'くず川沿い', b: 330, l: 105, w: 6, len: 200, row: 12, go: hm('8:39') },
    { n: 3000, name: 'E', where: 'プリンスホテル会場内 山側', b: 190, l: 32, w: 5.5, len: 175, row: 11, go: hm('8:40') },
    { n: 3000, name: 'F', where: 'プリンスホテル会場内 山側', b: 190, l: 39, w: 5.5, len: 175, row: 11, go: hm('8:42') },
    { n: 3000, name: 'G', where: 'プリンスホテル会場内 山側', b: 190, l: 46, w: 5.5, len: 175, row: 11, go: hm('8:44') },
  ],
  // 10km：フルの E〜G が出たあとのプリンスホテル会場内で待ち、9:31 から列へ（推定）
  block10: { n: 1, name: '10km', where: 'プリンスホテル会場内 山側', b: 190, l: 39, w: 19, len: 180, row: 30, go: hm('9:31') },
  start: { kind: 'tower', side: -9.5 }, // 写真：道の右（海側）の白い台。上にスターターと来賓
  cams: [['花水川橋', '花水川橋'], ['湘南大橋', '湘南大橋（相模川）'], ['柳島スポーツ公園', '柳島'], ['辻堂海浜公園', '辻堂海浜公園'], ['鵠沼海浜公園', '鵠沼海浜公園'], ['新江ノ島水族館', '新江ノ島水族館前']],
  views: [],
  sun: { lat: 35.31, lon: 139.37, doy: 341 }, // 12 月 7 日
  far,
  decorate: buildLandmarks,
  dropBuildings: dropOverlaps,
  sources: '第20回湘南国際マラソン公式サイト（shonan-kokusai.jp：年代別順位・大会要項・競技マニュアル・給食リスト・救護所・大磯会場スタート誘導資料）、国土地理院（地理院タイル・標高タイル）、CMU Graphics Lab Motion Capture Database（mocap.cs.cmu.edu）、OpenStreetMap、当日の写真（ランナーのブログ・大会のプレスリリース）。',
};
export default EVENT;
