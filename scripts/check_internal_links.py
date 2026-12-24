#!/usr/bin/env python3
"""Check local page, asset and section destinations in the generated site."""

import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ORIGIN = 'https://tamerlanerdniev.ru'
HOSTS = {'tamerlanerdniev.ru', 'www.tamerlanerdniev.ru'}


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.links = []
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag == 'a' and attrs.get('name'):
            self.ids.add(attrs['name'])
        for key in ('href', 'src', 'poster'):
            if attrs.get(key):
                self.links.append((self.getpos()[0], attrs[key]))
        if attrs.get('srcset'):
            for candidate in attrs['srcset'].split(','):
                fields = candidate.strip().split()
                if fields:
                    self.links.append((self.getpos()[0], fields[0]))


def documents(root):
    for path in sorted(root.rglob('*.html')):
        yield path, Document(path.read_text(encoding='utf-8'))
    # Paginated evidence tables are also delivered as HTML fragments in JSON.
    for path in sorted(root.glob('evidence/**/search-index.json')):
        for identifier, record in json.loads(path.read_text(encoding='utf-8')).items():
            for field in ('row', 'guideline_row', 'details'):
                if record.get(field):
                    yield path, Document(record[field])


def route(root, path):
    target = root / unquote(path).lstrip('/')
    if target.is_dir():
        target = target / 'index.html'
    return target


def check(root):
    root = root.resolve()
    parsed = list(documents(root))
    id_cache = {path: doc.ids for path, doc in parsed if path.suffix == '.html'}
    issues = set()
    count = 0
    for source, doc in parsed:
        relative = source.relative_to(root).as_posix()
        base = ORIGIN + '/' + relative
        if relative.endswith('/index.html') or relative == 'index.html':
            base = ORIGIN + '/' + relative.removesuffix('index.html')
        for line, url in doc.links:
            target_url = urlsplit(urljoin(base, url))
            if target_url.scheme not in ('http', 'https') or target_url.hostname not in HOSTS:
                continue
            count += 1
            target = route(root, target_url.path)
            fragment = unquote(target_url.fragment)
            if not target.is_file() or root not in target.resolve().parents:
                issues.add(f'{relative}:{line}: missing destination {url}')
            elif fragment and target.suffix == '.html' and not fragment.startswith(':~:text='):
                if target not in id_cache:
                    id_cache[target] = Document(target.read_text(encoding='utf-8')).ids
                if fragment not in id_cache[target]:
                    issues.add(f'{relative}:{line}: missing fragment {url}')
    return count, sorted(issues)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path, default=Path('_site'), nargs='?')
    args = parser.parse_args()
    if not (args.site / 'index.html').is_file():
        parser.error('Build the website before checking internal links')
    count, issues = check(args.site)
    for issue in issues:
        print(issue)
    print(f'Checked {count} internal links and assets. {len(issues)} broken destinations.')
    raise SystemExit(bool(issues))
