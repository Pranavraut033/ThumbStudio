"""Draw the example book: three procedural 1600x900 pictures and its book.json. Deterministic.

    python tools/make_example.py

Writes examples/books/the-lighthouse/ (stills/*.png, book.json) next to this script's folder, wherever it is run from.
"""
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 1600, 900
ROOT = Path(__file__).resolve().parent.parent
BOOK = ROOT / 'examples' / 'books' / 'the-lighthouse'

# (name, sky top, sky bottom, sun colour, sun x, sun y, hill colours back to front, silhouette colour, lit window)
SCENES = [
    ('01-dusk', (40, 28, 84), (238, 126, 82), (255, 214, 140), 0.68, 0.60, [(86, 52, 96), (52, 34, 70), (28, 20, 44)], (14, 10, 22), True),
    ('02-dawn', (96, 150, 196), (252, 214, 168), (255, 246, 214), 0.30, 0.56, [(120, 150, 170), (74, 110, 124), (40, 70, 84)], (18, 32, 42), False),
    ('03-night', (6, 10, 32), (38, 58, 110), (232, 236, 250), 0.78, 0.22, [(24, 34, 74), (16, 24, 54), (8, 12, 30)], (4, 6, 16), True),
]


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def sky(top, bottom):
    im = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=lerp(top, bottom, (y / H) ** 1.3))
    return im


def hills(im, colours, seed):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(im)
    for i, col in enumerate(colours):
        base = H * (0.60 + 0.11 * i)
        amp = 70 - 12 * i
        ph = [rnd.uniform(0, 6.28) for _ in range(3)]
        pts = [(0, H)]
        for x in range(0, W + 8, 8):
            y = base + amp * (math.sin(x / 260 + ph[0]) * .6 + math.sin(x / 110 + ph[1]) * .3 + math.sin(x / 47 + ph[2]) * .1)
            pts.append((x, y))
        pts.append((W, H))
        d.polygon(pts, fill=col)


def sun(im, col, fx, fy):
    glow = Image.new('RGB', (W, H), (0, 0, 0))
    d = ImageDraw.Draw(glow)
    cx, cy, r = fx * W, fy * H, 70
    d.ellipse((cx - r * 2.4, cy - r * 2.4, cx + r * 2.4, cy + r * 2.4), fill=tuple(c // 3 for c in col))
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    from PIL import ImageChops
    im.paste(ImageChops.add(im, glow))
    ImageDraw.Draw(im).ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)


def lighthouse(im, col, x, base, h, lit):
    d = ImageDraw.Draw(im)
    w0, w1 = h * 0.17, h * 0.10
    d.polygon([(x - w0, base), (x + w0, base), (x + w1, base - h), (x - w1, base - h)], fill=col)
    gal = base - h
    d.rectangle((x - w1 * 1.5, gal - 8, x + w1 * 1.5, gal), fill=col)
    d.rectangle((x - w1 * .8, gal - h * .13, x + w1 * .8, gal - 8), fill=(255, 226, 150) if lit else col)
    d.polygon([(x - w1 * 1.1, gal - h * .13), (x + w1 * 1.1, gal - h * .13), (x, gal - h * .26)], fill=col)
    if lit:
        beam = Image.new('RGB', (W, H), (0, 0, 0))
        bd = ImageDraw.Draw(beam)
        ly = gal - h * .065
        bd.polygon([(x, ly), (x + 900, ly - 150), (x + 900, ly + 120)], fill=(70, 60, 36))
        bd.polygon([(x, ly), (x - 900, ly - 120), (x - 900, ly + 150)], fill=(54, 46, 28))
        from PIL import ImageChops
        im.paste(ImageChops.add(im, beam.filter(ImageFilter.GaussianBlur(14))))


def boat(im, col, x, y, s):
    d = ImageDraw.Draw(im)
    d.polygon([(x - 60 * s, y), (x + 60 * s, y), (x + 40 * s, y + 22 * s), (x - 40 * s, y + 22 * s)], fill=col)
    d.line([(x, y), (x, y - 100 * s)], fill=col, width=max(2, round(3 * s)))
    d.polygon([(x + 4 * s, y - 96 * s), (x + 4 * s, y - 8 * s), (x + 52 * s, y - 8 * s)], fill=col)


def gulls(im, col, seed):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(im)
    for _ in range(7):
        x, y, s = rnd.randint(120, W - 120), rnd.randint(70, 300), rnd.uniform(.6, 1.4)
        d.arc((x - 22 * s, y - 10 * s, x, y + 10 * s), 200, 340, fill=col, width=3)
        d.arc((x, y - 10 * s, x + 22 * s, y + 10 * s), 200, 340, fill=col, width=3)


def scene(i, spec):
    name, top, bottom, scol, sx, sy, hcols, sil, lit = spec
    im = sky(top, bottom)
    if name.endswith('night'):
        rnd = random.Random(7)
        d = ImageDraw.Draw(im)
        for _ in range(160):
            x, y = rnd.randint(0, W), rnd.randint(0, int(H * .5))
            d.point((x, y), fill=(220, 224, 246))
    sun(im, scol, sx, sy)
    hills(im, hcols, i)
    lighthouse(im, sil, W * (0.30 + 0.12 * i), 800, 330 + 30 * i, lit)   # the foot sinks into the front hill
    boat(im, sil, W * (0.62 if i != 1 else 0.78), H * 0.80, 1.1 - 0.15 * i)
    gulls(im, sil, i)
    return im


def main():
    (BOOK / 'stills').mkdir(parents=True, exist_ok=True)
    for i, spec in enumerate(SCENES):
        scene(i, spec).save(BOOK / 'stills' / f'{spec[0]}.png')
    (BOOK / 'book.json').write_text(json.dumps(
        {'title': 'The Lighthouse', 'author': 'A. N. Author', 'notes': 'An example book: a lighthouse keeper, a boat, three kinds of light.'},
        indent=2) + '\n')
    print('wrote', BOOK)


if __name__ == '__main__':
    main()
