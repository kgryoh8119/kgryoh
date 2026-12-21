// ライチョウ（ニホンライチョウ Lagopus muta japonica）の形と動き。
//
// 形：体・首・頭・くちばしを「断面をつないだ 1 つのなめらかな形」（loft）で作る。球や箱の寄せ集めではない。
//     体の上に、たたんだ白い翼（体の面を外へ盛り上げた板）・短い黒い尾・羽毛の生えた足・目・肉冠を重ねる。
//     飛ぶときだけ、羽を広げた翼を出す。三角形は 1,500 枚ほど（体 約 950・翼 2 枚 約 140・尾 約 30・足 2 本 約 140・そのほか）。
// 大きさ：全長 35.0〜37.8 cm（平均 36.9 cm）の実寸（個体の大きさは sim/zukan.ts が決める）。
//     データは data/sources/zukan.md の台帳（環境省・バードリサーチ）。
// 羽の色：オス夏・メス夏・秋・冬の 4 つを、日付（doy）で混ぜる（生え替わり）。オスは過眼線（冬）と赤い肉冠。
//     羽の細かい模様は頂点色（コードで描く）と、小さなまだら模様の絵（コードで描く）。写真の画像は使わない。
// 動き：歩く（首を前後に振る）・ついばむ・警戒（首を伸ばす）・うずくまる・低く飛ぶ・滑空。首と頭は体と同じ形のまま曲がる（形を毎フレーム作り直す）。
import * as THREE from 'three';
import { LAYER_NEAR, patchMaterial } from './shared.ts';

export type RaichoMode = 'walk' | 'peck' | 'alert' | 'crouch' | 'fly' | 'glide';
export type RaichoSex = 'm' | 'f';

/** 描画に要る動物の情報（sim/state.ts の Animal の一部） */
export interface RaichoSubject {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  mode?: RaichoMode;
  /** 地面からの高さ（飛んでいるとき） */
  air?: number;
  sex?: RaichoSex;
  /** 全長（cm） */
  size?: number;
  /** 連れているヒナの数 */
  brood?: number;
}

/** 基準にした全長（m）。くちばしの先から尾の先まで */
export const RAICHO_REF_LEN = 0.372;
/** 体を地面に近づける量（m）。足の羽毛の下半分だけが見える */
const DROP = 0.03;

// ---------------------------------------------------------------- 羽の色（季節）

export interface Plumage { summer: number; autumn: number; winter: number }

/**
 * 日付（1 月 1 日から数えた日）から、羽の混ざり方を決める。
 * 冬羽（白）→ 5 月中旬〜6 月中旬に夏羽 → 9 月に秋羽 → 10〜11 月に冬羽。日本のライチョウの換羽の時期の目安（環境省・バードリサーチ。日付は推定）
 */
export function plumageAt(doy: number): Plumage {
  const d = ((doy - 1) % 365 + 365) % 365 + 1;
  const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (d - a) / (b - a)));
  // 冬→夏（130〜170）、夏→秋（245〜285）、秋→冬（305〜335）
  const toSummer = ramp(130, 170), toAutumn = ramp(245, 285), toWinter = ramp(305, 335);
  if (d < 245) return { summer: toSummer, autumn: 0, winter: 1 - toSummer };
  if (d < 305) return { summer: 1 - toAutumn, autumn: toAutumn, winter: 0 };
  return { summer: 0, autumn: 1 - toWinter, winter: toWinter };
}

// ---------------------------------------------------------------- 断面をつなぐ形

interface Sec { y: number; z: number; w: number; hu: number; hd: number }

/** 体〜首〜頭〜くちばし（歩く姿勢）。y：高さ、z：前、w：半分の幅、hu・hd：中心から上・下の高さ */
const BASE: Sec[] = [
  { y: 0.120, z: -0.138, w: 0.003, hu: 0.003, hd: 0.003 },
  { y: 0.122, z: -0.126, w: 0.026, hu: 0.030, hd: 0.030 },
  { y: 0.124, z: -0.105, w: 0.050, hu: 0.056, hd: 0.054 },
  { y: 0.126, z: -0.070, w: 0.064, hu: 0.070, hd: 0.068 },
  { y: 0.127, z: -0.030, w: 0.069, hu: 0.074, hd: 0.071 },
  { y: 0.128, z: 0.010, w: 0.068, hu: 0.074, hd: 0.069 },
  { y: 0.131, z: 0.048, w: 0.059, hu: 0.069, hd: 0.062 },
  { y: 0.146, z: 0.080, w: 0.046, hu: 0.058, hd: 0.050 },
  { y: 0.178, z: 0.105, w: 0.031, hu: 0.034, hd: 0.034 },
  { y: 0.205, z: 0.124, w: 0.0255, hu: 0.029, hd: 0.028 },
  { y: 0.218, z: 0.143, w: 0.0245, hu: 0.0285, hd: 0.0260 },
  { y: 0.220, z: 0.160, w: 0.0210, hu: 0.0250, hd: 0.0200 },
  { y: 0.2165, z: 0.1695, w: 0.0115, hu: 0.0140, hd: 0.0105 },
  { y: 0.2125, z: 0.1765, w: 0.0062, hu: 0.0075, hd: 0.0055 },
  { y: 0.2095, z: 0.1805, w: 0.0012, hu: 0.0016, hd: 0.0010 },
];
const N_SEC = BASE.length;
/** 頭の最初の断面（首の上の端）。ここから先が頭 */
const I_NAPE = 9;
/** 目の位置の断面 */
const I_EYE = 10;
const I_BEAK = 12;

const RING = 14;
const RINGS = 27;

interface RingAt { cy: number; cz: number; uy: number; uz: number; w: number; hu: number; hd: number }

/** 断面の列を Catmull-Rom でなめらかにつないで、位置 t（0〜n-1）の断面を返す */
function ringAt(secs: Sec[], t: number, out: RingAt): RingAt {
  const n = secs.length;
  const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
  const f = t - i;
  const p0 = secs[Math.max(0, i - 1)], p1 = secs[i], p2 = secs[i + 1], p3 = secs[Math.min(n - 1, i + 2)];
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  const cy = cr(p0.y, p1.y, p2.y, p3.y), cz = cr(p0.z, p1.z, p2.z, p3.z);
  // 進む向き（接線）
  const ty = 0.5 * ((-p0.y + p2.y) + 2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * f + 3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * f * f);
  const tz = 0.5 * ((-p0.z + p2.z) + 2 * (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * f + 3 * (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * f * f);
  const L = Math.hypot(ty, tz) || 1;
  out.cy = cy; out.cz = cz;
  out.uy = tz / L; out.uz = -ty / L;
  out.w = Math.max(0.0005, cr(p0.w, p1.w, p2.w, p3.w));
  out.hu = Math.max(0.0005, cr(p0.hu, p1.hu, p2.hu, p3.hu));
  out.hd = Math.max(0.0005, cr(p0.hd, p1.hd, p2.hd, p3.hd));
  return out;
}

/** 断面の上の点（θ：0 が右、π/2 が上） */
function ringPoint(r: RingAt, th: number, grow: number, o: { x: number; y: number; z: number; nx: number; ny: number; nz: number }) {
  const c = Math.cos(th), s = Math.sin(th);
  const hh = s > 0 ? r.hu : r.hd;
  const px = r.w * c, pu = hh * s;
  // 外向きの法線（楕円の勾配）
  const gx = c / r.w, gu = s / hh;
  const gl = Math.hypot(gx, gu) || 1;
  const nxl = gx / gl, nul = gu / gl;
  o.x = px + nxl * grow;
  const up = pu + nul * grow;
  o.y = r.cy + r.uy * up;
  o.z = r.cz + r.uz * up;
  o.nx = nxl; o.ny = r.uy * nul; o.nz = r.uz * nul;
}

// ---------------------------------------------------------------- 乱数と色

const fract = (x: number) => x - Math.floor(x);
const hash = (a: number, b: number, c = 0) => fract(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453);
function vnoise(x: number, y: number, k = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, k), b = hash(ix + 1, iy, k), c = hash(ix, iy + 1, k), d = hash(ix + 1, iy + 1, k);
  return a + (b - a) * u + (c - a) * v * (1 - u) + (d - b) * u * v;
}

type RGB = [number, number, number];
const hex = (h: number): RGB => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const WHITE = hex(0xf3f3f1), WHITE_SH = hex(0xdcdcd8);
const BLACK = hex(0x16120f);

/** 体の場所：t は断面の位置（0 が尾の先、14 がくちばしの先）、s は上下（上が +1）、a は水平からの角度（上が +）。左右は対称 */
interface Spot { t: number; s: number; c: number; a: number }

const bellyMask = (p: Spot, lo = 6.2, hi = 7.5) => sm(0.12, -0.42, p.s) * (p.t < lo ? 1 : 1 - sm(lo, hi, p.t));

/** 夏羽（オス）：頭〜胸は黒っぽい茶、背は黒・茶・白のまだら、腹と翼は白 */
function summerMale(p: Spot): RGB {
  const { t } = p;
  const x = t * 2.3, y = p.a * 2.6;
  const fine = vnoise(x * 3.1, y * 3.1, 3);
  const dark = hex(0x2a211b), warm = hex(0x5e452f), buff = hex(0xb39d76), tawny = hex(0x7d5c39);
  // 頭・首・胸：黒に近い茶に、細かい薄茶の点
  let head = mixc(dark, warm, sm(0.45, 0.8, fine) * 0.7);
  head = mixc(head, buff, sm(0.74, 0.92, vnoise(x * 6, y * 6, 7)) * 0.45);
  // 背・肩：黒・茶・白（淡い黄みの白）のまだら
  let back = mixc(dark, tawny, sm(0.35, 0.65, vnoise(x * 1.15, y * 1.15, 1)));
  back = mixc(back, buff, sm(0.6, 0.8, vnoise(x * 2.0, y * 2.0, 5)) * 0.9);
  back = mixc(back, hex(0xece4d2), sm(0.78, 0.88, vnoise(x * 2.8, y * 2.8, 9)) * 0.9);
  back = mixc(back, dark, sm(0.66, 0.9, vnoise(x * 3.6, y * 3.6, 4)) * 0.55);
  // 横の細い黒い筋（羽の軸）
  back = mixc(back, dark, sm(0.9, 1, Math.sin(t * 9 + y * 1.5 + 3 * vnoise(x, y, 8))) * 0.25);
  let body = mixc(back, head, sm(5.4, 7.4, t));
  // 腹：白。ところどころに黒い羽
  const belly = bellyMask(p);
  const whiteB = mixc(WHITE, mixc(dark, WHITE_SH, 0.7), sm(0.72, 0.9, vnoise(x * 4, y * 4, 13)) * 0.45);
  body = mixc(body, whiteB, belly);
  return body;
}

/** 夏羽（メス）：黄みのある褐色に、細かい黒い横じま。腹と翼は白 */
function summerFemale(p: Spot): RGB {
  const { t } = p;
  const x = t * 2.3, y = p.a * 2.6;
  const base = hex(0xb99c5a), pale = hex(0xd9c48a), black = hex(0x1c1510);
  // 横じま：体を横切って、少し曲がりながら並ぶ
  const ph = t * 12.5 + p.a * 2.2 + 2.2 * vnoise(x * 1.3, y * 1.3, 2) + 0.6 * Math.sin(p.a * 3);
  const wave = Math.sin(ph) * 0.5 + 0.5;
  const bar = sm(0.58, 0.8, wave) * sm(0.25, 0.65, vnoise(x * 3.2, y * 2.4, 6)) * 0.9;
  let col = mixc(base, pale, sm(0.5, 0.9, vnoise(x * 1.4, y * 1.4, 8)) * 0.6);
  col = mixc(col, black, bar * 0.78);
  col = mixc(col, black, sm(0.72, 0.9, vnoise(x * 7, y * 7, 16)) * 0.35);
  col = mixc(col, hex(0x6a4c25), sm(0.6, 0.85, vnoise(x * 4, y * 4, 12)) * 0.28);
  // 頭・首：横じまは少なく、淡い黄褐色に細かい黒い点
  const head = mixc(mixc(base, pale, 0.45), black, sm(0.68, 0.9, vnoise(x * 6, y * 6, 14)) * 0.55);
  col = mixc(col, head, sm(8.0, 9.8, t) * 0.85);
  return mixc(col, mixc(WHITE, WHITE_SH, 0.3), bellyMask(p, 6.0, 7.2));
}

/** 秋羽：灰色がかった茶に、細かい波模様。腹と翼は白 */
function autumnBird(p: Spot, male: boolean): RGB {
  const { t } = p;
  const x = t * 2.3, y = p.a * 2.6;
  const base = hex(male ? 0x82786b : 0x8d7f69), dark = hex(male ? 0x3a322b : 0x4a3d30), light = hex(0xc9bea7);
  const wave = Math.sin(t * 9 + p.a * 1.8 + 2.0 * vnoise(x, y, 21)) * 0.5 + 0.5;
  let col = mixc(base, dark, sm(0.55, 0.85, wave) * 0.5);
  col = mixc(col, light, sm(0.66, 0.9, vnoise(x * 3.2, y * 3.2, 22)) * 0.6);
  return mixc(col, mixc(WHITE, WHITE_SH, 0.3), bellyMask(p));
}

/** 冬羽：全身が白（オスは眼の前後が黒い） */
function winterBird(p: Spot, male: boolean): RGB {
  const { t } = p;
  let col = mixc(WHITE, WHITE_SH, 0.15 + 0.3 * vnoise(t * 3, p.a * 3, 31));
  if (male && t > 10.3 && t < 12.5) {
    // 眼の前後の黒い帯（過眼線）。くちばしの付け根から眼の後ろまで
    const e = sm(0.34, 0.2, Math.abs(p.a - 0.1)) * sm(10.3, 10.75, t) * (1 - sm(11.9, 12.5, t));
    col = mixc(col, BLACK, e);
  }
  return col;
}

/** 日付で混ぜた色。くちばしは黒 */
function bodyColor(p: Spot, sex: RaichoSex, m: Plumage): RGB {
  const male = sex === 'm';
  let col: RGB = [0, 0, 0];
  let wsum = 0;
  const add = (w: number, c: () => RGB) => { if (w <= 0.001) return; const q = c(); col = [col[0] + q[0] * w, col[1] + q[1] * w, col[2] + q[2] * w]; wsum += w; };
  add(m.summer, () => (male ? summerMale(p) : summerFemale(p)));
  add(m.autumn, () => autumnBird(p, male));
  add(m.winter, () => winterBird(p, male));
  if (wsum > 0) col = [col[0] / wsum, col[1] / wsum, col[2] / wsum];
  return mixc(col, hex(0x1d1b19), sm(I_BEAK - 0.3, I_BEAK + 0.12, p.t));
}

/** ヒナ：黄褐色の綿毛に、背に黒い筋、腹は淡い色 */
function chickColor(p: Spot): RGB {
  const dorsal = sm(-0.1, 0.6, p.s);
  const n = vnoise(p.t * 3.1, p.a * 2.4, 41);
  let rgb = mixc(hex(0xd1bd8c), hex(0x8a6c3e), dorsal * (0.4 + 0.5 * n));
  const stripe = sm(0.55, 0.9, p.s) * (Math.abs(p.c) < 0.28 ? 1 : 0);
  rgb = mixc(rgb, hex(0x2a2018), stripe * 0.8);
  rgb = mixc(rgb, hex(0xe9dfc2), sm(0.0, -0.7, p.s) * 0.8);
  return mixc(rgb, hex(0x1d1b19), sm(I_BEAK - 0.3, I_BEAK + 0.12, p.t));
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);


// ---------------------------------------------------------------- 羽のまだら模様（コードで描く小さな絵）

const TW = 256, TH = 96;
const texCache = new Map<string, THREE.Texture | null>();
const bodyMats = new Map<string, THREE.Material>();

/**
 * 体の羽の模様の絵（256×96）。横が体の長さ（尾の先 → くちばしの先）、縦が体のまわり。
 * 季節・性別・日付の混ざり方ごとに、一度だけ描いてみんなで使う。写真の画像は使わず、すべてコードで描く。
 */
function bodyTexture(sex: RaichoSex, m: Plumage, chick: boolean): { key: string; tex: THREE.Texture | null } {
  const q = (v: number) => Math.round(v * 5);
  const key = chick ? 'chick' : `${sex}:${q(m.summer)}:${q(m.autumn)}:${q(m.winter)}`;
  if (texCache.has(key)) return { key, tex: texCache.get(key)! };
  let tex: THREE.Texture | null = null;
  if (typeof document !== 'undefined') {
    try {
      const cv = document.createElement('canvas');
      cv.width = TW; cv.height = TH;
      const g = cv.getContext('2d');
      if (g) {
        const img = g.createImageData(TW, TH);
        const mix: Plumage = { summer: q(m.summer) / 5, autumn: q(m.autumn) / 5, winter: q(m.winter) / 5 };
        const spot: Spot = { t: 0, s: 0, c: 0, a: 0 };
        for (let j = 0; j < TH; j++) {
          const th = ((j + 0.5) / TH) * Math.PI * 2;
          spot.s = Math.sin(th); spot.c = Math.cos(th); spot.a = Math.atan2(spot.s, Math.abs(spot.c));
          for (let i = 0; i < TW; i++) {
            spot.t = ((i + 0.5) / TW) * (N_SEC - 1);
            const rgb = chick ? chickColor(spot) : bodyColor(spot, sex, mix);
            // 羽のうろこ状の重なり（うすく）
            const sc = 0.955 + 0.045 * Math.sin((i * 0.52 + (Math.floor(j / 3) % 2) * 1.6)) * Math.sin(j * 0.9 + 1);
            const o = (j * TW + i) * 4;
            img.data[o] = Math.min(255, rgb[0] * sc * 255); img.data[o + 1] = Math.min(255, rgb[1] * sc * 255); img.data[o + 2] = Math.min(255, rgb[2] * sc * 255); img.data[o + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
        const t = new THREE.CanvasTexture(cv);
        t.flipY = false;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        tex = t;
      }
    } catch { tex = null; }
  }
  texCache.set(key, tex);
  return { key, tex };
}

function bodyMaterial(key: string, tex: THREE.Texture | null): THREE.Material {
  let m = bodyMats.get(key);
  if (!m) {
    m = patchMaterial(new THREE.MeshLambertMaterial(tex ? { map: tex } : { color: 0xb0a898 }), { key: 'raicho-body' });
    bodyMats.set(key, m);
  }
  return m;
}

// ---------------------------------------------------------------- 姿勢

interface Pose {
  /** 頭の前後・上下（m）と、くちばしを下げる角度（rad） */
  hx: number; hy: number; pitch: number;
  /** 体の沈み（0〜1：うずくまる） */
  crouch: number;
  /** 首の細さ（警戒で細く） */
  slim: number;
  /** 体全体の前のめり（rad。+ が頭を下げる） */
  lean: number;
  /** 歩きの足の振り（位相） */
  step: number;
  /** 翼を広げる 0〜1 */
  spread: number;
  /** 羽ばたきの角度（rad） */
  flap: number;
  /** 地面からの高さ（m） */
  air: number;
  /** 体の横ゆれ（rad） */
  roll: number;
  /** 体の上下（m） */
  bob: number;
  /** 足をたたむ 0〜1 */
  tuck: number;
}

const NEUTRAL: Pose = { hx: 0, hy: 0, pitch: 0, crouch: 0, slim: 0, lean: 0, step: 0, spread: 0, flap: 0, air: 0, roll: 0, bob: 0, tuck: 0 };

/** 姿勢から、いまの断面の列を作る */
function shape(pose: Pose, out: Sec[], chick: boolean) {
  const c = pose.crouch;
  for (let i = 0; i < N_SEC; i++) {
    const b = BASE[i];
    const o = out[i];
    o.y = b.y - DROP; o.z = b.z; o.w = b.w; o.hu = b.hu; o.hd = b.hd;
    // うずくまる：体が沈んで、羽がふくらんで横に広がる
    if (i <= 8) {
      const body = i < 8 ? 1 : 0.5;
      o.y -= 0.03 * c * body;
      o.w *= 1 + 0.1 * c * body;
      o.hu *= 1 - 0.04 * c;
    }
  }
  // 頭と首：首の上の端（I_NAPE）から先は 1 つの固まりとして動かし、首は途中を引っぱる
  const base = BASE[I_NAPE];
  const dx = pose.hx - 0.012 * c, dy = pose.hy - 0.03 * c;
  const ca = Math.cos(pose.pitch), sa = Math.sin(pose.pitch);
  const pull: Record<number, number> = { 7: 0.1, 8: 0.5, 9: 1 };
  for (let i = 7; i < N_SEC; i++) {
    const o = out[i];
    if (i <= I_NAPE) {
      const k = pull[i];
      o.z += dx * k; o.y += dy * k;
      if (i === 8 || i === 9) { const sl = 1 - 0.22 * pose.slim; o.w *= sl; o.hu *= sl; o.hd *= sl; }
    } else {
      const vy = BASE[i].y - base.y, vz = BASE[i].z - base.z;
      o.z = base.z + dx + vz * ca - vy * sa;
      o.y = base.y - DROP + dy + vy * ca + vz * sa;
    }
  }
  if (chick) {
    // ヒナ：頭が大きく、体が丸く、くちばしが短い
    for (let i = I_NAPE; i < N_SEC; i++) { out[i].w *= 1.28; out[i].hu *= 1.28; out[i].hd *= 1.28; }
  }
}

// ---------------------------------------------------------------- 形をつくる

const tmpR: RingAt = { cy: 0, cz: 0, uy: 1, uz: 0, w: 0, hu: 0, hd: 0 };
const tmpP = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };

/** 断面の位置の割り当て：体（尾の先〜胸 t = 0〜7）に 13 個、首・頭・くちばしに 17 個 */
const RING_T: number[] = (() => {
  const a: number[] = [];
  const nb = 12;
  for (let i = 0; i < nb; i++) a.push((i / (nb - 1)) * 7);
  const nh = RINGS - nb;
  for (let i = 1; i <= nh; i++) a.push(7 + (i / nh) * (N_SEC - 1 - 7));
  return a;
})();

function buildBodyGeo(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const nv = RINGS * (RING + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  const uv = new Float32Array(nv * 2);
  const idx: number[] = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j <= RING; j++) {
    uv[(i * (RING + 1) + j) * 2] = RING_T[i] / (N_SEC - 1);
    uv[(i * (RING + 1) + j) * 2 + 1] = j / RING;
  }
  for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < RING; j++) {
    const a = i * (RING + 1) + j, b = a + 1, c = a + RING + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 位置と法線を書き込む（毎フレーム） */
function fillBody(geo: THREE.BufferGeometry, secs: Sec[]) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const P = pos.array as Float32Array, Nn = nor.array as Float32Array;
  let k = 0;
  for (let i = 0; i < RINGS; i++) {
    ringAt(secs, RING_T[i], tmpR);
    for (let j = 0; j <= RING; j++) {
      ringPoint(tmpR, (j / RING) * Math.PI * 2, 0, tmpP);
      P[k] = tmpP.x; P[k + 1] = tmpP.y; P[k + 2] = tmpP.z;
      Nn[k] = tmpP.nx; Nn[k + 1] = tmpP.ny; Nn[k + 2] = tmpP.nz;
      k += 3;
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  geo.computeBoundingSphere();
}

// ---------------------------------------------------------------- たたんだ翼（体の面を盛り上げた板）

const WN_A = 9, WN_B = 5;
/** 翼の外形：a（肩 0 → 翼の先 1）。肩の側が広く、先は細くとがる */
const wingHalf = (a: number) => 0.40 * (Math.sin(Math.PI * Math.pow(a, 0.5)) * 0.9 + 0.1 * (1 - a)) * (1 - 0.25 * a);

function buildWingGeo(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const nv = (WN_A + 1) * (WN_B + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  const idx: number[] = [];
  for (let i = 0; i < WN_A; i++) for (let j = 0; j < WN_B; j++) {
    const a = i * (WN_B + 1) + j, b = a + 1, c = a + WN_B + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  g.setIndex(idx);
  return g;
}

/** 翼の位置：体の断面の上の点を、外へ盛り上げる。side：+1 が右、-1 が左 */
function fillWing(geo: THREE.BufferGeometry, secs: Sec[], side: number) {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  let k = 0;
  for (let i = 0; i <= WN_A; i++) {
    const a = i / WN_A;
    // 肩（前）から翼の先（後ろ）へ
    const t = 6.0 - 3.5 * a;
    ringAt(secs, t, tmpR);
    const half = wingHalf(a);
    const thc = (27 - 2 * a) * Math.PI / 180;
    for (let j = 0; j <= WN_B; j++) {
      const b = j / WN_B;
      const th = thc + (0.5 - b) * (half * 2.2);
      // 盛り上がり：外形のふちで 0、まん中で最大
      const bulge = 0.0085 * Math.pow(Math.sin(Math.PI * b), 0.7) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, a * 0.9 + 0.08))), 0.6);
      ringPoint(tmpR, side > 0 ? th : Math.PI - th, bulge, tmpP);
      pos.setXYZ(k, tmpP.x, tmpP.y, tmpP.z);
      nor.setXYZ(k, tmpP.nx, tmpP.ny, tmpP.nz);
      k++;
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
}

function paintWing(geo: THREE.BufferGeometry, sex: RaichoSex, m: Plumage, chick: boolean) {
  const col = geo.getAttribute('color') as THREE.BufferAttribute;
  let k = 0;
  const spot: Spot = { t: 5, s: 0.5, c: 0.8, a: 0.5 };
  for (let i = 0; i <= WN_A; i++) {
    const a = i / WN_A;
    for (let j = 0; j <= WN_B; j++) {
      const b = j / WN_B;
      let rgb: RGB;
      if (chick) rgb = mixc(hex(0xb59c6a), hex(0x6e5632), 0.5 * vnoise(a * 6, b * 6, 51));
      else {
        // 白い風切羽（羽が重なる段の影と、細い灰色の羽軸の筋）
        const row = 0.5 + 0.5 * Math.sin(a * 8 * Math.PI + b * 2);
        let white = mixc(WHITE, WHITE_SH, 0.12 + 0.22 * row * row + 0.14 * vnoise(a * 9, b * 7, 61));
        // 肩に近い上の羽（雨覆い）は、背中と同じ色に溶ける
        spot.t = 4.2 + 2.0 * (1 - a);
        spot.a = 0.9 - 1.1 * b;
        spot.s = Math.sin(spot.a);
        spot.c = Math.cos(spot.a);
        const dorsal = bodyColor(spot, sex, m);
        const cover = (1 - sm(0.12, 0.62, b + a * 0.5)) * (1 - sm(0.35, 0.9, a));
        white = mixc(white, dorsal, cover * (1 - m.winter));
        rgb = white;
      }
      col.setXYZ(k++, toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2]));
    }
  }
  col.needsUpdate = true;
}

// ---------------------------------------------------------------- そのほかの部品

/** 断面の列から、一度だけ作る形（足・尾） */
function loftStatic(secs: Sec[], ring: number, per: number, colorAt: (t: number, th: number) => RGB): THREE.BufferGeometry {
  const n = (secs.length - 1) * per + 1;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (secs.length - 1);
    ringAt(secs, t, tmpR);
    for (let j = 0; j <= ring; j++) {
      const th = (j / ring) * Math.PI * 2;
      ringPoint(tmpR, th, 0, tmpP);
      pos.push(tmpP.x, tmpP.y, tmpP.z);
      nor.push(tmpP.nx, tmpP.ny, tmpP.nz);
      const c = colorAt(t, th);
      col.push(toLinear(c[0]), toLinear(c[1]), toLinear(c[2]));
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < ring; j++) {
    const a = i * (ring + 1) + j, b = a + 1, c = a + ring + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** 羽毛の生えた足（ももの付け根から、足の指の先まで）。付け根が原点、下へ伸び、先は前へ向かう */
function legGeo(): THREE.BufferGeometry {
  const secs: Sec[] = [
    { y: 0.003, z: 0.000, w: 0.0175, hu: 0.0175, hd: 0.0175 },
    { y: -0.020, z: 0.002, w: 0.0178, hu: 0.0178, hd: 0.0178 },
    { y: -0.038, z: 0.005, w: 0.0180, hu: 0.0178, hd: 0.0170 },
    { y: -0.049, z: 0.014, w: 0.0185, hu: 0.0150, hd: 0.0100 },
    { y: -0.0525, z: 0.030, w: 0.0165, hu: 0.0095, hd: 0.0052 },
    { y: -0.0535, z: 0.044, w: 0.0100, hu: 0.0058, hd: 0.0030 },
    { y: -0.0530, z: 0.0535, w: 0.0016, hu: 0.0012, hd: 0.0010 },
  ];
  return loftStatic(secs, 6, 2, (t, th) => {
    // 白〜灰の羽毛。足の指の先（前の端）は黒い爪
    const claw = sm(5.55, 6.0, t);
    const base = mixc(hex(0xf1f0ea), hex(0xd8d4c8), 0.25 + 0.3 * vnoise(t * 3, th * 2, 71));
    return mixc(base, hex(0x1a1816), claw);
  });
}

/** 短い黒い尾（先は白）。付け根が原点、後ろ（-z）へ。平たい楔の形 */
function tailGeo(): THREE.BufferGeometry {
  const secs: Sec[] = [
    { y: 0.003, z: 0.000, w: 0.024, hu: 0.016, hd: 0.014 },
    { y: 0.002, z: -0.022, w: 0.034, hu: 0.0150, hd: 0.0125 },
    { y: -0.001, z: -0.046, w: 0.041, hu: 0.0125, hd: 0.0105 },
    { y: -0.006, z: -0.064, w: 0.0415, hu: 0.0095, hd: 0.0085 },
    { y: -0.011, z: -0.076, w: 0.0350, hu: 0.0065, hd: 0.0058 },
    { y: -0.014, z: -0.0805, w: 0.0140, hu: 0.0028, hd: 0.0025 },
  ];
  return loftStatic(secs, 8, 2, (t, th) => {
    const tip = sm(3.6, 4.4, t);
    // 外側の羽は白っぽく
    const edge = sm(0.7, 1.0, Math.abs(Math.cos(th))) * 0.35;
    const k = Math.min(1, tip * 0.95 + edge * sm(2, 3, t));
    return mixc(hex(0x16120f), hex(0xe9e7e0), k);
  });
}

/** 広げた翼（右。左は x を反転）。肩が原点、横（+x）へ。初列風切が指のように開く */
function spreadWingGeo(): THREE.BufferGeometry {
  const pts: [number, number][] = [
    [0, 0.046], [0.07, 0.05], [0.14, 0.043], [0.21, 0.03], [0.262, 0.012],
    // 先端から後ろへ（初列風切のぎざぎざ）
    [0.272, -0.004], [0.252, -0.012], [0.262, -0.026], [0.238, -0.03], [0.244, -0.046], [0.218, -0.046], [0.218, -0.062],
    [0.19, -0.058], [0.186, -0.074], [0.158, -0.068], [0.15, -0.082], [0.12, -0.078], [0.1, -0.088], [0.07, -0.082], [0.04, -0.08], [0, -0.066],
  ];
  const shape = new THREE.Shape();
  pts.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape);
  // 平面（x, y）→（x, 0, z）。z が前
  g.rotateX(-Math.PI / 2);
  g.scale(1, 1, -1);
  const p = g.getAttribute('position');
  const col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    // ふくらみ（肩が高く、先が反る）
    p.setY(i, 0.012 * Math.sin(Math.min(1, x / 0.27) * Math.PI * 0.8) - 0.01 * (x / 0.27) ** 2);
    const shaft = sm(0.9, 1, Math.sin(x * 120)) * 0.1;
    const c = mixc(WHITE, WHITE_SH, 0.2 + shaft + 0.2 * vnoise(x * 30, z * 30, 83));
    col.push(toLinear(c[0]), toLinear(c[1]), toLinear(c[2]));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- 部品の材質

const mats = new Map<string, THREE.Material>();
function flat(key: string, color: number, extra: Partial<THREE.MeshLambertMaterialParameters> = {}): THREE.MeshLambertMaterial {
  let m = mats.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) { m = patchMaterial(new THREE.MeshLambertMaterial({ color, ...extra }), { key: `raicho-${key}` }); mats.set(key, m); }
  return m;
}
/** 頂点の色（翼・足・尾） */
const vcol = () => flat('vc', 0xffffff, { vertexColors: true });
/** 尾・広げた翼（裏表とも見える） */
const vcol2 = () => flat('vc2', 0xffffff, { vertexColors: true, side: THREE.DoubleSide });

let legG: THREE.BufferGeometry | null = null, tailG: THREE.BufferGeometry | null = null, wingSpG: THREE.BufferGeometry | null = null;
let eyeG: THREE.BufferGeometry | null = null, combG: THREE.BufferGeometry | null = null;

// ---------------------------------------------------------------- 見える形

export interface RaichoView {
  root: THREE.Group;
  update(a: RaichoSubject, dt: number, time: number, doy: number): void;
  /** 姿勢を直接決める（確かめ用） */
  debugPose(p: Partial<Pose>): void;
  tris(): number;
}

interface BirdBuild {
  group: THREE.Group;
  setLook(sex: RaichoSex, m: Plumage): void;
  pose(p: Pose): void;
  tris(): number;
  dispose(): void;
}

/** 1 羽ぶんの形を作る（大人・ヒナ） */
function buildBird(sex: RaichoSex, chick: boolean): BirdBuild {
  const group = new THREE.Group();
  const secs: Sec[] = BASE.map((b) => ({ ...b }));
  const body = new THREE.Mesh(buildBodyGeo(), bodyMaterial('init', null));
  body.frustumCulled = false;
  group.add(body);
  const wings: { mesh: THREE.Mesh; side: number }[] = [];
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(buildWingGeo(), vcol());
    m.frustumCulled = false;
    wings.push({ mesh: m, side });
    group.add(m);
  }
  tailG ??= tailGeo();
  legG ??= legGeo();
  wingSpG ??= spreadWingGeo();
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.128 - DROP, -0.1);
  tailPivot.rotation.x = 0.28;
  tailPivot.add(new THREE.Mesh(tailG, vcol()));
  group.add(tailPivot);
  const legs: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.03, 0.062, 0.002);
    hip.add(new THREE.Mesh(legG, vcol()));
    legs.push(hip);
    group.add(hip);
  }
  // 広げた翼
  const spread: THREE.Group[] = [];
  for (const sx of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.052, 0.168 - DROP, 0.026);
    const m = new THREE.Mesh(wingSpG, vcol2());
    if (sx < 0) m.scale.x = -1;
    pivot.add(m);
    pivot.visible = false;
    spread.push(pivot);
    group.add(pivot);
  }
  // 目と肉冠（頭について動く）
  eyeG ??= new THREE.SphereGeometry(1, 6, 4);
  combG ??= new THREE.SphereGeometry(1, 6, 3);
  const head = new THREE.Group();
  const eyeMat = flat('eye', 0x0b0a09);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(eyeG, eyeMat);
    e.scale.set(0.0036, 0.0066, 0.0066);
    e.position.set(sx * 0.0228, 0.002, 0.0035);
    head.add(e);
  }
  const combs: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(combG, flat('comb', 0xc4141a, { emissive: 0x2a0204 }));
    // 眼の上の、あざやかな赤い肉冠
    c.position.set(sx * 0.0172, 0.0145, 0.003);
    combs.push(c);
    head.add(c);
  }
  group.add(head);

  const bodyGeo = body.geometry, wingGeos = wings.map((w) => w.mesh.geometry);
  let curKey = '';
  let sexNow = sex, mixNow: Plumage = { summer: 0, autumn: 0, winter: 1 };
  const comb = (visible: boolean, size: number) => {
    for (const c of combs) { c.visible = visible; c.scale.set(0.0028 * size, 0.0052 * size, 0.0165 * size); }
  };
  const bird: BirdBuild = {
    group,
    setLook(sx, m) {
      const t = bodyTexture(sx, m, chick);
      if (t.key === curKey) return;
      curKey = t.key;
      sexNow = sx;
      mixNow = m;
      body.material = bodyMaterial(t.key, t.tex);
      wings.forEach((w, i) => { void w; paintWing(wingGeos[i], sexNow, mixNow, chick); });
      // 肉冠：オスは大きく（夏）、冬も残る。メスは小さい（夏の繁殖期だけ）
      if (chick) comb(false, 0);
      else if (sexNow === 'm') comb(true, 0.8 + 0.4 * (1 - mixNow.winter));
      else comb(mixNow.summer > 0.3, 0.5);
    },
    pose(p) {
      shape(p, secs, chick);
      fillBody(bodyGeo, secs);
      bodyGeo.computeVertexNormals();
      // 縫い目の法線をそろえる
      const n = bodyGeo.getAttribute('normal') as THREE.BufferAttribute, A = n.array as Float32Array;
      for (let i = 0; i < RINGS; i++) {
        const a = (i * (RING + 1)) * 3, b = (i * (RING + 1) + RING) * 3;
        for (let q = 0; q < 3; q++) { const v = (A[a + q] + A[b + q]) * 0.5; A[a + q] = A[b + q] = v; }
      }
      wings.forEach((w, i) => { fillWing(wingGeos[i], secs, w.side); wingGeos[i].computeVertexNormals(); w.mesh.visible = p.spread < 0.2; });
      // 頭に付くもの：目と肉冠は、頭の断面（I_EYE）の位置と向きに合わせる
      ringAt(secs, I_EYE, tmpR);
      head.position.set(0, tmpR.cy, tmpR.cz);
      head.rotation.x = Math.atan2(tmpR.uz, tmpR.uy);
      // 体の上下・前のめり・横ゆれ
      group.position.y = p.air + p.bob;
      group.rotation.set(p.lean, 0, p.roll);
      // 足：歩きで前後に振り、飛ぶときはたたむ
      legs.forEach((l, i) => {
        const ph = i ? 1 : -1;
        l.rotation.x = Math.sin(p.step) * 0.55 * ph + p.tuck * 1.2;
        l.position.y = 0.062 - 0.03 * p.crouch + Math.max(0, Math.sin(p.step + (i ? 0 : Math.PI))) * 0.007 * (1 - p.crouch);
        l.visible = p.crouch < 0.7;
      });
      // 尾：飛ぶとき扇のように開く
      tailPivot.scale.set(1 + 0.4 * p.spread, 1, 1);
      tailPivot.rotation.x = 0.28 - 0.3 * p.spread;
      tailPivot.position.y = 0.128 - DROP - 0.03 * p.crouch;
      // 広げた翼：はばたく（体の前後の軸まわり）
      spread.forEach((s, i) => {
        s.visible = p.spread > 0.2;
        s.rotation.set(0, 0, (i ? -1 : 1) * (p.flap + 0.12));
      });
    },
    tris() {
      let n = bodyGeo.index!.count / 3;
      n += wingGeos.reduce((a, g) => a + g.index!.count / 3, 0);
      n += tailG!.index!.count / 3 + 2 * (legG!.index!.count / 3);
      n += 2 * (eyeG!.index!.count / 3) + 2 * (combG!.index!.count / 3);
      return Math.round(n);
    },
    dispose() { bodyGeo.dispose(); wingGeos.forEach((g) => g.dispose()); },
  };
  bird.setLook(sex, { summer: 0, autumn: 0, winter: 1 });
  bird.pose(NEUTRAL);
  group.traverse((o) => { o.layers.set(LAYER_NEAR); (o as THREE.Mesh).castShadow = true; });
  return bird;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);

interface Chick {
  g: THREE.Group;
  ox: number; oz: number; h: number; ph: number; walk: number;
  view: BirdBuild;
}

/** 地面を歩く 1 羽（と、連れているヒナ）の見た目と動き */
export function createRaicho(sex0: RaichoSex = 'f'): RaichoView {
  const root = new THREE.Group();
  const adult = buildBird(sex0, false);
  const hen = new THREE.Group();
  hen.add(adult.group);
  root.add(hen);
  let sex = sex0, size = 0;
  const chicks: Chick[] = [];
  const P: Pose = { ...NEUTRAL };
  let phase = 0, peckT = 0, heading = 0, init = false;
  let dbgPose: Partial<Pose> | null = null;
  let ownChicks = 0;

  const pose = (a: RaichoSubject, dt: number, time: number) => {
    const sp = Math.hypot(a.vx, a.vz);
    const mode: RaichoMode = a.mode ?? (sp > 0.05 ? 'walk' : 'peck');
    let tg: Pose;
    if (mode === 'walk') {
      phase += dt * (3 + sp * 9);
      tg = { ...NEUTRAL, hx: 0.014 * Math.sin(phase + 0.7), hy: 0.0025 * Math.sin(phase * 2), step: phase, roll: 0.05 * Math.sin(phase), bob: 0.0022 * Math.sin(phase * 2), pitch: 0.06, lean: 0.02 };
      if (sp < 0.04) tg = { ...tg, step: P.step, roll: 0, bob: 0, hx: 0, hy: 0 };
    } else if (mode === 'peck') {
      peckT += dt;
      const cyc = (peckT * 0.9 + a.id * 0.37) % 1;
      // 頭を下げてついばみ、すぐ戻す（数回続けて、間に頭を上げる）
      const burst = Math.floor(peckT * 0.9 + a.id * 0.37) % 4 === 3 ? 0 : 1;
      const down = burst * sm(0.0, 0.18, cyc) * (1 - sm(0.3, 0.52, cyc));
      const slow = sp > 0.04;
      if (slow) phase += dt * (3 + sp * 9);
      tg = {
        ...NEUTRAL, hx: 0.052 * down, hy: -0.15 * down + 0.012 * (1 - burst), pitch: 1.0 * down - 0.05 * (1 - down), lean: 0.1 * down + 0.02,
        step: slow ? phase : P.step, roll: slow ? 0.04 * Math.sin(phase) : 0, bob: -0.004 * down,
      };
    } else if (mode === 'alert') {
      // 首をまっすぐ伸ばして、あたりを見る
      tg = { ...NEUTRAL, hx: -0.012, hy: 0.032, pitch: -0.12, slim: 1, lean: -0.05, bob: 0.004, step: P.step };
    } else if (mode === 'crouch') {
      tg = { ...NEUTRAL, crouch: 1, hx: -0.014, hy: -0.004, pitch: 0.05, slim: -0.2, step: P.step };
    } else {
      // fly：羽ばたいて低く飛ぶ・滑空
      const glide = mode === 'glide';
      const w = glide ? 0 : Math.sin(time * 26 + a.id);
      tg = {
        ...NEUTRAL, hx: 0.01, hy: 0.01, pitch: -0.08, lean: glide ? -0.04 : -0.18 - 0.05 * w, spread: 1, flap: glide ? 0.22 : 0.62 * w + 0.12,
        air: a.air ?? 0.6, tuck: 1, step: P.step, bob: glide ? 0 : 0.01 * w,
      };
    }
    const k = mode === 'fly' || mode === 'glide' ? 12 : mode === 'peck' ? 18 : 6;
    for (const key of Object.keys(tg) as (keyof Pose)[]) {
      if (key === 'step') { P.step = tg.step; continue; }
      if (key === 'flap') { P.flap = tg.flap; continue; }
      P[key] = lerp(P[key], tg[key], ease(dt, key === 'air' ? 10 : k));
    }
    if (dbgPose) Object.assign(P, dbgPose);
  };

  const chickSetup = (n: number) => {
    while (chicks.length > n) { const c = chicks.pop()!; root.remove(c.g); c.view.dispose(); }
    while (chicks.length < n) {
      const i = chicks.length;
      const v = buildBird('f', true);
      const g = new THREE.Group();
      g.add(v.group);
      // ヒナの大きさ：全長 12〜13 cm ほど（推定）
      g.scale.setScalar(0.33);
      root.add(g);
      const ang = 2.4 + i * 1.1;
      chicks.push({ g, ox: Math.sin(ang) * 0.5, oz: Math.cos(ang) * 0.5, h: ang, ph: i * 1.7, walk: 0, view: v });
    }
    ownChicks = n;
  };

  return {
    root,
    debugPose(p) { dbgPose = p; },
    tris: () => adult.tris(),
    update(a, dt, time, doy) {
      if (!init) { heading = a.heading; init = true; }
      root.position.set(a.x, a.y, a.z);
      let d = a.heading - heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      heading += d * Math.min(1, dt * 7);
      hen.rotation.y = heading;
      const s = (a.size ?? 36.9) / (RAICHO_REF_LEN * 100);
      if (s !== size) { size = s; hen.scale.setScalar(s); }
      pose(a, dt, time);
      if (a.sex && a.sex !== sex) sex = a.sex;
      adult.setLook(sex, plumageAt(doy));
      adult.pose(P);
      // ヒナ
      const n = a.brood ?? 0;
      if (n !== ownChicks) chickSetup(n);
      if (n) {
        const mode = a.mode ?? 'walk';
        for (let i = 0; i < chicks.length; i++) {
          const c = chicks[i];
          c.view.setLook('f', plumageAt(doy));
          // 親のまわりに集まる。親が警戒すると、ヒナはじっとうずくまる
          const hold = mode === 'alert' || mode === 'crouch' || mode === 'fly' || mode === 'glide';
          const tr = 0.5 + 0.18 * i + 0.1 * Math.sin(time * 0.6 + c.ph);
          const ta = c.h + Math.sin(time * 0.35 + c.ph) * 0.6;
          const tx = Math.sin(ta) * tr, tz = Math.cos(ta) * tr;
          const dx = tx - c.ox, dz = tz - c.oz, dd = Math.hypot(dx, dz);
          const mv = hold ? 0 : Math.min(dd, (0.12 + Math.hypot(a.vx, a.vz) * 0.8) * dt * (dd > 0.05 ? 1 : 0));
          if (dd > 0.01 && mv > 0) {
            c.ox += dx / dd * mv; c.oz += dz / dd * mv; c.walk += dt * 7;
            let dh = Math.atan2(dx, dz) - c.g.rotation.y;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            c.g.rotation.y += dh * Math.min(1, dt * 6);
          }
          c.g.position.set(c.ox, 0, c.oz);
          const moving = mv > 0.0005;
          const peck = !hold && !moving ? Math.max(0, Math.sin(time * 1.3 + c.ph)) : 0;
          const cp: Pose = {
            ...NEUTRAL, crouch: hold ? 1 : 0, step: c.walk, hx: moving ? 0.014 * Math.sin(c.walk) : 0, roll: moving ? 0.07 * Math.sin(c.walk) : 0,
            pitch: moving ? 0.05 : 0.15 + 0.7 * peck, hy: -0.05 * peck,
          };
          c.view.pose(cp);
        }
      }
    },
  };
}
