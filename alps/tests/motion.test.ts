// 歩くときの体の高さ・カメラの持ち上げ・早送りの足の運び（render/motion.ts）
// 体の上下・カメラの跳ね・足の浮き沈みを見張る
import { describe, it, expect } from 'vitest';
import { bodyOffset, boxHit, cameraLift, clearYaw, downhillGait, ease, MAX_STEP_FAST } from '../src/render/motion.ts';
import { deckFits, stairPlan } from '../src/render/huts.ts';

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


describe('坂を下りる歩き方', () => {
  it('緩い坂はふつうの歩き。急になるほど歩幅を詰め、膝を曲げる', () => {
    expect(downhillGait(-0.1)).toEqual({ k: 0, stride: 1, crouch: 0 });
    const m = downhillGait(-0.45), s = downhillGait(-0.8);
    expect(m.stride).toBeLessThan(1);
    expect(s.stride).toBeCloseTo(0.7, 5);
    expect(s.crouch).toBeCloseTo(0.08, 5);
    expect(m.crouch).toBeGreaterThan(0);
    expect(m.crouch).toBeLessThan(s.crouch);
  });
  it('登り坂では変わらない', () => {
    expect(downhillGait(0.6).k).toBe(0);
  });
});

describe('小屋の入口の石段とデッキ', () => {
  // 小屋の座標：x が正面（f=1）、z が長い向き。床 2.7 m、地面は正面へ 0.3 の下り
  const g = (lx: number) => -0.3 * Math.max(0, lx - 3.5);
  it('道が正面 3.5 m 先を通るなら、石段は壁に沿って横へ下ろし、道にかからない', () => {
    const trailD = (lx: number) => Math.abs(lx - 7.0);
    const st = stairPlan(1, 7, 0, 0, 2.7, (lx) => g(lx), (lx) => trailD(lx));
    expect(st.length).toBeGreaterThan(5);
    for (const s of st) expect(trailD(s.x + s.sx / 2)).toBeGreaterThanOrEqual(1);
    // 横向き（z に並ぶ）
    expect(Math.abs(st[st.length - 1].z)).toBeGreaterThan(2);
    // 段は地面まで積む（下の端が地面より下）
    for (const s of st) expect(s.bot).toBeLessThanOrEqual(g(s.x) - 0.2);
    // いちばん下の段は地面の近く
    const last = st[st.length - 1];
    expect(last.top - g(last.x)).toBeLessThan(0.3);
  });
  it('道が遠ければ、まっすぐ正面へ下ろす', () => {
    const st = stairPlan(1, 7, 0, 0, 1.0, (lx) => g(lx), () => 30);
    expect(st.length).toBeGreaterThan(0);
    for (const s of st) expect(s.z).toBe(0);
  });
  it('どの向きも道にかかるなら、段は作らない', () => {
    expect(stairPlan(1, 7, 0, 0, 2.7, (lx) => g(lx), () => 0.5)).toEqual([]);
  });
  it('急な斜面や道にかかる所にはデッキを置かない', () => {
    expect(deckFits(1, 7, 2, 6, 3, () => 0, () => 10)).toBe(true);
    expect(deckFits(1, 7, 2, 6, 3, (lx) => -1.2 * (lx - 3.5), () => 10)).toBe(false);
    expect(deckFits(1, 7, 2, 6, 3, () => 0, (lx) => Math.abs(lx - 5))).toBe(false);
  });
});

describe('カメラが小屋をよける', () => {
  // 原点の小屋：横 ±3.5 m、長さ ±5.5 m、高さ 0〜6 m
  const hut = { x: 0, z: 0, rot: 0, hw: 3.5, hd: 5.5, y0: 0, y1: 6 };
  it('頭とカメラのあいだに小屋があれば、手前の壁の所で止まる', () => {
    // 頭は小屋の 8 m 手前、カメラは小屋の向こう
    const f = boxHit(-12, 1.5, 0, 6, 4, 0, [hut], 0);
    expect(f * 18).toBeCloseTo(8.5, 1);
  });
  it('小屋の上を通る線や、横を通る線はさえぎらない', () => {
    expect(boxHit(-12, 9, 0, 6, 10, 0, [hut])).toBe(1);
    expect(boxHit(-12, 1.5, 9, 6, 4, 9, [hut])).toBe(1);
  });
  it('向きのついた小屋でも、小屋の座標で調べる', () => {
    const rot = { ...hut, rot: Math.PI / 2 }; // 長い向きが x に、幅が z に
    expect(boxHit(-12, 1.5, 4.5, 12, 1.5, 4.5, [hut], 0)).toBeLessThan(1);
    expect(boxHit(-12, 1.5, 4.5, 12, 1.5, 4.5, [rot], 0)).toBe(1);
  });
});

describe('建物のすぐ前のカメラ（上高地の出発点）', () => {
  it('壁を背にしていれば、引ける向きへ回す。開けた所ではそのまま', () => {
    const wall = { x: 0, z: -4, rot: 0, hw: 8, hd: 3.5, y0: -1, y1: 7 };
    // z=0 に立ち、南（+z）を見る＝カメラは北（−z）の建物の中
    const a = clearYaw(0, 1.45, 0, 0, 0.3, 9, [wall]);
    expect(Math.abs(a)).toBeGreaterThan(0.5);
    expect(boxHit(0, 1.45, 0, -Math.sin(a) * 9, 4, -Math.cos(a) * 9, [wall], 0.05) * 9).toBeGreaterThan(5);
    expect(clearYaw(0, 1.45, 0, Math.PI, 0.3, 9, [wall])).toBe(Math.PI);
    expect(clearYaw(0, 1.45, 0, 1, 0.3, 9, [])).toBe(1);
  });
});
