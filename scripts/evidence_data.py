"""Load and validate the Git-backed Clinical Evidence library."""

import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import unquote, urlsplit


COLLECTION_KINDS = {'trials', 'guidelines', 'digest'}
PUBLICATION_TYPES = {'trial', 'guideline', 'review', 'observational', 'statement', 'other'}
EDITORIAL_STATUSES = {'draft', 'published', 'archived'}
GUIDELINE_STATUSES = {'current', 'updated', 'superseded', 'historical', 'unverified'}
TONES = {'rose', 'blue', 'teal', 'slate', 'default'}
RESERVED_COLLECTION_IDS = {'ru', 'publications', 'edit'}
IDENTIFIER = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')


def _read(directory):
    entries = {}
    for path in sorted(directory.glob('*.json')):
        try:
            record = json.loads(path.read_text(encoding='utf-8'))
            if not isinstance(record, dict):
                raise ValueError('Expected an object')
            if record.get('id') != path.stem or not IDENTIFIER.fullmatch(path.stem):
                raise ValueError('ID must match the filename and use lowercase letters, digits and hyphens')
        except ValueError as error:
            raise ValueError(f'{path.name}: {error}') from error
        entries[path.stem] = record
    return entries


def _string(record, field, required=False):
    value = record.get(field)
    if value is None or value == '':
        if required:
            raise ValueError(f'Complete {field}')
        return ''
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f'{field} must be text')
    return value.strip()


def _array(record, field):
    value = record.get(field)
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f'{field} must be a list')
    return value


def _strings(record, field, required=False):
    values = _array(record, field)
    if any(not isinstance(value, str) or not value.strip() for value in values):
        raise ValueError(f'{field} must contain text entries')
    if required and not values:
        raise ValueError(f'Complete {field}')
    return list(dict.fromkeys(value.strip() for value in values))


def _choice(record, field, allowed, default=None):
    value = _string(record, field) or default
    if value not in allowed:
        raise ValueError(f'Choose a valid {field}')
    return value


def _date(record, field, required=False):
    value = _string(record, field, required)
    if value:
        try:
            parsed = date.fromisoformat(value)
            if parsed.isoformat() != value:
                raise ValueError()
        except ValueError:
            raise ValueError(f'{field} must be a date in YYYY-MM-DD format') from None
    return value


def _integer(record, field, required=False, positive=False):
    value = record.get(field)
    if value is None and not required:
        return
    if type(value) is not int or (positive and value < 1):
        raise ValueError(f'{field} must be a {"positive " if positive else ""}whole number')


def _url(record, field, required=False):
    value = _string(record, field, required)
    if value:
        parsed = urlsplit(value)
        if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or any(c.isspace() for c in value):
            raise ValueError(f'{field} must be an HTTPS URL')


def normalize_doi(value):
    value = re.sub(r'^(?:doi:\s*|https?://(?:dx\.)?doi\.org/)', '', value.strip(), flags=re.I)
    return unquote(value).strip().lower()


def _findings(record, required=False):
    findings = _array(record, 'findings')
    for finding in findings:
        if not isinstance(finding, dict):
            raise ValueError('Each finding must have a text field')
        finding_text = _string(finding, 'text', True)
        highlight = _string(finding, 'highlight')
        _string(finding, 'strength')
        if highlight and highlight not in finding_text:
            raise ValueError('Finding highlights must match the finding text exactly')
    if required and not findings:
        raise ValueError('Add at least one key finding')


EDITORIAL_TEXT = (
    'short_title', 'design', 'population', 'intervention', 'comparator',
    'follow_up', 'primary_endpoint', 'secondary_endpoints', 'overview',
    'relevance', 'details',
)


def _editorial(record, required):
    for field in EDITORIAL_TEXT:
        _string(record, field, required and field in {'overview', 'relevance'})
    _findings(record, required)


def _publication(record, complete):
    _string(record, 'title', True)
    _string(record, 'acronym')
    _strings(record, 'authors', complete)
    _string(record, 'journal', complete)
    _date(record, 'date', complete)
    _date(record, 'added', complete)
    _date(record, 'updated')
    _date(record, 'reviewed')
    _url(record, 'url', complete)
    _url(record, 'full_text_url')
    _integer(record, 'sample_size', positive=True)
    _integer(record, 'order')
    for field in ('specialties', 'topics', 'collections', 'keywords', 'related_publications', 'related_posts'):
        _strings(record, field)
    publication_type = _choice(record, 'type', PUBLICATION_TYPES, 'other')
    _editorial(record, complete)
    translated = record.get('ru') or {}
    if not isinstance(translated, dict):
        raise ValueError('Russian content must be an object')
    translation_status = _choice(translated, 'translation_status', {'draft', 'published'}, 'draft')
    _editorial(translated, complete and translation_status == 'published')
    guideline = record.get('guideline') or {}
    if not isinstance(guideline, dict):
        raise ValueError('Guideline metadata must be an object')
    # Pages CMS can serialize a date for an otherwise unused guideline form.
    guideline_fields = ('organizations', 'document_type', 'document_type_ru', 'version', 'status', 'superseded_by')
    if publication_type in {'guideline', 'statement'} or any(guideline.get(field) for field in guideline_fields):
        _strings(guideline, 'organizations', complete)
        _string(guideline, 'document_type', complete)
        for field in ('document_type_ru', 'version', 'superseded_by'):
            _string(guideline, field)
        status = _choice(guideline, 'status', GUIDELINE_STATUSES, 'unverified')
        _date(guideline, 'reviewed', complete and status != 'unverified')
        if guideline:
            guideline['status'] = status
    else:
        record.pop('guideline', None)


def _issue(issue, complete):
    _string(issue, 'title', True)
    _string(issue, 'title_ru')
    _integer(issue, 'number', required=True, positive=True)
    start, end = (_date(issue, field, complete) for field in ('start', 'end'))
    _date(issue, 'date', complete)
    if start and end and start > end:
        raise ValueError('The issue start must be on or before its end')
    for field in ('intro', 'intro_ru'):
        _string(issue, field)
    sections = _array(issue, 'sections')
    if complete and not sections:
        raise ValueError('Add at least one digest section')
    for section in sections:
        if not isinstance(section, dict):
            raise ValueError('Each digest section must have a title and publication list')
        _string(section, 'title', True)
        _string(section, 'title_ru')
        _strings(section, 'publications', complete)


def _visible(record, preview):
    return record.get('status') != 'archived' and (
        preview or (record.get('status') == 'published' and not record.get('demo'))
    )


def _validate_catalog(collections, topics):
    for collection in collections.values():
        try:
            _string(collection, 'title', True)
            _string(collection, 'title_ru', True)
            _string(collection, 'description')
            _string(collection, 'description_ru')
            _integer(collection, 'order')
            kind = _choice(collection, 'kind', COLLECTION_KINDS)
            if collection['id'] in RESERVED_COLLECTION_IDS or (kind == 'digest') != (collection['id'] == 'weekly-digest'):
                raise ValueError('Use weekly-digest for the digest collection and an available ID for other collections')
        except ValueError as error:
            raise ValueError(f"Collection {collection['id']}: {error}") from error
    for topic in topics.values():
        try:
            _string(topic, 'title', True)
            _string(topic, 'title_ru', True)
            _strings(topic, 'collections')
            _integer(topic, 'order')
            _choice(topic, 'tone', TONES, 'default')
        except ValueError as error:
            raise ValueError(f"Topic {topic['id']}: {error}") from error


def load_evidence(root, posts=(), preview=False):
    """Return only visible editorial records, with references resolved by stable ID."""
    directory = Path(root) / 'content/evidence'
    collections, topics, publications, issues = (
        _read(directory / kind) for kind in ('collections', 'topics', 'publications', 'issues')
    )
    _validate_catalog(collections, topics)
    identifiers = {'doi': {}, 'pmid': {}}
    for identifier, record in publications.items():
        try:
            if not _visible(record, preview):
                continue
            status = _choice(record, 'status', EDITORIAL_STATUSES, 'draft')
            verification = _choice(record, 'verification', {'pending', 'verified'}, 'pending')
            complete = status == 'published' and not record.get('demo')
            if complete and verification != 'verified':
                raise ValueError('Verify the scientific summary before publishing')
            _publication(record, complete)
            for key, pattern in [('doi', r'10\.\d{4,9}/\S+'), ('pmid', r'[1-9]\d*')]:
                value = _string(record, key)
                if not value:
                    continue
                normalized = normalize_doi(value) if key == 'doi' else value
                if not re.fullmatch(pattern, normalized):
                    raise ValueError(f'Enter a valid {key.upper()}')
                if normalized in identifiers[key]:
                    raise ValueError(f'Duplicate {key.upper()} also recorded by {identifiers[key][normalized]}')
                identifiers[key][normalized] = identifier
                record[key] = normalized
        except ValueError as error:
            raise ValueError(f'Publication {identifier}: {error}') from error
    issue_numbers = {}
    for identifier, issue in issues.items():
        try:
            if not _visible(issue, preview):
                continue
            status = _choice(issue, 'status', EDITORIAL_STATUSES, 'draft')
            _issue(issue, status == 'published' and not issue.get('demo'))
            if issue['number'] in issue_numbers:
                raise ValueError(f'Issue number also used by {issue_numbers[issue["number"]]}')
            issue_numbers[issue['number']] = identifier
        except ValueError as error:
            raise ValueError(f'Issue {identifier}: {error}') from error

    publications = {key: value for key, value in publications.items() if _visible(value, preview)}
    issues = {key: value for key, value in issues.items() if _visible(value, preview)}
    posts = {post['slug']: post for post in posts}
    specialty_ids = {key for key, entry in collections.items() if entry['kind'] == 'trials'}
    library = {'collections': collections, 'topics': topics, 'publications': publications, 'issues': issues, 'posts': posts}
    for record in publications.values():
        for field, targets in (
            ('specialties', specialty_ids), ('topics', topics), ('collections', collections),
            ('related_publications', publications), ('related_posts', posts),
        ):
            record[field] = [ref for ref in _strings(record, field) if ref in targets]
        record['related_publications'] = [
            ref for ref in record['related_publications'] if ref != record['id']
        ]
        record['keywords'] = _strings(record, 'keywords')
        record.setdefault('type', 'other')
        record.setdefault('findings', [])
        record.setdefault('authors', [])
        record['date'] = _date(record, 'date')
        if not preview and (record.get('ru') or {}).get('translation_status') != 'published':
            record.pop('ru', None)
    # One editorial link is enough to expose related evidence in both directions.
    for slug, post in posts.items():
        for related in _strings(post, 'related_evidence'):
            if related in publications and slug not in publications[related]['related_posts']:
                publications[related]['related_posts'].append(slug)
    for record in publications.values():
        for related in record['related_publications']:
            reciprocal = publications[related]['related_publications']
            if record['id'] not in reciprocal:
                reciprocal.append(record['id'])
    for issue in issues.values():
        for field in ('start', 'end', 'date'):
            issue[field] = _date(issue, field)
        issue['sections'] = [
            {**section, 'publications': [ref for ref in _strings(section, 'publications') if ref in publications]}
            for section in _array(issue, 'sections')
        ]
    return library
