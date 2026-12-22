// 事故の割合を測る（指示書 4・9 章）：いろいろな人がいろいろな季節・天気で歩き、救助が要る事故の原因を数える。
// 使い方：npx tsx scripts/accidents.mts <人数> <種のはじめ> [見本を出す]
import { readFileSync } from 'node:fs';
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain } from '../src/sim/terrain.ts';
import { runPerson, CAUSES } from '../tests/crowdrun.ts';

const n = +(process.argv[2] ?? 20), from = +(process.argv[3] ?? 1), show = !!process.argv[4];
const D = new URL('../public/data/alps/', import.meta.url);
const base = buildTerrain(decodeCore(JSON.parse(readFileSync(new URL('core.json', D), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', D)))), 'summer');
const count: Record<string, number> = {};
const t0 = Date.now();
let slips = 0, slides = 0;
for (let i = 0; i < n; i++) {
  const r = runPerson(base, from + i);
  slips += r.slips; slides += r.slides;
  count[r.cause] = (count[r.cause] ?? 0) + 1;
  if (show || r.cause !== 'ok') console.log(from + i, r.cause, r.course, r.season, r.kind, `${r.day}日目 ${r.clock.toFixed(1)}`, `hp${r.hp.toFixed(0)}`, r.weather, `転${r.slips}滑${r.slides}[${r.at.trim()}]`, r.note);
}
console.log('#', JSON.stringify({ n, slips, slides, ...Object.fromEntries(Object.keys(CAUSES).map((k) => [k, count[k] ?? 0])), sec: Math.round((Date.now() - t0) / 1000) }));
