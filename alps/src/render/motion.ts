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

/**
 * 急な下り坂の歩き方（段のない坂）。歩く動きをもとに、歩幅を詰め（足の運びを速く）、膝を曲げて体を少し下げる。
 * 段を下りる動き（'down'）は、足を段の高さへ上げるので、段のない坂では両足が浮いて見えた（10 倍速で 10 cm ほど）。
 * k：0（勾配 −0.2 より緩い）〜 1（−0.6 より急）。stride：歩幅の割合。crouch：体を下げる量（m）
 */
export function downhillGait(grade: number): { k: number; stride: number; crouch: number } {
  const k = Math.min(1, Math.max(0, (-grade - 0.2) / 0.4));
  return { k, stride: 1 - 0.3 * k, crouch: 0.08 * k };
}

/** カメラがよける箱（小屋）。小屋の座標で x が横（hw）、z が長い向き（hd） */
export interface CamBox { x: number; z: number; rot: number; hw: number; hd: number; y0: number; y1: number }

/**
 * 頭（a）からカメラ（b）へ引いた線が、最初に箱へ入る所（0〜1。入らなければ 1）。
 * 箱は横に m だけ広げて見る（ひさし・石段・カメラの近くの面）
 */
export function boxHit(ax: number, ay: number, az: number, bx: number, by: number, bz: number, boxes: readonly CamBox[], m = 0.6): number {
  let best = 1;
  for (const h of boxes) {
    const s = Math.sin(h.rot), c = Math.cos(h.rot);
    const ux0 = (ax - h.x) * c - (az - h.z) * s, uz0 = (ax - h.x) * s + (az - h.z) * c;
    const ux1 = (bx - h.x) * c - (bz - h.z) * s, uz1 = (bx - h.x) * s + (bz - h.z) * c;
    let t0 = 0, t1 = best;
    const slab = (p0: number, p1: number, lo: number, hi: number) => {
      const d = p1 - p0;
      if (Math.abs(d) < 1e-9) return p0 >= lo && p0 <= hi;
      let ta = (lo - p0) / d, tb = (hi - p0) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      return t0 <= t1;
    };
    if (!slab(ux0, ux1, -h.hw - m, h.hw + m)) continue;
    if (!slab(uz0, uz1, -h.hd - m, h.hd + m)) continue;
    if (!slab(ay, by, h.y0, h.y1 + m)) continue;
    if (t0 < best) best = t0;
  }
  return best;
}
