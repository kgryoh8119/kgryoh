"""
沿道の林（松林など）を置く：国土地理院の地図の植生の記号（針葉樹林・広葉樹林・ヤシ科樹林）と、航空写真（シームレス空中写真 z17）から。

- 林の範囲：植生の記号から 110m 以内（記号は林の中に 100〜300m おきに描かれている）
- その中で、建物・道路（幅＋歩道）・水の上でなく、航空写真が明るすぎない（舗装・砂・屋根でない）・青くない（水でない）所に、約 6m おきに木
- コースから 150m 以内だけ
- ヤシ科樹林の記号の所はヤシ（palms）

使い方：python3 -I build_trees.py <cache_dir> shonan/data/map.json
  cache_dir：fetch_gsi.py のキャッシュ（bv/*.pbf）。航空写真は <cache_dir>/photo17/ に取る。
  （mapbox-vector-tile・shapely・Pillow が要る。map.json の trees と palms を置きかえる）
"""
import glob, json, math, os, random, statistics, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mapbox_vector_tile as mvt
from PIL import Image
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
import build_map as bm

ZP = 17
URL = 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg'
FOREST = {6321: 'tree', 6322: 'tree', 6324: 'palm'}
R_SYM = 110


def ll(x, y): return bm.LAT0 + y / bm.KY, bm.LON0 + x / bm.KX
def tile_xy(lat, lon):
    n = 2 ** ZP
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


class Photo:
    def __init__(self, cache):
        self.cache = cache; self.tiles = {}; os.makedirs(cache, exist_ok=True)

    def tile(self, tx, ty):
        k = (tx, ty)
        if k in self.tiles: return self.tiles[k]
        f = os.path.join(self.cache, f'{ZP}_{tx}_{ty}.jpg')
        if not os.path.exists(f):
            for attempt in range(4):
                try: urllib.request.urlretrieve(URL.format(z=ZP, x=tx, y=ty), f); break
                except Exception as e:
                    if '404' in str(e): open(f, 'wb').close(); break
                    time.sleep(2 ** attempt)
            time.sleep(0.05)
        try: im = Image.open(f).convert('RGB').load() if os.path.getsize(f) else None
        except Exception: im = None
        self.tiles[k] = im
        return im

    def px(self, x, y):
        X, Y = tile_xy(*ll(x, y)); tx, ty = int(X), int(Y)
        im = self.tile(tx, ty)
        return None if im is None else im[min(255, int((X - tx) * 256)), min(255, int((Y - ty) * 256))]

    def looks_green(self, x, y):
        """3m 四方：暗め（舗装・砂・屋根でない）で、青くない（水でない）、少しむらがある（木の葉）。"""
        v = [self.px(x + ox, y + oy) for ox in (-1.5, 0, 1.5) for oy in (-1.5, 0, 1.5)]
        v = [c for c in v if c]
        if len(v) < 5: return False
        r = sum(c[0] for c in v) / len(v); g = sum(c[1] for c in v) / len(v); b = sum(c[2] for c in v) / len(v)
        lum = (r + g + b) / 3; sd = statistics.pstdev([sum(c) / 3 for c in v])
        return lum < 140 and b <= g + 2 and sd > 3


def main():
    cache, dst = sys.argv[1], sys.argv[2]
    m = json.load(open(dst)); u = m['unit']
    c = m['course']; P = [(c[i] * u, c[i + 1] * u) for i in range(0, len(c), 2)]
    cl = LineString(P); zone = cl.buffer(150)
    # 植生の記号
    syms = []
    for f in glob.glob(os.path.join(cache, 'bv', '*.pbf')):
        b = open(f, 'rb').read()
        if not b: continue
        tx, ty = map(int, os.path.basename(f)[:-4].split('_'))
        lay = mvt.decode(b).get('symbol')
        if not lay: continue
        for ft in lay['features']:
            code = ft['properties'].get('ftCode'); g = ft['geometry']
            if code not in FOREST or g['type'] != 'Point': continue
            x, y = bm.xy(*bm.tile_ll(tx, ty, g['coordinates'][0], g['coordinates'][1], lay['extent']))
            if cl.distance(Point(x, y)) < 150 + R_SYM: syms.append((x, y, FOREST[code]))
    print('symbols', len(syms))
    # 置かない所：建物（＋2m）・道路（幅の半分＋歩道 3m）・水
    blds = [Polygon([(f[i] * u, f[i + 1] * u) for i in range(0, len(f), 2)]).buffer(2) for f, _ in m['buildings']]
    roads = [LineString([(f[i] * u, f[i + 1] * u) for i in range(0, len(f), 2)]).buffer(w / 2 + (3 if w >= 8 else 1)) for f, w, _ in m['roads'] if len(f) >= 4]
    waters = []
    for rings in m['water']:
        try: waters.append(Polygon([(rings[0][i] * u, rings[0][i + 1] * u) for i in range(0, len(rings[0]), 2)]).buffer(0))
        except Exception: pass
    course = [cl.buffer(8)]  # コースの上（地図の道路に無い駐車場の中の区間など）
    block = STRtree(blds + roads + waters + course); blocks = blds + roads + waters + course
    photo = Photo(os.path.join(cache, 'photo17'))
    random.seed(11)
    trees, palms = [], []
    seen = set()
    for sx, sy, kind in syms:
        for gx in range(int((sx - R_SYM) // 6), int((sx + R_SYM) // 6) + 1):
            for gy in range(int((sy - R_SYM) // 6), int((sy + R_SYM) // 6) + 1):
                if (gx, gy) in seen: continue
                x = gx * 6 + 3 + random.uniform(-2.2, 2.2); y = gy * 6 + 3 + random.uniform(-2.2, 2.2)
                if (x - sx) ** 2 + (y - sy) ** 2 > R_SYM ** 2: continue
                seen.add((gx, gy))
                pt = Point(x, y)
                if not zone.contains(pt): continue
                if any(blocks[i].contains(pt) for i in block.query(pt)): continue
                if not photo.looks_green(x, y): continue
                (palms if kind == 'palm' else trees).append((x, y))
        print(f'trees {len(trees)} palms {len(palms)} tiles {len(photo.tiles)}', flush=True)
    m['trees'] = [int(round(v / u)) for p in trees for v in p]
    m['palms'] = [int(round(v / u)) for p in palms for v in p]
    src = m['source'].split('。林は')[0]
    m['source'] = src + '。林は国土地理院の地図の植生記号（針葉樹林など）と空中写真から'
    json.dump(m, open(dst, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('->', dst)


if __name__ == '__main__':
    main()
