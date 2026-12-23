#!/usr/bin/env python3
"""雷とウグイスの録音を、ゲーム用の小さい音声ファイルにする（出どころとライセンスは data/sources/sounds.md）。
  python3 -I scripts/build-calls.py <505113 の wav> <524526 の wav>
出力：public/audio/{thunder,uguisu}.mp3。ffmpeg と numpy を使う"""
import subprocess, sys
from pathlib import Path
import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / 'public' / 'audio'


def load(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)


def save(name, x, kbps):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(OUT / name)], input=x.astype(np.float32).tobytes(), check=True)
    print(name, f'{len(x) / SR:.1f}s', (OUT / name).stat().st_size, 'bytes', 'peak', round(float(np.abs(x).max()), 2))


def edges(x, a, b):
    """始まりと終わりを、なめらかに消す（秒）"""
    x = x.copy(); i, j = int(a * SR), int(b * SR)
    x[:i] *= np.sin(np.linspace(0, np.pi / 2, i)) ** 2
    x[-j:] *= np.cos(np.linspace(0, np.pi / 2, j)) ** 2
    return x


def shape(x, lo, hi):
    n = len(x) + SR
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 1)
    return np.fft.irfft(np.fft.rfft(x, n) / np.sqrt(1 + (lo / f) ** 12) / np.sqrt(1 + (f / hi) ** 12), n)[:len(x)]


def quiet(x, bed):
    """bed（鳴き声のない所）の雑音の大きさを周波数ごとに調べ、その分を弱める"""
    n, h = 1024, 256
    w = np.sqrt(np.hanning(n + 1)[:n])
    fr = lambda y: np.array([np.fft.rfft(y[i:i + n] * w) for i in range(0, len(y) - n, h)])
    N = (np.abs(fr(bed)) ** 2).mean(0)
    X = fr(np.pad(x, n)); P = np.abs(X) ** 2
    P = (P + np.roll(P, 1, 0) + np.roll(P, -1, 0)) / 3
    G = np.sqrt(np.clip(1 - 2.5 * N / np.maximum(P, 1e-20), 0.01, 1))
    y = np.zeros(len(x) + 2 * n)
    for k, F in enumerate(X * G):
        y[k * h:k * h + n] += np.fft.irfft(F, n) * w / 2
    return y[n:n + len(x)]


# 雷：近くに落ちた 1 回。12.9 秒からの鳥の声の手前で消す。鳴りはじめの大きい所を抑えて、あとの響きを聞こえやすく
x = load(sys.argv[1])[int(0.45 * SR):int(12.3 * SR)]
x = shape(x, 28, 12000)
x = np.tanh(x * 2.2 / np.abs(x).max() * 1.6)
save('thunder.mp3', edges(x * 0.9 / np.abs(x).max(), 0.05, 2.2), 64)

# ウグイス：はっきり聞こえる 4 回のうち、雑音の少ない 3 回を、2 秒ずつ並べる。車と街の低い音を削り、残りの雑音も弱める
u = load(sys.argv[2])
bed = shape(u, 1050, 7000)[int(43 * SR):int(48 * SR)]
u = shape(u, 1050, 7000)
parts = []
for a, d in ((1.0, 1.45), (28.5, 1.7), (53.95, 1.5)):
    y = edges(quiet(u[int(a * SR):int((a + d) * SR)], bed), 0.12, 0.25)
    s = np.zeros(2 * SR)
    s[int(0.05 * SR):int(0.05 * SR) + len(y)] = y * 0.7 / np.abs(y).max()
    parts.append(s)
save('uguisu.mp3', np.concatenate(parts), 64)
