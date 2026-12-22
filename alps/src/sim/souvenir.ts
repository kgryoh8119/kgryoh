// 山小屋の売店のおみやげ。絵柄はすべてこのゲームのために描いたもの（render/souvenirart.ts）で、実在の小屋の品ではない。
// 小屋ごとに置いてある品が違い、買うと登山手帳の「おみやげ」に残る。

export type SouvenirKind = 'tenugui' | 'badge' | 'tshirt';
export interface Souvenir { id: string; kind: SouvenirKind; name: string; yen: number }

const S = (kind: SouvenirKind, yen: number, list: [string, string][]): Souvenir[] => list.map(([id, name]) => ({ id: `${kind}-${id}`, kind, name, yen }));

export const SOUVENIRS: Souvenir[] = [
  ...S('tenugui', 1200, [['ridge', '山なみの手ぬぐい'], ['raicho', 'ライチョウの手ぬぐい'], ['flower', 'お花畑の手ぬぐい'], ['stars', '星空の手ぬぐい'], ['clouds', '雲海の手ぬぐい'], ['trees', 'ダケカンバの手ぬぐい']]),
  ...S('badge', 500, [['peak', '尖った山のバッジ'], ['raicho', 'ライチョウのバッジ'], ['sunrise', 'ご来光のバッジ'], ['tent', 'テントのバッジ'], ['lamp', 'ランプのバッジ'], ['snow', '雪の結晶のバッジ'], ['mark', 'ペンキ印のバッジ'], ['boot', '登山靴のバッジ']]),
  ...S('tshirt', 3500, [['ridge', '稜線のTシャツ'], ['contour', '等高線のTシャツ'], ['bell', '熊鈴のTシャツ'], ['steps', '足あとのTシャツ']]),
];

export const KIND_LABEL: Record<SouvenirKind, string> = { tenugui: '手ぬぐい', badge: 'バッジ', tshirt: 'Tシャツ' };

/** 集めた品（id → 個数と、はじめて買った小屋） */
export type SouvenirSave = Record<string, { n: number; at: string }>;

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** その小屋に置いてある品：手ぬぐい 2・バッジ 3・Tシャツ 1（いつ行っても同じ） */
export function souvenirsAt(hut: string): Souvenir[] {
  const pick = (kind: SouvenirKind, n: number) => {
    const list = SOUVENIRS.filter((q) => q.kind === kind);
    return list.map((q) => ({ q, h: hash(`${hut}/${q.id}`) })).sort((a, b) => a.h - b.h).slice(0, n).map((o) => o.q);
  };
  return [...pick('tenugui', 2), ...pick('badge', 3), ...pick('tshirt', 1)];
}

export function addSouvenir(sv: SouvenirSave, id: string, at: string): boolean {
  if (!SOUVENIRS.some((q) => q.id === id)) return false;
  const first = !sv[id];
  if (first) sv[id] = { n: 1, at }; else sv[id].n++;
  return first;
}

/** 古い・こわれた保存データを直す */
export function normalizeSouvenirs(v: unknown): SouvenirSave {
  const out: SouvenirSave = {};
  if (v && typeof v === 'object') {
    for (const [id, o] of Object.entries(v as Record<string, { n?: unknown; at?: unknown }>)) {
      if (SOUVENIRS.some((q) => q.id === id) && o && Number(o.n) > 0) out[id] = { n: Math.min(9999, Math.floor(Number(o.n))), at: String(o.at ?? '').slice(0, 40) };
    }
  }
  return out;
}
