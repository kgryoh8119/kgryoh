// 見やすさの設定（指示書 19-4）：酔いにくくする・視野の広さ・文字の大きさ。端末に覚えておく
export type TextSize = 'm' | 'l' | 'xl';
export type ViewWidth = 'narrow' | 'mid' | 'wide';
/** 片手での操作（10-9）：スティックとボタンを、持っている手の側に寄せる */
export type Hand = 'both' | 'right' | 'left';
export const HAND_LABEL: [Hand, string][] = [['both', '両手'], ['right', '右手だけ'], ['left', '左手だけ']];
/** 崖の印：出さない・地図だけ・地図と足もと */
export type CliffMarks = 'off' | 'map' | 'foot';
export const CLIFF_LABEL: [CliffMarks, string][] = [['map', '地図に出す'], ['foot', '足もとにも出す'], ['off', '出さない']];
/** 歩くときのカメラの視点：うしろから（はじめの設定）・近く低く */
export type CamView = 'back' | 'near';
export const CAM_LABEL: [CamView, string][] = [['back', 'うしろから'], ['near', '近く・低く']];
/** 視点ごとの、人からの距離（m）と見下ろす角度（rad）。ピンチや見回しで変えても、歩き出しや小屋を出たときにここへ戻る */
export const CAM_HOME: Record<CamView, { dist: number; pitch: number }> = { back: { dist: 9, pitch: 0.3 }, near: { dist: 4, pitch: 0.1 } };
export interface Comfort { /** 歩くときのカメラ */ cam: CamView; /** 崖の印（19-4） */ cliff: CliffMarks; hand: Hand; calm: boolean; width: ViewWidth; text: TextSize; /** 省電力（指示書 19-6） */ saver: boolean; /** 虫・ヒルのできごと（16-4） */ bugs: boolean; /** 音の字幕（15-4） */ cues: boolean; /** 現在地を出さない：紙の地図とコンパスで歩く（13-5） */ nogps: boolean }

/** 視野（画角）に足す角度 */
export const WIDTH_DEG: Record<ViewWidth, number> = { narrow: -7, mid: 0, wide: 9 };
export const WIDTH_LABEL: [ViewWidth, string][] = [['narrow', 'せまい'], ['mid', 'ふつう'], ['wide', '広い']];
export const TEXT_LABEL: [TextSize, string][] = [['m', 'ふつう'], ['l', '大きい'], ['xl', 'とても大きい']];
/** 板や画面の文字の倍率と、歩く画面の上の文字の倍率（重ならないように控えめ） */
const FS: Record<TextSize, [number, number]> = { m: [1, 1], l: [1.14, 1.1], xl: [1.28, 1.2] };
const KEY = 'alps-comfort';

function load(): Comfort {
  const def: Comfort = { cam: 'back', hand: 'both', calm: false, width: 'mid', text: 'm', saver: false, bugs: true, cues: true, nogps: false, cliff: 'map' };
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Comfort> | null;
    if (v) return { cam: v.cam === 'near' ? 'near' : 'back', cliff: v.cliff === 'off' || v.cliff === 'foot' ? v.cliff : 'map', hand: v.hand === 'right' || v.hand === 'left' ? v.hand : 'both', nogps: v.nogps === true, cues: v.cues !== false, bugs: v.bugs !== false, saver: v.saver === true, calm: v.calm === true, width: v.width && v.width in WIDTH_DEG ? v.width : 'mid', text: v.text && v.text in FS ? v.text : 'm' };
    // 端末の「視差効果を減らす」を選んでいる人には、はじめから揺れを切る
    def.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { /* 読めない */ }
  return def;
}

export const comfort: Comfort = load();

/** 文字の大きさを画面に反映する */
export function applyText() {
  const st = document.documentElement.style, [a, b] = FS[comfort.text];
  st.setProperty('--fs-page', String(a));
  st.setProperty('--fs-hud', String(b));
  document.body.classList.toggle('calm', comfort.calm);
  document.body.dataset.text = comfort.text;
  document.body.classList.toggle('hand1', comfort.hand !== 'both');
  document.body.classList.toggle('handL', comfort.hand === 'left');
}

export function setComfort(p: Partial<Comfort>) {
  Object.assign(comfort, p);
  try { localStorage.setItem(KEY, JSON.stringify(comfort)); } catch { /* 保存できない */ }
  applyText();
}
