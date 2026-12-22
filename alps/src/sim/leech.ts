// 丹沢のヤマビル（指示書 16-4）。活動は 4〜11 月、6〜9 月に多く、雨の中と雨の後に活発。落ち葉の下など湿った所を好む（神奈川県のヤマビル対策）。
// 出会う率・気分の下がり方はゲームの値。病気の話や手当ての細かい医学的なことは書かない
import { chance } from './rng.ts';
import { say } from './log.ts';
import { groundAt, S } from './terrain.ts';
import type { GameState } from './state.ts';

/** 1 時間あたりの、吸いつかれる率 */
export function leechRate(o: { region: string; month: number; forest: boolean; y: number; rain: number; soak: number; repellent: boolean }): number {
  if (o.region !== 'tanzawa' || o.month < 4 || o.month > 11 || !o.forest || o.y > 1300) return 0;
  const season = o.month >= 6 && o.month <= 9 ? 1 : 0.35;
  return 0.12 * season * (1 + 3 * Math.max(o.rain > 0.3 ? 1 : 0, o.soak)) * (o.repellent ? 0.15 : 1);
}

/** 森の中か（道の上では、まわり 8 m に林があるか） */
const inForest = (s: GameState) => {
  const t = s.terrain, p = s.player, at = (dx: number, dz: number) => t.ground[Math.min(t.nz - 1, Math.max(0, Math.round((p.z + dz) / t.cell))) * t.nx + Math.min(t.nx - 1, Math.max(0, Math.round((p.x + dx) / t.cell)))];
  return groundAt(t, p.x, p.z).surf !== S.ROAD && [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].filter(([a, b]) => at(a, b) === S.FOREST).length >= 2;
};

export function stepLeech(s: GameState, dt: number) {
  if (s.terrain.region.id !== 'tanzawa' || s.sandbox || s.inside || s.player.mode !== 'walk' || !s.bugs) return;
  const L = s.leech;
  if (L.on > 0) {
    L.t += dt;
    s.player.mental = Math.max(0, s.player.mental - 4 * (dt / 3600));
    if (!L.told && L.t > 300) {
      L.told = true;
      say(s, '足もとにヤマビル。血を吸われている。止まって取り除こう（持ち物の「ヒルを取る」）', 'warn', 2);
    }
    return;
  }
  const rate = leechRate({ region: 'tanzawa', month: s.season.month, forest: inForest(s), y: s.player.y, rain: s.weather.now.rain, soak: s.soak, repellent: s.gear.n.leechspray > 0 });
  if (rate > 0 && chance(s.rng, 1 - Math.exp(-rate * (dt / 3600)))) { L.on = 1; L.t = 0; L.told = false; L.n++; }
}

/** 取り除いて手当てする */
export function removeLeech(s: GameState) {
  const L = s.leech;
  if (!L.on || !L.told) { say(s, '足もとを確かめた。ヤマビルは付いていない', 'info'); return; }
  L.on = 0;
  s.player.mental = Math.min(100, s.player.mental + 2);
  say(s, `${s.gear.n.leechspray > 0 ? '忌避剤をかけて' : '指でつまんで'}ヤマビルを取り、傷を水で洗って押さえた。森の湿った所では、ときどき足もとを見よう`, 'good', 2);
}
