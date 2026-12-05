"""Import bibliographic metadata as editable Clinical Evidence drafts."""

import argparse
import csv
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[1]
PUBLICATIONS = ROOT / 'content/evidence/publications'
DOI_PATTERN = re.compile(r'10\.\d{4,9}/\S+', re.IGNORECASE)
PMID_PATTERN = re.compile(r'[1-9]\d*', re.ASCII)
ID_PATTERN = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')


class MetadataText(HTMLParser):
    """Unescape registry text and return its text content."""

    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def clean(value):
    return ' '.join(str(value or '').split())


def registry_text(value):
    parser = MetadataText()
    parser.feed(clean(value))
    parser.close()
    return clean(''.join(parser.parts))


def normalize_doi(value):
    doi = re.sub(r'^(?:doi:\s*|https?://(?:dx\.)?doi\.org/)', '', clean(value), flags=re.IGNORECASE)
    if doi and not DOI_PATTERN.fullmatch(doi):
        raise ValueError(f'Invalid DOI {value!r}.')
    return doi.lower()


def normalize_pmid(value):
    pmid = clean(value)
    if pmid and not PMID_PATTERN.fullmatch(pmid):
        raise ValueError(f'Invalid PubMed ID {value!r}.')
    return pmid


def valid_link(value):
    url = clean(value)
    if url:
        parts = urlsplit(url)
        if parts.scheme != 'https' or not parts.hostname or parts.username or parts.password or ' ' in url:
            raise ValueError(f'Use an HTTPS publication link without embedded credentials: {url!r}.')
    return url


def fetch_json(url):
    request = Request(url, headers={
        'Accept': 'application/json',
        'User-Agent': 'ClinicalEvidenceImporter/1.0 (bibliographic metadata)'
    })
    with urlopen(request, timeout=15) as response:
        return json.load(response)


def crossref_draft(value):
    doi = normalize_doi(value)
    if not doi:
        raise ValueError('Enter a DOI.')
    record = fetch_json('https://api.crossref.org/works/' + quote(doi, safe=''))['message']
    if normalize_doi(record.get('DOI')) != doi:
        raise ValueError('Crossref returned metadata for a different DOI.')
    parts = (record.get('published') or record.get('issued') or {}).get('date-parts', [[]])[0]
    publication_date = ''
    if len(parts) == 3:
        publication_date = date(*parts).isoformat()
    return {
        'title': registry_text(next(iter(record.get('title') or []), '')),
        'authors': [
            registry_text(author.get('name') or clean(f"{author.get('given', '')} {author.get('family', '')}"))
            for author in record.get('author', [])
        ],
        'journal': registry_text(next(iter(record.get('container-title') or []), '')),
        'doi': doi,
        'date': publication_date,
        'reported_date': '-'.join(str(part) for part in parts)
    }


def pubmed_date(value):
    match = re.fullmatch(r'(\d{4}) ([A-Za-z]{3}) (\d{1,2})', clean(value), re.ASCII)
    if not match:
        return ''
    year, month, day = match.groups()
    months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split()
    if month.lower() not in months:
        return ''
    return date(int(year), months.index(month.lower()) + 1, int(day)).isoformat()


def pubmed_draft(value):
    pmid = normalize_pmid(value)
    if not pmid:
        raise ValueError('Enter a PubMed ID.')
    query = urlencode({'db': 'pubmed', 'id': pmid, 'retmode': 'json', 'tool': 'clinical_evidence_importer'})
    data = fetch_json('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?' + query)
    record = data.get('result', {}).get(pmid)
    if not record or record.get('error'):
        raise ValueError(f'PubMed did not return a record for {pmid}.')
    ids = {item['idtype']: item['value'] for item in record.get('articleids', [])}
    pmc = ids.get('pmc', '')
    reported_date = clean(record.get('pubdate'))
    return {
        'title': registry_text(record.get('title')),
        'authors': [registry_text(author.get('name')) for author in record.get('authors', [])],
        'journal': registry_text(record.get('fulljournalname') or record.get('source')),
        'doi': ids.get('doi', ''),
        'pmid': pmid,
        'date': pubmed_date(reported_date) or pubmed_date(record.get('epubdate')),
        'reported_date': reported_date,
        'full_text_url': f'https://pmc.ncbi.nlm.nih.gov/articles/{pmc}/' if re.fullmatch(r'PMC\d+', pmc) else ''
    }


def load_metadata_file(path):
    with path.open(encoding='utf-8-sig', newline='') as source:
        if path.suffix.lower() == '.csv':
            return list(csv.DictReader(source))
        value = json.load(source)
    return value if isinstance(value, list) else [value]


def available_id(title, entries):
    ascii_title = unicodedata.normalize('NFKD', title).encode('ascii', 'ignore').decode()
    base = re.sub(r'[^a-z0-9]+', '-', ascii_title.lower()).strip('-')[:72].rstrip('-') or 'publication'
    candidate = base
    suffix = 2
    while candidate in entries:
        candidate = f'{base}-{suffix}'
        suffix += 1
    return candidate


def make_draft(metadata, known_ids):
    if not isinstance(metadata, dict):
        raise ValueError('Each imported metadata entry must be an object.')
    title = clean(metadata.get('title'))
    if not title:
        raise ValueError('Every imported entry needs a title.')
    doi = normalize_doi(metadata.get('doi'))
    pmid = normalize_pmid(metadata.get('pmid'))
    url = valid_link(metadata.get('url'))
    if not url and doi:
        url = 'https://doi.org/' + quote(doi, safe='/')
    if not url and pmid:
        url = f'https://pubmed.ncbi.nlm.nih.gov/{pmid}/'
    if not url:
        raise ValueError(f'Enter an HTTPS source URL, DOI or PubMed ID for {title!r}.')
    authors = metadata.get('authors') or []
    if isinstance(authors, str):
        authors = authors.split(';')
    if not isinstance(authors, list) or not all(isinstance(author, str) for author in authors):
        raise ValueError(f'Authors for {title!r} must be a list of names or semicolon-separated text.')
    authors = [clean(author) for author in authors if clean(author)]
    record_id = clean(metadata.get('id')) or available_id(title, known_ids)
    if not ID_PATTERN.fullmatch(record_id):
        raise ValueError(f'Invalid permanent ID {record_id!r}. Use lowercase English letters, numbers and hyphens.')
    raw_date = clean(metadata.get('date'))
    publication_date = date.fromisoformat(raw_date).isoformat() if raw_date else ''
    record = {
        'id': record_id,
        'title': title,
        'authors': authors,
        'journal': clean(metadata.get('journal')),
        'url': url,
        'type': 'other',
        'status': 'draft',
        'verification': 'pending',
        'added': date.today().isoformat()
    }
    # Import bibliographic fields only. An editor enters and verifies clinical content in Pages CMS.
    for key, value in {
        'acronym': clean(metadata.get('acronym')),
        'date': publication_date,
        'doi': doi,
        'pmid': pmid,
        'full_text_url': valid_link(metadata.get('full_text_url')),
    }.items():
        if value:
            record[key] = value
    reported_date = clean(metadata.get('reported_date') or metadata.get('year'))
    if reported_date and not publication_date:
        record['editorial_notes'] = f'Bibliographic date as reported: {reported_date}. Verify the full date before publishing.'
    return record


def prepare_drafts(metadata, directory):
    existing = {}
    identifiers = {}

    def register(record, file_id):
        existing[file_id] = record
        for field, value in [('DOI', normalize_doi(record.get('doi'))), ('PMID', normalize_pmid(record.get('pmid')))]:
            if value:
                identifiers[(field, value)] = file_id

    for path in directory.glob('*.json'):
        with path.open(encoding='utf-8') as file:
            register(json.load(file), path.stem)

    drafts = []
    for entry in metadata:
        draft = make_draft(entry, existing)
        record_id = draft['id']
        if record_id in existing:
            raise ValueError(f'Publication ID {record_id!r} is already in use.')
        for field in ('doi', 'pmid'):
            value = draft.get(field)
            match = identifiers.get((field.upper(), value))
            if match:
                raise ValueError(f'{field.upper()} {value} is already in {match}. Edit that record instead.')
        register(draft, record_id)
        drafts.append(draft)
    return drafts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--doi', help='Fetch bibliographic fields from Crossref for this DOI.')
    source.add_argument('--pmid', help='Fetch bibliographic fields from PubMed for this PMID.')
    source.add_argument('--file', type=Path, help='Read one or more metadata rows from a CSV or JSON file.')
    parser.add_argument('--write', action='store_true', help='Save the draft records locally. The default prints JSON only.')
    args = parser.parse_args(argv)
    try:
        if args.doi:
            metadata = [crossref_draft(args.doi)]
        elif args.pmid:
            metadata = [pubmed_draft(args.pmid)]
        else:
            metadata = load_metadata_file(args.file)
        drafts = prepare_drafts(metadata, PUBLICATIONS)
        if args.write:
            PUBLICATIONS.mkdir(parents=True, exist_ok=True)
            for draft in drafts:
                path = PUBLICATIONS / f"{draft['id']}.json"
                payload = json.dumps(draft, indent=2, ensure_ascii=False) + '\n'
                with path.open('x', encoding='utf-8') as file:
                    file.write(payload)
                print(path.relative_to(ROOT))
        else:
            print(json.dumps(drafts, indent=2, ensure_ascii=False))
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f'Import stopped. {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
