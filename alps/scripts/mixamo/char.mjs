// mixamo のキャラ（FBX2glTF で GLB にしたもの）を、ゲーム用の軽い GLB に作り直す
// ・骨の名前の頭（mixamorig: など）を取る
// ・頭のてっぺんの骨が Xbot と同じ高さ（1.775）になるよう全体を縮める
// ・部品を 1 つにまとめ、色の画像を 1024 四方 1 枚に詰め直す（髪など透ける物だけ別の材質）
// ・部品の種類（肌・上着・ズボン・靴・髪・目）を頂点ごとに _PART に入れる
// 使い方：node scripts/mixamo/char.mjs <FBX2glTF で作った GLB> <名前>.glb <寸法を書き出す .json>
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize, meshopt, reorder, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { mat4 } from 'gl-matrix';
const invert = mat4.invert;
import sharp from 'sharp';
import crypto from 'node:crypto';

const [, , src, dst, metaOut] = process.argv;
const TOP = 1.775;
const ATLAS = 1024;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
const root = doc.getRoot();
const bare = (n) => n.replace(/^.*:/, '');

// ---- 骨
// 腰より下の節点を全部、骨の組にする（部品ごとの組はその一部）
const hipsNode = root.listNodes().find((n2) => bare(n2.getName()) === 'Hips');
const joints = [];
(function walk(n2) { joints.push(n2); for (const c of n2.listChildren()) walk(c); })(hipsNode);
const jw = (name) => { const j = joints.find((k) => bare(k.getName()) === name); return j ? j.getWorldMatrix() : null; };
const top = jw('HeadTop_End') ?? jw('Head');
const s = TOP / top[13];

// ---- 部品の種類
function partOf(meshName, matName) {
  const t = `${meshName} ${matName}`.toLowerCase();
  if (/lash|eye(?!brow)|cornea|teeth|tongue/.test(t)) return 5;
  if (/hair|beard|brow|mustache|moustache|bang|fur/.test(t)) return 4;
  if (/shoe|boot|sneaker|sandal|feet|foot/.test(t)) return 3;
  if (/bottom|pant|jean|short|skirt|trouser|legging/.test(t)) return 2;
  if (/top|shirt|jacket|hood|coat|vest|sweat|sweater|blouse|suit|uniform|scarf|dress/.test(t)) return 1;
  if (/body|skin|head|face|hand|arm/.test(t)) return 0;
  return 6;
}

// ---- 部品を集める
const prims = [];
for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const skin = node.getSkin();
  const remap = skin ? skin.listJoints().map((j) => joints.indexOf(j)) : null;
  if (remap && remap.some((i) => i < 0)) throw new Error('骨が全身の組にない: ' + node.getName());
  for (const p of mesh.listPrimitives()) {
    if (p.getMode() !== 4) continue;
    const mat = p.getMaterial();
    // まつげは遠目には見えないので省く
    if (/lash/i.test(`${mesh.getName()} ${mat?.getName() ?? ''}`)) continue;
    prims.push({ node, p, mat, remap, part: partOf(mesh.getName(), mat?.getName() ?? '') });
  }
}

// ---- 色の画像（同じ画像はまとめる）
const keyOf = new Map();
const byKey = new Map();
for (const m of [...new Set(prims.map((q) => q.mat))]) {
  const tex = m?.getBaseColorTexture();
  const f = m?.getBaseColorFactor() ?? [1, 1, 1, 1];
  const img = tex ? Buffer.from(tex.getImage()) : null;
  const key = (img ? crypto.createHash('md5').update(img).digest('hex') : 'c') + f.slice(0, 3).map((v) => v.toFixed(3)).join(',');
  keyOf.set(m, key);
  if (!byKey.has(key)) {
    let w = 32, h = 32, transp = 0;
    if (img) {
      const meta = await sharp(img).metadata();
      w = meta.width; h = meta.height;
      if (meta.hasAlpha) {
        const { data } = await sharp(img).resize(256, 256, { fit: 'fill' }).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
        let low = 0;
        for (let i = 0; i < data.length; i++) if (data[i] < 128) low++;
        transp = low / data.length;
      }
    }
    byKey.set(key, { key, img, w, h, f, transp, alpha: false, mats: [], pri: 9, area: w * h });
  }
  const it = byKey.get(key);
  it.mats.push(m);
  // 透ける材質（髪・目や口の上乗せなど）
  if (m && m.getAlphaMode() !== 'OPAQUE' && it.transp > 0.01) it.alpha = true;
  it.pri = Math.min(it.pri, ...prims.filter((q) => q.mat === m).map((q) => [0, 1, 2, 4, 3, 6, 5][q.part]));
}
const info = [...byKey.values()];
// 画像のうち実際に使っている範囲（切り出してから縮める）
const wrap = (v) => { if (v < -0.001 || v > 1.001) v -= Math.floor(v); return Math.min(1, Math.max(0, v)); };
for (const it of info) {
  let u0 = 1, v0 = 1, u1 = 0, v1 = 0;
  const e = [];
  for (const q of prims) {
    if (!it.mats.includes(q.mat)) continue;
    const uv = q.p.getAttribute('TEXCOORD_0');
    if (!uv) continue;
    for (let i = 0; i < uv.getCount(); i++) { uv.getElement(i, e); const u = wrap(e[0]), v = wrap(e[1]); u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); }
  }
  if (u1 <= u0 || v1 <= v0) { u0 = 0; v0 = 0; u1 = 1; v1 = 1; }
  // 少し余白
  const m = 0.01;
  u0 = Math.max(0, u0 - m); v0 = Math.max(0, v0 - m); u1 = Math.min(1, u1 + m); v1 = Math.min(1, v1 + m);
  // 画素にそろえる
  const px0 = Math.floor(u0 * it.w), py0 = Math.floor(v0 * it.h), px1 = Math.ceil(u1 * it.w), py1 = Math.ceil(v1 * it.h);
  it.crop = { left: px0, top: py0, width: Math.max(1, px1 - px0), height: Math.max(1, py1 - py0) };
  it.uv = [px0 / it.w, py0 / it.h, px1 / it.w, py1 / it.h];
  it.area = it.crop.width * it.crop.height;
}
const infoOf = (m) => byKey.get(keyOf.get(m));
const isAlpha = (q) => infoOf(q.mat).alpha && q.mat && q.mat.getAlphaMode() !== 'OPAQUE';
info.sort((a, b) => a.pri - b.pri || b.area - a.area);
const n = info.length;
// 置き場所 [x, y, 幅, 高さ]（大事な物から大きく）
let slots;
const useCount = (it) => new Set(prims.filter((q) => it.mats.includes(q.mat) && q.part !== 5).map((q) => q.part)).size;
const dominant = n > 1 && (useCount(info[0]) >= 2 || info.slice(1).every((it) => it.area * 8 <= info[0].area || it.alpha));
if (n === 1) slots = [[0, 0, ATLAS, ATLAS]];
else if (dominant) {
  // 全身 1 枚の作り：その画像に上の 3/4、残りを下の帯に並べる
  const k = n - 1, w = Math.min(256, ATLAS / k);
  slots = [[0, 0, ATLAS, 768], ...info.slice(1).map((_, i) => [i * w, 768, w, Math.min(256, w)])];
} else {
  let sizes;
  if (n <= 4) sizes = info.map(() => 512);
  else if (n <= 7) sizes = info.map((_, i) => (i < 3 ? 512 : 256));
  else if (n <= 10) sizes = info.map((_, i) => (i < 2 ? 512 : 256));
  else if (n <= 13) sizes = info.map((_, i) => (i < 1 ? 512 : 256));
  else if (n <= 16) sizes = info.map(() => 256);
  else sizes = info.map((_, i) => (i < 8 ? 256 : 128));
  // 四分木で置き場所を決める
  const free = [[0, 0, ATLAS]];
  slots = sizes.map((sz) => {
    free.sort((a, b) => a[2] - b[2]);
    const k = free.findIndex((f) => f[2] >= sz);
    if (k < 0) throw new Error('入りきらない');
    let [x, y, fs2] = free.splice(k, 1)[0];
    while (fs2 > sz) { fs2 /= 2; free.push([x + fs2, y, fs2], [x, y + fs2, fs2], [x + fs2, y + fs2, fs2]); }
    return [x, y, sz, sz];
  });
}
const PAD = 4;
const comps = [];
for (let i = 0; i < n; i++) {
  const it = info[i], [x, y, sw, sh] = slots[i];
  it.slot = slots[i];
  let buf;
  if (it.img) {
    let im = sharp(it.img);
    if (it.crop.width < it.w || it.crop.height < it.h) im = sharp(await im.extract(it.crop).toBuffer());
    im = im.resize(sw - PAD * 2, sh - PAD * 2, { fit: 'fill' });
    if (!it.alpha) im = im.removeAlpha();
    im = im.ensureAlpha().extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, extendWith: 'copy' });
    const { data } = await im.raw().toBuffer({ resolveWithObject: true });
    for (let q = 0; q < data.length; q += 4) { data[q] *= it.f[0]; data[q + 1] *= it.f[1]; data[q + 2] *= it.f[2]; }
    if (it.alpha) {
      // 透けている所の色は、見えている所の平均色にする（縁が白くならないように）
      let r = 0, g = 0, b = 0, c = 0;
      for (let q = 0; q < data.length; q += 4) if (data[q + 3] > 128) { r += data[q]; g += data[q + 1]; b += data[q + 2]; c++; }
      c = Math.max(1, c);
      for (let q = 0; q < data.length; q += 4) if (data[q + 3] < 24) { data[q] = r / c; data[q + 1] = g / c; data[q + 2] = b / c; }
    }
    buf = data;
  } else {
    buf = Buffer.alloc(sw * sh * 4);
    for (let q = 0; q < buf.length; q += 4) { buf[q] = it.f[0] * 255; buf[q + 1] = it.f[1] * 255; buf[q + 2] = it.f[2] * 255; buf[q + 3] = 255; }
  }
  comps.push({ buf, x, y, sw, sh });
}
// 画素をそのまま写す（透明度も保つ）
const px = Buffer.alloc(ATLAS * ATLAS * 4, 0);
for (let i = 0; i < px.length; i += 4) { px[i] = 120; px[i + 1] = 120; px[i + 2] = 120; px[i + 3] = 255; }
for (const c of comps) for (let yy = 0; yy < c.sh; yy++) c.buf.copy(px, ((c.y + yy) * ATLAS + c.x) * 4, yy * c.sw * 4, (yy + 1) * c.sw * 4);
const atlas = await sharp(px, { raw: { width: ATLAS, height: ATLAS, channels: 4 } }).webp({ quality: 86, alphaQuality: 90, effort: 6, exact: true }).toBuffer();

// ---- 新しい文書
const out = new Document();
const buffer = out.createBuffer();
out.createExtension(EXTTextureWebP).setRequired(true);
const scene = out.createScene('Scene');
const charRoot = out.createNode('Character');
scene.addChild(charRoot);
// 骨を写す（位置だけ縮める）
const map = new Map();
function copy(src, parent) {
  const t = src.getTranslation();
  const d = out.createNode(bare(src.getName())).setTranslation([t[0] * s, t[1] * s, t[2] * s]).setRotation(src.getRotation()).setScale(src.getScale());
  map.set(src, d);
  parent.addChild(d);
  for (const c of src.listChildren()) copy(c, d);
}
const hipsSrc = hipsNode;
// 腰より上の親（RootNode など）の変換をまとめて腰に入れる
const pw = hipsSrc.getParentNode() ? hipsSrc.getParentNode().getWorldMatrix() : null;
copy(hipsSrc, charRoot);
if (pw && pw.some((v, i) => Math.abs(v - [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1][i]) > 1e-6)) {
  console.warn('腰の親に変換あり（無視して続ける）');
}
// 足の裏を地面に
let minY = Infinity;
for (const q of prims) { const a = q.p.getAttribute('POSITION'); minY = Math.min(minY, a.getMin([])[1] * s); }
const dy = Math.abs(minY) > 0.005 ? -minY : 0;
const hipsDst = map.get(hipsSrc);
{ const t = hipsDst.getTranslation(); hipsDst.setTranslation([t[0], t[1] + dy, t[2]]); }
// 逆バインド行列は作り直す（元の姿勢＝静止姿勢を確かめてある）
const newJoints = joints.map((j) => map.get(j));
const ibm = new Float32Array(newJoints.length * 16);
newJoints.forEach((j, i) => { const m = invert([], j.getWorldMatrix()); ibm.set(m, i * 16); });
const skin = out.createSkin('Skin').setSkeleton(hipsDst);
for (const j of newJoints) skin.addJoint(j);
skin.setInverseBindMatrices(out.createAccessor('IBM').setType('MAT4').setArray(ibm).setBuffer(buffer));

// ---- 頂点をまとめる
const groups = [[], []]; // 0 不透明・1 透ける
for (const q of prims) groups[isAlpha(q) ? 1 : 0].push(q);
const tex = out.createTexture('atlas').setImage(new Uint8Array(atlas)).setMimeType('image/webp');
const mesh = out.createMesh('Body');
const stats = { verts: 0, tris: 0 };
for (let g = 0; g < 2; g++) {
  if (!groups[g].length) continue;
  const P = [], N = [], U = [], J = [], W = [], PT = [], I = [];
  let base = 0;
  for (const q of groups[g]) {
    const it = infoOf(q.mat);
    const [ox, oy, sw, sh] = it.slot;
    const pos = q.p.getAttribute('POSITION'), nor = q.p.getAttribute('NORMAL'), uv = q.p.getAttribute('TEXCOORD_0');
    const jn = q.p.getAttribute('JOINTS_0'), wt = q.p.getAttribute('WEIGHTS_0');
    const nm = q.node.getWorldMatrix();
    const ident = nm.every((v, i) => Math.abs(v - [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1][i]) < 1e-6);
    if (!ident) throw new Error('部品の節点に変換がある: ' + q.node.getName());
    const c = pos.getCount();
    const e = [];
    for (let i = 0; i < c; i++) {
      pos.getElement(i, e); P.push(e[0] * s, e[1] * s + dy, e[2] * s);
      if (nor) { nor.getElement(i, e); N.push(e[0], e[1], e[2]); } else N.push(0, 1, 0);
      if (uv) {
        uv.getElement(i, e);
        let u = wrap(e[0]), v = wrap(e[1]);
        u = Math.min(1, Math.max(0, (u - it.uv[0]) / (it.uv[2] - it.uv[0])));
        v = Math.min(1, Math.max(0, (v - it.uv[1]) / (it.uv[3] - it.uv[1])));
        U.push((ox + PAD + u * (sw - PAD * 2)) / ATLAS, (oy + PAD + v * (sh - PAD * 2)) / ATLAS);
      } else U.push((ox + sw / 2) / ATLAS, (oy + sh / 2) / ATLAS);
      if (jn && wt) {
        jn.getElement(i, e); const jj = e.map((k) => (q.remap ? q.remap[k] : k));
        wt.getElement(i, e); const ww = e.slice();
        const sum = ww.reduce((a, b) => a + b, 0) || 1;
        J.push(...jj.map((k) => Math.max(0, k))); W.push(...ww.map((v) => v / sum));
      } else {
        // 骨のない部品は頭にくっつける
        J.push(joints.findIndex((j) => bare(j.getName()) === 'Head'), 0, 0, 0); W.push(1, 0, 0, 0);
      }
      PT.push(q.part);
    }
    const idx = q.p.getIndices();
    if (idx) for (let i = 0; i < idx.getCount(); i++) I.push(idx.getScalar(i) + base);
    else for (let i = 0; i < c; i++) I.push(i + base);
    base += c;
  }
  stats.verts += base; stats.tris += I.length / 3;
  const acc = (type, arr) => out.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = out.createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(J)))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W)))
    .setAttribute('_PART', acc('SCALAR', new Uint8Array(PT)))
    .setIndices(acc('SCALAR', base > 65535 ? new Uint32Array(I) : new Uint16Array(I)));
  const mat = out.createMaterial(g ? 'hair' : 'body').setBaseColorTexture(tex).setRoughnessFactor(0.85).setMetallicFactor(0);
  if (g) mat.setAlphaMode('MASK').setAlphaCutoff(0.35).setDoubleSided(true);
  prim.setMaterial(mat);
  mesh.addPrimitive(prim);
}
const meshNode = out.createNode('BodyMesh').setMesh(mesh).setSkin(skin);
charRoot.addChild(meshNode);

await out.transform(dedup(), prune(), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(dst, out);
const wj = (name) => { const j = newJoints.find((k) => k.getName() === name); if (!j) return null; const m = j.getWorldMatrix(); return [+m[12].toFixed(4), +m[13].toFixed(4), +m[14].toFixed(4)]; };
const meta = {
  scale: +s.toFixed(5), dy: +dy.toFixed(4), verts: stats.verts, tris: stats.tris, mats: info.map((it) => `${it.mats.map((m) => m?.getName()).join('+')}:${it.slot[2]}x${it.slot[3]}${it.alpha ? 'a' : ''}`),
  parts: [...new Set(prims.map((q) => q.part))].sort(),
  bones: Object.fromEntries(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase'].map((k) => [k, wj(k)])),
  size: fs.statSync(dst).size,
};
if (metaOut) fs.writeFileSync(metaOut, JSON.stringify(meta));
console.log(JSON.stringify(meta));
