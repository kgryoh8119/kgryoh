"""沿道の店（OpenStreetMap の店・飲食店などの名前と位置）を、コース沿いだけにしぼって data/shops.json にする。

  python tools/build_shops.py <overpass の json> data/map.json data/shops.json

Overpass の問い合わせ（範囲は大磯〜江の島）：
  nwr["shop"]["name"](35.285,139.28,35.335,139.495); nwr["amenity"~"restaurant|cafe|fast_food|fuel|bar|ice_cream"]["name"](…);
  nwr["tourism"~"hotel|attraction|museum|aquarium"]["name"](…); out center tags;
出力：[[名前, 種類, コース上の距離 m, 横の位置 m（進む向きの左が＋）], …]。© OpenStreetMap contributors（ODbL）
"""
import json
import math
import sys

LAT0, LON0 = 35.31, 139.37
KY = 111320.0
KX = 111320.0 * math.cos(math.radians(LAT0))
NEAR = 90.0  # コースの中心からこの距離まで
GAP = 22.0  # 同じ側で、これより近い店は 1 つにする
AQ = ((139.4794597 - LON0) * KX, (35.3100791 - LAT0) * KY)  # 新江ノ島水族館

CATS = {
    'convenience': 'conv', 'supermarket': 'super', 'restaurant': 'food', 'fast_food': 'food', 'cafe': 'cafe', 'bakery': 'cafe',
    'pastry': 'cafe', 'ice_cream': 'cafe', 'bar': 'food', 'seafood': 'food', 'fuel': 'fuel', 'hotel': 'hotel', 'car': 'car',
    'bicycle': 'surf', 'sports': 'surf', 'outdoor': 'surf', 'clothes': 'shop', 'gift': 'shop', 'alcohol': 'shop',
}


def main(src, mapf, out):
    els = json.load(open(src))['elements']
    m = json.load(open(mapf))
    u = m['unit']
    c = m['course']
    pts = [(c[i] * u, c[i + 1] * u) for i in range(0, len(c), 2)]
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.dist(a, b))
    L = cum[-1]
    rows = []
    for e in els:
        t = e.get('tags', {})
        name = t.get('name')
        if not name:
            continue
        ll = (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon'])
        x, y = (ll[1] - LON0) * KX, (ll[0] - LAT0) * KY
        kind = t.get('shop') or t.get('amenity') or t.get('tourism')
        if math.hypot(x - AQ[0], y - AQ[1]) < 160:  # 水族館の中の店は除く（水族館は別に作る）
            continue
        best = (1e9, 0, 0)
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            dx, dy = b[0] - a[0], b[1] - a[1]
            ll2 = dx * dx + dy * dy
            if ll2 == 0:
                continue
            k = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / ll2))
            px, py = a[0] + dx * k, a[1] + dy * k
            dd = math.hypot(x - px, y - py)
            if dd < best[0]:
                sl = math.sqrt(ll2)
                side = (-(dy / sl) * (x - px) + (dx / sl) * (y - py))  # 左が＋
                best = (dd, cum[i] + sl * k, side)
        if best[0] > NEAR or best[1] < 30 or best[1] > L - 30:
            continue
        rows.append([name, CATS.get(kind, 'shop'), round(best[1], 1), round(best[2], 1)])
    # 往路と復路で同じ道を通るので、同じ店は最初の 1 回だけ
    rows.sort(key=lambda r: r[2])
    keep, seen = [], set()
    for r in rows:
        if r[0] in seen:
            continue
        if any(abs(k[2] - r[2]) < GAP and (k[3] > 0) == (r[3] > 0) for k in keep[-6:]):
            continue
        seen.add(r[0])
        keep.append(r)
    json.dump(keep, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(len(els), '→', len(keep))


if __name__ == '__main__':
    main(*sys.argv[1:])
