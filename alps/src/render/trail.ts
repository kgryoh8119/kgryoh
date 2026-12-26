// 足もとの登山道（近いところだけ細かく作る）
// - 坂は段にする：森では丸太の土留め、森林限界より上は石の段。急な岩場は大きな段差
// - 道の面は、平場（tread.ts が山側を削り谷側へ盛った、足もとのほぼ平らな所）に沿い、ふちはギザギザ。まん中は少しえぐれる
// - 小石・木の根・道ばたのササ・草・花（季節と標高で変える）
// 段の高さは、足を地面に合わせるとき（groundY）にも使う
import { buildIronStairs, buildMidChain } from './ironstairs.ts';
import { FUJI_TREAD } from './tread.ts';
import { plantLife } from '../sim/coverbands.ts';
import { fujiWay } from '../sim/fujiroad.ts';
import * as THREE from 'three';
import { bridgeWalkY } from '../sim/terrain.ts';
import { yokOpen } from '../sim/yokoo.ts';
import { spanNoPlant } from '../sim/spans.ts';
import { wetNoPlant } from '../sim/falls.ts';
import { buildFalls } from './falls.ts';
import { shiWalkY } from '../sim/shinmura.ts';
import { tasWalkY } from '../sim/tashiro.ts';
import { dayOfYear, fallAt } from '../sim/season.ts';
import { clamp } from '../sim/noise.ts';
import { S, F, goneDay, snowAt, hutsNear, insideHut, groundAt, trailDistAt, type Terrain } from '../sim/terrain.ts';
import type { TrailFeat } from '../sim/features.ts';
import { bareAt, gareAt } from '../sim/bare.ts';
import { onBare } from '../sim/landmarks.ts';
import { cutAtYard, yardY } from '../sim/yardfence.ts';
import { graniteAt, graniteRidge } from '../sim/granite.ts';
import { sugoRidge, sugoStone } from '../sim/sugoroku.ts';
import { mayTread } from '../sim/yards.ts';
import { hash2, treesNear } from '../sim/trees.ts';
import { hokenRockAt } from '../sim/land.ts';
import { chainLook, ladderLook } from '../sim/ridgegear.ts';
import { FORMS, TWIN_HALF, TWIN_OFF, wayAt, wayHalf, type Way } from '../sim/ways.ts';
import { CUT_HALF, POLE_GAP, snowPathAt, snowSink } from '../sim/snowpath.ts';
import { FLOWER_SHAPES, flowerAt, habitatAt, onTrunk, speciesById, trunkFlower, wildSeason, type Species } from '../sim/zukan.ts';
import { chinguAfter, trunkR } from '../sim/bloom.ts';
import { buildHosaki } from './hosaki.ts';
import { buildHelipad } from './helipad.ts';
import { siteDeckY, yardPlanY } from '../sim/hutplace.ts';
import { GeoBuf, buildLadder, buildRustLadder, buildFlatLadder, buildLogLadder, buildFrameStairs, buildSleeperStairs, buildSlatStairs, buildHandLine, buildPaintDash, buildStairs, buildBoardwalk, BOARD_HALF, buildRopeFence, buildBoxStairs, buildPlankStairs, buildRailStairs, buildSlatWalk, buildStakeRope, buildHalfBars, buildChain, makeDeck, deckAt, buildBridge, buildRivers, buildBench, type Deck, type RunArrays } from './structs.ts';

/** 細かく作る範囲（プレイヤーからの距離 m）。これより遠くは平らな帯 */
export const DETAIL_R = 200;
/** 道ばたの草などを置く範囲 */
const DECO_R = 170;
const DS = 0.2;
const LIFT = 0.03;
/** 小屋の板や石のテラスの、床の高さ。道の面は、その下に隠す */
const floorOf = (t: Terrain) => {
  const D = t.huts.flatMap((h) => h.block?.decks ?? []).filter((d) => d.def.kind === 'wood' || d.def.kind === 'stone' || d.def.kind === 'stilt');
  return (x: number, z: number): number | null => {
    if (siteDeckY(t.sites, x, z) === null) return null;
    for (const d of D) { const a = x - d.x, b = z - d.z, c = Math.cos(d.rot), s = Math.sin(d.rot); if (Math.abs(a * c - b * s) < d.hw && Math.abs(a * s + b * c) < d.hd) return d.y; }
    return null;
  };
};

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
  /** 滝の水 */
  fallGeo: THREE.BufferGeometry;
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
/** 砕けた白っぽい石・石まじりの土・川原の砂 */
const GRANITE = C(170, 166, 156);
/** 宝剣岳の鎖場の踏み面：土でなく灰色の岩 */
const CRAG_WAY = C(152, 148, 140);
const PALE = C(186, 178, 160), GRIT = C(140, 128, 110), SAND = C(160, 150, 128), CONC = C(158, 156, 150), STONY = C(128, 124, 114), SLAB = C(134, 132, 126), SLAB_BR = C(148, 122, 102), DEBRIS = C(186, 180, 168), PATH_SAND = C(206, 197, 176), SHINGLE_WAY = C(160, 148, 128), EARTH = C(126, 98, 70);
/** 富士山の溶岩と砂れきの道 */
/** 富士山の、踏まれた砂れき */
const ASH = C(98, 84, 77);
const SOIL_LAVA = [SOIL[0], C(112, 94, 82), C(108, 90, 82), C(106, 88, 80), C(110, 92, 84), SOIL[5]];
/** 雪渓に切った道：踏まれて、土と砂で灰色 */
const CUT_SNOW = C(168, 160, 148), BAMBOO = C(186, 164, 104), RED_CLOTH = C(206, 34, 30);
const EDGE = [C(70, 86, 48), C(104, 116, 66), C(84, 100, 62), C(128, 122, 112), C(184, 178, 164), C(224, 226, 232)];

/** 地面の上に組んだ物（道の土の幅は、ふつうのまま） */
const BUILT = new Set(['board', 'box', 'plank', 'rail', 'slat']);
export function buildTrailDetail(
  t: Terrain, px: number, pz: number, density: number,
  inNear: (x: number, z: number, m?: number) => boolean,
  surf: (x: number, z: number) => number,
): TrailDetail {
  const pos: number[] = [], cols: number[] = [], idx: number[] = [];
  const logs: DecoList = [], stakes: DecoList = [], stones: DecoList = [], roots: DecoList = [];
  const sasa: DecoList = [], grass: DecoList = [], flowers: DecoList[] = FLOWER_SHAPES.map(() => []);
  const huts = hutsNear(t, px, pz, DETAIL_R + 60);
  const season = t.season.id, doy = t.doy ?? dayOfYear(t.season.month, t.season.day), LEAF = FLOWER_SHAPES.indexOf('leaf'), STEM = FLOWER_SHAPES.indexOf('stem'), CHINGU = speciesById('chinguruma')!;
  const lava = t.region.above === 'lava', fuji = t.region.id === 'fuji', SOILS = lava ? SOIL_LAVA : SOIL;
  const EDGES = lava ? [EDGE[0], C(96, 90, 66), C(92, 82, 72), C(88, 76, 70), C(92, 80, 74), EDGE[5]] : EDGE;
  /** 石の色：富士山は黒っぽい溶岩 */
  const stoneC = (r: number, g: number, b: number) => (lava ? C(r * 0.62, g * 0.56, b * 0.57) : C(r, g, b));
  // 足の高さを引くための区切り（4 m 四方）
  const CELL = 4;
  const segs: number[] = []; // ax, az, ay, ah, bx, bz, by, bh, halfW, 設備（0 なし、1 ハシゴ、2 階段、3 木道、4 橋）, 横の傾き, 木道の板の幅の半分, 2 本目の木道の横の位置
  const SEG = 13;
  const ROPE_GREEN = C(56, 122, 84);
  const FEAT_ID: Record<string, number> = { ladder: 1, stairs: 2, board: 3, bridge: 4 };
  const FEAT_NAME = [null, 'ladder', 'stairs', 'board', 'bridge', null, 'chain'] as const;
  const sb = new GeoBuf();
  // 近くの橋（床の高さは近景の地面から決める）
  /** 外してある時期の橋（雪の上か河原を歩くので、道の面をそのまま描く） */
  const gone = t.spans.filter((s) => s.off);
  const floorAt = floorOf(t), indoors = (x: number, z: number) => floorAt(x, z) !== null;
  const decks: Deck[] = t.bridges.filter((b) => !gone.some((s) => Math.hypot(s.x - b.x, s.z - b.z) < s.len / 2 + 4 && Math.abs(s.len - b.len) < 1) && Math.hypot(b.x - px, b.z - pz) < DETAIL_R + 60 && inNear(b.x, b.z, b.len / 2 + 3)).map((b) => makeDeck(b, surf));
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => (j + 4096) * 8192 + (i + 4096);
  const col = new THREE.Color();
  const deco = (L: DecoList, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, c: THREE.Color) => {
    if (!onBare(t, x, z) && !spanNoPlant(t.spans, x, z) && !wetNoPlant(t, x, z)) L.push(x, y, z, yaw, sx, sy, sz, c.r, c.g, c.b);
  };

  // 杉の幹に着くセッコク（高さ 4〜10 m に、株がいくつか）
  for (const tr of trunkFlower(t, doy) ? treesNear(t, px, pz, DETAIL_R) : []) {
    const q = onTrunk(t, tr, doy);
    if (!q) continue;
    const fl = q.flower!, fc = C(fl.color[0], fl.color[1], fl.color[2]), L = flowers[FLOWER_SHAPES.indexOf(fl.shape)];
    for (let c = 0; c < 2 + Math.floor(3 * hash2(tr.gx, tr.gz, 701)); c++) {
      const a = hash2(tr.gx, tr.gz, 702 + c) * 6.28, y = tr.y + Math.min(tr.h * 0.4, 4 + 6 * hash2(tr.gx, tr.gz, 712 + c)), r = trunkR(tr.h, y - tr.y);
      for (let k = 0; k < 7; k++) {
        const b = a + (hash2(c, k, tr.gx + 5) - 0.5) * 1.3, h = y + (hash2(c, k, tr.gz + 9) - 0.5) * 0.5, X = tr.x + Math.cos(b) * (r + 0.05), Z = tr.z + Math.sin(b) * (r + 0.05);
        if (k < 3) { col.copy(C(96, 124, 62)); flowers[LEAF].push(X, h - 0.06, Z, b, 0.12, 0.12, 0.12, col.r, col.g, col.b); }
        L.push(X, h, Z, b, 0.06, 0.06, 0.06, fc.r, fc.g, fc.b);
      }
    }
  }
  /** 日と場所で咲く花を 1 か所分。(ox, oz) は道から外への向き */
  const putWild = (wild: Species, gx: number, gz: number, ox: number, oz: number, rr: (k: number) => number) => {
    const b = wild.bloom!, fl = wild.flower!, dist = Math.hypot(gx - px, gz - pz);
    // 遠くの小さな花は見えないので間引く
    if (fl.shape === 'bush' ? dist > 120 : dist > 90 || (dist > 45 && rr(83) < 0.6)) return;
    const si = FLOWER_SHAPES.indexOf(fl.shape), fc = C(fl.color[0], fl.color[1], fl.color[2]);
    if (fl.shape === 'bush') {
      // 低い木は、道から枝の分だけ離す
      const o = fl.size * 0.75 + 0.5 + 1.8 * rr(86), bx = gx + ox * o, bz = gz + oz * o, k = 0.7 + 0.5 * rr(87), y = surf(bx, bz) - 0.05, yaw = rr(89) * 6, sx = fl.size * 2 * k * (0.85 + 0.3 * rr(90)), sz = fl.size * 2 * k;
      if (mayTread(t, bx, bz) || wetNoPlant(t, bx, bz) || huts.some((hb) => insideHut(hb, bx, bz, 2 + fl.size)) || trailDistAt(t, bx, bz) < fl.size * 0.6) return;
      deco(flowers[STEM], bx, y, bz, yaw, sx, fl.height * k, sz, col.copy(C(104, 90, 78)));
      deco(flowers[si], bx, y, bz, yaw, sx, fl.height * k, sz, col.copy(fc).multiplyScalar(0.92 + 0.12 * rr(88)));
      return;
    }
    for (let f = 0; f < b.n; f++) {
      const fx = gx + (rr(91 + f) - 0.5) * 1.1, fz = gz + (rr(101 + f) - 0.5) * 1.1, k = 0.8 + 0.4 * rr(111 + f), fy = surf(fx, fz), yaw = rr(121 + f) * 6;
      if (b.leaf && f % 2 === 0) { col.copy(C(84, 128, 56)).multiplyScalar(0.8 + 0.35 * rr(131 + f)); deco(flowers[LEAF], fx, fy - 0.01, fz, yaw, b.leaf * k, Math.min(b.leaf, fl.height * 0.7) * k, b.leaf * k, col); }
      if (fl.shape === 'stalk') deco(flowers[si], fx, fy, fz, yaw, fl.size * k, fl.height * k, fl.size * k, fc);
      else {
        const top = fy + fl.height * (0.8 + 0.25 * rr(141 + f)), m = fl.shape === 'bell' && fl.height > 0.3 ? 3 : 1;
        for (let j = 0; j < m; j++) deco(flowers[si], fx + 0.03 * j, top - j * 0.07, fz + (j === 1 ? 0.03 : 0), yaw + j * 2, fl.size * k, fl.size * k, fl.size * k, fc);
      }
    }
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

  // 砂利の広場の中（谷川岳の肩の広場）は、道の形を描かず、砂利のままにする
  const plain = (p: { x: number; z: number }) => onBare(t, p.x, p.z) || (t.region.id === 'tanigawa' && bareAt(t, p.x, p.z) > 0.6);
  // 幅のある道（上高地の遊歩道・高尾の林道など）のわきの花
  const near130 = (p: { x: number; z: number }) => Math.abs(p.x - px) < 130 && Math.abs(p.z - pz) < 130;
  if (wildSeason(t, doy)) for (const tr of t.trails) if (tr.kind !== 'path') for (let i = 1; i < tr.pts.length; i++) {
    const a = tr.pts[i - 1], b = tr.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 0.01 || !near130(b)) continue;
    const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    for (let s = Math.ceil(a.s / 1.3) * 1.3; s < a.s + l; s += 1.3) for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
      const rr = (kk: number) => hash2(Math.round(s * 10) + side * 7 + row * 131, i + 900, kk);
      if (rr(84) > 0.35 + 0.65 * density) continue;
      const u = (s - a.s) / l, o = side * (2.5 + row * 1.1 + rr(60)), gx = a.x + (b.x - a.x) * u + nx * o, gz = a.z + (b.z - a.z) * u + nz * o;
      const wild = flowerAt(t, gx, gz, surf(gx, gz), doy, rr(85));
      if (!wild?.bloom || wild.bloom.trunk || trailDistAt(t, gx, gz) < 0.6 || snowAt(t, gx, gz) > 0.08 || mayTread(t, gx, gz) || huts.some((hb) => insideHut(hb, gx, gz, hb.annex ? 0.8 : 4))) continue;
      putWild(wild, gx, gz, side * nx, side * nz, rr);
    }
  }
  // 林道・車道の帯の上（登山道の道ばたの草が、合流する所で舗装の上に生えないように）
  const LC = 12, lanes = new Map<string, [number, number, number, number][]>(), cellOf = (x: number, z: number) => `${Math.floor(x / LC)},${Math.floor(z / LC)}`;
  for (const tr of t.trails) if (tr.kind !== 'path') for (let i = 1; i < tr.pts.length; i++) {
    const a = tr.pts[i - 1], b = tr.pts[i]; if (!inNear(a.x, a.z, 12) && !inNear(b.x, b.z, 12)) continue;
    const l: [number, number, number, number] = [a.x, a.z, b.x - a.x, b.z - a.z];
    // 道の幅（1.9 m）だけ広げた升に入れておく（近くの升だけ見ればよい）
    for (let gx = Math.floor((Math.min(a.x, b.x) - 2) / LC); gx <= Math.floor((Math.max(a.x, b.x) + 2) / LC); gx++) for (let gz = Math.floor((Math.min(a.z, b.z) - 2) / LC); gz <= Math.floor((Math.max(a.z, b.z) + 2) / LC); gz++) {
      const k = `${gx},${gz}`, c = lanes.get(k); if (c) c.push(l); else lanes.set(k, [l]);
    }
  }
  const onLane = (x: number, z: number) => !!lanes.size && !!lanes.get(cellOf(x, z))?.some(([ax, az, dx, dz]) => { const u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(ax + dx * u - x, az + dz * u - z) < 1.9; });
  for (const tr of t.trails) {
    // 槍の穂先の登り・下り専用の道は hosaki.ts で作る
    // 幅のある道（track）は roadribbon.ts。木道の区間だけここで作る
    const wide = tr.kind !== 'path';
    if (tr.oneway || (wide && !tr.pts.some((p) => p.feat === 'board'))) continue;
    const P = cutAtYard(t, tr.pts), ways = t.ways.filter((w) => w.trail === tr.id);
    const formed = (s: number) => { const w = wayAt(ways, s); return !!w && w.form !== 'path'; };
    // 範囲の中の区間ごとにつなぐ
    let run: RunPt[] = [];
    const flush = () => { if (run.length >= 2) buildRun(run, tr.id, ways); run = []; };
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1];
      const near = Math.min(Math.hypot(a.x - px, a.z - pz), Math.hypot(b.x - px, b.z - pz)) < DETAIL_R && inNear(a.x, a.z, 3) && inNear(b.x, b.z, 3);
      if (!near || (wide && !(a.feat === 'board' && b.feat === 'board')) || (yardPlanY(t.sites, a.x, a.z) !== null && yardPlanY(t.sites, b.x, b.z) !== null) || (!a.feat && !b.feat && ((plain(a) && plain(b)) || (yardY(t, a.x, a.z) !== null && yardY(t, b.x, b.z) !== null)))) { flush(); continue; }
      if (!run.length) run.push({ x: a.x, z: a.z, s: a.s, chain: !!a.chain, feat: undefined });
      // 区間の設備：両端が同じ設備のときだけ（形を決めた区間 ways の設備は、点を打つときに s で決める）
      run.push({ x: b.x, z: b.z, s: b.s, chain: !!(a.chain && b.chain), feat: a.feat && a.feat === b.feat && !formed(a.s) && !formed(b.s) ? a.feat : undefined });
    }
    flush();
  }

  type RunPt = { x: number; z: number; s: number; chain: boolean; feat: TrailFeat | undefined };
  function buildRun(pts: RunPt[], tid: string, ways: Way[]) {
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
    /** 形を決めた区間（ways.ts）と、その中の割合（登りの手前 0〜先 1） */
    const way: (Way | undefined)[] = new Array(n).fill(undefined), wf = new Float64Array(n);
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
      if (!ways.length) continue;
      const ts = pts[seg].s + (pts[seg + 1].s - pts[seg].s) * u, w = wayAt(ways, ts);
      if (!w) {
        // 次の点から形を決めた階段が始まる所：手前の数 m に、ふつうの丸太の段を描かない
        const nx = f === 'stairs' ? wayAt(ways, pts[seg + 1].s) : undefined;
        if (nx && nx.form !== 'path') ft[k] = 0;
        continue;
      }
      way[k] = w;
      wf[k] = (w.up ? ts - w.s0 : w.s1 - ts) / Math.max(1, w.s1 - w.s0);
      if (w.form !== 'path') ft[k] = FEAT_ID[FORMS[w.form].feat ?? ''] ?? 0;
    }
    // 雪の下：階段・木道・杭とロープ・敷いた石は埋まって、雪の面だけになる（ハシゴと鎖は残す）
    for (let k = 0; k < n; k++) {
      const d = snowSink(t, X[k], Zs[k]);
      if (d > 0.25) { way[k] = undefined; if (ft[k] === 2 || ft[k] === 3 || (ft[k] === 5 && d > 0.7)) ft[k] = 0; }
    }
    // 橋の上の点
    if (decks.length) for (let k = 0; k < n; k++) {
      for (const d of decks) {
        if (deckAt([d], X[k], Zs[k], 0.6) !== null) { deckOf[k] = d; ft[k] = 4; break; }
      }
    }
    // 横尾の広場と石段・対岸の坂：砂利と石の面のままにする（土の道・丸太の段・ササを描かない）
    if (t.yokoo) for (let k = 0; k < n; k++) if (yokOpen(X[k], Zs[k]) || (shiWalkY(X[k], Zs[k]) ?? tasWalkY(X[k], Zs[k])) !== null) ft[k] = 4;
    /** 踏み面が土や石の階段（段の形そのものが道の面になる） */
    const stepped = (k: number) => ft[k] !== 4 && !!way[k] && !!FORMS[way[k]!.form].step;
    /** 色のはっきりした、なめらかな道（砂・コンクリート） */
    const pale = (k: number) => (!!way[k]?.pale || !!way[k]?.earth) && way[k]!.form === 'path';
    const fway = fuji ? Array.from(X, (x, k) => fujiWay(x, Zs[k])) : null, ash = (k: number) => !!fway && (fway[k] === 'pave' || (fway[k] === 'ash' && zones[k].zone !== Z.FOREST));
    const tidy = (k: number) => ash(k) || !!way[k]?.conc || way[k]?.form === 'sand' || way[k]?.form === 'slab' || pale(k);
    /** 段ごとに、その踏み面の下でいちばん高い地面に載せる（埋まらず、浮いても段の高さほど） */
    const treads = (a: number, b: number, G: ArrayLike<number>, rise: number, min: number, max: number, out: Float64Array, even = false) => {
      // even：段の数を高低差÷段の高さに合わせる（升の 20 cm きざみで段の高さがかたよらないように、始まりからの高さで区切る）
      const up = Math.sign(G[b] - G[a]) || 1;
      let next = rise;
      const more = (k: number, j: number) => (even ? (G[j + 1] - G[a]) * up < next : Math.abs(G[j + 1] - G[k]) < rise);
      const lo = Math.max(1, Math.round(min / DS)), hi = Math.round(max / DS);
      for (let k = a; k < b;) {
        let j = k + 1;
        while (j < b && (j - k < lo || (more(k, j) && j - k < hi))) j++;
        next = Math.max(next + rise, (G[Math.min(b, j)] - G[a]) * up);
        let L = -Infinity;
        for (let q = k + 1; q <= j; q++) L = Math.max(L, G[q]);
        for (let q = k + 1; q <= j; q++) out[q] = L + LIFT;
        k = j;
      }
    };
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
    // 橋のない時期に下りる河原は、丸太の段ではなく石の段
    for (const s of gone) if (s.dry) for (let k = 0; k < n; k++) if (zones[k].zone !== Z.SNOW && Math.hypot(X[k] - s.x, Zs[k] - s.z) < s.len / 2 + 2) zones[k].zone = Z.ROCK;
    /** 雪の上：切った道と、赤い布の竹ざお */
    const onSnow = zones.map((zn, k) => (zn.zone === Z.SNOW ? snowPathAt(t, X[k], Zs[k]) : null));
    // 横の傾き：足もと（左右 0.3 m）で測る。平場では 0 に近く、平場のない所（鎖場・雪の上）では斜面のまま
    const TILT = Float64Array.from(X, (x, k) => (surf(x - DZ[k] * 0.3, Zs[k] + DX[k] * 0.3) - surf(x + DZ[k] * 0.3, Zs[k] - DX[k] * 0.3)) / 0.6);
    /** 道の中心から横へ o（m）の所の、中心との高さの差。山側の削った面や谷側の盛り土の下がりは、道の面には入れない */
    const side = (k: number, o: number, g: number) => TILT[k] * o + clamp(g - H[k] - TILT[k] * o, -0.05, 0.05);
    // 道の幅の半分：形を決めた区間はその幅。つなぎ目は 1 m ほどでなめらかに
    const WH = new Float64Array(n).fill(fuji ? FUJI_TREAD - 0.15 : 0.5);
    if (ways.length) {
      const raw = Float64Array.from(X, (_, k) => (way[k] && !BUILT.has(way[k]!.form) ? wayHalf(way[k], 0.5) : 0.5));
      for (let k = 0; k < n; k++) {
        if (stepped(k)) { WH[k] = raw[k]; continue; }
        let sum = 0, c = 0;
        for (let q = Math.max(0, k - 6); q <= Math.min(n - 1, k + 6); q++) { sum += raw[q]; c++; }
        WH[k] = sum / c;
      }
    }
    for (let k = 0; k < n; k++) if (onSnow[k]?.cut) WH[k] = CUT_HALF;
    /** 幅の広い段の下の地面：まん中と左右でいちばん高い所（まん中より 15 cm まで） */
    const HL = Float64Array.from(H);
    for (let k = 0; k < n; k++) if (way[k] && way[k]!.form !== 'path') {
      const w = way[k]!, os = w.twin ? [w.up ? TWIN_OFF : -TWIN_OFF] : [-0.6 * WH[k], 0.6 * WH[k]];
      for (const o of os) HL[k] = Math.max(HL[k], Math.min(H[k] + 0.15, surf(X[k] - DZ[k] * o, Zs[k] + DX[k] * o)));
    }
    // ---- 段の高さを決める
    const lvl = new Float64Array(n);
    const riser = new Uint8Array(n); // k の手前に段差がある
    lvl[0] = H[0] + LIFT;
    /** k より先で、丸太や石の階段が始まる所 */
    const nextStep = new Int32Array(n).fill(n - 1);
    if (ways.length) for (let q = n - 2; q >= 0; q--) nextStep[q] = stepped(q + 1) ? q + 1 : nextStep[q + 1];
    let k = 0;
    while (k < n - 1) {
      if (stepped(k)) {
        const w = way[k]!, [rise, min, max] = FORMS[w.form].step!;
        let e = k;
        // 下半分だけ丸太を 2 段重ねにする階段は、そこで段の高さが変わる
        const low = !!w.stack && wf[k] < 0.5;
        while (e < n - 1 && stepped(e + 1) && way[e + 1] === w && (!!w.stack && wf[e + 1] < 0.5) === low) e++;
        if (e === k) { lvl[k + 1] = H[k + 1] + LIFT; if (Math.abs(lvl[k + 1] - lvl[k]) > 0.06) riser[k + 1] = 1; k++; continue; }
        treads(k, e, HL, w.rise ?? (low ? 0.3 : w.gentle ? 0.24 : rise), w.gentle ? 0.8 : min, w.gentle ? 2.4 : max, lvl, !!w.rise);
        for (let q = k + 1; q <= e; q++) if (Math.abs(lvl[q] - lvl[q - 1]) > 0.04) riser[q] = 1;
        k = e;
        continue;
      }
      const end = Math.max(k + 1, nextStep[k]);
      const a = Math.max(0, k - 5), b = Math.min(n - 1, k + 5);
      const G = Math.abs(H[b] - H[a]) / Math.max(DS, SS[b] - SS[a]);
      const zn = zones[k].zone;
      const rocky = chain[k] || zn === Z.ROCK || way[k]?.form === 'rocks' || way[k]?.form === 'gully';
      if (flatUnder(k)) {
        lvl[k + 1] = H[k + 1] + LIFT;
        k++;
        continue;
      }
      // 砂走りと、富士山の岩場でない道は段がなく、斜面のまま
      if (G < 0.1 || zn === Z.SNOW || way[k]?.form === 'scree' || way[k]?.form === 'sand' || way[k]?.form === 'slab' || (way[k]?.sink && way[k]!.form !== 'gully') || way[k]?.conc || (pale(k) && !way[k]!.rope) || ash(k)) {
        // ゆるい所：地面に沿う（少しでこぼこ）
        const e = Math.min(end, k + 5);
        // 砂とコンクリートの道は、下の地面が顔を出さないように、なめらかに
        if (tidy(k)) for (let j = k + 1; j <= e; j++) lvl[j] = H[j] + 0.055 + (n1(SS[j] * 1.3, seed + 5) - 0.5) * 0.02;
        else for (let j = k + 1; j <= e; j++) lvl[j] = H[j] + LIFT + (zn === Z.SNOW ? 0 : (n1(SS[j] * 1.3, seed + 5) - 0.5) * 0.08 + (hash2(sAbs(j), seed, 3) - 0.5) * 0.03);
        k = e;
        continue;
      }
      const rH = clamp(0.1 + 0.2 * G, 0.14, rocky ? 0.42 : 0.3) * (0.8 + 0.4 * hash2(sAbs(k), seed, 1));
      const maxTread = rocky ? 1.4 : 2.4;
      let j = k + 1;
      while (j < end && Math.abs(H[j] - H[k]) < rH && (j - k) * DS < maxTread) j++;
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
      while (b + 1 < n && ft[b + 1] === f && (way[b + 1] === way[a] || f === 4)) b++;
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
        if (stepped(a)) continue; // 丸太や石の階段は、道の面がそのまま段
        if (way[a]?.form === 'plank') treads(a, b, HL, 0.22, 0.35, 0.85, walk); else if (way[a]?.form === 'rail') treads(a, b, HL, 0.2, 0.3, 0.8, walk); else if (way[a]?.iron) treads(a, b, HL, way[a]!.steep ? 0.27 : 0.21, way[a]!.steep ? 0.2 : 0.24, way[a]!.steep ? 0.4 : 0.6, walk); else if (way[a]?.form === 'slat') treads(a, b, HL, 0.16, 0.38, 0.95, walk); else treads(a, b, way[a] ? HL : H, 0.17, 0.3, 1.2, walk);
        // 箱型の木の階段は、枠ごと土の上に載っている。ゆるい所でも踏み板が土に埋もれないように、少し浮かせる
        if (way[a]) for (let q = a + 1; q <= b; q++) walk[q] += way[a]!.form === 'plank' ? 0.14 : 0.08;
      } else if (f === 3) {
        // 木道：地面より 20 cm ほど上を、ならして
        for (let q = a; q <= b; q++) {
          let sum = 0, c = 0;
          for (let r = Math.max(a, q - 6); r <= Math.min(b, q + 6); r++) { sum += HL[r]; c++; }
          walk[q] = Math.max(sum / c, HL[q]) + (way[a] ? 0.16 : 0.2);
        }
      } else if (f === 4) {
        for (let q = a; q <= b; q++) {
          const d = deckOf[q];
          const y = d ? deckAt([d], X[q], Zs[q], 0.6) : null;
          if (y !== null) walk[q] = y;
        }
      }
    }

    // 燕岳の白い砂れきの上（草も段の石も少ない）
    const white = Float32Array.from({ length: n }, (_, q) => (t.season.id === 'winter' ? 0 : graniteAt(t, X[q], Zs[q])));
    const shingle = Float32Array.from({ length: n }, (_, q) => (t.season.id === 'winter' ? 0 : Math.max(sugoStone(t, X[q], Zs[q]), sugoRidge(t, X[q], Zs[q]) ? 0.7 : 0)));
    // ---- 横の幅（ギザギザ）と頂点
    const hw = new Float64Array(n);
    type PV = { k: number; y: number; c: THREE.Color; riser: boolean };
    // 宝剣岳の岩場では、道のふちも草の色にしない
    const edgeOf = (q: number, z: number) => { const k = z !== Z.SNOW ? hokenRockAt(t, X[q], Zs[q]) : 0; return k > 0 ? EDGES[z].clone().lerp(CRAG_WAY, k) : EDGES[z]; };
    const prof: PV[] = [];
    for (let q = 0; q < n; q++) {
      const zn = zones[q].zone;
      const base = SOILS[chain[q] ? Z.ROCK : zn];
      const c = base.clone().multiplyScalar(0.88 + 0.24 * n1(SS[q] * 0.8, seed + 9));
      const w = way[q];
      if (onSnow[q]?.cut) c.lerp(CUT_SNOW, 0.75 + 0.25 * n1(SS[q] * 0.35, seed + 13));
      if (w?.conc && zn !== Z.SNOW) c.lerp(CONC, 0.94);
      if (w?.earth && w.form === 'path' && zn !== Z.SNOW) c.lerp(EARTH, 0.85);
      const hk = zn !== Z.SNOW ? hokenRockAt(t, X[q], Zs[q]) : 0;
      if (hk > 0) c.lerp(CRAG_WAY, 0.75 * hk);
      if (shingle[q] > 0.3 && zn !== Z.SNOW) c.lerp(SHINGLE_WAY, 0.8 * shingle[q]);
      if (w?.pale && w.form === 'path' && zn !== Z.SNOW) c.lerp(PATH_SAND, white[q] > 0.4 ? 0.92 : 0.6);
      if (w && zn !== Z.SNOW && w.form !== 'path') {
        // 踏み面は土と石。ガレ場と砕けた石の所は、白っぽい石の色
        if (w.granite) c.lerp(GRANITE, 0.88); else if (w.pale) c.lerp(PALE, 0.75); else if (w.form === 'scree') c.lerp(GRIT, 0.6); else if (w.form === 'sand') c.lerp(SAND, 0.8); else if (w.form === 'steps') c.lerp(STONY, w.cut ? 0.95 : 0.72); else if (w.form === 'pave') c.lerp(STONY, w.big ? 0.7 : 0.4); else if (w.form === 'slab') c.lerp(w.brown ? SLAB_BR : SLAB, 0.85); else if (w.form === 'gully') c.lerp(STONY, 0.6); else if (w.form === 'frame') c.lerp(STONY, 0.6); else if (stepped(q)) c.lerp(GRIT, 0.22);
      }
      // 富士山の砂れきの道：踏まれて少し明るい、細かい溶岩の砂。所どころ黒い
      if (ash(q) && zones[q].zone !== Z.SNOW) c.lerp(ASH, 0.55).multiplyScalar(0.86 + 0.24 * n1(SS[q] * 0.7, seed + 9) + 0.1 * (hash2(sAbs(q), seed, 8) - 0.5));
      if (riser[q] && q > 0) {
        const dark = c.clone().multiplyScalar(w?.granite ? 0.9 : 0.62);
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
      const W = WH[q], even = stepped(q) || !!way[q]?.conc, flat = tidy(q) && zones[q].zone !== Z.SNOW;
      // 広い道では、谷側の平場（tread.ts。道の幅 + 15 cm）からはみ出さない
      const vary = W > 0.8 ? 0.3 : 0.5;
      const wl = W * (even ? 1 : rocky ? 0.8 + 0.6 * n1(SS[q] * 1.6, seed + 1) : 0.72 + vary * n1(SS[q] * 0.9, seed + 1));
      const wr = W * (even ? 1 : rocky ? 0.8 + 0.6 * n1(SS[q] * 1.6, seed + 2) : 0.72 + vary * n1(SS[q] * 0.9, seed + 2));
      hw[q] = Math.max(wl, wr) + 0.05;
      const zn = zones[q].zone;
      const wf = way[q]?.form, edgeC = white[q] > 0.4 && zn !== Z.SNOW ? PATH_SAND : zn !== Z.SNOW && way[q]?.ruddy ? DEBRIS : zn !== Z.SNOW && zn !== Z.ROCK && (wf === 'sand' || wf === 'steps' || wf === 'scree') ? EDGES[Z.HAIMATSU].clone().lerp(SAND, 0.6) : edgeOf(q, chain[q] ? Z.ROCK : zn);
      const gully = zn === Z.SNOW ? 0 : 0.035;
      const offs = [-wl - Math.min(wl * 0.45, 0.3), -wl, -wl * 0.38, wr * 0.38, wr, wr + Math.min(wr * 0.45, 0.3)];
      for (let s = 0; s < nv; s++) {
        const o = offs[s];
        const xx = x + nx * o, zz = z + nz * o;
        const g = surf(xx, zz);
        let y: number;
        // 縦の面（段差）では揺らさない。踏み面は頂点ごとに少しでこぼこ
        const jit = pv.riser || zn === Z.SNOW ? 0 : (hash2(sAbs(q) + s * 17, seed, 6) - 0.5) * (s === 1 || s === 4 ? 0.07 : 0.045);
        if (s === 0 || s === 5) y = Math.min(g, pv.y + side(q, o, g)) - 0.12;
        else if (flat) y = pv.y + side(q, o, g) + jit * 0.2;
        else if (even) y = pv.y - (s === 2 || s === 3 ? 0.015 : 0) + jit * 0.4;
        else y = pv.y + side(q, o, g) - (s === 2 || s === 3 ? gully : 0) + jit;
        const fl = floorAt(xx, zz);
        if (fl !== null) y = Math.min(y, fl - 0.25);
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
      // 木道の板の幅と、2 本目の木道の位置（登りで右＝点の並ぶ向きでは、下りなら左）
      const w = fid === 3 ? way[q] ?? way[q - 1] : undefined, bh = w ? (w.twin ? TWIN_HALF : w.hw ?? FORMS.board.hw) : BOARD_HALF, two = w?.twin ? (w.up ? TWIN_OFF : -TWIN_OFF) : 0;
      const half = Math.max(hw[q], fid === 4 ? (deckOf[q]?.br.w ?? 0) / 2 + 0.1 : 0, two ? TWIN_OFF + TWIN_HALF + 0.05 : 0), far = Math.max(1.2, half + 0.2);
      segs.push(X[q - 1], Zs[q - 1], ya, H[q - 1], X[q], Zs[q], yb, H[q], half, fid, (TILT[q - 1] + TILT[q]) / 2, bh, two);
      const x0 = Math.floor((Math.min(X[q - 1], X[q]) - far) / CELL), x1 = Math.floor((Math.max(X[q - 1], X[q]) + far) / CELL);
      const z0 = Math.floor((Math.min(Zs[q - 1], Zs[q]) - far) / CELL), z1 = Math.floor((Math.max(Zs[q - 1], Zs[q]) + far) / CELL);
      for (let gj = z0; gj <= z1; gj++) for (let gi = x0; gi <= x1; gi++) {
        const kk = key(gi, gj);
        let l = grid.get(kk);
        if (!l) grid.set(kk, (l = []));
        l.push(si);
      }
    }
    // ---- 設備の形
    const RA: RunArrays = { X, Z: Zs, H, walk, DX, DZ, S: SS }, bareQ = new Uint8Array(n), iron = t.region.id === 'kisokoma';
    for (const [f, a, b] of ranges) {
      if (b - a < 2) continue;
      if (f === 1) {
        // 尖った頂（槍の穂先）から 60 m 以内のハシゴは 2 本並べる（穂先の専用の道のハシゴは hosaki.ts）
        const look = ladderLook(t, (X[a] + X[b]) / 2, (Zs[a] + Zs[b]) / 2);
        // 丸太のハシゴは低くて石に隠れるので、すぐ前後に岩の段を置かない
        if (look?.log || look?.flat) for (let q = 0; q < n; q++) if (SS[q] > SS[a] - 1.1 && SS[q] < SS[b] + 1.1) bareQ[q] = 1;
        if (look) { (look.log ? buildLogLadder : look.flat ? buildFlatLadder : buildRustLadder)(sb, RA, a, b, surf); continue; }
        const sp = t.spires.find((q) => Math.hypot(q.x - X[a], q.z - Zs[a]) < 60);
        buildLadder(sb, RA, a, b, surf, sp ? 1 : 0);
      }
      else if (f === 2 && way[a]) {
        const w = way[a]!, h = w.hw ?? FORMS[w.form].hw;
        if (w.form === 'plank') buildPlankStairs(sb, RA, a, b, surf, h); else if (w.form === 'rail') buildRailStairs(sb, RA, a, b, h, !!w.brown); else if (w.iron) buildIronStairs(sb, RA, a, b, h, w.iron, !!w.steep, surf); else if (w.form === 'slat') buildSlatStairs(sb, RA, a, b, h, (k) => !w.pipe && wf[k] > 0.5, w.pipe ? surf : undefined); else if (w.form === 'frame') buildFrameStairs(sb, RA, a, b, surf, h, !!w.fresh); else if (w.form === 'sleeper') buildSleeperStairs(sb, RA, a, b, h, !!w.stack); else if (!stepped(a)) buildBoxStairs(sb, RA, a, b, surf, h, !!w.rail);
      }
      else if (f === 3 && way[a]) {
        const w = way[a]!;
        for (const o of w.twin ? [0, w.up ? TWIN_OFF : -TWIN_OFF] : [0]) buildSlatWalk(sb, RA, a, b, surf, o, w.twin ? TWIN_HALF : w.hw ?? FORMS.board.hw, w.twin ? 2 : w.hw ? 4 : 3);
      }
      else if (f === 2) buildStairs(sb, RA, a, b, surf);
      else if (f === 3) buildBoardwalk(sb, RA, a, b, surf);
      else if (f === 5) { if (graniteRidge(t, X[a], Zs[a])) for (const o of [-0.85, 0.85]) buildStakeRope(sb, RA, a, b, surf, o, ROPE_GREEN, undefined, iron); else buildRopeFence(sb, RA, a, b, surf, indoors); }
    }
    // 低い杭とロープ・道の山側の半分だけの横木
    if (ways.length) for (let a = 0; a < n;) {
      const w = way[a];
      let b = a;
      while (b + 1 < n && way[b + 1] === w) b++;
      if (w && b - a > 4) {
        if (w.rope || w.ropeFrom !== undefined) {
          let p = a, q = b;
          const from = w.rope ? 0 : w.ropeFrom!;
          while (p < q && wf[p] < from) p++;
          while (q > p && wf[q] < from) q--;
          const h = wayHalf(w, 0.5), up = w.up ? 1 : -1;
          if (q - p > 4) for (const o of w.twin ? [-(TWIN_HALF + 0.3), h + 0.3] : [-(h + 0.3), h + 0.3]) buildStakeRope(sb, RA, p, q, surf, o * up, w.rope === 'green' ? ROPE_GREEN : undefined, indoors, iron);
        }
        if (w.line) buildHandLine(sb, RA, a, b, surf, WH[(a + b) >> 1] * 0.55);
        if (w.mid) buildMidChain(sb, RA, a, b, surf);
        if (w.form === 'half') buildHalfBars(sb, RA, a, b, surf, WH[(a + b) >> 1]);
      }
      a = b + 1;
    }
    // 鎖（ハシゴの所は除く）
    for (let a = 0; a < n;) {
      if (!chain[a] || ft[a] === 1) { a++; continue; }
      let b = a;
      while (b + 1 < n && chain[b + 1] && ft[b + 1] !== 1) b++;
      if (b - a >= 8) buildChain(sb, RA, a, b, surf, px, pz, chainLook(t, X[(a + b) >> 1], Zs[(a + b) >> 1]));
      a = b + 1;
    }

    // ---- 飾り
    const dens = 0.45 + 0.55 * density;
    for (let q = 1; q < n; q++) {
      if (ft[q] === 4 || bareQ[q]) continue;
      const x = X[q], z = Zs[q];
      const dp = Math.hypot(x - px, z - pz);
      if (dp > DECO_R * (0.6 + 0.4 * density)) continue;
      const zn = zones[q].zone;
      const nx = -DZ[q], nz = DX[q];
      const yawAcross = Math.atan2(-nz, nx); // 横向き（丸太の向き）
      const hA = (o: number) => side(q, o, surf(x + nx * o, z + nz * o));
      const w = way[q], form = w && w.form !== 'path' ? w.form : undefined, W = WH[q];
      const rocky = chain[q] || zn === Z.ROCK || form === 'rocks' || form === 'gully';
      const r = (kk: number) => hash2(sAbs(q), seed, kk);
      // 赤い布の竹ざお：道のわきに 25 m ごと。少しかしいで立ち、布は風下へなびく
      if (onSnow[q]?.pole && q > 0 && Math.floor(SS[q] / POLE_GAP) !== Math.floor(SS[q - 1] / POLE_GAP)) {
        const s = r(160) < 0.5 ? -1 : 1, o = s * (W + 0.35), bx = x + nx * o, bz = z + nz * o, y = surf(bx, bz), H0 = 1.9 + 0.5 * r(161), a = r(162) * 6.3, le = 0.1 * r(163);
        const top: [number, number, number] = [bx + Math.cos(a) * le * H0, y + H0, bz + Math.sin(a) * le * H0], wa = 0.6 + 0.5 * (r(164) - 0.5), fx = Math.cos(wa), fz = Math.sin(wa), L = 0.34 + 0.1 * r(165);
        sb.bar([bx, y - 0.35, bz], top, dp < 40 ? 0.013 : 0.022, BAMBOO);
        const at = (u: number, v: number): [number, number, number] => [top[0] + fx * u, top[1] - 0.04 - v - u * 0.45, top[2] + fz * u];
        for (const k of [0, 1]) { const p = [at(0, 0), at(0, 0.2), at(L, 0.17), at(L, -0.01)]; if (k) p.reverse(); sb.quad(p[0], p[1], p[2], p[3], RED_CLOTH, 0.92 + 0.16 * r(166)); }
      }
      // 階段・木道・橋の上には石や根を置かない
      if (flatUnder(q) && !(q % 2 === 0) && !riser[q]) continue;
      const onStruct = flatUnder(q);
      // 段差の飾り
      if (riser[q]) {
        const up = lvl[q] > lvl[q - 1];
        const lo = Math.min(lvl[q], lvl[q - 1]), hi = Math.max(lvl[q], lvl[q - 1]);
        const rh = hi - lo;
        const f = up ? -1 : 1; // 低い側の向き（進む向き基準）
        const lx = x + DX[q] * f * 0.02, lz = z + DZ[q] * f * 0.02;
        if (form === 'frame' || form === 'sleeper') { /* 角材と枕木の段は structs.ts */ } else if (w?.cut) {
          // 切り石の石段：幅いっぱいに、同じ大きさの石を並べる
          const m = Math.max(2, Math.round((W * 2) / 1.1)), sw = (W * 2) / m, hh = Math.max(0.15, rh) / 2 + 0.03, dep = 0.19;
          for (let s = 0; s < m; s++) {
            const o = -W + sw * (s + 0.5); col.copy(C(158, 156, 150)).multiplyScalar(0.86 + 0.2 * r(28 + s)); if (zn === Z.SNOW || zn === Z.FOREST && r(40 + s) < 0.12) col.lerp(zn === Z.SNOW ? C(236, 240, 246) : C(104, 112, 78), 0.4);
            sb.box([x + nx * o - DX[q] * f * dep * 0.9, hi - hh + 0.012, z + nz * o - DZ[q] * f * dep * 0.9], [nx, 0, nz], [0, 1, 0], sw / 2 - 0.004, hh, dep, col);
          }
        } else if (form === 'steps' || form === 'pave') {
          // 石段：平たい自然石を横に 2〜3 個。階段状の石の道は、その手前を丸太で押さえる
          const m = W > 1 ? 4 : W > 0.55 ? 3 : 2, k = w!.big ? 1.3 : 1;
          for (let s = 0; s < m; s++) {
            const o = (-1 + (2 * s + 1) / m) * W + (r(20 + s) - 0.5) * 0.08, sw = ((W * 2) / m) * (0.92 + 0.2 * r(24 + s));
            col.copy(C(150, 146, 138)).multiplyScalar(0.8 + 0.35 * r(28 + s));
            deco(stones, x + nx * o - DX[q] * f * 0.12, hi - Math.max(0.15, rh * 0.95) * 0.4, z + nz * o - DZ[q] * f * 0.12, yawAcross + (r(32 + s) - 0.5) * 0.3 * k * k, sw * 0.98 * k, Math.max(0.15, rh * 0.95) * (w!.big ? 1.15 : 1), (0.4 + 0.14 * r(36 + s)) * k, col);
          }
          if (form === 'pave' && !w!.big) {
            col.copy(C(116, 92, 66)).multiplyScalar(0.8 + 0.3 * r(13));
            deco(logs, lx + DX[q] * f * 0.06, lo + 0.05, lz + DZ[q] * f * 0.06, yawAcross, W * 2.1, 0.07, 0.07, col);
          }
        } else if (stepped(q)) {
          // 太い横丸太（段の高さいっぱい。花立の階段の下半分は 2 段重ね）と、手前で止める杭
          const m = w!.stack && wf[q] < 0.5 ? 2 : 1, rad = clamp(rh / (2 * m) + 0.012, 0.07, 0.13);
          for (let s = 0; s < m; s++) {
            col.copy(C(128, 100, 72)).multiplyScalar(0.72 + 0.4 * r(13 + s * 3));
            if (r(14) < 0.2) col.lerp(C(84, 100, 60), 0.25);
            deco(logs, lx, hi - rad * (1 + 2 * s) + 0.015, lz, yawAcross + (r(16) - 0.5) * 0.07, W * 2 - 0.02 + 0.26 * r(12), rad * (0.92 + 0.16 * r(10)), rad, col);
          }
          col.copy(C(110, 86, 60)).multiplyScalar(0.8 + 0.3 * r(17));
          // 杭の場所は段ごとにばらつく（2 本、ところどころ 3 本）
          for (const s of r(19) < 0.3 ? [-0.75, 0, 0.75] : [-0.62, 0.62]) {
            const o = (s + (r(18 + Math.round(s * 4)) - 0.5) * 0.42) * W;
            deco(stakes, lx + nx * o + DX[q] * f * (rad + 0.03), lo - 0.1, lz + nz * o + DZ[q] * f * (rad + 0.03), r(15) * 3, 0.036, rh + 0.13, 0.036, col);
          }
        } else if (form === 'roots') {
          // 木の根が段になった所
          for (let s = 0; s < 2; s++) {
            const o = (r(20 + s) - 0.5) * W, rad = clamp(rh * 0.3, 0.03, 0.07);
            col.copy(C(98, 76, 54)).multiplyScalar(0.8 + 0.3 * r(13 + s));
            deco(roots, lx + nx * o, hi - rad * (0.6 + s * 1.6), lz + nz * o, yawAcross + (r(16 + s) - 0.5) * 0.7, W * (1.5 + r(22 + s)), rad, rad, col);
          }
        } else if (w?.pale && w.rope ? r(11) < 0.9 : form === 'rocks' ? r(11) < 0.16 && !w!.pale && !w!.marks : form === 'gully' ? false : form !== 'scree' && form !== 'sand' && zn === Z.FOREST && !rocky && rh < 0.34 && r(11) < 0.82) {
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
          if (form === 'rocks' || form === 'gully') {
            // 岩の急登：段ごとに大きな岩を 2〜3 個。前後にずらして、列に見えないように
            const m = r(33) < 0.5 ? 3 : 2;
            for (let s = 0; s < m; s++) {
              const sz = 0.5 + 0.55 * r(24 + s), o = (-0.5 + (s + 0.5) / m) * W * 2.3 + (r(20 + s) - 0.5) * 0.3, v = (r(36 + s) - 0.35) * 0.4, sh = sz * (0.5 + 0.25 * r(39 + s));
              col.copy(w?.granite ? GRANITE : w?.pale ? C(208, 203, 192) : C(146, 141, 132)).multiplyScalar(0.72 + 0.42 * r(28 + s));
              if (!w?.pale && r(31 + s) < 0.3) col.lerp(C(84, 100, 60), 0.3);
              deco(stones, x + nx * o - DX[q] * f * v, hi - sh * 0.4, z + nz * o - DZ[q] * f * v, r(32 + s) * 6, sz, sh, sz * 0.8, col);
            }
            continue;
          }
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
      if ((form === 'rocks' && q % 3 === 0) || (form === 'gully' && q % 2 === 0)) for (const s of [-1, 1]) {
        // 道の両わきの大きな岩（溝の道では、両側の壁から顔を出す）
        const wall = form === 'gully';
        if (r(90 + s) > (wall ? 0.8 : 0.55)) continue;
        const sz = 0.45 + 0.7 * r(93 + s) ** 2, o = s * (W + sz * (wall ? 0.2 + 0.3 * r(96 + s) : 0.35 + 0.4 * r(96 + s)));
        const bx = x + nx * o, bz = z + nz * o;
        col.copy(w?.granite ? GRANITE : w?.pale ? C(212, 207, 197) : C(140, 136, 128)).multiplyScalar(0.75 + 0.4 * r(99 + s));
        deco(stones, bx, surf(bx, bz) + sz * 0.12, bz, r(102 + s) * 6, sz, sz * (0.6 + 0.35 * r(105 + s)), sz * 0.85, col);
      }
      if (form === 'scree' || (w?.pale && q % 2 === 0)) for (let s = 0; s < (w?.ruddy ? 7 : w?.slabs ? 11 : 3); s++) {
        // 浮き石（角ばった石）・砕けた白っぽい石
        const wide = w?.slabs ? W + 7.5 : w?.ruddy ? W + 5 : form === 'scree' ? W : W + 1.2, o = (r(110 + s) * 2 - 1) * wide, sz = form === 'scree' ? (0.09 + 0.3 * r(113 + s) ** 2) * (w?.slabs ? 1.7 : 1) : 0.06 + 0.14 * r(113 + s) ** 2;
        if (r(116 + s) > 0.75 * dens || (w?.slabs && Math.abs(o) < 0.75) || (stepped(q) && Math.abs(o) < W)) continue;
        const bx = x + nx * o, bz = z + nz * o;
        col.copy(w?.pale ? C(206, 200, 186) : w?.ruddy ? (r(126 + s) < 0.42 ? C(158, 118, 98) : C(202, 194, 180)) : C(158, 152, 142)).multiplyScalar(0.8 + 0.35 * r(119 + s));
        deco(stones, bx, Math.max(surf(bx, bz), Math.abs(o) < W * 0.8 ? lvl[q] : -1e9) + sz * 0.1, bz, r(122 + s) * 6, sz, sz * 0.6, sz * 0.85, col);
      }
      if (!w?.cut && (form === 'pave' || form === 'steps' || form === 'sand' || form === 'frame' || w?.slabs) && q % 2 === 0 && !riser[q]) {
        // 踏み面に埋めた平石
        for (let s = 0; s < (form === 'sand' ? 1 : 3); s++) {
          if (r(130 + s) > (form === 'sand' ? 0.6 : 0.9)) continue;
          const Wq = w?.slabs ? 0.6 : W, o = form === 'sand' ? (r(133) - 0.5) * W : (-1 + (2 * s + 1) / 3) * Wq * 0.9, sz = form === 'sand' ? 0.2 + 0.2 * r(136) : Wq * ((form === 'steps' || w?.slabs ? 0.6 : 0.42) + 0.26 * r(136 + s)), v = form === 'sand' ? 0 : (r(148 + s) - 0.5) * 0.26;
          col.copy(C(150, 146, 137)).multiplyScalar(form === 'sand' ? 0.8 + 0.25 * r(139 + s) : 0.6 + 0.3 * r(139 + s));
          deco(stones, x + nx * (o + v * 0.5) + DX[q] * v, lvl[q] + 0.002, z + nz * (o + v * 0.5) + DZ[q] * v, r(142 + s) * 6, sz, 0.085, sz * 0.82, col);
        }
      }
      // 黄色いペンキの短い線：道のわきの、上を向いた岩の面に、約 20 m ごと
      if (w?.marks && Math.floor(SS[q] / 19 + 0.35 * hash2(Math.round(SS[q] / 19), seed, 150)) !== Math.floor(SS[q - 1] / 19 + 0.35 * hash2(Math.round(SS[q - 1] / 19), seed, 150)) && zn !== Z.SNOW) {
        const s = r(151) < 0.5 ? -1 : 1, o = s * (W + 0.3), bx = x + nx * o, bz = z + nz * o, y = Math.max(surf(bx, bz), lvl[q]);
        buildPaintDash(sb, bx, y, bz, Math.atan2(DX[q], DZ[q]) + (r(152) - 0.5) * 0.7, r(153));
      }
      if (form === 'edge') for (const s of [-1, 1]) {
        // 両わきに、短い丸太の杭をすき間なく（遠くは太く、まばらに）
        const near = dp < 45, m = near ? 2 : 1;
        for (let j = 0; j < m; j++) {
          const v = (j - (m - 1) / 2) * 0.1, o = s * (W + 0.05), ex = x + nx * o + DX[q] * v, ez = z + nz * o + DZ[q] * v, rad = near ? 0.052 : 0.1, g = Math.min(surf(ex, ez), lvl[q]) - 0.15;
          col.copy(C(132, 104, 76)).multiplyScalar(0.72 + 0.4 * hash2(sAbs(q) + j * 7 + s, seed, 145));
          deco(stakes, ex, g, ez, r(147) * 3, rad, lvl[q] + 0.12 + 0.05 * hash2(sAbs(q) + j * 5 + s, seed, 146) - g, rad, col);
        }
      }
      // 富士山の砂れきの道：こぶしより小さい溶岩のかけら。ふちほど多い
      if (ash(q) && zn !== Z.SNOW) for (let s = 0; s < 2; s++) if (r(160 + s) < 0.42 * dens) {
        const u = r(162 + s) * 2 - 1, o = Math.sign(u) * Math.sqrt(Math.abs(u)) * W, sz = 0.035 + 0.1 * r(164 + s) ** 3;
        col.copy(r(166 + s) < 0.25 ? C(124, 76, 62) : C(84, 74, 70)).multiplyScalar(0.75 + 0.5 * r(168 + s));
        deco(stones, x + nx * o, lvl[q] + hA(o) + sz * 0.15, z + nz * o, r(170 + s) * 6, sz, sz * 0.65, sz * 0.85, col);
      }
      if (!w?.conc) {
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
      if (!onStruct && zn === Z.FOREST && !riser[q] && r(50) < (form === 'roots' ? 0.4 : 0.07) * dens) {
        const len = 0.5 + 0.8 * r(51);
        const rad = 0.022 + 0.025 * r(52);
        col.copy(C(92, 70, 50)).multiplyScalar(0.8 + 0.3 * r(53));
        const o = (r(54) - 0.5) * W;
        deco(roots, x + nx * o, lvl[q] + hA(o) + rad * 0.3, z + nz * o, yawAcross + (r(55) - 0.5) * 1.2, len, rad, rad, col);
      }
      }
      // 道ばた（左右）
      if (q % 2 === 0) for (let row = 0; row < 2; row++) {
        for (const side of [-1, 1]) {
          const rr = (kk: number) => hash2(sAbs(q) + side * 7 + row * 131, seed, kk);
          if (row === 1 && (density < 0.5 || rr(59) < 0.4)) continue;
          // 2 本並ぶ木道の右（登りで）は、2 本目の外側から
          const wide = w?.twin && side === (w.up ? 1 : -1) ? TWIN_OFF + TWIN_HALF + 0.15 : w?.rope ? W * 1.2 + 0.2 : W * 1.2 + 0.1;
          const o = side * (wide + (row ? 0.8 + 1.4 * rr(60) : 0.45 * rr(60)));
          const gx = x + nx * o, gz = z + nz * o;
          // 小屋の前の広場や建物のまわりには生やさない
          if (huts.some((hb) => insideHut(hb, gx, gz, hb.annex ? 0.8 : 11)) || (w?.ruddy && rr(58) < 0.85) || mayTread(t, gx, gz) || onBare(t, gx, gz) || onLane(gx, gz) || wetNoPlant(t, gx, gz) || gareAt(t, gx, gz) > 0.3) continue;
          const gy = surf(gx, gz);
          const alt = gy;
          if (zn === Z.SNOW || (season === 'winter' && alt > 1500) || rr(87) > plantLife(t.region.id, alt) || (fuji && fujiWay(gx, gz) === 'pave' && Math.abs(trailDistAt(t, gx, gz)) < 2.7)) continue;
          if (w?.susuki) {
            // 背の高いススキ：枯れた黄土色（冬も立っている）
            const h = 1.15 + 0.75 * rr(62), g = 0.75 + 0.4 * rr(65);
            col.copy(C(198, 170, 112)).lerp(C(124, 136, 72), season === 'summer' ? 0.7 : 0).multiplyScalar(0.82 + 0.3 * rr(63));
            deco(grass, gx, gy - 0.05, gz, rr(64) * 6, g, h, g, col);
            continue;
          }
          // 日と場所で咲く花（上高地・高尾・丹沢・谷川岳・富士山）
          const wild = rr(84) < 0.85 * dens + 0.15 ? flowerAt(t, gx, gz, alt, doy, rr(85)) : null;
          if (wild?.bloom && !wild.bloom.trunk) { putWild(wild, gx, gz, side * nx, side * nz, rr); continue; }
          if ((zn === Z.FOREST || zn === Z.MEADOW) && alt < 2500 && t.veg[zones[q].i] !== 4) {
            // ササ（森と、森林限界の下の草地）。冬は雪の下
            if (rr(61) < (zn === Z.FOREST ? 0.75 : 0.5) * dens) {
              const h = (0.35 + 0.45 * rr(62) + row * 0.2) * (alt > 2200 ? 0.7 : 1);
              col.copy(C(70, 112, 48)).lerp(C(104, 118, 56), fallAt(t.season, alt).turn).multiplyScalar(0.8 + 0.35 * rr(63));
              deco(sasa, gx, gy - 0.05, gz, rr(64) * 6, h * (0.8 + 0.5 * rr(65)), h, h * (0.8 + 0.5 * rr(66)), col);
            }
          } else if (zn === Z.HAIMATSU || zn === Z.MEADOW || zn === Z.GRAVEL || zn === Z.ROCK) {
            if (rr(67) < (zn === Z.ROCK ? 0.25 : 0.8) * dens * (white[q] > 0.5 ? 0.16 : 1)) {
              const h = (0.2 + 0.25 * rr(68)) * (zn === Z.MEADOW ? 1.3 : 1);
              col.copy(C(96, 124, 62)).lerp(C(150, 112, 60), fallAt(t.season, alt, -5).turn).multiplyScalar(0.8 + 0.35 * rr(69));
              deco(grass, gx, gy - 0.02, gz, rr(70) * 6, h, h, h, col);
              // 高山の花：種ごとに、形・色・草丈・咲く月・標高・場所（砂れき・草原・湿地・岩場）で出し分ける（sim/zukan.ts の SPECIES）。咲く月を外れた花は咲かせない
              if (rr(71) < 0.55) {
                const sp = flowerAt(t, gx, gz, alt, doy, rr(72));
                const fl = sp?.flower;
                // チングルマの花のあと：綿毛と、赤い葉
                const af = sp ? null : chinguAfter(t, CHINGU, habitatAt(t, gx, gz), alt, goneDay(t, gx, gz), doy, rr(72));
                if (af) for (let f = 0; f < 5; f++) {
                  const fx = gx + (rr(73 + f) - 0.5) * 0.7, fz = gz + (rr(150 + f) - 0.5) * 0.7, k = 0.8 + 0.4 * rr(155 + f), fy = surf(fx, fz);
                  col.copy(af === 'red' ? C(150, 38, 30) : C(74, 104, 48)).multiplyScalar(0.8 + 0.4 * rr(160 + f));
                  deco(flowers[LEAF], fx, fy - 0.01, fz, rr(165 + f) * 6, 0.1 * k, 0.06 * k, 0.1 * k, col);
                  if (af === 'fluff' && f < 4) deco(flowers[FLOWER_SHAPES.indexOf('fluff')], fx, fy + 0.1 * k, fz, rr(170 + f) * 6, 0.036 * k, 0.036 * k, 0.036 * k, C(226, 206, 196));
                }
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
    buildBench(sb, b.x, surf(b.x, b.z), b.z, b.yaw, b.low, surf);
  }
  const pads: { x: number; z: number; r: number; y: number }[] = [];
  for (const h of t.helipads) {
    if (Math.hypot(h.x - px, h.z - pz) > DETAIL_R + 100 || !inNear(h.x, h.z, 10)) continue;
    pads.push({ x: h.x, z: h.z, r: h.r, y: buildHelipad(sb, h, h.y, snowAt(t, h.x, h.z) > 0.3) });
  }
  // 槍の穂先（細かい地面を描いているときだけ）
  const YP = t.patch;
  const hosaki = YP && t.yari && Math.hypot(t.yari.x - px, t.yari.z - pz) < DETAIL_R + 250 && inNear(YP.x0, YP.z0, 6) && inNear(YP.x1, YP.z1, 6) ? buildHosaki(sb, t, surf) : null;
  const fallGeo = buildFalls(sb, t, px, pz, 420, inNear, surf);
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
      // 幅の広い階段の、曲がり角の外側のすき間も拾う
      const slack = segs[o + 8] > 0.7 && segs[o + 9] ? 0.3 / Math.sqrt(L2) : 0.02;
      if (u < -slack || u > 1 + slack) continue;
      const uc = clamp(u, 0, 1);
      const d = Math.hypot(x - (ax + dx * uc), z - (az + dz * uc));
      if (d > segs[o + 8] || d >= best) continue;
      best = d;
      const lv = segs[o + 2] + (segs[o + 6] - segs[o + 2]) * uc;
      const hc = segs[o + 3] + (segs[o + 7] - segs[o + 3]) * uc;
      // 木道の板の外は、下の地面（板の高さのままだと、横にはみ出した足が 20 cm 浮く）
      if (segs[o + 9] === 3 && d > segs[o + 11] + 0.03 && !(segs[o + 12] && Math.abs(((z - az) * dx - (x - ax) * dz) / Math.sqrt(L2) - segs[o + 12]) < segs[o + 11] + 0.03)) { by = surf(x, z) + LIFT; continue; }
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

  return { geo, logs, stakes, stones, roots, sasa, grass, flowers, structGeo, waterGeo, fallGeo, groundY, featAt };
}
