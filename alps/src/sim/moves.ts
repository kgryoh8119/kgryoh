// 「動き」のコレクション（11-2）：撮影モードで使える身ぶり。はじめから 3 つ、あとは勲章で覚える。
// 踊りはゲームのお遊び（実際の小槍はロープとガイドが要る）。振り付けはこのゲームのもの
import type { MedalId } from './career.ts';

export type MoveId = 'cheer' | 'wave' | 'bow' | 'banzai' | 'guts' | 'alpen';
export interface MoveDef { id: MoveId; name: string; icon: string; medal?: MedalId; how: string; note: string }

export const MOVES: MoveDef[] = [
  { id: 'cheer', name: 'よろこぶ', icon: '🙌', how: 'はじめから', note: '山頂に立つと、自然に出る。' },
  { id: 'wave', name: '手を振る', icon: '👋', how: 'はじめから', note: 'すれ違うときや、遠くの仲間に。' },
  { id: 'bow', name: 'おじぎ', icon: '🙇', how: 'はじめから', note: '道をゆずってもらったときに。' },
  { id: 'banzai', name: '万歳', icon: '🌅', medal: 'goraiko', how: '山頂や稜線、小屋の前で日の出を迎えて下山する', note: '両手を 3 回上げて、最後は上げたまま止まる。' },
  { id: 'guts', name: 'ガッツポーズ', icon: '✊', medal: 'kiretto', how: '大キレットを越えて下山する', note: 'こぶしを引く。' },
  { id: 'alpen', name: 'アルペン踊り', icon: '💃', medal: 'yari', how: '槍ヶ岳に登頂して下山する', note: '腰に手を当てて、足を交互に上げる。ゲームのお遊びです。歌に出てくる小槍は、実際にはロープとガイドが要ります。' },
];

export const learned = (medals: Partial<Record<MedalId, number>>): MoveDef[] => MOVES.filter((m) => !m.medal || !!medals[m.medal]);
