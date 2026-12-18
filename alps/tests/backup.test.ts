import { describe, it, expect, beforeEach } from 'vitest';
import { exportCode, readCode, applyCode } from '../src/ui/backup.ts';
import { emptySave } from '../src/sim/chara.ts';

// node には localStorage がないので、簡単な代わりを置く
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
};

describe('記録の書き出し・読み込み', () => {
  beforeEach(() => mem.clear());
  it('書き出したコードを読み込むと、同じ記録に戻る（日本語・設定も）', () => {
    const sv = { ...emptySave(), clears: 3, last: 'salaryman', courses: { tsubakuro: 2 } };
    sv.charas.salaryman = { money: 12345, points: 2, up: {}, owned: [], clears: 3, trips: 5 };
    mem.set('alps-save-v1', JSON.stringify(sv));
    mem.set('alps-sound', 'low');
    mem.set('alps-labels', 'off');
    mem.set('alps-hints', JSON.stringify({ seen: ['walk', '山小屋'] }));
    const code = exportCode();
    expect(code.startsWith('ALPS-SAVE-1:')).toBe(true);
    mem.clear();
    mem.set('alps-fx', 'off');
    // 前後の空白や改行がついていても読める
    const r = readCode(`  \n${code}\n\n`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.save.charas.salaryman.money).toBe(12345);
    expect(applyCode(r.data)).toBe(true);
    expect(JSON.parse(mem.get('alps-save-v1')!).clears).toBe(3);
    expect(mem.get('alps-sound')).toBe('low');
    // 山の名前を隠す設定も引き継ぐ
    expect(mem.get('alps-labels')).toBe('off');
    expect(JSON.parse(mem.get('alps-hints')!).seen).toContain('山小屋');
    // 書き出しになかった設定は消して、元の状態にそろえる
    expect(mem.has('alps-fx')).toBe(false);
  });
  it('まちがったコード・途中で切れたコードは読み込まない', () => {
    mem.set('alps-save-v1', JSON.stringify(emptySave()));
    const code = exportCode();
    expect(readCode('hello').ok).toBe(false);
    expect(readCode(code.slice(0, code.length - 30)).ok).toBe(false);
  });
});
