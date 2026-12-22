// おみやげの絵柄。すべてこのゲームのために描いた図案で、実在の小屋・店の品や図柄は写していない。
// 売店の棚（render/interior.ts）と登山手帳（ui/book.ts）の両方で使う
import { SOUVENIRS, type Souvenir } from '../sim/souvenir.ts';

type Ctx = CanvasRenderingContext2D;
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** 山の稜線（高さの列）を塗る */
function ridge(c: Ctx, w: number, h: number, base: number, amp: number, seed: number, col: string) {
  c.fillStyle = col;
  c.beginPath(); c.moveTo(0, h);
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, y = Math.abs(((u * 3.1 + rnd(seed)) % 1) - 0.5) * 2;
    c.lineTo(u * w, base + amp * (y - 0.5) + amp * 0.35 * (rnd(seed + i) - 0.5));
  }
  c.lineTo(w, h); c.fill();
}
/** ずんぐりした鳥（ライチョウ）：体・腹・目の上の赤 */
function bird(c: Ctx, x: number, y: number, s: number, body: string, belly: string) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = body;
  c.beginPath(); c.ellipse(0, 0, 0.52, 0.38, -0.1, 0, 7); c.fill();
  c.beginPath(); c.arc(0.42, -0.36, 0.2, 0, 7); c.fill();
  c.beginPath(); c.moveTo(-0.4, -0.1); c.lineTo(-0.78, -0.12); c.lineTo(-0.42, 0.18); c.fill();
  c.fillStyle = belly; c.beginPath(); c.ellipse(0.06, 0.14, 0.38, 0.22, 0, 0, 7); c.fill();
  c.fillStyle = '#c23a2c'; c.beginPath(); c.ellipse(0.45, -0.47, 0.08, 0.035, 0.2, 0, 7); c.fill();
  c.fillStyle = '#1b1b1b'; c.beginPath(); c.arc(0.49, -0.38, 0.032, 0, 7); c.fill();
  c.beginPath(); c.moveTo(0.6, -0.36); c.lineTo(0.72, -0.31); c.lineTo(0.59, -0.29); c.fill();
  c.strokeStyle = belly; c.lineWidth = 0.07;
  for (const k of [-0.08, 0.14]) { c.beginPath(); c.moveTo(k, 0.34); c.lineTo(k, 0.52); c.stroke(); }
  c.restore();
}
function flower(c: Ctx, x: number, y: number, r: number, col: string) {
  c.fillStyle = col;
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; c.beginPath(); c.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.46, r * 0.34, a, 0, 7); c.fill(); }
  c.fillStyle = '#e8b92e'; c.beginPath(); c.arc(x, y, r * 0.26, 0, 7); c.fill();
}
function contour(c: Ctx, w: number, h: number, cx: number, cy: number, R: number, col: string) {
  c.strokeStyle = col; c.lineWidth = Math.max(1, w * 0.008);
  for (let k = 1; k <= 8; k++) {
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2, r = (R * k) / 8 * (1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5 + 2.3));
      c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r * (w / h > 1 ? 1.2 : 1), cy + Math.sin(a) * r);
    }
    c.stroke();
  }
}

const TENUGUI: Record<string, (c: Ctx, w: number, h: number) => void> = {
  ridge(c, w, h) {
    c.fillStyle = '#eef0ea'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d9604a'; c.beginPath(); c.arc(w * 0.76, h * 0.2, w * 0.1, 0, 7); c.fill();
    ['#b9cbd4', '#7f9fb0', '#4a7288', '#23465c'].forEach((q, i) => ridge(c, w, h, h * (0.36 + i * 0.16), h * 0.12, i * 7 + 3, q));
  },
  raicho(c, w, h) {
    c.fillStyle = '#2f5d57'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) bird(c, w * (0.18 + x * 0.32 + (y % 2 ? 0.08 : 0)), h * (0.12 + y * 0.19), w * 0.17, (x + y) % 2 ? '#f3f1e8' : '#b59a72', '#f3f1e8');
  },
  flower(c, w, h) {
    c.fillStyle = '#f4ead6'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) flower(c, w * rnd(i), h * rnd(i + 90), w * (0.045 + 0.05 * rnd(i + 40)), ['#f7f7f2', '#d987a8', '#8e7cc0', '#d9604a'][i % 4]);
  },
  stars(c, w, h) {
    c.fillStyle = '#16233f'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      const u = rnd(i + 5), v = rnd(i + 77), near = Math.abs(u - v * 0.6 - 0.2) < 0.12;
      c.fillStyle = near ? 'rgba(200,215,255,.75)' : 'rgba(255,250,230,.9)';
      c.beginPath(); c.arc(u * w, v * h * 0.8, w * (0.003 + 0.007 * rnd(i + 200) ** 3), 0, 7); c.fill();
    }
    ridge(c, w, h, h * 0.86, h * 0.1, 11, '#0a1122');
  },
  clouds(c, w, h) {
    c.fillStyle = '#e39a5b'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f6d7a4'; c.beginPath(); c.arc(w * 0.35, h * 0.24, w * 0.14, 0, 7); c.fill();
    ridge(c, w, h, h * 0.42, h * 0.16, 21, '#7a4a52');
    for (let k = 0; k < 5; k++) { c.fillStyle = `rgba(255,248,240,${0.55 + k * 0.1})`; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(w * (i / 8 + 0.06 * (k % 2)), h * (0.55 + k * 0.11), w * 0.1, 0, 7); c.fill(); } c.fillRect(0, h * (0.56 + k * 0.11), w, h); }
  },
  trees(c, w, h) {
    c.fillStyle = '#c9d8c4'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const x = w * (0.06 + i * 0.11), lean = (rnd(i) - 0.5) * w * 0.12;
      c.strokeStyle = '#f7f3ea'; c.lineWidth = w * 0.028; c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + lean, h * 0.5, x + lean * 0.4, h * (0.12 + 0.2 * rnd(i + 4))); c.stroke();
      for (let k = 0; k < 9; k++) { c.fillStyle = ['#e0a528', '#d2822b', '#7ea35a'][(i + k) % 3]; c.beginPath(); c.arc(x + lean * 0.5 + (rnd(i * 9 + k) - 0.5) * w * 0.16, h * (0.12 + 0.3 * rnd(i * 7 + k + 3)), w * 0.025, 0, 7); c.fill(); }
    }
  },
};
const BADGE: Record<string, [string, (c: Ctx, s: number) => void]> = {
  peak: ['#2f6fa3', (c, s) => { c.fillStyle = '#e9eef0'; c.beginPath(); c.moveTo(s * 0.2, s * 0.76); c.lineTo(s * 0.47, s * 0.2); c.lineTo(s * 0.56, s * 0.3); c.lineTo(s * 0.8, s * 0.76); c.fill(); c.fillStyle = '#7f93a0'; c.beginPath(); c.moveTo(s * 0.52, s * 0.27); c.lineTo(s * 0.8, s * 0.76); c.lineTo(s * 0.5, s * 0.76); c.fill(); }],
  raicho: ['#6f9a63', (c, s) => bird(c, s * 0.46, s * 0.56, s * 0.52, '#8a6b45', '#f4f1e6')],
  sunrise: ['#26345f', (c, s) => { c.fillStyle = '#f0b14a'; c.beginPath(); c.arc(s * 0.5, s * 0.58, s * 0.19, Math.PI, 0); c.fill(); c.strokeStyle = '#f0b14a'; c.lineWidth = s * 0.03; for (let i = 0; i < 7; i++) { const a = Math.PI + (i / 6) * Math.PI; c.beginPath(); c.moveTo(s * (0.5 + 0.24 * Math.cos(a)), s * (0.58 + 0.24 * Math.sin(a))); c.lineTo(s * (0.5 + 0.34 * Math.cos(a)), s * (0.58 + 0.34 * Math.sin(a))); c.stroke(); } c.fillStyle = '#f4ede0'; c.fillRect(s * 0.16, s * 0.58, s * 0.68, s * 0.05); c.fillRect(s * 0.24, s * 0.68, s * 0.52, s * 0.04); }],
  tent: ['#d2703a', (c, s) => { c.fillStyle = '#f6e7c8'; c.beginPath(); c.moveTo(s * 0.18, s * 0.7); c.quadraticCurveTo(s * 0.5, s * 0.08, s * 0.82, s * 0.7); c.fill(); c.fillStyle = '#7d3c1e'; c.beginPath(); c.moveTo(s * 0.4, s * 0.7); c.lineTo(s * 0.5, s * 0.38); c.lineTo(s * 0.6, s * 0.7); c.fill(); }],
  lamp: ['#3b3b46', (c, s) => { c.fillStyle = '#ffd56e'; c.beginPath(); c.ellipse(s * 0.5, s * 0.5, s * 0.14, s * 0.18, 0, 0, 7); c.fill(); c.fillStyle = '#c9ccd2'; c.fillRect(s * 0.36, s * 0.68, s * 0.28, s * 0.08); c.fillRect(s * 0.4, s * 0.26, s * 0.2, s * 0.06); c.strokeStyle = '#c9ccd2'; c.lineWidth = s * 0.025; c.beginPath(); c.arc(s * 0.5, s * 0.28, s * 0.12, Math.PI, 0); c.stroke(); }],
  snow: ['#9cc4da', (c, s) => { c.strokeStyle = '#ffffff'; c.lineWidth = s * 0.035; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, X = (r: number, b = 0) => s * (0.5 + r * Math.cos(a + b)), Y = (r: number, b = 0) => s * (0.5 + r * Math.sin(a + b)); c.beginPath(); c.moveTo(s * 0.5, s * 0.5); c.lineTo(X(0.32), Y(0.32)); c.moveTo(X(0.18), Y(0.18)); c.lineTo(X(0.27, 0.35), Y(0.27, 0.35)); c.moveTo(X(0.18), Y(0.18)); c.lineTo(X(0.27, -0.35), Y(0.27, -0.35)); c.stroke(); } }],
  mark: ['#8c8f92', (c, s) => { c.strokeStyle = '#e8c02c'; c.lineWidth = s * 0.07; c.lineCap = 'round'; c.beginPath(); c.arc(s * 0.38, s * 0.42, s * 0.14, 0, 7); c.stroke(); c.beginPath(); c.moveTo(s * 0.54, s * 0.72); c.lineTo(s * 0.76, s * 0.5); c.moveTo(s * 0.66, s * 0.49); c.lineTo(s * 0.77, s * 0.49); c.lineTo(s * 0.77, s * 0.6); c.stroke(); }],
  boot: ['#4c6b4f', (c, s) => { c.fillStyle = '#b4793f'; c.beginPath(); c.moveTo(s * 0.3, s * 0.24); c.lineTo(s * 0.5, s * 0.24); c.lineTo(s * 0.53, s * 0.48); c.quadraticCurveTo(s * 0.8, s * 0.5, s * 0.8, s * 0.68); c.lineTo(s * 0.3, s * 0.68); c.fill(); c.fillStyle = '#2c2622'; c.fillRect(s * 0.28, s * 0.68, s * 0.54, s * 0.07); c.strokeStyle = '#d9402e'; c.lineWidth = s * 0.03; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(s * 0.42, s * (0.32 + i * 0.07)); c.lineTo(s * 0.53, s * (0.3 + i * 0.07)); c.stroke(); } }],
};
const SHIRT: Record<string, [string, (c: Ctx, s: number) => void]> = {
  ridge: ['#33506b', (c, s) => { c.save(); c.beginPath(); c.rect(s * 0.33, s * 0.34, s * 0.34, s * 0.2); c.clip(); c.translate(s * 0.33, s * 0.34); ridge(c, s * 0.34, s * 0.2, s * 0.08, s * 0.1, 5, '#e8eef0'); ridge(c, s * 0.34, s * 0.2, s * 0.15, s * 0.07, 9, '#9fb4c2'); c.restore(); }],
  contour: ['#e9e4d6', (c, s) => contour(c, s, s, s * 0.5, s * 0.48, s * 0.15, '#a0602f')],
  bell: ['#a8432f', (c, s) => { c.fillStyle = '#f0cf7a'; c.beginPath(); c.moveTo(s * 0.43, s * 0.52); c.quadraticCurveTo(s * 0.44, s * 0.36, s * 0.5, s * 0.35); c.quadraticCurveTo(s * 0.56, s * 0.36, s * 0.57, s * 0.52); c.fill(); c.beginPath(); c.arc(s * 0.5, s * 0.545, s * 0.022, 0, 7); c.fill(); }],
  steps: ['#5d6f52', (c, s) => { c.fillStyle = '#f0ede2'; for (let i = 0; i < 5; i++) { const x = s * (0.5 + (i % 2 ? 0.035 : -0.035)), y = s * (0.64 - i * 0.07); c.beginPath(); c.ellipse(x, y, s * 0.016, s * 0.026, 0, 0, 7); c.fill(); c.beginPath(); c.arc(x, y + s * 0.034, s * 0.012, 0, 7); c.fill(); } }],
};

/** 絵柄を描く。手ぬぐいは縦長の布いっぱい、バッジは丸、T シャツは服の形（まわりは透明） */
export function drawSouvenir(c: Ctx, q: Souvenir, w: number, h: number) {
  const key = q.id.slice(q.kind.length + 1);
  c.save();
  if (q.kind === 'tenugui') {
    TENUGUI[key](c, w, h);
    c.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
  } else if (q.kind === 'badge') {
    const s = Math.min(w, h), [bg, f] = BADGE[key];
    c.translate((w - s) / 2, (h - s) / 2);
    c.fillStyle = '#c8a24e'; c.beginPath(); c.arc(s / 2, s / 2, s * 0.49, 0, 7); c.fill();
    c.save(); c.fillStyle = bg; c.beginPath(); c.arc(s / 2, s / 2, s * 0.445, 0, 7); c.fill(); c.clip(); f(c, s); c.restore();
  } else {
    const s = Math.min(w, h), [bg, f] = SHIRT[key];
    c.translate((w - s) / 2, (h - s) / 2);
    c.fillStyle = bg; c.beginPath();
    for (const [i, [x, y]] of ([[0.38, 0.1], [0.62, 0.1], [0.94, 0.26], [0.84, 0.44], [0.74, 0.38], [0.74, 0.94], [0.26, 0.94], [0.26, 0.38], [0.16, 0.44], [0.06, 0.26]] as const).entries()) c[i ? 'lineTo' : 'moveTo'](x * s, y * s);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(s * 0.5, s * 0.1, s * 0.12, s * 0.055, 0, 0, Math.PI); c.fill();
    f(c, s);
  }
  c.restore();
}

export function souvenirCanvas(id: string, w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const q = SOUVENIRS.find((o) => o.id === id);
  if (q) drawSouvenir(cv.getContext('2d')!, q, w, h);
  return cv;
}
