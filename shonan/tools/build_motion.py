"""使い方: python tools/build_motion.py <BVH のフォルダ> data/motion.json
BVH は https://github.com/una-dinosauria/cmu-mocap の data/035/35_01.bvh・data/016/16_35.bvh・data/009/09_01.bvh。

CMU モーションキャプチャ（BVH、Bruce Hahne 変換版）から、走る・ジョグ・歩くの 1 周期を取り出して motion.json に。

出力は 13 本の骨（腰・胸・頭・腿・すね・足・上腕・前腕）ごとに、毎フレームの
  q: 基準の姿勢（気をつけ：脚はまっすぐ下、腕は下、足先は前）からの回転（四元数 x,y,z,w）
  p: 関節の位置（m、体の向きを +Z、左を +X、地面を y=0 にそろえる）
と、基準の姿勢の関節の位置（rest）。
"""
import json, math, sys
import numpy as np

def parse_bvh(path):
    lines = open(path).read().split('\n')
    joints = []  # name, parent, offset, channels
    stack = []; i = 0; end_offsets = {}
    while i < len(lines):
        t = lines[i].strip().split()
        if not t: i += 1; continue
        if t[0] in ('ROOT', 'JOINT'):
            joints.append({'name': t[1], 'parent': stack[-1] if stack else -1, 'offset': None, 'ch': []})
            cur = len(joints) - 1
        elif t[0] == 'End':
            cur = ('end', stack[-1])
        elif t[0] == '{':
            stack.append(cur)
        elif t[0] == '}':
            stack.pop()
        elif t[0] == 'OFFSET':
            off = np.array(list(map(float, t[1:4])))
            if isinstance(stack[-1], tuple): end_offsets[stack[-1][1]] = off
            else: joints[stack[-1]]['offset'] = off
        elif t[0] == 'CHANNELS':
            joints[stack[-1]]['ch'] = t[2:]
        elif t[0] == 'MOTION':
            break
        i += 1
    nf = int(lines[i + 1].split()[1]); ft = float(lines[i + 2].split()[2])
    data = np.array([list(map(float, l.split())) for l in lines[i + 3:i + 3 + nf]])
    return joints, end_offsets, data, ft

def rot(axis, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    if axis == 'X': return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    if axis == 'Y': return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

def fk(joints, data):
    nf = len(data); nj = len(joints)
    G = np.zeros((nf, nj, 3, 3)); P = np.zeros((nf, nj, 3))
    for f in range(nf):
        k = 0
        for j, jt in enumerate(joints):
            R = np.eye(3); pos = jt['offset'].copy()
            for c in jt['ch']:
                v = data[f, k]; k += 1
                if c.endswith('position'): pos['XYZ'.index(c[0])] = v
                else: R = R @ rot(c[0], v)
            if jt['parent'] < 0: G[f, j] = R; P[f, j] = pos
            else:
                pa = jt['parent']; G[f, j] = G[f, pa] @ R; P[f, j] = P[f, pa] + G[f, pa] @ jt['offset']
    return G, P

def quat(M):
    t = np.trace(M)
    if t > 0:
        s = math.sqrt(t + 1) * 2; w = s / 4; x = (M[2, 1] - M[1, 2]) / s; y = (M[0, 2] - M[2, 0]) / s; z = (M[1, 0] - M[0, 1]) / s
    elif M[0, 0] > M[1, 1] and M[0, 0] > M[2, 2]:
        s = math.sqrt(1 + M[0, 0] - M[1, 1] - M[2, 2]) * 2; w = (M[2, 1] - M[1, 2]) / s; x = s / 4; y = (M[0, 1] + M[1, 0]) / s; z = (M[0, 2] + M[2, 0]) / s
    elif M[1, 1] > M[2, 2]:
        s = math.sqrt(1 + M[1, 1] - M[0, 0] - M[2, 2]) * 2; w = (M[0, 2] - M[2, 0]) / s; x = (M[0, 1] + M[1, 0]) / s; y = s / 4; z = (M[1, 2] + M[2, 1]) / s
    else:
        s = math.sqrt(1 + M[2, 2] - M[0, 0] - M[1, 1]) * 2; w = (M[1, 0] - M[0, 1]) / s; x = (M[0, 2] + M[2, 0]) / s; y = (M[1, 2] + M[2, 1]) / s; z = s / 4
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)

def min_rot(a, b):
    """a を b へ回す最小の回転"""
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = float(a @ b)
    if np.linalg.norm(v) < 1e-8: return np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx / (1 + c)

# 骨：名前、BVH の関節、子の関節（向きを決める）、基準の向き、親
BONES = [
    ('hips', 'Hips', 'Spine', (0, 1, 0), -1),
    ('chest', 'Spine1', 'Neck1', (0, 1, 0), 0),
    ('head', 'Head', None, (0, 1, 0), 1),
    ('thighL', 'LeftUpLeg', 'LeftLeg', (0, -1, 0), 0), ('thighR', 'RightUpLeg', 'RightLeg', (0, -1, 0), 0),
    ('shinL', 'LeftLeg', 'LeftFoot', (0, -1, 0), 3), ('shinR', 'RightLeg', 'RightFoot', (0, -1, 0), 4),
    ('footL', 'LeftFoot', 'LeftToeBase', (0, -0.25, 1), 5), ('footR', 'RightFoot', 'RightToeBase', (0, -0.25, 1), 6),
    ('armL', 'LeftArm', 'LeftForeArm', (0, -1, 0), 1), ('armR', 'RightArm', 'RightForeArm', (0, -1, 0), 1),
    ('foreL', 'LeftForeArm', 'LeftHand', (0, -1, 0), 9), ('foreR', 'RightForeArm', 'RightHand', (0, -1, 0), 10),
]
HEIGHT = 1.72
N = 32

def process(path, name):
    joints, ends, data, ft = parse_bvh(path)
    data = data[1:]  # 最初のコマは CMU の基準姿勢（腕を横に広げた T ポーズ）なので使わない
    idx = {j['name']: i for i, j in enumerate(joints)}
    G, P = fk(joints, data)
    # 基準の姿勢（全部 0 回転）での関節の位置
    zero = np.zeros_like(data[:1]); zero[0, :3] = 0
    G0, P0 = fk(joints, zero)
    # 大きさ：股関節〜足首の長さを 0.49×身長（1.72m）に
    leg = np.linalg.norm(P0[0, idx['LeftLeg']] - P0[0, idx['LeftUpLeg']]) + np.linalg.norm(P0[0, idx['LeftFoot']] - P0[0, idx['LeftLeg']])
    scale = 0.49 * HEIGHT / leg
    # 補正 C：基準の向き → BVH の 0 回転の骨の向き
    C = []
    for _, j, ch, d, _p in BONES:
        if ch is None: C.append(np.eye(3)); continue
        off = P0[0, idx[ch]] - P0[0, idx[j]]
        if j == 'Hips': off = np.array([0, 1, 0])
        C.append(min_rot(np.array(d, float), off))
    # 左かかとの着地（足首が最も低い所）で 1 周期を切る
    ly = P[:, idx['LeftFoot'], 1]
    ry = P[:, idx['RightFoot'], 1]
    # 周期：左右の足首の高さの自己相関が最大になるずれ
    def score(L):
        a = np.concatenate([ly[:-L], ry[:-L]]); b = np.concatenate([ly[L:], ry[L:]])
        return np.corrcoef(a, b)[0, 1]
    Ls = list(range(45, min(160, len(ly) - 10)))
    L = max(Ls, key=score)
    # 着地（左の足首が下がりきる所に入る）を周期の始まりに。無ければ先頭から
    thr = ly.min() + 0.2 * (ly.max() - ly.min())
    on = [f for f in range(1, len(ly)) if ly[f] < thr <= ly[f - 1]]
    start = next((f for f in on if f + L < len(ly)), None)
    shift = 0
    if start is None:
        start = 0; o = on[0] if on else 0; shift = (o - start) % L  # 後で回す
    best = (start, start + L)
    f0, f1 = best
    hips = P[:, idx['Hips']]
    fwd = hips[f1] - hips[f0]; fwd[1] = 0; dist = np.linalg.norm(fwd); fwd /= dist
    yaw = math.atan2(fwd[0], fwd[2])
    Ry = rot('Y', -math.degrees(yaw))
    T = (f1 - f0) * ft
    out_q = np.zeros((N, len(BONES), 4)); out_p = np.zeros((N, len(BONES), 3))
    for k in range(N):
        u = k / N; f = f0 + u * (f1 - f0); fa = int(math.floor(f)); fb = min(fa + 1, len(data) - 1); w = f - fa
        for b, (_, j, ch, d, _p) in enumerate(BONES):
            ji = idx[j]
            Ga = Ry @ G[fa, ji] @ C[b]; Gb = Ry @ G[fb, ji] @ C[b]
            qa, qb = quat(Ga), quat(Gb)
            if qa @ qb < 0: qb = -qb
            q = qa * (1 - w) + qb * w; q /= np.linalg.norm(q)
            p = (P[fa, ji] * (1 - w) + P[fb, ji] * w)
            # 前へ進む分を引く（周期の中で一定の速さ）
            p = p - (hips[f0] + (hips[f1] - hips[f0]) * u) * np.array([1, 0, 1])
            out_q[k, b] = q; out_p[k, b] = Ry @ p * scale
    if shift:
        k0 = int(round(shift / L * N)) % N
        out_q = np.roll(out_q, -k0, axis=0); out_p = np.roll(out_p, -k0, axis=0)
    # 地面：足首の高さ − 足首から靴底まで（0.075m）と、つま先の低い方の最小を 0 に
    ank = 0.075
    lows = []
    for k in range(N):
        for b in (7, 8):
            footdir = np.array([0, -0.25, 1]) / np.linalg.norm([0, -0.25, 1])
            q = out_q[k, b]
            # つま先の位置（足の長さ 0.2m）
            x, y, z, w = q
            R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            toe = out_p[k, b] + R @ (footdir * 0.2)
            lows.append(min(out_p[k, b][1] - ank, toe[1] - 0.02))
    g = min(lows)
    out_p[:, :, 1] -= g
    # 符号をそろえる（隣のフレームと同じ側）
    for b in range(len(BONES)):
        if out_q[0, b, 3] < 0: out_q[0, b] *= -1
        for k in range(1, N):
            if out_q[k, b] @ out_q[k - 1, b] < 0: out_q[k, b] *= -1
    speed = dist * scale / T
    print(name, path, 'frames', f0, f1, 'T', round(T, 3), 's  stride(cycle)', round(dist * scale, 2), 'm  speed', round(speed, 2), 'm/s  hipY', round(float(out_p[:, 0, 1].mean()), 3), file=sys.stderr)
    # 基準の姿勢の関節（BVH の骨の長さを使い、向きは基準の向き）
    rest = np.zeros((len(BONES), 3))
    hip_h = float(out_p[:, 0, 1].max())  # 立った時の腰の高さに近い
    for b, (_, j, ch, d, pa) in enumerate(BONES):
        if pa < 0: rest[b] = [0, 0, 0]; continue
        pj = BONES[pa][1]
        off = (P0[0, idx[j]] - P0[0, idx[pj]]) * scale
        if BONES[pa][0] in ('thighL', 'thighR', 'shinL', 'shinR', 'armL', 'armR'):
            off = np.array(BONES[pa][3], float) * np.linalg.norm(off)
        rest[b] = rest[pa] + off
    # 脚の長さから腰の高さを決める（足首＋0.075 が地面）
    rest[:, 1] += -rest[7, 1] + ank
    return {'name': name, 'T': T, 'cycle': dist * scale, 'q': np.round(out_q, 4).tolist(), 'p': np.round(out_p, 4).tolist()}, rest

if __name__ == '__main__':
    d = sys.argv[1]
    clips = []; rest = None
    for f, n in [('35_01.bvh', 'walk'), ('16_35.bvh', 'jog'), ('09_01.bvh', 'run')]:
        c, r = process(f'{d}/{f}', n); clips.append(c)
        if n == 'run': rest = r
    json.dump({'source': 'CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), BVH conversion by B. Hahne', 'bones': [b[0] for b in BONES], 'parent': [b[4] for b in BONES], 'rest': np.round(rest, 4).tolist(), 'N': N, 'clips': clips}, open(sys.argv[2], 'w'))
