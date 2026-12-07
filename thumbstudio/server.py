"""The studio server (stdlib): the page, the core API, then the adapter's own routes.

    thumbstudio.serve(adapter, port=8787, host='127.0.0.1')

Env flags (the older STUDIO_* names work too): THUMBSTUDIO_FAKE_BRAIN=1 (a canned brain answer),
THUMBSTUDIO_REVEAL_DRY=1 (the reveal command is returned, not run).
"""
import base64
import hashlib
import json
import mimetypes
import os
import re
import subprocess
import sys
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import brains, frames
from .adapter import HttpError, env, resolve_in

WEB = Path(__file__).resolve().parent / 'web'
CACHE = Path(os.environ.get('XDG_CACHE_HOME') or Path.home() / '.cache') / 'thumbstudio'
MAX_JPEG = 2_000_000


# ---------- images ----------

def serve_img(adapter, q):
    d = adapter.book_dir(q.get('book', [''])[0])
    p = resolve_in(d, q.get('p', [''])[0])
    if not p.is_file():
        raise HttpError(404, 'missing')
    w = q.get('w', [''])[0]
    if not w:
        return p.read_bytes(), mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
    try:
        w = max(1, min(int(w), 8192))
    except ValueError:
        raise HttpError(400, 'bad w')
    key = hashlib.sha1(f'{p}{p.stat().st_mtime_ns}{w}'.encode()).hexdigest()
    cached = CACHE / f'{key}.jpg'
    if not cached.is_file():
        from PIL import Image
        im = Image.open(p).convert('RGB')
        im = im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS)
        CACHE.mkdir(parents=True, exist_ok=True)
        im.save(cached, 'JPEG', quality=88)
    return cached.read_bytes(), 'image/jpeg'


# ---------- save / saved ----------

def api_save(adapter, b):
    d = adapter.book_dir(b.get('book'))
    template = b.get('template', '')
    kept = re.fullmatch(r'tpl:([A-Za-z0-9_-]{1,64})', template)   # a kept template, 'tpl:<id>'
    if template not in brains.TEMPLATES and not kept:
        raise HttpError(400, 'bad template')
    m = re.fullmatch(r'data:image/jpe?g;base64,(.*)', b.get('jpeg') or '', re.S)
    if not m:
        raise HttpError(400, 'jpeg must be a data:image/jpeg;base64 url')
    data = base64.b64decode(m.group(1))
    if len(data) > MAX_JPEG:
        raise HttpError(413, 'jpeg over 2 MB')
    now = datetime.now()
    name = f'{d.name}-{template.replace(":", "-")}-{now:%Y%m%d-%H%M%S}'
    out = adapter.save_dir(b.get('book'))
    out.mkdir(parents=True, exist_ok=True)
    (out / f'{name}.jpg').write_bytes(data)
    (out / f'{name}.json').write_text(json.dumps(
        {'book': d.name, 'template': template, 'settings': b.get('settings', {}), 'saved': now.isoformat(timespec='seconds')}, indent=2))
    rel = out.relative_to(d).as_posix()
    return {'jpg': f'{rel}/{name}.jpg', 'json': f'{rel}/{name}.json'}


def api_saved(adapter, q):
    slug = q.get('book', [''])[0]
    d = adapter.book_dir(slug)
    out = []
    sd = adapter.save_dir(slug)
    for j in sorted(sd.glob('*.json'), reverse=True):
        try:
            rec = json.loads(j.read_text())
        except ValueError:
            continue
        out.append({'jpg': j.with_suffix('.jpg').relative_to(d).as_posix(), 'json': j.relative_to(d).as_posix(),
                    'template': rec.get('template'), 'settings': rec.get('settings'), 'saved': rec.get('saved')})
    return out


# ---------- kept templates ----------

def api_templates(adapter):
    tpl = Path(adapter.templates_dir())
    tpl.mkdir(parents=True, exist_ok=True)
    out = []
    for f in sorted(tpl.glob('*.json')):
        try:
            rec = json.loads(f.read_text())
            out.append({'id': f.stem, 'name': rec['spec']['name'], 'spec': brains.norm_spec(rec['spec']), 'from': rec.get('from', '')})
        except (ValueError, KeyError):
            continue
    return out


def api_template_save(adapter, b):
    spec = brains.norm_spec(b.get('spec'))
    slug = re.sub(r'[^a-z0-9]+', '-', spec['name'].lower()).strip('-') or 'design'
    tpl = Path(adapter.templates_dir())
    tpl.mkdir(parents=True, exist_ok=True)
    f, n = tpl / f'{slug}.json', 2
    while f.exists():
        f, n = tpl / f'{slug}-{n}.json', n + 1
    f.write_text(json.dumps({'spec': spec, 'from': b.get('book', ''), 'saved': datetime.now().strftime('%Y-%m-%d %H:%M:%S')}, indent=2))
    return {'id': f.stem, 'name': spec['name']}


# ---------- reveal ----------

def api_reveal(adapter, b):
    """Show a saved image in the file manager (macOS `open -R`, Windows explorer, elsewhere its folder)."""
    d = adapter.book_dir(b.get('book'))
    f = resolve_in(d, b.get('path') or '')
    if not f.is_file():
        raise HttpError(404, 'no such file')
    if sys.platform == 'darwin':
        cmd = ['open', '-R', str(f)]
    elif sys.platform.startswith('win'):
        cmd = ['explorer', '/select,' + str(f)]
    else:
        cmd = ['xdg-open', str(f.parent)]
    if not env('REVEAL_DRY'):
        subprocess.run(cmd, check=not sys.platform.startswith('win'), timeout=10)
    return {'cmd': cmd}


# ---------- caps ----------

def api_caps(adapter):
    c = dict(adapter.caps() or {})
    c.setdefault('name', 'ThumbStudio')
    c.setdefault('brains', [])
    c.setdefault('features', {})
    dflt = {'label': 'COMPLETE EDITION', 'kicker': ''}
    dflt.update(c.get('defaults') or {})
    c['defaults'] = dflt
    return c


# ---------- http ----------

def make_handler(adapter):
    extra = adapter.routes() or {}
    x_get, x_post = extra.get('GET') or {}, extra.get('POST') or {}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype, cache=False):
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            if cache:
                self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.wfile.write(body)

        def send_json(self, code, obj):
            self.send(code, json.dumps(obj).encode(), 'application/json; charset=utf-8')

        def reply(self, res):
            if isinstance(res, tuple):   # (bytes, content type): a binary route
                self.send(200, res[0], res[1])
            else:
                self.send_json(200, res)

        def handle_any(self, fn):
            try:
                fn()
            except HttpError as e:
                self.send_json(e.code, {'error': e.msg})
            except Exception as e:
                self.send_json(500, {'error': f'{type(e).__name__}: {e}'})

        def static(self, path):
            name = 'index.html' if path == '/' else path.lstrip('/')
            f = (WEB / name).resolve()
            if not name or WEB.resolve() not in f.parents or not f.is_file():
                raise HttpError(404, 'not found')
            if name == 'fonts.css' and not any((WEB / 'fonts').glob('*.ttf')):
                # no fonts fetched (tools/fetch_fonts.py): no @font-face rules, so no failing downloads
                self.send(200, b'/* no fonts fetched: run tools/fetch_fonts.py */\n', 'text/css; charset=utf-8', True)
                return
            ctype = mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
            if ctype.startswith('text/') or ctype in ('application/javascript', 'application/json'):
                ctype += '; charset=utf-8'
            self.send(200, f.read_bytes(), ctype, True)

        def do_GET(self):
            def run():
                u = urlparse(self.path)
                q = parse_qs(u.query)
                if u.path == '/api/caps':
                    self.send_json(200, api_caps(adapter))
                elif u.path == '/api/books':
                    self.send_json(200, adapter.books())
                elif u.path == '/img':
                    body, ct = serve_img(adapter, q)
                    self.send(200, body, ct)
                elif u.path == '/api/saved':
                    self.send_json(200, api_saved(adapter, q))
                elif u.path == '/api/templates':
                    self.send_json(200, api_templates(adapter))
                elif u.path == '/api/frame/info':
                    self.send_json(200, frames.api_frame_info(adapter, q))
                elif u.path == '/frame_mask.png':
                    self.send(200, frames.frame_mask_png(adapter, q), 'image/png')
                elif u.path in x_get:
                    self.reply(x_get[u.path](q))
                else:
                    self.static(u.path)
            self.handle_any(run)

        def do_POST(self):
            def run():
                path = urlparse(self.path).path
                core = {'/api/save': api_save, '/api/reveal': api_reveal, '/api/templates': api_template_save,
                        '/api/think': brains.api_think}
                if path in core:
                    fn = lambda body: core[path](adapter, body)
                elif path in x_post:
                    fn = x_post[path]
                else:
                    raise HttpError(404, 'not found')
                try:
                    body = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
                except ValueError:
                    raise HttpError(400, 'bad json')
                self.reply(fn(body))
            self.handle_any(run)

    return Handler


def serve(adapter, port=8787, host='127.0.0.1'):
    """Serve the studio for `adapter` until interrupted."""
    srv = ThreadingHTTPServer((host, port), make_handler(adapter))
    print(f"{adapter.caps().get('name', 'ThumbStudio')}: http://{host}:{port}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
