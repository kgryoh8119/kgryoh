// 確認モード：山・小屋・登山口・槍の穂先の見どころを一覧から選んで、空から自由に見て回る
import { yardFences } from '../sim/yardfence.ts';
import { hutSite } from '../sim/hutsites.ts';
import { kappaXZ } from '../sim/kappabashi.ts';
import { myoXZ } from '../sim/myojin.ts';
import { yokXZ } from '../sim/yokoo.ts';
import { shiXZ } from '../sim/shinmura.ts';
import { spanDeckY, spanXZ } from '../sim/spans.ts';
import { wayPoint } from '../sim/ways.ts';
import { frontSide, routeBld } from '../sim/routehuts.ts';
import { besideXZ } from '../sim/routebits.ts';
import { TAS, TAS_SPANS, tasXZ } from '../sim/tashiro.ts';
import { vcXZ } from '../sim/kamiterm.ts';
import { OKU, pierXZ } from '../sim/okumiya.ts';
import { TAISHO } from '../sim/taisho.ts';
import { DAM, ICHI_LOTS, ichiXZ } from '../sim/ichi.ts';
import { TRIPLE } from '../sim/alpsgear.ts';
import { koyariRail, railAt } from '../sim/koyari.ts';
import type { Terrain, Place } from '../sim/terrain.ts';
import { guideposts } from '../sim/guideposts.ts';
import { fromLonLat, heightAt, nearestTrail, nearestTrailInside, placeByName } from '../sim/terrain.ts';
import { roomBox, roomFor } from '../sim/interior.ts';
import { treesNear } from '../sim/trees.ts';
import { SEASONS, type Fall, type SeasonId } from '../sim/season.ts';
import type { WeatherKind } from '../sim/weather.ts';
import type { Heard, SoundMode } from './sound.ts';

export interface Spot {
  group: string;
  name: string;
  /** 見る点と、そこを見るカメラ（向き・見下ろす角度・距離） */
  focus: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  dist: number;
  /** 自分が立つ所（なければ近くの登山道） */
  stand?: { x: number; z: number };
  /** 始める地点（地名） */
  place: string;
  /** 小屋の中に入る（place の id） */
  inside?: string;
  /** この季節で見せる（雪庇・割れ目など、季節でしか見られないもの） */
  season?: SeasonId;
  /** 秋の日付（season.ts の FALLS） */
  fall?: Fall;
  /** この天気で見せる（なければ快晴） */
  weather?: WeatherKind;
}

/** カメラの位置 from から look を見る、をカメラの向き・角度・距離に直す（[x, z, y] の並び） */
export function aim(from: [number, number, number], look: [number, number, number]) {
  const dx = look[0] - from[0], dz = look[1] - from[1], dy = look[2] - from[2];
  const dist = Math.max(1, Math.hypot(dx, dy, dz));
  return { focus: { x: look[0], y: look[2], z: look[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(Math.max(-1, Math.min(1, -dy / dist))), dist };
}

/** 形を調べた短い橋（sim/spans.ts）：[橋の番号, 名前, 目の位置, 見る先]。u は登りの手前の端→先の端、v は登りの右、高さは手前の床から */
type SpanView = [number, string, [number, number, number], [number, number, number]];
const SPAN_VIEWS: Record<string, { group: string; place: string; views: SpanView[] }> = {
  alps: { group: '槍沢・徳沢の橋', place: '横尾山荘', views: [
    [3, '一ノ俣橋：手前から', [-6, 0.4, 2.3], [12, 0, 0.2]], [3, '一ノ俣橋：橋の上', [2, 0.1, 1.75], [16, 0, 0.5]], [3, '一ノ俣橋：下流の横から', [5, -15, 1.4], [12, 0, -0.4]],
    [4, '二ノ俣橋：手前から', [-4.5, 0.6, 2.1], [10, 0, 0.3]], [4, '二ノ俣橋：下流の横から', [7.4, -9.5, -0.7], [10.4, 0, -0.1]], [4, '二ノ俣橋：橋の上', [1.5, 0, 1.75], [14, 0, 0.5]],
    [2, '槍見沢の橋', [-3.4, -2.6, 1.7], [2.6, 0.1, -0.2]], [2, '槍見沢の橋：沢の上手から', [5.6, 7.6, 3.4], [2.3, 0, -0.5]],
    [0, '徳沢の手前の橋', [-6, 2.6, 2.4], [7, 0, 0]], [1, '徳澤園の前の橋', [-6, 2.4, 2.2], [4, 0, 0]],
  ] },
  tanzawa: { group: '大倉尾根', place: '花立山荘', views: [
    [0, 'やせた鞍部の橋：手前から', [-3.4, 0.2, 2.1], [9, 0, 0.4]], [0, 'やせた鞍部の橋：左の横から', [2.5, -7.5, 1.6], [9.5, 0, 0]], [0, 'やせた鞍部の橋：右の横から', [2.5, 7, 2.2], [10, 0, 0.1]],
  ] },
};
/** 階段・木道など、形を決めた区間（sim/ways.ts）：[区間の名前, 見る人の立つ所の割合, 見る先の割合, 目の高さ, 登りの右へずらす m] */
const WAY_VIEWS: Record<string, { group: string; place: string; views: [string, number, number, number, number?][] }> = {
  alps: { group: '槍沢の道', place: '槍沢ロッヂ', views: [
    ['一ノ俣の手前の石段', 0.45, 0.5, 2], ['一ノ俣橋の先の短い木道', 0, 0.4, 2], ['二ノ俣橋の先の石と丸太の道', 0.1, 0.3, 2], ['赤沢の押し出しのガレ場', 0.4, 0.5, 2.2], ['沢のわきの砂と平石の道', 0.5, 0.52, 2], ['岩と石くずのつづら折り', 0.3, 0.315, 2.2],
  ] },
  tanzawa: { group: '大倉尾根', place: '花立山荘', views: [
    ['見晴茶屋の先の最初の階段', 0.3, 0.42, 2], ['モミジ坂の木道', 0.2, 0.36, 2], ['浮き石のガレ場', 0.2, 0.55, 2], ['駒止茶屋の手前の急な階段', 0.3, 0.38, 2],
    ['堀山の東を巻く道', 0.3, 0.46, 2], ['堀山の家への登り返し', 0.35, 0.47, 2], ['堀山の家の上の岩の急登', 0.3, 0.38, 2], ['天神尾根分岐の下の階段', 0.4, 0.46, 2], ['茅場平の木道', 0.35, 0.45, 2.1],
    ['針葉樹のわきの階段', 0.4, 0.5, 2], ['花立の階段', 0.2, 0.27, 2], ['花立の階段', 0.72, 0.4, 2.6], ['花立ノ頭の木道', 0.02, 0.6, 2.2], ['やせた鞍部へ下る急な木の階段', 0, 0.45, 2.1], ['やせた鞍部へ下る急な木の階段', 0.95, 0.35, 1.8], ['笹原の階段', 0.2, 0.36, 2], ['山頂直下の階段', 0.35, 0.6, 2],
  ] },
};
/** 2 つのルートの建物：[一覧の名前, 地名（#棟の役）か own, 正面（建物の座標。null は表の向き）, 目の位置, 見る先]。正面から見て右 u、手前 v、高さは床から */
type HutView = [name: string, key: string, front: [number, number] | null, eye: [number, number, number], to: [number, number, number]];
const HUT_VIEWS: Record<string, { group: string; views: HutView[] }> = {
  alps: { group: '槍沢ルートの小屋', views: [
    ['槍沢ロッヂ：庭から', '槍沢ロッヂ', [0, 1], [-3, 32, 5], [-1, 6, 1.5]], ['槍沢ロッヂ：登山道から', '槍沢ロッヂ', [0, 1], [-24, 14, 4], [0, 2, 2.5]],
    ['ババ平：石の小屋', 'babahut', null, [-6, 9.5, 2.6], [0, 0, 1.2]], ['ババ平：トイレ', 'babawc', null, [-6, 10, 2.8], [0, 0, 1.5]],
    ['横尾山荘：正面', '横尾山荘', [0, -1], [-7, 24, 4], [0, 3, 3]], ['横尾避難小屋', '横尾避難小屋', [1, 0], [9, 14, 3], [0, 0, 1.8]], ['横尾のトイレ', '横尾山荘#wc', [0, -1], [6, 12, 2.8], [0, 0, 1.8]],
    ['徳澤園：本館', '徳澤園#honkan', [-1, 0], [-7, 19, 3.5], [0, 2, 2.5]], ['徳澤園：本館と別棟', '徳澤園#honkan', [-1, 0], [14, 22, 9], [0, -2, 2]], ['明神館', 'myojinkan', null, [-14, 22, 5], [0, 2, 2.5]],
  ] },
  tanzawa: { group: '大倉尾根の小屋', views: [
    ['丹沢ベースの小屋', 'tanbase', null, [-6, 9, 2.5], [0, 0, 1.2]], ['観音茶屋', 'kannon', null, [9, 7, 2.5], [3, -1, 1]], ['観音茶屋：デッキとトイレ', 'kannonwc', null, [-9, 8, 3], [-1, 0, 0.8]],
    ['見晴茶屋：デッキの側', '見晴茶屋', [-1, 0], [7, 12, 3.5], [0, 1, 2]], ['見晴茶屋：登山道から', '見晴茶屋', [-1, 0], [-9, 12, 0.8], [0, 2, 1.6]], ['駒止茶屋：正面', '駒止茶屋', [1, 0], [3.4, 15.5, 1.9], [-0.2, 0, 2.6]],
    ['堀山の家：正面', '堀山の家', [0, -1], [-1.5, 21, 3.4], [0.6, 4, 2.2]], ['堀山の家：谷側のわき', '堀山の家', [0, -1], [6.4, 14.5, 1.8], [2.8, 0, 1.9]], ['花立山荘：正面', '花立山荘', [0, 1], [-7, 20, 3], [0, 3, 1.6]],
  ] },
};
function hutViews(t: Terrain, out: Spot[]) {
  const V = HUT_VIEWS[t.region.id];
  for (const [name, key, front, eye, to] of V?.views ?? []) {
    const [nm, part] = key.split('#'), hb = t.blds.find((q) => q.own === nm) ?? t.huts.find((q) => q.name === nm && (part ? q.block?.def.part === part : !q.annex));
    if (!hb) continue;
    const [a, b] = front ?? frontSide(hb.rot, routeBld(hb.own)!.front), cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
    const w = ([u, v, h]: [number, number, number]): [number, number, number] => { const x = u * b + v * a, z = -u * a + v * b; return [hb.x + x * cs + z * sn, hb.z - x * sn + z * cs, hb.floor + h]; };
    const e = w(eye);
    e[2] = Math.max(e[2], heightAt(t, e[0], e[1]) + 1.5);
    const near = [...t.places].filter((p) => p.kind === 'hut' || p.kind === 'trailhead').sort((p, q) => Math.hypot(p.x - hb.x, p.z - hb.z) - Math.hypot(q.x - hb.x, q.z - hb.z))[0];
    out.push({ group: V.group, name, ...aim(e, w(to)), place: near.name });
  }
}
/** 道ばたの小物と道標：[一覧の名前, 道の点（緯度・経度・登りの方位）, 目の位置, 見る先]。登りで右 off、先 on、その点の地面からの高さ */
type BitView = [name: string, at: [number, number, number], eye: [number, number, number], to: [number, number, number]];
const BIT_VIEWS: Record<string, { group: string; place: string; views: BitView[] }> = {
  alps: { group: '槍沢の道ばた', place: '槍沢ロッヂ', views: [
    ['一ノ俣の道標', [36.314639, 137.698498, 328], [0.6, -4, 1.7], [0.8, 1, 1.2]], ['石を詰めた護岸', [36.315886, 137.693993, 260], [-6, -6, 1.6], [-1, 2, 0]], ['槍沢ロッヂの下の広場', [36.318227, 137.683238, 305], [1, -8, 2.2], [-2.5, 1, 0.4]],
    ['赤沢の渡し板', [36.320738, 137.679333, 348], [0.6, -9, 2], [0, 3, 0.4]], ['大曲りの道標', [36.330524, 137.670521, 299], [0.6, -5, 1.7], [0, 1, 1.2]], ['岩のペンキの印', [36.333308, 137.658788, 270], [0.4, -6, 1.7], [0, 2, 0.2]],
  ] },
  tanzawa: { group: '大倉尾根の道ばた', place: '見晴茶屋', views: [
    ['登山口の門柱と案内板', [35.407915, 139.164866, 345], [0.3, -9, 1.8], [1.2, 2, 1.1]], ['配水場の柵と蛇口', [35.409545, 139.163717, 11], [1, -6, 1.6], [-3, 1, 0.6]], ['えぐれた土の道', [35.412117, 139.162027, 344], [0, -7, 1.6], [0, 4, 0.3]],
    ['雑事場ノ平のベンチと道標', [35.418070, 139.162262, 356], [-0.5, -6.5, 1.7], [0.6, 0, 0.6]], ['一本松の道標', [35.423392, 139.165220, 12], [-0.4, -4.5, 1.6], [1, 0.5, 1.1]], ['駒止茶屋の上のベンチ', [35.428986, 139.165108, 332], [0.2, -6, 1.7], [0, 1, 0.4]],
    ['番号標識（37 番）', [35.444077, 139.162671, 9], [-0.4, -3, 1.5], [1.5, 0, 1]], ['金冷シの道標', [35.449831, 139.160924, 2], [-0.6, -6, 1.8], [0.2, 1, 1.2]],
  ] },
};
function bitViews(t: Terrain, out: Spot[]) {
  const V = BIT_VIEWS[t.region.id];
  for (const [name, at, eye, to] of V?.views ?? []) {
    const w = ([off, on, h]: [number, number, number]): [number, number, number] => { const p = besideXZ(t.meta, at, off, on); return [p.x, p.z, heightAt(t, p.x, p.z) + h]; }, s = besideXZ(t.meta, at, 0, eye[1] - 4); // 立つ所はカメラの後ろ（見る物を隠さない）
    out.push({ group: V.group, name, ...aim(w(eye), w(to)), place: V.place, stand: { x: s.x, z: s.z } });
  }
}
/** 緯度・経度で決めた見どころ：[一覧の名前, 目の位置（緯度・経度・地面からの高さ）, 見る先]。立つ所は、目の位置に近い登山道 */
type LL = [number, number, number];
const RIDGE_VIEWS: Record<string, { group: string; place: string; views: [name: string, eye: LL, to: LL][] }[]> = {
  tanigawa: [{ group: '谷川岳：天神尾根から2つの山頂', place: 'トマの耳', views: [
    ['天神平駅の正面', [36.81802, 138.94985, 3], [36.81824, 138.95012, 5]], ['田尻尾根の分かれの道標', [36.820315, 138.94684, 1.7], [36.82036, 138.94675, 1.5]], ['厚い板の木道', [36.82018, 138.94628, 1.7], [36.82007, 138.94596, 0.4]],
    ['天神峠の分かれの道標と地図の板', [36.819975, 138.94407, 1.7], [36.82, 138.94396, 1.3]], ['ブナ林の根と石の道', [36.820064, 138.945925, 1.6], [36.820002, 138.94567, 0.3]], ['熊穴沢避難小屋と道標', [36.82334, 138.93612, 2], [36.82326, 138.93604, 1.6]],
    ['熊穴沢避難小屋の上の岩の溝', [36.82364, 138.93564, 1.7], [36.8238, 138.93548, 1]], ['天神尾根の1つ目の鎖場', [36.82464, 138.9347, 1.7], [36.8248, 138.9346, 1.6]], ['天神尾根の2つ目の鎖場', [36.8268, 138.9336, 1.7], [36.827, 138.93352, 1.4]],
    ['天狗の留まり場', [36.82761, 138.93321, 1.8], [36.82775, 138.933085, 2]], ['天狗の留まり場の先の短い木道', [36.8279, 138.93269, 1.7], [36.82797, 138.93257, 0.2]], ['天神ザンゲ岩', [36.83072, 138.9305, 1.8], [36.83088, 138.93051, 1.3]],
    ['ササの中の土止めの階段', [36.83143, 138.930558, 1.8], [36.83164, 138.930558, 0.8]], ['肩の広場の下の枕木の階段', [36.83228, 138.93034, 1.8], [36.83256, 138.93027, 2]], ['肩の広場とケルン', [36.83314, 138.93047, 1.8], [36.8332, 138.930376, 2.2]],
    ['谷川岳肩の小屋の正面', [36.8331, 138.92995, 1.8], [36.83301, 138.92978, 2]], ['肩の小屋と肩の広場を空から', [36.83255, 138.9309, 30], [36.83305, 138.93, 0]], ['小屋の北西のトイレ', [36.83317, 138.92946, 2.6], [36.8331, 138.92961, 1.4]],
    ['トマの耳（山頂の柱）', [36.834385, 138.930175, 1.7], [36.834383, 138.930219, 1]], ['オキの耳（山頂の柱）', [36.8372, 138.93019, 1.7], [36.837165, 138.93016, 0.9]], ['トマの耳とオキの耳の稜線', [36.83462, 138.93018, 7], [36.8362, 138.9302, 4]],
  ] }, { group: '谷川岳：西黒尾根', place: 'トマの耳', views: [
    ['西黒尾根の登山口の標識', [36.836625, 138.96059, 1.7], [36.83667, 138.96049, 1.4]], ['西黒尾根の鉄塔の下', [36.83802, 138.959, 1.7], [36.838015, 138.95875, 5]], ['西黒尾根の木の根の急登', [36.83529, 138.9511, 1.7], [36.8352, 138.95098, 1]],
    ['西黒尾根の1つ目の鎖場', [36.83218, 138.94548, 1.7], [36.83213, 138.94525, 2]], ['西黒尾根の2つ目の鎖場', [36.83204, 138.9448, 1.7], [36.83193, 138.9446, 2]], ['西黒尾根の3つ目の鎖場', [36.83143, 138.943, 1.7], [36.83137, 138.94284, 1]],
    ['ラクダの背', [36.831262, 138.942145, 1.8], [36.8313, 138.94205, 1]], ['ガレ沢のコルの石標', [36.831475, 138.94095, 1.5], [36.831425, 138.94091, 0.6]], ['ガレ沢のコルの上の鎖の溝', [36.83146, 138.9403, 1.7], [36.83145, 138.94005, 1.8]],
    ['氷河の跡の滑らかな一枚岩', [36.83207, 138.93418, 1.8], [36.832, 138.93393, 0.6]], ['ザンゲ岩', [36.83181, 138.93359, 1.8], [36.83171, 138.93341, 2.4]], ['肩の広場の東の端の鉄の道標', [36.83287, 138.93118, 1.7], [36.83295, 138.93098, 1.4]],
  ] }],
  alps: [{ group: '燕岳：合戦尾根から山頂', place: '燕岳', views: [
    ['中房温泉の登山口', [36.39276, 137.74726, 1.7], [36.39281, 137.74701, 1.5]], ['第一ベンチと水場', [36.39129, 137.74274, 1.7], [36.39123, 137.74261, 1.2]], ['第三ベンチ', [36.38947, 137.7334, 1.8], [36.38944, 137.73326, 0.9]],
    ['第三ベンチの上の階段', [36.38956, 137.73198, 1.9], [36.389622, 137.7317, 2.4]], ['第三ベンチの上の階段：横から', [36.3898, 137.73232, 1.6], [36.38965, 137.73227, 1]], ['合戦小屋の手前の「あと10分」の板', [36.39149, 137.72744, 1.7], [36.39154, 137.72738, 1]],
    ['合戦小屋の正面', [36.39375, 137.72699, 2.4], [36.39359, 137.7269, 1.6]], ['合戦小屋：開いた壁の中と机', [36.393655, 137.72696, 1.7], [36.39358, 137.72695, 1.3]], ['合戦小屋のトイレ', [36.39369, 137.72699, 2], [36.39378, 137.72688, 1.4]],
    ['合戦沢ノ頭の長いすと三角点', [36.39532, 137.7255, 2], [36.395395, 137.72533, 0.3]], ['燕山荘のテント場', [36.4005, 137.71556, 16], [36.40023, 137.71544, 0]], ['燕山荘のテント場のトイレ', [36.40026, 137.71538, 1.8], [36.40033, 137.71534, 1.3]],
    ['イルカ岩', [36.401725, 137.714503, 1.6], [36.401648, 137.714385, 1.6]], ['大きな岩', [36.402982, 137.713755, 2.5], [36.402766, 137.713421, 2.5]], ['メガネ岩', [36.404221, 137.713278, 1.4], [36.404289, 137.71336, 3.2]],
    ['燕岳の山頂の下の分かれ道', [36.405975, 137.71283, 1.7], [36.40606, 137.712745, 1.2]], ['燕岳の山頂の下の丸太の階段', [36.406009, 137.712791, 2], [36.406082, 137.712674, 1.4]], ['燕岳の山頂の岩', [36.4067, 137.7128, 2], [36.406878, 137.712749, 2]],
    ['燕山荘から燕岳への稜線を空から', [36.400026, 137.714469, 140], [36.402639, 137.713688, 0]],
  ] }, { group: '北穂高岳：横尾から南稜・北峰', place: '北穂高岳', views: [
    ['横尾岩小屋跡の大岩と道標', [36.30142, 137.69152, 1.8], [36.30158, 137.69153, 1.6]], ['本谷橋：右岸の上から', [36.30752, 137.67798, 5], [36.30733, 137.67788, 0]], ['本谷橋：左岸のたもとから', [36.307446, 137.677962, 1.7], [36.30733, 137.677893, 0.6]],
    ['本谷橋の先の大きな石の急登', [36.307311, 137.677306, 1.8], [36.307305, 137.67717, 1]], ['青ガレ：手前から', [36.30376, 137.67126, 1.8], [36.3035, 137.67129, 0.8]], ['青ガレ：空から', [36.303, 137.671, 28], [36.30342, 137.6715, 0]],
    ['Sガレの板と空き地', [36.29846, 137.67074, 1.9], [36.29829, 137.67065, 0.4]], ['Sガレの先の石畳', [36.297992, 137.670313, 1.8], [36.297868, 137.67008, 0.6]], ['涸沢ヒュッテと涸沢小屋の分かれ', [36.2949, 137.66445, 1.7], [36.29484, 137.66415, 1.2]],
    ['涸沢ヒュッテへの大きな石段', [36.294221, 137.664177, 1.8], [36.294136, 137.664104, 0.8]], ['クロユリスラブ', [36.29874, 137.65899, 1.7], [36.29896, 137.65887, 1]], ['南稜の角材の階段', [36.2999, 137.65723, 1.7], [36.2998, 137.65695, 1.2]],
    ['南稜のハシゴ：短いハシゴの下から', [36.299425, 137.655868, 1.7], [36.29933, 137.655823, 3]], ['南稜の長いハシゴ', [36.299324, 137.655824, 1.7], [36.299272, 137.655792, 4]], ['南稜の新しい角材の階段', [36.30006, 137.65488, 1.7], [36.3002, 137.65468, 1.5]],
    ['標高 3000 m の板', [36.30114, 137.6538, 1.7], [36.30118, 137.65364, 0.8]], ['南稜のテント場', [36.30212, 137.65235, 9], [36.30178, 137.6528, 0]], ['南峰と北峰の分かれ', [36.30215, 137.6522, 1.7], [36.30226, 137.652215, 1.4]],
    ['南峰の東を回る道', [36.302424, 137.652293, 1.8], [36.302581, 137.652368, 1]], ['北穂高岳の北峰（山頂の標識）', [36.303478, 137.652635, 1.6], [36.30353, 137.65265, 1.3]], ['北峰から小屋への石段', [36.30356, 137.65272, 7], [36.30383, 137.6529, 0]],
    ['北穂高小屋の前のテラス', [36.30373, 137.65287, 2], [36.30382, 137.652885, 0.6]],
  ] }],
};
function ridgeViews(t: Terrain, out: Spot[]) {
  for (const V of RIDGE_VIEWS[t.region.id] ?? []) for (const [name, a, b] of V.views) {
    const w = ([lat, lon, h]: LL): [number, number, number] => { const [x, z] = fromLonLat(t, lon, lat); return [x, z, heightAt(t, x, z) + h]; }, e = w(a), s = nearestTrailInside(t, e[0], e[1], 60, 1);
    out.push({ group: V.group, name, ...aim(e, w(b)), place: V.place, stand: s ? { x: s.x, z: s.z } : undefined });
  }
}
/** 山荘の前の庭：[一覧の名前, 小屋, 目の位置, 見る先, 立つ所]。小屋の表（hutsites.ts）の基準点からの東・南と、標高（m） */
const YARD_VIEWS: [name: string, hut: string, eye: [number, number, number], to: [number, number, number], stand: [number, number]][] = [
  ['燕山荘の玄関の前から北', '燕山荘', [-0.5, -47.8, 2704.6], [1, -60, 2703.4], [2.5, -46.7]],
  ['燕山荘の石段の上から玄関', '燕山荘', [-2.2, -54.6, 2704.9], [3.4, -40, 2703.6], [-2.3, -57.8]],
  ['燕山荘の石段を下から', '燕山荘', [-2.3, -69, 2701.5], [0, -46, 2704], [-2.3, -64]],
  ['燕山荘の東の帯のテーブル', '燕山荘', [9.9, -48, 2704.6], [13.4, -29, 2702.7], [8.4, -50.2]],
  ['燕山荘の庭を北の空から', '燕山荘', [-4, -84, 2719], [3, -48, 2702], [0, -50]],
  ['槍ヶ岳山荘の玄関の前から東', '槍ヶ岳山荘', [17.4, -19.7, 3082], [30, -14.8, 3081.2], [16.4, -16.4]],
  ['槍ヶ岳山荘の下のテラス', '槍ヶ岳山荘', [24, 3, 3080.5], [17.5, 2.6, 3076.9], [15.6, 1.5]],
];
function yardViews(t: Terrain, out: Spot[]) {
  if (t.region.id !== 'alps') return;
  for (const [name, hut, eye, to, stand] of YARD_VIEWS) {
    const h = hutSite(hut)!, [x, z] = fromLonLat(t, h.lon, h.lat), w = (p: [number, number, number]): [number, number, number] => [x + p[0], z + p[1], p[2]];
    out.push({ group: '山荘の前の庭', name, ...aim(w(eye), w(to)), place: hut, stand: { x: x + stand[0], z: z + stand[1] } });
  }
}
function wayViews(t: Terrain, out: Spot[]) {
  const V = WAY_VIEWS[t.region.id], seen = new Set<string>();
  for (const [name, f, to, h, off = 0] of V?.views ?? []) {
    // 道の分かれで分かれている区間は、いちばん長い所を見せる
    const w = t.ways.filter((q) => q.name === name).sort((p, q) => q.s1 - q.s0 - p.s1 + p.s0)[0];
    if (!w) continue;
    const a = wayPoint(t, w, f), b = wayPoint(t, w, to), x = a.x - a.dz * off, z = a.z + a.dx * off;
    out.push({ group: V.group, name: seen.has(name) ? `${name}：上から見下ろす` : name, ...aim([x, z, heightAt(t, x, z) + h], [b.x, b.z, heightAt(t, b.x, b.z) + 0.6]), place: V.place, stand: { x: a.x - a.dx * 4, z: a.z - a.dz * 4 } });
    seen.add(name);
  }
}
function spanViews(t: Terrain, out: Spot[]) {
  const V = SPAN_VIEWS[t.region.id];
  for (const [i, name, a, b] of V?.views ?? []) {
    const s = t.spans[i], y = spanDeckY(s, 0), p = spanXZ(s, a[0], a[1]), q = spanXZ(s, b[0], b[1]), on = spanXZ(s, -4, 0);
    out.push({ group: V.group, name, ...aim([...p, y + a[2]], [...q, y + b[2]]), place: V.place, stand: { x: on[0], z: on[1] } });
  }
}

/** 一覧に出す場所 */
export function checkSpots(t: Terrain): Spot[] {
  const out: Spot[] = [];
  const Y = t.yari;
  if (Y) {
    // 穂先の座標：W(u, r) = 山頂 + 取り付きの向き * r + 右 * u
    const W = (u: number, r: number): [number, number] => [Y.x + Y.fx * r + Y.rx * u, Y.z + Y.fz * r + Y.rz * u];
    const g = (x: number, z: number) => heightAt(t, x, z);
    const G = '槍の穂先';
    // 見る位置は地面より 2 m 以上の上（岩の中に入らない）
    const add = (name: string, from: [number, number, number], look: [number, number, number], stand?: [number, number]) =>
      out.push({ group: G, name, ...aim([from[0], from[1], Math.max(from[2], g(from[0], from[1]) + 2)], look), place: '槍ヶ岳', stand: stand && { x: stand[0], z: stand[1] } });
    const hut = placeByName(t, '槍ヶ岳山荘');
    if (hut) {
      const dx = Y.x - hut.x, dz = Y.z - hut.z, l = Math.hypot(dx, dz) || 1;
      const x = hut.x + (dx / l) * 30 - (dz / l) * 6, z = hut.z + (dz / l) * 30 + (dx / l) * 6;
      add('山荘の前の広場から', [x, z, g(x, z) + 1.6], [Y.x, Y.z, Y.y - 22], [x + (dx / l) * 3, z + (dz / l) * 3]);
      // 広場の東のふち：柵の内側の長い机と長いす。北の端の先から、机に沿って南を見る
      const [f, b] = yardFences(t);
      if (f && b) {
        const L = Math.hypot(f[2] - f[0], f[3] - f[1]) || 1, ux = (f[2] - f[0]) / L, uz = (f[3] - f[1]) / L;
        // 柵から見て長いすの側（広場の内側）へ
        const w = Math.hypot(b[0] - f[0], b[1] - f[1]) || 1, ix = (b[0] - f[0]) / w, iz = (b[1] - f[1]) / w;
        const ex = f[2] + ux * 1.6 + ix * 3.6, ez = f[3] + uz * 1.6 + iz * 3.6;
        add('山荘の前の長い机と長いす（常念岳の側）', [ex, ez, g(ex, ez) + 1.9], [f[0] + ux * L * 0.35 + ix, f[1] + uz * L * 0.35 + iz, g(b[0], b[1]) + 0.9], [ex, ez]);
      }
    }
    // 穂先のルート（sim/yari.ts）：取り付き（u 1.5, r 96）→ A ポイント → 1 本目のハシゴ → ハシゴ小 → 6 本の鉄杭 → 鎖場 → 2 段のハシゴ。
    // 下りは 2 段のハシゴ → ガレ場 → 15 m の鎖 → ハシゴ小 2 台 → 岩溝の鎖 → 約 5 m のハシゴ → 岩壁の根もとの長い鎖
    {
      const [x, z] = W(3.5, 104), [lx, lz] = W(0.5, 45);
      add('取り付きから見上げる', [x, z, g(x, z) + 1.6], [lx, lz, 3138], W(2.8, 100));
    }
    {
      const [x, z] = W(4, 99.5), [lx, lz] = W(0.9, 92.8);
      add('取り付きのペンキの印（↑・×）', [x, z, g(x, z) + 1.7], [lx, lz, g(lx, lz)]);
    }
    {
      const [x, z] = W(-15, 89), [lx, lz] = W(-4.2, 80);
      add('A ポイント（小槍の側へ回り込む）', [x, z, 3117], [lx, lz, 3110.5]);
    }
    {
      const k = koyariRail(t);
      if (k) {
        const f = railAt(k.up, k.foot), c = railAt(k.up, k.upLen), [tx, , tz] = k.top;
        add('小槍（ロープで登る南の面と、懸垂下降の線）', [tx - 26, tz + 40, c.y - 8], [tx - 5, tz + 8, f.y + 17]);
        add('小槍の頂上から穂先', [tx - 2.6, tz + 1.6, c.y + 2.2], [Y.x, Y.z, Y.y - 14], [tx, tz]);
      }
    }
    {
      const [x, z] = W(-13, 61), [lx, lz] = W(0, 53.2);
      add('1 本目のハシゴ（24 段・約 7 m）', [x, z, 3131], [lx, lz, 3128.5]);
    }
    {
      const [x, z] = W(0.3, 50.2), [lx, lz] = W(1.8, 40);
      add('ハシゴ小の上から：6 本の鉄杭と右の下りの鎖', [x, z, 3135], [lx, lz, 3141.5]);
    }
    {
      const [x, z] = W(0.7, 31.6), [lx, lz] = W(2.3, 22.5);
      add('登りの鎖場（登りの鎖はここだけ）', [x, z, g(x, z) + 2.2], [lx, lz, g(lx, lz) + 0.8], W(0.6, 29.5));
    }
    {
      const [x, z] = W(13, 38), [lx, lz] = W(3.5, 37);
      add('下りの 15 m の鎖と 5 段のハシゴ小 2 台', [x, z, 3147], [lx, lz, 3141]);
    }
    {
      const [x, z] = W(17, 57), [lx, lz] = W(5.8, 54.3);
      add('下りの岩溝の鎖と約 5 m のハシゴ', [x, z, 3128], [lx, lz, 3121.5]);
    }
    {
      const [x, z] = W(11, 82), [lx, lz] = W(1.6, 72);
      add('下りの長い鎖（岩壁の根もとの岩棚）', [x, z, 3113], [lx, lz, 3110.5]);
    }
    {
      const [x, z] = W(0.6, 63.5), [lx, lz] = W(1.7, 75);
      add('長い鎖を上から（右手に岩壁、下に山荘）', [x, z, g(x, z) + 2.6], [lx, lz, g(lx, lz) + 0.3], W(2.1, 62));
    }
    // 山頂直下のハシゴ：岩場の南の端から南南西へ下る。L(a, b) は出口から a m 下る向き・b m 右（下から見上げて）
    const E = Y.exit;
    const L = (a: number, b: number) => W(E.u + E.du * a + E.dr * b, E.r + E.dr * a - E.du * b);
    {
      const [x, z] = L(8, 0), [lx, lz] = L(1.2, 0);
      add('頂上直下の 2 段のハシゴ（下から）', [x, z, 3163], [lx, lz, 3175]);
    }
    {
      const [x, z] = L(14, 6), [lx, lz] = L(1.5, 0);
      add('2 段のハシゴを斜めから（南から）', [x, z, 3177], [lx, lz, 3173]);
    }
    {
      const [x, z] = L(-1.3, 0), [lx, lz] = L(2.4, 0);
      add('頂上の出口から見下ろす', [x, z, 3181.7], [lx, lz, 3170.5], W(-1.6, -0.3));
    }
    {
      const [x, z] = L(1.5, 0);
      add('山頂の岩場と祠（南の端の出口から）', [x, z, 3183.5], [Y.shrine.x, Y.shrine.z, 3180.2], W(0.8, 0.9));
    }
    // 真上から：北が上。ハシゴの出口（南の端）と祠（北の端）が対角に並ぶ
    out.push({ group: G, name: '山頂の真上から（北が上）', focus: { x: Y.x, y: Y.y, z: Y.z }, yaw: Math.PI, pitch: 1.5, dist: 24, place: '槍ヶ岳', stand: { x: W(-1.6, -0.3)[0], z: W(-1.6, -0.3)[1] } });
    {
      const dx = Y.shrine.x - Y.x, dz = Y.shrine.z - Y.z, l = Math.hypot(dx, dz) || 1;
      const x = Y.shrine.x + (dx / l) * 1.6, z = Y.shrine.z + (dz / l) * 1.6, [lx, lz] = L(0, 0);
      add('祠の後ろから南の出口を見る', [x, z, 3182.2], [lx, lz, 3179.5], W(-2.5, -0.2));
    }
    {
      const [x, z] = W(-60, 140);
      add('遠くから全体', [x, z, 3175], [Y.x, Y.z, 3140]);
    }
    out.push({ group: G, name: '真上から', focus: { x: Y.x, y: 3140, z: Y.z }, yaw: Math.atan2(-Y.fx, -Y.fz), pitch: 1.45, dist: 170, place: '槍ヶ岳' });
  }
  // 山頂・小屋・登山口（地名の一覧から）
  const sw = Math.PI * 0.85;
  // 見る点からカメラまでの線が、地面と木に当たらないか（カメラが斜面にめり込む・木の陰で小屋が見えない、を避ける）
  const clear = (f: { x: number; y: number; z: number }, yaw: number, pitch: number, dist: number) => {
    const cx = -Math.sin(yaw) * Math.cos(pitch), cz = -Math.cos(yaw) * Math.cos(pitch), cy = Math.sin(pitch);
    for (let k = 0.12; k <= 1.001; k += 0.04) {
      const x = f.x + cx * dist * k, z = f.z + cz * dist * k, y = f.y + cy * dist * k;
      if (y < heightAt(t, x, z) + 3) return false;
      if (treesNear(t, x, z, 4).some((tr) => tr.y + tr.h > y - 1)) return false;
    }
    return true;
  };
  const fromPlaces = (group: string, ps: Place[], dist: number, pitch: number, up: number) => {
    for (const p of ps) {
      const top = p.top ?? { x: p.x, z: p.z, y: p.y };
      const focus = { x: p.x, y: p.y + up, z: p.z };
      // いつもの向き（南南西から）で見えなければ、向きを回し、見下ろす角度を上げ、近づく
      let yaw = sw, pi = pitch, d = dist;
      find: for (const pp of [pitch, pitch + 0.2, pitch + 0.45, 0.95]) for (const dd of [dist, dist * 0.7]) for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
        if (clear(focus, sw + (k * Math.PI) / 4, pp, dd)) { yaw = sw + (k * Math.PI) / 4; pi = pp; d = dd; break find; }
      }
      out.push({ group, name: p.name, focus, yaw, pitch: pi, dist: d, place: p.name, stand: p.kind === 'peak' ? { x: top.x, z: top.z } : undefined });
    }
  };
  const named = (k: Place['kind']) => t.places.filter((p) => p.kind === k);
  fromPlaces('山頂', named('peak').sort((a, b) => b.y - a.y), 150, 0.38, 2);
  fromPlaces('山小屋', named('hut'), 75, 0.42, 3);
  // 雪の危ない所。場所は sim/snowpack.ts が地形から決めた中の見どころ
  if (t.region.id === 'alps') {
    const snow = (name: string, lat: number, lon: number, place: string, season: SeasonId, yaw: number, pitch: number, dist: number) => {
      const [x, z] = fromLonLat(t, lon, lat), on = nearestTrailInside(t, x, z, 60, 4);
      out.push({ group: '雪の危ない所', name, focus: { x, y: heightAt(t, x, z) + 0.5, z }, yaw, pitch, dist, place, season, stand: on ? { x: on.x, z: on.z } : undefined });
    };
    snow('穂高岳山荘の上の雪庇（冬）', 36.29263, 137.64791, '穂高岳山荘', 'winter', -0.95, 0.05, 24);
    snow('樅沢岳の雪庇（残雪期）', 36.36647, 137.60833, '樅沢岳', 'spring', -1.94, 0.02, 26);
    snow('抜戸岳の雪庇（残雪期）', 36.32499, 137.57164, '抜戸岳', 'spring', -1.94, 0.02, 26);
    snow('涸沢の雪渓と岩のすき間（夏）', 36.29412, 137.6603, '涸沢小屋', 'summer', 2.6, 0.5, 22);
    snow('祖父岳の下の沢の雪の橋（残雪期）', 36.4017, 137.593, '三俣山荘', 'spring', 2.6, 0.6, 30);
    snow('エビの尻尾：北穂高岳の岩と道標（冬）', 36.30223, 137.65224, '北穂高岳', 'winter', 1.1, 0.25, 8);
    snow('エビの尻尾：双六岳の北の道標（冬）', 36.37741, 137.58711, '双六岳', 'winter', 0.6, 0.05, 4);
    snow('ホワイトアウト：双六岳の台地（冬）', 36.37188, 137.58712, '双六岳', 'winter', 1.5, 0.12, 9);
    out[out.length - 1].weather = 'blizzard';
    snow('西穂丸山の間違った踏み跡（冬）', 36.2678, 137.62099, '西穂丸山', 'winter', -1, 0.5, 26);
  }
  // 紅葉の進み方（指示書 13-4）：日付と標高で、色づき・見頃・落葉が変わる
  if (t.region.id === 'alps') {
    const leaf = (name: string, lat: number, lon: number, place: string, fall: Fall, yaw: number, pitch: number, dist: number) => {
      const [x, z] = fromLonLat(t, lon, lat), on = nearestTrailInside(t, x, z, 80, 4);
      out.push({ group: '紅葉', name, focus: { x, y: heightAt(t, x, z) + 3, z }, yaw, pitch, dist, place, season: 'autumn', fall, stand: on ? { x: on.x, z: on.z } : undefined });
    };
    leaf('涸沢（9 月 15 日・色づき始め）', 36.2937, 137.6625, '涸沢ヒュッテ', 0, -1.9, 0.18, 110);
    leaf('涸沢（10 月 3 日・見頃）', 36.2937, 137.6625, '涸沢ヒュッテ', 1, -1.9, 0.18, 110);
    leaf('涸沢（10 月 18 日・落葉）', 36.2937, 137.6625, '涸沢ヒュッテ', 2, -1.9, 0.18, 110);
    leaf('上高地・小梨平のカラマツ（11 月 1 日）', 36.2503, 137.6405, '上高地バスターミナル', 3, 2.45, 0.12, 60);
  }
  // 雷雨：稲妻が光り、遅れて雷鳴が届く（10 秒に 1 回ほど）
  if (t.region.id === 'alps') {
    const h = out.find((s) => s.group === '山小屋' && s.name === '槍ヶ岳山荘');
    if (h) out.push({ ...h, group: '雷雨', name: '雷雨の槍ヶ岳山荘（稲妻と雷鳴）', season: 'summer', weather: 'thunder' });
  }
  yardViews(t, out);
  wayViews(t, out);
  bitViews(t, out);
  ridgeViews(t, out);
  hutViews(t, out);
  spanViews(t, out);
  // 上高地の建物（指示書 17-1）
  if (t.region.id === 'alps') {
    const kami = (name: string, lat: number, lon: number, yaw: number, pitch: number, dist: number) => {
      const [x, z] = fromLonLat(t, lon, lat), on = nearestTrailInside(t, x, z, 60, 4);
      out.push({ group: '上高地', name, focus: { x, y: heightAt(t, x, z) + 2, z }, yaw, pitch, dist, place: '上高地バスターミナル', stand: on ? { x: on.x, z: on.z } : undefined });
    };
    kami('バスターミナルのまわり', 36.24608, 137.63515, 1.9, 0.6, 85);
    kami('河童橋と穂高（下流から）', 36.24882, 137.63788, 2.45, 0.1, 42);
    if (t.kappa) {
      // 橋の座標（u 右岸→左岸、v 上流→下流、床や地面からの高さ）で、見る所と見る先を決める
      const K = t.kappa, bridge = (name: string, a: [number, number, number], b: [number, number, number], on: [number, number]) => {
        const p = kappaXZ(a[0], a[1]), q = kappaXZ(b[0], b[1]), dx = q[0] - p[0], dz = q[1] - p[1], dy = b[2] - a[2], d = Math.hypot(dx, dy, dz), s = kappaXZ(...on);
        out.push({ group: '上高地', name: `河童橋：${name}`, focus: { x: q[0], y: K.ends[0].y + b[2], z: q[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '上高地バスターミナル', stand: { x: s[0], z: s[1] } });
      };
      bridge('左岸のたもと', [25.2, 21.5, 1.8], [8, -4, 2.1], [26.8, 6]);
      bridge('塔を正面から', [-30, 1.6, 0.8], [-12, 0.2, 2.6], [-24, 0]);
      bridge('橋の上', [-14.5, 0, 1.8], [12, 0, 1.4], [-8, 0]);
      bridge('橋の上から穂高', [0, 1, 2], [6, -30, 4.6], [1, -0.6]);
      bridge('橋の上から焼岳', [0, -1, 2], [-10, 30, 3.4], [-1, 0.6]);
      bridge('下流の川原から', [-4, 34, -0.6], [1, 0, 1], [-10, 26]);
    }
    if (t.myojin) {
      // 明神橋（u 左岸→右岸、v 下流→上流、左岸の床からの高さ）
      const K = t.myojin, bridge = (name: string, a: [number, number, number], b: [number, number, number], on: [number, number]) => {
        const p = myoXZ(a[0], a[1]), q = myoXZ(b[0], b[1]), dx = q[0] - p[0], dz = q[1] - p[1], dy = b[2] - a[2], d = Math.hypot(dx, dy, dz), s = myoXZ(...on);
        out.push({ group: '上高地', name: `明神橋：${name}`, focus: { x: q[0], y: K.y0 + b[2], z: q[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '明神', stand: { x: s[0], z: s[1] } });
      };
      bridge('左岸の石段と塔', [-41, 1.2, 0.9], [-26, 0, 3.6], [-28, 0.4]);
      bridge('橋の上から明神岳', [-24.4, 0, 1.75], [0, 0, 6.2], [-30, 0.6]);
      bridge('欄干とケーブル', [-28.5, 3.4, 1.9], [-6, 0.4, 1.1], [-22, 0]);
      bridge('右岸のたもと', [35, -7, 1.2], [25, 0, 2.4], [29, 0]);
      bridge('下流の川原から', [2, -30, -1.6], [1, 0, 1.6], [0, 0]);
    }
    // 穂高橋・田代橋（空中写真から読んだ位置。見る所と見る先は橋ごとの [どちらの橋, 右岸の端から, 下流へ, 床からの高さ]）
    const pair = (name: string, a: [0 | 1, number, number, number], b: [0 | 1, number, number, number], on: [0 | 1, number]) => {
      const p = tasXZ(TAS_SPANS[a[0]], a[1], a[2]), q = tasXZ(TAS_SPANS[b[0]], b[1], b[2]), dx = q[0] - p[0], dz = q[1] - p[1], dy = b[3] - a[3], d = Math.hypot(dx, dy, dz), s = tasXZ(TAS_SPANS[on[0]], on[1], 0);
      out.push({ group: '上高地', name, focus: { x: q[0], y: TAS.y + b[3], z: q[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '田代橋', stand: { x: s[0], z: s[1] } });
    };
    if (t.kappa) {
      pair('田代橋：左岸のたもと', [1, 31, 1.2, 1.9], [1, 12, 0, 0.7], [1, 25]);
      pair('田代橋：上流の川原から', [1, 17, -30, -2.6], [1, 12, 0, -0.2], [1, 12]);
      pair('穂高橋：中州から右岸へ', [1, -2, 0.6, 2], [0, 6, 0, 0.8], [0, 19]);
      pair('穂高橋と田代橋：上から', [1, 20, 46, 34], [1, -5, 0, 0], [1, 5]);
    }
    if (t.yokoo) {
      // 横尾大橋（u 山荘側の塔→対岸の塔、v 下流→上流、山荘側の床からの高さ）
      const K = t.yokoo, bridge = (name: string, a: [number, number, number], b: [number, number, number], on: [number, number]) => {
        const p = yokXZ(a[0], a[1]), q = yokXZ(b[0], b[1]), dx = q[0] - p[0], dz = q[1] - p[1], dy = b[2] - a[2], d = Math.hypot(dx, dy, dz), s = yokXZ(...on);
        out.push({ group: '横尾', name: `横尾大橋：${name}`, focus: { x: q[0], y: K.y0 + b[2], z: q[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '横尾山荘', stand: { x: s[0], z: s[1] } });
      };
      bridge('広場から石段と塔', [-31, 3.5, -2.4], [0, 0, 3], [-14, 6.4]);
      bridge('石段の下から', [-13, 7.5, -2.2], [-3, 0.5, -0.4], [-9.4, 4.4]);
      bridge('橋の上から対岸', [-3.6, 0.3, 2], [30, 0, 1.4], [6, 0]);
      bridge('橋の真ん中から', [36, 0.2, 2], [72, 0, 2.6], [40, 0]);
      bridge('欄干とケーブル', [20, 4.2, 1.6], [40, 0, 0.9], [30, 0]);
      bridge('石の籠の護岸', [14, -13, -3.4], [1, -3, -1.4], [2, 0]);
      bridge('川原から見上げる', [52, 22, -4.6], [72, 0, 0], [60, 0]);
      bridge('対岸のたもと', [92, 6, -0.6], [71, 0, 1.4], [76, 0]);
      bridge('上から', [-34, -52, 30], [34, 2, -4], [-14, 6.4]);
    }
    if (t.shin) {
      // 新村橋（架け替え前の吊り橋。u 左岸の塔→右岸の塔、v 下流→上流、左岸側の床からの高さ）
      const K = t.shin, bridge = (name: string, a: [number, number, number], b: [number, number, number], on: [number, number]) => {
        const p = shiXZ(a[0], a[1]), q = shiXZ(b[0], b[1]), dx = q[0] - p[0], dz = q[1] - p[1], dy = b[2] - a[2], d = Math.hypot(dx, dy, dz), s = shiXZ(...on);
        out.push({ group: '新村橋', name: `新村橋（架け替え前）：${name}`, focus: { x: q[0], y: K.y0 + b[2], z: q[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '新村橋', stand: { x: s[0], z: s[1] } });
      };
      bridge('左岸のたもとから', [-17, 0.2, 2.6], [0, 0, 2.8], [-6, 0]);
      bridge('橋の上から前穂高', [24, 0.1, 2.1], [80, 0, 3], [30, 0]);
      bridge('ワイヤーの欄干と床板', [36, 2.6, 2], [42, 0, 0.5], [40, 0]);
      bridge('右岸のたもとから', [92, -0.4, 2.4], [80, 0, 2.6], [84, 0]);
      bridge('川原から見上げる', [34, -20, -2], [62, 0, 2], [40, 0]);
      bridge('上から', [-14, -48, 32], [40, 2, -3], [0, 0]);
    }
    kami('ビジターセンターと小梨平', 36.24975, 137.6395, 2.4, 0.5, 90);
    kami('赤い三角屋根のホテル', 36.24272, 137.62842, 2.4, 0.45, 110);
    kami('ウェストン碑', 36.24706, 137.62664, 2.9, 0.3, 18);
    // 梓川の右岸の木道：木にさえぎられないよう、道の上の目の高さから
    for (const [name, lat, lon] of [['梓川右岸の木道（岳沢の湿原）', 36.2546, 137.63795], ['梓川右岸の木道（明神の手前）', 36.25228, 137.6612]] as const) {
      const [x, z] = fromLonLat(t, lon, lat), h = nearestTrail(t, x, z), P = h.trail.pts, a = P[Math.max(0, h.index - 1)], b = P[Math.min(P.length - 1, h.index + 3)];
      out.push({ group: '上高地', name, ...aim([a.x, a.z, heightAt(t, a.x, a.z) + 2.3], [b.x, b.z, heightAt(t, b.x, b.z) + 0.6]), place: '明神', stand: { x: a.x, z: a.z } });
    }
    kami('明神', 36.25005, 137.6673, 2.6, 0.5, 70);
    kami('明神池と嘉門次小屋', 36.25276, 137.66443, 2.8, 0.5, 80);
    const pierAt = (u: number, v: number, h: number): [number, number, number] => [...pierXZ(u, v), h];
    // 穂高神社奥宮と明神池：見る所と見る先（ゲームの座標と、池の水面からの高さ）
    if (t.kappa) for (const [name, a, b, on] of [
      ['鳥居', [9179.6, 18977.3, 3.1], [9172.6, 18961.3, 3.6], [9177.6, 18974.3]], ['社務所の前から拝所', [9147, 18902.5, 2.9], [9135.7, 18881, 2.4], [9144, 18897]], ['拝所と狛犬', [9140.6, 18889.2, 2.6], [9135.2, 18880, 2.4], [9140, 18888]],
      ['本殿', [9138.6, 18877.4, 2.9], [9132.8, 18876.4, 2.3], [9131, 18884]], ['一之池の桟橋と御船', [9121, 18871, 3], [9114.3, 18855.5, 0.9], [9118, 18867]], ['桟橋の上から', pierAt(1.6, 0.2, 2.1), pierAt(14, 0, 1.4), pierXZ(5, 0)],
      ['二之池の岩の小島', [9068.5, 18861.5, 2.5], [9040, 18845, 0.3], [9066, 18859]], ['上から', [9100, 18935, 116], [9096, 18818, 0], [9104, 18873]],
    ] as [string, [number, number, number], [number, number, number], [number, number]][]) out.push({ group: '明神池・穂高神社奥宮', name, ...aim([a[0], a[1], OKU.level + a[2]], [b[0], b[1], OKU.level + b[2]]), place: '明神池', stand: { x: on[0], z: on[1] } });
    // バスターミナルとビジターセンター：見る所と見る先（ゲームの座標と標高）、立つ所
    if (t.kappa) for (const [name, a, b, on, vc] of [
      ['上から', [6432, 19700, 1527], [6510, 19672, 1501.4], [6545, 19661]], ['広場とインフォメーションセンター', [6545, 19679, 1507.2], [6554, 19648, 1505], [6545, 19661]], ['インフォメーションセンターの西の妻', [6528, 19648, 1503.8], [6546, 19645.8, 1505.4], [6529, 19648.5]],
      ['観光センターの前', [6544.4, 19661.6, 1504.2], [6551, 19688, 1505.6], [6545, 19661]], ['バス乗り場', [6507, 19681, 1504], [6530, 19668.5, 1504], [6512, 19678]], ['バス乗り場の屋根の下', [6528.4, 19657, 1503.7], [6531, 19680, 1503.6], [6528.6, 19658]],
      ['駐車場のバス', [6497, 19690, 1504], [6473, 19660, 1502], [6497, 19687]], ['郵便局', [6590, 19701, 1504.2], [6586, 19680, 1504.4], [6589, 19692]],
      ['ビジターセンターの正面', [6864, 19270, 1507.6], [6887, 19296, 1508.8], [6868, 19280], 1], ['ビジターセンターの南西の妻', [...vcXZ(-27, -11), 1507], [...vcXZ(-12, -3), 1509], vcXZ(-20, -12), 1], ['ビジターセンターの玄関と塀', [...vcXZ(-1, -19.5), 1507.4], [...vcXZ(8.6, -10.6), 1508], vcXZ(1, -18), 1],
      ['ビジターセンターの縁側', [...vcXZ(-7, -10.9), 1507.8], [...vcXZ(8.6, -9.8), 1507.9], vcXZ(-5, -10.4), 1], ['ビジターセンターの手すりのテラス', [...vcXZ(13, -30), 1507.8], [...vcXZ(20, -17), 1509], vcXZ(14, -28), 1], ['ビジターセンターを上から', [6850, 19250, 1543], [6890, 19290, 1506], [6868, 19280], 1],
    ] as [string, [number, number, number], [number, number, number], [number, number], 1?][]) out.push({ group: '上高地バスターミナル・ビジターセンター', name, ...aim(a, b), place: vc ? '上高地' : '上高地バスターミナル', stand: { x: on[0], z: on[1] } });
    kami('徳沢', 36.2655, 137.6903, 2.8, 0.5, 100);
    // 大正池・田代湿原：見る所と見る先（ゲームの座標と、水面からの高さ）
    const lake = (name: string, a: [number, number, number], b: [number, number, number], on: [number, number]) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], dy = b[2] - a[2], d = Math.hypot(dx, dy, dz), s = nearestTrailInside(t, on[0], on[1], 60, 4);
      out.push({ group: '大正池・田代湿原', name, focus: { x: b[0], y: TAISHO.level + b[2], z: b[1] }, yaw: Math.atan2(dx, dz), pitch: Math.asin(-dy / d), dist: d, place: '大正池', stand: s ? { x: s.x, z: s.z } : undefined });
    };
    lake('大正池：東の岸から焼岳', [5080, 21604, 2.2], [5000, 21607, 9], [5100, 21612]);
    lake('大正池：南から穂高', [4960, 21705, 2.4], [5010, 21600, 6], [4960, 21705]);
    lake('大正池：立ち枯れの木', [5104, 21566, 2.6], [5070, 21594, 1.6], [5118, 21590]);
    lake('大正池：入り江の木道', [5258, 21486, 5], [5232, 21462, 0.8], [5250, 21425]);
    lake('大正池：上から', [5000, 21900, 190], [5020, 21540, 0], [5118, 21590]);
    lake('田代池', [5520, 20860, 7], [5570, 20800, 4], [5480, 20800]);
    lake('田代湿原', [5432, 20822, 6.2], [5480, 20750, 5.2], [5440, 20800]);
    // 東鎌尾根の三連ハシゴ（鞍部から見上げる・横から）、西岳の下、ザイテングラート
    const gear = (name: string, a: [number, number, number], b: [number, number, number], place: string) => {
      const s = nearestTrailInside(t, a[0], a[1], 40, 1);
      out.push({ group: '難所・名所', name, ...aim([a[0], a[1], heightAt(t, a[0], a[1]) + a[2]], [b[0], b[1], heightAt(t, b[0], b[1]) + b[2]]), place, stand: s ? { x: s.x, z: s.z } : undefined });
    };
    const T = (s: number, r: number): [number, number] => [TRIPLE.x + TRIPLE.dx * s - TRIPLE.dz * r, TRIPLE.z + TRIPLE.dz * s + TRIPLE.dx * r];
    gear('東鎌尾根の三連ハシゴ（鞍部から）', [...T(-19, 1.5), 1.8], [...T(1, 0), 1], '水俣乗越');
    gear('東鎌尾根の三連ハシゴ（横から）', [...T(-10, 24), 14], [...T(0, 0), 0.5], '水俣乗越');
    gear('西岳の下の長いハシゴ', [10281.5, 9585.5, 2.2], [10291.5, 9593.1, 1.2], '西岳');
    gear('ザイテングラートの鎖場と短いハシゴ', [7951.5, 14321.5, 6], [7942.8, 14318.6, 0.6], 'ザイテングラート');
    // 記録の座標から分かった階段・木道・ハシゴ：道の上の目の高さから、少し先の道を見る（step は見る所と見る先の点の差）
    for (const [name, lat, lon, place, back, fwd, up] of [
      ['三股から蝶ヶ岳への階段', 36.30118, 137.75056, '三股登山口', 3, -2, 2.2],
      ['蝶沢の上の階段', 36.29026, 137.73421, '蝶ヶ岳', 3, -2, 2.2],
      ['雲ノ平の木道', 36.41966, 137.58593, '雲ノ平山荘', 2, -5, 2.4],
      ['双六池の木道', 36.3671, 137.6012, '双六小屋', 2, -5, 2.4],
      ['前常念岳の手前のハシゴ', 36.31919, 137.74076, '前常念岳', 1, 4, 2.4],
      ['蝶槍の北のハシゴ', 36.30395, 137.72104, '蝶槍', 4, 0, 2.4],
      ['東鎌尾根の木の階段', 36.33736, 137.6658, '水俣乗越', 5, -3, 2.4],
      ['三連ハシゴの先のハシゴ', 36.33797, 137.66269, '水俣乗越', 3, -1, 2.4],
      ['アラスカ庭園の先の木道', 36.42252, 137.56905, '雲ノ平山荘', 2, -5, 2.4],
    ] as const) {
      const [x, z] = fromLonLat(t, lon, lat), h = nearestTrail(t, x, z), P = h.trail.pts;
      const at = (i: number) => P[Math.max(0, Math.min(P.length - 1, h.index + i))];
      const lo = at(back).y > at(fwd).y && /階段|ハシゴ/.test(name) ? [at(fwd), at(back)] : [at(back), at(fwd)];
      gear(name, [lo[0].x, lo[0].z, up], [lo[1].x, lo[1].z, 0.6], place);
    }
    // 一ノ沢登山口：見る所と見る先（座標と、その地面からの高さ）
    const ichi = (name: string, a: [number, number, number], b: [number, number, number]) => {
      const s = nearestTrailInside(t, b[0], b[1], 80, 4);
      out.push({ group: '一ノ沢登山口', name, ...aim([a[0], a[1], heightAt(t, a[0], a[1]) + a[2]], [b[0], b[1], heightAt(t, b[0], b[1]) + b[2]]), place: '一ノ沢登山口', stand: s ? { x: s.x, z: s.z } : undefined });
    };
    const Q = (s: number, r: number): [number, number] => { const p = ichiXZ(s, r); return [p.x, p.z]; };
    ichi('一ノ沢登山口：広場', [...Q(-27, -1.5), 2.2], [...Q(-6, 1), 1.6]);
    ichi('一ノ沢登山口：登山相談所', [...Q(-19, -4), 2.2], [...Q(-9, 7), 1.6]);
    ichi('一ノ沢登山口：お手洗い', [...Q(-13, 1.5), 2.2], [...Q(-3, -7.5), 1.6]);
    ichi('一ノ沢登山口：上から', [...Q(-52, 14), 34], [...Q(-8, 0), 0]);
    const D = (u: number, d: number): [number, number] => [DAM.a.x + DAM.ex * u + DAM.dx * d, DAM.a.z + DAM.ez * u + DAM.dz * d];
    ichi('砂防の堰堤', [...D(22, 30), 4], [...D(DAM.u, 2), 2]);
    for (const q of ICHI_LOTS) ichi(q.name, [q.at.x - Math.sin(q.a) * (q.hd + 4), q.at.z - Math.cos(q.a) * (q.hd - 3), 5], [q.at.x, q.at.z, 0.5]);
    for (const n of ['山の神', '大滝', '笠原沢', '胸突八丁', '最終水場']) {
      const m = t.marks!.boards.find((b) => b.text === n), g = n === '山の神' ? t.marks!.bits.find((b) => b.kind === 'shrine') : null;
      if (!m) continue;
      const p = g ?? m, k = g ? 6.5 : 4.2, f = [Math.sin(p.yaw + 0.35), Math.cos(p.yaw + 0.35)];
      ichi(`一ノ沢の道：${n}`, [p.x + f[0] * k, p.z + f[1] * k, g ? 2 : 1.8], [p.x, p.z, g ? 2 : 1.2]);
    }
  }
  // 間違えやすい分岐と道標（指示書 16-1）
  for (const q of guideposts(t)) if (q.tricky) {
    const p = t.places.filter((k) => k.kind !== 'tentsite').reduce((m, k) => (Math.hypot(k.x - q.cx, k.z - q.cz) < Math.hypot(m.x - q.cx, m.z - q.cz) ? k : m));
    out.push({ group: '道標と分岐', name: `${p.name}の近くの分岐`, focus: { x: q.x, y: heightAt(t, q.x, q.z) + 1.4, z: q.z }, yaw: sw, pitch: 0.12, dist: 7, place: p.name, stand: { x: q.cx, z: q.cz } });
  }
  // 小屋の中：入れる小屋と避難小屋（無人の季節でも見られる）
  for (const p of t.places) {
    if ((p.kind !== 'hut' && p.kind !== 'shelter') || !roomFor(p, p.hut, true) || !roomBox(t, p.id)) continue;
    const on = nearestTrailInside(t, p.x, p.z, 28, 8);
    out.push({ group: '小屋の中', name: p.name, focus: { x: p.x, y: p.y + 3, z: p.z }, yaw: sw, pitch: 0.42, dist: 75, place: p.name, stand: on ? { x: on.x, z: on.z } : { x: p.x, z: p.z }, inside: p.id });
  }
  fromPlaces('登山口・下山口', named('trailhead'), 110, 0.5, 2);
  fromPlaces('難所・名所', t.places.filter((p) => p.kind === 'col' || p.kind === 'rock' || p.kind === 'ridge' || (p.kind === 'landmark' && !p.id.startsWith('一ノ沢:'))), 110, 0.45, 2);
  return out;
}

export const CHECK_HOURS = [5, 7, 9, 12, 15, 17, 19, 22];
export const hourText = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

/** 試しに聞ける音：なかなか出会えない雷とウグイス。距離は、歩いているときに起こる範囲から */
export const EAR_TESTS: { name: string; id: 'bolt' | 'uguisu'; dist: number }[] = [
  { name: '⚡ 雷：すぐそばに落ちた', id: 'bolt', dist: 90 },
  { name: '⚡ 雷：約 1 km 先', id: 'bolt', dist: 1000 },
  { name: '⚡ 雷：約 5 km 先', id: 'bolt', dist: 5000 },
  { name: '🐦 ウグイス：近くのやぶ（約 10 m）', id: 'uguisu', dist: 10 },
  { name: '🐦 ウグイス：離れた林（約 50 m）', id: 'uguisu', dist: 50 },
];
const HEARD: Record<Heard, string> = {
  rec: 'いまのは録音の音です',
  synth: 'いまのは合成の音です（画質「低」か省電力のとき、または録音を読めなかったとき）',
  off: '音が「なし」になっています。上の「音」で変えてください',
  none: '音を出せませんでした。もう一度押してください',
};
export interface EarBox { mode(): SoundMode; setMode(m: SoundMode): void; play(id: 'bolt' | 'uguisu', dist: number): Promise<Heard>; stop(): void }

/** 「音を聞く」の欄 */
function earBox(o: EarBox): HTMLElement[] {
  const h = document.createElement('h2'), box = document.createElement('div'), note = document.createElement('p');
  h.className = 'ckGroup';
  h.textContent = '音を聞く';
  box.className = 'ckGrid';
  note.className = 'ckIntro ckEar';
  note.setAttribute('role', 'status');
  const first = '天気や季節に関係なく、歩いているときと同じ鳴らし方で聞けます。スマホの消音は切ってください。';
  note.textContent = first;
  let n = 0;
  for (const q of EAR_TESTS) {
    const b = document.createElement('button');
    b.className = 'earBtn';
    b.textContent = q.name;
    b.addEventListener('click', () => {
      const k = ++n;
      note.textContent = '読み込んでいます…';
      void o.play(q.id, q.dist).then((r) => { if (k === n) note.textContent = HEARD[r]; });
    });
    box.append(b);
  }
  const stop = document.createElement('button');
  stop.className = 'earBtn';
  stop.textContent = '⏹ 止める';
  stop.addEventListener('click', () => { n++; o.stop(); note.textContent = first; });
  box.append(stop);
  return [h, note, box];
}

/** 一覧の画面を作る */
export function renderCheckList(
  el: HTMLElement, spots: Spot[], sel: { season: SeasonId; hour: number },
  onPick: (sp: Spot, season: SeasonId, hour: number) => void,
  ear?: EarBox,
) {
  el.innerHTML = '';
  const intro = document.createElement('p');
  intro.className = 'ckIntro';
  intro.textContent = '見たい場所を選ぶと、空から自由に見て回れます（人・動物・事故は出ません）。「ここに立つ」で、その場所を歩いて確かめることもできます。';
  el.append(intro);
  const row = document.createElement('div');
  row.className = 'ckOpts';
  const seasonSel = document.createElement('select');
  for (const [id, d] of Object.entries(SEASONS)) seasonSel.add(new Option(d.label, id, false, id === sel.season));
  seasonSel.addEventListener('change', () => { sel.season = seasonSel.value as SeasonId; });
  const hourSel = document.createElement('select');
  for (const h of CHECK_HOURS) hourSel.add(new Option(`${hourText(h)}`, String(h), false, h === sel.hour));
  hourSel.addEventListener('change', () => { sel.hour = +hourSel.value; });
  const lab = (t: string, c: HTMLElement) => { const l = document.createElement('label'); l.append(t, c); return l; };
  row.append(lab('季節 ', seasonSel), lab('時刻 ', hourSel));
  if (ear) {
    const snd = document.createElement('select');
    for (const [k, l] of [['on', '大きめ'], ['low', '小さめ'], ['off', 'なし']] as [SoundMode, string][]) snd.add(new Option(l, k, false, k === ear.mode()));
    snd.addEventListener('change', () => ear.setMode(snd.value as SoundMode));
    row.append(lab('音 ', snd));
  }
  el.append(row);
  if (ear) el.append(...earBox(ear));
  const groups = [...new Set(spots.map((s) => s.group))];
  for (const gname of groups) {
    const h = document.createElement('h2');
    h.className = 'ckGroup';
    h.textContent = gname;
    const box = document.createElement('div');
    box.className = 'ckGrid';
    for (const sp of spots.filter((s) => s.group === gname)) {
      const b = document.createElement('button');
      b.textContent = sp.name;
      b.dataset.spot = `${gname}/${sp.name}`;
      b.addEventListener('click', () => onPick(sp, sp.season ?? sel.season, sel.hour));
      box.append(b);
    }
    el.append(h, box);
  }
}
