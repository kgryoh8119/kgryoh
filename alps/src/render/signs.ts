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
/** 頂上に祠がある山 */
const SHRINE = new Set(['槍ヶ岳', '奥穂高岳']);

function makeSign(pl: Place, t: Terrain): THREE.Group {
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

/** 小屋の前の道標：登山道を両方へたどり、最初に出会う山頂・小屋・登山口の名前を書く */
function makeGuidepost(hb: HutBox, t: Terrain): THREE.Group | null {
  const hit = nearestTrail(t, hb.x, hb.z);
  const tr = hit.trail, pts = tr.pts;
  const cands = t.places.filter((p) => (p.kind === 'peak' || p.kind === 'hut' || p.kind === 'trailhead' || p.kind === 'col') && p.name !== hb.name);
  const arms: { name: string; dx: number; dz: number }[] = [];
  for (const dir of [-1, 1]) {
    let found: string | null = null;
    let acc = 0;
    for (let i = hit.index + dir; i >= 0 && i < pts.length && acc < 9000; i += dir) {
      acc += Math.hypot(pts[i].x - pts[i - dir].x, pts[i].z - pts[i - dir].z);
      if (acc < 80) continue;
      const q = pts[i];
      const pl = cands.find((p) => Math.hypot(p.x - q.x, p.z - q.z) < 45);
      if (pl) { found = shortName(pl.name); break; }
    }
    if (!found) continue;
    const a = pts[hit.index], b = pts[Math.max(0, Math.min(pts.length - 1, hit.index + dir * 4))];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    arms.push({ name: found, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
  }
  if (!arms.length) return null;
  const g = new THREE.Group();
  // 道のはし（小屋の側）に立てる
  const p0 = hit.pt;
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
    const tex = armTexture(`${a.name} 方面`);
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
      if (mm && ![postMat, stoneMat, benchMark, shrineMat, roofMat, boardMat].includes(mm)) { mm.map?.dispose(); mm.dispose(); }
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
        const k = `hut:${hb.placeId}`;
        const d = Math.hypot(hb.x - x, hb.z - z);
        if (d < 350 && !live.has(k)) { const g = makeGuidepost(hb, t) ?? new THREE.Group(); live.set(k, g); group.add(g); }
        else if (d > 550 && live.has(k)) drop(k);
      }
    },
    clear() { for (const k of [...live.keys()]) drop(k); },
  };
}
