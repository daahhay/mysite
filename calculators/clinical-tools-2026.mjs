const row = (label, points) => ({label, points});
const metric = (label, value, group) => ({label, value, group});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const points = (rows, maximum, category, detail, metrics = []) =>
  ({score: sum(rows), maximum, category, detail, rows, metrics});
const has = value => Number.isFinite(value);
const centimeters = v => v.height * (v.height_unit === 1 ? 2.54 : 1);
const kilograms = v => v.weight * (v.weight_unit === 1 ? 0.45359237 : 1);

function scaiShock(v) {
  const modifier = v.arrest === 1 ? 'Present' : v.arrest === 0 ? 'Absent' : 'Uncertain';
  const metrics = [metric('Cardiac arrest modifier', modifier)];
  const findings = [
    [has(v.sbp) && v.sbp < 90, 'Systolic pressure <90 mmHg'],
    [has(v.map) && v.map < 60, 'Mean arterial pressure <60 mmHg'],
    [has(v.sbp_drop) && v.sbp_drop > 30, 'Systolic pressure >30 mmHg below baseline'],
    [has(v.hr) && v.hr > 100 && v.tachyarrhythmia === 0, 'Heart rate >100/min without tachyarrhythmia'],
    [has(v.lactate) && v.lactate > 8, 'Lactate >8 mmol/L'],
    [has(v.lactate) && v.lactate > 2 && v.lactate <= 8, 'Lactate >2 mmol/L'],
    [has(v.ph) && v.ph < 7.2, 'pH <7.2'],
    [has(v.ci) && v.ci < 2.2, 'Cardiac index <2.2 L/min/m²'],
    [has(v.ci) && v.ci >= 2.2 && v.ci < 2.5, 'Cardiac index <2.5 L/min/m²'],
    [has(v.cvp) && v.cvp > 10, 'CVP >10 mmHg'],
    [has(v.pcwp) && v.pcwp > 15, 'PCWP >15 mmHg'],
    [has(v.urine) && v.urine < 0.5, 'Urine output <0.5 mL/kg/h']
  ];
  for (const [present, label] of findings) {
    if (present) metrics.push(metric(label, 'Documented', 'Supporting findings'));
  }

  if (v.collapse === 1) return classify('E', 'Extremis', 'Actual or impending circulatory collapse.');
  if (v.collapse !== 0 || v.hypoperfusion === 2) {
    return classify(null, 'Stage uncertain', 'Clarify the perfusion and circulatory findings before assigning a stage.');
  }
  if (v.hypoperfusion === 1) {
    if (v.support === 2) return classify('D', 'Deteriorating', 'Hypoperfusion persists or worsens despite initial support.');
    if (v.support === 1) return classify('C', 'Classic cardiogenic shock', 'Hypoperfusion requires vasoactive or mechanical support beyond volume resuscitation.');
    return classify(null, 'Stage uncertain', 'Hypoperfusion is documented. Confirm the need for support beyond volume and the response to any initial strategy.');
  }
  if (v.instability === 1) return classify('B', 'Beginning cardiogenic shock', 'Hemodynamic instability with preserved perfusion.');
  if (v.instability !== 0 || v.at_risk === 2) {
    return classify(null, 'Stage uncertain', 'Confirm hemodynamic stability and risk status before assigning a stage.');
  }
  if (v.at_risk === 1) return classify('A', 'At risk', 'The patient is at risk for cardiogenic shock and currently has stable perfusion and hemodynamics.');
  return classify(null, 'Outside the staging pathway', 'No risk state, hemodynamic instability, hypoperfusion, or circulatory collapse was documented.');

  function classify(stage, category, detail) {
    return {score: stage ? 'Stage ' + stage : null, category, detail, rows: [], metrics};
  }
}

function orbi(v) {
  const rows = [
    row('Age >70 years', v.age > 70 ? 2 : 0),
    row('Previous stroke or TIA', 2 * v.stroke),
    row('Cardiac arrest at presentation', 3 * v.arrest),
    row('Anterior STEMI', v.anterior),
    row('First medical contact to PCI >90 minutes', v.delay > 90 ? 2 : 0),
    row('Killip class on admission', v.killip),
    row('Heart rate >90/min', v.hr > 90 ? 3 : 0),
    row('SBP <125 mmHg and pulse pressure <45 mmHg', v.sbp < 125 && v.sbp - v.dbp < 45 ? 4 : 0),
    row('Glucose >10 mmol/L', v.glucose / (v.glucose_unit ? 18 : 1) > 10 ? 3 : 0),
    row('Left main culprit lesion', 5 * v.left_main),
    row('Post-PCI TIMI flow <3', 5 * v.timi)
  ];
  const score = sum(rows);
  const band = score < 8 ? 0 : score <= 10 ? 1 : score <= 12 ? 2 : 3;
  return points(rows, 36, ['Low', 'Low to intermediate', 'Intermediate to high', 'High'][band] + ' risk',
    'Observed incidence of in-hospital cardiogenic shock in the original ORBI derivation cohort.',
    [metric('In-hospital cardiogenic shock', ['1.3%', '6.6%', '11.7%', '31.8%'][band])]);
}

const pulseMean = (systolic, diastolic) =>
  has(systolic) && has(diastolic) ? (systolic + 2 * diastolic) / 3 : null;

function paCatheter(v) {
  const map = v.map ?? pulseMean(v.sbp, v.dbp);
  const meanPA = v.mpap ?? pulseMean(v.pasp, v.padp);
  const bsa = has(v.height) && has(v.weight) ? Math.sqrt(centimeters(v) * kilograms(v) / 3600) : null;
  const vo2 = v.co_method === 1 ? (v.vo2 ?? (bsa == null ? null : 125 * bsa)) : null;
  const avO2 = v.co_method === 1 && has(v.hb) && has(v.sao2) && has(v.svo2)
    ? 1.34 * v.hb * (v.sao2 - v.svo2) / 100 : null;
  const co = v.co_method === 0 ? v.co : vo2 != null && avO2 > 0 ? vo2 / (10 * avO2) : null;
  const ci = co != null && bsa != null ? co / bsa : null;
  const sv = co != null && has(v.hr) ? co * 1000 / v.hr : null;
  const svi = sv != null && bsa != null ? sv / bsa : null;
  const systemicGradient = map != null && has(v.rap) && map > v.rap ? map - v.rap : null;
  const tpg = meanPA != null && has(v.pcwp) && meanPA >= v.pcwp ? meanPA - v.pcwp : null;
  const dpg = has(v.padp) && has(v.pcwp) ? v.padp - v.pcwp : null;
  const rvGradient = meanPA != null && has(v.rap) && meanPA > v.rap ? meanPA - v.rap : null;
  const pvr = tpg != null && co != null ? tpg / co : null;
  const cpo = map != null && co != null ? map * co / 451 : null;
  const papi = has(v.pasp) && has(v.padp) && v.rap > 0 ? (v.pasp - v.padp) / v.rap : null;
  const rapPcwp = has(v.rap) && v.pcwp > 0 ? v.rap / v.pcwp : null;
  const rvswi = rvGradient != null && svi != null ? rvGradient * svi : null;
  const forrester = ci != null && has(v.pcwp)
    ? (ci <= 2.2 ? (v.pcwp > 18 ? 'IV · Low flow, congested' : 'III · Low flow, lower filling pressure')
      : (v.pcwp > 18 ? 'II · Preserved flow, congested' : 'I · Preserved flow, lower filling pressure')) : null;
  const metrics = [];
  function add(label, value, unit, group, digits = 2) {
    if (has(value)) metrics.push(metric(label, value.toFixed(digits) + (unit ? ' ' + unit : ''), group));
  }
  const flow = 'Flow and size', pressure = 'Pressures and resistance', performance = 'Ventricular performance';
  add('Cardiac output', co, 'L/min', flow);
  add('Cardiac index', ci, 'L/min/m²', flow);
  add('Body surface area', bsa, 'm²', flow);
  add('Stroke volume', sv, 'mL', flow, 1);
  add('Stroke volume index', svi, 'mL/m²', flow, 1);
  add(v.vo2 != null ? 'Measured oxygen consumption' : 'Estimated oxygen consumption', vo2, 'mL/min', flow, 1);
  add('Arteriovenous oxygen content difference', avO2, 'mL/dL', flow);
  add(v.map != null ? 'Measured MAP' : 'Estimated MAP', map, 'mmHg', pressure, 1);
  add(v.mpap != null ? 'Measured mean PA pressure' : 'Estimated mean PA pressure', meanPA, 'mmHg', pressure, 1);
  add('SVR', systemicGradient != null && co != null ? 80 * systemicGradient / co : null, 'dyn·s/cm⁵', pressure, 0);
  add('SVR index', systemicGradient != null && ci != null ? 80 * systemicGradient / ci : null, 'dyn·s·m²/cm⁵', pressure, 0);
  add('Pulmonary vascular resistance', pvr, 'WU', pressure);
  add('Transpulmonary gradient', tpg, 'mmHg', pressure, 1);
  add('Diastolic pulmonary gradient', dpg, 'mmHg', pressure, 1);
  add('Cardiac power output', cpo, 'W', performance);
  add('Cardiac power index', cpo != null && bsa != null ? cpo / bsa : null, 'W/m²', performance);
  add('Pulmonary artery pulsatility index', papi, '', performance);
  add('RA pressure / PCWP', rapPcwp, '', performance);
  add('RV stroke work index', rvswi, 'mmHg·mL/m²', performance, 0);
  if (forrester) metrics.push(metric('Forrester subset', forrester, performance));
  const thresholds = 'Clinical context';
  if (ci != null && ci <= 2.2) metrics.push(metric('Cardiac index ≤2.2', 'Low flow in the Forrester acute MI subsets', thresholds));
  if (cpo != null && cpo < 0.6) metrics.push(metric('Cardiac power output <0.6 W', 'Low cardiac power in cardiogenic shock cohorts', thresholds));
  if (pvr != null && pvr > 2) metrics.push(metric('PVR >2 WU', 'Above the ESC/ERS upper limit of normal', thresholds));
  if (papi != null && papi < 1.85) metrics.push(metric('PAPi <1.85', 'Risk marker for right heart failure after LVAD implantation', thresholds));
  if (papi != null && papi <= 0.9) metrics.push(metric('PAPi ≤0.9', 'High-risk marker in an acute inferior MI cohort', thresholds));
  if (rapPcwp != null && rapPcwp > 0.63) metrics.push(metric('RA pressure / PCWP >0.63', 'Risk marker for RV failure after HeartMate II implantation', thresholds));
  if (rvswi != null && rvswi <= 250) metrics.push(metric('RVSWI ≤250 mmHg·mL/m²', 'Associated with possible need for RV support in LVAD candidates', thresholds));
  return {category: metrics.length ? 'Hemodynamic profile' : 'More measurements needed', rows: [], metrics,
    detail: metrics.length
      ? 'Calculated from the measurements provided. The Forrester subsets were derived in acute MI and should be interpreted in that context.'
      : 'Enter enough measurements for at least one derived value, such as a blood pressure pair or a measured cardiac output.'};
}

function apacheII(v) {
  const physiology = [
    row('Rectal temperature', v.temperature), row('Mean arterial pressure', v.map),
    row('Heart rate', v.hr), row('Respiratory rate', v.rr),
    row('Oxygenation', v.oxygen_method === 0 ? v.pao2 : v.aado2),
    row('Acid–base status', v.ph_method === 0 ? v.ph : v.hco3),
    row('Serum sodium', v.sodium), row('Serum potassium', v.potassium),
    row('Serum creatinine', v.creatinine * (v.arf ? 2 : 1)),
    row('Hematocrit', v.hct), row('White blood cell count', v.wbc), row('Glasgow Coma Scale', 15 - v.gcs)
  ];
  const rows = [...physiology, row('Age', v.age), row('Chronic health', v.chronic)];
  return points(rows, 71, 'APACHE II severity score',
    'Higher scores indicate greater illness severity. A modeled hospital mortality estimate also depends on the admission diagnosis and surgical context.',
    [metric('Acute physiology subtotal', String(sum(physiology))), metric('Age points', String(v.age)),
      metric('Chronic health points', String(v.chronic))]);
}

function rsbi(v) {
  const index = v.rr * 1000 / v.vt;
  return {score: index.toFixed(1), unit: 'breaths/min/L', rows: [],
    category: index <= 105 ? 'At or below 105' : 'Above 105',
    detail: 'The original unassisted-breathing study associated this range with a higher likelihood of ' +
      (index <= 105 ? 'weaning success.' : 'weaning failure.') +
      ' AARC guidance does not require the index to determine readiness for a spontaneous breathing trial.'};
}

function gcs(v) {
  const responses = [['Eye opening', 'E', v.eye], ['Verbal response', 'V', v.verbal], ['Motor response', 'M', v.motor]];
  const metrics = responses.map(([label, code, value]) => metric(label, code + (value || 'NT')));
  if (responses.some(([, , value]) => value === 0)) {
    return {category: 'Total unavailable', detail: 'Record each response. A component marked not testable prevents a valid total.', rows: [], metrics};
  }
  return points(responses.map(([label, , value]) => row(label, value)), 15, 'Glasgow Coma Scale',
    'Document the components and assess their change over time.', metrics);
}

function hasBled(v) {
  const labels = [['hypertension', 'Uncontrolled hypertension'], ['renal', 'Abnormal kidney function'],
    ['liver', 'Abnormal liver function'], ['stroke', 'Prior stroke'], ['bleed', 'Bleeding history or predisposition'],
    ['inr', 'Labile INR'], ['elderly', 'Age >65 years'], ['drugs', 'Antiplatelet or NSAID use'],
    ['alcohol', 'Alcohol excess']];
  const rows = labels.map(([key, label]) => row(label, v[key]));
  return points(rows, 9, sum(rows) >= 3 ? 'High bleeding risk (≥3)' : 'Below the high-risk threshold',
    'For atrial fibrillation. Use the result to identify modifiable bleeding risks and plan review. Bleeding scores alone should not determine eligibility for anticoagulation.');
}

function mcIsaac(v) {
  const rows = [row('Age adjustment', v.age), row('Fever', v.fever), row('Absence of cough', v.no_cough),
    row('Tender anterior cervical nodes', v.nodes), row('Tonsillar exudate or swelling', v.tonsils)];
  const score = sum(rows);
  const positivity = [8, 14, 23, 37, 55][score];
  return points(rows, 5, 'Modified Centor score',
    'Use in symptomatic patients aged 3 years or older. Follow age-appropriate testing guidance. ' +
      (positivity == null ? 'The cited validation reported separate rates for scores 0–4 only.' : 'The percentage is the observed rate of positive group A streptococcal testing in the Fine validation cohort.'),
    positivity == null ? [] : [metric('Observed GAS positivity', positivity + '%')]);
}

export const clinicalTools2026 = {
  'scai-shock-stage': scaiShock, 'orbi-risk-score': orbi, 'pa-catheter-hemodynamics': paCatheter,
  'apache-ii': apacheII, rsbi, gcs, 'has-bled': hasBled, 'centor-mcisaac': mcIsaac
};

export function validateClinicalTools2026(slug, v) {
  if (slug === 'orbi-risk-score' && v.dbp > v.sbp) return 'Diastolic pressure must be at or below systolic pressure.';
  if (slug !== 'pa-catheter-hemodynamics') return '';
  if (has(v.height) && (centimeters(v) < 50 || centimeters(v) > 260)) return 'Enter height from 50 to 260 cm (about 19.7 to 102.4 in).';
  if (has(v.weight) && (kilograms(v) < 10 || kilograms(v) > 500)) return 'Enter weight from 10 to 500 kg (about 22.1 to 1102.3 lb).';
  if (has(v.sbp) && has(v.dbp) && v.sbp < v.dbp) return 'Systolic pressure must be at or above diastolic pressure.';
  if (has(v.pasp) && has(v.padp) && v.pasp < v.padp) return 'PA systolic pressure must be at or above PA diastolic pressure.';
  if (has(v.mpap) && ((has(v.pasp) && v.mpap > v.pasp) || (has(v.padp) && v.mpap < v.padp))) {
    return 'Measured mean PA pressure must be within the PA pressure range.';
  }
  if (v.co_method === 1 && has(v.sao2) && has(v.svo2) && v.sao2 <= v.svo2) {
    return 'Arterial oxygen saturation must exceed mixed venous oxygen saturation for the Fick calculation.';
  }
  return '';
}
