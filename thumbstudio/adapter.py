"""The adapter interface: everything a particular library of books has to say to the studio.

Subclass `Adapter`, implement `books()`, `book_dir()` and `save_dir()`, and hand it to `thumbstudio.serve()`.
Everything else is optional and has a default.
"""
import os
import re
from pathlib import Path


class HttpError(Exception):
    """Raise from an adapter or a route: the server answers with this status and {"error": msg}."""

    def __init__(self, code, msg=''):
        super().__init__(msg)
        self.code, self.msg = code, msg


class Fallback(Exception):
    """Raise from `Adapter.think()` to say: this backend failed, use the core brain `to` instead.

    The reply then carries `fallback_from` (the backend that failed) so the page can say so.
    """

    def __init__(self, to='haiku'):
        super().__init__(f'fall back to {to}')
        self.to = to


def env(name):
    """An env flag: THUMBSTUDIO_<name>, or the older STUDIO_<name>."""
    return os.environ.get('THUMBSTUDIO_' + name) or os.environ.get('STUDIO_' + name)


def check_slug(slug):
    """A book id is one plain path segment: letters, digits, dot, dash, underscore, never a leading dot."""
    if not slug or not isinstance(slug, str) or not re.fullmatch(r'[A-Za-z0-9._-]+', slug) or slug.startswith('.'):
        raise HttpError(404, 'no such book')
    return slug


def resolve_in(d, rel):
    """`rel` inside the folder `d`, or a 403."""
    p = (d / rel).resolve()
    if d.resolve() not in p.parents:
        raise HttpError(403, 'outside book')
    return p


class Adapter:
    # ---- required ----

    def books(self):
        """[{slug, title, author, stills: [rel paths], thumb: rel path or None, frames: [rel paths]}]

        Every path is relative to `book_dir(slug)`. `thumb` is the book's current live thumbnail, for the picker.
        """
        raise NotImplementedError

    def book_dir(self, slug):
        """The folder of one book (a Path). Raise HttpError(404) for an unknown slug; use `check_slug` first."""
        raise NotImplementedError

    def save_dir(self, slug):
        """The folder, inside `book_dir(slug)`, where the Save button writes its jpg and json."""
        raise NotImplementedError

    # ---- optional ----

    def caps(self):
        """What this adapter can do, sent as /api/caps. The page hides every control whose feature is absent.

        name:      the window title
        brains:    [{id, label}] for the "Think" picker (none: no Think control)
        features:  {feature: label}, any of art, newstill, enhance, publish, seal, frame_new (absent: control hidden)
        defaults:  {label, kicker} the small label line and the periodical top line the templates print
        """
        from . import brains
        return {'name': 'ThumbStudio', 'brains': brains.core_brains(), 'features': {},
                'defaults': {'label': 'COMPLETE EDITION', 'kicker': ''}}

    def routes(self):
        """Extra endpoints: {'GET': {path: fn(query)}, 'POST': {path: fn(body)}}.

        `query` is urllib's parse_qs dict, `body` the decoded JSON. A function returns JSON-able data, or a
        `(bytes, content_type)` tuple for a binary reply. Raise HttpError for an error status.
        """
        return {}

    def describe(self):
        """One line on the channel / series, put in front of the brain's prompt. '' for none."""
        return ''

    def book_context(self, slug):
        """Extra text about the book (notes, a state file...) shown to the brain. '' for none."""
        return ''

    def think(self, backend, slug, prompt, stills, schema):
        """Answer the Think prompt yourself: return the dict that matches `schema`.

        Return None to use the core brains (Anthropic API). Raise `Fallback(to)` when your backend failed and a
        core one should answer instead.
        """
        return None

    def templates_dir(self):
        """Where kept templates (the "Keep as template" button) are written."""
        return Path.home() / '.thumbstudio' / 'templates'

    def env_file(self):
        """A .env file that may hold ANTHROPIC_API_KEY, or None. The environment variable wins."""
        return None
