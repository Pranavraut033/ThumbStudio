"""The brain: asks a model for a new template design ("spec") and settings for a book, and clamps what comes back.

The core brain is the Anthropic API (Haiku or Sonnet); an adapter may answer instead through `Adapter.think`.
Code is never generated, only a spec in a small layout language that the page draws.
"""
import base64
import copy
import io
import json
import os
import random
import re
import time

from .adapter import Fallback, HttpError, env

TEMPLATES = ['cinema', 'bigtype', 'label', 'yellowback', 'periodical', 'triptych', 'playbill', 'vignette', 'card', 'linocut', 'inksketch', 'frame', 'chapbook', 'deco', 'cigcard', 'lantern', 'custom']

MODELS = {'haiku': os.environ.get('THUMBSTUDIO_HAIKU_MODEL', 'claude-haiku-5-5'),
          'sonnet': os.environ.get('THUMBSTUDIO_SONNET_MODEL', 'claude-sonnet-5-5')}


def core_brains():
    """The brains the core can run: the Anthropic API ones, when the package is installed (or the fake brain is on)."""
    import importlib.util
    if env('FAKE_BRAIN') != '1' and importlib.util.find_spec('anthropic') is None:
        return []
    return [{'id': 'haiku', 'label': 'Haiku (API, ~$0.002)'}, {'id': 'sonnet', 'label': 'Sonnet (API, ~$0.04)'}]


SCHEMA = {
    'type': 'object', 'additionalProperties': False,
    'required': ['spec', 'still', 'trio', 'title_lines', 'author', 'settings', 'why', 'flow_prompt'],
    'properties': {
        'still': {'type': 'string'},
        'trio': {'type': 'array', 'items': {'type': 'string'}},
        'title_lines': {'type': 'array', 'items': {'type': 'string'}},
        'author': {'type': 'string'},
        'settings': {
            'type': 'object', 'additionalProperties': False,
            'required': ['title_size', 'title_x', 'title_y', 'still_scale', 'still_x', 'still_y'],
            'properties': {k: {'type': 'number'} for k in ['title_size', 'title_x', 'title_y', 'still_scale', 'still_x', 'still_y']},
        },
        'why': {'type': 'string'},
        'flow_prompt': {'type': 'string'},
    },
}


FAKE_RAW = {'spec': None, 'still': 'nonexistent.png', 'trio': [], 'title_lines': ['THE TEST', 'BOOK'], 'author': 'Jane Doe',
            'settings': {'title_size': 9, 'title_x': 0, 'title_y': 0, 'still_scale': 0.2, 'still_x': 0.5, 'still_y': 0.5},
            'why': 'fake', 'flow_prompt': ''}

RANGES = {'title_size': (0.5, 1.6), 'title_x': (-0.3, 0.3), 'title_y': (-0.3, 0.3),
          'still_scale': (1.0, 2.5), 'still_x': (0, 1), 'still_y': (0, 1)}
MID = {'title_size': 1.0, 'title_x': 0, 'title_y': 0, 'still_scale': 1.0, 'still_x': 0.5, 'still_y': 0.5}

# ---------- a generated template: a design in a small layout language (the brain invents it; the page draws it) ----------
FONTS = ['Big Caslon', 'Superclarendon', 'Didot', 'Bodoni 72', 'Copperplate', 'Hoefler Text', 'Snell Roundhand',
         'Iowan Old Style', 'Baskerville', 'Cochin', 'Futura', 'Rockwell']
HEX = {'type': 'string'}
NUM = {'type': 'number'}
BOX = {k: NUM for k in ('x', 'y', 'w', 'h')}
SPEC_SCHEMA = {'type': 'object', 'additionalProperties': False,
    'required': ['name', 'idea', 'background', 'picture', 'title', 'author', 'label', 'rules', 'border'],
    'properties': {
        'name': {'type': 'string'}, 'idea': {'type': 'string'},
        'background': {'type': 'object', 'additionalProperties': False, 'required': ['kind', 'colour', 'colour2', 'grain'],
                       'properties': {'kind': {'type': 'string', 'enum': ['solid', 'paper', 'gradient', 'cloth']},
                                      'colour': HEX, 'colour2': HEX, 'grain': NUM}},
        'picture': {'type': 'object', 'additionalProperties': False,
                    'required': ['x', 'y', 'w', 'h', 'shape', 'filter', 'border_width', 'border_colour', 'fade'],
                    'properties': {**BOX, 'shape': {'type': 'string', 'enum': ['full', 'rect', 'rounded', 'oval', 'arch', 'circle']},
                                   'filter': {'type': 'string', 'enum': ['none', 'grey', 'sepia', 'duotone', 'posterize', 'darken']},
                                   'border_width': NUM, 'border_colour': HEX, 'fade': NUM}},
        'title': {'type': 'object', 'additionalProperties': False,
                  'required': ['x', 'y', 'w', 'h', 'align', 'font', 'bold', 'case', 'colour', 'spacing', 'shadow', 'plate'],
                  'properties': {**BOX, 'align': {'type': 'string', 'enum': ['left', 'centre', 'right']},
                                 'font': {'type': 'string', 'enum': FONTS}, 'bold': {'type': 'boolean'},
                                 'case': {'type': 'string', 'enum': ['upper', 'title']}, 'colour': HEX, 'spacing': NUM,
                                 'shadow': {'type': 'boolean'}, 'plate': HEX}},
        'author': {'type': 'object', 'additionalProperties': False, 'required': ['placement', 'font', 'italic', 'colour', 'size'],
                   'properties': {'placement': {'type': 'string', 'enum': ['above', 'below', 'none']},
                                  'font': {'type': 'string', 'enum': FONTS}, 'italic': {'type': 'boolean'}, 'colour': HEX, 'size': NUM}},
        'label': {'type': 'object', 'additionalProperties': False, 'required': ['show', 'colour'],
                  'properties': {'show': {'type': 'boolean'}, 'colour': HEX}},
        'rules': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False,
                  'required': ['x1', 'y1', 'x2', 'y2', 'width', 'colour'],
                  'properties': {'x1': NUM, 'y1': NUM, 'x2': NUM, 'y2': NUM, 'width': NUM, 'colour': HEX}}},
        'border': {'type': 'object', 'additionalProperties': False, 'required': ['inset', 'width', 'colour', 'double'],
                   'properties': {'inset': NUM, 'width': NUM, 'colour': HEX, 'double': {'type': 'boolean'}}},
    }}
SPEC_DOC = """The design ("spec"), every box in fractions of the 2560x1440 canvas (x, y = top-left corner, w, h = size):
- background: kind solid | paper (with fibres) | gradient (colour to colour2, top to bottom) | cloth (woven book cloth); grain 0..1.
- picture: the main still in a box; shape full (whole canvas, box ignored) | rect | rounded | oval | arch | circle;
  filter none | grey | sepia | duotone (dark background colour to light title colour) | posterize | darken;
  border_width 0..20 px, border_colour; fade 0..1 (the picture's edges fade into the background).
- title: its box; align; font from the list; bold; case upper | title; colour; spacing 0..0.3 (letter spacing, em);
  shadow true for text over a picture; plate: a hex colour drawn as a soft panel behind the title, or "" for none.
- author: placement above | below the title | none; font; italic; colour; size 0.15..0.6 of the title size.
- label: show the small label line under the title block (its text is fixed by the page); its colour.
- rules: 0-4 straight lines (x1, y1, x2, y2 fractions, width px, colour). border: a frame round the canvas
  (inset 0..0.08, width 0..16 px, colour, double)."""
SPEC_FAKE = {'name': 'fake design', 'idea': 'a test',
             'background': {'kind': 'paper', 'colour': '#efe6d2', 'colour2': '#d9cbb0', 'grain': 0.3},
             'picture': {'x': 0.45, 'y': 0.08, 'w': 0.5, 'h': 0.84, 'shape': 'arch', 'filter': 'sepia', 'border_width': 6,
                         'border_colour': '#2b1d12', 'fade': 0},
             'title': {'x': 0.05, 'y': 0.25, 'w': 0.38, 'h': 0.4, 'align': 'left', 'font': 'Didot', 'bold': True, 'case': 'upper',
                       'colour': '#2b1d12', 'spacing': 0.02, 'shadow': False, 'plate': ''},
             'author': {'placement': 'above', 'font': 'Hoefler Text', 'italic': True, 'colour': 'not-a-colour', 'size': 9},
             'label': {'show': True, 'colour': '#8a3b1e'},
             'rules': [{'x1': 0.05, 'y1': 0.7, 'x2': 0.4, 'y2': 0.7, 'width': 3, 'colour': '#8a3b1e'}] * 6,
             'border': {'inset': 0.03, 'width': 4, 'colour': '#2b1d12', 'double': True}}


def norm_spec(sp):
    """Clamp a generated spec into what the page can draw: known enums, valid hex, boxes on the canvas, the bottom-right
    corner (the player's running-time chip) kept free of the title."""
    sp = copy.deepcopy(sp if isinstance(sp, dict) else {})
    hx = lambda v, d: v if isinstance(v, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v) else d
    cl = lambda v, lo, hi, d: min(hi, max(lo, float(v))) if isinstance(v, (int, float)) and not isinstance(v, bool) else d
    en = lambda v, opts, d: v if v in opts else d
    def box(b, d):
        x = cl(b.get('x'), 0, .95, d[0]); y = cl(b.get('y'), 0, .95, d[1])
        return {'x': x, 'y': y, 'w': cl(b.get('w'), .05, 1 - x, d[2]), 'h': cl(b.get('h'), .05, 1 - y, d[3])}
    bg, pi, ti = sp.get('background') or {}, sp.get('picture') or {}, sp.get('title') or {}
    au, la, bo = sp.get('author') or {}, sp.get('label') or {}, sp.get('border') or {}
    out = {'name': str(sp.get('name') or 'new design')[:60], 'idea': str(sp.get('idea') or '')[:300],
           'background': {'kind': en(bg.get('kind'), ['solid', 'paper', 'gradient', 'cloth'], 'solid'),
                          'colour': hx(bg.get('colour'), '#1b1b1e'), 'colour2': hx(bg.get('colour2'), '#000000'),
                          'grain': cl(bg.get('grain'), 0, 1, .2)},
           'picture': {**box(pi, (0, 0, 1, 1)), 'shape': en(pi.get('shape'), ['full', 'rect', 'rounded', 'oval', 'arch', 'circle'], 'full'),
                       'filter': en(pi.get('filter'), ['none', 'grey', 'sepia', 'duotone', 'posterize', 'darken'], 'none'),
                       'border_width': cl(pi.get('border_width'), 0, 20, 0), 'border_colour': hx(pi.get('border_colour'), '#000000'),
                       'fade': cl(pi.get('fade'), 0, 1, 0)},
           'title': {**box(ti, (.05, .55, .6, .3)), 'align': en(ti.get('align'), ['left', 'centre', 'right'], 'left'),
                     'font': en(ti.get('font'), FONTS, 'Big Caslon'), 'bold': bool(ti.get('bold')),
                     'case': en(ti.get('case'), ['upper', 'title'], 'upper'), 'colour': hx(ti.get('colour'), '#f4ecdc'),
                     'spacing': cl(ti.get('spacing'), 0, .3, 0), 'shadow': bool(ti.get('shadow')),
                     'plate': hx(ti.get('plate'), '')},
           'author': {'placement': en(au.get('placement'), ['above', 'below', 'none'], 'above'),
                      'font': en(au.get('font'), FONTS, 'Hoefler Text'), 'italic': bool(au.get('italic', True)),
                      'colour': hx(au.get('colour'), hx(ti.get('colour'), '#f4ecdc')), 'size': cl(au.get('size'), .15, .6, .3)},
           'label': {'show': bool(la.get('show', True)), 'colour': hx(la.get('colour'), '#cccccc')},
           'rules': [{'x1': cl(r.get('x1'), 0, 1, 0), 'y1': cl(r.get('y1'), 0, 1, 0), 'x2': cl(r.get('x2'), 0, 1, 0),
                      'y2': cl(r.get('y2'), 0, 1, 0), 'width': cl(r.get('width'), 1, 20, 2), 'colour': hx(r.get('colour'), '#cccccc')}
                     for r in (sp.get('rules') or [])[:4] if isinstance(r, dict)],
           'border': {'inset': cl(bo.get('inset'), 0, .08, 0), 'width': cl(bo.get('width'), 0, 16, 0),
                      'colour': hx(bo.get('colour'), '#000000'), 'double': bool(bo.get('double'))}}
    t = out['title']   # keep the title out of the bottom-right 22% x 16% (the player's running time)
    if t['x'] + t['w'] > .78 and t['y'] + t['h'] > .84:
        t['h'] = max(.05, .84 - t['y']) if t['y'] < .7 else t['h']
        if t['y'] + t['h'] > .84:
            t['w'] = max(.1, .78 - t['x'])
    return out


SCHEMA['properties']['spec'] = SPEC_SCHEMA
FAKE_RAW['spec'] = SPEC_FAKE

TEMPLATE_DOC = """Templates:
- cinema: full-bleed painting, big spaced serif caps lower left over a dark fall-off
- bigtype: painting tinted to two inks, huge heavy Didone title across the middle
- label: full-colour painting, title on a pasted cream bookseller's ticket top left
- yellowback: chrome-yellow railway-novel board, picture left half, black/red Clarendon type right
- periodical: Victorian weekly masthead band on top, black-ink engraving below
- triptych: three moments side by side, title on a black band across the middle
- playbill: Victorian theatre poster, stacked wood-type title lines in black and red on cream across the top, the picture as a band below
- vignette: the painting fading to black in an oval, the title small and elegant centred at the top
- card: Christmas card chromolithograph, deep green with a thin gilt border, the picture inset, the title in gold script across the lower left
- linocut: the picture cut as a two-ink lino print (black and red on cream), the title in heavy type on a cream band below, left-aligned
- inksketch: the picture as a sepia pen-and-ink drawing with a light colour wash on cream paper, the title in ink top left
- chapbook: an 18th-century street chapbook, rag paper with a border of printer's flowers, the picture as a crude black woodcut on the left, the first title line in red and the rest in black old-style type on the right
- deco: Art Deco travel poster, the picture posterised to four flat tones in a stepped-corner panel with gold zigzag frame lines and a sunburst, wide-spaced futura caps on a solid band along the bottom
- cigcard: Victorian cigarette card, a cream rounded card with a double gilt border on a dark ground, the picture in an oval above, the numbered caption plate below with the title in heavy slab type
- lantern: magic-lantern slide, the picture hand-tinted in a brass-ringed circle on black, the title in Didone type on a paper slide label on the right"""
SETTINGS_DOC = """Settings (numbers):
- title_size 0.5..1.6: title scale, 1.0 = template default
- title_x -0.3..0.3 and title_y -0.3..0.3: title offset as a fraction of the canvas width / height
- still_scale 1.0..2.5: zoom of the main still, 1.0 = fit
- still_x 0..1 and still_y 0..1: which point of the still stays in the middle (0.5 = centred)"""
RULES = """Rules:
- Pick a still with a clear subject that reads at 320 px wide.
- Keep the bottom-right corner free (the player's time stamp).
- title_lines: capitals, 1 to 3 lines, split for balance.
- trio: three different stills.
- spec: the new design; name it in a few words; idea: one sentence on what it borrows from.
- flow_prompt only when no still works: a 16:9 painting with no lettering, in the book's look. Otherwise "".
- why: one sentence."""


def sample(items, n):
    if len(items) <= n:
        return list(items)
    return [items[i * len(items) // n] for i in range(n)]


# Each roll starts from a different craft and layout, so rerolls don't settle on one look.
CRAFTS = ['a Victorian theatre handbill', 'a tea-tin or biscuit-tin label', 'a cigarette or trade card', 'a stained-glass window',
          'a magic-lantern slide', 'a music-hall poster', 'a penny-dreadful cover', 'a broadside ballad sheet',
          'a chromolithographed Christmas almanac', 'an engraved banknote or share certificate', 'a postage stamp',
          'an Arts and Crafts woodcut book page', 'a Japanese-style woodblock print (as Victorians collected them)',
          'a pub or shop fascia painted by a sign-writer', 'an illuminated manuscript page', 'a circus poster',
          'a railway timetable or ticket', 'a valentine or scrap-album card', 'a map with a cartouche', 'a playing card']
LAYOUTS = ['the picture full-bleed with the title in a band across it', 'the picture as a tall shape on the LEFT, the title on the right',
           'the picture filling the top two thirds, the title in the bottom third (left side)', 'the title large across the top, the picture below',
           'the picture centred in a shape with the title split above and below it', 'the title huge over a darkened full-bleed picture',
           'the picture as a circle or oval off-centre, the title wrapped beside it', 'a narrow side band for the title and the picture filling the rest']


def build_prompt(channel, title, author, stills, note, current):
    """The Think prompt. `channel` is the adapter's one-line description ('' for none)."""
    parts = ([f'Channel: {channel}.'] if channel else []) + [
             'Invent a NEW video thumbnail design (2560x1440) for this book: not one of the existing templates below, '
             "but its own layout, from the period craft given below. "
             'Make it bold and readable at 320 px wide: one clear picture, a big title with strong contrast against what '
             'is behind it (at least 4.5:1), nothing important in the bottom-right corner.',
             'Existing templates (do not copy them):\n' + TEMPLATE_DOC.split(':', 1)[1], SPEC_DOC, 'Fonts: ' + ', '.join(FONTS),
             f'This roll: borrow from {random.choice(CRAFTS)}; layout: {random.choice(LAYOUTS)}. Make it unmistakably that, '
             "translated to this book's world and colours.",
             f'Book: {title}', f'Author: {author}']
    if note:
        parts.append(f"Owner's note: {note}")
    if current:
        rolled = [x for x in (current.get('rolled') or []) if isinstance(x, str)][:8]
        if rolled:
            parts.append('Designs already rolled (make something clearly different): ' + '; '.join(rolled))
        cur_settings = {k: v for k, v in current.items() if k not in ('spec', 'rolled')}
        parts.append('Current settings: ' + json.dumps(cur_settings)[:1500])
    parts += ['Stills (relpaths):\n' + '\n'.join(stills), SETTINGS_DOC, RULES]
    return '\n\n'.join(parts)


def normalise(raw, stills):
    t = 'custom'
    still = raw.get('still') if raw.get('still') in stills else stills[0]
    trio = [x for x in (raw.get('trio') or []) if x in stills][:3]
    for s in stills:
        if len(trio) >= 3:
            break
        if s not in trio:
            trio.append(s)
    while len(trio) < 3:  # fewer than 3 stills: repeat
        trio.append(trio[len(trio) % len(trio)] if trio else still)
    lines = [str(x) for x in (raw.get('title_lines') or []) if str(x).strip()][:3] or ['UNTITLED']
    rs, settings = raw.get('settings') or {}, {}
    for k, (lo, hi) in RANGES.items():
        try:
            v = float(rs.get(k, MID[k]))
        except (TypeError, ValueError):
            v = MID[k]
        settings[k] = min(hi, max(lo, v))
    settings.update(title_size=1.0, title_x=0, title_y=0)   # a generated design's title box sets size and place itself
    return {'template': t, 'spec': norm_spec(raw.get('spec')), 'still': still, 'trio': trio, 'title_lines': lines, 'author': str(raw.get('author') or ''),
            'settings': settings, 'why': str(raw.get('why') or ''), 'flow_prompt': str(raw.get('flow_prompt') or '')}


# ---------- the Anthropic API brain ----------

def api_key(env_file=None):
    """ANTHROPIC_API_KEY from the environment, else from the .env file the adapter names."""
    k = os.environ.get('ANTHROPIC_API_KEY')
    if k:
        return k
    if env_file and os.path.isfile(env_file):
        with open(env_file) as f:
            for line in f.read().splitlines():
                name, _, val = line.partition('=')
                if name.strip() == 'ANTHROPIC_API_KEY':
                    return val.strip().strip('"\'')
    raise RuntimeError('no ANTHROPIC_API_KEY in the environment or the .env file')


def small_jpeg_b64(p):
    from PIL import Image
    im = Image.open(p).convert('RGB')
    im.thumbnail((512, 512))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=80)
    return base64.b64encode(buf.getvalue()).decode()


def think_api(backend, d, prompt, stills, schema=None, context='', env_file=None):
    """Ask Haiku or Sonnet: up to 12 of the book's images (relpaths under `d`), the book's context text, the prompt.

    Returns (the answer matching `schema`, the cost in USD).
    """
    import anthropic
    content = []
    for s in sample(stills, 12):
        content.append({'type': 'text', 'text': f'still: {s}'})
        content.append({'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg', 'data': small_jpeg_b64(d / s)}})
    if context:
        content.append({'type': 'text', 'text': context[:6000]})
    content.append({'type': 'text', 'text': prompt})
    msgs = [{'role': 'user', 'content': content}]
    client = anthropic.Anthropic(api_key=api_key(env_file))
    fmt = {'type': 'json_schema', 'schema': schema or SCHEMA}
    if backend == 'haiku':
        r = client.messages.create(model=MODELS['haiku'], max_tokens=4000, messages=msgs,
                                   output_config={'format': fmt, 'effort': 'low'})
        price = (0.10, 0.50)
    else:
        r = client.beta.messages.create(model=MODELS['sonnet'], max_tokens=8000, messages=msgs,
                                        betas=['server-side-fallback-2026-07-01'], fallbacks='default',
                                        output_config={'format': fmt, 'effort': 'medium'})
        price = (2.00, 10.00)
    if r.stop_reason == 'refusal':
        raise RuntimeError(f'{backend} refused')
    text = next(b.text for b in r.content if b.type == 'text')
    cost = (r.usage.input_tokens * price[0] + r.usage.output_tokens * price[1]) / 1e6
    return json.loads(text), round(cost, 5)


def api_think(adapter, b):
    """POST /api/think: a new design for one book. Fake brain (env FAKE_BRAIN=1) first, then the adapter, then the core."""
    slug = b.get('book')
    d = adapter.book_dir(slug)
    ids = [x['id'] for x in (adapter.caps().get('brains') or [])]
    backend = b.get('backend') or (ids[0] if ids else '')
    if backend not in ids:
        raise HttpError(400, 'bad backend')
    entry = next((x for x in adapter.books() if x['slug'] == slug), None)
    stills = list(entry['stills']) if entry else []
    if not stills:
        raise HttpError(400, 'book has no stills')
    prompt = build_prompt(adapter.describe(), entry['title'], entry['author'], stills, b.get('note'), b.get('current'))
    t0, res = time.time(), {'backend': backend}
    try:
        if env('FAKE_BRAIN') == '1':
            raw = FAKE_RAW
        else:
            raw = None
            try:
                raw = adapter.think(backend, slug, prompt, stills, SCHEMA)
            except Fallback as f:
                res['fallback_from'], backend = backend, f.to
                res['backend'] = backend
            if raw is None:
                raw, res['cost_usd'] = think_api(backend, d, prompt, stills, SCHEMA, adapter.book_context(slug), adapter.env_file())
        res['result'] = normalise(raw, stills)
    except HttpError:
        raise
    except Exception as e:
        raise HttpError(502, f'{type(e).__name__}: {e}')
    res['seconds'] = round(time.time() - t0, 1)
    return res
