// 音（Web Audio）。足音・風・雨・沢・雷・ウグイスは録音素材（ui/samples.ts）を使い、ほかはその場で合成する。
//   録音は歩き始めてから読む。読めないとき・画質「低」・省電力では、これまでどおり全部を合成で鳴らす。
//   録音の風・雨・沢の下にも合成の音を薄く敷いて、くり返しを目立たなくする。
//   風・雨・足音・熊鈴・小鳥・沢・雷・地震・落石などの山の音と、
//   害獣対策の道具・カメラ・登頂・演出・ボタンの音。
// 場所のある音（沢・ヘリ・落石・雷・動物・鳥・登山者）は、その向きと距離から聞こえる（計算は sim/acoustics.ts）。
// ブラウザは、画面に触れるまで音を出せないので、最初のタップで鳴らし始める。
import { SONGS } from '../sim/birdsong.ts';
import { birdRhythm } from '../sim/chorus.ts';
import { gameDoy, monthOfDoy } from '../sim/zukan.ts';
import { clamp } from '../sim/noise.ts';
import { GUST } from '../sim/wind.ts';
import { BROOK_RANGE, brooksNear, fade, muffle, occlusion, soundDelay, spaceAt, type Space, type Src } from '../sim/acoustics.ts';
import type { GameEvent, GameState } from '../sim/state.ts';
import { WEATHER } from '../sim/weather.ts';
import { groundAt, heightAt, S } from '../sim/terrain.ts';
import { heliPose } from '../sim/heli.ts';
import { bodySound, hutMood, onWood, stepExtras, stepSound, type StepExtra } from '../sim/bodysound.ts';
import { VOICES, voiceEnv, voicesAt, type VoiceId } from '../sim/voices.ts';
import { freshAt } from '../sim/cover.ts';
import { VOICE_RATE, voiceJob, type Voice } from './voicesynth.ts';
import { FAR_BOLT, loadSamples, type LoopName, type Samples } from './samples.ts';

export type SoundMode = 'on' | 'low' | 'off';

export interface Sound {
  mode(): SoundMode;
  setMode(m: SoundMode): void;
  /** 耳の場所と向き（カメラ） */
  listen(q: Ear): void;
  /** 毎フレーム：山の音（風・雨・足音・熊鈴・小鳥） */
  update(s: GameState | null, dt: number, paused: boolean): void;
  event(e: GameEvent, s: GameState): void;
  /** 演出の始まり */
  sting(kind: string): void;
  /** ボタン */
  click(): void;
  /** 写真 */
  shutter(): void;
  /** アルペン踊りの伴奏（メロディーだけ） */
  alpen(): void;
  /** 雷：dist（m）離れた所で光った */
  thunder(dist: number): void;
  /** やぶを分ける音と鼻息（姿の見えないクマ） */
  rustle(x: number, y: number, z: number): void;
  /** 図鑑の鳥・けものの声 */
  voice(id: string): void;
  /** 録音素材を使うか（軽くしたい端末では使わない） */
  recorded(on: boolean): void;
  /** 場所のある鳥の声 */
  sing(id: string, x: number, y: number, z: number): void;
  /** 試しに聞く（確認モード）。天気や季節によらず、dist（m）離れた所の音を、歩いているときと同じ鳴らし方で鳴らす */
  audition(id: 'bolt' | 'uguisu' | VoiceId, dist: number): Promise<Heard>;
  /** 試しに鳴らしている音を止める */
  hush(): void;
}

/** 試しに聞いた結果：録音で鳴らした・合成の音で鳴らした・音を「なし」にしている・鳴らせなかった */
export type Heard = 'rec' | 'synth' | 'off' | 'none';

export interface Ear { x: number; y: number; z: number; dx: number; dy: number; dz: number }

const KEY = 'alps-sound';
const VOL: Record<SoundMode, number> = { on: 0.8, low: 0.32, off: 0 };

/** 録音の大きさ。合成の音と同じくらいに聞こえるように、大きさを測って決めた値 */
const STEP_VOL = 0.22, WIND_VOL = 3.6, RAIN_VOL = 0.5, STREAM_VOL = 0.6, BOLT_VOL = 0.95, CALL_VOL = 0.26;
/** 録音があるときの、下に敷く合成の音の割合 */
const UNDER = 0.3;
// 虫と夜の声の大きさ（推定。風と沢の音の上に、うるさくない程度に乗せる）
const VOICE_VOL: Record<VoiceId, number> = { ezoharu: 0.13, higurashi: 0.12, ezozemi: 0.15, abura: 0.16, tsukutsuku: 0.11, korogi: 0.07, kajika: 0.1, kaeru: 0.11, yotaka: 0.24, fukuro: 0.42, shika: 0.42 };

export function createSound(audioDir = ''): Sound {
  let mode: SoundMode = (() => { try { return (localStorage.getItem(KEY) as SoundMode) || 'on'; } catch { return 'on'; } })();
  let ctx: AudioContext | null = null;
  let master: GainNode, sfx: GainNode, amb: GainNode;
  let noise: AudioBuffer;
  // 続く音（風・雨・沢）
  let wind: { f: BiquadFilterNode; g: GainNode } | null = null;
  let rain: { f: BiquadFilterNode; g: GainNode } | null = null;
  // 沢：近い音源 3 つまで（向き・距離・尾根の遮り）
  let brooks: { f: BiquadFilterNode; g: GainNode; pan: PannerNode; src: Src | null; rec: RecLoop | null }[] = [];
  // 録音素材
  type RecLoop = { f: BiquadFilterNode; g: GainNode };
  let rec: Samples | null = null, recWant = true, recBusy = false, recFail = 0, recLoad: Promise<void> | null = null;
  let recWind: RecLoop | null = null, recRain: RecLoop | null = null;
  const useRec = () => (recWant ? rec : null);
  // 響き：岩壁（長め）と、場所のある音の送り
  let echo: GainNode | null = null;
  let ear: Ear = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  let space: Space = { wall: 0, forest: 0 }, spaceT = 0, npcT = 2, rockT = 0;
  let cur: GameState | null = null;
  // 虫と夜の声（作った声を取っておく。同時に 2 種類まで）
  const made = new Map<VoiceId, { v: Voice; buf: AudioBuffer }>();
  let making: { id: VoiceId; go: (ms: number) => Voice | null } | null = null;
  const choir = new Map<VoiceId, { g: GainNode; f: BiquadFilterNode; next: number; stop: (() => void) | null }>();
  let calls: { id: VoiceId; k: number }[] = [], callT = 0, hushed = 1;
  let quake: { f: BiquadFilterNode; g: GainNode } | null = null;
  // ヘリ：回転翼の「バタバタ」（低いノイズを羽根の数だけ揺らす）と、エンジンの「キーン」
  let rotor: { pan: PannerNode; f: BiquadFilterNode; g: GainNode; am: OscillatorNode; whine: GainNode; wo: OscillatorNode } | null = null;
  let stepAcc = 0, stepSide = 0, bellAcc = 0, beeT = 0, birdT = 3, gust = 0, gustT = 0;
  let wasSlide = false, wasQuake = false;

  const ensure = () => {
    if (ctx || mode === 'off') return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = VOL[mode];
    // 大きな音で割れないように
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    sfx = ctx.createGain();
    amb = ctx.createGain();
    sfx.connect(master);
    amb.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    // ピンクノイズ（自然の音に近い）
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    wind = loop('lowpass', 400, 0.7);
    rain = loop('highpass', 1800, 0.4);
    // 岩壁の響き：減っていくノイズを畳み込む
    {
      const n = Math.floor(ctx.sampleRate * 1.5), ir = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const q = ir.getChannelData(c);
        for (let i = Math.floor(ctx.sampleRate * 0.06); i < n; i++) q[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.33));
      }
      const cv = ctx.createConvolver();
      cv.buffer = ir;
      echo = ctx.createGain();
      echo.gain.value = 0;
      echo.connect(cv).connect(master);
    }
    brooks = [0, 1, 2].map(() => {
      const l = loop('bandpass', 900, 0.6), pan = panner();
      l.g.disconnect();
      l.g.connect(pan);
      pan.connect(amb);
      return { ...l, pan, src: null, rec: null };
    });
    quake = loop('lowpass', 120, 1);
    {
      const c = ctx;
      const r = loop('lowpass', 320, 0.9);
      const am = c.createGain();
      am.gain.value = 0.5;
      r.g.disconnect();
      r.g.gain.value = 1;
      r.g.connect(am);
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = 11;
      lg.gain.value = 0.48;
      lfo.connect(lg).connect(am.gain);
      lfo.start();
      const g = c.createGain(), pan = panner(), far = c.createBiquadFilter();
      far.type = 'lowpass';
      g.gain.value = 0;
      am.connect(g).connect(far).connect(pan).connect(amb);
      far.connect(echo!);
      const wo = c.createOscillator(), wf = c.createBiquadFilter(), whine = c.createGain();
      wo.type = 'sawtooth';
      wo.frequency.value = 1350;
      wf.type = 'bandpass'; wf.frequency.value = 1500; wf.Q.value = 3;
      whine.gain.value = 0;
      wo.connect(wf).connect(whine).connect(far);
      wo.start();
      rotor = { pan, f: far, g, am: lfo, whine, wo };
    }
  };
  /** 向きだけを付ける（距離での弱まりと、こもりは自分で計算する） */
  const panner = () => {
    const p = ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.rolloffFactor = 0;
    return p;
  };
  const move = (p: PannerNode, x: number, y: number, z: number) => {
    // 耳のすぐそば（自分の足もとなど）は、向きが飛ばないように少し離す
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
  };
  /** 場所のある一発の音の出口。遠い音・尾根の向こうの音は小さくこもる。聞こえなければ null。at は届くまでの遅れ（秒） */
  function from(x: number, y: number, z: number, ref: number, max: number, life = 4): { out: AudioNode; at: number } | null {
    if (!ok() || !cur) return null;
    const d = Math.hypot(x - ear.x, y - ear.y, z - ear.z), v = fade(d, ref, max);
    if (v < 0.01) return null;
    const at = soundDelay(d);
    return { out: outlet(x, y, z, d, d > 25 ? v * hushed : v, occlusion(cur.terrain, ear.x, ear.y, ear.z, x, y, z), space.forest, cur.inside ? 0.25 : 1, life + at).f, at };
  }
  /** 場所のある音の通り道：こもり → 音量 → 向き。life 秒たったら片づける */
  function outlet(x: number, y: number, z: number, d: number, v: number, occ: number, forest: number, room: number, life: number) {
    const f = ctx!.createBiquadFilter(), g = ctx!.createGain(), p = panner();
    f.type = 'lowpass';
    f.frequency.value = muffle(occ, d) * (1 - 0.35 * forest);
    g.gain.value = v * (1 - 0.65 * occ) * room;
    move(p, x, y, z);
    f.connect(g).connect(p).connect(sfx);
    g.connect(echo!);
    setTimeout(() => { p.disconnect(); g.disconnect(); f.disconnect(); }, life * 1000 + 500);
    return { f, g };
  }
  const loop = (type: BiquadFilterType, freq: number, q: number) => {
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx!.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(amb);
    src.start();
    return { f, g };
  };
  /** 録音のくり返し。wide は、速さと場所をずらした 2 つを左右に置いて、広がりを出す */
  const recLoop = (name: LoopName, out: AudioNode, wide: boolean, rate = 1): RecLoop => {
    const c = ctx!, buf = rec!.loops[name], f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass';
    f.frequency.value = 12000;
    f.Q.value = 0.3;
    g.gain.value = 0;
    f.connect(g).connect(out);
    for (const [k, side] of wide ? [[1, -0.7], [0.83, 0.7]] : [[1, 0]]) {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = k * rate;
      if (wide && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = side; src.connect(p).connect(f); } else src.connect(f);
      src.start(0, Math.random() * buf.duration);
    }
    return { f, g };
  };
  /** 録音素材を読む（歩き始めてから 1 回。失敗したら 30 秒おきに 3 回まで） */
  const loadRec = () => {
    if (rec || recBusy || !recWant || recFail >= 3 || !audioDir || !ctx) return;
    recBusy = true;
    recLoad = loadSamples(ctx, audioDir).then((q) => {
      rec = q;
      recWind = recLoop('wind', amb, true);
      recRain = recLoop('rain', amb, true);
      brooks.forEach((b, i) => { b.rec = recLoop('stream', b.pan, false, 0.86 + i * 0.09); });
      recBusy = false;
    }).catch(() => { recFail++; setTimeout(() => { recBusy = false; }, 30_000); });
  };
  const unlock = () => {
    ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  };
  // iPhone の Safari は、指を離したとき（touchend・click）でないと音を出させてくれないことがあるので、そこでも試す
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchend', unlock, { passive: true });
  window.addEventListener('click', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {});
    else if (mode !== 'off') ctx.resume().catch(() => {});
  });

  const ok = () => !!ctx && mode !== 'off' && ctx.state === 'running';
  const now = () => ctx!.currentTime;

  /** ノイズの一発（フィルタと音量の形） */
  function burst(o: { type?: BiquadFilterType; freq: number; q?: number; gain: number; a?: number; d: number; to?: number; at?: number; rate?: number; out?: AudioNode }) {
    if (!ok()) return;
    const t0 = now() + (o.at ?? 0);
    const src = ctx!.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = o.rate ?? 1;
    const f = ctx!.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.a ?? 0.005) + o.d);
    f.Q.value = o.q ?? 1;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.a ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.a ?? 0.005) + o.d);
    src.connect(f).connect(g).connect(o.out ?? sfx);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + (o.a ?? 0.005) + o.d + 0.05);
  }
  /** 音程のある音の一発 */
  function tone(o: { freq: number; type?: OscillatorType; gain: number; a?: number; d: number; to?: number; at?: number; vib?: number; out?: AudioNode }) {
    if (!ok()) return;
    const t0 = now() + (o.at ?? 0);
    const osc = ctx!.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.a ?? 0.01) + o.d);
    if (o.vib) {
      const lfo = ctx!.createOscillator(), lg = ctx!.createGain();
      lfo.frequency.value = o.vib;
      lg.gain.value = o.freq * 0.04;
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + (o.a ?? 0.01) + o.d + 0.05);
    }
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.a ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.a ?? 0.01) + o.d);
    osc.connect(g).connect(o.out ?? sfx);
    osc.start(t0);
    osc.stop(t0 + (o.a ?? 0.01) + o.d + 0.05);
  }
  const set = (p: AudioParam, v: number, tc = 0.4) => { if (ctx) p.setTargetAtTime(v, now(), tc); };

  // ---------------------------------------------------------------- 音の種類

  /** 録音の足音。鳴らせたら true */
  function recStep(kind: Parameters<Samples['step']>[0], gain: number, out: AudioNode = sfx, at = 0): boolean {
    const r = useRec();
    if (!r || !ok()) return false;
    const q = r.step(kind), src = ctx!.createBufferSource(), g = ctx!.createGain(), t0 = now() + at;
    src.buffer = q.buf;
    src.playbackRate.value = 0.93 + Math.random() * 0.14;
    g.gain.value = gain * (0.85 + Math.random() * 0.3);
    src.connect(g).connect(out);
    src.start(t0, q.at, q.dur);
    return true;
  }
  /** 足音（地面で変わる） */
  function footstep(surf: number, kg: number, snow: number, y: number, wood: boolean, sandy: boolean) {
    const heavy = Math.min(1.4, 0.8 + kg / 40);
    const side = (stepSide ^= 1) ? 1 : 0.85;
    const q = stepSound(surf, snow, y, wood, sandy);
    if (q && recStep(q.kind, STEP_VOL * q.gain * heavy * side)) {
      if (surf === S.CHAIN && Math.random() < 0.3) chink();
      return;
    }
    if (snow > 0.3 || surf === S.SNOW) {
      burst({ type: 'lowpass', freq: 900, q: 0.7, gain: 0.22 * heavy * side, a: 0.02, d: 0.16, rate: 0.6 });
      burst({ type: 'bandpass', freq: 2500, q: 2, gain: 0.05 * side, a: 0.03, d: 0.1 });
    } else if (surf === S.SCREE) {
      burst({ type: 'bandpass', freq: 2200, q: 0.8, gain: 0.2 * heavy * side, a: 0.004, d: 0.12 });
      burst({ type: 'bandpass', freq: 3800, q: 3, gain: 0.08 * side, a: 0.002, d: 0.06, at: 0.05 });
    } else if (surf === S.ROCK || surf === S.CHAIN) {
      burst({ type: 'bandpass', freq: 1400, q: 2.5, gain: 0.16 * heavy * side, a: 0.002, d: 0.05 });
      if (surf === S.CHAIN && Math.random() < 0.3) chink();
    } else if (surf === S.ROAD) {
      burst({ type: 'bandpass', freq: 1700, q: 1.5, gain: 0.12 * heavy * side, a: 0.003, d: 0.07 });
    } else {
      // 土の道・草・樹林（やわらかい）
      burst({ type: 'lowpass', freq: 700, q: 0.8, gain: 0.2 * heavy * side, a: 0.006, d: 0.1 });
      burst({ type: 'bandpass', freq: 1900, q: 1.2, gain: 0.04 * side, a: 0.005, d: 0.06, at: 0.02 });
    }
  }
  /** 鎖が鳴る */
  const chink = () => { for (let i = 0; i < 3; i++) tone({ freq: 2900 + Math.random() * 900, type: 'triangle', gain: 0.025, a: 0.002, d: 0.08, at: 0.03 * i }); };
  /** 小屋の中：板の間を歩く音と、薪のはぜる音 */
  let roomStep = 0, crackT = 1, stepN = 0, breathT = 1, heartT = 1;
  function roomSound(i: { moving: boolean; speed: number; manned: boolean }, fire: boolean, dt: number) {
    if (i.moving) {
      roomStep += i.speed * dt;
      if (roomStep > 0.72) { roomStep = 0; if (!recStep('wood', STEP_VOL * 1.3)) burst({ type: 'lowpass', freq: 260 + Math.random() * 60, q: 2.2, gain: 0.16, a: 0.004, d: 0.09 }); }
    }
    crackT -= dt;
    if (fire && i.manned && crackT <= 0) { crackT = 0.15 + Math.random() * 1.6; burst({ type: 'highpass', freq: 1800 + Math.random() * 2400, q: 1, gain: 0.012 + 0.03 * Math.random() ** 2, a: 0.001, d: 0.03 }); }
  }
  /** 小屋の人の気配（15-3）：食堂のざわめき（言葉にはしない）・食器・発電機・消灯のあとのいびき */
  let chatT = 1, dishT = 2, motorT = 0, snoreT = 2;
  function hutPeople(clock: number, manned: boolean, dt: number) {
    const m = hutMood(clock, manned);
    chatT -= dt; dishT -= dt; motorT -= dt; snoreT -= dt;
    if (m.chat > 0 && chatT <= 0) {
      chatT = (0.18 + Math.random() * 0.5) / m.chat;
      const f = (Math.random() < 0.5 ? 130 : 210) * (0.85 + Math.random() * 0.4);
      for (let i = 0, t = 0; i < 3; i++) { burst({ type: 'bandpass', freq: 450 + Math.random() * 700, q: 4, gain: 0.02 + 0.02 * m.chat, a: 0.04, d: 0.12, at: t, out: amb }); tone({ freq: f, to: f * (0.85 + Math.random() * 0.25), type: 'triangle', gain: 0.008, a: 0.04, d: 0.12, at: t, out: amb }); t += 0.15 + Math.random() * 0.1; }
    }
    if (m.dishes > 0 && dishT <= 0) { dishT = (0.8 + Math.random() * 3) / m.dishes; for (let i = 0; i < 1 + Math.random() * 2; i++) tone({ freq: 2600 + Math.random() * 2600, type: 'triangle', gain: 0.012, a: 0.001, d: 0.09 + Math.random() * 0.1, at: i * 0.09, out: amb }); }
    // 発電機：外で低く回っている（継ぎ目が重なるように、少しずつ鳴らす）
    if (m.motor > 0 && motorT <= 0) { motorT = 0.9; burst({ type: 'lowpass', freq: 110, q: 3, gain: 0.05 * m.motor, a: 0.5, d: 1.1, rate: 0.5, out: amb }); }
    if (m.snore > 0 && snoreT <= 0) { snoreT = 3.6 + Math.random() * 1.6; burst({ type: 'bandpass', freq: 170, q: 5, gain: 0.07, a: 0.7, d: 0.6, to: 240, rate: 0.4, out: amb }); burst({ type: 'bandpass', freq: 700, q: 1, gain: 0.012, a: 0.3, d: 0.7, at: 1.7, out: amb }); }
  }
  /** 息：吸う・吐く。荒いほど大きく高い */
  function breathe(k: number, every: number) {
    burst({ type: 'bandpass', freq: 1500 + 500 * k, q: 1.2, gain: 0.012 + 0.05 * k, a: every * 0.22, d: every * 0.12, to: 2000 + 500 * k });
    burst({ type: 'bandpass', freq: 1000 + 300 * k, q: 0.9, gain: 0.016 + 0.07 * k, a: every * 0.08, d: every * 0.36, to: 520, at: every * 0.45 });
  }
  /** 心臓（どく、どく） */
  function heartbeat(k: number) {
    tone({ freq: 62, to: 42, gain: 0.3 * k + 0.02, a: 0.012, d: 0.13 });
    tone({ freq: 54, to: 38, gain: 0.2 * k + 0.02, a: 0.012, d: 0.12, at: 0.19 });
  }
  /** 装備の音（1 歩ごと） */
  function gearStep(q: StepExtra) {
    if (q === 'creak') tone({ freq: 210 + Math.random() * 60, to: 330 + Math.random() * 60, type: 'sawtooth', gain: 0.007, a: 0.05, d: 0.1, at: 0.08 });
    else if (q === 'pole') { burst({ type: 'bandpass', freq: 3000, q: 3, gain: 0.07, a: 0.001, d: 0.03, at: 0.12 }); tone({ freq: 1900, type: 'triangle', gain: 0.01, a: 0.001, d: 0.05, at: 0.12 }); }
    else if (q === 'cramponRock') for (let i = 0; i < 3; i++) { tone({ freq: 2300 + Math.random() * 1800, type: 'triangle', gain: 0.02, a: 0.001, d: 0.05, at: i * 0.025 }); burst({ type: 'highpass', freq: 3800, q: 1, gain: 0.05, a: 0.002, d: 0.05, at: i * 0.03 }); }
    else if (q === 'cramponSnow') burst({ type: 'bandpass', freq: 3300, to: 1800, q: 1.4, gain: 0.09, a: 0.004, d: 0.09 });
    else if (q === 'axe') { burst({ type: 'bandpass', freq: 2100, to: 900, q: 1.2, gain: 0.1, a: 0.004, d: 0.1, at: 0.15 }); tone({ freq: 1500, type: 'triangle', gain: 0.008, a: 0.001, d: 0.09, at: 0.15 }); }
    else if (q === 'rainwear') burst({ type: 'highpass', freq: 4200, q: 0.5, gain: 0.018, a: 0.05, d: 0.09 });
    else if (q === 'leaf') { // 落ち葉：かさ、かさ
      for (let i = 0; i < 4; i++) burst({ type: 'bandpass', freq: 2600 + Math.random() * 2600, q: 0.9, gain: 0.03 + 0.045 * Math.random(), a: 0.004, d: 0.035 + 0.06 * Math.random(), at: i * 0.035 + Math.random() * 0.02 });
    } else if (q === 'needle') { // 霜柱：ザク
      for (let i = 0; i < 5; i++) burst({ type: 'bandpass', freq: 1500 + Math.random() * 1700, q: 1.6, gain: 0.07 * (1 - i * 0.12), a: 0.002, d: 0.028, at: i * 0.022 + Math.random() * 0.01 });
    } else if (q === 'mud') { // ぬかるみ：重く、ぬちっと
      burst({ type: 'lowpass', freq: 330, to: 170, q: 1.4, gain: 0.16, a: 0.015, d: 0.16 });
      burst({ type: 'bandpass', freq: 620, to: 1250, q: 3.2, gain: 0.05, a: 0.03, d: 0.08, at: 0.2 });
    } else burst({ type: 'lowpass', freq: 190 + Math.random() * 40, q: 3, gain: 0.26, a: 0.004, d: 0.12 }); // 橋の床板
  }
  /** テントに入る：ジッパー、バーナー、風ではためく布、隣のテントの小声 */
  function tentNight(windMs: number) {
    burst({ type: 'bandpass', freq: 1700, to: 4200, q: 2.5, gain: 0.09, a: 0.05, d: 0.55 });
    burst({ type: 'bandpass', freq: 900, q: 0.6, gain: 0.07, a: 0.25, d: 2.6, at: 0.9 });
    burst({ type: 'highpass', freq: 3000, q: 0.5, gain: 0.02, a: 0.25, d: 2.4, at: 0.9 });
    const k = clamp((windMs - 3) / 12, 0, 1);
    for (let i = 0; i < 3 + k * 9; i++) burst({ type: 'lowpass', freq: 420 + Math.random() * 300, q: 1, gain: 0.03 + 0.15 * k, a: 0.01, d: 0.07, at: 1.6 + i * (0.14 + Math.random() * 0.22), rate: 0.6 });
    for (let i = 0; i < 4; i++) burst({ type: 'bandpass', freq: 500 + Math.random() * 500, q: 5, gain: 0.015, a: 0.04, d: 0.12, at: 2.6 + i * 0.22 });
  }
  /** 熊鈴（りん…） */
  function bell(gain = 0.05, o?: { out: AudioNode; at: number }) {
    const f = 2100 + Math.random() * 80;
    for (const [k, gk, dk] of [[1, 1, 0.9], [2.76, 0.5, 0.5], [5.4, 0.25, 0.3]] as const) tone({ freq: f * k, gain: gain * gk, a: 0.003, d: dk, ...o });
  }
  /** 小鳥のさえずり（ウグイス・コマドリのような、短い上がり下がり） */
  function bird(o: { out: AudioNode; at: number }, chip = false) {
    // 秋と冬は、上がり下がりのない短い「チッ」だけ
    if (chip) { const f = 4200 + Math.random() * 1600; for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) tone({ freq: f, gain: 0.035, a: 0.004, d: 0.035, at: o.at + i * 0.22, out: o.out }); return; }
    const base = 2600 + Math.random() * 1400, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const f = base * (0.85 + Math.random() * 0.3);
      tone({ freq: f, to: f * (Math.random() < 0.5 ? 1.35 : 0.7), gain: 0.05, a: 0.01, d: 0.08 + Math.random() * 0.06, at: o.at + i * (0.12 + Math.random() * 0.06), out: o.out });
    }
  }
  /** 録音の一発。d 秒かけて立ち上げる */
  function recOnce(q: { buf: AudioBuffer; at: number; dur: number }, gain: number, o: { out: AudioNode; at: number }, d = 0, low = 0) {
    const src = ctx!.createBufferSource(), g = ctx!.createGain(), t0 = now() + o.at;
    src.buffer = q.buf;
    src.playbackRate.value = low ? 0.9 + Math.random() * 0.1 : 0.98 + Math.random() * 0.04;
    g.gain.setValueAtTime(d ? 0.0001 : gain, t0);
    if (d) g.gain.linearRampToValueAtTime(gain, t0 + d);
    if (low) { const f = ctx!.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; f.Q.value = 0.4; src.connect(f).connect(g); } else src.connect(g);
    g.connect(o.out);
    src.start(t0, q.at, q.dur);
  }
  /** 図鑑の鳥・けものの声（高さ・長さは聞こえの感じに寄せた推定） */
  function voice(id: string, o: { out: AudioNode; at: number } = { out: amb, at: 0 }) {
    const t = (freq: number, to: number, at: number, d: number, gain = 0.05) => tone({ freq, to, gain, a: 0.01, d, at: o.at + at, out: o.out });
    const r = id === 'uguisu' && ok() ? useRec() : null;
    if (r) { recOnce(r.uguisu(), CALL_VOL, o); return; }
    const q = SONGS[id];
    if (q) for (const n of q.notes) { if (n.n) burst({ type: 'bandpass', freq: n.f, q: 4, gain: n.g, a: 0.01, d: n.d, at: o.at + n.at, out: o.out }); else t(n.f, n.to, n.at, n.d, n.g); }
    else if (id === 'inuwashi' || id === 'kumataka') for (let i = 0; i < 3; i++) t(2300, 1900, i * 0.4, 0.2, 0.035);
    else if (id === 'ocojo') for (let i = 0; i < 2; i++) t(3900, 3300, i * 0.18, 0.06, 0.03);
    else for (let i = 0; i < 9; i++) t(3600 + 1500 * Math.sin(i * 2.4), 4200 + 900 * Math.cos(i * 1.7), i * 0.11, 0.08, 0.04);
  }
  /** 作った声を取り出す。まだなら少しずつ作る（ms ミリ秒まで） */
  function voiceBuf(id: VoiceId, ms: number) {
    const q = made.get(id);
    if (q) return q;
    if (making?.id !== id) making = { id, go: voiceJob(id) };
    const v = making.go(ms);
    if (!v) return null;
    making = null;
    const buf = ctx!.createBuffer(1, v.data.length, VOICE_RATE), r = { v, buf };
    buf.getChannelData(0).set(v.data);
    made.set(id, r);
    return r;
  }
  /** 虫と夜の声：聞こえる 2 種類を選び直し、大きさをゆっくり変える */
  function chorus(s: GameState, dt: number, paused: boolean) {
    callT -= dt;
    if (callT <= 0) {
      callT = 1.5;
      calls = voicesAt(voiceEnv(s));
      for (const [id, c] of choir) if (!calls.some((q) => q.id === id)) { set(c.g.gain, 0, 2.5); if (c.stop) { c.stop(); c.stop = null; } }
    }
    const room = s.inside ? 0.22 : 1;
    for (const { id, k } of calls) {
      const m = voiceBuf(id, 3);
      if (!m) return;
      let c = choir.get(id);
      if (!c) {
        const f = ctx!.createBiquadFilter(), g = ctx!.createGain();
        f.type = 'lowpass'; f.Q.value = 0.3; g.gain.value = 0;
        f.connect(g).connect(amb);
        choir.set(id, (c = { f, g, next: 2 + Math.random() * 5, stop: null }));
      }
      set(c.f.frequency, s.inside ? 1400 : 9000, 0.5);
      if (m.v.loop) {
        // 合唱：速さと場所をずらした 2 つを左右に
        if (!c.stop) {
          const ss = ([[1, -0.6], [0.955, 0.6]] as const).map(([rate, side]) => {
            const q = ctx!.createBufferSource();
            q.buffer = m.buf; q.loop = true; q.playbackRate.value = rate;
            if (typeof ctx!.createStereoPanner === 'function') { const p = ctx!.createStereoPanner(); p.pan.value = side; q.connect(p).connect(c!.f); } else q.connect(c!.f);
            q.start(0, Math.random() * m.buf.duration);
            return q;
          });
          c.stop = () => { for (const q of ss) q.stop(now() + 9); };
        }
        set(c.g.gain, VOICE_VOL[id] * k * room * hushed, 1.8);
      } else if (!paused && s.timeScale <= 10 && (c.next -= dt) <= 0) {
        c.next = m.v.data.length / VOICE_RATE + m.v.gap[0] + Math.random() * (m.v.gap[1] - m.v.gap[0]);
        const a = Math.random() * Math.PI * 2, d = id === 'shika' ? 220 + Math.random() * 500 : 70 + Math.random() * 170, x = ear.x + Math.sin(a) * d, z = ear.z + Math.cos(a) * d;
        const o = from(x, heightAt(s.terrain, x, z) + (id === 'shika' ? 1.5 : 8), z, id === 'shika' ? 90 : 35, id === 'shika' ? 1100 : 420, 9);
        if (o) callOnce(m, VOICE_VOL[id] * k, o);
      }
    }
  }
  /** 1 回分の声。合唱（loop）は、d 秒だけ鳴らして消す */
  function callOnce(m: { v: Voice; buf: AudioBuffer }, gain: number, o: { out: AudioNode; at: number }, d = 0) {
    const q = ctx!.createBufferSource(), g = ctx!.createGain(), t0 = now() + o.at;
    q.buffer = m.buf;
    q.loop = m.v.loop;
    g.gain.value = gain;
    if (d) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.8); g.gain.setValueAtTime(gain, t0 + d - 1.5); g.gain.linearRampToValueAtTime(0.0001, t0 + d); }
    q.connect(g).connect(o.out);
    q.start(t0);
    if (d) q.stop(t0 + d + 0.1);
  }
  /** ライチョウ（低い「グワッ、グワッ」） */
  function raicho(o: { out: AudioNode; at: number }) {
    for (let i = 0; i < 3; i++) {
      burst({ type: 'bandpass', freq: 520, q: 6, gain: 0.12, a: 0.01, d: 0.13, at: o.at + i * 0.32, out: o.out });
      tone({ freq: 180, type: 'sawtooth', to: 150, gain: 0.03, a: 0.01, d: 0.12, at: o.at + i * 0.32, out: o.out });
    }
  }
  /** クマのうなり */
  function growl(gain: number, o: { out: AudioNode; at: number }) {
    burst({ type: 'lowpass', freq: 260, q: 4, gain, a: 0.15, d: 1.1, to: 140, rate: 0.5, ...o });
    tone({ freq: 75, type: 'sawtooth', to: 60, gain: gain * 0.25, a: 0.2, d: 1.0, vib: 9, ...o });
  }
  /** 雷：dist（m）離れた所で光った。光ってから距離の分だけ遅れて届き、遠いほど低くこもる */
  function thunder(dist: number) {
    if (!cur) return;
    const a = Math.random() * Math.PI * 2, o = from(ear.x + Math.sin(a) * dist, ear.y + dist * 0.5 + 60, ear.z + Math.cos(a) * dist, 500, 9000, 15);
    if (!o) return;
    bolt(dist, o);
  }
  function bolt(dist: number, o: { out: AudioNode; at: number }) {
    const near = clamp(1 - dist / 1500, 0, 1), r = useRec();
    if (r) {
      // 近ければ割れる音から、遠ければあとの響きだけを、低くこもらせて
      const b = r.thunder;
      if (near > 0) recOnce({ buf: b, at: 0, dur: b.duration }, BOLT_VOL, o, 0, 900 + 11000 * near);
      // 響きを少し遅らせて重ね、ごろごろと長く続くように
      else for (const [w, k] of [[0, 1.7], [1.3, 1.3], [3.1, 1]] as const) recOnce({ buf: b, at: FAR_BOLT, dur: b.duration - FAR_BOLT }, BOLT_VOL * k, { out: o.out, at: o.at + w }, 0.7, 320);
      return;
    }
    if (near > 0) burst({ type: 'highpass', freq: 1500, q: 0.5, gain: 0.5 * near + 0.001, a: 0.002, d: 0.25, ...o });
    burst({ type: 'lowpass', freq: 200 + 400 * near, q: 0.5, gain: 0.8, a: 0.01 + 0.5 * (1 - near), d: 3, to: 60, rate: 0.5, out: o.out, at: o.at + 0.05 });
    burst({ type: 'lowpass', freq: 160, q: 0.6, gain: 0.4, a: 0.3, d: 2.4, rate: 0.35, out: o.out, at: o.at + 1 });
  }
  // ---- 試しに聞く（確認モードの一覧）。山にいないので、開けた所で、正面から届く音として鳴らす
  let trial: GainNode | null = null;
  function hush() {
    if (trial && ctx) set(trial.gain, 0, 0.06);
    trial = null;
  }
  async function audition(id: 'bolt' | 'uguisu' | VoiceId, dist: number): Promise<Heard> {
    if (mode === 'off') return 'off';
    hush();
    unlock();
    if (!ctx) return 'none';
    const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), wait(1500)]);
    const mk = VOICES.some((v) => v.id === id);
    if (mk) {
      let m = voiceBuf(id as VoiceId, 40);
      while (!m) { await wait(0); m = voiceBuf(id as VoiceId, 40); }
      if (!ok()) return 'none';
      hush();
      const life = m.v.loop ? 12 : m.buf.duration + 1, q = outlet(ear.x + ear.dx * dist, ear.y + 4, ear.z + ear.dz * dist, dist, m.v.loop ? 1 : fade(dist, id === 'shika' ? 90 : 35, id === 'shika' ? 1100 : 420), 0, 0, 1, life);
      trial = q.g;
      callOnce(m, VOICE_VOL[id as VoiceId], { out: q.f, at: 0.05 }, m.v.loop ? life - 0.5 : 0);
      return 'synth';
    }
    loadRec();
    if (!rec && recBusy && recLoad) await Promise.race([recLoad, wait(15_000)]);
    if (!ok()) return 'none';
    hush();
    const up = id === 'bolt' ? dist * 0.5 + 60 : 4, [ref, max, life] = id === 'bolt' ? [500, 9000, 15] : [16, 110, 6], d = Math.hypot(dist, up);
    const q = outlet(ear.x + ear.dx * dist, ear.y + up, ear.z + ear.dz * dist, d, fade(d, ref, max), 0, 0, 1, life);
    trial = q.g;
    // 光ってから届くまでの間（1 km で約 3 秒）は省く
    if (id === 'bolt') bolt(dist, { out: q.f, at: 0.05 }); else voice(id, { out: q.f, at: 0.05 });
    return useRec() ? 'rec' : 'synth';
  }
  /** 他の登山者：ストックと足音、熊鈴、話し声のざわめき（言葉にはしない） */
  function people(s: GameState) {
    let n = 0;
    for (const q of s.npcs) {
      const d = Math.hypot(q.x - ear.x, q.z - ear.z);
      if (d > 45 || n >= 3) continue;
      n++;
      const o = from(q.x, q.y + 1.2, q.z, 3, 60, 3);
      if (!o) continue;
      const h = (q.gid * 7919) % 10, talk = q.party > 1 && q.nth === 0;
      if (q.wait <= 0 && !q.still) {
        for (let i = 0; i < 2; i++) if (!recStep(q.y > 2400 ? 'gravel' : 'soil', STEP_VOL * 0.8, o.out, o.at + i * 0.55)) burst({ type: 'bandpass', freq: 1500, q: 1.2, gain: 0.12, a: 0.004, d: 0.08, out: o.out, at: o.at + i * 0.55 });
        if (h < 4) tone({ freq: 2700, type: 'triangle', gain: 0.03, a: 0.002, d: 0.05, out: o.out, at: o.at + 0.1 });
        if (h > 6) bell(0.05, o);
      }
      if (talk || q.still) for (let i = 0, t = 0; i < 5; i++) {
        const f = (h % 2 ? 210 : 130) * (0.9 + Math.random() * 0.3);
        burst({ type: 'bandpass', freq: 500 + Math.random() * 900, q: 5, gain: 0.07, a: 0.03, d: 0.1, out: o.out, at: o.at + t });
        tone({ freq: f, to: f * (0.85 + Math.random() * 0.2), type: 'triangle', gain: 0.03, a: 0.03, d: 0.11, out: o.out, at: o.at + t });
        t += 0.14 + Math.random() * 0.12;
      }
    }
  }
  /** 地震の知らせ（2 音のくり返し。ゲーム用の音） */
  function alarm() {
    for (let i = 0; i < 4; i++) {
      tone({ freq: 880, type: 'square', gain: 0.06, a: 0.01, d: 0.16, at: i * 0.5 });
      tone({ freq: 660, type: 'square', gain: 0.06, a: 0.01, d: 0.16, at: i * 0.5 + 0.22 });
    }
  }
  /** 小さな和音（登頂・演出） */
  function chord(notes: number[], o: { gain?: number; arp?: number; d?: number; type?: OscillatorType } = {}) {
    notes.forEach((n, i) => {
      const f = 440 * 2 ** ((n - 9) / 12);
      tone({ freq: f, type: o.type ?? 'triangle', gain: o.gain ?? 0.06, a: 0.04, d: o.d ?? 1.6, at: i * (o.arp ?? 0.09) });
      tone({ freq: f * 2, gain: (o.gain ?? 0.06) * 0.25, a: 0.04, d: (o.d ?? 1.6) * 0.7, at: i * (o.arp ?? 0.09) });
    });
  }

  function weapon(id: string, okHit: boolean) {
    switch (id) {
      case 'whistle':
        tone({ freq: 3100, type: 'sine', gain: 0.12, a: 0.02, d: 0.55, vib: 28 });
        burst({ type: 'highpass', freq: 4000, gain: 0.03, a: 0.02, d: 0.5 });
        break;
      case 'firecracker':
        for (let i = 0; i < 9; i++) burst({ type: 'bandpass', freq: 1200 + Math.random() * 1500, q: 0.6, gain: 0.35, a: 0.001, d: 0.06, at: i * (0.06 + Math.random() * 0.07) });
        break;
      case 'spray':
        burst({ type: 'highpass', freq: 2500, q: 0.4, gain: 0.25, a: 0.05, d: 1.4 });
        break;
      case 'rifle':
        burst({ type: 'lowpass', freq: 2400, q: 0.4, gain: 0.9, a: 0.001, d: 0.35, to: 300 });
        // 谷にこだまする
        for (let i = 1; i <= 3; i++) burst({ type: 'lowpass', freq: 900, q: 0.4, gain: 0.25 / i, a: 0.02, d: 0.6, at: 0.45 * i + Math.random() * 0.2 });
        break;
      case 'nata':
        burst({ type: 'bandpass', freq: 1800, to: 600, q: 1.5, gain: 0.2, a: 0.02, d: 0.25 });
        break;
      default:
        burst({ type: 'bandpass', freq: 1000, gain: 0.1, d: 0.2 });
    }
    if (okHit) chord([7, 11, 14], { gain: 0.03, arp: 0.06, d: 0.6, type: 'sine' });
  }

  // ---------------------------------------------------------------- 毎フレーム

  function update(s: GameState | null, dt: number, paused: boolean) {
    if (!ctx || mode === 'off') return;
    if (!s) {
      cur = null;
      for (const l of [wind, rain, quake, recWind, recRain, ...brooks, ...brooks.map((b) => b.rec)]) if (l) set(l.g.gain, 0, 0.6);
      if (rotor) { set(rotor.g.gain, 0, 0.6); set(rotor.whine.gain, 0, 0.6); }
      calls = [];
      for (const c of choir.values()) { set(c.g.gain, 0, 0.6); if (c.stop) { c.stop(); c.stop = null; } }
      return;
    }
    cur = s;
    loadRec();
    const r = useRec(), under = r ? UNDER : 1;
    const p = s.player, w = WEATHER[s.weather.kind];
    // まわりの響き・沢の音源・遮りは、ときどき調べ直す
    spaceT -= dt;
    if (spaceT <= 0) {
      spaceT = 0.6;
      space = spaceAt(s.terrain, ear.x, ear.z);
      // 新しい雪が 5 cm を超えた森は、響きと遠くの音が半分になる
      hushed = space.forest > 0.4 && freshAt(s.cover, p.y) > 5 ? 0.5 : 1;
      set(echo!.gain, s.inside ? 0 : 0.55 * space.wall * hushed, 0.6);
      const near = brooksNear(s.terrain, ear.x, ear.z);
      // 同じ音源は同じ口から出し続ける（入れ替わりで音が飛ばない）
      const rest = near.filter((q) => !brooks.some((b) => b.src && Math.hypot(b.src.x - q.x, b.src.z - q.z) < 1));
      for (const b of brooks) {
        const same = b.src && near.find((q) => Math.hypot(b.src!.x - q.x, b.src!.z - q.z) < 1);
        const src = same ?? rest.shift() ?? null;
        if (!src) { b.src = null; set(b.g.gain, 0, 0.5); if (b.rec) set(b.rec.g.gain, 0, 0.5); continue; }
        b.src = src;
        const d = Math.hypot(src.x - ear.x, src.y - ear.y, src.z - ear.z), occ = occlusion(s.terrain, ear.x, ear.y, ear.z, src.x, src.y, src.z);
        move(b.pan, src.x, src.y, src.z);
        const v = src.gain * fade(d, 10, BROOK_RANGE) * (d > 25 ? hushed : 1) * (1 - 0.75 * occ) * (s.inside ? 0.25 : 1);
        set(b.g.gain, 0.32 * under * v, 0.5);
        set(b.f.frequency, Math.min(1000, muffle(occ, d)), 0.5);
        if (b.rec) { set(b.rec.g.gain, r ? STREAM_VOL * v : 0, 0.5); set(b.rec.f.frequency, muffle(occ, d) * (s.inside ? 0.3 : 1), 0.5); }
      }
    }
    // 風：強さ・標高・突風
    gustT -= dt;
    if (gustT <= 0) { gustT = 1.5 + Math.random() * 4; gust = Math.random(); }
    // 小屋の中では、外の風と雨は壁の向こうでくぐもって聞こえる
    const room = s.inside, wall = room ? 0.35 : 1;
    if (room) { roomSound(room, s.env.airC < 13, dt); if (!paused) hutPeople(s.clock, room.manned && s.season.id !== 'winter', dt); }
    // 突風は、来る前から低い音が近づいてくる
    const gq = s.wind.gust, rise = gq ? gq.add * 0.9 * Math.min(1, gq.t / GUST.warn) * (gq.t < GUST.warn ? 0.8 : 0.4) : 0;
    const wv = (s.env.windOut * (0.75 + 0.5 * gust) + rise) * wall;
    const alt = Math.min(1, Math.max(0, (p.y - 1800) / 1200));
    const wg = Math.min(0.5, 0.02 + wv * wv * 0.0016 + alt * 0.04);
    set(wind!.g.gain, wg * under, 0.8);
    if (recWind) { set(recWind.g.gain, r ? WIND_VOL * wg * (0.8 + wv * 0.05) : 0, 0.8); set(recWind.f.frequency, (500 + wv * 160 + alt * 500) * (room ? 0.4 : 1), 0.8); }
    set(wind!.f.frequency, (250 + wv * 55 + alt * 200) * (room ? 0.55 : 1), 0.8);
    // 雨・雪
    set(rain!.g.gain, (w.rain * 0.22 * under + (w.snowfall ? 0.02 : 0)) * wall, 1);
    // 雨の録音は、雨具のフードの中・小屋の屋根の下でこもり方を変える（こもり方は推定）
    if (recRain) { set(recRain.g.gain, r && !w.snowfall ? RAIN_VOL * w.rain * wall : 0, 1); set(recRain.f.frequency, room ? 900 : p.wearRain ? 4200 : 12000, 0.4); }
    set(rain!.f.frequency, w.snowfall ? 3500 : 1800, 1);
    const g0 = groundAt(s.terrain, p.x, p.z);
    // 地震の地鳴り
    set(quake!.g.gain, s.quake ? 0.45 : 0, 0.3);
    if (s.quake && !wasQuake) alarm();
    wasQuake = !!s.quake;
    // ヘリ：近いほど大きく、低く響く
    if (rotor) {
      let hd = Infinity, hq: { x: number; y: number; z: number } | null = null;
      for (const h of s.helis) {
        const q = heliPose(h);
        const d = Math.hypot(q.x - ear.x, q.y - ear.y, q.z - ear.z);
        if (d < hd) { hd = d; hq = q; }
      }
      const v = hd < 5000 ? Math.min(0.6, 45 / (hd + 45)) * (1 - hd / 5000) : 0;
      if (hq && v > 0) {
        const occ = occlusion(s.terrain, ear.x, ear.y, ear.z, hq.x, hq.y, hq.z);
        move(rotor.pan, hq.x, hq.y, hq.z);
        set(rotor.f.frequency, muffle(occ, hd), 0.3);
      }
      set(rotor.g.gain, v * 1.4, 0.25);
      set(rotor.whine.gain, v * v * 0.06, 0.25);
      set(rotor.am.frequency, 10.5 + Math.min(2, 80 / (hd + 40)), 0.5);
    }
    chorus(s, dt, paused);
    if (paused) return;
    // 滑落の始まり
    const sliding = p.mode === 'slide';
    if (sliding && !wasSlide) burst({ type: 'bandpass', freq: 1500, to: 500, q: 0.6, gain: 0.4, a: 0.01, d: 1.0 });
    wasSlide = sliding;
    // 足音（早送りでは鳴らさない）
    if (p.moving && p.speed > 0.1 && s.timeScale <= 3) {
      stepAcc += dt * (1.1 + p.speed * 0.75) * Math.min(1, s.timeScale);
      if (stepAcc >= 1) {
        stepAcc -= 1;
        const wood = g0.board || onWood(s);
        footstep(g0.surf, 10, g0.snow, p.y, wood, g0.sand || s.terrain.region.id === 'fuji');
        stepN++;
        // 橋の床板は、録音の木の足音が鳴るときは重ねない
        for (const q of stepExtras(s, stepN, g0.surf === S.ROCK || g0.surf === S.CHAIN || g0.surf === S.SCREE, g0.snow)) if (q !== 'plank' || !wood || !r) gearStep(q);
        // 熊鈴：歩くと揺れて鳴る
        if (s.gear.n.bell > 0 && (bellAcc += 1) >= 2) { bellAcc = Math.random() < 0.5 ? 0 : 1; bell(0.03 + Math.random() * 0.02); }
      }
    } else stepAcc = 0.7;
    // 息と心臓（早送りでは鳴らさない）
    breathT -= dt; heartT -= dt;
    if (breathT <= 0 || heartT <= 0) {
      const b = bodySound(s), on = s.timeScale <= 3;
      if (breathT <= 0) { breathT = b.breathEvery; if (on && b.breath > 0.05) breathe(b.breath, b.breathEvery); }
      if (heartT <= 0) { heartT = b.heartEvery; if (on && b.heart > 0.08) heartbeat(b.heart); }
    }
    // 小鳥：明るい朝・昼の樹林と草地
    birdT -= dt;
    if (birdT <= 0) {
      const q = birdRhythm(monthOfDoy(gameDoy(s)), s.clock, s.env.snow, w.fog);
      birdT = (3 + Math.random() * 9) * q.every;
      if (s.light > (s.clock < 8 ? 0.25 : 0.4) && p.y < 2500 && w.rain < 0.5 && (g0.surf === S.FOREST || g0.surf === S.MEADOW || g0.surf === S.TRAIL || g0.surf === S.ROAD)) {
        const a = Math.random() * Math.PI * 2, d = 10 + Math.random() * 35, o = from(p.x + Math.sin(a) * d, p.y + 5, p.z + Math.cos(a) * d, 12, 90, 3);
        if (o) bird(o, q.chip);
      }
    }
    // 落石：転がっている石の場所から
    rockT -= dt;
    if (rockT <= 0) {
      rockT = 0.14;
      const mv = s.rocks.filter((q) => Math.hypot(q.vx, q.vy, q.vz) > 1.5).sort((a, b) => Math.hypot(a.x - ear.x, a.z - ear.z) - Math.hypot(b.x - ear.x, b.z - ear.z))[0];
      const o = mv && from(mv.x, mv.y, mv.z, 14, 260, 1);
      if (o) burst({ type: 'bandpass', freq: 1300 / Math.max(0.5, mv.r * 3) * (0.7 + Math.random() * 0.6), q: 2, gain: 0.35, a: 0.003, d: 0.12, ...o });
    }
    // スズメバチの羽音：巣から。怒ると近くで大きく
    beeT -= dt;
    if (beeT <= 0) {
      beeT = 0.55;
      const h = s.hives.find((q) => (q.stage === 1 || q.stage === 2) && Math.hypot(q.x - p.x, q.z - p.z) < 25);
      const o = h && (h.stage === 2 ? from(p.x + Math.sin(s.t) * 1.2, p.y + 1.5, p.z + Math.cos(s.t) * 1.2, 2, 30) : from(h.x, h.y + 0.5, h.z, 3, 26));
      if (o) for (const f of [104, 131]) tone({ freq: f * (0.95 + Math.random() * 0.1), to: f * (0.95 + Math.random() * 0.14), type: 'sawtooth', gain: 0.045, a: 0.12, d: 0.6, vib: 17, ...o });
    }
    npcT -= dt;
    if (npcT <= 0) { npcT = 1.1 + Math.random() * 0.5; if (!s.inside && s.timeScale <= 3) people(s); }
  }

  /** いちばん近いその動物の場所から鳴らす */
  function whereIs(s: GameState, kind: string, ref: number, max: number) {
    cur = s;
    const a = s.animals.filter((q) => q.kind === kind).sort((q, b) => Math.hypot(q.x - ear.x, q.z - ear.z) - Math.hypot(b.x - ear.x, b.z - ear.z))[0];
    return a ? from(a.x, a.y + 0.6, a.z, ref, max) : from(s.player.x, s.player.y + 1, s.player.z + 8, ref, max);
  }

  function event(e: GameEvent, s: GameState) {
    if (!ok()) return;
    switch (e.type) {
      case 'summit': chord([0, 4, 7, 12], { gain: 0.07, arp: 0.12, d: 2.2 }); break;
      case 'arrive': chord([7, 12], { gain: 0.035, arp: 0.15, d: 1.0, type: 'sine' }); break;
      case 'sunrise': chord([-5, 2, 7, 11, 14], { gain: 0.05, arp: 0.35, d: 3.5, type: 'sine' }); break;
      case 'hit': burst({ type: 'lowpass', freq: 500, q: 1, gain: 0.6, a: 0.002, d: 0.25 }); if (e.head) tone({ freq: 1200, type: 'triangle', gain: 0.08, d: 0.3 }); break;
      case 'helmet': burst({ type: 'bandpass', freq: 1100, q: 4, gain: 0.12, a: 0.002, d: 0.05 }); break;
      case 'zone': if (e.enter && e.level === 2) { tone({ freq: 392, type: 'triangle', gain: 0.06, d: 0.35 }); tone({ freq: 311, type: 'triangle', gain: 0.06, d: 0.5, at: 0.3 }); } break;
      case 'animal':
        if (e.kind === 'bear') { if (e.what === 'seen' || e.what === 'charge' || e.what === 'attack') { const o = whereIs(s, e.kind, 10, 130); if (o) growl(e.what === 'attack' ? 0.6 : e.what === 'charge' ? 0.5 : 0.35, o); } }
        else if (e.kind === 'raicho' && e.what === 'seen') { const o = whereIs(s, e.kind, 8, 80); if (o) raicho(o); }
        else if (e.what === 'charge') burst({ type: 'lowpass', freq: 400, q: 1, gain: 0.25, a: 0.05, d: 0.6 });
        if (e.what === 'repelled') chord([12, 16, 19], { gain: 0.03, arp: 0.05, d: 0.5, type: 'sine' });
        break;
      case 'hive': if (e.what === 'click') for (let i = 0; i < 9; i++) burst({ type: 'highpass', freq: 3600, gain: 0.05, a: 0.001, d: 0.012, at: i * 0.11 + (i % 3) * 0.02 }); else if (e.what === 'sting') tone({ freq: 240, to: 300, type: 'sawtooth', gain: 0.06, a: 0.01, d: 0.25 }); break;
      case 'repel': weapon(e.weapon, e.ok); break;
      case 'act': if (e.what === 'drink') burst({ type: 'bandpass', freq: 700, q: 3, gain: 0.08, a: 0.05, d: 0.3 }); break;
      case 'sleep': chord([0, 7], { gain: 0.025, arp: 0.4, d: 2, type: 'sine' }); if (e.report.style === 'tent') tentNight(s.env.windOut); break;
      case 'app':
        chord(e.what === 'family' ? [0, -2, -5] : [12, 7, 12], { gain: 0.05, arp: 0.13, d: 0.25, type: 'triangle' });
        break;
      case 'log':
        if (/落雷/.test(e.entry.text)) thunder(90);
        break;
      case 'end':
        if (e.mode === 'goal') chord([0, 4, 7, 11, 14], { gain: 0.06, arp: 0.14, d: 2.6 });
        else if (e.mode === 'dead') chord([0, 3, 7], { gain: 0.05, arp: 0.3, d: 3, type: 'sine' });
        break;
    }
  }

  /** 「アルプス一万尺」のもとになった 18 世紀の民謡（ヤンキー・ドゥードゥル）のメロディー。歌詞は入れない */
  function alpen() {
    if (!ok()) return;
    [0, 0, 2, 4, 0, 4, 2, null, 0, 0, 2, 4, 0, null, -1, null, 0, 0, 2, 4, 5, 4, 2, 0, -1, -5, -3, -1, 0, null, 0, null].forEach((n, i) => { if (n !== null) tone({ freq: 392 * Math.pow(2, n / 12), type: 'triangle', gain: 0.06, a: 0.01, d: 0.19, at: i * 0.21 }); });
  }
  function shutter() {
    if (!ok()) return;
    burst({ type: 'highpass', freq: 3000, gain: 0.18, a: 0.001, d: 0.03 });
    burst({ type: 'bandpass', freq: 1800, q: 2, gain: 0.14, a: 0.001, d: 0.04, at: 0.07 });
  }

  function listen(q: Ear) {
    ear = q;
    if (!ctx) return;
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = q.x; l.positionY.value = q.y; l.positionZ.value = q.z;
      l.forwardX.value = q.dx; l.forwardY.value = q.dy; l.forwardZ.value = q.dz;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(q.x, q.y, q.z); l.setOrientation(q.dx, q.dy, q.dz, 0, 1, 0); }
  }

  return {
    listen,
    mode: () => mode,
    setMode(m) {
      mode = m;
      try { localStorage.setItem(KEY, m); } catch { /* 保存できない */ }
      if (m !== 'off') unlock();
      if (ctx) set(master.gain, VOL[m], 0.05);
    },
    update,
    event,
    sting(kind) {
      if (!ok()) return;
      const k: Record<string, number[]> = { summit: [0, 7, 12, 16], depart: [-5, 2, 7], goal: [0, 4, 7, 12], sunrise: [-5, 2, 7, 11], bear: [-12, -11], animal: [7, 12], zone: [-3, 0, 3] };
      if (kind === 'bear') { growl(0.3, { out: sfx, at: 0 }); tone({ freq: 98, type: 'sawtooth', gain: 0.05, a: 0.3, d: 1.6 }); return; }
      chord(k[kind] ?? [0, 7], { gain: 0.045, arp: 0.18, d: 2.4, type: 'sine' });
    },
    click() { if (ok()) tone({ freq: 1500, type: 'triangle', gain: 0.03, a: 0.002, d: 0.04 }); },
    voice(id) { if (ok()) voice(id); },
    recorded(on) { recWant = on; },
    sing(id, x, y, z) { const o = from(x, y, z, 16, 110, 6); if (o) voice(id, o); },
    thunder,
    audition,
    hush,
    rustle(x, y, z) {
      const o = from(x, y, z, 14, 140);
      if (!o) return;
      for (let i = 0, t = 0; i < 4; i++) { burst({ type: 'bandpass', freq: 2600 + Math.random() * 1400, q: 0.8, gain: 0.3, a: 0.03, d: 0.16, out: o.out, at: o.at + t }); t += 0.16 + Math.random() * 0.25; }
      burst({ type: 'lowpass', freq: 500, q: 2, gain: 0.3, a: 0.05, d: 0.35, to: 250, rate: 0.6, out: o.out, at: o.at + 1.3 });
    },
    shutter,
    alpen,
  };
}
