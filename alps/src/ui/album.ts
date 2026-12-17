// 撮った写真（ブラウザの IndexedDB に保存する。localStorage より大きく、200 枚まで入る）
//   IndexedDB が使えないときは、前のように localStorage に入るだけ入れる。
//   読み書きは起動時に一度読んだ手元の写しで行い、保存は裏で続ける。
export interface Photo {
  id: string;
  src: string;
  /** 写っている所・できごと */
  caption: string;
  /** 撮った日時（ゲームの中の） */
  when: string;
  /** 自分で撮った写真か、道中のハイライト（自動）か */
  kind: 'photo' | 'highlight';
  course?: string;
}

const OLD_KEY = 'alps-album-v1';
const DB = 'alps-album';
const STORE = 'photos';
const MAX = 200;
const MAX_LS = 30;

let cache: Photo[] = [];
let db: IDBDatabase | null = null;
let ready: Promise<void> | null = null;

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
const done = (tx: IDBTransaction) => new Promise<void>((ok, ng) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ng(tx.error); });

function lsLoad(): Photo[] {
  try {
    const raw = localStorage.getItem(OLD_KEY);
    if (raw) {
      const a = JSON.parse(raw) as Photo[];
      if (Array.isArray(a)) return a;
    }
  } catch { /* 保存できない環境 */ }
  return [];
}
function lsStore(a: Photo[]): boolean {
  for (let n = Math.min(a.length, MAX_LS); n > 0; n = Math.floor(n * 0.75)) {
    try {
      localStorage.setItem(OLD_KEY, JSON.stringify(a.slice(-n)));
      return true;
    } catch { /* いっぱい：古いものを減らしてもう一度 */ }
  }
  return false;
}

/** 起動時に一度：写真を読み込む（前の版の localStorage の写真は IndexedDB へ移す） */
export function initAlbum(): Promise<void> {
  if (ready) return ready;
  ready = (async () => {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no idb');
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => {
        const d = open.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      };
      db = await req(open);
      const rows = await req(db.transaction(STORE).objectStore(STORE).getAll()) as (Photo & { t: number })[];
      rows.sort((a, b) => a.t - b.t);
      cache = rows.map(({ t: _t, ...p }) => p);
      // 前の版の写真を移す
      const old = lsLoad();
      if (old.length) {
        const have = new Set(cache.map((p) => p.id));
        const add = old.filter((p) => !have.has(p.id));
        const tx = db.transaction(STORE, 'readwrite');
        add.forEach((p, i) => tx.objectStore(STORE).put({ ...p, t: i }));
        await done(tx);
        cache = [...add, ...cache];
        try { localStorage.removeItem(OLD_KEY); } catch { /* 消せなくてもよい */ }
      }
    } catch {
      db = null;
      cache = lsLoad();
    }
  })();
  return ready;
}

/** 手元の写し（古い順） */
export function loadAlbum(): Photo[] {
  return cache;
}

/** 写真をアルバムに入れる（自分で撮ったものだけ。ハイライトはその山行のあいだだけ持つ） */
export function savePhoto(p: Photo): boolean {
  cache = cache.filter((q) => q.id !== p.id);
  cache.push(p);
  if (!db) {
    while (cache.length > MAX_LS) cache.shift();
    return lsStore(cache);
  }
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put({ ...p, t: Date.now() });
  // 多すぎたら古いものから消す
  while (cache.length > MAX) tx.objectStore(STORE).delete(cache.shift()!.id);
  done(tx).catch(() => { /* いっぱいなど：この遊びのあいだは手元の写しに残る */ });
  return true;
}

export function removePhoto(id: string) {
  cache = cache.filter((q) => q.id !== id);
  if (!db) { lsStore(cache); return; }
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  done(tx).catch(() => {});
}

/** 何枚まで入るか（説明用） */
export const albumMax = () => (db ? MAX : MAX_LS);
