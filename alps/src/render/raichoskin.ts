// ライチョウの羽の絵（コードで描く。写真の画像は使わない）。
//
// 羽を 1 枚ずつ、尾の側から頭の側へ重ねて描く（前の羽が後ろの羽の付け根を隠す。本物の並びと同じ）。
// 絵の横は体の長さ（左が尾、右がくちばし）、縦は背のまん中（0）から腹のまん中（1）まで。左右は同じ絵を使う。
// 模様の見本：立山・室堂の 7 月のオス・メス・ヒナ、5 月の換羽中のつがいの写真を見て形だけ確かめた（data/sources/zukan.md）。
//   メスの夏羽：黄褐色の地に、羽ごとに黒褐色の細い横斑と淡いふち。脇まで褐色で、翼の白はわずか。
//   オスの夏羽：頭・首・胸は黒褐色に細かな淡い横縞と点。背は灰褐色の虫食い模様。翼・腹は白。
import * as THREE from 'three';

export interface Plumage { summer: number; autumn: number; winter: number }
export type RGB = [number, number, number];

/** 断面の番号（raicho.ts の REST と同じ数え方）と、絵の横の位置の対応 */
export interface SkinMap {
  /** 断面 t（0〜n-1）→ 絵の横 0〜1 */
  uOf(t: number): number;
  tOf(u: number): number;
  /** 断面 t での、体のまわりの半分の長さ（m） */
  half(t: number): number;
  /** 絵の横 u での、1 あたりの長さ（m） */
  du(u: number): number;
  /** 目の位置（断面と、背からの角度） */
  eye: { t: number; phi: number };
}

export const SKIN_W = 1024, SKIN_H = 256;

const fract = (x: number) => x - Math.floor(x);
export const hash = (a: number, b: number, c = 0) => fract(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453);
export function vnoise(x: number, y: number, k = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, k), b = hash(ix + 1, iy, k), c = hash(ix, iy + 1, k), d = hash(ix + 1, iy + 1, k);
  return a + (b - a) * u + (c - a) * v * (1 - u) + (d - b) * u * v;
}
export const hex = (h: number): RGB => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const DEG = Math.PI / 180;

/** 表を直線でつなぐ */
function table(xs: number[], ys: number[], x: number) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return lerp(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1]));
  return ys[ys.length - 1];
}

// ---------------------------------------------------------------- 羽 1 枚の模様

/** q：付け根 0 → 先 1、r：左右 -1〜1、s：羽ごとの乱数、t：断面、phi：背からの角度（度） */
type Pattern = (q: number, r: number, s: number, t: number, phi: number) => RGB;

const W0 = hex(0xf4f2ec), W1 = hex(0xd9d6cc), W2 = hex(0xb9b5aa);
const F_BUFF = hex(0xb88f50), F_PALE = hex(0xe2cb98), F_TAWNY = hex(0x9a7038), F_DARK = hex(0x2a1d12);
const M_DARK = hex(0x241d18), M_BROWN = hex(0x4a3b2e), M_GREY = hex(0x857867), M_BUFF = hex(0xb5a07c), M_SPOT = hex(0xe4dccb);

/** 羽の先のふち（0〜1） */
const rim = (q: number, r: number) => Math.min(1, Math.sqrt(Math.max(0, (q - 0.45) / 0.55) ** 2 + r * r));

const white: Pattern = (q, r, s) => {
  const e = rim(q, r);
  const c = mixc(W0, W1, 0.25 * s + 0.35 * sm(0.4, 0, q));
  return mixc(c, W2, 0.24 * sm(0.84, 1, e));
};

const femaleSummer: Pattern = (q, r, s, t, phi) => {
  const head = sm(9.5, 11.5, t);
  // 横斑：羽を横切って、先に向かって弓なり。羽の先ほど間が広い
  const n = lerp(t < 6 ? 3.5 : 2.6, 1.5, head);
  const ph = q * n - 0.3 * r * r + 0.07 * Math.sin(r * 5 + s * 20) + s * 0.12;
  const w = Math.sin(ph * Math.PI * 2);
  // 背は黒みが強く、脇・胸は黄褐色が強い
  const back = sm(80, 45, phi) * (1 - head);
  let c = mixc(mixc(F_BUFF, F_TAWNY, 0.7 * hash(s * 91, 1)), F_PALE, 0.4 * hash(s * 57, 2) + 0.2 * sm(60, 110, phi));
  c = mixc(c, F_DARK, sm(-0.3 - 0.35 * back, 0.12 - 0.2 * back, w) * lerp(0.93, 0.74, head));
  // 淡いふち（うろこに見える）
  const e = rim(q, r);
  c = mixc(c, mixc(F_PALE, W1, 0.35 + 0.3 * back), sm(0.78, 0.93, e) * (0.5 + 0.35 * hash(s * 33, 3)) * (1 - 0.35 * head));
  return c;
};

const maleSummer: Pattern = (q, r, s, t, phi) => {
  const front = sm(5.3, 6.8, t);
  const e = rim(q, r);
  // 頭・首・胸：黒褐色に、細かな淡い横縞。ところどころに白っぽい点
  const w1 = Math.sin((q * 2.8 - 0.3 * r * r + s * 0.4 + 0.08 * Math.sin(r * 7 + s * 9)) * Math.PI * 2);
  let a = mixc(M_DARK, M_BROWN, 0.35 * hash(s * 71, 1));
  a = mixc(a, M_BUFF, sm(0.45, 0.85, w1) * 0.42);
  if (hash(s * 83, 4) < 0.2 + 0.2 * sm(8, 11, t)) a = mixc(a, M_SPOT, sm(0.8, 0.93, q) * sm(0.6, 0.25, Math.abs(r)) * 0.6);
  // 背：灰褐色の地に、黒い虫食い模様
  const w2 = Math.sin((q * 5 - 0.4 * r * r + 0.35 * Math.sin(r * 6 + s * 30) + 0.2 * Math.sin(r * 13 + q * 9 + s * 50)) * Math.PI * 2);
  let b = mixc(M_BROWN, M_GREY, 0.45 + 0.35 * hash(s * 47, 5));
  b = mixc(b, M_DARK, sm(-0.25, 0.35, w2) * 0.8);
  b = mixc(b, M_DARK, sm(0.5, 0.1, Math.abs(r)) * sm(0.35, 0.75, q) * 0.45);
  b = mixc(b, M_GREY, sm(0.84, 0.96, e) * 0.55);
  void phi;
  return mixc(b, a, front);
};

const autumnOf = (male: boolean): Pattern => (q, r, s, t) => {
  // 秋羽：灰色がかった地に、とても細かい波模様
  const w = Math.sin((q * (male ? 5.5 : 4.5) - 0.4 * r * r + 0.3 * Math.sin(r * 6 + s * 30) + 0.16 * Math.sin(r * 14 + q * 8 + s * 50)) * Math.PI * 2);
  let c = mixc(male ? hex(0xa09789) : hex(0xb09c78), male ? hex(0x847a6d) : hex(0x937d5b), hash(s * 61, 6));
  c = mixc(c, male ? hex(0x37302a) : hex(0x44351f), sm(-0.1, 0.45, w) * 0.72);
  c = mixc(c, hex(0xdcd3c0), sm(0.86, 0.97, rim(q, r)) * 0.4);
  if (hash(s * 29, 7) < 0.12) c = mixc(c, F_DARK, sm(0.5, 0.8, q) * 0.6);
  return mixc(c, mixc(c, hex(0x5a4d40), 0.25), sm(10, 12, t));
};
const autumnM = autumnOf(true), autumnF = autumnOf(false);

// ---------------------------------------------------------------- 描く

class Skin {
  readonly px = new Float32Array(SKIN_W * SKIN_H * 3);
  private readonly m: SkinMap;
  constructor(m: SkinMap) { this.m = m; }
  fill(c: RGB) { for (let i = 0; i < this.px.length; i += 3) { this.px[i] = c[0]; this.px[i + 1] = c[1]; this.px[i + 2] = c[2]; } }

  /**
   * 羽 1 枚。t・phi（度）が羽の付け根。L・W は長さと幅（m）、down は後ろ下がりの角度（rad）。
   * shade：付け根の暗さ（前の羽の影）。long：長い風切羽（幅が先まで続く）
   */
  feather(t: number, phi: number, L: number, W: number, down: number, seed: number, pat: Pattern, shade = 0.34, long = false) {
    const m = this.m;
    const u0 = m.uOf(t) * SKIN_W, v0 = (phi / 180) * SKIN_H;
    const mu = m.du(u0 / SKIN_W) / SKIN_W, mv = m.half(t) / SKIN_H;
    const ca = Math.cos(down), sa = Math.sin(down);
    const x1 = Math.min(SKIN_W - 1, Math.ceil(u0 + W / mu)), x0 = Math.max(0, Math.floor(u0 - (L * 1.02 + W * 0.5 * Math.abs(sa)) / mu));
    const ext = L * Math.abs(sa) + W * 0.55;
    const y0 = Math.max(0, Math.floor(v0 - ext / mv)), y1 = Math.min(SKIN_H - 1, Math.ceil(v0 + ext / mv));
    const aaq = Math.max(mu, mv) / (W * 0.5);
    const cut = long ? 0.86 : 0.45;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (u0 - x - 0.5) * mu, dy = (y + 0.5 - v0) * mv;
      const a = dx * ca + dy * sa, b = -dx * sa + dy * ca;
      const q = a / L, r = b / (W * 0.5);
      if (q < 0 || q > 1.05) continue;
      const e = q > cut ? Math.hypot((q - cut) / (1 - cut), r) : Math.abs(r);
      let al = (1 - e) / aaq + 0.5;
      if (al <= 0) {
        // 羽の外のすぐそばに、うすい影
        if (e < 1.22 && q > 0.3) { const k = 1 - 0.13 * (1 - (e - 1) / 0.22), o = (y * SKIN_W + x) * 3; this.px[o] *= k; this.px[o + 1] *= k; this.px[o + 2] *= k; }
        continue;
      }
      // 付け根は前の羽に隠れるので、ぼかして消す
      al = Math.min(1, al) * sm(0, long ? 0.06 : 0.28, q);
      const c = pat(q, r, seed, t, phi);
      const barb = 1 + 0.05 * Math.sin((q * 1.4 - Math.abs(r) * 0.6) * L * 9000) * (long ? 0.4 : 1);
      const k = (1 - shade * sm(0.55, 0.05, q)) * (pat === white ? 1 : barb);
      const o = (y * SKIN_W + x) * 3;
      for (let i = 0; i < 3; i++) this.px[o + i] += (c[i] * k - this.px[o + i]) * al;
    }
  }

  /** 1 点ずつ塗り直す */
  each(u0: number, u1: number, f: (t: number, phi: number, c: RGB) => RGB) {
    const c: RGB = [0, 0, 0];
    for (let x = Math.floor(u0 * SKIN_W); x < Math.ceil(u1 * SKIN_W); x++) {
      const t = this.m.tOf((x + 0.5) / SKIN_W);
      for (let y = 0; y < SKIN_H; y++) {
        const o = (y * SKIN_W + x) * 3;
        c[0] = this.px[o]; c[1] = this.px[o + 1]; c[2] = this.px[o + 2];
        const d = f(t, ((y + 0.5) / SKIN_H) * 180, c);
        this.px[o] = d[0]; this.px[o + 1] = d[1]; this.px[o + 2] = d[2];
      }
    }
  }
}

/** 羽の長さ（m）：頭は細かく、背・尾の付け根は大きい */
const featherLen = (t: number, phi: number) => table([0, 2, 4, 6, 7, 8.5, 10, 11.5, 13, 15], [0.034, 0.032, 0.029, 0.024, 0.0185, 0.013, 0.0098, 0.0072, 0.0056, 0.0042], t) * (t < 6 ? lerp(1, 0.86, sm(60, 100, phi)) : 1);
/** 羽の向き：体に沿って後ろへ、脇ではわずかに下がる */
const fall = (t: number, phi: number) => (t < 6.5 ? 0.18 * sm(15, 60, phi) * sm(170, 120, phi) : 0.05);

/** 腹の白の境目（背からの角度・度）。オスは翼の下から白、メスは脇まで褐色 */
const bellyMale = (t: number) => table([0, 1.5, 5.2, 6.2, 7, 7.6], [100, 104, 108, 128, 158, 400], t);
const bellyFemale = (t: number) => table([0, 1.5, 3, 5, 6, 6.6], [126, 134, 146, 152, 168, 400], t);

function paintAdult(k: Skin, m: SkinMap, male: boolean, mix: Plumage) {
  k.fill(W1);
  const top: Pattern[] = [male ? maleSummer : femaleSummer, male ? autumnM : autumnF, white];
  /** 換羽：羽ごとに、どの季節の羽かを決める（途中の時期は、まだらに入れ替わる） */
  const pick = (s: number): Pattern => {
    const h = hash(s * 113, 9);
    return h < mix.summer ? top[0] : h < mix.summer + mix.autumn ? top[1] : top[2];
  };
  const belly = (t: number) => (male ? bellyMale(t) : lerp(bellyMale(t), bellyFemale(t), Math.min(1, mix.summer + 0.5 * mix.autumn)));
  let id = 0;
  /** 体じゅうの羽を、尾から頭へ。only を満たす所だけ */
  const cover = (t0: number, t1: number, wsh: number, only: (t: number, phi: number, s: number) => Pattern | null) => {
    let u = m.uOf(t0), row = 0;
    const uEnd = m.uOf(t1);
    while (u < uEnd) {
      const t = m.tOf(u), L0 = featherLen(t, 60);
      const half = m.half(t);
      const step = (0.62 * L0) / half * 180;
      for (let phi = row % 2 ? step / 2 : 0; phi <= 180 + step / 2; phi += step) {
        const s = hash(row + t0 * 7, Math.round(phi * 10), id & 1);
        id++;
        const L = featherLen(t, phi) * (0.92 + 0.2 * s);
        const ph = phi + (phi > 1 ? (s - 0.5) * step * 0.35 : 0);
        const tt = m.tOf(Math.max(0, u + ((hash(s * 77, row) - 0.5) * 0.18 * L) / m.du(u)));
        const pat = only(tt, ph, s);
        if (pat) k.feather(tt, ph, L, L * 0.8, fall(tt, ph), s, pat, pat === white ? wsh : wsh === 0 && t > 6 ? 0.36 * sm(7.4, 6.2, t) : 0.36);
      }
      u += (0.4 * L0) / m.du(u);
      row++;
    }
  };
  // 1) 体ぜんたい
  cover(0.2, 15.4, 0.13, (t, phi, s) => (phi + (s - 0.5) * 16 > belly(t) ? white : pick(s)));

  // 2) たたんだ翼（白い風切羽と雨覆い）
  const flight = (dark: number): Pattern => (q, r, s) => {
    let c = mixc(W0, W1, 0.12 + 0.12 * s);
    // 下の羽との段の影と、細い羽軸
    c = mixc(c, W2, 0.5 * sm(0.55, 1, r) + 0.16 * sm(-0.8, -1, r));
    c = mixc(c, hex(0x4a423a), sm(0.13, 0.04, Math.abs(r + 0.25)) * (0.12 + dark) * sm(1, 0.75, q));
    return c;
  };
  const wingLow = male ? 113 : 117;
  // 初列風切：いちばん下で、尾の付け根まで届く
  for (let i = 0; i < 6; i++) k.feather(4.7 - i * 0.08, wingLow - 2 - i * 3.4, 0.142 - i * 0.007, 0.0135, -0.10 - 0.012 * i, 0.1 + i * 0.13, flight(0.5), 0.05, true);
  // 次列風切：上へ重なる
  for (let i = 0; i < 9; i++) k.feather(5.2 - i * 0.16, wingLow - 5 - i * 4.6, 0.096 - i * 0.004, 0.0165, 0.02 - i * 0.004, 0.2 + i * 0.09, flight(0.06), 0.05, true);
  // 大雨覆い・中雨覆い・小雨覆い
  for (let i = 0; i < 9; i++) k.feather(5.55 - i * 0.07, wingLow - 4 - i * 5, 0.048, 0.017, 0.06, 0.3 + i * 0.07, white, 0.1);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) k.feather(5.75 + j * 0.16 - i * 0.05, wingLow - 3 - (i + (j % 2) * 0.5) * 5.2, 0.026 - j * 0.002, 0.0145, 0.1, hash(i, j, 3), white, 0.12);

  // 3) 翼の前と上に、胸の羽・肩羽・三列風切・脇の羽がかぶさる
  const shoulder = male ? 74 : 101;
  const upper = (t: number) => table([0.6, 1.4, 2.6, 4, 5, 5.6], male ? [104, 88, shoulder - 6, shoulder, shoulder + 5, 130] : [130, 112, shoulder + 2, 118, 130, 150], t);
  const lower = male ? (t: number) => table([2, 4.6, 5.4, 5.8], [190, 190, 118, 100], t) : (t: number) => table([1, 2.6, 4, 5.4], [116, 111, 108, 104], t);
  const w = mix.winter;
  cover(0.8, 7.6, 0, (t, phi, s) => {
    if (w > 0.95 && (t > 6.2 || phi < 60)) return null;
    const j = (s - 0.5) * (male ? 13 : 5);
    if (phi + j < upper(t) || t + (s - 0.5) * 0.5 > 5.75) return phi + j * 1.2 > belly(t) ? white : pick(s);
    if (phi + j > lower(t)) return phi + j > belly(t) ? white : pick(s);
    return null;
  });
  // 三列風切・肩羽：大きめの羽を数枚
  if (w < 0.95) for (let i = 0; i < 11; i++) {
    const s = hash(i, 17, 4), t = 2.7 + (i % 6) * 0.42, phi = shoulder - 8 - (i > 5 ? 17 : 0) - 9 * s;
    k.feather(t, phi, 0.031, 0.0205, 0.12, s, pick(s), 0.36);
  }

  // 4) 顔
  const eye = m.eye, hE = m.half(eye.t);
  k.each(m.uOf(11), 1, (t, phi, c) => {
    const dz = (m.uOf(t) - m.uOf(eye.t)) * m.du(m.uOf(eye.t)), dy = ((phi / 180 - eye.phi / Math.PI) * hE);
    const d = Math.hypot(dz, dy);
    let o = c;
    if (male) {
      // 冬のオス：くちばしから目の後ろまでの黒い帯（過眼線）
      const band = sm(0.0062, 0.0035, Math.abs(dy - 0.0005 + dz * 0.12)) * sm(-0.012, -0.004, dz);
      o = mixc(o, hex(0x14110f), band * mix.winter);
      // 夏・秋のオス：のどとくちばしの付け根に白っぽい羽
      const n = hash(Math.floor(phi * 1.7), Math.floor(t * 26), 5);
      if (n > 0.55) o = mixc(o, M_SPOT, 0.55 * (1 - mix.winter) * sm(120, 160, phi) * sm(12, 13.2, t));
    } else o = mixc(o, F_PALE, 0.4 * (1 - mix.winter) * sm(115, 160, phi) * sm(11.5, 13, t));
    // 目のまわり：ごく細い明るい縁
    const ring = sm(0.0060, 0.0054, d) * sm(0.0042, 0.0047, d);
    o = mixc(o, male ? hex(0xb8ac98) : hex(0xe6d8b4), ring * 0.7);
    o = mixc(o, hex(0x0d0b0a), sm(0.0048, 0.0042, d));
    return o;
  });
  bill(k, m, hex(0x1b1a19));
}

/** くちばし：黒くて、背がわずかに明るい。口の合わせ目 */
function bill(k: Skin, m: SkinMap, c0: RGB) {
  k.each(m.uOf(14.4), 1, (t, phi, c) => {
    const edge = 15.02 + 0.25 * Math.cos(phi * DEG * 2) * 0.6 + 0.08 * Math.sin(phi * 0.9);
    let b = mixc(c0, hex(0x4c4a48), 0.4 * sm(50, 0, phi));
    b = mixc(b, hex(0x050505), 0.7 * sm(6, 2, Math.abs(phi - 112)));
    return mixc(c, b, sm(edge - 0.08, edge + 0.08, t));
  });
}

/** ヒナ：黄褐色の綿毛。背に栗色と黒の筋、頭のてっぺんに黒で縁どった栗色、目を通る黒い筋（立山の 7 月の写真で形を確認） */
function paintChick(k: Skin, m: SkinMap) {
  const buff = hex(0xdcc48c), pale = hex(0xefe3bd), chest = hex(0x9a5a28), dark = hex(0x2c1d12);
  k.fill(buff);
  k.each(0, 1, (t, phi) => {
    const x = m.uOf(t) * 90, n = vnoise(x * 0.8, phi * 0.09, 41), f = vnoise(x * 3.4, phi * 0.55, 42);
    let c = mixc(buff, pale, sm(85, 150, phi));
    // 背のまん中の栗色と、その両わきの黒い筋、脇の途切れた筋
    const w = phi + (n - 0.5) * 16;
    if (t < 11) {
      c = mixc(c, chest, sm(20, 11, w) * 0.85);
      c = mixc(c, dark, sm(7, 2, Math.abs(w - 23)) * 0.85);
      c = mixc(c, chest, sm(9, 3, Math.abs(w - 48)) * sm(0.35, 0.6, vnoise(x * 0.35, 3, 43)) * 0.75);
      c = mixc(c, dark, sm(6, 2, Math.abs(w - 62)) * sm(0.45, 0.65, vnoise(x * 0.4, 9, 44)) * 0.7);
    } else {
      const cap = sm(15.2, 14.2, t);
      c = mixc(c, chest, sm(34, 26, w) * cap);
      c = mixc(c, dark, sm(5, 2, Math.abs(w - 36)) * cap * 0.9);
      c = mixc(c, dark, sm(5.5, 2.5, Math.abs(phi - m.eye.phi / DEG - 2)) * 0.75);
    }
    const g = 0.86 + 0.26 * f;
    return [c[0] * g, c[1] * g, c[2] * g];
  });
  const hE = m.half(m.eye.t);
  k.each(m.uOf(12), m.uOf(14.8), (t, phi, c) => {
    const d = Math.hypot((m.uOf(t) - m.uOf(m.eye.t)) * m.du(m.uOf(m.eye.t)), (phi / 180 - m.eye.phi / Math.PI) * hE);
    return mixc(c, hex(0x0d0b0a), sm(0.0056, 0.0046, d));
  });
  bill(k, m, hex(0x4a4846));
}

const cache = new Map<string, THREE.Texture | null>();
const q5 = (v: number) => Math.round(v * 5);

/** 体の絵。季節・性別・換羽の段（5 段）ごとに一度だけ描いて、みんなで使う */
export function bodySkin(sex: 'm' | 'f', m: Plumage, chick: boolean, map: SkinMap): { key: string; tex: THREE.Texture | null } {
  const key = chick ? 'chick' : `${sex}:${q5(m.summer)}:${q5(m.autumn)}:${q5(m.winter)}`;
  if (cache.has(key)) return { key, tex: cache.get(key)! };
  let tex: THREE.Texture | null = null;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = SKIN_W; cv.height = SKIN_H;
    const g = cv.getContext('2d');
    if (g) {
      const k = new Skin(map);
      if (chick) paintChick(k, map);
      else paintAdult(k, map, sex === 'm', { summer: q5(m.summer) / 5, autumn: q5(m.autumn) / 5, winter: q5(m.winter) / 5 });
      const img = g.createImageData(SKIN_W, SKIN_H), d = img.data;
      for (let i = 0, j = 0; i < k.px.length; i += 3, j += 4) { d[j] = k.px[i] * 255; d[j + 1] = k.px[i + 1] * 255; d[j + 2] = k.px[i + 2] * 255; d[j + 3] = 255; }
      g.putImageData(img, 0, 0);
      tex = new THREE.CanvasTexture(cv);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
    }
  }
  cache.set(key, tex);
  return { key, tex };
}
