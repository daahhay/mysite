#!/usr/bin/env python3
"""Build a test-only website using real templates and stable synthetic content."""

from pathlib import Path
import shutil
import tempfile

from build_blog import build


ROOT = Path(__file__).resolve().parents[1]
ASSET_DIRECTORIES = ('blog', 'calculators', 'drugs', 'evidence', 'fonts', 'Pics', 'media', 'scripts')
ASSET_SUFFIXES = {'.html', '.css', '.js', '.svg', '.ico', '.png', '.webmanifest'}


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='website-test-source-') as temporary:
        root = Path(temporary)
        for directory in ASSET_DIRECTORIES:
            (root / directory).symlink_to(ROOT / directory, target_is_directory=True)
        for file in ROOT.iterdir():
            if file.is_file() and (file.suffix in ASSET_SUFFIXES or file.name in ('CNAME', 'robots.txt')):
                (root / file.name).symlink_to(file)
        shutil.copytree(ROOT / 'tests/fixtures/content', root / 'content')
        build(root, ROOT / '_test_site')
