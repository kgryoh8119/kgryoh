// 山頂標柱（木の柱に山の名前と標高を縦書き）と、小さな石積み（ケルン）・三角点・祠。近くの山頂にだけ置く
// 小屋の前の道標（焦げ茶の板に白い字で「〇〇方面」）も、近くの小屋にだけ置く
import * as THREE from 'three';
import { heightAt, nearestTrail, type Terrain, type Place, type HutBox } from '../sim/terrain.ts';
import { peakDef } from '../sim/mountains.ts';
import { LAYER_NEAR } from './shared.ts';

function plateTexture(name: string, alt: number): THREE.CanvasTexture {
  const W = 128, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // 木目の板
  // 風雨にさらされた白っぽい木
  g.fillStyle = '#ddd3c0';
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.12;
  for (let i = 0; i < 26; i++) {
    g.fillStyle = i % 2 ? '#8a6a40' : '#c8a878';
    g.fillRect(0, (i * 37) % H, W, 2 + (i % 3));
  }
  g.globalAlpha = 1;
  // 縦書きの山の名前
  const chars = [...name];
  const size = Math.min(64, Math.floor((H - 150) / chars.length));
  g.fillStyle = '#1a1410';
  g.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  chars.forEach((ch, i) => g.fillText(ch, W / 2, 30 + size / 2 + i * size * 1.02));
  // 標高
  g.font = 'bold 26px system-ui, sans-serif';
  g.save();
  g.translate(W / 2, H - 62);
  g.fillText(`${alt.toLocaleString()}`, 0, 0);
  g.font = '20px system-ui, sans-serif';
  g.fillText('m', 0, 28);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const postGeo = new THREE.BoxGeometry(0.16, 1.7, 0.16).translate(0, 0.85, 0);
const capGeo = new THREE.ConeGeometry(0.13, 0.14, 4).rotateY(Math.PI / 4).translate(0, 1.77, 0);
const postMat = new THREE.MeshLambertMaterial({ color: 0x8a7a64 });
const stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8680, flatShading: true });
const benchMark = new THREE.MeshLambertMaterial({ color: 0xd6d2c8 });
const shrineMat = new THREE.MeshLambertMaterial({ color: 0x5a4030 });
const roofMat = new THREE.MeshLambertMaterial({ color: 0x6a6e72 });
const boardMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1e });
/** 頂上に祠がある山（槍ヶ岳は別に作る） */
const SHRINE = new Set(['奥穂高岳']);

/**
 * 槍ヶ岳の頂上の祠の場所：登山道が登り着いた点から、登ってきた向きにまっすぐ 2.4 m 先
 * （頂上の岩を並べるときも、ここは空ける）
 */
export function shrineSpot(t: Terrain, pl: Place): { x: number; z: number; yaw: number } | null {
  if (pl.name !== '槍ヶ岳') return null;
  // 穂先を作り直した地形では、山頂の岩場の北の端
  if (t.yari) return { ...t.yari.shrine };
  const top = pl.top ?? pl;
  const hit = nearestTrail(t, top.x, top.z);
  const P = hit.trail.pts;
  const a = P[Math.max(0, hit.index - 2)], b = P[Math.min(P.length - 1, hit.index + 2)];
  const low = a.y < b.y ? a : b;
  let dx = top.x - low.x, dz = top.z - low.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  // 祠の正面は登ってくる人のほう
  return { x: top.x + dx * 2.4, z: top.z + dz * 2.4, yaw: Math.atan2(-dx, -dz) };
}

/** 風雨で白っぽくなった木 */
const oldWood = new THREE.MeshLambertMaterial({ color: 0xa8a294 });
const oldWoodD = new THREE.MeshLambertMaterial({ color: 0x6e685e });
const shrineDark = new THREE.MeshLambertMaterial({ color: 0x2c2620 });

/** 板の字（canvas）：背景色・字の行（色・大きさ・字） */
function boardTex(w: number, h: number, bg: string, lines: { text: string; color: string; size: number; y: number; x?: number; font?: string }[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // 木目
  g.globalAlpha = 0.16;
  for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#6a5a44' : '#ffffff'; g.fillRect(0, (i * 29) % h, w, 1 + (i % 3)); }
  g.globalAlpha = 1;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const L of lines) {
    g.fillStyle = L.color;
    g.font = L.font ?? `bold ${L.size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
    g.fillText(L.text, L.x ?? w / 2, L.y);
  }
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

/** 槍ヶ岳の頂上：岩の上の小さな木の祠（正面の下に「槍ヶ岳」の板）と、立てかけた「奉納 槍ヶ岳 3180m」の板 */
function makeYariSummit(pl: Place, t: Terrain): THREE.Group {
  const g = new THREE.Group();
  const sp = shrineSpot(t, pl)!;
  g.position.set(sp.x, heightAt(t, sp.x, sp.z), sp.z);
  g.rotation.y = sp.yaw;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, rz = 0, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.set(rx, 0, rz);
    g.add(b);
    return b;
  };
  // 台：丸太を井桁に組んで石で押さえる
  for (let k = 0; k < 3; k++) {
    for (const s of [-1, 1]) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, k % 2 ? 0.95 : 0.8, 7), oldWood);
      if (k % 2) { lg.rotation.z = Math.PI / 2; lg.position.set(0, 0.07 + k * 0.12, s * 0.32); } else { lg.rotation.x = Math.PI / 2; lg.position.set(s * 0.36, 0.07 + k * 0.12, 0); }
      g.add(lg);
    }
  }
  for (let i = 0; i < 6; i++) {
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.05, 0), stoneMat);
    st.position.set(Math.cos(i * 1.1) * 0.55, 0.08, Math.sin(i * 1.1) * 0.5);
    st.rotation.set(i, i * 2, 0);
    g.add(st);
  }
  const y0 = 0.36;
  // 床板と、正面の下の「槍ヶ岳」の板
  box(0.86, 0.06, 0.7, 0, y0, 0, oldWood);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.2), new THREE.MeshLambertMaterial({
    map: boardTex(310, 100, '#6a5c4c', [{ text: '槍ヶ岳', color: '#ece6da', size: 74, y: 54 }]),
  }));
  plate.position.set(0, y0 - 0.12, 0.36);
  g.add(plate);
  box(0.66, 0.22, 0.03, 0, y0 - 0.12, 0.345, oldWoodD);
  // 柱と壁（正面は格子の扉）
  const bodyH = 0.62, bw = 0.66, bd = 0.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.06, bodyH, 0.06, sx * bw / 2, y0 + bodyH / 2, sz * bd / 2, oldWood);
  box(0.03, bodyH, bd, -bw / 2, y0 + bodyH / 2, 0, oldWood);
  box(0.03, bodyH, bd, bw / 2, y0 + bodyH / 2, 0, oldWood);
  box(bw, bodyH, 0.03, 0, y0 + bodyH / 2, -bd / 2, oldWood);
  box(bw - 0.06, bodyH - 0.06, 0.02, 0, y0 + bodyH / 2, bd / 2 - 0.02, shrineDark);
  for (let k = -2; k <= 2; k++) box(0.025, bodyH - 0.08, 0.03, k * 0.12, y0 + bodyH / 2, bd / 2 + 0.005, oldWood);
  for (const yy of [0.18, 0.44]) box(bw - 0.06, 0.025, 0.03, 0, y0 + yy, bd / 2 + 0.006, oldWood);
  // 屋根：板を重ねた切妻（前後に長く張り出す）
  const top = y0 + bodyH, rise = 0.26, half = bw / 2 + 0.16, len = bd + 0.42;
  const a = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const r = box(Math.hypot(half, rise) + 0.02, 0.035, len / 5 + 0.01, s * half / 2, top + rise / 2 + 0.02, -len / 2 + (k + 0.5) * (len / 5), k % 2 ? oldWood : oldWoodD, -s * a);
      r.position.y += (k % 2) * 0.006;
    }
  }
  box(0.08, 0.06, len + 0.04, 0, top + rise + 0.04, 0, oldWoodD);
  // 妻の三角
  for (const sz of [-1, 1]) {
    const tri = new THREE.BufferGeometry();
    const z = sz * bd / 2;
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-bw / 2, top, z, bw / 2, top, z, 0, top + rise, z], 3));
    tri.computeVertexNormals();
    const m = new THREE.Mesh(tri, new THREE.MeshLambertMaterial({ color: 0xa8a294, side: THREE.DoubleSide }));
    g.add(m);
  }
  // 奉納の板（白っぽい板に赤い「奉納」、彫った「槍ヶ岳」、標高）：祠の横に立てかける
  {
    const tex = boardTex(512, 170, '#cfc8ba', [
      { text: '奉　納', color: '#c0281c', size: 34, y: 30 },
      { text: '槍ヶ岳', color: '#f6f2ea', size: 96, y: 108 },
      { text: '3180m', color: '#2a2420', size: 24, y: 70, x: 440, font: 'bold 24px system-ui, sans-serif' },
    ]);
    const bdM = new THREE.MeshLambertMaterial({ map: tex });
    const brd = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.29, 0.03), [oldWood, oldWood, oldWood, oldWood, bdM, oldWood]);
    // 祠は岩場の北東の角にあるので、板は岩場の内側（祠の西）に置く
    brd.position.set(-(bw / 2 + 0.42), 0.3, 0.18);
    brd.rotation.set(-0.32, 0.35, -0.05);
    g.add(brd);
  }
  // 三角点（白っぽい石の角柱）
  const bm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18).translate(0, 0.08, 0), benchMark);
  bm.position.set(-0.9, heightAt(t, sp.x - 0.9, sp.z) - g.position.y, 0.9);
  g.add(bm);
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

function makeSign(pl: Place, t: Terrain): THREE.Group {
  if (pl.name === '槍ヶ岳') return makeYariSummit(pl, t);
  const g = new THREE.Group();
  const top = pl.top ?? pl;
  // 道の真ん中をふさがないよう、山頂の点から少しずらす
  const ox = 1.4, oz = 0.9;
  const x = top.x + ox, z = top.z + oz;
  g.position.set(x, heightAt(t, x, z), z);
  const post = new THREE.Mesh(postGeo, postMat);
  const cap = new THREE.Mesh(capGeo, postMat);
  const alt = peakDef(pl.name)?.alt ?? Math.round(pl.y);
  const mat = new THREE.MeshLambertMaterial({ map: plateTexture(pl.name, alt) });
  // 四面のうち 2 面に名前
  for (const r of [0, Math.PI]) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.56 * 1.0), mat);
    plate.position.set(Math.sin(r) * 0.081, 1.25, Math.cos(r) * 0.081);
    plate.rotation.y = r;
    plate.scale.y = 1.6;
    g.add(plate);
  }
  g.add(post, cap);
  // 石積み
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, rr = 0.35 + (i % 3) * 0.12;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + (i % 4) * 0.04, 0), stoneMat);
    st.position.set(Math.cos(a) * rr, 0.06 + (i > 5 ? 0.16 : 0), Math.sin(a) * rr);
    st.rotation.set(i, i * 2, i * 3);
    g.add(st);
  }
  // 三角点（白っぽい石の角柱。頭に十字）
  {
    const bm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18).translate(0, 0.08, 0), benchMark);
    bm.position.set(-1.1, heightAt(t, x - 1.1, z + 0.6) - g.position.y, 0.6);
    g.add(bm);
  }
  // 祠（石を積んだ台の上）
  if (SHRINE.has(pl.name)) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8, 3, 2, 3).translate(0, 0.35, 0), stoneMat);
    base.position.set(0.2, 0, -1.6);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.38).translate(0, 0.91, 0), shrineMat);
    body.position.copy(base.position);
    g.add(base, body);
    for (const sgn of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.56), roofMat);
      r.position.set(base.position.x + sgn * 0.14, 1.2, base.position.z);
      r.rotation.z = -sgn * 0.6;
      g.add(r);
    }
  }
  g.rotation.y = Math.atan2(top.x - x, top.z - z);
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

/** 道標の板の字（焦げ茶に白） */
function armTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 72;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3e2c1e';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#f2ede2';
  const size = Math.min(44, Math.floor(360 / Math.max(1, [...text].length)));
  g.font = `bold ${size}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`;
  g.textBaseline = 'middle';
  g.fillText(text, 14, c.height / 2 + 2);
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  return tx;
}

const shortName = (n: string) => n.replace(/（.*?）/g, '');

/** 小屋の前の道標：近くを通る登山道をそれぞれ両方へたどり、最初に出会う山頂・小屋・登山口の名前と道のりを書く
 *  （すぐ近くの山頂は「〇〇頂上 0.2km」） */
function makeGuidepost(hb: HutBox, t: Terrain): THREE.Group | null {
  const hit = nearestTrail(t, hb.x, hb.z);
  const p0 = hit.pt;
  const cands = t.places.filter((p) => (p.kind === 'peak' || p.kind === 'hut' || p.kind === 'trailhead' || p.kind === 'col') && p.name !== hb.name);
  const arms: { name: string; km: number; dx: number; dz: number }[] = [];
  for (const T of t.trails) {
    const pts = T.pts;
    let bi = -1, bd = 30;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - p0.x, pts[i].z - p0.z);
      if (d < bd) { bd = d; bi = i; }
    }
    if (bi < 0) continue;
    for (const dir of [-1, 1]) {
      let found: Place | null = null;
      let acc = bd;
      for (let i = bi + dir; i >= 0 && i < pts.length && acc < 12000; i += dir) {
        acc += Math.hypot(pts[i].x - pts[i - dir].x, pts[i].z - pts[i - dir].z);
        if (acc < 80) continue;
        const q = pts[i];
        const pl = cands.find((p) => Math.hypot((p.top ?? p).x - q.x, (p.top ?? p).z - q.z) < 45);
        if (pl) { found = pl; break; }
      }
      if (!found) continue;
      const a = pts[bi], b = pts[Math.max(0, Math.min(pts.length - 1, bi + dir * 4))];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const name = shortName(found.name) + (found.kind === 'peak' && acc < 1500 ? '頂上' : '');
      const old = arms.findIndex((q) => q.name === name);
      if (old >= 0) { if (arms[old].km <= acc / 1000) continue; arms.splice(old, 1); }
      arms.push({ name, km: acc / 1000, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
    }
  }
  arms.sort((p, q) => p.km - q.km);
  arms.length = Math.min(arms.length, 4);
  if (!arms.length) return null;
  const g = new THREE.Group();
  // 道のはし（小屋の側）に立てる
  let nx = hb.x - p0.x, nz = hb.z - p0.z;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl; nz /= nl;
  const x = p0.x + nx * 1.3, z = p0.z + nz * 1.3;
  g.position.set(x, heightAt(t, x, z), z);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 2.1, 0.13).translate(0, 1.05, 0), boardMat);
  g.add(post);
  arms.forEach((a, k) => {
    const arm = new THREE.Group();
    arm.position.y = 1.75 - k * 0.3;
    // 板の向き：x を行き先へ
    arm.rotation.y = Math.atan2(-a.dz, a.dx);
    const tex = armTexture(`${a.name} ${a.km.toFixed(1)}km`);
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const L = 1.15, H = 0.2;
    const board = new THREE.Mesh(new THREE.BoxGeometry(L, H, 0.035).translate(L / 2 + 0.05, 0, 0), boardMat);
    arm.add(board);
    for (const side of [1, -1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.04, H - 0.03), mat);
      pl.position.set(L / 2 + 0.05, 0, side * 0.019);
      // 裏の面は向きを変える（どちらから見ても字が読める）
      if (side < 0) pl.rotation.y = Math.PI;
      arm.add(pl);
    }
    g.add(arm);
  });
  g.traverse((c) => { c.layers.set(LAYER_NEAR); (c as THREE.Mesh).castShadow = true; });
  return g;
}

export interface Signs {
  group: THREE.Group;
  update(t: Terrain, x: number, z: number): void;
  clear(): void;
}

export function createSigns(): Signs {
  const group = new THREE.Group();
  const live = new Map<string, THREE.Group>();
  let lastT: Terrain | null = null;
  function drop(k: string) {
    const g = live.get(k)!;
    group.remove(g);
    g.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && m.geometry !== postGeo && m.geometry !== capGeo) m.geometry.dispose();
      const mm = m.material as THREE.MeshLambertMaterial | undefined;
      const mats = Array.isArray(m.material) ? m.material as THREE.MeshLambertMaterial[] : mm ? [mm] : [];
      for (const q of mats) if (![postMat, stoneMat, benchMark, shrineMat, roofMat, boardMat, oldWood, oldWoodD, shrineDark].includes(q)) { q.map?.dispose(); q.dispose(); }
    });
    live.delete(k);
  }
  return {
    group,
    update(t, x, z) {
      if (t !== lastT) { for (const k of [...live.keys()]) drop(k); lastT = t; }
      for (const pl of t.places) {
        if (pl.kind !== 'peak') continue;
        const top = pl.top ?? pl;
        const d = Math.hypot(top.x - x, top.z - z);
        if (d < 400 && !live.has(pl.id)) { const g = makeSign(pl, t); live.set(pl.id, g); group.add(g); }
        else if (d > 650 && live.has(pl.id)) drop(pl.id);
      }
      for (const hb of t.huts) {
        if (hb.annex) continue;
        const k = `hut:${hb.placeId}`;
        const d = Math.hypot(hb.x - x, hb.z - z);
        if (d < 350 && !live.has(k)) { const g = makeGuidepost(hb, t) ?? new THREE.Group(); live.set(k, g); group.add(g); }
        else if (d > 550 && live.has(k)) drop(k);
      }
    },
    clear() { for (const k of [...live.keys()]) drop(k); },
  };
}
