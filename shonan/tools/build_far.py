#!/usr/bin/env python3
"""遠くの山（富士山・箱根・丹沢・伊豆・大島）の地形。国土地理院の標高タイル（dem_png、z10 ≒ 150m/画素）から
600m 格子の高さ（m、int16）を作り data/far.json に書く。出典：国土地理院（地理院タイル 標高タイル）

  python3 -I tools/build_far.py <cache_dir> data/far.json
"""
import base64
import io
import json
import math
import os
import sys
import time
import urllib.request

from PIL import Image

LAT0, LON0 = 35.31, 139.37  # 地図の原点（build_map.py と同じ）
KY = 111320.0
KX = 111320.0 * math.cos(math.radians(LAT0))
Z = 10
LATS, LATN, LONW, LONE = 34.62, 35.78, 138.40, 139.90
STEP = 600.0


def tile_xy(lat, lon, z):
    n = 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n


def main(cache, out):
    os.makedirs(cache, exist_ok=True)
    fx0, fy0 = tile_xy(LATN, LONW, Z)
    fx1, fy1 = tile_xy(LATS, LONE, Z)
    tiles = {}
    for tx in range(int(fx0), int(fx1) + 1):
        for ty in range(int(fy0), int(fy1) + 1):
            p = os.path.join(cache, f'dem_png_{Z}_{tx}_{ty}.png')
            if not os.path.exists(p):
                try:
                    data = urllib.request.urlopen(f'https://cyberjapandata.gsi.go.jp/xyz/dem_png/{Z}/{tx}/{ty}.png', timeout=30).read()
                except urllib.error.HTTPError as e:
                    data = b'' if e.code == 404 else None
                if data is None:
                    continue
                open(p, 'wb').write(data)
                time.sleep(0.05)
            raw = open(p, 'rb').read()
            tiles[(tx, ty)] = Image.open(io.BytesIO(raw)).convert('RGB') if raw else None

    def height(lat, lon):
        fx, fy = tile_xy(lat, lon, Z)
        tx, ty = int(fx), int(fy)
        im = tiles.get((tx, ty))
        if im is None:
            return None
        px, py = min(255, int((fx - tx) * 256)), min(255, int((fy - ty) * 256))
        r, g, b = im.getpixel((px, py))
        v = (r << 16) + (g << 8) + b
        if v == 1 << 23:
            return None  # 海・値なし
        return (v if v < 1 << 23 else v - (1 << 24)) * 0.01

    x0, x1 = (LONW - LON0) * KX, (LONE - LON0) * KX
    y0, y1 = (LATS - LAT0) * KY, (LATN - LAT0) * KY
    nx, ny = int((x1 - x0) / STEP) + 1, int((y1 - y0) / STEP) + 1
    buf = bytearray()
    land = 0
    for j in range(ny):
        for i in range(nx):
            x, y = x0 + i * STEP, y0 + j * STEP
            h = height(LAT0 + y / KY, LON0 + x / KX)
            v = -100 if h is None or h <= 0 else int(round(h))
            land += v > 0
            buf += int(v).to_bytes(2, 'little', signed=True)
    json.dump({'x0': round(x0), 'y0': round(y0), 'step': STEP, 'nx': nx, 'ny': ny, 'h': base64.b64encode(bytes(buf)).decode(),
               'source': '国土地理院 標高タイル（dem_png z10）'}, open(out, 'w'))
    print(nx, ny, 'land', land, 'max', max(int.from_bytes(buf[k:k + 2], 'little', signed=True) for k in range(0, len(buf), 2)))


if __name__ == '__main__':
    main(*sys.argv[1:])
