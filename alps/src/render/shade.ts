// 山の陰：粗い格子で出した「陰の高さ」（sim/shade.ts）を 1 枚の絵にして、全部の材質で太陽の光だけに掛ける
import * as THREE from 'three';
import { clamp, smoothstep } from '../sim/noise.ts';
import { buildShadeGrid, keepShade, sweepShade, SUN_OFF, type Rings3, type ShadeGrid } from '../sim/shade.ts';
import type { Terrain } from '../sim/terrain.ts';
import { U } from './shared.ts';

/** 太陽がこれだけ動いたら計算し直す（度。時計で約 2 分）と、入れ替えにかける時間（秒） */
const STEP = 0.4, BLEND = 2;

export interface MountainShade {
  setTerrain(t: Terrain, rings: Rings3 | null): void;
  setQuality(low: boolean): void;
  /** over：曇り 0〜1。描く前に呼び、描き終えたら off() */
  update(elev: number, azim: number, over: number, dt: number): void;
  off(): void;
  /** 計算した回数と、最後の計算の時間（ms） */
  stat: { n: number; ms: number };
}

export function createMountainShade(): MountainShade {
  let src: { t: Terrain; rings: Rings3 | null } | null = null, low = false, g: ShadeGrid | null = null, key: Float32Array | null = null;
  let buf: Float32Array | null = null;
  // 2 枚を交互に使う：1 枚に新しい陰を入れ、もう 1 枚からなめらかに入れ替える
  const tex: THREE.DataTexture[] = [], sun = [new THREE.Vector2(-999, 0), new THREE.Vector2(-999, 0)];
  let cur = 0, k = 1;
  const make = () => {
    if (!src) return;
    g = buildShadeGrid(src.t, src.rings, low && src.t.region.id === 'alps');
    key = src.t.h;
    U.uShadeLift.value.set(g.lift, g.soft);
    if (src.rings) keepShade(src.t, g);
    buf = new Float32Array(g.w * g.h);
    for (const t of tex) t.dispose();
    for (let i = 0; i < 2; i++) {
      const t = tex[i] = new THREE.DataTexture(new Uint16Array(g.w * g.h), g.w, g.h, THREE.RedFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false;
      sun[i].set(-999, 0);
    }
    U.uShadeBox.value.set(g.x0, g.z0, 1 / (g.w * g.cell), 1 / (g.h * g.cell));
    U.uShadeOff.value.set(0.5 / g.w, 0.5 / g.h);
    k = 1;
  };
  const fill = (i: number, elev: number, azim: number) => {
    const t0 = performance.now(), d = tex[i].image.data as Uint16Array;
    sweepShade(g!, elev, azim, buf!);
    for (let q = 0; q < d.length; q++) d[q] = THREE.DataUtils.toHalfFloat(buf![q] < -1000 ? -1000 : buf![q]);
    tex[i].needsUpdate = true;
    sun[i].set(elev, azim);
    api.stat.n++; api.stat.ms = performance.now() - t0;
  };
  const moved = (i: number, elev: number, azim: number) => Math.hypot(elev - sun[i].x, (azim - sun[i].y) * Math.cos(elev * Math.PI / 180));
  const api: MountainShade = {
    stat: { n: 0, ms: 0 },
    setTerrain(t, rings) { src = { t, rings }; if (key !== t.h) g = null; },
    setQuality(v) { if (v !== low) { low = v; if (src?.t.region.id === 'alps') g = null; } },
    update(elev, azim, over, dt) {
      const on = elev < SUN_OFF ? 0 : 1 - smoothstep(0.7, 0.85, over);
      U.uShadeOn.value = 0;
      if (on <= 0 || !src) return;
      if (!g) make();
      if (k >= 1) {
        const m = moved(cur, elev, azim);
        if (m > STEP) {
          // 時刻が大きく飛んだとき（始まり・確認モード）は、すぐ切り替える
          cur = 1 - cur; fill(cur, elev, azim); k = m > 3 ? 1 : 0;
        }
      } else k = clamp(k + dt / BLEND, 0, 1);
      U.uShadeA.value = tex[1 - cur]; U.uShadeB.value = tex[cur];
      U.uShadeK.value = k * k * (3 - 2 * k);
      U.uShadeOn.value = on;
    },
    off() { U.uShadeOn.value = 0; },
  };
  return api;
}
