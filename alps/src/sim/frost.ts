// 秋の終わりと冬の、足もとと木：落ち葉・霜・霧氷（木）・霜柱とぬかるみ・シモバシラの氷の花・つらら・白い息。
// 気温・雲・風と日付だけで決める。歩く速さは変えない（霜の木道と、落ち葉の坂だけ、少し滑りやすい）。量と速さは推定
import { clamp, smoothstep } from './noise.ts';
import { baseTemp, dayOfYear, fallAt, type SeasonDef } from './season.ts';
import type { GameState } from './state.ts';
import { F, S, V, type Terrain } from './terrain.ts';
import { COVER } from './coverbands.ts';
import { hash2 } from './trees.ts';
import { airTemp } from './weather.ts';

const wrap = (d: number) => ((d - 1) % 365 + 365) % 365 + 1;
type Day = Pick<SeasonDef, 'month' | 'day'>;

// ---------------------------------------------------------------- 落ち葉

/** 地面の落ち葉 0〜1：散った分だけ積もり、3 月 1 日から 4 月 30 日にかけて減る。y は標高（山域のずれを足したもの） */
export function litterOf(se: Day, y: number, later = 0): number {
  const d = dayOfYear(se.month, se.day);
  if (d >= 120 && d < 200) return 0;
  return d < 120 ? fallAt({ month: 2, day: 20 }, y, later).drop * (1 - smoothstep(60, 120, d)) : fallAt(se, y, later).drop;
}
/** 新しい落ち葉の色 1（散ったばかりの黄と赤）→ 0（冬を越した茶色） */
export const litterFresh = (se: Day, y: number) => { const d = dayOfYear(se.month, se.day); return d < 200 ? 0 : 1 - smoothstep(0, 1, fallAt(se, y, 40).drop); };

/** その場所の落ち葉：[広葉樹, カラマツ] 0〜1。15 m の升をなめらかにつなぐ */
export function litterField(t: Terrain): ((x: number, z: number) => [number, number]) | null {
  const se = t.season, vs = t.region.vegShift * 0.5, B = Array.from({ length: 41 }, (_, i) => litterOf(se, i * 100 + vs)), L = Array.from({ length: 41 }, (_, i) => litterOf(se, i * 100 + vs, 12));
  if (Math.max(...B) < 0.02 && Math.max(...L) < 0.02) return null;
  const { nx, nz, cell, ground, veg, h, flags } = t, alps = t.region.alpine || t.region.id === 'tanigawa';
  const at = (T: number[], y: number) => { const f = clamp(y / 100, 0, 39.99), i = Math.floor(f); return T[i] + (T[i + 1] - T[i]) * (f - i); };
  return (x, z) => {
    const fx = clamp(x / cell, 0, nx - 1.001), fz = clamp(z / cell, 0, nz - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    let b = 0, l = 0, y = 0;
    for (let q = 0; q < 4; q++) {
      const k = (iz + (q >> 1)) * nx + ix + (q & 1), w = (q & 1 ? u : 1 - u) * (q >> 1 ? v : 1 - v);
      y += h[k] * w;
      if (ground[k] !== S.FOREST || flags[k] & F.WATER) continue;
      const code = t.shrub?.[k] ?? 0;
      if (veg[k] === V.BROAD) b += w; else if (code === COVER.LARCH) l += w; else if (code === COVER.KASHI) b += w * 0.35; else if (alps) { l += w * 0.55 * (1 - smoothstep(1550, 1900, h[k])); b += w * 0.12; } else b += w * 0.2;
    }
    return [b * at(B, y), l * at(L, y)];
  };
}
/** 足もとの落ち葉 0〜1（足音と滑りやすさ） */
export function litterUnder(t: Terrain, x: number, z: number): number {
  const k = clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);
  if (t.snow[k] > 0.08 || t.ground[k] !== S.FOREST) return 0;
  return litterOf(t.season, t.h[k] + t.region.vegShift * 0.5) * (t.veg[k] === V.BROAD ? 1 : 0.2);
}

// ---------------------------------------------------------------- 霜・霧氷・霜柱（時間で変わる）

export interface Frost {
  /** 霜 0〜1：日陰と、日の当たった所 */
  shade: number; sun: number;
  /** 木に付いた霧氷 0〜1（下の端の標高は rimeLine） */
  rime: number;
  /** 霜柱と、昼のぬかるみ 0〜1（高尾・丹沢の冬の土の道） */
  pillar: number; mud: number;
  /** 決めたか（山行の初めに、前の夜の分を入れる） */
  set: boolean;
}
export const newFrost = (): Frost => ({ shade: 0, sun: 0, rime: 0, pillar: 0, mud: 0, set: false });
/** 晴れた静かな夜は、草や木の床が空気より 4℃ ほど冷える。上高地の谷の底は、冷えた空気がたまってさらに 3℃ 低い（推定） */
const cool = (region: string, y: number) => (region === 'alps' ? 7 - 3 * smoothstep(1550, 1900, y) : 4);
/** 霧氷が木に付く下の端の標高：森の境から 200 m ほど下。低い高尾では付かない */
export const rimeLine = (region: string) => ({ alps: 2200, kisokoma: 2200, akadake: 2200, tanigawa: 1300, fuji: 2200, tanzawa: 1300 } as Record<string, number>)[region] ?? 1e5;
const soily = (region: string) => region === 'takao' || region === 'tanzawa';

/** 前の夜が晴れて静かだったときの、朝の霜 */
export function nightFrost(region: string, doy: number, y: number, dT = 0): number { return smoothstep(0.6, -2, baseTemp(doy, 5, y) + dT - cool(region, y)); }

/** 前の夜の分を入れる。cold：冷えた夜（確認モードの「霜の朝」） */
export function setFrost(s: GameState, cold = false, y = s.player.y) {
  const f = s.cover.frost, d = wrap(dayOfYear(s.season.month, s.season.day) + s.day), r = s.terrain.region.id, dT = cold ? -3 : 0;
  const clear = cold || (s.weather.now.cloud < 0.5 && s.weather.now.wind < 6 && s.weather.now.rain < 0.05);
  const lit = smoothstep(7, 10, s.clock), on = s.clock > 1 && s.clock < 12 ? 1 : 0;
  f.set = true;
  f.shade = clear ? nightFrost(r, d, y, dT) * on * (1 - smoothstep(9, 12, s.clock) * smoothstep(-2, 3, baseTemp(d, 11, y) + dT)) : 0;
  f.sun = f.shade * (1 - lit);
  // 3 時間より長く霧と風が続いた夜は、10 日に 4 日ほどとする（推定）
  f.rime = (cold || hash2(d, 7, 311) < 0.4) && (d > 320 || d < 85) ? 0.8 * smoothstep(-2, -6, baseTemp(d, 5, rimeLine(r) + 150) + dT) * (1 - 0.8 * smoothstep(9, 13, s.clock)) : 0;
  f.pillar = soily(r) && (d > 334 || d < 60) ? smoothstep(0.5, -2, baseTemp(d, 5, y) + dT) * (1 - smoothstep(9, 11.5, s.clock)) : 0;
  f.mud = soily(r) && (d > 334 || d < 60) ? smoothstep(9.5, 12, s.clock) * (1 - smoothstep(16, 19, s.clock)) * 0.8 : 0;
}
/** h は時間。lit は日ざし 0〜1 */
export function stepFrost(s: GameState, h: number, lit: number) {
  const f = s.cover.frost, w = s.weather.now, d = wrap(dayOfYear(s.season.month, s.season.day) + s.day), y = s.player.y, r = s.terrain.region.id;
  if (!f.set) setFrost(s);
  const air = airTemp(d, s.clock, y, s.weather), night = s.sun.elev < 0, calm = w.cloud < 0.5 && w.wind < 6 && w.rain < 0.05 && w.fog < 0.01;
  if (night && calm && air - cool(r, y) < 0) { f.shade = Math.min(1, f.shade + (h / 4) * smoothstep(0.6, -2, air - cool(r, y))); f.sun = f.shade; }
  if (w.rain > 0.1 || air > 6) f.shade = Math.max(0, f.shade - h * 2);
  if (!night) f.shade = Math.max(0, f.shade - h * (0.06 + 0.12 * Math.max(0, air + 1)));
  // 日が当たると、30 分ほどで消える
  f.sun = Math.min(f.shade, Math.max(0, f.sun - h * 2.2 * Math.min(1, lit * 5)));
  // 霧氷：霧と風と −3℃ より下が 3 時間続くと付き、朝 9 時から日なたで減って昼に落ちる
  const ry = rimeLine(r) + 150, ra = airTemp(d, s.clock, ry, s.weather);
  f.rime = clamp(f.rime + (ra < -3 && w.fog > 0.004 && w.wind > 3.3 ? h / 3 : 0) - h * (ra > 0 ? 1 : 0.3 * lit * smoothstep(8, 10, s.clock) * smoothstep(-12, -2, ra) + 0.02), 0, 1);
  if (!soily(r) || !(d > 334 || d < 60)) { f.pillar = f.mud = 0; return; }
  if (air < -0.5) { f.pillar = Math.min(1, f.pillar + (h / 4) * smoothstep(-0.5, -2.5, air)); f.mud = Math.max(0, f.mud - h / 2); }
  else if (lit > 0.1 && air > 1) { const q = Math.min(f.pillar, h * 0.9 * lit); f.pillar -= q; f.mud = Math.min(0.9, f.mud + q * 1.2 + h * 0.12 * lit); } else f.mud = Math.max(0, f.mud - h * 0.06);
}
/** 霜のおりた木の床の滑りやすさの倍率 */
export const frostSlip = (s: GameState, board: boolean) => (board ? 1 + 0.8 * s.cover.frost.shade : 1);

// ---------------------------------------------------------------- シモバシラの氷の花（高尾）

/** 名前は表示しない：もみじ台の北側、一丁平の北側、奥高尾の道ばた（位置は道の上の点から選んだ。推定） */
export const SHIMO_AT: [number, number][] = [/* もみじ台の北 */ [35.62585, 139.23997], /* 一丁平の北 */ [35.62665, 139.22815], /* 一丁平と城山の間 */ [35.62840, 139.22480]];
/** 氷の花の出る日の、濃さ 0〜1：12/10〜1/15、前の 3 日に雨か雪、いちばん寒いときが −1℃ より下。日が当たると消える */
export function shimoAmt(s: GameState): number {
  if (s.terrain.region.id !== 'takao') return 0;
  const d = wrap(dayOfYear(s.season.month, s.season.day) + s.day);
  if (d > 15 && d < 344) return 0;
  const wetDays = s.cover.shimo || [0, 1, 2].some((k) => hash2(d - k, 5, 77) < 0.3);
  if (!wetDays || (!s.cover.shimo && baseTemp(d, 5, 550) > -1)) return 0;
  return s.clock < 4 ? 0 : (1 - smoothstep(9, 10.5, s.clock));
}

// ---------------------------------------------------------------- つらら・白い息

/** 小屋の軒のつらら 0〜1：12〜3 月、屋根に雪があり、昼は 0℃ より上、夜は 0℃ より下の日（日なたは空気より 4℃ 暖かいとする） */
export function icicleAmt(doy: number, y: number, roofSnow: boolean): number {
  const d = wrap(doy);
  if (!roofSnow || (d > 90 && d < 335)) return 0;
  return smoothstep(-0.5, 1.5, baseTemp(d, 14, y) + 4) * smoothstep(0.5, -1.5, baseTemp(d, 5, y));
}
/** 白い息の濃さ 0〜1：10℃ より下で薄く、0℃ より下ではっきり。風が強いと流れて薄い */
export const breathK = (air: number, wind: number) => (air >= 10 ? 0 : (0.25 * smoothstep(10, 5, air) + 0.75 * smoothstep(5, -2, air)) * (1 - 0.6 * smoothstep(4, 14, wind)));

/** 氷の花の場所：道の上のいちばん近い点と、道の向き。北側の道ばた */
export function shimoSpot(t: Terrain, lat: number, lon: number): { x: number; z: number; dx: number; dz: number; side: 1 | -1 } | null {
  const x = (lon - t.meta.lonW) * t.meta.mLon, z = (t.meta.latN - lat) * t.meta.mLat;
  let best: { x: number; z: number; dx: number; dz: number; side: 1 | -1 } | null = null, bd = 150;
  for (const tr of t.trails) if (tr.kind === 'path') for (let i = 1; i < tr.pts.length; i++) {
    const a = tr.pts[i - 1], b = tr.pts[i], d = Math.hypot(b.x - x, b.z - z), l = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < bd && l > 0.1) { bd = d; const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; best = { x: b.x, z: b.z, dx, dz, side: dx > 0 ? -1 : 1 }; }
  }
  return best;
}
