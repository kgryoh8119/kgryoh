// 地面の描画：
// ・広い地形（15 m 格子）を 128 格子の区画に分け、遠い区画ほど粗く描く（遠景カメラ）
// ・足もと（3 m 格子・岩のでこぼこ・崩落のくぼみ入り）は近景カメラで描く
// ・その外側の山並み（250 m・1 km 格子、±170 km）。地球の丸みで遠い山は沈む
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import { bandAt, COVER, inClump, type BandHit } from '../sim/coverbands.ts';
import { floorKind } from '../sim/trees.ts';
import { bareAt, gareAt } from '../sim/bare.ts';
import { yardAt } from '../sim/yards.ts';
import { graniteAt } from '../sim/granite.ts';
import { sugoStone, sugoTuft } from '../sim/sugoroku.ts';
import { S, V, F, heightAt, heightBase, detailAt, type Terrain } from '../sim/terrain.ts';
import { APRON, edgeCell, outDist, outsideY } from '../sim/outside.ts';
import { dustOf, hokenRockAt, whiteOf } from '../sim/land.ts';
import { townMap } from '../sim/landmarks.ts';
import { cellOf, fieldTone, villageK, villageOf, V_STEP, YARD_TONE } from '../sim/village.ts';
import { kappaPaved, kappaShore, type Shore } from '../sim/kappabashi.ts';
import { flowNow } from '../sim/water.ts';
import { litterField } from '../sim/frost.ts';
import { myoPaved, myoShore } from '../sim/myojin.ts';
import { yokPaved, yokShore } from '../sim/yokoo.ts';
import { spanStony } from '../sim/spans.ts';
import { shiShore } from '../sim/shinmura.ts';
import { azusaIn, azusaShore } from '../sim/azusa.ts';
import { tasEdge, tasShore } from '../sim/tashiro.ts';
import { inMarsh, taishoShore } from '../sim/taisho.ts';
import { okuShore } from '../sim/okumiya.ts';
import { pondShore, type PondTone } from '../sim/ponds.ts';
import { patchWeight } from '../sim/yari.ts';
import type { RingData } from '../sim/data.ts';

export interface Rings { near: RingData; mid: RingData; far: RingData }
import { dayOfYear, fallAt, grassAt, leafAt, snowTone } from '../sim/season.ts';
import { snowShare } from '../sim/snowdate.ts';
import { LAYER_FAR, LAYER_NEAR, U, patchMaterial, srgb } from './shared.ts';
import { closeGround } from './alpine.ts';
import { landTexture } from './canopy.ts';
import { cutTread, treadY, SUB, type TreadCut } from './tread.ts';

const CH = 128;
/** 足もとの細かい地形：3 m 格子 × 256 */
export const NEAR_CELL = 3;
export const NEAR_N = 256;
export const NEAR_H = (NEAR_CELL * NEAR_N) / 2;
/** 登山道の平場を作る範囲（足もとの四角の中心から）。中心から 96 m 離れると作り直すので、いつも 130 m 先までは平場がある */
const TREAD_R = 226, ROAD_R = 130;

type RGB = [number, number, number];
const C = (r: number, g: number, b: number): RGB => { const c = srgb(r, g, b); return [c.r, c.g, c.b]; };

/** 地表の色。草と葉の色は、日付と標高で決める（season.ts の grassAt・leafAt） */
function paletteAt(t: Terrain | null, y: number) {
  const lava = t?.region.above === 'lava', se = t?.season ?? { month: 8, day: 5 }, vs = t?.region.vegShift ?? 0;
  const g = grassAt(se, y, vs), l = leafAt(se, y, { spring: vs * 0.6, fall: vs * 0.5 }), drop = fallAt(se, y + vs * 0.5).drop;
  /** 草：枯れ草 → 緑 → 草もみじ → 枯れ草 */
  const grass = (S: RGB, A: RGB, W: RGB): RGB => mix3(mix3(W, S, g.green), mix3(A, W, g.dead), g.turn);
  const conifer = C(48, 76, 44);
  /** 落葉樹の林：枝だけ → 若葉 → 緑 → 紅葉（針葉樹が混ざる）→ 枝だけ */
  const wood = (W: RGB, Y: RGB, S: RGB, A: RGB): RGB => mix3(mix3(W, mix3(S, Y, l.young), l.turn > 0 ? 1 : l.leaf), mix3(mix3(conifer, A, l.turn * (1 - 0.7 * drop) * 0.85 + 0.1), W, g.dead), l.turn);
  const base0 = {
    conifer, haimatsu: C(60, 94, 50), scree: C(150, 143, 132), rock: C(118, 111, 104), cliff: C(100, 96, 93), gravel: C(186, 181, 170), water: C(62, 104, 116),
    snow: C(...snowTone(dayOfYear(se.month, se.day))), road: C(150, 148, 142), trail: C(160, 138, 104), town: C(128, 126, 116),
    broad: wood(C(96, 86, 76), C(112, 140, 62), C(76, 112, 50), C(176, 92, 38)), broad2: wood(C(110, 98, 84), C(118, 144, 66), C(80, 112, 48), C(206, 150, 46)),
    meadow: lava ? grass(C(112, 116, 74), C(136, 118, 74), C(142, 126, 98)) : grass(C(128, 142, 88), C(142, 126, 80), C(150, 136, 110)),
    sasa: grass(C(96, 126, 58), C(110, 118, 60), C(96, 104, 70)), field: grass(C(112, 124, 84), C(140, 126, 80), C(156, 148, 124)),
    /** 低い山の草地と、林の地面（落ち葉と土）。moss は北アルプスの林の地面 */
    low: grass(C(112, 124, 70), C(144, 126, 80), C(156, 140, 106)), floor: grass(C(92, 80, 54), C(124, 92, 56), C(122, 100, 74)), moss: grass(C(58, 70, 40), C(104, 82, 52), C(88, 80, 68)),
    /** 葉の量 */
    leafy: l.leaf,
    /** 紅葉の濃さ：色づきから、散った分を引く。fallen は落ち葉の濃さ */
    fall: l.turn * (1 - 0.7 * drop), fallen: l.turn * (1 - g.dead),
  };
  // 富士山：黒っぽい溶岩と、赤茶けた火山の砂れき
  return lava ? { ...base0, scree: C(94, 80, 74), rock: C(84, 74, 70), cliff: C(74, 65, 62), gravel: C(100, 86, 80), trail: C(118, 98, 88), haimatsu: C(98, 100, 66) } : base0;
}
type Pal1 = ReturnType<typeof paletteAt>;
/** 稜線（2,400 m）の色と、標高 50 m ごとの色 */
type Pal = Pal1 & { at: (y: number) => Pal1 };
function palette(t: Terrain | null): Pal {
  const T: Pal1[] = [];
  return { ...paletteAt(t, 2400), at: (y) => { const i = clamp(Math.round(y / 50), 0, 78); return (T[i] ??= paletteAt(t, i * 50)); } };
}

const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** 15 m 格子の 1 つの色 */
/**
 * 雪のある割合（0〜1）。格子 1 つおきの出入りがギザギザに見えないよう、まわりの 8 つとならす。
 * 使う所だけ、32 格子四方ずつ作っておく（雪や地面が変わったら作り直す）
 */
let shT: Terrain | null = null, shRev = -1, shA = new Float32Array(0), shDone = new Uint8Array(0);
function snowAt(t: Terrain, i: number): number {
  const { nx, nz } = t, bw = (nx >> 5) + 1;
  if (shT !== t || shRev !== t.rev) {
    if (shA.length !== nx * nz) { shA = new Float32Array(nx * nz); shDone = new Uint8Array(bw * ((nz >> 5) + 1)); } else shDone.fill(0);
    shT = t; shRev = t.rev;
  }
  const x = i % nx, z = (i - x) / nx, b = (z >> 5) * bw + (x >> 5);
  if (!shDone[b]) {
    shDone[b] = 1;
    const w = [1, 2, 1], dust = whiteOf(t) > 0, s = t.snow, x0 = x & ~31, z0 = z & ~31, x1 = Math.min(nx, x0 + 32), z1 = Math.min(nz, z0 + 32);
    for (let c = z0; c < z1; c++) for (let a = x0; a < x1; a++) {
      let v = 0;
      for (let q = -1; q <= 1; q++) { const r = clamp(c + q, 0, nz - 1) * nx; for (let p = -1; p <= 1; p++) { const sn = s[r + clamp(a + p, 0, nx - 1)]; if (sn > 0.02) v += w[q + 1] * w[p + 1] * smoothstep(0.02, 0.38, sn); } }
      const own = smoothstep(0.02, 0.38, s[c * nx + a]);
      shA[c * nx + a] = Math.max(own * 0.4 + (v / 16) * 0.6, dust ? dustOf(t, c * nx + a) : 0);
    }
  }
  return shA[i];
}

/** 大倉の集落：15 m のます目の中の、畑・庭・草をならした色 */
const villTone = new WeakMap<Terrain, Map<number, { f: [number, number, number]; k: number }>>();
function villageCellTone(t: Terrain, i: number, grass: number[]): [number, number, number] {
  let m = villTone.get(t);
  if (!m) villTone.set(t, (m = new Map()));
  let q = m.get(i);
  if (!q) {
    const v = villageOf(t)!, doy = dayOfYear(t.season.month, t.season.day), x = (i % t.nx) * t.cell, z = Math.floor(i / t.nx) * t.cell, f: [number, number, number] = [0, 0, 0];
    let k = 0, n = 0;
    for (let a = -7; a <= 7; a += V_STEP) for (let b = -7; b <= 7; b += V_STEP) {
      n++;
      const c = cellOf(v, x + a, z + b);
      if (c < 0) continue;
      const tone = v.field[c] >= 0 && v.inside[c] > 0.4 ? fieldTone(v.fields[v.field[c]], doy) : v.yard[c] > 0.4 ? YARD_TONE : null;
      if (tone) { const w = C(...tone); f[0] += w[0]; f[1] += w[1]; f[2] += w[2]; k++; }
    }
    m.set(i, (q = { f: k ? [f[0] / k, f[1] / k, f[2] / k] : f, k: k / n }));
  }
  return [grass[0] + (q.f[0] - grass[0]) * q.k, grass[1] + (q.f[1] - grass[1]) * q.k, grass[2] + (q.f[2] - grass[2]) * q.k];
}

/** out は、雪のない地面の色 3 つと、雪のある割合、雪のいちばん濃い白さ（canopy 1：遠くの森は、木の枝の色が混ざる） */
function cellColor(t: Terrain, pals: Pal, i: number, slope: number, out: number[], canopy = 1) {
  const g = t.ground[i], v = t.veg[i], y = t.h[i], f = t.flags[i], pal = pals.at(y);
  let c: RGB;
  const r = hash(i);
  // 低い山の谷川は幅が数 m。15 m の格子の色だと大きな川に見えるので、細い流れは岸の草の色を混ぜる
  if (g === S.WATER && !t.region.alpine) {
    let n = 0;
    for (const d of [-t.nx - 1, -t.nx, -t.nx + 1, -1, 1, t.nx - 1, t.nx, t.nx + 1]) if (t.ground[i + d] === S.WATER) n++;
    c = n >= 5 ? pal.water : mix3(pal.water, pal.meadow, 0.7);
  } else if (g === S.WATER) c = pal.water;
  else if (f & F.GRAVEL) c = t.kappa && y < 1660 && azusaIn((i % t.nx) * t.cell, Math.floor(i / t.nx) * t.cell) ? KAPPA_GRAVEL : pal.gravel;
  else if (g === S.ROCK) c = (f & F.CLIFF) || slope > 1.4 ? pal.cliff : pal.rock;
  else if (g === S.SCREE) c = t.shrub?.[i] === COVER.BED ? pal.gravel : pal.scree;
  else if (g === S.FOREST) {
    if (v === V.BROAD) {
      c = r > 0.55 ? pal.broad2 : pal.broad;
      // 秋：紅葉の色は木（props.ts）が持つ。地面は落ち葉と下草の色にとどめ、格子ごとにむらを付ける
      // （地面まで紅葉の色に塗ると、涸沢が一面オレンジになった。指示書 18-9）
      if (pal.fallen > 0) c = mix3(c, AUTUMN_FLOOR, (0.5 + 0.3 * r) * pal.fallen);
    } else c = pal.conifer;
  } else if (g === S.HAIMATSU) c = pal.haimatsu;
  else if (g === S.MEADOW) c = v === V.SASA ? pal.sasa : pal.meadow;
  else c = pal.meadow;
  if (t.region.above === 'lava') {
    // 富士山：赤い砂れきの帯と黒い砂れきのむら。草は上へ行くほどまばら（オンタデなど）
    const ix = i % t.nx, iz = Math.floor(i / t.nx), n = 0.5 + 0.5 * t.noiseA(ix / 23, iz / 23), m = 0.5 + 0.5 * t.noiseB(ix / 7, iz / 7);
    if (g === S.SCREE || g === S.ROCK) c = mix3(mix3(c, LAVA_RED, 0.75 * smoothstep(0.55, 0.8, n) * smoothstep(2300, 2900, y)), LAVA_BLACK, Math.max(0.55 * smoothstep(0.5, 0.8, m), 0.6 * smoothstep(2750, 2450, y)));
    else if (g === S.MEADOW && y > 2200) c = mix3(pal.scree, pal.meadow, clamp(0.75 - (y - 2380) / 500 + 0.5 * (m - 0.5), 0.1, 0.8));
  } else if (!t.region.alpine) {
    // 低い山の草地は、草と土と踏み跡の混ざり。建物のまわりは舗装や砂利
    if (g === S.MEADOW && v !== V.SASA) c = mix3(pal.low, LOW_SOIL, 0.12 + 0.4 * hash(i + 4241));
    const town = townMap(t);
    const vx = (i % t.nx) * t.cell, vz = Math.floor(i / t.nx) * t.cell, vk = t.region.id === 'tanzawa' ? villageK(t, vx, vz) : 0;
    if (town && town[i]) c = mix3(c, pal.town, (town[i] / 255) * 0.8 * (1 - vk));
    if (vk > 0 && g !== S.FOREST) c = mix3(c, villageCellTone(t, i, c), vk);
  }
  // 燕岳：白い花こう岩の砂れき
  const gr = g === S.WATER ? 0 : graniteAt(t, (i % t.nx) * t.cell, Math.floor(i / t.nx) * t.cell);
  if (gr > 0) c = t.region.id === 'kisokoma' ? mix3(c, komaTone(t, (i % t.nx) * t.cell, Math.floor(i / t.nx) * t.cell), gr * 0.92) : mix3(c, GRANITE, gr * 0.92);
  // 双六岳の台地：灰色の小石と、まばらな草
  const sg = g === S.WATER ? 0 : sugoStone(t, (i % t.nx) * t.cell, Math.floor(i / t.nx) * t.cell);
  if (sg > 0) c = mix3(c, mix3(SHINGLE, pal.meadow, 0.22), sg * 0.9);
  // 東鎌尾根の三連ハシゴのあたり：赤茶の岩と崩れた斜面（範囲は推定）
  if (t.kappa && (g === S.ROCK || g === S.SCREE)) { const d = Math.hypot(((i % t.nx) * t.cell - 9228) / 95, (Math.floor(i / t.nx) * t.cell - 9560) / 45); if (d < 1.3) c = mix3(c, RUDDY, 0.6 * (1 - smoothstep(0.7, 1.3, d))); }
  // 中央アルプスの冬の稜線：風で雪が飛び、枯れ草と砂れきに、うすい雪が残る（雪は dustOf）（緑の地面にしない。色は推定）
  if (t.region.id === 'kisokoma' && t.season.id === 'winter' && y > 2500 && g !== S.WATER && t.snow[i] < 0.6) c = mix3(pal.scree, c, g === S.HAIMATSU ? 0.22 : 0.3);
  const k = gr > 0.5 ? 0.95 + r * 0.1 : 0.9 + r * 0.2;
  out[0] = c[0] * k; out[1] = c[1] * k; out[2] = c[2] * k;
  // 岩：格子ごとに少し茶色・紫がかった灰色に振る（一色の岩壁にしない）
  if (g === S.ROCK && gr < 0.5) {
    const q = hash(i + 7919);
    if (q < 0.3) { out[0] *= 1.08; out[1] *= 1.0; out[2] *= 0.92; } else if (q > 0.8) { out[0] *= 1.02; out[1] *= 0.96; out[2] *= 1.03; }
  }
  // 雪（色はシェーダーで重ねる）。大きな川は冬も流れていて、うもれない
  out[3] = g === S.WATER && y < (t.region.alpine ? 1750 : 900) ? 0 : snowAt(t, i);
  out[4] = g === S.FOREST ? 1 - canopy * (v === V.BROAD ? 0.2 + 0.25 * pal.leafy : 0.45) : 1;
  // 登山道（遠くからはうっすら）
  const td = t.trailDist[i];
  if (td < 9 && g !== S.WATER) {
    const a = (1 - td / 9) * 0.25;
    out[0] += (pal.trail[0] - out[0]) * a; out[1] += (pal.trail[1] - out[1]) * a; out[2] += (pal.trail[2] - out[2]) * a;
  }
}

/** 河童橋のまわり：澄んだ青緑の水と浅瀬、白っぽい川原の石、石積みの土手、たもとの舗装（色は写真から推定） */
const MUD: RGB = C(126, 108, 80);
/** 橋のまわりの岸の線を、水の多さ（-0.6〜0.7）で動かす。増えた分は川原へ、減った分は川原になる */
const tideShore = (s: Shore | null, tide: number): Shore | null => {
  if (!s || !tide) return s;
  const w = tide < 0 ? Math.min(s.water, 1 - smoothstep(-0.5 + tide * 2.6, 0.5 + tide * 2.6, s.d)) : s.water + Math.min(s.gravel, (1 - smoothstep(-0.5 + tide * 1.8, 0.5 + tide * 1.8, s.d)) * (s.water + s.gravel) - s.water);
  return { ...s, water: Math.max(0, w), gravel: s.gravel + s.water - Math.max(0, w) };
};
const KAPPA_WATER: RGB = C(62, 108, 112), KAPPA_SHALLOW: RGB = C(120, 146, 132), KAPPA_GRAVEL: RGB = C(176, 173, 164), KAPPA_BANK: RGB = C(134, 130, 116), KAPPA_PAVE: RGB = C(158, 152, 142);
/** 大正池・田代池の底（水面は別の面で描くので、ここは水の底の色） */
const BED: RGB = C(150, 142, 118), BED_DEEP: RGB = C(74, 88, 80);
/** 明神池の底：褐色の泥と落ち葉、奥は暗い緑 */
/** 山の池の底・深い所・岸の泥の色 */
const pondCols = new Map<PondTone, [RGB, RGB, RGB]>();
const pondRGB = (p: PondTone) => {
  let c = pondCols.get(p);
  if (!c) { const [r, g, b] = p.bed; pondCols.set(p, (c = [C(r, g, b), C(...p.deep), C(r * 0.72 + 44, g * 0.72 + 42, b * 0.72 + 40)])); }
  return c;
};
const OKU_BED: RGB = C(126, 122, 94), OKU_DEEP: RGB = C(58, 72, 56);
/** 湿原：スゲの枯れ葉、水のしみた泥 */
const SEDGE: RGB = C(150, 142, 88), BOG: RGB = C(74, 82, 50);
/** 富士山の赤い砂れき（スコリア）と黒い砂れき */
const RUDDY: RGB = C(140, 98, 76);
const LAVA_RED: RGB = C(122, 74, 58), LAVA_BLACK: RGB = C(62, 56, 56);
/** 沢の白い石・苔・杉やヒノキの枯れ葉 */
const BED_STONE: RGB = C(148, 144, 133), MOSS: RGB = C(74, 96, 40), NEEDLES: RGB = C(118, 84, 52);
/** 帯の中の、足もとの地面の色（c に重ねる）。k はふちの 5 m ほどでなじませる */
function bandTint(t: Terrain, h: BandHit, x: number, y: number, z: number, open: number, pal: Pal1, c: number[]) {
  const e = h.over + 5 + 4 * t.noiseA(x / 7, z / 7), k = (1 - smoothstep(-2, 2.5, e)) * open, m = 0.5 + 0.5 * t.noiseB(x / 1.7, z / 1.7), lava = t.region.above === 'lava';
  if (k <= 0) return;
  let q: RGB | null = null, w = 0.9;
  switch (h.b.kind) {
    case 'riverbed': q = BED_STONE; break;
    case 'scree': if (!lava) q = BED_STONE; break;
    case 'stony': q = pal.scree; w = 0.85 * smoothstep(-0.15, 0.15, t.noiseA(x / 9 + 7, z / 9)); break;
    case 'clump': if (inClump(x, z, y)) { q = pal.meadow; w = 0.6; } break;
    case 'grass': case 'firebreak': case 'openwood': q = mix3(t.noiseA(x / 11, z / 11) > 0.05 ? pal.sasa : pal.low, LOW_SOIL, 0.25 * m); w = 0.85; break;
  }
  if (q) for (let i = 0; i < 3; i++) c[i] += (q[i] * (0.86 + 0.26 * m) - c[i]) * k * w;
}
/** 秋の林の地面（落ち葉と下草） */
const AUTUMN_FLOOR: RGB = C(98, 96, 60);
/** 低い山の草地の土と草の色 */
const LOW_SOIL: RGB = C(138, 118, 88);
/** 燕岳の花こう岩の白い砂れき */
const GRANITE: RGB = C(200, 190, 171);
/** 中央アルプスの稜線の砂：白っぽい灰色の花こう岩の砂れき。木曽駒ヶ岳の山頂のまわりだけ、黄土色が残る（空中写真と記録の写真） */
const KOMA_SAND: RGB = C(192, 184, 168), KOMA_TOP: RGB = C(190, 170, 138), KOMA_FROZEN: RGB = C(190, 188, 184);
/** 冬は凍って霜をかぶり、白っぽくなる（推定） */
const komaTone = (t: Terrain, x: number, z: number): RGB => {
  if (t.season.id === 'winter') return KOMA_FROZEN;
  const d = Math.hypot(x - (137.80445 - t.meta.lonW) * t.meta.mLon, z - (t.meta.latN - 35.78955) * t.meta.mLat);
  return d < 95 ? mix3(KOMA_TOP, KOMA_SAND, smoothstep(38, 90, d)) : KOMA_SAND;
};
/** 双六岳の台地の、灰色の小石 */
const SHINGLE: RGB = C(150, 144, 133);
/** 宝剣岳の岩場の足もと */
const CRAG: RGB = C(150, 147, 139);
/** 踏まれた砂れき（花こう岩・砂利）の色 */
const BARE = C(174, 166, 150);
/** 前庭の色：BARE に掛ける（暗めで、少し土の色） */
const YARD = [0.8, 0.76, 0.7];

const mix3 = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

function cellSlope(t: Terrain, ix: number, iz: number, s = 1) {
  const { nx, nz, h, cell } = t;
  const x0 = Math.max(0, ix - s), x1 = Math.min(nx - 1, ix + s), z0 = Math.max(0, iz - s), z1 = Math.min(nz - 1, iz + s);
  const gx = (h[iz * nx + x1] - h[iz * nx + x0]) / ((x1 - x0) * cell);
  const gz = (h[z1 * nx + ix] - h[z0 * nx + ix]) / ((z1 - z0) * cell);
  return [gx, gz];
}

// ---------------------------------------------------------------- 広い地形（区画ごとの LOD）

interface Chunk {
  cx: number;
  cz: number;
  mesh: THREE.Mesh;
  step: number;
  cache: Map<number, THREE.BufferGeometry>;
  center: THREE.Vector3;
  radius: number;
}

export interface Ground {
  group: THREE.Group;
  /** 足もとの四角（近景）の中心 */
  nearCenter: THREE.Vector2;
  /** 足もとの四角の外側だけを描くための穴 */
  holeCore: { value: THREE.Vector4 };
  /** 近景の四角の範囲（木などを近景・遠景に分ける） */
  inNear(x: number, z: number, m?: number): boolean;
  /** 描いている足もとの地面の高さ（3 m 格子の三角形の上。人の足を地面に合わせる） */
  surfaceY(x: number, z: number): number;
  setTerrain(t: Terrain): void;
  /** 毎フレーム：区画の細かさを選び、足もとを付け替える */
  update(camPos: THREE.Vector3, px: number, pz: number, force?: boolean): boolean;
  /** 崩落でくぼんだときなど、足もとを作り直す */
  refreshNear(): void;
  setRings(r: Rings): void;
  /** 地図の端の外の地面の高さ（中なら、もとの地形の高さ） */
  outY(x: number, z: number): number;
  /** 区画の細かさ（1 = 標準、小さいほど粗い） */
  setDetail(k: number): void;
  dispose(): void;
}

export function createGround(): Ground {
  const group = new THREE.Group();
  const holeCore = { value: new THREE.Vector4(1, 1, 0, 0) };
  const holeRing = { value: new THREE.Vector4() };
  const holeMid = { value: new THREE.Vector4() };
  const holeFar = { value: new THREE.Vector4() };
  const coreMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'core', curv: true, hole: holeCore, detail: true, land: true, snow: true, wet: 0.64 });
  // 槍の穂先の細かい地面（0.75 m 格子）を描いている間は、足もとの 3 m 格子をその範囲だけ抜く
  const holeFine = { value: new THREE.Vector4(1, 1, 0, 0) };
  const nearMat = patchMaterial(closeGround(new THREE.MeshLambertMaterial({ vertexColors: true }), true), { key: 'near', detail: true, land: true, hole: holeFine, snow: true, wet: 0.64, litter: true });
  // 割れた岩の面がわかるよう、面ごとに陰をつける
  const fineMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), { key: 'fine', detail: true, rock: true, snow: true, wet: 0.7 });
  const ringMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'ring', curv: true, hole: holeRing, detail: true });
  const midMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'mid', curv: true, hole: holeMid });
  const farMat = patchMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'far', curv: true, hole: holeFar });

  let t: Terrain | null = null;
  let pal: Pal = palette(null);
  let chunks: Chunk[] = [];
  const nearCenter = new THREE.Vector2(-1e9, -1e9);
  let nearMesh: THREE.Mesh | null = null;
  /** 登山道の平場：道のかかるマスだけを細かくした面 */
  let treadMesh: THREE.Mesh | null = null, tread: TreadCut | null = null;
  let nearRev = -1, nearIdx = new Uint32Array(0);
  let fineMesh: THREE.Mesh | null = null;
  let fineKey = '';
  let fineOn = false;
  let fineStep = 1;
  let fineGrid: { I: number[]; J: number[]; ci: Int32Array; cj: Int32Array; mi: number } | null = null;

  // ---- 区画

  function chunkGeo(ch: Chunk, step: number): THREE.BufferGeometry {
    const tt = t!;
    const { nx, nz, cell, h } = tt;
    const ix0 = ch.cx * CH, iz0 = ch.cz * CH;
    const cw = Math.min(CH, nx - 1 - ix0), chh = Math.min(CH, nz - 1 - iz0);
    const xs: number[] = [], zs: number[] = [];
    for (let k = 0; k < cw; k += step) xs.push(ix0 + k);
    xs.push(ix0 + cw);
    for (let k = 0; k < chh; k += step) zs.push(iz0 + k);
    zs.push(iz0 + chh);
    // 外周にもう 1 列（スカート：段差の隙間を隠すため下へ垂らす）
    const W = xs.length + 2, Hh = zs.length + 2;
    const pos = new Float32Array(W * Hh * 3), nor = new Float32Array(W * Hh * 3), col = new Float32Array(W * Hh * 3), snw = new Float32Array(W * Hh * 2);
    const tmp = [0, 0, 0, 0, 0];
    const skirt = 6 + step * 6;
    for (let j = 0; j < Hh; j++) {
      const jj = clamp(j - 1, 0, zs.length - 1), iz = zs[jj];
      for (let i = 0; i < W; i++) {
        const ii = clamp(i - 1, 0, xs.length - 1), ix = xs[ii];
        const k = iz * nx + ix, o = (j * W + i) * 3;
        const edge = i === 0 || j === 0 || i === W - 1 || j === Hh - 1;
        pos[o] = ix * cell; pos[o + 1] = h[k] - (edge ? skirt : 0); pos[o + 2] = iz * cell;
        const [gx, gz] = cellSlope(tt, ix, iz, Math.max(1, step >> 1));
        const nl = Math.hypot(gx, 1, gz);
        nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
        cellColor(tt, pal, k, Math.hypot(gx, gz), tmp);
        col[o] = tmp[0]; col[o + 1] = tmp[1]; col[o + 2] = tmp[2];
        snw[(j * W + i) * 2] = tt.kappa && tt.flags[k] & F.WATER && tt.h[k] < 1700 && tmp[3] < 0.3 ? -0.8 : tmp[3]; snw[(j * W + i) * 2 + 1] = tmp[4];
      }
    }
    const idx = new Uint32Array((W - 1) * (Hh - 1) * 6);
    let q = 0;
    for (let j = 0; j < Hh - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSnow', new THREE.BufferAttribute(snw, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  function setTerrain(nt: Terrain) {
    for (const ch of chunks) { group.remove(ch.mesh); for (const g of ch.cache.values()) g.dispose(); }
    chunks = [];
    t = nt;
    pal = palette(nt);
    landTexture(nt);
    U.uSnowC.value.set(...pal.snow);
    const sd = dayOfYear(nt.season.month, nt.season.day);
    U.uSnowDirt.value = sd > 280 ? 0 : smoothstep(115, 185, sd);
    U.uSnowStick.value = sd > 280 ? smoothstep(320, 350, sd) : 1 - smoothstep(75, 125, sd);
    const ncx = Math.ceil((nt.nx - 1) / CH), ncz = Math.ceil((nt.nz - 1) / CH);
    for (let cz = 0; cz < ncz; cz++) for (let cx = 0; cx < ncx; cx++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), coreMat);
      mesh.layers.set(LAYER_FAR);
      mesh.matrixAutoUpdate = false;
      const x0 = cx * CH * nt.cell, z0 = cz * CH * nt.cell, size = CH * nt.cell;
      let ymin = 1e9, ymax = -1e9;
      for (let iz = cz * CH; iz <= Math.min(nt.nz - 1, (cz + 1) * CH); iz += 8) for (let ix = cx * CH; ix <= Math.min(nt.nx - 1, (cx + 1) * CH); ix += 8) {
        const y = nt.h[iz * nt.nx + ix];
        ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      }
      const ch: Chunk = {
        cx, cz, mesh, step: 0, cache: new Map(),
        center: new THREE.Vector3(x0 + size / 2, (ymin + ymax) / 2, z0 + size / 2),
        radius: Math.hypot(size / 2, size / 2, (ymax - ymin) / 2),
      };
      chunks.push(ch);
      group.add(mesh);
    }
    const W = nt.width, D = nt.depth;
    holeRing.value.set(2 - APRON, 2 - APRON, W + APRON - 2, D + APRON - 2);
    nearCenter.set(-1e9, -1e9);
    nearRev = -1;
  }

  // 画質が低いほど、近くから粗くする
  let lodK = 1;
  function pickStep(d: number) {
    d /= lodK;
    return d < 1700 ? 1 : d < 4200 ? 2 : d < 9000 ? 4 : 8;
  }

  // ---- 足もと（近景）

  function buildNear(px: number, pz: number) {
    const tt = t!;
    const cx = Math.round(px / 48) * 48, cz = Math.round(pz / 48) * 48;
    nearCenter.set(cx, cz);
    const N = NEAR_N + 1;
    if (!nearMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * N * 3), 3));
      g.setAttribute('aSnow', new THREE.BufferAttribute(new Float32Array(N * N * 2), 2));
      g.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(N * N * 4), 4));
      const idx = new Uint32Array(NEAR_N * NEAR_N * 6);
      let q = 0;
      for (let j = 0; j < NEAR_N; j++) for (let i = 0; i < NEAR_N; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        // 対角線の向きを交互に（格子模様を目立たせない）
        if ((i + j) & 1) { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
        else { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
      }
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      nearIdx = idx.slice();
      nearMesh = new THREE.Mesh(g, nearMat);
      nearMesh.layers.set(LAYER_NEAR);
      nearMesh.receiveShadow = true;
      group.add(nearMesh);
    }
    const g = nearMesh.geometry;
    const pos = g.attributes.position.array as Float32Array;
    const nor = g.attributes.normal.array as Float32Array;
    const col = g.attributes.color.array as Float32Array, snw = g.attributes.aSnow.array as Float32Array;
    const x0 = cx - NEAR_H, z0 = cz - NEAR_H;
    const hs = new Float32Array(N * N);
    const hasCr = tt.craters.length > 0;
    for (let j = 0; j < N; j++) {
      const z = z0 + j * NEAR_CELL;
      for (let i = 0; i < N; i++) {
        const x = x0 + i * NEAR_CELL;
        // 端では細かな凹凸を消して、外側の地形とつなぐ
        const e = Math.min(i, j, N - 1 - i, N - 1 - j);
        const fade = smoothstep(0, 10, e);
        const out = x < 0 || z < 0 || x > tt.width || z > tt.depth;
        let y = out ? outY(x, z) : heightBase(tt, x, z) + detailAt(tt, x, z) * fade * smoothstep(0, 20, Math.min(x, z, tt.width - x, tt.depth - z));
        if (hasCr) for (const c of tt.craters) {
          const dx = x - c.x, dz = z - c.z, q = dx * dx + dz * dz;
          if (q < c.r * c.r) y -= c.depth * (1 - q / (c.r * c.r));
        }
        hs[j * N + i] = y;
        const o = (j * N + i) * 3;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      }
    }
    // 梓川：水の多い季節は川原へ広がり、少ない冬は細くなる。大雨のあとは茶色
    const lit = g.attributes.aLit.array as Float32Array, litF = litterField(tt);
    const tide = clamp((flowNow(tt.water) - 1) * (tt.water.base < 1 ? 1 : 0.7), -0.6, 0.7), mud = 0.65 * tt.water.rain;
    const tmp = [0, 0, 0, 0, 0], acc = [0, 0, 0], vill = tt.region.id === 'tanzawa' ? villageOf(tt) : null, villDoy = dayOfYear(tt.season.month, tt.season.day);
    const { nx, cell } = tt;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, o = k * 3;
      const hl = hs[j * N + Math.max(0, i - 1)], hr = hs[j * N + Math.min(N - 1, i + 1)];
      const hu = hs[Math.max(0, j - 1) * N + i], hd = hs[Math.min(N - 1, j + 1) * N + i];
      const gx = (hr - hl) / (2 * NEAR_CELL), gz = (hd - hu) / (2 * NEAR_CELL);
      const nl = Math.hypot(gx, 1, gz);
      nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
      // 15 m 格子の色を 4 つ混ぜる
      const fx = clamp(pos[o] / cell, 0, tt.nx - 1.001), fz = clamp(pos[o + 2] / cell, 0, tt.nz - 1.001);
      const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
      acc[0] = acc[1] = acc[2] = 0;
      const ww = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      const ks = [iz * nx + ix, iz * nx + ix + 1, (iz + 1) * nx + ix, (iz + 1) * nx + ix + 1];
      const sl = Math.hypot(gx, gz);
      // 木を 1 本ずつ描く足もとでは、森の雪も白いまま。四角の外側へ向かって、遠くの森の色へ
      const dc = Math.max(Math.abs(pos[o] - cx), Math.abs(pos[o + 2] - cz)), canopy = smoothstep(NEAR_H * 0.6, NEAR_H * 0.97, dc);
      let sa = 0, sb = 0;
      for (let q = 0; q < 4; q++) {
        cellColor(tt, pal, ks[q], sl, tmp, canopy);
        acc[0] += tmp[0] * ww[q]; acc[1] += tmp[1] * ww[q]; acc[2] += tmp[2] * ww[q]; sa += tmp[3] * ww[q]; sb += tmp[4] * ww[q];
      }
      // 森の中の地面：木の下は暗い苔と落ち葉の色（上から見た樹冠の色のままだと、歩くと明るい芝生に見えた）。
      // 遠い地面（樹冠の色）とつながるよう、足もとの四角の外側へ向かって薄める
      let fw = 0;
      for (let q = 0; q < 4; q++) if (tt.ground[ks[q]] === S.FOREST && tt.snow[ks[q]] < 0.3) fw += ww[q];
      if (fw > 0) {
        const mott = 0.5 + 0.5 * tt.noiseA(pos[o] / 6.1, pos[o + 2] / 6.1);
        const kf = fw * (0.62 + 0.3 * mott) * (1 - smoothstep(NEAR_H * 0.45, NEAR_H * 0.9, dc));
        const pf = pal.at(tt.h[ks[0]]), fk = floorKind(tt, ks[(u > 0.5 ? 1 : 0) + (v > 0.5 ? 2 : 0)]);
        // 亜高山の針葉樹の林は、苔の緑が 4 割ほど。植林は茶色い枯れ葉
        let fc = tt.region.alpine ? pf.moss : pf.floor;
        if (fk === 'moss') fc = mix3(fc, MOSS, 0.75 * smoothstep(0.05, 0.3, tt.noiseA(pos[o] / 8.7 + 31, pos[o + 2] / 8.7)));
        else if (fk === 'plant') fc = mix3(fc, NEEDLES, 0.5);
        const lit = 0.85 + 0.3 * (0.5 + 0.5 * tt.noiseB(pos[o] / 2.3, pos[o + 2] / 2.3));
        acc[0] += (fc[0] * lit - acc[0]) * kf; acc[1] += (fc[1] * lit - acc[1]) * kf; acc[2] += (fc[2] * lit - acc[2]) * kf;
      }
      // 大倉の集落：ます目のならした色でなく、草の上に、畑と庭の形を細かく出す
      const vk = vill && fw < 0.99 ? villageK(tt, pos[o], pos[o + 2]) * (1 - fw) : 0;
      if (vk > 0) {
        const c = cellOf(vill!, pos[o], pos[o + 2]), mm = 0.5 + 0.5 * tt.noiseA(pos[o] / 9.3, pos[o + 2] / 9.3), gr = mix3(pal.at(tt.h[ks[0]]).low, LOW_SOIL, 0.1 + 0.28 * mm), fd = vill!.field[c], tone = fd >= 0 && vill!.inside[c] > 0.5 ? fieldTone(vill!.fields[fd], villDoy) : null, w = tone ? C(...tone) : vill!.yard[c] > 0.5 ? C(...YARD_TONE) : gr, l1 = 0.94 + 0.12 * tt.noiseB(pos[o] / 3.3, pos[o + 2] / 3.3);
        for (let q = 0; q < 3; q++) acc[q] += (w[q] * l1 - acc[q]) * vk;
      }
      // 小屋の前庭・砂利のヘリポート：草の生えない砂れき
      const open = 1 - smoothstep(0.08, 0.3, tt.snow[ks[0]] * ww[0] + tt.snow[ks[1]] * ww[1] + tt.snow[ks[2]] * ww[2] + tt.snow[ks[3]] * ww[3]); // 雪の下は塗らない
      const bk = open > 0 ? bareAt(tt, pos[o], pos[o + 2]) * open : 0;
      // 高い所の小屋の前庭とテント場：踏み固められた、少し土の混じる砂れき
      const yk = open <= 0 || !tt.region.alpine || pos[o + 1] < 2100 ? 0 : yardAt(tt, pos[o], pos[o + 2]) * open;
      if (yk > bk) for (let q = 0; q < 3; q++) acc[q] += (BARE[q] * YARD[q] * (0.88 + 0.2 * tt.noiseB(pos[o] / 3.1, pos[o + 2] / 3.1)) - acc[q]) * yk * 0.85;
      if (bk > 0) for (let q = 0; q < 3; q++) acc[q] += (BARE[q] * (0.92 + 0.12 * tt.noiseB(pos[o] / 3.1, pos[o + 2] / 3.1)) - acc[q]) * bk * 0.9;
      // 道に沿った植生の帯：ふちは 15 m のます目でなく、道からの距離で決めて少しゆらす
      const bh = open > 0 ? bandAt(tt, pos[o], pos[o + 2], 5) : null;
      if (bh && bh.over <= 0) bandTint(tt, bh, pos[o], pos[o + 1], pos[o + 2], open, pal.at(pos[o + 1]), acc);
      // 青ガレ・Sガレ：白っぽい角ばった石の斜面。石の影で、細かくまだらに
      const gk = open > 0 ? gareAt(tt, pos[o], pos[o + 2]) * open : 0;
      if (gk > 0) for (let q = 0; q < 3; q++) acc[q] += (BARE[q] * (0.93 + 0.2 * tt.noiseB(pos[o] / 1.3, pos[o + 2] / 1.3)) - acc[q]) * gk * 0.92;
      // 短い橋の下の沢の底と、くずれた鞍部
      const st = open <= 0 || !tt.spans.length ? 0 : spanStony(tt.spans, pos[o], pos[o + 2]) * open;
      if (st > 0) for (let q = 0; q < 3; q++) acc[q] += (BARE[q] * (0.8 + 0.2 * tt.noiseB(pos[o] / 2.6, pos[o + 2] / 2.6)) - acc[q]) * st * 0.85;
      // 燕岳：格子の色を混ぜるだけだとハイマツの島のふちがぼやけるので、足もとは細かく決める
      const gr = open > 0 ? graniteAt(tt, pos[o], pos[o + 2]) * open : 0, sand = gr > 0 && tt.region.id === 'kisokoma' ? komaTone(tt, pos[o], pos[o + 2]) : GRANITE;
      if (gr > 0) for (let q = 0; q < 3; q++) acc[q] += (sand[q] * (0.96 + 0.07 * tt.noiseB(pos[o] / 2.7, pos[o + 2] / 2.7)) - acc[q]) * smoothstep(0.3, 0.6, gr) * 0.9;
      // 鎖場の道の足もとは、土でなく灰色の岩
      const cg = open > 0 ? hokenRockAt(tt, pos[o], pos[o + 2]) * open : 0;
      if (cg > 0) { const k1 = 0.86 + 0.2 * tt.noiseB(pos[o] / 1.4, pos[o + 2] / 1.4) + 0.1 * tt.noiseA(pos[o] / 5, pos[o + 2] / 5); for (let q = 0; q < 3; q++) acc[q] += (CRAG[q] * k1 - acc[q]) * 0.85 * cg; }
      const sg = open > 0 ? sugoStone(tt, pos[o], pos[o + 2]) * open : 0;
      if (sg > 0) { const tf = 0.07 + 0.65 * sugoTuft(tt, pos[o], pos[o + 2]), gc = pal.at(pos[o + 1]).meadow, k1 = 0.93 + 0.13 * tt.noiseB(pos[o] / 2.1, pos[o + 2] / 2.1); for (let q = 0; q < 3; q++) acc[q] += (SHINGLE[q] * k1 * (1 - tf) + gc[q] * tf - acc[q]) * smoothstep(0.3, 0.6, sg) * 0.92; }
      // 河童橋・明神橋のまわり：岸の線は 15 m 格子より細かく決める（水・川原の白い石・石積みの土手・岸の草）
      const pnd = tt.ponds ? pondShore(tt.ponds, pos[o], pos[o + 2]) : null, oku = !pnd && tt.kappa ? okuShore(pos[o], pos[o + 2]) : null, tai = pnd ?? oku ?? (tt.kappa ? taishoShore(pos[o], pos[o + 2]) : null), pc = pnd ? pondRGB(pnd.tone) : null, bed = pc ? pc[0] : oku ? OKU_BED : BED, deep = pc ? pc[1] : oku ? OKU_DEEP : BED_DEEP, beach = pc ? pc[2] : KAPPA_GRAVEL, near = tt.kappa && !tai ? kappaShore(pos[o], pos[o + 2]) ?? myoShore(pos[o], pos[o + 2]) ?? yokShore(pos[o], pos[o + 2]) ?? shiShore(pos[o], pos[o + 2]) ?? tasShore(pos[o], pos[o + 2]) : null;
      let riv = 0;
      // 梓川のほかの所は、測量と空中写真から読んだ 5 m 間隔の形。橋のまわりの細かい線は、その上に重ねる
      for (const sh of tai || !tt.kappa ? [tai] : [near && near.k > 0.98 ? null : azusaShore(pos[o], pos[o + 2], 1 - tasEdge(pos[o], pos[o + 2]), tide * 0.3), near && !tai ? tideShore(near, tide) : near]) if (sh) {
        const land = 1 - sh.water - sh.gravel - sh.bank, pv = Math.max(kappaPaved(pos[o], pos[o + 2]), myoPaved(pos[o], pos[o + 2]), yokPaved(pos[o], pos[o + 2])) * land;
        const m1 = 0.5 + 0.5 * tt.noiseB(pos[o] / 3.7, pos[o + 2] / 3.7), shal = 1 - smoothstep(0.5, 6, -sh.d);
        for (let q = 0; q < 3; q++) {
          const wat = tai ? (bed[q] + (deep[q] - bed[q]) * smoothstep(pnd ? 0.05 : 0.2, pnd ? 0.75 : 1.8, tai.bed)) * (0.82 + 0.3 * m1) : (KAPPA_WATER[q] + (KAPPA_SHALLOW[q] - KAPPA_WATER[q]) * shal * (0.6 + 0.4 * m1)) * (1 - mud) + MUD[q] * (0.85 + 0.3 * m1) * mud;
          const dry = (sh.gravel * beach[q] * (0.9 + 0.16 * m1) + sh.bank * KAPPA_BANK[q] * (0.85 + 0.25 * m1) + (land - pv) * (pal.at(1500).meadow[q] * (sh.lawn ?? 0.8) + acc[q] * (1 - (sh.lawn ?? 0.8))) + pv * KAPPA_PAVE[q] * (0.96 + 0.08 * m1)) / Math.max(1e-3, 1 - sh.water);
          const c = (sh.water * wat + (1 - sh.water) * dry) * (1 - 0.42 * (pnd?.wet ?? 0));
          acc[q] += (c - acc[q]) * sh.k;
        }
        // 水の上に雪は積もらない
        riv += (sh.water - riv) * sh.k;
        sa += ((1 - smoothstep(0.35, 0.65, sh.water)) * smoothstep(0.02, 0.38, tt.snow[iz * nx + ix]) - sa) * sh.k;
      }
      // 田代湿原：スゲの枯れ葉のまじる所と、水のしみた暗い所のまだら
      if (tt.kappa && inMarsh(pos[o], pos[o + 2])) {
        const m = tt.noiseA(pos[o] / 11, pos[o + 2] / 11), w = tt.noiseB(pos[o] / 6.3 + 5, pos[o + 2] / 6.3), sn = 1 - smoothstep(0.1, 0.4, tt.snow[iz * nx + ix]);
        const dry = 0.55 * smoothstep(-0.2, 0.7, m) * sn, wet = 0.5 * smoothstep(0.25, 0.7, w) * sn;
        for (let q = 0; q < 3; q++) acc[q] = (acc[q] + (SEDGE[q] - acc[q]) * dry) * (1 - wet) + BOG[q] * wet;
      }
      if (litF) { const [b, c] = litF(pos[o], pos[o + 2]), q = (1 - riv) * (1 - smoothstep(0.02, 0.2, sa)); lit[k * 4] = b * q; lit[k * 4 + 1] = c * q; } else lit[k * 4] = lit[k * 4 + 1] = 0;
      lit[k * 4 + 3] = ks.reduce((a, c, q) => a + (tt.ground[c] === S.FOREST ? ww[q] : 0), 0);
      snw[k * 2] = riv > 0.01 ? sa * (1 - riv) - 0.8 * riv : sa; snw[k * 2 + 1] = sb;
      // 急なところは岩が出る
      const rk = smoothstep(0.9, 1.5, sl) * 0.6 * (1 - gr * 0.8);
      col[o] = acc[0] + (pal.rock[0] - acc[0]) * rk;
      col[o + 1] = acc[1] + (pal.rock[1] - acc[1]) * rk;
      col[o + 2] = acc[2] + (pal.rock[2] - acc[2]) * rk;
      // 岩壁のまだら（明るい面・暗い割れ目）
      if (sl > 0.8) {
        const m = 1 + smoothstep(0.8, 1.3, sl) * (0.34 * tt.noiseA(pos[o] / 4.3, pos[o + 2] / 4.3) + 0.14 * tt.noiseB(pos[o] / 1.7, pos[o + 2] / 1.7));
        col[o] *= m; col[o + 1] *= m; col[o + 2] *= m;
      }
    }
    buildTread(tt, x0, z0, hs, g);
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.aSnow.needsUpdate = true;
    g.attributes.aLit.needsUpdate = true;
    g.computeBoundingSphere();
    const m = 2;
    holeCore.value.set(cx - NEAR_H + m, cz - NEAR_H + m, cx + NEAR_H - m, cz + NEAR_H - m);
    nearRev = tt.rev;
    // 槍の穂先：細かい格子がまるごと足もとの四角に入るときだけ、細かい地面で描く
    const P = tt.patch;
    const inN = (x: number, z: number) => Math.abs(x - cx) < NEAR_H - 6 && Math.abs(z - cz) < NEAR_H - 6;
    fineOn = !!P && inN(P.x0, P.z0) && inN(P.x1, P.z1);
    if (fineOn) {
      buildFine(tt);
      holeFine.value.set(P!.x0, P!.z0, P!.x1, P!.z1);
    } else holeFine.value.set(1, 1, 0, 0);
    if (fineMesh) fineMesh.visible = fineOn;
  }

  /** 登山道の平場：道のかかるマスを細かい面に替える（足もとの格子からは、そのマスの三角形を抜く） */
  function buildTread(tt: Terrain, x0: number, z0: number, hs: Float32Array, g: THREE.BufferGeometry) {
    const N = NEAR_N + 1, V1 = SUB + 1, idx = g.index!, ia = idx.array as Uint32Array;
    for (const c of tread?.cells ?? []) ia.set(nearIdx.subarray(c * 6, c * 6 + 6), c * 6);
    tread = cutTread(tt, x0, z0, NEAR_CELL, NEAR_N, hs, lodK < 0.9 ? 130 : TREAD_R, lodK < 0.9 ? 80 : ROAD_R);
    idx.needsUpdate = true;
    if (treadMesh) treadMesh.visible = !!tread;
    if (!tread) return;
    const { cells, cell, y, d, e, u: ua, v: va } = tread, M = cells.length, VC = V1 * V1;
    const nor0 = g.attributes.normal.array as Float32Array, col0 = g.attributes.color.array as Float32Array, snw0 = g.attributes.aSnow.array as Float32Array, lit0 = g.attributes.aLit.array as Float32Array;
    const pos = new Float32Array(M * VC * 3), nor = new Float32Array(M * VC * 3), col = new Float32Array(M * VC * 3), snw = new Float32Array(M * VC * 2), lit = new Float32Array(M * VC * 4), ix = new Uint32Array(M * SUB * SUB * 6);
    const h = NEAR_CELL / SUB, soil = pal.trail, W = new Float64Array(4), K = new Int32Array(4);
    let q = 0;
    for (let c = 0; c < M; c++) {
      const key = cells[c], i = key % NEAR_N, j = (key / NEAR_N) | 0, k0 = j * N + i, odd = (i + j) & 1;
      ia.fill(k0, key * 6, key * 6 + 6);
      K[0] = k0; K[1] = k0 + 1; K[2] = k0 + N; K[3] = k0 + N + 1;
      // 隣のマスまで続けて引く、もとの地面との差（陰影をマスの境目でつなぐ）
      const dAt = (a: number, b: number) => {
        const di = a < 0 ? -1 : a > SUB ? 1 : 0, dj = b < 0 ? -1 : b > SUB ? 1 : 0, n = di || dj ? cell[(j + dj) * NEAR_N + i + di] : c;
        return n < 0 ? 0 : d[n * VC + (b - dj * SUB) * V1 + a - di * SUB];
      };
      const gi = clamp(Math.round((z0 + (j + 0.5) * NEAR_CELL) / tt.cell), 0, tt.nz - 1) * tt.nx + clamp(Math.round((x0 + (i + 0.5) * NEAR_CELL) / tt.cell), 0, tt.nx - 1);
      const wood = tt.ground[gi] === S.FOREST, bare = tt.ground[gi] === S.ROCK || tt.ground[gi] === S.SCREE || (tt.flags[gi] & F.GRAVEL) !== 0, wet = 1 - smoothstep(0.05, 0.3, tt.snow[gi]);
      for (let b = 0; b < V1; b++) for (let a = 0; a < V1; a++) {
        const v = c * VC + b * V1 + a, o = v * 3, u = ua[v] / SUB, w = va[v] / SUB, x = x0 + (i + u) * NEAR_CELL, z = z0 + (j + w) * NEAR_CELL;
        pos[o] = x; pos[o + 1] = y[v]; pos[o + 2] = z;
        // もとの格子の向きと色（三角形の上で補間）
        if (odd) { if (u + w < 1) { W[0] = 1 - u - w; W[1] = u; W[2] = w; W[3] = 0; } else { W[0] = 0; W[1] = 1 - w; W[2] = 1 - u; W[3] = u + w - 1; } }
        else if (w > u) { W[0] = 1 - w; W[1] = 0; W[2] = w - u; W[3] = u; } else { W[0] = 1 - u; W[1] = u - w; W[2] = 0; W[3] = w; }
        let nx = 0, ny = 0, nz = 0, cr = 0, cg = 0, cb = 0, sa = 0, sb0 = 0, l0 = 0, l1 = 0, l3 = 0;
        for (let s = 0; s < 4; s++) { const p = K[s] * 3, f = W[s]; nx += nor0[p] * f; ny += nor0[p + 1] * f; nz += nor0[p + 2] * f; cr += col0[p] * f; cg += col0[p + 1] * f; cb += col0[p + 2] * f; sa += snw0[K[s] * 2] * f; sb0 += snw0[K[s] * 2 + 1] * f; const q4 = K[s] * 4; l0 += lit0[q4] * f; l1 += lit0[q4 + 1] * f; l3 += lit0[q4 + 3] * f; }
        snw[v * 2] = sa; snw[v * 2 + 1] = sb0;
        const gx = -nx / ny + (dAt(a + 1, b) - dAt(a - 1, b)) / (2 * h), gz = -nz / ny + (dAt(a, b + 1) - dAt(a, b - 1)) / (2 * h), l = Math.hypot(gx, 1, gz);
        nor[o] = -gx / l; nor[o + 1] = 1 / l; nor[o + 2] = -gz / l;
        // 削った面には土（森は湿った暗い土、岩と砂れきの所はそのままの色を少し暗く）、盛った側はうっすら
        const m = 0.8 + 0.4 * (0.5 + 0.5 * tt.noiseB(x / 1.1, z / 1.1)), cut = smoothstep(0.05, 0.3, -d[v]), fill = 0.45 * smoothstep(0.05, 0.25, d[v]), tr = e[v] === 0 && d[v] !== 0 ? 0.6 : 0;
        const f = Math.max(cut * 0.8, fill, tr) * wet, sk = (wood ? 0.36 : 0.42) * m;
        const sr = bare ? cr * 0.82 * m : soil[0] * sk, sg = bare ? cg * 0.8 * m : soil[1] * sk, sb = bare ? cb * 0.78 * m : soil[2] * sk;
        col[o] = cr + (sr - cr) * f; col[o + 1] = cg + (sg - cg) * f; col[o + 2] = cb + (sb - cb) * f;
        // 人の歩く真ん中は、落ち葉が少ない。削った土には霜柱が立つ
        lit[v * 4] = l0 * (1 - 0.35 * f); lit[v * 4 + 1] = l1 * (1 - 0.35 * f); lit[v * 4 + 2] = bare ? 0 : Math.min(1, f * 1.3); lit[v * 4 + 3] = l3;
        if (a === SUB || b === SUB) continue;
        const A = v, B = v + 1, C2 = v + V1, D = v + V1 + 1;
        if ((a + b) & 1) { ix[q++] = A; ix[q++] = C2; ix[q++] = B; ix[q++] = B; ix[q++] = C2; ix[q++] = D; } else { ix[q++] = A; ix[q++] = C2; ix[q++] = D; ix[q++] = A; ix[q++] = D; ix[q++] = B; }
      }
    }
    treadMesh?.geometry.dispose();
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setAttribute('aSnow', new THREE.BufferAttribute(snw, 2));
    tg.setAttribute('aLit', new THREE.BufferAttribute(lit, 4));
    tg.setIndex(new THREE.BufferAttribute(ix, 1));
    tg.computeBoundingSphere();
    if (!treadMesh) {
      treadMesh = new THREE.Mesh(tg, nearMat);
      treadMesh.layers.set(LAYER_NEAR);
      treadMesh.receiveShadow = true;
      treadMesh.userData.tread = true;
      group.add(treadMesh);
    } else treadMesh.geometry = tg;
  }

  /** 槍の穂先の細かい地面。ふちは足もとの 3 m 格子の辺にぴったり合わせる */
  function buildFine(tt: Terrain) {
    const P = tt.patch!;
    const key = `${tt.rev}:${tt.season.id}:${fineStep}:${P.x0}:${P.z0}:${tt.craters.length}`;
    if (fineMesh && key === fineKey) return;
    fineKey = key;
    // 格子の点（細かい格子の番号）。粗く描くとき（fineStep 2）も、道（ハシゴ・鎖の岩棚）のまわりは細かい格子のまま描く。
    // 1.5 m ごとにすると、幅 1 m ほどの岩棚や段の上を三角形が 1 m も覆って、人が岩に埋まって見える
    const st = fineStep;
    const lines = (lo: number, hi: number) => {
      const out: number[] = [];
      for (let q = 0; q < P.n; q++) if (st === 1 || q % 2 === 0 || (q >= lo && q <= hi) || q === P.n - 1) out.push(q);
      return out;
    };
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const R of tt.yari?.routes ?? []) for (const q of R.pts) { bx0 = Math.min(bx0, q.x); bx1 = Math.max(bx1, q.x); bz0 = Math.min(bz0, q.z); bz1 = Math.max(bz1, q.z); }
    const MG = 10, toI = (v: number, o: number) => clamp(Math.round((v - o) / P.cell), 2, P.n - 3);
    const I = lines(toI(bx0 - MG, P.x0), toI(bx1 + MG, P.x0)), J = lines(toI(bz0 - MG, P.z0), toI(bz1 + MG, P.z0));
    const mi = I.length, mj = J.length;
    const X = I.map((q) => P.x0 + q * P.cell), Z = J.map((q) => P.z0 + q * P.cell);
    const pos = new Float32Array(mi * mj * 3), nor = new Float32Array(mi * mj * 3), col = new Float32Array(mi * mj * 3), snw = new Float32Array(mi * mj * 2);
    const hs = new Float32Array(mi * mj);
    const yAt = (x: number, z: number, k: number) => {
      let y = P.h[k] + detailAt(tt, x, z);
      for (const c of tt.craters) {
        const dx = x - c.x, dz = z - c.z, q = dx * dx + dz * dz;
        if (q < c.r * c.r) y -= c.depth * (1 - q / (c.r * c.r));
      }
      return y;
    };
    const yIdx = (pi: number, pj: number) => yAt(P.x0 + pi * P.cell, P.z0 + pj * P.cell, pj * P.n + pi);
    for (let j = 0; j < mj; j++) for (let i = 0; i < mi; i++) hs[j * mi + i] = yIdx(I[i], J[j]);
    // ふち：3 m ごとの点のあいだはまっすぐ（足もとの格子の三角形の辺と同じ）
    const per = Math.round(NEAR_CELL / P.cell);
    const seg = (q: number, n: number): [number, number, number] => {
      const r = q % per, a = q - r;
      return [a, Math.min(n - 1, a + per), r / per];
    };
    for (let i = 0; i < mi; i++) for (const [j, pj] of [[0, J[0]], [mj - 1, J[mj - 1]]]) {
      const [a, b, f] = seg(I[i], P.n);
      if (f) hs[j * mi + i] = yIdx(a, pj) + (yIdx(b, pj) - yIdx(a, pj)) * f;
    }
    for (let j = 0; j < mj; j++) for (const [i, pi] of [[0, I[0]], [mi - 1, I[mi - 1]]]) {
      const [a, b, f] = seg(J[j], P.n);
      if (f) hs[j * mi + i] = yIdx(pi, a) + (yIdx(pi, b) - yIdx(pi, a)) * f;
    }
    // 道（穂先のルート）の中心線
    const segs: number[] = [];
    for (const R of tt.yari?.routes ?? []) for (let k = 0; k + 1 < R.pts.length; k++) segs.push(R.pts[k].x, R.pts[k].z, R.pts[k + 1].x, R.pts[k + 1].z);
    const routeD = (x: number, z: number) => {
      let best = 9;
      for (let q = 0; q < segs.length; q += 4) {
        const ax = segs[q], az = segs[q + 1], ex = segs[q + 2] - ax, ez = segs[q + 3] - az, l2 = ex * ex + ez * ez;
        const u = l2 > 1e-9 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
        best = Math.min(best, Math.hypot(ax + ex * u - x, az + ez * u - z));
      }
      return best;
    };
    const { nx, cell } = tt;
    const tmp = [0, 0, 0, 0, 0], acc = [0, 0, 0];
    for (let j = 0; j < mj; j++) for (let i = 0; i < mi; i++) {
      const k = j * mi + i, o = k * 3;
      const x = X[i], z = Z[j], y = hs[k];
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      const il = Math.max(0, i - 1), ir = Math.min(mi - 1, i + 1), ju = Math.max(0, j - 1), jd = Math.min(mj - 1, j + 1);
      const gx = (hs[j * mi + ir] - hs[j * mi + il]) / (X[ir] - X[il]), gz = (hs[jd * mi + i] - hs[ju * mi + i]) / (Z[jd] - Z[ju]);
      const nl = Math.hypot(gx, 1, gz);
      nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
      // 足もとの地面と同じ色（15 m 格子の 4 つを混ぜる）
      const fx = clamp(x / cell, 0, tt.nx - 1.001), fz = clamp(z / cell, 0, tt.nz - 1.001);
      const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
      acc[0] = acc[1] = acc[2] = 0;
      const ww = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      const ks = [iz * nx + ix, iz * nx + ix + 1, (iz + 1) * nx + ix, (iz + 1) * nx + ix + 1];
      const sl = Math.hypot(gx, gz);
      let sa = 0;
      for (let q = 0; q < 4; q++) {
        cellColor(tt, pal, ks[q], sl, tmp);
        acc[0] += tmp[0] * ww[q]; acc[1] += tmp[1] * ww[q]; acc[2] += tmp[2] * ww[q]; sa += tmp[3] * ww[q];
      }
      const rk = smoothstep(0.9, 1.5, sl) * 0.6;
      let r = acc[0] + (pal.rock[0] - acc[0]) * rk, g = acc[1] + (pal.rock[1] - acc[1]) * rk, b = acc[2] + (pal.rock[2] - acc[2]) * rk;
      // 穂先の岩：灰色の岩肌。層の縁（急な段）は暗く、棚は明るく、ところどころ茶・黄緑（地衣類）がかる。
      // 道（踏まれて白っぽい）・頂上の岩場は明るい
      const w = patchWeight(P, x, z) * smoothstep(3092, 3104, y);
      if (w > 0) {
        const n1 = tt.noiseA(x / 2.3, z / 2.3), n2 = tt.noiseB(x / 7.1, z / 7.1);
        const steep = smoothstep(0.8, 2.6, sl);
        // 棚（ゆるい所）は明るく、段の縁（急な所）は暗い。山頂の岩場は白っぽい
        let br = 0.9 + 0.22 * n1 + 0.1 * n2 - 0.2 * steep + 0.18 * (1 - smoothstep(0.3, 1.0, sl)) + 0.25 * smoothstep(3174, 3179.5, y);
        const rd = routeD(x, z);
        br += 0.2 * (1 - smoothstep(0.35, 1.1, rd));
        const tint = 0.5 + 0.5 * tt.noiseA(x / 11 + 30, z / 11);
        let cr = 0.25 + 0.035 * tint, cg = 0.243 + 0.02 * tint, cb = 0.232 + 0.008 * (1 - tint);
        if (n2 > 0.45) { cg += 0.012; cb -= 0.01; }
        cr *= br; cg *= br; cb *= br;
        // 雪は棚と平らな所に
        const lay = smoothstep(0.02, 0.2, tt.snow[iz * nx + ix]);
        sa += (Math.max(smoothstep(1.4, 0.5, sl), 0.75 * U.uSnowStick.value) * lay - sa) * w;
        r += (cr - r) * w; g += (cg - g) * w; b += (cb - b) * w;
      }
      col[o] = r; col[o + 1] = g; col[o + 2] = b; snw[k * 2] = sa; snw[k * 2 + 1] = 1;
    }
    if (!fineMesh) {
      const geo = new THREE.BufferGeometry();
      fineMesh = new THREE.Mesh(geo, fineMat);
      fineMesh.layers.set(LAYER_NEAR);
      fineMesh.receiveShadow = true;
      fineMesh.frustumCulled = false;
      group.add(fineMesh);
    }
    const g = fineMesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSnow', new THREE.BufferAttribute(snw, 2));
    const idx = new Uint32Array((mi - 1) * (mj - 1) * 6);
    let q = 0;
    for (let j = 0; j < mj - 1; j++) for (let i = 0; i < mi - 1; i++) {
      const a = j * mi + i, b = a + 1, c = a + mi, d = c + 1;
      if ((I[i] + J[j]) & 1) { idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
      else { idx[q++] = a; idx[q++] = c; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = b; }
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    // 足もとの高さを三角形から求めるための表：細かい格子の番号 → 描いている格子の番号
    const look = (L: number[]) => {
      const a = new Int32Array(P.n);
      for (let k = 0, q2 = 0; k < P.n; k++) { while (q2 + 1 < L.length - 1 && L[q2 + 1] <= k) q2++; a[k] = q2; }
      return a;
    };
    fineGrid = { I, J, ci: look(I), cj: look(J), mi };
  }

  // ---- 遠景の山並み

  let rings: THREE.Mesh[] = [];
  /** fineR：中心からこの距離（m、四角）より外は 2 マスずつまとめて粗くする */
  function ringMesh(r: RingData, mat: THREE.Material, inner: { minX: number; minZ: number; maxX: number; maxZ: number }, fineR: number) {
    const n = r.n;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3);
    const share = t ? snowShare(t) : () => 0;
    // 植生の境目の高さ（森林限界の低い山域ではずらす）。練習の山は町の近くの低い山なので、700 m より下でも斜面は森にする
    const shift = t?.region.vegShift ?? 0, low = !!t && !t.region.alpine;
    const hAt = (i: number, j: number) => {
      const v = r.h[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
      return v < 0 ? -2 : v;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 3, y = hAt(i, j);
      pos[o] = r.x0 + i * r.cell; pos[o + 1] = y; pos[o + 2] = r.z0 + j * r.cell;
      const gx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * r.cell), gz = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * r.cell);
      const nl = Math.hypot(gx, 1, gz);
      nor[o] = -gx / nl; nor[o + 1] = 1 / nl; nor[o + 2] = -gz / nl;
      const sl = Math.hypot(gx, gz) * (r.cell > 500 ? 2.2 : r.cell > 200 ? 1.4 : 1.1);
      let c: RGB;
      const yv = y + shift, P = pal.at(y);
      if (y < 0) c = C(54, 84, 112);
      else if (low && y < 1600 && yv < 2450) c = mix3(mix3(P.town, P.field, hash(j * n + i + 7)), mix3(P.broad, P.conifer, 0.4), smoothstep(0.06, 0.2, sl));
      else if (y < 700) c = mix3(P.town, P.field, hash(j * n + i + 7));
      else if (y < 1600) c = mix3(P.field, mix3(P.broad, P.conifer, 0.5), smoothstep(700, 1000, y));
      else if (yv < 2450) c = y < 2300 ? mix3(P.conifer, P.broad, 0.45 * P.fall) : P.conifer;
      else if (low && t!.region.above === 'sasa' && y < 2300) c = P.sasa;
      else if (t!.region.above === 'lava') c = P.scree;
      else c = mix3(P.haimatsu, P.scree, smoothstep(2450, 2900, yv));
      if (sl > 0.9) c = mix3(c, P.rock, smoothstep(0.9, 1.6, sl));
      // 雪：その標高で雪のある割合だけ、くぼんだ所と北向きから白くする
      const sh = y > 300 ? share(y) : 0;
      let snowK = 0;
      if (sh > 0.005) {
        const hol = (hAt(i + 1, j) + hAt(i - 1, j) + hAt(i, j + 1) + hAt(i, j - 1)) / 4 - y, rank = clamp(0.5 - hol / (0.12 * r.cell) - 0.25 * (gz / nl) + 0.3 * (hash(j * 733 + i) - 0.5), 0, 1);
        snowK = smoothstep(rank - 0.3, rank + 0.3, sh * 1.6 - 0.3) * (sl > 1.3 ? 0.4 : 1);
      }
      c = mix3(c, P.snow, snowK * (y < 1600 ? 0.6 : 1));
      const k = 0.92 + hash(j * 977 + i) * 0.16;
      col[o] = c[0] * k; col[o + 1] = c[1] * k; col[o + 2] = c[2] * k;
    }
    const idx: number[] = [];
    const cx = r.x0 + ((n - 1) * r.cell) / 2, cz = r.z0 + ((n - 1) * r.cell) / 2;
    const cell1 = (i: number, j: number) => {
      const xa = r.x0 + i * r.cell, xb = xa + r.cell, za = r.z0 + j * r.cell, zb = za + r.cell;
      // 内側の地形がある範囲は飛ばす（境目は少し重ねて隙間をなくす）
      if (xa > inner.minX && xb < inner.maxX && za > inner.minZ && zb < inner.maxZ) return;
      const a = j * n + i, b = a + 1, c2 = a + n, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    };
    // 2×2 マスごと。外側は 1 枚にまとめ、辺の中点の高さを両端の平均にして細かい側との隙間をなくす
    const setMid = (m: number, a: number, b: number) => { pos[m * 3 + 1] = (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2; };
    for (let j = 0; j + 2 < n; j += 2) for (let i = 0; i + 2 < n; i += 2) {
      const xa = r.x0 + i * r.cell, xb = xa + 2 * r.cell, za = r.z0 + j * r.cell, zb = za + 2 * r.cell;
      const outside = Math.max(Math.min(Math.abs(xa - cx), Math.abs(xb - cx)), Math.min(Math.abs(za - cz), Math.abs(zb - cz))) > fineR;
      if (!outside) { cell1(i, j); cell1(i + 1, j); cell1(i, j + 1); cell1(i + 1, j + 1); continue; }
      const a = j * n + i, b = a + 2, c2 = a + 2 * n, d = c2 + 2;
      idx.push(a, c2, b, b, c2, d);
      setMid(a + 1, a, b); setMid(c2 + 1, c2, d); setMid(a + n, a, c2); setMid(b + n, b, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.layers.set(LAYER_FAR);
    m.frustumCulled = false;
    return m;
  }

  let lastRings: Rings | null = null;
  const outY = (x: number, z: number) => (!t ? 0 : lastRings ? outsideY(t, lastRings.near, x, z) : heightBase(t, x, z));
  /** 端の外の地面（幅 600 m）。端の近くは細かく、外へ行くほど粗い */
  let apron: THREE.Mesh | null = null;
  function buildApron() {
    if (apron) { group.remove(apron); apron.geometry.dispose(); apron = null; }
    if (!t || !lastRings) return;
    const tt = t, BAND = [0, 15, 30, 50, 80, 120, 170, 230, 300, 400, 500, 600];
    const axis = (len: number) => {
      const mid: number[] = [], n = Math.ceil(len / 30);
      for (let i = 1; i < n; i++) mid.push((len * i) / n);
      return [...BAND.slice().reverse().map((d) => -d), ...mid, ...BAND.map((d) => len + d)];
    };
    const share = snowShare(tt), X = axis(tt.width), Z = axis(tt.depth), id = new Map<number, number>(), B = BAND.length;
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], snw: number[] = [], c: number[] = [0, 0, 0, 0, 0];
    const vert = (i: number, j: number) => {
      const key = j * X.length + i, had = id.get(key);
      if (had !== undefined) return had;
      const x = X[i], z = Z[j], d = outDist(tt, x, z), y = outY(x, z), e = 12;
      const gx = (outY(x + e, z) - outY(x - e, z)) / (2 * e), gz = (outY(x, z + e) - outY(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz), sl = Math.hypot(gx, gz);
      // 端の色から、森（森林限界の上はハイマツと岩）の色へ
      const cell = edgeCell(tt, x, z);
      cellColor(tt, pal, cell, sl, c);
      const yv = y + tt.region.vegShift, r = hash(key + 11), P = pal.at(y), wood = mix3(P.conifer, P.broad, yv < 1700 ? 0.35 + 0.4 * r : 0.1);
      let q = yv > 2380 ? mix3(pal.haimatsu, pal.scree, smoothstep(2450, 2850, yv)) : mix3(wood, AUTUMN_FLOOR, 0.4 * P.fallen);
      q = mix3(q, pal.rock, smoothstep(0.95, 1.6, sl));
      const k = smoothstep(tt.ground[cell] === S.FOREST ? 60 : 20, 170, d), v = 0.92 + 0.16 * r;
      pos.push(x, y, z); nor.push(-gx / l, 1 / l, -gz / l);
      for (let n = 0; n < 3; n++) col.push(c[n] + (q[n] * v - c[n]) * k);
      snw.push(c[3] + (share(y) - c[3]) * k, c[4] + ((yv > 2380 ? 1 : 0.55) - c[4]) * k);
      const n = pos.length / 3 - 1;
      id.set(key, n);
      return n;
    };
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < X.length; i++) {
      if (i >= B - 1 && i < X.length - B && j >= B - 1 && j < Z.length - B) { i = X.length - B - 1; continue; }
      const a = vert(i, j), b = vert(i + 1, j), c2 = vert(i, j + 1), d = vert(i + 1, j + 1);
      idx.push(a, c2, b, b, c2, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSnow', new THREE.Float32BufferAttribute(snw, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    apron = new THREE.Mesh(g, coreMat);
    apron.layers.set(LAYER_FAR);
    apron.frustumCulled = false;
    group.add(apron);
  }
  const rectOf = (r: RingData, m: number) => ({ minX: r.x0 + m, minZ: r.z0 + m, maxX: r.x0 + (r.n - 1) * r.cell - m, maxZ: r.z0 + (r.n - 1) * r.cell - m });
  function setRings(rs: Rings) {
    for (const m of rings) { group.remove(m); m.geometry.dispose(); }
    lastRings = rs;
    const W = t ? t.width : 0, D = t ? t.depth : 0;
    const coreIn = { minX: -APRON, minZ: -APRON, maxX: W + APRON, maxZ: D + APRON };
    buildApron();
    nearCenter.set(-1e9, -1e9);
    const nIn = rectOf(rs.near, 250), mIn = rectOf(rs.mid, 1000);
    const nh = rectOf(rs.near, 120), mh = rectOf(rs.mid, 300);
    holeMid.value.set(nh.minX, nh.minZ, nh.maxX, nh.maxZ);
    holeFar.value.set(mh.minX, mh.minZ, mh.maxX, mh.maxZ);
    // 画質が低いと、遠くを粗く
    const coarse = lodK < 0.9;
    rings = [
      ringMesh(rs.near, ringMat, coreIn, 1e9),
      ringMesh(rs.mid, midMat, nIn, coarse ? 24000 : 1e9),
      ringMesh(rs.far, farMat, mIn, coarse ? 60000 : 90000),
    ];
    for (const m of rings) group.add(m);
  }

  let frameN = 0;
  function update(cam: THREE.Vector3, px: number, pz: number, force = false) {
    if (!t) return false;
    let changed = false;
    // 足もと：中心から 96 m 離れたら付け替え
    if (force || nearRev !== t.rev || Math.abs(px - nearCenter.x) > 96 || Math.abs(pz - nearCenter.y) > 96) {
      buildNear(px, pz);
      changed = true;
    }
    // 区画の細かさ（1 フレームに作り直すのは 2 つまで）
    frameN++;
    let built = 0;
    const order = chunks.map((ch) => ({ ch, d: Math.max(0, cam.distanceTo(ch.center) - ch.radius * 0.7) })).sort((a, b) => a.d - b.d);
    for (const { ch, d } of order) {
      const want = pickStep(d);
      if (want === ch.step) continue;
      let g = ch.cache.get(want);
      if (!g) {
        if (built >= 2 && ch.step !== 0) continue;
        g = chunkGeo(ch, want);
        ch.cache.set(want, g);
        built++;
        // 細かい形は場所を取るので、離れたら捨てる
        for (const [s, og] of ch.cache) if (s < want && s <= 2) { og.dispose(); ch.cache.delete(s); }
      }
      ch.mesh.geometry = g;
      ch.step = want;
    }
    return changed;
  }

  return {
    group,
    nearCenter,
    holeCore,
    inNear: (x, z, m = 0) => Math.abs(x - nearCenter.x) < NEAR_H - m && Math.abs(z - nearCenter.y) < NEAR_H - m,
    outY,
    surfaceY(x, z) {
      // 槍の穂先の細かい地面
      if (fineOn && fineMesh && fineGrid && t?.patch) {
        const P = t.patch, F = fineGrid, m = F.mi;
        const px = (x - P.x0) / P.cell, pz = (z - P.z0) / P.cell;
        if (px >= 0 && pz >= 0 && px < P.n - 1 && pz < P.n - 1) {
          const i = F.ci[Math.floor(px)], j = F.cj[Math.floor(pz)];
          const u = (px - F.I[i]) / (F.I[i + 1] - F.I[i]), v = (pz - F.J[j]) / (F.J[j + 1] - F.J[j]);
          const p = fineMesh.geometry.attributes.position.array as Float32Array;
          const ya = p[(j * m + i) * 3 + 1], yb = p[(j * m + i + 1) * 3 + 1], yc = p[((j + 1) * m + i) * 3 + 1], yd = p[((j + 1) * m + i + 1) * 3 + 1];
          if ((F.I[i] + F.J[j]) & 1) return u + v < 1 ? ya + (yb - ya) * u + (yc - ya) * v : yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
          return v > u ? ya + (yd - yc) * u + (yc - ya) * v : ya + (yb - ya) * u + (yd - yb) * v;
        }
      }
      // 足もとの三角形をそのまま補間する（細かな凹凸の関数とは、格子のあいだで数十 cm ずれることがある）
      const N = NEAR_N + 1;
      const fx = (x - (nearCenter.x - NEAR_H)) / NEAR_CELL, fz = (z - (nearCenter.y - NEAR_H)) / NEAR_CELL;
      if (!nearMesh || !t || fx < 0 || fz < 0 || fx >= NEAR_N || fz >= NEAR_N) return t ? heightAt(t, x, z) : 0;
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
      const tc = tread ? tread.cell[j * NEAR_N + i] : -1;
      if (tc >= 0) return treadY(tread!, tc, u, v);
      const p = nearMesh.geometry.attributes.position.array as Float32Array;
      const ya = p[(j * N + i) * 3 + 1], yb = p[(j * N + i + 1) * 3 + 1], yc = p[((j + 1) * N + i) * 3 + 1], yd = p[((j + 1) * N + i + 1) * 3 + 1];
      // 三角形の分け方は buildNear と同じ（対角線の向きを交互に）
      if ((i + j) & 1) return u + v < 1 ? ya + (yb - ya) * u + (yc - ya) * v : yd + (yc - yd) * (1 - u) + (yb - yd) * (1 - v);
      return v > u ? ya + (yd - yc) * u + (yc - ya) * v : ya + (yb - ya) * u + (yd - yb) * v;
    },
    setTerrain(nt) {
      setTerrain(nt);
      if (lastRings) setRings(lastRings);
    },
    update,
    refreshNear() { nearRev = -1; },
    setDetail(k) {
      if (k === lodK) return;
      lodK = k;
      fineStep = k < 0.9 ? 2 : 1;
      nearRev = -1;
      if (lastRings) setRings(lastRings);
    },
    setRings,
    dispose() {
      for (const ch of chunks) for (const g of ch.cache.values()) g.dispose();
      for (const m of rings) m.geometry.dispose();
      nearMesh?.geometry.dispose();
      treadMesh?.geometry.dispose();
      fineMesh?.geometry.dispose();
    },
  };
}
