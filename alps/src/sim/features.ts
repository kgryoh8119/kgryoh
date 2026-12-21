// 登山道の難所と設備：実際の登山道にあるハシゴ・クサリ・木の階段・木道・ロープの柵・ベンチ・橋と飛び石・ヘリポート。
// 地図のデータには載っていないので、山・小屋・コルからの距離と標高の範囲で「このあたりにある」と決め、
// その中で勾配が条件に合う所に置く（ハシゴはいちばん急な所、木道は平らな所）。
import { clamp } from './noise.ts';
import { F, placeByName, waterNear, type Terrain, type TrailPt } from './terrain.ts';
import { practiceOf } from './practice.ts';

/** 道の点ごとの設備（クサリは TrailPt.chain） */
export type TrailFeat = 'ladder' | 'stairs' | 'board' | 'rope';

export interface Spot {
  /** 目印の地点（山・小屋・コルの名前） */
  at: string;
  /** 目印からの水平の距離（m） */
  r: number;
  /** 標高の範囲（m） */
  y: [number, number];
  kind: TrailFeat | 'chain';
  /** この勾配（tan、上り下りとも）より急な所だけ */
  g?: number;
  /** この勾配よりゆるい所だけ */
  gMax?: number;
  /** この地点の近く（m）は除く */
  not?: [string, number][];
}

/** どこに何があるか（実際の登山道の様子から） */
export const SPOTS: Spot[] = [
  // ---- クサリとハシゴ
  // 槍ヶ岳の穂先は yari.ts（調べた位置にハシゴ・鎖・足場を置く）
  // 奥穂高岳：穂高岳山荘のすぐ上にハシゴとクサリ
  { at: '穂高岳山荘', r: 330, y: [2986, 3060], kind: 'chain', g: 0.4 },
  { at: '穂高岳山荘', r: 170, y: [2990, 3025], kind: 'ladder', g: 0.75 },
  // 馬の背（奥穂高岳〜ジャンダルム）・ジャンダルム・天狗の頭の逆層スラブ・西穂高岳の岩稜
  { at: '奥穂高岳', r: 450, y: [3080, 3192], kind: 'chain', g: 0.55 },
  { at: 'ジャンダルム', r: 900, y: [2880, 3170], kind: 'chain', g: 0.45 },
  { at: '天狗ノ頭', r: 500, y: [2780, 2910], kind: 'chain', g: 0.4 },
  { at: '西穂高岳', r: 900, y: [2600, 2912], kind: 'chain', g: 0.5 },
  // 西穂独標：頂上の手前の岩場
  { at: '西穂独標', r: 220, y: [2640, 2710], kind: 'chain', g: 0.35 },
  // 涸沢岳と、北穂高岳とのあいだ（涸沢槍・最低コル）
  { at: '涸沢岳', r: 800, y: [2950, 3110], kind: 'chain', g: 0.5 },
  // 北穂高岳の南稜：取り付きにハシゴとクサリ
  { at: '北穂高岳', r: 1500, y: [2560, 3000], kind: 'chain', g: 0.55, not: [['ザイテングラード', 600], ['穂高岳山荘', 750]] },
  { at: '北穂高岳', r: 1500, y: [2560, 2720], kind: 'ladder', g: 0.8, not: [['ザイテングラード', 600], ['穂高岳山荘', 750]] },
  // 大キレット：南岳からの下りに長いハシゴ。長谷川ピーク・A 沢のコル・飛騨泣きはクサリ
  { at: '南岳小屋', r: 760, y: [2790, 2975], kind: 'ladder', g: 0.95 },
  { at: '大切戸', r: 1000, y: [2745, 3090], kind: 'chain', g: 0.45 },
  // ザイテングラート
  { at: 'ザイテングラード', r: 500, y: [2600, 2960], kind: 'chain', g: 0.65 },
  // 前穂高岳と重太郎新道（紀美子平〜岳沢）：ハシゴとクサリが続く
  { at: '前穂高岳', r: 600, y: [2880, 3092], kind: 'chain', g: 0.7 },
  { at: '岳沢小屋', r: 1500, y: [2300, 2900], kind: 'chain', g: 0.6 },
  { at: '岳沢小屋', r: 1500, y: [2420, 2700], kind: 'ladder', g: 1.0 },
  // 東鎌尾根：ヒュッテ大槍〜水俣乗越〜ヒュッテ西岳はハシゴが続く
  { at: '水俣乗越', r: 1800, y: [2480, 2880], kind: 'chain', g: 0.6 },
  { at: '水俣乗越', r: 1800, y: [2480, 2880], kind: 'ladder', g: 0.95 },
  // ---- 木の階段
  // 合戦尾根の下のほう（中房温泉の登山口から）
  { at: '中房温泉（燕岳登山口）', r: 1300, y: [1460, 1780], kind: 'stairs', g: 0.3 },
  // 燕山荘の直下
  { at: '燕山荘', r: 450, y: [2560, 2695], kind: 'stairs', g: 0.35 },
  // 西穂高口駅から西穂山荘への樹林
  { at: '西穂高口駅（新穂高ロープウェイ）', r: 900, y: [2150, 2330], kind: 'stairs', g: 0.35 },
  // 三股からの登り
  { at: '三股', r: 1200, y: [1380, 1700], kind: 'stairs', g: 0.4 },
  // ---- 木道
  // 上高地（梓川沿い・明神池・岳沢湿原）
  { at: '河童橋', r: 2600, y: [1490, 1600], kind: 'board', gMax: 0.1 },
  { at: '明神', r: 900, y: [1500, 1600], kind: 'board', gMax: 0.1 },
  // 鏡平の池のまわり・雲ノ平・双六池
  { at: '鏡平', r: 230, y: [2250, 2310], kind: 'board', gMax: 0.15 },
  { at: '雲ノ平', r: 1500, y: [2400, 2650], kind: 'board', gMax: 0.15 },
  { at: '双六池', r: 200, y: [2520, 2570], kind: 'board', gMax: 0.12 },
  // ---- 高山植物を守るロープの柵（稜線のゆるい所）
  { at: '燕岳', r: 1100, y: [2620, 2770], kind: 'rope', gMax: 0.35 },
  { at: '蝶ヶ岳', r: 1000, y: [2600, 2690], kind: 'rope', gMax: 0.3 },
  { at: '常念小屋', r: 350, y: [2440, 2520], kind: 'rope', gMax: 0.3 },
  { at: '双六小屋', r: 700, y: [2540, 2700], kind: 'rope', gMax: 0.3 },
  { at: '大天荘', r: 500, y: [2800, 2930], kind: 'rope', gMax: 0.3 },
  { at: '西穂山荘', r: 800, y: [2360, 2460], kind: 'rope', gMax: 0.3 },
];

/** 合戦尾根のベンチ（中房温泉〜合戦小屋）。標高はおおよそ */
const BENCHES: { name: string; y: number }[] = [
  { name: '第1ベンチ', y: 1710 }, { name: '第2ベンチ', y: 1890 }, { name: '第3ベンチ', y: 2020 }, { name: '富士見ベンチ', y: 2200 },
];

/** 名前のある橋（近くで川を渡るなら、この橋にする） */
const NAMED_BRIDGES: { name: string; at: string; r: number; kind: BridgeKind; len: number }[] = [
  { name: '河童橋', at: '河童橋', r: 160, kind: 'suspension', len: 37 },
  { name: '明神橋', at: '明神橋', r: 160, kind: 'suspension', len: 40 },
  { name: '新村橋', at: '新村橋', r: 200, kind: 'suspension', len: 50 },
  { name: '田代橋', at: '田代橋', r: 160, kind: 'road', len: 30 },
  { name: '横尾大橋', at: '横尾山荘', r: 320, kind: 'suspension', len: 50 },
];

export type BridgeKind = 'suspension' | 'log' | 'stones' | 'road';

export interface Bridge {
  name: string;
  kind: BridgeKind;
  /** 橋の真ん中 */
  x: number;
  z: number;
  /** 両岸の高さ（床の高さ） */
  y: number;
  /** 両端の床の高さ（dx,dz の向きに -len/2 の端 → +len/2 の端） */
  y0: number;
  y1: number;
  /** 渡る向き（単位ベクトル） */
  dx: number;
  dz: number;
  /** 長さ（m） */
  len: number;
  /** 幅（m） */
  w: number;
}

export interface Bench {
  name: string;
  x: number;
  z: number;
  y: number;
  /** 座面の向き（道のほうを向く） */
  yaw: number;
}

export interface Helipad {
  /** そばの小屋 */
  hut: string;
  x: number;
  z: number;
  y: number;
  /** 急な斜面では、鉄骨の台の上に作る */
  deck?: boolean;
  /**
   * どう決めたか。table：HELI_FIXED の表（根拠つきの位置。今はどれも推定）、auto：小屋のまわりの平らな所を探した（根拠なし）。
   * 指示書 1 章：いずれは全部を表にし、表にない小屋はヘリポートを描かない
   */
  src: 'table' | 'auto';
  /** 根拠の確かさ（表のもの）。verified：空中写真や公式で位置を確かめた、estimated：記録から推定 */
  sure?: 'verified' | 'estimated';
}

/**
 * 位置の分かっているヘリポート。along は本館の中心から長い向きに沿って南へ何 m か（本館の向きは terrain.ts の placeHuts が登山道に合わせる）。
 * 槍ヶ岳山荘：ヘリは「小屋とテント場の中間」に着き、小屋の前のベンチから見える（山行記録 2 件。公式ページに記載なし）。
 * テント場は小屋の南 50 m の隣接地（公式）。本館の南の端から 10 m ほど先に置く（推定。空中写真で確かめて座標にする）
 */
export const HELI_FIXED: Record<string, { along: number; sure: 'verified' | 'estimated' }> = {
  槍ヶ岳山荘: { along: 30, sure: 'estimated' },
};

/** 小屋の荷揚げ・救助で使うヘリポート（大きな小屋） */
const HELI_HUTS = ['槍ヶ岳山荘', '穂高岳山荘', '涸沢ヒュッテ', '燕山荘', '北穂高小屋', '西穂山荘', '双六小屋', '常念小屋', '蝶ヶ岳ヒュッテ', '南岳小屋', '大天荘', '三俣山荘', '鏡平山荘', '槍沢ロッヂ', '岳沢小屋'];

const near = (p: TrailPt, x: number, z: number, r: number) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r;

/** 設備を道に付け、橋・ベンチ・ヘリポートの場所を決める（地形を作るときに 1 回） */
export function applyFeatures(t: Terrain) {
  const paths = t.trails.filter((tr) => tr.kind === 'path');
  // 目印の地点を引いておく
  // 練習の山は practice.ts の表。北アルプスの表は名前で働くので、同じ地名があっても使わない
  const alps = t.region.id === 'alps';
  const spots = (alps ? SPOTS : practiceOf(t.region.id)?.spots ?? []).map((s) => ({ s, p: placeByName(t, s.at), not: (s.not ?? []).map(([n, r]) => ({ p: placeByName(t, n), r })).filter((q) => !!q.p) }))
    .filter((q) => !!q.p);
  // 練習の山：始点と終点（緯度・経度）と長さで決めた区間。道の上の点のうち、両端からの距離の和が長さと同じくらいのもの
  const ll = ([lat, lon]: [number, number]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
  const segs = (practiceOf(t.region.id)?.segs ?? []).map((s) => ({ s, a: ll(s.a), b: ll(s.b) }));
  for (const tr of paths) {
    if (tr.oneway) continue;
    for (const { s, a, b } of segs) for (const p of tr.pts) {
      if (Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(p.x - b.x, p.z - b.z) > s.len + 10) continue;
      // 推定の長い区間は、階段は急な所・木道はゆるい所だけ
      if (s.sure === 'estimated' && (s.kind === 'stairs' ? Math.abs(p.grade) < 0.16 : s.kind === 'board' && Math.abs(p.grade) > 0.16)) continue;
      if (s.kind === 'chain') p.chain = true;
      else p.feat = s.kind;
    }
    for (const p of tr.pts) {
      const g = Math.abs(p.grade);
      for (const { s, p: at, not } of spots) {
        if (p.y < s.y[0] || p.y > s.y[1] || !near(p, at!.x, at!.z, s.r)) continue;
        if (not.some((q) => near(p, q.p!.x, q.p!.z, q.r))) continue;
        if (s.g !== undefined && g < s.g) continue;
        if (s.gMax !== undefined && g > s.gMax) continue;
        if (s.kind === 'chain') p.chain = true;
        else if (s.kind === 'ladder') { p.feat = 'ladder'; p.chain = true; }
        else if (!p.feat && !p.chain) p.feat = s.kind;
      }
    }
    tidyRuns(tr.pts);
  }
  t.bridges = findBridges(t);
  t.benches = alps ? findBenches(t) : [];
  t.helipads = alps ? findHelipads(t) : [];
}

/**
 * 設備のつながりを整える：
 * ・ハシゴは 2 点（10 m）以上続く所だけ。長いものは 25 m ほどで区切り、間に 1 点の足場（クサリ）を入れる
 * ・階段・木道・ロープは 3 点以上続く所だけ（1 点だけぽつんとあるものは外す）
 * ・階段は 8 点（40 m）ほどで区切り、間に 3 点（15 m）の土の道をはさむ（急な所が何百 m も続けて階段にならないように）
 */
function tidyRuns(P: TrailPt[]) {
  let i = 0;
  while (i < P.length) {
    const f = P[i].feat;
    if (!f) { i++; continue; }
    let j = i;
    while (j + 1 < P.length && P[j + 1].feat === f) j++;
    const n = j - i + 1;
    if (f === 'ladder') {
      if (n < 2) P[i].feat = undefined;
      else for (let k = i + 5; k < j; k += 6) P[k].feat = undefined;
    } else if (n < 3) for (let k = i; k <= j; k++) P[k].feat = undefined;
    else if (f === 'stairs' && n > 8) {
      for (let k = i; k <= j; k++) if ((k - i) % 11 >= 8) P[k].feat = undefined;
      // 区切ったあとの端の 1〜2 点は外す
      const tail = (j - i) % 11;
      if (tail < 2) for (let k = j - tail; k <= j; k++) P[k].feat = undefined;
    }
    i = j + 1;
  }
}

// ---------------------------------------------------------------- 橋

function findBridges(t: Terrain): Bridge[] {
  // 川の線を 64 m 四方の区切りに入れておく
  const B = 64;
  const cells = new Map<number, [number, number, number, number][]>();
  for (const line of t.rivers) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      const x0 = Math.floor(Math.min(ax, bx) / B), x1 = Math.floor(Math.max(ax, bx) / B);
      const z0 = Math.floor(Math.min(az, bz) / B), z1 = Math.floor(Math.max(az, bz) / B);
      for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
        const k = gz * 4096 + gx;
        let l = cells.get(k);
        if (!l) cells.set(k, (l = []));
        l.push([ax, az, bx, bz]);
      }
    }
  }
  const named = (t.region.id === 'alps' ? NAMED_BRIDGES : []).map((n) => ({ n, p: placeByName(t, n.at) })).filter((q) => !!q.p);
  const out: Bridge[] = [];
  for (const tr of t.trails) {
    const P = tr.pts;
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1];
      const gx = Math.floor((a.x + b.x) / 2 / B), gz = Math.floor((a.z + b.z) / 2 / B);
      const segs = cells.get(gz * 4096 + gx);
      if (!segs) continue;
      for (const [cx, cz, dx, dz] of segs) {
        const hit = crossing(a.x, a.z, b.x, b.z, cx, cz, dx, dz);
        if (!hit) continue;
        const x = a.x + (b.x - a.x) * hit, z = a.z + (b.z - a.z) * hit;
        // 同じ所を 2 回数えない
        if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 60)) continue;
        let ux = b.x - a.x, uz = b.z - a.z;
        const l = Math.hypot(ux, uz) || 1;
        ux /= l; uz /= l;
        // 川に沿って走る道が線の誤差で交わっただけのもの（浅い角度）は橋にしない
        const rl = Math.hypot(dx - cx, dz - cz) || 1;
        if (Math.abs(ux * (dz - cz) - uz * (dx - cx)) / rl < 0.5) continue;
        // 川幅：地図の水面の印が続く長さ（なければ沢）
        let wet = 0;
        for (let s = -30; s <= 30; s += 1.5) if (waterAt(t, x + ux * s, z + uz * s)) wet += 1.5;
        const y0 = groundAtTrail(t, x - ux * (wet / 2 + 3), z - uz * (wet / 2 + 3)), y1 = groundAtTrail(t, x + ux * (wet / 2 + 3), z + uz * (wet / 2 + 3));
        const nm = named.find((q) => Math.hypot(q.p!.x - x, q.p!.z - z) < q.n.r && (q.n.kind !== 'suspension' || wet >= 4 || tr.kind === 'path'));
        let kind: BridgeKind;
        let name = '';
        if (nm) { kind = nm.n.kind; name = nm.n.name; }
        else if (tr.kind !== 'path') { if (wet < 6) continue; kind = 'road'; }
        else if (wet >= 6) kind = 'suspension';
        else kind = a.y < 2150 ? 'log' : 'stones';
        let len = kind === 'stones' ? 3.2 : Math.max(kind === 'log' ? 5 : 8, wet + (kind === 'suspension' ? 10 : 4));
        if (nm) len = clamp(len, nm.n.len, nm.n.len + 15);
        const lift = kind === 'stones' ? -0.25 : 0.15;
        out.push({ name, kind, x, z, y: Math.max(y0, y1) + lift, y0: y0 + lift, y1: y1 + lift, dx: ux, dz: uz, len, w: kind === 'road' ? 4 : kind === 'suspension' ? 1.3 : kind === 'log' ? 0.9 : 0.8 });
      }
    }
  }
  return tidyBridges(out, named);
}

/**
 * 橋を整える：
 * ・名前のある橋は、その地点にいちばん近い 1 本だけ
 * ・名前のある橋のそば（350 m）の名無しの橋は、同じ川を測りまちがえたものとして外す
 * ・名無しの車道の橋は支流の小さな橋（14 m まで）。200 m 以内に並んだら 1 本に
 * ・名無しの吊り橋は 30 m まで（河原の幅を川幅と取りちがえないように）
 */
function tidyBridges(list: Bridge[], named: { n: { name: string }; p: { x: number; z: number } | undefined }[]): Bridge[] {
  const out: Bridge[] = [];
  for (const q of named) {
    let best: Bridge | null = null, bd = Infinity;
    for (const b of list) {
      if (b.name !== q.n.name) continue;
      const d = Math.hypot(b.x - q.p!.x, b.z - q.p!.z);
      if (d < bd) { bd = d; best = b; }
    }
    if (best && !out.includes(best)) out.push(best);
  }
  const namedOut = out.slice();
  for (const b of list) {
    if (b.name) continue;
    if (namedOut.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 350)) continue;
    if (b.kind === 'road') {
      if (out.some((q) => q.kind === 'road' && Math.hypot(q.x - b.x, q.z - b.z) < 200)) continue;
      b.len = Math.min(b.len, 14);
    }
    if (b.kind === 'suspension') {
      // 梓川のように網の目に分かれた川：本流の名のある吊り橋の近くは、支流の小さな木の橋
      if (namedOut.some((q) => q.kind === 'suspension' && Math.hypot(q.x - b.x, q.z - b.z) < 1500)) { b.kind = 'log'; b.len = Math.min(b.len, 8); b.w = 0.9; }
      else b.len = Math.min(b.len, 30);
    }
    out.push(b);
  }
  return out;
}

/** 線分 ab と cd の交点（ab 上の割合）。交わらなければ null */
function crossing(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const u = ((cx - ax) * sz - (cz - az) * sx) / den;
  const v = ((cx - ax) * rz - (cz - az) * rx) / den;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? u : null;
}

function cellIndex(t: Terrain, x: number, z: number) {
  return clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
}
const waterAt = (t: Terrain, x: number, z: number) => (t.flags[cellIndex(t, x, z)] & F.WATER) !== 0;

/** 両岸の高さ：格子の高さを双一次で（細かな凹凸は入れない） */
function groundAtTrail(t: Terrain, x: number, z: number) {
  const fx = clamp(x / t.cell, 0, t.nx - 1.001), fz = clamp(z / t.cell, 0, t.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
  const h = t.h, nx = t.nx;
  return (h[iz * nx + ix] * (1 - u) + h[iz * nx + ix + 1] * u) * (1 - v) + (h[(iz + 1) * nx + ix] * (1 - u) + h[(iz + 1) * nx + ix + 1] * u) * v;
}

// ---------------------------------------------------------------- ベンチ

function findBenches(t: Terrain): Bench[] {
  const a = placeByName(t, '中房温泉（燕岳登山口）'), b = placeByName(t, '合戦小屋');
  if (!a || !b) return [];
  const direct = Math.hypot(a.x - b.x, a.z - b.z);
  const out: Bench[] = [];
  for (const bn of BENCHES) {
    let best: { p: TrailPt; q: TrailPt; d: number } | null = null;
    for (const tr of t.trails) {
      if (tr.kind !== 'path') continue;
      const P = tr.pts;
      for (let i = 1; i + 1 < P.length; i++) {
        const p = P[i];
        // 中房温泉と合戦小屋を結ぶ尾根の上だけ
        if (Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(p.x - b.x, p.z - b.z) > direct + 900) continue;
        const d = Math.abs(p.y - bn.y);
        if (!best || d < best.d) best = { p, q: P[i + 1], d };
      }
    }
    if (!best || best.d > 40) continue;
    const { p, q } = best;
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    // 道の右わき 1.8 m に、道を向けて置く
    const nx = -dz / l, nz = dx / l;
    out.push({ name: bn.name, x: p.x + nx * 1.8, z: p.z + nz * 1.8, y: p.y, yaw: Math.atan2(-nx, -nz) });
  }
  return out;
}

// ---------------------------------------------------------------- ヘリポート

/** 小屋の長い向きのうち、南（z が増える側）を向く単位ベクトル */
export function southAxis(hb: { rot: number }): [number, number] {
  const ax = Math.sin(hb.rot), az = Math.cos(hb.rot);
  return az >= 0 ? [ax, az] : [-ax, -az];
}

function findHelipads(t: Terrain): Helipad[] {
  const out: Helipad[] = [];
  for (const name of HELI_HUTS) {
    const hp = placeByName(t, name);
    if (!hp) continue;
    const box = t.huts.find((h) => h.placeId === hp.id && !h.annex);
    const fixed = HELI_FIXED[name];
    if (fixed && box) {
      const [dx, dz] = southAxis(box);
      const x = box.x + dx * fixed.along, z = box.z + dz * fixed.along;
      let lo = Infinity, hi = -Infinity;
      for (const [ox, oz] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]]) {
        const y = groundAtTrail(t, x + ox, z + oz);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      out.push({ hut: name, x, z, y: (lo + hi) / 2, deck: hi - lo > 3.2 || undefined, src: 'table', sure: fixed.sure });
      continue;
    }
    // 小屋から 25〜110 m の、平らで道から少し離れた所（斜面だと石積みの土台が高い壁になるので、できるだけ平らな所）
    let best: { x: number; z: number; y: number; c: number } | null = null;
    for (let r = 25; r <= 110; r += 7) {
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        const x = hp.x + Math.sin(ang) * r, z = hp.z + Math.cos(ang) * r;
        if (x < 30 || z < 30 || x > t.width - 30 || z > t.depth - 30) continue;
        let lo = Infinity, hi = -Infinity;
        for (const [ox, oz] of [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, -5], [5, -5], [-5, 5]]) {
          const y = groundAtTrail(t, x + ox, z + oz);
          lo = Math.min(lo, y); hi = Math.max(hi, y);
        }
        const td = t.trailDist[cellIndex(t, x, z)];
        if (td < 9) continue;
        if (waterNear(t, x, z)) continue;
        if (box && Math.hypot(box.x - x, box.z - z) < Math.max(box.hd, box.hw) * 1.4 + 10) continue;
        const c = hi - lo + r * 0.012;
        if (!best || c < best.c) best = { x, z, y: (lo + hi) / 2, c };
      }
    }
    if (best && best.c < 3.2) out.push({ hut: name, x: best.x, z: best.z, y: best.y, src: 'auto' });
    else if (best && best.c < 12) out.push({ hut: name, x: best.x, z: best.z, y: best.y, deck: true, src: 'auto' });
  }
  return out;
}
