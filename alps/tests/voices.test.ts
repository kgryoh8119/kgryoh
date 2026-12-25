// 虫・カエル・夜の鳥・シカの声（月・標高・時刻・天気）、テントの数、乗り物の時刻
import { describe, expect, it } from 'vitest';
import { VOICES, voiceDef, voiceLevel, voicesAt, type VoiceEnv, type VoiceId } from '../src/sim/voices.ts';
import { renderVoice, VOICE_RATE } from '../src/ui/voicesynth.ts';
import { dayOfYear } from '../src/sim/season.ts';
import { tentShare } from '../src/sim/tents.ts';
import { cablePos, rideHours } from '../src/sim/rides.ts';

const E = (m: number, d: number, clock: number, y: number, o: Partial<VoiceEnv> = {}): VoiceEnv => ({ region: 'takao', doy: dayOfYear(m, d), clock, y, rain: 0, wind: 2, air: 22, cloud: 0.2, wood: 1, stream: 0, pond: 0, ...o });
const has = (e: VoiceEnv, id: VoiceId) => voiceLevel(voiceDef(id), e) > 0.3;

describe('虫と夜の声', () => {
  it('表 6 の月・標高・時刻で鳴く', () => {
    expect(has(E(6, 10, 10, 1000, { region: 'alps' }), 'ezoharu')).toBe(true);
    expect(has(E(7, 25, 10, 1000, { region: 'alps' }), 'ezoharu')).toBe(false);
    expect(has(E(7, 25, 18, 400), 'higurashi')).toBe(true);
    expect(has(E(7, 25, 5, 400), 'higurashi')).toBe(true);
    expect(has(E(7, 25, 12, 400), 'higurashi')).toBe(false);
    expect(has(E(8, 10, 12, 300), 'abura')).toBe(true);
    expect(has(E(8, 10, 12, 900), 'abura')).toBe(false);
    expect(has(E(8, 10, 12, 800, { region: 'alps' }), 'ezozemi')).toBe(true);
    expect(has(E(9, 5, 15, 300), 'tsukutsuku')).toBe(true);
    expect(has(E(9, 20, 22, 300), 'korogi')).toBe(true);
    expect(has(E(9, 20, 3, 300), 'korogi')).toBe(true);
    expect(has(E(6, 10, 20, 300, { stream: 1 }), 'kajika')).toBe(true);
    expect(has(E(6, 10, 20, 300), 'kajika')).toBe(false);
    expect(has(E(6, 10, 21, 300, { pond: 1 }), 'kaeru')).toBe(true);
    expect(has(E(6, 10, 13, 300, { pond: 1, rain: 0.5 }), 'kaeru')).toBe(true);
    expect(has(E(7, 10, 20, 900, { region: 'alps' }), 'yotaka')).toBe(true);
    expect(has(E(1, 10, 21, 600, { air: 0 }), 'fukuro')).toBe(true);
    expect(has(E(8, 10, 21, 600), 'fukuro')).toBe(false);
    expect(has(E(10, 10, 20, 900, { region: 'tanzawa', air: 9 }), 'shika')).toBe(true);
    expect(has(E(10, 10, 12, 900, { region: 'tanzawa' }), 'shika')).toBe(false);
    expect(has(E(10, 10, 20, 900, { region: 'alps' }), 'shika')).toBe(false);
  });
  it('雨・8 m/s より強い風・12℃ より寒いときは、セミと虫が黙る', () => {
    for (const bad of [{ rain: 0.4 }, { wind: 9 }, { air: 11 }]) for (const v of VOICES.filter((q) => q.bug)) for (let m = 5; m <= 10; m++) for (let h = 0; h < 24; h += 3) expect(voiceLevel(v, E(m, 15, h, 700, bad))).toBe(0);
  });
  it('同時に聞こえるのは 2 種類まで。稜線（2,500 m より上）と真冬の昼は、何も鳴かない', () => {
    for (const region of ['alps', 'takao', 'tanzawa', 'tanigawa', 'fuji'] as const) for (let m = 1; m <= 12; m++) for (let h = 0; h < 24; h++) {
      expect(voicesAt(E(m, 20, h, 400, { region, stream: 1, pond: 1 })).length).toBeLessThanOrEqual(2);
      expect(voicesAt(E(m, 20, h, 2600, { region }))).toEqual([]);
    }
    expect(voicesAt(E(1, 20, 12, 400))).toEqual([]);
  });
  it('作った声は割れず、くり返しのつなぎ目で音が飛ばない', () => {
    const range: Record<VoiceId, [number, number]> = { ezoharu: [2000, 4600], higurashi: [3000, 4500], ezozemi: [3800, 5300], abura: [1800, 6500], tsukutsuku: [3000, 5000], korogi: [2000, 4600], kajika: [2900, 4300], kaeru: [500, 1600], yotaka: [1300, 2300], fukuro: [300, 500], shika: [500, 1700] };
    for (const v of VOICES) {
      const q = renderVoice(v.id), n = q.data.length;
      let peak = 0, sum = 0;
      for (const x of q.data) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
      expect(peak, v.id).toBeCloseTo(0.8, 2);
      expect(Math.sqrt(sum / n), v.id).toBeGreaterThan(0.08);
      if (q.loop) { let step = 0; for (let i = 1; i < n; i++) step = Math.max(step, Math.abs(q.data[i] - q.data[i - 1])); expect(Math.abs(q.data[0] - q.data[n - 1]), v.id).toBeLessThanOrEqual(step); } else expect(Math.abs(q.data[n - 1])).toBeLessThan(0.02);
      // いちばん強い高さ（100 Hz おきに調べる）
      let best = 0, bf = 0;
      for (let f = 200; f < 8000; f += 100) {
        let e = 0;
        for (let b = 0; b < 40; b++) { const s = Math.floor(((n - 600) * b) / 40); let re = 0, im = 0; for (let i = 0; i < 480; i++) { const w = (2 * Math.PI * f * i) / VOICE_RATE, h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 479); re += q.data[s + i] * h * Math.cos(w); im += q.data[s + i] * h * Math.sin(w); } e += re * re + im * im; }
        if (e > best) { best = e; bf = f; }
      }
      expect(bf, v.id).toBeGreaterThanOrEqual(range[v.id][0]);
      expect(bf, v.id).toBeLessThanOrEqual(range[v.id][1]);
    }
  });
});

describe('時刻で変わる人の動き', () => {
  it('テントは 8〜13 時に 15%、17 時に全部、朝 4 時半から減る', () => {
    for (const h of [8, 10, 13]) expect(tentShare(h)).toBeCloseTo(0.15);
    for (const h of [17, 21, 0, 4.4]) expect(tentShare(h)).toBe(1);
    expect(tentShare(15.5)).toBeGreaterThan(0.4);
    expect(tentShare(15.5)).toBeLessThan(0.75);
    expect(tentShare(6)).toBeLessThan(0.75);
    for (let h = 0; h < 24; h += 0.1) expect(Math.abs(tentShare(h) - tentShare(h + 0.1))).toBeLessThan(0.05);
  });
  it('乗り物は表 8 の時刻に動く', () => {
    expect(rideHours('takao', 'cable', 1, 10, false)).toEqual([8, 17.25]);
    expect(rideHours('takao', 'cable', 4, 10, false)).toEqual([8, 17.75]);
    expect(rideHours('takao', 'cable', 8, 10, false)).toEqual([8, 21.25]);
    expect(rideHours('takao', 'cable', 11, 22, true)).toEqual([8, 18.5]);
    expect(rideHours('takao', 'chair', 7, 1, false)).toEqual([9, 16.5]);
    expect(rideHours('takao', 'chair', 2, 1, false)).toEqual([9, 16]);
    expect(rideHours('tanigawa', 'gondola', 7, 1, false)).toEqual([8, 17]);
    expect(rideHours('tanigawa', 'gondola', 7, 1, true)).toEqual([7, 17]);
    expect(rideHours('tanigawa', 'gondola', 1, 10, true)).toEqual([8.5, 16.5]);
    expect(rideHours('tanigawa', 'chair', 1, 10, true)).toEqual([8.5, 16]);
    expect(rideHours('alps', 'gondola', 8, 1, false)).toEqual([8.5, 16]);
  });
  it('ケーブルカーは 15 分おきに出て 6 分で着き、終わりの時刻のあとは駅に止まる', () => {
    const H: [number, number] = [8, 17.25];
    expect(cablePos(7, H)).toBe(0);
    expect(cablePos(8 + 3 / 60, H)).toBeCloseTo(0.5, 1);
    for (let m = 6; m <= 15; m++) expect(cablePos(8 + m / 60, H)).toBeCloseTo(1, 5);
    expect(cablePos(8 + 18 / 60, H)).toBeCloseTo(0.5, 1);
    expect(cablePos(8 + 25 / 60, H)).toBeCloseTo(0, 5);
    for (const h of [17.4, 19, 23]) expect([0, 1]).toContain(Math.round(cablePos(h, H) * 1e6) / 1e6);
  });
});
