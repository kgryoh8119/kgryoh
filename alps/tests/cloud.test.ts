// 記録をアカウントに保存して別の端末で続ける（claude.ai の db を、まねた入れ物で確かめる）
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createCloud, markLocalChanged, type Remote } from '../src/ui/cloud.ts';
import { exportCode, readCode } from '../src/ui/backup.ts';
import { emptySave } from '../src/sim/chara.ts';

const mem = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(), key: () => null, length: 0,
};
const et = new EventTarget();
g.addEventListener = et.addEventListener.bind(et);
g.dispatchEvent = et.dispatchEvent.bind(et);

type Body = Record<string, unknown>;
/** まねた db：1 つの文書と、その購読 */
function fakeDb(o: { reject?: string } = {}) {
  const st = { body: undefined as Body | undefined, writes: 0, paths: [] as string[] };
  const subs: ((s: unknown) => void)[] = [];
  const snap = (cache: boolean) => ({ exists: !!st.body, data: () => st.body, metadata: { fromCache: cache, hasPendingWrites: false } });
  const db = {
    doc(path: string) {
      st.paths.push(path);
      return {
        async set(b: Body) {
          if (o.reject) throw { code: o.reject };
          st.writes++;
          st.body = structuredClone(b);
          queueMicrotask(() => subs.forEach((f) => f(snap(false))));
        },
        onSnapshot(next: (s: unknown) => void) { subs.push(next); return () => {}; },
      };
    },
  };
  return {
    st, db,
    /** アカウントの記録が届く（cache：端末に残っていた写し） */
    deliver: (cache = false) => subs.forEach((f) => f(snap(cache))),
    /** 別の端末が保存した */
    other: (b: Body) => { st.body = b; subs.forEach((f) => f(snap(false))); },
  };
}
const withRuntime = (db: unknown, id: string | null = 'u1') => {
  g.claude = { use: async (n: string) => (n === 'db' ? db : n === 'user' ? { id: async () => id } : null) };
};
const saveWith = (trips: number, money: number) => {
  const sv = { ...emptySave(), career: { ...(emptySave() as { career?: object }).career, xp: trips * 100, trips } as never };
  sv.charas.salaryman = { money, points: 0, up: {}, owned: [], clears: 0, trips };
  mem.set('alps-save-v1', JSON.stringify(sv));
};
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe('アカウントに保存', () => {
  beforeEach(() => { mem.clear(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); delete g.claude; });

  it('claude.ai の外では使わない（何も書かない）', async () => {
    const c = createCloud({ onRemote: () => {}, onStatus: () => {} });
    await flush();
    expect(c.status()).toBe('off');
  });

  it('はじめて：この端末に記録があれば、自分だけの場所に保存する。端末の写し（cache）だけでは決めない', async () => {
    saveWith(3, 5000);
    const f = fakeDb();
    withRuntime(f.db);
    const c = createCloud({ onRemote: () => {}, onStatus: () => {} });
    await flush();
    expect(f.st.paths).toEqual(['data/users/u1/save']);
    f.deliver(true);
    await flush();
    expect(f.st.writes).toBe(0);
    f.deliver(false);
    await flush();
    expect(f.st.writes).toBe(1);
    const r = readCode(f.st.body!.code as string);
    expect(r.ok && r.save.charas.salaryman.money).toBe(5000);
    expect(f.st.body!.summary).toContain('山行 3 回');
    expect(c.status()).toBe('ready');
    expect(c.lastAt()).toBe(f.st.body!.at);
  });

  it('記録が続けて変わっても、少し待って 1 回だけ書く', async () => {
    saveWith(1, 100);
    const f = fakeDb();
    withRuntime(f.db);
    createCloud({ onRemote: () => {}, onStatus: () => {} });
    await flush();
    f.deliver();
    await flush();
    expect(f.st.writes).toBe(1);
    saveWith(2, 200); markLocalChanged();
    saveWith(3, 300); markLocalChanged();
    vi.advanceTimersByTime(1000);
    await flush();
    expect(f.st.writes).toBe(1);
    vi.advanceTimersByTime(5000);
    await flush();
    expect(f.st.writes).toBe(2);
    const r = readCode(f.st.body!.code as string);
    expect(r.ok && r.save.charas.salaryman.money).toBe(300);
  });

  it('別の端末の新しい記録：勝手に置き換えず聞く。読み込むと、この端末の記録がそれになる', async () => {
    // 別の端末の記録
    saveWith(9, 99999);
    const code = exportCode();
    mem.clear();
    saveWith(1, 10);
    const f = fakeDb();
    f.st.body = { v: 1, at: Date.now() + 1000, code, summary: '山行 9 回' };
    withRuntime(f.db);
    let asked: Remote | null = null;
    const c = createCloud({ onRemote: (r) => { asked = r; }, onStatus: () => {} });
    await flush();
    f.deliver();
    await flush();
    expect(asked).not.toBeNull();
    expect(asked!.summary).toBe('山行 9 回');
    // 聞いているあいだは、こちらの記録で上書きしない
    markLocalChanged();
    vi.advanceTimersByTime(10000);
    await flush();
    expect(f.st.writes).toBe(0);
    expect(c.takeRemote()).toBe(true);
    const r = readCode(exportCode());
    expect(r.ok && r.save.charas.salaryman.money).toBe(99999);
  });

  it('「この端末の記録を使う」なら、アカウントの記録をこちらで上書きする', async () => {
    saveWith(9, 99999);
    const code = exportCode();
    mem.clear();
    saveWith(2, 22);
    const f = fakeDb();
    f.st.body = { v: 1, at: Date.now() + 1000, code, summary: '' };
    withRuntime(f.db);
    let asked: Remote | null = null;
    const c = createCloud({ onRemote: (r) => { asked = r; }, onStatus: () => {} });
    await flush();
    f.deliver();
    await flush();
    expect(asked).not.toBeNull();
    c.keepLocal();
    await flush();
    expect(asked).toBeNull();
    expect(f.st.writes).toBe(1);
    const r = readCode(f.st.body!.code as string);
    expect(r.ok && r.save.charas.salaryman.money).toBe(22);
  });

  it('自分で書いた記録が戻ってきても聞かない。開いているあいだに別の端末が保存したら聞く', async () => {
    saveWith(1, 1);
    const f = fakeDb();
    withRuntime(f.db);
    const asks: (Remote | null)[] = [];
    createCloud({ onRemote: (r) => asks.push(r), onStatus: () => {} });
    await flush();
    f.deliver();
    await flush();
    expect(f.st.writes).toBe(1);
    expect(asks.length).toBe(0);
    saveWith(5, 5);
    f.other({ v: 1, at: (f.st.body!.at as number) + 5000, code: exportCode(), summary: '別の端末' });
    await flush();
    expect(asks.length).toBe(1);
  });

  it('書けない共有のしかた（見るだけ）なら、そう伝えて止まる', async () => {
    saveWith(1, 1);
    const f = fakeDb({ reject: 'invalid_argument' });
    withRuntime(f.db);
    const c = createCloud({ onRemote: () => {}, onStatus: () => {} });
    await flush();
    f.deliver();
    await flush();
    expect(c.status()).toBe('readonly');
  });

  it('サインインしていない（id がない）なら使わない', async () => {
    withRuntime(fakeDb().db, null);
    const c = createCloud({ onRemote: () => {}, onStatus: () => {} });
    await flush();
    expect(c.status()).toBe('off');
  });
});
