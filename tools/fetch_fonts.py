"""Download the open (SIL OFL) fallback fonts the templates use when the macOS faces are missing.

    python tools/fetch_fonts.py

Fetches from the google/fonts repository on GitHub into thumbstudio/web/fonts/ (gitignored). Needs network access.
NOT TESTED: written without network access, so the URLs below follow the repository's layout from memory.
If one 404s, find the file under https://github.com/google/fonts/tree/main/ofl/<family> and fix its entry.
"""
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RAW = 'https://github.com/google/fonts/raw/main/ofl/'
OUT = Path(__file__).resolve().parent.parent / 'thumbstudio' / 'web' / 'fonts'

# (repo folder, file name in the repo, name written locally: what web/fonts.css expects)
FILES = [
    ('librecaslontext', 'LibreCaslonText[wght].ttf', 'LibreCaslonText.ttf'),
    ('librecaslontext', 'LibreCaslonText-Italic[wght].ttf', 'LibreCaslonText-Italic.ttf'),
    ('playfairdisplay', 'PlayfairDisplay[wght].ttf', 'PlayfairDisplay.ttf'),
    ('playfairdisplay', 'PlayfairDisplay-Italic[wght].ttf', 'PlayfairDisplay-Italic.ttf'),
    ('bodonimoda', 'BodoniModa[opsz,wght].ttf', 'BodoniModa.ttf'),
    ('bodonimoda', 'BodoniModa-Italic[opsz,wght].ttf', 'BodoniModa-Italic.ttf'),
    ('zillaslab', 'ZillaSlab-Regular.ttf', 'ZillaSlab-Regular.ttf'),
    ('zillaslab', 'ZillaSlab-Bold.ttf', 'ZillaSlab-Bold.ttf'),
    ('zillaslab', 'ZillaSlab-Italic.ttf', 'ZillaSlab-Italic.ttf'),
    ('zillaslab', 'ZillaSlab-BoldItalic.ttf', 'ZillaSlab-BoldItalic.ttf'),
    ('cinzel', 'Cinzel[wght].ttf', 'Cinzel.ttf'),
    ('ebgaramond', 'EBGaramond[wght].ttf', 'EBGaramond.ttf'),
    ('ebgaramond', 'EBGaramond-Italic[wght].ttf', 'EBGaramond-Italic.ttf'),
    ('pinyonscript', 'PinyonScript-Regular.ttf', 'PinyonScript-Regular.ttf'),
    ('sortsmillgoudy', 'SortsMillGoudy-Regular.ttf', 'SortsMillGoudy-Regular.ttf'),
    ('sortsmillgoudy', 'SortsMillGoudy-Italic.ttf', 'SortsMillGoudy-Italic.ttf'),
    ('librebaskerville', 'LibreBaskerville[wght].ttf', 'LibreBaskerville.ttf'),
    ('librebaskerville', 'LibreBaskerville-Italic[wght].ttf', 'LibreBaskerville-Italic.ttf'),
    ('cormorant', 'Cormorant[wght].ttf', 'Cormorant.ttf'),
    ('cormorant', 'Cormorant-Italic[wght].ttf', 'Cormorant-Italic.ttf'),
    ('jost', 'Jost[wght].ttf', 'Jost.ttf'),
    ('jost', 'Jost-Italic[wght].ttf', 'Jost-Italic.ttf'),
    ('arvo', 'Arvo-Regular.ttf', 'Arvo-Regular.ttf'),
    ('arvo', 'Arvo-Bold.ttf', 'Arvo-Bold.ttf'),
    ('arvo', 'Arvo-Italic.ttf', 'Arvo-Italic.ttf'),
    ('arvo', 'Arvo-BoldItalic.ttf', 'Arvo-BoldItalic.ttf'),
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    failed = 0
    for folder, remote, local in FILES:
        dest = OUT / local
        if dest.is_file() and dest.stat().st_size > 1000:
            print('have', local)
            continue
        url = RAW + folder + '/' + urllib.parse.quote(remote, safe='')
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                dest.write_bytes(r.read())
            print('got ', local)
        except (urllib.error.URLError, OSError) as e:
            failed += 1
            print('FAIL', local, e)
    print(f'{len(FILES) - failed} of {len(FILES)} fonts in {OUT}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
