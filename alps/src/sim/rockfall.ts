// 地震と落石。石は球として、地形（高さの格子）・岩陰の大岩・小屋・プレイヤーとぶつかる
import { snowRoute } from './stdtime.ts';
import { clamp } from './noise.ts';
import { range, chance } from './rng.ts';
import { signalOf } from './app.ts';
import {
  gradAt, heightAt, normalAt, slopeAt, inField, nearestTrail, digCrater, surfaceAt, sheltersNear, hutsNear, hutLocal, trailDistAt, groundAt, S,
  type Trail,
} from './terrain.ts';
import { findPath, chaikin, resample } from './pathfind.ts';
import { nearestNode, shortestNodes, routeFromNodes } from './route.ts';
import { has } from './gear.ts';
import { say } from './log.ts';
import { triggerSlip } from './hazards.ts';
import type { GameState, Quake, Rock } from './state.ts';
import { markIncident } from './incident.ts';

const G = 9.81;
const ROCK_DENSITY = 2600;
const MAX_ROCKS = 160;

export const shindoLabel = (i: number) =>
  i < 4.5 ? '4' : i < 5.0 ? '5弱' : i < 5.5 ? '5強' : i < 6.0 ? '6弱' : i < 6.5 ? '6強' : '7';

/** 地震を起こす（intensity は震度の数値。省略すると 4.5〜6.6 のどれか） */
export function startQuake(s: GameState, intensity?: number) {
  if (s.quake) return;
  const I = intensity ?? range(s.rng, 4.6, 6.6);
  const p = s.player;
  const phone = has(s.gear, 'phone') && p.phone > 0 && signalOf(s) > 0.3;
  const q: Quake = {
    t: 0,
    warn: phone ? 3.5 : 0.7,
    dur: 8 + (I - 4) * 5,
    intensity: I,
    label: shindoLabel(I),
    aimed: Math.round((I - 4) * 5),
    ambient: Math.round((I - 4) * 12),
    spawnT: 0,
    collapsed: false,
  };
  s.quake = q;
  if (phone) say(s, '緊急地震速報！ 強い揺れに警戒（しゃがむ・岩陰へ）', 'danger', 3);
  else say(s, 'ゴゴゴ…地鳴りがする', 'warn', 1.5);
}

/** 揺れの強さ 0〜1 */
export function shakeAmp(q: Quake | null): number {
  if (!q) return 0;
  const u = q.t - q.warn;
  if (u < 0) return 0;
  const env = u < 1.2 ? u / 1.2 : u > q.dur * 0.6 ? clamp(1 - (u - q.dur * 0.6) / (q.dur * 0.4), 0, 1) : 1;
  return clamp((q.intensity - 3.5) / 3, 0.2, 1) * env;
}

export function quakeStep(s: GameState, dt: number) {
  const q = s.quake;
  if (!q) return;
  const before = q.t;
  q.t += dt;
  const p = s.player;
  if (before < q.warn && q.t >= q.warn) {
    say(s, `地震！ 震度${q.label}`, 'danger', 2.5);
    p.mental -= q.intensity * 2.5;
  }
  const u = q.t - q.warn;
  if (u >= 0 && u < q.dur * 0.65) {
    // 揺れているあいだに少しずつ落とす
    q.spawnT -= dt;
    if (q.spawnT <= 0) {
      q.spawnT = range(s.rng, 0.25, 0.7);
      if (q.aimed > 0) {
        const src = pickSources(s, 1)[0];
        if (src) spawnRock(s, src.x, src.z, rockRadius(s));
        q.aimed--;
      }
      for (let k = 0; k < 2 && q.ambient > 0; k++) {
        const a = ambientSource(s);
        if (a) spawnRock(s, a.x, a.z, rockRadius(s) * 1.4);
        q.ambient--;
      }
    }
  }
  clingStep(s, q, dt);
  if (u > q.dur) {
    if (q.grip !== undefined && q.grip > 0) say(s, '揺れがおさまった。手足を一つずつ確かめて、ゆっくり動き出そう', 'info');
    q.clinging = false;
    if (!q.collapsed && q.intensity >= 5.0) collapseAhead(s);
    q.collapsed = true;
    say(s, '揺れがおさまった', 'info');
    s.quake = null;
    markIncident(s);
  }
}

/** ハシゴ・鎖場の途中で揺れたら、しがみついて耐える。握力（スタミナ）が尽きると手が離れて落ちる。
 *  槍の穂先では、上の岩場から小石がぱらぱら落ちてくる */
function clingStep(s: GameState, q: Quake, dt: number) {
  const p = s.player, t = s.terrain;
  const amp = shakeAmp(q);
  const g = groundAt(t, p.x, p.z);
  const onHold = p.mode === 'walk' && (g.ladder || g.chain);
  if (amp > 0.12 && onHold && (q.grip ?? 100) > 0) {
    if (q.grip === undefined) {
      q.grip = 100;
      say(s, g.ladder ? 'ハシゴにしがみつく！ 揺れがおさまるまで耐えよう' : g.surf === S.ROCK ? '岩にしがみつく！ 揺れがおさまるまで耐えよう' : '鎖と岩にしがみつく！ 揺れがおさまるまで耐えよう', 'danger', 2);
    }
    q.clinging = true;
    const sk = p.fit.skills ?? [];
    // 疲れ・シャリバテ・冬の素手は早く尽きる。慎重に（三点で）しがみつくと長くもつ
    const k = (3.4 + 3.2 * (p.fatigue / 100) + (p.energy < 200 ? 1.5 : 0))
      * (p.careful ? 0.75 : 1)
      * (sk.includes('gorilla') ? 0.35 : sk.includes('bear') ? 0.6 : sk.includes('kid') ? 1.2 : 1)
      * (s.season.id === 'winter' && !has(s.gear, 'gloves') ? 1.4 : 1);
    const before = q.grip;
    q.grip = Math.max(0, q.grip - amp * k * dt);
    p.breath = Math.min(100, p.breath + amp * 2.5 * dt);
    if (before >= 40 && q.grip < 40) say(s, '腕がしびれてきた… もう少し！', 'warn');
    if (before >= 15 && q.grip < 15) say(s, 'もう限界…！', 'danger');
    if (q.grip <= 0) {
      q.grip = -1;
      q.clinging = false;
      triggerSlip(s, '揺れに耐えきれず手が離れた');
      markIncident(s);
    }
  } else {
    q.clinging = false;
    if (q.grip !== undefined && q.grip > 0) q.grip = Math.min(100, q.grip + 5 * dt);
  }
  // 穂先：上から小石
  const Y = t.yari;
  if (Y && amp > 0.15 && Math.hypot(p.x - Y.x, p.z - Y.z) < 90 && p.y > 3095) {
    q.pebT = (q.pebT ?? 0) - dt;
    if (q.pebT <= 0) {
      q.pebT = range(s.rng, 0.45, 1.1) / amp;
      const [gx, gz] = gradAt(t, p.x, p.z);
      const gl = Math.hypot(gx, gz) || 1;
      for (let i = 0; i < 6; i++) {
        // 頂上直下でも落ちてくるように、すぐ上（2 m 先）から探す
        const d = range(s.rng, 2, 18), side = range(s.rng, -2.5, 2.5);
        const x = p.x + (gx / gl) * d - (gz / gl) * side, z = p.z + (gz / gl) * d + (gx / gl) * side;
        if (heightAt(t, x, z) < p.y + 1.5) continue;
        spawnRock(s, x, z, range(s.rng, 0.025, 0.08), 0.8);
        if (!q.pebSaid) { q.pebSaid = true; say(s, '上から小石がぱらぱら落ちてくる！ ヘルメットが頼り', 'warn'); }
        break;
      }
    }
  }
}

/**
 * 自然の落石の起きやすさ（1 時間あたり。必携・推奨の岩場だけ）。雪解けの春、凍ったり解けたりする気温、雨のあとに増える（指示書 14-4）。
 * 倍率はゲームの値
 */
export function fallRate(o: { level: number; season: string; airC: number; soak: number }): number {
  if (o.level <= 0) return 0;
  const base = o.level === 2 ? 0.05 : 0.025;
  return base * (o.season === 'spring' ? 2.5 : o.season === 'winter' ? 0.5 : 1) * (Math.abs(o.airC) < 3 ? 1.5 : 1) * (1 + 2 * o.soak);
}

/** 自然の落石：上から「ラク！」の声や音がして、2 秒あまりあとに小さな石が落ちてくる（13-3） */
export function naturalFall(s: GameState, dt: number, busy: boolean) {
  if (s.fallT > 0) {
    s.fallT -= dt;
    if (s.fallT > 0) return;
    for (const q of pickSources(s, 1 + Math.floor(s.rng() * 2))) spawnRock(s, q.x, q.z, range(s.rng, 0.04, 0.11));
    return;
  }
  if (busy || s.quake || s.sandbox || s.hazardLevel <= 0 || !s.zone || s.player.mode !== 'walk' || s.inside) return;
  const lv = s.hazardLevel;
  if (!chance(s.rng, 1 - Math.exp(-fallRate({ level: s.zone.level, season: s.season.id, airC: s.env.airC, soak: s.soak }) * lv * (dt / 3600)))) return;
  s.fallT = 2.2;
  const above = s.npcs.some((n) => Math.hypot(n.x - s.player.x, n.z - s.player.z) < 120 && heightAt(s.terrain, n.x, n.z) > s.player.y + 5);
  say(s, `${above ? '上の人の「ラク！」の声。' : 'カラカラと石の音。'}落石に注意、岩かげに寄って頭を守ろう`, 'danger', 2.5);
}

function rockRadius(s: GameState): number {
  const u = s.rng();
  if (u < 0.6) return range(s.rng, 0.05, 0.12);
  if (u < 0.9) return range(s.rng, 0.12, 0.25);
  return range(s.rng, 0.25, 0.6);
}

/** プレイヤーの上の斜面で、落ちる向きがプレイヤーへ向いている場所を選ぶ */
export function pickSources(s: GameState, n: number): { x: number; z: number }[] {
  const p = s.player, t = s.terrain;
  const cand: { x: number; z: number; score: number }[] = [];
  for (const minDrop of [15, 5]) {
    for (let i = 0; i < 90; i++) {
      const a = s.rng() * Math.PI * 2, d = range(s.rng, 20, 170);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!inField(t, x, z, 4)) continue;
      const y = heightAt(t, x, z);
      if (y - p.y < minDrop) continue;
      const [gx, gz] = gradAt(t, x, z);
      const g = Math.hypot(gx, gz);
      if (g < 0.5) continue;
      const tx = (p.x - x) / d, tz = (p.z - z) / d;
      const align = (-gx * tx - gz * tz) / g;
      if (align < 0.35) continue;
      cand.push({ x, z, score: align * (0.5 + s.rng()) });
    }
    if (cand.length >= n) break;
  }
  cand.sort((a, b) => b.score - a.score);
  return cand.slice(0, n);
}

/** 周りの急斜面のどこか（見た目の落石） */
function ambientSource(s: GameState) {
  const p = s.player, t = s.terrain;
  for (let i = 0; i < 30; i++) {
    const a = s.rng() * Math.PI * 2, d = range(s.rng, 40, 380);
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (!inField(t, x, z, 4)) continue;
    if (slopeAt(t, x, z) > 0.9) return { x, z };
  }
  return null;
}

export function spawnRock(s: GameState, x: number, z: number, r: number, v0 = 1.5): Rock | null {
  if (s.rocks.length >= MAX_ROCKS) {
    // いちばん古い止まった石を消す
    const i = s.rocks.findIndex((k) => k.resting);
    if (i < 0) return null;
    s.rocks.splice(i, 1);
  }
  const t = s.terrain;
  const [gx, gz] = gradAt(t, x, z);
  const g = Math.hypot(gx, gz) || 1;
  const rock: Rock = {
    id: s.nextId++, x, z, y: heightAt(t, x, z) + r + 0.3,
    vx: (-gx / g) * v0 + range(s.rng, -0.5, 0.5), vy: 0, vz: (-gz / g) * v0 + range(s.rng, -0.5, 0.5),
    r, mass: ROCK_DENSITY * (4 / 3) * Math.PI * r ** 3,
    still: 0, resting: false, age: 0, hit: false, nearMiss: false, rx: 0, rz: 0,
  };
  s.rocks.push(rock);
  return rock;
}

/** プレイヤーの体（縦の線分＋半径）。しゃがむ・滑落中は低い */
export function playerBody(s: GameState) {
  const p = s.player;
  const h = p.mode === 'slide' || p.mode === 'down' ? 0.55 : p.mode === 'bivouac' || p.mode === 'rest' ? 0.95 : p.careful ? 1.05 : 1.7;
  return { x: p.x, z: p.z, y0: p.y + 0.3, y1: p.y + h - 0.25, height: h, r: 0.35 };
}

/** 石が人に当たったときのダメージ（体力）。頭ならヘルメットで大きく減る */
export function rockDamage(mass: number, relSpeed: number, head: boolean, helmet: boolean, protect = 0.35): number {
  const E = 0.5 * mass * relSpeed * relSpeed;
  let dmg = 0.75 * Math.sqrt(E);
  if (head) dmg *= helmet ? 1.6 * protect : 1.6;
  return dmg;
}

export function rocksStep(s: GameState, dt: number) {
  const t = s.terrain;
  const sub = 4, h = dt / sub;
  const body = playerBody(s);
  // 持っているだけでは守れない。かぶっているときだけ
  const helmet = s.player.helmetOn && has(s.gear, 'helmet');
  const protect = s.look?.helmetProtect ?? 0.35;
  if (!s.rocks.length) return;
  const shelters = sheltersNear(t, s.player.x, s.player.z, 500);
  const huts = hutsNear(t, s.player.x, s.player.z, 500);
  for (let k = 0; k < sub; k++) {
    for (const r of s.rocks) {
      if (r.resting) continue;
      r.vy -= G * h;
      r.x += r.vx * h; r.y += r.vy * h; r.z += r.vz * h;
      // 地面
      const ground = heightAt(t, r.x, r.z);
      if (r.y - r.r < ground) {
        r.y = ground + r.r;
        const [nx, ny, nz] = normalAt(t, r.x, r.z);
        const vn = r.vx * nx + r.vy * ny + r.vz * nz;
        if (vn < 0) {
          const surf = surfaceAt(t, r.x, r.z);
          const e = surf === S.SCREE || surf === S.SNOW || surf === S.FOREST ? 0.2 : 0.35;
          r.vx -= (1 + e) * vn * nx; r.vy -= (1 + e) * vn * ny; r.vz -= (1 + e) * vn * nz;
          // 面に沿った成分は少し減り、でこぼこで横へはじかれる
          const fr = surf === S.FOREST || surf === S.HAIMATSU ? 0.12 : 0.04;
          r.vx *= 1 - fr; r.vz *= 1 - fr;
          const kick = Math.min(4, -vn) * 0.35;
          r.vx += range(s.rng, -kick, kick); r.vz += range(s.rng, -kick, kick);
        }
      }
      // 岩陰の大岩
      for (const b of shelters) {
        const dx = r.x - b.x, dy = r.y - b.y, dz = r.z - b.z;
        const d = Math.hypot(dx, dy, dz), m = r.r + b.r;
        if (d < m && d > 1e-4) {
          const nx = dx / d, ny = dy / d, nz = dz / d;
          r.x = b.x + nx * m; r.y = b.y + ny * m; r.z = b.z + nz * m;
          const vn = r.vx * nx + r.vy * ny + r.vz * nz;
          if (vn < 0) { r.vx -= 1.4 * vn * nx; r.vy -= 1.4 * vn * ny; r.vz -= 1.4 * vn * nz; }
        }
      }
      // 小屋
      for (const hb of huts) {
        if (r.y - r.r > hb.yTop + hb.height) continue;
        const [u, v] = hutLocal(hb, r.x, r.z);
        if (Math.abs(u) < hb.hw + r.r && Math.abs(v) < hb.hd + r.r) {
          // 壁で跳ね返る（速さを落として来た向きへ戻す）
          r.vx *= -0.3; r.vz *= -0.3;
          r.x -= r.vx * h * 2; r.z -= r.vz * h * 2;
        }
      }
      // プレイヤー
      if (!r.hit && s.player.mode !== 'dead') {
        const cy = clamp(r.y, body.y0, body.y1);
        const dx = r.x - body.x, dy = r.y - cy, dz = r.z - body.z;
        const d = Math.hypot(dx, dy, dz);
        const sp = Math.hypot(r.vx, r.vy, r.vz);
        if (d < r.r + body.r && sp > 1.5) {
          r.hit = true;
          const head = cy - s.player.y > body.height - 0.45;
          const dmg = rockDamage(r.mass, sp, head, helmet, protect);
          applyRockHit(s, dmg, head, helmet, r);
          r.vx *= -0.25; r.vz *= -0.25; r.vy = Math.abs(r.vy) * 0.3;
        } else if (!r.nearMiss && d < 3 && sp > 6) {
          r.nearMiss = true;
          s.player.mental -= 3;
          say(s, 'すぐ横を石がかすめた！', 'warn');
        }
      }
    }
  }
  // 止まった石・場外の石
  for (let i = s.rocks.length - 1; i >= 0; i--) {
    const r = s.rocks[i];
    r.age += dt;
    const sp = Math.hypot(r.vx, r.vy, r.vz);
    if (!r.resting) {
      r.rx += (r.vz / Math.max(r.r, 0.05)) * dt;
      r.rz -= (r.vx / Math.max(r.r, 0.05)) * dt;
      r.still = sp < 0.6 ? r.still + dt : 0;
      if (r.still > 1.2) { r.resting = true; r.vx = r.vy = r.vz = 0; }
    }
    if (!inField(t, r.x, r.z, 1) || (r.resting && r.age > 45) || r.age > 90) s.rocks.splice(i, 1);
  }
}

function applyRockHit(s: GameState, dmg: number, head: boolean, helmet: boolean, r: Rock) {
  const p = s.player;
  p.hp -= dmg;
  p.mental -= 6 + dmg * 0.2;
  s.stats.rockHits++;
  markIncident(s);
  s.events.push({ type: 'hit', dmg, head });
  const size = r.r < 0.12 ? 'こぶし大' : r.r < 0.25 ? '頭ほど' : '大きな';
  const where = head ? (helmet ? '頭（ヘルメットが守った）' : '頭') : '体';
  say(s, `落石が${where}に当たった！ ${size}の石（体力 -${dmg.toFixed(0)}）`, 'danger', 2.2);
  if (dmg > 18 && p.bleeding < 0.03 && chance(s.rng, 0.5)) { p.bleeding = 0.04; say(s, '出血している', 'danger'); }
  if (!head && dmg > 30 && p.fracture === 0 && chance(s.rng, 0.4)) { p.fracture = 1; say(s, '足を骨折した', 'danger'); }
  // 当たった勢いで足を滑らせることがある
  if (dmg > 12 && p.mode === 'walk' && chance(s.rng, clamp(dmg / 60, 0, 0.6))) triggerSlip(s, '落石に当たってよろめいた');
}

// ---------------------------------------------------------------- 崩落と迂回

/** 揺れのあと、進む先の登山道の一部が崩れて通れなくなる */
export function collapseAhead(s: GameState) {
  const p = s.player, t = s.terrain;
  const hit = nearestTrail(t, p.x, p.z);
  const tr = hit.trail;
  const s0 = hit.pt.s;
  // 先 60〜220m のうち、急な所・岩場を選びやすくする
  let best: { i: number; score: number } | null = null;
  for (let i = 0; i < tr.pts.length; i++) {
    const q = tr.pts[i];
    const ahead = q.s - s0;
    if (ahead < 60 || ahead > 220 || q.s > tr.length - 25 || q.s < 20) continue;
    const score = (q.chain ? 2 : 1) * (0.5 + Math.abs(q.grade)) * (0.6 + s.rng());
    if (!best || score > best.score) best = { i, score };
  }
  if (!best) {
    say(s, '揺れで道の先が少し崩れたが、通れそうだ', 'info');
    return;
  }
  const q = tr.pts[best.i];
  const r = 9;
  digCrater(t, q.x, q.z, r + 3, 7);
  s.collapses.push({ x: q.x, z: q.z, r, trailId: tr.id });
  s.events.push({ type: 'terrain' });
  say(s, `崩落！ ${tr.name}の先（約 ${Math.round(q.s - s0)}m）が崩れて通れない`, 'danger', 3.5);
  planDetour(s, tr, best.i);
}

/** 崩落箇所を避ける迂回ルートを探す：道のない斜面を回り込む案と、別の登山道を使う案 */
export function planDetour(s: GameState, tr: Trail, ci: number) {
  const t = s.terrain;
  const c = tr.pts[ci];
  const before = tr.pts.slice(0, ci).reverse().find((q) => c.s - q.s > 28);
  const after = tr.pts.slice(ci).find((q) => q.s - c.s > 28);
  s.detour = null;
  if (before && after) {
    // 崩落のまわり 240 m 四方を 3 m の格子にして、斜面を回り込む道を探す
    const cell = 3, n = 81, x0 = c.x - 120, z0 = c.z - 120;
    const h = new Float32Array(n * n), slope = new Float32Array(n * n), trailDist = new Float32Array(n * n);
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell, i = iz * n + ix;
      h[i] = heightAt(t, x, z);
      slope[i] = slopeAt(t, x, z);
      trailDist[i] = trailDistAt(t, x, z);
    }
    const block = (ix: number, iz: number) => s.collapses.some((k) => Math.hypot(x0 + ix * cell - k.x, z0 + iz * cell - k.z) < k.r + 3);
    const path = findPath({ nx: n, nz: n, cell, h, slope, trailDist }, [before.x - x0, before.z - z0], [after.x - x0, after.z - z0], {
      maxGrade: 1.1, comfortGrade: 0.6, blocked: block, offTrail: 1.2, maxExpand: 6000,
    });
    if (path) {
      const pts = resample(chaikin(path, 2), 3).map(([x, z]) => ({ x: x + x0, z: z + z0, y: heightAt(t, x + x0, z + z0) + 0.3 }));
      s.detour = pts;
      const L = pts.reduce((a, q, i) => (i ? a + Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0);
      say(s, `迂回ルート案（オレンジの破線、約 ${Math.round(L)} m）。道のない斜面は滑りやすい`, 'info', 2.5);
    }
  }
  // 登山道を使った遠回り（目的地までの経路を引き直す）
  if (s.route) {
    const goal = s.route.pts[s.route.pts.length - 1];
    const from = nearestNode(t, s.player.x, s.player.z);
    const blocked = (k: number) => s.collapses.some((q) => Math.hypot(t.graph.x[k] - q.x, t.graph.z[k] - q.z) < q.r + 2);
    const nodes = shortestNodes(t, from, goal.node, blocked);
    if (nodes && nodes.length > 1) {
      const last = s.route.stops[s.route.stops.length - 1];
      const r = snowRoute(t, routeFromNodes(t, nodes, [s.route.stops[0], last], [0, nodes.length - 1]), s.season);
      s.route = r;
      s.lost.astray = null;
      s.routeIdx = 0;
      say(s, `登山道を使う別のルートに切り替えた（${last.name}まで ${(r.length / 1000).toFixed(1)} km）`, 'info', 3);
    } else if (!s.detour) {
      say(s, '迂回できる道が見つからない。引き返して別のルートを考えよう', 'warn', 3);
    }
  } else if (!s.detour) say(s, '迂回できそうな斜面が見つからない。引き返して別のルートを考えよう', 'warn', 3);
}

export function blockedByCollapse(s: GameState, x: number, z: number): boolean {
  return s.collapses.some((k) => Math.hypot(x - k.x, z - k.z) < k.r);
}
