# Foil balloons of every digit and letter: blender -b --factory-startup --python art/glyphs.py -- out_dir red:0123456789:3 silver:VS:1
# Each job is colour:characters:variants[:plain]. Finished files are skipped, so a run can be repeated.
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib as L
from bpy_extras.object_utils import world_to_camera_view

CAP = 620  # pixels a capital is tall
MATS = {'red': L.red_foil, 'silver': L.silver, 'black': L.black}
NAME = {',': 'comma', '.': 'dot', '%': 'pct', '+': 'plus', '!': 'bang', '?': 'ask', '&': 'and', '#': 'hash', ':': 'colon', '-': 'dash', "'": 'apos', '@': 'at', '\u2665': 'heart', '\u00d7': 'times'}

a = L.args()
out = a[0]
os.makedirs(out, exist_ok=True)
t0 = time.time()
for job in a[1:]:
    col, chars, n = job.split(':')[:3]
    plain = job.endswith(':plain')
    for ch in chars:
        ch = {'c': ',', 'd': '.', 'l': ':'}.get(ch, ch) if ch.islower() else ch
        for var in range(int(n)):
            name = '%s-%s%s%s' % (col, NAME.get(ch, ch), 'abc'[var], '-plain' if plain else '')
            path = os.path.join(out, name + '.png')
            if os.path.exists(path) and os.path.exists(path[:-4] + '.json'):
                continue
            L.clear()
            seed = ord(ch) * 7 + var * 101
            # some shapes tear at one mesh size and fill well at another
            for size, thick in ((0.0125, 0.05), (0.0137, 0.056), (0.0149, 0.062), (0.0112, 0.05), (0.0163, 0.066)):
                me = L.inflate(L.glyph_mesh(ch, 1.0, thick, size + 0.0006 * var), pressure=6 + 0.7 * var)
                lo, hi = L.bounds(me)
                if 0.13 < hi[1] - lo[1] < 0.6 and hi[2] - lo[2] < 1.4:
                    break
                print('AGAIN', name, size, hi - lo, flush=True)
            me = L.settle(me)
            lo, hi = L.bounds(me)
            ob = L.link('g', me, MATS[col]())
            L.smooth(ob)
            s = ob.modifiers.new('s', 'SUBSURF')
            s.render_levels = s.levels = 1
            # a slightly different angle for every take, so a number with three twos has three different twos
            yaw = [0.05, -0.16, 0.2][var]
            c = (lo + hi) / 2
            me.transform(L.Matrix.Translation((-c[0], -c[1], -lo[2])))
            ob.rotation_euler = (0, 0, yaw)
            L.bpy.context.view_layer.update()
            w, h = float(hi[0] - lo[0]), float(hi[2] - lo[2])
            W, H = w + 0.36, h + 0.44
            pw, ph = int(round(W * CAP)), int(round(H * CAP))
            L.studio(pw, ph, samples=160)
            if not plain:
                L.snow_on([ob], depth=0.075, cell=0.026, seed=seed)
            L.lights()
            z = (h + 0.44) / 2 - 0.12
            cam = L.camera(W, H, at=(0, 0, z))
            L.bpy.context.view_layer.update()
            sc = L.bpy.context.scene
            pts = [world_to_camera_view(sc, cam, ob.matrix_world @ v.co) for v in ob.data.vertices]
            xs = [p.x * pw for p in pts]
            ys = [(1 - p.y) * ph for p in pts]
            L.shoot(path)
            json.dump({'ch': ch, 'w': pw, 'h': ph, 'x0': min(xs), 'x1': max(xs), 'top': min(ys), 'base': max(ys), 'cap': CAP}, open(path[:-4] + '.json', 'w'))
            print('SHOT', name, round(time.time() - t0, 1), flush=True)
print('ALL DONE', round(time.time() - t0, 1), flush=True)