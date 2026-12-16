// 仲間（パーティ）・すれ違う登山者・動物
import { clamp } from './noise.ts';
import { range, chance, pick } from './rng.ts';
import { heightAt, groundAt, nearestTrail, S, type Terrain } from './terrain.ts';
import { FITNESS, pandolf, tobler, TUNE, type FitnessId } from './body.ts';
import { freshBody, stepBody } from './physio.ts';
import { has } from './gear.ts';
import { say } from './log.ts';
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
    const ny = heightAt(t, m.x, m.z);
    const grade = v > 0.02 ? (ny - m.y) / Math.max(v * dt, 1e-3) : 0;
    m.y = ny;
    m.speed = v;
    m.moving = v > 0.05;
    const eta = groundAt(t, m.x, m.z).surf === S.TRAIL ? 1.2 : 1.5;
    m.metabolicW = m.moving ? memberMetW(m, v, clamp(grade, -1, 1), eta) : 110;
    stepBody(m, { fit: m.fit, y: m.y, feelC: s.env.feelC, clo: p.wearDown ? 1.8 : 1.0, moving: m.moving, sleeping: false, play: s.play, dt });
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

const GREET_UP = ['こんにちは！', 'こんにちは〜', 'お疲れさまです', 'がんばってください！'];
const GREET_DOWN = ['こんにちは！ どうぞお先に', 'こんにちは。この先、岩場ですよ', 'こんにちは〜 もう少しで小屋ですよ', 'お先にどうぞ！'];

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
  const timeF = h < 3.5 || h > 19 ? 0 : h < 5 ? 0.3 : h < 16 ? 1 : h < 18 ? 0.4 : 0.1;
  const maxN = Math.round(2 + 10 * s.season.crowd * timeF);
  if (s.npcs.length < maxN && chance(s.rng, (dt / 60) * s.season.crowd * timeF * 1.2)) spawnNpc(s);
  for (let i = s.npcs.length - 1; i >= 0; i--) {
    const n = s.npcs[i];
    const dP = Math.hypot(n.x - p.x, n.z - p.z);
    n.speechT -= dt;
    if (n.speechT <= 0) n.speech = null;
    // 近づいてきたら道を譲る（下ってくる人が譲るのがマナー）
    const k = Math.min(n.path.length - 2, Math.max(0, Math.floor(n.s / 1)));
    void k;
    const ahead = pointAt(n, n.s + n.dir * 2);
    const goingDown = ahead.y < n.y - 0.2;
    const approaching = (ahead.x - n.x) * (p.x - n.x) + (ahead.z - n.z) * (p.z - n.z) > 0;
    if (dP < 7 && approaching && goingDown && n.aside < 1) { n.aside = Math.min(1.4, n.aside + dt * 1.2); n.wait = Math.max(n.wait, 2); }
    else if (dP > 6) n.aside = Math.max(0, n.aside - dt * 0.8);
    if (dP < 4.5 && !n.greeted) {
      n.greeted = true;
      const text = n.kind === 'staff' ? 'こんにちは。小屋はもうすぐですよ' : n.kind === 'runner' ? 'こんにちは！ 失礼します！' : pick(s.rng, goingDown ? GREET_DOWN : GREET_UP);
      n.speech = text;
      n.speechT = 4;
      s.stats.greeted++;
      s.events.push({ type: 'speech', who: 'npc', id: n.id, text });
      say(s, `すれ違った登山者「${text}」`, 'info');
      p.mental = Math.min(100, p.mental + 1.5);
    }
    if (n.wait > 0) n.wait -= dt;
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
    n.y = heightAt(t, n.x, n.z);
    if (n.s < 0 || n.s > n.len || dP > 1600) s.npcs.splice(i, 1);
  }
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

export function spawnNpc(s: GameState, opts: { ahead?: number; toward?: boolean } = {}) {
  const ar = pathAround(s);
  if (!ar) return;
  const { pts, i } = ar;
  // 前後 1.5 km だけ切り出す
  const a = Math.max(0, i - 300), b = Math.min(pts.length - 1, i + 300);
  const path = pts.slice(a, b + 1).map((q) => ({ x: q.x, z: q.z, y: q.y }));
  if (path.length < 10) return;
  const cum = new Float32Array(path.length);
  for (let k = 1; k < path.length; k++) cum[k] = cum[k - 1] + Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
  const len = cum[cum.length - 1];
  const here = cum[i - a];
  const toward = opts.toward ?? chance(s.rng, 0.75);
  const off = opts.ahead ?? (chance(s.rng, 0.8) ? range(s.rng, 220, 650) : -range(s.rng, 150, 400));
  const s0 = clamp(here + off, 5, len - 5);
  // 前から来る人はこちらへ向かい、後ろから来る人は追い越していく
  const dir: 1 | -1 = off > 0 ? (toward ? -1 : 1) : 1;
  const kind: Npc['kind'] = chance(s.rng, 0.06) ? 'runner' : chance(s.rng, 0.08) ? 'guide' : 'hiker';
  const size = kind === 'runner' ? 1 : chance(s.rng, 0.35) ? 2 + Math.floor(s.rng() * 3) : 1;
  const v = kind === 'runner' ? range(s.rng, 1.8, 2.6) : range(s.rng, 0.75, 1.15);
  for (let k = 0; k < size; k++) {
    const sp = clamp(s0 - dir * k * 3.4, 0, len);
    const n = {
      id: s.nextId++, x: 0, z: 0, y: 0, heading: 0, path, s: sp, len, dir, v, aside: 0, greeted: false, wait: 0,
      look: Math.floor(s.rng() * 1000), party: size, kind: k === 0 ? kind : 'hiker', speech: null, speechT: 0, cum,
    } as Npc & { cum: Float32Array };
    const q = pointAt(n, sp);
    n.x = q.x; n.z = q.z; n.y = q.y;
    s.npcs.push(n);
  }
}

// ---------------------------------------------------------------- 動物

export const ANIMAL_NAME: Record<Animal['kind'], string> = { raicho: 'ライチョウ', kamoshika: 'ニホンカモシカ', bear: 'ツキノワグマ', saru: 'ニホンザル' };

export function stepAnimals(s: GameState, dt: number) {
  const p = s.player, t = s.terrain;
  const g = groundAt(t, p.x, p.z);
  const dayF = s.light > 0.3 ? 1 : 0.3;
  const per = dt / 3600;
  if (s.animals.length < 3) {
    const fogBoost = s.weather.kind === 'fog' || s.weather.kind === 'cloudy' ? 2 : 1;
    if (p.y > 2350 && (g.surf === S.HAIMATSU || g.surf === S.MEADOW || g.surf === S.SCREE || g.surf === S.TRAIL) && chance(s.rng, per * 0.5 * fogBoost * dayF)) spawnAnimal(s, 'raicho');
    else if (p.y > 1500 && p.y < 2700 && chance(s.rng, per * 0.12 * dayF)) spawnAnimal(s, 'kamoshika');
    else if (p.y < 2200 && g.surf !== S.SNOW && s.season.id !== 'winter' && chance(s.rng, per * 0.05 * (has(s.gear, 'bell') ? 0.25 : 1) * s.hazardLevel)) spawnAnimal(s, 'bear');
    else if (p.y < 1700 && p.z > 14500 && chance(s.rng, per * 0.5 * dayF)) spawnAnimal(s, 'saru');
  }
  for (let i = s.animals.length - 1; i >= 0; i--) {
    const a = s.animals[i];
    a.t += dt;
    const d = Math.hypot(a.x - p.x, a.z - p.z);
    if (!a.seen && d < 45) {
      a.seen = true;
      const first = !s.stats.animals.includes(ANIMAL_NAME[a.kind]);
      if (first) s.stats.animals.push(ANIMAL_NAME[a.kind]);
      if (!first && a.kind !== 'bear') { if (chance(s.rng, 0.3)) say(s, `また${ANIMAL_NAME[a.kind]}に会えた`, 'info'); }
      else if (a.kind === 'raicho') { say(s, 'ライチョウだ！ ハイマツの近くをゆっくり歩いている（国の特別天然記念物）', 'good', 2.5); p.mental = Math.min(100, p.mental + 6); }
      else if (a.kind === 'kamoshika') { say(s, 'ニホンカモシカがこちらをじっと見ている', 'good', 2); p.mental = Math.min(100, p.mental + 4); }
      else if (a.kind === 'saru') say(s, 'ニホンザルの群れ。食べ物を見せないように', 'info', 2);
      else { say(s, 'ツキノワグマだ！ 背中を見せず、ゆっくり後ずさりして離れよう', 'danger', 3.5); p.mental -= 15; }
    }
    // クマ：近すぎて、鈴もなく、驚かせると襲ってくることがある
    if (a.kind === 'bear' && d < 10 && a.life > 0 && chance(s.rng, dt * (has(s.gear, 'bell') ? 0.002 : 0.012))) {
      p.hp -= 22;
      p.bleeding = Math.max(p.bleeding, 0.03);
      p.mental -= 20;
      s.events.push({ type: 'hit', dmg: 22, head: false });
      say(s, 'クマに襲われた！ 腕をかまれた（出血）', 'danger', 3);
      a.life = 0;
    }
    // 動き：ゆっくり歩き回る。クマは人から離れていく
    if (a.kind === 'bear' && a.t > 8) { const ux = (a.x - p.x) / (d || 1), uz = (a.z - p.z) / (d || 1); a.vx = ux * 1.6; a.vz = uz * 1.6; }
    else if (chance(s.rng, dt * 0.2)) { const ang = s.rng() * Math.PI * 2, sp = a.kind === 'raicho' ? 0.25 : 0.5; a.vx = Math.sin(ang) * sp; a.vz = Math.cos(ang) * sp; }
    a.x += a.vx * dt; a.z += a.vz * dt;
    a.y = heightAt(t, a.x, a.z);
    if (Math.hypot(a.vx, a.vz) > 0.01) a.heading = Math.atan2(a.vx, a.vz);
    if (a.t > a.life || d > 300) s.animals.splice(i, 1);
  }
}

export function spawnAnimal(s: GameState, kind: Animal['kind']) {
  const p = s.player;
  const ang = s.rng() * Math.PI * 2, d = kind === 'bear' ? range(s.rng, 18, 30) : range(s.rng, 10, 28);
  const x = p.x + Math.sin(ang) * d, z = p.z + Math.cos(ang) * d;
  const n = kind === 'saru' ? 4 : kind === 'raicho' && chance(s.rng, 0.4) ? 2 : 1;
  for (let k = 0; k < n; k++) {
    s.animals.push({
      id: s.nextId++, kind, x: x + k * 1.5, z: z + k * 1.1, y: heightAt(s.terrain, x, z), heading: s.rng() * 6.28, vx: 0, vz: 0, t: 0,
      life: kind === 'bear' ? 60 : range(s.rng, 150, 360), seen: false,
    });
  }
}

export type { Terrain };
