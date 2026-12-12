from html.parser import HTMLParser
from pathlib import Path
import runpy
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
build_calculators = runpy.run_path(str(ROOT / 'scripts/build_calculators.py'))['build_calculators']


class PageParser(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.stack = []
        self.elements = []
        self.feed(path.read_text(encoding='utf-8'))

    def handle_starttag(self, tag, items):
        attrs = dict(items)
        self.elements.append((tag, attrs, tuple(self.stack)))
        if tag in ('form', 'details'):
            self.stack.append(attrs.get('id'))

    def handle_endtag(self, tag):
        if tag in ('form', 'details'):
            self.stack.pop()


class PVIntegrationTests(unittest.TestCase):
    def test_optional_forms_and_assets_are_scoped_to_echo(self):
        def frame(title, description, path, body):
            return ('<html><head><link rel="stylesheet" href="/blog/blog.css"></head>'
                    '<body>' + body + '</body></html>')

        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            build_calculators(ROOT, output, frame)
            root = output / 'calculators'
            route = root / 'echocardiography-hemodynamics/index.html'
            page = PageParser(route).elements
            by_id = {attrs['id']: (tag, attrs, parents) for tag, attrs, parents in page if 'id' in attrs}
            order = [attrs.get('id') for _, attrs, _ in page]
            self.assertLess(order.index('echo-calculate'), order.index('pv-analysis'))
            self.assertLess(order.index('pv-analysis'), order.index('calculator-result'))
            self.assertLess(order.index('pv-lvedp'), order.index('pv-advanced'))
            self.assertLess(order.index('pv-advanced'), order.index('pv-education'))
            self.assertNotIn('open', by_id['pv-analysis'][1])
            self.assertEqual(by_id['pv-simulation'][2], ('pv-analysis', 'pv-education'))
            self.assertEqual(by_id['field-sbp'][2], ('calculator-form',))
            for key in ('edv', 'esv', 'lvedp', 'pep', 'lvet'):
                _, attrs, parents = by_id['pv-' + key]
                expected = ('pv-analysis', 'pv-loop-form')
                if key in ('pep', 'lvet'):
                    expected += ('pv-advanced',)
                self.assertEqual(parents, expected)
                self.assertNotIn('required', attrs)
            outputs = [attrs for _, attrs, _ in page if attrs.get('class') == 'pv-results']
            self.assertEqual(len(outputs), 1)
            self.assertIn('hidden', outputs[0])
            self.assertNotRegex(route.read_text(encoding='utf-8'), '[–—]')
            self.assertTrue(all((root / asset).is_file() for asset in [
                'pv-loop-ui.js', 'pv-loop-chart.mjs', 'pv-loop.mjs', 'pv-mechanics.mjs',
                'pv-simulation.mjs', 'pv-exports.mjs', 'pv-analysis.css',
            ]))
            for other in root.rglob('index.html'):
                if other != route:
                    self.assertNotIn('id="pv-analysis"', other.read_text(encoding='utf-8'))
