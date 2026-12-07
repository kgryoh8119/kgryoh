"""
地面に貼る航空写真：国土地理院 シームレス空中写真（z17、約 1m/px）を、地図の座標の 400m 四方ごとの画像に。
コースから 230m より遠い所は単色にする（画面では透明にして、もとの地面に戻す。JPEG が小さくなる）。

出力：shonan/data/ortho/<i>_<j>.jpg（i, j は 400m 格子の番号。地図の x = i*400〜、y = j*400〜。画像の上が北）
使い方：python3 -I build_ortho.py <cache_dir> shonan/data/map.json shonan/data/ortho   （Pillow・shapely が要る）
"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageFilter
from shapely.geometry import LineString, box, Point
import build_trees as bt

T = 400        # 1 枚の大きさ（m）
PX = 400       # 1 枚の画素（1m/px）
R_KEEP = int(os.environ.get('ORTHO_KEEP', 230))   # コースからこの距離まで写真（東京は 160）


def main():
    cache, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
    m = json.load(open(src)); u = m['unit']; c = m['course']
    P = [(c[i] * u, c[i + 1] * u) for i in range(0, len(c), 2)]
    cl = LineString(P); zone = cl.buffer(R_KEEP)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith('.jpg'): os.remove(os.path.join(out, f))
    photo = bt.Photo(os.path.join(cache, 'photo17'))
    minx, miny, maxx, maxy = zone.bounds
    n = 0; total = 0
    for i in range(int(minx // T), int(maxx // T) + 1):
        for j in range(int(miny // T), int(maxy // T) + 1):
            tile = box(i * T, j * T, (i + 1) * T, (j + 1) * T)
            if not zone.intersects(tile): continue
            part = zone.intersection(tile)
            # 写真（メルカトルの画素）→ この 1 枚へ：400m の中ではほぼ一次変換なので、角 3 点から AFFINE で写す
            def gpx(x, y):
                X, Y = bt.tile_xy(*bt.ll(x, y)); return X * 256, Y * 256
            x0, x1, y0, y1 = i * T, (i + 1) * T, j * T, (j + 1) * T
            corners = [gpx(x0, y1), gpx(x1, y1), gpx(x0, y0), gpx(x1, y0)]
            gx0 = int(min(p[0] for p in corners) // 256); gx1 = int(max(p[0] for p in corners) // 256)
            gy0 = int(min(p[1] for p in corners) // 256); gy1 = int(max(p[1] for p in corners) // 256)
            mosaic = Image.new('RGB', ((gx1 - gx0 + 1) * 256, (gy1 - gy0 + 1) * 256), (150, 152, 140))
            for tx in range(gx0, gx1 + 1):
                for ty in range(gy0, gy1 + 1):
                    photo.tile(tx, ty)
                    fpath = os.path.join(photo.cache, f'{bt.ZP}_{tx}_{ty}.jpg')
                    if os.path.exists(fpath) and os.path.getsize(fpath):
                        mosaic.paste(Image.open(fpath).convert('RGB'), ((tx - gx0) * 256, (ty - gy0) * 256))
            (ax, ay), (bx_, by_), (cx_, cy_) = corners[0], corners[1], corners[2]
            ox, oy = gx0 * 256, gy0 * 256
            # 出力の (X, Y)（0〜PX）→ 入力：TL + X/PX*(TR-TL) + Y/PX*(BL-TL)
            data = ((bx_ - ax) / PX, (cx_ - ax) / PX, ax - ox, (by_ - ay) / PX, (cy_ - ay) / PX, ay - oy)
            im = mosaic.transform((PX, PX), Image.AFFINE, data, resample=Image.BILINEAR)
            # 残す所の印（コースから R_KEEP 以内）：8px ごとに
            mask = Image.new('L', (PX // 8, PX // 8), 0); mk = mask.load()
            for by in range(PX // 8):
                for bx in range(PX // 8):
                    if part.distance(Point(x0 + (bx + 0.5) * 8 * T / PX, y1 - (by + 0.5) * 8 * T / PX)) < 6: mk[bx, by] = 255
            mask = mask.resize((PX, PX), Image.NEAREST)
            # 残さない所は、近くの写真の色をぼかして埋める（境目が JPEG でにじまないように）
            blur = im.filter(ImageFilter.BoxBlur(12))
            im = Image.composite(im, blur, mask)
            f = os.path.join(out, f'{i}_{j}.jpg')
            im.save(f, quality=58, optimize=True, progressive=True)
            n += 1; total += os.path.getsize(f)
            if n % 10 == 0: print(n, 'tiles', total // 1024, 'KB', flush=True)
    print(n, 'tiles', total // 1024, 'KB ->', out)


if __name__ == '__main__':
    main()
