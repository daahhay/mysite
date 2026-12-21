import {calculate, fieldApplies, validate} from './engine.mjs?v=clinical-calculators-2026-12';

const normalize = text => text.normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ');
const search = document.querySelector('#calculator-search');
if (search) {
  const category = document.querySelector('#calculator-category');
  const list = document.querySelector('#calculator-list');
  const folderSection = document.querySelector('#calculator-folders');
  const viewControl = document.querySelector('#library-view');
  const viewButtons = [...viewControl.querySelectorAll('button')];
  const opened = document.querySelector('#open-calculator-folder');
  const openedTitle = document.querySelector('#calculator-folder-title');
  const closeButton = document.querySelector('#close-calculator-folder');
  const count = document.querySelector('#library-count');
  const empty = document.querySelector('#library-empty');
  const rows = [...list.querySelectorAll('.calculator-row')].map(element => ({
    element,
    areas: JSON.parse(element.dataset.areas),
    searchText: normalize(element.dataset.search)
  }));
  const folders = new Map([...folderSection.querySelectorAll('.calculator-folder')].map(button => [
    button.dataset.area, {button, item: button.parentElement, count: button.querySelector('.folder-count')}
  ]));
  const colors = [...folderSection.querySelectorAll('[data-area-color]')];
  function preference(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch { // The view still works when browser storage is disabled.
      return null;
    }
  }
  const viewKey = 'calculator-library-view';
  const colorKey = name => 'calculator-folder-color:' + name;
  const countLabel = n => n + (n === 1 ? ' calculator' : ' calculators');
  let view = preference(viewKey) === 'list' ? 'list' : 'folders';
  let openArea = null;

  function render() {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    const activeArea = openArea || category.value;
    const showingFolders = view === 'folders' && !openArea;
    let matches = 0;
    const totals = new Map();
    for (const {element, areas, searchText} of rows) {
      const matchesFilter = terms.every(term => searchText.includes(term)) &&
        (!activeArea || areas.includes(activeArea));
      element.hidden = !matchesFilter;
      if (matchesFilter) {
        matches++;
        for (const area of areas) totals.set(area, (totals.get(area) || 0) + 1);
      }
    }
    let visibleFolders = 0;
    for (const [area, folder] of folders) {
      const total = totals.get(area) || 0;
      folder.item.hidden = !total || Boolean(category.value && category.value !== area);
      folder.count.textContent = countLabel(total);
      if (!folder.item.hidden) visibleFolders++;
    }
    count.textContent = countLabel(matches) + (showingFolders
      ? ' in ' + visibleFolders + (visibleFolders === 1 ? ' folder' : ' folders') : '');
    list.hidden = showingFolders;
    folderSection.hidden = !showingFolders || !visibleFolders;
    opened.hidden = !openArea;
    openedTitle.textContent = openArea || '';
    empty.hidden = matches !== 0;
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.libraryView === view));
    }
  }
  function changeView(next) {
    if (view === next) return;
    view = next;
    openArea = null;
    preference(viewKey, view);
    render();
  }
  for (const button of viewButtons) {
    button.addEventListener('click', () => changeView(button.dataset.libraryView));
  }
  for (const [area, folder] of folders) {
    folder.button.addEventListener('click', () => {
      openArea = area;
      render();
      openedTitle.focus();
    });
  }
  closeButton.addEventListener('click', () => {
    const previous = folders.get(openArea);
    openArea = null;
    render();
    if (previous && !previous.item.hidden) previous.button.focus();
    else search.focus();
  });
  function applyColor(input) {
    folders.get(input.dataset.areaColor).button.style.setProperty('--folder-color', input.value);
  }
  for (const input of colors) {
    const stored = preference(colorKey(input.dataset.areaColor));
    if (stored && /^#[0-9a-f]{6}$/i.test(stored)) input.value = stored;
    applyColor(input);
    input.addEventListener('input', () => {
      applyColor(input);
      preference(colorKey(input.dataset.areaColor), input.value);
    });
  }
  document.querySelector('#reset-folder-colors').addEventListener('click', () => {
    for (const input of colors) {
      preference(colorKey(input.dataset.areaColor), null);
      input.value = input.defaultValue;
      applyColor(input);
    }
  });
  search.addEventListener('input', render);
  category.addEventListener('change', () => {
    openArea = null;
    render();
  });
  viewControl.hidden = false;
  render();
}
const form = document.querySelector('#calculator-form');
if (form) {
  const definition = JSON.parse(document.querySelector('#calculator-definition').textContent);
  const result = document.querySelector('#calculator-result');
  const error = document.querySelector('#form-error');
  const initial = result.innerHTML;
  const liveEcho = definition.slug === 'echocardiography-hemodynamics';
  const partialDefinition = liveEcho ? {
    ...definition,
    fields: definition.fields.map(field => ({...field, optional: true}))
  } : null;
  const add = (parent, tag, text, className) => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  };
  function clear() {result.innerHTML = initial; error.textContent = '';}
  function readValues() {
    const data = new FormData(form);
    return Object.fromEntries(definition.fields.map(({id}) => {
      const value = data.get(id);
      return [id, value === null || value.trim() === '' ? null : Number(value)];
    }));
  }
  function syncFields() {
    let values = readValues();
    for (const field of definition.fields) {
      if (!field.when || field.inline_with) continue;
      const wrapper = form.querySelector('[data-field="' + field.id + '"]');
      const visible = fieldApplies(field, values);
      if (wrapper.hidden === !visible) continue;
      wrapper.hidden = !visible;
      wrapper.querySelectorAll('input, select').forEach(control => { control.disabled = !visible; });
      values = readValues();
    }
    if (definition.slug === 'qtc') {
      form.querySelector('[data-field="qt"] .number-control span').textContent =
        values.qt_unit ? 'small boxes' : 'ms';
    }
  }
  function updateEcho() {
    const values = readValues();
    let inputError = '';
    for (const field of definition.fields) {
      const control = form.elements.namedItem(field.id);
      if (control.validity.valid || control.validity.valueMissing) continue;
      values[field.id] = null;
      inputError ||= field.label + '. ' + control.validationMessage;
    }
    const message = inputError || validate(partialDefinition, values);
    if (error.textContent !== message) error.textContent = message;
    const answer = calculate(definition.slug, values);
    if (answer.metrics.length) renderResult(answer);
    else if (result.innerHTML !== initial) result.innerHTML = initial;
  }
  function renderResult(answer) {
    result.replaceChildren();
    add(result,'span', answer.incomplete ? 'DOCUMENTED RESULT' : 'RESULT','eyebrow');
    if (answer.score != null) {
      add(result,'div',answer.probability ? answer.score.toFixed(1)+'%' : String(answer.score),'score');
    }
    if (answer.unit) add(result,'p',answer.unit,'score-unit');
    if (answer.maximum) add(result,'p','of '+answer.maximum+' points','score-unit');
    if (answer.estimatedProbability) {
      add(result,'div',answer.estimatedProbability,'probability-estimate');
      add(result,'p','Estimated HFpEF probability','probability-label');
      const note = add(result,'p','Approximate reading from the original study’s probability chart. ','field-help');
      const source = add(note,'a','View source');
      source.href = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6202181/#F1';
    }
    add(result,'h2',answer.category);
    add(result,'p',answer.detail);
    let metricParent = result;
    let metricGroup;
    for (const metric of answer.metrics || []) {
      if (metric.group !== metricGroup) {
        metricGroup = metric.group;
        metricParent = metricGroup ? add(result, 'section', '', 'result-metric-group') : result;
        if (metricGroup) add(metricParent, 'h3', metricGroup);
      }
      const line = add(metricParent, 'div', '', 'breakdown-row result-metric');
      const label = add(line, 'span', metric.label);
      const reference = definition.result_references?.[metric.label];
      if (reference) add(label, 'small', reference, 'echo-reference');
      add(line, 'strong', metric.value);
    }
    if (answer.outcomes) {
      add(result,'p','Baseline score group: '+answer.scoreGroup,'field-help');
      const comparison = add(result,'div','','outcome-comparison');
      for (const outcome of answer.outcomes) {
        const section = add(comparison,'section','','outcome');
        add(section,'h3',outcome.label);
        for (const [label,value,kind] of [['Medical therapy alone',outcome.medical,'medical'],['TEER + medical therapy',outcome.teer,'teer']]) {
          const line = add(section,'div','','outcome-line');
          add(line,'span',label);
          add(line,'strong',value.toFixed(1)+'%');
          const track = add(section,'div','','outcome-track');
          track.setAttribute('aria-hidden','true');
          const bar = add(track,'div','',kind);
          bar.style.width = value+'%';
        }
      }
      add(result,'p','Trial averages do not guarantee an individual treatment benefit.','field-help');
    }
    if (answer.rows.length) {
      const details = add(result,'details','');
      add(details,'summary',answer.probability ? 'Model contributions' : 'Score breakdown');
      for (const row of answer.rows) {
        const line = add(details,'div','','breakdown-row');
        add(line,'span',row.label);
        add(line,'strong',answer.probability ? row.points.toFixed(4) : String(row.points));
        if (row.explanation) add(details,'p',row.explanation,'field-help');
      }
      if (answer.probability) add(details,'p','Log odds = '+answer.logOdds.toFixed(6),'field-help');
    }
  }

  syncFields();
  if (liveEcho) {
    updateEcho();
    window.addEventListener('pageshow', updateEcho);
  }
  form.addEventListener('input', event => {
    if (event.target.form !== form) return;
    syncFields();
    if (liveEcho) updateEcho();
    else clear();
  });
  form.addEventListener('reset', () => {clear(); requestAnimationFrame(syncFields);});
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (liveEcho) {
      updateEcho();
    } else {
      const values = readValues();
      const message = validate(definition, values);
      if (message || !form.checkValidity()) {
        result.innerHTML = initial;
        error.textContent = message || 'Check the highlighted inputs.';
        form.reportValidity();
        error.focus();
        return;
      }
      error.textContent = '';
      renderResult(calculate(definition.slug, values));
    }

    result.tabIndex = -1;
    result.focus({preventScroll:true});
    if (liveEcho || matchMedia('(max-width: 850px)').matches) {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      result.scrollIntoView({behavior, block: 'start'});
    }
  });
}
