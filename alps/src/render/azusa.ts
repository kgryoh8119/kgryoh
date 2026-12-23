// 梓川の白い川原の石：足もとのまわりにだけ置く。川の形は sim/azusa.ts。橋のまわりは、それぞれの橋の描画が石を置く
import * as THREE from 'three';
import { azusaAt, azusaShore } from '../sim/azusa.ts';
import { kappaShore } from '../sim/kappabashi.ts';
import { myoShore } from '../sim/myojin.ts';
import { shiShore } from '../sim/shinmura.ts';
import { taishoShore } from '../sim/taisho.ts';
import type { Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import { yokShore } from '../sim/yokoo.ts';
import { carpenter } from './kappabashi.ts';
import type { Buf } from './landmarks.ts';

const C = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
const STONES = [C(218, 216, 208), C(196, 194, 188), C(172, 172, 170), C(150, 150, 150)];
/** 石を置く半径と、置くかを決める升（m） */
const R = 72, Q = 1.5;

export function buildRiverStones(b: Buf, t: Terrain, px: number, pz: number, inNear: (x: number, z: number, m?: number) => boolean, surf: (x: number, z: number) => number) {
  if (!t.kappa || t.season.id === 'winter') return;
  let any = false;
  for (let z = -R; z <= R && !any; z += 10) for (let x = -R; x <= R; x += 10) if (azusaAt(px + x, pz + z)) { any = true; break; }
  if (!any) return;
  const { stone } = carpenter(b, true);
  for (let j = Math.floor((pz - R) / Q); j <= (pz + R) / Q; j++) for (let i = Math.floor((px - R) / Q); i <= (px + R) / Q; i++) {
    const r = hash2(i, j, 171);
    if (r > 0.2) continue;
    const x = (i + 0.9 * hash2(i, j, 172)) * Q, z = (j + 0.9 * hash2(i, j, 173)) * Q;
    if (Math.hypot(x - px, z - pz) > R || !azusaAt(x, z) || !inNear(x, z, 3)) continue;
    if ((kappaShore(x, z) ?? myoShore(x, z) ?? yokShore(x, z) ?? shiShore(x, z) ?? taishoShore(x, z))?.k) continue;
    const s = azusaShore(x, z);
    if (!s || s.k < 0.6) continue;
    const y = surf(x, z), id = i * 131 + j;
    if (s.gravel > 0.5) stone(x, y + 0.02, z, 0.09 + 0.36 * hash2(i, j, 174) ** 2.4, id, STONES[Math.floor(hash2(i, j, 175) * 3.4)], 0.6);
    else if (s.water > 0.5 && r < 0.045) stone(x, y - 0.02, z, 0.16 + 0.32 * hash2(i, j, 174), id, STONES[1 + (Math.abs(id) % 3)], 0.55);
  }
}
