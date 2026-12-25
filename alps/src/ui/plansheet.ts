// 予習のまとめ（指示書 10-5）を、A4 の紙 1 枚の絵にする。白い紙に黒い字（印刷できるように）。中身は sim/plansheet.ts
import { tr } from '../i18n/index.ts';
import { reliefImage } from '../sim/mapimage.ts';
import { hazardText, planSheet, WITH_REST } from '../sim/plansheet.ts';
import { hm, type Route } from '../sim/route.ts';
import type { Terrain } from '../sim/terrain.ts';

/** A4 の縦（150 dpi） */
const W = 1240, H = 1754, PAD = 54, FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const INK = '#1b2530', SUB = '#5b6876', LINE = '#c9d1d9', ROUTE = '#c4480c', HARD = '#b3261e';
const short = (n: string) => n.replace(/（.*/, '');
/** 行の頭の点。英語では、文だけを訳してから付ける */
const dot = (v: string) => { const e = tr(v); return e === v ? `・${v}` : `• ${e}`; };
const clock = (h: number) => { const m = Math.round((h % 24) * 60); return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`; };
/** 休みを入れた見込みは 10 分きざみ */
const eta = (h: number) => clock(Math.round(h * 6) / 6);

export interface SheetInfo {
  title: string;
  /** 「夏山（8月上旬）」など */
  when: string;
  startHour: number;
  huts: (string | null)[];
  nights: number;
  stay: string;
  party: number;
  sun: { rise: number; set: number };
  turn: { place: string; at: number } | null;
  helmet?: 'required' | 'recommended';
  /** 上級者向けの注意 */
  hard?: string;
}

export function drawPlanSheet(t: Terrain, r: Route, o: SheetInfo): HTMLCanvasElement {
  const d = planSheet(t, r, o), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, mw = W - PAD * 2;
  const font = (px: number, b = false) => { g.font = `${b ? '700 ' : ''}${px}px ${FONT}`; };
  const fit = (text: string, max: number) => { let x = tr(text); if (g.measureText(x).width <= max) return x; while (x.length > 1 && g.measureText(`${x}…`).width > max) x = x.slice(0, -1); return `${x}…`; };
  const put = (v: string, x: number, y: number, max = 9999, al: CanvasTextAlign = 'left', col = INK) => { g.textAlign = al; g.fillStyle = col; g.fillText(fit(v, max), x, y); g.textAlign = 'left'; };
  /** 入らないときは、読める大きさまで字を小さくする（それでも入らなければ「…」） */
  const line = (v: string, x: number, y: number, max: number, px: number, col = INK, b = false, min = 0.74) => { font(px, b); const w = g.measureText(tr(v)).width; if (w > max) font(Math.max(px * min, (px * max) / w), b); put(v, x, y, max, 'left', col); };
  const rule = (x0: number, x1: number, y: number, col = LINE, w = 1.5) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); };
  const head = (v: string, x: number, y: number, w: number) => { font(22, true); put(v, x, y, w); rule(x, x + w, y + 10, INK, 2); };
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  // ---- 題とまとめ
  font(20); put('予習のまとめ（ゲームの計画から。このまま実際の計画には使えません）', PAD, 58, mw, 'left', SUB);
  line(o.title, PAD, 108, mw, 40, INK, true, 0.6);
  font(23); put(`${o.when}・${o.stay}・${o.party === 1 ? 'ソロ' : `${o.party}人`}・${clock(o.startHour)} 出発・日の出 ${clock(o.sun.rise)}・日の入り ${clock(o.sun.set)}`, PAD, 146, mw, 'left', SUB);
  const facts: [string, string][] = [['距離', `${(r.length / 1000).toFixed(1)} km`], ['登り', `${Math.round(r.up)} m`], ['下り', `${Math.round(r.down)} m`], [r.dryH ? '歩く時間の見込み（雪）' : 'コースタイム', hm(r.hours)], ['休憩を入れた目安', hm(r.hours * WITH_REST)]];
  facts.forEach(([k, v], i) => { const x = PAD + (i * mw) / facts.length; font(18); put(k, x, 186, mw / facts.length - 8, 'left', SUB); font(29, true); put(v, x, 220, mw / facts.length - 8); });
  // ---- 地図（左）と区間の表（右）
  const top = 262, mapW = 470, rows = d.legs.length, rh = Math.min(33, 500 / (rows + 2)), boxH = Math.max(430, rh * (rows + 2) + 20);
  map(PAD, top, mapW, boxH);
  const lx = PAD + mapW + 28, lw = W - PAD - lx, fs = Math.min(20, rh * 0.62);
  // 右の列の幅：着く見込み・時間・登り下り・距離
  const cEta = lx + lw, cH = cEta - 118, cUp = cH - 104, cKm = cUp - 116;
  let y = top + 20;
  font(17); put('区間', lx, y, 200, 'left', SUB); put('距離', cKm, y, 90, 'right', SUB); put('登り・下り', cUp, y, 110, 'right', SUB); put('歩く時間', cH, y, 90, 'right', SUB); put('着く見込み', cEta, y, 112, 'right', SUB);
  rule(lx, cEta, y + 9);
  let day = 0;
  y += rh; font(fs); put(short(r.stops[0].name), lx, y, cKm - lx - 78); font(fs, true); put(clock(o.startHour), cEta, y, 116, 'right');
  for (const q of d.legs) {
    y += rh;
    font(fs, q.night); put(`→ ${q.to}${q.night ? '（泊）' : ''}`, lx, y, cKm - lx - 78);
    font(fs); put(q.km.toFixed(1), cKm, y, 90, 'right'); put(`+${Math.round(q.up)} −${Math.round(q.down)}`, cUp, y, 112, 'right', SUB); put(hm(q.h), cH, y, 100, 'right');
    const dd = Math.floor(q.eta / 24);
    font(fs, true); put(`${dd && dd !== day ? `${dd + 1}日目 ` : ''}${eta(q.eta)}`, cEta, y, 116, 'right');
    day = dd;
    if (q.night) rule(lx, cEta, y + rh * 0.3);
  }
  // ---- 高低図
  y = top + boxH + 44;
  head('高低図（斜線の所は、ハシゴ・鎖・岩登りの区間）', PAD, y, mw);
  profile(PAD, y + 26, mw, 190);
  // ---- 危ない所（左）と、小屋・水（右）
  y += 292;
  const cw = (mw - 36) / 2, x2 = PAD + cw + 36;
  head('気をつける所', PAD, y, cw);
  const left: [string, string?][] = [
    ...(o.helmet ? [[o.helmet === 'required' ? 'ヘルメットが必要な区間があります' : 'ヘルメットをすすめます', HARD] as [string, string]] : []),
    ...(o.hard ? [[`上級者向け：${o.hard}`, HARD] as [string, string]] : []),
    ...d.hazards.map((q): [string] => [`${(q.s / 1000).toFixed(1)} km　${q.near}の近く（${Math.round(q.alt / 10) * 10} m）：${hazardText(q)}`]),
    ...(d.hazards.length ? [] : [['ハシゴ・鎖の区間はありません（転びやすい下りに注意）'] as [string]]),
    ...d.gaps.map((q): [string, string] => [`${q.name}：約${hm(q.h)}、途中で下りる道がありません`, HARD]),
    [`途中で下りられる登山口：${d.exits.length ? d.exits.map((q) => q.name).join('・') : '出発した登山口と下山口だけ'}`],
    ...(o.turn ? [[`引き返す時刻：${short(o.turn.place)}に ${clock(o.turn.at)} まで`] as [string]] : []),
  ];
  const right: [string, string?][] = [
    ...d.water.slice(0, 12).map((q): [string] => [`${(q.s / 1000).toFixed(1)} km　${q.name}：${[q.shut ? 'この日は閉まっている' : q.water === 'free' ? '水場あり' : q.water === 'buy' ? '水は買う' : '水なし', q.stay && !q.shut ? '宿泊' : '', q.tent ? 'テント場' : ''].filter(Boolean).join('・')}`]),
    ...(d.water.length ? [] : [['コースの上に小屋はありません。水は登山口で用意します'] as [string]]),
    ['営業の時期・水・料金は、各小屋の公式の案内で確かめる', SUB],
  ];
  head('小屋と水', x2, y, cw);
  // 手で書く欄は、紙の下の端に合わせる。行が多いときは、間をつめる
  const base = H - 296, lh = Math.min(30, (base - 30 - (y + 40)) / Math.max(left.length, right.length)), px = Math.min(19, lh * 0.7);
  left.forEach(([v, col], i) => line(dot(v), PAD, y + 40 + i * lh, cw, px, col));
  right.forEach(([v, col], i) => line(dot(v), x2, y + 40 + i * lh, cw, px, col));
  // ---- 出発前に確かめること・手で書く欄
  head('出発前に確かめる', PAD, base, cw);
  font(19);
  ['山の天気予報', '登山道・林道の通行止めと、噴火警戒レベル', '小屋・テント場の予約', '登山計画書を出す（県・警察・登山口のポストなど）', '家族に、行き先と下山の予定を伝える'].forEach((v, i) => {
    const yy = base + 42 + i * 33;
    g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(PAD + 2, yy - 17, 18, 18); put(v, PAD + 32, yy, cw - 32);
  });
  head('手で書く欄', x2, base, cw);
  ['日にち', '名前・人数', '緊急の連絡先', '下山の予定', 'ザック・服の色'].forEach((v, i) => { const yy = base + 42 + i * 33; font(19); put(v, x2, yy, 170, 'left', SUB); rule(x2 + 176, x2 + cw, yy + 5); });
  font(16);
  put('時間はゲームの見込みです。道・鎖・ハシゴの位置には推定の所があります。実際の計画は、最新の地図と公式の案内で作ってください。', PAD, H - 58, mw, 'left', SUB);
  put('地形：国土地理院の標高・地図データを加工　道の一部：© OpenStreetMap contributors', PAD, H - 32, mw, 'left', SUB);
  return c;

  /** 歩く道の入る範囲の地図 */
  function map(x: number, y: number, w: number, h: number) {
    const P = r.pts, xs = P.map((p) => p.x), zs = P.map((p) => p.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const span = Math.max((x1 - x0) * 1.22, (z1 - z0) * 1.18 * (w / h), 1200), k = w / span, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const rel = reliefImage(t, 2), rc = document.createElement('canvas');
    rc.width = rel.w; rc.height = rel.h;
    rc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rel.data), rel.w, rel.h), 0, 0);
    const X = (q: number) => x + w / 2 + (q - cx) * k, Z = (q: number) => y + h / 2 + (q - cz) * k, px = t.cell * 2;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#eef1f4'; g.fillRect(x, y, w, h);
    g.imageSmoothingEnabled = true; g.drawImage(rc, X(0), Z(0), rel.w * px * k, rel.h * px * k);
    // 字と道が読めるように、地図は白くうすめる
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x, y, w, h);
    g.lineJoin = g.lineCap = 'round';
    const path = () => { g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)))); };
    path(); g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.stroke(); path(); g.strokeStyle = ROUTE; g.lineWidth = 4; g.stroke();
    const boxes: number[][] = [], seen = new Set<string>();
    font(18, true);
    for (const q of [...r.stops].sort((a, b) => (a.kind === 'peak' ? 0 : 1) - (b.kind === 'peak' ? 0 : 1))) {
      if (seen.has(q.name)) continue;
      seen.add(q.name);
      const n = tr(short(q.name)), tw = g.measureText(n).width, bx = X(q.x) + 12 + tw > x + w - 6 ? X(q.x) - 12 - tw : X(q.x) + 12, by = Math.min(Math.max(Z(q.z) + 6, y + 22), y + h - 10);
      g.fillStyle = q.kind === 'peak' ? INK : '#ffffff'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.arc(X(q.x), Z(q.z), 6, 0, 7); g.fill(); g.stroke();
      if (boxes.some((b) => bx < b[2] && bx + tw > b[0] && by - 20 < b[3] && by + 4 > b[1])) continue;
      boxes.push([bx, by - 20, bx + tw, by + 4]);
      g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.strokeText(n, Math.max(x + 4, bx), by); g.fillStyle = INK; g.fillText(n, Math.max(x + 4, bx), by);
    }
    // 縮尺
    const km = [0.5, 1, 2, 5].find((v) => v * 1000 * k > 60) ?? 5, sw = km * 1000 * k;
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x + 8, y + h - 40, sw + 24, 32);
    rule(x + 20, x + 20 + sw, y + h - 15, INK, 3); font(15); put(`${km} km`, x + 20, y + h - 22);
    g.restore();
    g.strokeStyle = LINE; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
  }
  /** 距離と標高の線。難所は赤い斜線 */
  function profile(x: number, y: number, w: number, h: number) {
    const P = r.pts, ys = P.map((p) => p.y), lo = Math.floor(Math.min(...ys) / 100) * 100, hi = Math.max(Math.max(...ys) + (Math.max(...ys) - lo) * 0.14, lo + 300), gx = x + 62, gw = w - 66;
    const X = (s: number) => gx + (s / r.length) * gw, Y = (v: number) => y + h - ((v - lo) / (hi - lo)) * h, st = hi - lo > 1600 ? 500 : hi - lo > 700 ? 250 : 100;
    font(16);
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) { rule(gx, gx + gw, Y(v), '#e3e8ed', 1.2); put(`${v.toLocaleString()} m`, gx - 8, Y(v) + 6, 60, 'right', SUB); }
    g.beginPath(); g.moveTo(gx, y + h); P.forEach((p) => g.lineTo(X(p.s), Y(p.y))); g.lineTo(gx + gw, y + h); g.closePath(); g.fillStyle = 'rgba(196,72,12,.10)'; g.fill();
    for (const q of d.bands) { g.fillStyle = 'rgba(179,38,30,.28)'; const a = X(q.s), b = Math.max(X(q.s1), a + 4); g.fillRect(a, y, b - a, h);
      // 白黒で印刷しても分かるように、斜めの線を重ねる
      g.save(); g.beginPath(); g.rect(a, y, b - a, h); g.clip(); g.strokeStyle = 'rgba(120,20,12,.75)'; g.lineWidth = 1.6; g.beginPath();
      for (let v = Math.floor((a - h) / 9) * 9; v < b; v += 9) { g.moveTo(v, y + h); g.lineTo(v + h, y); }
      g.stroke(); g.restore(); }
    g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(X(p.s), Y(p.y)) : g.moveTo(X(p.s), Y(p.y)))); g.strokeStyle = ROUTE; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
    let last = -1e9;
    font(17, true);
    r.stops.forEach((q, i) => {
      const p = P[r.stopIdx[i]], n = tr(short(q.name)), tw = g.measureText(n).width, sx = Math.min(Math.max(X(p.s) - tw / 2, gx), gx + gw - tw);
      g.fillStyle = INK; g.beginPath(); g.arc(X(p.s), Y(p.y), 4.5, 0, 7); g.fill();
      if (q.kind !== 'peak' || sx < last + 10) return;
      last = sx + tw;
      const by = Math.max(Y(p.y) - 12, y + 14);
      g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.strokeText(n, sx, by); g.fillText(n, sx, by);
    });
    font(16);
    const ks = r.length > 24000 ? 5 : r.length > 9000 ? 2 : 1;
    for (let v = 0; v * 1000 <= r.length; v += ks) put(`${v}${v ? '' : ' km'}`, X(v * 1000), y + h + 22, 60, v ? 'center' : 'left', SUB);
  }
}
