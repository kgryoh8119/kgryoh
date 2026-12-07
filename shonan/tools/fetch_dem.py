#!/usr/bin/env python3
"""国土地理院の標高タイル（dem5a_png z15、無い所は dem10b_png z14）を湘南の海岸沿いについて取得する。
使い方：python3 -I fetch_dem.py <cache_dir> [lat0 lat1 lon0 lon1]    出典：国土地理院（地理院タイル 標高タイル）"""
import math, os, sys, time, urllib.request

LAT0, LAT1, LON0, LON1 = 35.270, 35.345, 139.225, 139.505

def tile(lat, lon, z):
    n = 2 ** z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)

def main():
    cache = os.path.join(sys.argv[1], 'dem'); os.makedirs(cache, exist_ok=True)
    global LAT0, LAT1, LON0, LON1
    if len(sys.argv) >= 6: LAT0, LAT1, LON0, LON1 = map(float, sys.argv[2:6])
    for name, z in (('dem5a_png', 15), ('dem10b_png', 14)):
        x0, y1 = tile(LAT0, LON0, z); x1, y0 = tile(LAT1, LON1, z)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                p = os.path.join(cache, f'{name}_{z}_{x}_{y}.png')
                if os.path.exists(p): continue
                try:
                    data = urllib.request.urlopen(f'https://cyberjapandata.gsi.go.jp/xyz/{name}/{z}/{x}/{y}.png', timeout=30).read()
                except urllib.error.HTTPError as e:
                    data = b'' if e.code == 404 else None
                except (urllib.error.URLError, OSError):
                    data = None; time.sleep(2)
                if data is not None: open(p, 'wb').write(data)
                time.sleep(0.05)
    print('done', len(os.listdir(cache)))

if __name__ == '__main__':
    main()
