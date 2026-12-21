// 歩くときの体の高さ・カメラの持ち上げ・早送りの足の運び（render/motion.ts）
// 体の上下・カメラの跳ね・足の浮き沈みを見張る
import { describe, it, expect } from 'vitest';
import { bodyOffset, cameraLift, ease, MAX_STEP_FAST } from '../src/render/motion.ts';

/** 足の下の地面の低いほう（左右の足を運ぶたびに入れ替わる）：坂で 0 と -0.2 を交互に */
const footLow = (t: number, cadence: number) => (Math.floor(t * cadence * 2) % 2 === 0 ? 0 : -0.2);

function walk(fps: number, cadence: number, fast: number, secs = 6) {
  const dt = 1 / fps;
  let off = 0, maxAboveLow = 0, minOff = 0, maxOff = -1, last = 0, maxStep = 0;
  for (let i = 0; i < secs * fps; i++) {
    const want = footLow(i * dt, cadence);
    off = bodyOffset(off, want, dt, fast);
    // 体が低いほうの足の地面より上にあると、その足は地面に届かず浮いて見える
    maxAboveLow = Math.max(maxAboveLow, off - want);
    if (i > fps) { minOff = Math.min(minOff, off); maxOff = Math.max(maxOff, off); maxStep = Math.max(maxStep, Math.abs(off - last)); }
    last = off;
  }
  return { maxAboveLow, bob: maxOff - minOff, maxStep };
}

describe('体の高さ（足を地面に合わせる）', () => {
  for (const fps of [5, 30, 60]) {
    it(`${fps} コマ/秒：足が浮かない（低いほうの足の地面へは、4 分の 1 秒で 2 cm 以内まで下げる）`, () => {
      const dt = 1 / fps;
      let off = 0;
      for (let k = 0; k < Math.ceil(0.25 / dt); k++) off = bodyOffset(off, -0.2, dt);
      expect(off).toBeLessThan(-0.18);
    });
  }

  it('早送り（足の運びが速い）でも、体の上下の揺れは 5 cm まで（以前は足のたびに 20 cm 上下した）', () => {
    const r = walk(60, 1.8 * 3 * MAX_STEP_FAST, 10 / 3);
    expect(r.bob).toBeLessThan(0.05);
    // 1 コマで 2 cm より大きく跳ねない
    expect(r.maxStep).toBeLessThan(0.02);
  });

  it('等倍の歩き：体の上下の揺れは 1 歩の段差より小さい', () => {
    const r = walk(60, 1.8, 1);
    expect(r.bob).toBeLessThan(0.2);
  });
});

describe('カメラの持ち上げ', () => {
  it('要る高さが 1.2 m と 0 を毎フレーム行き来しても、1 コマで 0.3 m より大きく跳ねない', () => {
    let lift = 0, maxJump = 0;
    for (let i = 0; i < 600; i++) {
      const need = i % 2 ? 1.2 : 0;
      const next = cameraLift(lift, need, 1 / 60);
      maxJump = Math.max(maxJump, Math.abs(next - lift));
      lift = next;
    }
    expect(maxJump).toBeLessThan(0.3);
  });

  it('岩が続けば、半秒ほどで要る高さまで上がる', () => {
    let lift = 0;
    for (let i = 0; i < 30; i++) lift = cameraLift(lift, 2.4, 1 / 60);
    expect(lift).toBeGreaterThan(2.4 * 0.95);
  });

  it('追いつき方はフレームの速さによらない（1 秒後の位置が 5 コマ/秒と 60 コマ/秒でほぼ同じ）', () => {
    const run = (fps: number) => { let x = 0; for (let i = 0; i < fps; i++) x += (1 - x) * ease(10, 1 / fps); return x; };
    expect(Math.abs(run(5) - run(60))).toBeLessThan(1e-6);
  });
});
