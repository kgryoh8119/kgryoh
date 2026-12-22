// 計画画面のコースの高低図（距離と標高）と、区間ごとのコースタイム。
// 線と面は SVG（縦横を枠に合わせて伸ばす）、文字と点は HTML（伸びないように % で置く）。
// 指やマウスを置くと、その場所の距離・標高・出発からの時間を出す
import { hm, type Route } from '../sim/route.ts';

const short = (n: string) => n.replace(/（.*?）/g, '');
const N = 220;

/** きりのよい目盛りの間隔 */
function niceStep(range: number, want: number): number {
  const raw = range / want;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

export function profileEl(r: Route, summits: string[]): HTMLElement {
  const P = r.pts;
  const total = r.length || 1;
  // 間引いた点（距離 km・標高 m）
  const pts: { d: number; y: number }[] = [];
  for (let k = 0; k <= N; k++) {
    const want = (k / N) * total;
    let i = Math.min(P.length - 1, Math.round((k / N) * (P.length - 1)));
    while (i > 0 && P[i].s > want) i--;
    while (i < P.length - 1 && P[i + 1].s <= want) i++;
    pts.push({ d: P[i].s, y: P[i].y });
  }
  let lo = Infinity, hi = -Infinity;
  for (const q of P) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
  const ys = niceStep(Math.max(200, hi - lo), 3);
  const y0 = Math.floor(lo / ys) * ys, y1 = Math.ceil((hi + ys * 0.35) / ys) * ys;
  const fx = (d: number) => (d / total) * 100;
  const fy = (y: number) => (1 - (y - y0) / (y1 - y0)) * 100;

  const wrap = document.createElement('div');
  wrap.className = 'prof';
  const plot = document.createElement('div');
  plot.className = 'pPlot';
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `高低図：最低 ${Math.round(lo)} m・最高 ${Math.round(hi)} m・${(total / 1000).toFixed(1)} km`);

  // 目盛り線と、面と線
  let grid = '';
  const yl: string[] = [];
  for (let v = y0; v <= y1 + 1e-6; v += ys) {
    grid += `<line x1="0" x2="1000" y1="${fy(v)}" y2="${fy(v)}" class="g"/>`;
    yl.push(`<span class="py" style="top:${fy(v)}%">${v.toLocaleString()}</span>`);
  }
  const line = pts.map((q, i) => `${i ? 'L' : 'M'}${(fx(q.d) * 10).toFixed(1)} ${fy(q.y).toFixed(2)}`).join('');
  plot.innerHTML = `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${grid}
    <path d="${line}L1000 100L0 100Z" class="a"/><path d="${line}" class="l"/></svg>${yl.join('')}`;

  // 立ち寄る地点の点。山頂だけ名前を出す（重なるときは出さない）
  let lastLabel = -100;
  r.stops.forEach((q, n) => {
    const i = r.stopIdx[n];
    const x = fx(P[i].s), y = fy(P[i].y);
    const dot = document.createElement('i');
    dot.className = `pd${summits.includes(q.name) ? ' top' : ''}`;
    dot.style.left = `${x}%`;
    dot.style.top = `${y}%`;
    plot.appendChild(dot);
    if (summits.includes(q.name) && x - lastLabel > 16) {
      lastLabel = x;
      const lab = document.createElement('span');
      lab.className = 'pl';
      lab.textContent = short(q.name);
      lab.style.left = `${Math.min(88, Math.max(12, x))}%`;
      lab.style.top = `${y}%`;
      plot.appendChild(lab);
    }
  });

  // 指やマウスを置いたところの読み取り
  const cross = document.createElement('div');
  cross.className = 'px hidden';
  const tip = document.createElement('div');
  tip.className = 'ptip hidden';
  plot.append(cross, tip);
  const timeAt = (d: number) => {
    // 地点と地点のあいだは、距離で割り振る
    for (let n = 1; n < r.stops.length; n++) {
      const a = P[r.stopIdx[n - 1]].s, b = P[r.stopIdx[n]].s;
      if (d <= b || n === r.stops.length - 1) {
        const f = b > a ? Math.min(1, Math.max(0, (d - a) / (b - a))) : 1;
        return r.stopH[n - 1] + (r.stopH[n] - r.stopH[n - 1]) * f;
      }
    }
    return r.hours;
  };
  const show = (ev: PointerEvent) => {
    const b = plot.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (ev.clientX - b.left) / b.width));
    const q = pts[Math.round(f * N)];
    cross.style.left = `${fx(q.d)}%`;
    cross.classList.remove('hidden');
    tip.textContent = `${(q.d / 1000).toFixed(1)} km・${Math.round(q.y).toLocaleString()} m・出発から 約${hm(timeAt(q.d))}`;
    tip.style.left = `${Math.min(70, Math.max(30, fx(q.d)))}%`;
    tip.classList.remove('hidden');
  };
  const hide = () => { cross.classList.add('hidden'); tip.classList.add('hidden'); };
  plot.addEventListener('pointermove', show);
  plot.addEventListener('pointerdown', show);
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('pointercancel', hide);
  wrap.appendChild(plot);

  // 距離の目盛り
  const xs = niceStep(total / 1000, 4);
  const xl = document.createElement('div');
  xl.className = 'pxl';
  for (let v = 0; v <= total / 1000 + 1e-6; v += xs) {
    if (v > 0 && total / 1000 - v < xs * 0.4) continue;
    xl.insertAdjacentHTML('beforeend', `<span style="left:${fx(v * 1000)}%">${+v.toFixed(1)}</span>`);
  }
  xl.insertAdjacentHTML('beforeend', `<span class="u" style="left:100%">${(total / 1000).toFixed(1)} km</span>`);
  wrap.appendChild(xl);

  // 区間ごとのコースタイム（表）。開け閉めできる
  const det = document.createElement('details');
  det.className = 'legsBox';
  det.innerHTML = r.dryH
    ? `<summary>区間ごとの時間（雪のある道の見込み・${r.stops.length - 1} 区間・合計 約${hm(r.hours)}）</summary>`
    : `<summary>区間ごとのコースタイム（${r.stops.length - 1} 区間・合計 約${hm(r.hours)}）</summary>`;
  const tb = document.createElement('table');
  tb.className = 'legs';
  tb.innerHTML = `<thead><tr><th>区間</th><th>時間</th>${r.dryH ? '<th>雪なし</th>' : ''}<th>登り</th><th>下り</th></tr></thead>`;
  const body = document.createElement('tbody');
  for (let n = 1; n < r.stops.length; n++) {
    let up = 0, down = 0;
    for (let i = r.stopIdx[n - 1] + 1; i <= r.stopIdx[n]; i++) {
      const dh = P[i].y - P[i - 1].y;
      if (dh > 0) up += dh; else down -= dh;
    }
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.textContent = `${short(r.stops[n - 1].name)} → ${short(r.stops[n].name)}`;
    tr.appendChild(name);
    tr.insertAdjacentHTML('beforeend', `<td>${hm(r.stopH[n] - r.stopH[n - 1])}</td>${r.dryH ? `<td>${hm(r.dryH[n] - r.dryH[n - 1])}</td>` : ''}<td>${Math.round(up).toLocaleString()} m</td><td>${Math.round(down).toLocaleString()} m</td>`);
    body.appendChild(tr);
  }
  tb.appendChild(body);
  det.appendChild(tb);
  wrap.appendChild(det);
  wrap.insertAdjacentHTML('beforeend', '<p class="note">コースタイムは休憩を含まない標準の時間。荷物の重さ・疲れ・天気・暗さで延びます。</p>');
  return wrap;
}
