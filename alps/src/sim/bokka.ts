// ボッカ（歩荷）の練習：林道の終点に置いてある水を、余裕のある登山者が鍋割山荘まで運ぶ。
// 重さは carriedKg に足され、息・汗・転びやすさにそのまま効く
import { courseById } from './mountains.ts';
import { placeByName } from './terrain.ts';
import type { GameState } from './state.ts';

export function stepBokka(s: GameState, say: (s: GameState, text: string, level: 'info' | 'good', hold?: number) => void) {
  if (!s.courseId || s.bokkaDone) return;
  const b = courseById(s.courseId)?.bokka;
  if (!b) return;
  const q = placeByName(s.terrain, s.bokkaKg ? b.to : b.from);
  if (!q || Math.hypot(q.x - s.player.x, q.z - s.player.z) > 35) return;
  if (!s.bokkaKg) {
    s.bokkaKg = b.kg;
    say(s, `小屋へ届ける水（${b.kg} kg）を背負った。重くなると息が上がりやすく、ふらつきやすい。歩幅を小さく`, 'info', 3);
  } else {
    s.bokkaKg = 0;
    s.bokkaDone = true;
    say(s, `運んできた水（${b.kg} kg）を小屋に届けた。荷が軽くなった`, 'good', 3);
  }
}
