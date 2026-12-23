from datetime import date
import json
from pathlib import Path
import runpy
import unittest


ROOT = Path(__file__).resolve().parents[1]
builder = runpy.run_path(str(ROOT / 'scripts/build_calculators.py'))
validate_review_metadata = builder['validate_review_metadata']


class CalculatorReviewTests(unittest.TestCase):
    def test_all_definitions_have_explicit_review_dates(self):
        for file in builder['CALCULATOR_DEFINITIONS']:
            definitions = json.loads((ROOT / 'calculators' / file).read_text())
            for definition in definitions:
                with self.subTest(slug=definition['slug']):
                    self.assertIsInstance(validate_review_metadata(definition), date)

    def test_missing_and_invalid_review_dates_are_rejected(self):
        for definition in [
            {'slug': 'example'},
            *({'slug': 'example', 'reviewed': value}
              for value in (None, '', '4 November 2026', '2026-02-30', '2026-1-4', 20261224))
        ]:
            with self.subTest(definition=definition):
                with self.assertRaisesRegex(ValueError, 'Calculator example.*reviewed date'):
                    validate_review_metadata(definition)

    def test_source_version_is_optional_but_must_be_text(self):
        definition = {'slug': 'example', 'reviewed': '2026-12-24'}
        self.assertEqual(validate_review_metadata(definition), date(2026, 12, 24))
        self.assertEqual(
            validate_review_metadata(dict(definition, source_version='Original model (2018)')),
            date(2026, 12, 24),
        )
        for version in ('', ' ', None, 2026):
            with self.subTest(version=version):
                with self.assertRaisesRegex(ValueError, 'Calculator example.*source_version'):
                    validate_review_metadata(dict(definition, source_version=version))
