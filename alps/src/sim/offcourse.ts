// コース外（登山道の外）の歩行：地面のマスのむずかしさ、必要な技術と装備、1 m 進むごとの事故の起こりやすさ、
// 雪崩・崩落、高山植物。描画には依存しない。game.ts からは walk と substep の数か所で呼ぶ。
//
// 数値の出どころ：
// ・傾きの帯（15・28・35・45・60°）と歩き方・必要な物は改善指示書 4 章。A〜E の考え方は長野県「信州 山のグレーディング」
// ・雪崩は 30〜45°（特に 35° 前後）で起きやすく、表層は「古い雪 1 m の上に新雪 30 cm・氷点下」、全層は「春・暖気・雨のあと」（同 4 章の出典）
// ・それ以外の倍率・確率は「推定」（ゲームの値）。下で推定と書いたものは、実測ではない
import { clamp, smoothstep } from './noise.ts';
import { mulberry32, range, type Rng } from './rng.ts';
import {
  F, S, SURFACES, digCrater, exposureAt, fromLonLat, gradAt, heightBase, inField, snowAt, trailDistAt, type SurfaceId, type Terrain,
} from './terrain.ts';
import { has } from './gear.ts';
import { gullyMul } from './lost.ts';
import { say } from './log.ts';
import { markIncident } from './incident.ts';
import { airTemp } from './weather.ts';
import { rainStep } from './water.ts';
import { windNow } from './wind.ts';
import { dayOfYear } from './season.ts';
import { litAt } from './shade.ts';
import { startSlide } from './hazards.ts';
import { mayTread } from './yards.ts';
import { pickSources, spawnRock } from './rockfall.ts';
import type { Fitness } from './body.ts';
import type { GameState } from './state.ts';

const DEG = 180 / Math.PI;

// ---------------------------------------------------------------- 5 つの技術値

export type TechId = 'walk' | 'rock' | 'snow' | 'navi' | 'balance';
export type Tech = Record<TechId, number>;
export const TECH_LABEL: Record<TechId, string> = { walk: '歩行', rock: '岩稜', snow: '雪上', navi: '読図', balance: 'バランス' };
/** 経験（歩いた m）がこのくらい貯まると、のびしろの 6 割が身につく（推定） */
const EXP_M: Tech = { walk: 60000, rock: 5000, snow: 12000, navi: 12000, balance: 8000 };
export const noExp = (): Tech => ({ walk: 0, rock: 0, snow: 0, navi: 0, balance: 0 });

/** 技術値 0〜100。ふつうの会社員・記録なしで 40。レベル・特殊スキル・主人公の種類・歩いた経験で変わる */
export function techOf(f: Fitness, trip?: Partial<Tech>): Tech {
  const sk = f.skills ?? [];
  const out = noExp();
  const lv = Math.min(24, ((f.climbLevel ?? 1) - 1) * 1.6);
  for (const k of Object.keys(out) as TechId[]) {
    const m = (f.exp?.[k] ?? 0) + (trip?.[k] ?? 0);
    out[k] = 40 + lv + 25 * (1 - Math.exp(-m / EXP_M[k]));
  }
  if (sk.includes('navi')) out.navi += 30;
  if (sk.includes('rockwalk')) out.rock += 20;
  if (sk.includes('veteran')) out.walk += 12;
  if (sk.includes('ultra')) { out.walk += 15; out.balance += 15; }
  if (sk.includes('porter')) { out.walk += 15; out.balance += 10; }
  if (sk.includes('gorilla')) { out.rock += 50; out.balance += 40; out.navi -= 30; }
  if (sk.includes('bear')) { out.walk += 40; out.rock += 25; out.snow += 25; out.balance += 30; }
  if (sk.includes('kid')) { out.rock -= 12; out.snow -= 12; out.balance -= 5; }
  if (sk.includes('giant')) { out.rock -= 12; out.balance -= 10; }
  if (sk.includes('baby') || sk.includes('gentle')) out.balance -= 10;
  for (const k of Object.keys(out) as TechId[]) out[k] = clamp(out[k], 5, 100);
  return out;
}

// ---------------------------------------------------------------- 地面のマス

/** A 歩ける・B 急・C 手もつく・D よじ登る・E ロープが要る・X 進めない */
export type Grade = 'A' | 'B' | 'C' | 'D' | 'E' | 'X';
export const GRADE_LABEL: Record<Grade, string> = { A: 'ふつうに歩ける', B: '急な斜面', C: '手もつく急斜面', D: 'よじ登る斜面', E: 'ロープが要る', X: '進めない崖' };
export const BANDS = [15, 28, 35, 45, 60] as const;

/** 崩れやすさ・浮石の多さ・濡れたときの滑りやすさ（0〜1、推定） */
const NATURE: Partial<Record<SurfaceId, [number, number, number]>> = {
  [S.FOREST]: [0.15, 0.05, 0.5],
  [S.MEADOW]: [0.3, 0.15, 0.8],
  [S.HAIMATSU]: [0.05, 0.05, 0.3],
  [S.SCREE]: [0.75, 0.8, 0.3],
  [S.ROCK]: [0.2, 0.3, 0.9],
  [S.WATER]: [0.2, 0.4, 0.3],
};

export interface OffCell {
  /** 傾き（度）。15 m 格子の分のなまりを補正したもの */
  deg: number;
  grade: Grade;
  /** 45° 以上で、ロープが要る */
  rope: boolean;
  /** 地面の種類（表示用） */
  kind: string;
  surf: SurfaceId;
  loose: number;
  float: number;
  wetSlip: number;
  /** 積雪（m）と硬さ 0（ふかふか・腐れ雪）〜1（凍っている） */
  snow: number;
  hard: number;
}

/**
 * 15 m 格子の傾きは、実際よりなまる。槍の穂先のまわりの DEM5A（5 m）と比べると、平均の傾き（tan）は
 * 45〜60° の所で 1.04 倍、35〜45° の所で 1.3 倍だった（山頂から 25 m より外の 65 点）。
 * ほかの岩場の 5 m の標高は持っていないので、岩は 1.15 倍、ガレは 1.05 倍とする（推定）
 */
const sharpen = (g: number, surf: number) => g * (surf === S.ROCK ? 1.15 : surf === S.SCREE ? 1.05 : 1);

const cellIx = (t: Terrain, x: number, z: number) =>
  clamp(Math.round(z / t.cell), 0, t.nz - 1) * t.nx + clamp(Math.round(x / t.cell), 0, t.nx - 1);

/**
 * 平らな所に付いた崖の線（地図の landforml 7501。川岸の護岸や道ばたの土手で、傾きのまん中の値は 5°）。
 * 上高地の川べりや登山口が「岩の崖」で通れなくなるので、となりのマスとの高さの差がどれも 3.2 m（12°）より小さいときは崖としない。
 * 岩がけ（7509、岩の印もつく）と土がけ（7521）は、緩く見えても崖のまま
 */
export function lowBank(t: Terrain, i: number): boolean {
  if ((t.flags[i] & (F.CLIFF | F.EARTH | F.ROCK)) !== F.CLIFF) return false;
  const { nx, h, cell } = t, lim = cell * 0.2126;
  return [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1].every((d) => Math.abs((h[i + d] ?? h[i]) - h[i]) < lim);
}

/** 進めないマス：地図の岩崖・土崖の印か、60° 以上。マスの中では一定（入れる・入れないの境がはっきりする） */
function cliffCell(t: Terrain, i: number): boolean {
  if (t.flags[i] & (F.CLIFF | F.EARTH) && !lowBank(t, i)) return true;
  const { nx, nz, h, cell } = t, ix = i % nx, iz = (i - ix) / nx;
  const x0 = Math.max(0, ix - 1), x1 = Math.min(nx - 1, ix + 1), z0 = Math.max(0, iz - 1), z1 = Math.min(nz - 1, iz + 1);
  const g = Math.hypot((h[iz * nx + x1] - h[iz * nx + x0]) / ((x1 - x0) * cell), (h[z1 * nx + ix] - h[z0 * nx + ix]) / ((z1 - z0) * cell));
  return sharpen(g, t.ground[i]) >= Math.sqrt(3);
}
export const cliffAt = (t: Terrain, x: number, z: number) => cliffCell(t, cellIx(t, x, z));

/** 槍の穂先（yari.ts）は、専用の道と壁の判定がある。ここでは扱わない */
export function spireArea(t: Terrain, x: number, z: number): boolean {
  const Y = t.yari;
  return !!Y && Math.abs(x - Y.x) <= 95 && Math.abs(z - Y.z) <= 95 && heightBase(t, x, z) >= Y.y - 72;
}

/** 雪の硬さ：気温が低いと凍り、暖かい昼は緩む。冬は、風の強い尾根ほど締まる（推定） */
export function snowHardness(season: string, airC: number, light: number, rain: number, exposure: number): number {
  if (season === 'winter') return clamp(0.3 + 0.65 * exposure, 0, 1);
  const melt = clamp((airC + 2) / 8, 0, 1) * (0.45 + 0.55 * light);
  return clamp(1 - 0.85 * melt - 0.3 * rain, 0.1, 1);
}

export function cellAt(t: Terrain, x: number, z: number, hard = 0.6): OffCell {
  const i = cellIx(t, x, z), f = t.flags[i];
  const ground = t.ground[i] as SurfaceId;
  const crater = t.craters.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  const snow = snowAt(t, x, z);
  const base: SurfaceId = crater ? S.SCREE : ground;
  const [gx, gz] = gradAt(t, x, z);
  let deg = Math.atan(sharpen(Math.hypot(gx, gz), ground)) * DEG;
  const cliff = cliffCell(t, i);
  let [loose, float, wetSlip] = NATURE[base] ?? [0.3, 0.2, 0.5];
  if (f & F.GRAVEL) { loose = 0.9; float = 0.9; }
  // 土崖のとなりは崩れやすい
  if (((t.flags[i - 1] ?? 0) | (t.flags[i + 1] ?? 0) | (t.flags[i - t.nx] ?? 0) | (t.flags[i + t.nx] ?? 0)) & F.EARTH) loose = Math.min(1, loose + 0.4);
  const onSnow = snow > 0.12;
  let kind = !cliff && lowBank(t, i) ? '低い段差' : f & F.CLIFF ? '岩の崖' : f & F.EARTH ? '土の崖' : cliff ? '岩壁' : onSnow ? (f & F.SNOWFIELD ? '雪渓' : hard > 0.6 ? '硬い雪' : '柔らかい雪') : f & F.GRAVEL ? 'ガレ' : SURFACES[base].name;
  if (crater) kind = '崩れた跡';
  let g: Grade;
  // 印だけの崖は、格子の傾きが緩く出ていても 45° 以上とみなす
  if (cliff) { g = 'X'; deg = Math.max(deg, 45); } else {
    // マスの中の細かい所で 60° を超えても、マスとしては入れるので 59° まで（入れる・入れないはマスで決める）
    deg = Math.min(deg, 59);
    const n = BANDS.findIndex((b) => deg < b);
    // 崩れやすいガレ・凍った雪は、28〜35° でも 1 段むずかしい
    const up = n === 2 && ((onSnow && hard > 0.7) || (!onSnow && loose >= 0.75)) ? 1 : 0;
    g = (['A', 'B', 'C', 'D', 'E'] as Grade[])[n + up];
  }
  return { deg, grade: g, rope: !cliff && deg >= 45, kind, surf: onSnow ? S.SNOW : base, loose: onSnow ? 0.1 : loose, float: onSnow ? 0 : float, wetSlip: onSnow ? 0 : wetSlip, snow, hard: onSnow ? hard : 0 };
}

// ---------------------------------------------------------------- はまらないための下調べ

const reachCache = new WeakMap<Float32Array, Uint8Array>();
/**
 * 登山道から、崖のマスを通らずに行ける所（15 m のマスを上下左右にたどる）。
 * 滑り落ちて崖に囲まれた棚に止まることがあり、そこは「それでも進む」を選べば崖を下りられるようにする
 */
export function reachable(t: Terrain): Uint8Array {
  const old = reachCache.get(t.h);
  if (old) return old;
  const { nx, nz, cell } = t, N = nx * nz;
  const r = new Uint8Array(N), q: number[] = [];
  for (const tr of t.trails) for (const p of tr.pts) for (const ox of [-3, 0, 3]) for (const oz of [-3, 0, 3]) {
    const ix = Math.round((p.x + ox) / cell), iz = Math.round((p.z + oz) / cell);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
    const i = iz * nx + ix;
    if (!r[i] && !cliffCell(t, i)) { r[i] = 1; q.push(i); }
  }
  while (q.length) {
    const i = q.pop()!, ix = i % nx;
    for (const j of [ix > 0 ? i - 1 : -1, ix < nx - 1 ? i + 1 : -1, i - nx, i + nx]) {
      if (j < 0 || j >= N || r[j] || cliffCell(t, j)) continue;
      r[j] = 1; q.push(j);
    }
  }
  reachCache.set(t.h, r);
  return r;
}

// ---------------------------------------------------------------- 足りるか（技術と装備）

export type Footwear = 'light' | 'boots' | 'winter';
export interface OffGear {
  shoes: Footwear;
  crampons: 'none' | 'light' | 'full';
  axe: boolean;
  /** ロープ・ハーネスを持ち、結び合う仲間がいる */
  rope: boolean;
  mate: boolean;
  helmet: boolean;
  poles: boolean;
  packL: number;
}

export function offGear(s: GameState): OffGear {
  const g = s.gear, p = s.player;
  return {
    shoes: has(g, 'boots') ? 'winter' : p.charaId === 'runner' || p.fit.skills?.includes('ultra') ? 'light' : 'boots',
    crampons: has(g, 'crampons') ? 'full' : has(g, 'spikes') ? 'light' : 'none',
    axe: has(g, 'axe'), rope: has(g, 'rope'), mate: s.party.length > 0, helmet: p.helmetOn && has(g, 'helmet'), poles: has(g, 'poles'), packL: g.pack.liters,
  };
}

/** この地面で使う技術 */
export const techFor = (c: OffCell): TechId => (c.surf === S.SNOW ? 'snow' : c.deg >= 28 || c.surf === S.ROCK ? 'rock' : 'walk');

/** 足りない物（空なら足りている） */
export function lacking(c: OffCell, tech: Tech, g: OffGear): string[] {
  const out: string[] = [];
  if (c.grade === 'X' || c.grade === 'A') return out;
  if (g.shoes === 'light') out.push('足首まである靴');
  const need = c.rope ? 65 : c.grade === 'D' ? 58 : c.grade === 'C' ? 35 : 20;
  const k = techFor(c);
  if (tech[k] < need) out.push(`${TECH_LABEL[k]}の技術`);
  if (c.deg >= 28 && c.surf === S.SNOW) {
    if (g.crampons !== 'full' && (c.hard > 0.45 || c.deg >= 35)) out.push(g.crampons === 'light' ? '10 本爪以上のアイゼン' : 'アイゼン');
    if (c.deg >= 35 && !g.axe) out.push('ピッケル');
  }
  if ((c.deg >= 35 || c.grade === 'D') && !g.helmet) out.push('ヘルメット');
  if (c.rope) {
    if (!g.rope) out.push('ロープ・ハーネス');
    if (!g.mate) out.push('仲間');
  }
  return out;
}

// ---------------------------------------------------------------- 事故の起こりやすさ λ（1 m あたり）

export interface OffCond {
  tech: Tech;
  gear: OffGear;
  /** 背負う重さ（感じ方こみ）と体重 */
  kg: number;
  bodyKg: number;
  tired: number;
  wet: number;
  dark: number;
  fog: number;
  wind: number;
  exposure: number;
  careful: boolean;
  hurry: boolean;
  fracture: 0 | 1 | 2;
  ankle: number;
  head: number;
  mental: number;
  shake: number;
  /** 主人公の滑りやすさ */
  slipMul: number;
  /** ハプニングの多さ */
  level: number;
}

/** ロープで結び合って、確保しながら進めるか */
export const roped = (c: OffCell, g: OffGear) => g.rope && g.mate && c.deg >= 35;

/** λ：地面 × 傾き × 地質 × 濡れ・凍結 × 暗さ・霧 × 疲れ × 荷物 × 動きやすさ × 技術 × 装備 × 急ぎ方（倍率はどれも推定） */
export function lambda(c: OffCell, o: OffCond): number {
  const steep = c.deg >= 28, rocky = c.surf === S.ROCK || c.surf === S.SCREE;
  // 登山道の slipRate（1 秒あたり、25°）の地面の値を、ふつうに歩く速さ 0.4 m/s で 1 m あたりに直す
  const base = (SURFACES[c.surf].slip * 0.15) / 0.4;
  const fSlope = clamp(Math.exp((c.deg - 25) / 8), 0.3, 80);
  // 森・草・ハイマツは、つかむ物があって岩よりずっと落ちにくいが、急になると土や草で滑る
  const soft = c.surf === S.FOREST || c.surf === S.HAIMATSU || c.surf === S.MEADOW;
  const fGeo = (1 + 0.6 * c.loose + 0.4 * c.float) * (soft ? 1 + smoothstep(20, 35, c.deg) : 1);
  const fWet = 1 + c.wetSlip * o.wet;
  // 雪：緩い雪ならアイゼンなしでも歩けるが、凍った 30° 以上では 10 倍以上滑りやすい
  let fIce = 1;
  if (c.surf === S.SNOW) {
    const bare = 1.2 + c.hard ** 1.7 * (4 + 9 * smoothstep(15, 32, c.deg));
    fIce = o.gear.crampons === 'full' ? 1 : o.gear.crampons === 'light' ? 1.1 + (bare - 1.2) * (0.15 + 0.6 * smoothstep(20, 35, c.deg)) : bare;
    if (steep && !o.gear.axe) fIce *= 1.5;
  }
  const fDark = (1 + 3 * o.dark) * (1 + 0.4 * o.fog);
  const tired = clamp((o.tired - 0.55) / 0.45, 0, 1);
  const fTired = 1 + 3 * tired * tired;
  // 荷物：体重の 2 割を超えると重心が後ろ・高くなる。急な所・岩ほど効く
  const ratio = o.kg / o.bodyKg;
  const fLoad = 1 + 0.5 * Math.min(ratio, 0.2) + Math.max(0, ratio - 0.2) * (steep || rocky ? 6 : 2.5);
  // 大きいザックは、岩や木に引っかかる
  const fMove = 1 + (steep || rocky || c.surf === S.FOREST ? 0.012 * Math.max(0, o.gear.packL - 40) : 0);
  const t = 0.7 * o.tech[techFor(c)] + 0.3 * o.tech.balance;
  const fSkill = Math.exp((40 - t) / 28);
  const fShoes = o.gear.shoes === 'light' ? (c.deg >= 15 || rocky || c.surf === S.SNOW ? 1.6 : 1.1) : o.gear.shoes === 'winter' && c.surf === S.ROCK ? 1.1 : 1;
  const fPoles = !o.gear.poles ? 1 : c.deg < 28 ? 0.8 : rocky && c.deg >= 35 ? 1.15 : 1;
  const fRope = roped(c, o.gear) ? 0.8 : 1;
  const fPace = o.hurry ? 2.6 : o.careful ? 0.4 : 1;
  const fHurt = (o.fracture === 1 ? 2 : o.fracture === 2 ? 1.3 : 1) * (1 + 0.8 * o.ankle) * (1 + 0.6 * o.head) * (o.mental < 25 ? 1.5 : 1);
  const fWind = 1 + (o.wind / 11) ** 2 * o.exposure;
  return o.level * o.slipMul * base * fSlope * fGeo * fWet * fIce * fDark * fTired * fLoad * fMove * fSkill * fShoes * fPoles * fRope * fPace * fHurt * fWind * (1 + 7 * o.shake);
}

/** m 歩いたときに 1 回以上事故を起こす割合 */
export const riskOver = (lam: number, m: number) => 1 - Math.exp(-lam * m);

// ---------------------------------------------------------------- 山行の間の状態

/** 「それでも進む」を選ぶ段：1 技術か装備が足りない斜面・2 ロープなしの 45° 以上・3 崖（囲まれたときだけ） */
export type AskLevel = 1 | 2 | 3;

export interface OffView {
  grade: Grade;
  deg: number;
  kind: string;
  rope: boolean;
  lack: string[];
  /** 100 m 歩いたときに事故を起こす割合（％） */
  risk: number;
}

export interface OffState {
  /** 登山道の乱数の並びを変えないための、別の乱数 */
  rng: Rng;
  /** 背負っている重さ（kg、感じ方こみ） */
  kg: number;
  /** 選んだ「それでも進む」の段（道に戻ると 0） */
  ok: 0 | AskLevel;
  /** 進むかどうかを聞いている */
  ask: { level: AskLevel; x: number; z: number; view: OffView } | null;
  /** 滑り落ちて、まだ道に戻っていない */
  fell: boolean;
  /** 画面に出す足もとのむずかしさ（道の上では null） */
  view: OffView | null;
  viewT: number;
  saidT: Record<string, number>;
  /** この山行で歩いた経験（m） */
  exp: Tech;
  /** 新雪（cm）・雪のゆるみ・積もった雨（mm） */
  newSnow: number;
  /** 強い風で運ばれて、風下の斜面にたまった雪（0〜1）。中央アルプスの八丁坂で使う */
  slab?: number;
  thaw: number;
  rainMm: number;
  /** 雪崩の危険度 0〜3（山の予報） */
  avy: number;
  avyDay: number;
  /** 傷めた高山植物の上を歩いた距離（m） */
  plants: number;
  dist: number;
  avalanches: number;
  collapseT: number;
}

export const newOff = (seed: number, season: string): OffState => ({
  rng: mulberry32(seed * 31 + 11), kg: 10, ok: 0, ask: null, fell: false, view: null, viewT: -1, saidT: {}, exp: noExp(),
  newSnow: season === 'winter' ? 10 : 0, thaw: 0, rainMm: 0, avy: 0, avyDay: -1, plants: 0, dist: 0, avalanches: 0, collapseT: -1e9,
});

function sayOnce(s: GameState, key: string, gap: number, text: string, level: 'info' | 'warn' | 'danger', banner = 0) {
  if (s.t - (s.off.saidT[key] ?? -1e9) < gap) return;
  s.off.saidT[key] = s.t;
  say(s, text, level, banner);
}

const airAt = (s: GameState, y: number) => airTemp(dayOfYear(s.season.month, s.season.day) + s.day, s.clock, y, s.weather);

/** いまの雪の硬さで、その場所のマスを調べる */
export function cellNow(s: GameState, x: number, z: number): OffCell {
  const t = s.terrain;
  return cellAt(t, x, z, snowHardness(s.season.id, airAt(s, heightBase(t, x, z)), s.light, s.weather.now.rain, exposureAt(t, x, z)));
}

export function condNow(s: GameState, kg: number, dark: number, shake = 0): OffCond {
  const p = s.player, exposure = exposureAt(s.terrain, p.x, p.z), h = p.hurt;
  return {
    tech: techOf(p.fit, s.off.exp), gear: offGear(s), kg, bodyKg: p.kg, tired: Math.max(p.breath, p.fatigue) / 100,
    wet: clamp(Math.max(s.weather.now.rain * 1.3, s.off.rainMm / 25), 0, 1), dark, fog: clamp(s.weather.now.fog / 0.018, 0, 1),
    wind: windNow(s, exposure), exposure, careful: p.careful, hurry: p.pace === 'fast',
    fracture: p.fracture, ankle: h?.ankle ?? 0, head: h?.head ?? 0, mental: p.mental, shake,
    slipMul: (p.fit.slipMul ?? 1) * (dark > 0.3 ? p.fit.nightSlipMul ?? 1 : 1), level: s.hazardLevel === 0 ? 0.15 : s.hazardLevel,
  };
}

/** 登山道のすぐ脇（m）。ここまでは登山道と同じ扱い（自動歩行が角を少し切るため） */
export const EDGE_M = 4;

/** コース外の扱いをする所か。d は登山道までの距離。小屋の前庭・広場・テント場・ヘリポート・山頂（yards.ts）は、道の続きとして扱う */
export const isOff = (s: GameState, x: number, z: number, d: number) => !s.sandbox && d > EDGE_M && !spireArea(s.terrain, x, z) && !mayTread(s.terrain, x, z);

const viewOf = (c: OffCell, lack: string[], risk: number): OffView => ({ grade: c.grade, deg: Math.round(c.deg), kind: c.kind, rope: c.rope, lack, risk });

// ---------------------------------------------------------------- 進めるか

export interface Gate {
  /** 進めない理由（進めるなら null） */
  block: string | null;
  /** 登り下りできる傾き（tan）と、歩く速さの倍率 */
  lim: number;
  speed: number;
}

/**
 * 進む先（x, z）へ入れるか。コース外でなければ null（これまでの判定のまま）。
 * 自分の判断で崖へ入ることだけを止める。滑り落ちて崖や棚にいるときは、出る向きへ動ける
 */
export function gate(s: GameState, x: number, z: number, auto: boolean): Gate | null {
  const p = s.player, t = s.terrain, o = s.off;
  const d1 = trailDistAt(t, x, z);
  if (!isOff(s, x, z, d1)) return null;
  const d0 = trailDistAt(t, p.x, p.z);
  if (auto && d1 < 8) return null;
  // 滑り落ちたあと、道へ近づく向きなら、手も使ってよじ登れる（危険は λ で効く）
  if (o.fell && d1 < d0 - 0.01) return { block: null, lim: 3, speed: cliffAt(t, x, z) ? 0.5 : 1 };
  const c = cellNow(s, x, z);
  const cond = condNow(s, o.kg, 0);
  const lack = lacking(c, cond.tech, cond.gear);
  const stop = (level: AskLevel | 0, why: string): Gate => {
    if (level && !auto) o.ask = { level, x: p.x, z: p.z, view: viewOf(c, lack, Math.round(100 * riskOver(lambda(c, cond), 100))) };
    return { block: why, lim: 3, speed: 0 };
  };
  if (c.grade === 'X') {
    // もう崖の中にいる（滑り落ちた）ときは、どちらへも動ける
    if (d0 > EDGE_M && cliffAt(t, p.x, p.z)) return { block: null, lim: 3, speed: 0.4 };
    const i = cellIx(t, p.x, p.z);
    const closed = d0 > EDGE_M && !reachable(t)[i];
    if (!closed) return stop(0, `${c.kind}です。ここから先へは進めません`);
    if (o.ok < 3) return stop(3, 'まわりを崖に囲まれています。動かずに救助を呼ぶのが安全です');
    return { block: null, lim: 3, speed: 0.3 };
  }
  // いまの所と同じかやさしい所へは、足りなくても動ける（引き返せる）
  const here = d0 > EDGE_M ? cellNow(s, p.x, p.z) : null;
  const easier = !!here && here.grade === c.grade && here.deg >= c.deg;
  if (c.rope) {
    if (!lack.length) {
      sayOnce(s, 'rope', 900, 'ロープで結び合い、確保しながら進みます', 'info', 2);
      return { block: null, lim: 1.9, speed: 0.35 };
    }
    if (o.ok < 2 && !easier) return stop(2, cond.gear.rope && cond.gear.mate ? 'ここから先は 45° 以上です。ロープで登り下りする技術か装備が足りません' : 'ここから先は 45° 以上で、ロープが要ります');
    return { block: null, lim: 1.9, speed: 0.6 };
  }
  // 凍った急な雪にアイゼンなしは、10 倍以上滑る
  const ice = c.surf === S.SNOW && c.hard > 0.6 && c.deg >= 28 && cond.gear.crampons !== 'full';
  if (lack.length && (c.grade === 'D' || ice) && o.ok < 1 && !easier) return stop(1, 'ここから先は、あなたのスキルと装備では危険です（滑落しやすい）');
  if (lack.length && c.grade === 'C') sayOnce(s, 'lack', 900, `急な斜面です。足りないもの：${lack.join('・')}。滑落に注意しましょう`, 'warn', 2.2);
  return { block: null, lim: 1.9, speed: c.grade === 'D' ? 0.7 : 1 };
}

/** 「それでも進む」を選んだ */
export function acceptRisk(s: GameState) {
  const a = s.off.ask;
  if (!a) return;
  s.off.ok = Math.max(s.off.ok, a.level) as AskLevel;
  s.off.ask = null;
  say(s, a.level === 3 ? '崖を下りはじめます。落ちれば命にかかわります' : a.level === 2 ? 'ロープなしで進みます。落ちれば大けがです。慎重に' : '危険を承知で進みます。三点支持で慎重に', 'danger', 2.2);
}

// ---------------------------------------------------------------- 歩いたあと

/** 動いた距離を記録する：経験、高山植物、道に戻ったか */
export function offMoved(s: GameState, moved: number, ground: { surf: SurfaceId; onTrail: boolean; chain: boolean; snow: number }) {
  const p = s.player, o = s.off, d = trailDistAt(s.terrain, p.x, p.z);
  if (o.ask && Math.hypot(p.x - o.ask.x, p.z - o.ask.z) > 1.5) o.ask = null;
  const e = o.exp, snowy = ground.snow > 0.12;
  e.walk += moved;
  if (snowy) e.snow += moved; else if (ground.chain || ground.surf === S.ROCK) e.rock += moved;
  if (s.env.slopeDeg > 28) e.balance += moved;
  if (!isOff(s, p.x, p.z, d)) {
    if (d < 2.5) { o.ok = 0; o.fell = false; o.ask = null; }
    o.view = null;
    return;
  }
  o.dist += moved;
  e.navi += moved;
  if (o.fell || snowy) return;
  // 高山植物：森林限界より上のハイマツ・草地・砂礫地（特別保護地区の植物を踏む）
  const w = p.y < 2400 ? 0 : ground.surf === S.HAIMATSU || ground.surf === S.MEADOW ? 1 : ground.surf === S.SCREE ? 0.5 : 0;
  o.plants += moved * w;
  if (o.plants > 6) sayOnce(s, 'plants', 1e9, '高山植物を傷めています。国立公園の植物です。登山道に戻りましょう（記録に残ります）', 'warn', 2.8);
}

/** 1 ステップの判定。コース外なら 1 秒あたりの滑りやすさを返す（コース外でなければ null） */
export function offRate(s: GameState, kg: number, dark: number, shake: number): number | null {
  const p = s.player, o = s.off;
  o.kg = kg;
  const d = trailDistAt(s.terrain, p.x, p.z);
  if (!isOff(s, p.x, p.z, d)) { o.view = null; return null; }
  const c = cellNow(s, p.x, p.z), cond = condNow(s, kg, dark, shake);
  const lam = lambda(c, cond) * gullyMul(s);
  if (s.realT - o.viewT > 0.3 || o.viewT > s.realT || !o.view) {
    o.viewT = s.realT;
    o.view = viewOf(c, lacking(c, cond.tech, cond.gear), Math.round(100 * riskOver(lam, 100)));
  }
  return lam * (p.moving ? p.speed : 0.01 + 0.3 * shake);
}

/** コース外で足を滑らせた：ロープで止まる・転倒（ねんざ）・滑落か転落 */
export function offFall(s: GameState, cause: string) {
  const p = s.player, o = s.off, r = o.rng, g = offGear(s);
  const c = cellNow(s, p.x, p.z);
  if (roped(c, g) && r() < 0.85) {
    s.stats.slips++;
    p.hp -= range(r, 1, 6);
    p.mental -= 8;
    p.mode = 'down'; p.modeT = 1.6;
    say(s, `${cause}：落ちかけたが、ロープで仲間が止めてくれた`, 'warn', 2.5);
    return;
  }
  if (c.deg >= 28) {
    s.stats.slips++;
    o.fell = true;
    startSlide(s, c.deg >= 45 ? `${cause}：転落` : cause);
    p.slide!.off = true;
    // 45° 以上では、滑るより落ちる
    if (c.deg >= 45) { p.slide!.vx *= 2.2; p.slide!.vz *= 2.2; }
    return;
  }
  s.stats.slips++;
  const dmg = range(r, 2, 6);
  p.hp -= dmg;
  p.mental -= 4;
  p.mode = 'down'; p.modeT = 1.2;
  const u = r();
  // ねんざ：浮石と、足首を守らない靴で多い
  if (u < (0.12 + 0.12 * c.float) * (g.shoes === 'light' ? 1.8 : 1)) {
    const h = (p.hurt ??= { ankle: 0, head: 0 });
    h.ankle = clamp(h.ankle + range(r, 0.35, 0.8), 0, 1);
    say(s, `${cause}：転倒して足首をねんざした（歩くのが遅くなる）`, 'danger', 2.5);
  } else if (u > 0.92) {
    p.bleeding = Math.max(p.bleeding, 0.008);
    say(s, `${cause}：転倒して手を切った（軽い出血）`, 'warn', 2.5);
  } else say(s, `${cause}：転倒して手とひざをすりむいた（体力 -${dmg.toFixed(0)}）`, 'warn', 2);
}

/** 骨折の部位（足 65%・腕 35%。割合は推定） */
export function breakBone(s: GameState): string {
  s.player.broken = s.off.rng() < 0.35 ? 'arm' : 'leg';
  return s.player.broken === 'arm' ? '腕を骨折' : '足を骨折';
}

/** コース外から落ちたときの頭のけがと、雪崩に埋まったとき。文を返す */
export function offLanding(s: GameState, sl: { off?: boolean; avalanche?: 'surface' | 'full'; maxSpeed: number; impacts: number }): string[] {
  const p = s.player, r = s.off.rng, out: string[] = [];
  s.off.fell = true;
  if (!sl.off) return out;
  const helmet = p.helmetOn && has(s.gear, 'helmet');
  if (r() < (clamp((sl.maxSpeed - 6) / 16, 0, 0.6) + 0.15 * sl.impacts) * (helmet ? 0.25 : 1)) {
    const v = range(r, 0.3, 1);
    const h = (p.hurt ??= { ankle: 0, head: 0 });
    h.head = Math.max(h.head, helmet ? v * 0.5 : v);
    p.hp -= (helmet ? 6 : 18) * (0.6 + v);
    out.push(helmet ? '頭を打ったが、ヘルメットが守った' : '頭を強く打った');
  }
  if (sl.avalanche && r() < (sl.avalanche === 'surface' ? 0.55 : 0.4)) {
    // 掘り出しは時間との勝負。ビーコン・ゾンデ・スコップがそろうと早い（減り方は推定）
    const mate = s.party.length > 0, kit = (['beacon', 'probe', 'shovel'] as const).filter((k) => has(s.gear, k)).length;
    p.hp -= mate ? range(r, 20, 40) * (1 - 0.18 * kit) : range(r, 35, 75);
    p.core -= mate ? 0.6 - 0.12 * kit : 1.4;
    out.push(!mate ? '雪に埋まり、自力でどうにか抜け出した' : kit === 3 ? '雪に埋まったが、仲間がビーコンとゾンデで位置を突き止め、すぐに掘り出してくれた' : '雪に埋まり、仲間が探し回って掘り出してくれた');
  }
  return out;
}

// ---------------------------------------------------------------- 雪崩・崩落

/** 天気の積み重ね：新雪・ゆるみ・雨。2,500 m の気温で見る（降る量は推定：吹雪で 1 時間に 4 cm、暴風雨で 20 mm） */
export function stepGround(s: GameState, dt: number) {
  const o = s.off, h = dt / 3600, w = s.weather.now, air = airAt(s, 2500);
  o.newSnow = (o.newSnow + (air < 1 ? w.snowfall * 4 * h : 0)) * Math.exp(-h / (air > 2 ? 12 : 60));
  if (s.terrain.region.id === 'kisokoma') {
    // 稜線の風が 12 m/s をこえ、飛ばされる雪があると、数時間で風下にたまる。1 日半ほどで落ち着く（推定）
    const blow = air < 0 && (w.snowfall > 0.05 || o.newSnow > 4) ? smoothstep(12, 24, w.wind * 1.5) : 0;
    o.slab = clamp((o.slab ?? 0) + (blow * h) / 5, 0, 1) * Math.exp(-h / 36);
  }
  o.rainMm = (o.rainMm + w.rain * w.rain * 20 * h) * Math.exp(-h / 24);
  s.terrain.water.rain = rainStep(o.rainMm);
  o.thaw = air > 0 ? Math.min(100, o.thaw + (air + w.rain * 6) * h) : o.thaw * Math.exp(-h / 8);
}

/** 雪崩の起きやすい傾き：30〜45°、いちばんは 37° ごろ。28° より緩い所と 55° より急な所では 0 */
export const avySlope = (deg: number) => smoothstep(28, 34, deg) * (1 - smoothstep(42, 55, deg));

/** 登山道そのものが雪崩の通り道になっている斜面（緯度・経度の折れ線と、幅の半分 m）：八丁坂の、傾きが 31〜42° になる所から乗越浄土まで */
const AVY_PATH: Record<string, { pts: [number, number][]; half: number }> = {
  kisokoma: { pts: [[35.78121, 137.81227], [35.78180, 137.81129], [35.78243, 137.81076], [35.78297, 137.81048]], half: 55 },
};
/** その通り道の中か（0〜1） */
export function avyPath(t: Terrain, x: number, z: number): number {
  const q = AVY_PATH[t.region.id];
  if (!q) return 0;
  let d = Infinity;
  for (let i = 1; i < q.pts.length; i++) {
    const [ax, az] = fromLonLat(t, q.pts[i - 1][1], q.pts[i - 1][0]), [bx, bz] = fromLonLat(t, q.pts[i][1], q.pts[i][0]), ex = bx - ax, ez = bz - az;
    const u = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
    d = Math.min(d, Math.hypot(ax + ex * u - x, az + ez * u - z));
  }
  return 1 - smoothstep(q.half, q.half + 40, d);
}
/** 登山道の上でも起きる雪崩（12 月〜残雪期の八丁坂）。手前で一度知らせ、斜面に入ってからは、歩いた距離だけ危なさが積もる */
export function trailAvalanche(s: GameState, moved: number, busy: boolean) {
  const p = s.player, t = s.terrain, id = s.season.id;
  if (busy || moved <= 0 || !AVY_PATH[t.region.id] || (id !== 'winter' && id !== 'spring')) return;
  const k = avyPath(t, p.x, p.z);
  if (k <= 0) return;
  const a = avalancheAt(s, p.x, p.z, cellNow(s, p.x, p.z)), lv = s.hazardLevel === 0 ? 0.15 : s.hazardLevel;
  // 斜面へ入る手前は、まだ緩い。上の斜面の危なさで知らせる
  const up = Math.max(smoothstep(11, 22, s.off.newSnow), s.off.slab ?? 0, a.p);
  if (up > 0.35) sayOnce(s, 'hatcho', 5400, a.kind === 'full' && a.p >= 0.35 ? '八丁坂の雪がゆるんでいます。全層雪崩のおそれがあります。登らず、朝の冷えこみを待ちましょう' : '八丁坂は雪崩の通り道です。新しい雪か、風でたまった雪があり、とても危険です。引き返すのが安全です', 'danger', 3);
  else if (id === 'winter') sayOnce(s, 'hatcho', 5400, '八丁坂は雪崩の通り道です。立ち止まらず、間をあけて、すばやく抜けましょう', 'warn', 2.6);
  if (a.p > 0.05 && s.off.rng() < 1 - Math.exp(-0.0008 * (a.kind === 'full' ? 0.6 : 1) * a.p * a.p * lv * moved)) startAvalanche(s, a.kind);
}

/** 冬の午後、日の当たらなくなった八丁坂：ゆるんだ雪がかたく凍って滑りやすい（かかる倍率 1〜1.5 は推定） */
export function hatchoIce(s: GameState): number {
  const p = s.player, t = s.terrain;
  if (s.season.id !== 'winter' || !AVY_PATH[t.region.id] || s.clock < 13) return 1;
  const k = avyPath(t, p.x, p.z);
  if (k < 0.2 || airAt(s, p.y) > 0 || litAt(t, p, s.sun) > 0.4) return 1;
  sayOnce(s, 'hatchoIce', 5400, '八丁坂が日陰になり、雪がかたく凍ってきました。アイゼンの爪を全部きかせて、ゆっくり下りましょう', 'warn', 2.6);
  return 1 + 0.5 * k;
}

/** 天気だけで見た危なさ 0〜1（表層・全層） */
export function avyWeather(o: Pick<OffState, 'newSnow' | 'thaw'>, airC: number): { surface: number; full: number } {
  return { surface: airC <= 0.5 ? smoothstep(15, 40, o.newSnow) : 0, full: smoothstep(20, 70, o.thaw) };
}

/** その場所の雪崩の危なさ 0〜1.5。風下（冬の季節風は北西なので南東向きとする。推定）ほど表層が高い */
export function avalancheAt(s: GameState, x: number, z: number, c: OffCell): { kind: 'surface' | 'full'; p: number } {
  const w = avyWeather(s.off, airAt(s, heightBase(s.terrain, x, z)));
  const [gx, gz] = gradAt(s.terrain, x, z), g = Math.hypot(gx, gz) || 1;
  const lee = Math.max(0, (-gx / g) * 0.707 + (-gz / g) * 0.707);
  const k = avySlope(c.deg) * (c.surf === S.SNOW ? 1 : 0) * (s.terrain.ground[cellIx(s.terrain, x, z)] === S.FOREST ? 0.4 : 1);
  // 八丁坂：24 時間に 20 cm の雪か、強い風のあとは危ない（会社と県の注意から。値は推定）
  const path = avyPath(s.terrain, x, z), fresh = path > 0 ? Math.max(w.surface, path * (airAt(s, 2700) <= 0.5 ? Math.max(smoothstep(11, 22, s.off.newSnow), s.off.slab ?? 0) : 0)) : w.surface;
  const surface = fresh * smoothstep(0.5, 1.2, c.snow) * (1 + 0.5 * lee) * k;
  const full = w.full * smoothstep(0.4, 1, c.snow) * k;
  return surface >= full ? { kind: 'surface', p: surface } : { kind: 'full', p: full };
}

/** 崩れの危なさ 0〜1：大雨のあと・雪どけに、崩れやすい 30° 以上の斜面 */
export const collapseRisk = (c: OffCell, rainMm: number, thaw: number) =>
  smoothstep(28, 36, c.deg) * smoothstep(0.35, 0.8, c.loose) * Math.max(smoothstep(40, 120, rainMm), 0.35 * smoothstep(30, 80, thaw));

/** 雪崩注意の知らせ（山の天気予報として、1 日 1 回まで） */
export function avyNotice(s: GameState) {
  const o = s.off, w = avyWeather(o, airAt(s, 2500));
  const v = s.season.id === 'winter' || s.season.id === 'spring' || (s.season.id === 'autumn' && s.season.month === 11) ? Math.max(w.surface, w.full) : 0;
  o.avy = v > 0.75 ? 3 : v > 0.4 ? 2 : v > 0.12 ? 1 : 0;
  // 中央アルプス：八丁坂は、ふつうより少ない雪でも、風のあとでも危ない
  if (AVY_PATH[s.terrain.region.id] && s.season.id === 'winter') o.avy = Math.max(o.avy, Math.max(smoothstep(11, 22, o.newSnow), o.slab ?? 0) > 0.5 ? 2 : 1);
  if (o.avy < 2 || o.avyDay === s.day) return;
  o.avyDay = s.day;
  say(s, (o.slab ?? 0) > 0.5 && o.newSnow < 11 ? '雪崩注意：稜線の強い風で、風下の斜面に雪がたまっています。30〜45° の雪の斜面には入らないようにしましょう' : w.surface >= w.full ? `雪崩注意：新雪が ${Math.round(o.newSnow)} cm 積もりました。30〜45° の雪の斜面、特に風下は表層雪崩に注意しましょう`
    : '雪崩注意：暖かさと雨で雪がゆるんでいます。30〜45° の雪の斜面は全層雪崩に注意しましょう', 'warn', 2.8);
}

/** コース外を m 歩いたあいだに起きる、雪崩・崩落・落石（自分が横切ることが引き金になる） */
export function offGroundEvents(s: GameState, moved: number, busy: boolean) {
  const p = s.player, t = s.terrain, o = s.off, r = o.rng;
  if (busy || moved <= 0 || !o.view) return;
  const c = cellNow(s, p.x, p.z), lv = s.hazardLevel === 0 ? 0.15 : s.hazardLevel;
  const a = avalancheAt(s, p.x, p.z, c);
  if (a.p > 0.4) sayOnce(s, 'avy', 1800, '雪の斜面から「ワッフ」と沈む音がしました。雪崩が起きやすい斜面です。横切らず、尾根や林へ', 'danger', 2.8);
  if (a.p > 0.05 && r() < 1 - Math.exp(-0.0016 * a.p * a.p * lv * moved)) { startAvalanche(s, a.kind); return; }
  const k = collapseRisk(c, o.rainMm, o.thaw);
  if (k > 0.05 && s.t - o.collapseT > 600 && r() < 1 - Math.exp(-0.0015 * k * lv * moved)) { collapseAt(s); return; }
  // 落石：浮石の多い急な斜面。雨のあと・雪どけに増える
  const wet = Math.max(smoothstep(20, 100, o.rainMm), 0.6 * smoothstep(20, 70, o.thaw));
  if (c.deg > 28 && c.float > 0.5 && r() < 1 - Math.exp(-0.0002 * c.float * (1 + 3 * wet) * lv * moved)) {
    const src = pickSources(s, 2);
    for (const q of src) spawnRock(s, q.x, q.z, range(r, 0.06, 0.25));
    if (src.length) { markIncident(s); say(s, '落石！ 上から石が転がってくる', 'danger', 2); }
  }
}

export function startAvalanche(s: GameState, kind: 'surface' | 'full') {
  const p = s.player;
  s.off.avalanches++;
  s.off.newSnow *= 0.4;
  s.off.fell = true;
  startSlide(s, kind === 'surface' ? '表層雪崩に巻き込まれた' : '全層雪崩に巻き込まれた');
  const sl = p.slide!;
  sl.off = true;
  sl.avalanche = kind;
  sl.vx *= 4; sl.vz *= 4;
  markIncident(s);
}

/** 崩落：進む先の斜面が崩れ、通れなくなる。自分のいる所と登山道は崩さない */
export function collapseAt(s: GameState): boolean {
  const p = s.player, t = s.terrain, R = 7;
  for (const [ahead, side] of [[14, 0], [14, 5], [14, -5], [18, 0]]) {
    const sn = Math.sin(p.heading), cs = Math.cos(p.heading);
    const x = p.x + sn * ahead + cs * side, z = p.z + cs * ahead - sn * side;
    if (!inField(t, x, z, 12) || trailDistAt(t, x, z) < R + 6) continue;
    digCrater(t, x, z, R + 2, 4);
    s.collapses.push({ x, z, r: R, trailId: '' });
    s.events.push({ type: 'terrain' });
    s.off.collapseT = s.t;
    for (let k = 0; k < 4; k++) spawnRock(s, x + range(s.off.rng, -4, 4), z + range(s.off.rng, -4, 4), range(s.off.rng, 0.08, 0.3), 2);
    markIncident(s);
    say(s, '土砂崩れ！ 目の前の斜面が崩れて通れません。迂回するか、引き返しましょう', 'danger', 3);
    return true;
  }
  return false;
}
