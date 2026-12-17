// ヘリコプター：山小屋の荷揚げと、山岳救助。
//   荷揚げ：小屋のヘリポートに降りて荷を下ろす（着陸）か、長い吊り索で荷を吊ってきて下ろし、ごみの袋を吊って帰る。
//           大きな小屋（とくに槍ヶ岳山荘）には、晴れた日の朝にしょっちゅう来る。
//   救助：隊員がワイヤーで降りてきて、けが人と一緒に吊り上げる（自分が救助を呼んだときと、近くの岩場でほかの人が）。
// 飛び方は「始まってからの時間」だけで決まる（heliPose）。早送りしても同じ形で動く。
import type { GameState } from './state.ts';
import type { Terrain } from './terrain.ts';
import { heightAt } from './terrain.ts';
import { clamp, smoothstep } from './noise.ts';
import { hutInfo, hutOpen } from './huts.ts';
import { zoneMap, ZONES } from './zones.ts';
import { say } from './log.ts';

export type HeliJob = 'land' | 'sling' | 'hoist';

export interface Heli {
  id: number;
  /** 荷揚げ・救助（機体の色が違う） */
  kind: 'supply' | 'rescue';
  /** 着陸・吊り下ろし・吊り上げ */
  job: HeliJob;
  /** 行き先の名前（小屋・地点） */
  where: string;
  /** ヘリポート（terrain.helipads の番号）。救助は null */
  pad: number | null;
  /** 行き先の地面（ヘリポートの床・吊り上げる人の足もと） */
  x: number;
  y: number;
  z: number;
  /** 来る向き・帰る向き（行き先から見た方角、ラジアン。sin が x、cos が z） */
  inDir: number;
  outDir: number;
  /** 行き先からの距離ごとの飛ぶ高さ（行き先の地面から m）。途中の尾根を越える */
  inAlt: number[];
  outAlt: number[];
  /** 始まってからの時間（ゲーム内の秒） */
  t: number;
  /** 自分を助けに来た */
  forPlayer: boolean;
  /** 出した知らせ（ビット） */
  said: number;
}

export interface HeliPose {
  x: number;
  y: number;
  z: number;
  /** 機首の向き（sin が x、cos が z） */
  yaw: number;
  /** 機首下げ（+）・横の傾き */
  pitch: number;
  roll: number;
  phase: 'in' | 'work' | 'out';
  /** 吊り索・ホイストのワイヤーの長さ（m）。0 は出していない */
  line: number;
  /** 吊っている物 */
  load: 'none' | 'cargo' | 'bags' | 'rescuer' | 'pair';
  /** スキッドが地面（ヘリポート）に着いている */
  landed: boolean;
  /** ヘリポートに置いてある：下ろした荷・持ち帰るごみの袋・着陸して下ろした箱 */
  padCargo: boolean;
  padBags: boolean;
  boxes: boolean;
  /** 隊員が地面に降りている */
  rescuerDown: boolean;
  /** 行き先の地面からの高さ（m）。低いと強い風（ダウンウォッシュ） */
  agl: number;
}

/** 遠くから来る・帰る距離（m）と時間（秒） */
export const FLY_D = 4200;
export const FLY_IN = 150;
export const FLY_OUT = 130;
/** 現場での時間（秒） */
export const WORK: Record<HeliJob, number> = { land: 110, sling: 72, hoist: 86 };
/** 現場で止まって浮かぶ高さ（m） */
const HOVER: Record<HeliJob, number> = { land: 24, sling: 44, hoist: 38 };
/** 荷揚げの吊り索の長さ（m） */
export const LINE = 34;
/** 持ち帰るごみの袋を置いておく所（ヘリポートの真ん中から x・z、m） */
export const BAG_OFF: [number, number] = [3.5, -2.5];
/** ホイストの腕の高さ（機体の下から）と、隊員の足から吊り具までの高さ */
export const HOIST_ARM = 2.5, HARNESS = 1.3;
const NS = 42;

export const heliEnd = (h: Heli) => FLY_IN + WORK[h.job] + FLY_OUT;
/** 自分の救助：隊員と一緒に吊り上げられて機内に入る時刻 */
export const PLAYER_LIFTED = FLY_IN + 80;

/** ヘリポートの床の高さ（描くときと同じ求め方） */
export function padTop(t: Terrain, x: number, z: number, deck?: boolean) {
  let y = -Infinity;
  if (deck) {
    const H = 7.2;
    for (const [ox, oz] of [[0, 0], [H, H], [-H, H], [H, -H], [-H, -H], [H, 0], [-H, 0], [0, H], [0, -H]]) y = Math.max(y, heightAt(t, x + ox, z + oz));
    return y + 0.6;
  }
  y = heightAt(t, x, z);
  for (let a = 0; a < 6; a++) y = Math.max(y, heightAt(t, x + Math.cos(a) * 6, z + Math.sin(a) * 6));
  return y + 0.05;
}

/** ある向きから来るときの高さの表（行き先から FLY_D まで）。尾根より 70 m 上を、急に上り下りせずに飛ぶ */
function altProfile(t: Terrain, x: number, y: number, z: number, dir: number, hover: number): number[] {
  const sx = Math.sin(dir), sz = Math.cos(dir), cx = Math.cos(dir), cz = -Math.sin(dir);
  const step = FLY_D / NS;
  const a: number[] = [];
  for (let k = 0; k <= NS; k++) {
    const d = k * step;
    let g = -Infinity;
    for (const o of [-40, 0, 40]) {
      const px = clamp(x + sx * d + cx * o, 0, t.width), pz = clamp(z + sz * d + cz * o, 0, t.depth);
      g = Math.max(g, heightAt(t, px, pz) - y);
    }
    a.push(Math.max(g + 70, hover + 70 * smoothstep(0, 900, d)));
  }
  a[0] = hover;
  // 上り下りの角度をおさえる（100 m で 35 m まで）。行き先の真上（0）だけは下げたまま
  const lim = 0.35 * step;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = NS - 1; k >= 1; k--) a[k] = Math.max(a[k], a[k + 1] - lim);
    for (let k = 2; k <= NS; k++) a[k] = Math.max(a[k], a[k - 1] - lim);
  }
  return a;
}

const altAt = (a: number[], d: number) => {
  const f = clamp(d / FLY_D, 0, 1) * NS, i = Math.min(NS - 1, Math.floor(f)), u = f - i;
  return a[i] + (a[i + 1] - a[i]) * u;
};

/** いちばん低く飛べる向きを選ぶ（いくつかの候補から乱数で） */
function bestDirs(s: GameState, x: number, y: number, z: number, hover: number) {
  const t = s.terrain;
  const c: { dir: number; alt: number[]; peak: number }[] = [];
  for (let k = 0; k < 16; k++) {
    const dir = (k / 16) * Math.PI * 2 + s.rng() * 0.2;
    // 地形の外へ出る向きはやめる
    const ex = x + Math.sin(dir) * FLY_D, ez = z + Math.cos(dir) * FLY_D;
    const out = ex < -800 || ez < -800 || ex > t.width + 800 || ez > t.depth + 800;
    const alt = altProfile(t, x, y, z, dir, hover);
    c.push({ dir, alt, peak: Math.max(...alt.slice(0, NS / 2)) + (out ? 400 : 0) });
  }
  c.sort((a, b) => a.peak - b.peak);
  const a = c[Math.floor(s.rng() * 3)], b = c[Math.floor(s.rng() * 4)];
  return { inDir: a.dir, inAlt: a.alt, outDir: b.dir, outAlt: b.alt };
}

export function makeHeli(s: GameState, o: { kind: Heli['kind']; job: HeliJob; where: string; pad: number | null; x: number; y: number; z: number; forPlayer?: boolean; t?: number }): Heli {
  const d = bestDirs(s, o.x, o.y, o.z, HOVER[o.job]);
  return { id: s.nextId++, kind: o.kind, job: o.job, where: o.where, pad: o.pad, x: o.x, y: o.y, z: o.z, ...d, t: o.t ?? 0, forPlayer: !!o.forPlayer, said: 0 };
}

// ---------------------------------------------------------------- 飛び方

const ease = (u: number) => u * u * (3 - 2 * u);

/** 位置と高さ（現場での上下も含む） */
function place(h: Heli, t: number): { x: number; y: number; z: number; phase: HeliPose['phase']; w: number } {
  const hv = HOVER[h.job], W = WORK[h.job];
  if (t < FLY_IN) {
    // 遠くから、だんだん速度を落として行き先の上で止まる
    const u = clamp(t / FLY_IN, 0, 1);
    const d = FLY_D * (1 - u) ** 2;
    return { x: h.x + Math.sin(h.inDir) * d, z: h.z + Math.cos(h.inDir) * d, y: h.y + altAt(h.inAlt, d), phase: 'in', w: 0 };
  }
  const w = t - FLY_IN;
  // 荷を下ろしたら、横に置いてあるごみの袋の真上へ少し動いて吊る
  const k = h.job === 'sling' ? ease(clamp((w - 30) / 10, 0, 1)) : 0;
  const ox = BAG_OFF[0] * k, oz = BAG_OFF[1] * k;
  if (w < W) return { x: h.x + ox, z: h.z + oz, y: h.y + workAlt(h.job, w, hv), phase: 'work', w };
  // 行き先の上でゆっくり向きを変えてから、だんだん速くなって遠ざかる
  const u = clamp((w - W) / FLY_OUT, 0, 1);
  const d = FLY_D * Math.max(0, u - 0.08) ** 2 / 0.92 ** 2;
  // 少し上がってから向きを変え、尾根を越える高さへ（地面に近い所を通らないよう、高いほうに合わせる）
  const last = workAlt(h.job, W, hv) + 6 * ease(clamp(u / 0.08, 0, 1));
  return { x: h.x + ox + Math.sin(h.outDir) * d, z: h.z + oz + Math.cos(h.outDir) * d, y: h.y + Math.max(last, altAt(h.outAlt, d)), phase: 'out', w };
}

/** 現場での高さ（行き先の地面から） */
function workAlt(job: HeliJob, w: number, hv: number): number {
  if (job === 'land') {
    if (w < 8) return hv;
    if (w < 30) return hv * (1 - ease((w - 8) / 22));
    if (w < 90) return 0;
    return hv * ease(clamp((w - 90) / 20, 0, 1));
  }
  if (job === 'sling') {
    // 荷の底が床に着く高さ：LINE + 荷の高さ 1.2
    const touch = LINE + 1.2;
    if (w < 8) return hv;
    if (w < 22) return hv + (touch - hv) * ease((w - 8) / 14);
    if (w < 30) return touch - 0.6;
    if (w < 40) return touch - 0.6 + 6 * ease((w - 30) / 10);
    if (w < 50) return touch + 5.4 - 6.6 * ease((w - 40) / 10);
    if (w < 56) return touch - 1.2;
    return touch - 1.2 + (hv + 4 - touch + 1.2) * ease(clamp((w - 56) / 16, 0, 1));
  }
  return hv;
}

export function heliPose(h: Heli, t = h.t): HeliPose {
  const P = place(h, t);
  const A = place(h, t - 1), B = place(h, t + 1);
  // 進む向きと速さ（現場では機首を来た向きのまま）
  const vx = (B.x - A.x) / 2, vz = (B.z - A.z) / 2;
  const inYaw = h.inDir + Math.PI, outYaw = h.outDir;
  let yaw: number;
  if (P.phase === 'in') yaw = inYaw;
  else if (P.phase === 'work') yaw = inYaw + Math.sin(P.w * 0.21) * 0.04;
  else {
    const u = clamp((t - FLY_IN - WORK[h.job]) / FLY_OUT, 0, 1);
    let d = outYaw - inYaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    yaw = inYaw + d * ease(clamp(u / 0.12, 0, 1));
  }
  // 速さで機首を下げ、止まるときは機首を上げる
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const vf = vx * fx + vz * fz;
  const C = place(h, t + 2), Z = place(h, t - 2);
  const af = (((C.x - P.x) - (P.x - Z.x)) * fx + ((C.z - P.z) - (P.z - Z.z)) * fz) / 4;
  const pitch = clamp(vf * 0.0035 + af * 0.06, -0.22, 0.25);
  const roll = P.phase === 'work' ? Math.sin(P.w * 0.37) * 0.02 : clamp((vx * fz - vz * fx) * 0.01, -0.3, 0.3);
  const w = P.w, job = h.job;
  let line = 0;
  let load: HeliPose['load'] = 'none';
  let padCargo = false, padBags = false, boxes = false, rescuerDown = false;
  if (job === 'sling') {
    line = LINE;
    if (P.phase === 'in' || (P.phase === 'work' && w < 28)) load = 'cargo';
    else if (P.phase === 'work' && w < 52) load = 'none';
    else load = 'bags';
    padCargo = P.phase !== 'in' && w >= 28;
    padBags = P.phase === 'in' || w < 52;
  } else if (job === 'land') {
    boxes = P.phase === 'work' && w > 40;
    padBags = P.phase === 'in' || (P.phase === 'work' && w < 70);
  } else if (P.phase === 'work') {
    const full = HOVER.hoist + HOIST_ARM - HARNESS;
    if (w < 10) line = 0;
    else if (w < 32) { line = 1 + (full - 1) * ease((w - 10) / 22); load = 'rescuer'; }
    else if (w < 55) { line = full; load = 'rescuer'; rescuerDown = true; }
    else if (w < 78) { line = 1 + (full - 1) * (1 - ease((w - 55) / 23)); load = 'pair'; }
    else if (w < 82) { line = 1 * (1 - (w - 78) / 4); load = 'pair'; }
  }
  return {
    x: P.x, y: P.y, z: P.z, yaw, pitch, roll, phase: P.phase, line, load,
    landed: job === 'land' && P.phase === 'work' && w >= 30 && w < 90,
    padCargo, padBags, boxes, rescuerDown, agl: P.y - h.y,
  };
}

// ---------------------------------------------------------------- 毎フレーム（シミュレーション）

/** ヘリが飛べる：明るくて、雨・雪・霧・嵐でない */
export const flyable = (s: GameState) => s.light > 0.45 && (s.weather.kind === 'clear' || s.weather.kind === 'cloudy');

/** 自分の救助で吊り上げているあいだ（動けない） */
export function hoisting(s: GameState): boolean {
  const h = s.helis.find((q) => q.forPlayer);
  return !!h && h.t >= FLY_IN - 5;
}

/** 近くでヘリが降りてくる・吊り上げているときの早送りの上限（見られるように）。なければ null */
export function heliCap(s: GameState): number | null {
  const p = s.player;
  let cap: number | null = null;
  for (const h of s.helis) {
    if (h.forPlayer) { if (h.t > FLY_IN - 40) cap = 2; continue; }
    if (h.t > FLY_IN - 30 && h.t < FLY_IN + WORK[h.job] + 20 && Math.hypot(h.x - p.x, h.z - p.z) < 450) cap = Math.min(cap ?? 4, 4);
  }
  return cap;
}

function dateOf(s: GameState): [number, number] {
  const d = new Date(Date.UTC(2026, s.season.month - 1, s.season.day + s.day));
  return [d.getUTCMonth() + 1, d.getUTCDate()];
}

export function stepHelis(s: GameState, dt: number) {
  const p = s.player, t = s.terrain;
  for (let i = s.helis.length - 1; i >= 0; i--) {
    const h = s.helis[i];
    h.t += dt;
    // 自分の救助：着くまでは自分のいる所を目指す
    if (h.forPlayer && h.t < FLY_IN - 5) { h.x = p.x; h.z = p.z; h.y = p.y; }
    if (h.t > heliEnd(h) && !h.forPlayer) { s.helis.splice(i, 1); continue; }
    if (h.forPlayer) continue;
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    const w = h.t - FLY_IN;
    if (!(h.said & 1) && w > -20 && d < 900) {
      h.said |= 1;
      if (h.kind === 'rescue') say(s, `救助ヘリが${h.where}でけが人を吊り上げている。気を引き締めよう`, 'warn', 2);
      else if (h.job === 'land') say(s, `荷揚げのヘリが${h.where}のヘリポートに降りてくる。近づかず、帽子と荷物をおさえよう`, 'info', 2);
      else say(s, `荷揚げのヘリが${h.where}に荷を吊って運んできた。ヘリポートに近づかないように`, 'info', 2);
    }
    const pose = w > 0 && w < WORK[h.job] ? heliPose(h) : null;
    if (pose && !(h.said & 2) && d < 35 && pose.agl < 30) {
      h.said |= 2;
      say(s, 'ヘリの風（ダウンウォッシュ）で砂ぼこりと小石が飛んでくる！ 離れよう', 'warn', 1.5);
      p.mental = Math.max(0, p.mental - 2);
    }
  }
  s.heliCheck -= dt;
  if (s.heliCheck > 0) return;
  s.heliCheck = 30;
  if (!flyable(s) || s.helis.length >= 2 || s.courseId === 'maruyama') return;
  const [mo, da] = dateOf(s);
  // ---- 荷揚げ（小屋が開いている季節の、朝から夕方まで）
  if (s.clock > 6.3 && s.clock < 16.5) {
    for (let i = 0; i < t.helipads.length; i++) {
      const hp = t.helipads[i];
      const d = Math.hypot(hp.x - p.x, hp.z - p.z);
      if (d > 3500 || s.helis.some((h) => h.pad === i)) continue;
      const info = hutInfo(hp.hut);
      if (!info || !hutOpen(info, mo, da)) continue;
      const yari = hp.hut === '槍ヶ岳山荘';
      // 平均の間隔（秒）：槍ヶ岳山荘はしょっちゅう、朝は多い
      const mean = (yari ? 1100 : 3600) / (s.clock < 11 ? 1.6 : 1);
      let pr = 30 / mean;
      // 小屋に近づいたとき、1 回は見られるように
      if (d < 700 && !s.heliMet.includes(hp.hut)) {
        s.heliMet.push(hp.hut);
        if (yari || s.rng() < 0.5) pr = 1;
      }
      if (s.rng() < pr) {
        const job: HeliJob = s.rng() < (yari ? 0.5 : 0.35) ? 'land' : 'sling';
        s.helis.push(makeHeli(s, { kind: 'supply', job, where: hp.hut, pad: i, x: hp.x, y: padTop(t, hp.x, hp.z, hp.deck), z: hp.z, t: pr === 1 ? 40 : 0 }));
        return;
      }
    }
  }
  // ---- ほかの人の救助（岩場の近く。ハプニングありのとき、まれに）
  if (s.hazardLevel > 0 && !s.helis.some((h) => h.kind === 'rescue') && s.rng() < (30 / (5 * 3600)) * s.hazardLevel) {
    const zm = zoneMap(t), g = t.graph;
    const cand: number[] = [];
    for (let k = 0; k < g.n; k += 3) {
      const z = zm[k];
      if (!z || ZONES[z - 1].level !== 2) continue;
      const d = Math.hypot(g.x[k] - p.x, g.z[k] - p.z);
      if (d > 250 && d < 1500) cand.push(k);
    }
    if (cand.length) {
      const k = cand[Math.floor(s.rng() * cand.length)];
      const name = ZONES[zm[k] - 1].name;
      s.helis.push(makeHeli(s, { kind: 'rescue', job: 'hoist', where: name, pad: null, x: g.x[k], y: heightAt(t, g.x[k], g.z[k]), z: g.z[k], t: 30 }));
    }
  }
}
