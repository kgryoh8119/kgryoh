// 東京2026 リアル化（残課題6〜9）の数値裏付け：フォーム・仮装割合・車いす部門。
// 3D の見た目はここでは検証できない（幾何・数値のみ）。
import { describe, expect, it } from 'vitest';
import { formOf, strideFactor, leanAngle, newStyle } from '../shonan/src/people';
import { runnerStyle } from '../shonan/src/styles';
import { planWheelchairs } from '../shonan/src/wheelchair';

describe('速度帯・疲労フォーム', () => {
  it('エリート（s=2、フレッシュ）はストライド+10%・前傾約4.6°', () => {
    expect(strideFactor(2, 0)).toBeCloseTo(1.10, 5);
    expect(leanAngle(2, 0, false) * 180 / Math.PI).toBeCloseTo(4.58, 1);
  });
  it('市民（s=1、フレッシュ）はほぼ素のモーション', () => {
    expect(strideFactor(1, 0)).toBeCloseTo(1.0, 5);
    expect(formOf(20, 5 * 3600, 0.5)).toBe(0); // 28km までは崩れない
  });
  it('30km以降、遅い人ほどフォームが崩れる（ストライド短縮・猫背）', () => {
    const slow38 = formOf(38, 6 * 3600, 0.5); // 6時間ランナー 38km
    const fast38 = formOf(38, 2.2 * 3600, 0.5); // エリート 38km
    expect(slow38).toBeGreaterThan(0.7);
    expect(fast38).toBeLessThan(0.25);
    expect(strideFactor(1, slow38)).toBeLessThan(0.85); // ストライド -15% 以上
    expect(leanAngle(1, slow38, false)).toBeGreaterThan(leanAngle(2, 0, false) * 2); // 猫背はエリート前傾の2倍超
    expect(formOf(35, 5 * 3600, 0.5)).toBeGreaterThan(formOf(30, 5 * 3600, 0.5));
  });
  it('ピッチは疲労で下がる（速度低下 > ストライド短縮）', () => {
    // 5時間ランナー：序盤 v=2.6m/s・周期長2.26m → 38km v=2.0m/s・周期長×strideFactor
    const pitchFresh = 2.6 / 2.26;
    const pitchTired = 2.0 / (2.26 * strideFactor(0.8, formOf(38, 5 * 3600, 0.5)));
    expect(pitchTired).toBeLessThan(pitchFresh);
  });
});

describe('仮装（東京はワンポイントのみ）', () => {
  const count = (tokyo: boolean) => {
    const c = [0, 0, 0, 0, 0, 0];
    const N = 38731;
    for (let i = 0; i < N; i++) {
      const st = newStyle();
      runnerStyle(i, { sex: i % 4 === 0 ? 1 : 0, age: 4, elite: false, ten: false }, st, tokyo);
      c[st.costume]++;
    }
    const r = c.map((n) => n / N);
    console.log('costume', tokyo ? 'tokyo' : 'shonan', r.map((x) => (x * 100).toFixed(2) + '%').join(' '));
    return r;
  };
  it('東京：サンタ全身 0、ワンポイント合計約3%', () => {
    const c = count(true); // [なし, サンタ, チュチュ, マント, 耳, アフロ]
    expect(c[1]).toBe(0);
    expect(c[2] + c[3] + c[4] + c[5]).toBeGreaterThan(0.025);
    expect(c[2] + c[3] + c[4] + c[5]).toBeLessThan(0.035);
    expect(c[4]).toBeGreaterThan(c[5]); // 耳カチューシャが最多
  });
  it('湘南：従来どおりサンタ約2.2%を含む約5%', () => {
    const c = count(false);
    expect(c[1]).toBeGreaterThan(0.018);
    expect(c[1]).toBeLessThan(0.026);
    expect(1 - c[0]).toBeGreaterThan(0.045);
    expect(1 - c[0]).toBeLessThan(0.058);
  });
});

describe('車いす部門（9:05スタート、別枠）', () => {
  const GUN = 9 * 3600 + 10 * 60;
  const plan = planWheelchairs(GUN);
  it('36人、全員 9:05 ごろにスタートし制限 2:10 以内にゴール', () => {
    expect(plan.length).toBe(36);
    for (const w of plan) {
      expect(w.cross).toBeGreaterThanOrEqual(GUN - 300);
      expect(w.cross).toBeLessThan(GUN - 240);
      const net = w.finish - w.cross;
      expect(net).toBeGreaterThan(80 * 60);
      expect(net).toBeLessThanOrEqual(130 * 60); // 制限 2時間10分
    }
  });
  it('先頭は約1:24（約8.3m/s）、最後尾は約2:08', () => {
    const nets = plan.map((w) => w.finish - w.cross).sort((a, b) => a - b);
    expect(nets[0] / 60).toBeGreaterThan(82);
    expect(nets[0] / 60).toBeLessThan(86);
    expect(nets[nets.length - 1] / 60).toBeGreaterThan(124);
    expect(nets[nets.length - 1] / 60).toBeLessThanOrEqual(130);
    expect(42195 / nets[0]).toBeGreaterThan(8.0);
  });
});
