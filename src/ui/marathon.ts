// v107a：市民マラソンのコースを見る・変える小さな画面（担当者の知らせの「コースを見る」から開く）。
// - 地図に、道路とコース（周回は赤、折り返しの道は青）、5km ごとの距離、給水所、折り返しのコーン、スタート・ゴールを描く。3D の地図にもコースの線を出す。
// - スタート・ゴールの会場、形（周回＋折り返し／折り返しだけ）、フルの周回数を選べる。地図を押すと、周回の通過点を足す・消す、折り返しの道の先を置く。
// - 変えるたびに、距離を道路の中心線で測り直す（sim の marathon.ts）。どの種目もちょうどの距離にできるときだけ「決める」を押せる。
import type { GameState } from '../sim/index';
import { W, H, TILE } from '../sim/index';
import type { View } from '../render/scene';
import { courseOf, hubOptions, entrants, pathTable, kmMarks, waterStations, turnPoint, CAT_NAME, FULL_POP, MARA_POP, MAX_LAPS, UTURN, type MaraCfg, type Course } from '../sim/marathon';
import { popAtStart } from '../sim/dayevents';

const esc = (t: string) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const km = (m: number, d = 2) => (m / 1000).toFixed(d);
const CSS = `
#maraedit { position: fixed; right: 12px; top: 64px; width: min(560px, calc(100vw - 24px)); max-height: calc(100vh - 76px); overflow: auto; z-index: 40; background: rgba(255,255,255,0.98); color: #1e2a36; border-radius: 10px; box-shadow: 0 8px 28px rgba(10,30,60,0.35); padding: 10px 12px; font-size: 12.5px; line-height: 1.5; border-top: 4px solid #e0305a; }
#maraedit h3 { margin: 0 0 4px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
#maraedit .me-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; margin: 4px 0; }
#maraedit select, #maraedit button { font: inherit; }
#maraedit canvas { width: 100%; height: auto; border: 1px solid #c8d0d8; border-radius: 6px; cursor: crosshair; background: #eef1e8; display: block; }
#maraedit table { border-collapse: collapse; width: 100%; margin: 4px 0; }
#maraedit td, #maraedit th { border-bottom: 1px solid #e3e7ec; padding: 2px 4px; text-align: left; font-weight: normal; }
#maraedit th { color: #5a6876; font-size: 11.5px; }
#maraedit .me-ok { color: #1f7a3a; font-weight: bold; } #maraedit .me-ng { color: #b3261e; font-weight: bold; }
#maraedit .me-legend span { margin-right: 10px; white-space: nowrap; }
#maraedit .me-small { color: #5a6876; font-size: 11.5px; }
`;

export class MaraEditor {
  private el: HTMLDivElement | null = null; private draft: MaraCfg = {}; private c: Course | null = null; private mode: 'wp' | 'turn' = 'wp'; private box = { x0: 0, y0: 0, x1: W, y1: H };
  constructor(private view: View, private state: () => GameState, private toast: (m: string) => void) {}
  get open(): boolean { return !!this.el; }
  show(): void {
    if (!document.getElementById('maraedit-css')) { const st = document.createElement('style'); st.id = 'maraedit-css'; st.textContent = CSS; document.head.appendChild(st); }
    const s = this.state(); this.draft = JSON.parse(JSON.stringify(s.marathon ?? {})); this.mode = 'wp';
    this.el?.remove(); const d = document.createElement('div'); d.id = 'maraedit'; document.body.appendChild(d); this.el = d;
    d.addEventListener('click', e => this.onClick(e)); d.addEventListener('change', e => this.onChange(e));
    this.update(true);
  }
  close(): void { this.el?.remove(); this.el = null; this.view.dayFx.race.showPreview(null, () => 0); }
  private pop(): number { const s = this.state(); return Math.max(popAtStart(s), Math.round(s.stats?.pop ?? 0)); }
  /** 設定から測り直して、画面を描き直す */
  private update(fit = false): void {
    const s = this.state(), c = courseOf(s, this.draft); this.c = c;
    if (fit) this.fitBox(c);
    this.render();
    this.view.dayFx.race.showPreview(c.ok ? c : null, (x, z) => this.view.surfY(x, z));
  }
  private fitBox(c: Course): void {
    const s = this.state(); let x0 = W, y0 = H, x1 = 0, y1 = 0; const use = c.tiles.length ? c.tiles : s.road.map((r, i) => (r ? i : -1)).filter(i => i >= 0);
    for (const t of use) { const x = t % W, y = Math.floor(t / W); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (x1 < x0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
    const pad = 8, w = Math.max(40, x1 - x0 + 1 + pad * 2), h = Math.max(30, y1 - y0 + 1 + pad * 2), cxm = (x0 + x1 + 1) / 2, cym = (y0 + y1 + 1) / 2, sz = Math.max(w, h * 512 / 400);
    this.box = { x0: cxm - sz / 2, y0: cym - sz * 400 / 512 / 2, x1: cxm + sz / 2, y1: cym + sz * 400 / 512 / 2 };
  }
  private render(): void {
    const el = this.el; if (!el) return; const s = this.state(), c = this.c!, pop = this.pop(), opts = hubOptions(s), full = pop >= FULL_POP;
    const e = c.ok ? entrants(s, c, pop, full && c.fullOk) : null;
    const rows = c.cats.map(x => { const shape = x.laps && x.via !== 'none' ? `${x.laps} 周＋折り返し（往復 ${km(2 * x.turnD + UTURN, 3)}km）` : x.laps ? `${x.laps} 周` : `${x.outN > 1 ? `${x.outN} 往復` : '往復'}（コーンまで ${km(x.turnD, 3)}km）`;
      const held = x.cat !== 'full' || full, n = e?.cats.find(q => q.cat === x.cat);
      return `<tr><td>${CAT_NAME[x.cat]}</td><td>${shape}</td><td class="${Math.abs(x.len - x.dist) < 0.5 ? 'me-ok' : 'me-ng'}">${km(x.len, 3)}km</td><td>${held ? (n ? `${n.total.toLocaleString()} 人` : '—') : `<span class="me-small">人口 ${FULL_POP.toLocaleString()} 人から</span>`}</td></tr>`; }).join('');
    const valid = c.ok && (!full || c.fullOk);
    const why = !c.ok ? `<p class="me-ng">コースが取れません：${esc(c.reason)}</p>` : full && !c.fullOk ? `<p class="me-ng">フルマラソン：${esc(c.fullReason)}</p>` : '';
    el.innerHTML = `<h3><span>🏃 市民マラソンのコース</span><button class="btn small" data-me="close">閉じる</button></h3>
      <div class="me-row"><label>スタート・ゴール <select data-me="hub">${opts.map(o => `<option value="${o.id}" ${o.id === c.hubB ? 'selected' : ''}>${esc(o.name)}（車道 ${o.w}m）</option>`).join('')}</select></label>
        <label>形 <select data-me="style"><option value="loop" ${c.style === 'loop' ? 'selected' : ''}>周回＋折り返し</option><option value="outback" ${this.draft.style === 'outback' ? 'selected' : ''}>折り返しだけ</option></select></label>
        <label>フルの周回 <select data-me="laps"><option value="0">自動</option>${Array.from({ length: MAX_LAPS }, (_, k) => `<option value="${k + 1}" ${this.draft.laps === k + 1 ? 'selected' : ''}>${k + 1} 周</option>`).join('')}</select></label></div>
      <div class="me-row">地図を押すと：<label><input type="radio" name="me-mode" data-me="mode" value="wp" ${this.mode === 'wp' ? 'checked' : ''}> 周回の通過点を足す・消す</label><label><input type="radio" name="me-mode" data-me="mode" value="turn" ${this.mode === 'turn' ? 'checked' : ''}> 折り返しの道の先を置く</label></div>
      <canvas width="512" height="400" data-me="map"></canvas>
      <div class="me-legend me-small"><span style="color:#e0305a">━ 周回</span><span style="color:#2b6fd0">━ 折り返しの道</span><span>● 通過点</span><span style="color:#c08a00">◆ 5km ごと</span><span style="color:#2b88d0">💧 給水所</span><span style="color:#e05a10">▲ 折り返し</span><span>★ スタート・ゴール</span></div>
      <div class="me-row me-small">1 周 ${km(c.loopLen)}km・折り返しの道 ${km(c.spurLen)}km・広い道（2 車線以上）${Math.round(c.wideFrac * 100)}%・踏切 ${c.xings} か所${c.auto ? '・自動のコース' : ''}</div>
      ${why}
      <table><tr><th>種目</th><th>形</th><th>測った距離</th><th>参加（見込み）</th></tr>${rows}</table>
      ${e ? `<p class="me-small">参加 ${e.total.toLocaleString()} 人（市内 ${e.local.toLocaleString()} 人・市外 ${e.outside.toLocaleString()} 人${e.capped ? `・スタートの道に並べる ${e.cap.toLocaleString()} 人で頭打ち` : ''}）、沿道の応援 約 ${e.spect.toLocaleString()} 人。${pop < MARA_POP ? `大会は人口 ${MARA_POP.toLocaleString()} 人から開きます。` : ''}</p>` : ''}
      <p class="me-small">距離は道路の中心線で測ります（曲がり角は半径 15m の円弧、折り返しはコーンを半径 1.5m で回る）。折り返しのコーンの位置で、どの種目もちょうどの距離にします。</p>
      <div class="me-row"><button class="btn small" data-me="auto">自動のコースに戻す</button><button class="btn small" data-me="clearwp">通過点を全部消す</button><span style="flex:1"></span><button class="btn small" data-me="cancel">やめる</button><button class="btn small primary" data-me="ok" ${valid ? '' : 'disabled'}>このコースに決める</button></div>`;
    this.draw();
  }
  private tileXY(t: number): [number, number] { const b = this.box, sx = 512 / (b.x1 - b.x0), sy = 400 / (b.y1 - b.y0); return [(t % W + 0.5 - b.x0) * sx, (Math.floor(t / W) + 0.5 - b.y0) * sy]; }
  private worldXY(x: number, z: number): [number, number] { const b = this.box; return [(x / TILE - b.x0) * 512 / (b.x1 - b.x0), (z / TILE - b.y0) * 400 / (b.y1 - b.y0)]; }
  private draw(): void {
    const cv = this.el?.querySelector('canvas'); if (!cv) return; const g = cv.getContext('2d'); if (!g) return; const s = this.state(), c = this.c!, b = this.box, px = 512 / (b.x1 - b.x0);
    g.fillStyle = '#eef1e8'; g.fillRect(0, 0, 512, 400);
    for (let t = 0; t < W * H; t++) { const r = s.road[t]; if (!r) continue; const [x, y] = this.tileXY(t); if (x < -px || y < -px || x > 512 + px || y > 400 + px) continue; g.fillStyle = r === 3 ? '#7d8590' : r === 2 ? '#9aa2ac' : '#c3c8ce'; const w = px * (r >= 2 ? 1 : 0.7); g.fillRect(x - w / 2, y - w / 2, w, w); }
    if (s.rail) { g.fillStyle = '#6a4a3a'; for (let t = 0; t < W * H; t++) if (s.rail[t] && !s.road[t]) { const [x, y] = this.tileXY(t); g.fillRect(x - px * 0.2, y - px * 0.2, px * 0.4, px * 0.4); } }
    const path = (tiles: number[], col: string, w: number) => { if (tiles.length < 2) return; g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); tiles.forEach((t, k) => { const [x, y] = this.tileXY(t); if (k) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); };
    if (c.spur.length > 1) path(c.spur, '#2b6fd0', Math.max(2.5, px * 0.6));
    if (c.loop.length > 1) path(c.loop, '#e0305a', Math.max(3, px * 0.7));
    g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    c.wps.forEach((t, k) => { const [x, y] = this.tileXY(t); g.fillStyle = '#1e2a36'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillText(String(k + 1), x, y + 0.5); });
    const cc = c.cats[0];
    if (cc) {
      const T = pathTable(cc, 2), at = (d: number) => { const i = Math.min(T.length / 5 - 1, Math.round(d / 2)) * 5; return this.worldXY(T[i], T[i + 1]); };
      for (const d of waterStations(cc)) { const [x, y] = at(d); g.font = '13px sans-serif'; g.fillText('💧', x + 9, y - 9); }
      for (const d of kmMarks(cc)) { const [x, y] = at(d); g.fillStyle = '#c08a00'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.fill(); g.font = 'bold 11px sans-serif'; g.fillStyle = '#7a5600'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeText(`${d / 1000}km`, x, y - 13); g.fillText(`${d / 1000}km`, x, y - 13); }
      for (const x0 of c.cats) { const tp = turnPoint(x0); if (!tp) continue; const [x, y] = this.worldXY(tp[0], tp[1]); g.fillStyle = '#e05a10'; g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.fill(); }
    }
    if (c.hub >= 0) { const [x, y] = this.tileXY(c.hub); g.font = '20px sans-serif'; g.fillStyle = '#2b5ea8'; g.fillText('★', x, y); g.font = 'bold 11px sans-serif'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeText('スタート・ゴール', x, y + 16); g.fillText('スタート・ゴール', x, y + 16); }
  }
  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement, k = t.dataset.me; if (!k) return;
    if (k === 'hub') { this.draft.hub = Number(t.value); delete this.draft.wps; delete this.draft.turn; this.update(true); }
    else if (k === 'style') { if (t.value === 'outback') this.draft.style = 'outback'; else delete this.draft.style; this.update(); }
    else if (k === 'laps') { const n = Number(t.value); if (n > 0) this.draft.laps = n; else delete this.draft.laps; this.update(); }
    else if (k === 'mode') { this.mode = t.value === 'turn' ? 'turn' : 'wp'; }
  }
  private onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement, k = t.dataset.me; if (!k) return;
    if (k === 'close' || k === 'cancel') { this.close(); return; }
    if (k === 'auto') { const hub = this.draft.hub; this.draft = hub !== undefined ? { hub } : {}; this.update(true); return; }
    if (k === 'clearwp') { delete this.draft.wps; this.update(); return; }
    if (k === 'ok') {
      const c = this.c, pop = this.pop(); if (!c || !c.ok || (pop >= FULL_POP && !c.fullOk)) return;
      const s = this.state(), clean: MaraCfg = {}; for (const [kk, v] of Object.entries(this.draft)) if (v !== undefined) (clean as Record<string, unknown>)[kk] = v;
      if (Object.keys(clean).length) s.marathon = clean; else delete s.marathon;
      this.toast(`マラソンのコースを決めました（${c.hubName}発着・フル ${c.fullOk ? '42.195km' : 'なし'}）`); this.close(); return;
    }
    if (k === 'map') {
      const cv = t as HTMLCanvasElement, r = cv.getBoundingClientRect(), b = this.box, fx = b.x0 + (e.clientX - r.left) / r.width * (b.x1 - b.x0), fy = b.y0 + (e.clientY - r.top) / r.height * (b.y1 - b.y0);
      const s = this.state(); let best = -1, bd = 9; // 押した所にいちばん近い道路の区画（3 区画まで）
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = Math.floor(fx) + dx, y = Math.floor(fy) + dy; if (x < 0 || y < 0 || x >= W || y >= H || !s.road[y * W + x]) continue; const dd = (x + 0.5 - fx) ** 2 + (y + 0.5 - fy) ** 2; if (dd < bd) { bd = dd; best = y * W + x; } }
      if (best < 0) { this.toast('道路の上を押してください'); return; }
      if (this.mode === 'turn') { this.draft.turn = best; delete this.draft.style; this.update(); return; }
      const wps = (this.draft.wps ?? this.c?.wps ?? []).slice(), near = wps.findIndex(w => Math.abs(w % W - best % W) + Math.abs(Math.floor(w / W) - Math.floor(best / W)) <= 2);
      if (near >= 0) wps.splice(near, 1);
      else { // いちばん遠回りにならない所に入れる
        const hub = this.c?.hub ?? best, ring = [hub, ...wps, hub], dist = (a: number, b2: number) => Math.hypot(a % W - b2 % W, Math.floor(a / W) - Math.floor(b2 / W));
        let bi = wps.length, bv = Infinity; for (let i = 0; i < ring.length - 1; i++) { const v = dist(ring[i], best) + dist(best, ring[i + 1]) - dist(ring[i], ring[i + 1]); if (v < bv) { bv = v; bi = i; } }
        wps.splice(bi, 0, best);
      }
      if (wps.length >= 2) this.draft.wps = wps; else { this.draft.wps = wps; if (!wps.length) delete this.draft.wps; }
      delete this.draft.style; this.update();
    }
  }
}
