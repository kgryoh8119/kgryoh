"""トップ画面（大会を選ぶ）を作る：shonan/top/index.html
各大会のコースの形を地図データ（map.json の course）から小さな SVG にして、カードに入れる。
使い方：python3 -I shonan/tools/build_top.py
公開するときの置き場所：index.html（このページ）、shonan2025/index.html、tokyo2026/index.html（各大会のビルド）"""
import json, html, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
EVENTS = [
    # id・地図・見出し・日付・道すじ・説明・状態
    dict(id='tokyo2026', map='data/tokyo2026/map.json', title='東京マラソン 2026', date='2026年3月1日（日）',
         route='都庁 → 浅草・門前仲町・銀座・田町 → 東京駅前', color='#e8564a',
         note='完走 37,268 人。公式の時間帯別人数と上位 500 人の記録から再現（推定を含む）。', ready=True),
    dict(id='shonan2025', map='data/map.json', title='第20回 湘南国際マラソン', date='2025年12月7日（日）',
         route='大磯 → 江の島 → 二宮 → 大磯', color='#2f8fd0',
         note='フル完走者全員の公式記録（ネットタイム・性別・年代）から再現。', ready=True),
    dict(id='shonan2026', map=None, title='第21回 湘南国際マラソン', date='2026年12月6日（日）',
         route='大磯・湘南（公式記録の公開後に作成）', color='#7a8794', note='これから作ります。', ready=False),
]

def trace(path: str, color: str) -> str:
    m = json.loads((ROOT / path).read_text())
    u = m['unit']; c = m['course']
    pts = [(c[i] * u, c[i + 1] * u) for i in range(0, len(c), 2)]
    out = [pts[0]]
    for p in pts[1:]:
        if (p[0] - out[-1][0]) ** 2 + (p[1] - out[-1][1]) ** 2 > 120 ** 2: out.append(p)
    out.append(pts[-1])
    xs = [p[0] for p in out]; ys = [p[1] for p in out]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    W, H = 300, 170; s = min(280 / max(1, x1 - x0), 150 / max(1, y1 - y0))
    ox = (W - (x1 - x0) * s) / 2; oy = (H - (y1 - y0) * s) / 2
    P = [((x - x0) * s + ox, H - ((y - y0) * s + oy)) for x, y in out]
    d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in P)
    sx, sy = P[0]; fx, fy = P[-1]
    return (f'<svg viewBox="0 0 {W} {H}" aria-hidden="true"><path d="{d}" fill="none" stroke="{color}" stroke-width="3" '
            f'stroke-linejoin="round" stroke-linecap="round"/><circle cx="{sx:.1f}" cy="{sy:.1f}" r="5" fill="#fff" stroke="{color}" stroke-width="2.5"/>'
            f'<circle cx="{fx:.1f}" cy="{fy:.1f}" r="5" fill="{color}"/></svg>')

cards = []
for e in EVENTS:
    svg = trace(e['map'], e['color']) if e['map'] else '<svg viewBox="0 0 300 170" aria-hidden="true"><text x="150" y="92" text-anchor="middle" fill="#56616d" font-size="15">準備中</text></svg>'
    inner = (f'<div class="map">{svg}</div><div class="body"><div class="date">{html.escape(e["date"])}</div>'
             f'<h2>{html.escape(e["title"])}</h2><div class="route">{html.escape(e["route"])}</div>'
             f'<p>{html.escape(e["note"])}</p>' + ('<span class="go">シミュレーションを見る →</span>' if e['ready'] else '<span class="soon">準備中</span>') + '</div>')
    cards.append(f'<a class="card" href="{e["id"]}/index.html" style="--c:{e["color"]}">{inner}</a>' if e['ready']
                 else f'<div class="card off" style="--c:{e["color"]}">{inner}</div>')

page = f'''<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>マラソン再現シミュレーション</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin: 0; font-family: system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; background: #0e141b; color: #e6edf3; }}
  header {{ max-width: 1040px; margin: 0 auto; padding: 40px 20px 8px; }}
  h1 {{ font-size: 26px; margin: 0 0 8px; letter-spacing: .02em; }}
  header p {{ margin: 0; color: #9fb3c8; font-size: 14px; line-height: 1.7; }}
  main {{ max-width: 1040px; margin: 0 auto; padding: 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 18px; }}
  .card {{ display: flex; flex-direction: column; background: #16202b; border: 1px solid #243242; border-radius: 12px; overflow: hidden; color: inherit; text-decoration: none; transition: transform .15s, border-color .15s; }}
  a.card:hover, a.card:focus-visible {{ transform: translateY(-2px); border-color: var(--c); outline: none; }}
  .card.off {{ opacity: .55; }}
  .map {{ background: #101820; border-bottom: 3px solid var(--c); }}
  .map svg {{ display: block; width: 100%; height: auto; }}
  .body {{ padding: 14px 16px 16px; display: flex; flex-direction: column; flex: 1; }}
  .date {{ font-size: 12px; color: #9fb3c8; }}
  h2 {{ font-size: 18px; margin: 4px 0 4px; }}
  .route {{ font-size: 13px; color: #c9d6e2; }}
  .body p {{ font-size: 13px; color: #9fb3c8; line-height: 1.6; margin: 8px 0 12px; flex: 1; }}
  .go {{ font-size: 14px; font-weight: 700; color: var(--c); }}
  .soon {{ font-size: 13px; color: #7a8794; }}
  footer {{ max-width: 1040px; margin: 0 auto; padding: 8px 20px 40px; color: #6f8193; font-size: 12px; line-height: 1.7; }}
</style></head>
<body>
<header>
  <h1>マラソン再現シミュレーション</h1>
  <p>大会の公式記録とコースの地図から、当日のレースを 3D で再現します。大会を選んでください。</p>
</header>
<main>
{chr(10).join(cards)}
</main>
<footer>各大会の画面の「説明」に、使ったデータと推定した所を書いています。氏名・ゼッケンは使っていません。大会の公式のページではありません。地図：国土地理院 地理院タイルを加工。</footer>
</body></html>
'''
(ROOT / 'top').mkdir(exist_ok=True)
(ROOT / 'top' / 'index.html').write_text(page)
print('wrote', ROOT / 'top' / 'index.html', len(page))
