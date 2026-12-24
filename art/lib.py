# The studio every object of the cards is photographed in: Blender, Cycles, a clear background.
# Three materials for the three colours of the site: red foil, silver, black lacquer; and snow.
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '..', 'node_modules', '@fontsource', 'inter-tight', 'files', 'inter-tight-latin-900-normal.woff2')


def lin(h):
    h = h.lstrip('#')
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


RED = lin('#FF3B1F')
INK = lin('#0B0B0C')


def clear():
    global _font
    _font = None
    bpy.ops.wm.read_factory_settings(use_empty=True)


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            p.compute_device_type = kind
            p.get_devices()
            on = False
            for d in p.devices:
                d.use = d.type == kind
                on = on or d.use
            if on:
                return kind
        except Exception:
            pass
    return 'CPU'


def studio(w, h, samples=192, exposure=0.0):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    kind = gpu()
    s.cycles.device = 'GPU' if kind != 'CPU' else 'CPU'
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.01
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 10
    s.cycles.glossy_bounces = 6
    s.cycles.transmission_bounces = 10
    s.cycles.transparent_max_bounces = 12
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.render.film_transparent = True
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '8'
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = exposure
    world = bpy.data.worlds.new('w')
    s.world = world
    world.use_nodes = True
    bg = sk(world.node_tree.nodes, 'Background')
    sk(bg.inputs, 'Color').default_value = (0.02, 0.02, 0.022, 1)
    sk(bg.inputs, 'Strength').default_value = 1.0
    return kind


def sk(coll, name):
    for x in coll:
        if x.name == name:
            return x
    raise KeyError(name + ' not in ' + ', '.join(x.name for x in coll))


def camera(width, height, dist=14, lens=110, at=(0, 0, 0), tilt=0.0):
    # Looks along +Y at a plane where `width` by `height` units fill the picture.
    cam = bpy.data.cameras.new('cam')
    ob = bpy.data.objects.new('cam', cam)
    bpy.context.collection.objects.link(ob)
    cam.type = 'PERSP'
    cam.sensor_fit = 'VERTICAL' if height >= width else 'HORIZONTAL'
    big = max(width, height)
    cam.sensor_width = 36
    cam.sensor_height = 36
    cam.lens = 36 * dist / big
    cam.clip_end = 200
    a = Vector(at)
    pos = a + Vector((0, -dist * math.cos(tilt), dist * math.sin(tilt)))
    ob.location = pos
    ob.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    bpy.context.scene.camera = ob
    return ob


def area(loc, look, size, power, color=(1, 1, 1), size_y=None, spread=None):
    li = bpy.data.lights.new('a', 'AREA')
    li.shape = 'RECTANGLE'
    li.size = size
    li.size_y = size_y or size
    li.energy = power
    li.color = color
    if spread is not None:
        li.spread = spread
    ob = bpy.data.objects.new('a', li)
    ob.location = loc
    ob.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(ob)
    return ob


def card(loc, look, w, h, strength, color=(1, 1, 1), soft=0.0):
    # A glowing panel seen in reflections only: this is what makes foil and lacquer read as such.
    # soft: how far in from its edges it fades, 0..1 (0: a hard edge).
    me = bpy.data.meshes.new('card')
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('card', me)
    ob.location = loc
    ob.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    m = bpy.data.materials.new('card')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    sk(e.inputs, 'Color').default_value = (*color, 1)
    sk(e.inputs, 'Strength').default_value = strength
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    if soft:
        co = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(sk(co.outputs, 'Generated'), sep.inputs[0])
        sides = []
        for axis in (0, 1):
            d = nt.nodes.new('ShaderNodeMath')
            d.operation = 'SUBTRACT'
            nt.links.new(sep.outputs[axis], d.inputs[0])
            d.inputs[1].default_value = 0.5
            ab = nt.nodes.new('ShaderNodeMath')
            ab.operation = 'ABSOLUTE'
            nt.links.new(d.outputs[0], ab.inputs[0])
            r = nt.nodes.new('ShaderNodeMapRange')
            r.interpolation_type = 'SMOOTHSTEP'
            nt.links.new(ab.outputs[0], r.inputs[0])
            for k, v in enumerate((0.5, 0.5 - soft / 2, 0.0, 1.0)):
                r.inputs[k + 1].default_value = v
            sides.append(r)
        mul = nt.nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        nt.links.new(sides[0].outputs[0], mul.inputs[0])
        nt.links.new(sides[1].outputs[0], mul.inputs[1])
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(mul.outputs[0], mix.inputs[0])
        nt.links.new(tr.outputs[0], mix.inputs[1])
        nt.links.new(e.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], o.inputs[0])
    else:
        nt.links.new(e.outputs[0], o.inputs[0])
    me.materials.append(m)
    ob.visible_camera = False
    ob.visible_shadow = False
    bpy.context.collection.objects.link(ob)
    return ob

def lights(low=0.12, high=1.15, key=260, rim=260, panels=True):
    # A tent around the object, the way foil is photographed: bright above, dim below. The dark panels
    # are what gives the metal its contrast, the strips are its highlights.
    nt = bpy.context.scene.world.node_tree
    bg = sk(nt.nodes, 'Background')
    sk(bg.inputs, 'Color').default_value = (1, 1, 1, 1)
    co = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.interpolation_type = 'SMOOTHSTEP'
    nt.links.new(sk(co.outputs, 'Generated'), sep.inputs[0])
    nt.links.new(sep.outputs[2], ramp.inputs[0])
    for k, v in enumerate((-0.75, 0.55, low, high)):
        ramp.inputs[k + 1].default_value = v
    nt.links.new(ramp.outputs[0], sk(bg.inputs, 'Strength'))
    area((-4.5, -5.5, 6.0), (0, 0, 0), 4.0, key)
    area((0.0, 5.0, 5.5), (0, 0, 0.2), 5.0, rim, size_y=1.6)
    if not panels:
        return
    # strips and soft boxes
    card((-5.0, -4.6, 3.4), (0, 0, 0), 1.9, 4.6, 4.2)
    card((5.4, -3.0, 1.2), (0, 0, 0), 0.7, 6.0, 4.0)
    card((0.2, -2.6, 7.6), (0, 0, 0), 6.0, 1.4, 4.2)
    # gaps
    card((2.8, -7.4, 0.6), (0, 0, 0), 1.5, 4.4, 0.0)
    card((-2.2, -7.6, -2.4), (0, 0, 0), 3.4, 1.2, 0.0)
    card((-7.0, 0.5, -0.5), (0, 0, 0), 2.2, 6.0, 0.02)
    card((7.4, 0.8, 1.5), (0, 0, 0), 2.0, 7.0, 0.02)

def soft_lights(low=0.06, high=0.85, key=300, rim=240):
    lights(low, high, key, rim, panels=False)
    card((-4.4, -5.4, 4.2), (0, 0, 0), 3.0, 4.0, 5.0, soft=0.55)
    card((5.6, -3.4, 0.4), (0, 0, 0), 1.0, 6.4, 2.6, soft=0.8)
    card((0.6, -5.0, -5.6), (0, 0, 0), 6.0, 1.6, 0.9, soft=0.9)

def principled(name, **k):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    for key, v in k.items():
        s = sk(b.inputs, key.replace('_', ' '))
        s.default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 else v
    return m, b


def foil(color, rough=0.2, coat=1.0):
    m, b = principled('foil', Base_Color=color, Metallic=1.0, Roughness=rough, Coat_Weight=coat, Coat_Roughness=0.06)
    return m


def silver():
    return foil((0.93, 0.93, 0.95), 0.13, 0.0)


def red_foil():
    return foil((1.0, 0.036, 0.010), 0.17, 0.12)


def black():
    m, b = principled('black', Base_Color=(0.022, 0.022, 0.024), Metallic=1.0, Roughness=0.16, Coat_Weight=0.35, Coat_Roughness=0.05)
    return m


def snow_mat():
    m, b = principled('snow', Base_Color=(0.6, 0.61, 0.63), Roughness=0.7, Subsurface_Weight=0.25, Subsurface_Scale=0.05, Specular_IOR_Level=0.25)
    sk(b.inputs, 'Subsurface Radius').default_value = (1.0, 1.0, 1.0)
    nt = m.node_tree
    # fine grain, so it does not look like plaster
    tex = nt.nodes.new('ShaderNodeTexNoise')
    sk(tex.inputs, 'Scale').default_value = 90
    sk(tex.inputs, 'Detail').default_value = 3
    bump = nt.nodes.new('ShaderNodeBump')
    sk(bump.inputs, 'Strength').default_value = 0.25
    sk(bump.inputs, 'Distance').default_value = 0.012
    co = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(sk(co.outputs, 'Object'), sk(tex.inputs, 'Vector'))
    nt.links.new(tex.outputs[0], sk(bump.inputs, 'Height'))
    nt.links.new(bump.outputs[0], sk(b.inputs, 'Normal'))
    return m


def mesh_of(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)


def only(ob):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def smooth(ob):
    for p in ob.data.polygons:
        p.use_smooth = True


def link(name, me, mat=None):
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.clear()
        me.materials.append(mat)
    return ob


_font = None
_cap = None


def cap_of():
    # Height of a capital at size 1, as Blender sees this font.
    global _cap
    if _cap is None:
        cu = bpy.data.curves.new('h', 'FONT')
        cu.body = 'H'
        cu.font = _font
        cu.size = 1
        ob = bpy.data.objects.new('h', cu)
        bpy.context.collection.objects.link(ob)
        bpy.context.view_layer.update()
        me = mesh_of(ob)
        a, b = bounds(me)
        _cap = float(b[1] - a[1])
        bpy.data.objects.remove(ob)
    return _cap


def verts(me):
    v = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)


def straighten(was, me):
    # The cloth drifts and turns while it is being pumped up: put it back the way it stood.
    now = verts(me)
    a, b = was.mean(0), now.mean(0)
    u, s, vt = np.linalg.svd((now - b).T @ (was - a))
    d = np.sign(np.linalg.det(vt.T @ u.T))
    r = vt.T @ np.diag([1, 1, d]) @ u.T
    out = (now - b) @ r.T + a
    me.vertices.foreach_set('co', out.astype(np.float32).ravel())
    me.update()
    return me


def glyph_mesh(s, height=1.0, thick=0.05, voxel=0.012):
    # A character of the site's own typeface as a thin closed shell of even quads, standing upright
    # (x to the right, z up), its capitals `height` tall, centred on the origin.
    global _font
    if _font is None:
        _font = bpy.data.fonts.load(FONT)
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = s
    cu.font = _font
    cu.size = height / cap_of()
    cu.extrude = thick / 2
    cu.resolution_u = 24
    cu.fill_mode = 'BOTH'
    ob = bpy.data.objects.new('t', cu)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = mesh_of(ob)
    bpy.data.objects.remove(ob)
    me.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))
    ob = link('g', me)
    m = ob.modifiers.new('r', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = voxel
    m.adaptivity = 0
    out = mesh_of(ob)
    bpy.data.objects.remove(ob)
    return out


def bounds(me):
    v = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    return v.min(0), v.max(0)


def inflate(me, pressure=5.0, frames=36, shrink=-0.06, stiff=18.0, bend=0.08, mass=0.12):
    # Two sheets joined at the seam and pumped up: the cloth solver makes the creases foil balloons have.
    was = verts(me)
    ob = link('b', me)
    m = ob.modifiers.new('c', 'CLOTH')
    st = m.settings
    st.quality = 6
    st.mass = mass
    st.tension_stiffness = stiff
    st.compression_stiffness = stiff
    st.shear_stiffness = stiff * 0.5
    st.bending_stiffness = bend
    st.tension_damping = 8
    st.compression_damping = 8
    st.shear_damping = 8
    st.air_damping = 3
    st.use_pressure = True
    st.uniform_pressure_force = pressure
    st.shrink_min = shrink
    st.effector_weights.gravity = 0
    m.collision_settings.use_collision = False
    m.collision_settings.use_self_collision = False
    sc = bpy.context.scene
    m.point_cache.frame_start = 1
    m.point_cache.frame_end = frames
    sc.frame_start = 1
    sc.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    out = mesh_of(ob)
    bpy.data.objects.remove(ob)
    sc.frame_set(1)
    return straighten(was, out)


def snow_on(obs, depth=0.07, cell=0.03, seed=1, reach=0.42, mat=None, noise=0.45, cut=None, ragged=0.0):
    # Snow lying on whatever of the objects faces the sky and is not under something else.
    rng = np.random.default_rng(seed)
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(o, dg) for o in obs]
    mats = [o.matrix_world.copy() for o in obs]
    pts = []
    lo = np.array([1e9] * 3)
    hi = -lo
    for o in obs:
        me = o.evaluated_get(dg).to_mesh()
        a, b = bounds(me)
        for cx in (a[0], b[0]):
            for cy in (a[1], b[1]):
                for cz in (a[2], b[2]):
                    p = np.array(o.matrix_world @ Vector((cx, cy, cz)))
                    lo = np.minimum(lo, p)
                    hi = np.maximum(hi, p)
        o.evaluated_get(dg).to_mesh_clear()
    top = hi[2] + 1
    xs = np.arange(lo[0], hi[0], cell)
    ys = np.arange(lo[1], hi[1], cell)
    ph = rng.random(6) * 6.28

    def lump(x, y):
        return 0.5 + 0.25 * math.sin(x * 5.1 + ph[0] + 1.3 * math.sin(y * 4 + ph[1])) + 0.25 * math.sin(x * 11.3 + ph[2]) * math.cos(y * 9.7 + ph[3])

    hits = {}
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            best = None
            for t, mw in zip(trees, mats):
                inv = mw.inverted()
                org = inv @ Vector((x, y, top))
                d = (inv.to_3x3() @ Vector((0, 0, -1))).normalized()
                loc, nor, idx, dist = t.ray_cast(org, d)
                if loc is None:
                    continue
                w = mw @ loc
                n = (mw.to_3x3() @ nor).normalized()
                if best is None or w.z > best[0].z:
                    best = (w, n)
            if best:
                hits[(i, j)] = best
    for (i, j), (w, n) in hits.items():
        if cut and not cut(w):
            continue
        up = abs(n.z)
        rch = min(0.97, reach + ragged * (lump(w.x * 1.9 + 3.1, w.y * 1.9 - 1.7) - 0.5))
        if up < rch:
            continue
        k = ((up - rch) / (1 - rch)) ** 0.55
        # thinner towards the edge of what holds it
        near = sum((i + a, j + b) in hits and abs(hits[(i + a, j + b)][0].z - w.z) < cell * 2.2 for a in (-2, 0, 2) for b in (-2, 0, 2)) / 9
        t = depth * k * (0.35 + 0.65 * near) * (1 - noise + noise * 2 * lump(w.x, w.y) * 0.9)
        r = max(cell * 0.75, t * 0.62)
        m = max(1, int(math.ceil(t / (r * 0.8))))
        for q in range(m):
            pts.append((w.x + (rng.random() - 0.5) * cell * 0.5, w.y + (rng.random() - 0.5) * cell * 0.5, w.z + t * (q + 0.5) / m - r * 0.35, r))
    return skin(pts, cell, mat)


def skin(pts, cell, mat=None):
    # Balls of snow (x, y, z, radius) joined into one skin.
    if not pts:
        return None
    import bmesh
    unit = bmesh.new()
    bmesh.ops.create_icosphere(unit, subdivisions=2, radius=1)
    uv = np.array([v.co[:] for v in unit.verts])
    uf = np.array([[v.index for v in f.verts] for f in unit.faces])
    unit.free()
    P = np.array(pts)
    V = (uv[None, :, :] * P[:, None, 3:4] + P[:, None, :3]).reshape(-1, 3)
    F = (uf[None, :, :] + (np.arange(len(P)) * len(uv))[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new('snow')
    me.from_pydata(V.tolist(), [], F.tolist())
    ob = link('snow', me)
    r = ob.modifiers.new('r', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = cell * 0.42
    s = ob.modifiers.new('s', 'SMOOTH')
    s.factor = 0.6
    s.iterations = 8
    d = ob.modifiers.new('d', 'DISPLACE')
    tx = bpy.data.textures.new('n', 'CLOUDS')
    tx.noise_scale = cell * 3.2
    d.texture = tx
    d.strength = cell * 0.5
    d.mid_level = 0.5
    s2 = ob.modifiers.new('s2', 'SMOOTH')
    s2.factor = 0.5
    s2.iterations = 2
    out = mesh_of(ob)
    bpy.data.objects.remove(ob)
    ob = link('snow', out, mat or snow_mat())
    smooth(ob)
    return ob


def settle(me, amount=0.8):
    # Turn the shape so that the side it would stand on is level.
    v = verts(me)
    p = np.unique(np.round(v[:, [0, 2]], 4), axis=0)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    low = []
    for q in p:
        while len(low) >= 2 and cross(low[-2], low[-1], q) <= 0:
            low.pop()
        low.append(q)
    cx = v[:, 0].mean()
    for a, b in zip(low, low[1:]):
        if a[0] <= cx <= b[0]:
            turn = math.atan2(b[1] - a[1], b[0] - a[0])
            if math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3 and abs(turn) < 0.3:
                me.transform(Matrix.Rotation(turn * amount, 4, 'Y'))
            break
    return me


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
