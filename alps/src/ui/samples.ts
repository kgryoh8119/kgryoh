// 録音素材の読み込みと下ごしらえ（出どころとライセンスは data/sources/sounds.md、作り方は scripts/build-sounds.py と build-calls.py）。
// 続く音（風・雨・沢）は、終わりと始まりを重ねて継ぎ目のないくり返しにし、足音は 1 歩ずつの始まりを探しておく。
import { fetchBytes } from '../sim/data.ts';
import { STEP_SLOT, STEP_SLOTS, type StepKind } from './stepslots.ts';

export type LoopName = 'wind' | 'rain' | 'stream';
export interface Samples {
  loops: Record<LoopName, AudioBuffer>;
  /** 1 歩ぶんの音（種類の中から、前と違うものを選ぶ） */
  step(kind: StepKind): { buf: AudioBuffer; at: number; dur: number };
  /** 近くに落ちた雷 1 回。FAR_BOLT 秒から先は、割れる音のないあとの響き */
  thunder: AudioBuffer;
  /** ウグイスの「ホーホケキョ」（前と違う回を選ぶ） */
  uguisu(): { buf: AudioBuffer; at: number; dur: number };
}

/** 遠くの雷として鳴らし始める所（秒） */
export const FAR_BOLT = 2.3;
/** uguisu.mp3 の並び：1 回ぶんの枠（秒）と回数（scripts/build-calls.py） */
export const CALL_SLOT = 2, CALLS = 3;

/** くり返しの継ぎ目をなくす：両端（音声の圧縮で付く無音）を捨て、終わりの fade ぶんを始まりに重ねる */
export function seamless(x: Float32Array, trim: number, fade: number): Float32Array<ArrayBuffer> {
  const a = x.subarray(trim, x.length - trim), n = a.length - fade, out = new Float32Array(n);
  out.set(a.subarray(0, n));
  for (let i = 0; i < fade; i++) {
    const k = ((i + 0.5) / fade) * Math.PI / 2;
    out[i] = a[i] * Math.sin(k) + a[n + i] * Math.cos(k);
  }
  return out;
}

/** 枠の中で音が始まる所（秒）。圧縮で少しずれるので、大きさから探す */
export function onsets(x: Float32Array, rate: number, slot = STEP_SLOT): number[] {
  const n = Math.round(slot * rate), out: number[] = [];
  for (let s = 0; s + n * 0.8 <= x.length; s += n) {
    const e = Math.min(x.length, s + n);
    let top = 0;
    for (let i = s; i < e; i++) top = Math.max(top, Math.abs(x[i]));
    let i = s;
    while (i < e && Math.abs(x[i]) < top * 0.08) i++;
    out.push(Math.max(0, i / rate - 0.004));
  }
  return out;
}

/** 種類の中から、前と違う枠を選ぶ */
export function pickStep(kind: StepKind, last: number, r: number): number {
  const [a, n] = STEP_SLOTS[kind];
  const i = last - a, had = i >= 0 && i < n && n > 1;
  const j = Math.floor(r * (had ? n - 1 : n));
  return a + (had && j >= i ? j + 1 : j);
}

export async function loadSamples(ctx: BaseAudioContext, dir: string): Promise<Samples> {
  const get = async (name: string) => {
    const b = await fetchBytes(`${dir}${name}.mp3`);
    return new Promise<AudioBuffer>((ok, no) => { ctx.decodeAudioData(b.slice().buffer as ArrayBuffer, ok, no)?.catch?.(no); });
  };
  const [wind, rain, stream, steps, thunder, calls] = await Promise.all((['wind', 'rain', 'stream', 'steps', 'thunder', 'uguisu'] as const).map(get));
  const loop = (b: AudioBuffer) => {
    const x = seamless(b.getChannelData(0), Math.round(b.sampleRate * 0.12), Math.round(b.sampleRate * 1.5));
    const o = ctx.createBuffer(1, x.length, b.sampleRate);
    o.copyToChannel(x, 0);
    return o;
  };
  const on = onsets(steps.getChannelData(0), steps.sampleRate);
  let last = -1, call = -1;
  return {
    loops: { wind: loop(wind), rain: loop(rain), stream: loop(stream) },
    step(kind) {
      last = pickStep(kind, last, Math.random());
      // 音声の圧縮で全体が少し後ろへずれることがあるので、長さは次の枠の手前までに抑える
      return { buf: steps, at: on[last] ?? last * STEP_SLOT, dur: 0.4 };
    },
    thunder,
    uguisu() {
      call = (call + 1 + Math.floor(Math.random() * (call < 0 ? CALLS : CALLS - 1))) % CALLS;
      return { buf: calls, at: call * CALL_SLOT, dur: CALL_SLOT - 0.05 };
    },
  };
}
