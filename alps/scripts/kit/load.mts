// 道具の下請け：山域のデータを読む
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { decodeCore, type CoreData } from '../../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../../src/sim/terrain.ts';
import type { SeasonId } from '../../src/sim/season.ts';

const dir = (id: string) => new URL(`../../public/data/${id}/`, import.meta.url);
export const core = (id: string): CoreData => decodeCore(JSON.parse(readFileSync(new URL('core.json', dir(id)), 'utf8')), new Uint8Array(readFileSync(new URL('core.bin.gz', dir(id)))));
export const terrain = (id: string, season: SeasonId = 'summer'): Terrain => buildTerrain(core(id), season);
export const dataMB = (id: string) => readdirSync(dir(id)).reduce((s, f) => s + statSync(new URL(f, dir(id))).size, 0) / 1e6;
/** 緯度・経度 → ゲームの x・z（m） */
export const xz = (m: { lonW: number; latN: number; mLon: number; mLat: number }, [lat, lon]: readonly [number, number, ...number[]]) => ({ x: (lon - m.lonW) * m.mLon, z: (m.latN - lat) * m.mLat });
