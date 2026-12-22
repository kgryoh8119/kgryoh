// 記録の書き出し・読み込み（別の端末へ移す・ブラウザのデータを消す前に取っておく）
//   主人公の成長・お金・登山家レベル・勲章・装備と、設定（演出・音・ヒント・チュートリアルを済ませたか）を 1 つの文字列にする。
//   写真は大きいので入れない（アルバムから画像として保存してもらう）。
import type { SaveData } from '../sim/chara.ts';

const PREFIX = 'ALPS-SAVE-1:';
const KEYS = ['alps-save-v1', 'alps-fx', 'alps-sound', 'alps-hints', 'alps-tutorial', 'alps-labels', 'alps-memories'];

const b64 = (s: string) => {
  const u = new TextEncoder().encode(s);
  let r = '';
  for (let i = 0; i < u.length; i += 0x4000) r += String.fromCharCode(...u.subarray(i, i + 0x4000));
  return btoa(r);
};
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

/** 今の記録を文字列にする */
export function exportCode(tracks?: string): string {
  const out: Record<string, string> = {};
  for (const k of KEYS) {
    try { const v = localStorage.getItem(k); if (v != null) out[k] = v; } catch { /* 読めない */ }
  }
  // 山行記録（場所の情報）は、本人が選んだときだけ入れる
  if (tracks) out['alps-tracks'] = tracks;
  // 76 文字ごとに改行（メモ帳などに貼りやすく）
  return PREFIX + '\n' + (b64(JSON.stringify(out)).match(/.{1,76}/g) ?? []).join('\n');
}

/** 記録のあらまし（読み込む前の確かめ用） */
export function describe(sv: SaveData): string {
  const n = Object.keys(sv.charas ?? {}).length;
  const cr = sv.career;
  return `${cr ? `登山家の経験値 ${cr.xp.toLocaleString()} XP・山行 ${cr.trips} 回・` : ''}主人公 ${n} 人・完登 ${sv.clears ?? 0} 回`;
}

/** 文字列を確かめる（まだ書き込まない） */
export function readCode(code: string): { ok: true; data: Record<string, string>; save: SaveData } | { ok: false; why: string } {
  const t = code.trim();
  const at = t.indexOf(PREFIX);
  if (at < 0) return { ok: false, why: '記録のコードではありません（「ALPS-SAVE-1:」で始まる文字をまるごと貼ってください）' };
  try {
    const data = JSON.parse(unb64(t.slice(at + PREFIX.length).replace(/\s+/g, ''))) as Record<string, string>;
    const raw = data['alps-save-v1'];
    if (typeof raw !== 'string') return { ok: false, why: '主人公の記録が入っていません' };
    const save = JSON.parse(raw) as SaveData;
    if (!save || save.v !== 1 || typeof save.charas !== 'object') return { ok: false, why: '記録の形が合いません（別の版のものかもしれません）' };
    return { ok: true, data, save };
  } catch {
    return { ok: false, why: 'コードが途中で切れているか、まちがっています。まるごとコピーし直してください' };
  }
}

/** 読み込む（今の記録は置き換わる） */
export function applyCode(data: Record<string, string>): boolean {
  try {
    for (const k of KEYS) {
      if (typeof data[k] === 'string') localStorage.setItem(k, data[k]);
      else if (k !== 'alps-save-v1') localStorage.removeItem(k);
    }
    return true;
  } catch {
    return false;
  }
}

// claude.ai のアーティファクトの中では、ページから直接ファイルを落とせないので、見る人の確認を通す保存（downloads）を使う
type Downloads = { save(r: { filename: string; data: string | Blob }): Promise<{ status: string }> };
type ClaudeRt = { use?: (name: string) => Promise<unknown> };
const rt = () => (globalThis as unknown as { claude?: ClaudeRt }).claude;
let dlP: Promise<Downloads | null> | null = null;
let dlNs: Downloads | null | undefined;

/** 保存のしくみを先に用意しておく（ボタンを押したときにすぐ保存できるように） */
export function prepareDownload() {
  if (dlP) return;
  const c = rt();
  dlP = (async () => {
    if (!c?.use) return null;
    try { return ((await c.use('downloads')) as Downloads | null) ?? null; } catch { return null; }
  })();
  void dlP.then((n) => { dlNs = n; });
}

const fileName = () => {
  const d = new Date();
  return `alps-save-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.txt`;
};

/** 記録のコードをファイルとして保存する */
export const downloadCode = (code: string) => downloadFile(fileName(), code + '\n');
/** claude.ai の中か（保存できるファイルの種類が限られる） */
export const inClaude = () => !!rt()?.use;
export async function downloadFile(name: string, data: string | Blob): Promise<'saved' | 'declined' | 'failed'> {
  if (rt()?.use) {
    prepareDownload();
    const ns = dlNs !== undefined ? dlNs : await dlP;
    if (!ns) return 'failed';
    try {
      await ns.save({ filename: name, data });
      return 'saved';
    } catch (e) {
      return (e as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
    }
  }
  // ふつうのページ：リンクから落とす
  try {
    const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
