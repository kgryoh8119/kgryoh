// スタート・フィニッシュのゲート。当日の写真（ランナーのブログ）から：
// 黄色（明るい水玉）の平たい板。下の横板は高さ約 6.5m、中央に半円の頭がついた塔（約 9m）。
// 太い脚にはヤシと太陽の絵、塔に「FINISH」（こげ茶のセリフ体）と緑の「Take Action, Be Better」「2025」。
// 両脚の上にデジタル時計（FULL・10K）。足もとに青い計測マット、緑白のコーン、白い旗。
// スタートの写真は見つからなかったので、同じつくりで「START」と推定。
import * as THREE from 'three';

const PX = 64; // 1m あたりの画素
const W = 18, H = 9, LEG = 3, BEAM0 = 4.7, BEAM1 = 6.5, TW = 6.4, TR = TW / 2;

function outline(): THREE.Shape {
  const s = new THREE.Shape();
  const c = W / 2;
  s.moveTo(0, 0); s.lineTo(LEG, 0); s.lineTo(LEG, BEAM0); s.lineTo(W - LEG, BEAM0); s.lineTo(W - LEG, 0); s.lineTo(W, 0);
  s.lineTo(W, BEAM1); s.lineTo(c + TR, BEAM1); s.lineTo(c + TR, H - TR);
  s.absarc(c, H - TR, TR, 0, Math.PI, false);
  s.lineTo(c - TR, BEAM1); s.lineTo(0, BEAM1); s.lineTo(0, 0);
  return s;
}

function palm(g: CanvasRenderingContext2D, x: number, y: number, h: number) {
  g.strokeStyle = '#8a5a2b'; g.lineWidth = h * 0.06; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.15, y - h * 0.5, x + h * 0.05, y - h); g.stroke();
  g.fillStyle = '#3f9b4a';
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k - 2.5) * 0.55;
    g.save(); g.translate(x + h * 0.05, y - h); g.rotate(a + Math.PI / 2);
    g.beginPath(); g.ellipse(0, -h * 0.22, h * 0.07, h * 0.24, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
}
function sun(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#f07b22';
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 1.15); g.lineTo(x + Math.cos(a + 0.18) * r * 1.6, y + Math.sin(a + 0.18) * r * 1.6); g.lineTo(x + Math.cos(a + 0.36) * r * 1.15, y + Math.sin(a + 0.36) * r * 1.15); g.fill(); }
  g.fillStyle = '#ff9a2e'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function wave(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, a: number) {
  g.strokeStyle = '#2f8fd0'; g.lineWidth = a * 0.5;
  g.beginPath();
  for (let x = x0; x <= x1; x += 4) { const yy = y + Math.sin(x / (a * 2.2)) * a; if (x === x0) g.moveTo(x, yy); else g.lineTo(x, yy); }
  g.stroke();
}

/** ほかの大会：写真を使っていないので、無地の白っぽい板に紺の文字だけ（大会のロゴや標語は描かない） */
function plainTexture(label: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = W * PX; cv.height = H * PX;
  const g = cv.getContext('2d')!;
  const Y = (m: number) => (H - m) * PX;
  g.fillStyle = '#eef1f4'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#1d3557'; g.fillRect(0, Y(BEAM1), cv.width, (BEAM1 - BEAM0) * PX);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#1d3557'; g.font = `bold ${1.4 * PX}px "Helvetica Neue", Arial, sans-serif`;
  g.fillText(label, (W / 2) * PX, Y(7.6));
  g.fillStyle = '#ffffff'; g.font = `bold ${1.1 * PX}px "Helvetica Neue", Arial, sans-serif`;
  g.fillText(label, (W / 2) * PX, Y((BEAM0 + BEAM1) / 2));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function faceTexture(label: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = W * PX; cv.height = H * PX;
  const g = cv.getContext('2d')!;
  const Y = (m: number) => (H - m) * PX; // 高さ m → 画素
  g.fillStyle = '#f2bd27'; g.fillRect(0, 0, cv.width, cv.height);
  // 明るい水玉
  g.fillStyle = 'rgba(255,226,120,0.75)';
  for (let y = 10; y < cv.height; y += 26) for (let x = (y / 26) % 2 ? 13 : 0; x < cv.width; x += 26) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
  // 脚の絵：ヤシ・太陽・波
  for (const x0 of [0, W - LEG]) {
    const cx = (x0 + LEG / 2) * PX;
    sun(g, cx + (x0 ? -0.5 : 0.5) * PX, Y(5.6), 0.42 * PX);
    palm(g, cx - 0.55 * PX, Y(0.6), 2.6 * PX);
    palm(g, cx + 0.65 * PX, Y(0.6), 2.0 * PX);
    wave(g, x0 * PX + 6, (x0 + LEG) * PX - 6, Y(0.45), 7);
    wave(g, x0 * PX + 6, (x0 + LEG) * PX - 6, Y(0.2), 6);
  }
  // 文字
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#4a2a14';
  g.font = `bold ${1.5 * PX}px Georgia, "Times New Roman", serif`;
  g.fillText(label, (W / 2) * PX, Y(7.15));
  g.fillStyle = '#1e8a3c';
  g.font = `italic bold ${0.55 * PX}px Georgia, "Times New Roman", serif`;
  g.fillText('Take Action, Be Better', (W / 2) * PX, Y(5.6));
  g.fillStyle = '#4a2a14';
  g.font = `bold ${0.55 * PX}px Georgia, serif`;
  g.fillText('2025', (W / 2) * PX, Y(8.3));
  g.font = `bold ${0.32 * PX}px sans-serif`;
  g.fillText('SHONAN INTERNATIONAL MARATHON', (W / 2) * PX, Y(4.98));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** 時計の表示板（canvas を書き換える） */
class Clock {
  readonly mesh: THREE.Mesh;
  private g: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private last = '';
  constructor(private title: string, private t0: number) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
    this.g = cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.BoxGeometry(2.4, 0.9, 0.25);
    const dark = new THREE.MeshLambertMaterial({ color: 0x111111 });
    const face = new THREE.MeshBasicMaterial({ map: this.tex });
    this.mesh = new THREE.Mesh(geo, [dark, dark, dark, dark, face, face]);
    this.mesh.castShadow = true;
    this.set(0);
  }
  set(t: number) {
    const e = Math.max(0, Math.floor(t - this.t0));
    const s = `${Math.floor(e / 3600)}:${String(Math.floor(e / 60) % 60).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
    if (s === this.last) return; this.last = s;
    const g = this.g;
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#ffffff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(this.title, 10, 48);
    g.fillStyle = '#ff3b30'; g.font = 'bold 54px "Courier New", monospace'; g.textAlign = 'right'; g.fillText(s, 248, 50);
    this.tex.needsUpdate = true;
  }
}

export interface Gate { group: THREE.Group; update(t: number): void }

/** ゲート。group の原点は道の中心の地面、+z が進む向き。clocks：[題, 起点の時刻] */
export function makeGate(label: string, clocks: [string, number][], roadW: number, plain = false): Gate {
  const group = new THREE.Group();
  const shape = outline();
  const tex = plain ? plainTexture(label) : faceTexture(label);
  const yellow = new THREE.MeshLambertMaterial({ color: plain ? 0xd5dae0 : 0xe9b322 });
  const D = 0.7;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 20 }), yellow);
  body.position.set(-W / 2, 0, -D / 2); body.castShadow = true; group.add(body);
  const fg = new THREE.ShapeGeometry(shape, 20);
  const pos = fg.attributes.position, uv = fg.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W, pos.getY(i) / H);
  const faceMat = new THREE.MeshLambertMaterial({ map: tex });
  // 表（ランナーが向かってくる側：-z）と裏
  const front = new THREE.Mesh(fg, faceMat); front.rotation.y = Math.PI; front.position.set(W / 2, 0, -D / 2 - 0.01); group.add(front);
  const back = new THREE.Mesh(fg, faceMat); back.position.set(-W / 2, 0, D / 2 + 0.01); group.add(back);
  // 時計：両脚の上、表に
  const cl = clocks.map(([t, t0], k) => {
    const c = new Clock(t, t0);
    c.mesh.position.set((k ? 1 : -1) * (W / 2 - LEG / 2), BEAM1 + 0.55, -D / 2 - 0.2);
    c.mesh.rotation.y = Math.PI;
    group.add(c.mesh); return c;
  });
  // 青い計測マット
  const mat = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * LEG, 0.03, 2.2), new THREE.MeshLambertMaterial({ color: 0x1f5fbf }));
  mat.position.set(0, 0.015, -1.6); mat.receiveShadow = true; group.add(mat);
  // 緑と白のコーン（ゲートの前の両側）
  const coneG = new THREE.ConeGeometry(0.22, 0.7, 10); coneG.translate(0, 0.35, 0);
  const coneG2 = new THREE.CylinderGeometry(0.12, 0.16, 0.16, 10); coneG2.translate(0, 0.38, 0);
  const green = new THREE.MeshLambertMaterial({ color: plain ? 0xf26a1e : 0x2aa05a }), white = new THREE.MeshLambertMaterial({ color: 0xf4f4f2 });
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
    const x = sx * (W / 2 - LEG - 0.4), z = -4 - k * 3;
    const c = new THREE.Mesh(coneG, green); c.position.set(x, 0, z); group.add(c);
    const b = new THREE.Mesh(coneG2, white); b.position.set(x, 0, z); group.add(b);
  }
  // 白いフェンスと旗（道の両端に沿って、ゲートの前後 40m）
  const fenceG = new THREE.BoxGeometry(0.05, 1.0, 2.0); fenceG.translate(0, 0.6, 0);
  const fenceM = new THREE.MeshLambertMaterial({ color: 0xf2f2f0 });
  const fenceN = Math.ceil(80 / 2.05) * 2;
  const fence = new THREE.InstancedMesh(fenceG, fenceM, fenceN);
  const m4 = new THREE.Matrix4(); let n = 0;
  const half = Math.max(W / 2 + 0.5, roadW / 2);
  for (const sx of [-1, 1]) for (let z = -40; z < 40 && n < fenceN; z += 2.05) { m4.makeTranslation(sx * half, 0, z + 1); fence.setMatrixAt(n++, m4); }
  fence.count = n; group.add(fence);
  const poleG = new THREE.CylinderGeometry(0.025, 0.025, 3.4, 5); poleG.translate(0, 1.7, 0);
  const flagG = new THREE.PlaneGeometry(0.6, 2.2); flagG.translate(0.32, 2.2, 0);
  const flagCv = document.createElement('canvas'); flagCv.width = 32; flagCv.height = 128;
  const fgx = flagCv.getContext('2d')!; fgx.fillStyle = '#ffffff'; fgx.fillRect(0, 0, 32, 128); if (!plain) { fgx.fillStyle = '#2aa05a'; fgx.fillRect(0, 0, 32, 10); fgx.fillStyle = '#f2bd27'; fgx.fillRect(0, 118, 32, 10); }
  const flagT = new THREE.CanvasTexture(flagCv); flagT.colorSpace = THREE.SRGBColorSpace;
  const flagM = new THREE.MeshLambertMaterial({ map: flagT, side: THREE.DoubleSide });
  const poleM = new THREE.MeshLambertMaterial({ color: 0x9a9a9a });
  for (const sx of [-1, 1]) for (let z = -30; z <= 30; z += 6) {
    const p = new THREE.Mesh(poleG, poleM); p.position.set(sx * (half + 0.6), 0, z); group.add(p);
    const f = new THREE.Mesh(flagG, flagM); f.position.set(sx * (half + 0.6), 0, z); f.rotation.y = Math.PI / 2 + (sx > 0 ? Math.PI : 0); group.add(f);
  }
  return { group, update: (t) => { for (const c of cl) c.set(t); } };
}

// スタート：当日の写真では、アーチではなく道の右（海側）に立つ白い箱の台（高さ約 3.3m）。
// 四面に「START」と緑の「Take Action, Be Better」、上は手すりのある台で、スターター（大会名誉会長）や来賓が手を振る
function startPanel(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 640;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f7f7f5'; g.fillRect(0, 0, 512, 640);
  g.fillStyle = '#e9ecec'; g.fillRect(0, 600, 512, 40);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#2b3f4f'; g.font = 'bold 34px sans-serif'; g.fillText('SHONAN INTERNATIONAL MARATHON', 256, 70);
  g.fillStyle = '#20313d'; g.font = 'bold 150px Georgia, "Times New Roman", serif'; g.fillText('START', 256, 250);
  g.fillStyle = '#1e8a3c'; g.font = 'italic bold 44px Georgia, serif'; g.fillText('Take Action, Be Better', 256, 380);
  g.fillStyle = '#20313d'; g.font = 'bold 40px Georgia, serif'; g.fillText('20th  2025', 256, 470);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** スタートの台。原点は台の下の地面。上に立つ人の高さは START_TOP */
export const START_TOP = 3.3;
export function makeStartTower(): THREE.Group {
  const g = new THREE.Group();
  const S = 2.8, H = START_TOP;
  const face = new THREE.MeshLambertMaterial({ map: startPanel() });
  const white = new THREE.MeshLambertMaterial({ color: 0xf2f2f0 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(S, H, S), [face, face, white, white, face, face]);
  body.position.y = H / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(S + 0.4, 0.12, S + 0.4), new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }));
  deck.position.y = H + 0.06; g.add(deck);
  // 手すり
  const rail = new THREE.MeshLambertMaterial({ color: 0xd8dcdf });
  const r = (S + 0.4) / 2;
  for (const [x, z, w, d] of [[0, r, S + 0.4, 0.05], [0, -r, S + 0.4, 0.05], [r, 0, 0.05, S + 0.4], [-r, 0, 0.05, S + 0.4]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), rail); b.position.set(x, H + 1.05, z); g.add(b);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 0.05), rail); p.position.set(sx * r, H + 0.55, sz * r); g.add(p); }
  // 後ろのはしご
  const lad = new THREE.Mesh(new THREE.BoxGeometry(0.6, H, 0.08), rail); lad.position.set(0, H / 2, S / 2 + 0.25); g.add(lad);
  return g;
}

// ---- 東京のフィニッシュ（写真が無いので門型のまま推定）：白いパネルの門型。上部に青いパネルと白い「FINISH」、
// 側柱は白地に色の帯（スポンサーのロゴは描かない）。中央の下に計時クロック、両脇に白煙の噴出口。寸法は推定
const CONF = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#00acc1'];
function confettiDots(g: CanvasRenderingContext2D, w: number, h: number, n: number, seed0: number) {
  let seed = seed0; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < n; k++) {
    g.fillStyle = CONF[k % CONF.length];
    g.save(); g.translate(rnd() * w, rnd() * h); g.rotate(rnd() * 3.14);
    g.fillRect(-7, -3, 14, 6); g.restore();
  }
}
function beamTexture(label: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 1408; cv.height = 176;
  const g = cv.getContext('2d')!;
  const finish = label === 'FINISH';
  g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, cv.width, cv.height);
  confettiDots(g, cv.width, 44, 90, 7);
  confettiDots(g, cv.width, 30, 60, 13);
  g.save(); g.translate(0, cv.height - 30); confettiDots(g, cv.width, 30, 60, 29); g.restore();
  if (finish) { g.fillStyle = '#1b5fc4'; g.fillRect(304, 34, 800, 108); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = finish ? '#ffffff' : '#16283f';
  g.font = 'bold 104px "Helvetica Neue", Arial, sans-serif';
  g.fillText(label, cv.width / 2, 92);
  g.fillStyle = '#16283f'; g.font = 'bold 54px "Helvetica Neue", Arial, sans-serif';
  g.fillText('2026', 150, 92); g.fillText('2026', cv.width - 150, 92);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function legTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 576;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, cv.width, cv.height);
  CONF.forEach((c, k) => { g.fillStyle = c; g.fillRect(24 + k * 21, 60, 13, 456); }); // 縦の色の帯（ロゴの代わり）
  confettiDots(g, cv.width, 52, 26, 41);
  g.save(); g.translate(0, cv.height - 52); confettiDots(g, cv.width, 52, 26, 53); g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** 門型ゲート。group の原点は道の中心の地面、+z が進む向き。roadW は道の幅（柱はその内側） */
export function makePortalGate(label: string, clocks: [string, number][], roadW: number): Gate {
  const group = new THREE.Group();
  const legW = 2.4, legH = 7.4, beamH = 2.3, beamY = 5.5, depth = 1.5;
  const legX = roadW / 2 - legW / 2 - 0.3;
  const white = new THREE.MeshLambertMaterial({ color: 0xe8ebee });
  const legFace = new THREE.MeshLambertMaterial({ map: legTexture() });
  const beamFace = new THREE.MeshLambertMaterial({ map: beamTexture(label) });
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(legW, legH, depth), [white, white, white, white, legFace, legFace]);
    leg.position.set(sx * legX, legH / 2, 0); leg.castShadow = true; leg.receiveShadow = true; group.add(leg);
    // 白煙の噴出口（柱の内側の足もと）
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: 0x33383e }));
    nozzle.position.set(sx * (legX - legW / 2 - 0.35), 0.25, 0); group.add(nozzle);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(legX * 2 + legW + 0.4, beamH, depth), [white, white, white, white, beamFace, beamFace]);
  beam.position.set(0, beamY + beamH / 2, 0); beam.castShadow = true; group.add(beam);
  // 計時クロック：横断幕の中央の下、来る人の方へ
  const cl = clocks.map(([t, t0], k) => {
    const c = new Clock(t, t0);
    c.mesh.position.set(clocks.length > 1 ? (k ? 2.8 : -2.8) : 0, beamY - 0.62, -depth / 2 - 0.16);
    c.mesh.rotation.y = Math.PI;
    group.add(c.mesh); return c;
  });
  // 青い計測マット
  const mat = new THREE.Mesh(new THREE.BoxGeometry(roadW - 2, 0.03, 2.4), new THREE.MeshLambertMaterial({ color: 0x1f5fbf }));
  mat.position.set(0, 0.015, -1.2); mat.receiveShadow = true; group.add(mat);
  // 白いバリケード（道の両端、ゲートの前後 45m）とコーン
  const fenceG = new THREE.BoxGeometry(0.06, 1.05, 2.0); fenceG.translate(0, 0.58, 0);
  const fenceM = new THREE.MeshLambertMaterial({ color: 0xf2f3f4 });
  const fenceN = Math.ceil(90 / 2.05) * 2;
  const fence = new THREE.InstancedMesh(fenceG, fenceM, fenceN);
  const m4 = new THREE.Matrix4(); let n = 0;
  const half = roadW / 2 + 0.8;
  for (const sx of [-1, 1]) for (let z = -45; z < 45 && n < fenceN; z += 2.05) { m4.makeTranslation(sx * half, 0, z + 1); fence.setMatrixAt(n++, m4); }
  fence.count = n; group.add(fence);
  const coneG = new THREE.ConeGeometry(0.22, 0.7, 10); coneG.translate(0, 0.35, 0);
  const coneG2 = new THREE.CylinderGeometry(0.12, 0.16, 0.16, 10); coneG2.translate(0, 0.38, 0);
  const orange = new THREE.MeshLambertMaterial({ color: 0xf26a1e }), whiteM = new THREE.MeshLambertMaterial({ color: 0xf4f4f2 });
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
    const x = sx * (legX - legW / 2 - 0.5), z = -4 - k * 3;
    const c = new THREE.Mesh(coneG, orange); c.position.set(x, 0, z); group.add(c);
    const b = new THREE.Mesh(coneG2, whiteM); b.position.set(x, 0, z); group.add(b);
  }
  return { group, update: (t) => { for (const c of cl) c.set(t); } };
}


// ---- 東京のフィニッシュ（2025 年の写真から）：青基調のアーチ（横梁あり）。梁と柱は青で、
// 多色の三角形モザイクの帯が入る。梁の正面に白い「FINISH」と大会名・年（ロゴは描かない）。
// group の原点は道の中心の地面、+z が進む向き。寸法は写真からの推定
function finishBeamTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 1408; cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#1256b8'; g.fillRect(0, 0, cv.width, cv.height);
  mosaic(g, cv.width, 52, 31, 52);
  g.save(); g.translate(0, cv.height - 52); mosaic(g, cv.width, 52, 47, 52); g.restore();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = 'bold 118px "Helvetica Neue", Arial, sans-serif';
  g.fillText('FINISH', cv.width / 2, 122);
  g.font = 'bold 46px "Helvetica Neue", Arial, sans-serif';
  g.fillText('TOKYO MARATHON 2026', 300, 126);
  g.fillText('2026', cv.width - 220, 126);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function finishLegTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 768;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#1256b8'; g.fillRect(0, 0, cv.width, cv.height);
  mosaic(g, cv.width, 300, 53, 64);
  g.save(); g.translate(0, cv.height - 220); mosaic(g, cv.width, 220, 59, 64); g.restore();
  // スポンサーロゴの代わりの色帯の列
  for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) {
    g.fillStyle = CONF[(r * 2 + k) % CONF.length];
    g.fillRect(38 + k * 98, 360 + r * 74, 82, 42);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** 東京のフィニッシュ：青いアーチ（横梁あり）。10.7km フィニッシュも同じ様式（推定） */
export function makeTokyoFinishGate(clocks: [string, number][], roadW: number): Gate {
  const group = new THREE.Group();
  const legW = 2.6, legH = 8.2, beamH = 2.6, beamY = 5.6, depth = 1.8;
  const legX = roadW / 2 - legW / 2 - 0.3;
  const blue = new THREE.MeshLambertMaterial({ color: 0x1256b8 });
  const legFace = new THREE.MeshLambertMaterial({ map: finishLegTexture() });
  const beamFace = new THREE.MeshLambertMaterial({ map: finishBeamTexture() });
  const mosaicSide = new THREE.MeshLambertMaterial({ map: mosaicTexture(256, 768, 61, 64) });
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(legW, legH, depth), [mosaicSide, mosaicSide, blue, blue, legFace, legFace]);
    leg.position.set(sx * legX, legH / 2, 0); leg.castShadow = true; leg.receiveShadow = true; group.add(leg);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(legX * 2 + legW + 0.4, beamH, depth), [blue, blue, blue, blue, beamFace, beamFace]);
  beam.position.set(0, beamY + beamH / 2, 0); beam.castShadow = true; group.add(beam);
  // 計時クロック：梁の中央の下、来る人の方へ
  const cl = clocks.map(([t, t0], k) => {
    const c = new Clock(t, t0);
    c.mesh.position.set(clocks.length > 1 ? (k ? 2.8 : -2.8) : 0, beamY - 0.62, -depth / 2 - 0.16);
    c.mesh.rotation.y = Math.PI;
    group.add(c.mesh); return c;
  });
  // 青い計測マット
  const mat = new THREE.Mesh(new THREE.BoxGeometry(roadW - 2, 0.03, 2.4), new THREE.MeshLambertMaterial({ color: 0x1f5fbf }));
  mat.position.set(0, 0.015, -1.2); mat.receiveShadow = true; group.add(mat);
  // 白いバリケード（道の両端、ゲートの前後 60m。フィニッシュ直線は観客が厚い）
  const fenceG = new THREE.BoxGeometry(0.06, 1.05, 2.0); fenceG.translate(0, 0.58, 0);
  const fenceM = new THREE.MeshLambertMaterial({ color: 0xf2f3f4 });
  const fenceN = Math.ceil(120 / 2.05) * 2;
  const fence = new THREE.InstancedMesh(fenceG, fenceM, fenceN);
  const m4 = new THREE.Matrix4(); let n = 0;
  const half = roadW / 2 + 0.8;
  for (const sx of [-1, 1]) for (let z = -60; z < 60 && n < fenceN; z += 2.05) { m4.makeTranslation(sx * half, 0, z + 1); fence.setMatrixAt(n++, m4); }
  fence.count = n; group.add(fence);
  return { group, update: (t) => { for (const c of cl) c.set(t); } };
}

// ---- 東京のスタート（2025 年の実写真から）：道を横切る横梁は無く、左右に白い高い塔（パイロン）が 1 基ずつ。
// 正面に大きく「START」と大会名・年、スポンサーロゴの代わりに色帯。塔の側面はカラフルな三角形モザイク。
// 進行方向右の塔の手前に青い帆型パネル（白い縦書き「START」）。寸法は写真からの推定（塔の高さ約 9.5m）。
// group の原点は道の中心の地面、+z が進む向き、+x が進む向きの左（都庁側）
function mosaic(g: CanvasRenderingContext2D, w: number, h: number, seed0: number, cell = 64) {
  let seed = seed0; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, w, h);
  const cols = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#ec407a', '#7cb342'];
  for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
    // 斜めの帯が交わる幾何学模様：セルを 2 つの三角形に分け、色をばらす
    const c1 = cols[Math.floor(rnd() * cols.length)], c2 = cols[Math.floor(rnd() * cols.length)];
    g.fillStyle = c1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + cell, y); g.lineTo(x, y + cell); g.fill();
    g.fillStyle = c2; g.beginPath(); g.moveTo(x + cell, y); g.lineTo(x + cell, y + cell); g.lineTo(x, y + cell); g.fill();
    if (rnd() < 0.35) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.moveTo(x, y + cell); g.lineTo(x + cell, y); g.lineTo(x + cell, y + cell * 0.4); g.lineTo(x + cell * 0.4, y + cell); g.fill(); }
  }
}
/** 三角形モザイクのテクスチャ（スタート塔・フィニッシュアーチ・アートタワー共用） */
export function mosaicTexture(w: number, h: number, seed: number, cell = 64): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  mosaic(cv.getContext('2d')!, w, h, seed, cell);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function pylonFrontTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = 1408;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, 384, 1408);
  // 上の角の青いアクセント（写真）
  g.fillStyle = '#1b9bd8'; g.beginPath(); g.moveTo(0, 0); g.lineTo(150, 0); g.lineTo(0, 210); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#16283f'; g.font = 'bold 92px "Helvetica Neue", Arial, sans-serif';
  g.fillText('START', 192, 300);
  // 大会マークの代わりの色の輪（ロゴは描かない）
  CONF.forEach((c, k) => { g.strokeStyle = c; g.lineWidth = 13; g.beginPath(); g.arc(192, 520, 78 - k * 2, k * 0.9, k * 0.9 + 4.6); g.stroke(); });
  g.fillStyle = '#16283f';
  g.font = 'bold 52px "Helvetica Neue", Arial, sans-serif'; g.fillText('TOKYO', 192, 700);
  g.font = 'bold 44px "Helvetica Neue", Arial, sans-serif'; g.fillText('MARATHON', 192, 762);
  g.font = 'bold 58px "Helvetica Neue", Arial, sans-serif'; g.fillText('2026', 192, 838);
  // スポンサーロゴの代わりの色帯の列
  for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) {
    g.fillStyle = CONF[(r * 3 + k) % CONF.length];
    g.fillRect(52 + k * 98, 950 + r * 82, 82, 44);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function sailTextTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 1024;
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, 256, 1024);
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(128, 512); g.rotate(Math.PI / 2);
  g.font = 'bold 150px "Helvetica Neue", Arial, sans-serif'; g.fillText('START', 0, 0);
  g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** 東京のスタート：左右の白い塔＋右の青い帆型パネル。横梁は無い */
export function makeTokyoStartGate(clocks: [string, number][], roadW: number): Gate {
  const group = new THREE.Group();
  const front = new THREE.MeshLambertMaterial({ map: pylonFrontTexture() });
  const side = new THREE.MeshLambertMaterial({ map: mosaicTexture(320, 1408, 71, 80) });
  const white = new THREE.MeshLambertMaterial({ color: 0xeef0f2 });
  const pylonX = roadW / 2 - 0.8; // 塔の中心（道の端の内側）
  for (const sx of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 9.5, 2.2), [side, side, white, white, front, front]);
    pylon.position.set(sx * pylonX, 4.75, 0); pylon.castShadow = true; pylon.receiveShadow = true; group.add(pylon);
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.5, 2.6), new THREE.MeshLambertMaterial({ color: 0x2b2f36 }));
    base.position.set(sx * pylonX, 0.25, 0); group.add(base);
    // 白煙の噴出口（塔の内側の足もと）
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: 0x33383e }));
    nozzle.position.set(sx * (pylonX - 1.7), 0.25, 0); group.add(nozzle);
  }
  // 青い帆型パネル：進行方向右（-x）の塔の手前（スタートラインの後ろ）。面は道の方（+x）を向く
  {
    const s = new THREE.Shape(); // x：後ろ（+）〜前（-）、y：高さ
    s.moveTo(1.9, 0); s.lineTo(1.9, 6.8);
    s.quadraticCurveTo(0.6, 5.2, -2.3, 0.7);
    s.lineTo(-2.5, 0); s.lineTo(1.9, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false, curveSegments: 16 });
    const sail = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x1593d6 }));
    sail.rotation.y = Math.PI / 2; // 形の +x → -z（後ろ）、厚み → +x（道の方）
    sail.position.set(-pylonX - 3.0, 0, -4.5);
    sail.castShadow = true; group.add(sail);
    const tx = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5.6),
      new THREE.MeshBasicMaterial({ map: sailTextTexture(), transparent: true }));
    tx.rotation.y = Math.PI / 2; // +x を向く
    tx.position.set(-pylonX - 3.0 + 0.37, 3.3, -4.5 - 1.15);
    group.add(tx);
  }
  // 計時クロック：左（都庁側）の塔の正面下部、来る人の方へ
  const cl = clocks.map(([t, t0]) => {
    const c = new Clock(t, t0);
    c.mesh.position.set(pylonX, 3.1, -1.35);
    c.mesh.rotation.y = Math.PI;
    group.add(c.mesh); return c;
  });
  // 青い計測マット
  const mat = new THREE.Mesh(new THREE.BoxGeometry(roadW - 2, 0.03, 2.4), new THREE.MeshLambertMaterial({ color: 0x1f5fbf }));
  mat.position.set(0, 0.015, -1.2); mat.receiveShadow = true; group.add(mat);
  // 白いバリケード（道の両端、ゲートの前後 45m）とコーン
  const fenceG = new THREE.BoxGeometry(0.06, 1.05, 2.0); fenceG.translate(0, 0.58, 0);
  const fenceM = new THREE.MeshLambertMaterial({ color: 0xf2f3f4 });
  const fenceN = Math.ceil(90 / 2.05) * 2;
  const fence = new THREE.InstancedMesh(fenceG, fenceM, fenceN);
  const m4 = new THREE.Matrix4(); let n = 0;
  const half = roadW / 2 + 0.8;
  for (const sx of [-1, 1]) for (let z = -45; z < 45 && n < fenceN; z += 2.05) { m4.makeTranslation(sx * half, 0, z + 1); fence.setMatrixAt(n++, m4); }
  fence.count = n; group.add(fence);
  const coneG = new THREE.ConeGeometry(0.22, 0.7, 10); coneG.translate(0, 0.35, 0);
  const coneG2 = new THREE.CylinderGeometry(0.12, 0.16, 0.16, 10); coneG2.translate(0, 0.38, 0);
  const orange = new THREE.MeshLambertMaterial({ color: 0xf26a1e }), whiteM = new THREE.MeshLambertMaterial({ color: 0xf4f4f2 });
  for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
    const x = sx * (pylonX - 2.0), z = -4 - k * 3;
    const c = new THREE.Mesh(coneG, orange); c.position.set(x, 0, z); group.add(c);
    const b = new THREE.Mesh(coneG2, whiteM); b.position.set(x, 0, z); group.add(b);
  }
  return { group, update: (t) => { for (const c of cl) c.set(t); } };
}

/** スターター台まわり（東京・2025 年の実写真から）：カラフルな幾何学ラッピングの台（前面中央に白パネル。
 *  スポンサーロゴは描かず色帯で埋める）、右隣（進行方向の先）の足場の小さい台、後ろの旗、
 *  後ろ側の観客ひな壇、先の大きな白い看板（都市ブランドのロゴは描かず無地）。
 *  原点は台の中心の地面。+x が都庁側（道と反対）、+z が進む向き。台の長さ約 11m・高さ約 3.6m は写真からの推定。
 *  上に立つ人の高さは STARTER_TOP、足場は SCAFFOLD_TOP、ひな壇の段は GRAND_ROWS */
export const STARTER_TOP = 3.6;
export const SCAFFOLD_TOP = 3.2;
export const GRAND_ROWS = [0.8, 1.55, 2.3, 3.05, 3.8]; // ひな壇の段の高さ（道側から）
function standFrontTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 1408; cv.height = 512;
  const g = cv.getContext('2d')!;
  mosaic(g, 1408, 512, 97, 88);
  // 前面中央の白いスポンサーパネル（ロゴの代わりに色帯と一般文字）
  g.fillStyle = '#f7f8f9'; g.fillRect(404, 36, 600, 440);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#16283f'; g.font = 'bold 54px "Helvetica Neue", Arial, sans-serif';
  g.fillText('TOKYO MARATHON 2026', 704, 110);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
    g.fillStyle = CONF[(r * 3 + k + 2) % CONF.length];
    g.fillRect(484 + k * 160, 180 + r * 92, 128, 56);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function makeStarterStand(): THREE.Group {
  const g = new THREE.Group();
  const rail = new THREE.MeshLambertMaterial({ color: 0xd8dcdf });
  const steel = new THREE.MeshLambertMaterial({ color: 0x8a9097 });
  const addRail = (cx: number, cz: number, w: number, d: number, top: number) => {
    for (const [x, z, bw, bd] of [[cx, cz + d / 2, w, 0.05], [cx, cz - d / 2, w, 0.05], [cx + w / 2, cz, 0.05, d], [cx - w / 2, cz, 0.05, d]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.05, bd), rail); b.position.set(x, top + 1.0, z); g.add(b);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.04, bd), rail); b2.position.set(x, top + 0.55, z); g.add(b2);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, 0.05), rail);
      p.position.set(cx + sx * w / 2, top + 0.5, cz + sz * d / 2); g.add(p);
    }
  };
  // 台本体：長さ 11m（道に沿う）、奥行き 4.2m、高さ STARTER_TOP（地面下へ少し埋める）
  const H = STARTER_TOP;
  const front = new THREE.MeshLambertMaterial({ map: standFrontTexture() });
  const wrap = new THREE.MeshLambertMaterial({ map: mosaicTexture(512, 448, 113, 88) });
  const deckM = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, H + 1, 11), [wrap, front, deckM, deckM, wrap, wrap]); // -x（道の方）が前面
  body.position.y = (H - 1) / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.1, 11.3), deckM);
  deck.position.y = H + 0.05; g.add(deck);
  addRail(0, 0, 4.5, 11.3, H + 0.1);
  // 足場の小さい台（台の先、z=+9.5）：脚と筋交い、上の台、前面下のモザイクとスピーカー
  {
    const cz = 9.5, top = SCAFFOLD_TOP;
    for (const sx of [-1.5, 1.5]) for (const sz of [-1.5, 1.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, top + 0.5, 0.09), steel);
      leg.position.set(sx, (top - 0.5) / 2, cz + sz); leg.castShadow = true; g.add(leg);
    }
    for (const sx of [-1.5, 1.5]) for (const sgn of [-1, 1]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4.4, 0.05), steel);
      brace.position.set(sx, top / 2, cz); brace.rotation.x = sgn * 0.72; g.add(brace);
    }
    const plat = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 3.4), deckM);
    plat.position.set(0, top + 0.05, cz); plat.castShadow = true; g.add(plat);
    addRail(0, cz, 3.4, 3.4, top + 0.1);
    const wrapPanel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 3.4), wrap);
    wrapPanel.position.set(-1.72, 0.85, cz); g.add(wrapPanel);
    const speaker = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.6), new THREE.MeshLambertMaterial({ color: 0x1c1e22 }));
    speaker.position.set(-1.5, 2.2, cz); g.add(speaker);
  }
  // 旗：台の後ろ（都庁側）に数本。日の丸・濃紫（都旗らしき無地）・白（大会旗らしき無地）
  {
    const flagTex = (kind: number) => {
      const cv = document.createElement('canvas'); cv.width = 192; cv.height = 128;
      const c = cv.getContext('2d')!;
      if (kind === 0) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 192, 128); c.fillStyle = '#bc002d'; c.beginPath(); c.arc(96, 64, 30, 0, Math.PI * 2); c.fill(); }
      else if (kind === 1) { c.fillStyle = '#2a1a4a'; c.fillRect(0, 0, 192, 128); }
      else { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 192, 128); CONF.forEach((col, k) => { c.fillStyle = col; c.fillRect(0, 96 + k * 4, 192, 4); }); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    [2, 1, 0, 2].forEach((kind, k) => {
      const z = -4.5 + k * 3, x = 2.7;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 7.5, 6), steel);
      pole.position.set(x, 3.25, z); g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0),
        new THREE.MeshLambertMaterial({ map: flagTex(kind), side: THREE.DoubleSide }));
      flag.rotation.y = -Math.PI / 2; // 道の方を向く
      flag.position.set(x, 6.4, z + 0.78); g.add(flag);
    });
  }
  // 観客ひな壇：台の後ろ側（z=-13 中心、長さ 14m）。段は都庁側へ上がる
  {
    const seatM = new THREE.MeshLambertMaterial({ color: 0xb9bec6 });
    GRAND_ROWS.forEach((top, r) => {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(1.0, top + 0.5, 14), seatM);
      tier.position.set(-1.6 + r * 0.95, (top - 0.5) / 2, -13);
      tier.castShadow = true; tier.receiveShadow = true; g.add(tier);
    });
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 14), rail);
    back.position.set(2.75, GRAND_ROWS[GRAND_ROWS.length - 1] + 0.5, -13); g.add(back);
  }
  // 大きな白い看板：足場の先、建物の前に立つ無地のパネル（都市ブランドのロゴは描かない）
  {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.25, 7, 9),
      new THREE.MeshLambertMaterial({ color: 0xf4f6f7 }));
    sign.position.set(2.2, 6.2, 18); sign.castShadow = true; g.add(sign);
    for (const dz of [-3.4, 3.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.2, 0.18), steel);
      leg.position.set(2.2, 1.1, 18 + dz); g.add(leg);
    }
  }
  return g;
}
