// 遊ばれ方の計測（19-7）：同意した人の分だけ、撤退・救助・途中でやめた所を、この端末の中だけで数える
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as unknown as Record<string, unknown>).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(), key: () => null, length: 0,
};
import { decodeCore } from '../src/sim/data.ts';
import { buildTerrain, type Terrain } from '../src/sim/terrain.ts';
import { newGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/state.ts';
import { endKind, playRec, tally, turnedAt, type PlayRec } from '../src/sim/playcount.ts';
import { createPlays, TERMS } from '../src/ui/plays.ts';
import { exportCode } from '../src/ui/backup.ts';
import { emptySave } from '../src/sim/chara.ts';

const D = 'public/data/alps/';
let t: Terrain;
beforeAll(() => { t = buildTerrain(decodeCore(JSON.parse(readFileSync(D + 'core.json', 'utf8')), new Uint8Array(readFileSync(D + 'core.bin.gz'))), 'summer'); });
beforeEach(() => mem.clear());
const spot = (n: string) => t.places.find((q) => q.name === n)!;
const game = (): GameState => newGame({ terrain: t, season: 'summer', stops: ['上高地', '槍ヶ岳', '上高地'], targets: ['槍ヶ岳'], startHour: 6, seed: 3 } as unknown as Parameters<typeof newGame>[0]);
const rec = (o: Partial<PlayRec> = {}): PlayRec => ({ k: 'quit', region: 'alps', course: 'yari', x: 100, z: 200, h: 2500, place: '槍沢', d: 100, season: 'summer', ym: '2026-12', v: '', ...o });

describe('同意', () => {
  it('選ぶまで・断ったあとは、何も残さない', () => {
    const p = createPlays();
    expect(p.state()).toBe('unset');
    p.walking(() => rec()); p.ended(() => rec()); p.dropped();
    expect(mem.size).toBe(0);
    p.refuse();
    p.walking(() => rec()); p.ended(() => rec()); p.dropped();
    expect(p.state()).toBe('no'); expect(p.recs()).toEqual([]); expect([...mem.values()].join()).not.toContain('槍沢');
  });
  it('同意がなければ、いる所を調べもしない', () => {
    let n = 0; createPlays().ended(() => { n++; return rec(); }); expect(n).toBe(0);
  });
  it('同意してから数え、「数えない」にすると、数えた分も消える', () => {
    const p = createPlays(); p.agree(); p.ended(() => rec({ k: 'retreat' })); p.walking(() => rec());
    expect(p.recs()).toHaveLength(1); expect(mem.get('alps-plays')).toContain('open');
    p.refuse();
    expect(JSON.parse(mem.get('alps-plays')!)).toEqual({ terms: TERMS, yes: false, recs: [] });
  });
  it('説明の版が変わったら、前の同意は使わず、もう一度たずねる', () => {
    mem.set('alps-plays', JSON.stringify({ terms: TERMS - 1, yes: true, recs: [rec()] }));
    const p = createPlays(); expect(p.state()).toBe('unset'); p.ended(() => rec()); expect(p.recs()).toEqual([]);
  });
  it('壊れた記録があっても止まらない', () => { mem.set('alps-plays', '{'); expect(createPlays().state()).toBe('unset'); });
});

describe('数え方', () => {
  it('途中の山行は、続きを歩けば数えず、続きをやめたら「途中でやめた」に 1 回だけ数える', () => {
    const p = createPlays(); p.agree();
    p.walking(() => rec({ place: '横尾' })); p.walking(() => rec({ place: '槍沢' }));
    expect(p.recs()).toEqual([]);
    p.ended(() => null); p.dropped(); expect(p.recs()).toEqual([]); // 完登した
    p.walking(() => rec({ place: '槍沢' })); p.dropped(); p.dropped();
    expect(p.recs().map((r) => r.place)).toEqual(['槍沢']);
  });
  it('300 件までで、古い方から消える', () => {
    const p = createPlays(); p.agree(); for (let i = 0; i < 310; i++) p.ended(() => rec({ x: i * 100 }));
    expect(p.recs()).toHaveLength(300); expect(p.recs()[0].x).toBe(1000);
  });
  it('終わり方から種類を決める（完登・目標のない山歩きは数えない）', () => {
    const s = game(); s.player.mode = 'goal'; expect(endKind(s)).toBe('retreat');
    s.stats.summits.push('槍ヶ岳'); expect(endKind(s)).toBeNull();
    s.player.mode = 'rescued'; expect(endKind(s)).toBe('rescued'); s.player.mode = 'dead'; expect(endKind(s)).toBe('rescued');
    s.player.mode = 'goal'; s.targets = []; expect(endKind(s)).toBeNull();
  });
  it('撤退した所は、下山口ではなく、届かなかった山頂にいちばん近づいた所', () => {
    const s = game(), a = spot('上高地'), b = spot('横尾山荘') ?? spot('横尾'), y = spot('槍ヶ岳');
    s.trip.pts = [[a.x, a.z, 1505, 6], [b.x, b.z, 1620, 9], [a.x, a.z, 1505, 12]]; s.player.x = a.x; s.player.z = a.z;
    expect(Math.hypot(b.x - y.x, b.z - y.z)).toBeLessThan(Math.hypot(a.x - y.x, a.z - y.z));
    expect(turnedAt(s)).toEqual([b.x, b.z, 1620]);
    const r = playRec(s, 'retreat', 'yari', '2026-12', 'v1'); expect(r.place).toContain('横尾'); expect(r.x % 100).toBe(0); expect(r.h).toBe(1620);
  });
  it('地名ごとに、多い順でまとめる', () => {
    expect(tally([rec(), rec({ k: 'rescued' }), rec(), rec({ place: '横尾' })]).map((q) => [q.k, q.place, q.n])).toEqual([['quit', '槍沢', 2], ['rescued', '槍沢', 1], ['quit', '横尾', 1]]);
  });
});

describe('残すもの・送らないこと', () => {
  it('1 件に入るのは、説明に書いたものだけ', () => {
    expect(Object.keys(playRec(game(), 'quit', 'yari', '2026-12', 'v1')).sort()).toEqual(['course', 'd', 'h', 'k', 'place', 'region', 'season', 'v', 'x', 'ym', 'z']);
  });
  it('記録の書き出し・アカウントへの保存には入らない', () => {
    mem.set('alps-save-v1', JSON.stringify(emptySave())); const p = createPlays(); p.agree(); p.ended(() => rec({ place: 'しるし' }));
    const code = exportCode().split('\n').slice(1).join(''); expect(Buffer.from(code, 'base64').toString()).not.toMatch(/alps-plays|しるし/);
  });
  it('外へ送る処理が、計測にもゲームのほかの所にもない', () => {
    const files = ['sim', 'ui', 'render'].flatMap((d) => readdirSync(`src/${d}`).map((f) => `src/${d}/${f}`)).concat('src/main.ts').filter((f) => f.endsWith('.ts'));
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/sendBeacon|XMLHttpRequest|new WebSocket|method:\s*['"]POST/);
    expect(readFileSync('src/ui/plays.ts', 'utf8') + readFileSync('src/sim/playcount.ts', 'utf8')).not.toMatch(/fetch\(|claude|\.use\(/);
  });
});
