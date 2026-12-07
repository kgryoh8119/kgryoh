"""東京マラソン：沿道の木を置く。国土地理院 シームレス空中写真（z17）の緑の所から。

- コースから 150m 以内を 7m おきに見て、写真が木の葉の色（build_trees.Photo.looks_green）で、
  建物・道路（地図の幅）・川の上でない所に 1 本
- コースから 28m 以内は街路樹（イチョウ・ケヤキなど。3 月 1 日は葉が落ちているので、葉の無い木として描く）→ map.street
- それより遠い所（公園・皇居外苑など）は常緑の木 → map.trees
写真は夏の葉のある時期の撮影が多いので、葉の無い木も緑に写る。木の種類と一本ずつの位置は推定。

使い方：MAP_ORIGIN=35.685,139.755 python3 -I build_trees_tokyo.py <cache_dir> shonan/data/tokyo2026/map.json
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
import build_trees as bt

STEP = 7
NEAR = 28


def main():
    cache, dst = sys.argv[1], sys.argv[2]
    m = json.load(open(dst)); u = m['unit']
    pl = lambda f: [(f[i] * u, f[i + 1] * u) for i in range(0, len(f), 2)]
    cl = LineString(pl(m['course'])).union(LineString(pl(m['course10'])))
    zone = cl.buffer(150)
    block = []
    for r, *_ in m['buildings']:
        p = Polygon(pl(r))
        if p.is_valid: block.append(p.buffer(1.0))
    for f, w, *_ in m['roads']:
        pts = pl(f)
        if len(pts) > 1: block.append(LineString(pts).buffer(max(1.5, w / 2 - (3 if w >= 13 else 1))))  # 歩道（並木の所）は空ける
    for rings in m['water']:
        p = Polygon(pl(rings[0]))
        if p.is_valid: block.append(p)
    tree = STRtree(block)
    photo = bt.Photo(os.path.join(cache, 'photo17'))
    minx, miny, maxx, maxy = zone.bounds
    street, park = [], []
    import random
    rnd = random.Random(7)
    y = miny
    while y < maxy:
        x = minx
        while x < maxx:
            jx, jy = x + rnd.uniform(-2, 2), y + rnd.uniform(-2, 2)
            pt = Point(jx, jy)
            if zone.contains(pt) and photo.looks_green(jx, jy):
                if not any(block[i].contains(pt) for i in tree.query(pt)):
                    (street if cl.distance(pt) < NEAR else park).append((jx, jy))
            x += STEP
        y += STEP
    print('street', len(street), 'park', len(park), 'photo tiles', len(photo.tiles))
    m['street'] = [int(round(v / u)) for p in street for v in p]
    m['trees'] = [int(round(v / u)) for p in park for v in p]
    json.dump(m, open(dst, 'w'), separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    main()
