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
