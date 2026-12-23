// 槍ヶ岳山荘の本館の大きさ・まわりの地面・石段を、いまのゲームの計算どおりに書き出す（yari_sanso.py の入力）。
//   npx tsx scripts/blender/hut-dims.mts <出力.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeCore } from '../../src/sim/data.ts';
import { buildTerrain, heightAt, trailDistAt } from '../../src/sim/terrain.ts';
import { stairPlan } from '../../src/render/huts.ts';

const D = new URL('../../public/data/alps/', import.meta.url);
const t = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const h = t.huts.find((q) => q.name === '槍ヶ岳山荘' && q.block?.def.main)!;
const cs = Math.cos(h.rot), sn = Math.sin(h.rot), f = h.block!.front;
const world = (u: number, v: number): [number, number] => [h.x + u * cs + v * sn, h.z - u * sn + v * cs];
const at = (a: number, b: number): [number, number] => (f[0] ? world(a, b) : world(b, a));
const ground = Array.from({ length: 29 }, (_, j) => Array.from({ length: 25 }, (_, i) => +(heightAt(t, ...world(i - 12, j - 14)) - h.floor).toFixed(2)));
const stairs = stairPlan(f[0] || f[1], (f[0] ? h.hw : h.hd) * 2, 0, 0, h.floor, (a, b) => heightAt(t, ...at(a, b)), (a, b) => trailDistAt(t, ...at(a, b)))
  .map((s) => ({ ...s, top: s.top - h.floor, bot: s.bot - h.floor }));
writeFileSync(process.argv[2], JSON.stringify({ hw: h.hw, hd: h.hd, floor: h.floor, front: f, ground, stairs }));
