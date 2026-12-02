// v106b：毎日の小さな出来事（src/sim/dayevents.ts の暦）を画面に出す。
// - 出来事の月になったら「見せる予定」に入れ、描画の時計がその時刻（花火は夜・運動会は朝〜昼…）になったときに見せる。終わったら消す。
//   描画の時計（4 分で 1 日）と経営の月（8 秒〜1 秒で 1 か月）は別の速さで進むので、月が過ぎても、次にその時刻が来たときに見せる（最後の 1 回だけ）。
// - 人だかり（その場で少し歩き回る人）は scene の施設の人だかり（life）に足して、近い人は精細に・遠い人は簡略な人（lodcrowd）で描く。
// - 動く人（ランナー・盆踊りの輪・リレーの子・神輿）は、ここで持つ 1 つのインスタンス描画（最大 260 人）。屋台・やぐら・テント・コーンは 1 つの形にまとめる。
// - 花火は scene の花火（お祝いと同じもの）を、会場の上で上げる。市民マラソンの道は車が入らない（scene の車の行き先の選び方で避ける）。
import * as THREE from 'three';
import { Geo } from './geo';
import { People, makeLook, seeded, strideOf, type Look, type PType } from './people';
import type { GameState, Building } from '../sim/index';
import { W, H, TILE, DEFS, fam } from '../sim/index';
import { dayEvents, venueOf, type DayEv } from '../sim/dayevents';

export interface FxSpot { x: number; z: number; y: number; r: number; ph: number; sp: number; L: Look; wp: number }
export interface FxCtx {
  s: GameState; cm: number; rain: boolean;
  place: (b: Building) => { x: number; y: number; z: number; rot: number };
  surfY: (x: number, z: number) => number;
  tx: number; tz: number;
  /** お祝い（市の行事・節目）の会場。夏祭りが市の行事と重なるときは、同じ会場に盆踊りの輪だけを足す */
  festAt: { x: number; y: number; z: number } | null;
}
type Mover = { L: Look; y: number; wp: number; sp: number } & ({ k: 'c'; cx: number; cz: number; r: number; a: number; w: number } | { k: 'p'; P: Float32Array; len: number; u: number; off: number; loop: boolean });
type Show = { ev: DayEv; month: number; st: 0 | 1 | 2 };

const hsh = (a: number, b: number) => { let x = Math.imul((a * 2654435761) ^ (b * 40503), 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; };
const MAXM = 260;

export class DayFx {
  movers: People; private mv: Mover[] = [];
  private mesh: THREE.Mesh | null = null; private mikoshi: THREE.Mesh; private mikoshiPath: Float32Array | null = null; private mikoshiLen = 0;
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, emissive: 0x2a1200, emissiveIntensity: 0.7 });
  private shows = new Map<string, Show>();
  /** いま見せている出来事 */
  active: DayEv[] = [];
  /** 車が入らない道路の区画（市民マラソン） */
  closed = new Set<number>();
  /** 花火の会場（夜に上げる）・ホームの混み具合の倍率（電車の遅れ） */
  fwAt: { x: number; y: number; z: number } | null = null; delayK = 1;
  /** 撮影・検査用：会場の区画と人だかりの数 */
  info: { id: string; venue: number; spots: number; movers: number; closed: number }[] = [];
  constructor(private scene: THREE.Scene) {
    this.movers = new People(MAXM, scene);
    const g = new Geo(); g.box(0, 1.1, 0, 1.6, 0.9, 1.6, 0x2a1a10); g.pyramid(0, 2.0, 0, 1.9, 1.9, 0.9, 0x1a1208); g.box(0, 2.9, 0, 0.3, 0.5, 0.3, 0xd8b040); g.box(-1.4, 0.95, -0.25, 2.8, 0.18, 0.18, 0x8a6a3a); g.box(-1.4, 0.95, 0.25, 2.8, 0.18, 0.18, 0x8a6a3a); // 神輿：屋根・鳳凰・担ぎ棒
    this.mikoshi = new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 })); this.mikoshi.visible = false; this.mikoshi.castShadow = true; scene.add(this.mikoshi);
  }
  /** 毎コマ：暦（いまの月）から見せる予定を足し、時刻が来た出来事を見せる。戻り値は見せている出来事の鍵（変わったら作り直す） */
  update(s: GameState, hour: number): string {
    for (const ev of dayEvents(s)) { const k = `${ev.id}:${s.month}`; if (!this.shows.has(k)) { for (const [k2, x] of this.shows) if (x.ev.id === ev.id && x.st === 0) this.shows.delete(k2); this.shows.set(k, { ev, month: s.month, st: ev.look === 'warn' ? 2 : 0 }); } }
    const act: DayEv[] = [];
    for (const [k, x] of this.shows) {
      if (x.month < s.month - 12 || x.month > s.month) { this.shows.delete(k); continue; } // 古い・読み込み直した街
      const on = hour >= x.ev.h0 && hour < x.ev.h1;
      if (x.st === 0 && on) x.st = 1;
      if (x.st === 1 && !on) x.st = 2;
      if (x.st === 1) act.push(x.ev);
    }
    this.active = act;
    this.delayK = act.some(e => e.look === 'platform') ? 2.6 : 1;
    return act.map(e => e.id).join(',');
  }
  /** 「見に行く」：その出来事をもう一度見せる予定に戻す（時計を会場の時刻に合わせるのは呼ぶ側） */
  replay(id: string): DayEv | null { let best: Show | null = null; for (const x of this.shows.values()) if (x.ev.id === id && (!best || x.month > best.month)) best = x; if (best) best.st = 0; return best?.ev ?? null; }
  /** 見せる予定（まだ見せていない・見せている出来事） */
  pending(): DayEv[] { return [...this.shows.values()].filter(x => x.st !== 2).map(x => x.ev); }

  /** 見せている出来事の人だかり・屋台・動く人を作り直す。戻り値は scene の施設の人だかりに足す人 */
  build(c: FxCtx): FxSpot[] {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    this.mv = []; this.closed = new Set(); this.fwAt = null; this.info = []; this.mikoshiPath = null; this.mikoshi.visible = false;
    if (!this.active.length) { this.movers.mesh.count = 0; return []; }
    const s = c.s, g = new Geo(), spots: FxSpot[] = [];
    const look = (t: PType, k: number) => makeLook(t, seeded(k * 7919 + 13), c.cm, c.rain);
    const spot = (x: number, z: number, L: Look, r = 0.6, sp = 0.12) => spots.push({ x, z, y: c.surfY(x, z) + 0.2, r, ph: hsh(spots.length, 3) * 6.28, sp, L, wp: hsh(spots.length, 5) * 6.28 });
    const crowdT: PType[] = ['parent', 'shopper', 'elderly', 'teen', 'student', 'worker', 'shopper', 'teen'];
    const ring = (x: number, z: number, r0: number, r1: number, n: number, types = crowdT, seed = 1) => { for (let k = 0; k < n; k++) { const a = hsh(k, seed) * 6.283, r = r0 + (r1 - r0) * Math.sqrt(hsh(k, seed + 1)); const t = types[k % types.length]; const L = look(t === 'parent' && k % 3 ? 'shopper' : t, k + seed * 1000); spot(x + Math.cos(a) * r, z + Math.sin(a) * r, L, 0.5 + hsh(k, seed + 2), 0.08 + 0.1 * hsh(k, seed + 3)); } };
    const ctrOf = (b: { x: number; y: number; w: number; h: number }) => ({ x: (b.x + b.w / 2) * TILE, z: (b.y + b.h / 2) * TILE });
    const bOf = (id: number) => s.buildings.find(b => b.id === id);
    const yatai = (x: number, z: number, rot: number, n: number, k0 = 0) => { // 屋台の列（のれん・屋根・ちょうちん）
      const cols = [0xc3312b, 0x2b5ea8, 0xf2c230, 0x2e7d32, 0xe86a2a]; const ca = Math.cos(rot), sa = Math.sin(rot);
      for (let k = 0; k < n; k++) { const d = (k - (n - 1) / 2) * 6.2, px = x + ca * d, pz = z - sa * d, y = c.surfY(px, pz); g.at(px, y, pz, rot);
        g.box(0, 0, 0, 5, 1.2, 2.6, 0x8a6a4a); g.box(0, 1.2, -1.1, 5, 1.7, 0.1, 0xf4efe6); g.box(0, 2.9, 0.1, 5.6, 0.22, 3.6, cols[(k + k0) % 5]); g.gable(0, 3.1, 0.1, 5.6, 3.6, 0.7, cols[(k + k0) % 5], 'x', 0xf4efe6, 0.2);
        for (const sx of [-2.4, 2.4]) g.box(sx, 0, 1.3, 0.14, 2.9, 0.14, 0x6a5a4a); g.box(0, 2.3, 1.4, 0.6, 0.75, 0.6, 0xff5a3a); }
      g.at(0, 0, 0);
    };
    const lanterns = (x: number, z: number, r: number, n: number, y0 = 4.2) => { for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; g.at(px, c.surfY(px, pz) + y0, pz); g.box(0, 0, 0, 0.7, 0.9, 0.7, k % 3 ? 0xff5a3a : 0xfff1d0); } g.at(0, 0, 0); };
    const near = (l: Building[], n: number) => l.map(b => ({ b, d: Math.hypot((b.x + DEFS[b.kind].w / 2) * TILE - c.tx, (b.y + DEFS[b.kind].h / 2) * TILE - c.tz) })).sort((a, b) => a.d - b.d).slice(0, n).map(o => o.b);
    const schools = s.buildings.filter(b => b.status === 'operating' && fam(b.kind) === 'school');
    for (const ev of this.active) {
      const n0 = spots.length, m0 = this.mv.length; let venue = -1;
      if (ev.look === 'fire' || ev.look === 'bon' || ev.look === 'shrine' || ev.look === 'matsuri') {
        const v = venueOf(s, ev), fa = ev.look === 'bon' && c.festAt ? c.festAt : null;
        if (!v && !fa) { this.info.push({ id: ev.id, venue: -1, spots: 0, movers: 0, closed: 0 }); continue; }
        const vb = v ? bOf(v.id) : undefined, p = fa ?? (vb ? c.place(vb) : { x: 0, y: 0, z: 0 }), R = v ? Math.max(v.w, v.h) * TILE * 0.5 : 30; venue = v ? (v.y + Math.floor(v.h / 2)) * W + v.x + Math.floor(v.w / 2) : -1;
        if (ev.look === 'fire') { // 花火：会場の上（少し奥）。見物の人と屋台の列
          this.fwAt = { x: p.x, y: p.y, z: p.z - 60 };
          ring(p.x, p.z, R + 6, R + 40, 170, crowdT, 11);
          yatai(p.x, p.z + R + 14, 0, 8); yatai(p.x - R - 14, p.z, Math.PI / 2, 6, 2); lanterns(p.x, p.z, R + 10, 40);
        } else if (ev.look === 'bon') { // 盆踊り：やぐら・ちょうちんの綱・踊りの輪（2 重）・見物の人・屋台
          const cx = p.x, cz = p.z, y = c.surfY(cx, cz); g.at(cx, y, cz);
          for (const [sx, sz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) g.box(sx, 0, sz, 0.35, 3.4, 0.35, 0x8a6a4a);
          g.box(0, 3.4, 0, 6, 0.4, 6, 0xc8b08a); g.box(0, 0.4, -3.05, 6, 3, 0.08, 0xd03a2a); g.box(0, 0.4, 3.05, 6, 3, 0.08, 0xf4f0e8); g.box(-3.05, 0.4, 0, 0.08, 3, 6, 0xf4f0e8); g.box(3.05, 0.4, 0, 0.08, 3, 6, 0xd03a2a); // 紅白の幕
          for (const [sx, sz] of [[-2.8, -2.8], [2.8, -2.8], [-2.8, 2.8], [2.8, 2.8]]) g.box(sx, 3.8, sz, 0.12, 1.2, 0.12, 0x6a5a4a); g.box(0, 5.0, 0, 6.2, 0.15, 6.2, 0xb02a20); g.box(0, 5.15, 0, 0.6, 1.4, 0.6, 0xf2c230); // 太鼓の屋根
          g.at(0, 0, 0);
          for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283; for (let q = 1; q <= 5; q++) { const r = 4 + q * 3.2, px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r; g.at(px, y + 6.2 - q * 0.45, pz); g.box(0, 0, 0, 0.55, 0.7, 0.55, q % 2 ? 0xff5a3a : 0xfff1d0); } } g.at(0, 0, 0);
          const yuk = [0x1f2f5a, 0xf2f2f2, 0xe86a8a, 0x3a5a8a, 0xf2c8d8, 0x2a2a2a];
          for (let q = 0; q < 2; q++) { const r = 9 + q * 4.5, n = q ? 38 : 28; for (let k = 0; k < n; k++) { const L = look(k % 5 === 0 ? 'student' : k % 4 === 0 ? 'elderly' : 'shopper', k + q * 300 + 7); L.shirt = yuk[(k + q) % yuk.length]; L.pants = L.shirt; L.speed = 0.55; L.amp = 0.6; this.mv.push({ k: 'c', cx, cz, r, a: (k / n) * 6.283, w: 0.06 / (1 + q * 0.3), L, y: y + 0.2, wp: hsh(k, q) * 6, sp: 0.55 }); } }
          ring(cx, cz, 17, 34, 110, crowdT, 21);
          if (!fa) { yatai(cx, cz + 40, 0, 8, 1); yatai(cx, cz - 40, Math.PI, 7, 3); }
        } else if (ev.look === 'shrine') { // 初詣：参道に並ぶ人の列・境内の人だかり・参道の屋台
          const acc = vb?.acc ?? -1, ax = acc >= 0 ? (acc % W + 0.5) * TILE : p.x, az = acc >= 0 ? (Math.floor(acc / W) + 0.5) * TILE : p.z + R + 8, dx = p.x - ax, dz = p.z - az, L0 = Math.hypot(dx, dz) || 1;
          for (let k = 0; k < 90; k++) { const t = k / 90, side = (k % 2 ? 1 : -1) * 0.9; spot(ax + dx * t * 0.95 - dz / L0 * side, az + dz * t * 0.95 + dx / L0 * side, look(crowdT[k % crowdT.length], k + 50), 0.15, 0.05); }
          ring(p.x, p.z, 3, R + 4, 80, crowdT, 31);
          const rot = Math.atan2(dx, dz) + Math.PI / 2; yatai(ax + dx * 0.5 - dz / L0 * 7, az + dz * 0.5 + dx / L0 * 7, rot, 4, 0); yatai(ax + dx * 0.5 + dz / L0 * 7, az + dz * 0.5 - dx / L0 * 7, rot + Math.PI, 4, 2);
        } else { // 秋祭り：境内・公園に人だかりと屋台、まわりの道を神輿が回る
          ring(p.x, p.z, R * 0.4, R + 22, 120, crowdT, 41); yatai(p.x, p.z + R + 12, 0, 7, 4); lanterns(p.x, p.z, R + 6, 32);
          if (v) { const x0 = v.x - 1, y0 = v.y - 1, x1 = v.x + v.w, y1 = v.y + v.h, pts: number[] = [];
            for (const [ex, ey] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]) pts.push((ex + 0.5) * TILE, (ey + 0.5) * TILE);
            const P = new Float32Array(pts); let len = 0; for (let q = 2; q < P.length; q += 2) len += Math.hypot(P[q] - P[q - 2], P[q + 1] - P[q - 1]);
            this.mikoshiPath = P; this.mikoshiLen = len; this.mikoshi.visible = true;
            for (let k = 0; k < 16; k++) { const L = look('worker', k + 900); L.shirt = k % 2 ? 0xf2f2f2 : 0x1f3a6a; L.pants = 0xf2f2f2; L.speed = 0.7; this.mv.push({ k: 'p', P, len, u: -(k >> 1) * 0.9, off: (k % 2 ? 1 : -1) * 0.9, loop: true, L, y: 0, wp: k, sp: 0.7 }); } }
        }
      } else if (ev.look === 'school' || ev.look === 'field') {
        for (const b of near(schools, ev.look === 'field' ? 2 : 3)) {
          const p = c.place(b), d = DEFS[b.kind], R = Math.min(d.w, d.h) * TILE * 0.32, acc = b.acc;
          if (venue < 0) venue = (b.y + Math.floor(d.h / 2)) * W + b.x + Math.floor(d.w / 2);
          if (ev.look === 'school') { // 入学式・卒業式：校門の前に、スーツの親と子ども。式の立て看板
            const ax = acc >= 0 ? (acc % W + 0.5) * TILE : p.x, az = acc >= 0 ? (Math.floor(acc / W) + 0.5) * TILE : p.z, gx = ax + (p.x - ax) * 0.25, gz = az + (p.z - az) * 0.25;
            for (let k = 0; k < 46; k++) { const kid = k % 3 === 0, L = look(kid ? 'student' : 'worker', k + b.id * 31); if (!kid && hsh(k, b.id) < 0.5) L.shirt = 0x2a2c33; if (!kid) { L.pants = L.shirt; L.bits &= ~(1 << 13); } spot(gx + (hsh(k, 61) - 0.5) * 22, gz + (hsh(k, 62) - 0.5) * 14, L, 0.4, 0.06); }
            g.at(gx, c.surfY(gx, gz), gz, Math.atan2(p.x - ax, p.z - az)); g.box(0, 0, 0, 0.12, 2.0, 0.12, 0x6a5a4a); g.box(0, 1.0, 0, 0.9, 2.4, 0.1, 0xf8f6f0); g.box(0, 3.3, 0, 1.0, 0.1, 0.12, 0x2a2a2a); g.at(0, 0, 0); // 立て看板
            for (let k = 0; k < 6; k++) { const px = gx + (k - 2.5) * 3.5, pz = gz + 8; g.at(px, c.surfY(px, pz), pz); g.blob(0, 3.4, 0, 1.4, 1.1, 1.4, 0xf4b8c8); g.box(0, 0, 0, 0.3, 3, 0.3, 0x5a4232); } g.at(0, 0, 0); // 桜（入学式・卒業式のころ）
          } else { // 運動会：校庭のトラックを走るリレーの子・紅白の帽子の子の列・見物の親・テント
            const cx = p.x, cz = p.z, y = c.surfY(cx, cz);
            for (let k = 0; k < 10; k++) { const L = look('student', k + b.id * 7); L.shirt = 0xf8f8f8; L.acc = k % 2 ? 0xd02a2a : 0xf8f8f8; L.speed = 2.1 + hsh(k, 9) * 0.5; L.amp = 1.5; this.mv.push({ k: 'c', cx, cz, r: R * 0.7, a: (k / 10) * 6.283, w: L.speed / (R * 0.7), L, y: y + 0.2, wp: k, sp: L.speed }); }
            for (let k = 0; k < 60; k++) { const row = Math.floor(k / 20), col = k % 20, L = look('student', k + 400 + b.id); L.shirt = 0xf8f8f8; L.acc = row === 1 ? 0xf8f8f8 : 0xd02a2a; spot(cx - R * 0.55 + col * (R * 1.1 / 19), cz + R * 0.95 + row * 1.6 - R * 0.35, L, 0.2, 0.04); }
            ring(cx, cz, R * 1.05, R * 1.35, 120, ['parent', 'worker', 'shopper', 'elderly', 'parent'], b.id);
            for (let k = 0; k < 6; k++) { const a = Math.PI * 0.75 + k * 0.18, px = cx + Math.cos(a) * R * 1.25, pz = cz + Math.sin(a) * R * 1.25; g.at(px, c.surfY(px, pz), pz, -a); for (const [sx, sz] of [[-2, -1.6], [2, -1.6], [-2, 1.6], [2, 1.6]]) g.box(sx, 0, sz, 0.1, 2.4, 0.1, 0xd0d0d0); g.box(0, 2.4, 0, 4.4, 0.1, 3.6, k % 2 ? 0x2b5ea8 : 0xf4f4f4); g.gable(0, 2.5, 0, 4.4, 3.6, 0.6, k % 2 ? 0x2b5ea8 : 0xf4f4f4, 'x', 0xf4f4f4, 0.1); } g.at(0, 0, 0);
            for (let k = 0; k < 36; k++) { const a = (k / 36) * 6.283; g.at(cx + Math.cos(a) * R * 0.7, y + 0.02, cz + Math.sin(a) * R * 0.7, -a); g.box(0, 0, 0, 0.25, 0.03, R * 0.13, 0xf8f8f8); } g.at(0, 0, 0); // トラックの白線
            for (let k = 0; k < 16; k++) { const t = k / 15, px = cx - R + t * 2 * R, pz = cz - R * 0.9; g.at(px, y + 5.5 - Math.sin(t * Math.PI) * 1.2, pz); g.box(0, 0, 0, 0.9, 0.7, 0.05, [0xd02a2a, 0x2b5ea8, 0xf2c230, 0x2e7d32][k % 4]); } g.at(0, 0, 0); // 万国旗
          }
        }
      } else if (ev.look === 'run') { // 市民マラソン：市役所・駅の前から、まっすぐ長い道路を通行止めにして走る
        const route = marathonRoute(s); venue = route[0] ?? -1;
        if (route.length > 4) {
          for (const t of route) this.closed.add(t);
          const pts: number[] = []; for (const t of route) pts.push((t % W + 0.5) * TILE, (Math.floor(t / W) + 0.5) * TILE);
          const P = new Float32Array(pts); let len = 0; for (let q = 2; q < P.length; q += 2) len += Math.hypot(P[q] - P[q - 2], P[q + 1] - P[q - 1]);
          for (let k = 0; k < 150; k++) { const L = look('jogger', k + 77); L.speed = 2.6 + hsh(k, 7) * 1.4; this.mv.push({ k: 'p', P, len, u: hsh(k, 8) * len, off: (hsh(k, 9) - 0.5) * 7, loop: false, L, y: 0, wp: k, sp: L.speed }); }
          route.forEach((t, q) => { const x = (t % W + 0.5) * TILE, z = (Math.floor(t / W) + 0.5) * TILE, nx = route[Math.min(route.length - 1, q + 1)], ddx = (nx % W) - (t % W), ddz = Math.floor(nx / W) - Math.floor(t / W), L0 = Math.hypot(ddx, ddz) || 1;
            for (const side of [-1, 1]) for (let j = 0; j < 3; j++) { const o = TILE * 0.47 + j * 0.9, along = (j - 1) * 3.5; spot(x - ddz / L0 * side * o + ddx / L0 * along, z + ddx / L0 * side * o + ddz / L0 * along, look(crowdT[(q * 6 + j) % crowdT.length], q * 13 + j + (side > 0 ? 5 : 0)), 0.3, 0.05); }
            // 交わる道の入口にコーンと柵
            for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = t + ox + oz * W, jx = t % W + ox; if (jx < 0 || jx >= W || j < 0 || j >= W * H || !s.road[j] || this.closed.has(j) || route.includes(j)) continue;
              const bx = x + ox * TILE * 0.55, bz = z + oz * TILE * 0.55, yy = c.surfY(bx, bz); g.at(bx, yy, bz, Math.atan2(ox, oz));
              g.box(0, 0.5, 0, TILE * 0.7, 0.25, 0.12, 0xf2c230); g.box(0, 0.2, 0, TILE * 0.7, 0.15, 0.12, 0x2a2a2a); for (const sx of [-TILE * 0.3, 0, TILE * 0.3]) { g.box(sx, 0, 0.6, 0.3, 0.75, 0.3, 0xff6a1a); g.box(sx, 0.35, 0.6, 0.32, 0.12, 0.32, 0xf8f8f8); } }
          });
          for (const t of [route[0], route[route.length - 1]]) { const x = (t % W + 0.5) * TILE, z = (Math.floor(t / W) + 0.5) * TILE, nx = route[t === route[0] ? 1 : route.length - 2], a = Math.atan2(nx % W - t % W, Math.floor(nx / W) - Math.floor(t / W)); g.at(x, c.surfY(x, z), z, a + Math.PI / 2);
            g.box(-TILE * 0.45, 0, 0, 0.6, 5.5, 0.6, 0xf8f8f8); g.box(TILE * 0.45, 0, 0, 0.6, 5.5, 0.6, 0xf8f8f8); g.box(0, 5.5, 0, TILE * 0.95, 1.4, 0.6, t === route[0] ? 0x2b5ea8 : 0xd02a2a); } g.at(0, 0, 0); // スタート・ゴールのアーチ
        }
      }
      this.info.push({ id: ev.id, venue, spots: spots.length - n0, movers: this.mv.length - m0, closed: this.closed.size });
    }
    if (g.pos.length) { this.mesh = new THREE.Mesh(g.build(), this.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.scene.add(this.mesh); }
    if (this.mv.length > MAXM) this.mv.length = MAXM;
    this.mv.forEach((m, i) => this.movers.setLook(i, m.L)); this.movers.commitLooks();
    return spots;
  }
  private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private sc = new THREE.Vector3(); private m4 = new THREE.Matrix4(); private up = new THREE.Vector3(0, 1, 0);
  /** 毎コマ：動く人と神輿を進める */
  tick(dt: number, surfY: (x: number, z: number) => number): void {
    const n = this.mv.length; this.movers.mesh.count = n; if (!n) return;
    let mk: [number, number, number] | null = null;
    this.mv.forEach((m, i) => {
      let x: number, z: number, yaw: number, vel = m.sp;
      if (m.k === 'c') { m.a += m.w * dt; x = m.cx + Math.cos(m.a) * m.r; z = m.cz + Math.sin(m.a) * m.r; yaw = Math.atan2(-Math.sin(m.a), Math.cos(m.a)) * (m.w >= 0 ? 1 : -1); vel = Math.abs(m.w) * m.r; }
      else { m.u += m.sp * dt; if (m.u > m.len) m.u = m.loop ? m.u - m.len : m.u - m.len; const at = along(m.P, Math.max(0, m.u)); x = at[0] + at[3] * m.off; z = at[1] - at[2] * m.off; yaw = Math.atan2(at[2], at[3]); if (m.u < 0) vel = 0;
        if (m.loop && i === 0) mk = [at[0], 0, at[1]]; }
      const y = m.k === 'c' ? m.y : surfY(x, z) + 0.2, L = m.L; m.wp += dt * vel / strideOf(L) * Math.PI * 2;
      this.q.setFromAxisAngle(this.up, yaw); this.v.set(x, y + (1 - Math.abs(Math.sin(m.wp))) * 0.035 * L.amp * L.scale, z); this.sc.set(L.scale * L.width, L.scale, L.scale);
      this.m4.compose(this.v, this.q, this.sc); this.movers.mesh.setMatrixAt(i, this.m4); this.movers.setPose(i, m.wp, L.amp * Math.min(1, vel / 0.6));
    });
    this.movers.commitPose();
    if (this.mikoshi.visible && this.mikoshiPath) { const lead = this.mv.find(m => m.k === 'p' && m.loop) as (Mover & { k: 'p' }) | undefined; if (lead) { const at = along(this.mikoshiPath, ((lead.u - 2.5) % this.mikoshiLen + this.mikoshiLen) % this.mikoshiLen); this.mikoshi.position.set(at[0], surfY(at[0], at[1]) + 0.2 + Math.abs(Math.sin(performance.now() / 260)) * 0.25, at[1]); this.mikoshi.rotation.y = Math.atan2(at[2], at[3]); } }
    void mk;
  }
}
/** 折れ線の上の距離 u の点と向き [x, z, dx, dz] */
function along(P: Float32Array, u: number): [number, number, number, number] {
  for (let q = 2; q < P.length; q += 2) { const dx = P[q] - P[q - 2], dz = P[q + 1] - P[q - 1], L = Math.hypot(dx, dz); if (u <= L || q === P.length - 2) { const t = L > 0 ? Math.min(1, u / L) : 0; return [P[q - 2] + dx * t, P[q - 1] + dz * t, L > 0 ? dx / L : 1, L > 0 ? dz / L : 0]; } u -= L; }
  return [P[0], P[1], 1, 0];
}
/** 市民マラソンの道：市役所・駅（なければ人口の中心に近い道路）から、道路をまっすぐ進める向きのうち長いほうを、曲がり角で折れながら 60 区画まで */
export function marathonRoute(s: GameState): number[] {
  const pick = ['cityHall', 'station', 'branchOffice'].map(k => s.buildings.find(b => b.kind === k && b.status === 'operating' && b.acc >= 0)).find(Boolean);
  let start = pick ? pick.acc : -1;
  if (start < 0) { for (let t = 0; t < W * H; t++) if (s.road[t] >= 2) { start = t; break; } }
  if (start < 0 || !s.road[start]) return [];
  const run = (t: number, dx: number, dy: number) => { let n = 0, x = t % W, y = Math.floor(t / W); while (true) { x += dx; y += dy; if (x < 0 || y < 0 || x >= W || y >= H || !s.road[y * W + x] || s.road[y * W + x] === 3) break; n++; } return n; };
  const out = [start], seen = new Set(out); let cur = start, dir: [number, number] | null = null;
  while (out.length < 60) {
    const opts = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).filter(d => !dir || !(d[0] === -dir[0] && d[1] === -dir[1])).map(d => ({ d, n: run(cur, d[0], d[1]) })).filter(o => o.n > 0);
    if (!opts.length) break;
    const d0 = dir, keep: { d: [number, number]; n: number } | undefined = d0 ? opts.find(q => q.d[0] === d0[0] && q.d[1] === d0[1]) : undefined, o: { d: [number, number]; n: number } = keep ?? opts.sort((a, b) => b.n - a.n)[0]; // 進めるならまっすぐ、突き当たりは長いほうへ曲がる
    const nx = cur + o.d[0] + o.d[1] * W; if (seen.has(nx)) break; out.push(nx); seen.add(nx); cur = nx; dir = o.d;
  }
  return out;
}
/** 「見に行く」のカメラの行き先（区画）と距離・見上げる角度。学校は注視点に近い小学校、マラソンはスタートの近く、遅れは駅 */
export function venueView(s: GameState, ev: DayEv, tx: number, tz: number): { tile: number; dist: number; pitch: number } | null {
  const ctr = (b: Building) => (b.y + Math.floor(DEFS[b.kind].h / 2)) * W + b.x + Math.floor(DEFS[b.kind].w / 2);
  const nearest = (l: Building[]) => { let best: Building | null = null, bd = 1e18; for (const b of l) { const d = ((b.x + 0.5) * TILE - tx) ** 2 + ((b.y + 0.5) * TILE - tz) ** 2; if (d < bd) { bd = d; best = b; } } return best; };
  if (ev.look === 'school' || ev.look === 'field') { const b = nearest(s.buildings.filter(o => o.status === 'operating' && fam(o.kind) === 'school')); return b ? { tile: ctr(b), dist: ev.look === 'field' ? 150 : 95, pitch: 0.6 } : null; }
  if (ev.look === 'run') { const r = marathonRoute(s); return r.length ? { tile: r[Math.min(r.length - 1, 6)], dist: 170, pitch: 0.55 } : null; }
  if (ev.look === 'platform') { const b = nearest(s.buildings.filter(o => o.status === 'operating' && o.kind === 'station')); return b ? { tile: ctr(b), dist: 130, pitch: 0.6 } : null; }
  const v = venueOf(s, ev); if (!v) return null;
  return { tile: (v.y + Math.floor(v.h / 2)) * W + v.x + Math.floor(v.w / 2), dist: ev.look === 'fire' ? 520 : ev.look === 'bon' ? 120 : 150, pitch: ev.look === 'fire' ? 0.2 : 0.6 };
}
