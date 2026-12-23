import json
from pathlib import Path
import runpy
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
load_calculator_areas = runpy.run_path(str(ROOT / 'scripts/calculator_areas.py'))['load_calculator_areas']


class CalculatorAreasTests(unittest.TestCase):
    def test_editable_areas_and_colors(self):
        definitions = [
            {'slug': 'first', 'category': 'Default first'},
            {'slug': 'second', 'category': 'Default second'},
            {'slug': 'third', 'category': 'Default third'},
        ]
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            settings = root / 'content/calculators'
            settings.mkdir(parents=True)
            (settings / 'first.json').write_text(json.dumps({
                'areas': [' Research ', 'Cardiac   imaging', 'research', '   '],
            }))
            (settings / 'second.json').write_text(json.dumps({'areas': ['RESEARCH']}))
            (settings.parent / 'calculator-folders.json').write_text(json.dumps({
                'folders': [
                    {'area': ' Research ', 'color': '#426A58'},
                    {'area': 'Cardiac imaging', 'color': 'red;position:fixed'},
                    {'area': 'Unused folder', 'color': '#123456'},
                ],
            }))

            areas, colors = load_calculator_areas(root, definitions)

            self.assertEqual(areas, {
                'first': ['Research', 'Cardiac imaging'],
                'second': ['Research'],
                'third': ['Default third'],
            })
            self.assertEqual(colors, {'Research': '#426A58'})

    def test_prevention_areas_are_merged(self):
        definitions = [
            {'slug': 'first', 'category': 'Preventive Cardiology'},
            {'slug': 'second', 'category': 'Cardiovascular prevention'},
        ]
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            settings = root / 'content/calculators'
            settings.mkdir(parents=True)
            (settings / 'second.json').write_text(json.dumps({
                'areas': ['Preventive Cardiology', 'Cardiovascular prevention'],
            }))
            (settings.parent / 'calculator-folders.json').write_text(json.dumps({
                'folders': [{'area': 'Preventive Cardiology', 'color': '#426A58'}],
            }))

            areas, colors = load_calculator_areas(root, definitions)
            self.assertEqual(areas, {
                'first': ['Cardiovascular prevention'],
                'second': ['Cardiovascular prevention'],
            })
            self.assertEqual(colors, {'Cardiovascular prevention': '#426A58'})
