// v106a：季節の色の決まり（暦の月 0＝1 月 → 色の重み）。描画（scene.ts のシェーダーの uniform・田んぼの色・太陽の高さ）とテストで同じ答え。
// 桜・もみじの木は、木ごとに乱数で「花・緑・紅葉・枯れ枝」のどれかになる（重みの割合で。咲き始めの 3 月は一部の木だけ咲く）。

/** 桜の木の重み [花, 緑の葉, 紅葉, 枯れ枝]（合計 1）。3 月の終わりに咲き始め、4 月に満開、5〜10 月は緑、11 月に紅葉、12〜2 月は枯れ枝 */
const CHERRY: [number, number, number, number][] = [
  [0, 0, 0, 1], [0, 0, 0, 1], [0.45, 0, 0, 0.55], [0.9, 0.1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0],
  [0, 1, 0, 0], [0, 1, 0, 0], [0, 0.92, 0.08, 0], [0, 0.6, 0.4, 0], [0, 0.05, 0.85, 0.1], [0, 0, 0.35, 0.65]];
/** もみじ（紅葉の木）の重み。春は若葉、夏は緑、11 月の中ごろから 12 月の初めに真っ赤、冬は枯れ枝 */
const MAPLE: [number, number, number, number][] = [
  [0, 0, 0, 1], [0, 0, 0, 1], [0, 0.3, 0, 0.7], [0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0],
  [0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0], [0, 0.8, 0.2, 0], [0, 0.1, 0.9, 0], [0, 0, 0.55, 0.45]];
/** 田んぼの色と粗さ：4 月は水を張る前の泥、5 月は田植え、6〜8 月は緑、9 月は黄金色、10 月は刈り跡、11〜3 月は土色 */
const PADDY: [number, number][] = [
  [0x8f7c58, 0.95], [0x8f7c58, 0.95], [0x8e8466, 0.95], [0x8e8a6c, 0.5], [0x7c8a62, 0.55], [0x79b04c, 0.85],
  [0x6aa83f, 0.85], [0x78a83a, 0.85], [0xd2ad44, 0.9], [0xb39a5e, 0.95], [0x9c8a62, 0.95], [0x8f7c58, 0.95]];

export interface SeasonLook {
  /** ふつうの木の葉（広葉樹）：春に少し桜色、秋の紅葉、冬に一部が葉を落とす（今までの uniform） */
  sakura: number; autumn: number; winter: number;
  /** 芝・草地：秋の黄ばみ（0〜1） */
  grassAutumn: number;
  /** 桜の木・もみじの木の重み [花, 緑, 紅葉, 枯れ枝] */
  cherry: [number, number, number, number]; maple: [number, number, number, number];
  /** 田んぼの色と粗さ */
  paddy: [number, number];
  /** 昼の太陽の高さの倍率（夏至 1.1・冬至 0.55 くらい） */
  sunK: number;
  /** 日の出から日の入りまでの半分の時間（時間）。夏至のころ 7.1、冬至のころ 4.9 */
  halfDay: number;
}
export function seasonOf(cm: number): SeasonLook {
  const m = ((Math.floor(cm) % 12) + 12) % 12, ph = Math.cos((m + 0.5 - 6) / 12 * Math.PI * 2);
  return {
    // 前は 4 月にふつうの木の 7 割まで桜色にしていた（桜の木そのものが一年じゅう桜色だったため）。桜の木が季節で咲くようにしたので、ふつうの木は少しだけ
    sakura: m === 3 ? 0.35 : m === 2 ? 0.1 : 0,
    autumn: m === 10 ? 1 : m === 9 ? 0.45 : m === 11 ? 0.4 : 0,
    winter: m === 11 || m <= 1 ? 1 : m === 2 ? 0.45 : 0,
    grassAutumn: m === 9 ? 0.5 : m === 10 ? 0.8 : m === 8 ? 0.2 : 0,
    cherry: CHERRY[m], maple: MAPLE[m], paddy: PADDY[m],
    sunK: 0.82 + 0.28 * ph, halfDay: 6 + 1.1 * ph,
  };
}
/** 重み w の中から、乱数 r（0〜1）で選ぶ番号（0 花・1 緑・2 紅葉・3 枯れ枝）。シェーダーと同じ決め方 */
export function pickPhase(w: readonly number[], r: number): number { let a = 0; for (let k = 0; k < 4; k++) { a += w[k]; if (r < a) return k; } return 3; }
