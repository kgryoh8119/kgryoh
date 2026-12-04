#!/usr/bin/env python3
"""第20回湘南国際マラソン（2025-12-07）の公式記録から、シミュレーション用の記録データを作る。

入力：大会公式サイトの「年代別順位」ページの HTML（保存したもの）
  https://www.shonan-kokusai.jp/20th/age-result2025/
出力：shonan/data/results2025.json

個人を特定できる情報は出力しない：
  - 氏名は読まない。
  - ゼッケン番号は「スタートブロックの並び（申告タイム順）」を推定するためだけに使い、出力しない。
    ゼッケンの並びで前後 200 人の実タイムの中央値を「申告タイムの推定値（seed）」とし、それだけを残す。
  - 出力は性別・年代・ネットタイム・seed の 4 つで、ネットタイム順に並べる（ゼッケン順の情報は残らない）。

使い方：python3 -I shonan/tools/build_results.py <age-result2025.html> shonan/data/results2025.json
"""
import html
import json
import re
import statistics
import sys


def parse(path):
    s = open(path, encoding='utf-8', errors='ignore').read()
    rows = []
    for tb in re.findall(r'(?s)<table.*?</table>', s):
        for r in re.findall(r'(?s)<tr.*?</tr>', tb)[1:]:
            c = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', x))).strip()
                 for x in re.findall(r'(?s)<t[dh][^>]*>(.*?)</t[dh]>', r)]
            if len(c) < 5:
                continue
            g = c[0]
            sex = 'M' if g.startswith('男') else 'F'
            age = int(re.search(r'(\d+)', g).group(1))
            h, m, sec = map(int, c[4].split(':'))
            rows.append({'sex': sex, 'age': age, 'bib': int(c[2]), 'net': h * 3600 + m * 60 + sec})
    return rows


def add_seed(rows, half=100):
    for sx in 'MF':
        rr = sorted((r for r in rows if r['sex'] == sx), key=lambda r: r['bib'])
        nets = [r['net'] for r in rr]
        for i, r in enumerate(rr):
            lo, hi = max(0, i - half), min(len(rr), i + half + 1)
            r['seed'] = int(round(statistics.median(nets[lo:hi]) / 10) * 10)


def main():
    src, dst = sys.argv[1], sys.argv[2]
    rows = parse(src)
    add_seed(rows)
    rows.sort(key=lambda r: (r['net'], r['sex'], r['age']))
    out = {
        'race': '第20回湘南国際マラソン フルマラソン',
        'date': '2025-12-07',
        'sources': [
            'https://www.shonan-kokusai.jp/20th/age-result2025/（年代別順位：完走者全員のネットタイム）',
            'https://www.shonan-kokusai.jp/20th/news/final-results2025/（出走数・完走数）',
            'https://www.shonan-kokusai.jp/20th/outline/（スタート時刻・制限時間・関門）',
            'https://www.shonan-kokusai.jp/download/2025/3_Course_Manual/25shonan_course_CheckpointAll.pdf（関門の位置）',
        ],
        'note': '氏名・ゼッケンは含まない。seed はゼッケン（申告タイム順）の前後200人の実タイムの中央値。',
        'start': '09:00', 'limitMin': 390, 'startCloseMin': 30,
        'starters': {'M': 14480, 'F': 2863}, 'finishers': {'M': 13573, 'F': 2569},
        'gates': [
            {'name': '第1関門 平塚八間通り入口交差点付近', 'km': 5.1, 'close': '10:10'},
            {'name': '第2関門 茅ヶ崎公園', 'km': 10.8, 'close': '10:56'},
            {'name': '第3関門 辻堂海浜公園西駐車場前', 'km': 14.2, 'close': '11:24'},
            {'name': '第4関門 中部バス駐車場', 'km': 19.2, 'close': '12:03'},
            {'name': '第5関門 辻堂海浜公園東駐車場トンネル前', 'km': 21.9, 'close': '12:25'},
            {'name': '第6関門 相模川流域下水道左岸処理場', 'km': 28.3, 'close': '13:17'},
            {'name': '第7関門 大磯港IC', 'km': 35.0, 'close': '14:13'},
            {'name': '第8関門 大磯西IC', 'km': 37.1, 'close': '14:29'},
            {'name': '第9関門 西湘二宮IC', 'km': 39.6, 'close': '14:55'},
        ],
        'fun10k': {'start': '09:50', 'limitMin': 120, 'starters': 4439, 'finishers': 4433,
                   'best': {'M': 1951, 'F': 2226}, 'from': '虹ケ浜交差点'},
        'sex': ''.join(r['sex'] for r in rows),
        'age': ''.join(str(r['age'] // 10) for r in rows),
        'net': [r['net'] for r in rows],
        'seed': [r['seed'] for r in rows],
    }
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(len(rows), 'finishers ->', dst)


if __name__ == '__main__':
    main()
