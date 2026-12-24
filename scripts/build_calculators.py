"""Build the separate calculator directory and individual static documents."""
from datetime import date
import html
import json
import runpy
import shutil
import unicodedata

CALCULATOR_DEFINITIONS = (
    'data.json', 'echo-hemodynamics.json', 'pressure-hemodynamics.json',
    'ecg-syncope.json', 'risk-models.json', 'clinical-tools-2026.json',
    'acute-2026.json', 'cardio-2026.json', 'ecmo-calculators.json',
    'hf-prediction.json', 'lab-conversions.json', 'gi-bleeding.json', 'bedside-screening.json',
)
CALCULATOR_ASSETS = (
    'app.js', 'engine.mjs', 'clinical-scores.mjs', 'calculators.css',
    'echo-hemodynamics.mjs', 'pressure-hemodynamics.mjs', 'ecg-syncope.mjs',
    'risk-models.mjs', 'clinical-tools-2026.mjs', 'acute-2026.mjs',
    'cardio-2026.mjs', 'mcrs-curves.mjs', 'ecmo-calculators.mjs', 'pv-loop.mjs', 'pv-loop-ui.js', 'pv-loop-chart.mjs',
    'pv-mechanics.mjs', 'pv-simulation.mjs', 'pv-exports.mjs', 'pv-analysis.css',
    'echo-mobile-results.js', 'echo-mobile-results.css',
    'hf-prediction.mjs', 'lab-conversions.mjs', 'gi-bleeding.mjs', 'bedside-screening.mjs',
)

def validate_review_metadata(definition):
    slug = definition['slug']
    reviewed = definition.get('reviewed')
    try:
        if not isinstance(reviewed, str):
            raise ValueError()
        parsed = date.fromisoformat(reviewed)
        if parsed.isoformat() != reviewed:
            raise ValueError()
    except ValueError:
        raise ValueError(
            f'Calculator {slug}: provide an explicit, valid reviewed date in YYYY-MM-DD format'
        ) from None
    if 'source_version' in definition:
        version = definition['source_version']
        if not isinstance(version, str) or not version.strip():
            raise ValueError(f'Calculator {slug}: source_version must be nonempty text')
    return parsed


def build_calculators(root, output, frame, posts=()):
    source = root / 'calculators'
    definitions = [
        definition
        for name in CALCULATOR_DEFINITIONS
        for definition in json.loads((source / name).read_text(encoding='utf-8'))
    ]
    review_dates = {d['slug']: validate_review_metadata(d) for d in definitions}
    load_areas = runpy.run_path(str(root / 'scripts/calculator_areas.py'))['load_calculator_areas']
    areas_by_slug, folder_colors = load_areas(root, definitions)
    library = json.loads((source / 'library.json').read_text(encoding='utf-8'))
    paths = json.loads((source / 'library-icons.json').read_text(encoding='utf-8'))
    specialties = library['specialties']
    target = output / 'calculators'
    target.mkdir()
    for name in CALCULATOR_ASSETS:
        shutil.copy2(source / name, target / name)
    def esc(value):
        return html.escape(str(value),quote=True)
    def icon(name):
        return (f'<svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
                f'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
                f'<path d="{esc(paths[name])}"/></svg>')

    def favorite(definition):
        return (f'<button type="button" class="favorite-toggle" data-favorite="{esc(definition["slug"])}" '
                f'aria-label="Favorite {esc(definition["title"])}" aria-pressed="false" hidden>'
                f'{icon("star")}</button>')

    def select(field, attributes=''):
        required = '' if field.get('optional') else ' required'
        empty_option = ''
        if field.get('placeholder') or field.get('optional'):
            selected = '' if 'default' in field else ' selected'
            empty_option = f'<option value=""{selected}>Choose an option</option>'
        options = ''.join(
            f'<option value="{option["value"]}"'
            f'{" selected" if option["value"] == field.get("default") else ""}>{esc(option["label"])}</option>'
            for option in field['options']
        )
        return f'<select id="field-{field["id"]}" name="{field["id"]}"{required}{attributes}>{empty_option}{options}</select>'
    def page(title, slug, body):
        url = '/calculators/' + (slug + '/' if slug else '')
        rendered = frame(title, 'Clinical calculators and decision tools.',url,body)
        rendered = rendered.replace('<link rel="stylesheet" href="/blog/blog.css">','<link rel="stylesheet" href="/blog/blog.css"><link rel="stylesheet" href="/calculators/calculators.css">')
        if slug == 'echocardiography-hemodynamics':
            rendered = rendered.replace('</head>', '<link rel="stylesheet" href="/calculators/pv-analysis.css"><link rel="stylesheet" href="/calculators/echo-mobile-results.css"></head>')
        return rendered.replace('</body>','<script type="module" src="/calculators/app.js"></script></body>')
    pv_analysis = (source / 'pv-analysis.html').read_text(encoding='utf-8')
    pv_methodology = (source / 'pv-methodology.html').read_text(encoding='utf-8')
    rows = []
    counts = {}
    ordered = sorted(definitions, key=lambda d: unicodedata.normalize('NFKC', d['title']).casefold())
    for d in ordered:
        areas = areas_by_slug[d['slug']]
        for area in areas:
            counts[area] = counts.get(area, 0) + 1
        topics = ' · '.join(esc(area) for area in areas)
        if d.get('external_url'):
            topics += ' · External calculator'
        aliases = [specialties[area] for area in areas if area in specialties]
        search_terms = ' '.join([d['title'], d['slug'], d['summary'], *areas, *aliases,
                                 library['aliases'].get(d['slug'], '')])
        rows.append(f'''<li class="calculator-row" data-areas="{esc(json.dumps(areas, ensure_ascii=False))}" data-search="{esc(search_terms)}">
<a href="/calculators/{esc(d["slug"])}/"><h3>{esc(d["title"])}</h3><span class="tool-summary">{esc(d["summary"])}</span><span class="calculator-topics">{topics}</span></a>
{favorite(d)}</li>''')
    categories = []
    folders = []
    color_controls = []
    for area, count in sorted(counts.items(), key=lambda item: item[0].casefold()):
        color = esc(folder_colors.get(area, '#8eaa80'))
        label = esc(area)
        count_label = f'{count} calculator' + ('s' if count != 1 else '')
        categories.append(f'<option>{label}</option>')
        folders.append(f'''<li><button type="button" class="calculator-folder" data-area="{label}" style="--folder-color:{color}" aria-controls="calculator-list">
<span class="folder-icon" aria-hidden="true"><span class="folder-back"></span><span class="folder-paper"></span><span class="folder-front"></span></span>
<span class="folder-label">{label}</span><span class="folder-count">{count_label}</span></button></li>''')
        color_controls.append(f'<label><span>{label}</span><input type="color" value="{color}" data-area-color="{label}"></label>')
    body=f'''<section class="calc-hero"><h1>Medical calculators</h1></section>
<div class="library-controls">
<label class="tool-search">{icon('search')}<input id="calculator-search" type="search" aria-label="Find a calculator" aria-keyshortcuts="/" placeholder="Search by name, condition or specialty" autocomplete="off"><kbd aria-hidden="true">/</kbd></label>
<select id="calculator-category" aria-label="Clinical area"><option value="">All clinical areas</option>{"".join(categories)}</select>
</div>
<section id="favorite-calculators" class="tool-shortcuts" hidden><h2>Favorites</h2><ul></ul></section>
<section id="recent-calculators" class="tool-shortcuts" hidden><h2>Recently used</h2><ul></ul></section>
<div class="library-toolbar">
<div class="library-heading"><h2 id="library-title" tabindex="-1">All calculators</h2>
<p id="library-count" class="muted" role="status">{len(definitions)} calculators</p>
<button type="button" id="clear-library" hidden>Clear filters</button></div>
<div id="library-view" class="library-view" role="group" aria-label="Calculator view" hidden>
<button type="button" data-library-view="folders" aria-pressed="false">Folders</button><button type="button" data-library-view="list" aria-pressed="true">List</button>
</div></div>
<section id="calculator-folders" aria-label="Clinical area folders" hidden>
<details class="folder-colors">
<summary>{icon('settings')} Appearance</summary>
<div class="folder-color-panel"><h3>Folder colors</h3><div class="folder-color-grid">{"".join(color_controls)}</div>
<button type="button" id="reset-folder-colors">Reset colors</button></div>
</details>
<ul class="calculator-folder-grid">{"".join(folders)}</ul>
</section>
<div id="open-calculator-folder" class="open-calculator-folder" hidden>
<button id="close-calculator-folder" type="button">Back to folders</button><h2 id="calculator-folder-title" tabindex="-1"></h2>
</div>
<ol class="calculator-list" id="calculator-list">{"".join(rows)}</ol><p id="library-empty" hidden>No matching calculators. Try another name or clinical area.</p>
<p class="clinical-note">Interpret results within each tool’s intended population and alongside the clinical assessment and cited sources.</p>'''
    (target/'index.html').write_text(page('Medical calculators','',body))
    def related_links(slug):
        areas = set(areas_by_slug[slug])
        neighboring = set()
        for family in library['related_areas']:
            if areas.intersection(family):
                neighboring.update(family)
        def relevance(other):
            related = set(areas_by_slug[other['slug']])
            return (len(areas & related), len(neighboring & related))
        peers = [other for other in ordered if other['slug'] != slug and any(relevance(other))]
        peers.sort(key=relevance, reverse=True)
        calculators = ''.join(
            f'<li><a href="/calculators/{esc(other["slug"])}/">{esc(other["title"])}</a></li>'
            for other in peers[:3]
        )
        topics = {area.casefold() for area in areas}
        articles = []
        for post in posts:
            if post['language'] != 'en':
                continue
            linked = any(tool['slug'] == slug for tool in post.get('related_calculators', []))
            if linked or any(topic.casefold() in topics for topic in post['topics']):
                articles.append(f'<li><a href="/blog/{esc(post["slug"])}/">{esc(post["title"])}</a></li>')
        tools = f'<div><h2>Related calculators</h2><ul>{calculators}</ul></div>' if calculators else ''
        reading = f'<div><h2>Related articles</h2><ul>{"".join(articles[:2])}</ul></div>' if articles else ''
        return f'<section class="calculator-related">{tools}{reading}</section>' if tools or reading else ''

    for d in definitions:
        folder = target / d['slug']
        folder.mkdir()
        heading=f'''<div class="calculator-path" data-tool="{esc(d["slug"])}"><nav aria-label="Breadcrumb"><a class="back-link" href="/calculators/">Calculators</a><span aria-hidden="true">/</span><span>{esc(" · ".join(areas_by_slug[d["slug"]]))}</span></nav>{favorite(d)}</div>
<section class="calculator-heading"><h1>{esc(d["title"])}</h1><p>{esc(d["summary"])}</p></section>
<p class="clinical-note">{esc(d["note"])}</p>'''
        refs=''.join(f'<li><a href="{esc(r["url"])}" target="_blank" rel="noopener noreferrer">{esc(r["label"])}</a></li>' for r in d['references'])
        reviewed = review_dates[d['slug']]
        reviewed_text = f'{reviewed.day} {reviewed:%B %Y}'
        source_version = (
            f'<p class="muted">Source version: {esc(d["source_version"])}</p>'
            if 'source_version' in d else ''
        )
        evidence=f'''<section class="calculator-evidence"><h2>How it works</h2><p>{esc(d["method"])}</p><h2>Sources</h2><ul>{refs}</ul>{source_version}<p class="muted">Reviewed <time datetime="{reviewed.isoformat()}">{reviewed_text}</time>. Supports clinical reasoning. Confirm findings and use current local guidance.</p></section>'''
        evidence += related_links(d['slug'])
        if external_url := d.get('external_url'):
            if not external_url.startswith('https://'):
                raise ValueError(f'External calculator {d["slug"]} requires an HTTPS URL')
            link = f'<p><a class="button" href="{esc(external_url)}" target="_blank" rel="noopener noreferrer">Open external calculator</a></p>'
            (folder / 'index.html').write_text(page(d['title'], d['slug'], heading + link + evidence))
            continue
        fields = []
        groups = library['groups'].get(d['slug'], {})
        jump_links = []
        live_echo = d['slug'] == 'echocardiography-hemodynamics'
        inline_selects = {f['inline_with']: f for f in d['fields'] if 'inline_with' in f}
        for f in d['fields']:
            if 'inline_with' in f:
                continue
            if f['id'] in groups:
                group_name = esc(groups[f['id']])
                target_id = f'group-{f["id"]}'
                jump_links.append(f'<a href="#{target_id}">{group_name}</a>')
                if len(jump_links) > 1:
                    fields.append('</div>')
                fields.append(f'<div class="input-group" id="{target_id}" role="group" '
                              f'aria-labelledby="{target_id}-title" tabindex="-1">'
                              f'<h3 id="{target_id}-title">{group_name}<small></small></h3>')
            help_text=f.get('help','')
            if f.get('optional') and not help_text:
                help_text='Optional · leave blank if not measured.'
            hint=f'<p id="help-{f["id"]}" class="field-help">{esc(help_text)}</p>' if help_text else ''
            descriptions = [f'help-{f["id"]}'] if help_text else []
            if reference := f.get('reference'):
                reference_id = f'reference-{f["id"]}'
                hint += f'<small id="{reference_id}" class="echo-reference">{esc(reference)}</small>'
                descriptions.append(reference_id)
            described = f' aria-describedby="{" ".join(descriptions)}"' if descriptions else ''
            if f.get('type')=='number':
                required='' if f.get('optional') or live_echo else ' required'
                unit = inline_selects.get(f['id'])
                if unit:
                    suffix = select(unit, f' aria-label="{esc(unit["label"])}"')
                else:
                    suffix = f'<span>{esc(f["unit"])}</span>'
                control=f'<label for="field-{f["id"]}">{esc(f["label"])}</label>{hint}<div class="number-control"><input id="field-{f["id"]}" name="{f["id"]}" type="number" min="{f["min"]}" max="{f["max"]}" step="{f["step"]}" inputmode="decimal"{required}{described}>{suffix}</div>'
                fields.append(f'<div class="field" data-field="{f["id"]}">'+control+'</div>')
            elif f.get('type')=='select':
                fields.append(f'<div class="field" data-field="{f["id"]}"><label for="field-{f["id"]}">{esc(f["label"])}</label>{hint}{select(f, described)}</div>')
            else:
                options = []
                required = '' if f.get('optional') else ' required'
                for o in f['options']:
                    label = esc(o['label'])
                    if o.get('alternate'):
                        label += f'<small>({esc(o["alternate"])})</small>'
                    checked = ' checked' if o['value'] == f.get('default') else ''
                    options.append(f'<label class="choice"><input type="radio" name="{f["id"]}" value="{o["value"]}"{checked}{required}{described}><span>{label}</span></label>')
                group = 'choices lab-ranges' if f.get('display') == 'lab-ranges' else 'choices'
                fields.append(f'<fieldset class="field" data-field="{f["id"]}"><legend>{esc(f["label"])}</legend>{hint}<div class="{group}">{"".join(options)}</div></fieldset>')
        if jump_links:
            fields.append('</div>')
        group_navigation = ('<details class="section-jump" hidden><summary>Jump to section</summary>'
                            '<nav class="group-navigation" aria-label="Input sections">'
                            + ''.join(jump_links) + '</nav></details>') if jump_links else ''
        payload=json.dumps(d,ensure_ascii=False).replace('<','\\u003c')
        analysis = pv_analysis if d['slug'] == 'echocardiography-hemodynamics' else ''
        form_button = '' if analysis else (
            '<div class="calculator-actions"><span class="mobile-progress"></span>'
            '<button type="submit" class="calculate-button">Calculate result</button></div>'
        )
        layout_class = 'calculator-layout calculator-layout--echo' if analysis else 'calculator-layout'
        form_hint = ('Results update as you enter measurements in this browser.' if analysis else
                     'Complete each required input. Results are calculated in this browser.')
        result_hint = ('Enter measurements to see the available results.' if analysis else
                       'Complete the required fields to calculate a result.')
        if d['slug'] == 'hfa-peff':
            result_hint = 'Include at least one echocardiographic or biomarker measurement.'
        elif d['slug'] == 'vasoactive-inotropic-score':
            result_hint = 'Enter the doses in use.'
        pv_results = ('<section id="pv-patient-view" aria-label="Patient pressure-volume analysis" hidden></section>'
                      '<section id="pv-simulation-view" aria-label="Educational simulation results" hidden></section>'
                      if analysis else '')
        methodology = pv_methodology if analysis else ''
        mobile_results = '''
<div class="echo-mobile-dock" id="echo-mobile-dock" hidden>
  <div class="echo-mobile-preview" id="echo-mobile-preview"></div>
  <button type="button" class="echo-mobile-open" aria-haspopup="dialog" aria-controls="echo-mobile-dialog">All results</button>
</div>
<dialog class="echo-mobile-dialog" id="echo-mobile-dialog" aria-labelledby="echo-mobile-title">
  <header class="echo-mobile-heading">
    <h2 id="echo-mobile-title">Calculator results</h2>
    <button type="button" class="echo-mobile-close" autofocus>Close</button>
  </header>
  <div class="echo-mobile-content"></div>
</dialog>
<script type="module" src="/calculators/echo-mobile-results.js"></script>
''' if analysis else ''
        reference_note = ('<details class="reference-info"><summary>About reference ranges</summary>'
                          f'<p class="echo-reference echo-reference-note">{esc(d["reference_note"])}</p></details>'
                          if d.get('reference_note') else '')
        form_tools = (f'<div class="form-tools">{group_navigation}{reference_note}</div>'
                      if reference_note or group_navigation else '')
        body=f'''{heading}
<div class="{layout_class}"><form id="calculator-form" novalidate><div class="form-heading"><h2>Patient inputs</h2><button type="reset" class="reset-button">Reset</button></div><p class="muted">{form_hint}</p>{form_tools}
{''.join(fields)}<p id="form-error" class="form-error" role="alert" tabindex="-1"></p>{form_button}</form>
{analysis}
<aside class="result-panel" aria-label="Calculator result"><div id="calculator-result" aria-live="polite"><span class="eyebrow">RESULT</span><h2>Awaiting patient inputs</h2><p class="input-progress"></p><p>{result_hint}</p></div>
<button id="copy-result" type="button" hidden>{icon("copy")}Copy result</button><span class="copy-status" role="status"></span>{pv_results}</aside></div>
{mobile_results}{methodology}{evidence}
<script type="application/json" id="calculator-definition">{payload}</script><noscript><p>Enable JavaScript to calculate results.</p></noscript>'''
        (folder/'index.html').write_text(page(d['title'],d['slug'],body))
