# ThumbStudio

A local editor for book thumbnails. Pick a book, pick one of 16 canvas templates (or let a model design a new one),
drag the picture and the title where you want them, and save a 2560x1440 JPEG under 2 MB.

- One page, plain JavaScript on a canvas, served by a small standard-library Python server on `127.0.0.1`.
- 16 templates: cinema, bigtype, label, yellowback, periodical, triptych, playbill, vignette, card, linocut, inksketch,
  frame (a painted binding plate with a window), chapbook, deco, cigcard, lantern. Plus `custom`, which draws any design
  written in a small layout language.
- The library of books is plugged in through an **adapter**. The bundled `FolderAdapter` reads a plain folder.

## Quick start

```
pip install pillow
python -m thumbstudio --books examples/books          # http://127.0.0.1:8787
```

Optional:

- `pip install numpy scipy` (extra `frames`): window detection for the frame template.
- `pip install anthropic` (extra `brain`) and set `ANTHROPIC_API_KEY`: the "Think for me" button asks Haiku or Sonnet
  to design a new template for the book. Without the package the button is hidden.

`python -m thumbstudio --books DIR [--port N] [--host H]`. Run `python tools/make_example.py` to redraw the example book.

### A books folder

```
books/
  the-lighthouse/
    book.json          {"title": "The Lighthouse", "author": "A. N. Author", "notes": "optional, shown to the brain"}
    stills/            the pictures (png / jpg), any depth
    art/               more pictures (optional)
    frames/            binding plates for the frame template (optional, png, with one flat black window)
    thumbs/            written by Save (a jpg and a json with the settings)
    thumbnail.jpg      the current live thumbnail, for the book picker (optional; else the newest saved one)
  .templates/          templates you keep (made on first use)
```

A book needs a `book.json` and at least one picture to be listed.

## The editor

- **Pictures.** Drag a picture on the canvas to move it inside its frame, scroll over it to zoom, double-click to reset.
  The triptych has three slots, each moves on its own. "Choose picture" opens the book's pictures.
- **Title.** Drag the title, scroll over it to resize, arrow keys nudge (Shift for a bigger step).
- **Design.** Template picker and gallery (live mini-renders of every template for this book), colours (ground, accent,
  text, presets, random colours that keep the contrast readable), picture tone.
- **Type.** Title and author font, shadow (own / none / soft / hard), outline.
- **Think for me.** Asks a model for a new design for this book; Keep as template stores it for every book.
- **Undo / redo** with Cmd/Ctrl-Z and Cmd/Ctrl-Shift-Z; the current look of each book is kept as a draft in the browser.
- **Save JPG** (Cmd/Ctrl-S) writes to the book's save folder; the Saved strip reopens a saved design.
- Phone-size previews and a "Show safe areas" overlay (edge margin and the player's time chip).

## The adapter interface

An adapter tells the studio where the books are. Subclass `thumbstudio.Adapter`, implement three methods, and call `serve`.

```python
from pathlib import Path
import thumbstudio
from thumbstudio import Adapter, HttpError


class MyAdapter(Adapter):
    root = Path('/data/covers')

    def books(self):
        return [{'slug': d.name, 'title': d.name.title(), 'author': '',
                 'stills': sorted(p.relative_to(d).as_posix() for p in (d / 'img').glob('*.png')),
                 'thumb': None, 'frames': []}
                for d in sorted(self.root.iterdir()) if (d / 'img').is_dir()]

    def book_dir(self, slug):
        d = self.root / slug
        if not slug or '/' in slug or slug.startswith('.') or not d.is_dir():
            raise HttpError(404, 'no such book')
        return d

    def save_dir(self, slug):
        return self.book_dir(slug) / 'out'


thumbstudio.serve(MyAdapter(), port=8787)
```

Required:

| method | returns |
| --- | --- |
| `books()` | `[{slug, title, author, stills: [rel paths], thumb: rel path or None, frames: [rel paths]}]`; paths are relative to the book folder |
| `book_dir(slug)` | the book's folder (a `Path`); raise `HttpError(404)` for an unknown slug (`thumbstudio.adapter.check_slug` validates the slug) |
| `save_dir(slug)` | the folder inside `book_dir(slug)` where Save writes |

Optional (defaults in `thumbstudio/adapter.py`):

| method | purpose |
| --- | --- |
| `caps()` | the dict sent as `/api/caps`, see below |
| `routes()` | extra endpoints: `{'GET': {path: fn(query)}, 'POST': {path: fn(body)}}`. A function returns JSON-able data, or `(bytes, content_type)` for a binary reply; raise `HttpError` for a status |
| `describe()` | one line about your channel or series, put in front of the brain's prompt |
| `book_context(slug)` | extra text about the book (notes, a state file) shown to the brain |
| `think(backend, slug, prompt, stills, schema)` | answer the Think prompt yourself with a dict that matches `schema`; return `None` to use the core brains |
| `templates_dir()` | where kept templates go |

Small extensions beyond that list:

- `Fallback(to)` (raise it from `think()`): your backend failed, let core brain `to` answer; the page says it fell back.
- `env_file()`: a `.env` file that may hold `ANTHROPIC_API_KEY` (the environment variable wins).
- A route may return `(bytes, content_type)` instead of JSON.

### Feature caps

`caps()` returns `{name, brains, features, defaults}`:

- `name`: the window title.
- `brains`: `[{id, label}]` for the Think picker. The core offers `haiku` and `sonnet` when `anthropic` is installed.
  Empty: no Think control.
- `features`: `{feature: label}`. Each feature that is present shows its control, labelled with your text; the rest stay hidden.
  - `art`: a prompt box and Generate button in the picture dialog, and the list of takes to pick from.
  - `newstill`: a button that asks a brain for new picture prompts.
  - `enhance`: a button that sends a saved thumbnail to be relit.
  - `publish`: a button that publishes a saved thumbnail (asks `POST /api/youtube`, then confirms), and a line with `/api/video`.
  - `seal`: a seal overlay section (`GET /seal.png?where=...&ink=...&disc=...`).
  - `frame_new`: a button that makes new frame plates.
  Your adapter implements the endpoints behind these through `routes()`; the page calls
  `/api/flow/start`, `/api/flow/status`, `/api/flow/pick`, `/api/flow/dismiss`, `/api/newstill`, `/api/frame/new`,
  `/api/youtube` and `/api/video`. The `FolderAdapter` offers none of them.
- `defaults`: `{label, kicker}`: the small label line some templates print, and the periodical top line.

Env flags: `THUMBSTUDIO_FAKE_BRAIN=1` (a canned brain answer, for tests) and `THUMBSTUDIO_REVEAL_DRY=1` (the "Show in Finder"
command is returned, not run). The older `STUDIO_FAKE_BRAIN` / `STUDIO_REVEAL_DRY` names work too.

## Fonts

The templates ask for macOS system faces first (Big Caslon, Didot, Bodoni 72, Superclarendon, Copperplate, Hoefler Text,
Snell Roundhand, Iowan Old Style, Baskerville, Cochin, Futura, Rockwell). On a Mac those win and nothing else is needed.
Elsewhere each falls back to an open (SIL OFL) family:

| macOS face | fallback |
| --- | --- |
| Big Caslon | Libre Caslon Text |
| Didot | Playfair Display |
| Bodoni 72 | Bodoni Moda |
| Superclarendon | Zilla Slab |
| Copperplate | Cinzel |
| Hoefler Text | EB Garamond |
| Snell Roundhand | Pinyon Script |
| Iowan Old Style | Sorts Mill Goudy |
| Baskerville | Libre Baskerville |
| Cochin | Cormorant |
| Futura | Jost |
| Rockwell | Arvo |

`python tools/fetch_fonts.py` downloads them from the google/fonts repository on GitHub into `thumbstudio/web/fonts/`
(gitignored); `thumbstudio/web/fonts.css` declares them. **The fetch script is untested**: it was written without network
access. Until fonts are fetched the server sends an empty stylesheet, so nothing breaks.

## Tests

```
python tests/test_core.py
```

Starts the server on a temporary copy of the example books and checks the API, then the page in headless Chrome
(Playwright, `channel='chrome'`): all 16 templates draw, the adapter-only controls are hidden, a drag moves a picture,
no console errors.

## License

MIT, see `LICENSE`.
