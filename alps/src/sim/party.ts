// 仲間（パーティ）・すれ違う登山者・動物
import { deerHour } from './bloom.ts';
import { bearTemper, guarded, guardMul } from './bear.ts';
import { sunriseJam } from './fujiplay.ts';
import { clamp } from './noise.ts';
import { range, chance, pick } from './rng.ts';
import { rollSize, speciesById, raichoWeight, monthOfDoy, gameDoy } from './zukan.ts';
import { heightAt, standY, groundAt, nearestTrail, slopeAt, S, type Terrain } from './terrain.ts';
import { inScrub } from './scrub.ts';
import { FITNESS, pandolf, tobler, TUNE, type FitnessId } from './body.ts';
import { freshBody, stepBody } from './physio.ts';
import { has } from './gear.ts';
import { say, holdFor } from './log.ts';
import { diamondCrowd } from './skyshow.ts';
import { KINDS, KIND_NAME, isWeekend, crowdMul, crowdsOf, greeting, pickKind, pickTrouble, troubleDef, type NpcKind } from './folk.ts';
import { incidentBusy, markIncident } from './incident.ts';
import type { GameState, Member, Npc, Animal } from './state.ts';

// ---------------------------------------------------------------- 仲間

const MEMBER_NAMES = ['ハルカ', 'ソウタ', 'ミサキ'];
const MEMBER_COLORS = [0xd2463c, 0x3c7dd2, 0xe0a030];

export function makeParty(n: number, fits: FitnessId[] = []): Member[] {
  const out: Member[] = [];
  for (let i = 0; i < n; i++) {
    const fitId = fits[i] ?? (['normal', 'beginner', 'strong'] as FitnessId[])[i % 3];
    out.push({
      ...freshBody(), id: i + 1, name: MEMBER_NAMES[i], color: MEMBER_COLORS[i], fit: FITNESS[fitId], packKg: 9 + i,
      x: 0, z: 0, y: 0, heading: 0, speed: 0, moving: false, talkT: -1e9,
    });
  }
  return out;
}

/** 仲間がこの速さ・勾配で歩くときの代謝（W） */
export function memberMetW(m: Member, v: number, grade: number, eta: number) {
  return pandolf(TUNE.bodyKg, m.packKg, v, grade * 100, eta);
}

/** 足あとをたどって後ろをついて歩く */
export function stepParty(s: GameState, dt: number) {
  const p = s.player, t = s.terrain;
  const c = s.crumbs;
  const last = c[c.length - 1];
  if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.7) {
    c.push({ x: p.x, z: p.z, y: p.y });
    if (c.length > 400) c.splice(0, c.length - 400);
  }
  s.party.forEach((m, k) => {
    // 足あとを後ろへ (k+1)*3.2 m たどった所
    const gap = (k + 1) * 3.2;
    let acc = Math.hypot(p.x - c[c.length - 1].x, p.z - c[c.length - 1].z);
    let tx = c[0].x, tz = c[0].z;
    for (let i = c.length - 1; i > 0; i--) {
      const d = Math.hypot(c[i].x - c[i - 1].x, c[i].z - c[i - 1].z);
      if (acc + d >= gap) {
        const u = (gap - acc) / Math.max(d, 1e-3);
        tx = c[i].x + (c[i - 1].x - c[i].x) * u;
        tz = c[i].z + (c[i - 1].z - c[i].z) * u;
        break;
      }
      acc += d;
    }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    if (d > 60) { m.x = tx; m.z = tz; m.y = heightAt(t, tx, tz); return; }
    const want = d > 0.25 ? Math.min(d / dt, Math.max(p.speed * 1.15, d > 4 ? 1.4 : 0.4)) : 0;
    const v = Math.min(want, 2.2);
    if (v > 0.02) {
      m.x += (dx / d) * v * dt;
      m.z += (dz / d) * v * dt;
      m.heading = Math.atan2(dx, dz);
    }
    const ny = standY(t, m.x, m.z);
    const grade = v > 0.02 ? (ny - m.y) / Math.max(v * dt, 1e-3) : 0;
    m.y = ny;
    m.speed = v;
    m.moving = v > 0.05;
    const eta = groundAt(t, m.x, m.z).surf === S.TRAIL ? 1.2 : 1.5;
    m.metabolicW = m.moving ? memberMetW(m, v, clamp(grade, -1, 1), eta) : 110;
    stepBody(m, { fit: m.fit, y: m.y, feelC: s.env.feelC, clo: p.wearDown ? 1.8 : 1.0, moving: m.moving, sleeping: false, play: s.play, dt, thinAir: s.terrain.region.thinAir });
    // 自分の荷物から食べたり飲んだりする
    if (m.energy < 800 && m.gut < 100) m.gut += 240;
    if (m.thirst > 0.5) m.thirst -= 0.25;
    m.mental = clamp(m.mental + (s.weather.now.mental / 3600) * dt, 0, 100);
    talk(s, m);
  });
}

function talk(s: GameState, m: Member) {
  if (s.t - m.talkT < 240) return;
  let text: string | null = null;
  if (m.breath > 85) text = 'ちょっと待って…息が…';
  else if (m.fatigue > 75) text = '足がもう限界かも。休憩しない？';
  else if (m.energy < 500) text = 'おなかすいた…何か食べよう';
  else if (m.core < 35.5) text = '寒い…手がかじかむ';
  else if (s.light < 0.15 && s.player.moving) text = '暗いね。足もと気をつけて';
  else if (s.weather.kind === 'clear' && m.y > 2700 && chance(s.rng, 0.002)) text = pick(s.rng, ['すごい景色！', '雲が下に見える！', 'あれが槍ヶ岳だよね？', '来てよかった〜']);
  if (!text) return;
  m.talkT = s.t;
  s.events.push({ type: 'speech', who: 'member', id: m.id, text });
  say(s, `${m.name}「${text}」`, 'info');
}

// ---------------------------------------------------------------- すれ違う登山者

/** 登山者が歩く道（プレイヤーの経路か、いちばん近い登山道） */
function pathAround(s: GameState): { pts: { x: number; z: number; y: number }[]; i: number } | null {
  const p = s.player, t = s.terrain;
  if (s.route && s.route.pts.length > 10) {
    const r = s.route;
    const i = clamp(s.routeIdx, 0, r.pts.length - 1);
    if (Math.hypot(r.pts[i].x - p.x, r.pts[i].z - p.z) < 60) return { pts: r.pts, i };
  }
  const hit = nearestTrail(t, p.x, p.z);
  if (hit.dist > 80 || hit.trail.pts.length < 20) return null;
  return { pts: hit.trail.pts, i: hit.index };
}

/** 時刻と季節に応じて登山者を出す */
export function stepNpcs(s: GameState, dt: number) {
  const p = s.player, t = s.terrain;
  const h = s.clock;
  // 富士山の開山期は、ご来光をめざして夜通し登る人がいる
  const timeF = sunriseJam(s) ? 1 : s.terrain.region.id === 'fuji' && s.season.id === 'summer' && (h < 3.5 || h > 19) ? 0.35 : h < 3.5 || h > 19 ? 0 : h < 5 ? 0.3 : h < 16 ? 1 : h < 18 ? 0.4 : 0.1;
  const jam = sunriseJam(s);
  const crowd = s.season.crowd * crowdMul(s);
  const maxN = Math.round(2 + 10 * crowd * timeF);
  let moving = 0;
  for (const n of s.npcs) if (!n.still && !n.queue) moving++;
  if (moving < maxN && chance(s.rng, (dt / 60) * crowd * timeF * 1.2 * (jam ? 6 : 1))) spawnNpc(s, jam ? { toward: false } : {});
  stepCrowds(s, timeF);
  for (let i = s.npcs.length - 1; i >= 0; i--) {
    const n = s.npcs[i];
    const dP = Math.hypot(n.x - p.x, n.z - p.z);
    n.speechT -= dt;
    if (n.speechT <= 0) n.speech = null;
    if (n.still) {
      if (dP > 260) { s.npcs.splice(i, 1); continue; }
      // 声をかけてくるのは 1 人ずつ（人だかりで吹き出しが重ならないように）
      if (dP < 3 && !n.greeted && !p.fit.skills?.includes('bear') && !s.npcs.some((m) => m.still && m.speech)) {
        n.greeted = true;
        n.speech = greeting(s, n, false); n.speechT = 4;
        s.stats.greeted++;
        s.events.push({ type: 'speech', who: 'npc', id: n.id, text: n.speech });
      }
      continue;
    }
    if (n.trouble && !n.helped) {
      const d = troubleDef(n.trouble);
      // 見えたところで知らせ、近くに来たら立ち止まって話せるようにする
      if (dP < 22 && !(s.stats.helpSeen ??= []).includes(n.trouble)) {
        s.stats.helpSeen.push(n.trouble);
        say(s, `気になる人がいる：${d.sees}`, 'warn', 1.5);
      }
      if (dP < 7) n.wait = Math.max(n.wait, 1);
    }
    // 近づいてきたら道を譲る（下ってくる人が譲るのがマナー）
    const ahead = pointAt(n, n.s + n.dir * 2);
    const goingDown = !n.queue && ahead.y < n.y - 0.2;
    const approaching = (ahead.x - n.x) * (p.x - n.x) + (ahead.z - n.z) * (p.z - n.z) > 0;
    if (dP < 7 && approaching && goingDown) n.wait = Math.max(n.wait, n.aside > 0.8 ? 0 : 2);
    // 登ってくる人に道をゆずる（登り優先。ただし譲り合う）。立ち止まって待っていると、お礼を言って通っていく
    if (!goingDown && !n.queue && !n.thanked && !n.trouble && !p.moving && dP < 8 && !p.fit.skills?.includes('bear')) {
      if (approaching) n.met = (n.met ?? 0) + dt;
      else if ((n.met ?? 0) > 1.5) {
        n.thanked = n.greeted = true;
        const text = pick(s.rng, ['お先に失礼します、ありがとう！', 'ゆずってくれて助かります', 'ありがとうございます。お気をつけて']);
        n.speech = text; n.speechT = 4;
        s.events.push({ type: 'speech', who: 'npc', id: n.id, text });
        s.stats.yielded = (s.stats.yielded ?? 0) + 1;
        s.stats.greeted++;
        p.mental = Math.min(100, p.mental + 2);
        say(s, `道をゆずった「${text}」${s.stats.yielded === 1 ? '（ふつうは登りの人が優先。ただし、広い所にいる方が待つなど、その場でゆずり合う）' : ''}`, 'good');
      }
    }
    // 自分やほかの登山者と重ならないように、道の脇へ寄る（追い越すとき・すれ違うとき・立ち止まっているとき）
    const aside = asideTarget(s, n, i, goingDown && approaching && dP < 7);
    const sp = n.trouble === 'offtrail' ? 1.2 : aside !== 0 ? 1.6 : 0.7;
    n.aside += clamp(aside - n.aside, -sp * dt, sp * dt);
    const sk = p.fit.skills ?? [];
    if (sk.includes('bear') && dP < 14 && !n.greeted) {
      // 主人公がクマ：登山者は叫んで引き返していく
      n.greeted = true;
      n.dir = -n.dir as 1 | -1;
      n.v *= 1.6;
      const text = pick(s.rng, ['クマだーっ！', 'ク、クマ！ 落ち着いて…', 'ひぃっ！']);
      n.speech = text;
      n.speechT = 4;
      s.events.push({ type: 'speech', who: 'npc', id: n.id, text });
      say(s, `登山者「${text}」（引き返していった）`, 'info');
    } else if (dP < 4.5 && !n.greeted && !(n.trouble && !n.helped)) {
      n.greeted = true;
      let text = greeting(s, n, goingDown);
      let extra = '';
      // 主人公によって、すれ違う人の反応が変わる
      if (sk.includes('gorilla')) text = pick(s.rng, ['ゴ、ゴリラ…？ こんにちは…', 'えっ、ゴリラ！？', '（写真を撮られた）']);
      else if (sk.includes('naked')) text = pick(s.rng, ['（二度見）…こ、こんにちは', 'さ、寒くないんですか！？', 'すごい筋肉ですね…']);
      else if (sk.includes('giant')) text = pick(s.rng, ['Hello! …こんにちは！', '大きい！ どこから来たんですか？', 'こんにちは！ ナイスファイト！']);
      else if (sk.includes('stream')) text = pick(s.rng, ['あっ、いつも動画見てます！', 'こんにちは！ 配信中ですか？', '（カメラに手を振った）']);
      else if (sk.includes('porter')) text = pick(s.rng, ['すごい荷物！ おつかれさまです！', '歩荷さんだ、ありがとうございます！']);
      else if (sk.includes('ultra')) text = pick(s.rng, ['速っ！ がんばって！', 'こんにちは！ 道を空けますね']);
      else if (sk.includes('kid') && chance(s.rng, 0.5)) {
        text = pick(s.rng, ['えらいね！ 飴あげる', '小さいのにすごいね！ チョコどうぞ', 'がんばってるね！ これ食べて']);
        p.gut += 120;
        extra = '（おやつをもらった）';
      }
      n.speech = text;
      n.speechT = 4;
      s.stats.greeted++;
      s.events.push({ type: 'speech', who: 'npc', id: n.id, text });
      say(s, `すれ違った${KIND_NAME[n.kind]}「${text}」${extra}`, 'info');
      p.mental = Math.min(100, p.mental + 1.5 * (p.fit.greetMul ?? 1));
    }
    if (n.queue) { /* 列の位置は crowd.ts で決める */ } else if (n.wait > 0) n.wait -= dt;
    else {
      const a = pointAt(n, n.s), b = pointAt(n, n.s + n.dir * 1.5);
      const g = (b.y - a.y) / 1.5;
      n.s += n.dir * n.v * (tobler(g) / 5.04) * dt;
    }
    const q = pointAt(n, n.s);
    const q2 = pointAt(n, n.s + n.dir);
    const hx = q2.x - q.x, hz = q2.z - q.z, hl = Math.hypot(hx, hz) || 1;
    n.heading = Math.atan2(hx, hz);
    // 進む向きの右側へよける
    n.x = q.x - (hz / hl) * n.aside;
    n.z = q.z + (hx / hl) * n.aside;
    n.y = standY(t, n.x, n.z);
    if (n.s < 0 || n.s > n.len || dP > 1600) s.npcs.splice(i, 1);
  }
}

/** 脇へ寄る量（道の中心から右が正、m）。近くにだれもいなければ 0 */
function asideTarget(s: GameState, n: Npc, ni: number, yield_: boolean): number {
  // 道を外れている人：声をかけるまで、道の横の草の中にいる
  if (n.queue) return 0;
  if (n.trouble === 'offtrail' && !n.helped) return 2.4;
  const q = pointAt(n, n.s), q2 = pointAt(n, n.s + n.dir);
  let tx = q2.x - q.x, tz = q2.z - q.z;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  // 道の右向き（n.x = q.x - tz * aside, n.z = q.z + tx * aside）
  const rx = -tz, rz = tx;
  const GAP = 1.15;
  let want = yield_ ? 1.1 : 0, near = Infinity;
  const avoid = (x: number, z: number) => {
    const dx = x - q.x, dz = z - q.z;
    const along = dx * tx + dz * tz, lat = dx * rx + dz * rz;
    // 前後 3.5 m 以内で、横に GAP より近いとき
    if (Math.abs(along) > 3.5 || Math.abs(lat) > 3) return;
    const d = Math.hypot(along, lat);
    if (d >= near) return;
    near = d;
    // いま相手のどちら側にいるかで、そのまま相手から GAP 離れた側へ（相手をまたいで反対へは行かない）。
    // ちょうど重なっているときは、相手が寄っていないほうへ（真ん中なら右）
    const side = n.aside > lat + 0.05 ? 1 : n.aside < lat - 0.05 ? -1 : lat > 0.05 ? -1 : 1;
    want = clamp(side > 0 ? Math.max(n.aside, lat + GAP) : Math.min(n.aside, lat - GAP), -1.6, 1.6);
  };
  avoid(s.player.x, s.player.z);
  for (const m of s.party) avoid(m.x, m.z);
  // ほかの登山者：反対向きの人とだけ（同じ向きのグループは前後に並んで歩く）。番号の大きいほうがよける
  for (let k = 0; k < s.npcs.length; k++) {
    const o = s.npcs[k];
    if (k === ni || o.dir === n.dir || o.id < n.id) continue;
    if (Math.abs(o.x - n.x) > 4 || Math.abs(o.z - n.z) > 4) continue;
    avoid(o.x, o.z);
  }
  return want;
}

function pointAt(n: Npc, sPos: number): { x: number; z: number; y: number } {
  const pts = n.path as { x: number; z: number; y: number }[];
  const ss = clamp(sPos, 0, n.len);
  // 経路の点はほぼ 5 m 間隔なので、累積距離で二分探索する
  const cum = (n as Npc & { cum: Float32Array }).cum;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= ss) lo = m; else hi = m;
  }
  const L = cum[hi] - cum[lo] || 1;
  const u = clamp((ss - cum[lo]) / L, 0, 1);
  const a = pts[lo], b = pts[hi];
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * u };
}

/** 槍の穂先の登り専用・下り専用の道：経路を逆向きに歩く人には、そこをもう一方の道に差し替える。
 *  道の途中で切れているなど差し替えられないときは null */
function onewaySwap(t: GameState['terrain'], path: { x: number; z: number; y: number }[]): { x: number; z: number; y: number }[] | null {
  if (!t.trails.some((tr) => tr.oneway)) return path;
  const tag = path.map((q) => {
    const h = nearestTrail(t, q.x, q.z);
    if (h.dist > 0.5 || !h.trail.oneway) return null;
    // 両端（分かれ目・山頂）は、どちらの道とも決めない
    const P = h.trail.pts, e0 = P[0], e1 = P[P.length - 1];
    return Math.hypot(q.x - e0.x, q.z - e0.z) < 1.5 || Math.hypot(q.x - e1.x, q.z - e1.z) < 1.5 ? null : h.trail;
  });
  const out: { x: number; z: number; y: number }[] = [];
  for (let k = 0; k < path.length;) {
    const tr = tag[k];
    if (!tr) { out.push(path[k]); k++; continue; }
    let e = k;
    while (e + 1 < path.length && tag[e + 1] === tr) e++;
    const other = t.trails.find((o) => o.oneway && o !== tr);
    const P = tr.pts;
    const full = Math.hypot(path[k].x - P[0].x, path[k].z - P[0].z) < 4 && Math.hypot(path[e].x - P[P.length - 1].x, path[e].z - P[P.length - 1].z) < 4;
    if (!other || !full) return null;
    for (let j = other.pts.length - 1; j >= 0; j--) out.push({ x: other.pts[j].x, z: other.pts[j].z, y: other.pts[j].y });
    k = e + 1;
  }
  return out;
}

/** 人だかり（高尾山の山頂・ケーブルカーの駅）：近づいたら、立って休んでいる人を並べる */
function stepCrowds(s: GameState, timeF: number) {
  if (s.season.crowd <= 0 || timeF < 0.4) return;
  // ダイヤモンド富士の夕方：高尾山の山頂の人は、みんな富士山（方位 238°）を向く
  const fuji = diamondCrowd(s) && s.clock > 15.3 ? Math.atan2(Math.sin(4.152), -Math.cos(4.152)) : null;
  for (const c of crowdsOf(s.terrain)) {
    if (Math.hypot(c.x - s.player.x, c.z - s.player.z) > 200) continue;
    if (s.npcs.some((n) => n.still && Math.hypot(n.x - c.x, n.z - c.z) < c.r + 2)) continue;
    const n = Math.round(c.n * Math.min(1.3, s.season.crowd * crowdMul(s) * 0.6));
    let gid = 0;
    if (c.spots) {
      // 河童橋：欄干のそばとたもと。乱数は使わない（ほかの出来事の並びを変えないように）
      const m = s.clock < 7.5 || s.clock > 16.5 ? 4 : Math.min(c.n, Math.round(c.n * s.season.crowd * (isWeekend(s) ? 1.3 : 0.85)));
      for (let k = 0; k < m; k++) {
        const q = c.spots[(k * 5) % c.n];
        s.npcs.push({
          id: s.nextId++, x: q.x, z: q.z, y: standY(s.terrain, q.x, q.z), heading: q.heading, path: [], s: 0, len: 0, dir: 1, v: 0, aside: 0,
          greeted: false, wait: 1e9, look: (k * 137 + 41) % 1000, party: 1, kind: k % 3 ? 'family' : 'photo', gid: s.nextId, nth: 0, still: true, speech: null, speechT: 0,
        });
      }
      continue;
    }
    for (let k = 0; k < n; k++) {
      // 2〜3 人ずつ向かい合って立つ
      const g = Math.floor(k / 3), ga = g * 2.4 + 0.7, gr = c.r * (0.35 + 0.6 * ((g * 0.618) % 1)), a = (k % 3) * 2.1 + g;
      const x = c.x + Math.cos(ga) * gr + Math.cos(a) * 0.85, z = c.z + Math.sin(ga) * gr + Math.sin(a) * 0.85;
      if (k % 3 === 0) gid = s.nextId;
      const kind: NpcKind = g % 2 ? 'tourist' : 'family';
      s.npcs.push({
        id: s.nextId++, x, z, y: heightAt(s.terrain, x, z), heading: fuji !== null && c.name === '高尾山' ? fuji + 0.3 * Math.sin(k * 2.7) : Math.atan2(-Math.cos(a), -Math.sin(a)), path: [], s: 0, len: 0, dir: 1, v: 0, aside: 0,
        greeted: false, wait: 1e9, look: Math.floor(s.rng() * 1000), party: 3, kind, gid, nth: k % 3, still: true, speech: null, speechT: 0,
      });
    }
  }
}

export function spawnNpc(s: GameState, opts: { ahead?: number; toward?: boolean; kind?: NpcKind; trouble?: Npc['trouble'] } = {}) {
  const ar = pathAround(s);
  if (!ar) return;
  const { pts, i } = ar;
  // 前後 1.5 km だけ切り出す
  const a = Math.max(0, i - 300), b = Math.min(pts.length - 1, i + 300);
  let path = pts.slice(a, b + 1).map((q) => ({ x: q.x, z: q.z, y: q.y }));
  if (path.length < 10) return;
  const toward = opts.toward ?? chance(s.rng, 0.75);
  const off = opts.ahead ?? (chance(s.rng, 0.8) ? range(s.rng, 220, 650) : -range(s.rng, 150, 400));
  // 前から来る人はこちらへ向かい、後ろから来る人は追い越していく
  const dir: 1 | -1 = off > 0 ? (toward ? -1 : 1) : 1;
  // 逆向きに歩く人は、穂先では反対側の専用の道を通る
  if (dir < 0) {
    const sw = onewaySwap(s.terrain, path);
    if (!sw) return;
    path = sw;
  }
  const cum = new Float32Array(path.length);
  for (let k = 1; k < path.length; k++) cum[k] = cum[k - 1] + Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
  const len = cum[cum.length - 1];
  // 自分にいちばん近い点
  let hi = 0, hd = Infinity;
  for (let k = 0; k < path.length; k++) {
    const d = Math.hypot(path[k].x - s.player.x, path[k].z - s.player.z);
    if (d < hd) { hd = d; hi = k; }
  }
  const here = cum[hi];
  const s0 = clamp(here + off, 5, len - 5);
  const kind = opts.kind ?? pickKind(s), def = KINDS[kind];
  const trouble = opts.trouble ?? (opts.kind ? undefined : pickTrouble(s, kind));
  if (trouble) s.troubleAt = s.hours;
  // 組の人数。ふつうの登山者は 1 人が多い。困っている人は 1 人でいる
  const [n0, n1] = def.size;
  const size = trouble ? 1 : kind === 'hiker' && !chance(s.rng, 0.35) ? 1 : n0 + Math.floor(s.rng() * (n1 - n0 + 1));
  const v = range(s.rng, def.v[0], def.v[1]);
  const gid = s.nextId;
  for (let k = 0; k < size; k++) {
    const sp = clamp(s0 - dir * k * 3.4, 0, len);
    const n = {
      id: s.nextId++, x: 0, z: 0, y: 0, heading: 0, path, s: sp, len, dir, v, aside: trouble === 'offtrail' ? 2.4 : 0, greeted: false, wait: trouble && troubleDef(trouble).still ? 1e9 : 0,
      look: Math.floor(s.rng() * 1000), party: size, kind, gid, nth: k, trouble, speech: null, speechT: 0, cum,
    } as Npc & { cum: Float32Array };
    const q = pointAt(n, sp);
    n.x = q.x; n.z = q.z; n.y = q.y;
    s.npcs.push(n);
  }
}

// ---------------------------------------------------------------- 動物

export const ANIMAL_NAME: Record<Animal['kind'], string> = {
  raicho: 'ライチョウ', kamoshika: 'ニホンカモシカ', bear: 'ツキノワグマ', saru: 'ニホンザル', inoshishi: 'イノシシ', shika: 'ニホンジカ',
};
/** 追い払った記録に使う短い名前 */
export const ANIMAL_SHORT: Record<Animal['kind'], string> = { raicho: 'ライチョウ', kamoshika: 'カモシカ', bear: 'クマ', saru: 'サル', inoshishi: 'イノシシ', shika: 'シカ' };
/** 国の特別天然記念物（追い払う相手ではない） */
export const PROTECTED: Animal['kind'][] = ['raicho', 'kamoshika'];
/** 人に向かってくることがある動物 */
export const THREAT: Animal['kind'][] = ['bear', 'inoshishi', 'saru'];

/** 害獣対策の道具：届く距離（m）と、動物ごとの追い払える見込み */
export interface WeaponDef { id: string; name: string; range: number; vs: Partial<Record<Animal['kind'], number>>; hurt?: number }
export const WEAPON_DEFS: WeaponDef[] = [
  { id: 'spray', name: 'クマ撃退スプレー', range: 6, vs: { bear: 0.93, inoshishi: 0.85, saru: 0.9, shika: 0.9 } },
  { id: 'rifle', name: '威嚇射撃', range: 80, vs: { bear: 0.9, inoshishi: 0.9, saru: 0.97, shika: 0.98 } },
  { id: 'firecracker', name: '爆竹', range: 30, vs: { bear: 0.45, inoshishi: 0.6, saru: 0.92, shika: 0.95 } },
  { id: 'whistle', name: 'ホイッスル', range: 40, vs: { bear: 0.15, inoshishi: 0.3, saru: 0.75, shika: 0.85 } },
  { id: 'nata', name: '鉈を構える', range: 3, vs: { bear: 0.5, inoshishi: 0.55, saru: 0.7, shika: 0.8 }, hurt: 0.45 },
  { id: 'poles', name: 'ストックを振り上げる', range: 8, vs: { bear: 0.25, inoshishi: 0.3, saru: 0.65, shika: 0.75 } },
  { id: 'shout', name: '大声を出す', range: 30, vs: { bear: 0.12, inoshishi: 0.2, saru: 0.5, shika: 0.6 } },
];

/** 今使える道具（残りのあるもの） */
export function weaponsReady(s: GameState): WeaponDef[] {
  const g = s.gear;
  return WEAPON_DEFS.filter((w) => {
    if (w.id === 'spray') return g.sprayLeft > 0;
    if (w.id === 'rifle') return has(g, 'rifle') && g.shotsLeft > 0;
    if (w.id === 'firecracker') return g.n.firecracker > 0;
    if (w.id === 'whistle' || w.id === 'nata') return has(g, w.id as 'whistle' | 'nata');
    if (w.id === 'poles') return has(g, 'poles') || has(g, 'axe');
    return true;
  });
}

/** いちばん近くで向かってくる動物 */
export function threatNear(s: GameState, r = 40): Animal | null {
  const p = s.player;
  let best: Animal | null = null, bd = r;
  for (const a of s.animals) {
    if (!THREAT.includes(a.kind) || a.state === 'flee') continue;
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

/** 道具を使って動物を追い払う。id が空なら、いちばん効きそうなものを使う */
export function repel(s: GameState, id: string) {
  const p = s.player;
  const ready = weaponsReady(s);
  const target = threatNear(s, 90) ?? s.animals.filter((a) => a.kind === 'shika' && a.state !== 'flee').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null;
  const d = target ? Math.hypot(target.x - p.x, target.z - p.z) : Infinity;
  let w = ready.find((q) => q.id === id);
  if (!w) {
    // 届く中で、いちばん効くもの（同じなら軽い方＝リストの後ろを避ける）
    const cand = ready.filter((q) => d <= q.range);
    w = (target ? cand.sort((a, b) => (b.vs[target.kind] ?? 0) - (a.vs[target.kind] ?? 0))[0] : null) ?? ready[ready.length - 1];
  }
  const g = s.gear;
  if (w.id === 'spray') g.sprayLeft--;
  if (w.id === 'rifle') g.shotsLeft--;
  if (w.id === 'firecracker') g.n.firecracker--;
  // 保護されている動物を驚かせた
  const prot = s.animals.filter((a) => PROTECTED.includes(a.kind) && Math.hypot(a.x - p.x, a.z - p.z) < 35);
  if (!target) {
    s.events.push({ type: 'repel', weapon: w.id, ok: false, targetId: null });
    if (prot.length && w.id !== 'shout') {
      s.stats.disturbed++;
      for (const a of prot) { a.state = 'flee'; a.stateT = 0; }
      say(s, `${w.name}：特別天然記念物の${ANIMAL_NAME[prot[0].kind]}を驚かせてしまった。そっと見守ろう`, 'warn', 2.5);
    } else say(s, `${w.name}：近くに追い払う相手はいない`, 'info');
    return;
  }
  const inRange = d <= w.range;
  const chanceOk = (w.vs[target.kind] ?? 0.3) + (p.fit.repelBonus ?? 0) - (target.state === 'charge' && w.id !== 'spray' && w.id !== 'rifle' ? 0.15 : 0);
  const ok = inRange && s.rng() < chanceOk;
  s.events.push({ type: 'repel', weapon: w.id, ok, targetId: target.id });
  const nm = ANIMAL_NAME[target.kind];
  if (!inRange) {
    say(s, `${w.name}：${nm}まで ${Math.round(d)} m。届かない（${w.range} m まで）`, 'warn', 2);
    return;
  }
  if (ok) {
    target.state = 'flee';
    target.stateT = 0;
    target.life = Math.min(target.life, target.t + 25);
    const short = ANIMAL_SHORT[target.kind];
    if (!s.stats.repelled.includes(short)) s.stats.repelled.push(short);
    s.events.push({ type: 'animal', id: target.id, kind: target.kind, what: 'repelled' });
    p.mental = Math.min(100, p.mental + 10);
    say(s, `${w.name}！ ${nm}は${target.kind === 'saru' ? '群れごと' : ''}逃げていった`, 'good', 2.5);
  } else {
    if (w.hurt && s.rng() < w.hurt && target.kind !== 'shika') {
      p.hp -= 12;
      p.bleeding = Math.max(p.bleeding, 0.02);
      s.events.push({ type: 'hit', dmg: 12, head: false });
      say(s, `${w.name}：もみ合いになって腕を引っかかれた（出血）。${nm}は離れた`, 'danger', 2.5);
      target.state = 'flee';
      target.stateT = 0;
      return;
    }
    say(s, `${w.name}：${nm}はひるまない！`, 'warn', 2);
    if (target.kind !== 'shika' && target.state !== 'charge' && d < 25) { target.state = 'charge'; target.stateT = 0; s.events.push({ type: 'animal', id: target.id, kind: target.kind, what: 'charge' }); }
  }
  if (prot.length && w.id !== 'shout' && w.id !== 'spray') s.stats.disturbed++;
}

/**
 * ライチョウの出やすさ（1 時間あたり）。ハイマツ帯・岩場・砂れきの標高 2,200 m 以上（冬は 1,900 m から）。
 * 曇り・霧・小雨の日に多く、晴れた日はハイマツや岩のそばだけ。荒れた天気ではほとんど出ない。
 * （出方の根拠：環境省・バードリサーチ。倍率は推定）
 */
export function raichoRate(s: GameState, surf: number, y: number): number {
  const winter = s.season.id === 'winter';
  if (y < (winter ? 1900 : 2200) || s.terrain.region.id === 'akadake') return 0; // 八ヶ岳のライチョウは絶えている（長野県の資料）
  const cover = surf === S.HAIMATSU || surf === S.ROCK || surf === S.SCREE;
  if (!(cover || surf === S.MEADOW || surf === S.TRAIL)) return 0;
  const w = s.weather.kind;
  const wk = w === 'cloudy' || w === 'fog' ? 2.2 : w === 'rain' || w === 'snow' ? 1.6 : w === 'clear' ? (cover ? 0.7 : 0.25) : 0.2;
  // 中央アルプスは、いなくなった山に戻ってきたところ（なわばり 2021 年 8、2025 年 87）。北アルプスより少し会いにくい（割合は推定）
  return (s.terrain.region.id === 'kisokoma' ? 0.35 : 0.5) * wk;
}

/** ライチョウの動き：歩く・ついばむ・警戒・うずくまる・低く飛ぶ・滑空。人が近づくと、警戒 → うずくまる → 飛んで逃げる */
function stepRaicho(s: GameState, a: Animal, dt: number, d: number, ux: number, uz: number) {
  const p = s.player;
  a.modeT = (a.modeT ?? 0) - dt;
  const mode = a.mode ?? 'peck';
  if (a.state === 'flee') {
    // 飛び立って、低く飛び、滑空して降りる
    const T = a.stateT;
    if (T < 3.2) { a.mode = 'fly'; a.air = 0.25 + 1.1 * Math.sin(Math.PI * Math.min(1, T / 4.5)); }
    else {
      // 降りる先がハイマツの株や岩の上なら、越えるまで滑空を続ける
      const over = T < 8 && !raichoOk(s.terrain, a.x - ux * 0.8, a.z - uz * 0.8);
      const goal = Math.max(0, 0.88 * (1 - (T - 3.2) / 1.6), over ? 0.9 : 0);
      const air = a.air ?? 0;
      a.air = air + clamp(goal - air, -1.6 * dt, 1.6 * dt);
      if (T >= 4.8 && a.air < 0.03) a.air = 0;
      a.mode = a.air > 0 ? 'glide' : 'walk';
    }
    const sp = a.mode === 'walk' ? 0.9 : 6.5;
    a.vx = -ux * sp; a.vz = -uz * sp;
    return;
  }
  a.air = 0;
  // 近づきすぎると逃げる
  if (d < 4 && (p.moving || d < 2.5)) {
    a.state = 'flee'; a.stateT = 0; a.mode = 'fly'; a.vx = 0; a.vz = 0;
    return;
  }
  // 近づくと、まず首を伸ばして警戒し、じっとうずくまる（ヒナがいると特に）
  if (d < 12 && mode !== 'alert' && mode !== 'crouch' && a.modeT <= 0 || d < 7 && mode === 'peck') {
    a.mode = d < 8 && chance(s.rng, 0.5) ? 'crouch' : 'alert';
    a.modeT = 4 + s.rng() * 4;
    a.vx = 0; a.vz = 0;
    a.heading = Math.atan2(ux, uz);
    return;
  }
  if (a.modeT > 0 && (mode === 'alert' || mode === 'crouch')) { a.vx = 0; a.vz = 0; a.heading = Math.atan2(ux, uz); return; }
  if (a.modeT > 0) return;
  // 次の動き：ついばむ（いちばん多い）・歩く・首を上げて見回す・うずくまる
  const r = s.rng();
  if (d > 14 && r < 0.62) { a.mode = 'peck'; a.modeT = 4 + s.rng() * 6; const ang = a.heading + (s.rng() - 0.5) * 1.2; a.vx = Math.sin(ang) * 0.1; a.vz = Math.cos(ang) * 0.1; }
  else if (r < 0.8) { a.mode = 'walk'; a.modeT = 3 + s.rng() * 5; const ang = s.rng() * Math.PI * 2; const sp = 0.3 + s.rng() * 0.2; a.vx = Math.sin(ang) * sp; a.vz = Math.cos(ang) * sp; }
  else if (r < 0.92) { a.mode = 'alert'; a.modeT = 2 + s.rng() * 3; a.vx = 0; a.vz = 0; }
  else { a.mode = 'crouch'; a.modeT = 6 + s.rng() * 8; a.vx = 0; a.vz = 0; }
}

/** ライチョウが歩ける所か：ハイマツの株・石の中、水、急すぎる所は避ける */
const raichoOk = (t: Terrain, x: number, z: number) => {
  const surf = t.ground[Math.min(t.nz - 1, Math.max(0, Math.round(z / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round(x / t.cell)))];
  return surf !== S.WATER && surf !== S.FOREST && slopeAt(t, x, z) < 1 && !inScrub(t, x, z, 0.22);
};
/** 行く手に株や石があれば、向きを変えて回りこむ（株の中にいるときは、そのまま外へ出る） */
function steerRaicho(t: Terrain, a: Animal) {
  const sp = Math.hypot(a.vx, a.vz), h = Math.atan2(a.vx, a.vz), L = 0.45;
  if (!raichoOk(t, a.x, a.z)) return;
  for (const d of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
    if (!raichoOk(t, a.x + Math.sin(h + d) * L, a.z + Math.cos(h + d) * L)) continue;
    a.vx = Math.sin(h + d) * sp; a.vz = Math.cos(h + d) * sp;
    return;
  }
  a.vx = 0; a.vz = 0;
}
/** (x, z) に近い、ライチョウの立てる所。見つからなければ元の点 */
function raichoSpot(t: Terrain, x: number, z: number): [number, number] {
  for (let k = 0; k < 60; k++) {
    const r = 0.75 * Math.sqrt(k), q = k * 2.39996, X = x + Math.sin(q) * r, Z = z + Math.cos(q) * r;
    if (raichoOk(t, X, Z)) return [X, Z];
  }
  return [x, z];
}

export function stepAnimals(s: GameState, dt: number) {
  const p = s.player, t = s.terrain;
  const g = groundAt(t, p.x, p.z);
  const dayF = s.light > 0.3 ? 1 : 0.3;
  const per = dt / 3600;
  const bell = has(s.gear, 'bell');
  const wild = p.fit.animalMul ?? 1;
  // ほかのできごとの最中・すぐあとは、新しい動物を出さない（出会いの演出が重ならないように）
  if (s.animals.length < 4 && !incidentBusy(s)) {
    const fogBoost = s.weather.kind === 'fog' || s.weather.kind === 'cloudy' ? 2 : 1;
    const noSnow = g.surf !== S.SNOW, deer = deerHour(s.clock);
    const fauna = t.region.fauna;
    if (fauna) {
      // 練習の山：その山域にいる動物だけ（regions.ts）
      for (const k of Object.keys(fauna) as (keyof typeof fauna)[]) {
        const danger = k === 'bear' || k === 'inoshishi';
        // イノシシは冬も出る（雪の上だけは出ない）。クマは冬ごもり
        if (danger && (!noSnow || (k === 'bear' && s.season.id === 'winter'))) continue;
        if (!chance(s.rng, per * fauna[k]! * (danger ? s.hazardLevel * (k === 'bear' && bell ? 0.25 : 1) : k === 'shika' ? deer : dayF))) continue;
        spawnAnimal(s, k);
        break;
      }
    } else if (chance(s.rng, per * raichoRate(s, g.surf, p.y) * dayF)) spawnAnimal(s, 'raicho');
    // 中央アルプス：サルとクマは、夏と秋に千畳敷カールの草地まで上がってくる（割合は推定）
    else if (t.region.id === 'kisokoma' && p.y > 2500 && p.y < 2820 && noSnow && s.season.id !== 'winter' && s.season.id !== 'spring' && chance(s.rng, per * 0.12 * dayF)) spawnAnimal(s, 'saru');
    else if (t.region.id === 'kisokoma' && p.y > 2200 && p.y < 2820 && noSnow && s.season.id !== 'winter' && chance(s.rng, per * 0.02 * (bell ? 0.25 : 1) * s.hazardLevel)) spawnAnimal(s, 'bear');
    else if (p.y > 1500 && p.y < 2700 && chance(s.rng, per * 0.12 * dayF)) spawnAnimal(s, 'kamoshika');
    else if (p.y < 2200 && noSnow && s.season.id !== 'winter' && chance(s.rng, per * 0.05 * (bell ? 0.25 : 1) * s.hazardLevel)) spawnAnimal(s, 'bear');
    else if (p.y < 1700 && p.z > 14500 && chance(s.rng, per * 0.5 * dayF)) spawnAnimal(s, 'saru');
    else if (p.y < 1800 && noSnow && g.surf === S.FOREST && chance(s.rng, per * 0.04 * s.hazardLevel)) spawnAnimal(s, 'inoshishi');
    else if (p.y > 1500 && p.y < 2600 && noSnow && s.season.id !== 'winter' && chance(s.rng, per * 0.15 * deer)) spawnAnimal(s, 'shika');
  }
  for (let i = s.animals.length - 1; i >= 0; i--) {
    const a = s.animals[i];
    a.t += dt;
    a.stateT += dt;
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    const ux = (p.x - a.x) / (d || 1), uz = (p.z - a.z) / (d || 1);
    const notice = p.fit.skills?.includes('bearwise') ? 80 : 45;
    if (!a.seen && d < notice) {
      a.seen = true;
      const first = !s.stats.animals.includes(ANIMAL_NAME[a.kind]);
      if (first) s.stats.animals.push(ANIMAL_NAME[a.kind]);
      s.events.push({ type: 'animal', id: a.id, kind: a.kind, what: 'seen' });
      // はじめて会った動物と、気をつける動物は、見る時間を取る
      if (first || THREAT.includes(a.kind)) holdFor(s, `seen${a.id}`, a.kind === 'raicho' ? 15 : 10, '🐾', ANIMAL_NAME[a.kind]);
      if (!first && !THREAT.includes(a.kind)) { if (chance(s.rng, 0.3)) say(s, `また${ANIMAL_NAME[a.kind]}に会えた`, 'info'); }
      else if (a.kind === 'raicho') { say(s, 'ライチョウだ！ ハイマツの近くをゆっくり歩いている（国の特別天然記念物）', 'good', 2.5); p.mental = Math.min(100, p.mental + 6); }
      else if (a.kind === 'kamoshika') { say(s, 'ニホンカモシカがこちらをじっと見ている（特別天然記念物）', 'good', 2); p.mental = Math.min(100, p.mental + 4); }
      else if (a.kind === 'shika') say(s, 'ニホンジカ。高山の花を食べてしまう。増えすぎが問題になっている', 'info', 2);
      else if (a.kind === 'saru') say(s, 'ニホンザルの群れ。食べ物を見せないように。ホイッスルや爆竹で追い払える', 'warn', 2.5);
      else if (a.kind === 'inoshishi') { say(s, 'イノシシだ！ 刺激しないように。向かってきたら追い払う', 'danger', 2.5); p.mental -= 6; }
      else if (p.fit.skills?.includes('bear')) { say(s, 'ほかのツキノワグマがいる。においをかいで、お互いに知らんぷり', 'info', 2); a.state = 'flee'; a.stateT = 0; }
      else if (a.cubs) { say(s, `子連れのツキノワグマだ！ 子グマが${a.cubs}頭。母グマは子を守ろうと気が立っている。目を離さず、すぐに離れよう`, 'danger', 3.5); p.mental -= 20; }
      else { say(s, 'ツキノワグマだ！ 背中を見せず、ゆっくり後ずさり。近づいてきたら撃退スプレー', 'danger', 3.5); p.mental -= 15; }
    }
    if (a.state === 'flee') {
      // 人から離れて走り去る
      if (a.kind === 'raicho') stepRaicho(s, a, dt, d, ux, uz);
      else { const sp = a.kind === 'saru' ? 4 : 5; a.vx = -ux * sp; a.vz = -uz * sp; }
      if (a.stateT > 12) a.life = Math.min(a.life, a.t);
    } else if (a.kind === 'bear' || a.kind === 'inoshishi') {
      // クマ・イノシシ：近くで驚かせると、近づいてきて突進することがある
      const backing = p.moving && (p.x - a.x) * ux + (p.z - a.z) * uz > 0 && p.careful;
      // 子連れの母グマは、近くの人を追い払おうとしやすい
      const mom = (a.cubs ? 2.2 : 1) * (a.kind === 'bear' ? bearTemper(s) : 1);
      if (a.state === 'idle' && a.seen && !incidentBusy(s) && d < (bell ? 16 : 26) * (a.cubs ? 1.4 : 1) && chance(s.rng, dt * (bell ? 0.02 : 0.06) * wild * mom * (backing ? 0.4 : 1))) {
        a.state = 'approach'; a.stateT = 0;
        say(s, `${ANIMAL_NAME[a.kind]}がこちらに近づいてくる！ 「撃退」で追い払う`, 'danger', 2.5);
      }
      if (a.state === 'approach') {
        a.vx = ux * 1.4; a.vz = uz * 1.4;
        if (d < 13 && chance(s.rng, dt * 0.5 * (a.kind === 'bear' ? Math.min(1.6, bearTemper(s)) : 1))) {
          a.state = 'charge'; a.stateT = 0;
          markIncident(s);
          s.events.push({ type: 'animal', id: a.id, kind: a.kind, what: 'charge' });
          say(s, `${ANIMAL_NAME[a.kind]}が突進してきた！`, 'danger', 2);
        } else if (a.stateT > 20 || (backing && a.stateT > 8)) { a.state = 'flee'; a.stateT = 0; say(s, `${ANIMAL_NAME[a.kind]}は離れていった`, 'good', 1.5); }
      } else if (a.kind === 'bear' && s.bear.act === 'fight') { a.vx = 0; a.vz = 0; a.heading = Math.atan2(ux, uz); }
      else if (a.state === 'charge') {
        a.vx = ux * 6; a.vz = uz * 6;
        if (d < 2.2) {
          // 突進の半分は手前で止まる（威嚇）。残りは襲いかかる
          if (chance(s.rng, Math.min(0.9, (0.5 * wild + (bell ? 0 : 0.1)) * (a.cubs ? 1.3 : 1)))) {
            const dmg = Math.round(a.kind === 'bear' ? 26 * guardMul(s.bear) : 12);
            if (a.kind === 'bear') guarded(s);
            p.hp -= dmg;
            p.bleeding = Math.max(p.bleeding, a.kind === 'bear' ? 0.03 * guardMul(s.bear) : 0.015);
            p.mental -= 20;
            s.events.push({ type: 'hit', dmg, head: false });
            s.events.push({ type: 'animal', id: a.id, kind: a.kind, what: 'attack' });
            say(s, a.kind === 'bear' ? (s.bear.act === 'guard' ? 'クマにのしかかられた。顔と頭を守って耐えた（軽い傷）' : 'クマに襲われた！ 腕をかまれた（出血）') : 'イノシシの牙が足に当たった（出血）', 'danger', 3);
          } else say(s, `${ANIMAL_NAME[a.kind]}は目の前で止まり、引き返していった（威嚇の突進）`, 'warn', 2.5);
          a.state = 'flee'; a.stateT = 0;
        }
      } else if (a.kind === 'bear' && a.t > 25) { a.vx = -ux * 1.2; a.vz = -uz * 1.2; }
      else if (chance(s.rng, dt * 0.2)) { const ang = s.rng() * Math.PI * 2; a.vx = Math.sin(ang) * 0.5; a.vz = Math.cos(ang) * 0.5; }
    } else if (a.kind === 'saru') {
      // サル：休んでいたり食べていたりすると、食べ物をねらって近づく
      const tempt = (p.mode === 'rest' || !p.moving) && s.gear.n.snack > 0;
      if (a.state === 'idle' && tempt && d < 30 && chance(s.rng, dt * 0.05)) { a.state = 'approach'; a.stateT = 0; say(s, 'サルが食べ物をねらって近づいてくる！', 'warn', 2); }
      if (a.state === 'approach') {
        a.vx = ux * 2.2; a.vz = uz * 2.2;
        if (d < 1.8) {
          if (s.gear.n.snack > 0) { s.gear.n.snack--; say(s, 'サルに行動食を 1 個取られた！', 'danger', 2.5); }
          s.events.push({ type: 'animal', id: a.id, kind: a.kind, what: 'steal' });
          a.state = 'flee'; a.stateT = 0;
        } else if (a.stateT > 25) a.state = 'idle';
      } else if (chance(s.rng, dt * 0.2)) { const ang = s.rng() * Math.PI * 2; a.vx = Math.sin(ang) * 0.6; a.vz = Math.cos(ang) * 0.6; }
    } else if (a.kind === 'raicho') {
      stepRaicho(s, a, dt, d, ux, uz);
    } else if (chance(s.rng, dt * 0.2)) {
      const ang = s.rng() * Math.PI * 2, sp = 0.5;
      a.vx = Math.sin(ang) * sp; a.vz = Math.cos(ang) * sp;
    }
    if (a.kind === 'raicho' && !(a.air ?? 0) && (a.vx || a.vz)) steerRaicho(t, a);
    a.x += a.vx * dt; a.z += a.vz * dt;
    a.y = heightAt(t, a.x, a.z);
    if (Math.hypot(a.vx, a.vz) > 0.01) a.heading = Math.atan2(a.vx, a.vz);
    if (a.t > a.life || d > 300) s.animals.splice(i, 1);
  }
}

const SIZE_OF: Record<Animal['kind'], string> = { raicho: 'raicho', kamoshika: 'kamoshika', bear: 'tsukinowa', saru: 'saru', inoshishi: 'inoshishi', shika: 'shika' };

export function spawnAnimal(s: GameState, kind: Animal['kind']) {
  const p = s.player;
  const raicho = kind === 'raicho';
  const ang = s.rng() * Math.PI * 2, d = kind === 'bear' || kind === 'inoshishi' ? range(s.rng, 18, 30) : raicho ? range(s.rng, 14, 30) : range(s.rng, 10, 28);
  const x = p.x + Math.sin(ang) * d, z = p.z + Math.cos(ang) * d;
  // ライチョウの群れ：7〜8 月はメスがヒナ（2〜4 羽）を連れる。5〜6 月はつがい。9〜10 月は小さな群れ。冬（11〜4 月）は 2〜4 羽の群れ
  const month = monthOfDoy(gameDoy(s));
  let n = kind === 'saru' ? 4 : kind === 'shika' ? (chance(s.rng, 0.5) ? 3 : 1) : 1;
  let brood = 0;
  if (raicho) {
    if (month === 7 || month === 8) { n = 1; if (chance(s.rng, 0.7)) brood = 2 + Math.floor(s.rng() * 3); }
    else if (month === 5 || month === 6) n = chance(s.rng, 0.6) ? 2 : 1;
    else if (month === 9 || month === 10) n = 1 + Math.floor(s.rng() * 3);
    else n = 2 + Math.floor(s.rng() * 3);
  }
  const spec = speciesById(SIZE_OF[kind])?.size;
  for (let k = 0; k < n; k++) {
    const sex: 'm' | 'f' | undefined = raicho ? (brood || (month >= 7 && month <= 8 && chance(s.rng, 0.5)) ? 'f' : k === 0 && month >= 5 && month <= 6 ? 'm' : chance(s.rng, 0.5) ? 'm' : 'f') : undefined;
    const size = spec ? rollSize(spec, s.rng) : undefined;
    const [ax, az] = raicho ? raichoSpot(s.terrain, x + k * 1.5, z + k * 1.1) : [x + k * 1.5, z + k * 1.1];
    s.animals.push({
      id: s.nextId++, kind, x: ax, z: az, y: heightAt(s.terrain, ax, az), heading: s.rng() * 6.28, vx: 0, vz: 0, t: 0,
      life: kind === 'bear' || kind === 'inoshishi' ? 70 : range(s.rng, 150, 360), seen: false, state: 'idle', stateT: 0,
      // 3 割ほどは子連れ（初夏〜夏。子グマは 1〜2 頭）
      ...(kind === 'bear' && s.season.id !== 'winter' && chance(s.rng, 0.3) ? { cubs: chance(s.rng, 0.5) ? 2 : 1 } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(raicho ? { sex, mode: 'peck' as const, modeT: s.rng() * 4, air: 0, weight: raichoWeight(size ?? 36.9, s.rng), ...(brood ? { brood } : {}) } : {}),
    });
  }
}

export type { Terrain };
