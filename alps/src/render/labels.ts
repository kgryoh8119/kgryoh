// 山の名前（山頂・小屋・峠）と、遠くに見える山（富士山・八ヶ岳・南アルプス・白山など）の札。尾根に隠れた札は出さない。
// しゃべった言葉の吹き出しも
import * as THREE from 'three';
import { clamp } from '../sim/noise.ts';
import { altOf, type Terrain, type Place } from '../sim/terrain.ts';
import type { RingData } from '../sim/data.ts';

const R_EFF = 6371000 / (1 - 0.13);

/** 遠くの山（緯度・経度は地図で読んだおよその値。高さは遠景の地形から近くのいちばん高い所を探す） */
const FAR_PEAKS: [string, number, number, number][] = [
  ['富士山', 35.3606, 138.7274, 3776], ['北岳', 35.6743, 138.2386, 3193], ['甲斐駒ヶ岳', 35.7578, 138.2367, 2967],
  ['仙丈ヶ岳', 35.7203, 138.1833, 3033], ['赤岳（八ヶ岳）', 35.9708, 138.3703, 2899], ['浅間山', 36.4062, 138.5231, 2568],
  ['木曽駒ヶ岳', 35.7894, 137.8044, 2956], ['御嶽山', 35.8928, 137.4806, 3067], ['乗鞍岳', 36.1064, 137.5536, 3026],
  ['白山', 36.1553, 136.7714, 2702], ['立山', 36.5753, 137.6197, 3003], ['剱岳', 36.6233, 137.6169, 2999],
  ['薬師岳', 36.4686, 137.5439, 2926], ['鹿島槍ヶ岳', 36.6247, 137.7472, 2889], ['白馬岳', 36.7586, 137.7586, 2932],
  ['笠ヶ岳', 36.3172, 137.5503, 2898], ['焼岳', 36.2269, 137.5869, 2455], ['黒部五郎岳', 36.3922, 137.5408, 2840],
  ['水晶岳', 36.4258, 137.6025, 2986], ['鷲羽岳', 36.4031, 137.6056, 2924], ['美ヶ原', 36.2258, 138.1067, 2034],
  ['蓼科山', 36.1036, 138.295, 2531], ['恵那山', 35.4433, 137.5978, 2191], ['妙高山', 36.8914, 138.1136, 2454],
  ['唐松岳', 36.6878, 137.7556, 2696], ['針ノ木岳', 36.5397, 137.6933, 2821],
];

interface Label {
  el: HTMLDivElement;
  x: number;
  y: number;
  z: number;
  name: string;
  kind: string;
  /** これより遠いと出さない（m） */
  maxD: number;
  prio: number;
  visible: boolean;
  occluded: boolean;
  /** 一度でも隠れているか確かめたか */
  checked?: boolean;
  far: boolean;
}

interface Bubble {
  el: HTMLDivElement;
  until: number;
  pos: () => THREE.Vector3 | null;
}

export interface Labels {
  setTerrain(t: Terrain, mid: RingData, far: RingData): void;
  /** 自分の記録の、写真と印の場所 */
  setSpots(list: { x: number; y: number; z: number; name: string }[]): void;
  update(cam: THREE.PerspectiveCamera, w: number, h: number, now: number, fogDen: number): void;
  bubble(text: string, pos: () => THREE.Vector3 | null, now: number, cls?: string): void;
  setVisible(on: boolean): void;
  /** 札を出してよい所か（小屋の中では、窓の向こうだけ）。null なら全部 */
  setGate(fn: ((x: number, y: number, z: number) => boolean) | null): void;
  clear(): void;
}

export function createLabels(host: HTMLElement): Labels {
  let labels: Label[] = [];
  const bubbles: Bubble[] = [];
  let t: Terrain | null = null, rmid: RingData | null = null, rfar: RingData | null = null;
  let rr = 0;
  let on = true;
  const v = new THREE.Vector3();
  const lastCam = new THREE.Vector3(1e9, 0, 0);

  const ringH = (r: RingData, x: number, z: number) => {
    const fx = (x - r.x0) / r.cell, fz = (z - r.z0) / r.cell;
    if (fx < 0 || fz < 0 || fx > r.n - 1.001 || fz > r.n - 1.001) return null;
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, w = fz - iz, i = iz * r.n + ix;
    const a = Math.max(0, r.h[i]), b = Math.max(0, r.h[i + 1]), c = Math.max(0, r.h[i + r.n]), d = Math.max(0, r.h[i + r.n + 1]);
    return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w;
  };
  const coreH = (x: number, z: number) => {
    if (!t) return null;
    const fx = x / t.cell, fz = z / t.cell;
    if (fx < 0 || fz < 0 || fx > t.nx - 1.001 || fz > t.nz - 1.001) return null;
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, w = fz - iz, i = iz * t.nx + ix;
    return (t.h[i] * (1 - u) + t.h[i + 1] * u) * (1 - w) + (t.h[i + t.nx] * (1 - u) + t.h[i + t.nx + 1] * u) * w;
  };
  const groundH = (x: number, z: number) => coreH(x, z) ?? (rmid && ringH(rmid, x, z)) ?? (rfar && ringH(rfar, x, z)) ?? 0;

  /** カメラから札まで、間に地形がないか */
  function occluded(cam: THREE.Vector3, l: Label) {
    const dx = l.x - cam.x, dz = l.z - cam.z;
    const D = Math.hypot(dx, dz);
    const yEnd = l.y - (D * D) / (2 * R_EFF);
    const n = clamp(Math.round(D / 120), 12, 90);
    for (let k = 1; k < n; k++) {
      const f = k / n;
      if (f > 0.985) break;
      const d = D * f;
      const x = cam.x + dx * f, z = cam.z + dz * f;
      const ray = cam.y + (yEnd - cam.y) * f;
      const g = groundH(x, z) - (d * d) / (2 * R_EFF);
      if (g > ray + 4) return true;
    }
    return false;
  }

  function make(name: string, sub: string, kind: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `lbl lbl-${kind}`;
    el.innerHTML = `<b></b><small></small>`;
    (el.firstChild as HTMLElement).textContent = name;
    (el.lastChild as HTMLElement).textContent = sub;
    el.style.display = 'none';
    host.appendChild(el);
    return el;
  }

  /** 重なったら必ず残す山 */
  const FAMOUS = /^(槍ヶ岳|奥穂高岳|北穂高岳|涸沢岳|前穂高岳|燕岳|大天井岳|常念岳|蝶ヶ岳|南岳|大喰岳|中岳|富士山|笠ヶ岳|立山|剱岳|白馬岳|乗鞍岳|御嶽山)$/;
  const KIND_D: Record<string, [number, number]> = {
    peak: [30000, 3], hut: [5000, 2], col: [3500, 1], tentsite: [1500, 1], trailhead: [4000, 2], shelter: [1500, 0], area: [2500, 0], pond: [2000, 0], bridge: [800, 0],
  };

  let keep: [number, number, number, number][] = [], keepT = -1;
  let gate: ((x: number, y: number, z: number) => boolean) | null = null;
  let spotList: { x: number; y: number; z: number; name: string }[] = [];
  return {
    setTerrain(nt, mid, far) {
      for (const l of labels) l.el.remove();
      labels = [];
      t = nt; rmid = mid; rfar = far;
      const pls: Place[] = nt.places.filter((p) => KIND_D[p.kind]);
      for (const p of pls) {
        const [maxD, prio] = KIND_D[p.kind];
        const sub = p.kind === 'peak' ? `${altOf(p)} m` : p.kind === 'hut' ? '山小屋' : p.kind === 'tentsite' ? 'テント場' : '';
        const big = p.kind === 'peak' && FAMOUS.test(p.name) ? 4 : p.kind === 'peak' && p.y > 2850 && !/独標|小槍|ピーク/.test(p.name) ? 3 : prio;
        labels.push({ el: make(p.name, sub, p.kind), x: p.x, y: p.y + (p.kind === 'peak' ? 6 : 12), z: p.z, name: p.name, kind: p.kind, maxD: p.kind === 'peak' && p.y > 2850 ? 60000 : maxD, prio: big, visible: false, occluded: false, far: false });
      }
      const { lonW, latN, mLat, mLon } = nt.meta;
      for (const [name, lat, lon, alt] of FAR_PEAKS) {
        let x = (lon - lonW) * mLon, z = (latN - lat) * mLat;
        if (x > 0 && z > 0 && x < nt.width && z < nt.depth) continue;
        // 近くの最も高い所へ寄せる
        const r = Math.hypot(x - nt.width / 2, z - nt.depth / 2) < 40000 ? mid : far;
        let best = -1, bx = x, bz = z;
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
          const sx = x + dx * r.cell * 0.5, sz = z + dz * r.cell * 0.5;
          const h = ringH(r, sx, sz) ?? -1;
          if (h > best) { best = h; bx = sx; bz = sz; }
        }
        x = bx; z = bz;
        labels.push({ el: make(name, `${alt} m`, 'far'), x, y: Math.max(best, 0) + 30, z, name, kind: 'far', maxD: 400000, prio: FAMOUS.test(name) ? 4 : 3, visible: false, occluded: false, far: true });
      }
      this.setSpots(spotList);
    },
    setSpots(list) {
      labels = labels.filter((l) => l.kind !== 'spot' || (l.el.remove(), false));
      spotList = list;
      for (const p of list) labels.push({ el: make(p.name, '', 'spot'), x: p.x, y: p.y + 2.6, z: p.z, name: p.name, kind: 'spot', maxD: 900, prio: 3, visible: false, occluded: false, far: false });
    },
    update(cam, w, h, now, fogDen) {
      // 吹き出し
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        const p = b.pos();
        if (now > b.until || !p) { b.el.remove(); bubbles.splice(i, 1); continue; }
        v.copy(p).project(cam);
        if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { b.el.style.display = 'none'; continue; }
        b.el.style.display = '';
        b.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
        b.el.style.opacity = String(clamp((b.until - now) / 0.6, 0, 1));
      }
      if (!on) return;
      // 見通しより遠い札は出さない
      const vis = fogDen > 0 ? 1.6 / fogDen : 1e9;
      const cp = cam.position;
      // 大きく動いたら（ワープなど）確かめ直す
      if (lastCam.distanceTo(cp) > 300) for (const l of labels) l.checked = false;
      lastCam.copy(cp);
      // 隠れているかの確認は 1 フレームに 8 枚
      for (let k = 0; k < 8 && labels.length; k++) {
        const l = labels[rr++ % labels.length];
        const d = Math.hypot(l.x - cp.x, l.z - cp.z);
        if (d < l.maxD && d < vis) { l.occluded = occluded(cp, l); l.checked = true; }
      }
      // 画面の上の帯（時刻・天気・標高・ボタン）・体の状態・地図・次の目的地とタイトル画面の文字に札が重なって
      // 読めなくならないように、その場所には出さない
      if (now - keepT > 0.5 || now < keepT) {
        keepT = now;
        keep = [];
        for (const el of Array.from(document.querySelectorAll('#top > *, #vitals, #mini, #goal, #title:not(.hidden) .titleBox > *'))) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) keep.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
        }
      }
      const shown: { l: Label; sx: number; sy: number; d: number }[] = [];
      for (const l of labels) {
        const d = Math.hypot(l.x - cp.x, l.z - cp.z);
        if (!l.visible && d < l.maxD && d < vis && !l.checked) { l.occluded = occluded(cp, l); l.checked = true; }
        let ok = d < l.maxD && d < vis && !l.occluded && d > 25;
        let sx = 0, sy = 0;
        if (ok) {
          v.set(l.x, l.y - (d * d) / (2 * R_EFF), l.z).project(cam);
          if (v.z > 1 || Math.abs(v.x) > 1.05 || v.y > 1.05 || v.y < -0.6) ok = false;
          if (ok && gate && !gate(l.x, l.y - (d * d) / (2 * R_EFF), l.z)) ok = false;
          sx = ((v.x + 1) / 2) * w; sy = ((1 - v.y) / 2) * h;
          // 札は下の端が地点。札（高さ約 38 px・幅は名前の長さから）が上の帯の文字にかかるなら出さない
          const hw = Math.max(32, l.name.length * 6.5 + 6);
          if (keep.some(([a, b, c, e]) => sx + hw > a && sx - hw < c && sy > b && sy - 38 < e)) ok = false;
        }
        if (ok) shown.push({ l, sx, sy, d });
        else if (l.visible) { l.el.style.display = 'none'; l.visible = false; }
      }
      // 重なる札は大事な方を残す
      shown.sort((a, b) => b.l.prio - a.l.prio || a.d - b.d);
      const boxes: [number, number][] = [];
      let count = 0;
      for (const s of shown) {
        const clash = count > 26 || boxes.some(([bx, by]) => Math.abs(bx - s.sx) < 74 && Math.abs(by - s.sy) < 26);
        if (clash) { if (s.l.visible) { s.l.el.style.display = 'none'; s.l.visible = false; } continue; }
        boxes.push([s.sx, s.sy]);
        count++;
        if (!s.l.visible) { s.l.el.style.display = ''; s.l.visible = true; }
        s.l.el.style.transform = `translate(${s.sx.toFixed(1)}px, ${s.sy.toFixed(1)}px) translate(-50%, -100%)`;
        const sub = s.l.el.lastChild as HTMLElement;
        if (s.l.far || s.l.kind === 'peak') {
          const km = s.d / 1000;
          const base = s.l.far ? s.l.el.dataset.alt ?? (s.l.el.dataset.alt = sub.textContent ?? '') : s.l.el.dataset.alt ?? (s.l.el.dataset.alt = sub.textContent ?? '');
          sub.textContent = km >= 1 ? `${base}・${km < 10 ? km.toFixed(1) : km.toFixed(0)} km` : base;
        }
      }
    },
    bubble(text, pos, now, cls = '') {
      const el = document.createElement('div');
      el.className = `bubble ${cls}`;
      el.textContent = text;
      host.appendChild(el);
      bubbles.push({ el, until: now + 3.8, pos });
      while (bubbles.length > 5) { bubbles[0].el.remove(); bubbles.shift(); }
    },
    setGate(fn) { gate = fn; },
    setVisible(o) {
      on = o;
      if (!o) for (const l of labels) { l.el.style.display = 'none'; l.visible = false; }
    },
    clear() {
      for (const b of bubbles) b.el.remove();
      bubbles.length = 0;
    },
  };
}
