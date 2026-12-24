# The things on the cards other than letters: ornaments, hearts, a clock, a gift and so on.
# blender -b --factory-startup --python art/objects.py -- out_dir ball-red ball-silver heart-red ...
# What a card later draws into (a face, a dial, a date) is left blank, and its place is written to the
# json next to the picture, in pixels.
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import lib as L
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

a = L.args()
out = a[0]
os.makedirs(out, exist_ok=True)
FAST = os.environ.get('FAST') == '1'
MATS = {'red': L.red_foil, 'silver': L.silver, 'black': L.black}


# ---------- building blocks ----------
def lathe(profile, seg=160, mat=None, name='lathe', axis='Z'):
    # A profile of (radius, height) turned around an axis.
    vs, fs = [], []
    n = len(profile)
    for s in range(seg):
        t = 2 * math.pi * s / seg
        for r, z in profile:
            vs.append((r * math.cos(t), r * math.sin(t), z))
    for s in range(seg):
        q = (s + 1) % seg
        for i in range(n - 1):
            fs.append((s * n + i, q * n + i, q * n + i + 1, s * n + i + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    if axis == 'Y':
        me.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    ob = L.link(name, me, mat)
    tidy(ob)
    return ob


def tidy(ob, angle=None):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    L.smooth(ob)
    return ob


def sphere(r, at=(0, 0, 0), mat=None, seg=160):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=at)
    ob = bpy.context.object
    L.smooth(ob)
    if mat:
        ob.data.materials.append(mat)
    return ob


def torus(R, r, at=(0, 0, 0), rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=96, minor_segments=24, location=at, rotation=rot)
    ob = bpy.context.object
    L.smooth(ob)
    if mat:
        ob.data.materials.append(mat)
    return ob


def box(w, d, h, at=(0, 0, 0), bevel=0.03, mat=None, rot=(0, 0, 0), seg=5):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
    ob = bpy.context.object
    ob.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = ob.modifiers.new('b', 'BEVEL')
        m.width = bevel
        m.segments = seg
        m.limit_method = 'ANGLE'
    L.smooth(ob)
    if mat:
        ob.data.materials.append(mat)
    return ob


def tube(points, r, mat=None, cyclic=False, res=10, name='tube'):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS')
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    sp.use_endpoint_u = not cyclic
    sp.use_cyclic_u = cyclic
    sp.order_u = 4
    sp.resolution_u = 12
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    if mat:
        cu.materials.append(mat)
    return ob


def outline_mesh(pts, thick=0.05, voxel=0.012):
    # A closed flat outline in x and z as the thin even shell the cloth is pumped up from.
    bm = bmesh.new()
    vs = [bm.verts.new((x, -thick / 2, z)) for x, z in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in r['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y += thick
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('o')
    bm.to_mesh(me)
    bm.free()
    ob = L.link('o', me)
    m = ob.modifiers.new('r', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = voxel
    m2 = L.mesh_of(ob)
    bpy.data.objects.remove(ob)
    return m2


def balloon(me, mat, yaw=0.0):
    lo, hi = L.bounds(me)
    c = (lo + hi) / 2
    me.transform(Matrix.Translation((-c[0], -c[1], -c[2])))
    ob = L.link('b', me, mat)
    L.smooth(ob)
    s = ob.modifiers.new('s', 'SUBSURF')
    s.render_levels = s.levels = 1
    ob.rotation_euler = (0, 0, yaw)
    bpy.context.view_layer.update()
    return ob


def lacquer(color, rough=0.12, name='lacquer'):
    m, b = L.principled(name, Base_Color=color, Metallic=0.0, Roughness=rough, Specular_IOR_Level=0.32)
    return m


def matte(color, rough=0.7, name='matte'):
    m, b = L.principled(name, Base_Color=color, Metallic=0.0, Roughness=rough, Specular_IOR_Level=0.3)
    return m


# ---------- shooting ----------
def frame(w, h, px, at=(0, 0, 0), dist=14, samples=192, tilt=0.0, exposure=0.0):
    pw, ph = int(round(w * px)), int(round(h * px))
    L.studio(pw, ph, samples=48 if FAST else samples, exposure=exposure)
    cam = L.camera(w, h, dist=dist, at=at, tilt=tilt)
    bpy.context.view_layer.update()
    return cam, pw, ph


def spot(cam, pw, ph, p):
    v = world_to_camera_view(bpy.context.scene, cam, Vector(p))
    return [round(v.x * pw, 1), round((1 - v.y) * ph, 1)]


def save(name, info):
    json.dump(info, open(os.path.join(out, name + '.json'), 'w'))


def shoot(name):
    L.shoot(os.path.join(out, name + '.png'))


def as_mirror(obs):
    # What the glass in front reflects and nothing else: the picture is later used as light on top.
    m, b = L.principled('mirror', Base_Color=(0, 0, 0), Metallic=0.0, Roughness=0.03, Coat_Weight=0.0, Specular_IOR_Level=0.7)
    for o in obs:
        o.data.materials.clear()
        o.data.materials.append(m)


def holdout(ob, on=True):
    ob.is_holdout = on


# ---------- the things ----------
def hook(top, mat, r=0.092):
    # The metal cap of an ornament with its ring.
    lathe([(0.0, top + 0.115), (r * 0.86, top + 0.115), (r, top + 0.1), (r, top - 0.012), (r * 1.04, top - 0.03), (r * 0.94, top - 0.04)], mat=mat, seg=96)
    torus(0.052, 0.011, at=(0, 0, top + 0.158), rot=(math.pi / 2, 0, 0), mat=mat)


def ball(col, snow=True, glass=False, top=False):
    L.clear()
    W, H = 1.36, 1.62
    cam, pw, ph = frame(W, H, 560, at=(0, 0, 0.12))
    m = MATS[col]()
    b = L.sk(next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs, 'Roughness')
    b.default_value = 0.07
    s = sphere(0.5, mat=m)
    if glass:
        as_mirror([s])
    else:
        hook(0.485, L.silver())
        if snow:
            L.snow_on([s], depth=0.085, cell=0.022, seed=5 + len(col), reach=0.8, ragged=0.22, cut=lambda w: math.hypot(w.x, w.y) > 0.085)
        # only the cap, the ring and the snow, to lie over a picture drawn on the ball
        s.is_holdout = top
    L.soft_lights()
    e = spot(cam, pw, ph, (0.5, 0, 0))
    c = spot(cam, pw, ph, (0, 0, 0))
    t = spot(cam, pw, ph, (0, 0, 0.485 + 0.21))
    name = 'ball-top' if top else 'ball-glass' if glass else 'ball-' + col
    save(name, {'w': pw, 'h': ph, 'cx': c[0], 'cy': c[1], 'r': round(e[0] - c[0], 1), 'hook': t[1]})
    shoot(name)


def heart_pts(n=160):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x / 30, (y if y > 0 else y * 0.86) / 31))
    return pts


def star_pts(R=0.56, r=0.27, soft=0.16):
    raw = []
    for i in range(10):
        t = math.pi / 2 + i * math.pi / 5
        q = R if i % 2 == 0 else r
        raw.append((q * math.cos(t), q * math.sin(t)))
    pts = []
    n = len(raw)
    for i in range(n):
        p0, p1, p2 = raw[i - 1], raw[i], raw[(i + 1) % n]
        for k in range(8):
            u = k / 7
            f = soft
            a_ = (p1[0] + (p0[0] - p1[0]) * f, p1[1] + (p0[1] - p1[1]) * f)
            b_ = (p1[0] + (p2[0] - p1[0]) * f, p1[1] + (p2[1] - p1[1]) * f)
            pts.append(((1 - u) ** 2 * a_[0] + 2 * u * (1 - u) * p1[0] + u * u * b_[0], (1 - u) ** 2 * a_[1] + 2 * u * (1 - u) * p1[1] + u * u * b_[1]))
    return pts


def shape(kind, col, var=0, snow=True, name=None):
    L.clear()
    pts = {'heart': heart_pts, 'star': star_pts, 'crown': crown_pts}[kind]()
    me = L.inflate(outline_mesh(pts, voxel=0.0125 + 0.0007 * var), pressure=7 + var)
    ob = balloon(me, MATS[col](), yaw=[0.1, -0.25, 0.32][var])
    lo, hi = L.bounds(me)
    W, H = float(hi[0] - lo[0]) + 0.3, float(hi[2] - lo[2]) + 0.4
    cam, pw, ph = frame(W, H, 620, at=(0, 0, 0.05))
    if snow:
        L.snow_on([ob], depth=0.085, cell=0.026, seed=11 + var, cut=(lambda w: w.z > 0.24) if kind == 'heart' else None)
    L.lights(low=0.3)
    name = name or '%s-%s%s' % (kind, col, 'abc'[var])
    save(name, {'w': pw, 'h': ph})
    shoot(name)


def flat_heart():
    # The balloon the next morning: little air left, lying on its side in the snow.
    L.clear()
    me = L.inflate(outline_mesh(heart_pts(), thick=0.03, voxel=0.0115), pressure=2.2, frames=30, shrink=-0.08, stiff=12, bend=0.03, mass=0.15)
    ob = L.link('b', me, L.red_foil())
    # sag: drop it on the floor
    lo, hi = L.bounds(me)
    me.transform(Matrix.Translation((0, 0, -(lo[2] + hi[2]) / 2)))
    ob.rotation_euler = (math.radians(-62), math.radians(14), math.radians(8))
    ob.location = (0, 0, 0.62)
    bpy.context.view_layer.update()
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=6)
    floor = bpy.context.object
    floor.modifiers.new('col', 'COLLISION')
    floor.collision.thickness_outer = 0.012
    floor.collision.cloth_friction = 40
    m = ob.modifiers.new('c', 'CLOTH')
    st = m.settings
    st.quality = 8
    st.mass = 0.25
    st.tension_stiffness = st.compression_stiffness = 14
    st.shear_stiffness = 6
    st.bending_stiffness = 0.05
    st.use_pressure = True
    st.uniform_pressure_force = 1.9
    st.air_damping = 2
    m.collision_settings.use_collision = True
    m.collision_settings.distance_min = 0.008
    sc = bpy.context.scene
    n = 60
    m.point_cache.frame_start, m.point_cache.frame_end = 1, n
    sc.frame_start, sc.frame_end = 1, n
    for f in range(1, n + 1):
        sc.frame_set(f)
    me2 = L.mesh_of(ob)
    me2.transform(ob.matrix_world)
    bpy.data.objects.remove(ob)
    bpy.data.objects.remove(floor)
    lo, hi = L.bounds(me2)
    c = (lo + hi) / 2
    me2.transform(Matrix.Translation((-c[0], -c[1], -lo[2])))
    ob = L.link('b', me2, L.red_foil())
    L.smooth(ob)
    s = ob.modifiers.new('s', 'SUBSURF')
    s.render_levels = s.levels = 1
    W, H = float(hi[0] - lo[0]) + 0.3, 0.8
    cam, pw, ph = frame(W, H, 760, at=(0, 0, 0.2), tilt=math.radians(24))
    L.lights()
    save('heart-flat', {'w': pw, 'h': ph})
    shoot('heart-flat')


# ---------- a knitted stitch ----------
def leg(side, seed, mat, cx=0.0, cz=0.0):
    # One arm of the V: three strands twisted together along a bent line. Cell: 1 wide, 0.8 tall.
    rng = np.random.default_rng(seed)
    ph = rng.random() * 6.28
    obs = []
    n = 26
    for k in range(3):
        pts = []
        for i in range(n):
            u = i / (n - 1)
            x = side * (0.065 + 0.225 * u ** 0.8 + 0.03 * math.sin(math.pi * u))
            z = -0.52 + 1.04 * u
            y = 0.10 - 0.17 * math.sin(math.pi * min(1, u * 1.08))
            fat = 0.40 + 0.60 * math.sin(math.pi * min(1.0, max(0.0, u * 0.94 + 0.05))) ** 0.6
            t = ph + side * u * 6.0 + k * 2 * math.pi / 3
            r = 0.103 * fat
            pts.append((cx + x + r * math.cos(t) * 0.96, y + r * math.sin(t), cz + z + r * math.cos(t) * 0.28))
        ob = tube(pts, 0.108, mat, res=6, name='strand')
        sp = ob.data.splines[0]
        for i, p in enumerate(sp.points):
            u = i / (n - 1)
            p.radius = 0.35 + 0.65 * math.sin(math.pi * min(1.0, max(0.0, u * 0.94 + 0.05))) ** 0.5
        obs.append(ob)
    # fluff
    cu = bpy.data.curves.new('fluff', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 0.0035
    cu.bevel_resolution = 0
    for _ in range(46):
        u = rng.random()
        x = side * (0.065 + 0.225 * u ** 0.8 + 0.03 * math.sin(math.pi * u))
        z = -0.52 + 1.04 * u
        t = rng.random() * 6.28
        d = Vector((math.cos(t), -abs(math.sin(t)) * 0.8, rng.random() - 0.4)).normalized()
        p0 = Vector((cx + x, -0.05, cz + z)) + d * 0.15
        sp = cu.splines.new('NURBS')
        sp.points.add(2)
        ln = 0.05 + 0.07 * rng.random()
        w = Vector((rng.random() - 0.5, rng.random() - 0.5, rng.random() - 0.5)) * 0.06
        for p, co in zip(sp.points, (p0, p0 + d * ln * 0.5 + w, p0 + d * ln + w * 1.6)):
            p.co = (*co, 1)
        sp.use_endpoint_u = True
        sp.order_u = 3
    f = bpy.data.objects.new('fluff', cu)
    bpy.context.collection.objects.link(f)
    cu.materials.append(mat)
    obs.append(f)
    return obs


YARN = {'white': (0.72, 0.72, 0.70), 'red': (0.80, 0.030, 0.012), 'black': (0.016, 0.016, 0.018)}


def stitch(col, var):
    L.clear()
    W, H = 1.3, 1.3
    cam, pw, ph = frame(W, H, 120, samples=256)
    m, b = L.principled('yarn', Base_Color=YARN[col], Roughness=0.85, Specular_IOR_Level=0.12, Sheen_Weight=0.35, Sheen_Roughness=0.5)
    for gx in (-1, 0, 1):
        for gz in (-2, -1, 0, 1, 2):
            for side in (-1, 1):
                mid = gx == 0 and gz == 0
                for ob in leg(side, 1000 * var + 10 * (gx + 1) + (gz + 2) * 100 + (side + 1), m, gx * 1.0, gz * 0.8):
                    ob.visible_camera = mid
    bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0.3, 0), rotation=(math.pi / 2, 0, 0))
    back = bpy.context.object
    back.data.materials.append(matte(tuple(v * 0.3 for v in YARN[col])))
    back.visible_camera = False
    w = L.sk(bpy.context.scene.world.node_tree.nodes, 'Background')
    L.sk(w.inputs, 'Color').default_value = (0.42, 0.42, 0.42, 1)
    L.area((-4, -5, 6), (0, 0, 0), 2.6, 620)
    L.area((5, -6, 1), (0, 0, 0), 3, 90)
    name = 'knit-%s%s' % (col, 'abc'[var])
    save(name, {'w': pw, 'h': ph, 'cell': 120})
    shoot(name)


# ---------- the snow globe with a snowman who has no head yet ----------
def snowball(r, at, seed, mat):
    ob = sphere(r, at=at, mat=mat, seg=128)
    d = ob.modifiers.new('d', 'DISPLACE')
    tx = bpy.data.textures.new('n', 'CLOUDS')
    tx.noise_scale = r * 0.7
    d.texture = tx
    d.strength = r * 0.09
    d.texture_coords = 'GLOBAL'
    return ob


GLOBE = {'r': 1.0, 'head': (0.0, -0.06, 0.345), 'hr': 0.272}


def unseen_lamps():
    # The lamps go on lighting things but no longer show in what is polished.
    for ob in bpy.data.objects:
        if ob.type == 'LIGHT':
            ob.visible_glossy = False


def globe(layer):
    # back: the stand, the snow inside, the body. front: the hat, the scarf's knot, the glass and
    # the snow on top. Between the two the card draws the person's picture as the head.
    L.clear()
    W, H = 2.5, 3.1
    cam, pw, ph = frame(W, H, 420, at=(0, 0, -0.27), dist=12, samples=256)
    snow = L.snow_mat()
    red, silver, black = L.red_foil(), L.silver(), L.black()
    stand, inside, front = [], [], []
    # the stand: one smooth line from the collar, which holds the glass, down to the foot
    wall = [(0.722 + 0.128 * (i / 32) ** 2.3, -0.735 - 0.665 * i / 32) for i in range(33)]
    foot = [(0.0, -1.56), (0.89, -1.56), (0.915, -1.552), (0.925, -1.535), (0.925, -1.455), (0.917, -1.434), (0.90, -1.422), (0.872, -1.412)]
    stand += [lathe(foot + wall[::-1] + [(0.715, -0.728), (0.0, -0.728)], mat=lacquer((0.006, 0.006, 0.007), 0.12))]
    stand += [torus(0.724, 0.036, at=(0, 0, -0.722), mat=silver), torus(0.915, 0.026, at=(0, 0, -1.485), mat=silver)]
    # snow inside: a low hill that lies against the glass
    hill = [(0.735 * i / 30, -0.505 - 0.075 * (i / 30) ** 2.2) for i in range(31)]
    hill += [(0.752, -0.586), (0.764, -0.595), (0.770, -0.607), (0.767, -0.622), (0.748, -0.645), (0.722, -0.672), (0.690, -0.702), (0.655, -0.735), (0.0, -0.75)]
    h = lathe(hill, mat=snow, seg=128)
    d = h.modifiers.new('d', 'DISPLACE')
    tx = bpy.data.textures.new('n', 'CLOUDS')
    tx.noise_scale = 0.35
    d.texture = tx
    d.strength = 0.025
    d.texture_coords = 'GLOBAL'
    inside.append(h)
    # the body: one big ball, one smaller
    inside.append(snowball(0.335, (0, 0, -0.30), 1, snow))
    inside.append(snowball(0.235, (0, 0, 0.055), 2, snow))
    coal = matte((0.01, 0.01, 0.012), 0.5)
    for z, y in ((-0.03, -0.236), (-0.2, -0.32), (-0.32, -0.336)):
        inside.append(sphere(0.026, at=(0.0, y, z), mat=coal, seg=24))
    wood = matte((0.018, 0.013, 0.011), 0.8)
    inside.append(tube([(0.20, 0, 0.08), (0.34, -0.02, 0.17), (0.50, -0.05, 0.27), (0.64, -0.08, 0.40)], 0.0155, wood))
    inside.append(tube([(0.52, -0.055, 0.285), (0.60, -0.08, 0.27), (0.68, -0.1, 0.29)], 0.011, wood))
    inside.append(tube([(-0.20, 0, 0.08), (-0.35, -0.02, 0.10), (-0.52, -0.05, 0.16), (-0.66, -0.06, 0.28)], 0.0155, wood))
    inside.append(tube([(-0.55, -0.05, 0.175), (-0.64, -0.07, 0.15), (-0.71, -0.08, 0.17)], 0.011, wood))
    for o in inside[-4:]:
        o.visible_shadow = False  # a twig throws a dark notch on the edge of the hill
    # the scarf goes in front of the head's chin
    wool, _ = L.principled('wool', Base_Color=(0.62, 0.014, 0.006), Roughness=0.8, Sheen_Weight=0.1)
    front.append(torus(0.185, 0.06, at=(0, -0.02, 0.112), rot=(math.radians(8), 0, 0), mat=wool))
    tail = box(0.1, 0.034, 0.28, at=(0.105, -0.252, -0.05), bevel=0.013, mat=wool, rot=(math.radians(-7), math.radians(-9), 0))
    front.append(tail)
    # the hat: brim and crown
    hz = GLOBE['head'][2] + GLOBE['hr'] * 0.80
    felt, _ = L.principled('felt', Base_Color=(0.006, 0.006, 0.007), Roughness=0.5, Specular_IOR_Level=0.2)
    hat = lathe([(0.0, 0.29), (0.150, 0.29), (0.163, 0.278), (0.152, 0.03), (0.155, 0.018), (0.262, 0.012), (0.268, 0.002), (0.262, -0.008), (0.0, -0.008)], mat=felt, seg=96)
    band = lathe([(0.157, 0.085), (0.1585, 0.03)], mat=red, seg=96)
    for o in (hat, band):
        o.rotation_euler = (math.radians(6), math.radians(11), 0)
        o.location = (0.035, -0.05, hz)
        front.append(o)
    glass = sphere(1.0, seg=192)
    if layer == 'back':
        for o in front + [glass]:
            o.visible_camera = False
            o.visible_shadow = False
            o.visible_glossy = False
            o.visible_diffuse = False
        L.lights(0.06, 0.72, 420, 240, panels=False)
        L.area((0.0, -7.0, -2.4), (0, 0, -0.4), 4.5, 170)
        unseen_lamps()
        # a light down each side of the stand, from a little behind it: its middle is for the name
        L.card((-5.6, 3.2, -0.9), (0, 0, -1.1), 1.6, 7.0, 3.4, soft=0.7)
        L.card((5.6, 3.2, -0.9), (0, 0, -1.1), 0.9, 7.0, 2.4, soft=0.7)
        L.card((-2.0, -4.0, 7.0), (0, 0, -1.0), 4.0, 1.6, 4.0, soft=0.6)
    elif layer == 'hat':
        glass.hide_render = True
        for o in stand + inside:
            holdout(o)
        L.soft_lights(high=0.72, key=420)
    elif layer == 'snow':
        glass.hide_render = True
        for o in front + inside + stand:
            o.hide_render = True
        g2 = sphere(1.0, seg=128)
        bpy.context.view_layer.update()
        sn = L.snow_on([g2], depth=0.1, cell=0.032, seed=21, reach=0.83, ragged=0.13)
        holdout(g2)
        L.soft_lights(high=0.72, key=420)
    else:  # glass: it stands in the collar, so the stand hides the foot of it
        for o in front + inside:
            o.hide_render = True
        for o in stand:
            holdout(o)
            o.visible_glossy = o.visible_diffuse = o.visible_shadow = False
        as_mirror([glass])
        L.lights(0.06, 0.72, 420, 240, panels=False)
        unseen_lamps()
        # a window high on the left, clear of the face, and a long light down the right side
        L.card((-5.3, 1.9, 4.2), (0, 0, 0), 3.0, 4.2, 5.0, soft=0.25)
        L.card((6.7, 2.0, 0.6), (0, 0, 0), 0.9, 6.4, 3.0, soft=0.8)
    c = spot(cam, pw, ph, (0, 0, 0))
    e = spot(cam, pw, ph, (1.0, 0, 0))
    hd = spot(cam, pw, ph, GLOBE['head'])
    he = spot(cam, pw, ph, (GLOBE['hr'], GLOBE['head'][1], GLOBE['head'][2]))
    pl = spot(cam, pw, ph, (0, -0.84, -1.18))
    save('globe-' + layer, {'w': pw, 'h': ph, 'cx': c[0], 'cy': c[1], 'r': round(e[0] - c[0], 1), 'hx': hd[0], 'hy': hd[1], 'hr': round(he[0] - hd[0], 1), 'px': pl[0], 'py': pl[1]})
    shoot('globe-' + layer)

# ---------- an alarm clock with a blank dial ----------
def clock():
    L.clear()
    W, H = 1.5, 1.72
    cam, pw, ph = frame(W, H, 780, at=(0, 0, 0.12), samples=224)
    red, silver = L.red_foil(), L.silver()
    lathe([(0.0, -0.2), (0.46, -0.2), (0.515, -0.16), (0.53, -0.1), (0.53, 0.1), (0.515, 0.16), (0.47, 0.19), (0.45, 0.17), (0.445, 0.1), (0.0, 0.1)], mat=red, axis='Y', seg=192)
    torus(0.482, 0.024, at=(0, -0.178, 0), rot=(math.pi / 2, 0, 0), mat=silver)
    dial = lathe([(0.0, 0.0), (0.447, 0.0)], mat=matte((0.86, 0.86, 0.85), 0.55), axis='Y', seg=160)
    dial.location.y = -0.112
    snowy = []
    for sgn in (-1, 1):
        ang = sgn * math.radians(36)
        prof = [(0.0, 0.17)] + [(0.205 * math.sin(math.pi / 2 * k / 14), 0.17 * math.cos(math.pi / 2 * k / 14)) for k in range(1, 15)] + [(0.212, -0.012), (0.2, -0.02), (0.0, -0.02)]
        b = lathe(prof, mat=silver, seg=128)
        b.rotation_euler = (0, ang, 0)
        b.location = (math.sin(ang) * 0.615, 0, math.cos(ang) * 0.615)
        snowy.append(b)
        st = lathe([(0.0, 0.09), (0.03, 0.09), (0.03, -0.06), (0.0, -0.06)], mat=silver, seg=48)
        st.rotation_euler = (0, ang, 0)
        st.location = (math.sin(ang) * 0.56, 0, math.cos(ang) * 0.56)
        la = sgn * math.radians(148)
        lg = lathe([(0.0, 0.16), (0.034, 0.16), (0.05, -0.05), (0.066, -0.09), (0.05, -0.125), (0.0, -0.13)], mat=silver, seg=64)
        lg.rotation_euler = (0, la + math.pi, 0)
        lg.rotation_euler = (0, -sgn * math.radians(32), 0)
        lg.location = (math.sin(la) * 0.575, 0, math.cos(la) * 0.575)
    # the hammer and the handle
    tube([(0, 0, 0.5), (0, 0, 0.6), (0, 0, 0.68)], 0.013, silver)
    lathe([(0.0, 0.05), (0.036, 0.05), (0.036, -0.05), (0.0, -0.05)], mat=silver, seg=48).location = (0, 0, 0.7)
    tube([(-0.25, 0.02, 0.7), (-0.2, 0.02, 0.86), (0, 0.02, 0.925), (0.2, 0.02, 0.86), (0.25, 0.02, 0.7)], 0.017, silver)
    bpy.context.view_layer.update()
    L.snow_on(snowy, depth=0.075, cell=0.02, seed=4, reach=0.62, ragged=0.2)
    L.soft_lights(high=1.0, key=360)
    c = spot(cam, pw, ph, (0, -0.112, 0))
    e = spot(cam, pw, ph, (0.447, -0.112, 0))
    save('clock', {'w': pw, 'h': ph, 'cx': c[0], 'cy': c[1], 'r': round(e[0] - c[0], 1)})
    shoot('clock')


# ---------- a present: closed, and its box and lid apart ----------
def ribbon(points, mat, wide=0.07, cyclic=False, tilt=0.0):
    cu = bpy.data.curves.new('ribbon', 'CURVE')
    cu.dimensions = '3D'
    cu.extrude = wide
    cu.bevel_depth = 0.006
    cu.bevel_resolution = 3
    cu.twist_mode = 'Z_UP'
    sp = cu.splines.new('NURBS')
    sp.points.add(len(points) - 1)
    for pt, co in zip(sp.points, points):
        pt.co = (*co, 1)
        pt.tilt = tilt
    sp.use_endpoint_u = not cyclic
    sp.use_cyclic_u = cyclic
    sp.order_u = 4
    sp.resolution_u = 16
    ob = bpy.data.objects.new('ribbon', cu)
    bpy.context.collection.objects.link(ob)
    cu.materials.append(mat)
    return ob


def paper_foil():
    # wrapping foil: the balloon's foil with small creases
    m = L.red_foil()
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexNoise')
    L.sk(tex.inputs, 'Scale').default_value = 3.4
    L.sk(tex.inputs, 'Detail').default_value = 1.5
    bump = nt.nodes.new('ShaderNodeBump')
    L.sk(bump.inputs, 'Strength').default_value = 0.35
    L.sk(bump.inputs, 'Distance').default_value = 0.06
    co = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(L.sk(co.outputs, 'Object'), L.sk(tex.inputs, 'Vector'))
    nt.links.new(tex.outputs[0], L.sk(bump.inputs, 'Height'))
    nt.links.new(bump.outputs[0], L.sk(b.inputs, 'Normal'))
    L.sk(b.inputs, 'Roughness').default_value = 0.2
    return m


def gift(layer):
    L.clear()
    W, H = 1.9, 1.95
    tilt = math.radians(17)
    cam, pw, ph = frame(W, H, 560, at=(0, 0, 0.72), samples=224, tilt=tilt, dist=11)
    foil, silver = paper_foil(), L.silver()
    root = bpy.data.objects.new('root', None)
    bpy.context.collection.objects.link(root)
    body, lid = [], []
    if layer == 'box':
        for x, y, w_, d_ in ((0, -0.485, 1.0, 0.03), (0, 0.485, 1.0, 0.03), (-0.485, 0, 0.03, 0.94), (0.485, 0, 0.03, 0.94)):
            body.append(box(w_, d_, 0.78, at=(x, y, 0.39), bevel=0.0, mat=foil))
    else:
        body.append(box(1.0, 1.0, 0.78, at=(0, 0, 0.39), bevel=0.012, mat=foil))
    for x, y, w_, d_ in ((0, -0.503, 0.17, 0.006), (0, 0.503, 0.17, 0.006), (-0.503, 0, 0.006, 0.17), (0.503, 0, 0.006, 0.17)):
        body.append(box(w_, d_, 0.78, at=(x, y, 0.39), bevel=0.0, mat=silver))
    inner = box(0.94, 0.94, 0.02, at=(0, 0, 0.12), bevel=0, mat=matte((0.03, 0.004, 0.003), 0.9))
    lid.append(box(1.09, 1.09, 0.2, at=(0, 0, 0.84), bevel=0.014, mat=foil))
    lid.append(box(0.17, 1.102, 0.202, at=(0, 0, 0.841), bevel=0.004, mat=silver))
    lid.append(box(1.102, 0.17, 0.202, at=(0, 0, 0.841), bevel=0.004, mat=silver))
    z = 0.955
    for sgn, turn in ((1, 0.35), (-1, 0.35), (1, -0.8), (-1, -0.8), (1, 1.45), (-1, 1.45)):
        big = 1.05 if turn == 0.35 else 0.86
        pts = [(0, 0, z + 0.02), (0.16, 0, z + 0.16), (0.36, 0, z + 0.36), (0.5, 0, z + 0.27), (0.44, 0, z + 0.08), (0.22, 0, z + 0.02), (0, 0, z + 0.01)]
        ob = ribbon([(sgn * x * big, y, z + (q - z) * big) for x, y, q in pts], silver, wide=0.095)
        ob.rotation_euler = (0, 0, turn)
        lid.append(ob)
    for sgn, turn in ((1, 1.25), (-1, 0.95)):
        ob = ribbon([(0, 0, z + 0.02), (sgn * 0.2, 0, z + 0.05), (sgn * 0.4, 0, z - 0.0), (sgn * 0.54, 0, z - 0.09), (sgn * 0.62, 0, z - 0.2)], silver, wide=0.07)
        ob.rotation_euler = (0, 0, turn)
        lid.append(ob)
    knot = sphere(0.085, at=(0, 0, z + 0.05), mat=silver, seg=64)
    knot.scale = (1, 1, 0.75)
    lid.append(knot)
    for o in body + lid + [inner]:
        o.parent = root
    root.rotation_euler = (0, 0, math.radians(27))
    bpy.context.view_layer.update()
    if layer == 'closed':
        inner.hide_render = True
        sn = L.snow_on([o for o in lid if o.type == 'MESH'][:3], depth=0.05, cell=0.024, seed=3, reach=0.8, cut=lambda w: (w.x + 0.42) ** 2 + (w.y - 0.1) ** 2 < 0.13 or (w.x - 0.5) ** 2 + (w.y - 0.2) ** 2 < 0.05)
    elif layer == 'box':
        for o in lid:
            o.hide_render = True
    else:
        inner.hide_render = True
        for o in body:
            o.hide_render = True
    L.lights()
    save('gift-' + layer, {'w': pw, 'h': ph, 'top': spot(cam, pw, ph, (0, 0, 0.94))[1], 'mouth': spot(cam, pw, ph, (0, 0, 0.78))[1], 'base': spot(cam, pw, ph, (0, 0, 0))[1]})
    shoot('gift-' + layer)


# ---------- a tear-off calendar with a blank page ----------
def calendar():
    L.clear()
    W, H = 1.4, 1.7
    cam, pw, ph = frame(W, H, 700, at=(0, 0, 0.06), samples=224)
    white = matte((0.82, 0.82, 0.81), 0.6)
    under = matte((0.6, 0.6, 0.59), 0.7)
    silver = L.silver()
    for i in range(7):
        box(1.0 - 0.004 * i, 0.012, 1.16, at=(0.002 * (i % 3 - 1), -0.05 + 0.02 * i, -0.012 * i), bevel=0.012, mat=white if i == 0 else under)
    head = box(1.02, 0.2, 0.26, at=(0, 0.02, 0.5), bevel=0.035, mat=L.foil((1.0, 0.036, 0.010), 0.26, 0.3))
    for x in (-0.27, 0.27):
        torus(0.135, 0.022, at=(x, 0.0, 0.655), rot=(0, math.pi / 2, math.radians(24)), mat=silver)
        lathe([(0.0, 0.004), (0.036, 0.004), (0.036, -0.004), (0.0, -0.004)], mat=matte((0.01, 0.01, 0.01), 0.9), axis='Y', seg=48).location = (x, -0.082, 0.56)
    bpy.context.view_layer.update()
    L.snow_on([head], depth=0.07, cell=0.021, seed=8, reach=0.7)
    L.lights(low=0.3, high=1.0)
    a0, b0 = spot(cam, pw, ph, (-0.5, -0.056, 0.37)), spot(cam, pw, ph, (0.5, -0.056, -0.58))
    save('calendar', {'w': pw, 'h': ph, 'x0': a0[0], 'y0': a0[1], 'x1': b0[0], 'y1': b0[1], 'hy': spot(cam, pw, ph, (0, -0.08, 0.47))[1]})
    shoot('calendar')


# ---------- the examiner's clipboard with a blank sheet ----------
def clipboard():
    L.clear()
    W, H = 1.24, 1.84
    cam, pw, ph = frame(W, H, 860, at=(0, 0, 0.06), samples=224)
    silver = L.silver()
    board = box(1.08, 0.035, 1.58, at=(0, 0.03, -0.03), bevel=0.05, mat=lacquer((0.007, 0.007, 0.008), 0.22))
    paper = matte((0.80, 0.80, 0.785), 0.75)
    old = box(0.95, 0.004, 1.38, at=(0.006, 0.004, -0.07), bevel=0.0, mat=matte((0.62, 0.62, 0.61), 0.8), rot=(0, math.radians(-1.3), 0))
    sheet = box(0.95, 0.004, 1.38, at=(0, -0.004, -0.07), bevel=0.0, mat=paper)
    plate = box(0.46, 0.05, 0.13, at=(0, -0.02, 0.665), bevel=0.022, mat=silver)
    roll = lathe([(0.0, 0.2), (0.032, 0.2), (0.032, -0.2), (0.0, -0.2)], mat=silver, seg=64)
    roll.rotation_euler = (0, math.pi / 2, 0)
    roll.location = (0, -0.035, 0.73)
    grip = box(0.2, 0.05, 0.13, at=(0, -0.05, 0.79), bevel=0.024, mat=silver)
    bpy.context.view_layer.update()
    L.snow_on([grip, plate, board], depth=0.055, cell=0.02, seed=2, reach=0.7)
    L.lights(low=0.55, high=0.95, key=250)
    a0, b0 = spot(cam, pw, ph, (-0.475, -0.006, 0.62)), spot(cam, pw, ph, (0.475, -0.006, -0.76))
    save('clipboard', {'w': pw, 'h': ph, 'x0': a0[0], 'y0': a0[1], 'x1': b0[0], 'y1': b0[1], 'clip': spot(cam, pw, ph, (0, -0.04, 0.6))[1]})
    shoot('clipboard')


# ---------- snow on the ground ----------
def drift(var):
    L.clear()
    W, H = 3.0, 0.95
    cam, pw, ph = frame(W, H, 420, at=(0, 0, 0.36), samples=224, tilt=math.radians(7), dist=12)
    rng = np.random.default_rng(40 + var)
    n, m = 420, 150
    xs = np.linspace(-1.9, 1.9, n)
    ys = np.linspace(-1.2, 1.6, m)
    X, Y = np.meshgrid(xs, ys)
    Z = np.zeros_like(X)
    for k in range(9):
        cx, cy = rng.uniform(-1.9, 1.9), rng.uniform(-0.4, 0.9)
        sx, sy, hh = rng.uniform(0.35, 0.95), rng.uniform(0.3, 0.6), rng.uniform(0.1, 0.34)
        Z = np.maximum(Z, hh * np.exp(-((X - cx) / sx) ** 2 - ((Y - cy) / sy) ** 2)) * 0.65 + 0.35 * (Z + hh * 0.5 * np.exp(-((X - cx) / sx) ** 2 - ((Y - cy) / sy) ** 2))
    Z += 0.24
    Z += 0.012 * np.sin(X * 9 + 2 * np.sin(Y * 5)) + 0.008 * np.sin(X * 17 + Y * 13)
    Z -= np.clip((Y - 0.9) / 0.7, 0, 1) ** 2 * 0.9
    Z -= np.clip((-0.75 - Y) / 0.45, 0, 1) ** 2 * 0.5
    vs = np.stack([X, Y, Z], -1).reshape(-1, 3)
    idx = np.arange(n * m).reshape(m, n)
    fs = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('d')
    me.from_pydata(vs.tolist(), [], fs.tolist())
    ob = L.link('d', me, L.snow_mat())
    L.smooth(ob)
    L.lights(low=0.2, high=0.72, key=180, rim=520, panels=False)
    L.area((-7, 2.0, 2.2), (0, 0, 0.2), 2.4, 420)
    name = 'drift-' + 'ab'[var]
    save(name, {'w': pw, 'h': ph})
    shoot(name)


# ---------- a wide slope of snow to print on ----------
def slope(name, H, px, var):
    L.clear()
    W = 3.0
    cam, pw, ph = frame(W, H, px, at=(0, 0, 0), samples=192, tilt=math.radians(33), dist=14)
    rng = np.random.default_rng(70 + var)
    n, m = 460, 420
    # the ridge is seen near the top of the picture, the slope runs from it towards the camera
    top = H / 2 - 0.34
    far = top / math.sin(math.radians(33))
    near = -(H / 2 + 0.4) / math.sin(math.radians(33))
    xs = np.linspace(-1.95, 1.95, n)
    ys = np.linspace(near, far + 1.2, m)
    X, Y = np.meshgrid(xs, ys)
    Z = np.zeros_like(X)
    ridge = np.zeros_like(xs)
    for k in range(7):
        cx, sx, hh = rng.uniform(-1.8, 1.8), rng.uniform(0.35, 0.9), rng.uniform(0.08, 0.26)
        ridge = np.maximum(ridge, hh * np.exp(-((xs - cx) / sx) ** 2)) * 0.7 + 0.3 * (ridge + hh * 0.5 * np.exp(-((xs - cx) / sx) ** 2))
    q = np.exp(-(np.arange(-60, 61) * (xs[1] - xs[0]) / 0.1) ** 2)
    ridge = np.convolve(np.pad(ridge, 60, mode='edge'), q / q.sum(), mode='valid')  # no creases between the bumps
    fall = np.exp(-np.clip(far - Y, 0, None) / 0.55)
    Z += ridge[None, :] * fall
    for k in range(26):
        cx, cy = rng.uniform(-1.9, 1.9), rng.uniform(near, far)
        sx, sy, hh = rng.uniform(0.25, 0.8), rng.uniform(0.3, 0.8), rng.uniform(-0.03, 0.045)
        Z += hh * np.exp(-((X - cx) / sx) ** 2 - ((Y - cy) / sy) ** 2)
    Z += 0.006 * np.sin(X * 9 + 2 * np.sin(Y * 3)) + 0.004 * np.sin(X * 17 + Y * 9)
    Z -= np.clip((Y - far) / 0.8, 0, 1) ** 2 * 1.3
    vs = np.stack([X, Y, Z], -1).reshape(-1, 3)
    idx = np.arange(n * m).reshape(m, n)
    fs = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('d')
    me.from_pydata(vs.tolist(), [], fs.tolist())
    ob = L.link('d', me, L.snow_mat())
    L.smooth(ob)
    L.lights(low=0.42, high=0.78, key=150, rim=300, panels=False)
    L.area((-7, 3.0, 3.4), (0, 0, 0.0), 3.0, 330)
    save(name, {'w': pw, 'h': ph})
    shoot(name)


# ---------- a woven label, blank ----------
def label():
    L.clear()
    W, H = 1.2, 1.66
    cam, pw, ph = frame(W, H, 760, at=(0, 0, 0), samples=224)
    n, m = 150, 220
    xs, zs = np.linspace(-0.5, 0.5, n), np.linspace(-0.73, 0.73, m)
    X, Z = np.meshgrid(xs, zs)
    Y = 0.010 * np.sin(Z * 5.2 + 0.6 + 1.1 * X) + 0.006 * np.sin(X * 6.5 - Z * 2.1) + 0.004 * np.sin(Z * 13 + X * 3)
    edge = np.minimum(0.5 - np.abs(X), 0.73 - np.abs(Z))
    Y += 0.012 * np.clip(1 - edge / 0.03, 0, 1) ** 2
    vs = np.stack([X, Y, Z], -1).reshape(-1, 3)
    idx = np.arange(n * m).reshape(m, n)
    fs = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new('l')
    me.from_pydata(vs.tolist(), [], fs.tolist())
    mat, b = L.principled('satin', Base_Color=(0.78, 0.78, 0.765), Roughness=0.42, Specular_IOR_Level=0.35, Sheen_Weight=0.25)
    nt = mat.node_tree
    wv = nt.nodes.new('ShaderNodeTexWave')
    wv.bands_direction = 'Z'
    L.sk(wv.inputs, 'Scale').default_value = 62
    L.sk(wv.inputs, 'Distortion').default_value = 0.6
    bump = nt.nodes.new('ShaderNodeBump')
    L.sk(bump.inputs, 'Strength').default_value = 0.35
    L.sk(bump.inputs, 'Distance').default_value = 0.004
    co = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(L.sk(co.outputs, 'Object'), L.sk(wv.inputs, 'Vector'))
    nt.links.new(wv.outputs[0], L.sk(bump.inputs, 'Height'))
    nt.links.new(bump.outputs[0], L.sk(b.inputs, 'Normal'))
    ob = L.link('l', me, mat)
    L.smooth(ob)
    so = ob.modifiers.new('t', 'SOLIDIFY')
    so.thickness = 0.012
    thread, _ = L.principled('thread', Base_Color=(0.85, 0.032, 0.012), Roughness=0.7, Sheen_Weight=0.3)
    # sewn on at the short sides
    for z in (0.695, -0.695):
        k = -0.47
        while k < 0.47:
            tube([(k, -0.004, z), (k + 0.012, -0.022, z + 0.003), (k + 0.030, -0.022, z + 0.004), (k + 0.042, -0.004, z + 0.001)], 0.0062, thread, res=4)
            k += 0.0605
    L.lights(low=0.6, high=1.0, key=420, panels=False)
    a0, b0 = spot(cam, pw, ph, (-0.5, 0, 0.73)), spot(cam, pw, ph, (0.5, 0, -0.73))
    save('label', {'w': pw, 'h': ph, 'x0': a0[0], 'y0': a0[1], 'x1': b0[0], 'y1': b0[1]})
    shoot('label')


# ---------- icicles ----------
def ice():
    m = bpy.data.materials.new('ice')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    L.sk(lw.inputs, 'Blend').default_value = 0.42
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    L.sk(b.inputs, 'Base Color').default_value = (0.86, 0.87, 0.89, 1)
    L.sk(b.inputs, 'Roughness').default_value = 0.08
    L.sk(b.inputs, 'Specular IOR Level').default_value = 0.8
    mr = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(L.sk(lw.outputs, 'Facing'), mr.inputs[0])
    for k, v in enumerate((0.05, 0.8, 0.2, 1.0)):
        mr.inputs[k + 1].default_value = v
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(mr.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(b.outputs[0], mix.inputs[2])
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(mix.outputs[0], o.inputs[0])
    return m


def icicle(var):
    L.clear()
    W, H = 0.34, 1.9
    cam, pw, ph = frame(W, H, 480, at=(0, 0, -0.9), samples=192)
    rng = np.random.default_rng(70 + var)
    ph1, ph2 = rng.random(2) * 6.28
    prof = []
    n = 120
    for i in range(n + 1):
        u = i / n
        r = 0.14 * (1 - u) ** 1.12 * (1 + 0.055 * math.sin(u * 30 + ph1) + 0.02 * math.sin(u * 71 + ph2)) + 0.006
        if i == n:
            r = 0.0
        prof.append((r, -1.8 * u))
    prof = [(0.0, 0.0)] + prof
    ob = lathe(prof, mat=ice(), seg=96)
    d = ob.modifiers.new('d', 'DISPLACE')
    tx = bpy.data.textures.new('n', 'CLOUDS')
    tx.noise_scale = 0.12
    d.texture = tx
    d.strength = 0.012
    d.texture_coords = 'GLOBAL'
    L.lights(low=0.35, high=1.1)
    name = 'ice-' + 'abc'[var]
    save(name, {'w': pw, 'h': ph, 'top': spot(cam, pw, ph, (0, 0, 0))[1], 'tip': spot(cam, pw, ph, (0, 0, -1.8))[1]})
    shoot(name)

# ---------- snow lying along the top edge of a flat card ----------
def drape(x0, x1, rng, high=0.085, hang=0.085, cell=0.02, y=-0.05):
    # A cushion on an edge at z = 0 that hangs over the front in uneven tongues.
    n = 9
    f = np.array([1.3, 2.3, 3.7, 5.9, 8.3, 12.1, 17.0, 23.0, 31.0])
    ph = rng.random((2, n)) * 6.28
    amp = 1 / f ** 0.7
    amp /= amp.sum()

    def wave(k, x):
        return float((amp * np.sin(x * f * 1.7 + ph[k])).sum()) * 1.9
    pts = []
    x = x0
    while x <= x1:
        e = min(1.0, (x - x0) / 0.1, (x1 - x) / 0.1)
        e = max(0.0, e) ** 0.5
        t = high * (0.6 + 0.5 * math.tanh(1.5 * wave(0, x))) * (0.35 + 0.65 * e)
        d = hang * max(0.0, 0.5 + 0.75 * math.tanh(1.7 * wave(1, x))) * (0.3 + 0.7 * e)
        r = cell * 1.25
        for yy in np.arange(-0.07, 0.1, cell * 1.1):
            tt = t * (1 - 0.35 * max(0.0, (yy - 0.02) / 0.08))
            z = r * 0.4
            while z < tt:
                pts.append((x + (rng.random() - 0.5) * cell * 0.4, yy, z, r))
                z += cell
            pts.append((x, yy, max(r * 0.4, tt - r * 0.6), r))
        z = 0.0
        while z > -d:
            k = 1 + z / max(d, 1e-3) * 0.45
            pts.append((x + (rng.random() - 0.5) * cell * 0.3, y - 0.035, z, r * max(0.62, k)))
            z -= cell * 0.7
        x += cell * 0.8
    return pts


def ledge(var):
    L.clear()
    w = [3.0, 1.5, 3.0][var]
    W, H = w + 0.24, 0.5
    cam, pw, ph = frame(W, H, 400, at=(0, 0, 0.0), samples=192, tilt=math.radians(6))
    rng = np.random.default_rng(51 + var)
    L.skin(drape(-w / 2 - 0.012, w / 2 + 0.012, rng), 0.02)
    L.lights()
    a0, b0 = spot(cam, pw, ph, (-w / 2, -0.08, 0)), spot(cam, pw, ph, (w / 2, -0.08, 0))
    name = 'ledge-' + 'abc'[var]
    save(name, {'w': pw, 'h': ph, 'x0': a0[0], 'x1': b0[0], 'y0': a0[1]})
    shoot(name)

# ---------- a window of the house across the road; the panes are left empty ----------
def window():
    L.clear()
    W, H = 1.42, 1.82
    cam, pw, ph = frame(W, H, 420, at=(0, 0, 0.0), samples=192, tilt=math.radians(3))
    paint = matte((0.72, 0.72, 0.71), 0.45, 'paint')
    w, h, t = 1.02, 1.4, 0.085
    obs = [
        box(t, 0.14, h, at=(-w / 2 + t / 2, 0, 0), bevel=0.012, mat=paint), box(t, 0.14, h, at=(w / 2 - t / 2, 0, 0), bevel=0.012, mat=paint),
        box(w, 0.14, t, at=(0, 0, h / 2 - t / 2), bevel=0.012, mat=paint), box(w, 0.14, t, at=(0, 0, -h / 2 + t / 2), bevel=0.012, mat=paint),
        box(0.05, 0.09, h - 0.1, at=(0, 0.01, 0), bevel=0.01, mat=paint), box(w - 0.1, 0.09, 0.05, at=(0, 0.012, 0.16), bevel=0.01, mat=paint),
    ]
    sill = box(w + 0.2, 0.3, 0.07, at=(0, -0.07, -h / 2 - 0.03), bevel=0.014, mat=paint)
    rng = np.random.default_rng(8)
    for ob_, x_, y_, z_, hi_, ha_ in ((sill, w / 2 + 0.1, -0.1, -h / 2 + 0.005, 0.13, 0.05), (obs[5], w / 2 - 0.09, 0.035, 0.185, 0.05, 0.02), (obs[2], w / 2, 0.0, h / 2, 0.08, 0.04)):
        me_ = L.skin(drape(-x_, x_, rng, high=hi_, hang=ha_), 0.02)
        me_.location = (0, y_, z_)
    L.lights(low=0.12, high=0.9)
    a0, b0 = spot(cam, pw, ph, (-w / 2 + t, 0, h / 2 - t)), spot(cam, pw, ph, (w / 2 - t, 0, -h / 2 + t))
    save('window', {'w': pw, 'h': ph, 'x0': a0[0], 'y0': a0[1], 'x1': b0[0], 'y1': b0[1]})
    shoot('window')


# ---------- the winner's crown ----------
def crown_pts():
    raw = [(-0.52, -0.3), (0.52, -0.3), (0.62, 0.36), (0.29, 0.06), (0.0, 0.46), (-0.29, 0.06), (-0.62, 0.36)]
    pts = []
    n = len(raw)
    for i in range(n):
        p0, p1, p2 = raw[i - 1], raw[i], raw[(i + 1) % n]
        f = 0.13
        for k in range(8):
            u = k / 7
            a_ = (p1[0] + (p0[0] - p1[0]) * f, p1[1] + (p0[1] - p1[1]) * f)
            b_ = (p1[0] + (p2[0] - p1[0]) * f, p1[1] + (p2[1] - p1[1]) * f)
            pts.append(((1 - u) ** 2 * a_[0] + 2 * u * (1 - u) * p1[0] + u * u * b_[0], (1 - u) ** 2 * a_[1] + 2 * u * (1 - u) * p1[1] + u * u * b_[1]))
    return pts


THINGS = {
    'ledge-a': lambda: ledge(0), 'ledge-b': lambda: ledge(1), 'ledge-c': lambda: ledge(2), 'window': window,
    'crown-silver': lambda: shape('crown', 'silver', 0, name='crown-silver'), 'crown-red': lambda: shape('crown', 'red', 1, name='crown-red'),
    'ball-red': lambda: ball('red'), 'ball-silver': lambda: ball('silver'), 'ball-black': lambda: ball('black'), 'ball-glass': lambda: ball('black', glass=True), 'ball-top': lambda: ball('red', top=True),
    'heart-reda': lambda: shape('heart', 'red', 0), 'heart-redb': lambda: shape('heart', 'red', 1), 'heart-redc': lambda: shape('heart', 'red', 2),
    'heart-silver': lambda: shape('heart', 'silver', 0, name='heart-silver'),
    'star-silver': lambda: shape('star', 'silver', 0, name='star-silver'), 'star-red': lambda: shape('star', 'red', 1, name='star-red'),
    'heart-flat': flat_heart,
    **{'knit-%s%s' % (c_, 'abc'[v_]): (lambda c_=c_, v_=v_: stitch(c_, v_)) for c_ in ('white', 'red', 'black') for v_ in range(3)},
    **{'globe-' + l_: (lambda l_=l_: globe(l_)) for l_ in ('back', 'hat', 'snow', 'glass')},
    'clock': clock, 'calendar': calendar, 'clipboard': clipboard, 'label': label,
    **{'gift-' + l_: (lambda l_=l_: gift(l_)) for l_ in ('closed', 'box', 'lid')},
    'drift-a': lambda: drift(0), 'drift-b': lambda: drift(1),
    'slope-tall': lambda: slope('slope-tall', 2.7, 380, 0), 'slope-wide': lambda: slope('slope-wide', 1.15, 540, 1),
    **{'ice-' + 'abc'[v_]: (lambda v_=v_: icicle(v_)) for v_ in range(3)},
}

if __name__ == '__main__':
    for name in a[1:]:
        t0 = time.time()
        THINGS[name]()
        print('SHOT', name, round(time.time() - t0, 1), flush=True)
    print('ALL DONE', flush=True)
