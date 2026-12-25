// 山小屋の建物と、前の設備（デッキ・ベンチとテーブル・水のドラム缶・名前の看板・道標）
// 北アルプスの小屋の写真を参考にした形：
// - 丸太の壁に白い縁取り、急な切妻の赤い屋根（燕山荘のような山荘）
// - 黒っぽい板張りに白い窓枠、緑の屋根（合戦小屋のような小さな小屋）
// - えんじ色の板張りにゆるい屋根、建物がいくつも段になって並び、下は石垣（槍ヶ岳山荘・穂高岳山荘のような稜線の大きな小屋）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, trailDistAt, type Terrain, type HutBox } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { outAt } from '../sim/hutopen.ts';
import { blockGeometry } from './hutblock.ts';
import { isRouteHut, routeHut } from './routehuts.ts';

type Kind = 'chalet' | 'siding' | 'board';
interface Style {
  kind: Kind;
  wall: THREE.Color;
  trim: THREE.Color;
  roof: THREE.Color;
  /** 低い側の石垣を高く積む */
  stone: boolean;
  /** 正面は石畳の広場（デッキの代わり）と、入口の透明な波板の風よけ */
  plaza?: boolean;
  /** 屋根の傾き（tan）。なければ壁の種類で決める */
  pitch?: number;
  /** 名前の横長の看板を付けない（尊仏山荘は妻の縦書き。render/tonodake.ts） */
  noBoard?: boolean;
  /** 別棟の一部を焦げ茶の板張りにする */
  brown?: THREE.Color;
}

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const WHITE = C(236, 232, 222);
const GLASS = C(46, 56, 66);
const DOOR = C(84, 58, 40);
const WOOD = C(132, 100, 70);

const KNOWN: Record<string, Partial<Style>> = {
  '燕山荘': { kind: 'chalet', wall: C(78, 52, 36), roof: C(150, 42, 36) },
  '合戦小屋': { kind: 'board', wall: C(44, 36, 30), roof: C(48, 104, 74) },
  // サーモンがかった赤の塗り壁にアルミの窓、えんじの屋根。焦げ茶の板張りの棟もある
  '槍ヶ岳山荘': { kind: 'siding', wall: C(178, 110, 98), roof: C(150, 40, 36), trim: C(198, 200, 202), stone: true, plaza: true, brown: C(84, 60, 46) },
  '穂高岳山荘': { kind: 'siding', wall: C(112, 56, 42), roof: C(146, 52, 42), stone: true },
  '北穂高小屋': { kind: 'board', wall: C(92, 64, 44), roof: C(140, 48, 40), stone: true },
  '南岳小屋': { kind: 'siding', wall: C(118, 48, 40), roof: C(150, 50, 42), stone: true },
  // 丹沢：赤さび色の波板の壁に赤い屋根の平屋（鍋割山荘。近くの形は routehuts.ts）、明るい橙茶の横板の 2 階（尊仏山荘）。屋根の赤茶は空中写真、壁は 2026 年 12 月の写真
  '鍋割山荘': { kind: 'board', wall: C(120, 62, 44), roof: C(168, 66, 54), trim: C(58, 98, 70), stone: false },
  '尊仏山荘': { kind: 'board', wall: C(168, 104, 66), roof: C(164, 88, 74), stone: false, pitch: 0.36, noBoard: true },
};

function styleOf(hb: HutBox, winter: boolean): Style {
  const k = KNOWN[hb.name] ?? {};
  const h = hash2(hb.name.length, hb.name.charCodeAt(0), 3);
  const walls = [C(112, 80, 54), C(118, 46, 40), C(56, 44, 36), C(146, 114, 82)];
  const roofs = [C(150, 52, 40), C(52, 96, 70), C(54, 84, 128), C(70, 70, 76)];
  const st: Style = {
    kind: k.kind ?? (h < 0.4 ? 'board' : h < 0.75 ? 'siding' : 'chalet'),
    wall: k.wall ?? walls[Math.floor(h * 97) % 4],
    trim: k.trim ?? WHITE,
    roof: k.roof ?? roofs[hb.roof % 4],
    stone: k.stone ?? hb.yTop - hb.y > 2,
    plaza: k.plaza,
    brown: k.brown,
    pitch: k.pitch,
    noBoard: k.noBoard,
  };
  if (winter) st.roof = C(232, 236, 244);
  return st;
}

/** 形を集める（三角形ごとの色と、夜に光るか） */
export class Parts {
  list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, c: THREE.Color | ((x: number, y: number, z: number, tri: number) => THREE.Color), glow = 0) {
    const ng = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const p = ng.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      const cc = typeof c === 'function' ? c(cx, cy, cz, i / 3) : c;
      for (let j = 0; j < 3; j++) { col[(i + j) * 3] = cc.r; col[(i + j) * 3 + 1] = cc.g; col[(i + j) * 3 + 2] = cc.b; }
    }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ng.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(p.count).fill(glow), 1));
    this.list.push(ng);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.Color | ((x: number, y: number, z: number, tri: number) => THREE.Color), glow = 0, rotY = 0, seg: [number, number, number] = [1, 1, 1], rotZ = 0, rotX = 0) {
    const g = new THREE.BoxGeometry(w, h, d, ...seg);
    if (rotX) g.rotateX(rotX);
    if (rotZ) g.rotateZ(rotZ);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    this.add(g, c, glow);
  }
  merge() {
    return mergeGeometries(this.list);
  }
}

const tmpC = new THREE.Color();
/** 石垣：石ごとに明るさを変える */
const masonry = (base: THREE.Color) => (_x: number, _y: number, _z: number, tri: number) => tmpC.copy(base).multiplyScalar(0.78 + 0.4 * hash2(tri >> 1, 7, 41));

export interface HutBuild {
  geo: THREE.BufferGeometry;
  /** 名前の看板を貼る場所（小屋の座標）。別棟にはない */
  board?: { x: number; y: number; z: number; ry: number; w: number; h: number; /** 白木の板に黒い字 */ wood?: boolean };
  /** 庭の案内板（板に名前を書く。小屋の座標） */
  signs?: { x: number; y: number; z: number; ry: number; w: number; h: number }[];
  /** 庭の砂れきの面（足もとの地面と同じ材質で描く） */
  sand?: THREE.BufferGeometry;
  /** 透ける所（入口の風よけの波板） */
  clear?: THREE.BufferGeometry;
}

export interface StairStep { x: number; z: number; sx: number; sz: number; top: number; bot: number }

/**
 * 正面の扉から地面へ下りる石段（小屋の座標）。段の高さ 0.22 m・奥行き 0.32 m。
 * 正面へまっすぐ／壁に沿って +z・−z の 3 通りを考え、登山道（1 m 以内）にかからず地面まで届くものを選ぶ。
 * まっすぐを先に、だめなら段の少ない横向き。どれもだめなら段なし（扉の前の低い踊り場だけ）
 */
export function stairPlan(f: number, W: number, EN: number, dz: number, F: number, g: (lx: number, lz: number) => number, trailD: (lx: number, lz: number) => number): StairStep[] {
  const RISE = 0.22, RUN = 0.32, WID = 1.4, MAX = 16;
  const x0 = f * (W / 2 + EN);
  const tryDir = (dir: 'out' | 'pz' | 'nz'): StairStep[] | null => {
    const out: StairStep[] = [];
    // 扉の前の踊り場（横向きのときだけ。まっすぐのときは 1 段目がその役）
    if (dir !== 'out') {
      const lx = x0 + f * WID / 2, gl = g(lx, dz);
      if (F - gl > 0.08) out.push({ x: lx, z: dz, sx: WID, sz: WID, top: F, bot: Math.min(gl, F) - 0.3 });
    }
    for (let k = 0; k < MAX; k++) {
      const top = F - (k + 1) * RISE;
      const lx = dir === 'out' ? x0 + f * (0.25 + (k + 0.5) * RUN) : x0 + f * WID / 2;
      const lz = dir === 'out' ? dz : dz + (dir === 'pz' ? 1 : -1) * (WID / 2 + (k + 0.5) * RUN);
      const gy = g(lx, lz);
      if (top <= gy + 0.05) return out;
      // 段の両端と中ほどが道から 1 m 以上離れていること
      const ex = dir === 'out' ? 0 : f * WID / 2, ez = dir === 'out' ? WID / 2 : 0;
      const far = dir === 'out' ? f * RUN / 2 : 0, farz = dir === 'out' ? 0 : (dir === 'pz' ? 1 : -1) * RUN / 2;
      if (Math.min(trailD(lx + ex + far, lz + ez + farz), trailD(lx - ex + far, lz - ez + farz), trailD(lx + far, lz + farz)) < 1) return null;
      out.push(dir === 'out' ? { x: lx, z: lz, sx: RUN + 0.02, sz: WID, top, bot: gy - 0.3 } : { x: lx, z: lz, sx: WID, sz: RUN + 0.02, top, bot: gy - 0.3 });
    }
    return null;
  };
  // 扉の前がほぼ地面と同じ高さなら段はいらない
  if (F - g(x0 + f * 0.8, dz) <= 0.08) return [];
  const a = tryDir('out');
  if (a) return a;
  const b = tryDir('pz'), c = tryDir('nz');
  if (b && c) return b.length <= c.length ? b : c;
  return b ?? c ?? [];
}

/** 正面のデッキを置けるか：デッキの下の地面の高低差が 1.6 m まで（それより急だと高い脚の上になる）で、登山道にかからない */
export function deckFits(f: number, W: number, deckD: number, deckL: number, dzc: number, g: (lx: number, lz: number) => number, trailD: (lx: number, lz: number) => number): boolean {
  const xs = [f * (W / 2 + 0.25), f * (W / 2 + 0.25 + deckD / 2), f * (W / 2 + 0.25 + deckD)];
  const zs = [dzc - deckL / 2, dzc, dzc + deckL / 2];
  let lo = Infinity, hi = -Infinity;
  for (const x of xs) for (const z of zs) {
    const y = g(x, z);
    lo = Math.min(lo, y); hi = Math.max(hi, y);
    if (trailD(x, z) < 1.2) return false;
  }
  return hi - lo <= 1.6;
}

/** 1 軒の小屋（小屋の座標。x は横＝登山道の側、z は長い向き） */
export function hutGeometry(hb: HutBox, t: Terrain): HutBuild {
  if (hb.block) return blockGeometry(hb, hb.block, t);
  if (isRouteHut(hb)) return routeHut(hb, t);
  const winter = t.season.id === 'winter';
  const st = styleOf(hb, winter);
  const P = new Parts();
  const W = hb.hw * 2, L = hb.hd * 2;
  const cs = Math.cos(hb.rot), sn = Math.sin(hb.rot);
  const world = (lx: number, lz: number) => ({ x: hb.x + lx * cs + lz * sn, z: hb.z - lx * sn + lz * cs });
  const gAt = (lx: number, lz: number) => { const w = world(lx, lz); return heightAt(t, w.x, w.z); };
  // 登山道の側（正面）
  const wa = world(hb.hw + 3, 0), wb = world(-hb.hw - 3, 0);
  const f = trailDistAt(t, wa.x, wa.z) <= trailDistAt(t, wb.x, wb.z) ? 1 : -1;
  const slope = Math.max(0, hb.yTop - hb.y);
  // 床：建物は水平に保ち、床の中のいちばん高い地面より上に置く。坂の低い側は石垣で受ける（terrain.ts の setHutFloor）
  const F = hb.floor;
  const floors = hb.height >= 7 ? 2 : 1;
  const big = L >= 15;
  const Lm = big ? L * 0.64 : L;
  const zc = big ? -L / 2 + Lm / 2 : 0;
  const wallH = floors * 2.7 + 0.4;
  const stoneC = C(126, 120, 112);

  // ---- 石垣（土台）
  const baseTop = F;
  const baseBot = hb.y - 1.2;
  P.box(W + 0.5, baseTop - baseBot, L + 0.5, 0, (baseTop + baseBot) / 2, 0, masonry(stoneC), 0, 0,
    [Math.max(1, Math.round(W / 0.55)), Math.max(1, Math.round((baseTop - baseBot) / 0.38)), Math.max(1, Math.round(L / 0.55))]);

  // ---- 壁（板張り・丸太）
  function walls(w: number, h: number, l: number, y0: number, z0: number) {
    const band = st.kind === 'chalet' ? 0.28 : st.kind === 'siding' ? 0.16 : 0.22;
    const dark = st.wall.clone().multiplyScalar(st.kind === 'chalet' ? 0.7 : 0.86);
    P.box(w, h, l, 0, y0 + h / 2, z0, (_x, y) => (Math.floor((y - y0) / band) % 2 ? dark : st.wall), 0, 0, [1, Math.max(1, Math.round(h / band)), 1]);
    // 丸太の山荘：角に丸太の端（白く塗る）
    if (st.kind === 'chalet') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (let y = y0 + 0.14; y < y0 + h; y += band * 2) {
          const g = new THREE.CylinderGeometry(0.13, 0.13, 0.32, 7).rotateZ(Math.PI / 2);
          g.translate(sx * (w / 2 + 0.06), y, z0 + sz * (l / 2 - 0.05));
          P.add(g, st.trim);
          const g2 = new THREE.CylinderGeometry(0.13, 0.13, 0.32, 7).rotateX(Math.PI / 2);
          g2.translate(sx * (w / 2 - 0.05), y + band, z0 + sz * (l / 2 + 0.06));
          P.add(g2, st.trim);
        }
      }
    } else {
      // 角の縦の見切り（白い板）
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(0.14, h, 0.14, sx * (w / 2), y0 + h / 2, z0 + sz * (l / 2), st.trim);
    }
  }
  /** 窓（白い枠と、夜に光るガラス）。side：±1 は長い壁、0 は妻側 */
  function windowsOn(w: number, l: number, y0: number, z0: number, nF: number) {
    for (let fl = 0; fl < nF; fl++) {
      const wy = y0 + 1.45 + fl * 2.7;
      for (let k = -l / 2 + 1.6; k <= l / 2 - 1.4; k += 2.4) {
        for (const sx of [-1, 1]) {
          // 正面の 1 階の真ん中は扉
          if (sx === f && fl === 0 && Math.abs(k) < 1.3) continue;
          P.box(0.08, 1.2, 1.05, sx * (w / 2 + 0.03), wy, z0 + k, st.trim);
          P.box(0.08, 1.0, 0.85, sx * (w / 2 + 0.06), wy, z0 + k, GLASS, 1);
          // 十字の桟
          P.box(0.04, 1.0, 0.06, sx * (w / 2 + 0.1), wy, z0 + k, st.trim);
        }
      }
      // 妻側
      for (const sz of [-1, 1]) for (const kx of w > 8 ? [-w * 0.25, w * 0.25] : [0]) {
        P.box(1.05, 1.2, 0.08, kx, wy, z0 + sz * (l / 2 + 0.03), st.trim);
        P.box(0.85, 1.0, 0.08, kx, wy, z0 + sz * (l / 2 + 0.06), GLASS, 1);
      }
    }
  }
  /** 切妻の屋根（ridge：棟の向き 'z' か 'x'） */
  function roof(w: number, l: number, top: number, z0: number, pitch: number, along: 'z' | 'x') {
    const span = along === 'z' ? w : l, len = along === 'z' ? l : w;
    const rise = span / 2 * pitch, ov = 0.6;
    const a = Math.atan2(rise, span / 2);
    const slopeLen = Math.hypot(span / 2 + ov, (span / 2 + ov) * Math.tan(a));
    const roofC = (_x: number, _y: number, _z: number, tri: number) => tmpC.copy(st.roof).multiplyScalar(0.92 + 0.12 * ((tri >> 1) % 2));
    for (const s of [-1, 1]) {
      const cx = s * (span / 2 + ov) / 2 - 0 * s, cy = top + rise - Math.tan(a) * (span / 2 + ov) / 2;
      if (along === 'z') P.box(slopeLen, 0.16, len + ov * 2, cx, cy, z0, roofC, 0, 0, [1, 1, Math.max(1, Math.round(len / 0.5))], -s * a);
      else P.box(len + ov * 2, 0.16, slopeLen, 0, cy, z0 + cx, roofC, 0, 0, [Math.max(1, Math.round(len / 0.5)), 1, 1], 0, s * a);
    }
    // 棟（てっぺんの押さえ）
    if (along === 'z') P.box(0.3, 0.14, len + ov * 2, 0, top + rise + 0.08, z0, st.roof.clone().multiplyScalar(0.75));
    else P.box(len + ov * 2, 0.14, 0.3, 0, top + rise + 0.08, z0, st.roof.clone().multiplyScalar(0.75));
    // 妻の三角（丸太の山荘は白い板に黒い梁）
    const gable = st.kind === 'chalet' ? st.trim : st.wall;
    for (const s of [-1, 1]) {
      const g = new THREE.BufferGeometry();
      const e = (along === 'z' ? l : w) / 2 * s;
      const h2 = span / 2;
      const v = along === 'z'
        ? [-h2, top, z0 + e, h2, top, z0 + e, 0, top + rise, z0 + e]
        : [e, top, z0 - h2, e, top, z0 + h2, e, top + rise, z0];
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeVertexNormals();
      P.add(g, gable);
      const g2 = g.clone();
      const p2 = g2.attributes.position;
      // 裏側も描く
      p2.setXYZ(0, v[3], v[4], v[5]); p2.setXYZ(1, v[0], v[1], v[2]);
      g2.computeVertexNormals();
      P.add(g2, gable);
      if (st.kind === 'chalet') {
        // 黒い梁（縦と斜め）
        const d = 0.05 * s;
        for (const k of [-0.5, 0, 0.5]) {
          const hh = rise * (1 - Math.abs(k)) * 0.92;
          if (along === 'z') P.box(0.12, hh, 0.06, k * h2, top + hh / 2, z0 + e + d, DOOR);
          else P.box(0.06, hh, 0.12, e + d, top + hh / 2, z0 + k * h2, DOOR);
        }
        if (along === 'z') P.box(span, 0.12, 0.06, 0, top + 0.06, z0 + e + d, DOOR);
        else P.box(0.06, 0.12, span, e + d, top + 0.06, z0, DOOR);
        // 屋根の下の窓（屋根裏）
        if (along === 'z') { P.box(0.9, 0.9, 0.08, 0, top + rise * 0.38, z0 + e + d, st.trim); P.box(0.7, 0.7, 0.09, 0, top + rise * 0.38, z0 + e + d * 1.6, GLASS, 1); }
      }
    }
    return rise;
  }

  // ---- 別棟・物置（本館のまわり）
  if (hb.annex) {
    const shed = hb.annex === 2;
    // 槍ヶ岳山荘は塗り壁の棟と焦げ茶の板張りの棟が混じる。物置は板張り
    if (st.brown && (shed || hash2(Math.round(hb.x), Math.round(hb.z), 5) < 0.45)) { st.wall = st.brown; st.kind = 'board'; }
    else if (shed) { st.wall = C(92, 66, 48); st.kind = 'board'; }
    const nF = shed ? 1 : hb.height >= 7 ? 2 : 1;
    const hA = shed ? 2.3 : nF * 2.7 + 0.4;
    const Fa = F;
    P.box(W + 0.4, Fa - baseBot, L + 0.4, 0, (Fa + baseBot) / 2, 0, masonry(stoneC), 0, 0,
      [Math.max(1, Math.round(W / 0.55)), Math.max(1, Math.round((Fa - baseBot) / 0.38)), Math.max(1, Math.round(L / 0.55))]);
    walls(W, hA, L, Fa, 0);
    if (shed) {
      P.box(0.08, 1.9, 0.9, f * (W / 2 + 0.04), Fa + 0.95, -L * 0.2, DOOR);
      P.box(0.08, 0.5, 0.6, f * (W / 2 + 0.05), Fa + 1.6, L * 0.25, GLASS, 0.6);
    } else {
      windowsOn(W, L, Fa, 0, nF);
      P.box(0.1, 2.1, 1.1, f * (W / 2 + 0.05), Fa + 1.05, 0, DOOR);
    }
    roof(W, L, Fa + hA, 0, shed ? 0.4 : 0.32, 'z');
    return { geo: P.merge() };
  }

  // ---- 本館
  walls(W, wallH, Lm, F, zc);
  windowsOn(W, Lm, F, zc, floors);
  const pitch = st.pitch ?? (st.kind === 'chalet' ? 0.95 : st.kind === 'siding' ? 0.32 : 0.62);
  const rise = roof(W, Lm, F + wallH, zc, pitch, 'z');
  // 正面の扉と、ひさし・石段（広場のある小屋は、入口に透明な波板の風よけ）
  const EN = st.plaza ? 2.1 : 0;
  const Q = new Parts();
  {
    const dz = zc;
    P.box(0.1, 2.1, 1.3, f * (W / 2 + 0.05), F + 1.05, dz, DOOR);
    P.box(0.12, 2.25, 0.1, f * (W / 2 + 0.07), F + 1.12, dz - 0.7, st.trim);
    P.box(0.12, 2.25, 0.1, f * (W / 2 + 0.07), F + 1.12, dz + 0.7, st.trim);
    if (!st.plaza) P.box(1.3, 0.12, 2.2, f * (W / 2 + 0.6), F + 2.3, dz, st.roof, 0, 0, [1, 1, 1], -f * 0.25);
    else {
      const xe = f * (W / 2 + EN / 2), xo = f * (W / 2 + EN), HD = 1.7, HE = 2.5;
      const ALU = C(196, 200, 204);
      // 床（石）
      P.box(EN, F - baseBot, HD * 2, xe, (F + baseBot) / 2, dz, masonry(stoneC));
      // アルミの柱と枠
      for (const sz of [-1, 1]) {
        P.box(0.07, HE, 0.07, xo, F + HE / 2, dz + sz * HD, ALU);
        P.box(0.07, HE, 0.07, f * (W / 2 + 0.06), F + HE / 2, dz + sz * HD, ALU);
        P.box(0.06, HE, 0.06, xo, F + HE / 2, dz + sz * 0.55, ALU);
        P.box(EN, 0.07, 0.07, xe, F + HE, dz + sz * HD, ALU);
        P.box(EN, 0.06, 0.06, xe, F + 1.0, dz + sz * HD, ALU);
      }
      P.box(0.07, 0.07, HD * 2, xo, F + HE, dz, ALU);
      P.box(0.06, 0.06, HD * 2, xo, F + 2.05, dz, ALU);
      // 波板（透明）：面と、細い山を何本も重ねて波に見せる
      Q.box(0.02, HE - 0.05, HD * 2, xo, F + HE / 2, dz, WHITE);
      for (const sz of [-1, 1]) Q.box(EN, HE - 0.05, 0.02, xe, F + HE / 2, dz + sz * HD, WHITE);
      Q.box(EN + 0.2, 0.02, HD * 2 + 0.2, f * (W / 2 + EN / 2 + 0.05), F + HE + 0.08, dz, WHITE, 0, 0, [1, 1, 1], -f * 0.1);
      for (let k = -HD + 0.06; k < HD; k += 0.13) Q.box(0.025, HE - 0.1, 0.035, xo + f * 0.02, F + HE / 2, dz + k, WHITE);
      for (const sz of [-1, 1]) for (let k = 0.06; k < EN; k += 0.13) Q.box(0.035, HE - 0.1, 0.025, f * (W / 2 + k), F + HE / 2, dz + sz * (HD + 0.02), WHITE);
      for (let k = -HD; k < HD; k += 0.13) Q.box(EN + 0.2, 0.025, 0.035, f * (W / 2 + EN / 2 + 0.05), F + HE + 0.1, dz + k, WHITE, 0, 0, [1, 1, 1], -f * 0.1);
    }
    // 石段：扉の前から地面まで、1 段ずつ地面まで積む（宙に浮かない）。
    // 正面へまっすぐ下ろすと登山道にかかる所（合戦小屋）は、壁に沿って横へ下ろす。どの向きも道にかかるなら、段は作らない
    const steps = stairPlan(f, W, EN, dz, F, gAt, (lx, lz) => { const w = world(lx, lz); return trailDistAt(t, w.x, w.z); });
    for (const st2 of steps) P.box(st2.sx, st2.top - st2.bot, st2.sz, st2.x, (st2.top + st2.bot) / 2, st2.z, masonry(stoneC));
  }
  // 煙突（ストーブの煙突）
  P.add(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8).translate(-f * W * 0.22, F + wallH + rise * 0.55 + 0.4, zc + Lm * 0.25), C(60, 60, 64));
  // 太陽光パネル（裏側の屋根）
  if (hb.y > 2000 && !winter) {
    const a = Math.atan(pitch);
    for (let k = 0; k < 3; k++) {
      const pz = zc - Lm * 0.3 + k * 1.3;
      const r = W / 2 * 0.5;
      P.box(1.1, 0.06, 1.2, -f * r, F + wallH + rise * 0.5 + 0.14, pz, (_x, _y, _z, tri) => tmpC.copy(C(28, 40, 74)).multiplyScalar(tri % 4 < 2 ? 1 : 1.25), 0, 0, [1, 1, 1], f * a);
    }
  }
  // ---- 別棟（大きな小屋）：一段低く、棟の向きを変える
  if (big) {
    const La = L - Lm - 0.4;
    const z1 = L / 2 - La / 2;
    const Fa = hb.floorB ?? Math.max(hb.y + 0.3, F - 0.9 - slope * 0.2);
    const Wa = W * 0.86;
    const hA = 3.1;
    // 別棟の土台
    P.box(Wa + 0.4, Fa - baseBot, La + 0.4, 0, (Fa + baseBot) / 2, z1, masonry(stoneC));
    walls(Wa, hA, La, Fa, z1);
    for (const sx of [-1, 1]) for (let k = -La / 2 + 1.4; k <= La / 2 - 1.2; k += 2.4) {
      P.box(0.08, 1.2, 1.05, sx * (Wa / 2 + 0.03), Fa + 1.45, z1 + k, st.trim);
      P.box(0.08, 1.0, 0.85, sx * (Wa / 2 + 0.06), Fa + 1.45, z1 + k, GLASS, 1);
    }
    roof(Wa, La, Fa + hA, z1, Math.min(pitch, 0.5), 'x');
  }
  // ---- 正面のデッキ（ベンチとテーブル）。扉の横から端まで
  const deckD = 2.0, deckL = Math.min(Lm / 2 - 1.1, 8);
  const benchC = C(150, 120, 86), out = outAt(t, hb.name); // 閉まっている小屋は、机・長いす・水の樽を中へしまう
  if (st.plaza) {
    // 石畳の広場（板石を地面に合わせて敷く。入口の風よけの所は空ける）と、木のテーブル
    const T = 1.25, PD = 9.5;
    const v0 = zc - Lm / 2 - 1.5, v1 = zc + Lm / 2 + 1.5;
    const flag = C(158, 152, 142), flagB = C(168, 156, 136);
    for (let u = W / 2 + 0.3 + T / 2; u < W / 2 + 0.3 + PD; u += T) {
      for (let v = v0 + T / 2; v < v1; v += T) {
        if (u < W / 2 + EN + 0.4 && Math.abs(v - zc) < 1.9) continue;
        const h1 = hash2(Math.round(u * 8), Math.round(v * 8), 51), h2 = hash2(Math.round(u * 8), Math.round(v * 8), 52);
        const x = f * u, z = v;
        const gy = gAt(x, z);
        const c = (h2 < 0.3 ? flagB : flag).clone().multiplyScalar(0.8 + 0.3 * h1);
        P.box(T - 0.07, 0.18, T - 0.07, x, gy + 0.02, z, c, 0, (h1 - 0.5) * 0.06);
      }
    }
    if (out) for (const k of [4.2, 8.4, -5.6]) {
      const tx = f * (W / 2 + 1.5), tz = zc + k;
      if (Math.abs(k) > Lm / 2 + 1) continue;
      const gy = gAt(tx, tz) + 0.1;
      P.box(0.8, 0.07, 1.8, tx, gy + 0.72, tz, benchC);
      for (const s of [-1, 1]) {
        P.box(0.08, 0.72, 0.08, tx, gy + 0.36, tz + s * 0.7, benchC);
        P.box(0.3, 0.06, 1.8, tx + s * 0.68, gy + 0.43, tz, benchC);
        P.box(0.07, 0.43, 0.07, tx + s * 0.68, gy + 0.21, tz - 0.7, benchC);
        P.box(0.07, 0.43, 0.07, tx + s * 0.68, gy + 0.21, tz + 0.7, benchC);
      }
    }
  } else if (deckL >= 2.2 && deckFits(f, W, deckD, deckL, zc + 0.95 + deckL / 2, gAt, (lx, lz) => { const w = world(lx, lz); return trailDistAt(t, w.x, w.z); })) {
    const dzc = zc + 0.95 + deckL / 2;
    const dx0 = f * (W / 2 + 0.25 + deckD / 2);
    const gd = Math.max(gAt(dx0, dzc - deckL / 2), gAt(dx0, dzc + deckL / 2), gAt(f * (W / 2 + 0.25 + deckD), dzc));
    const deckY = Math.max(gd + 0.12, Math.min(F, gd + 1.2));
    P.box(deckD, 0.1, deckL, dx0, deckY - 0.05, dzc, (_x, _y, _z, tri) => tmpC.copy(WOOD).multiplyScalar(0.85 + 0.25 * ((tri >> 1) % 2)), 0, 0, [Math.round(deckD / 0.18), 1, 1]);
    for (const sz of [-1, 1]) for (const sx of [0, 1]) {
      const px = f * (W / 2 + 0.35 + sx * (deckD - 0.2)), pz = dzc + sz * (deckL / 2 - 0.1);
      const gy = gAt(px, pz);
      if (deckY - gy > 0.15) P.box(0.12, deckY - gy + 0.3, 0.12, px, (deckY + gy - 0.3) / 2, pz, WOOD.clone().multiplyScalar(0.7));
    }
    // テーブルとベンチ（荒い木）
    if (out) for (let k = -deckL / 2 + 1.3; k <= deckL / 2 - 1.2; k += 2.6) {
      const tx = dx0, tz = dzc + k;
      P.box(0.7, 0.06, 1.5, tx, deckY + 0.72, tz, benchC);
      P.box(0.08, 0.72, 0.08, tx, deckY + 0.36, tz - 0.6, benchC);
      P.box(0.08, 0.72, 0.08, tx, deckY + 0.36, tz + 0.6, benchC);
      for (const s of [-1, 1]) {
        P.box(0.28, 0.05, 1.5, tx + s * 0.62, deckY + 0.42, tz, benchC);
        P.box(0.06, 0.42, 0.06, tx + s * 0.62, deckY + 0.21, tz - 0.6, benchC);
        P.box(0.06, 0.42, 0.06, tx + s * 0.62, deckY + 0.21, tz + 0.6, benchC);
      }
    }
  } else if (out) {
    // 小さな小屋：壁ぎわにベンチ 1 つ
    const bz = zc + 1.8, bx = f * (W / 2 + 0.3);
    const gy = gAt(bx, bz);
    P.box(0.32, 0.05, 1.6, bx, gy + 0.42, bz, benchC);
    for (const s of [-1, 1]) P.box(0.06, 0.42, 0.06, bx, gy + 0.21, bz + s * 0.65, benchC);
  }
  // 水のドラム缶（青い樽と蛇口）。正面の端
  if (!st.plaza && out) {
    const z = zc + f * 0 + (Lm / 2 - 0.6) * -1;
    const x = f * (W / 2 + 0.45);
    const gy = gAt(x, z);
    for (let k = 0; k < 2; k++) {
      const zz = z + k * 0.7;
      const g = new THREE.CylinderGeometry(0.29, 0.29, 0.9, 12).translate(x, gy + 0.45, zz);
      P.add(g, (_x, y) => (Math.abs(y - (gy + 0.3)) < 0.03 || Math.abs(y - (gy + 0.62)) < 0.03 ? C(30, 70, 140) : C(40, 96, 176)));
      P.box(0.12, 0.05, 0.05, x + f * 0.32, gy + 0.18, zz, C(170, 170, 170));
    }
  }
  if (st.noBoard) return { geo: P.merge() };
  // 看板の板（名前は別の面に描く）
  // 広場のある小屋は、入口の風よけのすぐ上に
  const bw = st.plaza ? 3.6 : Math.min(Lm * 0.6, floors > 1 ? 5.5 : 3.6), bh = st.plaza ? 0.72 : floors > 1 ? 0.9 : 0.6;
  const by = st.plaza ? F + 2.75 + bh : F + wallH - 0.05;
  P.box(0.1, bh + 0.12, bw + 0.12, f * (W / 2 + 0.12), by - bh / 2, zc, C(40, 30, 24));
  return {
    geo: P.merge(),
    board: { x: f * (W / 2 + 0.18), y: by - bh / 2, z: zc, ry: f > 0 ? Math.PI / 2 : -Math.PI / 2, w: bw, h: bh },
    clear: Q.list.length ? Q.merge() : undefined,
  };
}

/** 小屋の名前の看板（焦げ茶の板に白い字。wood は白木の板に黒い字） */
export function boardTexture(name: string, wood = false, ratio = 16 / 3): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round(512 / ratio);
  const g = c.getContext('2d')!;
  g.fillStyle = wood ? '#b98552' : '#3a2a1e';
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 0.15;
  for (let i = 0; i * 11 < c.height; i++) { g.fillStyle = i % 2 ? '#20160e' : wood ? '#e2b483' : '#5a4430'; g.fillRect(0, i * 11, c.width, 3); }
  g.globalAlpha = 1;
  g.fillStyle = wood ? '#1d1712' : '#f4efe4';
  const chars = [...name], tall = ratio < 1;
  // 縦長の板は縦書き
  const size = tall ? Math.floor(Math.min(c.width * 0.72, (c.height * 0.92) / chars.length)) : Math.min(Math.round(c.height * 0.73), Math.floor(480 / Math.max(1, chars.length)));
  g.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (tall) chars.forEach((q, i) => g.fillText(q, c.width / 2, (c.height * (i + 0.5)) / chars.length));
  else g.fillText(name, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
