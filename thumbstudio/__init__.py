"""ThumbStudio: a local editor for book thumbnails. `thumbstudio.serve(adapter)` starts it."""
from .adapter import Adapter, Fallback, HttpError
from .adapters import FolderAdapter
from .server import serve

__all__ = ['Adapter', 'FolderAdapter', 'Fallback', 'HttpError', 'serve']
__version__ = '0.1.0'
