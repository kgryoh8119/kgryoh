// 小槍（指示書 11-2）：槍ヶ岳山荘に泊まった人が、ガイドとロープを結んで登り、懸垂下降で下りる。
//  - 調べたこと：山荘の小槍クライミングの案内（1 人 14,000 円・1 回 2 人まで・道具はガイドが用意・登山靴でよい）、
//    登山記録（山荘のヘリポートから横切って取り付きへ、南の面を 1〜2 ピッチ、懸垂下降で取り付きへ戻る）
//  - 道は決まった 1 本。前に倒すと進み、横に外れるとロープにぶら下がる。位置は地形（DEM5A の小槍）に合わせて置いた（推定）
//  - 実際の小槍は一般の登山道ではなく、ロープとガイドが要る
import { standY, type Terrain } from './terrain.ts';
import { clamp } from './noise.ts';
import { say } from './log.ts';
import { has } from './gear.ts';
import { techOf } from './offcourse.ts';
import { plannedKind } from './weather.ts';
import type { GameState } from './state.ts';

export const KOYARI_FEE = 14000, KOYARI_HUT = '槍ヶ岳山荘';
/** 要る岩稜の技術値：ガイドと・自分たちで（推定） */
export const ROCK_GUIDED = 45, ROCK_LEAD = 65;

export type KoyariStage = 'go' | 'up' | 'top' | 'down' | 'back';
export interface Koyari {
  stage: KoyariStage;
  /** 道の上の位置（m。go・up・back は登る道、down は懸垂下降の線）と、道から横へのずれ（m） */
  u: number; lat: number;
  guide: boolean;
  /** これから過ぎる待ち時間（秒）。step() が時計を進める */
  pend: number;
  falls: number; danced: boolean;
  /** 下の段まで登って、確保の支点を作り直したか */
  mid: boolean;
  /** 懸垂下降の速さ（m/s）と、速すぎた時間（秒） */
  v: number; hot: number;
  warned: number;
}

type P3 = [x: number, y: number, z: number, u: number];
export interface Rail { up: P3[]; down: P3[]; foot: number; ledge: number; top: P3; upLen: number; downLen: number }

/** 小槍の頂上から見た点（m。x は東、z は南）。ヘリポートの脇 → ガレ場を横切る → 取り付き → 下の段 → 南の面 → 頂上 */
const GO: [number, number][] = [[-78, 66], [-70, 52], [-60, 41], [-48, 35], [-36, 31], [-25, 30], [-19, 29]];
const UP1: [number, number][] = [[-14, 26], [-10, 22], [-6, 18], [-2.5, 14.5]];
const UP2: [number, number][] = [[-1.4, 10], [-0.6, 6], [0, 2.6], [0, 0.6]];
const DOWN: [number, number][] = [[0, 0.6], [-1.3, 2.4], [-7, 11], [-13, 20], [-19, 29]];

const rails = new WeakMap<object, Rail | null>();
/** 地形に合わせた小槍の道。槍ヶ岳のない地図では null */
export function koyariRail(t: Terrain): Rail | null {
  const key = t.spires;
  if (rails.has(key)) return rails.get(key)!;
  const s = t.spires.find((q) => q.name === '槍ヶ岳')?.subs[0];
  let r: Rail | null = null;
  if (s) {
    const lay = (list: [number, number][]): P3[] => {
      const out: P3[] = [];
      let L = 0;
      for (let i = 0; i < list.length; i++) {
        const [bx, bz] = list[i], [ax, az] = list[Math.max(0, i - 1)], n = i ? Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.75)) : 1;
        for (let k = 1; k <= n; k++) {
          const x = s.x + ax + ((bx - ax) * k) / n, z = s.z + az + ((bz - az) * k) / n, y = standY(t, x, z), q = out[out.length - 1];
          if (q) L += Math.hypot(x - q[0], y - q[1], z - q[2]);
          out.push([x, y, z, L]);
        }
      }
      return out;
    };
    const up = lay([...GO, ...UP1, ...UP2]), down = lay(DOWN);
    const at = ([x, z]: [number, number]) => up.reduce((a, q) => (Math.hypot(q[0] - s.x - x, q[2] - s.z - z) < Math.hypot(a[0] - s.x - x, a[2] - s.z - z) ? q : a))[3];
    r = { up, down, foot: at(GO[GO.length - 1]), ledge: at(UP1[UP1.length - 1]), top: up[up.length - 1], upLen: up[up.length - 1][3], downLen: down[down.length - 1][3] };
  }
  rails.set(key, r);
  return r;
}

export interface RailAt { x: number; y: number; z: number; /** 進む向き（水平）と、進む向きの傾き */ dx: number; dz: number; g: number }
export function railAt(P: P3[], u: number): RailAt {
  let i = 1;
  while (i < P.length - 1 && P[i][3] < u) i++;
  const a = P[i - 1], b = P[i], f = clamp((u - a[3]) / Math.max(1e-6, b[3] - a[3]), 0, 1);
  // 向きと傾きは、前後 1.5 m ほどでならす（段ごとに体の向きが跳ねないように）
  const p = P[Math.max(0, i - 3)], q = P[Math.min(P.length - 1, i + 2)], hx = q[0] - p[0], hz = q[2] - p[2], h = Math.hypot(hx, hz) || 1;
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, dx: hx / h, dz: hz / h, g: (q[1] - p[1]) / h };
}
export const stageRail = (r: Rail, st: KoyariStage) => (st === 'down' ? r.down : r.up);

/** ガイド（いなければ仲間）のいる所：横切る道では前、岩場では上の支点、懸垂下降のあいだは頂上 */
export function leaderAt(s: GameState): RailAt | null {
  const k = s.koyari, r = koyariRail(s.terrain);
  if (!k || !r) return null;
  if (k.stage === 'go') return railAt(r.up, Math.min(r.foot, k.u + 2.6));
  if (k.stage === 'back') return railAt(r.up, Math.max(0, k.u - 2.6));
  if (k.stage === 'up' && k.u < r.ledge - 0.5) return railAt(r.up, r.ledge);
  const q = railAt(r.up, r.upLen);
  return { ...q, x: q.x - q.dz * 0.95 - q.dx * -0.3, z: q.z + q.dx * 0.95 + q.dz * 0.3 };
}

/** 天気で登れない理由（なければ空） */
export function koyariBad(s: GameState): string {
  const w = s.weather;
  if (w.kind === 'thunder') return '雷';
  if (w.now.rain > 0.3 || w.now.snowfall > 0.1) return '雨や雪';
  if (s.env.windOut > 15) return '強い風';
  return '';
}

export interface KoyariNeed { text: string; ok: boolean }
/** 登る条件。lead：自分たちだけで登る（「岩登り」の勲章があるとき） */
export function koyariNeeds(s: GameState, lead: boolean): KoyariNeed[] {
  const p = s.player, rock = Math.round(techOf(p.fit, s.off.exp).rock), need = lead ? ROCK_LEAD : ROCK_GUIDED;
  const sky = koyariBad(s) || ([1, 2, 3].some((h) => ['rain', 'storm', 'thunder', 'snow', 'blizzard'].includes(plannedKind(s.weather, s.hours + h))) ? '3 時間のうちに天気が崩れそう' : s.soak > 0.45 ? '岩がぬれている' : '');
  const sk = p.fit.skills ?? [], fit = p.fracture === 0 && p.hp > 50 && p.fatigue < 75 && p.ams < 60;
  const out: KoyariNeed[] = [
    { text: `${KOYARI_HUT}の宿泊者`, ok: s.checkedIn === KOYARI_HUT || s.stats.nights.some((n) => n.where === KOYARI_HUT) },
    { text: '雪のない時期（夏・秋）', ok: s.season.id === 'summer' || s.season.id === 'autumn' },
    { text: `5 時〜14 時に出発（約 2 時間）`, ok: s.clock >= 5 && s.clock <= 14 },
    { text: sky ? `天気：${sky}` : '天気がよく、岩が乾いている', ok: !sky },
    { text: `岩稜の技術 ${need} 以上（今 ${rock}）`, ok: rock >= need },
    { text: 'けがや強い疲れがない', ok: fit },
  ];
  if (sk.includes('baby') || sk.includes('gentle') || p.baby !== undefined) out.push({ text: '赤ちゃん連れ・妊娠中は登れない', ok: false });
  if (sk.includes('bear')) out.push({ text: 'クマとはロープを結べない', ok: false });
  if (lead) out.push({ text: '勲章「岩登り」', ok: !!s.canLead }, { text: 'ロープ・ハーネスとヘルメット', ok: has(s.gear, 'rope') && has(s.gear, 'helmet') }, { text: '確保してくれる仲間', ok: s.party.length > 0 });
  else out.push({ text: `参加費 ${KOYARI_FEE.toLocaleString()} 円（道具は借りられる）`, ok: p.money >= KOYARI_FEE });
  return out;
}

export function startKoyari(s: GameState, lead: boolean): boolean {
  const r = koyariRail(s.terrain), bad = koyariNeeds(s, lead).find((q) => !q.ok);
  if (!r || s.koyari || bad) { say(s, bad ? `小槍には登れない：${bad.text}` : '今は登れない', 'warn'); return false; }
  const p = s.player;
  if (!lead) { p.money -= KOYARI_FEE; s.stats.spent += KOYARI_FEE; }
  s.koyari = { stage: 'go', u: 0, lat: 0, guide: !lead, pend: 1800, falls: 0, danced: false, mid: false, v: 0, hot: 0, warned: -1e9 };
  s.auto = false; s.atHut = null; p.mode = 'walk'; p.gasp = 0; s.off.ask = null;
  put(s, r);
  say(s, lead ? 'ハーネスを着け、結び目を互いに確かめた。ヘリポートの脇から、ガレ場を横切って小槍の取り付きへ' : 'ガイドからハーネスとヘルメットを借り、結び方と懸垂下降を習った。後について、小槍の取り付きへ', 'info', 2);
  return true;
}

function put(s: GameState, r: Rail) {
  const k = s.koyari!, p = s.player, q = railAt(stageRail(r, k.stage), k.u), back = k.stage === 'back' ? -1 : 1;
  p.x = q.x - q.dz * k.lat; p.z = q.z + q.dx * k.lat;
  p.y = k.lat ? standY(s.terrain, p.x, p.z) : q.y;
  p.heading = Math.atan2(q.dx * back, q.dz * back);
  p.grade = q.g * back;
}

/** ロープで止まる：ガイドが上で確保していればすぐ止まる。自分で先に登っているときは、支点の下まで落ちる */
function catchFall(s: GameState, r: Rail, why: string) {
  const k = s.koyari!, p = s.player, d = k.guide ? 0.8 : 3.5;
  k.falls++; k.lat = 0; k.v = 0; k.hot = 0;
  if (k.stage === 'up') k.u = Math.max(r.foot, k.u - d);
  p.hp -= k.guide ? 2 + s.rng() * 3 : 8 + s.rng() * 10;
  p.mental = Math.max(0, p.mental - (k.guide ? 8 : 16));
  p.gasp = 5; s.auto = false;
  say(s, `${why}！ ${k.guide ? 'ガイドがロープで止めてくれた' : '3 m ほど落ちて、ロープで止まった'}。落ち着いて、道の上へ戻ろう`, 'danger', 2.5);
}

/** 小槍にいるあいだの動き（game.ts の walk の代わり） */
export function railStep(s: GameState, input: { mx: number; mz: number }, dt: number) {
  const k = s.koyari!, p = s.player, r = koyariRail(s.terrain)!;
  p.speed = 0; p.moving = false; p.blocked = ''; p.metabolicW = 130; s.off.view = null; s.off.ask = null;
  if (p.gasp > 0) { p.gasp -= dt; put(s, r); return; }
  const bad = koyariBad(s);
  if (bad && (k.stage === 'go' || k.stage === 'up')) { retreatKoyari(s, `${bad}のため、ここで中止`); return; }
  if (bad && k.stage === 'top' && s.t - k.warned > 300) { k.warned = s.t; say(s, `${bad}になった。急いで懸垂下降で下りよう`, 'danger', 2); }
  const len = Math.hypot(input.mx, input.mz);
  if (len > 0.3 && s.auto) s.auto = false;
  if (k.stage === 'top') { if (s.auto) s.auto = false; put(s, r); return; }
  const back = k.stage === 'back' ? -1 : 1, P = stageRail(r, k.stage), q = railAt(P, k.u);
  const a = Math.min(1, len), n = len || 1, fx = q.dx * back, fz = q.dz * back;
  const fwd = s.auto ? 1 : ((input.mx * fx + input.mz * fz) / n) * a, side = s.auto ? 0 : ((-input.mx * q.dz + input.mz * q.dx) / n) * a;
  const rocky = k.stage === 'up' || k.stage === 'down', rock = techOf(p.fit, s.off.exp).rock;
  let v = 0;
  if (k.stage === 'down') {
    // 懸垂下降：倒した分だけロープをゆるめる。放すと止まる
    const want = s.auto ? 0.35 : fwd > 0.15 ? 0.1 + 0.9 * fwd * fwd : 0;
    k.v += clamp(want - k.v, -1.6 * dt, 0.35 * dt);
    v = k.v;
    k.hot = clamp(k.hot + (v > 0.7 ? dt : -dt), 0, 12);
    if (k.hot > 4 && s.t - k.warned > 8) { k.warned = s.t; say(s, '下りるのが速すぎる。下降器が熱くなってきた。スティックを少し戻そう', 'warn', 1.5); }
    if (k.hot >= 10) { catchFall(s, r, 'ロープが手の中で走り、体が振られて岩にぶつかった'); put(s, r); return; }
  } else if (fwd > 0.15) v = fwd * (k.stage === 'up' ? 0.16 * clamp(rock / 60, 0.7, 1.4) * (p.careful ? 0.7 : 1) : 0.6);
  else if (fwd < -0.3 && k.stage === 'up') v = -0.1;
  if (rocky && Math.abs(side) > 0.35) k.lat += side * 0.3 * dt;
  else k.lat -= clamp(k.lat, -0.25 * dt, 0.25 * dt);
  if (!rocky) k.lat = 0;
  if (Math.abs(k.lat) > 0.9) {
    p.blocked = '道から外れている。手がかりが少ない';
    if (s.t - k.warned > 6) { k.warned = s.t; say(s, 'ルートから外れかけている。岩がもろく、手がかりが少ない。もとの線へ戻ろう', 'warn', 1.5); }
  }
  if (Math.abs(k.lat) > 1.9) { catchFall(s, r, '足場が崩れて、足がすべった'); put(s, r); return; }
  const u0 = k.u;
  k.u = clamp(k.u + v * back * dt, k.stage === 'up' ? r.foot : 0, k.stage === 'down' ? r.downLen : r.upLen);
  const m = Math.abs(k.u - u0);
  p.speed = m / Math.max(dt, 1e-6); p.moving = m > 1e-4;
  if (p.moving) {
    p.metabolicW = k.stage === 'up' ? 480 : k.stage === 'down' ? 260 : 330;
    s.stats.dist += m;
    if (k.stage === 'up') {
      s.off.exp.rock += m * 4;
      const lam = 0.006 * Math.exp(-(rock - ROCK_GUIDED) / 25) * (1 + p.fatigue / 60) * (p.careful ? 0.5 : 1) * (s.hazardLevel === 0 ? 0.2 : 1);
      if (s.rng() < 1 - Math.exp(-lam * m)) { catchFall(s, r, '足をかけた岩が欠けて、体が落ちた'); put(s, r); return; }
    }
  }
  put(s, r);
  // 自分たちで登るときは、確保してくれる仲間が一緒に動く
  const mate = k.guide ? null : s.party[0], w = mate && leaderAt(s);
  if (mate && w) { mate.x = w.x; mate.y = w.y; mate.z = w.z; mate.heading = Math.atan2(w.dx, w.dz) + (k.stage === 'up' || k.stage === 'down' ? Math.PI : 0); mate.moving = p.moving && !rocky; }
  // 段階の切り替え
  if (k.stage === 'go' && k.u >= r.foot - 0.05) {
    k.stage = 'up'; k.pend = 600; k.u = r.foot; s.auto = false;
    say(s, `${k.guide ? 'ガイドが先に登り、上で確保してくれた' : '仲間に確保してもらい、支点を取りながら登る'}。前に倒すと登る。横に外れると落ちる`, 'info', 2);
  } else if (k.stage === 'up' && !k.mid && k.u >= r.ledge) {
    k.mid = true; k.pend = 600; s.auto = false;
    say(s, '岩の段に着いた。自分を支点につないで、上の岩場の確保を待った。ここから頂上まで、急な壁', 'info', 2);
  } else if (k.stage === 'up' && k.u >= r.upLen - 0.05) {
    k.stage = 'top'; k.u = r.upLen; k.lat = 0; s.auto = false;
    p.mental = Math.min(100, p.mental + 20);
    s.stats.koyari = { ...s.stats.koyari, top: true, lead: !k.guide || !!s.stats.koyari?.lead };
    say(s, '小槍の頂上に立った！ 立てるのは 2 人ほど。すぐ東に、槍の穂先がそびえている', 'good', 3);
  } else if (k.stage === 'down' && k.u >= r.downLen - 0.05) {
    k.stage = 'back'; k.u = r.foot; k.pend = 600; k.v = 0; s.auto = false;
    s.stats.koyari = { ...s.stats.koyari, down: true };
    p.mental = Math.min(100, p.mental + 8);
    say(s, '取り付きに下り立った。ロープを引いて回収し、来た道を山荘へ戻ろう', 'good', 2);
  } else if (k.stage === 'back' && k.u <= 0.05) {
    s.koyari = null; s.auto = false; p.speed = 0; p.moving = false;
    say(s, s.stats.koyari?.down ? `小槍から無事に戻った。${k.guide ? 'ガイドに礼を言って、道具を返した' : '仲間と握手した'}` : '山荘のそばに戻った', 'good', 2);
  }
}

/** 途中でやめる：取り付きまで下ろしてもらい、横切る道を戻る */
export function retreatKoyari(s: GameState, why: string) {
  const k = s.koyari, r = koyariRail(s.terrain);
  if (!k || !r || (k.stage !== 'go' && k.stage !== 'up')) return;
  if (k.stage === 'up') { k.pend = 600; k.u = r.foot; }
  k.stage = 'back'; k.lat = 0; s.auto = false;
  put(s, r);
  say(s, `${why}。${k.pend ? 'ロープで取り付きまで下ろしてもらった。' : ''}山荘へ戻る`, 'warn', 2);
}

/** 小槍にいるあいだにできる行動。できないものは知らせて止める（true：ここで済んだ） */
const FREE = new Set(['eat', 'drink', 'photo', 'lamp', 'lampred', 'down', 'rain', 'careful', 'cool', 'foot', 'aid', 'airplane', 'family', 'rescue', 'pace', 'battery', 'continue']);
export function koyariAct(s: GameState, a: string): boolean {
  if (a === 'koyari:guide' || a === 'koyari:lead') { startKoyari(s, a === 'koyari:lead'); return true; }
  const k = s.koyari;
  if (!k) return a.startsWith('koyari:');
  if (a === 'auto') { if (k.stage !== 'top') { s.auto = !s.auto; say(s, s.auto ? '声に合わせて、ゆっくり進む' : '止まった', 'info'); } return true; }
  if (a === 'koyari:quit') { retreatKoyari(s, 'ここでやめることにした'); return true; }
  if (a === 'koyari:dance') {
    if (k.stage !== 'top') return true;
    const first = !k.danced;
    k.danced = true; s.stats.koyari = { ...s.stats.koyari, dance: true };
    if (first) { s.player.mental = Math.min(100, s.player.mental + 10); say(s, '小槍の上でアルペン踊り！（ゲームのお遊びです。実際の小槍はロープとガイドが要ります）', 'good', 3); }
    return true;
  }
  if (a === 'koyari:rappel') {
    if (k.stage !== 'top') return true;
    k.stage = 'down'; k.u = 0; k.lat = 0; k.v = 0; k.hot = 0; k.pend = 600;
    put(s, koyariRail(s.terrain)!);
    say(s, '支点にロープをかけ、末端を結んで、下降器を確かめた。壁に足をつき、スティックを谷の側へ少しずつ倒して下りる', 'info', 2);
    return true;
  }
  if (a.startsWith('koyari:')) return true;
  if (FREE.has(a) || a.startsWith('scale:') || a.startsWith('tell:')) return false;
  say(s, 'ロープを結んでいる。小槍から下りて、山荘に戻ってからにしよう', 'info', 1.5);
  return true;
}
