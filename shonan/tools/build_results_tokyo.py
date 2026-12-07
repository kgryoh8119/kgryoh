#!/usr/bin/env python3
"""東京マラソン2026（2026-03-01）のシミュレーション用の記録データを作る。

完走者全員の一覧は公開されていない（公式はランナー個人の検索のみ）。公開されている次の資料から作る：
  - プレスリリース「リザルト『マラソン総合500位 男子』『同 女子』」(PDF)：上位 500 人ずつの記録（タイムだけ読む）
  - プレスリリース「マラソン完走者 時間別データ【確定】」：3 時間未満／3〜4／4〜5／5〜6／6〜7 時間の男女別の人数
  - プレスリリース「出走者数・完走者数・完走率【確定】」
  - 公式ガイドブック（2026）の大会要項・収容関門時間・参加者データ（年代別の割合）
上位 500 人より後ろは、時間別の人数（累積）を単調な 3 次の補間でつないだ分布から、等間隔の分位点でタイムを決める（推定）。

個人を特定できる情報は出力しない：PDF の氏名・ゼッケン・所属は読まない（行の先頭の順位と、行の中のタイムだけを使う）。
年代は資料の割合から振った推定（個人の年代とは結びつかない）。

使い方：python3 -I build_results_tokyo.py <men_top500.txt> <women_top500.txt> shonan/data/results_tokyo2026.json
       （.txt は PDF を pdftotext -layout したもの）
"""
import json, math, random, re, sys

H = 3600
# 時間別の完走者（累積：その時間未満の人数）。ノンバイナリー（39 人）は男子の側に入れる
CUM = {
    'M': [(3 * H, 1900), (4 * H, 1900 + 8182 + 13), (5 * H, 1900 + 8182 + 8179 + 22), (6 * H, 24243 + 33), (7 * H, 27479 + 39)],
    'F': [(3 * H, 170), (4 * H, 170 + 1756), (5 * H, 170 + 1756 + 3201), (6 * H, 7992), (7 * H, 9717)],
}
# 年代別の割合（ガイドブックの参加者データ、5 歳きざみ、18〜19 歳から）
AGE5 = [(18, 0.4), (20, 1.8), (25, 6.7), (30, 9.7), (35, 11.1), (40, 13.7), (45, 15.0), (50, 15.6), (55, 12.7),
        (60, 8.7), (65, 3.4), (70, 1.1), (75, 0.4), (80, 0.3), (85, 0.1)]


def tsec(s):
    p = [int(x) for x in s.split(':')]
    return p[0] * 3600 + p[1] * 60 + p[2] if len(p) == 3 else p[0] * 60 + p[1]


def top500(path):
    """順位とゴールのタイム（行の最後のタイム）と 5km ごとの通過（あれば）"""
    out = []
    for ln in open(path, encoding='utf-8'):
        m = re.match(r'\s*(\d+)\s+\d+\s', ln)
        if not m: continue
        t = re.findall(r'(?<![\d(])(\d{1,2}:\d\d(?::\d\d)?)(?![\d)])', ln)
        if t: out.append(tsec(t[-1]))
    return sorted(out)


def pchip(xs, ys):
    """単調な 3 次エルミート補間（Fritsch–Carlson）"""
    n = len(xs); h = [xs[i + 1] - xs[i] for i in range(n - 1)]; d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    m[0] = d[0]; m[-1] = d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0: m[i] = 0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    def f(x):
        i = max(0, min(n - 2, next((k for k in range(n - 1) if x <= xs[k + 1]), n - 2)))
        t = (x - xs[i]) / h[i]
        h00, h10, h01, h11 = 2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2
        return h00 * ys[i] + h10 * h[i] * m[i] + h01 * ys[i + 1] + h11 * h[i] * m[i]
    return f


def fill(sex, top):
    t500 = top[-1]
    knots = [(t500, len(top))] + [(t, c) for t, c in CUM[sex] if t > t500]
    xs = [k[0] for k in knots]; ys = [k[1] for k in knots]
    F = pchip(xs, ys)
    total = ys[-1]
    out = list(top)
    # 累積 F(t) = k + 0.5 になる t を二分法で
    for k in range(len(top), total):
        lo, hi = xs[0], xs[-1]
        for _ in range(40):
            mid = (lo + hi) / 2
            if F(mid) < k + 0.5: lo = mid
            else: hi = mid
        out.append(int(round(hi)))
    return out


def main():
    men, women, dst = sys.argv[1], sys.argv[2], sys.argv[3]
    rows = []
    R = random.Random(20260301)
    ages = [a for a, _ in AGE5]; wts = [w for _, w in AGE5]
    for sex, path in (('M', men), ('F', women)):
        nets = fill(sex, top500(path))
        for i, net in enumerate(nets):
            # 年代：割合から。速い人ほど 30〜40 代が少し多い傾き（推定）
            a = R.choices(ages, wts)[0] + R.randint(0, 4)
            if net < 3 * H and a >= 60 and R.random() < 0.6: a = R.choice([30, 35, 40, 45]) + R.randint(0, 4)
            # 申告タイム（スタートブロックの並び）：記録の ±8% くらいのばらつき（推定）
            seed = int(round(net * math.exp(R.gauss(0, 0.08)) / 10) * 10)
            if i < 120: seed = min(seed, net)  # エリート・準エリートは最前列
            rows.append({'sex': sex, 'age': min(9, a // 10), 'net': net, 'seed': seed})
    rows.sort(key=lambda r: (r['net'], r['sex']))
    out = {
        'race': '東京マラソン2026 マラソン',
        'date': '2026-03-01',
        'sources': [
            'https://www.marathon.tokyo/about/past/2026/press-release/（リザルト総合500位 男子・女子、マラソン完走者 時間別データ、出走者数・完走者数・完走率、気象）',
            'https://www.marathon.tokyo/2026/guidebook/（大会要項・収容関門時間・救護所・給水所・参加者データ）',
            'https://www.marathon.tokyo/about/course/（コース・通過予想時刻）',
        ],
        'note': '完走者の一覧は非公開。上位500人（男女）は公式のタイム、それより後ろは時間別の完走者数から作った推定の分布。氏名・ゼッケンは含まない。年代と申告タイムは推定。',
        'start': '09:10', 'limitMin': 420, 'startCloseMin': 30,
        'starters': {'M': 28326 + 40, 'F': 10071}, 'finishers': {'M': 27479 + 39, 'F': 9717},
        'gates': [
            {'name': '市谷見附交差点', 'km': 4.9, 'close': '10:25'},
            {'name': '須田町交差点', 'km': 9.2, 'close': '11:00'},
            {'name': '久松町交差点', 'km': 15.4, 'close': '11:55'},
            {'name': '緑一丁目交差点', 'km': 20.9, 'close': '12:45'},
            {'name': '深川一丁目交差点', 'km': 24.7, 'close': '13:20'},
            {'name': '浅草橋交差点', 'km': 29.2, 'close': '14:00'},
            {'name': '数寄屋橋交差点', 'km': 33.5, 'close': '14:35'},
            {'name': '芝公園グランド前交差点', 'km': 38.5, 'close': '15:20'},
        ],
        # 10.7km（ジュニア＆ユース・視覚障がい者・知的障がい者・移植者）：出走 301・完走 299（車いす 5 人を含む）
        'fun10k': {'start': '09:10', 'limitMin': 120, 'starters': 301 - 5, 'finishers': 299 - 5, 'best': {'M': 2637, 'F': 3074},
                   'dist': 10700, 'median': 3900, 'sigma': 0.18, 'from': '須田町交差点から日本橋'},
        'sex': ''.join(r['sex'] for r in rows),
        'age': ''.join(str(r['age']) for r in rows),
        'net': [r['net'] for r in rows],
        'seed': [r['seed'] for r in rows],
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    for sx in 'MF':
        n = [r['net'] for r in rows if r['sex'] == sx]
        print(sx, len(n), 'sub3', sum(x < 3 * H for x in n), 'sub4', sum(x < 4 * H for x in n), 'sub5', sum(x < 5 * H for x in n), 'sub6', sum(x < 6 * H for x in n), 'max', max(n))
    print(len(rows), '->', dst)


if __name__ == '__main__':
    main()
