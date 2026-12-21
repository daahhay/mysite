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
        if tag in ('form', 'details', 'section', 'aside'):
            self.stack.append(attrs.get('id') or attrs.get('aria-label'))

    def handle_endtag(self, tag):
        if tag in ('form', 'details', 'section', 'aside'):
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
            pv_sections = ('pv-basic', 'pv-advanced', 'pv-education')
            self.assertEqual(
                sorted(pv_sections, key=order.index), list(pv_sections),
            )
            for section in pv_sections:
                tag, attrs, ancestors = by_id[section]
                self.assertEqual(tag, 'details')
                self.assertNotIn('open', attrs)
                self.assertEqual(ancestors, ('pv-analysis',))
                self.assertLess(order.index(section), order.index('calculator-result'))
            self.assertEqual([attrs.get('id') for tag, attrs, parents in page
                              if tag == 'details' and 'pv-analysis' in parents], list(pv_sections))
            self.assertFalse(any(tag == 'button' and attrs.get('type') == 'submit' for tag, attrs, _ in page))
            other_page = PageParser(root / 'pesi/index.html').elements
            self.assertTrue(any(tag == 'button' and attrs.get('type') == 'submit' for tag, attrs, _ in other_page))
            methodology_index = next(index for index, (_, attrs, _) in enumerate(page) if attrs.get('class') == 'pv-method')
            for result in ('calculator-result', 'pv-patient-view', 'pv-simulation-view'):
                self.assertEqual(by_id[result][2], ('Calculator result',))
                self.assertLess(order.index(result), methodology_index)
            for result in ('pv-patient-view', 'pv-simulation-view'):
                self.assertIn('hidden', by_id[result][1])
            self.assertEqual(by_id['echo-mobile-dialog'][0], 'dialog')
            self.assertIn('hidden', by_id['echo-mobile-dock'][1])
            self.assertTrue(any(tag == 'button' and attrs.get('aria-controls') == 'echo-mobile-dialog'
                                for tag, attrs, _ in page))
            self.assertEqual(by_id['pv-simulation'][2], ('pv-analysis', 'pv-education'))
            self.assertEqual(by_id['field-sbp'][2], ('calculator-form',))
            for field in ('sbp', 'dbp', 'hr', 'bsa', 'ivc_exp', 'ivc_insp',
                          'lvot_d', 'lvot_vti', 'e_lat', 'e_sep', 'e_vel', 'a_vel'):
                ref_id = 'reference-' + field
                self.assertIn(ref_id, by_id['field-' + field][1]['aria-describedby'].split())
                self.assertEqual(by_id[ref_id][0], 'small')
                self.assertEqual(by_id[ref_id][1]['class'], 'echo-reference')
            for key in ('edv', 'esv', 'lvedp', 'pep', 'lvet'):
                _, attrs, parents = by_id['pv-' + key]
                expected = ('pv-analysis', 'pv-basic', 'pv-loop-form')
                if key in ('pep', 'lvet'):
                    expected = ('pv-analysis', 'pv-advanced', 'pv-advanced-form')
                self.assertEqual(parents, expected)
                self.assertNotIn('required', attrs)
                ref_id = 'pv-' + key + '-reference'
                self.assertIn(ref_id, attrs['aria-describedby'].split())
                self.assertEqual(by_id[ref_id][0], 'small')
            outputs = [attrs for _, attrs, _ in page if attrs.get('class') == 'pv-results']
            self.assertEqual(len(outputs), 1)
            self.assertIn('hidden', outputs[0])
            self.assertNotRegex(route.read_text(encoding='utf-8'), '[–—]')
            self.assertTrue(all((root / asset).is_file() for asset in [
                'pv-loop-ui.js', 'pv-loop-chart.mjs', 'pv-loop.mjs', 'pv-mechanics.mjs',
                'pv-simulation.mjs', 'pv-exports.mjs', 'pv-analysis.css',
                'echo-mobile-results.js', 'echo-mobile-results.css',
            ]))
            for other in root.rglob('index.html'):
                if other != route:
                    content = other.read_text(encoding='utf-8')
                    self.assertNotIn('id="pv-analysis"', content)
                    self.assertNotIn('echo-mobile-results', content)
                    self.assertNotIn('class="echo-reference"', content)
