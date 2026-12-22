// 夜の登山者のヘッドランプの光。近くの人は 1 人ずつ、富士山の開山期の夜は、吉田・須走ルートを登る光の列も描く。
// 北アルプスでは、夏と秋の晴れた夜明け前に、小屋からご来光の山頂へ向かう光の列（15-7）
import * as THREE from 'three';
import { TOP_N } from '../sim/fuji.ts';
import { fujiOpen } from '../sim/fujirules.ts';
import { planRoute } from '../sim/route.ts';
import { heightAt, placeByName, type Terrain } from '../sim/terrain.ts';
import { hash2 } from '../sim/trees.ts';
import type { GameState } from '../sim/state.ts';
import { LAYER_FAR, LAYER_NEAR } from './shared.ts';

const MAX = 420;
/** 列の区間（下の小屋から山頂まで）と、人の間隔（m）。間隔は推定 */
const FROM = '太子館', GAP = 9;
/** 北アルプスの夜明け前：小屋 → ご来光を見る山頂。人の間隔（m）は推定 */
const DAWN: [string, string][] = [['燕山荘', '燕岳'], ['槍ヶ岳山荘', '槍ヶ岳'], ['穂高岳山荘', '涸沢岳']], DAWN_GAP = 26;

export function createLamps() {
  const group = new THREE.Group();
  const make = (layer: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffefc8, size: layer === LAYER_NEAR ? 4 : 2.6, sizeAttenuation: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.layers.set(layer);
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const near = make(LAYER_NEAR), far = make(LAYER_FAR);
  type Line = { x: number; z: number; s: number }[];
  let lines: Line[] = [], lineOf: Terrain | null = null;

  /** 光の列の通る道（一度だけ引く） */
  function path(t: Terrain) {
    if (lineOf === t) return lines;
    lineOf = t; lines = [];
    for (const [from, to] of t.region.id === 'fuji' ? [[FROM, TOP_N]] : t.region.id === 'alps' ? DAWN : []) {
      const a = placeByName(t, from), b = placeByName(t, to), r = a && b ? planRoute(t, [a, b]) : null;
      if (!r) continue;
      let s = 0;
      lines.push(r.pts.map((p, i) => { if (i) s += Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z); return { x: p.x, z: p.z, s }; }));
    }
    return lines;
  }

  function update(s: GameState, night: boolean, inNear: (x: number, z: number, m?: number) => boolean) {
    group.visible = night;
    if (!night) return;
    const t = s.terrain, put = [{ m: near, n: 0 }, { m: far, n: 0 }];
    const add = (x: number, y: number, z: number) => {
      const q = put[inNear(x, z, 3) ? 0 : 1];
      if (q.n < MAX) (q.m.geometry.attributes.position as THREE.BufferAttribute).setXYZ(q.n++, x, y, z);
    };
    for (const n of s.npcs) if (n.kind !== 'staff' && n.trouble !== 'nolamp') add(n.x + Math.sin(n.heading) * 0.15, n.y + 1.62, n.z + Math.cos(n.heading) * 0.15);
    const fuji = t.region.id === 'fuji';
    const walk = fuji ? fujiOpen('yoshida', s.season.month, s.season.day) && s.clock > 0.5 && s.clock < 5.2
      : t.region.id === 'alps' && (s.season.id === 'summer' || s.season.id === 'autumn') && s.weather.now.cloud < 0.5 && s.clock < 12 && s.sun.elev > -15 && s.sun.elev < -2;
    if (walk) {
      const G = fuji ? GAP : DAWN_GAP;
      for (const L of path(t)) {
        // 前へゆっくり進み続ける。自分のすぐそばは、本物の登山者にまかせて描かない
        const len = L[L.length - 1].s, shift = (s.clock * 3600 * 0.2) % G, k0 = Math.floor((s.clock * 3600 * 0.2) / G);
        let i = 1;
        for (let k = 0; k * G + shift < len; k++) {
          const id = k - k0;
          if (hash2(id, 7, 3) < 0.3) continue;
          const d = Math.min(len, k * G + shift + 5 * hash2(id, 3, 9));
          while (i > 1 && L[i - 1].s > d) i--;
          while (i < L.length - 1 && L[i].s < d) i++;
          const a = L[i - 1], b = L[i], u = (d - a.s) / (b.s - a.s || 1), x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u;
          if (Math.hypot(x - s.player.x, z - s.player.z) > 60) add(x, heightAt(t, x, z) + 1.6, z);
        }
      }
    }
    for (const q of put) { q.m.geometry.setDrawRange(0, q.n); q.m.geometry.attributes.position.needsUpdate = true; }
  }
  return { group, update };
}
