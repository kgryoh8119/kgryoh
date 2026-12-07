#!/usr/bin/env python3
"""国土地理院のタイル（fetch_gsi.py で取得）から、湘南国際マラソンのコースと沿道の街のデータを作る。

  コース：道路中心線（experimental_rdcl）の国道・高速・県道で経路を探し、
          大磯西IC → 江の島入口（折り返し①）→ 西湘二宮IC（折り返し②）→ 大磯プリンスホテル を通す。
          折り返し②の位置は全長がちょうど 42.195km になるように道の上で動かす。
  街　　：ベクトルタイル（experimental_bvmap）の建物・道路・鉄道・川や海・海岸線・地名を、コースから一定の幅の中だけ。

出力：shonan/data/map.json（座標は原点 35.31N 139.37E からのメートル、x 東・y 北、0.5m 単位の整数）
出典：国土地理院（地理院タイル：ベクトルタイル提供実験・道路中心線）

使い方：python3 -I build_map.py <cache_dir> shonan/data/map.json   （mapbox-vector-tile と shapely が要る）
"""
import glob, heapq, json, math, os, sys
import mapbox_vector_tile as mvt
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.strtree import STRtree

Z = 16
LAT0, LON0 = 35.31, 139.37
if os.environ.get('MAP_ORIGIN'): LAT0, LON0 = map(float, os.environ['MAP_ORIGIN'].split(','))  # ほかの大会（東京：35.685,139.755）
KY = 111320.0
KX = 111320.0 * math.cos(math.radians(LAT0))

def xy(lat, lon): return ((lon - LON0) * KX, (lat - LAT0) * KY)

def tile_ll(x, y, px, py, ext):
    n = 2 ** Z
    X = x + px / ext; Y = y + 1 - py / ext
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * Y / n)))), X / n * 360 - 180

# 通る所（緯度・経度）。地理院の地名ラベルの位置から
WP = {
    'start':  (35.30154, 139.28867),  # スタートライン：西湘バイパス、大磯西IC の東（第3駐車場の前、入口ランプの合流点）。大会のスタート誘導資料の航空写真から
    'ic':     (35.30116, 139.28688),  # 大磯西IC（第8関門）
    'turn1':  (35.30743, 139.48447),  # 江の島入口交差点（片瀬橋を渡った先、弁天橋の付け根）。大会のコース情報「江の島入口付近（折り返し）」
    'turn2':  (35.29635, 139.26264),  # 西湘二宮IC
    'finish': (35.30101, 139.28625),  # バイパスから第1駐車場へ入る所（大磯西IC の西）。ここから FIN_TAIL を通ってフィニッシュ
    'turn10': (35.31523, 139.33957),  # 虹ケ浜交差点（10km の折り返し）
}

# フィニッシュまでの最後（地図の座標 m）：バイパスから第1駐車場の東の端へ入り、北へ上がって左へ回り、駐車場の中を西へ。
# 大会の「フィニッシュ管理」資料（2025）：フィニッシュゲートは大磯プリンスホテル第1駐車場。ゴールの後は計測マット 15m → 10m → メダル渡し 20m → 計測タグ回収 20m → 荷物エリアへ。
# 向きは当日のゴール写真（ゲートの向こうに大磯ロングビーチのスライダー、左に低い太陽）から西向き。曲がり方は航空写真の舗装から推定
# フィニッシュへ：東向きのバイパスから北の出口へ上がり、橋の手前で西へ回って折り返し、駐車場の東の端を南へ下りて、西向きにゴール
# （大会のアクセスマップに参加者が描いた実際の道筋と、航空写真から）
FIN_X = -7592
SHIFT_TURN1 = False  # 第8関門を 37.1km に合わせるために折り返しを手前へ動かすか（しない：折り返しは江の島入口交差点のまま）
FIN_TAIL = [(-7592, -991), (-7578, -980), (-7574, -968), (-7572, -952), (-7576, -928), (-7582, -908), (-7586, -888), (-7589, -872),
            (-7594, -862), (-7608, -860), (-7628, -856), (-7645, -853), (-7655, -857), (-7651, -866), (-7636, -871), (-7612, -875),
            (-7602, -883), (-7600, -910), (-7601, -938), (-7606, -952), (-7620, -959), (-7645, -965), (-7665, -971)]

ROAD_W = {'3m未満': 2.5, '3m-5.5m未満': 4.5, '5.5m-13m未満': 8, '13m-19.5m未満': 15, '19.5m以上': 22}

def load_roads(cache):
    feats = []
    for f in glob.glob(os.path.join(cache, 'rd', '*.geojson')):
        b = open(f, 'rb').read()
        if not b: continue
        for ft in json.loads(b)['features']:
            p = ft['properties']; g = ft['geometry']
            lines = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []
            for ln in lines:
                pts = [xy(c[1], c[0]) for c in ln]
                if len(pts) >= 2:
                    feats.append({'ctg': p['rdCtg'], 'mw': p['motorway'], 'w': ROAD_W.get(p['rnkWidth'], 4), 'type': p['type'], 'pts': pts, 'state': p.get('state', ''), 'lv': p.get('lvOrder', 0)})
    return feats

def graph(feats):
    nodes = {}; adj = {}
    def key(p): return (round(p[0] * 2), round(p[1] * 2))  # 0.5m で同じ点
    for f in feats:
        if f['ctg'] not in ('国道', '高速自動車国道等', '都道府県道'): continue
        cost = 1.0 if f['ctg'] != '都道府県道' else 1.6
        if f['w'] < 8: cost *= 1.5
        pts = f['pts']
        for a, b in zip(pts, pts[1:]):
            ka, kb = key(a), key(b)
            nodes[ka] = a; nodes[kb] = b
            d = math.dist(a, b)
            adj.setdefault(ka, []).append((kb, d * cost, d))
            adj.setdefault(kb, []).append((ka, d * cost, d))
    return nodes, adj

def nearest(nodes, p, adj):
    return min((k for k in nodes if len(adj.get(k, [])) > 0), key=lambda k: math.dist(nodes[k], p))

def path(nodes, adj, a, b):
    dist = {a: 0}; prev = {}; pq = [(0, a)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == b: break
        if d > dist[u]: continue
        for v, c, _ in adj[u]:
            nd = d + c
            if nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = u; heapq.heappush(pq, (nd, v))
    out = [b]
    while out[-1] != a: out.append(prev[out[-1]])
    return [nodes[k] for k in reversed(out)]

def length(pts): return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))

def cut(pts, d):
    """線を始点から d の所で切った前半"""
    acc = 0; out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        s = math.dist(a, b)
        if acc + s >= d:
            u = (d - acc) / s if s else 0
            out.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)); return out
        acc += s; out.append(b)
    return out

def simplify(pts, tol=1.5):
    return list(LineString(pts).simplify(tol, preserve_topology=False).coords)

def clip_to(leg, sgn):
    """バイパスの上の道筋を、出口（x = FIN_X）で終わるように切る。sgn = +1：西から東向きに来る、-1：東から西向きに来る"""
    leg = list(leg)
    while len(leg) > 1 and (leg[-2][0] - FIN_X) * sgn >= 0: leg.pop()
    a, b = leg[-2], leg[-1]
    u = (FIN_X - a[0]) / ((b[0] - a[0]) or 1e-9)
    leg[-1] = (FIN_X, a[1] + (b[1] - a[1]) * u) if 0 <= u <= 1 else leg[-1]
    leg.append(FIN_TAIL[0])
    return leg

def q(v): return int(round(v * 2))
def flat(pts): return [c for p in pts for c in (q(p[0]), q(p[1]))]

def main():
    cache, dst = sys.argv[1], sys.argv[2]
    feats = load_roads(cache)
    nodes, adj = graph(feats)
    W = {k: xy(*v) for k, v in WP.items()}
    n = {k: nearest(nodes, p, adj) for k, p in W.items()}
    legA = path(nodes, adj, n['start'], n['turn1'])           # 大磯西IC → 江の島
    legB = path(nodes, adj, n['turn1'], n['turn2'])           # 江の島 → 二宮（往路の逆）
    # 二宮 → 大磯西IC はふつう legB の最後の部分を戻る。ゴールはそこからホテルへ
    # フル：東向きにバイパスを来るので、入口（x = -7612）より東の所は切ってから駐車場へ曲がる（10km は西向きに来るのでそのまま）
    legC = path(nodes, adj, n['turn2'], n['finish'])
    legC = clip_to(legC, +1) + FIN_TAIL[1:]
    # 折り返し①の位置合わせ：第8関門（大磯西IC）が 37.1km になるよう、江の島側の折り返しを道の上で手前へ動かす
    ic = Point(xy(*WP['ic']))
    lsB = LineString(legB)
    b_ic = lsB.project(ic)
    delta = (length(legA) + b_ic - 37100) / 2
    print(f'turn1 shift {delta:.0f} m (A {length(legA):.0f}, 江の島→大磯西IC {b_ic:.0f})')
    if delta > 0 and SHIFT_TURN1:
        legA = cut(legA, length(legA) - delta)
        legB = list(reversed(cut(list(reversed(legB)), length(legB) - delta)))
        legB[0] = legA[-1]
    A, B, C = length(legA), length(legB), length(legC)
    total = A + B + C
    print(f'legs A {A:.0f} B {B:.0f} C {C:.0f} total {total:.0f}')
    # 全長：地図の道の中心線は、公式の測り方（ランナーの最短の線）より少し長い。そこで、復路の第8関門（大磯西IC、公式 37.1km）が
    # 実際の大磯西IC に来るように、コース全体を同じ比率で換算する（画面の距離は 公式の km × 全長/42.195km）。
    # 二宮側の折り返し点を道の上で前後させて、その全長にする（B と C の重なりの部分）
    gate8 = A + b_ic
    target = gate8 * 42195 / 37100 if not SHIFT_TURN1 else 42195
    print(f'大磯西IC（復路） {gate8:.0f} m → 全長 {target:.0f} m（比 {target / 42195:.4f}）')
    extra = target - total
    # B の終わりを extra/2 だけ延ばす／縮める：縮めるときは B を切り、C を同じだけ短い所から始める
    if extra < 0:
        B2 = cut(legB, B + extra / 2)
        Crev = list(reversed(legC)); C2 = list(reversed(cut(Crev, C + extra / 2)))
    else:
        # 延ばすときは二宮ICより西へ、西湘バイパスの上を進んで戻る
        wn = nearest(nodes, xy(35.2915, 139.2400), adj)
        legW = cut(path(nodes, adj, n['turn2'], wn), extra / 2)
        print(f'二宮から西へ {length(legW):.0f} m 延ばす')
        B2 = legB + legW[1:]; C2 = list(reversed(legW)) + legC[1:]
    course = legA + B2[1:] + C2[1:]
    course = simplify(course, 0.8)
    L = length(course)
    turn1 = length(legA); turn2 = turn1 + length(B2)
    print(f'course {L:.1f} m, turn1 {turn1:.0f} turn2 {turn2:.0f}')

    # 10km：スタート → 虹ケ浜で折り返し → スタートの所 → ゴール
    n10 = nearest(nodes, W['turn10'], adj)
    out10 = path(nodes, adj, n['start'], n10)
    tailC = clip_to(path(nodes, adj, n['start'], n['finish']), -1) + FIN_TAIL[1:]
    tail = length(tailC)
    half = (10000 - tail) / 2
    out10c = cut(out10, half) if length(out10) >= half else out10
    c10 = out10c + list(reversed(out10c))[1:] + tailC[1:]
    c10 = simplify(c10, 0.8)
    print(f'10km {length(c10):.1f} m, turn at {length(out10c):.0f} (虹ケ浜まで {length(out10):.0f})')

    corridor = LineString(course).buffer(800)
    near = LineString(course).buffer(1600)

    # ベクトルタイル
    bld, rails, water, coast, labels = [], [], [], [], []
    for f in glob.glob(os.path.join(cache, 'bv', '*.pbf')):
        b = open(f, 'rb').read()
        if not b: continue
        tx, ty = map(int, os.path.basename(f)[:-4].split('_'))
        d = mvt.decode(b)
        def conv(c, ext): return [xy(*tile_ll(tx, ty, p[0], p[1], ext)) for p in c]
        for lname, lay in d.items():
            ext = lay['extent']
            for ft in lay['features']:
                g = ft['geometry']; p = ft['properties']; t = g['type']
                if lname == 'building' and t in ('Polygon', 'MultiPolygon'):
                    polys = [g['coordinates']] if t == 'Polygon' else g['coordinates']
                    for poly in polys:
                        ring = conv(poly[0], ext)
                        if len(ring) < 4: continue
                        c = Polygon(ring)
                        if not c.is_valid or c.area < 12: continue
                        if not corridor.intersects(c.centroid): continue
                        bld.append((ring[:-1], p.get('ftCode', 3101), c.area))
                elif lname == 'railway' and t in ('LineString', 'MultiLineString'):
                    lines = [g['coordinates']] if t == 'LineString' else g['coordinates']
                    for ln in lines:
                        pts = conv(ln, ext)
                        if near.intersects(LineString(pts)): rails.append(pts)
                elif lname == 'waterarea' and t in ('Polygon', 'MultiPolygon'):
                    polys = [g['coordinates']] if t == 'Polygon' else g['coordinates']
                    for poly in polys:
                        rings = [conv(r, ext) for r in poly]
                        if len(rings[0]) < 4: continue
                        pg = Polygon(rings[0], [h for h in rings[1:] if len(h) >= 4])
                        if pg.is_valid and near.intersects(pg): water.append(pg)
                elif lname == 'coastline' and t in ('LineString', 'MultiLineString'):
                    lines = [g['coordinates']] if t == 'LineString' else g['coordinates']
                    for ln in lines: coast.append(conv(ln, ext))
                elif lname == 'label' and t == 'Point':
                    k = p.get('knj', '')
                    if p.get('annoCtg') in (412, 413, 422, 431, 531, 534, 870, 352, 651, 322) and k:
                        pt = conv([g['coordinates']], ext)[0]
                        if near.intersects(Point(pt)): labels.append((k, pt, p.get('annoCtg')))

    # 道路（コースの近くだけ、細い道は 650m の帯の中だけ）
    roads = []
    for f in feats:
        if f['type'] in ('徒歩道', '石段', '庭園路'): continue
        ls = LineString(f['pts'])
        zone = near if f['w'] >= 8 else corridor
        if zone.intersects(ls): roads.append((simplify(f['pts'], 1.0), f['w'], 1 if f['ctg'] in ('国道', '高速自動車国道等') else 0))

    # 海岸線をつないで長い線にする（陸と海を分けるのに使う）
    # 水面（川・海）をまとめる。帯の外の沖は「コースの南側の大きな海」として足す
    from shapely.ops import unary_union
    from shapely.geometry import box
    wat = unary_union([w.buffer(0) for w in water]).buffer(0.5).buffer(-0.5)
    xs = [p[0] for p in course]; ys = [p[1] for p in course]
    big = box(min(xs) - 15000, min(ys) - 20000, max(xs) + 15000, max(ys) + 15000)
    # コースの帯の外のうち、南（沖）の側だけを海にする。帯だけでは両端を回り込んで北（内陸）までつながるので、
    # コースの西の端からは西へ、東の端からは東へ、細い区切りの線を箱の端まで引いて南北に分ける
    iw = min(range(len(xs)), key=lambda i: xs[i]); ie = max(range(len(xs)), key=lambda i: xs[i])
    walls = LineString([(big.bounds[0] - 1, ys[iw]), (xs[iw], ys[iw])]).union(LineString([(xs[ie], ys[ie]), (big.bounds[2] + 1, ys[ie])])).buffer(1)
    outside = big.difference(LineString(course).buffer(1450).union(walls))
    parts = list(outside.geoms) if outside.geom_type == 'MultiPolygon' else [outside]
    far = [g for g in parts if g.contains(Point(sum(xs) / len(xs), min(ys) - 15000))]
    sea = unary_union([wat] + far).simplify(1.0)
    seas = list(sea.geoms) if sea.geom_type == 'MultiPolygon' else [sea]
    seas = [g for g in seas if g.area > 400]
    # 湘南の松林（砂防林）：コースの海側 15〜80m、水でも建物でもない所に木を置く（地図に林の範囲は無いので推定）
    import random
    random.seed(7)
    btree = STRtree([Polygon(r) for r, _, _ in bld])
    ls = LineString(legA)
    trees = []
    s0 = 0.0
    while s0 < ls.length:
        p0 = ls.interpolate(s0); p1 = ls.interpolate(min(ls.length, s0 + 5))
        dx, dy = p1.x - p0.x, p1.y - p0.y; L0 = math.hypot(dx, dy) or 1
        nx, ny = dy / L0, -dx / L0  # 進む向きの右（東へ進むとき南＝海側）
        for _ in range(3):
            off = random.uniform(15, 80)
            pt = Point(p0.x + nx * off + random.uniform(-4, 4), p0.y + ny * off + random.uniform(-4, 4))
            if sea.contains(pt): continue
            if btree.query(pt.buffer(4), predicate='intersects').size: continue
            trees.append((pt.x, pt.y))
        s0 += 7
    # 西湘バイパス（自動車専用道）の区間：沿道に人がいない。地理院の道路の motorway の印は抜けが多いので、
    # 大磯東IC より西のコースを西湘バイパスとみなす（大磯西IC のスタート・ゴールの会場の周り 700m は除く）
    x_east = xy(35.31235, 139.32558)[0]
    venue = Point(W['start']).buffer(700).union(Point(W['finish']).buffer(500))
    cl = LineString(course); bp = []
    k = 0.0
    while k <= cl.length:
        pt = cl.interpolate(k)
        bp.append('1' if pt.x < x_east and not venue.contains(pt) else '0')
        k += 50
    coast = merge_lines(coast)
    labels = dedupe_labels(labels)
    from shapely.prepared import prep
    psea = prep(sea)
    # 橋：幅 8m 以上の道路で、川・海の上を通る所（両側とも水の所）
    bridges = []
    for f in feats:
        if f['w'] < 8 or f['type'] in ('徒歩道', '石段', '庭園路'): continue
        run = []
        pts = f['pts']
        for a, b in zip(pts, pts[1:]):
            segs = max(1, int(math.dist(a, b) / 6))
            for k in range(segs):
                p0 = (a[0] + (b[0] - a[0]) * k / segs, a[1] + (b[1] - a[1]) * k / segs)
                p1 = (a[0] + (b[0] - a[0]) * (k + 1) / segs, a[1] + (b[1] - a[1]) * (k + 1) / segs)
                if psea.contains(Point((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)):
                    if not run: run = [p0]
                    run.append(p1)
                elif run:
                    if length(run) > 12: bridges.append((run, f['w']))
                    run = []
        if run and length(run) > 12: bridges.append((run, f['w']))
    def both_sides_water(r, w):
        ok = n = 0
        for a, b in zip(r, r[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2; o = w / 2 + 12
            n += 1
            if psea.contains(Point(mx - dy / l * o, my + dx / l * o)) and psea.contains(Point(mx + dy / l * o, my - dx / l * o)): ok += 1
        return n and ok / n >= 0.6
    bridges = [(r, w) for r, w in bridges if near.intersects(LineString(r)) and both_sides_water(r, w)]
    dem = build_dem(cache, course, psea)
    print('bridges', len(bridges), 'dem', dem['nx'], dem['ny']); print('buildings', len(bld), 'roads', len(roads), 'rails', len(rails), 'water', len(seas), 'trees', len(trees), 'bp', ''.join(bp).count('1') * 50, 'coast', len(coast), 'labels', len(labels))

    out = {
        'origin': [LAT0, LON0], 'unit': 0.5,
        'source': '国土地理院 地理院タイル（ベクトルタイル提供実験・道路中心線）を加工して作成',
        'course': flat(course), 'L': round(L, 1), 'turns': [round(turn1, 1), round(turn2, 1)],
        'course10': flat(c10), 'L10': round(length(c10), 1), 'turns10': [round(length(out10c), 1)],
        'wp': {k: [q(v[0]), q(v[1])] for k, v in W.items()},
        'buildings': [[c, h] for c, h in ((flat(r), code_h(code, area)) for r, code, area in bld)],
        'roads': [[flat(p), w, m] for p, w, m in roads],
        'rails': [flat(simplify(p, 1.5)) for p in rails],
        'water': [[flat(list(g.exterior.coords)[:-1])] + [flat(list(h.coords)[:-1]) for h in g.interiors] for g in seas],
        'trees': flat(trees),
        'bp': ''.join(bp),
        'coast': [flat(simplify(p, 1.0)) for p in coast],
        'labels': [[k, q(p[0]), q(p[1]), c] for k, p, c in labels],
        'dem': dem,
        'bridges': [[flat(simplify(r, 0.5)), w] for r, w in bridges],
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('->', dst, os.path.getsize(dst) // 1024, 'KB')

def build_dem(cache, course, psea):
    """標高を 25m の格子に（デシメートルの int16、海と値の無い所は -3m）。江の島の山や大磯の丘のため"""
    import base64, io
    import numpy as np
    from PIL import Image
    tiles = {}
    def load(name, z, x, y):
        k = (name, z, x, y)
        if k not in tiles:
            pth = os.path.join(cache, 'dem', f'{name}_{z}_{x}_{y}.png')
            arr = None
            if os.path.exists(pth) and os.path.getsize(pth) > 0:
                im = np.asarray(Image.open(pth).convert('RGB')).astype(np.int64)
                v = im[:, :, 0] * 65536 + im[:, :, 1] * 256 + im[:, :, 2]
                h = np.where(v < 2 ** 23, v * 0.01, (v - 2 ** 24) * 0.01)
                arr = np.where(v == 2 ** 23, np.nan, h)
            tiles[k] = arr
        return tiles[k]
    def elev(lat, lon):
        for name, z in (('dem5a_png', 15), ('dem10b_png', 14)):
            n = 2 ** z * 256
            gx = (lon + 180) / 360 * n
            gy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
            t = load(name, z, int(gx // 256), int(gy // 256))
            if t is None: continue
            v = t[int(gy % 256), int(gx % 256)]
            if not np.isnan(v): return float(v)
        return None
    xs = [p[0] for p in course]; ys = [p[1] for p in course]
    step = 25.0
    x0, x1 = min(xs) - 2600, max(xs) + 2600
    y0, y1 = min(ys) - 2600, max(ys) + 2600
    nx, ny = int((x1 - x0) / step) + 1, int((y1 - y0) / step) + 1
    out = np.full((ny, nx), -30, dtype=np.int16)
    for j in range(ny):
        lat = LAT0 + (y0 + j * step) / KY
        for i in range(nx):
            lon = LON0 + (x0 + i * step) / KX
            h = elev(lat, lon)
            if h is not None: out[j, i] = int(round(max(-3, h) * 10))
            elif not psea.contains(Point(x0 + i * step, y0 + j * step)): out[j, i] = 10  # 値の無い陸は 1m
    return {'x0': round(x0, 1), 'y0': round(y0, 1), 'step': step, 'nx': nx, 'ny': ny,
            'h': base64.b64encode(out.astype('<i2').tobytes()).decode()}

def code_h(code, area):
    """建物の高さ（m）。地理院の建物には高さが無いので、種類（普通・堅ろう・高層）と面積から階数を決める。
    郊外の沿道に多い大きさ：木造の家は 2 階、鉄筋の建物は小さいもので 3 階前後、大きくなるほど高いが、
    とても広い建物（店・工場・学校）は低い。高層建物（地理院の区分）は 10〜14 階。1 階 3.1m"""
    h0 = math.sin(area * 12.9898) * 43758.5453; h0 -= math.floor(h0)  # 面積から決まる 0〜1
    if code == 3103: return round(0.6 + 3.1 * (10 + int(h0 * 5)), 1)
    if code == 3102:
        if area > 2500: fl = 2 + int(h0 * 3)                     # 店・工場・学校など
        else: fl = max(2, min(9, round(1.6 + math.sqrt(area) / 10 + h0 * 1.8)))
        return round(0.6 + 3.1 * fl, 1)
    fl = 1 if area < 45 else (2 if area < 400 or h0 < 0.7 else 3)
    return round(0.4 + 2.9 * fl + (0.8 if area > 150 else 0), 1)

def merge_lines(lines):
    lines = [l for l in lines if len(l) >= 2]
    changed = True
    while changed:
        changed = False
        for i in range(len(lines)):
            for j in range(len(lines)):
                if i == j: continue
                a, b = lines[i], lines[j]
                if math.dist(a[-1], b[0]) < 2.5:
                    lines[i] = a + b[1:]; lines.pop(j); changed = True; break
                if math.dist(a[-1], b[-1]) < 2.5:
                    lines[i] = a + list(reversed(b))[1:]; lines.pop(j); changed = True; break
            if changed: break
    return lines

def dedupe_labels(labels):
    seen = {}; out = []
    for k, p, c in labels:
        if k in seen and math.dist(seen[k], p) < 600: continue
        seen[k] = p; out.append((k, p, c))
    return out

if __name__ == '__main__':
    main()
