import {calculate, fieldApplies, validate} from './engine.mjs?v=mcrs-curves-1';
import {renderMcrsCurves} from './mcrs-curves.mjs';

const normalize = text => text.normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ');
function preference(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // All calculator functions also work without browser storage.
    return null;
  }
}
function toolList(key) {
  try {
    const ids = JSON.parse(preference(key));
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

const favoritesKey = 'calculator-favorites';
const recentKey = 'calculator-recent';
const currentTool = document.querySelector('[data-tool]')?.dataset.tool;
const stars = [...document.querySelectorAll('[data-favorite]')];
let favorites = new Set(toolList(favoritesKey));
function updateStars() {
  for (const button of stars) {
    const selected = favorites.has(button.dataset.favorite);
    button.setAttribute('aria-pressed', String(selected));
    button.title = selected ? 'Remove from favorites' : 'Add to favorites';
    button.hidden = false;
  }
}
for (const button of stars) {
  button.addEventListener('click', () => {
    const id = button.dataset.favorite;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    preference(favoritesKey, JSON.stringify([...favorites]));
    updateStars();
    renderShortcuts();
  });
}

const search = document.querySelector('#calculator-search');
function renderShortcuts() {
  if (!search) return;
  const ids = new Map(stars.map(button => [button.dataset.favorite, button.parentElement]));
  function populate(selector, slugs) {
    const section = document.querySelector(selector);
    const list = section.querySelector('ul');
    list.replaceChildren();
    for (const slug of slugs) {
      const row = ids.get(slug);
      if (!row) continue;
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = row.querySelector('a').href;
      link.textContent = row.querySelector('h3').textContent;
      item.append(link);
      list.append(item);
    }
    section.hidden = !list.childElementCount || Boolean(search.value.trim());
  }
  populate('#favorite-calculators', favorites);
  populate('#recent-calculators', toolList(recentKey).slice(0, 5));
}
function syncPreferences() {
  favorites = new Set(toolList(favoritesKey));
  updateStars();
  renderShortcuts();
}
window.addEventListener('storage', event => {
  if (event.key === favoritesKey || event.key === recentKey || event.key === null) syncPreferences();
});
window.addEventListener('pageshow', event => {
  if (currentTool) {
    const recent = toolList(recentKey).filter(id => id !== currentTool);
    preference(recentKey, JSON.stringify([currentTool, ...recent].slice(0, 5)));
  }
  if (event.persisted) syncPreferences();
});
updateStars();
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
    searchText: normalize(element.dataset.search),
    compactTitle: normalize(element.querySelector('h3').textContent).replaceAll(' ', '')
  }));
  const folders = new Map([...folderSection.querySelectorAll('.calculator-folder')].map(button => [
    button.dataset.area, {button, item: button.parentElement, count: button.querySelector('.folder-count')}
  ]));
  const colors = [...folderSection.querySelectorAll('[data-area-color]')];
  const viewKey = 'calculator-library-view';
  const colorKey = name => 'calculator-folder-color:' + name;
  const countLabel = n => n + (n === 1 ? ' calculator' : ' calculators');
  let view = preference(viewKey) === 'list' ? 'list' : 'folders';
  let openArea = null;
  const clearFilters = document.getElementById('clear-library');
  const title = document.getElementById('library-title');

  clearFilters.addEventListener('click', () => {
    search.value = category.value = '';
    openArea = null;
    render();
    search.focus();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || event.metaKey || event.altKey || event.ctrlKey ||
        event.target.isContentEditable || event.target.closest('input, textarea, select')) return;
    event.preventDefault();
    search.focus();
    search.select();
  });

  function render() {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    const searching = Boolean(search.value.trim());
    if (searching) openArea = null;
    const activeArea = openArea || category.value;
    const showingFolders = view === 'folders' && !openArea && !searching;
    let matches = 0;
    const totals = new Map();
    for (const {element, areas, searchText, compactTitle} of rows) {
      const matchesFilter = terms.every(term => searchText.includes(term) || compactTitle.includes(term)) &&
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
    title.textContent = showingFolders ? 'Browse by specialty' : (searching ? 'Search results' : category.value || 'All calculators');
    title.hidden = Boolean(openArea);
    clearFilters.hidden = !searching && !category.value;
    renderShortcuts();
    list.hidden = showingFolders;
    folderSection.hidden = !showingFolders || !visibleFolders;
    opened.hidden = !openArea;
    openedTitle.textContent = openArea || '';
    empty.hidden = matches !== 0;
    viewControl.hidden = searching;
    for (const button of viewButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.libraryView === (searching ? 'list' : view)));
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
    const stored = preference(colorKey(input.dataset.areaColor)) ||
      (input.dataset.areaColor === 'Cardiovascular prevention'
        ? preference(colorKey('Preventive Cardiology')) : null);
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
      if (input.dataset.areaColor === 'Cardiovascular prevention') {
        preference(colorKey('Preventive Cardiology'), null);
      }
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
  window.addEventListener('pageshow', render);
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
  const copy = document.getElementById('copy-result');
  const copyStatus = document.querySelector('.copy-status');
  const mobileProgress = form.querySelector('.mobile-progress');
  const groups = [...form.querySelectorAll('.input-group')];
  const jumps = form.querySelector('.section-jump');
  jumps?.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    jumps.open = false;
    document.getElementById(link.hash.slice(1))?.focus({preventScroll: true});
  });
  const fields = definition.fields.filter(field => !field.inline_with).map(field => {
    const element = form.querySelector('[data-field="' + field.id + '"]');
    return {element, field, group: element.closest('.input-group')};
  });
  const resultPanel = result.closest('.result-panel');
  copy.addEventListener('click', async () => {
    const text = [definition.title, result.innerText].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyStatus.textContent = 'Copied';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(result);
      copyStatus.textContent = 'Result selected. Use your device’s Copy command.';
    }
  });

  function clear() {
    result.innerHTML = initial;
    copy.hidden = true;
    copyStatus.textContent = error.textContent = '';
    resultPanel.classList.remove('result-incomplete');
  }

  function updateProgress() {
    const visible = fields.filter(item => !item.element.hidden);
    const required = liveEcho ? [] : visible.filter(item => !item.field.optional);
    const completed = item => {
      const input = item.element.querySelector('input[type="number"], select, input:checked');
      return Boolean(input?.value && input.validity.valid);
    };
    const counted = required.length ? required : visible;
    const complete = counted.filter(completed).length;
    const state = result.querySelector('.input-progress');
    if (state) {
      state.textContent = required.length
        ? `${complete} of ${counted.length} required fields completed`
        : `${complete} of ${counted.length} measurements entered`;
    }
    if (mobileProgress) {
      mobileProgress.textContent = `${complete} / ${counted.length} ${required.length ? 'required' : 'entered'}`;
    }
    if (!jumps) return;
    let activeGroups = 0;
    for (const group of groups) {
      const members = visible.filter(item => item.group === group);
      const groupRequired = required.filter(item => item.group === group);
      const tracked = groupRequired.length ? groupRequired : members;
      const link = jumps.querySelector('[href="#' + group.id + '"]');
      group.hidden = link.hidden = !members.length;
      if (!members.length) continue;
      activeGroups++;
      group.querySelector('h3 small').textContent =
        `${tracked.filter(completed).length} / ${tracked.length} ${groupRequired.length ? 'required' : 'entered'}`;
    }
    jumps.hidden = activeGroups < 2;
  }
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
    else if (!result.querySelector('.input-progress')) {
      result.innerHTML = initial;
      copy.hidden = true;
      copyStatus.textContent = '';
    }
  }
  function renderResult(answer) {
    result.replaceChildren();
    copy.hidden = false;
    copyStatus.textContent = '';
    resultPanel.classList.toggle('result-incomplete', Boolean(answer.incomplete));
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
    if (answer.mcrsRiskGroup) renderMcrsCurves(result, answer.mcrsRiskGroup);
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

  function refreshFields() {
    syncFields();
    if (liveEcho) updateEcho();
    updateProgress();
  }
  refreshFields();
  window.addEventListener('pageshow', refreshFields);
  form.addEventListener('input', event => {
    if (event.target.form !== form) return;
    if (!liveEcho) clear();
    refreshFields();
  });
  form.addEventListener('reset', () => {
    clear();
    requestAnimationFrame(refreshFields);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (liveEcho) {
      updateEcho();
    } else {
      const values = readValues();
      const message = validate(definition, values);
      if (message || !form.checkValidity()) {
        clear();
        updateProgress();
        error.textContent = message || 'Check the highlighted inputs.';
        if (form.reportValidity()) error.focus();
        return;
      }
      error.textContent = '';
      renderResult(calculate(definition.slug, values));
      if (mobileProgress) {
        const score = result.querySelector('.score')?.textContent;
        const summary = score ? [score, result.querySelector('.score-unit')?.textContent].join(' ') : result.querySelector('h2').textContent;
        mobileProgress.textContent = summary;
      }
    }

    result.tabIndex = -1;
    result.focus({preventScroll:true});
    if (liveEcho || matchMedia('(max-width: 850px)').matches) {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      result.scrollIntoView({behavior, block: 'start'});
    }
  });
}
