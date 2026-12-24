#!/usr/bin/env python3
"""Assign permanent IDs to new published blog headings without changing old IDs."""

import argparse
import json
from pathlib import Path

from build_blog import article_anchor_history, stamp_article_anchors


def sync(root, legacy=False):
    updated = []
    for path in sorted((root / 'content/blog').glob('*.json')):
        original = json.loads(path.read_text(encoding='utf-8'))
        if original.get('published') is not True:
            continue
        before = json.dumps(original, ensure_ascii=False, sort_keys=True)
        stamp_article_anchors(original, legacy=legacy, history=None if legacy else
                              lambda: article_anchor_history(root, path, original["slug"]))
        translation = original.get('translation')
        if translation and translation.get('published') is True:
            language = "ru" if original.get("language", "en") == "en" else "en"
            slug = translation.get("slug") or original["slug"] + "-" + language
            translated = dict(translation, slug=slug)
            stamp_article_anchors(translated, legacy=legacy, history=None if legacy else
                                  lambda: article_anchor_history(root, path, slug))
            for field in ("body", "sections"):
                if field in translated:
                    translation[field] = translated[field]
        if json.dumps(original, ensure_ascii=False, sort_keys=True) != before:
            path.write_text(json.dumps(original, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            updated.append(path)
    return updated


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--legacy', action='store_true', help='One-time migration of existing sequential links')
    args = parser.parse_args()
    for path in sync(Path(__file__).resolve().parents[1], args.legacy):
        print(f'Assigned anchors in {path.name}')
