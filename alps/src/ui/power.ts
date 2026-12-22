// スマホの電池と発熱（指示書 19-6）：省電力（30 コマ）、重いときの画質の自動調整、画面が裏にあるあいだの停止、描画が落ちたときの立て直し
export type Level = 'low' | 'mid' | 'high';
const DOWN: Record<Level, Level | null> = { high: 'mid', mid: 'low', low: null };

/** 1 秒ごとのコマ数を見て、低い状態が続いたら 1 段下げる画質を返す */
export function createTuner(limit = 8) {
  let bad = 0, wait = 6;
  return {
    /** 画質を変えた・読み込んだあと：しばらく数えない */
    hold(sec = 6) { wait = sec; bad = 0; },
    tick(fps: number, q: Level, saver: boolean): Level | null {
      if (wait > 0) { wait--; return null; }
      bad = fps < (saver ? 18 : 24) ? bad + 1 : Math.max(0, bad - 2);
      if (bad < limit) return null;
      bad = 0; wait = 6;
      return DOWN[q];
    },
  };
}

/** 省電力のとき、このコマを飛ばすか（30 コマに抑える） */
export const skipFrame = (saver: boolean, since: number) => saver && since < 1000 / 30 - 4;

/** 画面の下に短い知らせを出す */
export function notice(text: string, sec = 6, action?: { label: string; run: () => void }) {
  document.getElementById('sysNote')?.remove();
  const d = document.createElement('div');
  d.id = 'sysNote';
  d.setAttribute('role', 'status');
  d.textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.addEventListener('click', action.run);
    d.appendChild(b);
  }
  document.body.appendChild(d);
  if (sec > 0) setTimeout(() => d.remove(), sec * 1000);
}

/** 描画（WebGL）が落ちたとき：山の時間を止め、戻ったら歩いていた所から続ける。戻らなければ読み直しを勧める */
export function watchContext(canvas: HTMLCanvasElement, onBack: () => void) {
  let lost = false, timer = 0;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    notice('画面を立て直しています…', 0);
    timer = window.setTimeout(() => notice('画面を立て直せませんでした。', 0, { label: '読み直す', run: () => location.reload() }), 8000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    lost = false;
    onBack();
    notice('画面が戻りました。続きから歩けます');
  });
  return { get lost() { return lost; } };
}
