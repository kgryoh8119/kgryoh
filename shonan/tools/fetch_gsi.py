#!/usr/bin/env python3
"""国土地理院のタイル（ベクトルタイル experimental_bvmap と道路中心線 experimental_rdcl、z16）を
湘南の海岸沿い（二宮〜江の島）について取得してキャッシュする。
使い方：python3 -I fetch_gsi.py <cache_dir> [lat0 lat1 lon0 lon1]（範囲を省くと湘南）
出典：国土地理院（地理院タイル）"""
import math, os, sys, time, urllib.request

LAT0, LAT1, LON0, LON1 = 35.283, 35.337, 139.238, 139.497
Z = 16

def tile(lat, lon, z=Z):
    n = 2 ** z
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return x, y

def main():
    cache = sys.argv[1]
    global LAT0, LAT1, LON0, LON1
    if len(sys.argv) >= 6: LAT0, LAT1, LON0, LON1 = map(float, sys.argv[2:6])
    for d in ('bv', 'rd'): os.makedirs(os.path.join(cache, d), exist_ok=True)
    x0, y1 = tile(LAT0, LON0); x1, y0 = tile(LAT1, LON1)
    kinds = [('bv', 'experimental_bvmap', 'pbf'), ('rd', 'experimental_rdcl', 'geojson')]
    n = 0
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            for d, name, ext in kinds:
                p = os.path.join(cache, d, f'{x}_{y}.{ext}')
                if os.path.exists(p):
                    continue
                url = f'https://cyberjapandata.gsi.go.jp/xyz/{name}/{Z}/{x}/{y}.{ext}'
                try:
                    data = urllib.request.urlopen(url, timeout=30).read()
                except urllib.error.HTTPError as e:
                    data = b'' if e.code == 404 else None
                except (urllib.error.URLError, OSError):  # 接続が切れたら少し待って次へ（もう一度動かせば続きから）
                    data = None; time.sleep(2)
                if data is None:
                    print('fail', url); continue
                open(p, 'wb').write(data); n += 1
                time.sleep(0.05)
    print('tiles x', x0, x1, 'y', y0, y1, 'new files', n)

if __name__ == '__main__':
    main()
