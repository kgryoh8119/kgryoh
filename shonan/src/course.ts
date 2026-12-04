// コースの線：距離（m）→ 位置と向き。2m ごとの表を引く。
// 地図の座標は x 東・y 北（m）。three.js では X = x、Z = -y。

export class Course {
  readonly L: number;
  private px: Float32Array; private py: Float32Array; private tx: Float32Array; private ty: Float32Array;
  private readonly step = 2;
  constructor(flat: number[], unit: number) {
    const n = flat.length / 2;
    const xs: number[] = [], ys: number[] = [], cum: number[] = [0];
    for (let i = 0; i < n; i++) { xs.push(flat[i * 2] * unit); ys.push(flat[i * 2 + 1] * unit); }
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    this.L = cum[n - 1];
    const m = Math.ceil(this.L / this.step) + 1;
    this.px = new Float32Array(m); this.py = new Float32Array(m); this.tx = new Float32Array(m); this.ty = new Float32Array(m);
    let j = 0;
    for (let k = 0; k < m; k++) {
      const d = Math.min(this.L, k * this.step);
      while (j < n - 2 && cum[j + 1] < d) j++;
      const s = cum[j + 1] - cum[j] || 1, u = (d - cum[j]) / s;
      this.px[k] = xs[j] + (xs[j + 1] - xs[j]) * u;
      this.py[k] = ys[j] + (ys[j + 1] - ys[j]) * u;
    }
    // 向きは前後 10m で滑らかに
    for (let k = 0; k < m; k++) {
      const a = Math.max(0, k - 5), b = Math.min(m - 1, k + 5);
      const dx = this.px[b] - this.px[a], dy = this.py[b] - this.py[a], l = Math.hypot(dx, dy) || 1;
      this.tx[k] = dx / l; this.ty[k] = dy / l;
    }
  }
  /** 距離 d の位置を out に（x, y, 向きの x, 向きの y） */
  at(d: number, out: Float32Array | number[]) {
    const f = Math.min(Math.max(d, 0), this.L) / this.step, k = Math.min(Math.floor(f), this.px.length - 2), u = f - k;
    out[0] = this.px[k] + (this.px[k + 1] - this.px[k]) * u;
    out[1] = this.py[k] + (this.py[k + 1] - this.py[k]) * u;
    out[2] = this.tx[k]; out[3] = this.ty[k];
  }
}
