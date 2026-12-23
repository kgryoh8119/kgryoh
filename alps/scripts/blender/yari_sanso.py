# 試作：槍ヶ岳山荘の本館を Blender（画面なし、bpy）で作り、絵を 1 枚に焼いて .glb に書き出す。ゲームでは使わない（いまの作りを続ける）。
#   python yari_sanso.py <hut-dims.mts の出力> <出力フォルダ> [絵の大きさ]
# 大きさ・窓の並び・色は、いまのゲームの本館（render/hutblock.ts、sim/hutsites.ts）に合わせる。壁の板の幅、窓のくぼみ、雨どい、汚れは推定。
# 名前や会社の印は入れない（看板の字はゲームが描く）
import bpy, bmesh, json, math, sys, os
from mathutils import Vector

SRC, OUT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
NRM = len(sys.argv) > 4  # 4 つ目があれば、凹凸の絵も入れる
D = json.load(open(SRC)); HW, HD, G = D['hw'], D['hd'], D['ground']
os.makedirs(OUT, exist_ok=True)
H, PITCH, OV, BASE = 5.7, 0.3, 0.6, -3.6
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ---- 座標：ゲームの (u, 高さ, v) → Blender の (u, -v, 高さ)
def P(u, y, v): return Vector((u, -v, y))
def ground(u, v):
    i, j = min(27.999, max(0, v + 14)), min(23.999, max(0, u + 12)); a, b = int(i), int(j); f, g = i - a, j - b
    return (G[a][b] * (1 - g) + G[a][b + 1] * g) * (1 - f) + (G[a + 1][b] * (1 - g) + G[a + 1][b + 1] * g) * f

MATS = ['wall', 'roof', 'trim', 'glass', 'door', 'stone', 'steel', 'soffit', 'seam', 'reveal', 'back']
# 絵の細かさ（壁を 1 として）。細い部材や、ほとんど見えない面には小さく割り当てる
DENS = dict(wall=1, roof=.75, trim=.45, glass=.6, door=.8, stone=.7, steel=.3, soffit=.25, seam=.22, reveal=.3, back=.03)
bm = bmesh.new()
def quad(pts, m):
    f = bm.faces.new([bm.verts.new(P(*p)) for p in pts]); f.material_index = MATS.index(m); return f
def box(u0, u1, y0, y1, v0, v1, m, skip=''):
    """skip：作らない面（見えない裏など）。u- u+ y- y+ v- v+"""
    F = {'u-': [(u0, y0, v0), (u0, y0, v1), (u0, y1, v1), (u0, y1, v0)], 'u+': [(u1, y0, v1), (u1, y0, v0), (u1, y1, v0), (u1, y1, v1)],
         'v-': [(u1, y0, v0), (u0, y0, v0), (u0, y1, v0), (u1, y1, v0)], 'v+': [(u0, y0, v1), (u1, y0, v1), (u1, y1, v1), (u0, y1, v1)],
         'y-': [(u0, y0, v0), (u1, y0, v0), (u1, y0, v1), (u0, y0, v1)], 'y+': [(u0, y1, v1), (u1, y1, v1), (u1, y1, v0), (u0, y1, v0)]}
    for k, p in F.items():
        if k not in skip.split(): quad(p, m)

# ---- 壁：窓と扉の所をあけ、くぼませる
def wall(n, L, open_):
    """n：面の向き（u か v の ±1）。open_：(中心 a, 下 y0, 上 y1, 幅, 種類)"""
    d = HW if n[0] else HD
    def at(a, y, o): return (n[0] * (d + o), y, a) if n[0] else (a, y, n[1] * (d + o))
    s = -1 if (n[0] < 0 or n[1] > 0) else 1
    def face(a0, a1, y0, y1, o, m):
        p = [(a0, y0), (a1, y0), (a1, y1), (a0, y1)]
        if s > 0: p = p[::-1]
        quad([at(a, y, o) for a, y in p], m)
    xs = sorted({-L, L} | {round(a + k * w / 2, 4) for a, _, _, w, _ in open_ for k in (-1, 1)})
    ys = sorted({0.0, H} | {round(y, 4) for q in open_ for y in q[1:3]})
    for i in range(len(xs) - 1):
        col, run = (xs[i] + xs[i + 1]) / 2, None
        for j in range(len(ys)):
            free = j < len(ys) - 1 and not any(abs(col - a) < w / 2 and y0 < (ys[j] + ys[j + 1]) / 2 < y1 for a, y0, y1, w, _ in open_)
            if free and run is None: run = ys[j]
            if not free and run is not None: face(xs[i], xs[i + 1], run, ys[j], 0, 'wall'); run = None
    for a, y0, y1, w, kind in open_:
        R, a0, a1 = 0.11, a - w / 2, a + w / 2
        def side(p, q):  # くぼみの内側の面
            r = [at(*p, 0), at(*q, 0), at(*q, -R), at(*p, -R)]; quad(r if s > 0 else r[::-1], 'reveal')
        side((a0, y0), (a1, y0)); side((a1, y0), (a1, y1)); side((a1, y1), (a0, y1)); side((a0, y1), (a0, y0))
        def bar(b0, b1, c0, c1, o0, o1, m):
            lo, hi = sorted((n[0] or n[1]) * (d + o) for o in (o0, o1))
            back = ('u' if n[0] else 'v') + ('-' if (n[0] or n[1]) > 0 else '+')
            box(*((lo, hi, c0, c1, b0, b1) if n[0] else (b0, b1, c0, c1, lo, hi)), m, back)
        face(a0, a1, y0, y1, -R, 'glass' if kind == 'win' else 'door')
        T = 0.07  # 外の縁取り
        bar(a0 - T, a1 + T, y1, y1 + T, 0, 0.035, 'trim'); bar(a0 - T, a0, y0, y1, 0, 0.035, 'trim'); bar(a1, a1 + T, y0, y1, 0, 0.035, 'trim')
        if kind == 'win':
            bar(a0 - T - 0.03, a1 + T + 0.03, y0 - 0.06, y0, 0, 0.09, 'steel')  # 水切り
            bar(a - 0.03, a + 0.03, y0, y1, -R, -R + 0.05, 'trim')               # 引き違いの合わせ目
            for q0, q1 in ((a0, a0 + 0.05), (a1 - 0.05, a1)): bar(q0, q1, y0, y1, -R, -R + 0.03, 'trim')
            for q0, q1 in ((y0, y0 + 0.05), (y1 - 0.05, y1)): bar(a0, a1, q0, q1, -R, -R + 0.03, 'trim')
        else:
            for q0, q1 in ((a0 + 0.12, a - 0.06), (a + 0.06, a1 - 0.12)): face(q0, q1, 0.95, 1.85, -R + 0.006, 'glass')
            bar(a - 0.025, a + 0.025, y0, y1, -R, -R + 0.04, 'steel')

fr = D['front']; FS = fr[0]
def rows(n):
    L = HD if n[0] else HW; cnt = max(1, int((2 * L - 1.2) // 2.6)); out = []
    for f in range(2):
        for k in range(cnt):
            a = (k - (cnt - 1) / 2) * 2.6
            if f == 0 and n == tuple(fr) and abs(a) < 1.7: continue
            y = 1.5 + f * 2.7; u, v = (n[0] * (HW + 0.5), a) if n[0] else (a, n[1] * (HD + 0.5))
            if ground(u, v) > y - 0.6: continue
            out.append((a, y - 0.5, y + 0.5, 1.36, 'win'))
    if n == tuple(fr): out.append((0, 0.0, 2.1, 1.7, 'door'))
    return out
for n in ((1, 0), (-1, 0), (0, 1), (0, -1)): wall(n, HD if n[0] else HW, rows(n))
# 壁のすぐ裏の暗い箱（面のつなぎ目から向こうの光が漏れないように）
box(-HW + .13, HW - .13, 0, H, -HD + .13, HD - .13, 'back', 'y- y+')
# 角の縁
for su in (-1, 1):
    for sv in (-1, 1):
        u, v = su * HW, sv * HD; box(min(u, u + su * .03) - .06 * (su > 0), max(u, u + su * .03) + .06 * (su < 0), 0, H, min(v, v + sv * .03) - .06 * (sv > 0), max(v, v + sv * .03) + .06 * (sv < 0), 'trim', 'y- y+')
# 妻の三角
RISE = HW * PITCH
for sv in (-1, 1):
    p = [(-HW, H, sv * HD), (HW, H, sv * HD), (0, H + RISE, sv * HD)]; quad(p if sv > 0 else p[::-1], 'wall')
    box(-.45, .45, H + .35, H + .8, *sorted((sv * HD, sv * (HD + .05))), 'steel', 'v-' if sv > 0 else 'v+')  # 換気口

# ---- 屋根：厚みのある面、縦の継ぎ目、棟、鼻隠し、雨どい、雪止め
E = HW + OV; yo = lambda u: H + RISE - abs(u) * PITCH
TH = 0.14
for s in (-1, 1):
    a, b = (0, yo(0) + TH), (s * E, yo(E) + TH); V0, V1 = -HD - OV, HD + OV
    q = [(a[0], a[1], V1), (b[0], b[1], V1), (b[0], b[1], V0), (a[0], a[1], V0)]; quad(q if s > 0 else q[::-1], 'roof')
    q = [(a[0], a[1] - TH, V1), (b[0], b[1] - TH, V1), (b[0], b[1] - TH, V0), (a[0], a[1] - TH, V0)]; quad(q[::-1] if s > 0 else q, 'soffit')
    q = [(b[0], b[1], V1), (b[0], b[1] - TH - .1, V1), (b[0], b[1] - TH - .1, V0), (b[0], b[1], V0)]; quad(q if s > 0 else q[::-1], 'roof')
    for sv, V in ((-1, V0), (1, V1)):
        q = [(a[0], a[1] + .02, V), (a[0], a[1] - TH - .06, V), (b[0], b[1] - TH - .06, V), (b[0], b[1] + .02, V)]; quad(q if (s * sv) > 0 else q[::-1], 'roof')
    n = round((V1 - V0) / 0.45)
    for i in range(n + 1):  # 縦の継ぎ目（上に細い山）
        v = V0 + (V1 - V0) * i / n; w, h = .018, .045
        t0, t1 = (a[0], a[1]), b
        for q in ([(t0[0], t0[1], v - w), (t1[0], t1[1], v - w), (t1[0], t1[1] + h, v), (t0[0], t0[1] + h, v)], [(t0[0], t0[1] + h, v), (t1[0], t1[1] + h, v), (t1[0], t1[1], v + w), (t0[0], t0[1], v + w)]): quad(q[::-1] if s > 0 else q, 'seam')
    for k in (0.62, 0.86):  # 雪止め
        u = s * E * k; box(*sorted((u, u + s * .05)), yo(u) + TH, yo(u) + TH + .07, V0 + .3, V1 - .3, 'steel', 'y-')
    g0, g1 = sorted((b[0], b[0] + s * .13)); box(g0, g1, b[1] - .24, b[1] - .1, V0, V1, 'steel', 'u-' if s > 0 else 'u+')  # 雨どい
    for sv in (-1, 1):  # たてどい
        u, v = s * (HW + .1), sv * (HD - .35); box(u - .045, u + .045, max(-1.5, ground(u, v)) + .05, H - .15, v - .045, v + .045, 'steel', 'y- y+ ' + ('u-' if s > 0 else 'u+'))
box(-.17, .17, H + RISE + TH - .03, H + RISE + TH + .09, -HD - OV - .02, HD + OV + .02, 'roof', 'y-')

# ---- 入口のひさしと柱、扉の前の石
o = FS * HW
u0, u1 = sorted((o, o + FS * 1.45)); y = 2.24
q = [(o, y + .14, 1.75), (o + FS * 1.5, y, 1.75), (o + FS * 1.5, y, -1.75), (o, y + .14, -1.75)]
quad(q if FS > 0 else q[::-1], 'roof'); q2 = [(p[0], p[1] - .09, p[2]) for p in q]; quad(q2[::-1] if FS > 0 else q2, 'soffit')
box(*sorted((o + FS * 1.46, o + FS * 1.52)), y - .13, y + .03, -1.77, 1.77, 'trim')
for sv in (-1, 1):
    q = [(o, y + .17, sv * 1.75), (o, y + .03, sv * 1.75), (o + FS * 1.5, y - .11, sv * 1.75), (o + FS * 1.5, y + .02, sv * 1.75)]; quad(q if FS * sv > 0 else q[::-1], 'trim')
    box(*sorted((o + FS * 1.3, o + FS * 1.42)), ground(o + FS * 1.36, sv * 1.6) - .1, y - .05, sv * 1.6 - .06, sv * 1.6 + .06, 'trim', 'y- y+')
for st in D['stairs']:
    box(st['x'] - st['sx'] / 2, st['x'] + st['sx'] / 2, st['bot'], st['top'], st['z'] - st['sz'] / 2, st['z'] + st['sz'] / 2, 'stone', 'y-')
# ---- 石垣（下へ少し広がる）
B = 0.16
for n in ((1, 0), (-1, 0), (0, 1), (0, -1)):
    L = (HD if n[0] else HW); d = (HW if n[0] else HD)
    def w(a, y, k): return (n[0] * (d + k), y, a * (L + k) / L) if n[0] else (a * (L + k) / L, y, n[1] * (d + k))
    p = [w(-L, BASE, B + .3), w(L, BASE, B + .3), w(L, 0, B), w(-L, 0, B)]; c = [w(-L, 0, B), w(L, 0, B), w(L, 0.03, 0), w(-L, 0.03, 0)]
    fl = n[0] > 0 or n[1] < 0
    quad(p[::-1] if fl else p, 'stone'); quad(c[::-1] if fl else c, 'stone')
# ---- 煙突
def tube(u, v, y0, y1, r, m, k=8):
    ring = [(u + r * math.cos(2 * math.pi * i / k), v + r * math.sin(2 * math.pi * i / k)) for i in range(k)]
    for i in range(k):
        a, b = ring[i], ring[(i + 1) % k]; quad([(b[0], y0, b[1]), (a[0], y0, a[1]), (a[0], y1, a[1]), (b[0], y1, b[1])], m)
    f = bm.faces.new([bm.verts.new(P(a, y1, b)) for a, b in ring[::-1]]); f.material_index = MATS.index(m)
tube(1.4, 4.2, yo(1.4), yo(1.4) + 1.1, .11, 'steel'); tube(1.4, 4.2, yo(1.4) + 1.15, yo(1.4) + 1.24, .2, 'steel')

me = bpy.data.meshes.new('yari-sanso'); bm.normal_update(); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('yari-sanso', me); sc.collection.objects.link(ob)
print('三角形', sum(len(p.vertices) - 2 for p in me.polygons))
# 夜に光る窓の印（頂点の色の赤）
ca = me.color_attributes.new('glow', 'BYTE_COLOR', 'CORNER')
for p in me.polygons:
    for l in p.loop_indices: ca.data[l].color = (1, 1, 1, 1) if p.material_index == MATS.index('glass') else (0, 0, 0, 1)

# ---- 絵：場所から決まる模様（板の重なり・汚れ・石）
def lin(c): return tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (q / 255 for q in c)) + (1,)
def P0(c): m = c[0] * .3 + c[1] * .59 + c[2] * .11; return lin([(v + (m - v) * .22) * .84 for v in c])
def scale(c, k): return (c[0] * k, c[1] * k, c[2] * k, 1)
class N:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
        s.b = s.n('ShaderNodeBsdfDiffuse'); o = s.n('ShaderNodeOutputMaterial'); s.t.links.new(s.b.outputs[0], o.inputs[0]); s.pos = s.n('ShaderNodeNewGeometry').outputs['Position']
        s.img = s.n('ShaderNodeTexImage'); s.t.nodes.active = s.img
    def n(s, k, **kw):
        q = s.t.nodes.new(k)
        for a, v in kw.items(): setattr(q, a, v)
        return q
    def put(s, q, **kw):
        for k, v in kw.items():
            i = q.inputs[int(k[1:])] if k[0] == 'i' and k[1:].isdigit() else q.inputs[k]
            if hasattr(v, 'links') or hasattr(v, 'is_output'): s.t.links.new(v, i)
            else: i.default_value = v
        return q
    def math(s, op, a, b=0.0, c=0.0): return s.put(s.n('ShaderNodeMath', operation=op), i0=a, i1=b, i2=c).outputs[0]
    def map(s, sc_): return s.put(s.n('ShaderNodeVectorMath', operation='MULTIPLY'), i0=s.pos, i1=sc_).outputs[0]
    def noise(s, sc_, scale_=1.0, det=4.0): return s.put(s.n('ShaderNodeTexNoise'), Vector=s.map(sc_), Scale=scale_, Detail=det).outputs[0]
    def mix(s, f, a, b): return s.put(s.n('ShaderNodeMix', data_type='RGBA'), i0=f, i6=a, i7=b).outputs[2]
    def ramp(s, v, a, b): return s.put(s.n('ShaderNodeMapRange'), i0=v, i1=a, i2=b).outputs[0]
    def z(s): return s.put(s.n('ShaderNodeSeparateXYZ'), i0=s.pos).outputs
    def done(s, col, h=None, dist=.02, st=1.0):
        s.t.links.new(col, s.b.inputs['Color']) if hasattr(col, 'is_output') else setattr(s.b.inputs['Color'], 'default_value', col)
        if h is not None: s.t.links.new(s.put(s.n('ShaderNodeBump'), Strength=st, Distance=dist, Height=h).outputs[0], s.b.inputs['Normal'])
        return s.m
W, Rf, Tr = P0((150, 74, 68)), P0((150, 48, 50)), P0((198, 200, 202))
def m_wall():
    q = N('wall'); z = q.z()[2]; f = q.math('FRACT', q.math('DIVIDE', z, .3)); lap = q.ramp(f, 0, .12)  # 横の板の重なり
    streak = q.ramp(q.noise((2.2, 2.2, .12), 1.6), .45, .75); tone = q.noise((.35, .35, .9), 1.3)
    c = q.mix(q.ramp(tone, .3, .7), scale(W, .86), scale(W, 1.12)); c = q.mix(q.math('MULTIPLY', streak, .32), c, scale(W, .5))
    c = q.mix(q.math('MULTIPLY', q.ramp(z, 1.0, 0.0), .3), c, (.12, .11, .1, 1)); c = q.mix(q.math('MULTIPLY', q.math('SUBTRACT', 1.0, lap), .55), c, scale(W, .3))
    return q.done(c, q.math('MULTIPLY', f, -1.0), .03)
def m_roof():
    q = N('roof'); c = q.mix(q.ramp(q.noise((.5, .25, .5), 1.2), .3, .7), scale(Rf, .82), scale(Rf, 1.16)); c = q.mix(q.math('MULTIPLY', q.ramp(q.noise((.5, 3.5, .5), 2.0), .52, .75), .28), c, (.2, .15, .13, 1))
    return q.done(c, q.noise((1.0, 2.0, 1.0), 1.5), .03, .35)
def m_stone():
    q = N('stone'); v = q.map((1.5, 1.5, 2.1)); a = q.put(q.n('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE'), Vector=v, Scale=1.0, Randomness=.85).outputs[0]; b = q.put(q.n('ShaderNodeTexVoronoi'), Vector=v, Scale=1.0, Randomness=.85).outputs[1]
    g = q.put(q.n('ShaderNodeSeparateColor'), i0=b).outputs[0]; S = lin((126, 122, 114)); c = q.mix(g, scale(S, .7), scale(S, 1.22)); c = q.mix(q.math('MULTIPLY', q.ramp(q.noise((3, 3, 3), 2.0), .4, .7), .35), c, scale(S, .62)); e = q.ramp(a, .0, .09)
    return q.done(q.mix(e, scale(S, .25), c), q.math('ADD', e, q.math('MULTIPLY', q.noise((4, 4, 4), 2.0), .35)), .09)
def m_flat(name, col, var=.1, dist=.0):
    q = N(name); return q.done(q.mix(q.ramp(q.noise((1.5, 1.5, 1.5), 2.0), .3, .7), scale(col, 1 - var), scale(col, 1 + var)))
def m_glass():
    q = N('glass'); c = lin((46, 56, 66)); f = q.ramp(q.noise((.6, .6, 1.3), 1.0), .35, .65); return q.done(q.mix(f, scale(c, .7), scale(c, 1.7)))
def m_door():
    q = N('door'); c = lin((84, 58, 40)); return q.done(q.mix(q.noise((9, 9, .8), 1.5), scale(c, .7), scale(c, 1.25)))
for f in (m_wall, m_roof, lambda: m_flat('trim', Tr, .06), m_glass, m_door, m_stone, lambda: m_flat('steel', lin((112, 114, 118)), .12), lambda: m_flat('soffit', scale(W, .75), .08), lambda: m_flat('seam', scale(Rf, 1.02), .1), lambda: m_flat('reveal', scale(Tr, .42), .06), lambda: m_flat('back', scale(W, .3), .02)): me.materials.append(f())

# ---- 展開（UV）と焼き込み
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in sc.collection.objects if o.type == 'MESH']
for o in parts:  # 材質ごとに展開し、細かさをそろえてから 1 つに戻す
    for q in parts: q.select_set(q is o)
    bpy.context.view_layer.objects.active = o; k = DENS[MATS[o.data.polygons[0].material_index]] if len(o.data.materials) > 1 else DENS[o.data.materials[0].name]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-4)
    bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    d = o.data; uv = d.uv_layers.active.data; au = 0
    for p in d.polygons:
        c = [uv[l].uv for l in p.loop_indices]; au += abs(sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c)))) / 2
    f = k * math.sqrt(sum(p.area for p in d.polygons) / max(au, 1e-9)) / 40
    for l in uv: l.uv = l.uv * f
for q in parts: q.select_set(True)
bpy.context.view_layer.objects.active = ob; bpy.ops.object.join(); me = ob.data
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(margin=0.002, rotate=True, rotate_method='AXIS_ALIGNED', scale=True, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
# 地面（陰を焼くためだけ）
gm = bpy.data.meshes.new('g'); vs = [P(u - 12, G[v][u], v - 14) for v in range(29) for u in range(25)]; gm.from_pydata(vs, [], [(v * 25 + u, v * 25 + u + 1, v * 25 + u + 26, v * 25 + u + 25) for v in range(28) for u in range(24)]); go = bpy.data.objects.new('g', gm); sc.collection.objects.link(go)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.render.bake.margin = 3
world = bpy.data.worlds.new('w'); sc.world = world; world.light_settings.distance = 2.2
import numpy as np
def bake(kind, samples, color):
    im = bpy.data.images.new(kind, SIZE, SIZE, alpha=False, float_buffer=False); im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    for m in me.materials:
        for q in m.node_tree.nodes:
            if q.type == 'TEX_IMAGE': q.image = im; m.node_tree.nodes.active = q
    sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, **({'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {}))
    a = np.empty(SIZE * SIZE * 4, dtype=np.float32); im.pixels.foreach_get(a); return im, a.reshape(-1, 4)
ci, c = bake('DIFFUSE', 4, True); _, ao = bake('AO', 96, False); ni, _n = bake('NORMAL', 4, False)
c[:, :3] *= (0.32 + 0.68 * np.clip(ao[:, :3], 0, 1) ** 1.15); ci.pixels.foreach_set(c.ravel()); ci.update()

# ---- 書き出し：材質 1 つ、絵 2 枚（色と陰・凹凸）
m = bpy.data.materials.new('hut'); m.use_nodes = True; t = m.node_tree; b = next(q for q in t.nodes if q.type == 'BSDF_PRINCIPLED')
a = t.nodes.new('ShaderNodeTexImage'); a.image = ci; t.links.new(a.outputs[0], b.inputs['Base Color'])
if NRM: nn = t.nodes.new('ShaderNodeTexImage'); nn.image = ni; nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(nn.outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], b.inputs['Normal'])
b.inputs['Roughness'].default_value = .9; b.inputs['Metallic'].default_value = 0
me.materials.clear(); me.materials.append(m)
for p in me.polygons: p.material_index = 0; p.use_smooth = False
for n_, im in (('color', ci), ('normal', ni)): im.filepath_raw = os.path.join(OUT, n_ + '.png'); im.file_format = 'PNG'; im.save()
go.select_set(False); ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'yari-sanso.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=82, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_tangents=False, export_animations=False)
print('大きさ', os.path.getsize(os.path.join(OUT, 'yari-sanso.glb')))
