"""The folder adapter: a plain folder of books, no channel, no publishing.

    books/
      the-lighthouse/
        book.json        {"title": "The Lighthouse", "author": "A. N. Author", "notes": "optional text for the brain"}
        stills/          the pictures (png, jpg), any depth
        art/             more pictures (optional)
        frames/          binding plates for the frame template (optional, png)
        thumbs/          written by Save
      .templates/        kept templates (made on first use)
"""
import json
from pathlib import Path

from ..adapter import Adapter, HttpError, check_slug

EXTS = {'.png', '.jpg', '.jpeg'}
STILL_DIRS = ['stills', 'art']
THUMB_NAMES = ['thumbnail.jpg', 'thumbnail.png', 'thumb.jpg', 'thumb.png']


class FolderAdapter(Adapter):
    def __init__(self, books_root):
        self.root = Path(books_root).resolve()

    # ---- required ----

    def book_dir(self, slug):
        check_slug(slug)
        d = self.root / slug
        if not (d / 'book.json').is_file():
            raise HttpError(404, 'no such book')
        return d

    def save_dir(self, slug):
        return self.book_dir(slug) / 'thumbs'

    def books(self):
        out = []
        for d in sorted(self.root.iterdir()) if self.root.is_dir() else []:
            if not d.is_dir() or d.name.startswith('.') or not (d / 'book.json').is_file():
                continue
            stills = self._stills(d)
            if not stills:
                continue
            meta = self._meta(d)
            title = str(meta.get('title') or d.name.replace('-', ' ').title())
            out.append({'slug': d.name, 'title': title, 'author': str(meta.get('author') or ''), 'stills': stills,
                        'thumb': self._thumb(d), 'frames': self._frames(d)})
        return out

    # ---- optional ----

    def caps(self):
        c = super().caps()
        c['name'] = 'ThumbStudio'
        return c

    def book_context(self, slug):
        return str(self._meta(self.book_dir(slug)).get('notes') or '')

    def templates_dir(self):
        return self.root / '.templates'

    # ---- helpers ----

    @staticmethod
    def _meta(d):
        try:
            m = json.loads((d / 'book.json').read_text())
            return m if isinstance(m, dict) else {}
        except ValueError:
            return {}

    @staticmethod
    def _stills(d):
        out = []
        for sub in STILL_DIRS:
            root = d / sub
            if root.is_dir():
                out += [p.relative_to(d).as_posix() for p in root.rglob('*') if p.is_file() and p.suffix.lower() in EXTS]
        return sorted(set(out))

    @staticmethod
    def _frames(d):
        fr = d / 'frames'
        return sorted(p.relative_to(d).as_posix() for p in fr.glob('*.png')) if fr.is_dir() else []

    @staticmethod
    def _thumb(d):
        """The book's live thumbnail: thumbnail.jpg (or .png) in its folder, else the newest saved jpg."""
        for n in THUMB_NAMES:
            if (d / n).is_file():
                return n
        saved = sorted((d / 'thumbs').glob('*.jpg'), key=lambda p: p.stat().st_mtime) if (d / 'thumbs').is_dir() else []
        return saved[-1].relative_to(d).as_posix() if saved else None
