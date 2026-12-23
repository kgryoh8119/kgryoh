// 音。音のファイルは使わず、WebAudio でその場で作る（著作権の心配がなく、軽い）。
//   足音：カメラ（耳）の近くを走る・歩く人の数だけ、短い「タッ」を鳴らす。多いときはざわざわした下地に。
//   応援：近くの沿道の人が声を出す・手をたたく（ざわめき・「わー」・拍手）。
//   まわり：波（湘南の海沿い）・風（高いところほど強く）・ヘリの音（上から撮るとき・近くを飛ぶとき）。
//   街の音：交通の低い低なり（都市の大会で強く）と、たまに遠くのサイレン。
//   号砲：スタートで「パン」と、そのあとの歓声。遠いほど小さく遅れて届く。
//   歓声のうねり（フィニッシュ・先頭の通過）と、関門閉鎖のアナウンス風チャイム。
// 録画のときは、この音も一緒に入れる（dest.stream）。

export interface Ear {
  run: number;   // 近くを走る人（近いほど重い数）
  walk: number;  // 近くを歩く人
  cheer: number; // 近くで声を出す人
  clap: number;  // 近くで手をたたく人
  height: number; // 耳の地面からの高さ（m）
  coast: number;  // 海の近さ 0〜1
  moving: boolean; // 時間が進んでいるか
  heli: number;    // ヘリの音の大きさ 0〜0.5（ヘリの画面・近くを飛ぶヘリ）
  city: number;    // 街の音の強さ 0〜1（都市の大会は 1、海沿いは弱く）
}

export class Sound {
  readonly ctx: BaseAudioContext;
  readonly dest: MediaStreamAudioDestinationNode | null;
  /** 書き出しのとき：音の時計を画面のコマに合わせる（OfflineAudioContext で、あとでまとめて作る） */
  clock: (() => number) | null = null;
  private master: GainNode;
  private noise: AudioBuffer;
  private murmur: GainNode; private bed: GainNode; private waves: GainNode; private wind: GainNode; private rotor: GainNode; private traffic: GainNode;
  private stepAcc = 0; private clapAcc = 0; private yayAt = 0; private sirenAt = 20 + Math.random() * 40;
  private vol = 1.4; // 音量は控えめに

  constructor(ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.vol;
    // 大きな音がそのまま割れないように
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.dest = ctx instanceof AudioContext ? ctx.createMediaStreamDestination() : null;
    if (this.dest) comp.connect(this.dest);

    const n = ctx.sampleRate * 3, buf = ctx.createBuffer(1, n, ctx.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // 茶色い雑音（波・風の元）
    const bn = ctx.createBuffer(1, n, ctx.sampleRate), bc = bn.getChannelData(0);
    let v = 0; for (let i = 0; i < n; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; bc[i] = v * 3.5; }

    const loop = (b: AudioBuffer, f: BiquadFilterType, freq: number, q = 0.7) => {
      const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = Math.random();
      const fl = ctx.createBiquadFilter(); fl.type = f; fl.frequency.value = freq; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      s.connect(fl); fl.connect(g); g.connect(this.master); s.start(0, Math.random() * 2);
      return { g, fl, s };
    };
    this.murmur = loop(buf, 'bandpass', 700, 0.6).g;      // 人のざわめき
    this.bed = loop(buf, 'bandpass', 1600, 0.9).g;        // 大勢の足音の下地
    const w = loop(bn, 'lowpass', 500); this.waves = w.g; // 波
    // 波：8 秒ほどで寄せて返す
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
    const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(w.fl.frequency); lg.gain.value = 260; lfo.start();
    this.wind = loop(bn, 'lowpass', 900).g;
    this.traffic = loop(bn, 'lowpass', 220).g; // 交通の低いうなり
    // ヘリ：回転翼のバタバタ（17Hz で音量をゆらす）
    const r = loop(bn, 'lowpass', 260); this.rotor = ctx.createGain(); this.rotor.gain.value = 0;
    r.g.disconnect(); r.g.gain.value = 0.6; r.g.connect(this.rotor); this.rotor.connect(this.master);
    const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 17;
    const amg = ctx.createGain(); amg.gain.value = 0.5; am.connect(amg); amg.connect(r.g.gain); am.start();
  }

  private now() { return this.clock ? this.clock() : this.ctx.currentTime; }
  setVolume(v: number) { this.vol = v; this.master.gain.setTargetAtTime(v, this.now(), 0.05); }
  get running() { return (this.ctx as AudioContext).state === 'running'; }
  suspend() { return (this.ctx as AudioContext).suspend(); }
  resume() { return (this.ctx as AudioContext).resume(); }

  private burst(at: number, type: BiquadFilterType, freq: number, q: number, dur: number, gain: number, pan = 0) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    s.start(at, Math.random() * 2.5, dur + 0.05);
  }

  /** 1 歩：靴底の「タッ」と、低い「トン」 */
  private step(at: number, g: number) {
    const pan = Math.random() * 1.6 - 0.8;
    this.burst(at, 'bandpass', 1400 + Math.random() * 1600, 1.4, 0.03 + Math.random() * 0.02, g, pan);
    this.burst(at, 'lowpass', 160, 1, 0.05, g * 0.8, pan);
  }

  /** 「わー」：声の母音（あ）の形の雑音を、ふくらませてしぼむ */
  private yay(at: number, g: number) {
    const ctx = this.ctx, dur = 0.8 + Math.random() * 1.4, pan = Math.random() * 1.4 - 0.7;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const out = ctx.createGain(); out.gain.setValueAtTime(0, at); out.gain.linearRampToValueAtTime(g, at + dur * 0.3); out.gain.linearRampToValueAtTime(0, at + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan; out.connect(p); p.connect(this.master);
    const k = 0.85 + Math.random() * 0.5; // 声の高さのちがい
    for (const [f, q, a] of [[800 * k, 6, 1], [1250 * k, 8, 0.6], [2600 * k, 10, 0.25]] as const) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const ga = ctx.createGain(); ga.gain.value = a * 3; s.connect(bp); bp.connect(ga); ga.connect(out);
    }
    s.start(at, Math.random() * 2, dur + 0.1);
  }

  /** 号砲。dist は耳からの距離（m）：遠いほど小さく、音の速さの分だけ遅れる */
  gun(dist: number) {
    const at = this.now() + Math.min(3, dist / 340), a = Math.min(1, 60 / Math.max(30, dist));
    if (a < 0.02) return;
    this.burst(at, 'highpass', 900, 0.7, 0.12, 1.2 * a);
    this.burst(at, 'lowpass', 220, 0.8, 0.9, 1.4 * a);
    this.burst(at + 0.15, 'lowpass', 600, 0.5, 1.6, 0.25 * a); // こだま
    for (let i = 0; i < 26; i++) this.yay(at + 0.3 + Math.random() * 2.5, 0.12 * a);
    for (let i = 0; i < 60; i++) this.burst(at + 0.4 + Math.random() * 4, 'highpass', 1200 + Math.random() * 1200, 0.8, 0.012, 0.25 * a, Math.random() * 1.6 - 0.8);
  }

  /** 歓声のうねり：フィニッシュや先頭の通過で、わっと盛り上がる。a は大きさ 0〜1 */
  cheerSwell(a = 1) {
    if (a < 0.03) return;
    const at = this.now();
    for (let i = 0; i < 22; i++) this.yay(at + Math.random() * 1.8, 0.1 * a);
    for (let i = 0; i < 70; i++) this.burst(at + Math.random() * 3.2, 'highpass', 1100 + Math.random() * 1400, 0.8, 0.012, 0.22 * a, Math.random() * 1.6 - 0.8);
  }

  /** アナウンス風チャイム（関門閉鎖など）：2 音のサイン波 */
  chime() {
    const ctx = this.ctx, at = this.now();
    for (const [f, t0] of [[880, 0], [659.25, 0.38]] as const) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, at + t0);
      g.gain.linearRampToValueAtTime(0.07, at + t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, at + t0 + 0.7);
      o.connect(g); g.connect(this.master); o.start(at + t0); o.stop(at + t0 + 0.75);
    }
  }

  /** 遠くのサイレン：2 音をゆっくり往復、小さく・こもらせて */
  private siren() {
    const ctx = this.ctx, at = this.now(), dur = 4.5;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(700, at);
    for (let t = 0.45; t < dur; t += 0.45) o.frequency.linearRampToValueAtTime((t / 0.45) % 2 < 1 ? 920 : 700, at + t);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.012, at + 0.8); g.gain.setValueAtTime(0.012, at + dur - 1);
    g.gain.linearRampToValueAtTime(0, at + dur);
    const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
    o.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    o.start(at); o.stop(at + dur + 0.1);
  }

  update(e: Ear, dt: number) {
    const now = this.now(), tc = 0.25;
    const far = Math.max(0, 1 - e.height / 220); // 高いところでは人の音はとどかない
    const steps = e.moving ? (e.run * 2.9 + e.walk * 1.8) * far : 0; // 1 秒あたりの歩数
    // 少ないときは 1 歩ずつ、多いときは下地を足す（1 秒 70 歩まで）
    this.stepAcc += Math.min(steps, 70) * dt;
    const g = 0.06 + 0.1 / Math.sqrt(1 + steps / 8);
    while (this.stepAcc >= 1) { this.stepAcc -= 1; this.step(now + Math.random() * dt, g * (0.6 + Math.random() * 0.6)); }
    this.bed.gain.setTargetAtTime(Math.min(0.12, Math.max(0, steps - 40) * 0.0012), now, tc);

    const cheer = e.cheer * far, clap = e.clap * far;
    this.murmur.gain.setTargetAtTime(Math.min(0.22, Math.sqrt(cheer + clap * 0.5) * 0.035), now, tc);
    this.clapAcc += Math.min(clap * 3.5, 50) * dt;
    while (this.clapAcc >= 1) { this.clapAcc -= 1; this.burst(now + Math.random() * dt, 'highpass', 1100 + Math.random() * 1500, 0.8, 0.012, 0.09 + Math.random() * 0.08, Math.random() * 1.6 - 0.8); }
    if (cheer > 0.3 && now > this.yayAt) { this.yay(now, Math.min(0.09, 0.03 + cheer * 0.004)); this.yayAt = now + 0.15 + Math.random() * 3 / Math.sqrt(cheer); }

    this.waves.gain.setTargetAtTime(0.1 * e.coast * (0.4 + 0.6 * Math.max(0, 1 - e.height / 400)), now, 1);
    this.wind.gain.setTargetAtTime(0.025 + Math.min(0.1, e.height / 2500), now, 1);
    this.rotor.gain.setTargetAtTime(e.heli, now, 0.6);
    this.traffic.gain.setTargetAtTime(0.055 * e.city * (0.35 + 0.65 * Math.max(0, 1 - e.height / 350)), now, 1);
    if (e.city > 0.3 && e.moving && now > this.sirenAt) { this.siren(); this.sirenAt = now + 50 + Math.random() * 70; }
  }
}

/** AudioBuffer → WAV（16bit） */
export function toWav(b: AudioBuffer): ArrayBuffer {
  const ch = b.numberOfChannels, n = b.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, b.sampleRate, true); out.setUint32(28, b.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const d = Array.from({ length: ch }, (_, c) => b.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, d[c][i])) * 32767, true);
  return out.buffer;
}
