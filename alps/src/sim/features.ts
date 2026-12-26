// 登山道の難所と設備：実際の登山道にあるハシゴ・クサリ・木の階段・木道・ロープの柵・ベンチ・橋と飛び石・ヘリポート。
// 地図のデータには載っていないので、山・小屋・コルからの距離と標高の範囲で「このあたりにある」と決め、
// その中で勾配が条件に合う所に置く（ハシゴはいちばん急な所、木道は平らな所）。
import { clamp } from './noise.ts';
import { HELIPADS, type PadSite } from './hutsites.ts';
import { polyDist, type YardPlan } from './hutplace.ts';
import { ALPS_RUNS, ALPS_SEGS } from './alpsgear.ts';
import { applyRidgeGear } from './ridgegear.ts';
import { practiceOf } from './practice.ts';
import { kappaBridge } from './kappabashi.ts';
import { myoBridge } from './myojin.ts';
import { yokBridge } from './yokoo.ts';
import { shiBridge } from './shinmura.ts';
import { placeWays } from './ways.ts';
import { spanBridges, type SpanStyle } from './spans.ts';
import { ICHI_BENCHES, ICHI_SPOTS } from './ichi.ts';
import { pierDist, pierSpans } from './taisho.ts';
import { TAS, tasBridges } from './tashiro.ts';
import { F, heightBase, nearestTrail, placeByName, waterNear, type Terrain, type TrailPt } from './terrain.ts';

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
  /** この折れ線（緯度・経度）から 60 m までの道は除く */
  off?: [number, number][];
}

/** どこに何があるか（実際の登山道の様子から） */
export const SPOTS: Spot[] = [
  // ---- クサリとハシゴ
  // 槍ヶ岳の穂先は yari.ts（調べた位置にハシゴ・鎖・足場を置く）
  // 穂高・大キレットの岩稜は ridgegear.ts（区間の表）
  // 東鎌尾根・ザイテングラートも ridgegear.ts
  // ---- 木の階段
  // 合戦尾根と燕岳の山頂の下は、調べた区間（ways.ts）
  // 西穂高口駅から西穂山荘への樹林
  { at: '西穂高口駅（新穂高ロープウェイ）', r: 900, y: [2150, 2330], kind: 'stairs', g: 0.35 },
  // ---- 木道（上高地・小池新道・双六池の北などと、三股・燕山荘・燕岳の階段は、調べた位置：alpsgear.ts）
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

/**
 * 合戦尾根のベンチ（中房温泉〜合戦小屋）と、合戦沢ノ頭の長いす：丸太の脚に厚い板を渡した低い長いす。
 * 標高は標識と記録から確か（第1 1670 m、第2 1820 m、第3 1990〜2000 m、富士見 2200 m）、道の上の位置は ±20 m。side は登りで右（1）か左（-1）、on は道の先へ（m）
 */
const BENCHES: { name: string; at: [number, number]; seats: [side: 1 | -1, on: number, len: number][] }[] = [
  { name: '第1ベンチ', at: [36.391240, 137.742644], seats: [[1, 0, 2.2], [1, 2.6, 2.2], [-1, 1.2, 2]] },
  { name: '第2ベンチ', at: [36.389757, 137.740561], seats: [[1, 0, 2.4], [-1, 0.4, 2.4], [1, 2.9, 2.2]] },
  { name: '第3ベンチ', at: [36.389446, 137.733290], seats: [[1, 0, 2.2], [-1, 1, 2.2]] },
  { name: '富士見ベンチ', at: [36.390141, 137.729518], seats: [[1, 0, 3.2]] },
  { name: '合戦沢ノ頭', at: [36.395371, 137.725270], seats: [[-1, 0.4, 4], [-1, 4.8, 3], [1, 5.4, 2.4]] },
];

/** 名前のある橋（近くで川を渡るなら、この橋にする） */
const NAMED_BRIDGES: { name: string; at: string; r: number; kind: BridgeKind; len: number }[] = [
  { name: '河童橋', at: '河童橋', r: 160, kind: 'suspension', len: 37 },
  { name: '明神橋', at: '明神橋', r: 160, kind: 'suspension', len: 52 },
  { name: '新村橋', at: '新村橋', r: 200, kind: 'suspension', len: 80 },
  { name: '横尾大橋', at: '横尾山荘', r: 320, kind: 'suspension', len: 72 },
];

export type BridgeKind = 'suspension' | 'log' | 'stones' | 'road' | 'board';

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
  /** 真ん中の反り（m）。河童橋・明神橋・横尾大橋・新村橋だけ：床の高さは地面からでなく y0・y1 と反りで決める（kappabashi.ts・myojin.ts・yokoo.ts・shinmura.ts） */
  camber?: number;
  /** 形を調べた短い橋（spans.ts）の作り。render/spans.ts で描く */
  span?: SpanStyle;
}

export interface Bench {
  name: string;
  x: number;
  z: number;
  y: number;
  /** 座面の向き（道のほうを向く） */
  yaw: number;
  /** 丸太の脚に厚い板を渡した低い長いす（長さ、m）。なければ板 2 枚の普通のベンチ */
  low?: number;
}

export interface Helipad {
  /** そばの小屋 */
  hut: string;
  x: number;
  z: number;
  y: number;
  /** 印と面の作り・半径・根拠の確かさ（hutsites.ts の HELIPADS） */
  style: PadSite['style'];
  r: number;
  sure: PadSite['sure'];
  /** テントを張らない半径（m） */
  clear: number;
}

const near = (p: TrailPt, x: number, z: number, r: number) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r;

/** 設備を道に付け、橋・ベンチ・ヘリポートの場所を決める（地形を作るときに 1 回） */
export function applyFeatures(t: Terrain) {
  const paths = t.trails.filter((tr) => tr.kind === 'path');
  // 目印の地点を引いておく
  // 練習の山は practice.ts の表。北アルプスの表は名前で働くので、同じ地名があっても使わない
  const alps = t.region.id === 'alps';
  const spots = (alps ? SPOTS : practiceOf(t.region.id)?.spots ?? []).map((s) => ({ s, p: placeByName(t, s.at), not: (s.not ?? []).map(([n, r]) => ({ p: placeByName(t, n), r })).filter((q) => !!q.p), off: (s.off ?? []).map(([lat, lon]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat })) }))
    .filter((q) => !!q.p);
  // 練習の山：始点と終点（緯度・経度）と長さで決めた区間。道の上の点のうち、両端からの距離の和が長さと同じくらいのもの
  const ll = ([lat, lon]: [number, number]) => ({ x: (lon - t.meta.lonW) * t.meta.mLon, z: (t.meta.latN - lat) * t.meta.mLat });
  const segs = (alps ? ALPS_SEGS : practiceOf(t.region.id)?.segs ?? []).map((s) => ({ s, a: ll(s.a), b: ll(s.b) }));
  const sand = (practiceOf(t.region.id)?.sand ?? []).map((L) => L.map(ll));
  if (alps || t.region.id === 'kisokoma' || t.region.id === 'akadake') applyRidgeGear(t, paths);
  // 写真の座標で分かった区間：両端が同じ道に乗るとき、その間の急な所（階段）・ゆるい所（木道）に付ける
  if (alps) for (const r of ALPS_RUNS) {
    const a = ll(r.a), b = ll(r.b), ha = nearestTrail(t, a.x, a.z), hb = nearestTrail(t, b.x, b.z);
    if (ha.trail !== hb.trail || ha.dist > 25 || hb.dist > 25) continue;
    for (let i = Math.min(ha.index, hb.index); i <= Math.max(ha.index, hb.index); i++) {
      const p = ha.trail.pts[i], g = Math.abs(p.grade);
      if ((r.kind === 'stairs' ? g > r.g : g < r.g) && !p.feat) p.feat = r.kind;
    }
  }
  // 梓川の右岸の道は地形図では幅のある道（track）。木道の区間だけ、そこにも付ける
  for (const tr of alps ? t.trails.filter((q) => q.kind !== 'road') : paths) {
    if (tr.oneway) continue;
    const wide = tr.kind !== 'path';
    for (const { s, a, b } of segs) for (const p of tr.pts) {
      if (wide && s.kind !== 'board') continue;
      if (Math.hypot(p.x - a.x, p.z - a.z) + Math.hypot(p.x - b.x, p.z - b.z) > s.len + ((s as { tol?: number }).tol ?? 10)) continue;
      // 推定の長い区間は、階段は急な所・木道はゆるい所だけ
      if (s.sure === 'estimated' && (s.kind === 'stairs' ? Math.abs(p.grade) < 0.16 : s.kind === 'board' && Math.abs(p.grade) > 0.16)) continue;
      if (s.kind === 'chain') p.chain = true;
      else p.feat = s.kind;
    }
    if (wide) { tidyRuns(tr.pts); continue; }
    for (const L of sand) for (const p of tr.pts) if (nearLine(L, p.x, p.z, 14)) p.sand = true;
    for (const p of tr.pts) {
      const g = Math.abs(p.grade);
      for (const { s, p: at, not, off } of spots) {
        if (p.y < s.y[0] || p.y > s.y[1] || !near(p, at!.x, at!.z, s.r)) continue;
        if (not.some((q) => near(p, q.p!.x, q.p!.z, q.r))) continue;
        if (off.length && nearLine(off, p.x, p.z, 60)) continue;
        if (s.g !== undefined && g < s.g) continue;
        if (s.gMax !== undefined && g > s.gMax) continue;
        if (s.kind === 'chain') p.chain = true;
        else if (s.kind === 'ladder') { p.feat = 'ladder'; p.chain = true; }
        else if (!p.feat && !p.chain) p.feat = s.kind;
      }
    }
    tidyRuns(tr.pts);
    // 小屋の庭の平らな所には、階段もロープもない（石段の上は除く）
    for (const y of t.sites?.yards ?? []) for (const p of tr.pts) if (p.feat && inYard(y, p.x, p.z)) p.feat = undefined;
  }
  t.ways = placeWays(t);
  t.bridges = findBridges(t);
  // 大正池の入り江を渡る木道（地図では徒歩道の橋）。川の線との交わりから作った橋は外す
  if (t.kappa) t.bridges = [...t.bridges.filter((b) => pierDist(b.x, b.z) > 20), ...pierSpans().map((q): Bridge => ({ name: '', kind: 'board', camber: 0, w: 1.8, y0: q.y, y1: q.y, ...q }))];
  // 穂高橋・田代橋：空中写真から読んだ位置。そばで川の線と交わってできた橋は外す
  if (t.kappa) t.bridges = [...t.bridges.filter((b) => Math.hypot(b.x - TAS.x, b.z - TAS.z) > 300), ...tasBridges()];
  if (t.kappa) { const kb = t.bridges.find((b) => b.name === '河童橋'); if (kb) kappaBridge(t.kappa, kb); }
  if (t.myojin) { const mb = t.bridges.find((b) => b.name === '明神橋'); if (mb) myoBridge(t.myojin, mb); }
  if (t.yokoo) { const yb = t.bridges.find((b) => b.name === '横尾大橋'); if (yb) yokBridge(yb); }
  if (t.shin) { const sb = t.bridges.find((b) => b.name === '新村橋'); if (sb) shiBridge(sb); }
  if (t.spans.length) t.bridges = spanBridges(t.spans, t.bridges);
  t.benches = alps ? findBenches(t) : [];
  // 一ノ沢：大滝と、胸突八丁の上のベンチ（道の右わき 1.8 m。どちら側かは推定）
  if (t.ichi) for (const q of [...ICHI_SPOTS.filter((c) => c.bench), ...ICHI_BENCHES]) {
    const c = ll(q.at), hit = nearestTrail(t, c.x, c.z), P = hit.trail.pts, a = P[Math.max(0, hit.index - 1)], b = P[Math.min(P.length - 1, hit.index + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    t.benches.push({ name: q.name, x: hit.pt.x + nx * 1.8, z: hit.pt.z + nz * 1.8, y: hit.pt.y, yaw: Math.atan2(-nx, -nz) });
  }
  t.helipads = alps || t.region.id === 'akadake' ? findHelipads(t) : [];
}

/** 折れ線から r m の内か */
function nearLine(L: { x: number; z: number }[], x: number, z: number, r: number) {
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], dx = L[i].x - a.x, dz = L[i].z - a.z, u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if (Math.hypot(a.x + dx * u - x, a.z + dz * u - z) < r) return true;
  }
  return false;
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
        for (let s = -30; s <= 30; s += 1.5) if (waterAt(t, x + ux * s, z + uz * s, t.creeks ?? t.flags)) wet += 1.5;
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
const waterAt = (t: Terrain, x: number, z: number, flags = t.flags) => (flags[cellIndex(t, x, z)] & F.WATER) !== 0;

/** 両岸の高さ：格子の高さを双一次で（細かな凹凸は入れない） */
function groundAtTrail(t: Terrain, x: number, z: number) {
  const fx = clamp(x / t.cell, 0, t.nx - 1.001), fz = clamp(z / t.cell, 0, t.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
  const h = t.h, nx = t.nx;
  return (h[iz * nx + ix] * (1 - u) + h[iz * nx + ix + 1] * u) * (1 - v) + (h[(iz + 1) * nx + ix] * (1 - u) + h[(iz + 1) * nx + ix + 1] * u) * v;
}

// ---------------------------------------------------------------- ベンチ

function findBenches(t: Terrain): Bench[] {
  const out: Bench[] = [];
  for (const b of BENCHES) {
    const x0 = (b.at[1] - t.meta.lonW) * t.meta.mLon, z0 = (t.meta.latN - b.at[0]) * t.meta.mLat, h = nearestTrail(t, x0, z0), P = h.trail.pts;
    if (h.dist > 15) continue;
    const up = P[P.length - 1].y > P[0].y ? 1 : -1;
    for (const [side, on, len] of b.seats) {
      // 道の上を on だけ進んだ所のわき 1.7 m に、道を向けて置く
      const s = h.pt.s + on * up, i = Math.max(1, P.findIndex((p) => p.s >= s)), p = P[i - 1], q = P[i], u = (s - p.s) / (q.s - p.s || 1);
      const dx = (q.x - p.x) * up, dz = (q.z - p.z) * up, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * side, nz = (dx / l) * side;
      const x = p.x + (q.x - p.x) * u + nx * 1.7, z = p.z + (q.z - p.z) * u + nz * 1.7;
      out.push({ name: b.name, x, z, y: heightBase(t, x, z), yaw: Math.atan2(-nx, -nz), low: len });
    }
  }
  return out;
}

// ---------------------------------------------------------------- ヘリポート

/** 庭の平らな面の上か（石段は含めない） */
const inYard = (y: YardPlan, x: number, z: number) => x > y.box[0] && z > y.box[1] && x < y.box[2] && z < y.box[3] && polyDist(y.poly, x, z) < -0.3;
/** 表（hutsites.ts の HELIPADS）にある小屋だけに置く。表にない小屋には描かない（平らな所を探して置くことはしない） */
function findHelipads(t: Terrain): Helipad[] {
  const out: Helipad[] = [];
  for (const [hut, h] of Object.entries(HELIPADS)) {
    if (!placeByName(t, hut)) continue;
    const x = (h.lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - h.lat) * t.meta.mLat;
    out.push({ hut, x, z, y: heightBase(t, x, z), style: h.style, r: h.r, sure: h.sure, clear: h.clear ?? 18 });
  }
  return out;
}
