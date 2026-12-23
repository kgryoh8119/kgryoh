// Blender で書き出した .glb を、ゲーム用に小さくする（座標を整数に丸め、meshopt で圧縮する）。
//   node pack.mjs <入力.glb> <出力.glb>    （@gltf-transform/core・extensions・functions と meshoptimizer が要る。scripts/mixamo と同じ）
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(process.argv[2]);
await doc.transform(weld(), dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeTexcoord: 12 }));
await io.write(process.argv[3], doc);
