from pathlib import Path
import runpy
import tempfile
import unittest


check = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/check_internal_links.py'))['check']


class InternalLinkTests(unittest.TestCase):
    def test_internal_links_assets_and_fragments(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'blog/article').mkdir(parents=True)
            (root / 'media').mkdir()
            (root / 'media/example image.png').write_bytes(b'')
            (root / 'index.html').write_text(
                '<a href="/blog/article/#section-47">Article</a>'
                '<a href="https://www.tamerlanerdniev.ru/blog/article/?x=1#section-47">Absolute</a>'
                '<img src="/media/example%20image.png">'
                '<a href="https://example.org/missing">External</a>'
            )
            (root / 'blog/article/index.html').write_text(
                '<h2 id="section-47">Permanent heading</h2><a href="../../">Home</a>'
            )
            self.assertEqual(check(root), (4, []))

    def test_reports_broken_paths_and_anchors(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'index.html').write_text(
                '<a href="/missing/">Missing page</a>'
                '<a href="#missing">Missing section</a>'
                '<img src="/missing.png">'
            )
            count, errors = check(root)
            self.assertEqual(count, 3)
            self.assertEqual(len(errors), 3)
            self.assertTrue(any('missing fragment #missing' in error for error in errors))
            self.assertTrue(any('missing destination /missing.png' in error for error in errors))
