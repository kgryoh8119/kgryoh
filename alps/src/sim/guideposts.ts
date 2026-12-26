// 道標と分岐（指示書 16-1）。分岐は登山道のつながりから見つけ、行き先と道のりを計算して板に書く。
// 立っている位置：北アルプスは OpenStreetMap の道標（information=guidepost）の点で確かめた所を sure=true とし、
// ほかの分岐は「分かれ道には道標がある」と見た推定。板の形と字は標準の物で、実物は写さない
import { edgeSeconds, neighbors, Heap } from './route.ts';
import { nearestTrail, trailPtsNear, type Place, type Terrain } from './terrain.ts';

type LL = [number, number];

/** 道標のある点（© OpenStreetMap contributors、ODbL。2026-12-22 に確かめた） */
const OSM_POSTS: LL[] = [
  [36.2499, 137.6702], [36.31464, 137.6985], [36.31616, 137.6951], [36.33055, 137.67053], [36.3355, 137.65347], [36.33268, 137.65957], [36.33853, 137.64957],
  [36.33904, 137.6354], [36.31732, 137.57778], [36.34146, 137.59474], [36.34691, 137.59867], [36.35116, 137.5973], [36.33704, 137.59474], [36.33002, 137.59344],
  [36.34145, 137.64612], [36.32349, 137.67569], [36.31824, 137.68334], [36.24645, 137.63604], [36.24696, 137.63648], [36.2481, 137.63733], [36.24876, 137.63814],
  [36.27365, 137.68933], [36.25227, 137.66509], [36.26558, 137.69028], [36.26739, 137.68938], [36.27298, 137.69063], [36.28034, 137.69265], [36.29344, 137.69889],
  [36.29385, 137.69912], [36.33779, 137.65032], [36.34109, 137.6459], [36.31067, 137.70067], [36.29485, 137.66427], [36.29363, 137.66362], [36.2939, 137.64742],
  [36.2938, 137.6478], [36.29537, 137.66041], [36.29419, 137.66275], [36.29382, 137.66345], [36.25264, 137.66618], [36.24982, 137.6672],
];

/**
 * 現地の板の字に合わせる道標（記録と案内の写真で読めた字。道のりは板のまま）。az は板の向き（方位）。
 * free は、道のわきでなく at の点にそのまま立てる（山頂の広場など）。
 * 近く（r m）に計算で作った道標があれば、同じ向きの板の字を置きかえる。なければ、ここに立てる
 */
const FIXED: { region: string; at: LL; r: number; yari?: boolean; blue?: boolean; ink?: 'black' | 'iron' | 'steel' | 'grey'; tag?: string; pref?: string; plate?: string; arms?: [name: string, km: number, az: number][]; side?: 1 | -1; free?: boolean }[] = [
  // 大倉尾根：雑事場ノ平、一本松、天神尾根分岐、金冷シ
  { region: 'tanzawa', at: [35.418070, 139.162257], r: 5, side: -1, arms: [['塔ノ岳', 4.7, 345]] },
  { region: 'tanzawa', at: [35.423386, 139.165253], r: 5, arms: [['塔ノ岳', 4, 22], ['大倉バス停', 3, 202]] },
  { region: 'tanzawa', at: [35.439760, 139.163290], r: 30, arms: [['塔ノ岳', 1.8, 350], ['大倉バス停', 5.2, 179]] },
  { region: 'tanzawa', at: [35.449831, 139.160924], r: 30, arms: [['塔ノ岳', 0.6, 32], ['鍋割山', 2.2, 216], ['大倉', 6.4, 138]] },
  // 鍋割山側（2026 年 12 月の記録の写真で読めた字）：ミズヒ沢の先の黒い柱、後沢乗越、尾根の途中、鍋割山の北、大丸
  { region: 'tanzawa', at: [35.431615, 139.148653], r: 10, side: -1, ink: 'black', arms: [['鍋割山', 0, 214], ['大倉・二俣', 0, 41]] },
  { region: 'tanzawa', at: [35.430862, 139.143700], r: 25, arms: [['鍋割山', 1.7, 5], ['栗ノ木洞', 0, 185]] },
  { region: 'tanzawa', at: [35.437163, 139.141420], r: 10, pref: '神奈川県', arms: [['鍋割山', 0.8, 354], ['大倉', 6.8, 174], ['二俣', 2.8, 174]] },
  { region: 'tanzawa', at: [35.444289, 139.141820], r: 10, arms: [['雨山峠', 2, 290], ['金冷シ', 2.2, 43], ['塔ノ岳', 2.8, 43]] },
  { region: 'tanzawa', at: [35.449011, 139.157609], r: 10, ink: 'steel', plate: '大丸 1,386m\nOmaru', arms: [['塔ノ岳', 0.9, 46], ['鍋割山', 1.9, 226]] },
  // 常念山脈（記録の写真で読めた字と座標）：三股の分岐、まめうち平、蝶の上のベンチ、長塀山、前常念岳の上（場所は推定）、東天井岳の手前の鞍部（場所は推定）
  { region: 'alps', at: [36.303460, 137.756600], r: 25, ink: 'iron', arms: [['常念岳', 7.1, 290], ['蝶ヶ岳', 6.2, 250], ['三股登山口', 0, 70]] },
  { region: 'alps', at: [36.297790, 137.742317], r: 25, arms: [['蝶ヶ岳ヒュッテ', 3.9, 182], ['三股', 2.5, 2]] },
  { region: 'alps', at: [36.290240, 137.731028], r: 25, arms: [['蝶ヶ岳ヒュッテ', 1.7, 290], ['三股', 4.7, 110]] },
  { region: 'alps', at: [36.288664, 137.729897], r: 25, arms: [['蝶ヶ岳ヒュッテ', 0.9, 232], ['三股', 5.5, 52]] },
  { region: 'alps', at: [36.278948, 137.716093], r: 25, arms: [['蝶ヶ岳', 1.8, 44], ['徳沢・上高地', 4.4, 224]] },
  { region: 'alps', at: [36.325004, 137.732159], r: 25, arms: [['常念岳', 0, 295], ['前常念岳', 0, 115]] },
  { region: 'alps', at: [36.350910, 137.720630], r: 25, arms: [['大天井岳', 0, 330], ['常念小屋', 0, 150]] },
  // 小池新道の登り口：角材の柱に、4 枚の板（字は記録の写真から）
  { region: 'alps', at: [36.320745, 137.596756], r: 12, arms: [['鏡平 3時間30分', 0, 350], ['双六小屋 5時間50分', 0, 350], ['わさび平 15分', 0, 170], ['新穂高温泉 1時間15分', 0, 170]] },
  // 塔ノ岳の山頂：方位盤の南の黒い柱 2 本と、丹沢山への道の分かれの黒い柱（2023 年と 2026 年の記録の写真で読めた字。位置は ±3 m の推定）
  { region: 'tanzawa', at: [35.454221, 139.163291], r: 1, free: true, ink: 'black', arms: [['丹沢山・蛭ヶ岳', 0, 345], ['ユーシン・玄倉', 0, 290]] },
  { region: 'tanzawa', at: [35.454222, 139.163309], r: 1, free: true, ink: 'black', arms: [['新大日・三ノ塔', 0, 110]] },
  { region: 'tanzawa', at: [35.454384, 139.163181], r: 1, free: true, ink: 'black', arms: [['丹沢山', 2.6, 10], ['水場', 0.3, 285], ['大倉尾根・鍋割山', 0, 185]] },
  // 合戦尾根：こげ茶の柱と板に白い字、柱に黄色い札（第一・第三ベンチの数字は 2026 年の写真、第二・富士見は道のりから推定。中房温泉まで）
  // 表銀座：大下りの頭（燕山荘から約 1.9 km の、大きく下る手前）
  { region: 'alps', at: [36.385635, 137.706253], r: 12, side: -1, tag: '大下りの頭', arms: [['大天井岳', 0, 191], ['燕山荘', 0, 11]] },
  { region: 'alps', at: [36.391240, 137.742644], r: 12, yari: true, tag: '第一ベンチ', arms: [['燕山荘', 4.5, 220], ['中房温泉口', 1, 40]] },
  { region: 'alps', at: [36.389757, 137.740561], r: 12, yari: true, tag: '第二ベンチ', arms: [['燕山荘', 3.9, 285], ['中房温泉口', 1.6, 105]] },
  { region: 'alps', at: [36.389446, 137.733290], r: 12, yari: true, tag: '第三ベンチ', arms: [['燕山荘', 2.8, 267], ['中房温泉口', 2.7, 87]] },
  { region: 'alps', at: [36.390141, 137.729518], r: 12, yari: true, tag: '富士見ベンチ', arms: [['燕山荘', 2.4, 286], ['中房温泉口', 3.1, 106]] },
  { region: 'alps', at: [36.395371, 137.725384], r: 12, side: -1, yari: true, tag: '合戦沢ノ頭', arms: [['燕岳', 2.3, 291]] },
  // 燕岳の山頂の下の分かれ道。0 km は道のりを書かない板
  { region: 'alps', at: [36.406013, 137.712773], r: 25, yari: true, arms: [['燕岳頂上', 0, 345], ['北燕岳', 0.4, 300], ['燕山荘', 1, 146]] },
  // 槍沢：槍見河原、一ノ俣、二ノ俣、大曲り（字は計算、見た目だけ）と、槍沢ロッヂの下の広場
  { region: 'alps', at: [36.31067, 137.70067], r: 20, yari: true, tag: '槍見河原' },
  { region: 'alps', at: [36.31464, 137.6985], r: 20, yari: true, tag: '一ノ俣' },
  { region: 'alps', at: [36.31616, 137.6951], r: 20, yari: true, tag: '二ノ俣' },
  { region: 'alps', at: [36.33055, 137.67053], r: 20, yari: true, tag: '大曲り' },
  // 横尾〜涸沢〜北穂高岳：岩小屋跡、涸沢ヒュッテと涸沢小屋の分かれ、涸沢小屋の角、南峰と北峰の分かれ（字は記録の写真から）
  { region: 'alps', at: [36.301542, 137.691484], r: 8, arms: [['横尾', 1.3, 173], ['涸沢', 0, 353]] },
  { region: 'alps', at: [36.294850, 137.664270], r: 25, yari: true, arms: [['涸沢ヒュッテ', 0, 222], ['涸沢小屋', 0, 300]] },
  { region: 'alps', at: [36.295771, 137.660848], r: 12, side: -1, arms: [['北穂', 0, 27], ['奥穂', 0, 204]] },
  { region: 'alps', at: [36.302230, 137.652206], r: 25, blue: true, arms: [['北穂高岳', 0.2, 20], ['涸沢', 1.9, 164], ['奥穂高岳', 2.3, 240]] },
  { region: 'alps', at: [36.318205, 137.683330], r: 3, side: -1, yari: true, tag: '槍沢ロッヂ', arms: [['槍ヶ岳', 5.9, 306]] },
  // 谷川岳（言葉は 2025 年 10 月と 2026 年の記録の写真から）：熊穴沢の避難小屋の角、田尻尾根と天神峠の分かれ、西黒尾根の登山口、肩の広場の東の端
  { region: 'tanigawa', at: [36.823311, 138.936034], r: 25, ink: 'black', arms: [['谷川岳', 1.8, 296], ['天神平', 2.1, 111]] },
  { region: 'tanigawa', at: [36.820339, 138.946780], r: 25, arms: [['熊穴沢小屋', 1.7, 247], ['土合（田尻尾根コース）', 0, 40]] },
  { region: 'tanigawa', at: [36.819974, 138.943985], r: 25, arms: [['谷川岳山頂', 0, 306], ['天神平', 0, 104]] },
  { region: 'tanigawa', at: [36.836656, 138.960512], r: 30, ink: 'black', arms: [['谷川岳山頂', 3.3, 285], ['土合駅', 0, 140], ['一ノ倉沢', 0, 30]] },
  // マチガ沢の手前（巌剛新道の分かれ）：距離は記録の写真の字から
  { region: 'tanigawa', at: [36.84076, 138.95272], r: 40, ink: 'black', side: -1, arms: [['一ノ倉沢', 1.6, 300], ['土合駅', 3.5, 45]] },
  // 穂高：吊尾根の最低コル（位置は ±60 m の推定）、紀美子平、天狗のコル。灰色に枯れた角材に白い字（字は記録の写真から）
  { region: 'alps', at: [36.284845, 137.654933], r: 20, ink: 'grey', arms: [['奥穂高岳', 0, 320], ['前穂高岳', 0, 147]] },
  { region: 'alps', at: [36.281277, 137.658087], r: 1, free: true, ink: 'grey', arms: [['前穂高岳', 0, 50], ['奥穂高岳', 0, 345], ['岳沢', 0, 185]] },
  { region: 'alps', at: [36.284568, 137.637696], r: 20, ink: 'grey', side: -1, arms: [['西穂高岳', 0, 211], ['奥穂高岳', 0, 31], ['岳沢', 0, 128]] },
  // 頂上の道標：常念岳は祠のとなりの黒い矢羽（写真）、双六岳は頂上標のわきの白っぽい木（写真。腕の形は推定）
  { region: 'alps', at: [36.325532, 137.727486], r: 1, free: true, ink: 'black', arms: [['蝶ヶ岳', 0, 161], ['常念小屋', 0, 20]] },
  { region: 'alps', at: [36.371958, 137.587368], r: 1, free: true, ink: 'grey', arms: [['双六小屋', 0, 152], ['三俣蓮華岳', 0, 2]] },
  { region: 'tanigawa', at: [36.83295, 138.931], r: 25, ink: 'iron', arms: [['谷川岳山頂', 0, 306], ['西黒尾根', 0, 126]] },
];

/** 間違えやすい分岐。avoid は入り込みやすい先の地名 */
const TRICKY: { region: string; at: LL; why: string }[] = [
  { region: 'tanigawa', at: [36.83295, 138.931], why: '下りでは、天神平へ下る道と西黒尾根を取り違えやすい' },
  { region: 'alps', at: [36.33268, 137.65957], why: '天狗原（氷河公園）への道が分かれる。槍沢を下るときに入り込まないように' },
  { region: 'alps', at: [36.35116, 137.5973], why: '鏡平へ下る道と、笠ヶ岳へ向かう稜線の道を取り違えやすい' },
];

export interface Arm {
  name: string;
  /** 道のり（km）とコースタイム（時間） */
  km: number;
  h: number;
  /** 行く向き（単位ベクトル） */
  dx: number;
  dz: number;
}

export interface GuidePost {
  id: string;
  /** 立っている所（道のはし） */
  x: number;
  z: number;
  /** 分岐の真ん中 */
  cx: number;
  cz: number;
  arms: Arm[];
  /** 位置を地図のデータで確かめた */
  sure: boolean;
  /** 槍沢の道標：焦げ茶の柱と板に白い字、下に黄色の帯。tag は柱の黄色い地名札 */
  yari?: boolean;
  /** 青い矢羽の板 */
  blue?: boolean;
  /** black 黒い柱と板、iron 赤茶の鉄の丸い柱に黒い板（谷川岳）、steel 銀色の丸い柱に焦げ茶の板（大丸） */
  ink?: 'black' | 'iron' | 'steel' | 'grey';
  tag?: string;
  /** 柱に縦に書いた県の名前 */
  pref?: string;
  /** 矢羽の上の、山の名前の板 */
  plate?: string;
  tricky?: string;
}

const SHOWN = new Set(['peak', 'hut', 'trailhead', 'col', 'area', 'bridge']);
const short = (n: string) => n.replace(/（.*?）/g, '');

/**
 * 道の網（一方通行を除く）。枝分かれも地名もない区間は 1 本にまとめてある（丹沢・高尾は点が 16 万を超え、1 点ずつたどると道標だけで 20〜30 秒かかる）。
 * at・to は 1 点ずつのつながり、end・len・sec はその向きへ進んで次の分かれ目（key）に着くまで。chain はまとめた区間の番号（すぐ隣が分かれ目なら -1）、on は点が乗っている区間の番号
 */
interface Net { at: Int32Array; end: Int32Array; len: Float64Array; sec: Float64Array; chain: Int32Array; on: Int32Array; key: Uint8Array; to: Int32Array; dist: Float64Array; time: Float64Array; seen: Int32Array; done: Int32Array; run: number }
function makeNet(t: Terrain, places: Map<number, Place>): Net {
  const g = t.graph, n = g.n, at = new Int32Array(n + 1), T: number[] = [], L: number[] = [], C: number[] = [], nb: number[] = [];
  for (let k = 0; k < n; k++) {
    for (const j of neighbors(t, k, nb)) {
      const tr = t.trails[g.trail[j]];
      if (tr.oneway) continue;
      const e = Math.hypot(g.x[j] - g.x[k], g.z[j] - g.z[k]);
      T.push(j); L.push(e); C.push(edgeSeconds(Math.max(e, 0.5), g.y[j] - g.y[k], !!tr.pts[g.pt[j]].chain, tr.kind !== 'path'));
    }
    at[k + 1] = T.length;
  }
  const m = T.length, to = Int32Array.from(T), len = Float64Array.from(L), sec = Float64Array.from(C), end = Int32Array.from(T), chain = new Int32Array(m).fill(-1), on = new Int32Array(n).fill(-1), key = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (at[k + 1] - at[k] !== 2 || to[at[k]] === to[at[k] + 1] || places.has(k)) key[k] = 1;
  let id = 0;
  for (let k = 0; k < n; k++) if (key[k]) for (let e = at[k]; e < at[k + 1]; e++) {
    let p = k, j = T[e], c = -1;
    while (!key[j]) {
      if (c < 0) c = on[j] >= 0 ? on[j] : id++;
      on[j] = c;
      const b = to[at[j]] === p ? at[j] + 1 : at[j];
      p = j; j = to[b]; len[e] += L[b]; sec[e] += C[b];
    }
    end[e] = j; chain[e] = c;
  }
  return { at, to, end, len, sec, chain, on, key, dist: new Float64Array(n), time: new Float64Array(n), seen: new Int32Array(n), done: new Int32Array(n), run: 0 };
}

/** 分岐から 1 本の道をたどって、最初に着く地点（と、その先の大きな目的地） */
function follow(t: Terrain, q: Net, start: number, ban: Set<number>, shut: Set<number>, places: Map<number, Place>, from: [number, number]): { name: string; km: number; h: number }[] {
  const g = t.graph, { at, to, end, dist, time, seen, done, key } = q, run = ++q.run, heap = new Heap(), out: { name: string; km: number; h: number }[] = [];
  const go = (k: number, d: number, s: number) => { if (seen[k] === run && s >= time[k]) return; seen[k] = run; dist[k] = d; time[k] = s; heap.push(k, s); };
  go(start, Math.hypot(g.x[start] - from[0], g.z[start] - from[1]), 0);
  while (heap.size && out.length < 2) {
    const k = heap.pop(), d = dist[k];
    if (done[k] === run) continue;
    done[k] = run;
    if (d > 9000) continue;
    const pl = places.get(k);
    // 同じ地名の点が続くことがあるので、名前で 1 回だけ
    // 目の前の橋は行き先に書かない（渡った先の地名を書く）
    const here = pl?.kind === 'bridge' && Math.hypot(pl.x - from[0], pl.z - from[1]) < 100;
    if (pl && !here && d > 60 && !out.some((p) => p.name === short(pl.name)) && (!out.length || pl.kind !== 'area')) out.push({ name: short(pl.name), km: d / 1000, h: time[k] / 3600 });
    // 早く着く順（急な登りの先より、同じ谷をまっすぐ行く先を先に書く）
    for (let e = at[k]; e < at[k + 1]; e++) {
      if (key[k]) { if (!shut.has(q.chain[e]) && !ban.has(end[e])) go(end[e], d + q.len[e], time[k] + q.sec[e]); continue; }
      // 区間の途中から始めるときだけ、次の分かれ目まで 1 点ずつ
      const j = to[e], tr = t.trails[g.trail[j]], w = Math.hypot(g.x[j] - g.x[k], g.z[j] - g.z[k]);
      if (!ban.has(j)) go(j, d + w, time[k] + edgeSeconds(Math.max(w, 0.5), g.y[j] - g.y[k], !!tr.pts[g.pt[j]].chain, tr.kind !== 'path'));
    }
  }
  return out;
}

/** 山域の道標をまとめて作る */
export function buildGuideposts(t: Terrain): GuidePost[] {
  const g = t.graph, alps = t.region.id === 'alps', alpine = !!t.region.alpine;
  const ll = ([lat, lon]: LL) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
  // 地点 → 近くの道の点
  const places = new Map<number, Place>();
  for (const p of t.places) {
    if (!SHOWN.has(p.kind)) continue;
    const at = p.top ?? p;
    for (const [ti, pi] of trailPtsNear(t, at.x, at.z, 45)) { const k = t.trails[ti].node0 + pi; if (!places.has(k) || places.get(k)!.kind === 'area') places.set(k, p); }
  }
  // 分岐の候補：ほかの道とつながる点を 25 m でまとめる
  const cands: { x: number; z: number; sure: boolean }[] = [];
  const add = (x: number, z: number, sure: boolean, gap: number) => { if (!cands.some((c) => Math.hypot(c.x - x, c.z - z) < gap)) cands.push({ x, z, sure }); };
  if (alps) for (const q of OSM_POSTS) { const p = ll(q); add(p.x, p.z, true, 12); }
  for (const q of TRICKY) if (q.region === t.region.id) { const p = ll(q.at); add(p.x, p.z, alpine, 40); }
  // 小屋の前には、小屋の道標がもうある（render/signs.ts）
  const atHut = t.huts.filter((h) => !h.annex).map((h) => nearestTrail(t, h.x, h.z).pt);
  for (const k of [...g.links.keys()].sort((a, b) => a - b)) if (!t.trails[g.trail[k]].oneway) add(g.x[k], g.z[k], false, 60);

  const out: GuidePost[] = [], net = makeNet(t, places);
  for (const c of cands) {
    const R = 22, near = trailPtsNear(t, c.x, c.z, R).filter(([ti]) => !t.trails[ti].oneway);
    if (!near.length || atHut.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 30)) continue;
    const ban = new Set(near.map(([ti, pi]) => t.trails[ti].node0 + pi)), nb: number[] = [], exits: number[] = [];
    for (const k of ban) for (const j of neighbors(t, k, nb)) if (!ban.has(j) && !t.trails[g.trail[j]].oneway && !exits.includes(j)) exits.push(j);
    if (exits.length < 2) continue;
    // 確かめた点は 2 方向でも立てる。推定は 3 方向以上に分かれ、車道だけの交差点でない所
    if (!c.sure && (exits.length < 3 || !near.some(([ti]) => t.trails[ti].kind === 'path'))) continue;
    // どの方向にも 1 枚。余れば、その先の目的地を足す（5 枚まで）
    const shut = new Set([...ban].map((k) => net.on[k]).filter((k) => k >= 0));
    const dirs = exits.map((e) => ({ e, got: follow(t, net, e, ban, shut, places, [c.x, c.z]) })).filter((q) => q.got.length);
    const arms: Arm[] = [];
    // 近い順に、まだ書いていない地名を 1 つずつ（回り道で着く方向には書かない）
    const nearest = (name: string) => Math.min(...dirs.flatMap((d) => d.got.filter((q) => q.name === name).map((q) => q.h)));
    for (const round of [0, 1]) for (const d of [...dirs].sort((a, b) => a.got[0].h - b.got[0].h)) {
      if (arms.length >= 5 || (round === 1 && dirs.length > 3)) break;
      const l = Math.hypot(g.x[d.e] - c.x, g.z[d.e] - c.z) || 1, dx = (g.x[d.e] - c.x) / l, dz = (g.z[d.e] - c.z) / l;
      const q = d.got.find((p) => !arms.some((a) => a.name === p.name) && p.h <= nearest(p.name) + 1e-6);
      if (q) arms.push({ ...q, dx, dz });
    }
    // どの道も行き先が同じ（遊歩道の輪）なら、推定の道標は立てない
    if (!arms.length || (!c.sure && new Set(arms.map((a) => `${a.dx.toFixed(1)},${a.dz.toFixed(1)}`)).size < 3)) continue;
    arms.sort((p, q) => p.km - q.km);
    // 立てる所：道から 1.6 m 以上離れる向きを探す
    let best = { x: c.x, z: c.z, d: -1 };
    for (let a = 0; a < 16; a++) for (const r of [1.8, 2.6, 3.6, 5]) {
      const x = c.x + Math.cos(a * Math.PI / 8) * r, z = c.z + Math.sin(a * Math.PI / 8) * r;
      const s = Math.min(nearestTrail(t, x, z).dist, 2.2) - r * 0.1;
      if (s > best.d) best = { x, z, d: s };
    }
    if (best.d < 0.2) continue;
    const tr = TRICKY.find((q) => q.region === t.region.id && Math.hypot(ll(q.at).x - c.x, ll(q.at).z - c.z) < 40);
    out.push({ id: `post:${Math.round(c.x)}:${Math.round(c.z)}`, x: best.x, z: best.z, cx: c.x, cz: c.z, arms, sure: c.sure, tricky: tr?.why });
  }
  for (const f of FIXED) if (f.region === t.region.id) {
    const c = ll(f.at), dir = (az: number) => ({ dx: Math.sin((az * Math.PI) / 180), dz: -Math.cos((az * Math.PI) / 180) });
    // かかる時間は、登り 2 km/h・下り 3.5 km/h の目安
    const arm = ([name, km, az]: [string, number, number], i: number): Arm => ({ name, km, h: km / (i ? 3.5 : 2), ...dir(az) });
    let q = out.filter((p) => Math.hypot(p.cx - c.x, p.cz - c.z) < f.r).sort((a, b) => Math.hypot(a.cx - c.x, a.cz - c.z) - Math.hypot(b.cx - c.x, b.cz - c.z))[0];
    if (!q) {
      if (!f.arms) continue;
      if (f.free) out.push(q = { id: `post:${Math.round(c.x)}:${Math.round(c.z)}`, x: c.x, z: c.z, cx: c.x, cz: c.z, arms: f.arms.map(arm), sure: true });
    }
    if (!q) {
      if (!f.arms) continue;
      const hit = nearestTrail(t, c.x, c.z), d = dir(f.arms[0][2]), s = f.side ?? 1, w = hit.trail.kind === 'path' ? 1.7 : 2.8;
      q = { id: `post:${Math.round(c.x)}:${Math.round(c.z)}`, x: hit.pt.x - d.dz * w * s, z: hit.pt.z + d.dx * w * s, cx: c.x, cz: c.z, arms: f.arms.map(arm), sure: true };
      out.push(q);
    } else if (f.arms) {
      // 書いてある向きの板は、その字に。ほかの向きの板は、計算のまま残す（谷川岳の黒い柱は、写真にある板だけ）
      const own = f.arms.map(arm), rest = f.ink ? [] : q.arms.filter((a) => own.every((b) => a.name !== b.name && a.dx * b.dx + a.dz * b.dz < 0.8));
      q.arms = [...own, ...rest].sort((a, b) => a.km - b.km);
    }
    q.yari = f.yari; q.blue = f.blue; q.ink = f.ink; q.tag = f.tag; q.pref = f.pref; q.plate = f.plate;
  }
  return out;
}

const cache = new WeakMap<object, GuidePost[]>();
/** 地形ごとに 1 回だけ作る（道のつながりは季節で変わらない） */
export function guideposts(t: Terrain): GuidePost[] {
  let q = cache.get(t.graph);
  if (!q) { q = buildGuideposts(t); cache.set(t.graph, q); }
  return q;
}

/** 道標が読める距離（m）。ガスの中では近づかないと気づかない */
export const readRange = (fog: number) => (fog > 0.01 ? 4 : fog > 0.004 ? 7 : 12);
