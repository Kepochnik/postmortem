# Turns the shots into what the site loads: webp files cropped to the thing itself and one json with
# the places inside them. python art/pack.py art/out web/src/art
import glob
import io
import json
import os
import sys

import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
# how much smaller than shot, and the quality
GLYPH = 480 / 620
SCALE = {'ball': 0.8, 'heart': 0.72, 'star': 0.6, 'knit': 0.5, 'globe': 0.86, 'clock': 0.8, 'calendar': 0.86, 'clipboard': 0.94, 'label': 0.94, 'gift': 0.72, 'drift': 0.86, 'ledge': 0.9, 'window': 0.86, 'crown': 0.7, 'ice': 0.8, 'slope': 0.98}
SKIP = set()
POS = {'x0': 0, 'x1': 0, 'cx': 0, 'hx': 0, 'px': 0, 'top': 1, 'base': 1, 'cy': 1, 'hy': 1, 'py': 1, 'y0': 1, 'y1': 1, 'hook': 1, 'clip': 1, 'mouth': 1, 'tip': 1}
LEN = {'r', 'hr', 'cap', 'cell'}
meta = {}
total = 0
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    name = os.path.splitext(os.path.basename(f))[0]
    kind = name.split('-')[0]
    if kind in SKIP or not os.path.exists(f[:-4] + '.json'):
        continue
    info = json.load(open(f[:-4] + '.json'))
    im = Image.open(f).convert('RGBA')
    if name.endswith('-glass'):
        # only the light on the glass: white, as strong as the reflection was bright
        a = np.asarray(im).astype(float)
        lum = a[..., :3].max(-1) * a[..., 3] / 255
        w = np.zeros(a.shape, np.uint8)
        w[..., :3] = 255
        w[..., 3] = np.clip((lum - (34 if kind == 'globe' else 46)) * 1.12, 0, 255)
        im = Image.fromarray(w)
    # layers of one thing keep one crop
    group = ('globe',) if kind == 'globe' else ('gift',) if kind == 'gift' else None
    if group:
        boxes = [Image.open(g).convert('RGBA').getchannel('A').point(lambda v: 255 if v > 5 else 0).getbbox() for g in glob.glob(os.path.join(src, kind + '-*.png'))]
        bb = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    elif kind == 'knit':
        bb = (0, 0, im.width, im.height)
    else:
        bb = im.getchannel('A').point(lambda v: 255 if v > 5 else 0).getbbox()
    pad = 0 if kind == 'knit' else 3
    bb = (max(0, bb[0] - pad), max(0, bb[1] - pad), min(im.width, bb[2] + pad), min(im.height, bb[3] + pad))
    k = SCALE.get(kind, GLYPH)
    im = im.crop(bb)
    size = (max(1, round(im.width * k)), max(1, round(im.height * k)))
    im = im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')
    m = {'w': size[0], 'h': size[1]}
    for key, v in info.items():
        if key in POS:
            m[key] = round((v - bb[POS[key]]) * k, 1)
        elif key in LEN:
            m[key] = round(v * k, 1)
    meta[name] = m
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=84, alpha_quality=88, method=6)
    total += len(b.getvalue())
    p = os.path.join(dst, name + '.webp')
    if not os.path.exists(p) or open(p, 'rb').read() != b.getvalue():
        open(p, 'wb').write(b.getvalue())
with open(os.path.join(dst, 'meta.ts'), 'w', newline='\n') as f:
    f.write('// Written by art/pack.py: the size of every picture and the places inside it, in pixels.\nexport const META: Record<string, Record<string, number>> = {\n')
    for name in sorted(meta):
        f.write('  ' + json.dumps(name) + ': { ' + ', '.join('%s: %g' % (k, v) for k, v in meta[name].items()) + ' },\n')
    f.write('};\n')
print(len(meta), 'files', round(total / 1024), 'KB')
for k in ('red-2a', 'silver-8a', 'ball-red', 'globe-back', 'globe-glass', 'clock', 'clipboard', 'label', 'gift-closed', 'drift-a', 'knit-whitea', 'heart-reda'):
    p = os.path.join(dst, k + '.webp')
    if os.path.exists(p):
        print(k, meta[k]['w'], meta[k]['h'], round(os.path.getsize(p) / 1024, 1), 'KB')
