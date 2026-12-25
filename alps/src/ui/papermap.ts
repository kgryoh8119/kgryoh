// 紙の登山地図（指示書 13-5）：地形データから等高線・森・道を描く。現在地は出ない。
// 指でずらし、印をつけて、自分で現在地を探す。コンパスで地図の北を合わせられる
import { lang, tr } from '../i18n/index.ts';
import { F, altOf, heightAt, S, type Terrain } from '../sim/terrain.ts';
import { comfort } from './comfort.ts';
import { drawCliffs, drawZones } from './cliffdraw.ts';
import type { GameState } from '../sim/state.ts';
import { bearingOf, clues, DECLINATION, dirName, guessPlace, type GuessResult } from '../sim/mapread.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ZOOM: [number, string][] = [[2.5, '大きく'], [5, 'ふつう'], [12, '広く']];

/** 等高線の間隔（m）：細い線と、太い線（計曲線） */
export const intervalOf = (mpp: number): [number, number] => (mpp < 4 ? [10, 50] : mpp < 8 ? [20, 100] : [50, 250]);

/** 1 本の高さの等高線を、格子の四角ごとの線分で返す（[x0, z0, x1, z1, …] 格子の番号） */
export function contourSegs(h: Float32Array, nx: number, nz: number, level: number, out: number[] = []): number[] {
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = h[j * nx + i] - level, b = h[j * nx + i + 1] - level, c = h[(j + 1) * nx + i + 1] - level, d = h[(j + 1) * nx + i] - level;
    const n = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
    if (n === 0 || n === 15) continue;
    const T = [i + a / (a - b), j], R = [i + 1, j + b / (b - c)], B = [i + d / (d - c), j + 1], L = [i, j + a / (a - d)];
    const seg = (p: number[], q: number[]) => out.push(p[0], p[1], q[0], q[1]);
    switch (n) {
      case 1: case 14: seg(L, T); break;
      case 2: case 13: seg(T, R); break;
      case 3: case 12: seg(L, R); break;
      case 4: case 11: seg(R, B); break;
      case 6: case 9: seg(T, B); break;
      case 7: case 8: seg(L, B); break;
      case 5: seg(L, B); seg(T, R); break;
      case 10: seg(L, T); seg(R, B); break;
    }
  }
  return out;
}

/** 地図の絵（北が上）。中心 (cx, cz)・一辺 px・1 画素 mpp m */
function paint(t: Terrain, cx: number, cz: number, px: number, mpp: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(px * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.fillStyle = '#d9d4c6'; g.fillRect(0, 0, px, px);
  const X = (x: number) => px / 2 + (x - cx) / mpp, Z = (z: number) => px / 2 + (z - cz) / mpp;
  const x0 = Math.max(0, X(0)), z0 = Math.max(0, Z(0)), x1 = Math.min(px, X(t.width)), z1 = Math.min(px, Z(t.depth));
  if (x1 <= x0 || z1 <= z0) return c;
  g.save();
  g.beginPath(); g.rect(x0, z0, x1 - x0, z1 - z0); g.clip();
  g.fillStyle = '#fbf8ee'; g.fillRect(0, 0, px, px);
  // 地面の色（森・川・岩）
  const cs = t.cell, i0 = Math.max(0, Math.floor((cx - (px / 2) * mpp) / cs)), i1 = Math.min(t.nx - 1, Math.ceil((cx + (px / 2) * mpp) / cs));
  const j0 = Math.max(0, Math.floor((cz - (px / 2) * mpp) / cs)), j1 = Math.min(t.nz - 1, Math.ceil((cz + (px / 2) * mpp) / cs));
  const w = i1 - i0 + 1, h = j1 - j0 + 1, im = new ImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = (j + j0) * t.nx + i + i0, v = t.flags[q] & F.WATER ? S.WATER : t.ground[q], o = (j * w + i) * 4;
    const k = v === S.FOREST ? [214, 232, 196] : v === S.HAIMATSU ? [232, 239, 212] : v === S.WATER ? [150, 200, 226] : v === S.ROCK ? [226, 220, 210] : [251, 248, 238];
    im.data[o] = k[0]; im.data[o + 1] = k[1]; im.data[o + 2] = k[2]; im.data[o + 3] = 255;
  }
  const ic = document.createElement('canvas'); ic.width = w; ic.height = h; ic.getContext('2d')!.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(ic, X((i0 - 0.5) * cs), Z((j0 - 0.5) * cs), (w * cs) / mpp, (h * cs) / mpp);
  // 等高線：3 画素か 15 m の粗いほうの格子で高さをとる
  const st = Math.max(cs, 3 * mpp), nx = Math.ceil((px * mpp) / st) + 2, nz = nx, ox = cx - (px / 2) * mpp, oz = cz - (px / 2) * mpp;
  const H = new Float32Array(nx * nz);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const y = heightAt(t, Math.min(t.width, Math.max(0, ox + i * st)), Math.min(t.depth, Math.max(0, oz + j * st)));
    H[j * nx + i] = y; if (y < lo) lo = y; if (y > hi) hi = y;
  }
  const [thin, bold] = intervalOf(mpp);
  for (let lv = Math.ceil(lo / thin) * thin; lv <= hi; lv += thin) {
    const s = contourSegs(H, nx, nz, lv + 0.01), b = lv % bold === 0;
    g.strokeStyle = b ? 'rgba(150,88,40,.95)' : 'rgba(170,110,60,.55)'; g.lineWidth = b ? 1.3 : 0.6;
    g.beginPath();
    for (let k = 0; k < s.length; k += 4) { g.moveTo(X(ox + s[k] * st), Z(oz + s[k + 1] * st)); g.lineTo(X(ox + s[k + 2] * st), Z(oz + s[k + 3] * st)); }
    g.stroke();
    // 太い線に標高の数字
    if (b && s.length > 60) {
      g.font = '9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let k = Math.floor(s.length / 12) * 4; k < s.length; k += Math.max(400, Math.floor(s.length / 8) * 4)) {
        const a = X(ox + s[k] * st), q = Z(oz + s[k + 1] * st);
        g.lineWidth = 3; g.strokeStyle = 'rgba(251,248,238,.9)'; g.strokeText(String(lv), a, q); g.fillStyle = '#7d4a20'; g.fillText(String(lv), a, q);
      }
    }
  }
  // 崖の記号（くしの形）
  const half = (px / 2) * mpp, vw = { x0: cx - half, x1: cx + half, z0: cz - half, z1: cz + half, X, Z, mpp, u: 1 };
  if (comfort.cliff !== 'off') drawCliffs(g, t, vw, '#5b4636', 'rgba(251,248,238,.7)');
  // 道
  g.lineCap = 'round';
  for (const tr of t.trails) {
    g.beginPath();
    let on = false;
    for (let i = 0; i < tr.pts.length; i += mpp > 8 ? 3 : 1) {
      const a = X(tr.pts[i].x), q = Z(tr.pts[i].z), inn = a > -40 && q > -40 && a < px + 40 && q < px + 40;
      if (inn) { if (on) g.lineTo(a, q); else g.moveTo(a, q); }
      on = inn;
    }
    g.strokeStyle = tr.kind === 'path' ? '#c0392b' : '#7a7468'; g.lineWidth = tr.kind === 'path' ? 1.6 : 2.4; g.setLineDash(tr.kind === 'path' ? [6, 3] : []); g.stroke();
  }
  g.setLineDash([]);
  drawZones(g, t, vw, '#7a1f14');
  // 地点
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = '11px sans-serif';
  for (const p of t.places) {
    if (!['hut', 'shelter', 'peak', 'trailhead', 'tentsite', 'col'].includes(p.kind)) continue;
    const a = X(p.x), q = Z(p.z);
    if (a < -60 || q < -10 || a > px + 10 || q > px + 10 || (mpp > 8 && p.kind !== 'peak' && p.kind !== 'hut')) continue;
    g.fillStyle = p.kind === 'peak' ? '#222' : '#b03a2e';
    if (p.kind === 'peak') { g.beginPath(); g.moveTo(a, q - 5); g.lineTo(a - 5, q + 4); g.lineTo(a + 5, q + 4); g.fill(); } else g.fillRect(a - 3.5, q - 3.5, 7, 7);
    const s = p.kind === 'peak' ? `${tr(p.name)} ${altOf(p)}` : tr(p.name);
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(s, a + 7, q); g.fillStyle = '#222'; g.fillText(s, a + 7, q);
  }
  g.restore();
  return c;
}

/** 印の位置・見ている中心は、板を閉じても覚えておく */
let mem: { t: Terrain | null; cx: number; cz: number; mpp: number; mark: { x: number; z: number } | null; res: GuessResult | null; truth: { x: number; z: number } | null; north: boolean } =
  { t: null, cx: 0, cz: 0, mpp: 5, mark: null, res: null, truth: null, north: true };

/** 板に紙の地図を出す。noGps は「現在地を出さない」設定 */
export function renderPaperMap(body: HTMLElement, s: GameState, noGps: boolean) {
  const t = s.terrain;
  if (mem.t !== t) {
    // はじめは、最後に分かった所（なければ出発した所）を開く
    const L = s.read.last ?? (s.route ? { x: s.route.pts[0].x, z: s.route.pts[0].z } : { x: t.width / 2, z: t.depth / 2 });
    mem = { ...mem, t, cx: L.x, cz: L.z, mark: null, res: null, truth: null };
  }
  // 歩いたあとは、前の答えを消す
  if (mem.truth && Math.hypot(mem.truth.x - s.player.x, mem.truth.z - s.player.z) > 30) { mem.truth = null; mem.res = null; mem.mark = null; }
  const el = document.createElement('div');
  el.className = 'pmap';
  el.innerHTML = `<div class="seg" data-k="zoom">${ZOOM.map(([z, l]) => `<button data-z="${z}" class="${z === mem.mpp ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="pmWrap"><canvas></canvas><button class="pmNorth" type="button"></button><span class="pmScale"></span></div>
    <div class="pmAct"><button class="btn" type="button" data-k="go"></button></div><div class="pmOut" aria-live="polite"></div>`;
  body.append(el);
  const cv = el.querySelector('canvas')!, go = el.querySelector<HTMLButtonElement>('[data-k=go]')!, out = el.querySelector<HTMLElement>('.pmOut')!, nb = el.querySelector<HTMLButtonElement>('.pmNorth')!, sc = el.querySelector<HTMLElement>('.pmScale')!;
  const face = bearingOf(s.player.heading);
  let img: HTMLCanvasElement | null = null, ix = 0, iz = 0, W = 320;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const rot = () => (mem.north ? 0 : (-face * Math.PI) / 180);
  const build = () => { img = paint(t, mem.cx, mem.cz, Math.ceil(W * 1.45), mem.mpp, dpr); ix = mem.cx; iz = mem.cz; };
  const draw = () => {
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#d9d4c6'; g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2); g.rotate(rot());
    const m = mem.mpp, P = (x: number, z: number): [number, number] => [(x - mem.cx) / m, (z - mem.cz) / m];
    if (img) { const w = Math.ceil(W * 1.45), [a, b] = P(ix, iz); g.drawImage(img, a - w / 2, b - w / 2, w, w); }
    const dot = (q: { x: number; z: number }, col: string, ja: string) => {
      const label = tr(ja);
      const [a, b] = P(q.x, q.z);
      g.save(); g.translate(a, b); g.rotate(-rot());
      g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.stroke(); g.strokeStyle = col; g.lineWidth = 2.5; g.stroke();
      g.beginPath(); g.moveTo(-13, 0); g.lineTo(-4, 0); g.moveTo(4, 0); g.lineTo(13, 0); g.moveTo(0, -13); g.lineTo(0, -4); g.moveTo(0, 4); g.lineTo(0, 13); g.stroke();
      g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(label, 0, -19); g.fillStyle = col; g.fillText(label, 0, -19);
      g.restore();
    };
    if (mem.mark && mem.truth) { g.strokeStyle = '#1f5fa8'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(...P(mem.mark.x, mem.mark.z)); g.lineTo(...P(mem.truth.x, mem.truth.z)); g.stroke(); g.setLineDash([]); }
    if (mem.mark) dot(mem.mark, '#1f5fa8', '印');
    if (mem.truth) dot(mem.truth, '#c62828', '実際の場所');
    nb.innerHTML = `<i style="transform:rotate(${(rot() * 180) / Math.PI + DECLINATION}deg)"></i><small>${mem.north ? '北が上' : `${dirName(face)}が上`}</small>`;
    nb.setAttribute('aria-label', mem.north ? 'コンパス：地図を、体の向きに合わせる' : 'コンパス：地図の北を上に戻す');
    const unit = m < 4 ? 200 : m < 8 ? 500 : 1000;
    sc.style.width = `${unit / m}px`; sc.textContent = unit >= 1000 ? '1 km' : `${unit} m`;
    go.disabled = !mem.mark || !!mem.truth;
    go.innerHTML = mem.truth ? '<b>歩いてから、もう一度</b><small>場所を変えて練習しよう</small>' : mem.mark ? '<b>ここにいると思う</b><small>印と、実際の場所を比べる</small>' : '<b>地図をタップして印をつける</b><small>まわりの地形と見比べて</small>';
  };
  const show = () => {
    const r = mem.res, iv = intervalOf(mem.mpp);
    out.innerHTML = r
      ? `<h3 class="pmRes ${r.grade}">${esc(r.text)}</h3>${r.why.length ? `<ul>${r.why.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}<p class="note">${r.exp ? `読図の経験 +${r.exp}` : '同じ所では、もう経験は増えない'}（これまで ${s.read.n} 回中 ${s.read.hit} 回ぴったり）</p>`
      : `<h3>手がかり</h3><ul>${clues(s).map((q) => `<li>${esc(q)}</li>`).join('')}<li>体は${dirName(face)}を向いている（コンパス）</li></ul>`;
    out.insertAdjacentHTML('beforeend', `<p class="note">細い線は ${iv[0]} m ごと、太い線は ${iv[1]} m ごとの等高線。線が詰まった所ほど急。くしの形は進めない崖（歯の向きが下り側）、しま模様の道はヘルメット必携の難所。右上のコンパスを押すと、見ている向きに地図を回す（整置）。磁針の北は、真北より約 ${Math.abs(DECLINATION)}° 西を指す（およその値）。</p>`);
  };
  el.querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => b.addEventListener('click', () => {
    mem.mpp = Number(b.dataset.z);
    el.querySelectorAll('[data-z]').forEach((q) => q.classList.toggle('on', q === b));
    build(); draw(); show();
  }));
  nb.addEventListener('click', () => { mem.north = !mem.north; draw(); });
  go.addEventListener('click', () => {
    if (!mem.mark || mem.truth) return;
    mem.res = guessPlace(s, mem.mark.x, mem.mark.z, noGps);
    mem.truth = { x: s.player.x, z: s.player.z };
    mem.cx = (mem.mark.x + mem.truth.x) / 2; mem.cz = (mem.mark.z + mem.truth.z) / 2;
    // 両方の印が入る広さにする
    const need = mem.res.err / (W * 0.7);
    if (need > mem.mpp) { mem.mpp = ZOOM.find(([z]) => z >= need)?.[0] ?? 12; el.querySelectorAll<HTMLElement>('[data-z]').forEach((q) => q.classList.toggle('on', Number(q.dataset.z) === mem.mpp)); }
    build(); draw(); show();
  });
  // 画面の点 → 地図の上の位置
  const world = (dx: number, dy: number) => { const a = -rot(), c = Math.cos(a), n = Math.sin(a); return { x: (dx * c - dy * n) * mem.mpp, z: (dx * n + dy * c) * mem.mpp }; };
  let from: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, cx: mem.cx, cz: mem.cz, moved: false }; });
  cv.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!from.moved && Math.hypot(dx, dy) < 8) return;
    from.moved = true;
    const v = world(dx, dy);
    mem.cx = Math.min(t.width, Math.max(0, from.cx - v.x)); mem.cz = Math.min(t.depth, Math.max(0, from.cz - v.z));
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!from) return;
    const q = from; from = null;
    if (q.moved) { build(); draw(); return; }
    if (mem.truth || e.type === 'pointercancel') return;
    const r = cv.getBoundingClientRect(), v = world(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    mem.mark = { x: Math.min(t.width, Math.max(0, mem.cx + v.x)), z: Math.min(t.depth, Math.max(0, mem.cz + v.z)) };
    draw();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  requestAnimationFrame(() => { W = cv.clientWidth || 320; cv.width = cv.height = Math.round(W * dpr); build(); draw(); show(); });
}

/** 現在地が分からないとき（電池切れ・スマートフォンなし、紙の地図もない）に、小さい地図の代わりに出す札 */
export function drawNoFix(g: CanvasRenderingContext2D, W: number, why: string) {
  g.save();
  g.clearRect(0, 0, W, W); g.translate(W / 2, W / 2);
  g.fillStyle = 'rgba(20,26,34,.82)'; g.beginPath(); g.arc(0, 0, W / 2, 0, 7); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffb35c'; g.font = `bold ${W * 0.135}px sans-serif`; g.fillText(tr(why), 0, -W * 0.09, W * 0.88);
  g.fillStyle = '#e8edf3'; g.font = `${W * 0.12}px sans-serif`; g.fillText(tr('現在地なし'), 0, W * 0.11, W * 0.88);
  g.restore();
}

/** 現在地を出さないとき、ミニマップの代わりに出すコンパス */
export function drawCompass(g: CanvasRenderingContext2D, W: number, deg: number) {
  g.save();
  g.clearRect(0, 0, W, W); g.translate(W / 2, W / 2);
  g.fillStyle = 'rgba(20,26,34,.82)'; g.beginPath(); g.arc(0, 0, W / 2, 0, 7); g.fill();
  g.rotate((-deg * Math.PI) / 180);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = W / 90;
  for (let k = 0; k < 36; k++) { const a = (k * Math.PI) / 18, r = W * (k % 9 === 0 ? 0.36 : 0.41); g.beginPath(); g.moveTo(Math.sin(a) * r, -Math.cos(a) * r); g.lineTo(Math.sin(a) * W * 0.46, -Math.cos(a) * W * 0.46); g.stroke(); }
  g.fillStyle = '#fff'; g.font = `bold ${W * 0.12}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [k, l] of (lang() === 'en' ? [[0, 'N'], [1, 'E'], [2, 'S'], [3, 'W']] : [[0, '北'], [1, '東'], [2, '南'], [3, '西']]) as [number, string][]) { const a = (k * Math.PI) / 2; g.save(); g.translate(Math.sin(a) * W * 0.29, -Math.cos(a) * W * 0.29); g.rotate((deg * Math.PI) / 180); g.fillText(l, 0, 0); g.restore(); }
  // 磁針（真北より少し西を指す）
  g.rotate((DECLINATION * Math.PI) / 180);
  g.fillStyle = '#ff5a4e'; g.beginPath(); g.moveTo(0, -W * 0.22); g.lineTo(W * 0.045, 0); g.lineTo(-W * 0.045, 0); g.fill();
  g.fillStyle = '#e8edf3'; g.beginPath(); g.moveTo(0, W * 0.22); g.lineTo(W * 0.045, 0); g.lineTo(-W * 0.045, 0); g.fill();
  g.restore();
}
