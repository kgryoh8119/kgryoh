// 記録をアカウントに保存して、別の端末で続ける（claude.ai のアーティファクトの db を使う）。
// ・保存先は「その人だけが読める場所」（data/users/<その人の id>/save）。作った人を含め、ほかの人は読めない
// ・記録が変わるたびに、少し待ってから 1 回だけ書く（同時に 2 回は書かない）
// ・起動したとき、別の端末で保存された新しい記録があれば、読み込むか聞く（勝手に置き換えない）
// ・claude.ai の外（ふつうのページ・テスト）では使えない。そのときは「記録の保存」の書き出しを使う
import { exportCode, readCode, applyCode, describe } from './backup.ts';

type Snap = { exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean; hasPendingWrites: boolean } };
type DbErr = { code?: string; message?: string };
type DocRef = {
  set(d: Record<string, unknown>): Promise<void>;
  onSnapshot(next: (s: Snap) => void, err?: (e: DbErr) => void): () => void;
};
type Db = { doc(path: string): DocRef };
type User = { id(): Promise<string | null> };
type ClaudeRt = { use?: (name: string) => Promise<unknown> };

/** この端末の記録が最後に変わった時刻（ミリ秒） */
const LOCAL_AT = 'alps-saved-at';
/** この端末が最後にアカウントの記録とそろえた時刻（アカウント側の at） */
const SYNC_AT = 'alps-cloud-at';
const DELAY = 4000;

export type CloudStatus = 'off' | 'connecting' | 'ready' | 'saving' | 'error' | 'readonly';
export interface Remote { code: string; at: number; summary: string; local: string | null }

const num = (k: string) => { try { return Number(localStorage.getItem(k) ?? 0) || 0; } catch { return 0; } };
const put = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* 保存できない */ } };

/** 記録が変わったことを知らせる（storeSave から呼ぶ） */
export function markLocalChanged() {
  put(LOCAL_AT, Date.now());
  try { globalThis.dispatchEvent?.(new Event('alps-saved')); } catch { /* 知らせられない */ }
}

export function createCloud(o: {
  /** 別の端末で保存された新しい記録が見つかった（null：もう聞かなくてよい） */
  onRemote: (r: Remote | null) => void;
  /** 状態が変わった */
  onStatus: () => void;
}) {
  let status: CloudStatus = 'connecting';
  let why = '';
  let ref: DocRef | null = null;
  let ready = false; // アカウントの記録を一度、確かに読めた
  let remote: Remote | null = null; // 聞いている途中の、別の端末の記録
  let writing = false, again = false, timer = 0;
  let lastPushed = 0;
  const setStatus = (s: CloudStatus, w = '') => { status = s; why = w; o.onStatus(); };

  const hasProgress = () => {
    const r = readCode(exportCode());
    return r.ok && ((r.save.career?.trips ?? 0) > 0 || Object.keys(r.save.charas ?? {}).length > 0);
  };

  async function push() {
    if (!ref || !ready || remote) return;
    if (writing) { again = true; return; }
    writing = true;
    const at = Math.max(Date.now(), num(SYNC_AT) + 1);
    const code = exportCode();
    const r = readCode(code);
    setStatus('saving');
    // 書いた記録は、書き終わる前に購読から戻ってくることがある。先に覚えておく
    lastPushed = at;
    try {
      await ref.set({ v: 1, at, code, summary: r.ok ? describe(r.save) : '' });
      put(SYNC_AT, at);
      setStatus('ready');
    } catch (e) {
      const c = (e as DbErr)?.code;
      if (c === 'invalid_argument') setStatus('readonly', 'この共有のしかたでは、アカウントに保存できません');
      else setStatus('error', c === 'quota_exceeded' ? '保存できる量を超えました' : 'いまは保存できません（あとで自動でやり直します）');
      if (c === 'unavailable' || c === 'resource_exhausted') schedule(15000);
    } finally {
      writing = false;
      if (again) { again = false; schedule(); }
    }
  }
  function schedule(ms = DELAY) {
    clearTimeout(timer);
    timer = setTimeout(() => void push(), ms) as unknown as number;
  }

  /** アカウントの記録が届いた */
  function onSnap(s: Snap) {
    if (s.metadata.fromCache || s.metadata.hasPendingWrites) return; // 確かな答えだけで決める
    const first = !ready;
    ready = true;
    if (status === 'connecting' || status === 'error') setStatus('ready');
    const d = s.exists ? s.data() : undefined;
    const at = typeof d?.at === 'number' ? d.at : 0;
    const code = typeof d?.code === 'string' ? d.code : '';
    if (!d || !code || !readCode(code).ok) {
      // まだ何も保存されていない：この端末に記録があれば保存する
      if (first && hasProgress()) void push();
      return;
    }
    if (at === lastPushed) return; // 自分が書いたもの
    const synced = num(SYNC_AT);
    if (at > synced) {
      // 別の端末で、この端末が最後にそろえたあとに保存された
      const lr = readCode(exportCode());
      const changedHere = num(LOCAL_AT) > synced && hasProgress();
      remote = { code, at, summary: typeof d.summary === 'string' ? d.summary : '', local: changedHere && lr.ok ? describe(lr.save) : null };
      if (!hasProgress()) remote.local = null;
      o.onRemote(remote);
    } else if (num(LOCAL_AT) > synced) {
      // この端末のほうが新しい
      void push();
    }
  }

  async function init() {
    const c = (globalThis as unknown as { claude?: ClaudeRt }).claude;
    if (!c?.use) { setStatus('off', 'claude.ai で開いたときだけ使えます'); return; }
    const tm = setTimeout(() => { if (!ready) setStatus('error', 'まだつながりません（つながりしだい保存します）'); }, 10000);
    try {
      const [db, user] = await Promise.all([c.use('db') as Promise<Db | null>, c.use('user') as Promise<User | null>]);
      const id = user ? await user.id() : null;
      if (!db || !id) { clearTimeout(tm); setStatus('off', 'サインインしていないか、この画面では使えません'); return; }
      ref = db.doc(`data/users/${id}/save`);
      ref.onSnapshot((s) => { clearTimeout(tm); onSnap(s); }, (e) => {
        clearTimeout(tm);
        setStatus('error', e?.code === 'revoked' ? 'アカウントへの保存が使えなくなりました' : 'アカウントの記録を読めませんでした');
      });
    } catch {
      clearTimeout(tm);
      setStatus('off', 'この画面では使えません');
    }
  }

  globalThis.addEventListener?.('alps-saved', () => { if (ref) schedule(); });
  void init();

  return {
    status: () => status,
    why: () => why,
    lastAt: () => num(SYNC_AT) || null,
    pending: () => remote,
    /** この端末に、なくすと困る記録がある（一度は山へ行った・人を育てた） */
    hasProgress,
    /** 今すぐ保存する */
    saveNow() { clearTimeout(timer); void push(); },
    /** 別の端末の記録を読み込む（読み込めたら true。呼んだ側で起動し直す） */
    takeRemote(): boolean {
      if (!remote) return false;
      const r = readCode(remote.code);
      if (!r.ok || !applyCode(r.data)) return false;
      put(SYNC_AT, remote.at);
      put(LOCAL_AT, remote.at);
      remote = null;
      return true;
    },
    /** この端末の記録を使う（アカウントの記録をこちらで上書きする） */
    keepLocal() {
      if (!remote) return;
      put(SYNC_AT, remote.at);
      remote = null;
      o.onRemote(null);
      void push();
    },
  };
}

export type Cloud = ReturnType<typeof createCloud>;
