// mixamo の動き（骨だけの GLB）をまとめて 1 つの GLB にする
// ・骨の名前の頭を取る
// ・腰の移動だけ残し（大きさを Xbot の頭の高さにそろえる）、ほかの骨は回転だけ
// ・その場で繰り返す歩きは、1 周で腰がずれないように直す
// 使い方：node scripts/mixamo/anim.mjs <動きの GLB を入れたフォルダ> anims.glb   （ファイル名がそのまま動きの名前になる）
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const [, , dir, dst, refScale] = process.argv;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const bare = (n) => n.replace(/^.*:/, '');
const LOOPS = new Set(['walk', 'tired', 'up', 'down', 'careful', 'run', 'limp']);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.glb')).sort();

const out = new Document();
const buffer = out.createBuffer();
const scene = out.createScene('Scene');
const nodes = new Map();
let s = refScale ? +refScale : 0;

function copy(src, parent) {
  const t = src.getTranslation();
  const d = out.createNode(bare(src.getName())).setTranslation([t[0] * s, t[1] * s, t[2] * s]).setRotation(src.getRotation());
  nodes.set(d.getName(), d);
  if (parent) parent.addChild(d); else scene.addChild(d);
  for (const c of src.listChildren()) copy(c, d);
}

for (const f of files) {
  const key = path.basename(f, '.glb');
  const doc = await io.read(path.join(dir, f));
  const root = doc.getRoot();
  const hips = root.listNodes().find((n) => bare(n.getName()) === 'Hips');
  if (!nodes.size) {
    if (!s) {
      const top = root.listNodes().find((n) => bare(n.getName()) === 'HeadTop_End');
      s = 1.775 / top.getWorldMatrix()[13];
    }
    copy(hips, null);
  }
  for (const a of root.listAnimations()) {
    const na = out.createAnimation(key);
    let used = 0;
    for (const ch of a.listChannels()) {
      const tn = ch.getTargetNode();
      const name = bare(tn.getName());
      const p = ch.getTargetPath();
      const dn = nodes.get(name);
      if (!dn) continue;
      if (p === 'scale' || p === 'weights') continue;
      if (p === 'translation' && name !== 'Hips') continue;
      const sm = ch.getSampler();
      const inp = sm.getInput().getArray().slice();
      let outA = sm.getOutput().getArray().slice();
      if (p === 'translation') {
        for (let i = 0; i < outA.length; i++) outA[i] *= s;
        if (LOOPS.has(key)) {
          const n = inp.length, T = inp[n - 1] - inp[0];
          const d = [0, 1, 2].map((k) => outA[(n - 1) * 3 + k] - outA[k]);
          for (let i = 0; i < n; i++) { const t = (inp[i] - inp[0]) / T; for (let k = 0; k < 3; k++) outA[i * 3 + k] -= d[k] * t; }
          // 前後・左右の平均をゼロに（その場で歩く）
          for (const k of [0, 2]) { let m = 0; for (let i = 0; i < n; i++) m += outA[i * 3 + k]; m /= n; for (let i = 0; i < n; i++) outA[i * 3 + k] -= m; }
          console.log(key, 'drift', d.map((v) => v.toFixed(3)).join(','));
        }
      }
      const si = out.createAccessor().setType('SCALAR').setArray(new Float32Array(inp)).setBuffer(buffer);
      const so = out.createAccessor().setType(p === 'rotation' ? 'VEC4' : 'VEC3').setArray(new Float32Array(outA)).setBuffer(buffer);
      const sampler = out.createAnimationSampler().setInput(si).setOutput(so).setInterpolation(sm.getInterpolation());
      na.addSampler(sampler).addChannel(out.createAnimationChannel().setTargetNode(dn).setTargetPath(p).setSampler(sampler));
      used++;
    }
    const dur = a.listSamplers().reduce((m, x) => Math.max(m, x.getInput().getMax([])[0]), 0);
    console.log(key, 'channels', used, 'dur', dur.toFixed(2));
  }
}
await out.transform(resample({ tolerance: 2e-4 }), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(dst, out);
console.log('scale', s.toFixed(5), 'size', fs.statSync(dst).size);
