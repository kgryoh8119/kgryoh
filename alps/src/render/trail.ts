// 足もとの登山道（近いところだけ細かく作る）
// - 坂は段にする：森では丸太の土留め、森林限界より上は石の段。急な岩場は大きな段差
// - 道の面は、平場（tread.ts が山側を削り谷側へ盛った、足もとのほぼ平らな所）に沿い、ふちはギザギザ。まん中は少しえぐれる
// - 小石・木の根・道ばたのササ・草・花（季節と標高で変える）
// 段の高さは、足を地面に合わせるとき（groundY）にも使う
import * as THREE from 'three';
import { bridgeWalkY } from '../sim/terrain.ts';
import { yokOpen } from '../sim/yokoo.ts';
import { spanNoPlant } from '../sim/spans.ts';
import { shiWalkY } from '../sim/shinmura.ts';
import { tasWalkY } from '../sim/tashiro.ts';
import { fallAt } from '../sim/season.ts';
import { clamp } from '../sim/noise.ts';
import { S, F, hutsNear, insideHut, groundAt, trailDistAt, type Terrain } from '../sim/terrain.ts';
import type { TrailFeat } from '../sim/features.ts';
import { onBare } from '../sim/landmarks.ts';
import { cutAtYard, yardY } from '../sim/yardfence.ts';
import { hash2 } from '../sim/trees.ts';
import { FLOWER_SHAPES, flowerAt } from '../sim/zukan.ts';
import { buildHosaki } from './hosaki.ts';
import { buildHelipad } from './helipad.ts';
import { siteDeckY } from '../sim/hutplace.ts';
import { GeoBuf, buildLadder, buildStairs, buildBoardwalk, BOARD_HALF, buildRopeFence, buildChain, makeDeck, deckAt, buildBridge, buildRivers, buildBench, type Deck, type RunArrays } from './structs.ts';

/** 細かく作る範囲（プレイヤーからの距離 m）。これより遠くは平らな帯 */
export const DETAIL_R = 200;
/** 道ばたの草などを置く範囲 */
const DECO_R = 170;
const DS = 0.2;
const LIFT = 0.03;

/** 道の飾りの置き方（10 個ずつ）：x, y, z, 向き, 大きさ x・y・z, 色 r・g・b */
export type DecoList = number[];

export interface TrailDetail {
  geo: THREE.BufferGeometry;
  /** 丸太（x 方向の長さ 1・半径 1 の円柱を伸ばす） */
  logs: DecoList;
  /** 丸太を止める杭 */
  stakes: DecoList;
  /** 段の石・道の小石・岩場の岩 */
  stones: DecoList;
  /** 木の根（丸太と同じ形を細く） */
  roots: DecoList;
  /** 道ばたのササ */
  sasa: DecoList;
  /** 道ばたの草 */
  grass: DecoList;
  /** 高山の花（形ごと。sim/zukan.ts の FLOWER_SHAPES の順） */
  flowers: DecoList[];
  /** ハシゴ・鎖・階段・木道・柵・橋・ベンチ・ヘリポート */
  structGeo: THREE.BufferGeometry;
  /** 川の水面 */
  waterGeo: THREE.BufferGeometry;
  /** 道の上なら面の高さ（段・ハシゴ・階段・木道・橋を含む）。外なら null */
  groundY(x: number, z: number): number | null;
  /** (x, z) の道の設備（ハシゴ・橋・鎖場など）。なければ null */
  featAt(x: number, z: number): TrailFeat | 'bridge' | 'chain' | 'ledge' | 'rock' | null;
}

const Z = { FOREST: 0, MEADOW: 1, HAIMATSU: 2, ROCK: 3, GRAVEL: 4, SNOW: 5 } as const;
type Zone = (typeof Z)[keyof typeof Z];

/** なめらかな 1 次元のゆらぎ（0〜1） */
function n1(s: number, k: number) {
  const i = Math.floor(s), f = s - i;
  const a = hash2(i, k, 77), b = hash2(i + 1, k, 77);
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const SOIL = [C(98, 78, 56), C(112, 94, 68), C(132, 124, 110), C(138, 130, 120), C(200, 194, 180), C(228, 230, 236)];
/** 富士山の溶岩と砂れきの道 */
const SOIL_LAVA = [SOIL[0], C(112, 94, 82), C(108, 90, 82), C(106, 88, 80), C(110, 92, 84), SOIL[5]];
const EDGE = [C(70, 86, 48), C(104, 116, 66), C(84, 100, 62), C(128, 122, 112), C(184, 178, 164), C(224, 226, 232)];

export function buildTrailDetail(
  t: Terrain, px: number, pz: number, density: number,
  inNear: (x: number, z: number, m?: number) => boolean,
  surf: (x: number, z: number) => number,
): TrailDetail {
  const pos: number[] = [], cols: number[] = [], idx: number[] = [];
  const logs: DecoList = [], stakes: DecoList = [], stones: DecoList = [], roots: DecoList = [];
  const sasa: DecoList = [], grass: DecoList = [], flowers: DecoList[] = FLOWER_SHAPES.map(() => []);
  const huts = hutsNear(t, px, pz, DETAIL_R + 60);
  const season = t.season.id;
  const lava = t.region.above === 'lava', SOILS = lava ? SOIL_LAVA : SOIL;
  const EDGES = lava ? [EDGE[0], C(96, 90, 66), C(92, 82, 72), C(88, 76, 70), C(92, 80, 74), EDGE[5]] : EDGE;
  /** 石の色：富士山は黒っぽい溶岩 */
  const stoneC = (r: number, g: number, b: number) => (lava ? C(r * 0.62, g * 0.56, b * 0.57) : C(r, g, b));
  // 足の高さを引くための区切り（4 m 四方）
  const CELL = 4;
  const segs: number[] = []; // ax, az, ay, ah, bx, bz, by, bh, halfW, 設備（0 なし、1 ハシゴ、2 階段、3 木道、4 橋）, 横の傾き
  const SEG = 11;
  const FEAT_ID: Record<string, number> = { ladder: 1, stairs: 2, board: 3, bridge: 4 };
  const FEAT_NAME = [null, 'ladder', 'stairs', 'board', 'bridge', null, 'chain'] as const;
  const sb = new GeoBuf();
  // 近くの橋（床の高さは近景の地面から決める）
  const decks: Deck[] = t.bridges.filter((b) => Math.hypot(b.x - px, b.z - pz) < DETAIL_R + 60 && inNear(b.x, b.z, b.len / 2 + 3)).map((b) => makeDeck(b, surf));
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => (j + 4096) * 8192 + (i + 4096);
  const col = new THREE.Color();
  const deco = (L: DecoList, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, c: THREE.Color) => {
    if (!onBare(t, x, z) && !spanNoPlant(t.spans, x, z)) L.push(x, y, z, yaw, sx, sy, sz, c.r, c.g, c.b);
  };

  const zoneAt = (x: number, z: number): { zone: Zone; snow: number; i: number } => {
    const i = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
    const sn = t.snow[i];
    if (sn > 0.25) return { zone: Z.SNOW, snow: sn, i };
    const g = t.ground[i];
    if (t.flags[i] & F.GRAVEL) return { zone: Z.GRAVEL, snow: sn, i };
    if (g === S.FOREST) return { zone: Z.FOREST, snow: sn, i };
    if (g === S.HAIMATSU) return { zone: Z.HAIMATSU, snow: sn, i };
    if (g === S.ROCK || g === S.SCREE) return { zone: Z.ROCK, snow: sn, i };
    return { zone: Z.MEADOW, snow: sn, i };
  };

  for (const tr of t.trails) {
    // 槍の穂先の登り・下り専用の道は hosaki.ts で作る
    // 幅のある道（track）は roadribbon.ts。木道の区間だけここで作る
    const wide = tr.kind !== 'path';
    if (tr.oneway || (wide && !tr.pts.some((p) => p.feat === 'board'))) continue;
    const P = cutAtYard(t, tr.pts);
    // 範囲の中の区間ごとにつなぐ
    let run: RunPt[] = [];
    const flush = () => { if (run.length >= 2) buildRun(run, tr.id); run = []; };
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1];
      const near = Math.min(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz)) < DETAIL_R && inNear(a.x, a.z, 3) && inNear(b.x, b.z, 3);
      if (!near || (wide && !(a.feat === 'board' && b.feat === 'board')) || (!a.feat && !b.feat && ((onBare(t, a.x, a.z) && onBare(t, b.x, b.z)) || (yardY(t, a.x, a.z) !== null && yardY(t, b.x, b.z) !== null)))) { flush(); continue; }
      if (!run.length) run.push({ x: a.x, z: a.z, chain: !!a.chain, feat: undefined });
      // 区間の設備：両端が同じ設備のときだけ
      run.push({ x: b.x, z: b.z, chain: !!(a.chain && b.chain), feat: a.feat && a.feat === b.feat ? a.feat : undefined });
    }
    flush();
  }

  type RunPt = { x: number; z: number; chain: boolean; feat: TrailFeat | undefined };
  function buildRun(pts: RunPt[], tid: string) {
    // 0.2 m ごとに点を打つ
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = cum[cum.length - 1];
    const n = Math.max(2, Math.ceil(total / DS) + 1);
    const X = new Float64Array(n), Zs = new Float64Array(n), H = new Float64Array(n), SS = new Float64Array(n);
    const chain = new Uint8Array(n);
    // 0 なし、1 ハシゴ、2 階段、3 木道、4 橋、5 ロープ
    const ft = new Uint8Array(n);
    const deckOf: (Deck | null)[] = new Array(n).fill(null);
    let seg = 0;
    for (let k = 0; k < n; k++) {
      const s = Math.min(total, k * DS);
      while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
      const l = cum[seg + 1] - cum[seg] || 1;
      const u = clamp((s - cum[seg]) / l, 0, 1);
      X[k] = pts[seg].x + (pts[seg + 1].x - pts[seg].x) * u;
      Zs[k] = pts[seg].z + (pts[seg + 1].z - pts[seg].z) * u;
      chain[k] = pts[seg + 1].chain ? 1 : 0;
      const f = pts[seg + 1].feat;
      ft[k] = f === 'rope' ? 5 : f ? FEAT_ID[f] : 0;
      SS[k] = s;
      H[k] = surf(X[k], Zs[k]);
    }
    // 橋の上の点
    if (decks.length) for (let k = 0; k < n; k++) {
      for (const d of decks) {
        if (deckAt([d], X[k], Zs[k], 0.6) !== null) { deckOf[k] = d; ft[k] = 4; break; }
      }
    }
    // 横尾の広場と石段・対岸の坂：砂利と石の面のままにする（土の道・丸太の段・ササを描かない）
    if (t.yokoo) for (let k = 0; k < n; k++) if (yokOpen(X[k], Zs[k]) || (shiWalkY(X[k], Zs[k]) ?? tasWalkY(X[k], Zs[k])) !== null) ft[k] = 4;
    // 階段・木道・橋の下の地面は段にしない
    const flatUnder = (k: number) => ft[k] === 2 || ft[k] === 3 || ft[k] === 4;
    // 道の場所を通しで決める（同じ所はいつも同じ形）
    const seed = Math.round(X[0] * 7 + Zs[0] * 13) ^ tid.length;
    const sAbs = (k: number) => Math.round(X[k] * 3) * 31 + Math.round(Zs[k] * 3);
    // 向き（前後 0.6 m で平らにならす）
    const DX = new Float64Array(n), DZ = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 3), b = Math.min(n - 1, k + 3);
      let dx = X[b] - X[a], dz = Zs[b] - Zs[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      DX[k] = dx; DZ[k] = dz;
    }
    const zones = Array.from({ length: n }, (_, k) => zoneAt(X[k], Zs[k]));
    // 横の傾き：足もと（左右 0.3 m）で測る。平場では 0 に近く、平場のない所（鎖場・雪の上）では斜面のまま
    const TILT = Float64Array.from(X, (x, k) => (surf(x - DZ[k] * 0.3, Zs[k] + DX[k] * 0.3) - surf(x + DZ[k] * 0.3, Zs[k] - DX[k] * 0.3)) / 0.6);
    /** 道の中心から横へ o（m）の所の、中心との高さの差。山側の削った面や谷側の盛り土の下がりは、道の面には入れない */
    const side = (k: number, o: number, g: number) => TILT[k] * o + clamp(g - H[k] - TILT[k] * o, -0.05, 0.05);
    // ---- 段の高さを決める
    const lvl = new Float64Array(n);
    const riser = new Uint8Array(n); // k の手前に段差がある
    lvl[0] = H[0] + LIFT;
    let k = 0;
    while (k < n - 1) {
      const a = Math.max(0, k - 5), b = Math.min(n - 1, k + 5);
      const G = Math.abs(H[b] - H[a]) / Math.max(DS, SS[b] - SS[a]);
      const zn = zones[k].zone;
      const rocky = chain[k] || zn === Z.ROCK;
      if (flatUnder(k)) {
        lvl[k + 1] = H[k + 1] + LIFT;
        k++;
        continue;
      }
      // 砂走りは段がなく、斜面のまま
      if (G < 0.1 || zn === Z.SNOW || (lava && groundAt(t, X[k], Zs[k]).sand)) {
        // ゆるい所：地面に沿う（少しでこぼこ）
        const e = Math.min(n - 1, k + 5);
        for (let j = k + 1; j <= e; j++) lvl[j] = H[j] + LIFT + (zn === Z.SNOW ? 0 : (n1(SS[j] * 1.3, seed + 5) - 0.5) * 0.08 + (hash2(sAbs(j), seed, 3) - 0.5) * 0.03);
        k = e;
        continue;
      }
      const rH = clamp(0.1 + 0.2 * G, 0.14, rocky ? 0.42 : 0.3) * (0.8 + 0.4 * hash2(sAbs(k), seed, 1));
      const maxTread = rocky ? 1.4 : 2.4;
      let j = k + 1;
      while (j < n - 1 && Math.abs(H[j] - H[k]) < rH && (j - k) * DS < maxTread) j++;
      let L = -Infinity;
      for (let q = k + 1; q <= j; q++) L = Math.max(L, H[q]);
      L += LIFT + (rocky ? (hash2(sAbs(j), seed, 4) - 0.5) * 0.06 : 0);
      for (let q = k + 1; q <= j; q++) lvl[q] = L + (hash2(sAbs(q), seed, 5) - 0.5) * 0.02;
      if (Math.abs(L - lvl[k]) > 0.06) riser[k + 1] = 1;
      k = j;
    }

    // ---- 歩く面の高さ（設備の上はその高さ）
    const walk = Float64Array.from(lvl);
    const ranges: [number, number, number][] = []; // 設備, 始め, 終わり
    for (let a = 0; a < n;) {
      const f = ft[a];
      let b = a;
      while (b + 1 < n && ft[b + 1] === f) b++;
      if (f) ranges.push([f, a, b]);
      a = b + 1;
    }
    for (const [f, a, b] of ranges) {
      if (b - a < 2) continue;
      const span = SS[b] - SS[a] || 1;
      if (f === 1) {
        // ハシゴ：まっすぐな棒。途中で岩に埋まらないように持ち上げる（60 cm まで）
        let lift = 0;
        for (let q = a; q <= b; q++) lift = Math.max(lift, H[q] + 0.08 - (H[a] + (H[b] - H[a]) * (SS[q] - SS[a]) / span));
        lift = Math.min(lift, 0.6);
        for (let q = a; q <= b; q++) walk[q] = H[a] + (H[b] - H[a]) * (SS[q] - SS[a]) / span + lift + LIFT;
      } else if (f === 2) {
        // 木の階段：地面に沿って段を刻む（段の高さ 17 cm 前後、踏み面は 30 cm〜1.2 m）。
        // 始めと終わりを直線で結ぶと、へこんだ斜面の上で階段が何 m も宙に浮くので、
        // 段ごとにその踏み面の下でいちばん高い地面に載せる（埋まらず、浮いても段の高さほど）
        const RISE = 0.17, MIN_T = Math.round(0.3 / DS), MAX_T = Math.round(1.2 / DS);
        walk[a] = lvl[a];
        let k = a;
        while (k < b) {
          let j = k + 1;
          while (j < b && (j - k < MIN_T || (Math.abs(H[j + 1] - H[k]) < RISE && j - k < MAX_T))) j++;
          let L = -Infinity;
          for (let q = k + 1; q <= j; q++) L = Math.max(L, H[q]);
          L += LIFT;
          for (let q = k + 1; q <= j; q++) walk[q] = L;
          k = j;
        }
      } else if (f === 3) {
        // 木道：地面より 20 cm ほど上を、ならして
        for (let q = a; q <= b; q++) {
          let sum = 0, c = 0;
          for (let r = Math.max(a, q - 6); r <= Math.min(b, q + 6); r++) { sum += H[r]; c++; }
          walk[q] = Math.max(sum / c, H[q]) + 0.2;
        }
      } else if (f === 4) {
        for (let q = a; q <= b; q++) {
          const d = deckOf[q];
          const y = d ? deckAt([d], X[q], Zs[q], 0.6) : null;
          if (y !== null) walk[q] = y;
        }
      }
    }

    // ---- 横の幅（ギザギザ）と頂点
    const W = 0.5;
    const hw = new Float64Array(n);
    type PV = { k: number; y: number; c: THREE.Color; riser: boolean };
    const prof: PV[] = [];
    for (let q = 0; q < n; q++) {
      const zn = zones[q].zone;
      const base = SOILS[chain[q] ? Z.ROCK : zn];
      const c = base.clone().multiplyScalar(0.88 + 0.24 * n1(SS[q] * 0.8, seed + 9));
      if (riser[q] && q > 0) {
        const dark = c.clone().multiplyScalar(0.62);
        prof.push({ k: q, y: lvl[q - 1], c, riser: false }, { k: q, y: lvl[q - 1], c: dark, riser: true }, { k: q, y: lvl[q], c: dark, riser: true });
      }
      prof.push({ k: q, y: lvl[q], c, riser: false });
    }
    const nv = 6;
    const v0 = pos.length / 3;
    for (let pi = 0; pi < prof.length; pi++) {
      const pv = prof[pi], q = pv.k;
      const x = X[q], z = Zs[q];
      const nx = -DZ[q], nz = DX[q]; // 右手（横）向き
      const rocky = chain[q] || zones[q].zone === Z.ROCK;
      const wl = W * (rocky ? 0.8 + 0.6 * n1(SS[q] * 1.6, seed + 1) : 0.72 + 0.5 * n1(SS[q] * 0.9, seed + 1));
      const wr = W * (rocky ? 0.8 + 0.6 * n1(SS[q] * 1.6, seed + 2) : 0.72 + 0.5 * n1(SS[q] * 0.9, seed + 2));
      hw[q] = Math.max(wl, wr) + 0.05;
      const zn = zones[q].zone;
      const edgeC = EDGES[chain[q] ? Z.ROCK : zn];
      const gully = zn === Z.SNOW ? 0 : 0.035;
      const offs = [-wl * 1.45, -wl, -wl * 0.38, wr * 0.38, wr, wr * 1.45];
      for (let s = 0; s < nv; s++) {
        const o = offs[s];
        const xx = x + nx * o, zz = z + nz * o;
        const g = surf(xx, zz);
        let y: number;
        // 縦の面（段差）では揺らさない。踏み面は頂点ごとに少しでこぼこ
        const jit = pv.riser || zn === Z.SNOW ? 0 : (hash2(sAbs(q) + s * 17, seed, 6) - 0.5) * (s === 1 || s === 4 ? 0.07 : 0.045);
        if (s === 0 || s === 5) y = Math.min(g, pv.y + side(q, o, g)) - 0.12;
        else y = pv.y + side(q, o, g) - (s === 2 || s === 3 ? gully : 0) + jit;
        pos.push(xx, y, zz);
        if (s === 0 || s === 5) col.copy(pv.c).lerp(edgeC, 0.7).multiplyScalar(0.8);
        else if (s === 1 || s === 4) col.copy(pv.c).lerp(edgeC, pv.riser ? 0.15 : 0.45);
        else col.copy(pv.c);
        cols.push(col.r, col.g, col.b);
      }
      // 橋の上は道の面を張らない（川底へ下りる面ができないように）
      if (pi > 0 && !(ft[q] === 4 && ft[prof[pi - 1].k] === 4)) {
        const b0 = v0 + (pi - 1) * nv, b1 = v0 + pi * nv;
        for (let s = 0; s < nv - 1; s++) idx.push(b0 + s, b0 + s + 1, b1 + s, b0 + s + 1, b1 + s + 1, b1 + s);
      }
    }
    // 足の高さを引く区切り。段差は手前の点の高さで区切りを終え、次の区切りが上の高さから始める
    for (let q = 1; q < n; q++) {
      const fa = ft[q - 1], fb = ft[q];
      // 設備（ハシゴ・階段・木道・橋）、なければ鎖場は 6
      const fid = fb && fb !== 5 ? fb : fa && fa !== 5 ? fa : chain[q] && chain[q - 1] ? 6 : 0;
      const flat = fid >= 1 && fid <= 4;
      const ya = walk[q - 1], yb = riser[q] && !flat ? walk[q - 1] : walk[q];
      const si = segs.length / SEG;
      segs.push(X[q - 1], Zs[q - 1], ya, H[q - 1], X[q], Zs[q], yb, H[q], Math.max(hw[q], fid === 4 ? (deckOf[q]?.br.w ?? 0) / 2 + 0.1 : 0), fid, (TILT[q - 1] + TILT[q]) / 2);
      const x0 = Math.floor((Math.min(X[q - 1], X[q]) - 1.2) / CELL), x1 = Math.floor((Math.max(X[q - 1], X[q]) + 1.2) / CELL);
      const z0 = Math.floor((Math.min(Zs[q - 1], Zs[q]) - 1.2) / CELL), z1 = Math.floor((Math.max(Zs[q - 1], Zs[q]) + 1.2) / CELL);
      for (let gj = z0; gj <= z1; gj++) for (let gi = x0; gi <= x1; gi++) {
        const kk = key(gi, gj);
        let l = grid.get(kk);
        if (!l) grid.set(kk, (l = []));
        l.push(si);
      }
    }
    // ---- 設備の形
    const RA: RunArrays = { X, Z: Zs, H, walk, DX, DZ, S: SS };
    for (const [f, a, b] of ranges) {
      if (b - a < 2) continue;
      if (f === 1) {
        // 尖った頂（槍の穂先）から 60 m 以内のハシゴは 2 本並べる（穂先の専用の道のハシゴは hosaki.ts）
        const sp = t.spires.find((q) => Math.hypot(q.x - X[a], q.z - Zs[a]) < 60);
        buildLadder(sb, RA, a, b, surf, sp ? 1 : 0);
      }
      else if (f === 2) buildStairs(sb, RA, a, b, surf);
      else if (f === 3) buildBoardwalk(sb, RA, a, b, surf);
      else if (f === 5) buildRopeFence(sb, RA, a, b, surf);
    }
    // 鎖（ハシゴの所は除く）
    for (let a = 0; a < n;) {
      if (!chain[a] || ft[a] === 1) { a++; continue; }
      let b = a;
      while (b + 1 < n && chain[b + 1] && ft[b + 1] !== 1) b++;
      if (b - a >= 8) buildChain(sb, RA, a, b, surf, px, pz);
      a = b + 1;
    }

    // ---- 飾り
    const dens = 0.45 + 0.55 * density;
    for (let q = 1; q < n; q++) {
      if (ft[q] === 4) continue;
      const x = X[q], z = Zs[q];
      const dp = Math.hypot(x - px, z - pz);
      if (dp > DECO_R * (0.6 + 0.4 * density)) continue;
      const zn = zones[q].zone;
      const nx = -DZ[q], nz = DX[q];
      const yawAcross = Math.atan2(-nz, nx); // 横向き（丸太の向き）
      const hA = (o: number) => side(q, o, surf(x + nx * o, z + nz * o));
      const rocky = chain[q] || zn === Z.ROCK;
      const r = (kk: number) => hash2(sAbs(q), seed, kk);
      // 階段・木道・橋の上には石や根を置かない
      if (flatUnder(q) && !(q % 2 === 0)) continue;
      const onStruct = flatUnder(q);
      // 段差の飾り
      if (riser[q]) {
        const up = lvl[q] > lvl[q - 1];
        const lo = Math.min(lvl[q], lvl[q - 1]), hi = Math.max(lvl[q], lvl[q - 1]);
        const rh = hi - lo;
        const f = up ? -1 : 1; // 低い側の向き（進む向き基準）
        if (zn === Z.FOREST && !rocky && rh < 0.34 && r(11) < 0.82) {
          // 丸太の土留め
          const rad = clamp(rh * 0.55, 0.06, 0.13);
          const cx = x + DX[q] * f * rad * 0.7, cz = z + DZ[q] * f * rad * 0.7;
          const len = W * 2.3 + 0.2 * r(12);
          col.copy(C(118, 92, 66)).multiplyScalar(0.75 + 0.4 * r(13));
          if (r(14) < 0.35) col.lerp(C(84, 104, 58), 0.35); // 苔
          deco(logs, cx, lo + rad * 0.85, cz, yawAcross, len, rad, rad, col);
          for (const s of [-1, 1]) {
            const ox = cx + nx * s * len * 0.42 + DX[q] * f * rad * 1.1, oz = cz + nz * s * len * 0.42 + DZ[q] * f * rad * 1.1;
            deco(stakes, ox, lo - 0.05, oz, r(15) * 3, 0.035, rh + 0.12, 0.035, col);
          }
        } else if (zn !== Z.SNOW) {
          // 石の段（2〜3 個を並べる）
          const m = rocky ? 2 : 3;
          for (let s = 0; s < m; s++) {
            const o = (-0.5 + (s + 0.5) / m) * W * 1.9 + (r(20 + s) - 0.5) * 0.12;
            const sz = clamp(rh * (1.4 + 0.6 * r(24 + s)), 0.18, rocky ? 0.7 : 0.45);
            const cx = x + nx * o + DX[q] * f * sz * 0.3, cz = z + nz * o + DZ[q] * f * sz * 0.3;
            col.copy(zn === Z.GRAVEL ? stoneC(200, 196, 186) : stoneC(132, 126, 118)).multiplyScalar(0.8 + 0.35 * r(28 + s));
            if (zn === Z.FOREST && r(31) < 0.5) col.lerp(C(80, 100, 56), 0.4);
            deco(stones, cx, lo + hA(o) + sz * 0.25, cz, r(32 + s) * 6, sz, sz * 0.9, sz * 0.8, col);
          }
        }
      }
      // 道の上の小石（岩場は大きめ）
      const pStone = (rocky ? 0.24 : zn === Z.FOREST ? 0.04 : zn === Z.SNOW ? 0 : 0.16) * dens;
      // 埋まった平たい岩（森林限界より上のゆるい道）
      if (!onStruct && !riser[q] && (zn === Z.MEADOW || zn === Z.HAIMATSU || zn === Z.GRAVEL) && r(45) < 0.03 * dens) {
        const o = (r(46) - 0.5) * W * 1.2;
        const sz = 0.3 + 0.35 * r(47);
        col.copy(zn === Z.GRAVEL ? stoneC(196, 190, 178) : stoneC(128, 122, 114)).multiplyScalar(0.85 + 0.3 * r(48));
        deco(stones, x + nx * o, lvl[q] + hA(o) - 0.02, z + nz * o, r(49) * 6, sz, 0.1, sz * (0.6 + 0.4 * r(56)), col);
      }
      if (!onStruct && r(40) < pStone) {
        const o = (r(41) - 0.5) * W * 1.6;
        const sz = rocky ? 0.12 + 0.3 * r(42) ** 2 : 0.05 + 0.12 * r(42) ** 2;
        col.copy(zn === Z.GRAVEL ? stoneC(206, 200, 190) : stoneC(140, 134, 126)).multiplyScalar(0.8 + 0.35 * r(43));
        deco(stones, x + nx * o, lvl[q] + hA(o) - sz * 0.25, z + nz * o, r(44) * 6, sz, sz * 0.7, sz * 0.9, col);
      }
      // 木の根（森）
      if (!onStruct && zn === Z.FOREST && !riser[q] && r(50) < 0.07 * dens) {
        const len = 0.5 + 0.8 * r(51);
        const rad = 0.022 + 0.025 * r(52);
        col.copy(C(92, 70, 50)).multiplyScalar(0.8 + 0.3 * r(53));
        const o = (r(54) - 0.5) * W;
        deco(roots, x + nx * o, lvl[q] + hA(o) + rad * 0.3, z + nz * o, yawAcross + (r(55) - 0.5) * 1.2, len, rad, rad, col);
      }
      // 道ばた（左右）
      if (q % 2 === 0) for (let row = 0; row < 2; row++) {
        for (const side of [-1, 1]) {
          const rr = (kk: number) => hash2(sAbs(q) + side * 7 + row * 131, seed, kk);
          if (row === 1 && (density < 0.5 || rr(59) < 0.4)) continue;
          const o = side * (W * 1.2 + 0.1 + (row ? 0.8 + 1.4 * rr(60) : 0.45 * rr(60)));
          const gx = x + nx * o, gz = z + nz * o;
          // 小屋の前の広場や建物のまわりには生やさない
          if (huts.some((hb) => insideHut(hb, gx, gz, hb.annex ? 0.8 : 11))) continue;
          const gy = surf(gx, gz);
          const alt = gy;
          if (zn === Z.SNOW || (season === 'winter' && alt > 1500)) continue;
          if ((zn === Z.FOREST || zn === Z.MEADOW) && alt < 2500 && t.veg[zones[q].i] !== 4) {
            // ササ（森と、森林限界の下の草地）。冬は雪の下
            if (rr(61) < (zn === Z.FOREST ? 0.75 : 0.5) * dens) {
              const h = (0.35 + 0.45 * rr(62) + row * 0.2) * (alt > 2200 ? 0.7 : 1);
              col.copy(C(70, 112, 48)).lerp(C(104, 118, 56), fallAt(t.season, alt).turn).multiplyScalar(0.8 + 0.35 * rr(63));
              deco(sasa, gx, gy - 0.05, gz, rr(64) * 6, h * (0.8 + 0.5 * rr(65)), h, h * (0.8 + 0.5 * rr(66)), col);
            }
          } else if (zn === Z.HAIMATSU || zn === Z.MEADOW || zn === Z.GRAVEL || zn === Z.ROCK) {
            if (rr(67) < (zn === Z.ROCK ? 0.25 : 0.8) * dens) {
              const h = (0.2 + 0.25 * rr(68)) * (zn === Z.MEADOW ? 1.3 : 1);
              col.copy(C(96, 124, 62)).lerp(C(150, 112, 60), fallAt(t.season, alt, -5).turn).multiplyScalar(0.8 + 0.35 * rr(69));
              deco(grass, gx, gy - 0.02, gz, rr(70) * 6, h, h, h, col);
              // 高山の花：種ごとに、形・色・草丈・咲く月・標高・場所（砂れき・草原・湿地・岩場）で出し分ける（sim/zukan.ts の SPECIES）。咲く月を外れた花は咲かせない
              if (rr(71) < 0.55) {
                const sp = flowerAt(t, gx, gz, alt, t.season.month, rr(72));
                const fl = sp?.flower;
                if (sp && fl && (fl.shape !== 'spike' || rr(83) < 0.4)) {
                  const si = FLOWER_SHAPES.indexOf(fl.shape);
                  const fc = C(fl.color[0], fl.color[1], fl.color[2]);
                  const n = fl.shape === 'spike' ? 1 : fl.shape === 'cluster' ? 2 : 3;
                  for (let f = 0; f < n; f++) {
                    const fx = gx + (rr(73 + f) - 0.5) * 0.35, fz = gz + (rr(76 + f) - 0.5) * 0.35;
                    const k = 0.8 + 0.4 * rr(79 + f);
                    if (fl.shape === 'spike') deco(flowers[si], fx, gy, fz, rr(82) * 6, fl.size * k, fl.height * k, fl.size * k, fc);
                    else if (fl.shape === 'bell') deco(flowers[si], fx, gy + fl.height * k * 0.9, fz, rr(82 + f) * 6, fl.size * k, fl.size * k, fl.size * k, fc);
                    else deco(flowers[si], fx, gy + fl.height * (0.7 + 0.3 * rr(79 + f)), fz, rr(82 + f) * 6, fl.size * k, fl.size * k, fl.size * k, fc);
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // 橋・ベンチ・ヘリポート
  for (const d of decks) if (d.br.camber === undefined || d.br.kind === 'board') buildBridge(sb, d, surf, stones); // 河童橋・明神橋・横尾大橋は kappabashi.ts・myojin.ts・yokoo.ts・新村橋は shinmura.ts
  for (const b of t.benches) {
    if (Math.hypot(b.x - px, b.z - pz) > DECO_R || !inNear(b.x, b.z, 2)) continue;
    buildBench(sb, b.x, surf(b.x, b.z), b.z, b.yaw);
  }
  const pads: { x: number; z: number; r: number; y: number }[] = [];
  for (const h of t.helipads) {
    if (Math.hypot(h.x - px, h.z - pz) > DETAIL_R + 100 || !inNear(h.x, h.z, 10)) continue;
    pads.push({ x: h.x, z: h.z, r: h.r, y: buildHelipad(sb, h, h.y) });
  }
  // 槍の穂先（細かい地面を描いているときだけ）
  const YP = t.patch;
  const hosaki = YP && t.yari && Math.hypot(t.yari.x - px, t.yari.z - pz) < DETAIL_R + 250 && inNear(YP.x0, YP.z0, 6) && inNear(YP.x1, YP.z1, 6) ? buildHosaki(sb, t, surf) : null;
  const structGeo = sb.geometry();
  t.chainPosts = sb.posts;
  const wetStone = new THREE.Color();
  const waterGeo = buildRivers(t, px, pz, 420, inNear, surf, (x, z, size, r) => {
    if (Math.hypot(x - px, z - pz) > DETAIL_R || trailDistAt(t, x, z) < 0.9) return;
    wetStone.copy(C(112, 112, 104)).multiplyScalar(0.72 + 0.45 * r);
    deco(stones, x, surf(x, z) + size * 0.15, z, r * 40, size, size * (0.55 + 0.3 * r), size * 0.8, wetStone);
  });

  function groundY(x: number, z: number): number | null {
    const hy = hosaki?.groundY(x, z);
    if (hy != null) return hy;
    const dy = deckAt(decks, x, z);
    if (dy !== null) return dy;
    const ky = bridgeWalkY(t, x, z);
    if (ky !== null) return ky;
    for (const p of pads) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) return p.y;
    const yy = yardY(t, x, z);
    if (yy !== null) return Math.max(yy, surf(x, z));
    const ty = siteDeckY(t.sites, x, z);
    if (ty !== null) return ty;
    const l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return null;
    let best = Infinity, by = 0;
    for (const si of l) {
      const o = si * SEG;
      const ax = segs[o], az = segs[o + 1], bx = segs[o + 4], bz = segs[o + 5];
      const dx = bx - ax, dz = bz - az;
      const L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      const u = ((x - ax) * dx + (z - az) * dz) / L2;
      if (u < -0.02 || u > 1.02) continue;
      const uc = clamp(u, 0, 1);
      const d = Math.hypot(x - (ax + dx * uc), z - (az + dz * uc));
      if (d > segs[o + 8] || d >= best) continue;
      best = d;
      const lv = segs[o + 2] + (segs[o + 6] - segs[o + 2]) * uc;
      const hc = segs[o + 3] + (segs[o + 7] - segs[o + 3]) * uc;
      // 木道の板の外は、下の地面（板の高さのままだと、横にはみ出した足が 20 cm 浮く）
      if (segs[o + 9] === 3 && d > BOARD_HALF + 0.03) { by = surf(x, z) + LIFT; continue; }
      // 設備の上は平ら（横の傾きを足さない）
      if (segs[o + 9] >= 1 && segs[o + 9] <= 4) { by = lv; continue; }
      // 道の面。平場のふちで削った面が道より高い所は、その地面の上
      const L = Math.sqrt(L2), off = ((z - az) * dx - (x - ax) * dz) / L, g = surf(x, z), tl = segs[o + 10] * off;
      by = Math.max(lv + tl + clamp(g - hc - tl, -0.05, 0.05), g);
    }
    return best < Infinity ? by : null;
  }

  function featAt(x: number, z: number): TrailFeat | 'bridge' | 'chain' | 'ledge' | 'rock' | null {
    const hf = hosaki?.featAt(x, z);
    if (hf) return hf;
    if (deckAt(decks, x, z, 0.5) !== null) return 'bridge';
    const l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return null;
    let best = Infinity, f = 0;
    for (const si of l) {
      const o = si * SEG;
      const ax = segs[o], az = segs[o + 1], bx = segs[o + 4], bz = segs[o + 5];
      const dx = bx - ax, dz = bz - az;
      const L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      const uc = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const d = Math.hypot(x - (ax + dx * uc), z - (az + dz * uc));
      if (d > segs[o + 8] + 0.4 || d >= best) continue;
      best = d;
      f = segs[o + 9];
    }
    return FEAT_NAME[f] ?? null;
  }

  return { geo, logs, stakes, stones, roots, sasa, grass, flowers, structGeo, waterGeo, groundY, featAt };
}
