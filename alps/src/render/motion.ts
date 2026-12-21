// 描画の動きをなめらかにする小さな計算（three.js を使わないので、テストで直接確かめられる）

/** フレームの速さによらない追いつき方：rate（1 秒あたり）で、dt 秒のあいだに残りの何割を詰めるか */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-Math.max(0, rate) * Math.max(0, dt));

/**
 * 体（足の付け根の高さの基準）をどこまで下げるか。足の下の地面の低いほうに合わせるが、
 * 下げるのは速く（足が地面にめり込まない）、上げるのはゆっくり（足を運ぶたびに低いほうが入れ替わって体が上下に揺れない）。
 * 体が低めにあっても、高いほうの足は膝を曲げて地面まで持ち上げるので、足は浮かない。
 * fast は早送りの倍率（歩く動きが速くなるので、上げるのをさらにゆっくりに）
 */
export function bodyOffset(prev: number, want: number, dt: number, fast = 1): number {
  if (want <= prev) return prev + (want - prev) * ease(18, dt);
  return prev + (want - prev) * ease(fast > 1.01 ? 3 : 6, dt);
}

/** 早送りのとき、足の運び（歩く動きの速さ）を何倍まで上げるか。これより上は足をすべらせる（10 倍で足が 1 秒に 10 歩回ってガクガクに見えていた） */
export const MAX_STEP_FAST = 1.4;

/**
 * カメラを岩の上へ持ち上げる量。毎フレーム 1.2 m 刻みで決め直すと、岩が見えたり隠れたりするたびに跳ねていたので、
 * 必要な量（need）へは速く上げ、下げるのはゆっくり
 */
export function cameraLift(prev: number, need: number, dt: number): number {
  return prev + (need - prev) * ease(need > prev ? 8 : 1.5, dt);
}
