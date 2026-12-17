// 撮った写真（ブラウザに保存する。入りきらなければ古いものから消える）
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

const KEY = 'alps-album-v1';
const MAX = 30;

export function loadAlbum(): Photo[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const a = JSON.parse(raw) as Photo[];
      if (Array.isArray(a)) return a;
    }
  } catch { /* 保存できない環境 */ }
  return [];
}

function store(a: Photo[]): boolean {
  for (let n = a.length; n > 0; n = Math.floor(n * 0.75)) {
    try {
      localStorage.setItem(KEY, JSON.stringify(a.slice(-n)));
      return true;
    } catch { /* いっぱい：古いものを減らしてもう一度 */ }
  }
  return false;
}

/** 写真をアルバムに入れる（自分で撮ったものだけ。ハイライトはその山行のあいだだけ持つ） */
export function savePhoto(p: Photo): boolean {
  const a = loadAlbum().filter((q) => q.id !== p.id);
  a.push(p);
  return store(a.slice(-MAX));
}

export function removePhoto(id: string) {
  store(loadAlbum().filter((q) => q.id !== id));
}
