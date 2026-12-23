#!/usr/bin/env python3
"""録音素材を、ゲーム用の小さい音声ファイルにまとめる（出どころとライセンスは data/sources/sounds.md）。
  python3 -I scripts/build-sounds.py <blanket の .ogg のフォルダ> <minetest_game/mods/default/sounds> <cdogs-sdl/sounds/footsteps>
出力：public/audio/{wind,rain,stream,steps}.mp3 と src/ui/stepslots.ts（足音の並び）。ffmpeg と numpy を使う"""
import subprocess, sys
from pathlib import Path
import numpy as np

SR = 32000
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'audio'
bl, mt, cd = (Path(a) for a in sys.argv[1:4])


def load(f):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(float)


def shape(x, curve):
    """周波数ごとの重み（なめらかな曲線）を掛ける"""
    n = len(x) + SR
    F = np.fft.rfft(x, n)
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(F * curve(np.maximum(f, 1)), n)[:len(x)]


def highpass(fc):
    return lambda f: 1 / np.sqrt(1 + (fc / f) ** 6)


def loud(x):
    """耳の感じ方に近い大きさ（低い音を軽く見る）。いちばん大きい 40 ms"""
    y, w = shape(x, highpass(250)), int(SR * 0.04)
    return max(np.sqrt((y[i:i + w] ** 2).mean()) for i in range(0, max(1, len(y) - w), w // 4))


def save(name, x, kbps):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', str(OUT / name)], input=x.astype(np.float32).tobytes(), check=True)
    print(name, f'{len(x) / SR:.1f}s', (OUT / name).stat().st_size, 'bytes', 'peak', round(float(np.abs(x).max()), 2))
    return r


OUT.mkdir(parents=True, exist_ok=True)
# 続く音：静かで飛び出しの少ない所を切り出す（継ぎ目は、鳴らす側で重ねてつなぐ）
wind = load(bl / 'wind.ogg')
wind = shape(wind, lambda f: highpass(70)(f) * (1 + 4 / (1 + (400 / f) ** 2)))
rain = shape(load(bl / 'rain.ogg')[97 * SR:111 * SR], highpass(150))
stream = shape(load(bl / 'stream.ogg')[113 * SR:127 * SR], highpass(130))
for name, x in (('wind', wind), ('rain', rain), ('stream', stream)):
    x = x * 0.1 / np.sqrt((x ** 2).mean())
    p = 0.85
    x = np.where(np.abs(x) > p * 0.6, np.sign(x) * (p * 0.6 + p * 0.4 * np.tanh((np.abs(x) - p * 0.6) / (p * 0.4))), x)
    save(f'{name}.mp3', x, 64)

# 足音：0.1 秒の無音をはさんで 1 本に並べる
STEPS = {
    'gravel': ([cd / f'gravel/{i}.ogg' for i in range(10)], 90),
    'scree': ([mt / f'default_gravel_{k}.ogg' for k in ('dug.1', 'dug.2', 'dug.3', 'dig.1', 'dig.2')], 120),
    'sand': ([mt / f'default_sand_footstep.{i}.ogg' for i in (1, 2, 3)], 90),
    'rock': ([mt / f'default_hard_footstep.{i}.ogg' for i in (1, 2, 3)], 60),
    'snow': ([mt / f'default_snow_footstep.{i}.ogg' for i in range(1, 6)], 80),
    'soil': ([cd / f'grass/{i}.ogg' for i in (0, 2, 4, 6, 8)], 80),
    'wood': ([cd / f'wood/{i}.ogg' for i in (0, 2, 4, 6, 8)], 70),
}
SLOT, parts, table, n = 0.5, [], {}, 0
for kind, (files, hp) in STEPS.items():
    table[kind] = [n, len(files)]
    for f in files:
        x = shape(load(f), highpass(hp))[:int(SR * 0.39)]
        x[-320:] *= np.linspace(1, 0, 320)
        x *= min(0.16 / loud(x), 0.9 / np.abs(x).max())
        s = np.zeros(int(SR * SLOT))
        s[int(SR * 0.05):int(SR * 0.05) + len(x)] = x
        parts.append(s)
        n += 1
save('steps.mp3', np.concatenate(parts), 64)
rows = ''.join(f'  {k}: [{a}, {b}],\n' for k, (a, b) in table.items())
(ROOT / 'src/ui/stepslots.ts').write_text(f'''// 足音の録音（public/audio/steps.mp3）の並び。scripts/build-sounds.py が作る（手で直さない）
/** 1 歩ぶんの枠の長さ（秒） */
export const STEP_SLOT = {SLOT};
/** 種類ごとの [最初の枠, 枠の数] */
export const STEP_SLOTS = {{
{rows}}} as const;
export type StepKind = keyof typeof STEP_SLOTS;
''')
