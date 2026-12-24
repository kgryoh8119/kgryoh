// 自動の登山者（テスト用）：ふつうの登山者と同じ判断でコースを歩く。
// ・自動歩行でルートをたどる
// ・小屋に着いたら、次の泊まれる所（か下山口）まで明るいうちに着けないなら泊まる
// ・水が減っていれば小屋で足す。ひどく疲れたら座って休む（ヘッドランプはゲームが自動でつける）
// ・岩場（ヘルメットの区間）では慎重に歩き、ヘルメットをかぶる
// ・滑落したら、針が緑に入った瞬間に止める。出血・骨折はすぐ手当て
import { tentFull } from '../src/sim/crowd.ts';
import { HOT } from '../src/sim/legs.ts';
import { tentOf } from '../src/sim/camp.ts';
import { cloneTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame, step, NO_INPUT, hutAt, type Action } from '../src/sim/game.ts';
import { hutStaffed } from '../src/sim/huts.ts';
import { has } from '../src/sim/gear.ts';
import { edgeSeconds, planRoute } from '../src/sim/route.ts';
import { recommendForRoute } from '../src/sim/supply.ts';
import { snowRoute, standardFor } from '../src/sim/stdtime.ts';
import { seasonOf } from '../src/sim/regions.ts';
import { placeByName } from '../src/sim/terrain.ts';
import { seasonPlan, type Course } from '../src/sim/mountains.ts';
import type { SeasonId } from '../src/sim/season.ts';
import type { GameState } from '../src/sim/state.ts';
import { legsOf } from '../src/sim/trip.ts';

export interface TripLog {
  course: string;
  outcome: string;
  days: number;
  walkH: number;
  nights: string[];
  summits: string[];
  missed: string[];
  hp: number;
  slides: number;
  /** 歩いた時間 ÷ 標準のコースタイム（10-4） */
  ct: number;
  notes: string[];
}

export function startHike(t: Terrain, c: Course, o: { seed?: number; season?: SeasonId } = {}): GameState {
  const season = o.season ?? 'summer';
  // ゲームの「おまかせ」と同じ持ち物（水と行動食はコースの長さに合わせる）
  const stops = c.stops.map((n) => placeByName(t, n)).filter((q) => !!q);
  // 季節の行程（冬は冬用の行程：泊数を増やし、明るくなってから出る）
  const sp = seasonPlan(c, season);
  const rt = stops.length === c.stops.length ? planRoute(t, stops) : null;
  const { packing, pack } = recommendForRoute(rt && snowRoute(t, standardFor(rt, t.region.id), seasonOf(t.region, season)), { ...seasonOf(t.region, season), id: t.region.gear?.[season] ?? season }, sp.stay, sp.nights, t.region.id);
  const s = newGame({
    terrain: cloneTerrain(t), quiet: true, weather: 'clear', season, seed: o.seed ?? 7,
    stops: c.stops, startHour: sp.start, course: c.id, targets: c.summits, packing, pack, money: 300000,
  });
  s.autoQuake = false;
  s.timeScale = 30;
  return s;
}

/** 1 コースを歩き通す（ゲーム内の 1 秒ずつ）。trace を渡すと記録を流す */
export function hike(t: Terrain, c: Course, o: { seed?: number; season?: SeasonId; maxDays?: number; trace?: (line: string) => void } = {}): TripLog {
  const s = startHike(t, c, o);
  const p = s.player;
  const notes: string[] = [];
  let walkSec = 0, nlog = 0, lastHalf = -1;
  const maxSteps = (o.maxDays ?? seasonPlan(c, o.season ?? 'summer').nights + 3) * 86400;
  for (let i = 0; i < maxSteps && p.mode !== 'goal' && p.mode !== 'dead' && p.mode !== 'rescued'; i++) {
    const t0 = s.t;
    step(s, { ...NO_INPUT, actions: hikerActions(s, c) }, 1 / 30);
    // できごとで ×1 に留まっているあいだは、1 回の歩みが 1 秒より短い
    if (p.moving) walkSec += Math.min(1, s.t - t0);
    s.events.length = 0;
    while (nlog < s.log.length) {
      const e = s.log[nlog++];
      const line = `[${e.day}日目 ${e.clock.toFixed(2)}] ${e.text}`;
      o.trace?.(line);
      if (e.level === 'danger' && notes.length < 20) notes.push(line);
    }
    if (o.trace) {
      const h = Math.floor(s.hours * 2);
      if (h !== lastHalf) {
        lastHalf = h;
        o.trace(`  ${s.day} ${s.clock.toFixed(1)} ${p.mode} auto=${s.auto} hut=${s.atHut ?? '-'} ${s.routeIdx}/${s.route!.pts.length} hp=${p.hp.toFixed(0)} 疲=${p.fatigue.toFixed(0)} 息=${p.breath.toFixed(0)} 糖=${p.energy.toFixed(0)} 渇=${p.thirst.toFixed(2)} 水=${s.gear.n.water.toFixed(1)} 食=${s.gear.n.snack} 体温=${p.core.toFixed(1)} y=${p.y.toFixed(0)}`);
      }
    }
  }
  const missed = c.summits.filter((n) => !s.stats.summits.includes(n)), legs = legsOf(s.trip);
  return {
    course: c.id,
    outcome: p.mode === 'goal' ? (missed.length ? '撤退' : '完登') : p.mode === 'walk' || p.mode === 'rest' ? '時間切れ' : p.mode,
    days: s.day + 1,
    walkH: +(walkSec / 3600).toFixed(1),
    nights: s.stats.nights.map((n) => n.where),
    summits: [...s.stats.summits],
    missed,
    hp: Math.round(p.hp),
    slides: s.stats.slides,
    ct: +(legs.reduce((a, l) => a + l.walk, 0) / Math.max(0.1, legs.reduce((a, l) => a + l.std, 0))).toFixed(2),
    notes,
  };
}

/** ルートの i から j まで、標準的な登山者でかかる時間（時間） */
function routeHours(s: GameState, i: number, j: number): number {
  const P = s.route!.pts;
  let sec = 0;
  for (let k = Math.max(1, i + 1); k <= Math.min(j, P.length - 1); k++) {
    const a = P[k - 1], b = P[k];
    sec += edgeSeconds(Math.hypot(b.x - a.x, b.z - a.z), b.y - a.y, false, false);
  }
  return sec / 3600;
}

/** ここで泊まれるなら、その泊まり方：人のいる小屋、無人の季節の冬期小屋（寝袋があるとき）、テント場（テントがあるとき） */
function sleepHow(s: GameState): Action | null {
  const here = hutAt(s);
  if (!here) return null;
  const h = here.hut;
  if (here.open && h?.lodge && here.place.kind !== 'tentsite') return 'stay:lodge';
  const bag = has(s.gear, 'sleepingWinter') || has(s.gear, 'sleeping');
  if (!here.open && h?.winterRoom && bag && here.place.kind !== 'tentsite') return 'stay:winter';
  const site = here.place.kind === 'tentsite' || !!h?.tent;
  if (site && !!tentOf(s.gear) && !tentFull(s, h?.name) && (here.open || s.season.id === 'winter')) return 'stay:tent';
  return null;
}

/** 先の止まり場所で泊まれるか（下山口は泊まらずに終われる） */
function canSleepAt(s: GameState, q: { kind: string; hut?: import('../src/sim/huts.ts').HutInfo }): boolean {
  if (q.kind === 'trailhead') return true;
  const h = q.hut;
  if (!h) return q.kind === 'tentsite' && !!tentOf(s.gear);
  const open = hutStaffed(s.terrain.region.id, s.season, h);
  if (open && h.lodge && q.kind !== 'tentsite') return true;
  if (!open && h.winterRoom && (has(s.gear, 'sleepingWinter') || has(s.gear, 'sleeping'))) return true;
  return !!h.tent && !!tentOf(s.gear) && (open || s.season.id === 'winter');
}

/** この小屋に泊まるべきか：次に泊まれる所（か下山口）まで、明るいうちに着けない */
function shouldStay(s: GameState, c: Course): boolean {
  if (!sleepHow(s)) return false;
  // 冬は日が短く雪で遅い：15 時半までに着くか、歩く時間を 1.45 倍に見て決める
  // （通しで測った冬の歩きは夏の約 1.6 倍。夏の見積もりの 1.3 倍の休憩こみで、mountains.ts の冬の行程の 1.7 倍とほぼ同じ）
  const winter = s.season.id === 'winter';
  const nights = seasonPlan(c, s.season.id).nights;
  if (s.stats.nights.length >= nights + 1) return false;
  if (s.clock >= (winter ? 14 : 15)) return true;
  const here = hutAt(s)!;
  const r = s.route!;
  const k = r.stops.findIndex((q, n) => (q.id === here.place.id || q.name === here.place.tentOf) && r.stopIdx[n] >= s.routeIdx - 40);
  if (k < 0) return false;
  for (let n = k + 1; n < r.stops.length; n++) {
    const q = r.stops[n];
    if (!canSleepAt(s, q)) continue;
    // 疲れているほど遅くなる。休憩も入れて 1.3 倍
    const h = routeHours(s, s.routeIdx, r.stopIdx[n]) * 1.3 * (winter ? 1.45 : 1) * (1 + s.player.fatigue / 150);
    // 冬の朝（10 時前、ここで泊まった朝）は、その日の行程を歩き出す（見積もりが長くても、朝のうちに泊まり直すと同じ所で何日も足止めになる）
    if (winter && s.clock < 10 && s.stats.nights.length >= s.day && s.day > 0) return false;
    return s.clock + h > (winter ? 15.5 : 16.5);
  }
  return false;
}

export function hikerActions(s: GameState, c: Course): Action[] {
  const p = s.player, a: Action[] = [];
  if (p.mode === 'slide' && p.slide) {
    const q = p.slide.qte;
    if (q.cooldown <= 0 && p.slide.arrest <= 0 && Math.abs(q.needle - q.center) < q.width * 0.35) a.push('arrest');
    return a;
  }
  // 出血・骨折はすぐ手当て
  if ((p.bleeding > 0 || p.fracture === 1) && (p.mode === 'walk' || p.mode === 'rest') && s.gear.firstAidLeft > 0) { a.push('aid'); return a; }
  // かかとが熱い・水ぶくれなら、足の手当て
  if (p.mode === 'walk' && s.legs.blister !== 2 && (s.legs.rub >= HOT || s.legs.blister === 1)) { a.push('foot'); return a; }
  if (s.atHut && (p.mode === 'walk' || p.mode === 'rest')) {
    const here = hutAt(s);
    if (here?.open && here.hut && here.hut.water !== null && s.gear.n.water < s.gear.bottleL - 0.3) a.push('buy:water');
    if (shouldStay(s, c)) { a.push(sleepHow(s)!); return a; }
  }
  // 冬は朝、明るくなるまで小屋・テント場で待つ（日の出は 7 時ごろ。暗い中の凍った道で滑っていた）
  if (s.season.id === 'winter' && s.atHut && s.clock < 12 && s.light < 0.3 && !p.moving) return a;
  // 水がなくなったら、雪があればバーナーで溶かす
  if (p.mode === 'walk' && s.gear.n.water < 0.1 && s.env.snow > 0.1 && has(s.gear, 'stove') && s.gear.gasLeft > 40) { a.push('cook'); return a; }
  // ヘルメットの区間（岩場）と、ひどく疲れたときは慎重に歩く。ヘルメットの区間ではかぶる
  const wantCareful = !!s.zone || p.fatigue > 75;
  if (p.mode === 'walk' && wantCareful !== p.careful) a.push('careful');
  if (s.zone && !p.helmetOn && s.gear.n.helmet > 0) a.push('helmet');
  // 暗いときは休憩を切り上げる（下の条件）ので、暗い中で座り込むのもやめる。座る・立つを毎秒くり返していた
  if (p.mode === 'walk' && p.fatigue > 88 && !s.atHut && s.light >= 0.1) { a.push('rest'); return a; }
  if (p.mode === 'rest' && (p.fatigue < 80 || s.light < 0.1)) a.push('rest');
  else if (p.mode === 'walk' && !s.auto) a.push('auto');
  return a;
}
