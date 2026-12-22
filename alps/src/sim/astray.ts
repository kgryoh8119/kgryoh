// 分岐で道をまちがえる（指示書 4・17-2。長野県の遭難の 1 割は道迷い）。
// 自動で歩いているとき、ガス・暗がり・疲れで道標を見落とすと、別の道へ入り込む。地図を見る・違和感に気づくと、分岐まで戻る。
// 起こりやすさと気づくまでの距離はゲームの推定（tests/crowdrun.ts で、遭難の原因の割合を統計と見比べる）
import { appMap } from './app.ts';
import { incidentBusy } from './incident.ts';
import { say } from './log.ts';
import { clamp } from './noise.ts';
import { techOf } from './offcourse.ts';
import { guideposts, type GuidePost } from './guideposts.ts';
import { has } from './gear.ts';
import { neighbors } from './route.ts';
import { trailPtsNear, type Terrain } from './terrain.ts';
import type { GameState } from './state.ts';

export interface Astray {
  /** 入り込んだ道（分岐から）と、いまの位置 */
  pts: { x: number; z: number }[];
  i: number;
  /** まちがえた道を進んだ距離（m） */
  gone: number;
  /** 気づいて、分岐へ戻っている */
  back: boolean;
}

const FAR = 1000;

/** 分岐から、行くはずでない道をたどる。行くはずの道にすぐ戻る道・短い枝道・一方通行・鎖場の道は選ばない */
export function wrongWay(t: Terrain, post: GuidePost, route: { x: number; z: number }[], rnd: () => number): Astray['pts'] | null {
  const g = t.graph, near = trailPtsNear(t, post.cx, post.cz, 22).filter(([ti]) => !t.trails[ti].oneway).map(([ti, pi]) => t.trails[ti].node0 + pi);
  const ban = new Set(near), nb: number[] = [], out: Astray['pts'][] = [];
  const onRoute = (x: number, z: number, r: number) => route.some((q) => Math.hypot(q.x - x, q.z - z) < r);
  // 正しい道から、分岐のまわりの道だけをたどって行ける所だけを始まりにする（崖や沢をはさんだ別の道へ突っ切らない）
  const from = near.find((k) => onRoute(g.x[k], g.z[k], 3)) ?? near[0], prev = new Map<number, number>([[from, -1]]), todo = [from];
  for (const a of todo) for (const b of [...neighbors(t, a, nb)]) if (ban.has(b) && !prev.has(b)) { prev.set(b, a); todo.push(b); }
  const lead = (k: number) => { const q: Astray['pts'] = []; for (let a = k; a >= 0; a = prev.get(a)!) q.unshift({ x: g.x[a], z: g.z[a] }); return q; };
  for (const k of todo) for (const e of [...neighbors(t, k, nb)]) {
    if (ban.has(e) || onRoute(g.x[e], g.z[e], 6)) continue;
    const pts = lead(k), seen = new Set([...ban, e]);
    let at = e, len = 0, ok = true;
    while (len < FAR) {
      const tr = t.trails[g.trail[at]], a = pts[pts.length - 1];
      if (tr.oneway || tr.pts[g.pt[at]].chain) { ok = false; break; }
      len += Math.hypot(g.x[at] - a.x, g.z[at] - a.z);
      pts.push({ x: g.x[at], z: g.z[at] });
      if (len > 40 && onRoute(g.x[at], g.z[at], 15)) { ok = false; break; }
      const next = neighbors(t, at, nb).filter((j) => !seen.has(j));
      if (!next.length) break;
      // 同じ道をまっすぐ
      const j = next.find((q) => g.trail[q] === g.trail[at]) ?? next[0];
      seen.add(j); at = j;
    }
    if (ok && len > 250) out.push(pts);
  }
  return out.length ? out[Math.floor(rnd() * out.length)] : null;
}

/** 見通しの悪さ 0〜1：ガス・吹雪と、明かりのない暗がり */
export function murk(s: GameState): number {
  const lamp = s.player.lampOn && s.gear.lampHours > 0;
  return clamp(s.weather.now.fog / 0.015, 0, 1) * 0.8 + clamp((0.3 - s.light) / 0.3, 0, 1) * (lamp ? 0.35 : 0.9);
}

/** その分岐でまちがえる割合 */
export function strayChance(s: GameState, post: GuidePost): number {
  const p = s.player, navi = techOf(p.fit, s.off.exp).navi;
  const look = appMap(s) ? 0.3 : has(s.gear, 'map') ? 0.6 : 1;
  return clamp((0.01 + 0.11 * murk(s)) * (post.tricky ? 2.5 : 1) * Math.exp(-(navi - 40) / 25) * look * (p.fatigue > 75 ? 1.6 : 1) * (p.pace === 'fast' ? 1.4 : 1) * (s.party.length ? 0.6 : 1) * Math.min(1.5, s.hazardLevel), 0, 0.5);
}

/** 分岐ごとに、最後に決めた時刻 */
type Rec = GameState['lost'] & { posts?: Record<string, number> };

/** 自動で歩いているとき、分岐に着いたら 1 回だけ決める。まちがえた道を進んでいるあいだは、気づくかどうか */
export function stepAstray(s: GameState, moved: number) {
  const p = s.player, L = s.lost as Rec, r = s.route;
  const A = L.astray;
  if (A) {
    if (A.back || !s.auto) return;
    A.gone += moved;
    if (A.gone < 60) return;
    const per = (appMap(s) ? 1 / 90 : has(s.gear, 'map') ? 1 / 220 : 1 / 450) * (1 - 0.7 * Math.min(1, murk(s))) * clamp(techOf(p.fit, s.off.exp).navi / 45, 0.5, 2);
    if (A.i >= A.pts.length - 1 || s.off.rng() < 1 - Math.exp(-per * moved)) turnBack(s);
    return;
  }
  if (!s.auto || !r || s.watch || s.sandbox || s.koyari || s.hazardLevel === 0 || p.mode !== 'walk' || s.inside || s.rescue || incidentBusy(s)) return;
  const Y = s.terrain.yari;
  if (Y && Math.hypot(p.x - Y.x, p.z - Y.z) < 250) return;
  for (const q of guideposts(s.terrain)) {
    if (Math.abs(q.cx - p.x) > 12 || Math.abs(q.cz - p.z) > 12) continue;
    const seen = (L.posts ??= {});
    // 同じ分岐は、2 時間たつまで（往復の帰りなど）もう一度は決めない
    if (seen[q.id] !== undefined && s.hours - seen[q.id] < 2) return;
    seen[q.id] = s.hours;
    if (s.off.rng() >= strayChance(s, q)) return;
    const w = wrongWay(s.terrain, q, r.pts.slice(Math.max(0, s.routeIdx - 60), s.routeIdx + 260), s.off.rng);
    if (w) L.astray = { pts: w, i: 0, gone: 0, back: false };
    return;
  }
}

/** 気づいて戻る */
export function turnBack(s: GameState) {
  const A = s.lost.astray;
  if (!A || A.back) return;
  A.back = true;
  s.lost.wrong = s.lost.wrong + 1;
  s.lost.wrongM = Math.max(s.lost.wrongM, A.gone);
  s.player.mental = Math.max(0, s.player.mental - Math.min(15, 4 + A.gone / 80));
  say(s, `道が違う。分岐で道をまちがえ、${Math.max(10, Math.round(A.gone / 10) * 10)} m 進んでいた。分かる所（分岐）まで来た道を戻る`, 'warn', 3);
}

/** まちがえた道の上で崖や急な所に止められた：進んでいれば気づいて戻り、まだ分岐なら元の道へ */
export function astrayStuck(s: GameState): boolean {
  const A = s.lost.astray;
  if (!A) return false;
  if (!A.back && A.gone > 60) turnBack(s); else s.lost.astray = null;
  return true;
}

/** まちがえた道の上で、次に向かう点（なければ null。分岐に戻ったら終わり） */
export function astrayDir(s: GameState): [number, number] | null {
  const A = s.lost.astray, p = s.player;
  if (!A) return null;
  const step = A.back ? -1 : 1, near = (k: number) => Math.hypot(A.pts[k].x - p.x, A.pts[k].z - p.z) < 3;
  // 手で動かしたあとは、いちばん近い点から
  if (Math.hypot(A.pts[A.i].x - p.x, A.pts[A.i].z - p.z) > 25) {
    let b = 0, d = Infinity;
    A.pts.forEach((q, k) => { const e = Math.hypot(q.x - p.x, q.z - p.z); if (e < d) { d = e; b = k; } });
    if (d > 60) { s.lost.astray = null; return null; }
    A.i = b;
  }
  while (near(A.i) && A.i + step >= 0 && A.i + step < A.pts.length) A.i += step;
  if (A.back && A.i === 0 && near(0)) {
    s.lost.astray = null;
    say(s, '分岐に戻った。道標で行き先を確かめて、正しい道へ', 'good', 2);
    return null;
  }
  const q = A.pts[A.i];
  return [q.x - p.x, q.z - p.z];
}
