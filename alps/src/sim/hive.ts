// 夏〜秋の低い山のスズメバチ（指示書 13-9）。道のそばの倒木や地面の中の巣に、気づかずに近づくと怒らせてしまう。
//  - 7〜10 月に数が多く、巣から 10 m 以内は要注意、3 m 以内はとても危ない。黒い服は狙われやすい（山の雑誌・自治体の注意書き）。
//    高尾山の 6 号路でも、倒木の巣のそばで人が刺されたことがある
//  - 巣のある率・怒るまでの時間・刺されたときの効き方は、ゲームの値（推定）。病気の話や手当ての細かい医学的なことは書かない
import { mulberry32 } from './rng.ts';
import { heightAt } from './terrain.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';
import type { Route } from './route.ts';

export interface Hive { x: number; y: number; z: number; anger: number; stage: 0 | 1 | 2 | 3; calmT: number; stings: number }

/** 怒りがここまで来ると襲ってくる */
export const ANGER = 10, NEAR = 10;

/** 今日の道に巣があるか。1 回の山行に多くて 1 つ */
export function placeHives(s: Pick<GameState, 'terrain' | 'route' | 'season' | 'bugs'>, seed: number): Hive[] {
  const r = mulberry32(Math.abs(seed) * 41 + 7), id = s.terrain.region.id;
  if (!s.bugs || !s.route || (id !== 'takao' && id !== 'tanzawa') || s.season.month < 7 || s.season.month > 10) return [];
  if (r() > 0.45) return [];
  return hiveAt(s.terrain, s.route, 0.2 + 0.5 * r(), r() < 0.5 ? 1 : -1, 3.5 + 1.5 * r());
}
/** 道の k（0〜1）の所から、横に off m の巣 */
export function hiveAt(t: GameState['terrain'], route: Route, k: number, side: number, off: number): Hive[] {
  const P = route.pts;
  for (let i = Math.floor(P.length * k); i < P.length - 2; i++) {
    const a = P[i], b = P[i + 1], d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.5 || a.y > 1200) continue;
    const x = a.x - ((b.z - a.z) / d) * side * off, z = a.z + ((b.x - a.x) / d) * side * off, y = heightAt(t, x, z);
    // 道のほかの部分に近すぎない・道から見て崖でない・小屋や登山口のそばでない所
    if (Math.abs(y - a.y) > 2 || t.places.some((q) => Math.hypot(q.x - x, q.z - z) < 90)) continue;
    if (P.some((q) => Math.hypot(q.x - x, q.z - z) < off * 0.8)) continue;
    return [{ x, y, z, anger: 0, stage: 0, calmT: 0, stings: 0 }];
  }
  return [];
}

/** 1 秒あたりの怒り。d：巣までの距離、v：歩く速さ（m/s）、dark：黒っぽい服、month */
export function angerRate(d: number, v: number, dark: boolean, month: number): number {
  if (d > NEAR) return -0.2;
  const move = v < 0.05 ? 0.15 : v <= 0.55 ? 0.35 : v <= 1.2 ? 1.5 : 2.6;
  return (1 - d / NEAR) * move * (dark ? 1.35 : 1) * (month >= 9 ? 1.15 : 1);
}
/** 上着が黒っぽいか（黒・紺・こげ茶など、明るさで見る） */
export const isDark = (hex: number) => 0.3 * (hex >> 16) + 0.59 * ((hex >> 8) & 255) + 0.11 * (hex & 255) < 62;

export const nearestHive = (s: GameState) => s.hives.map((h) => ({ h, d: Math.hypot(h.x - s.player.x, h.z - s.player.z) })).sort((a, b) => a.d - b.d)[0];
/** 自動歩行は、気づいたら静かにゆっくり通る */
export const hiveQuiet = (s: GameState) => s.auto && s.hives.some((h) => h.stage === 1 && Math.hypot(h.x - s.player.x, h.z - s.player.z) < NEAR + 3);

export function stepHives(s: GameState, dt: number) {
  const p = s.player;
  if (!s.hives.length || s.sandbox || s.inside || !s.bugs) return;
  for (const h of s.hives) {
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    if (h.stage === 3) { if (d > 60) { h.stage = 0; h.anger = 0; } continue; }
    if (h.stage < 2) {
      // 夜と雨の日は、巣から出てこない
      if (s.light < 0.2 || s.weather.now.rain > 0.5) continue;
      if (h.stage === 0 && d < NEAR + 4) {
        h.stage = 1;
        s.events.push({ type: 'hive', what: 'near' });
        say(s, '低い羽音がする。スズメバチだ。近くの倒木に巣がある。走らず静かに、ゆっくり離れよう（「慎重に歩く」）', 'warn', 3);
      }
      if (h.stage === 1) {
        const dark = !p.wearRain && !p.wearDown && isDark(s.look.wearColor);
        const a0 = h.anger;
        h.anger = Math.max(0, h.anger + angerRate(d, p.moving ? p.speed : 0, dark, s.season.month) * dt);
        if (a0 < ANGER * 0.55 && h.anger >= ANGER * 0.55) { s.events.push({ type: 'hive', what: 'click' }); say(s, `カチカチと音をたてて、まわりを飛んでいる。これ以上刺激しないで離れよう${dark ? '（黒っぽい服は狙われやすい）' : ''}`, 'warn', 3); }
        if (h.anger >= ANGER) { h.stage = 2; h.calmT = 0; s.events.push({ type: 'hive', what: 'attack' }); say(s, 'スズメバチが襲ってきた！ 手で払わず、姿勢を低くして巣から離れる！', 'danger', 3); }
        else if (d > 25) { h.stage = 0; h.anger = 0; }
      }
      continue;
    }
    // 襲ってきている：巣から離れると、戻っていく
    h.calmT = d > 20 ? h.calmT + dt : 0;
    if (h.calmT > 6) { h.stage = 3; say(s, h.stings ? `ハチは巣へ戻った。${h.stings} か所刺された。離れた所で休んで、具合をよく見よう。気分が悪くなったら、すぐに助けを呼ぶ` : 'ハチは巣へ戻った。刺されずにすんだ', h.stings ? 'warn' : 'good', 3); continue; }
    if (h.stings < 4 && s.rng() < (d < 20 ? 0.13 : 0.03) * dt) {
      h.stings++;
      p.hp -= 6; p.mental = Math.max(0, p.mental - 7);
      s.stung = s.t + 1800;
      s.events.push({ type: 'hive', what: 'sting' });
      if (h.stings === 1) say(s, 'ハチに刺された！ 焼けるように痛い', 'danger', 2);
    }
  }
}
/** 刺された痛みで、30 分ほど足が鈍る */
export const stungSpeed = (s: GameState) => (s.t < (s.stung ?? -1) ? 0.85 : 1);
