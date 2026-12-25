// 虫・カエル・夜の鳥・シカの声を、計算で作る（録音は使わない）。
// 声の節回しは聞きなし（カナカナ、ツクツクボーシ、ゴロスケホッホなど）に寄せた推定。高さと速さも一般に言われる範囲から選んだ推定
import { mulberry32 } from '../sim/rng.ts';
import type { VoiceId } from '../sim/voices.ts';

/** 作った声。loop は切れ目なくくり返す（セミ・秋の虫・カエルの合唱）。そうでなければ 1 回分の声 */
export interface Voice { data: Float32Array; loop: boolean; /** 1 回分の声の間（秒。最短と幅） */ gap: [number, number] }
export const VOICE_RATE = 24000;
const TAU = Math.PI * 2;

/** 声を少しずつ作る（一度に作ると画面が止まるので）。budget ミリ秒ぶん進めて、できあがったら声を返す */
export function voiceJob(id: VoiceId): (budget: number) => Voice | null {
  const R = VOICE_RATE, rng = mulberry32(id.length * 977 + id.charCodeAt(0) * 31 + id.charCodeAt(1)), r = (a: number, b: number) => a + rng() * (b - a);
  const LOOP: Partial<Record<VoiceId, number>> = { ezoharu: 9, higurashi: 11, ezozemi: 4, abura: 7, tsukutsuku: 16, korogi: 9, kajika: 10, kaeru: 8 };
  const loop = LOOP[id] !== undefined, len = LOOP[id] ?? { yotaka: 7, fukuro: 4.6, shika: 4.2 }[id as 'yotaka' | 'fukuro' | 'shika'], n = Math.round(len * R), out = new Float32Array(n);
  const jobs: (() => void)[] = [];
  /** 1 つの音：f0→f1 Hz、at 秒から d 秒、大きさ g。am は震え（回/秒と深さ）、h は倍音、buzz はざらつき（その高さのまわり bw Hz に集まった雑音）の割合。くり返しの端は頭へ回す */
  const note = (f0: number, f1: number, at: number, d: number, g: number, o: { a?: number; am?: [number, number]; h?: number; buzz?: number; bw?: number; bow?: number } = {}) => { jobs.push(() => {
    const k = Math.round(d * R), a = Math.min(o.a ?? 0.012, d / 2.2), s = Math.round(at * R);
    const q = Math.exp((-Math.PI * (o.bw ?? 500)) / R), ng = Math.sqrt(1 - q * q) * 1.5;
    let ph = r(0, TAU), y1 = 0, y2 = 0;
    for (let i = 0; i < k; i++) {
      const t = i / R, u = i / k, env = Math.min(1, t / a, (d - t) / a);
      ph += (TAU * (f0 + (f1 - f0) * u + (o.bow ?? 0) * Math.sin(Math.PI * u))) / R;
      let v = Math.sin(ph) + (o.h ? o.h * Math.sin(ph * 2) : 0);
      if (o.buzz) { const y = 2 * q * Math.cos((TAU * f0) / R) * y1 - q * q * y2 + (rng() * 2 - 1) * ng; y2 = y1; y1 = y; v = v * (1 - o.buzz) + y * o.buzz; }
      if (o.am) v *= 1 - o.am[1] * (0.5 + 0.5 * Math.cos(TAU * o.am[0] * t));
      const j = s + i;
      if (loop) out[((j % n) + n) % n] += v * env * g; else if (j >= 0 && j < n) out[j] += v * env * g;
    }
  }); };
  switch (id) {
    case 'ezoharu': // ミョーキン、ミョーキン、ミョーケケケケ。沢山の声が重なって、うねる帯になる
      for (let m = 0; m < 6; m++) {
        const f = r(2500, 3300), g = r(0.3, 1), p = r(0.62, 0.78);
        for (let at = r(0, 3); at < len + 2; at += p * 7 + 1.7) {
          for (let k = 0; k < 6; k++) { note(f * 0.78, f, at + k * p, p * 0.5, g * 0.5, { a: 0.09, am: [92, 0.7], h: 0.3 }); note(f * 1.35, f * 1.28, at + (k + 0.55) * p, p * 0.24, g * 0.6, { a: 0.02, am: [110, 0.6] }); }
          for (let k = 0; k < 11; k++) note(f * 1.2, f * 1.05, at + 6 * p + k * 0.11, 0.075, g * 0.6 * (1 - k * 0.05), { am: [120, 0.5] });
        }
      }
      break;
    case 'higurashi': // カナカナカナ…。だんだん速く、小さく低くなる
      for (let m = 0; m < 5; m++) {
        const f = r(3500, 4200), g = [1, 0.5, 0.3, 0.25, 0.15][m], at = (m * 2.35 + r(0, 0.6)) % len;
        for (let k = 0, t = 0; k < 26; k++) { const u = k / 25, d = 0.155 - 0.05 * u; note(f * (0.9 - 0.06 * u), f * (1.02 - 0.09 * u), at + t, d * 0.74, g * Math.min(1, (k + 1) / 4) * (1 - 0.72 * u), { a: 0.018, h: 0.12 }); t += d; }
      }
      break;
    case 'ezozemi': // ギーーー。途切れない一本調子
      for (let m = 0; m < 7; m++) note(...((f) => [f, f * 0.99] as [number, number])(r(4100, 5000)), m, len, r(0.3, 1), { a: 0.8, am: [Math.round(r(60, 80) * len) / len, 0.55], buzz: 0.92, bw: 260 });
      break;
    case 'abura': // アブラゼミのジリジリと、ミンミンゼミのミーンミンミンミー
      for (let m = 0; m < 6; m++) note(...((f) => [f, f] as [number, number])(r(3300, 6200)), m * 1.1, len, r(0.25, 0.6), { a: 0.7, am: [Math.round(r(32, 46) * len) / len, 0.85], buzz: 1, bw: 1100 });
      for (const [f, at, g] of [[2050, 0.3, 0.5], [2180, 3.6, 0.3]]) for (let k = 0, t = 0; k < 6; k++) { const d = k === 0 ? 1 : k === 5 ? 1.1 : 0.42; note(f * 0.96, f * (k === 5 ? 0.84 : 1), at + t, d * 0.94, g, { a: 0.06, am: [52, 0.5], h: 0.8, bow: 60 }); t += d; }
      break;
    case 'tsukutsuku': // ジー、オーシ、ツクツク×10、ウイヨース×3、ジー
      for (const [f, at, g] of [[3900, 0.3, 1], [4150, 8.4, 0.4]]) {
        let t = at;
        note(f, f, t, 0.9, g * 0.45, { a: 0.2, buzz: 0.9, bw: 600, am: [70, 0.5] }); t += 0.95;
        for (let k = 0; k < 11; k++) { const p = 0.66 - k * 0.018; note(f * 1.05, f * 1.1, t, 0.055, g * 0.7); note(f * 1.05, f * 1.1, t + 0.09, 0.055, g * 0.8); note(f * 0.86, f * 1.02, t + 0.17, p - 0.24, g * 0.75, { a: 0.05, bow: 160, am: [58, 0.35] }); t += p; }
        for (let k = 0; k < 3; k++) { note(f * 0.75, f * 1.08, t, 0.34, g * 0.7, { a: 0.05, bow: 200 }); note(f * 1.08, f * 0.86, t + 0.35, 0.36, g * 0.7, { a: 0.05 }); t += 0.76; }
        note(f, f * 0.94, t, 1.5, g * 0.45, { a: 0.35, buzz: 0.9, bw: 600, am: [70, 0.5] });
      }
      break;
    case 'korogi': // コオロギのコロコロリー、カンタンのルルル、エンマではない草の虫のジー
      for (const [f, p, g, o] of [[3950, 1.5, 0.7, 0], [4200, 1.8, 0.35, 0.7], [3750, 2.25, 0.3, 1.1]]) for (let at = o; at < len + o - 0.01; at += p) for (let k = 0; k < 4; k++) note(f, f * 1.03, at + k * 0.17, k === 3 ? 0.3 : 0.12, g * (0.6 + k * 0.13), { a: 0.025, am: [32, 0.7] });
      note(2350, 2350, 0, len, 0.2, { a: 0.5, am: [Math.round(17 * len) / len, 0.9] });
      for (let m = 0; m < 3; m++) note(...((f) => [f, f] as [number, number])(r(6200, 7800)), m * 2.6, 2.2 + m * 0.5, 0.16, { a: 0.3, buzz: 0.95, bw: 700, am: [44, 0.6] });
      break;
    case 'kajika': // フィ、フィフィフィフィ…。澄んだ笛のような声
      for (let m = 0; m < 5; m++) {
        const f = r(3300, 3900), g = [1, 0.6, 0.45, 0.3, 0.2][m], at = (m * 2.1 + r(0, 0.7)) % len, c = 7 + Math.floor(r(0, 5));
        note(f * 0.92, f * 0.98, at, 0.17, g * 0.6, { a: 0.03 });
        for (let k = 0; k < c; k++) note(f * (0.96 + k * 0.004), f * (1.05 + k * 0.004), at + 0.28 + k * 0.105, 0.07, g * Math.min(1, 0.45 + k * 0.12) * (k > c - 3 ? 0.7 : 1), { a: 0.015, h: 0.06 });
      }
      break;
    case 'kaeru': // モリアオガエルのカララ・コロコロと、ヒキガエルのクックックッ
      for (let m = 0; m < 5; m++) {
        const f = r(1050, 1350), g = [1, 0.7, 0.5, 0.35, 0.25][m];
        for (let at = r(0, 1.6); at < len; at += r(1.7, 3)) { for (let k = 0; k < 4; k++) note(f * 1.05, f * 0.92, at + k * 0.075, 0.05, g * 0.7, { a: 0.008, h: 0.35 }); if (rng() < 0.6) for (let k = 0; k < 3; k++) note(f * 0.8, f * 0.72, at + 0.46 + k * 0.12, 0.07, g * 0.5, { a: 0.012, h: 0.3 }); }
      }
      for (const [f, at] of [[640, 0.9], [700, 4.8]]) for (let k = 0; k < 9; k++) note(f * 0.94, f * 1.05, at + k * 0.21, 0.12, 0.34, { a: 0.03, h: 0.25 });
      break;
    case 'yotaka': // キョキョキョキョキョ…。早口の同じ音が続く
      for (let k = 0; k < 44; k++) note(1500, 2050, 0.05 + k * 0.152, 0.075, 0.8 * Math.min(1, (k + 2) / 6), { a: 0.012, h: 0.3, bow: 150 });
      break;
    case 'fukuro': // ホッホ、ゴロスケホッホ
      for (const [f0, f1, at, d, g] of [[395, 380, 0.05, 0.24, 0.8], [385, 365, 0.38, 0.36, 0.9], [360, 375, 2.5, 0.1, 0.5], [375, 390, 2.63, 0.1, 0.55], [395, 385, 2.77, 0.1, 0.55], [385, 375, 2.9, 0.12, 0.5], [405, 385, 3.12, 0.24, 0.9], [385, 350, 3.46, 0.6, 1]]) note(f0, f1, at, d, g, { a: 0.045, h: 0.12, am: [5, 0.1] });
      break;
    case 'shika': // フィーーーヨーー。高く上がって、下がりながら消える
      note(720, 1250, 0.05, 0.75, 0.55, { a: 0.2, h: 0.4 });
      note(1250, 1420, 0.72, 1.15, 0.8, { a: 0.09, h: 0.35, bow: 120, buzz: 0.08, bw: 900 });
      note(1400, 620, 1.8, 1.5, 0.75, { a: 0.12, h: 0.45, buzz: 0.12, bw: 900 });
      note(560, 470, 3.2, 0.7, 0.25, { a: 0.12, h: 0.5, buzz: 0.25, bw: 600 });
      break;
  }
  let k = 0;
  return (budget) => {
    const t0 = performance.now();
    while (k < jobs.length) { jobs[k++](); if (performance.now() - t0 > budget) return null; }
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < n; i++) out[i] *= 0.8 / (peak || 1);
    return { data: out, loop, gap: id === 'yotaka' ? [3, 7] : id === 'fukuro' ? [14, 30] : id === 'shika' ? [20, 45] : [0, 0] };
  };
}
export const renderVoice = (id: VoiceId): Voice => voiceJob(id)(Infinity)!;
