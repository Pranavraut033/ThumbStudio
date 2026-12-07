"""Core tests: the server on the example books (a temp copy), then the page in headless Chrome.

    python tests/test_core.py

Prints PASS/FAIL per check and ends with ALL PASS (exit 1 on any FAIL). Needs pillow, numpy, scipy and playwright
(the page checks use the installed Chrome: channel='chrome').
"""
import base64
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / 'examples' / 'books'
TEMPLATES = ['cinema', 'bigtype', 'label', 'yellowback', 'periodical', 'triptych', 'playbill', 'vignette', 'card', 'linocut',
             'inksketch', 'frame', 'chapbook', 'deco', 'cigcard', 'lantern']
SLUG = 'the-lighthouse'
fails = 0


def check(name, ok, info=''):
    global fails
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  -> {info}'))
    fails += 0 if ok else 1


def get(base, path):
    with urllib.request.urlopen(base + path, timeout=30) as r:
        return r.status, r.headers.get('Content-Type', ''), r.read()


def post(base, path, body):
    req = urllib.request.Request(base + path, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        return e.code, None


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def start(books):
    port = free_port()
    env = dict(os.environ, THUMBSTUDIO_FAKE_BRAIN='1', THUMBSTUDIO_REVEAL_DRY='1', PYTHONPATH=str(ROOT))
    proc = subprocess.Popen([sys.executable, '-m', 'thumbstudio', '--books', str(books), '--port', str(port)], cwd=ROOT, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = f'http://127.0.0.1:{port}'
    for _ in range(60):
        try:
            urllib.request.urlopen(base + '/api/caps', timeout=1)
            return proc, base
        except OSError:
            if proc.poll() is not None:
                sys.exit('server exited:\n' + proc.stdout.read().decode(errors='replace'))
            time.sleep(.25)
    proc.kill()
    sys.exit('server did not come up in 15 s')


VAR = """() => { const c = document.querySelector('#canvas'); const x = c.getContext('2d');
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0, s2 = 0;
  for (let i = 0; i < d.length; i += 4 * 997) { const v = (d[i] + d[i+1] + d[i+2]) / 3; n++; s += v; s2 += v * v; }
  const m = s / n; return {w: c.width, h: c.height, sd: Math.sqrt(s2 / n - m * m)}; }"""


def api_checks(base, books):
    s, _, body = get(base, '/api/caps')
    caps = json.loads(body)
    feats = caps.get('features') or {}
    check('caps has no art, publish or seal features', not any(k in feats for k in ('art', 'publish', 'seal')), feats)
    check('caps names the defaults (label, kicker)', set(caps.get('defaults', {})) >= {'label', 'kicker'}, caps)

    s, ct, body = get(base, '/')
    check('GET / serves the page', s == 200 and 'html' in ct and b'/editor.js' in body, (s, ct))
    for f, kind in (('/templates.js', 'javascript'), ('/editor.js', 'javascript'), ('/studio.css', 'css'), ('/fonts.css', 'css')):
        s, ct, _ = get(base, f)
        check(f'static {f}', s == 200 and kind in ct, (s, ct))

    s, _, body = get(base, '/api/books')
    bl = json.loads(body)
    bk = next((b for b in bl if b['slug'] == SLUG), None)
    check('books lists the-lighthouse with 3 stills', bk is not None and len(bk['stills']) == 3, bk)
    check('book title and author from book.json', bk and bk['title'] == 'The Lighthouse' and bk['author'] == 'A. N. Author', bk)
    check('book has frames', bk and bk['frames'] == ['frames/plate.png'], bk and bk.get('frames'))
    still = bk['stills'][0]

    s, ct, body = get(base, f'/img?book={SLUG}&p={still}&w=200')
    im = Image.open(io.BytesIO(body))
    check('img with w= gives a 200 px jpeg', s == 200 and im.format == 'JPEG' and im.width == 200, (s, im.format, im.size))
    for bad in ('../../../etc/passwd', '/etc/passwd'):
        try:
            s, _, _ = get(base, f'/img?book={SLUG}&p={bad}')
        except urllib.error.HTTPError as e:
            s = e.code
        check(f'img refuses {bad}', s in (400, 403, 404), s)

    buf = io.BytesIO()
    Image.new('RGB', (2560, 1440), (90, 60, 30)).save(buf, 'JPEG', quality=90)
    url = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()
    s, r = post(base, '/api/save', {'book': SLUG, 'template': 'cinema', 'settings': {'title_size': 1.1}, 'jpeg': url})
    ok = s == 200 and r and r['jpg'].startswith('thumbs/') and (books / SLUG / r['jpg']).is_file() and (books / SLUG / r['json']).is_file()
    check('save writes jpg + json under thumbs/', ok, (s, r))
    s, _, body = get(base, f'/api/saved?book={SLUG}')
    saved = json.loads(body)
    check('saved lists it', len(saved) == 1 and saved[0]['template'] == 'cinema' and saved[0]['settings'] == {'title_size': 1.1}, saved)
    s, r = post(base, '/api/save', {'book': SLUG, 'template': 'nope', 'jpeg': url})
    check('save refuses an unknown template', s == 400, s)

    s, r = post(base, '/api/think', {'book': SLUG, 'backend': 'haiku'})
    res = (r or {}).get('result', {})
    check('think (fake brain) returns a spec', s == 200 and res.get('template') == 'custom' and res.get('spec', {}).get('name') == 'fake design', (s, r))
    check('think clamps: rules <= 4, known still, trio of 3', len(res.get('spec', {}).get('rules', [])) == 4 and res.get('still') == still
          and len(res.get('trio', [])) == 3, res)
    s, r = post(base, '/api/think', {'book': SLUG, 'backend': 'nobody'})
    check('think refuses an unknown brain', s == 400, s)

    s, t = post(base, '/api/templates', {'spec': res.get('spec'), 'book': SLUG})
    s2, _, tl = get(base, '/api/templates')
    check('templates save and list', s == 200 and any(x['id'] == t['id'] for x in json.loads(tl)), (s, t))

    s, rv = post(base, '/api/reveal', {'book': SLUG, 'path': saved[0]['jpg'] if saved else ''})
    check('reveal returns its command (dry)', s == 200 and rv and rv['cmd'][-1].endswith(saved[0]['jpg']), (s, rv))
    s, rv = post(base, '/api/reveal', {'book': SLUG, 'path': '../../x'})
    check('reveal refuses paths outside the book', s in (403, 404), s)

    s, _, fi = get(base, f'/api/frame/info?book={SLUG}&p=frames/plate.png')
    fi = json.loads(fi)
    check('frame window found where the black is', abs(fi['window'][0] - 1414) < 60 and abs(fi['window'][2] - 2400) < 60, fi)
    s, _, mk = get(base, f'/frame_mask.png?book={SLUG}&p=frames/plate.png')
    check('frame mask is 2560x1440', Image.open(io.BytesIO(mk)).size == (2560, 1440))

    for path in ('/api/flow/status?book=' + SLUG, '/seal.png', '/api/video?book=' + SLUG):
        try:
            s, _, _ = get(base, path)
        except urllib.error.HTTPError as e:
            s = e.code
        check(f'no adapter route {path.split("?")[0]}', s == 404, s)
    s, _ = post(base, '/api/newstill', {'book': SLUG})
    check('no adapter route /api/newstill', s == 404, s)


def page_checks(base):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True)
        pg = br.new_page(viewport={'width': 1600, 'height': 1000})
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(base + '/')
        pg.wait_for_selector(f'#book option[value="{SLUG}"]', state='attached', timeout=15000)
        pg.select_option('#book', SLUG)
        pg.wait_for_timeout(1500)
        check('window title comes from caps', pg.title() == 'ThumbStudio', pg.title())
        check('title prefilled from book.json', 'LIGHTHOUSE' in pg.input_value('#title_lines').upper(), pg.input_value('#title_lines'))
        for t in TEMPLATES:
            pg.select_option('#template', t)
            pg.wait_for_timeout(2500 if t == 'frame' else 1200)
            v = pg.evaluate(VAR)
            check(f'{t}: canvas 2560x1440 and drawn (sd {v["sd"]:.1f} > 8)', v['w'] == 2560 and v['h'] == 1440 and v['sd'] > 8, v)
        for sel in ('#enhance', '#yt_set', '#seal', '#newstill', '#flow_go', '#frame_new'):
            check(f'{sel} is not visible', not pg.locator(sel).is_visible())
        pg.click('#stills_open')
        pg.wait_for_selector('#stills [data-path]', timeout=15000)
        check('picture dialog: no new-picture panel', not pg.locator('#newart').is_visible()
              and not pg.locator('#newstill').is_visible() and not pg.locator('#flow_go').is_visible())
        check('picture dialog lists 3 stills', pg.locator('#stills [data-path]').count() == 3)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(300)
        check('video line and logs are hidden', not pg.locator('#video_line').is_visible() and not pg.locator('#logs').is_visible())
        check('the Type panel exists', pg.locator('#title_font').count() == 1 and pg.locator('#title_font option').count() >= 13
              and pg.locator('#shadow').count() == 1)
        pg.click('#tpl_open')
        pg.wait_for_timeout(1500)
        check('the gallery opens with a tile per template', pg.locator('#tpl_dlg').is_visible() and pg.locator('#tpl_grid .tplc').count() >= 16,
              pg.locator('#tpl_grid .tplc').count())
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(500)
        check('the brain picker lists the core brains', pg.locator('#brain option').count() >= 1)
        # a drag on slot 0 changes its focus (a triptych slot is tall, so the wide still has spare width)
        pg.select_option('#template', 'triptych')
        pg.wait_for_timeout(1500)
        s0 = sorted(pg.evaluate('SLOTS'), key=lambda s: s['i'])[0]
        x0 = pg.evaluate('settings().pics[0].x')
        b = pg.locator('#canvas').bounding_box()
        k = b['width'] / 2560

        def to_page(x, y):
            return b['x'] + x * k, b['y'] + y * k
        a = to_page(s0['x'] + s0['w'] / 2, s0['y'] + 150)
        e = to_page(s0['x'] + s0['w'] / 2 - 260, s0['y'] + 150)
        pg.mouse.move(*a)
        pg.mouse.down()
        pg.mouse.move((a[0] + e[0]) / 2, a[1], steps=4)
        pg.mouse.move(*e, steps=4)
        pg.mouse.up()
        pg.wait_for_timeout(500)
        x1 = pg.evaluate('settings().pics[0].x')
        check('a drag on slot 0 changes settings().pics[0].x', abs(x1 - x0) > 1e-3, (x0, x1))
        pg.click('#save')
        pg.wait_for_timeout(3000)
        check('save from the page lists a saved image', pg.locator('#saved .sv').count() >= 1)
        check('no console errors', not errs, errs[:5])
        br.close()


def main():
    tmp = Path(tempfile.mkdtemp(prefix='thumbstudio-test-'))
    books = tmp / 'books'
    shutil.copytree(EXAMPLES, books)
    fr = Image.new('RGB', (1376, 768), (120, 30, 40))
    ImageDraw.Draw(fr).rectangle((760, 90, 1290, 680), fill=(0, 0, 0))
    (books / SLUG / 'frames').mkdir()
    fr.save(books / SLUG / 'frames' / 'plate.png')
    proc, base = start(books)
    try:
        api_checks(base, books)
        page_checks(base)
    finally:
        proc.terminate()
        try:
            proc.wait(5)
        except Exception:
            proc.kill()
        shutil.rmtree(tmp, ignore_errors=True)
    print('ALL PASS' if not fails else f'{fails} FAILED')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
