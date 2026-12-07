#!/usr/bin/env python3
"""国土地理院のタイル（fetch_gsi.py で取得）から、東京マラソン2026のコースと沿道の街のデータを作る。

  コース：道路中心線（experimental_rdcl）の上で、通る点（WP）を順に最短の道でつなぐ（首都高などの自動車専用道は使わない）。
          通る点は公式のコース説明（ガイドブック 2026「コースマップ」・公式サイトの通過予想時刻の地点）から、
          交差点・橋・駅などの地図の位置で決めた。各点の公式の km と、地図の上の距離を並べて出す（確かめ用）。
  10.7km：須田町交差点までフルと同じで、中央通りを南へ日本橋（コングレスクエア日本橋の前）まで。
  街　　：ベクトルタイル（experimental_bvmap）の建物・道路・鉄道・川・地名を、コースから一定の幅の中だけ。

出力：shonan/data/tokyo2026/map.json（座標は原点 35.685N 139.755E からのメートル、x 東・y 北、0.5m 単位の整数）
出典：国土地理院（地理院タイル：ベクトルタイル提供実験・道路中心線・標高タイル）

使い方：python3 -I build_map_tokyo.py <cache_dir> shonan/data/tokyo2026/map.json   （mapbox-vector-tile・shapely・numpy・PIL）
"""
import glob, heapq, importlib.util, json, math, os, sys
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('bm', os.path.join(HERE, 'build_map.py'))
bm = importlib.util.module_from_spec(spec); spec.loader.exec_module(bm)

LAT0, LON0 = 35.685, 139.755
KY = 111320.0
KX = 111320.0 * math.cos(math.radians(LAT0))
bm.LAT0, bm.LON0, bm.KX, bm.KY = LAT0, LON0, KX, KY  # build_map の xy・DEM も同じ原点で


def xy(lat, lon): return ((lon - LON0) * KX, (lat - LAT0) * KY)


# 通る点：名前・緯度・経度・公式の km（分かる所）・'T' は折り返し
WP = [
    # ガイドブック 2026 のスタートエリアマップ・コースマップ：都庁通り（第一本庁舎と都民広場の間）を南へスタート →
    # 都庁南を左 → 議事堂南を左 → 議事堂通りを北へ → 議事堂北を右（北通り）
    ('スタート 都庁通り（都民広場の北）', 35.69015, 139.69225, 0.0, '', 8),
    # 都庁通りは高架（2 階）で、地図の道の線が都庁南の交差点とつながっていないので、ここまではまっすぐの線でつなぐ（'S'）
    ('都庁南', 35.68884, 139.69252, None, 'S', 8),
    ('議事堂南', 35.68903, 139.69385, None, 'S', 8),
    ('議事堂北', 35.69238, 139.69307, None, 'S', 8),
    ('新宿三井ビル前（北通り）', 35.69262, 139.69600, 1.0, ''),
    ('新宿大ガード西', 35.69440, 139.69930, None, ''),
    ('新宿ピカデリー前（靖国通り）', 35.69330, 139.70420, 2.0, ''),
    ('富久町西', 35.69160, 139.71300, 3.0, ''),
    ('合羽坂下', 35.69240, 139.72600, 4.0, ''),
    ('市谷見附（第1関門）', 35.69200, 139.73510, 4.9, ''),
    ('武蔵野美術大学 市ヶ谷キャンパス前', 35.69550, 139.73860, 5.0, ''),
    ('東京理科大学双葉ビル前（飯田橋）', 35.69990, 139.74230, 6.0, ''),
    ('後楽橋・水道橋交差点', 35.70230, 139.75550, 7.0, ''),
    ('神保町交差点', 35.69560, 139.75770, None, ''),
    ('淡路町交差点', 35.69540, 139.76750, 9.0, ''),
    ('須田町交差点（第2関門）', 35.69500, 139.77060, 9.2, ''),
    ('秋葉原（中央通り）', 35.70000, 139.77170, 10.0, ''),
    ('上野広小路 折り返し', 35.70560, 139.77250, 10.6, 'T'),
    ('JR 外神田ビル前', 35.70200, 139.77190, 11.0, ''),
    ('神田（中央通り）', 35.69150, 139.77200, 12.0, ''),
    ('三井本館前', 35.68660, 139.77320, 13.0, ''),
    ('日本橋交差点', 35.68220, 139.77370, None, ''),
    ('茅場町交差点', 35.68000, 139.77930, None, ''),
    ('浜町中ノ橋交差点', 35.68700, 139.78690, None, ''),
    ('久松町交差点（第3関門）', 35.68880, 139.78450, 15.4, ''),
    ('浅草橋交差点', 35.69570, 139.78520, None, ''),
    ('蔵前一丁目交差点', 35.70159, 139.78923, 17.0, ''),
    ('駒形橋西詰交差点', 35.70810, 139.79560, 18.0, ''),
    ('雷門交差点（並木通り）', 35.71060, 139.79590, None, '', 8),
    ('吾妻橋交差点', 35.71070, 139.79770, None, ''),
    ('駒形（江戸通り）', 35.70600, 139.79440, 19.0, ''),
    ('蔵前一丁目（2 回目）', 35.70175, 139.78935, None, ''),
    ('蔵前橋の上', 35.70100, 139.79350, 20.0, ''),
    ('石原一丁目交差点', 35.70060, 139.79790, None, ''),
    ('緑一丁目交差点（第4関門）', 35.69440, 139.79790, 20.9, ''),
    ('清澄（清澄通り）', 35.68100, 139.79760, None, ''),
    ('門前仲町交差点', 35.67270, 139.79560, None, ''),
    ('富岡八幡宮 折り返し', 35.67210, 139.79830, 23.95, 'T'),
    ('門前仲町（戻り）', 35.67290, 139.79550, None, ''),
    ('深川一丁目交差点（第5関門）', 35.67700, 139.79700, 24.7, ''),
    ('緑一丁目交差点', 35.69440, 139.79790, 27.0, ''),
    ('石原一丁目（戻り）', 35.70060, 139.79790, None, ''),
    ('蔵前橋の上（戻り）', 35.70100, 139.79350, 28.0, ''),
    ('蔵前一丁目（戻り）', 35.70159, 139.78923, None, ''),
    ('浅草橋交差点（第6関門）', 35.69570, 139.78520, 29.2, ''),
    ('久松町（戻り）', 35.68880, 139.78450, None, ''),
    ('浜町中ノ橋（戻り）', 35.68700, 139.78690, 30.0, ''),
    ('茅場町（戻り）', 35.68000, 139.77930, None, ''),
    ('日本橋交差点（戻り）', 35.68220, 139.77370, None, ''),
    ('日本橋高島屋前', 35.68090, 139.77270, 32.0, ''),
    ('京橋', 35.67700, 139.77050, None, ''),
    ('銀座四丁目交差点', 35.67170, 139.76500, None, ''),
    ('数寄屋橋交差点（第7関門）', 35.67300, 139.76300, 33.5, ''),
    ('日比谷交差点', 35.67490, 139.75960, None, ''),
    ('内幸町交差点', 35.67050, 139.75680, None, ''),
    ('御成門', 35.66050, 139.75160, None, ''),
    ('芝公園（日比谷通り）', 35.65600, 139.75100, 36.0, ''),
    ('田町駅 折り返し', 35.64650, 139.74660, 37.5, 'T'),
    ('芝公園グランド前交差点（第8関門）', 35.65450, 139.75050, 38.5, ''),
    ('内幸町交差点（戻り）', 35.67050, 139.75680, 40.5, ''),
    ('日比谷交差点（戻り）', 35.67490, 139.75960, 41.0, ''),
    ('仲通り（晴海通りの角）', 35.67540, 139.76250, None, '', 13),
    ('郵船ビルディング前（仲通り）', 35.68060, 139.76330, 42.0, '', 5.5),
    ('行幸通り（仲通りの角）', 35.68170, 139.76370, None, '', 5.5),
    ('フィニッシュ 東京駅前・行幸通り', 35.68250, 139.76250, 42.195, ''),
]
# 10.7km：須田町からまっすぐ中央通りを南へ、日本橋の北詰まで
WP10_TAIL = [('今川橋（中央通り）', 35.69100, 139.77210), ('10.7km フィニッシュ 日本橋', 35.68420, 139.77440)]

# 自動車専用道・歩道は使わない。広い道ほど通りやすい
BAD_TYPE = ('徒歩道', '石段', '庭園路', '階段', '横断歩道', '歩道', '自転車道')


NODE_W = {}  # 点ごとの、つながる道の一番広い幅


def graph(feats):
    nodes, adj = {}, {}
    def key(p): return (round(p[0] * 2), round(p[1] * 2))
    for f in feats:
        if f['ctg'].startswith('高速') or f['mw'] == 1 or f['type'] in BAD_TYPE: continue
        cost = 1.0 if f['w'] >= 13 else 1.25 if f['w'] >= 8 else 2.2 if f['w'] >= 4.5 else 5
        pts = f['pts']
        for a, b in zip(pts, pts[1:]):
            ka, kb = key(a), key(b); nodes[ka] = a; nodes[kb] = b
            NODE_W[ka] = max(NODE_W.get(ka, 0), f['w']); NODE_W[kb] = max(NODE_W.get(kb, 0), f['w'])
            d = math.dist(a, b)
            adj.setdefault(ka, []).append((kb, d * cost, d)); adj.setdefault(kb, []).append((ka, d * cost, d))
    return nodes, adj


def nearest(nodes, p, adj, minw=0):
    return min((k for k in nodes if adj.get(k) and NODE_W.get(k, 0) >= minw), key=lambda k: math.dist(nodes[k], p))


def route(nodes, adj, pts, minw=None, straight=None):
    """点の間を地図の道でつなぐ。straight[i] が真なら、点 i-1 → i はまっすぐの線（地図の道がつながっていない所）"""
    out = []
    ks = [nearest(nodes, p, adj, (minw or [8] * len(pts))[i]) for i, p in enumerate(pts)]
    st = straight or [False] * len(pts)
    legs = []
    for i, (a, b) in enumerate(zip(ks, ks[1:])):
        if st[i + 1]:
            p0 = pts[i] if (i == 0 or st[i]) else nodes[a]; p1 = pts[i + 1]
            n = max(1, int(math.dist(p0, p1) // 10))
            leg = [(p0[0] + (p1[0] - p0[0]) * k / n, p0[1] + (p1[1] - p0[1]) * k / n) for k in range(n + 1)]
        else:
            leg = bm.path(nodes, adj, a, b)
            if st[i]: leg = [pts[i]] + leg
        legs.append(leg)
        out = leg if not out else out + leg[1:]
    return out, legs, ks


def main():
    cache, dst = sys.argv[1], sys.argv[2]
    feats = bm.load_roads(cache)
    print('roads', len(feats))
    nodes, adj = graph(feats)
    P = [xy(w[1], w[2]) for w in WP]
    MINW = [w[5] if len(w) > 5 else 13 for w in WP]
    STR = ['S' in w[4] for w in WP]
    course, legs, ks = route(nodes, adj, P, MINW, STR)
    # 各点の距離（地図の上）と公式の km
    acc = 0; cum = [0.0]
    for lg in legs: acc += bm.length(lg); cum.append(acc)
    L = cum[-1]
    print(f'course {L:.0f} m（公式 42195、比 {L / 42195:.4f}）')
    for (name, _, _, km, t, *_), c, k, p in zip(WP, cum, ks, P):
        snap = math.dist(nodes[k], p)
        mark = '' if km is None else f'  公式 {km:6.2f} → 換算 {c / L * 42.195:6.2f}（差 {c / L * 42195 - km * 1000:+5.0f} m）'
        print(f'  {c / 1000:6.2f} km  {name}{mark}' + (f'  [点から {snap:.0f}m]' if snap > 25 else ''))
    turns = [cum[i] for i, w in enumerate(WP) if 'T' in w[4]]
    course = bm.simplify(course, 0.8)
    L = bm.length(course)
    # 10.7km
    i_suda = next(i for i, w in enumerate(WP) if w[0].startswith('須田町'))
    c10a = bm.cut(course, cum[i_suda]) if False else None
    head, _, _ = route(nodes, adj, P[:i_suda + 1], MINW[:i_suda + 1], STR[:i_suda + 1])
    tail, _, _ = route(nodes, adj, [P[i_suda]] + [xy(la, lo) for _, la, lo in WP10_TAIL], [13, 13, 13])
    c10 = bm.simplify(head + tail[1:], 0.8)
    print(f'10.7km {bm.length(c10):.0f} m（公式 10700、比 {bm.length(c10) / 10700:.4f}）')
    if os.environ.get('ROUTE_ONLY'):  # 経路だけ確かめる：線を緯度経度で書き出す
        ll = lambda p: [round(LAT0 + p[1] / KY, 6), round(LON0 + p[0] / KX, 6)]
        json.dump({'course': [ll(p) for p in course], 'c10': [ll(p) for p in c10]}, open(os.environ['ROUTE_ONLY'], 'w'))
        return

    line = LineString(course).union(LineString(c10))
    corridor = line.buffer(260)   # 建物（都心は建物が多いので幅をしぼる）
    near = line.buffer(900)       # 鉄道・川・太い道・地名

    import mapbox_vector_tile as mvt
    bld, rails, water, labels = [], [], [], []
    for f in glob.glob(os.path.join(cache, 'bv', '*.pbf')):
        b = open(f, 'rb').read()
        if not b: continue
        tx, ty = map(int, os.path.basename(f)[:-4].split('_'))
        d = mvt.decode(b)
        def conv(c, ext): return [xy(*bm.tile_ll(tx, ty, p[0], p[1], ext)) for p in c]
        for lname, lay in d.items():
            ext = lay['extent']
            for ft in lay['features']:
                g = ft['geometry']; p = ft['properties']; t = g['type']
                if lname == 'building' and t in ('Polygon', 'MultiPolygon'):
                    for poly in ([g['coordinates']] if t == 'Polygon' else g['coordinates']):
                        ring = conv(poly[0], ext)
                        if len(ring) < 4: continue
                        c = Polygon(ring)
                        if not c.is_valid or c.area < 15: continue
                        if not corridor.intersects(c.centroid): continue
                        bld.append((ring[:-1], p.get('ftCode', 3101), c.area))
                elif lname == 'railway' and t in ('LineString', 'MultiLineString'):
                    for ln in ([g['coordinates']] if t == 'LineString' else g['coordinates']):
                        pts = conv(ln, ext)
                        if near.intersects(LineString(pts)): rails.append(pts)
                elif lname == 'waterarea' and t in ('Polygon', 'MultiPolygon'):
                    for poly in ([g['coordinates']] if t == 'Polygon' else g['coordinates']):
                        rings = [conv(r, ext) for r in poly]
                        if len(rings[0]) < 4: continue
                        pg = Polygon(rings[0], [h for h in rings[1:] if len(h) >= 4])
                        if pg.is_valid and near.intersects(pg): water.append(pg)
                elif lname == 'label' and t == 'Point':
                    k = p.get('knj', '')
                    if p.get('annoCtg') in (412, 413, 422, 431, 531, 534, 870, 352, 651, 322, 621, 881, 885, 889, 673) and k:
                        pt = conv([g['coordinates']], ext)[0]
                        if near.intersects(Point(pt)): labels.append((k, pt, p.get('annoCtg')))
    # 地図の建物は高さが無い：PLATEAU（東京 23 区）の計測高さで置きかえる（build_plateau.py apply）。それまでの見積もり
    roads = []
    exprs = []  # 首都高などの高架（地面には描かず、橋脚の上に）。トンネル・掘割の所は描かない
    for f in feats:
        if f['type'] in BAD_TYPE or f['state'] == 'トンネル': continue
        ls = LineString(f['pts'])
        zone = near if f['w'] >= 13 else corridor
        if not zone.intersects(ls): continue
        if f['ctg'].startswith('高速') or f['mw'] == 1:
            if f['state'] == '橋・高架' and corridor.intersects(ls): exprs.append((bm.simplify(f['pts'], 1.0), max(f['w'], 8)))
            continue
        roads.append((bm.simplify(f['pts'], 1.0), f['w'], 1 if f['ctg'] in ('国道', '高速自動車国道等') else 0, 0))
    wat = unary_union([w.buffer(0) for w in water]).buffer(0.5).buffer(-0.5).simplify(1.0)
    seas = [g for g in (list(wat.geoms) if wat.geom_type == 'MultiPolygon' else [wat]) if g.area > 400]
    from shapely.prepared import prep
    psea = prep(wat)
    # 橋：幅 8m 以上の道で、両側とも水の上
    bridges = []
    for f in feats:
        if f['w'] < 8 or f['type'] in BAD_TYPE or f['ctg'].startswith('高速') or f['mw'] == 1: continue
        run = []; pts = f['pts']
        for a, b in zip(pts, pts[1:]):
            segs = max(1, int(math.dist(a, b) / 6))
            for k in range(segs):
                p0 = (a[0] + (b[0] - a[0]) * k / segs, a[1] + (b[1] - a[1]) * k / segs)
                p1 = (a[0] + (b[0] - a[0]) * (k + 1) / segs, a[1] + (b[1] - a[1]) * (k + 1) / segs)
                if psea.contains(Point((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)):
                    if not run: run = [p0]
                    run.append(p1)
                elif run:
                    if bm.length(run) > 12: bridges.append((run, f['w']))
                    run = []
        if run and bm.length(run) > 12: bridges.append((run, f['w']))
    bridges = [(r, w) for r, w in bridges if near.intersects(LineString(r))]
    dem = bm.build_dem(cache, course + c10, psea)
    labels = bm.dedupe_labels(labels)
    nb = int(L // 50) + 1
    print('buildings', len(bld), 'roads', len(roads), 'rails', len(rails), 'water', len(seas), 'bridges', len(bridges), 'labels', len(labels), 'dem', dem['nx'], dem['ny'])
    q, flat = bm.q, bm.flat
    out = {
        'origin': [LAT0, LON0], 'unit': 0.5,
        'source': '国土地理院 地理院タイル（ベクトルタイル提供実験・道路中心線・標高タイル）を加工して作成',
        'course': flat(course), 'L': round(L, 1), 'turns': [round(t * L / cum[-1], 1) for t in turns],
        'course10': flat(c10), 'L10': round(bm.length(c10), 1), 'turns10': [],
        'wp': {f'p{i}': [q(p[0]), q(p[1])] for i, p in enumerate(P)},
        'buildings': [[c, h] for c, h in ((flat(r), bm.code_h(code, area)) for r, code, area in bld)],
        'roads': [[flat(p), w, m] for p, w, m, _ in roads],
        'rails': [flat(bm.simplify(p, 1.5)) for p in rails],
        'water': [[flat(list(g.exterior.coords)[:-1])] + [flat(list(h.coords)[:-1]) for h in g.interiors] for g in seas],
        'trees': [], 'bp': '0' * nb, 'coast': [],
        'labels': [[k, q(p[0]), q(p[1]), c] for k, p, c in labels],
        'dem': dem,
        'bridges': [[flat(bm.simplify(r, 0.5)), w] for r, w in bridges],
        'expressways': [[flat(p), w] for p, w in exprs],
    }
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('->', dst, os.path.getsize(dst) // 1024, 'KB')


if __name__ == '__main__':
    main()

# 建物の高さ（PLATEAU 2025 年度、LOD1・3D Tiles）：コースが通る 8 区。tools/build_plateau.py に渡す
#   PLATEAU_TILESETS=$(python3 -c "import sys; sys.path.insert(0, 'shonan/tools'); import build_map_tokyo as b; print(','.join(b.PLATEAU_TOKYO))") PLATEAU_ORIGIN=35.685,139.755 \
#   python3 -I shonan/tools/build_plateau.py fetch <cache> shonan/data/tokyo2026/map.json
PLATEAU_TOKYO = [
    'https://assets.cms.plateau.reearth.io/assets/bd/858f21-55cb-46da-afcf-885d44eee90f/13104_shinjuku-ku_pref_2025_citygml_1_op_bldg_3dtiles_13104_shinjuku-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/3f/e07412-5455-40c0-9f64-2ac43086a209/13101_chiyoda-ku_pref_2025_citygml_1_op_bldg_3dtiles_13101_chiyoda-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/2a/2e5263-b983-44aa-838d-ad12a80e438a/13105_bunkyo-ku_pref_2025_citygml_1_op_bldg_3dtiles_13105_bunkyo-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/98/c5ff8d-d6b4-40fb-8ef9-fcca1407f9c0/13106_taito-ku_city_2025_citygml_1_op_bldg_3dtiles_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/cf/ccca91-acfc-4e01-b114-a56f63c2cd6b/13102_chuo-ku_pref_2025_citygml_1_op_bldg_3dtiles_13102_chuo-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/23/84525d-1d36-42f8-8e5d-39a0af203f51/13107_sumida-ku_pref_2025_citygml_1_op_bldg_3dtiles_13107_sumida-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/4d/ba6c87-3dd2-496e-8091-a1aa32bb83cc/13108_koto-ku_pref_2025_citygml_1_op_bldg_3dtiles_13108_koto-ku_lod1/tileset.json',
    'https://assets.cms.plateau.reearth.io/assets/71/15d8f0-c4e1-4866-8df4-e66cac71c248/13103_minato-ku_pref_2025_citygml_1_op_bldg_3dtiles_13103_minato-ku_lod1/tileset.json',
]
