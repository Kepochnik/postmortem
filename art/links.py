# The backgrounds of the link pictures (server/og.ts writes the names and numbers over them), put together
# out of the pictures in web/src/art. The library that draws link pictures reads no webp, so the balloons
# it needs are written out again as PNG.
#   python art/links.py
import json, math, os, re
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'web', 'src', 'art')
OUT = os.path.join(HERE, '..', 'server', 'art')
W, H = 1200, 630

META = {}
for name, body in re.findall(r'"([\w-]+)": (\{[^}]*\})', open(os.path.join(SRC, 'meta.ts'), encoding='utf8').read()):
    META[name] = {k: float(v) for k, v in re.findall(r'(\w+): (-?[\d.]+)', body)}


def shot(name):
    return Image.open(os.path.join(SRC, name + '.webp')).convert('RGBA')


# Pastes a picture so that its point (ax, ay), in its own pixels, lands on x, y.
def put(im, name, x, y, s, ax=None, ay=None, alpha=1.0):
    m = META[name]
    p = shot(name)
    ax = m['w'] / 2 if ax is None else ax
    ay = m['h'] / 2 if ay is None else ay
    p = p.resize((max(1, round(p.width * s)), max(1, round(p.height * s))), Image.LANCZOS)
    if alpha < 1:
        p.putalpha(p.getchannel('A').point(lambda v: round(v * alpha)))
    lay = Image.new('RGBA', im.size)
    lay.paste(p, (round(x - ax * s), round(y - ay * s)))
    im.alpha_composite(lay)


# The dark field with the light of a studio on it, a little grain against stripes, and falling snow. `words`
# are the places og.ts writes on, as x0, y0, x1, y1: a flake beside a letter reads as an accent, so none
# falls there.
def field(cx=0.5, cy=0.3, snow=90, words=()):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.hypot(x - W * cx, y - H * cy) / (math.hypot(W, H) * 0.62)
    a = np.interp(d, [0, 0.55, 1], [0.085, 0.02, 0])
    rng = np.random.default_rng(26)
    grain = rng.uniform(-0.5, 0.5, (H, W))
    rgb = np.stack([v + (255 - v) * a + grain for v in (11, 11, 12)], -1)
    im = Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
    big = Image.new('L', (W * 3, H * 3))
    dr = ImageDraw.Draw(big)
    for _ in range(snow):
        fx, fy = rng.uniform(0, W * 3), rng.uniform(0, H * 3)
        r = rng.choice([3, 4, 5, 7, 11], p=[0.34, 0.3, 0.2, 0.12, 0.04])
        light = int(rng.uniform(90, 215))
        if any(x0 * 3 - r < fx < x1 * 3 + r and y0 * 3 - r < fy < y1 * 3 + r for x0, y0, x1, y1 in words):
            continue
        dr.ellipse([fx - r, fy - r, fx + r, fy + r], fill=light)
    flakes = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    flakes.putalpha(big.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.5)))
    im.alpha_composite(flakes)
    return im


def drift(im):
    s = W / META['drift-a']['w'] * 1.02
    put(im, 'drift-a', W / 2, H + 190, s, ay=META['drift-a']['h'])


def string(im, x, y1):
    lay = Image.new('RGBA', (W, H))
    ImageDraw.Draw(lay).line([(x, 0), (x, y1)], fill=(255, 255, 255, 150), width=2)
    im.alpha_composite(lay)


def hook(r):
    m = META['ball-red']
    return (m['cy'] - m['hook']) * r / m['r']


def ball(im, tone, x, cy, r):
    m = META['ball-' + tone]
    string(im, x, cy - hook(r) + r * 0.05)
    put(im, 'ball-' + tone, x, cy, r / m['r'], m['cx'], m['cy'])


def gloss(im, x, cy, r):
    g, t = META['ball-glass'], META['ball-top']
    put(im, 'ball-glass', x, cy, r / g['r'], g['cx'], g['cy'], 0.8)
    put(im, 'ball-top', x, cy, r / t['r'], t['cx'], t['cy'])


# A balloon `cap` high standing on `base`, its ink centred on x.
def foil(im, name, x, base, cap):
    m = META[name]
    put(im, name, x, base, cap / m['cap'], (m['x0'] + m['x1']) / 2, m['base'])


def save(im, name):
    im.convert('RGB').save(os.path.join(OUT, name + '.jpg'), quality=93, subsampling=0, optimize=True)
    print(name, os.path.getsize(os.path.join(OUT, name + '.jpg')) // 1024, 'KB')


def main():
    os.makedirs(OUT, exist_ok=True)
    R, CY = 132, 222
    # a challenge: the face goes on the left ball, and the glass over it is laid on afterwards
    numbers = [(x - 145, 434, x + 145, 562) for x in (236, 600, 964)]
    im = field(0.5, 0.26, words=[(362, 86, 842, 326), (20, 360, 452, 424), (876, 354, 1052, 430), *numbers])
    ball(im, 'red', 236, CY, R)
    ball(im, 'black', 964, CY, R)
    foil(im, 'silver-aska', 964, CY + R * 0.52, R * 1.06)
    drift(im)
    save(im, 'challenge')
    x0, y0, w, h = 236 - 140, CY - 200, 280, 340
    lay = Image.new('RGBA', (W, H))
    gloss(lay, 236, CY, R)
    lay.crop((x0, y0, x0 + w, y0 + h)).save(os.path.join(OUT, 'glass.png'), optimize=True)
    # the page of the battles: anybody against anybody
    im = field(0.5, 0.26, words=[(48, 346, 1154, 466), (262, 466, 938, 522)])
    ball(im, 'red', 214, 196, 118)
    foil(im, 'red-aska', 214, 196 + 118 * 0.52, 118 * 1.06)
    ball(im, 'black', 986, 196, 118)
    foil(im, 'silver-aska', 986, 196 + 118 * 0.52, 118 * 1.06)
    foil(im, 'red-4a', 478, 300, 232)
    foil(im, 'silver-3a', 722, 300, 232)
    m = META['red-dota']
    put(im, 'silver-dota', 600, 300 - 232 * 0.66, 232 * 0.24 / m['w'])
    put(im, 'red-dota', 600, 300 - 232 * 0.22, 232 * 0.24 / m['w'])
    drift(im)
    save(im, 'battle')
    # the site itself: the field, the digits its year is made of, and the snow they stand in
    save(field(0.74, 0.4, words=[(46, 64, 556, 200), (46, 186, 332, 312), (46, 290, 580, 406), (46, 424, 588, 524)]), 'field')
    lay = Image.new('RGBA', (W, H))
    drift(lay)
    lay.crop((0, H - 150, W, H)).save(os.path.join(OUT, 'drift.png'), optimize=True)
    cap = 230
    sizes = {}
    for d in '0123456789':
        name = f'red-{d}{"b" if d == "2" else "a"}'
        m = META[name]
        s = cap / m['cap']
        p = shot(name).resize((round(m['w'] * s), round(m['h'] * s)), Image.LANCZOS)
        p.save(os.path.join(OUT, f'{d}.png'), optimize=True)
        sizes[d] = [p.width, p.height]
    print(json.dumps(sizes))
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(len(os.listdir(OUT)), 'files,', total // 1024, 'KB')


main()
