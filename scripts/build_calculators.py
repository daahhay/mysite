"""Build the separate calculator directory and individual static documents."""
import html
import json
import runpy
import shutil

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
    'cardio-2026.mjs', 'ecmo-calculators.mjs', 'pv-loop.mjs', 'pv-loop-ui.js', 'pv-loop-chart.mjs',
    'pv-mechanics.mjs', 'pv-simulation.mjs', 'pv-exports.mjs', 'pv-analysis.css',
    'echo-mobile-results.js', 'echo-mobile-results.css',
    'hf-prediction.mjs', 'lab-conversions.mjs', 'gi-bleeding.mjs', 'bedside-screening.mjs',
)

def build_calculators(root, output, frame):
    source = root / 'calculators'
    definitions = [
        definition
        for name in CALCULATOR_DEFINITIONS
        for definition in json.loads((source / name).read_text(encoding='utf-8'))
    ]
    load_areas = runpy.run_path(str(root / 'scripts/calculator_areas.py'))['load_calculator_areas']
    areas_by_slug, folder_colors = load_areas(root, definitions)
    target = output / 'calculators'
    target.mkdir()
    for name in CALCULATOR_ASSETS:
        shutil.copy2(source / name, target / name)
    def esc(value):
        return html.escape(str(value),quote=True)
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
        footer = ('<span>Clinical tools · References on each calculator</span>' if slug else
                  '<a href="https://app.pagescms.org/github/daahhay/mysite/main/collection/calculator_areas">Manage clinical areas</a>')
        rendered = rendered.replace('<a href="/blog/edit/">Manage blog</a>', footer)
        if slug == 'echocardiography-hemodynamics':
            rendered = rendered.replace('</head>', '<link rel="stylesheet" href="/calculators/pv-analysis.css"><link rel="stylesheet" href="/calculators/echo-mobile-results.css"></head>')
        return rendered.replace('</body>','<script type="module" src="/calculators/app.js"></script></body>')
    pv_analysis = (source / 'pv-analysis.html').read_text(encoding='utf-8')
    pv_methodology = (source / 'pv-methodology.html').read_text(encoding='utf-8')
    rows = []
    counts = {}
    for i, d in enumerate(definitions, start=1):
        areas = areas_by_slug[d['slug']]
        for area in areas:
            counts[area] = counts.get(area, 0) + 1
        topics = ''.join(f'<span class="category">{esc(area)}</span>' for area in areas)
        if d.get('external_url'):
            topics += '<span class="category">External calculator</span>'
        search_terms = ' '.join([d['title'], d['slug'], d['summary'], *areas])
        rows.append(f'''<li class="calculator-row" data-areas="{esc(json.dumps(areas, ensure_ascii=False))}" data-search="{esc(search_terms)}">
<a href="/calculators/{esc(d["slug"])}/"><span class="row-number" aria-hidden="true">{i:02}</span><div><h2>{esc(d["title"])}</h2><p>{esc(d["summary"])}</p><div class="calculator-topics">{topics}</div></div></a></li>''')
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
<div class="library-controls"><label>Find a calculator<input id="calculator-search" type="search" placeholder="Search name, condition or specialty…" autocomplete="off"></label><label>Clinical area<select id="calculator-category"><option value="">All areas</option>{"".join(categories)}</select></label></div>
<div class="library-toolbar">
<p id="library-count" class="muted" role="status">{len(definitions)} calculators</p>
<div id="library-view" class="library-view" role="group" aria-label="Calculator view" hidden>
<button type="button" data-library-view="folders" aria-pressed="false">Folders</button><button type="button" data-library-view="list" aria-pressed="true">List</button>
</div></div>
<section id="calculator-folders" aria-label="Clinical area folders" hidden>
<details class="folder-colors">
<summary>Folder colors</summary>
<div class="folder-color-panel"><div class="folder-color-grid">{"".join(color_controls)}</div>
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
    for d in definitions:
        folder = target / d['slug']
        folder.mkdir()
        heading=f'''<a class="back-link" href="/calculators/">← All calculators</a>
<section class="calculator-heading"><div class="eyebrow">{esc(" · ".join(areas_by_slug[d["slug"]]))}</div><h1>{esc(d["title"])}</h1><p>{esc(d["summary"])}</p></section>
<p class="clinical-note">{esc(d["note"])}</p>'''
        refs=''.join(f'<li><a href="{esc(r["url"])}" target="_blank" rel="noopener noreferrer">{esc(r["label"])}</a></li>' for r in d['references'])
        evidence=f'''<section class="calculator-evidence"><h2>How it works</h2><p>{esc(d["method"])}</p><h2>Sources</h2><ul>{refs}</ul><p class="muted">Reviewed {esc(d.get('reviewed', '4 November 2026'))}. Supports clinical reasoning; confirm findings and use current local guidance.</p></section>'''
        if external_url := d.get('external_url'):
            if not external_url.startswith('https://'):
                raise ValueError(f'External calculator {d["slug"]} requires an HTTPS URL')
            link = f'<p><a class="button" href="{esc(external_url)}" target="_blank" rel="noopener noreferrer">Open external calculator</a></p>'
            (folder / 'index.html').write_text(page(d['title'], d['slug'], heading + link + evidence))
            continue
        fields=[]
        inline_selects = {f['inline_with']: f for f in d['fields'] if 'inline_with' in f}
        for f in d['fields']:
            if 'inline_with' in f:
                continue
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
                required='' if f.get('optional') else ' required'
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
        payload=json.dumps(d,ensure_ascii=False).replace('<','\\u003c')
        analysis = pv_analysis if d['slug'] == 'echocardiography-hemodynamics' else ''
        form_button = '' if analysis else '<button type="submit" class="calculate-button">Calculate result</button>'
        layout_class = 'calculator-layout calculator-layout--echo' if analysis else 'calculator-layout'
        form_hint = ('Results update as you enter measurements in this browser.' if analysis else
                     'Complete each required input. Results are calculated in this browser.')
        result_hint = ('Enter measurements to see the available results.' if analysis else
                       'Enter patient information and select Calculate result.')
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
        reference_note = (f'<p class="echo-reference echo-reference-note">{esc(d["reference_note"])}</p>'
                          if d.get('reference_note') else '')
        body=f'''{heading}
<div class="{layout_class}"><form id="calculator-form" novalidate><div class="form-heading"><h2>Patient inputs</h2><button type="reset" class="reset-button">Reset</button></div><p class="muted">{form_hint}</p>{reference_note}
{''.join(fields)}<p id="form-error" class="form-error" role="alert" tabindex="-1"></p>{form_button}</form>
{analysis}
<aside class="result-panel" aria-label="Calculator result"><div id="calculator-result" aria-live="polite"><span class="eyebrow">RESULT</span><h2>Ready when you are.</h2><p>{result_hint}</p></div>{pv_results}</aside></div>
{mobile_results}{methodology}{evidence}
<script type="application/json" id="calculator-definition">{payload}</script><noscript><p>Enable JavaScript to calculate results.</p></noscript>'''
        (folder/'index.html').write_text(page(d['title'],d['slug'],body))
