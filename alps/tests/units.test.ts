// 英語の画面の単位の切り替え（メートル法 ⇔ フィート・マイル）
import { describe, it, expect } from 'vitest';
import { toUS } from '../src/i18n/units.ts';
import EN from '../src/i18n/en.json';

describe('フィート・マイルでの表示', () => {
  it('標高・距離・風・重さ・気温を書きかえる', () => {
    expect(toUS('3180 m · 9.3 km')).toBe('10,433 ft · 5.8 mi');
    expect(toUS('2,000–2,500 m')).toBe('6,562–8,202 ft');
    expect(toUS('feels −25°C · wind 5 m/s')).toBe('feels −13°F · wind 11 mph');
    expect(toUS('↑1,234 m ↓300 m')).toBe('↑4,049 ft ↓984 ft');
    expect(toUS('14.2 kg')).toBe('31 lb');
    expect(toUS('0℃')).toBe('32°F');
  });
  it('温度の差には 32 を足さない', () => {
    expect(toUS('it will drop about 6°C.')).toBe('it will drop about 11°F.');
  });
  it('分・面積・もう直した文は変えない', () => {
    for (const q of ['30 min', '3 h 20 min', '1.5 m²', '10,433 ft · 5.8 mi', 'Mt. 5', '2.5 L']) expect(toUS(q)).toBe(q);
  });
  it('英語の文をぜんぶ直しても、二度目は変わらず、メートル法の単位が残らない', () => {
    for (const v of Object.values(EN as Record<string, string>)) {
      const q = v.replace(/\{\d(?::\w+)?\}/g, ' 12'), t = toUS(q);
      expect(toUS(t)).toBe(t);
      expect(t, q).not.toMatch(/\d ?(?:km|m|kg|m\/s|°C)(?![A-Za-z0-9²³/-])/);
    }
  });
});
