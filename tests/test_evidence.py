import json
from pathlib import Path
import runpy
import tempfile
import unittest
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[1]
load_evidence = runpy.run_path(str(ROOT / 'scripts/evidence_data.py'))['load_evidence']
frame = runpy.run_path(str(ROOT / 'scripts/build_blog.py'))['frame']
render_evidence = runpy.run_path(str(ROOT / 'scripts/evidence_pages.py'))['render_evidence']


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for id, kind in [('cardiology', 'trials'), ('critical-care', 'trials'),
                         ('guidelines', 'guidelines'), ('weekly-digest', 'digest')]:
            self.write('collections', dict(id=id, title=id.title(), title_ru=id, kind=kind))
        self.write('topics', dict(id='shock', title='Shock', title_ru='Шок',
                                  collections=['cardiology', 'critical-care'], tone='rose'))

    def write(self, kind, value):
        path = self.root / 'content/evidence' / kind / f'{value["id"]}.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding='utf-8')

    def publication(self, id, **overrides):
        record = dict(
            id=id, title='A trial in shock', type='trial', status='published',
            verification='verified', date='2022-01-02', added='2026-12-05',
            authors=['A. Researcher', 'B. Investigator'], journal='Example journal',
            url='https://example.test/article', overview='Adults with shock.',
            findings=[{'text': 'A prespecified outcome was reported.'}],
            relevance='Findings apply to the study population.',
            collections=['cardiology', 'critical-care'], topics=['shock'],
            specialties=['cardiology', 'critical-care'],
        )
        record.update(overrides)
        self.write('publications', record)

    def test_records_are_shared_by_topics_and_issues(self):
        self.publication('trial', related_publications=['related'], related_posts=['note'])
        self.publication('related', status='draft')
        self.write('issues', dict(
            id='001', title='First issue', number=1, status='published',
            start='2026-11-23', end='2026-11-29', date='2026-11-30',
            sections=[{'title': 'Shock', 'publications': ['trial', 'related', 'deleted']}],
        ))
        posts = [{'slug': 'note', 'title': 'Blog note'},
                 {'slug': 'direct', 'title': 'Direct blog relationship', 'related_evidence': ['trial']}]
        public = load_evidence(self.root, posts)
        self.assertEqual(list(public['publications']), ['trial'])
        self.assertEqual(public['publications']['trial']['collections'], ['cardiology', 'critical-care'])
        self.assertEqual(public['publications']['trial']['related_posts'], ['note', 'direct'])
        self.assertEqual(public['issues']['001']['sections'][0]['publications'], ['trial'])
        preview = load_evidence(self.root, posts, preview=True)
        self.assertEqual(preview['publications']['related']['related_publications'], ['trial'])
        self.assertEqual(len(preview['issues']['001']['sections'][0]['publications']), 2)

    def test_rejects_duplicate_doi_across_drafts_and_published_entries(self):
        self.publication('trial', doi='10.5555/DOI-A')
        self.publication('draft', status='draft', doi='https://doi.org/10.5555/doi-a')
        self.assertEqual(list(load_evidence(self.root)['publications']), ['trial'])
        with self.assertRaisesRegex(ValueError, 'Duplicate DOI'):
            load_evidence(self.root, preview=True)

    def test_requires_verification_and_safe_source_links(self):
        self.publication('trial', verification='pending')
        with self.assertRaisesRegex(ValueError, 'Verify the scientific summary'):
            load_evidence(self.root)
        self.publication('trial', url='javascript:alert(1)')
        with self.assertRaisesRegex(ValueError, 'HTTPS URL'):
            load_evidence(self.root)

    def test_demos_archives_and_unpublished_translations_are_excluded(self):
        self.publication('demo', demo=True)
        self.publication('archive', status='archived')
        self.publication('trial', ru={'overview': 'Черновик', 'translation_status': 'draft'})
        self.write('issues', dict(id='example', number=2, title='Demo', status='published', demo=True))
        public = load_evidence(self.root)
        self.assertEqual(list(public['publications']), ['trial'])
        self.assertNotIn('ru', public['publications']['trial'])
        self.assertEqual(public['issues'], {})
        preview = load_evidence(self.root, preview=True)
        self.assertEqual(set(preview['publications']), {'demo', 'trial'})
        self.assertIn('ru', preview['publications']['trial'])
        self.assertIn('example', preview['issues'])

    def test_guideline_current_status_requires_review_date(self):
        guideline = dict(organizations=['Example society'], document_type='Guideline', status='current')
        self.publication('guideline', type='guideline', guideline=guideline)
        with self.assertRaisesRegex(ValueError, 'Complete reviewed'):
            load_evidence(self.root)
        self.publication('guideline', type='guideline', guideline={**guideline, 'status': 'unverified'})
        self.assertIn('guideline', load_evidence(self.root)['publications'])

    def test_trial_ignores_unused_guideline_date_from_pages_cms(self):
        self.publication('trial', guideline={'reviewed': '2026-12-05'})
        record = load_evidence(self.root)['publications']['trial']
        self.assertNotIn('guideline', record)

    def test_evidence_public_pages_and_preview_indexing_are_distinct(self):
        self.assertNotIn('content="noindex"', frame('Trial', '', '/evidence/publications/trial/', ''))
        self.assertIn('content="noindex"', frame('Trial', '', '/evidence/publications/trial/', '', noindex=True))
        self.assertIn('content="noindex"', frame('Blog', '', '/blog/', ''))

    def test_evidence_home_and_study_layout_in_both_languages(self):
        self.publication('trial', acronym='STUDY', ru={
            'translation_status': 'published', 'overview': 'Описание выборки.',
            'findings': [{'text': 'Результаты исследования.'}], 'relevance': 'Значение для практики.',
        })
        pages = render_evidence(load_evidence(self.root), frame)
        for directory in ('evidence/', 'evidence/ru/'):
            page = pages[directory + 'index.html']
            self.assertEqual(page.count('class="evidence-card"'), 4)
            self.assertIn(f'href="/{directory}weekly-digest/"', page)
            self.assertLess(page.index('class="evidence-cards"'), page.index('class="evidence-updates"'))
            self.assertLess(page.index('class="evidence-updates"'), page.index('class="evidence-search"'))
            self.assertIn('class="evidence-filters"', page)
            self.assertIn('data-evidence-expand="all"', page)
            self.assertIn('data-evidence-expand="none"', page)
            self.assertIn('<table class="evidence-table"', page)
            self.assertNotIn('data-evidence-view=', page)
            index = json.loads(pages[directory + 'search-index.json'])['trial']
            self.assertIn('data-evidence-detail', index['row'])
            record = pages[directory + 'publications/trial/index.html']
            self.assertIn('<h1>A trial in shock</h1>', record)
            self.assertIn('<strong>STUDY</strong>', record)
            for document in (page, record):
                self.assertIn(f'href="/{directory}edit/"', document.split('<footer', 1)[1])
        self.assertIn('Результаты исследования.', pages['evidence/ru/index.html'])

    def test_digest_feed_only_includes_public_issues(self):
        self.publication('trial')
        self.write('issues', dict(
            id='001', title='First issue', number=1, status='published',
            start='2026-11-23', end='2026-11-29', date='2026-11-30',
            sections=[{'title': 'Shock', 'publications': ['trial']}],
        ))
        self.write('issues', dict(id='002', title='Demo', number=2, status='draft', demo=True))
        public = render_evidence(load_evidence(self.root), frame)
        feed = ElementTree.fromstring(public['evidence/weekly-digest/feed.xml'])
        self.assertEqual(len(feed.findall('./channel/item')), 1)
        self.assertEqual(feed.findtext('./channel/item/link'),
                         'https://tamerlanerdniev.ru/evidence/weekly-digest/001/')
        self.assertIn('name="robots" content="noindex"', public['evidence/edit/index.html'])
        preview = render_evidence(load_evidence(self.root, preview=True), frame, preview=True)
        self.assertIn('evidence/weekly-digest/002/index.html', preview)
        self.assertNotIn('evidence/weekly-digest/feed.xml', preview)


if __name__ == '__main__':
    unittest.main()
