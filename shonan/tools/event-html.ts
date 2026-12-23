// ビルド時に、大会ごとの表示名を静的 HTML へ入れる vite プラグイン。
// 共有の shonan/index.html には大会名を直接書かず、__EVENT_*__ の置換対象だけを置く。
// 値は shonan/events/<id>/meta.ts が単一の情報源（event.ts も同じものを読む）。
// これにより、JS の読み込み・初期化が終わる前の画面でも、選んだ大会の名前が出る。
import type { Plugin } from 'vite';

export interface EventMeta { id: string; title: string; sub: string; gun: number; tenName: string }

const fmtHMS = (t: number) => `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;

export function eventHtml(meta: EventMeta): Plugin {
  return {
    name: 'event-html',
    transformIndexHtml(html) {
      const out = html
        .replaceAll('__EVENT_TITLE__', `${meta.title} 再現シミュレーション`)
        .replaceAll('__EVENT_SUB__', meta.sub)
        .replaceAll('__EVENT_CLOCK__', fmtHMS(meta.gun - 600)) // 初期表示は号砲 10 分前（main.ts の simT 初期値と一致）
        .replaceAll('__EVENT_TEN__', meta.tenName)
        .replaceAll('__EVENT_ID__', meta.id);
      if (out.includes('__EVENT_')) throw new Error(`event-html: 置換し残しがあります（${meta.id}）`);
      return out;
    },
  };
}
