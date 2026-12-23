"""Read editable clinical areas separately from the scoring definitions."""

import json
import re


def read_settings(path):
    if not path.is_file():
        return {}
    value = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(value, dict):
        raise ValueError(f'Expected an object in {path.name}')
    return value


def clean_area(value):
    area = ' '.join(value.split()) if isinstance(value, str) else ''
    if area.casefold() in {'preventive cardiology', 'cardiovascular prevention'}:
        return 'Cardiovascular prevention'
    return area


def load_calculator_areas(root, definitions):
    content = root / 'content'
    areas_by_slug = {}
    names = {}
    for definition in definitions:
        slug = definition['slug']
        settings = read_settings(content / 'calculators' / f'{slug}.json')
        area_values = settings.get('areas') or []
        if not isinstance(area_values, list):
            raise ValueError(f'Clinical areas for {slug} must be a list')
        cleaned = [area for value in area_values if (area := clean_area(value))]
        labels = [names.setdefault(area.casefold(), area)
                  for area in cleaned or [clean_area(definition['category'])]]
        areas_by_slug[slug] = list(dict.fromkeys(labels))

    folder_colors = {}
    for folder in read_settings(content / 'calculator-folders.json').get('folders') or []:
        name = names.get(clean_area(folder.get('area')).casefold())
        color = folder.get('color')
        if name and isinstance(color, str) and re.fullmatch(r'#[0-9A-Fa-f]{6}', color):
            folder_colors[name] = color
    return areas_by_slug, folder_colors
