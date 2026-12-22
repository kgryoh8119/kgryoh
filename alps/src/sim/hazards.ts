// 足を滑らせる（転倒・滑落）、滑落中の物理、滑落停止のタイミング操作（QTE）
import { clamp } from './noise.ts';
import { range, chance } from './rng.ts';
import { S, SURFACES, gradAt, heightAt, groundAt, surfaceAt, trailDistAt, inField, type SurfaceId } from './terrain.ts';
import { has } from './gear.ts';
import { say } from './log.ts';
import type { GameState, Qte, Slide } from './state.ts';
import { breakBone, offLanding } from './offcourse.ts';

const G = 9.81;
const DEG = 57.2958;

export interface SlipFactors {
  surf: SurfaceId;
  /** 足もとの最大傾斜（tan） */
  slope: number;
  /** 疲れ・息切れ 0〜1 */
  tired: number;
  packKg: number;
  wind: number;
  exposure: number;
  wet: boolean;
  moving: boolean;
  hurry: boolean;
  careful: boolean;
  /** 地震の揺れ 0〜1 */
  shake: number;
  fracture: 0 | 1 | 2;
  mental: number;
  /** 暗さ 0（昼）〜1（夜）。ヘッドランプで軽くなる */
  dark: number;
  /** 雪の上でアイゼンなし（凍っている季節） */
  icyNoCrampons: boolean;
  poles: boolean;
  /** ハプニングの多さの倍率 */
  level: number;
}

/** 足を滑らせる危険度（1 秒あたりの起こりやすさ） */
export function slipRate(f: SlipFactors): number {
  const base = SURFACES[f.surf].slip;
  const deg = Math.atan(f.slope) * DEG;
  const fSlope = clamp(Math.exp((deg - 25) / 8), 0.3, 40);
  const tired = clamp((f.tired - 0.55) / 0.45, 0, 1);
  const fSt = 1 + 3 * tired * tired;
  const fKg = 1 + Math.max(0, f.packKg - 10) * 0.06;
  const fWind = 1 + (f.wind / 11) ** 2 * f.exposure;
  const rough = f.surf === S.ROCK || f.surf === S.CHAIN || f.surf === S.SCREE || f.surf === S.TRAIL;
  const fWet = f.wet && rough ? 1.8 : 1;
  const fMove = f.moving ? (f.hurry ? 2.6 : f.careful ? 0.35 : 1) : f.careful ? 0.03 : 0.1;
  const fShake = 1 + 7 * f.shake * (f.careful ? 0.4 : 1);
  const fInj = f.fracture === 1 ? 2 : f.fracture === 2 ? 1.3 : 1;
  const fMental = f.mental < 25 ? 1.5 : 1;
  const fDark = 1 + 3 * f.dark;
  const fIce = f.icyNoCrampons ? 6 : 1;
  const fPole = f.poles ? 0.8 : 1;
  // 実時間（ゲーム内の 1 秒）に合わせて小さくしてある
  return 0.15 * f.level * base * fSlope * fSt * fKg * fWind * fWet * fMove * fShake * fInj * fMental * fDark * fIce * fPole;
}

/** 転倒だけで済むか、滑り落ちるかの境目（約 28°） */
export const SLIDE_MIN_SLOPE = Math.tan(28 / DEG);

/**
 * 急な所で足を滑らせたとき、谷側へ滑り落ちる割合（残りは、道の上で転ぶ・手で止まる）。値はゲームの推定で、
 * 大勢を歩かせたときの事故の割合（scripts/accidents.mts）を遭難統計と見比べて決めた
 */
export function slideShare(s: GameState, slope: number): number {
  const p = s.player, g = groundAt(s.terrain, p.x, p.z), over = Math.max(0, Math.atan(slope) * DEG - 28);
  if (!g.onTrail) return 1;
  // 急な斜面を横切る登山道でも、足もとは平らに踏まれている
  if (g.surf === S.TRAIL) return clamp(0.08 + over / 90, 0.08, 0.4);
  // 雪の上のトレース：アイゼンとピッケルがあれば、足場に残ることが多い
  if (g.surf === S.SNOW) return clamp((has(s.gear, 'crampons') && has(s.gear, 'axe') ? 0.15 : 0.45) + over / 45, 0, 1);
  // 鎖場・岩場：鎖や岩をつかんでいる手で止まる。慎重（三点支持）なら、たいてい止まる。疲れ・骨折・急ぎ足だと手が離れる
  if (g.chain) return clamp((p.careful ? 0.12 : 0.35) + over / 200 + (p.fatigue > 80 ? 0.2 : 0) + (p.pace === 'fast' ? 0.15 : 0) + (p.fracture ? 0.3 : 0) + (s.quake ? 0.3 : 0), 0, 0.9);
  return 1;
}

/** 足を滑らせた。緩い所なら転倒、急な所なら滑落が始まる */
export function triggerSlip(s: GameState, cause: string) {
  const p = s.player;
  if (p.mode !== 'walk' && p.mode !== 'bivouac' && p.mode !== 'treat' && p.mode !== 'rest') return;
  s.stats.slips++;
  const [gx, gz] = gradAt(s.terrain, p.x, p.z);
  const slope = Math.hypot(gx, gz);
  if (slope < SLIDE_MIN_SLOPE || (p.mode === 'walk' && !chance(s.rng, slideShare(s, slope)))) {
    const dmg = range(s.rng, 2, 6);
    p.hp -= dmg;
    p.mental -= 4;
    p.mode = 'down';
    p.modeT = 1.2;
    // 転倒でも骨折する（統計の「転倒」は、滑落と同じくらい多い）
    if (p.fracture === 0 && chance(s.rng, 0.02)) {
      p.fracture = 1;
      say(s, `${cause}：転倒して、${breakBone(s)}`, 'danger', 4);
    } else if (chance(s.rng, 0.08)) {
      p.bleeding = Math.max(p.bleeding, 0.008);
      say(s, `${cause}：転倒して手を切った（軽い出血）`, 'warn', 2.5);
    } else say(s, `${cause}：転倒した（体力 -${dmg.toFixed(0)}）`, 'warn', 2);
    return;
  }
  startSlide(s, cause);
}

/** テスト用：足を踏み外し、いちばん深く落ちている側の斜面へ滑り落ちる */
export function forceFall(s: GameState, cause: string) {
  const p = s.player, t = s.terrain;
  if (p.mode !== 'walk' && p.mode !== 'bivouac' && p.mode !== 'rest') return;
  let best = { a: 0, drop: -Infinity };
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const drop = p.y - heightAt(t, p.x + Math.sin(a) * 10, p.z + Math.cos(a) * 10);
    if (drop > best.drop) best = { a, drop };
  }
  const dx = Math.sin(best.a), dz = Math.cos(best.a);
  s.stats.slips++;
  p.mode = 'walk';
  p.x = clamp(p.x + dx * 1.5, 3, t.width - 3);
  p.z = clamp(p.z + dz * 1.5, 3, t.depth - 3);
  p.y = heightAt(t, p.x, p.z);
  startSlide(s, cause);
  p.slide!.vx = dx * 3.5;
  p.slide!.vz = dz * 3.5;
}

/** 滑落停止の練習：ゆっくり滑り出し、けがはしない。止めるか 10 秒たつと元の場所に戻る */
export function startDrill(s: GameState) {
  const p = s.player;
  if (p.mode !== 'walk' && p.mode !== 'bivouac' && p.mode !== 'rest') return;
  const [gx, gz] = gradAt(s.terrain, p.x, p.z);
  const g = Math.hypot(gx, gz);
  const dx = g > 1e-3 ? -gx / g : Math.sin(p.heading), dz = g > 1e-3 ? -gz / g : Math.cos(p.heading);
  const tool: Qte['tool'] = has(s.gear, 'axe') ? 'axe' : 'hand';
  p.mode = 'slide';
  p.modeT = 0;
  s.auto = false;
  p.slide = {
    vx: dx * 1.4, vz: dz * 1.4, dist: 0, roughDist: 0, maxSpeed: 0, startY: p.y, arrest: 0, impacts: 0, lastSlopeDeg: 0,
    qte: { ...makeQte(s, tool), width: 0.24 }, t: 0,
    drill: { x: p.x, y: p.y, z: p.z, hp: p.hp, mental: p.mental, dx, dz },
  };
  say(s, '（練習）わざと足を滑らせた：針が緑の幅に入ったら「止める」！', 'warn', 2.5);
}

function drillStep(s: GameState, dt: number): boolean {
  const p = s.player, t = s.terrain, sl = p.slide!, d = sl.drill!, q = sl.qte;
  sl.t += dt;
  q.width = 0.24;
  q.cooldown = Math.max(0, q.cooldown - dt);
  q.needle += q.dir * 1.25 * dt;
  if (q.needle > 1) { q.needle = 2 - q.needle; q.dir = -1; }
  if (q.needle < 0) { q.needle = -q.needle; q.dir = 1; }
  // ゆっくり 5 m ほど滑る（止めようとすると、すぐ止まる）
  const v = sl.arrest > 0 ? 0 : sl.dist < 5 ? 1.4 : 0.3;
  if (sl.arrest > 0) sl.arrest -= dt;
  const nx = clamp(p.x + d.dx * v * dt, 2, t.width - 2), nz = clamp(p.z + d.dz * v * dt, 2, t.depth - 2);
  sl.dist += Math.hypot(nx - p.x, nz - p.z);
  p.x = nx; p.z = nz; p.y = heightAt(t, nx, nz);
  p.speed = v;
  return (q.last === 'ok' && sl.arrest < 1.0) || sl.t > 10;
}

export function startSlide(s: GameState, cause: string) {
  if (s.watch) return; // 「眺める」では事故を起こさない
  const p = s.player;
  const [gx, gz] = gradAt(s.terrain, p.x, p.z);
  const g = Math.hypot(gx, gz) || 1;
  s.stats.slides++;
  p.mode = 'slide';
  p.modeT = 0;
  p.mental -= 12;
  const tool: Qte['tool'] = has(s.gear, 'axe') ? 'axe' : 'hand';
  const slide: Slide = {
    vx: (-gx / g) * 1.8,
    vz: (-gz / g) * 1.8,
    dist: 0,
    roughDist: 0,
    maxSpeed: 0,
    startY: p.y,
    arrest: 0,
    impacts: 0,
    lastSlopeDeg: Math.atan(g) * DEG,
    qte: makeQte(s, tool),
    t: 0,
  };
  p.slide = slide;
  say(s, `${cause}：滑落！ ${tool === 'axe' ? 'ピッケル' : '岩角'}で止めろ（タイミングよく「止める」）`, 'danger', 2.5);
}

function makeQte(s: GameState, tool: Qte['tool']): Qte {
  return { needle: s.rng(), dir: s.rng() < 0.5 ? 1 : -1, center: range(s.rng, 0.2, 0.8), width: 0.2, cooldown: 0.35, tries: 0, tool, last: null, lastT: 0 };
}

/** 滑落停止の窓の幅：道具・地表・スタミナ・メンタル・速さ・けがで変わる */
export function qteWindow(s: GameState): number {
  const p = s.player;
  const sl = p.slide;
  if (!sl) return 0;
  const surf = surfaceAt(s.terrain, p.x, p.z);
  const info = SURFACES[surf];
  const soft = surf === S.SNOW || surf === S.SCREE || surf === S.MEADOW;
  const base = sl.qte.tool === 'axe' ? (soft ? 0.3 : 0.24) : 0.15 * info.grab;
  const speed = Math.hypot(sl.vx, sl.vz);
  const fresh = 1 - Math.max(p.breath, p.fatigue) / 100;
  // ロープで仲間と結び合っていれば、仲間が止めてくれる（止めやすい）
  const rope = has(s.gear, 'rope') && s.party.length > 0 ? 1.6 : 1;
  // 冬に手袋がないと、ピッケルも岩もうまくつかめない
  const bare = s.season.id === 'winter' && !has(s.gear, 'gloves') ? 0.8 : 1;
  const w = base * rope * bare * (0.55 + 0.45 * fresh) * (0.55 + 0.45 * p.mental / 100) / (1 + speed / 11) * (p.fracture === 1 ? (p.broken === 'arm' ? 0.6 : 0.75) : 1)
    * (sl.avalanche ? 0.35 : 1); // 雪崩に流されている間は、ほとんど止められない
  return clamp(w, 0.035, rope > 1 ? 0.6 : 0.5);
}

/** SPACE を押した */
export function pressArrest(s: GameState): 'ok' | 'miss' | 'wait' | 'none' {
  const p = s.player;
  const sl = p.slide;
  if (p.mode !== 'slide' || !sl) return 'none';
  const q = sl.qte;
  if (q.cooldown > 0 || sl.arrest > 0) return 'wait';
  q.tries++;
  q.lastT = s.t;
  if (Math.abs(q.needle - q.center) <= q.width / 2) {
    q.last = 'ok';
    sl.arrest = 1.6;
    say(s, q.tool === 'axe' ? 'ピッケルを打ち込んだ！' : '岩角をつかんだ！', 'good', 1.2);
    return 'ok';
  }
  q.last = 'miss';
  q.cooldown = 0.6;
  q.center = range(s.rng, 0.15, 0.85);
  p.breath = Math.min(100, p.breath + 6);
  p.mental -= 3;
  return 'miss';
}

/** 滑落中の 1 ステップ。止まったら true */
export function slideStep(s: GameState, dt: number): boolean {
  const p = s.player, t = s.terrain;
  const sl = p.slide!;
  if (sl.drill) return drillStep(s, dt);
  sl.t += dt;
  // QTE の針
  const q = sl.qte;
  const speed0 = Math.hypot(sl.vx, sl.vz);
  q.width = qteWindow(s);
  q.cooldown = Math.max(0, q.cooldown - dt);
  const nspeed = 1.0 + speed0 * 0.07;
  q.needle += q.dir * nspeed * dt;
  if (q.needle > 1) { q.needle = 2 - q.needle; q.dir = -1; }
  if (q.needle < 0) { q.needle = -q.needle; q.dir = 1; }

  // 斜面の上の物体の運動：重力の斜面成分と摩擦
  const surf = surfaceAt(t, p.x, p.z);
  const info = SURFACES[surf];
  const [gx, gz] = gradAt(t, p.x, p.z);
  const G2 = gx * gx + gz * gz;
  let mu = info.mu;
  if (sl.arrest > 0) {
    sl.arrest -= dt;
    mu += q.tool === 'axe' ? 1.35 : 0.95 * info.grab;
  }
  const norm = 1 / Math.sqrt(1 + G2);
  let ax = (-G * gx) / (1 + G2), az = (-G * gz) / (1 + G2);
  const sp = Math.hypot(sl.vx, sl.vz);
  const fr = mu * G * norm;
  if (sp > 0.05) {
    const dec = Math.min(fr, sp / dt);
    ax -= (dec * sl.vx) / sp;
    az -= (dec * sl.vz) / sp;
  } else {
    // 止まっている：斜面が摩擦より急なら滑り出す
    const pull = G * Math.sqrt(G2) / (1 + G2);
    if (pull <= fr) { sl.vx = 0; sl.vz = 0; ax = 0; az = 0; }
  }
  sl.vx += ax * dt;
  sl.vz += az * dt;
  // 速さの上限（空気抵抗・体が転がる）
  const sp2 = Math.hypot(sl.vx, sl.vz);
  if (sp2 > 24) { sl.vx *= 24 / sp2; sl.vz *= 24 / sp2; }
  const nx = clamp(p.x + sl.vx * dt, 2, t.width - 2), nz = clamp(p.z + sl.vz * dt, 2, t.depth - 2);
  const ny = heightAt(t, nx, nz);
  const step = Math.hypot(nx - p.x, ny - p.y, nz - p.z);
  sl.dist += step;
  if (info.mu < 0.55 || surf === S.ROCK || surf === S.SCREE || surf === S.CHAIN) sl.roughDist += step;
  const surfSpeed = step / Math.max(dt, 1e-4);
  sl.maxSpeed = Math.max(sl.maxSpeed, surfSpeed);
  // すり傷・打撲：滑った距離と速さに応じて
  const rate = surf === S.SNOW ? 0.05 : surf === S.MEADOW || surf === S.HAIMATSU || surf === S.FOREST ? 0.1 : 0.3;
  p.hp -= step * rate * (1 + surfSpeed / 12);
  // 急な所から緩い所へ叩きつけられた
  const slopeDeg = Math.atan(Math.sqrt(G2)) * DEG;
  if (sl.lastSlopeDeg - slopeDeg > 22 && surfSpeed > 7) {
    const dmg = (surfSpeed - 5) ** 2 * 0.45;
    p.hp -= dmg;
    sl.impacts++;
    s.events.push({ type: 'hit', dmg, head: false });
    say(s, `岩に叩きつけられた（体力 -${dmg.toFixed(0)}）`, 'danger');
  }
  sl.lastSlopeDeg = slopeDeg;
  p.x = nx; p.z = nz; p.y = ny;
  if (sp2 > 0.3) p.heading = Math.atan2(sl.vx, sl.vz);
  p.speed = surfSpeed;
  // 止まったか
  const stopped = Math.hypot(sl.vx, sl.vz) < 0.25 && (sl.arrest > 0 || G * Math.sqrt(G2) / (1 + G2) <= mu * G * norm);
  const stuck = sl.t > 40 || !inField(t, p.x, p.z, 3);
  return stopped || stuck;
}

/** 滑落が止まった：けがの判定と、遭難（登山道から外れた）かどうか */
export function endSlide(s: GameState) {
  const p = s.player, sl = p.slide!;
  p.slide = null;
  if (sl.drill) {
    // 練習：滑り出した所へ戻り、体力も元のまま
    const d = sl.drill;
    p.x = d.x; p.y = d.y; p.z = d.z;
    p.hp = Math.max(p.hp, d.hp);
    p.mental = Math.max(p.mental, d.mental);
    p.mode = 'walk';
    p.modeT = 0;
    p.speed = 0;
    s.events.push({ type: 'drill', ok: sl.qte.last === 'ok', tries: sl.qte.tries });
    say(s, sl.qte.last === 'ok' ? '（練習）止められた！ 本番では、滑り出したらすぐ「止める」' : '（練習）止められなかった。本番なら、もっと速く滑っていく', sl.qte.last === 'ok' ? 'good' : 'warn', 3);
    return;
  }
  p.mode = 'down';
  p.modeT = 1.6;
  const drop = sl.startY - p.y;
  const fractureP = clamp((sl.maxSpeed - 9) / 14, 0, 0.85) + 0.15 * sl.impacts;
  const bleedP = clamp(sl.roughDist / 45 + sl.impacts * 0.2, 0, 0.85);
  const hurt: string[] = [];
  if (p.fracture === 0 && chance(s.rng, fractureP)) { p.fracture = 1; hurt.push(breakBone(s)); }
  if (p.bleeding < 0.03 && chance(s.rng, bleedP)) { p.bleeding = 0.045; hurt.push('出血'); }
  hurt.push(...offLanding(s, sl));
  p.mental -= 8 + Math.min(25, sl.dist / 5);
  const td = trailDistAt(s.terrain, p.x, p.z);
  say(s, `滑落が止まった：${sl.dist.toFixed(0)}m 滑り、${Math.max(0, drop).toFixed(0)}m 落ちた${hurt.length ? '。' + hurt.join('・') + '！' : ''}`, hurt.length ? 'danger' : 'warn', 3);
  if (td > 15 || drop > 25) {
    if (!p.lost) {
      p.lost = true;
      say(s, '遭難：登山道から外れた。応急処置・ビバーク・電波の入る尾根で救助要請、または道へ戻る', 'danger', 5);
    }
  }
}
