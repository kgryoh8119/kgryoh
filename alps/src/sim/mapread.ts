// 紙の地図とコンパスで、自分の現在地を探す（指示書 13-5）。
// 印をつけると、実際の場所との差と手がかりを返し、「読図」の経験になる。点の付け方・経験の量はゲーム上の推定
import type { GameState } from './state.ts';
import { F, S, heightAt, type Terrain } from './terrain.ts';
import { say } from './log.ts';

export interface MapRead {
  /** 最後に「ここだ」と分かった所：通った地点か、当てた印 */
  last: { name: string; x: number; z: number; h: number } | null;
  /** 前に当てたときの、実際の場所（同じ所で何度も当てても経験にならない） */
  scored: { x: number; z: number } | null;
  n: number; hit: number;
}
export const newMapRead = (): MapRead => ({ last: null, scored: null, n: 0, hit: 0 });

/** 磁針の北は、本州中部では真北より 7〜8° 西を指す（国土地理院の磁気図のおよその値） */
export const DECLINATION = -7.5;

/** 体の向き（rad）→ 真北からの方位（度、東回り） */
export const bearingOf = (heading: number) => ((180 - (heading * 180) / Math.PI) % 360 + 360) % 360;
export const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
export const dirName = (deg: number) => DIRS[Math.round(deg / 45) % 8];

/** 通った地点を覚える（小屋・山頂・登山口・分岐の道標は、見れば場所が分かる） */
export function stepMapRead(s: GameState) {
  if (!s.near) return;
  const q = s.terrain.places.find((p) => p.name === s.near);
  if (q) s.read.last = { name: q.name, x: q.x, z: q.z, h: s.hours };
}

/** 斜面の下る向き（度）と傾き（度）。60 m の幅で見る */
export function slopeAt(t: Terrain, x: number, z: number): { deg: number; down: number } {
  const e = 30, gx = (heightAt(t, x + e, z) - heightAt(t, x - e, z)) / (2 * e), gz = (heightAt(t, x, z + e) - heightAt(t, x, z - e)) / (2 * e);
  return { deg: (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI, down: ((Math.atan2(-gx, gz) * 180) / Math.PI + 360) % 360 };
}
/** 尾根か沢か：左右 60 m の高さと比べる */
export function shapeAt(t: Terrain, x: number, z: number): '尾根' | '沢' | '斜面' | '平らな所' {
  const s = slopeAt(t, x, z);
  const y = heightAt(t, x, z);
  let lo = 0, hi = 0;
  for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, d = heightAt(t, x + Math.sin(a) * 60, z + Math.cos(a) * 60) - y; if (d < -6) lo++; else if (d > 6) hi++; }
  return lo >= 6 ? '尾根' : hi >= 6 ? '沢' : s.deg < 8 ? '平らな所' : '斜面';
}

/** いま、まわりを見て分かる手がかり（場所そのものは言わない） */
export function clues(s: GameState): string[] {
  const p = s.player, t = s.terrain, out: string[] = [], sl = slopeAt(t, p.x, p.z), sh = shapeAt(t, p.x, p.z);
  out.push(sh === '平らな所' ? '足もとは平ら。等高線の間が広い所' : sh === '尾根' ? 'まわりより高い尾根の上。等高線が低い方へ張り出す所' : sh === '沢' ? 'まわりより低い沢の中。等高線が高い方へ食い込む所' : `${dirName(sl.down)}へ下る斜面（約 ${Math.round(sl.deg / 5) * 5}°）。等高線はこの向きと直角に走る`);
  const i = Math.min(t.nz - 1, Math.max(0, Math.round(p.z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(p.x / t.cell)));
  const g = t.flags[i] & F.WATER ? S.WATER : t.ground[i];
  out.push(g === S.FOREST ? '森の中（地図の緑の所）' : g === S.HAIMATSU || g === S.MEADOW ? '森林限界の上か、草地（地図の薄い色の所）' : g === S.WATER ? '川のそば' : '岩や石の多い所');
  const L = s.read.last;
  if (L) { const h = s.hours - L.h; out.push(`最後に分かった所は「${L.name}」。${h < 0.1 ? 'いま着いたばかり' : `それから ${h < 1 ? `${Math.max(5, Math.round((h * 60) / 5) * 5)} 分` : `${h.toFixed(1)} 時間`}`}`); }
  return out;
}

export interface GuessResult { err: number; grade: 'hit' | 'near' | 'off' | 'far'; text: string; why: string[]; exp: number }

/** 「ここだと思う」と印をつける。経験は、前に当てた所から 250 m より離れたときだけ */
export function guessPlace(s: GameState, x: number, z: number, noGps: boolean): GuessResult {
  const p = s.player, t = s.terrain, err = Math.hypot(x - p.x, z - p.z), R = s.read;
  const grade = err <= 80 ? 'hit' : err <= 200 ? 'near' : err <= 450 ? 'off' : 'far';
  const fresh = !R.scored || Math.hypot(R.scored.x - p.x, R.scored.z - p.z) > 250;
  let exp = fresh ? { hit: 700, near: 400, off: 200, far: 80 }[grade] : 0;
  // 霧や夜・現在地の出る地図を使わないときは、むずかしい分だけ多い
  if (s.weather.now.fog > 0.4 || s.light < 0.25) exp *= 1.4;
  if (noGps) exp *= 1.5;
  exp = Math.round(exp);
  s.off.exp.navi += exp;
  R.n++;
  if (grade === 'hit') R.hit++;
  R.scored = { x: p.x, z: p.z };
  const why: string[] = [], dy = Math.round(heightAt(t, x, z) - p.y), a = shapeAt(t, x, z), b = shapeAt(t, p.x, p.z);
  if (grade !== 'hit') {
    if (Math.abs(dy) > 25) why.push(`印の標高は、実際より ${Math.abs(dy)} m ${dy > 0 ? '高い' : '低い'}`);
    if (a !== b) why.push(`印は${a}、実際は${b}`);
    else if (b === '斜面') { const u = slopeAt(t, x, z).down, v = slopeAt(t, p.x, p.z).down; if (Math.abs(((u - v + 540) % 360) - 180) > 50) why.push(`印の斜面は${dirName(u)}向き、実際は${dirName(v)}向き`); }
    why.push(`実際の場所は、印から${dirName(((Math.atan2(p.x - x, z - p.z) * 180) / Math.PI + 360) % 360)}へ ${Math.round(err / 10) * 10} m`);
  }
  const text = grade === 'hit' ? `ぴったり（差は約 ${Math.round(err)} m）` : grade === 'near' ? `かなり近い（差は約 ${Math.round(err / 10) * 10} m）` : grade === 'off' ? `少しずれている（差は約 ${Math.round(err / 10) * 10} m）` : `ちがう所だった（差は約 ${(err / 1000).toFixed(1)} km）`;
  R.last = { name: '地図で確かめた所', x: p.x, z: p.z, h: s.hours };
  if (grade === 'hit' || grade === 'near') {
    p.mental = Math.min(100, p.mental + 3);
    if (p.lost) say(s, '地図で、いまいる場所が分かった。登山道のある方へ戻ろう', 'good', 2);
  }
  return { err, grade, text, why, exp };
}
