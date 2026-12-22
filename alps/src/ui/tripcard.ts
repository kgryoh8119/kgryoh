// 下山後の山行記録（13-10）：地図・高低図・区間ごとの時刻・写真・出会った生き物を、1 枚の画像にまとめる
import type { GameState } from '../sim/state.ts';
import { reliefImage } from '../sim/mapimage.ts';
import { legsOf, tripName } from '../sim/trip.ts';
import { WX_CREDIT } from '../sim/realwx.ts';
import type { Photo } from './album.ts';

const W = 1080, PAD = 48, FONT = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const clock = (h: number) => `${Math.floor(h % 24)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const hm = (h: number) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`; };
const load = (src: string) => new Promise<HTMLImageElement | null>((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

export async function drawTripCard(s: GameState, photos: Photo[]): Promise<HTMLCanvasElement> {
  const legs = legsOf(s.trip), pics = (await Promise.all(photos.slice(0, 3).map((p) => load(p.src)))).map((im, i) => ({ im, cap: photos[i].caption })).filter((q) => q.im);
  const shown = legs.slice(0, 10), life = s.stats.animals;
  const mapH = 560, proH = 190, legH = shown.length ? 62 + shown.length * 44 + (legs.length > shown.length ? 40 : 0) : 0, picH = pics.length ? 270 : 0;
  const H = 210 + mapH + 30 + proH + 40 + legH + (picH ? picH + 30 : 0) + (life.length ? 60 : 0) + 100;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, font = (px: number, b = false) => { g.font = `${b ? '700 ' : ''}${px}px ${FONT}`; };
  const fit = (text: string, max: number) => { let x = text; while (x.length > 1 && g.measureText(x).width > max) x = `${x.slice(0, -2)}…`; return x; };
  g.fillStyle = '#14202c'; g.fillRect(0, 0, W, H);
  // 題・まとめ
  g.fillStyle = '#ffffff'; font(46, true); g.textBaseline = 'alphabetic'; g.fillText(fit(tripName(s), W - PAD * 2), PAD, 84);
  const st = s.stats, h0 = s.trip.at[0]?.h ?? s.trip.pts[0]?.[3] ?? s.hours;
  const facts: [string, string][] = [['歩いた距離', `${(st.dist / 1000).toFixed(1)} km`], ['登り', `${Math.round(st.up)} m`], ['かかった時間', hm(s.hours - h0)], ['最高点', `${Math.round(st.maxAlt)} m`]];
  facts.forEach(([k, v], i) => { const x = PAD + i * ((W - PAD * 2) / 4); g.fillStyle = '#a9b6c6'; font(22); g.fillText(k, x, 132); g.fillStyle = '#ffd08a'; font(33, true); g.fillText(v, x, 174); });
  // 地図：歩いた所が入る範囲を切り出す
  let y = 210;
  const t = s.terrain, P = s.trip.pts, xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), mw = W - PAD * 2;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const span = Math.max((x1 - x0) * 1.25, (z1 - z0) * 1.25 * (mw / mapH), 1200), k = mw / span, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const rel = reliefImage(t, 2), rc = document.createElement('canvas');
  rc.width = rel.w; rc.height = rel.h;
  rc.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rel.data), rel.w, rel.h), 0, 0);
  g.save();
  g.beginPath(); g.roundRect(PAD, y, mw, mapH, 18); g.clip();
  g.fillStyle = '#26303c'; g.fillRect(PAD, y, mw, mapH);
  const X = (x: number) => PAD + mw / 2 + (x - cx) * k, Z = (z: number) => y + mapH / 2 + (z - cz) * k, px = t.cell * 2;
  g.imageSmoothingEnabled = true;
  g.drawImage(rc, X(0), Z(0), rel.w * px * k, rel.h * px * k);
  const path = () => { g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1])))); };
  g.lineJoin = g.lineCap = 'round';
  path(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 11; g.stroke();
  path(); g.strokeStyle = '#ff9d2e'; g.lineWidth = 6; g.stroke();
  // 地点の名前（重なるものは出さない）
  const boxes: [number, number, number, number][] = [];
  const names = s.trip.plan ? s.trip.at.flatMap((q, i) => (q ? [s.trip.plan!.stops[i]] : [])) : [];
  font(24, true);
  for (const q of [...names].sort((a, b) => (a.kind === 'peak' ? 0 : 1) - (b.kind === 'peak' ? 0 : 1))) {
    const n = q.name.replace(/（.*/, ''), w = g.measureText(n).width, bx = Math.min(Math.max(X(q.x) + 14, PAD + 8), PAD + mw - w - 12), by = Math.min(Math.max(Z(q.z), y + 26), y + mapH - 16);
    if (boxes.some((b) => bx < b[2] && bx + w > b[0] && by - 26 < b[3] && by + 8 > b[1])) continue;
    boxes.push([bx, by - 26, bx + w, by + 8]);
    g.fillStyle = q.kind === 'peak' ? '#ffffff' : '#ffd08a'; g.strokeStyle = '#14202c'; g.lineWidth = 3;
    g.beginPath(); g.arc(X(q.x), Z(q.z), 8, 0, 7); g.fill(); g.stroke();
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(n, bx, by + 8); g.fillText(n, bx, by + 8);
  }
  g.restore();
  // 高低図：横は時刻でなく距離
  y += mapH + 30;
  const D = [0];
  for (let i = 1; i < P.length; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const lo = Math.min(...P.map((p) => p[2])), hi = Math.max(...P.map((p) => p[2]), lo + 100), len = Math.max(D[D.length - 1], 1), ph = proH - 34;
  const px1 = (i: number) => PAD + (D[i] / len) * mw, py = (e: number) => y + ph - ((e - lo) / (hi - lo)) * (ph - 26);
  g.beginPath(); g.moveTo(PAD, y + ph); P.forEach((p, i) => g.lineTo(px1(i), py(p[2]))); g.lineTo(PAD + mw, y + ph); g.closePath(); g.fillStyle = 'rgba(255,157,46,.25)'; g.fill();
  g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(px1(i), py(p[2])) : g.moveTo(px1(i), py(p[2])))); g.strokeStyle = '#ff9d2e'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#a9b6c6'; font(21); g.fillText(`${Math.round(hi)} m`, PAD, y + 16); g.fillText(`${Math.round(lo)} m`, PAD, y + ph + 26);
  g.textAlign = 'right'; g.fillText(`${(len / 1000).toFixed(1)} km`, PAD + mw, y + ph + 26); g.textAlign = 'left';
  y += proH + 40;
  // 区間ごとの時刻
  if (shown.length) {
    const cols = [PAD, PAD + 620, PAD + 760, PAD + mw];
    g.fillStyle = '#a9b6c6'; font(21); g.fillText('区間', cols[0], y); g.textAlign = 'right';
    g.fillText('着いた時刻', cols[1] + 60, y); g.fillText('歩いた時間', cols[2] + 90, y); g.fillText('標準との比', cols[3], y);
    y += 44;
    for (const q of shown) {
      g.textAlign = 'left'; g.fillStyle = '#ffffff'; font(25); g.fillText(fit(`${q.from} → ${q.to}`, 520), cols[0], y);
      g.textAlign = 'right'; const day = Math.floor(q.arrive / 24); g.fillText(`${day ? `${day + 1}日目 ` : ''}${clock(q.arrive)}`, cols[1] + 60, y); g.fillText(hm(q.walk), cols[2] + 90, y);
      g.fillStyle = '#ffd08a'; font(25, true); g.fillText(q.ratio ? `${q.ratio.toFixed(1)} 倍` : '—', cols[3], y);
      y += 44;
    }
    g.textAlign = 'left';
    if (legs.length > shown.length) { g.fillStyle = '#a9b6c6'; font(21); g.fillText(`ほか ${legs.length - shown.length} 区間`, PAD, y - 6); y += 40; }
    y += 18;
  }
  // 写真
  if (picH) {
    const n = pics.length, w = (mw - (n - 1) * 14) / n, h = picH - 40;
    pics.forEach(({ im, cap }, i) => {
      const x = PAD + i * (w + 14), r = Math.max(w / im!.width, h / im!.height), sw = w / r, sh = h / r;
      g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
      g.drawImage(im!, (im!.width - sw) / 2, (im!.height - sh) / 2, sw, sh, x, y, w, h); g.restore();
      g.fillStyle = '#dfe6ee'; font(20); g.fillText(fit(cap, w), x, y + h + 28);
    });
    y += picH + 30;
  }
  if (life.length) { g.fillStyle = '#dfe6ee'; font(24); g.fillText(fit(`出会った生き物：${life.join('・')}`, mw), PAD, y + 16); y += 60; }
  g.fillStyle = '#8796a8'; font(19);
  g.fillText('登山ゲームの中の記録です（実際の山行ではありません）', PAD, H - 56);
  g.fillText(`地形：国土地理院の標高・地図データを加工　道の一部：© OpenStreetMap contributors${s.realDate ? `　${WX_CREDIT}` : ''}`, PAD, H - 28);
  return c;
}
