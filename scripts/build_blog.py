#!/usr/bin/env python3
"""Build static blog documents for GitHub Pages. No runtime service or dependencies."""
import argparse
import hashlib
import html
from html.parser import HTMLParser
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
from datetime import date
from urllib.parse import urlsplit, parse_qs, urlencode, unquote, quote

ORIGIN = 'https://tamerlanerdniev.ru'
ANCHOR_ID = re.compile(r'(?:section-[1-9][0-9]*|heading-[a-z0-9]+(?:-[a-z0-9]+)*)')
ANCHOR_MARKER = re.compile(r'\[\[anchor:([^\]]+)\]\]')
CONTENTS_HEADINGS = ('h1', 'h2', 'h3')
ARTICLE_HEADINGS = (*CONTENTS_HEADINGS, 'h4')


def esc(value):
    return html.escape(str(value or ''), quote=True)


def safe_url(value, media=False):
    value = str(value or '').strip()
    if not value or re.search(r'[\x00-\x20\\]', value):
        return ''
    parsed = urlsplit(value)
    if parsed.scheme in (('https',) if media else ('https', 'http')) and parsed.hostname and not parsed.username:
        return value
    if not media and parsed.scheme == 'mailto':
        return value
    if value.startswith('/') and not value.startswith('//') and '..' not in parsed.path.split('/'):
        return value
    if not media and value.startswith('#'):
        return value
    return ''


class ArticleHTML(HTMLParser):
    """Render only a small, safe formatting vocabulary from the visual editor."""
    allowed = set('p br span strong b em i u s del h1 h2 h3 h4 ul ol li blockquote a img hr figure figcaption pre code table thead tbody tr th td sup sub'.split())
    void = {'br', 'img', 'hr'}
    blocked = {'script', 'style', 'iframe', 'object', 'svg', 'math', 'template'}

    def __init__(self, heading_ids=None):
        super().__init__(convert_charrefs=True)
        self.heading_ids = heading_ids
        self.heading_tags = ARTICLE_HEADINGS if heading_ids is not None else CONTENTS_HEADINGS
        self.parts, self.stack, self.toc, self.words = [], [], [], []
        self.suppressed = []
        self.heading = None

    def handle_starttag(self, tag, attrs):
        if self.suppressed:
            if tag in self.blocked:
                self.suppressed.append(tag)
            return
        if tag in self.blocked:
            self.suppressed.append(tag)
            return
        if tag not in self.allowed:
            return
        attrs = dict(attrs)
        rendered = ''
        if tag == 'span':
            # Only retain an explicit HEX foreground color from rich HTML.
            for declaration in (attrs.get('style') or '').split(';'):
                match = re.fullmatch(r'\s*color\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\s*', declaration, re.I)
                if match:
                    rendered = f' style="color:{match[1]}"'
        elif tag == 'a':
            url = safe_url(attrs.get('href'))
            if url:
                rendered = f' href="{esc(url)}"'
        elif tag == 'img':
            url = safe_url(attrs.get('src'), media=True)
            if not url:
                return
            rendered = f' src="{esc(url)}" alt="{esc(attrs.get("alt"))}" loading="lazy" decoding="async"'
        elif tag in self.heading_tags:
            heading_id = self.heading_ids[len(self.toc)] if self.heading_ids is not None else f'section-{len(self.toc) + 1}'
            self.toc.append([heading_id, '', int(tag[1])])
            self.heading = len(self.toc) - 1
            rendered = f' id="{heading_id}"'
        if tag == 'table':
            self.parts.append('<div class="table-wrap">')
        self.parts.append(f'<{tag}{rendered}>')
        if tag not in self.void:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.void:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.suppressed:
            if tag == self.suppressed[-1]:
                self.suppressed.pop()
            return
        if tag not in self.stack:
            return
        while self.stack:
            current = self.stack.pop()
            self.parts.append(f'</{current}>')
            if current == 'table':
                self.parts.append('</div>')
            if current in self.heading_tags:
                self.heading = None
            if current == tag:
                break

    def handle_data(self, data):
        if self.suppressed:
            return
        if self.heading_ids is not None and self.heading is not None:
            data = ANCHOR_MARKER.sub('', data)
        # The hosted editor preserves plain-text color runs on subsequent edits.
        pattern = r'\[color=(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\](.*?)\[/color\]'
        start = 0
        for match in re.finditer(pattern, data, re.DOTALL):
            self.parts.append(esc(data[start:match.start()]))
            self.parts.append(f'<span style="color:{match[1]}">{esc(match[2])}</span>')
            start = match.end()
        self.parts.append(esc(data[start:]))
        data = re.sub(pattern, lambda match: match[2], data, flags=re.DOTALL)
        self.words.extend(data.split())
        if self.heading is not None:
            self.toc[self.heading][1] += data

    def finish(self):
        self.close()
        while self.stack:
            self.handle_endtag(self.stack[-1])
        return ''.join(self.parts)


class HeadingScanner(HTMLParser):
    """Locate headings without rewriting the surrounding CMS HTML."""

    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.source = source
        self.offsets = [0]
        for line in source.splitlines(keepends=True):
            self.offsets.append(self.offsets[-1] + len(line))
        self.headings = []
        self.current = None
        self.suppressed = []
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag in ArticleHTML.blocked:
            self.suppressed.append(tag)
        elif not self.suppressed and tag in ARTICLE_HEADINGS:
            line, column = self.getpos()
            start = self.offsets[line - 1] + column + len(self.get_starttag_text())
            self.current = {'offset': start, 'text': '', 'markers': [], 'body': '', 'level': int(tag[1])}
            self.headings.append(self.current)

    def handle_endtag(self, tag):
        if self.suppressed:
            if tag == self.suppressed[-1]:
                self.suppressed.pop()
        elif tag in ARTICLE_HEADINGS:
            self.current = None

    def handle_data(self, data):
        if self.suppressed:
            return
        if self.current is not None:
            self.current['text'] += data
            self.current['markers'].extend(ANCHOR_MARKER.findall(data))
        elif self.headings:
            self.headings[-1]['body'] += data


def heading_key(value):
    return ' '.join(ANCHOR_MARKER.sub('', value).casefold().split())


def stamp_article_anchors(post, legacy=False, previous=(), used=None, history=None, records=False):
    """Persist an ID in each heading, and preserve the original ordinal at migration.

    Markers are plain CMS-preserved text. The renderer removes them from the
    visible heading and uses their immutable value as the HTML id.
    """
    fields = []
    headings = []

    def scan(container, key):
        source = str(container.get(key) or '')
        found = HeadingScanner(source).headings
        for heading in found:
            markers = ANCHOR_MARKER.findall(heading['text'])
            if markers != heading['markers']:
                raise ValueError('Keep each permanent heading marker together when editing')
            if len(markers) > 1:
                raise ValueError('A heading contains multiple permanent anchor markers')
            heading['anchor'] = markers[0] if markers else ''
        fields.append((container, key, source, found))
        headings.extend(found)

    scan(post, 'body')
    section_titles = []
    for section in post.get('sections') or []:
        if section.get('title'):
            heading = {'text': str(section['title']), 'anchor': section.get('anchor') or '', 'level': 2,
                       'body': re.sub(r'<[^>]+>', '', str(section.get('body') or ''))}
            headings.append(heading)
            section_titles.append((section, heading))
        scan(section, 'body')

    reserved = set()
    for heading in headings:
        anchor = heading['anchor']
        if not anchor:
            continue
        if not isinstance(anchor, str) or not ANCHOR_ID.fullmatch(anchor):
            raise ValueError(f'Invalid permanent heading anchor: {anchor}')
        if anchor in reserved:
            raise ValueError(f'Duplicate permanent heading anchor {anchor}. Remove the marker from the copied heading.')
        reserved.add(anchor)

    if history and any(not heading['anchor'] for heading in headings):
        previous, used = history()
    if used is None:
        used = set()

    # Match unmarked headings against the last published revision. Uniqueness
    # prevents a copied heading from silently stealing another section's link.
    def recover(key, match_equal=False):
        current = {}
        old = {}
        for heading in headings:
            if not heading['anchor'] and (value := key(heading)):
                current.setdefault(value, []).append(heading)
        for heading in previous:
            if heading['anchor'] not in reserved and (value := key(heading)):
                old.setdefault(value, []).append(heading)
        for value, matches in current.items():
            candidates = old.get(value, [])
            if len(matches) == len(candidates) and (len(matches) == 1 or match_equal):
                for match, candidate in zip(matches, candidates):
                    match['anchor'] = candidate['anchor']
                    match['new'] = True
                    reserved.add(candidate['anchor'])

    def body_key(heading):
        value = heading_key(heading.get('body', ''))
        return value if len(value) >= 20 else ''

    recover(lambda heading: (heading_key(heading['text']), heading_key(heading.get('body', ''))), match_equal=True)
    recover(lambda heading: heading_key(heading['text']))
    recover(body_key)

    legacy_number = 0
    for heading in headings:
        in_contents = heading['level'] <= 3
        legacy_number += in_contents
        if heading['anchor']:
            continue
        if legacy and in_contents:
            anchor = f'section-{legacy_number}'
            if anchor in reserved:
                raise ValueError(f'Permanent heading anchor conflict: {anchor}')
        else:
            seed = '|'.join((str(post.get('slug', '')), heading_key(heading['text']), body_key(heading)))
            counter = 0
            while True:
                digest = hashlib.sha256(f'{seed}|{counter}'.encode()).hexdigest()[:16]
                anchor = f'heading-{digest}'
                if anchor not in reserved and anchor not in used:
                    break
                counter += 1
        heading['anchor'] = anchor
        heading['new'] = True
        reserved.add(anchor)
    used.update(reserved)

    for container, key, source, found in fields:
        for heading in reversed(found):
            if heading.get('new'):
                offset = heading['offset']
                source = source[:offset] + f'[[anchor:{heading["anchor"]}]]' + source[offset:]
        if source != str(container.get(key) or ''):
            container[key] = source

    for section, heading in section_titles:
        section['anchor'] = heading['anchor']
    return headings if records else [heading['anchor'] for heading in headings]


def article_anchor_history(root, file, slug):
    """Replay the published versions of an article using read-only Git history."""
    if not (root / '.git').exists():
        return [], set()
    relative = file.relative_to(root).as_posix()
    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args], text=True, encoding='utf-8')
    versions = []
    for revision in git('log', '--first-parent', '--reverse', '--diff-filter=AM', '--format=%H', '--', relative).splitlines():
        try:
            original = json.loads(git('show', f'{revision}:{relative}'))
        except ValueError:
            # Ignore historical non-JSON drafts, but never ignore a Git failure.
            continue
        if not isinstance(original, dict) or original.get('published') is not True:
            continue
        if original.get('slug') == slug:
            versions.append(original)
        else:
            translation = original.get('translation') or {}
            language = 'ru' if original.get('language', 'en') == 'en' else 'en'
            translated_slug = translation.get('slug') or original.get('slug', '') + '-' + language
            if translation.get('published') is True and translated_slug == slug:
                versions.append(dict(translation, slug=slug))

    # The migration explicitly recorded each old numbered link against the
    # article published at that time. Earlier editorial drafts predate that map.
    for index, version in enumerate(versions):
        if re.search(r'\[\[anchor:section-[1-9][0-9]*\]\]', json.dumps(version)) or any(
            str(section.get('anchor', '')).startswith('section-') for section in (version.get('sections') or [])
        ):
            versions = versions[index:]
            break

    previous, used = [], set()
    for version in versions:
        previous = stamp_article_anchors(version, previous=previous, used=used, records=True)
    return previous, used


def introduction(value):
    # Older articles store literal text. Make their existing web references clickable.
    if not re.search(r'<(?:p|a|strong|em|div|span|br|h[1-6])\b', value, re.I):
        parts = []
        start = 0
        for match in re.finditer(r"""https?://[^\s<>"']+""", value):
            url = match.group().rstrip('.,;:!?')
            if not safe_url(url):
                continue
            parts.extend([esc(value[start:match.start()]), f'<a href="{esc(url)}">{esc(url)}</a>'])
            start = match.start() + len(url)
        parts.append(esc(value[start:]))
        return '<p>' + ''.join(parts) + '</p>', value
    parser = ArticleHTML()
    parser.allowed = {'p', 'br', 'a', 'strong', 'b', 'em', 'i', 'u', 's'}
    parser.feed(value)
    rendered = parser.finish()
    description = html.unescape(re.sub(r'<[^>]+>', '', rendered.replace('</p>', ' ').replace('<br>', ' '))).strip()
    return rendered, description


def video_block(url, caption=''):
    url = safe_url(url, media=True)
    if not url:
        return ''
    parsed = urlsplit(url)
    host, path = (parsed.hostname or '').lower(), parsed.path
    video_id, embed = '', ''
    if host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'):
        if path == '/watch':
            video_id = parse_qs(parsed.query).get('v', [''])[0]
        elif path.startswith(('/embed/', '/shorts/', '/live/')):
            video_id = path.split('/')[2]
    elif host == 'youtu.be':
        video_id = path.strip('/')
    if re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
        embed = 'https://www.youtube-nocookie.com/embed/' + video_id
    elif host in ('vimeo.com', 'www.vimeo.com', 'player.vimeo.com'):
        parts = path.strip('/').split('/')
        candidate = parts[1] if parts[0] == 'video' and len(parts) > 1 else parts[0]
        if candidate.isdigit():
            embed = 'https://player.vimeo.com/video/' + candidate
            # Preserve Vimeo's unlisted-video privacy hash when supplied.
            privacy = parse_qs(parsed.query).get('h', [''])[0]
            if len(parts) > 1 and parts[0] != 'video':
                privacy = parts[1]
            if re.fullmatch(r'[a-zA-Z0-9]+', privacy):
                embed += '?h=' + privacy
    if embed:
        media = f'<iframe src="{esc(embed)}" title="{esc(caption or "Video")}" loading="lazy" allow="fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>'
    elif path.lower().endswith(('.mp4', '.webm')):
        media = f'<video controls preload="metadata" playsinline src="{esc(url)}"><a href="{esc(url)}">Watch video</a></video>'
    else:
        media = f'<a class="video-link" href="{esc(url)}">Watch video</a>'
    return f'<div class="video-block">{media}' + (f'<p>{esc(caption)}</p>' if caption else '') + '</div>'


def management_link(path, lang):
    """Provide the relevant editor only inside its clinical section."""
    if path.endswith('/edit/'):
        return ''
    if path.startswith('/blog/'):
        url, label = '/blog/edit/', 'Редактировать блог' if lang == 'ru' else 'Manage blog'
    elif path.startswith('/drugs/'):
        url, label = '/drugs/edit/', 'Редактировать препараты' if lang == 'ru' else 'Manage drugs'
    elif path.startswith('/evidence/'):
        url, label = (('/evidence/ru/edit/', 'Редактировать доказательную базу') if lang == 'ru'
                      else ('/evidence/edit/', 'Manage evidence'))
    elif path == '/calculators/':
        url = 'https://app.pagescms.org/github/daahhay/mysite/main/collection/calculator_areas'
        label = 'Manage clinical areas'
    else:
        return ''
    return f'<a href="{url}">{label}</a>'


def frame(title, description, path, content, lang='en', noindex=False, languages=''):
    evidence = path.startswith('/evidence/')
    russian = lang == 'ru'
    evidence_home = '/evidence/ru/' if lang == 'ru' else '/evidence/'
    links = (
        ('/blog/', 'Блог' if russian else 'Blog'),
        ('/calculators/', 'Калькуляторы' if russian else 'Calculators'),
        ('/drugs/', 'Препараты' if russian else 'Drugs'),
        (evidence_home, 'Исследования' if russian else 'Clinical Evidence'),
    )
    section_link = ''.join(
        f'<a href="{ORIGIN}{url}"' + (' aria-current="location"' if path.startswith(url) else '') + f'>{label}</a>'
        for url, label in links
    )
    robots = '<meta name="robots" content="noindex">' if noindex or not evidence else ''
    explore = 'Разделы сайта' if russian else 'Explore'
    skip = 'К содержанию' if russian else 'Skip to content'
    nested_evidence = evidence and '/' in path.removeprefix(evidence_home).strip('/')
    social_type = 'article' if nested_evidence or (not evidence and path not in ('/blog/', '/blog/edit/')) else 'website'
    return f'''<!doctype html>
<html lang="{esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)} | Tamerlan Erdniev</title><meta name="description" content="{esc(description)}">
<link rel="canonical" href="{ORIGIN}{path}">{robots}
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}"><meta property="og:url" content="{ORIGIN}{path}"><meta property="og:type" content="{social_type}">
<link rel="shortcut icon" href="/blog/favicon.ico?v=20261104-3"><link rel="icon" type="image/x-icon" sizes="16x16 32x32 48x48 96x96" href="/blog/favicon.ico?v=20261104-3"><link rel="icon" type="image/png" sizes="16x16" href="/blog/favicon-16.png?v=20261104-3"><link rel="icon" type="image/png" sizes="32x32" href="/blog/favicon-32.png?v=20261104-3"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest"><meta name="theme-color" content="#f8f7f2"><meta name="apple-mobile-web-app-title" content="Tamerlan"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/blog/blog.css">
</head><body><a class="skip" href="#main">{skip}</a>
<header class="blog-header"><div class="wordmark" aria-label="Tamerlan Erdniev"><span class="brand"><img src="/logo.svg" alt="Tamerlan Erdniev logo" width="31.53515625" height="46" style="display:block"></span><span class="owner-name">Tamerlan Erdniev</span></div><nav class="section-navigation" aria-label="{explore}">{section_link}</nav>{languages}</header>
<main class="blog-main" id="main">{content}</main>
<footer class="blog-footer">
<nav aria-label="{'Разделы внизу страницы' if russian else 'Footer navigation'}">{section_link}</nav>
{management_link(path, lang)}
</footer>
</body></html>'''


def post_url(post):
    return '/blog/' + post['slug'] + '/'


def labels(value):
    """Accept editor lists and older comma-separated values; deduplicate labels."""
    if isinstance(value, str):
        value = value.split(',')
    if value is None:
        value = []
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError('Topics and tags must be lists of text labels')
    result, seen = [], set()
    for item in value:
        item = ' '.join(item.split()).lstrip('#').strip()
        if item and item.lower() not in seen:
            result.append(item)
            seen.add(item.lower())
    return result


def taxonomy_links(post):
    links = []
    for kind, values in (('topic', post['topics']), ('tag', post['tags'])):
        for label in values:
            url = '/blog/?' + urlencode({kind: label})
            prefix = '#' if kind == 'tag' else ''
            links.append(f'<a class="taxonomy-chip {kind}-chip" href="{esc(url)}" aria-label="Find articles with {kind}: {esc(label)}">{prefix}{esc(label)}</a>')
    return '<div class="taxonomy-links" aria-label="Topics and tags">' + ''.join(links) + '</div>'


def article_versions(root):
    for file in sorted((root / 'content/blog').glob('*.json')):
        original = json.loads(file.read_text(encoding='utf-8'))
        if not isinstance(original, dict):
            raise ValueError(f'{file.name}: Article must be an object')
        yield file, dict(original)
        translation = original.get('translation')
        if not translation:
            continue
        if not isinstance(translation, dict):
            raise ValueError(f'{file.name}: Translation must be an object')
        language = 'ru' if original.get('language', 'en') == 'en' else 'en'
        translated = {key: original.get(key) for key in ('date','category','topics','new_topics','tags','cover','cover_alt','cover_caption','related_evidence')}
        translated.update(translation)
        translated.update(language=language, slug=translation.get('slug') or original['slug'] + '-' + language,
                          translation_of=original['slug'],
                          published=original.get('published') is True and translation.get('published') is True)
        yield file, translated


def load_posts(root, include_drafts=False):
    posts, slugs = [], set()
    for file, post in article_versions(root):
        try:
            if not isinstance(post, dict):
                raise ValueError('Article must be an object')
            if post.get('published') is not True and not include_drafts:
                continue
            for field in ('title', 'slug', 'date', 'excerpt'):
                if not isinstance(post.get(field), str) or not post[field].strip():
                    raise ValueError(f'{field} is required')
            post['excerpt_html'], post['excerpt_text'] = introduction(post['excerpt'])
            slug = post['slug']
            if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug) or slug in ('edit',):
                raise ValueError('Page address must contain only lowercase English letters, numbers and single hyphens; "edit" is reserved')
            if slug in slugs:
                raise ValueError(f'Duplicate page address: {slug}')
            slugs.add(slug)
            post['date_object'] = date.fromisoformat(post['date'])
            post['language'] = post.get('language') or 'en'
            if post['language'] not in ('en', 'ru'):
                raise ValueError('Language must be en or ru')
            new_topics = labels(post.get('new_topics'))
            post['category'] = post.get('category') or next(iter(new_topics or labels(post.get('topics'))), 'Notes')
            post['topics'] = labels([str(post['category'])] + labels(post.get('topics')) + new_topics)
            post['tags'] = labels(post.get('tags'))
            takeaways = post.get('takeaways') or []
            if not isinstance(takeaways, list) or not all(isinstance(point, str) for point in takeaways):
                raise ValueError('Key takeaways must be a list of text items')
            for field in ('sections', 'references', 'attachments'):
                post[field] = post.get(field) or []
                if not isinstance(post[field], list) or not all(isinstance(x, dict) for x in post[field]):
                    raise ValueError(f'{field} must be a list')
            if post.get('cover') and not safe_url(post['cover'], media=True):
                raise ValueError('Cover image must be an HTTPS URL or a path beginning with /')
            parser = ArticleHTML(heading_ids=stamp_article_anchors(
                post, history=lambda: article_anchor_history(root, file, slug),
            ))
            parser.feed(str(post.get('body') or ''))
            for section in post['sections']:
                if section.get('title'):
                    parser.feed(f'<h2>[[anchor:{section["anchor"]}]]{esc(section["title"])}</h2>')
                parser.feed(str(section.get('body') or ''))
                video = section.get('video_url') or section.get('video_file')
                if video:
                    if not safe_url(video, media=True):
                        raise ValueError('Video links must use HTTPS or a path beginning with /')
                    parser.parts.append(video_block(video, section.get('video_caption', '')))
            for ref in post['references']:
                if not ref.get('title') or not safe_url(ref.get('url')):
                    raise ValueError('Every reference needs a title and a valid URL')
            post['body_html'] = parser.finish()
            post['toc'] = parser.toc
            post['minutes'] = max(1, math.ceil(len(parser.words) / 200))
            posts.append(post)
        except (ValueError, TypeError, KeyError) as error:
            raise ValueError(f'{file.name}: {error}') from error
    return sorted(posts, key=lambda p: (p['date'], p['slug']), reverse=True)


def translation_pairs(posts):
    # Only published entries are passed in production. Draft/deleted targets have no link.
    by_slug = {post['slug']: post for post in posts}
    pairs = {}
    for post in posts:
        target_slug = post.get('translation_of')
        if not target_slug:
            continue
        if not isinstance(target_slug, str):
            raise ValueError(f"{post['slug']}: Translation of must be one article")
        target = by_slug.get(target_slug)
        if not target:
            continue
        if target['language'] == post['language']:
            raise ValueError(f"{post['slug']}: Select a translation in the other language")
        for source, other in ((post, target), (target, post)):
            existing = pairs.get(source['slug'])
            if existing and existing['slug'] != other['slug']:
                raise ValueError(f"{source['slug']}: More than one translation is linked; keep one per language")
            pairs[source['slug']] = other
    return pairs


def language_switcher(post, translation):
    if not translation:
        return ''
    versions = {p['language']: p for p in (post, translation)}
    label = 'Язык статьи' if post['language'] == 'ru' else 'Article language'
    links = []
    for lang, name in (('en', 'EN'), ('ru', 'RU')):
        current = ' aria-current="page"' if lang == post['language'] else ''
        links.append(f'<a href="{post_url(versions[lang])}" lang="{lang}" hreflang="{lang}"{current}>{name}</a>')
    return f'<nav class="article-languages" aria-label="{label}">{"".join(links)}</nav>'


def display_date(post):
    d = post['date_object']
    return f'{d.day} {d.strftime("%B")} {d.year}'


def card(post, translation=None, group=None, hidden=False):
    url, title = post_url(post), esc(post['title'])
    category = esc(post.get('category') or 'Notes')
    image = (f'<img src="{esc(safe_url(post["cover"], media=True))}" alt="{esc(post.get("cover_alt"))}" loading="lazy" width="800" height="450">' if post.get('cover') else f'<div class="cover-type" aria-hidden="true"><span>{category.upper()}</span> <strong>te.</strong></div>')
    cover_label = (title + ('. ' + esc(post.get('cover_alt')) if post.get('cover_alt') else '')
                   if post.get('cover') else f'{category.upper()} te. {title}')
    return f'''<article class="post-card" data-language="{post['language']}" data-group="{esc(group or post['slug'])}" {"hidden" if hidden else ""} data-topics="{esc(json.dumps(post['topics'], ensure_ascii=False))}" data-tags="{esc(json.dumps(post['tags'], ensure_ascii=False))}"><a class="post-cover" href="{url}" aria-label="{cover_label}">{image}</a>
<div class="card-copy"><div class="post-meta"><span class="topic">{category}</span><time datetime="{post['date']}">{display_date(post)}</time><span>{post['minutes']} min read</span></div>
<h2 lang="{post['language']}"><a href="{url}">{title}</a></h2><div class="introduction" lang="{post['language']}">{editorial_intro(post)}</div>
<div class="card-actions"><a class="read-link" href="{url}" aria-label="Read article: {title}">Read article</a>{language_switcher(post, translation)}</div></div></article>'''


def index_page(posts):
    pairs = translation_pairs(posts)
    seen, cards = set(), []
    for post in posts:
        other = pairs.get(post['slug'])
        group = min(post['slug'], other['slug']) if other else post['slug']
        if group in seen:
            continue
        seen.add(group)
        # Prefer the original entry, while filters can show its translated version.
        primary = other if other and post.get('translation_of') == other['slug'] else post
        secondary = post if primary is other else other
        cards.append(card(primary, secondary, group))
        if secondary:
            cards.append(card(secondary, primary, group, hidden=True))
    hero = '<section class="blog-hero"><h1>Blog</h1></section>'
    if not posts:
        body = '<section class="blog-empty"><h2>No articles yet</h2></section>'
    else:
        topics = sorted(labels([t for p in posts for t in p['topics']]), key=str.lower)
        tags = sorted(labels([t for p in posts for t in p['tags']]), key=str.lower)
        options = ''.join(f'<option value="{esc(t)}">{esc(t)}</option>' for t in topics)
        tag_options = ''.join(f'<option value="{esc(t)}">{esc(t)}</option>' for t in tags)
        featured_topics = labels([p['category'] for p in posts])[:3]
        chips = ''.join(f'<button type="button" aria-pressed="false" data-topic="{esc(t)}">{esc(t)}</button>' for t in featured_topics)
        body = f'''<section class="blog-filters" aria-label="Find articles">
<div class="blog-toolbar"><div class="topic-picker" role="group" aria-label="Popular topics"><button type="button" data-topic="" aria-pressed="true">All articles</button>{chips}</div>
<label class="blog-search"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><input id="article-search" type="search" aria-label="Search articles, topics and tags" placeholder="Search articles" autocomplete="off"></label>
<select id="article-language" aria-label="Article language"><option value="">All languages</option><option value="en">English</option><option value="ru">Русский</option></select></div>
<div class="filter-options"><details id="more-filters"><summary>More filters</summary>
<div class="extra-filters"><label>Topic<select id="article-topic"><option value="">All topics</option>{options}</select></label>
<label>Tag<select id="article-tag"><option value="">All tags</option>{tag_options}</select></label></div></details>
<button class="reset-filters" id="clear-filters" type="button" hidden>Clear filters</button>
<p class="result-count" id="result-count" role="status">{len(seen)} {'article' if len(seen) == 1 else 'articles'}</p></div></section>
<div class="post-grid">{''.join(cards)}</div>
<div class="no-results" id="no-results" hidden><h2>No matching articles</h2><p>Try another search, topic, tag or language, or clear the filters above.</p></div><script src="/blog/blog.js" defer></script>'''
    return frame('Blog', 'Notes, perspectives and articles by Tamerlan Erdniev.', '/blog/', hero + body)


def attachment_links(items, is_ru):
    if not items:
        return ''
    links = []
    for item in items:
        path = unquote(str(item.get('file') or ''))
        kind = Path(path).suffix.lower()
        if not path.startswith('/media/blog/') or '..' in path.split('/') or kind not in ('.pdf', '.pptx'):
            raise ValueError('Choose a PDF or PPTX attachment from the blog media library')
        url = quote(path, safe='/')
        label = item.get('title') or Path(path).name
        links.append(f'<li><a download href="{esc(url)}"><span class="file-icon">{kind[1:].upper()}</span>{esc(label)}</a></li>')
    heading = 'Скачать материалы' if is_ru else 'Download materials'
    return f'<section class="attachments"><h2>{heading}</h2><ul>{"".join(links)}</ul></section>'


def editorial_intro(post):
    """Keep author link text, and give bare DOI links a short, readable label."""
    label = 'Оригинальная публикация' if post['language'] == 'ru' else 'Original publication'
    return re.sub(
        r'(<a href="https?://(?:dx[.])?doi[.]org/[^"]+">)(?:<em>)?(?:https?://(?:dx[.])?doi[.]org/)?10[.][^<]+(?:</em>)?</a>',
        lambda match: match[1] + label + '</a>', post['excerpt_html'], flags=re.I,
    )


def connect_reading(posts, root):
    """Make reciprocal links from the same clinical-area records as the directory."""
    tools = {}
    for path in sorted((root / 'content/calculators').glob('*.json')):
        record = json.loads(path.read_text(encoding='utf-8'))
        if record.get('title'):
            tools[path.stem] = record
    selected = {
        'mra-hfref': ['egfr', 'nt-probnp', 'ban-adhf'],
        'omi-patterns': ['modified-sgarbossa', 'acs-high-risk', 'delta-troponin'],
        'rhf-hfsa': ['papi', 'tapse-pasp-ratio', 'echocardiography-hemodynamics'],
        'cs-2026-cswg-update': ['scai-shock-stage', 'cardshock', 'vasoactive-inotropic-score'],
    }
    terms = {p['slug']: {term.casefold() for term in p['topics'] + p['tags']} for p in posts}
    text = {p['slug']: html.unescape(re.sub(r'<[^>]+>', ' ', p['body_html'])).casefold() for p in posts}
    for post in posts:
        topics = terms[post['slug']]
        preferred = selected.get(post.get('translation_of') or post['slug'], [])
        matching = [slug for slug, record in tools.items()
                    if any(area.casefold() in topics for area in record.get('areas') or [])]
        post['related_calculators'] = [
            {'slug': slug, 'title': tools[slug]['title']}
            for slug in dict.fromkeys(preferred + matching) if slug in tools
        ][:3]
        # Prefer shared topics, then articles that discuss one another's topics.
        def relevance(other):
            other_topics = terms[other['slug']]
            shared = len(topics & other_topics)
            mentions = any(t in text[post['slug']] for t in other_topics)
            mentioned_by = any(t in text[other['slug']] for t in topics)
            return shared, mentions + mentioned_by
        others = [p for p in posts if p['slug'] != post['slug'] and p['language'] == post['language']]
        others.sort(key=relevance, reverse=True)
        post['related_articles'] = [{'title': p['title'], 'slug': p['slug']} for p in others[:2]]


def article_callouts(body):
    """Recognize editorial labels in rich-text blockquotes without allowing arbitrary HTML classes."""
    labels = {
        'takeaway': ('Key takeaway', 'Главный вывод'),
        'pearl': ('Clinical pearl', 'Практический вывод'),
        'limitation': ('Important limitation', 'Ограничение', 'Ключевое ограничение'),
        'caution': ('Caution', 'Внимание'),
        'evidence': ('Evidence', 'Данные исследования'),
    }
    def style_quote(match):
        text = re.sub(r'<[^>]+>', '', match[1]).strip().casefold()
        for kind, names in labels.items():
            if any(re.match(re.escape(name.casefold()) + r'([.:]|$)', text) for name in names):
                return f'<blockquote class="article-callout {kind}">{match[1]}</blockquote>'
        return match[0]
    return re.sub(r'<blockquote>(.*?)</blockquote>', style_quote, body, flags=re.S)


def article_links(post, is_ru, newer, older):
    related = post.get('related_articles')
    if related is None:
        related = [p for p in (newer, older) if p and p['language'] == post['language']]
    articles = ''.join(f'<li><a href="{post_url(p)}">{esc(p["title"])}</a></li>' for p in related)
    tools = ''.join(f'<li><a href="/calculators/{esc(tool["slug"])}/">{esc(tool["title"])}</a></li>'
                    for tool in post.get('related_calculators', []))
    sections = []
    for label, links in [('Статьи по теме' if is_ru else 'Related articles', articles),
                         ('Калькуляторы по теме' if is_ru else 'Related calculators', tools)]:
        if links:
            sections.append(f'<section><h2>{label}</h2><ul>{links}</ul></section>')
    return '<div class="reading-links">' + ''.join(sections) + '</div>' if sections else ''


def article_page(post, newer=None, older=None, preview=False, translation=None, evidence=()):
    is_ru = post['language'] == 'ru'
    toc_label = 'Содержание' if is_ru else 'Contents'
    refs_label = 'Источники и ссылки' if is_ru else 'References'
    blog_label = 'Все статьи' if is_ru else 'All articles'
    author = 'Тамерлан Эрдниев' if is_ru else 'Tamerlan Erdniev'
    category = post['category']
    if is_ru:
        category = {'Heart Failure': 'Сердечная недостаточность', 'Cardiogenic Shock': 'Кардиогенный шок',
                    'Myocardial Infarction': 'Инфаркт миокарда'}.get(category, category)
    topic_url = '/blog/?' + urlencode({'topic': post['category']})
    published = display_date(post)
    if is_ru:
        months = ('января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
                  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря')
        d = post['date_object']
        published = f'{d.day} {months[d.month - 1]} {d.year}'
    duration = f'{post["minutes"]} мин чтения' if is_ru else f'{post["minutes"]} min read'
    meta = f'<div class="post-meta"><span>{author}</span><time datetime="{post["date"]}">{published}</time><span>{duration}</span></div>'
    title = f"""<div class="breadcrumb"><a href="/blog/">{blog_label}</a></div>
<div class="article-opening"><div class="article-head">
<a class="article-topic" href="{esc(topic_url)}">{esc(category)}</a>
<h1>{esc(post['title'])}</h1><div class="article-deck introduction">{editorial_intro(post)}</div>{meta}</div>"""
    cover = ''
    if post.get('cover'):
        cover = f'<figure class="article-cover"><img src="{esc(safe_url(post["cover"], media=True))}" alt="{esc(post.get("cover_alt"))}">' + (f'<figcaption>{esc(post["cover_caption"])}</figcaption>' if post.get('cover_caption') else '') + '</figure>'
    actions = attachment_links(post["attachments"], is_ru)
    title += cover + '</div>' + (f'<div class="article-actions">{actions}</div>' if actions else '')
    toc_links = ''.join(f'<li class="toc-level-{level}"><a href="#{anchor}">{esc(label)}</a></li>' for anchor, label, level in post['toc'] if level <= 3 and label.strip())
    takeaways = ''
    if post.get('takeaways'):
        label = 'Основные выводы' if is_ru else 'Key takeaways'
        items = ''.join(f'<li>{esc(point)}</li>' for point in post['takeaways'] if point.strip())
        if items:
            takeaways = f'<section id="takeaways" class="article-callout takeaway"><h2>{label}</h2><ul>{items}</ul></section>'
            toc_links = f'<li class="toc-level-1"><a href="#takeaways">{label}</a></li>' + toc_links
    references = ''
    if post['references']:
        toc_links += f'<li class="toc-level-2"><a href="#references">{refs_label}</a></li>'
        references = f'<section class="references" id="references"><h2>{refs_label}</h2><ol>' + ''.join(f'<li><a href="{esc(safe_url(r["url"]))}">{esc(r["title"])}</a></li>' for r in post['references']) + '</ol></section>'
    if evidence:
        evidence_title = 'Связанные публикации' if is_ru else 'Related evidence'
        evidence_root = '/evidence/ru/publications/' if is_ru else '/evidence/publications/'
        toc_links += f'<li class="toc-level-2"><a href="#related-evidence">{evidence_title}</a></li>'
        links = []
        for record in evidence:
            localized = (record.get('ru') or {}) if is_ru else {}
            label = localized.get('short_title') or record.get('short_title') or record['title']
            links.append(f'<li><a href="{evidence_root}{record["id"]}/">{esc(label)}</a></li>')
        references += f'<section class="references" id="related-evidence"><h2>{evidence_title}</h2><ul>{"".join(links)}</ul></section>'
    toc = f'<aside class="article-toc" aria-label="{toc_label}"><h2>{toc_label}</h2><ol>{toc_links}</ol></aside>' if toc_links else ''
    body = f'<div class="reading-layout">{toc}<article class="article-body">{takeaways}{article_callouts(post["body_html"])}{references}{taxonomy_links(post)}</article></div>'
    navigation = article_links(post, is_ru, newer, older)
    banner = '<div class="draft-banner">LOCAL PREVIEW · This draft is not published</div>' if preview and not post.get('published') else ''
    page = frame(post['title'], post['excerpt_text'], post_url(post), banner + title + body + navigation, lang=post['language'], noindex=preview,
                 languages=language_switcher(post, translation))
    page = page.replace('</head>', '<link rel="stylesheet" href="/blog/reading.css"><script defer src="/blog/reading.js"></script></head>')
    if translation:
        alternates = ''.join(f'<link rel="alternate" hreflang="{p["language"]}" href="{ORIGIN}{post_url(p)}">' for p in (post, translation))
        page = page.replace('</head>', alternates + '</head>')
    return page


def palette_panel():
    colors = [('Graphite', '#363A38'), ('Slate', '#526778'), ('Brown', '#795643'),
              ('Coral', '#A54436'), ('Amber', '#926214'), ('Olive', '#596D35'),
              ('Forest', '#286047'), ('Teal', '#236968'), ('Blue', '#305E9C'),
              ('Indigo', '#554A94'), ('Plum', '#774878'), ('Rose', '#984A69')]
    swatches = ''.join(f'<button type="button" class="swatch" style="--swatch:{value}" '
                       f'data-color="{value}" title="{name} ({value})" aria-label="{name} {value}" '
                       f'aria-pressed="false"></button>' for name, value in colors)
    return f'''<section class="palette" id="palette" aria-labelledby="palette-heading">
<h2 id="palette-heading">Text color</h2>
<p>Enter the words to color, choose a swatch or enter a HEX value, then copy the result into the article’s visual editor. The color appears on the published page.</p>
<label>Text to color<input id="color-text" type="text" placeholder="A word or phrase"></label>
<div class="swatches" role="group" aria-label="Text color presets">{swatches}</div>
<label>Custom HEX<input id="color-hex" value="#286047" maxlength="7" spellcheck="false"></label>
<div class="color-preview" id="color-preview">Sample text</div>
<button class="button" type="button" id="color-copy">Copy for article</button>
<p id="color-status" role="status"></p><textarea id="color-manual" aria-label="Formatted text to copy" readonly hidden></textarea>
</section><script defer src="/blog/palette.js"></script>'''


def editor_page():
    return frame('Manage your blog', 'Write, illustrate and publish your articles.', '/blog/edit/', '''<section class="editor-intro"><a class="eyebrow" href="/blog/">← BACK TO THE BLOG</a><h1>Your writing desk.</h1><p>Write an article, add pictures and videos, then publish when you’re ready.</p><a class="button" href="https://app.pagescms.org/github/daahhay/mysite/main/collection/posts">Open visual editor</a>''' + palette_panel() + '''<ol class="editor-steps"><li><h2>Connect once</h2><p>Sign in to Pages CMS with GitHub. Install its GitHub app for <strong>daahhay/mysite</strong>, then open that repository and choose <strong>main</strong>. The article editor is already configured.</p></li><li><h2>Write & illustrate</h2><p>Open <strong>Blog articles</strong>, then add an article or edit the draft template. Enter a title, page address and short introduction. Use the formatting toolbar for headings, links and pictures. Add video links or upload short MP4/WebM clips under <strong>Additional sections & videos</strong>. Add sources under <strong>References & useful links</strong>.</p></li><li><h2>Add a translation</h2><p>Open the same article and fill in <strong>Translation (other language)</strong> below the main content. Add the translated title, introduction and body, plus any translated attachments or videos. The other language is selected automatically. Turn on <strong>Publish translated version</strong> when ready and save. The blog shows one article with English / Русский links, and both versions have a language switcher. No second article entry is needed.</p></li><li><h2>Save a draft or publish</h2><p>Keep <strong>Publish on website</strong> off while writing. Turn it on and save when ready. Your article appears at <strong>/blog/your-page-address/</strong> after deployment finishes, usually within a few minutes. Turn it off and save to remove the article from the website.</p></li></ol><div class="editor-note"><strong>Drafts & media</strong><p>Drafts stay off the website, but this GitHub repository is public: draft files and uploaded media can be read there. Use YouTube or Vimeo links for large videos. Article dates are display dates, not a publishing schedule.</p></div><p><a href="https://github.com/daahhay/mysite/actions">Check publishing status</a> · <a href="https://pagescms.org/docs/quick-start/">Editor setup help</a></p></section>''', noindex=True)


def build(root, output, include_drafts=False):
    root, output = root.resolve(), output.resolve()
    if output == root or output in root.parents:
        raise ValueError('Output must not overwrite source')
    posts = load_posts(root, include_drafts)
    connect_reading(posts, root)
    translations = translation_pairs(posts)
    evidence_by_post = {}
    evidence_pages = {}
    if (root / 'content/evidence/collections').is_dir():
        import runpy
        evidence_loader = runpy.run_path(str(root / 'scripts/evidence_data.py'))['load_evidence']
        evidence_renderer = runpy.run_path(str(root / 'scripts/evidence_pages.py'))['render_evidence']
        library = evidence_loader(root, posts, include_drafts)
        evidence_pages = evidence_renderer(library, frame, include_drafts, ORIGIN)
        for record in library['publications'].values():
            for slug in record['related_posts']:
                evidence_by_post.setdefault(slug, []).append(record)
                if paired := translations.get(slug):
                    evidence_by_post.setdefault(paired['slug'], []).append(record)
    if output.exists():
        if not (output / '.blog-generated').exists():
            raise ValueError('Refusing to replace a directory not created by this builder')
        shutil.rmtree(output)
    output.mkdir(parents=True)
    (output / '.blog-generated').touch()
    for pattern in ('*.html', '*.css', '*.js', '*.svg', '*.ico', '*.png', '*.webmanifest', 'CNAME', 'robots.txt'):
        for source in root.glob(pattern):
            if source.is_file():
                shutil.copy2(source, output / source.name)
    for directory in ('Pics', 'media', 'fonts'):
        if (root / directory).exists():
            shutil.copytree(root / directory, output / directory)
    blog = output / 'blog'
    blog.mkdir()
    for source in (root / 'blog').glob('*'):
        if source.is_file():
            shutil.copy2(source, blog / source.name)
    for name in ('favicon.ico', 'favicon-16.png', 'favicon-32.png'):
        if (root / name).exists():
            shutil.copy2(root / name, blog / name)
    (blog / 'index.html').write_text(index_page(posts), encoding='utf-8')
    (blog / 'edit').mkdir()
    (blog / 'edit/index.html').write_text(editor_page(), encoding='utf-8')
    for index, post in enumerate(posts):
        target = blog / post['slug']
        target.mkdir()
        newer = posts[index - 1] if index else None
        older = posts[index + 1] if index + 1 < len(posts) else None
        linked_records = {record['id']: record for record in evidence_by_post.get(post['slug'], [])}
        (target / 'index.html').write_text(
            article_page(post, newer, older, include_drafts, translations.get(post['slug']), linked_records.values()),
            encoding='utf-8',
        )
    if (root / 'calculators/data.json').exists():
        import runpy
        calculator_builder = runpy.run_path(str(root / 'scripts/build_calculators.py'))
        calculator_builder['build_calculators'](root, output, frame, posts)
    if (root / 'scripts/build_drugs.py').exists():
        import runpy
        drug_builder = runpy.run_path(str(root / 'scripts/build_drugs.py'))
        drug_builder['build_drugs'](root, output, frame, ArticleHTML, safe_url, include_drafts)
    evidence_urls = []
    if evidence_pages:
        shutil.copytree(root / 'evidence', output / 'evidence')
        for name, content in evidence_pages.items():
            path = output / name
            path.parent.mkdir(parents=True, exist_ok=True)
            if name.endswith('/index.html'):
                if 'name="robots" content="noindex"' not in content:
                    evidence_urls.append('/' + name.removesuffix('index.html'))
                other = name.replace('evidence/ru/', 'evidence/', 1) if name.startswith('evidence/ru/') else name.replace('evidence/', 'evidence/ru/', 1)
                if other in evidence_pages:
                    english, russian = (other, name) if name.startswith('evidence/ru/') else (name, other)
                    alternate = ''.join(
                        f'<link rel="alternate" hreflang="{lang}" href="{ORIGIN}/{file.removesuffix("index.html")}">'
                        for lang, file in (('en', english), ('ru', russian))
                    )
                    content = content.replace('</head>', alternate + '</head>', 1)
            path.write_text(content, encoding='utf-8')
    # Change stylesheet URLs whenever their contents change, avoiding stale headers.
    css_versions = { '/' + p.relative_to(output).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()[:12]
                     for p in list(output.rglob('*.css')) + list(output.rglob('*.js')) }
    for page in output.rglob('*.html'):
        html = page.read_text(encoding='utf-8')
        def version_stylesheet(match):
            href = match.group(1)
            asset = href.split('?', 1)[0]
            absolute = asset if asset.startswith('/') else '/' + (page.parent.relative_to(output) / asset).as_posix()
            version = css_versions.get(absolute)
            return f'href="{asset}?v={version}"' if version else match.group(0)
        html = re.sub(r'href="([^"?#]+\.css(?:\?[^"#]*)?)"', version_stylesheet, html)
        html = re.sub(r'src="([^"?#]+\.js(?:\?[^"#]*)?)"', lambda m: version_stylesheet(m).replace('href=', 'src=', 1), html)
        if '</head>' in html and 'rel="icon"' not in html:
            html = html.replace('</head>', '<link rel="shortcut icon" href="/favicon.ico?v=20261104-2"><link rel="icon" type="image/x-icon" sizes="16x16 32x32 48x48 96x96" href="/favicon.ico?v=20261104-2"><link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png?v=20261104-2"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261104-2"></head>', 1)
        if include_drafts:
            html = re.sub(
                r'<header class="blog-header">.*?</header>',
                lambda header: header[0].replace(f'href="{ORIGIN}/', 'href="/'),
                html,
                count=1,
                flags=re.S,
            )
        page.write_text(html, encoding='utf-8')
    urls = ['/', '/main_ru.html', *([] if include_drafts else sorted(evidence_urls))]
    sitemap = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ''.join(f'<url><loc>{ORIGIN}{u}</loc></url>' for u in urls) + '</urlset>'
    (output / 'sitemap.xml').write_text(sitemap, encoding='utf-8')
    (output / '.nojekyll').touch()
    print(f'Built {len(posts)} article(s) in {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', action='store_true', help='Include draft articles locally in _preview, never _site')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    build(root, root / ('_preview' if args.preview else '_site'), args.preview)
