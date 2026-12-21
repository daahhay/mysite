const layout = document.querySelector('.calculator-layout--echo');
const results = layout.querySelector('.result-panel');
const dock = document.getElementById('echo-mobile-dock');
const preview = document.getElementById('echo-mobile-preview');
const openButton = dock.querySelector('button');
const dialog = document.getElementById('echo-mobile-dialog');
const content = dialog.querySelector('.echo-mobile-content');
const mobile = matchMedia('(max-width: 850px)');
const viewport = window.visualViewport;
const home = document.createComment('Calculator results location');
results.before(home);

const resultSources = [
  {section: document.getElementById('calculator-result'), rows: '.result-metric', label: 'span', value: 'strong'},
  {section: document.getElementById('pv-patient-view'), rows: '[data-pv-metrics] .breakdown-row', label: 'dt', value: 'dd'},
  {section: document.getElementById('pv-simulation-view'), rows: '[data-pv-metrics] .breakdown-row', label: 'dt', value: 'dd', simulated: true}
];

const highlights = new Map([
  ['Mean arterial pressure (MAP)', 'MAP'],
  ['Cardiac output (CO)', 'Cardiac output'],
  ['Volumetric cardiac output', 'Volumetric CO'],
  ['Stroke volume (SV)', 'Doppler SV'],
  ['Volumetric stroke volume', 'Volumetric SV'],
  ['LVEF', 'LVEF'],
  ['Estimated right atrial pressure (RAP)', 'Estimated RAP'],
  ['Estimated pulmonary capillary wedge pressure (PCWP)', 'Estimated PCWP'],
  ['End-systolic elastance (Ees)', 'Ees'],
  ['Effective arterial elastance (Ea)', 'Arterial elastance'],
  ['Ea/Ees (volumetric SV)', 'Ea/Ees'],
  ['LV end-systolic pressure', 'Estimated LVESP'],
  ['Cardiac index (CI)', 'Cardiac index'],
  ['Volumetric cardiac index', 'Volumetric CI'],
  ['Pulse pressure', 'Pulse pressure'],
  ['IVC collapsibility index', 'IVC collapsibility'],
  ['Systemic vascular resistance (SVR)', 'SVR'],
  ['LVOT cross-sectional area', 'LVOT area']
]);
const priority = [...highlights.keys()];
const inputEchoes = new Set([
  'Blood pressure', 'Mitral E velocity', 'Mitral A velocity',
  'LVEDV', 'LVESV', 'LV end-diastolic pressure',
  'Cuff systolic pressure', 'Cuff diastolic pressure', 'Heart rate', 'Body surface area',
  'Pre-ejection period', 'LV ejection time'
]);
let previous = new Map();
let shown = [];

function readResults() {
  const metrics = [];
  for (const {section, rows, label, value, simulated} of resultSources) {
    if (section.hidden) continue;
    for (const row of section.querySelectorAll(rows)) {
      const labelElement = row.querySelector(label);
      const name = labelElement.firstChild?.textContent.trim();
      if (!simulated && inputEchoes.has(name)) continue;
      const number = row.querySelector(value).firstChild?.textContent.trim();
      if (!number || number.startsWith('Unavailable')) continue;
      const shortName = highlights.get(name) || name;
      const preferred = priority.indexOf(name);
      metrics.push({
        key: section.id + ':' + name,
        label: simulated ? 'Simulated ' + shortName : shortName,
        value: number,
        reference: labelElement.querySelector('.echo-reference')?.textContent,
        rank: preferred < 0 ? priority.length : preferred,
        section
      });
    }
  }
  return metrics;
}

function syncDock() {
  const show = mobile.matches && shown.length > 0 && !dialog.open;
  dock.hidden = !show;
  document.body.classList.toggle('echo-mobile-dock-visible', show);
}

function syncPreview() {
  const metrics = readResults();
  const current = new Map(metrics.map(metric => [metric.key, metric]));
  const changed = metrics.filter(metric => previous.get(metric.key)?.value !== metric.value);
  const ordered = metrics.slice().sort((a, b) => a.rank - b.rank);
  const primary = changed.length
    ? changed.sort((a, b) => a.rank - b.rank)
    : shown.map(metric => current.get(metric.key)).filter(Boolean);
  const related = ordered.filter(metric => metric.section === primary[0]?.section);
  const options = new Set([...primary, ...related, ...ordered]);
  const next = [...options].slice(0, 2);
  const same = next.length === shown.length &&
    next.every((metric, index) => metric.key === shown[index].key && metric.value === shown[index].value);
  previous = current;
  if (!same) {
    shown = next;
    preview.replaceChildren(...shown.map(metric => {
      const item = document.createElement('div');
      item.className = 'echo-mobile-metric';
      const label = document.createElement('span');
      label.textContent = metric.label;
      const value = document.createElement('strong');
      value.textContent = metric.value;
      item.append(label, value);
      if (metric.reference) {
        const reference = document.createElement('small');
        reference.className = 'echo-reference';
        reference.textContent = metric.reference;
        item.append(reference);
      }
      return item;
    }));
  }
  syncDock();
}

function restorePanel() {
  if (results.parentElement === content) home.after(results);
  document.body.classList.remove('echo-mobile-results-open');
  syncDock();
}

openButton.addEventListener('click', () => {
  if (typeof dialog.showModal !== 'function') {
    results.scrollIntoView({block: 'start'});
    return;
  }
  dialog.showModal();
  content.append(results);
  document.body.classList.add('echo-mobile-results-open');
  syncDock();
  const recent = shown[0]?.section;
  content.scrollTop = recent
    ? recent.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop
    : 0;
});
dialog.querySelector('.echo-mobile-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  restorePanel();
  if (!dock.hidden) openButton.focus({preventScroll: true});
});

mobile.addEventListener('change', () => {
  if (!mobile.matches && dialog.open) {
    dialog.close();
    restorePanel();
  }
  syncDock();
});
window.addEventListener('beforeprint', () => {
  if (dialog.open) dialog.close();
  restorePanel();
});

// Keep the focused measurement clear of the dock when a phone's keyboard shifts the viewport.
function revealFocusedField() {
  const field = layout.querySelector('input:focus, select:focus');
  if (dock.hidden || !field) return;
  const {top, bottom} = field.getBoundingClientRect();
  const visibleTop = viewport?.offsetTop ?? 0;
  if (bottom <= visibleTop || top >= visibleTop + (viewport?.height ?? window.innerHeight)) return;
  const covered = bottom - dock.getBoundingClientRect().top + 8;
  if (covered > 0) window.scrollBy({top: covered, behavior: 'instant'});
}
layout.addEventListener('focusin', () => requestAnimationFrame(revealFocusedField));
if (viewport) {
  let pending = 0;
  const updateViewport = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const inset = Math.max(0, document.documentElement.clientHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--echo-viewport-bottom', inset + 'px');
      revealFocusedField();
    });
  };
  viewport.addEventListener('resize', updateViewport);
  viewport.addEventListener('scroll', updateViewport);
  window.addEventListener('resize', updateViewport);
  updateViewport();
}
if ('ResizeObserver' in window) {
  new ResizeObserver(() => {
    if (dock.hidden) return;
    document.documentElement.style.setProperty('--echo-dock-height', dock.offsetHeight + 'px');
    revealFocusedField();
  }).observe(dock);
}
new MutationObserver(syncPreview).observe(results, {
  childList: true, subtree: true, attributes: true, attributeFilter: ['hidden']
});
syncPreview();
