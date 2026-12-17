// 山頂標柱（木の柱に山の名前と標高を縦書き）と、小さな石積み（ケルン）。近くの山頂にだけ置く
import * as THREE from 'three';
import { heightAt, type Terrain, type Place } from '../sim/terrain.ts';
import { peakDef } from '../sim/mountains.ts';
import { LAYER_NEAR } from './shared.ts';

function plateTexture(name: string, alt: number): THREE.CanvasTexture {
  const W = 128, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // 木目の板
  g.fillStyle = '#efe6d2';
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
const postMat = new THREE.MeshLambertMaterial({ color: 0x7a5a38 });
const stoneMat = new THREE.MeshLambertMaterial({ color: 0x8a8680 });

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
  g.rotation.y = Math.atan2(top.x - x, top.z - z);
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
      if (mm && mm !== postMat && mm !== stoneMat) { mm.map?.dispose(); mm.dispose(); }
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
    },
    clear() { for (const k of [...live.keys()]) drop(k); },
  };
}
