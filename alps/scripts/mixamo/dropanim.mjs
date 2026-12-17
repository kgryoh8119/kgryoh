// 使い方：node scripts/mixamo/dropanim.mjs anims.glb out.glb help look   （名前を挙げた動きを anims.glb から外す）
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [inp, out, ...drop] = process.argv.slice(2);
const doc = await io.read(inp);
for (const a of doc.getRoot().listAnimations()) if (drop.includes(a.getName())) a.dispose();
await doc.transform(prune());
console.log(doc.getRoot().listAnimations().map((a) => a.getName()).join(','));
await io.write(out, doc);
