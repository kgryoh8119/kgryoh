// 山の表（regions/<id>/）の書きもらしと、つじつまの合わない所。check.mts から使う
import type { Item, Kit, KitHut, LL } from '../../src/sim/kit/format.ts';

type Base = Item;
/** 書きもらしとつじつまの合わない所。1 つ 1 行 */
export function faults(k: Kit): string[] {
  const out: string[] = [], ids = new Set<string>(), R = k.region, all: (Item | KitHut)[] = [...k.items, ...k.huts];
  const say = (id: string, m: string) => out.push(`${R.id} ${id}: ${m}`);
  const ll = (q: unknown) => Array.isArray(q) && q.length >= 2 && q[0] > 24 && q[0] < 46 && q[1] > 122 && q[1] < 146;
  for (const q of all) {
    if (!q.id) { say('?', 'id がない'); continue; }
    if (ids.has(q.id)) say(q.id, 'id が重なっている');
    ids.add(q.id);
    const p = q as Partial<Omit<Base, 'note'>> & { note?: unknown; place?: object; kind?: string };
    if (!p.name) say(q.id, '名前がない');
    if (!p.kind) say(q.id, '種類がない');
    for (const c of ['shape', 'place'] as const) if (p.sure?.[c] !== 'verified' && p.sure?.[c] !== 'estimated') say(q.id, `確かさ（${c === 'shape' ? '形' : '場所'}）がない`);
    if (!(p.errM! >= 0)) say(q.id, '誤差がない');
    if (!p.src?.length) say(q.id, '出どころがない');
    if (!p.note) say(q.id, '根拠の文がない');
    else if (typeof p.note === 'string' && !p.note.includes('推定') && (p.sure?.shape === 'estimated' || p.sure?.place === 'estimated')) say(q.id, '推定の所が、根拠の文に書かれていない');
  }
  for (const q of k.items) {
    const P = q.place as unknown as Record<string, unknown> | undefined, z = q.size as Base['size'] | undefined;
    if (typeof q.note === 'object') { const w = q.note.with, o = k.items.find((i) => i.id === w); if (!o || typeof o.note !== 'string') say(q.id, `根拠の「${w}」がない`); }
    if (!P) say(q.id, '場所がない');
    else {
      for (const c of ['at', 'a', 'b'] as const) if (c in P && !ll(P[c])) say(q.id, '場所の緯度・経度がおかしい');
      for (const c of ['ring', 'via'] as const) if (c in P && !(P[c] as unknown[]).every(ll)) say(q.id, '場所の緯度・経度がおかしい');
      if (typeof P.line === 'string' && !R.lines[P.line]) say(q.id, `道の線「${P.line}」が region の lines にない`);
    }
    if (!z || !Object.values(z).some((v) => v! > 0)) say(q.id, '大きさがない');
    if (q.season === undefined) say(q.id, '季節がない');
    else if (q.season !== 'all' && (Array.isArray(q.season) ? q.kind !== 'bridge' : ['bridge', 'way', 'chain', 'pond', 'rock', 'ropeway', 'plaza', 'station'].includes(q.kind))) say(q.id, 'この種類の物は、季節で出し入れできない（いつも出る）');
    if (q.kind === 'chain' && P && ll(P.a) && ll(P.b) && z?.L) {
      const [a, b] = [P.a, P.b] as LL[], d = Math.hypot((a[0] - b[0]) * 110950, (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
      if (Math.abs(d - z.L) > 2) say(q.id, `長さ ${z.L} m と、両端の間 ${d.toFixed(1)} m が合わない`);
    }
  }
  for (const h of k.huts) {
    if (!ll(h.at)) say(h.id, '場所の緯度・経度がおかしい');
    if (!h.blocks?.length || h.blocks.some((b) => !(b.L > 0 && b.W > 0 && b.az >= 0 && b.look))) say(h.id, '棟の大きさ・向き・形がない');
    if (!h.open || (typeof h.open === 'object' && !h.open.on?.length)) say(h.id, '開いている期間がない');
    if (h.kind === 'hut' && h.open === 'none') say(h.id, '泊まれる小屋なのに、開いている期間がない');
  }
  const n = { chain: 0, bridge: 0, way: 0, hut: k.huts.filter((h) => h.kind === 'hut').length };
  for (const q of k.items) if (q.kind === 'chain' || q.kind === 'bridge' || q.kind === 'way') n[q.kind]++;
  for (const c of ['chain', 'bridge', 'way', 'hut'] as const) if (n[c] !== R.counts?.[c]) say('counts', `${{ chain: '鎖', bridge: '橋', way: '道の区間', hut: '小屋' }[c]}が ${n[c]}。記録では ${R.counts?.[c]}`);
  if (!R.official?.length) say('official', '公表の標高がない');
  for (const q of R.official ?? []) if (!(q.alt > 0) || !q.src) say(q.name, '公表の標高か、その出どころがない');
  for (const v of k.views) if (!v.when.length || !v.look.length || !ll(v.from) || !ll(v.to)) say(v.id, '見る場所・時・見比べる所のどれかがない');
  return out;
}
