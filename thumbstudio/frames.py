"""Window detection for the frame template: a painted binding plate with a flat black window the picture shows through.

Needs numpy and scipy (pip install thumbstudio[frames]).
"""
import io

from .adapter import resolve_in

FRAME_CACHE = {}


def frame_info(d, rel):
    """The plate's window (largest dark region, filled) and the plain cloth box for the title, at 2560x1440."""
    f = resolve_in(d, rel)
    key = (str(f), f.stat().st_mtime)
    if key in FRAME_CACHE:
        return FRAME_CACHE[key]
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    W, H = 2560, 1440
    g = np.asarray(Image.open(f).convert('RGB').resize((W // 4, H // 4), Image.LANCZOS)).astype(float)   # quarter size: fast
    h, w = g.shape[:2]
    dark = ndimage.binary_opening(g.max(2) < 40, iterations=2)
    lab, n = ndimage.label(dark)
    if n:
        win = ndimage.binary_fill_holes(lab == 1 + int(np.argmax(ndimage.sum(dark, lab, range(1, n + 1)))))
        win = ndimage.binary_dilation(win, iterations=1)
    else:
        win = np.zeros((h, w), bool)
    ys, xs = np.nonzero(win)
    wb = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1] if len(xs) else [w, 0, w, h]
    cloth = np.median(g[h // 4: 3 * h // 4, w // 10: w // 3].reshape(-1, 3), 0)
    busy = ndimage.binary_dilation(ndimage.binary_opening(np.abs(g - cloth).sum(2) > 70, iterations=1) | win, iterations=3)
    m = int(w * .04)
    cands = [(m, m, wb[0] - m, h - m), (wb[2] + m, m, w - m, h - m), (m, m, w - m, wb[1] - m), (m, wb[3] + m, w - m, h - m)]
    best, area = None, 0
    for x0, y0, x1, y1 in cands:
        if x1 - x0 < w * .15 or y1 - y0 < h * .15:
            continue
        sub = busy[y0:y1, x0:x1]   # shrink the box until it is mostly plain cloth
        rows, cols = sub.mean(1) < .25, sub.mean(0) < .25
        if rows.any() and cols.any():
            ry, cx = np.nonzero(rows)[0], np.nonzero(cols)[0]
            bx = (x0 + cx.min(), y0 + ry.min(), x0 + cx.max() + 1, y0 + ry.max() + 1)
            a = (bx[2] - bx[0]) * (bx[3] - bx[1])
            if a > area:
                best, area = bx, a
    best = best or (m, m, max(m + 10, wb[0] - m), h - m)
    k = 4
    info = {'window': [v * k for v in wb], 'text_box': [int(v) * k for v in best], 'cloth': '#%02x%02x%02x' % tuple(int(c) for c in cloth),
            'mask': Image.fromarray((win * 255).astype('uint8')).resize((W, H), Image.BILINEAR)}
    FRAME_CACHE[key] = info
    return info


def api_frame_info(adapter, q):
    d = adapter.book_dir((q.get('book') or [''])[0])
    info = frame_info(d, (q.get('p') or [''])[0])
    return {k: v for k, v in info.items() if k != 'mask'}


def frame_mask_png(adapter, q):
    d = adapter.book_dir((q.get('book') or [''])[0])
    buf = io.BytesIO()
    frame_info(d, (q.get('p') or [''])[0])['mask'].save(buf, 'PNG')
    return buf.getvalue()
