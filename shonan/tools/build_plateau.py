"""
建物の高さを PLATEAU（国土交通省）の 3D 都市モデルの実測値に置きかえる。
コース沿いで建築物モデルがあるのは藤沢市だけ（2025 年度、LOD1・3D Tiles）。茅ヶ崎市・平塚市・大磯町・二宮町は
まだ整備されていないので、これまでどおり地理院の建物の種類と面積から見積もった高さのまま。

1) fetch：藤沢市の tileset.json から、コースの 700m 以内にかかる末端のタイル（b3dm）だけを落とす
2) extract：タイルの形（Draco 圧縮）を解いて建物ごとの中心と bldg:measuredHeight を取り出し、
   shonan/data/plateau_bldg.json に [x, y, 高さ] を保存（地図の座標・m）。高さは屋根の一番上まで
3) apply：map.json の建物の中に入る PLATEAU の建物の高さ（いくつも入るなら一番高いもの）を使う。
   中に無ければ 3m 以内で一番近いもの。どれも無ければ見積もりのまま。使った建物には 3 つめに 1 を付ける（world.ts が切妻の軒を棟の分だけ下げる）。

使い方：
  python3 -I build_plateau.py fetch   <cache_dir> shonan/data/map.json
  python3 -I build_plateau.py extract <cache_dir> shonan/data/plateau_bldg.json   （numpy・DracoPy が要る）
  python3 -I build_plateau.py apply   shonan/data/plateau_bldg.json shonan/data/map.json   （shapely が要る）
build_map.py で map.json を作り直したら apply をもう一度。
"""
import json, math, os, struct, sys, time, urllib.request

TILESET = ('https://assets.cms.plateau.reearth.io/assets/ef/44cc4e-632e-4765-b7ca-5fa3f0929afc/'
           '14205_fujisawa-shi_city_2025_citygml_1_op_bldg_3dtiles_lod1/tileset.json')
LAT0, LON0 = 35.31, 139.37
# ほかの大会：PLATEAU_TILESETS（tileset.json の URL をカンマで）と PLATEAU_ORIGIN（地図の原点「緯度,経度」）で切りかえる。
# 例（東京マラソン：8 区の LOD1）は tools/build_map_tokyo.py の PLATEAU_TOKYO を参照
TILESETS = os.environ['PLATEAU_TILESETS'].split(',') if os.environ.get('PLATEAU_TILESETS') else [TILESET]
if os.environ.get('PLATEAU_ORIGIN'): LAT0, LON0 = map(float, os.environ['PLATEAU_ORIGIN'].split(','))
KY = 111320; KX = 111320 * math.cos(math.radians(LAT0))
R_SEL = int(os.environ.get('PLATEAU_R', 700))


def course_pts(map_path):
    m = json.load(open(map_path)); u = m['unit']; c = m['course']
    return [(c[i] * u, c[i + 1] * u) for i in range(0, len(c), 40)]


def fetch(cache, map_path):
    pts = course_pts(map_path)
    loc = lambda lon, lat: ((math.degrees(lon) - LON0) * KX, (math.degrees(lat) - LAT0) * KY)
    sel = []
    for k, ts in enumerate(TILESETS):
        sub = f'ts{k}' if len(TILESETS) > 1 else ''
        os.makedirs(os.path.join(cache, sub, 'data'), exist_ok=True)
        tp = os.path.join(cache, sub, 'tileset.json')
        if not os.path.exists(tp): urllib.request.urlretrieve(ts, tp)
        t = json.load(open(tp))
        mine = []
        def walk(n):
            ch = n.get('children', [])
            if 'content' in n and not ch:   # 末端（一番細かい）タイルだけ
                w, s, e, nn = n['boundingVolume']['region'][:4]
                (x0, y0), (x1, y1) = loc(w, s), loc(e, nn)
                if any(x0 - R_SEL < x < x1 + R_SEL and y0 - R_SEL < y < y1 + R_SEL for x, y in pts): mine.append(n['content']['uri'])
            for c in ch: walk(c)
        walk(t['root'])
        base = ts.rsplit('/', 1)[0]
        for uri in mine:
            p = os.path.join(cache, sub, uri)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            for tr in range(4):
                try:
                    if not os.path.exists(p): urllib.request.urlretrieve(base + '/' + uri, p)
                    break
                except OSError as e:
                    print('retry', uri, e); time.sleep(2)
        sel += [os.path.join(sub, u) for u in mine]
        print(ts.rsplit('/', 2)[-2], len(mine))
    json.dump(sel, open(os.path.join(cache, 'sel.json'), 'w'))
    print('tiles', len(sel))


def ecef2ll(x, y, z):
    import numpy as np
    a = 6378137.0; e2 = 6.69437999014e-3; b = a * math.sqrt(1 - e2); ep2 = (a * a - b * b) / (b * b)
    p = np.hypot(x, y); th = np.arctan2(z * a, p * b)
    lat = np.arctan2(z + ep2 * b * np.sin(th) ** 3, p - e2 * a * np.cos(th) ** 3)
    return np.degrees(np.arctan2(y, x)), np.degrees(lat)


def extract(cache, out):
    import numpy as np, DracoPy
    DT = {'DOUBLE': '<f8', 'FLOAT': '<f4', 'INT': '<i4', 'UNSIGNED_INT': '<u4', 'SHORT': '<i2',
          'UNSIGNED_SHORT': '<u2', 'BYTE': 'i1', 'UNSIGNED_BYTE': 'u1'}
    res = {}
    for uri in json.load(open(os.path.join(cache, 'sel.json'))):
        f = open(os.path.join(cache, uri), 'rb').read()
        if f[:4] == b'glTF':  # 3D Tiles 1.1（台東区など）：属性の表に中心の経度・緯度（_x・_y）と高さがある
            jl, _ = struct.unpack('<II', f[12:20]); G = json.loads(f[20:20 + jl])
            q = 20 + jl; bl, _ = struct.unpack('<II', f[q:q + 8]); B = f[q + 8:q + 8 + bl]
            for pt in G.get('extensions', {}).get('EXT_structural_metadata', {}).get('propertyTables', []):
                n = pt['count']; pr = pt['properties']
                if 'bldg:measuredHeight' not in pr or '_x' not in pr: continue
                def arr(k):
                    bv = G['bufferViews'][pr[k]['values']]
                    return np.frombuffer(B, dtype='<f8', count=n, offset=bv.get('byteOffset', 0))
                lon, lat, mh = arr('_x'), arr('_y'), arr('bldg:measuredHeight')
                for k in range(n):
                    if not (0 < mh[k] < 1000): continue
                    res[f'{uri}#{k}'] = [round(float((lon[k] - LON0) * KX), 1), round(float((lat[k] - LAT0) * KY), 1), round(float(mh[k]), 1)]
            continue
        _, _, _, ftj, ftb, btj, btb = struct.unpack('<4s6I', f[:28])
        p = 28; FT = json.loads(f[p:p + ftj]); p += ftj + ftb
        BT = json.loads(f[p:p + btj]); BTB = f[p + btj:p + btj + btb]; p += btj + btb
        n = FT['BATCH_LENGTH']
        def col(k):
            v = BT.get(k)
            if isinstance(v, list): return v
            if isinstance(v, dict): return np.frombuffer(BTB, dtype=DT[v['componentType']], count=n, offset=v['byteOffset']).tolist()
            return [None] * n
        mh, gid = col('bldg:measuredHeight'), col('gml_id')
        glb = f[p:]
        jl, _ = struct.unpack('<II', glb[12:20]); G = json.loads(glb[20:20 + jl])
        q = 20 + jl; bl, _ = struct.unpack('<II', glb[q:q + 8]); BIN = glb[q + 8:q + 8 + bl]
        rtc = np.array(G.get('extensions', {}).get('CESIUM_RTC', {}).get('center', FT.get('RTC_CENTER', [0, 0, 0])))
        for mesh in G['meshes']:
            for pr in mesh['primitives']:
                ext = pr['extensions']['KHR_draco_mesh_compression']; bv = G['bufferViews'][ext['bufferView']]
                o = bv.get('byteOffset', 0); d = DracoPy.decode(BIN[o:o + bv['byteLength']])
                P = np.array(d.points, dtype=np.float64)
                bid = next(np.array(a['data']).reshape(-1).astype(int) for a in d.attributes if a['unique_id'] == ext['attributes']['_BATCHID'])
                E = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) + rtc     # glTF は y が上 → ECEF
                lon, lat = ecef2ll(E[:, 0], E[:, 1], E[:, 2])
                X = (lon - LON0) * KX; Y = (lat - LAT0) * KY
                for b in np.unique(bid):
                    if not mh[b] or mh[b] <= 0: continue
                    s = bid == b
                    res[gid[b] or f'{uri}#{b}'] = [round(float(X[s].mean()), 1), round(float(Y[s].mean()), 1), round(float(mh[b]), 1)]
    json.dump(list(res.values()), open(out, 'w'), separators=(',', ':'))
    print('buildings', len(res))


def apply(src, map_path):
    from shapely.geometry import Polygon, Point
    from shapely import STRtree
    P = json.load(open(src)); pts = [Point(x, y) for x, y, _ in P]; tree = STRtree(pts)
    m = json.load(open(map_path)); u = m['unit']
    hit = 0
    for b in m['buildings']:
        r = b[0]; poly = Polygon([(r[i] * u, r[i + 1] * u) for i in range(0, len(r), 2)])
        if not poly.is_valid: poly = poly.buffer(0)
        ins = [P[i][2] for i in tree.query(poly) if poly.contains(pts[i])]
        if not ins:
            near = [(poly.distance(pts[i]), P[i][2]) for i in tree.query(poly.buffer(3))]
            if near: ins = [min(near)[1]]
        if ins: b[1] = max(ins); b[2:] = [1]; hit += 1
    json.dump(m, open(map_path, 'w'), separators=(',', ':'), ensure_ascii=False)
    print('matched', hit, 'of', len(m['buildings']))


if __name__ == '__main__':
    cmd = sys.argv[1]
    {'fetch': fetch, 'extract': extract, 'apply': apply}[cmd](*sys.argv[2:4])
