import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


SPEC = importlib.util.spec_from_file_location(
    'evidence_import', Path(__file__).resolve().parents[1] / 'scripts/import_evidence.py'
)
evidence_import = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(evidence_import)


class EvidenceImportTests(unittest.TestCase):
    def test_batch_import_only_creates_bibliographic_drafts(self):
        source = {
            'title': 'A trial',
            'doi': 'https://doi.org/10.1000/Trial',
            'authors': 'Aria Example; Ren Example',
            'date': '2026-12-01',
            'findings': [{'text': 'Synthetic finding'}],
            'status': 'published',
            'verification': 'verified'
        }
        with tempfile.TemporaryDirectory() as output:
            draft, = evidence_import.prepare_drafts([source], Path(output))
        self.assertEqual(draft['status'], 'draft')
        self.assertEqual(draft['verification'], 'pending')
        self.assertNotIn('findings', draft)
        self.assertEqual(draft['doi'], '10.1000/trial')
        self.assertEqual(draft['authors'], ['Aria Example', 'Ren Example'])
        self.assertEqual(draft['url'], 'https://doi.org/10.1000/trial')

    def test_duplicate_identifiers_within_batch_or_on_disk_are_rejected(self):
        first = {'title': 'A trial', 'pmid': 42}
        second = {'title': 'Different title for that trial', 'pmid': '42'}
        with tempfile.TemporaryDirectory() as output:
            directory = Path(output)
            with self.assertRaisesRegex(ValueError, 'PMID 42 is already in a-trial'):
                evidence_import.prepare_drafts([first, second], directory)
            existing, = evidence_import.prepare_drafts([first], directory)
            (directory / 'a-trial.json').write_text(json.dumps(existing), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'PMID 42 is already in a-trial'):
                evidence_import.prepare_drafts([second], directory)

    def test_crossref_partial_date_stays_partial(self):
        payload = {'message': {
            'DOI': '10.1000/test',
            'title': ['Synthetic <i>study</i>'],
            'author': [{'given': 'Ren', 'family': 'Example'}],
            'container-title': ['Example Journal'],
            'published': {'date-parts': [[2026, 12]]}
        }}
        with patch.object(evidence_import, 'fetch_json', return_value=payload):
            source = evidence_import.crossref_draft('doi:10.1000/test')
        draft = evidence_import.make_draft(source, {})
        self.assertEqual(draft['title'], 'Synthetic study')
        self.assertNotIn('date', draft)
        self.assertIn('2026-12', draft['editorial_notes'])

    def test_pubmed_metadata_and_archive_link(self):
        payload = {'result': {'42': {
            'title': 'Synthetic record',
            'authors': [{'name': 'Example R'}],
            'fulljournalname': 'Example Journal',
            'pubdate': '2026 Dec 5',
            'articleids': [{'idtype': 'pmc', 'value': 'PMC10001'}]
        }}}
        with patch.object(evidence_import, 'fetch_json', return_value=payload):
            source = evidence_import.pubmed_draft('42')
        draft = evidence_import.make_draft(source, {})
        self.assertEqual(draft['url'], 'https://pubmed.ncbi.nlm.nih.gov/42/')
        self.assertEqual(draft['full_text_url'], 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10001/')
        self.assertEqual(draft['date'], '2026-12-05')

    def test_csv_and_json_metadata_inputs(self):
        fields = {'title': 'A publication', 'url': 'https://example.org/study'}
        with tempfile.TemporaryDirectory() as output:
            directory = Path(output)
            csv_path = directory / 'data.csv'
            json_path = directory / 'data.json'
            csv_path.write_text('title,url\nA publication,https://example.org/study\n', encoding='utf-8')
            json_path.write_text(json.dumps(fields), encoding='utf-8')
            for path in (csv_path, json_path):
                self.assertEqual(evidence_import.load_metadata_file(path), [fields])
