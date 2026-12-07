"""python -m thumbstudio --books DIR [--port N]"""
import argparse

from .adapters import FolderAdapter
from .server import serve


def main():
    ap = argparse.ArgumentParser(prog='thumbstudio', description='Local thumbnail editor for a folder of books.')
    ap.add_argument('--books', required=True, help='folder with one sub-folder per book (each with a book.json)')
    ap.add_argument('--port', type=int, default=8787)
    ap.add_argument('--host', default='127.0.0.1')
    a = ap.parse_args()
    serve(FolderAdapter(a.books), port=a.port, host=a.host)


if __name__ == '__main__':
    main()
