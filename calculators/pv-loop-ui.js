import {evaluatePvLoop} from './pv-loop.mjs?v=pv-analysis-2';
import {chenElastance, edpvrPressure, klotzEdpvr, KLOTZ_MAX_LVEDP} from './pv-mechanics.mjs';
import {renderPvLoop} from './pv-loop-chart.mjs?v=pv-analysis-2';
import {simulatePvLoop, simulationControls, simulationPresets} from './pv-simulation.mjs';
import {exportPvAnalysis} from './pv-exports.mjs';

const byId = id => document.getElementById(id);
const patientForm = byId('calculator-form');
const resultReferences = JSON.parse(byId('calculator-definition').textContent).result_references;
const pvForm = byId('pv-loop-form');
const simulation = byId('pv-simulation');
const panel = byId('pv-analysis');
const preset = byId('pv-preset');
const overlay = byId('pv-reference');
const basicPanel = byId('pv-basic');
const advancedPanel = byId('pv-advanced');
const advancedForm = byId('pv-advanced-form');
const educationPanel = byId('pv-education');
const simulationFields = new Map();
const numberFormat = new Intl.NumberFormat('en', {maximumFractionDigits: 3});
const disclaimer = byId('pv-disclaimer').textContent.trim();
const patientNotes = [
  'The loop connects estimated valve events with a schematic contour. It assumes fixed LV volume during contraction and relaxation before the valves open.',
  'Significant regurgitation, aortic or mitral stenosis, LV outflow obstruction, and arrhythmias can invalidate model assumptions. Use matched beats and measurements.',
  'PCWP is shown for context and is never used as LVEDP. Stroke work, PVA and myocardial efficiency require an appropriate waveform reconstruction.'
];
const simulationNotes = [
  'Illustrative teaching model. No patient data are used. The ESPVR and arterial load lines intersect at end systole. The passive curve uses the selected compliance at 120 mL.',
  'The pressure path is schematic. Heart rate changes cardiac output only. Quantitative energetics are unavailable.'
];
const referenceLoop = simulatePvLoop(simulationPresets.normal).loop;

function element(parent, tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  parent.append(item);
  return item;
}

for (const [key, data] of Object.entries(simulationPresets)) preset.add(new Option(data.label, key));
preset.add(new Option('Custom', 'custom'));
preset.options[preset.options.length - 1].disabled = true;
for (const {key, label, min, max, step, unit} of simulationControls) {
  const wrapper = element(byId('pv-sliders'), 'label', label);
  const readout = element(wrapper, 'span', '', 'pv-range-value');
  readout.setAttribute('aria-hidden', 'true');
  const slider = element(wrapper, 'input');
  Object.assign(slider, {type: 'range', min, max, step, value: simulationPresets.normal[key]});
  simulationFields.set(key, {slider, readout, unit});
}

function selectPreset() {
  for (const [key, {slider}] of simulationFields) slider.value = simulationPresets[preset.value][key];
}

function entered(form, names) {
  return Object.fromEntries(names.map(name => {
    const field = form.elements.namedItem(name);
    return [name, field.validity.valid && field.value !== '' ? field.valueAsNumber : null];
  }));
}

function rowsFor(basic, input, source, chen, klotz, simulated = false) {
  const rows = [];
  const add = (label, value, unit, status, method) => {
    if (Number.isFinite(value)) rows.push({label, value, unit, status: simulated ? 'Simulated' : status, method});
  };
  add('LVEDV', basic.edv, 'mL', 'Entered echo measurement', simulated ? 'Preload control' : 'End-diastolic volume');
  add('LVESV', basic.esv, 'mL', 'Entered echo measurement', simulated ? 'ESPVR and Ea intersection' : 'End-systolic volume');
  add('LVEDV index', basic.edvi, 'mL/m²', 'Calculated', 'LVEDV ÷ BSA');
  add('LVESV index', basic.esvi, 'mL/m²', 'Calculated', 'LVESV ÷ BSA');
  add('LVEF', basic.ejectionFraction, '%', 'Calculated', '100 × volumetric SV ÷ LVEDV');
  add('Volumetric stroke volume', basic.strokeVolume, 'mL', 'Calculated', 'LVEDV − LVESV');
  add('Forward Doppler stroke volume', basic.dopplerSV, 'mL', 'Calculated', 'LVOT area × LVOT VTI');
  add('Volumetric minus Doppler SV', basic.strokeVolumeDifference, 'mL', 'Calculated', 'Difference between the two methods');
  add('Volumetric stroke volume index', basic.svi, 'mL/m²', 'Calculated', 'Volumetric SV ÷ BSA');
  add('Volumetric cardiac output', basic.cardiacOutput, 'L/min', 'Calculated', 'Volumetric SV × HR ÷ 1000');
  add('Volumetric cardiac index', basic.cardiacIndex, 'L/min/m²', 'Calculated', 'Volumetric CO ÷ BSA');
  add('LV end-systolic pressure', basic.esp, 'mmHg', 'Estimated', simulated ? 'Ea × volumetric SV' : '0.9 × cuff SBP');
  add('LV end-diastolic pressure', basic.lvedp, 'mmHg', source, simulated ? 'Passive model at LVEDV' : 'User-entered LVEDP');
  add('Effective arterial elastance (Ea)', basic.ea, 'mmHg/mL', 'Estimated', 'Estimated end-systolic pressure ÷ volumetric SV');
  add('Average E/e′', basic.averageRatio, '', 'Calculated', 'Mitral E ÷ average of septal and lateral e′');
  add('Estimated PCWP', basic.pcwp, 'mmHg', 'Estimated', '1.24 × average E/e′ + 1.9');
  if (chen) {
    add('Effective arterial elastance (Doppler SV)', chen.dopplerEa, 'mmHg/mL', 'Estimated', 'Estimated Pes ÷ forward Doppler SV');
    const method = simulated ? 'Contractility control' : 'Chen single-beat equation with forward Doppler SV';
    add('End-systolic elastance (Ees)', chen.ees, 'mmHg/mL', 'Estimated', method);
    add('Ea/Ees (volumetric SV)', chen.volumetricEaToEes, '', 'Estimated', 'Volumetric Ea ÷ Ees');
    add('Ea/Ees (forward Doppler SV)', chen.eaToEes, '', 'Estimated', 'Doppler Ea ÷ Ees');
    add('ESPVR intercept (V₀)', chen.v0, 'mL', 'Estimated', simulated ? 'Fixed model intercept' : 'LVESV − Pes ÷ Ees');
    add('Normalized timing (tNd)', chen.timing, '', 'Calculated', 'PEP ÷ (PEP + LVET)');
    add('Mean normalized elastance', chen.meanNormalizedElastance, '', 'Estimated', 'Chen timing polynomial');
    add('Estimated normalized elastance', chen.normalizedElastance, '', 'Estimated', 'Chen E_Nd regression');
    add('Pre-ejection period', input.pep, 'ms', 'Entered Doppler measurement', 'ECG R wave to aortic flow onset');
    add('LV ejection time', input.lvet, 'ms', 'Entered Doppler measurement', 'Aortic flow onset to flow end');
  }
  if (klotz) {
    add('EDPVR volume at 30 mmHg', klotz.v30, 'mL', 'Estimated', 'Klotz single-point fit');
    add('EDPVR exponent (β)', klotz.beta, '', 'Estimated', 'Klotz power law');
    add('EDPVR coefficient (α)', klotz.alpha, 'mmHg/mL^β', 'Estimated', '30 ÷ V30^β');
  }
  add(simulated ? 'Modeled peak LV pressure' : 'Cuff systolic pressure', input.sbp, 'mmHg', 'Entered cuff measurement', 'Peak pressure landmark');
  add(simulated ? 'Modeled aortic opening pressure' : 'Cuff diastolic pressure', input.dbp, 'mmHg', 'Entered cuff measurement', 'Aortic opening pressure landmark');
  add('Heart rate', input.hr, 'beats/min', 'Entered measurement', 'Cardiac output input');
  add('Body surface area', input.bsa, 'm²', 'Entered value', 'Indexing input');
  add('LV compliance at 120 mL', input.compliance, 'mL/mmHg', 'Simulated', 'Slope dV/dP of passive curve at 120 mL');
  return rows;
}

function patientAnalysis() {
  const shared = entered(patientForm, ['sbp', 'dbp', 'hr', 'bsa', 'lvot_d', 'lvot_vti', 'e_lat', 'e_sep', 'e_vel']);
  const input = {...shared, ...entered(pvForm, ['edv', 'esv', 'lvedp']), ...entered(advancedForm, ['pep', 'lvet'])};
  const limitations = byId('pv-valve-limitation').checked;
  const {basic, loop, error} = evaluatePvLoop(input);
  const statuses = [];
  const sharedFields = Object.keys(shared).map(name => patientForm.elements.namedItem(name));
  const fieldError = fields => {
    const invalid = fields.find(field => !field.validity.valueMissing && !field.validity.valid);
    return invalid ? invalid.labels[0].textContent + '. ' + invalid.validationMessage : '';
  };
  const validationError = fieldError([...pvForm.querySelectorAll('input[type="number"]'), ...sharedFields]) || error;
  const timingError = fieldError([...advancedForm.querySelectorAll('input[type="number"]')]);
  if (!basic) return {validationError, timingError, statuses: ['Enter both LV volumes in Basic analysis to start.']};

  const notes = [...patientNotes, disclaimer];
  const pressureSource = byId('pv-pressure-source').value;
  const source = {measured: 'Reported catheter measurement', estimated: 'Independent estimate'}[pressureSource] ?? 'Entered, source unspecified';
  if (limitations) {
    basic.esp = null;
    basic.ea = null;
    statuses.push('Valve disease or outflow obstruction selected. Cuff-based mechanics and the four-phase loop are withheld.');
  }
  const patientLoop = limitations ? null : loop;
  if (!limitations && !patientLoop && !error) statuses.push('Enter valid cuff pressures and LVEDP to display the loop.');
  const chen = !limitations && basic.esp !== null ? chenElastance({...input, ...basic}) : null;
  const klotz = !limitations && pressureSource ? klotzEdpvr(basic) : null;
  const advancedStatuses = [];
  if (!limitations) {
    if (!chen) advancedStatuses.push(input.pep && input.lvet && basic.dopplerSV && input.sbp && input.dbp
      ? 'The entered timing and pressure values did not yield a positive, usable Chen estimate.'
      : 'Chen Ees needs cuff SBP and DBP, PEP, LVET, and forward Doppler stroke volume from LVOT diameter and VTI.');
    if (!klotz) advancedStatuses.push('Klotz EDPVR requires a sourced LVEDP above 0 and at or below ' + KLOTZ_MAX_LVEDP + ' mmHg.');
    if (klotz && !patientLoop) advancedStatuses.push('The EDPVR parameters are available. Cuff pressures are required to overlay the curve on the loop.');
  }
  let warning = '';
  if (basic.strokeVolumeDifference !== null && Math.abs(basic.strokeVolumeDifference) >= 0.2 * basic.strokeVolume) {
    warning = 'The two stroke volumes differ by at least 20% of volumetric SV. Check that measurements represent comparable beats and consider measurement error or regurgitation.';
    statuses.push(warning);
    notes.push(warning);
  }
  notes.push(...statuses.filter(status => !notes.includes(status)));
  const edpvr = klotz && {
    v0: 0, maxVolume: klotz.v30,
    pressureAt: volume => edpvrPressure(klotz, volume), method: 'Klotz single-beat estimate'
  };
  if (edpvr && patientLoop) patientLoop.mvoPressure = edpvr.pressureAt(patientLoop.esv);
  const mode = chen || klotz ? 'Advanced single-beat' : 'Basic patient analysis';
  return {
    mode, notes, statuses, advancedStatuses, warning, validationError, timingError, rows: rowsFor(basic, input, source, chen, klotz), loop: patientLoop,
    options: {espvr: chen, edpvr, lvedpSource: source}
  };
}

function simulationAnalysis() {
  const inputs = {};
  for (const [key, {slider, readout, unit}] of simulationFields) {
    inputs[key] = slider.valueAsNumber;
    const text = numberFormat.format(inputs[key]) + ' ' + unit;
    readout.textContent = text;
    slider.setAttribute('aria-valuetext', text);
  }
  const {loop, espvr, edpvr, ea, cardiacOutput} = simulatePvLoop(inputs);
  const reference = overlay.checked ? referenceLoop : null;
  return {
    mode: 'Educational simulation', loop,
    rows: rowsFor({...loop, ea, cardiacOutput}, {...inputs, sbp: loop.sbp, dbp: loop.dbp}, 'Simulated',
      {...espvr, volumetricEaToEes: ea / espvr.ees}, null, true),
    options: {espvr, edpvr, reference, simulation: true},
    notes: ['Preset: ' + preset.options[preset.selectedIndex].text, ...simulationNotes,
      ...(reference ? ['Overlay: illustrative normal LV reference.'] : [])], statuses: []
  };
}

function mountResults(container, label, showDisclaimer = false) {
  container.append(byId('pv-result-template').content.cloneNode(true));
  const output = container.querySelector('.pv-results');
  const plot = container.querySelector('[data-pv-plot]');
  const metrics = container.querySelector('[data-pv-metrics]');
  const actions = container.querySelector('.pv-actions');
  const exportStatus = actions.querySelector('[data-pv-export-status]');
  const caution = showDisclaimer ? element(container, 'p', disclaimer, 'clinical-note') : null;
  let current;

  actions.addEventListener('click', async event => {
    const format = event.target.dataset.export;
    if (!format) return;
    try {
      await exportPvAnalysis(format, current, plot.querySelector('svg'));
      exportStatus.textContent = {copy: 'Summary copied.', svg: 'SVG exported.', png: 'PNG exported.', csv: 'CSV exported.'}[format] ?? '';
    } catch {
      exportStatus.textContent = 'Export failed. Try again or choose another format.';
    }
  });

  return analysis => {
    current = analysis;
    exportStatus.textContent = '';
    const available = Boolean(analysis.rows?.length);
    container.hidden = !available;
    output.hidden = actions.hidden = !available;
    metrics.replaceChildren();
    plot.replaceChildren();
    plot.hidden = !analysis.loop;
    output.classList.toggle('pv-has-plot', Boolean(analysis.loop));
    if (!available) return;
    element(metrics, 'h3', label);
    if (analysis.warning) element(metrics, 'p', analysis.warning, 'field-help');
    if (caution) caution.hidden = !analysis.loop;
    const list = element(metrics, 'dl', '', 'pv-readouts');
    for (const {label, value, unit, status, method} of analysis.rows) {
      const row = element(list, 'div', '', 'breakdown-row');
      const name = element(row, 'dt', label);
      const reference = showDisclaimer && resultReferences?.[label];
      if (reference) element(name, 'small', reference, 'echo-reference');
      const formatted = value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) > 1e6)
        ? value.toExponential(3) : numberFormat.format(value);
      const measurement = element(row, 'dd', formatted + (unit ? ' ' + unit : ''));
      element(measurement, 'small', status).title = method;
    }
    if (analysis.loop) plot.append(renderPvLoop(analysis.loop, analysis.options));
    actions.querySelector('[data-export="svg"]').disabled =
      actions.querySelector('[data-export="png"]').disabled = !analysis.loop;
  };
}

const patientView = byId('pv-patient-view');
const simulationView = byId('pv-simulation-view');
const patientResult = mountResults(patientView, 'Patient pressure-volume analysis', true);
const simulationResult = mountResults(simulationView, 'Educational simulation results');
const basicStatus = byId('pv-status');
const advancedStatus = byId('pv-advanced-status');

function updatePatient() {
  const analysis = patientAnalysis();
  byId('pv-loop-error').textContent = analysis.validationError;
  byId('pv-advanced-error').textContent = analysis.timingError;
  basicStatus.replaceChildren();
  advancedStatus.replaceChildren();
  for (const text of analysis.statuses) element(basicStatus, 'span', text);
  for (const text of analysis.advancedStatuses ?? analysis.statuses) element(advancedStatus, 'span', text);
  patientResult(analysis);
}

function updateSimulation() {
  if (educationPanel.open) simulationResult(simulationAnalysis());
  else simulationView.hidden = true;
}

for (const form of [patientForm, pvForm, advancedForm]) form.addEventListener('input', updatePatient);
simulation.addEventListener('input', updateSimulation);
for (const form of [pvForm, advancedForm, simulation]) form.addEventListener('submit', event => event.preventDefault());
educationPanel.addEventListener('toggle', updateSimulation);
preset.addEventListener('input', selectPreset);
for (const {slider} of simulationFields.values()) slider.addEventListener('input', () => { preset.value = 'custom'; });
patientForm.addEventListener('reset', () => {
  pvForm.reset();
  advancedForm.reset();
  simulation.reset();
  basicPanel.open = advancedPanel.open = educationPanel.open = false;
  selectPreset();
  updatePatient();
  updateSimulation();
});
const methodology = document.querySelector('.pv-method');
let methodologyWasOpen = false;
window.addEventListener('beforeprint', () => {
  methodologyWasOpen = methodology.open;
  if (!patientView.hidden || !simulationView.hidden) methodology.open = true;
});
window.addEventListener('afterprint', () => { methodology.open = methodologyWasOpen; });
window.addEventListener('pageshow', () => {
  updatePatient();
  updateSimulation();
});
panel.hidden = false;
updatePatient();
updateSimulation();
