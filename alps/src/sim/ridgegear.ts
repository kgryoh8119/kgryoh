// 穂高・大キレットの岩稜の鎖とハシゴ。区間の始まりと終わり（緯度・経度）で決める。
// 根拠と確かさは data/sources/north-alps-spots.json の gear。鎖・ハシゴが「どの区間にあるか」は記録で確かめ、
// 1 本ずつの位置は確かめられないので、区間の中の急な所に置く（推定）。表にない急な岩場は、鎖のない岩場（ペンキの印）として扱う
import { fineWeight } from './finedem.ts';
import { riser } from './alpsgear.ts';
import { kitGear } from './kit/index.ts';
import type { Terrain, TrailPt } from './terrain.ts';

type LL = [number, number];
export interface Gear {
  name: string;
  kind: 'chain' | 'ladder';
  a?: LL;
  /** 下と上の端は、同じ名前の岩の段（alpsgear.ts の RISERS） */
  on?: boolean;
  /** 鎖：区間の終わり */
  b?: LL;
  /** ハシゴ：長さ（m）。a のそば（25 m）のいちばん急な所に掛ける。b があれば、a（下の端）から b（上の端）まで */
  len?: number; r?: number;
  /** 赤茶にさびた鉄で、段は細かく並べた横棒、上の端は手すりが輪になって出る */
  rust?: boolean;
  /** 焦げ茶の鉄：山形鋼の縦材 2 本に、平たい段を約 32 cm おきに 1 枚ずつ。上の輪はない */
  flat?: boolean;
  /** 太さ約 10 cm の丸太 2 本に、横木を約 30 cm おきに渡したハシゴ */
  log?: boolean;
  /** 鎖：支柱がなく岩に打った環に留める・2 本が並ぶ・両わきの岩に渡してたるむ */
  pin?: boolean; twin?: boolean; hang?: boolean; /** 道の両わきに支柱と鎖（鎖の rust は茶色くさびた鎖） */ both?: boolean;
  /** 前後に鎖はない（急なだけの所を、鎖場にしない） */
  alone?: boolean;
}

export const RIDGE_GEAR: Gear[] = [
  // ---- 大キレット（南岳小屋 → 北穂高小屋）
  { name: '獅子鼻の下りの鎖', kind: 'chain', a: [36.31588, 137.64973], b: [36.3149, 137.64962] },
  { name: '獅子鼻の長いハシゴ（上、7.5 m）', kind: 'ladder', a: [36.31455, 137.6496], len: 8 },
  { name: '獅子鼻の長いハシゴ（下、5 m）', kind: 'ladder', a: [36.31405, 137.6495], len: 5 },
  { name: '長谷川ピークの登り', kind: 'chain', a: [36.30855, 137.64895], b: [36.30815, 137.6493] },
  { name: '長谷川ピークから A 沢のコルへの下り', kind: 'chain', a: [36.3078, 137.6496], b: [36.30725, 137.6502] },
  { name: '飛騨泣き', kind: 'chain', a: [36.30693, 137.65044], b: [36.3062, 137.65088] },
  { name: '北穂高小屋の下のハシゴ', kind: 'ladder', a: [36.3047, 137.6531], len: 5 },
  // ---- 北穂高岳 → 涸沢岳
  { name: '北穂高岳南峰から最低コルへの岩場', kind: 'chain', a: [36.30175, 137.6509], b: [36.30125, 137.65005] },
  { name: '最低コルから涸沢槍への登り', kind: 'chain', a: [36.2986, 137.6479], b: [36.29775, 137.6475] },
  { name: '涸沢槍の取り付きのハシゴ', kind: 'ladder', a: [36.2982, 137.6477], len: 5 },
  { name: 'D 沢のコルの手前のハシゴ（下）', kind: 'ladder', on: true },
  { name: 'D 沢のコルの手前のハシゴ（上）', kind: 'ladder', on: true },
  { name: '涸沢岳の登り', kind: 'chain', a: [36.29719, 137.64725], b: [36.29665, 137.6468] },
  // ---- 南岳 → 槍ヶ岳（中岳の直下。2 本のハシゴと、上に続く鎖）
  { name: '中岳の直下のハシゴ（下）', kind: 'ladder', on: true, alone: true },
  { name: '中岳の直下のハシゴ（上）', kind: 'ladder', on: true, alone: true },
  { name: '中岳の直下の鎖', kind: 'chain', a: [36.330164, 137.646233], b: [36.330075, 137.646246] },
  // ---- 穂高岳山荘 → 奥穂高岳
  { name: '穂高岳山荘のすぐ上の岩場', kind: 'chain', a: [36.2935, 137.6476], b: [36.2927, 137.64775] },
  { name: '穂高岳山荘のすぐ上のハシゴ（下）', kind: 'ladder', a: [36.29325, 137.64765], len: 6 },
  { name: '穂高岳山荘のすぐ上のハシゴ（上）', kind: 'ladder', a: [36.29285, 137.6477], len: 6 },
  // ---- 奥穂高岳 → 西穂高岳 → 独標（馬の背に鎖はない）
  { name: 'ロバの耳', kind: 'chain', a: [36.288022, 137.644993], b: [36.287833, 137.644636] },
  { name: '天狗のコルへの下り', kind: 'chain', a: [36.2851, 137.6386], b: [36.28475, 137.638] },
  { name: '天狗のコルから天狗ノ頭への登り', kind: 'chain', a: [36.28415, 137.6375], b: [36.2836, 137.63715] },
  { name: '天狗ノ頭の逆層スラブ', kind: 'chain', a: [36.283317, 137.636094], b: [36.282438, 137.635337] },
  { name: '間ノ岳の下り', kind: 'chain', a: [36.28095, 137.633], b: [36.2806, 137.63235] },
  { name: '西穂高岳の手前', kind: 'chain', a: [36.2795, 137.63085], b: [36.2793, 137.6304] },
  { name: '西穂独標の頂上手前', kind: 'chain', a: [36.27295, 137.62635], b: [36.2724, 137.6262] },
  // ---- 吊尾根・前穂高岳・重太郎新道
  { name: '吊尾根の最低コルの前後', kind: 'chain', a: [36.284956, 137.654838], b: [36.284733, 137.655026] },
  { name: '奥穂高岳へ登る吊尾根の岩場', kind: 'chain', a: [36.2881, 137.65], b: [36.2885, 137.6493] },
  { name: '紀美子平の直下の長い鎖場', kind: 'chain', a: [36.2805, 137.6572], b: [36.28115, 137.6581] },
  { name: '雷鳥広場の手前', kind: 'chain', a: [36.2799, 137.6565], b: [36.2805, 137.65665] },
  { name: '紀美子平の下の短いハシゴ', kind: 'ladder', on: true },
  { name: '岳沢パノラマの上のハシゴ（下）', kind: 'ladder', on: true },
  { name: '岳沢パノラマの上のハシゴ（上）', kind: 'ladder', on: true },
  // 根元を丸太とワイヤーで補強した、7〜8 m・約 75 度の長いハシゴ
  { name: '重太郎新道の長いハシゴ', kind: 'ladder', on: true, rust: true },
  // ---- 北穂高岳の南稜
  // 一枚岩に 2 段の鎖 → 尾根に出る所に、短いハシゴ（約 2 m）と長いハシゴ（約 8 m、傾き約 60°）→ 上に、傾きのゆるい鎖場（並びは 2025 年 9 月の記録の写真。下の鎖とハシゴの位置は ±10 m、上の鎖場は撮影時刻からの推定）
  { name: '南稜の取り付きの鎖場', kind: 'chain', a: [36.299559, 137.656292], b: [36.299441, 137.655876] },
  { name: '南稜の短いハシゴ', kind: 'ladder', a: [36.299366, 137.655845], b: [36.299358, 137.655841], len: 2, rust: true },
  { name: '南稜の長いハシゴ', kind: 'ladder', a: [36.299288, 137.655805], b: [36.299257, 137.655780], len: 8, rust: true },
  { name: '南稜の上の鎖場', kind: 'chain', a: [36.300501, 137.654304], b: [36.300743, 137.654012] },
  { name: '南稜の上の鎖場の先の、山側の綱', kind: 'chain', a: [36.300767, 137.653987], b: [36.300863, 137.653897] },
  // ---- ザイテングラート（写真の座標 3 件が 20 m 以内でそろう。鎖で横に渡り、8 段ほどの短いハシゴを登る）
  { name: 'ザイテングラートの鎖場', kind: 'chain', a: [36.29451, 137.65113], b: [36.29436, 137.6507] },
  { name: 'ザイテングラートの短いハシゴ', kind: 'ladder', a: [36.29444, 137.65085], len: 5 },
  // ---- 東鎌尾根（三連ハシゴは写真の座標 5 件、西岳の下はハシゴ 2 件・鎖 1 件）
  // 位置は、1 m 標高に出た崖（alpsgear.ts の RISERS）。丸太のハシゴと、西岳の下り始めの 2 本は、案内の写真の順番から（±40 m の推定）
  { name: '東鎌尾根の三連ハシゴ', kind: 'ladder', on: true },
  { name: '三連ハシゴの先のハシゴ', kind: 'ladder', on: true },
  { name: '東鎌尾根の丸太のハシゴ（下）', kind: 'ladder', on: true, log: true },
  { name: '東鎌尾根の丸太のハシゴ（中）', kind: 'ladder', on: true, log: true },
  { name: '東鎌尾根の丸太のハシゴ（上）', kind: 'ladder', on: true, log: true },
  { name: 'つづら折りの丸太のハシゴ（下）', kind: 'ladder', on: true, log: true },
  { name: 'つづら折りの丸太のハシゴ（上）', kind: 'ladder', on: true, log: true },
  { name: '小さな鞍部から登る丸太のハシゴ', kind: 'ladder', on: true, log: true, alone: true },
  { name: '西岳の下り始めの短いハシゴ（上）', kind: 'ladder', on: true, alone: true },
  { name: '西岳の下り始めの短いハシゴ（下）', kind: 'ladder', on: true, alone: true },
  { name: '水俣乗越の東のトラバースの鎖', kind: 'chain', a: [36.33688, 137.67042], b: [36.33698, 137.67068] },
  { name: '西岳の下の長いハシゴ', kind: 'ladder', on: true },
  { name: '西岳の下の横切りの鎖', kind: 'chain', a: [36.337132, 137.676740], b: [36.337113, 137.676811] },
  { name: '西岳の下の鎖場', kind: 'chain', a: [36.33718, 137.67708], b: [36.337, 137.67727] },
  // ---- 大槍と槍の肩のあいだ（道案内の写真から。順番は確か、位置は ±40 m）
  { name: '大槍と槍の肩のあいだの短い丸太のハシゴ', kind: 'ladder', a: [36.3409049, 137.6480650], b: [36.3409113, 137.6480571], len: 2.6, log: true, alone: true },
  { name: '槍の肩の手前の 10 段のハシゴ', kind: 'ladder', a: [36.3411377, 137.6469463], b: [36.3411402, 137.6469356], len: 3 },
  // ---- 前常念岳・蝶槍・燕山荘の手前（前常念は写真の座標 2 件が 2 m、燕山荘の手前は 2 件が 5 m でそろう。蝶槍は 1 件）
  { name: '前常念岳の手前のハシゴ', kind: 'ladder', a: [36.31919, 137.74076], len: 5, r: 9 },
  { name: '蝶槍の北のハシゴ', kind: 'ladder', a: [36.30395, 137.72104], len: 5, r: 9 },
  // ---- 長塀尾根の木のハシゴ（別の年の記録 2 件の写真の座標が 25 m でそろう）
  { name: '長塀尾根の木のハシゴ', kind: 'ladder', a: [36.266366, 137.694305], len: 3, r: 5, log: true, alone: true },
  { name: '燕山荘の手前の短い鎖場', kind: 'chain', a: [36.39726, 137.71932], b: [36.3972, 137.71922] },
  // ---- 大天井岳・左俣岳（それぞれ記録 1 件の写真の座標）
  { name: '大天井ヒュッテの先のハシゴ', kind: 'ladder', on: true },
  // ---- 切通岩（場所は地理院地図の注記。鎖につかまって斜めに下り、約 10 段の鉄のハシゴで鞍部へ。端は推定）と、赤岩岳のそばのやせ尾根（物は確か、位置は ±150 m の推定）
  { name: '切通岩の鎖', kind: 'chain', a: [36.368462, 137.703090], b: [36.368405, 137.703035] },
  { name: '切通岩のハシゴ', kind: 'ladder', on: true },
  { name: '赤岩岳のそばの短い鎖', kind: 'chain', a: [36.346793, 137.685434], b: [36.346685, 137.685432] },
  // 西鎌尾根の鎖（短い鎖と長い鎖は記録 3 件の写真の座標。横切る鎖と硫黄ノ頭の横は、案内の説明の順番からの推定。±300 m）
  { name: '西鎌尾根の短い鎖', kind: 'chain', a: [36.346722, 137.631702], b: [36.346773, 137.631610] },
  { name: '西鎌尾根の長い鎖', kind: 'chain', a: [36.347029, 137.631548], b: [36.347228, 137.631357] },
  { name: '西鎌尾根の岩場を横切る鎖', kind: 'chain', a: [36.347476, 137.631189], b: [36.347584, 137.631175] },
  { name: '硫黄ノ頭の横の鎖', kind: 'chain', a: [36.362710, 137.619962], b: [36.362800, 137.619891] },
  // 独標とピラミッドピークの間の 7 峰（いちばん南の 1 本は写真の座標、ほかの 2 本は急な所からの推定）
  { name: '西穂の7峰の鎖（北）', kind: 'chain', a: [36.277192, 137.628250], b: [36.277105, 137.628276] },
  { name: '西穂の7峰の鎖（中）', kind: 'chain', a: [36.276503, 137.627828], b: [36.276467, 137.627679] },
  { name: '西穂の7峰の鎖（南）', kind: 'chain', a: [36.275522, 137.626756], b: [36.275414, 137.626759] },
  // 焼岳の上高地側（場所は記録 3〜5 件の写真の座標。1 m 標高の崖とも合う）
  { name: '焼岳の上高地側の最初のハシゴ', kind: 'ladder', on: true, alone: true },
  { name: '焼岳の橋の先の鉄のハシゴ', kind: 'ladder', on: true, flat: true, alone: true },
  { name: '焼岳の笹の斜面の鉄のハシゴ', kind: 'ladder', on: true, flat: true, alone: true },
  { name: '焼岳の笹の斜面のアルミのハシゴ', kind: 'ladder', on: true, alone: true },
  { name: '焼岳の岩壁の長いハシゴ', kind: 'ladder', on: true, alone: true },
  { name: '焼岳の一枚岩の鎖（下）', kind: 'chain', a: [36.234800, 137.595302], b: [36.234738, 137.595292] },
  { name: '焼岳の一枚岩の鎖（上）', kind: 'chain', a: [36.234711, 137.595287], b: [36.234664, 137.595267] },
  { name: '左俣岳のやせた所の鎖', kind: 'chain', a: [36.35837, 137.62262], b: [36.35828, 137.62252] },
];

/** その山域の、岩稜の鎖とハシゴ */
export const gearOf = (t: Pick<Terrain, 'region'>): Gear[] => (t.region.id === 'alps' ? RIDGE_GEAR : kitGear(t.region.id));

/** 岩稜の道か：細かい地形の範囲と、そこへ登る急な道（重太郎新道・北穂南稜） */
export function ridgeRoute(t: Terrain, p: { x: number; z: number; y: number }): boolean {
  if (t.ridge && fineWeight(t.ridge, p.x, p.z) > 0.3) return true;
  if (t.region.id !== 'alps') return false;
  // 東鎌尾根（ヒュッテ西岳〜槍の肩の手前）
  if (p.y > 2400 && p.x > 7950 && p.x < 10560 && p.z > 9000 && p.z < 9720) return true;
  return p.y > 2300 && p.x > 7300 && p.x < 9100 && p.z > 13300 && p.z < 16500;
}

/** 鎖・ハシゴの両端（ハシゴは下と上。長さだけの物は同じ点） */
export const gearEnds = (t: Pick<Terrain, 'meta'>, g: Gear) => {
  if (g.on) return riser(g.name).P.slice(1, 3).map(([x, z]) => ({ x, z }));
  return [g.a!, g.b ?? g.a!].map(([lat, lon]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat }));
};
/** 作りの決まったハシゴか（区間のまん中から 3 m まで） */
export const ladderLook = (t: Terrain, x: number, z: number) => t.region.id === 'alps' ? RIDGE_GEAR.find((g) => { if (!g.rust && !g.log && !g.flat) return false; const [a, b] = gearEnds(t, g); return Math.hypot((a.x + b.x) / 2 - x, (a.z + b.z) / 2 - z) < 3; }) : undefined;

/** 岩に打った環に留めた鎖なら、その鎖（近くの 1 本）。長い区間のまん中から見るので、鎖の線までの近さで探す */
export const chainLook = (t: Terrain, x: number, z: number) => {
  let best: Gear | undefined, bd = 25;
  for (const g of kitGear(t.region.id)) if (g.kind === 'chain') {
    const [a, b] = gearEnds(t, g), ux = b.x - a.x, uz = b.z - a.z, f = Math.max(0, Math.min(1, ((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(a.x + ux * f - x, a.z + uz * f - z);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
};

export function applyRidgeGear(t: Terrain, paths: { pts: TrailPt[]; oneway?: unknown }[]) {
  const list = paths.filter((q) => !q.oneway);
  // 急なだけの所は、鎖のない岩場
  for (const tr of list) for (const p of tr.pts) if (ridgeRoute(t, p) && p.chain) p.rock = true;
  for (const g of gearOf(t)) {
    const [a, b] = gearEnds(t, g);
    if (g.kind === 'chain') {
      const len = Math.hypot(a.x - b.x, a.z - b.z) * 1.12 + (g.pin ? 1.5 : 8);
      for (const tr of list) for (const p of tr.pts) if (Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(p.x - b.x, p.z - b.z) < len) { p.chain = true; p.rock = false; }
      continue;
    }
    // 下と上の端が決まっているハシゴ
    if (g.b || g.on) {
      const at = (P: TrailPt[], q: { x: number; z: number }) => P.findIndex((p) => Math.hypot(p.x - q.x, p.z - q.z) < 0.6);
      for (const tr of list) {
        const i = at(tr.pts, a), j = at(tr.pts, b);
        if (g.alone && i >= 0) for (const p of tr.pts) if (p.chain && !p.feat && Math.hypot(p.x - a.x, p.z - a.z) < 20) p.chain = false;
        if (i >= 0 && j >= 0) for (const p of tr.pts.slice(Math.min(i, j), Math.max(i, j) + 1)) { p.feat = 'ladder'; p.chain = true; p.rock = false; }
      }
      continue;
    }
    // ハシゴ：道の点は 5 m おきなので、長さを点の数に直す（2 点から）
    const n = Math.max(1, Math.round(g.len! / 5));
    let best: TrailPt[] | null = null, bg = 0;
    for (const tr of list) for (let i = 0; i + n < tr.pts.length; i++) {
      const m = tr.pts[i];
      if (Math.hypot(m.x - a.x, m.z - a.z) > (g.r ?? 25)) continue;
      const k = Math.abs(tr.pts[i + n].y - m.y) / Math.max(1, tr.pts[i + n].s - m.s);
      if (k > bg) { bg = k; best = tr.pts.slice(i, i + n + 1); }
    }
    for (const p of best ?? []) { p.feat = 'ladder'; p.chain = true; p.rock = false; }
  }
}
