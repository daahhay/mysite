import assert from 'node:assert/strict';
import {clinicalTools2026, validateClinicalTools2026} from '../calculators/clinical-tools-2026.mjs';

const result = (slug, values) => clinicalTools2026[slug](values);
const value = (answer, label) => answer.metrics.find(item => item.label === label)?.value;
const stable = {collapse: 0, hypoperfusion: 0, instability: 0, at_risk: 1, arrest: 0};

assert.equal(result('scai-shock-stage', stable).score, 'Stage A');
assert.equal(result('scai-shock-stage', {...stable, at_risk: 0}).score, null);
assert.equal(result('scai-shock-stage', {...stable, instability: 1, sbp: 85}).score, 'Stage B');
assert.equal(result('scai-shock-stage', {...stable, hypoperfusion: 1, support: 1, sbp: 115}).score, 'Stage C');
assert.equal(result('scai-shock-stage', {...stable, hypoperfusion: 1, support: 2}).score, 'Stage D');
assert.equal(result('scai-shock-stage', {...stable, collapse: 1}).score, 'Stage E');
assert.equal(result('scai-shock-stage', {...stable, hypoperfusion: 2}).score, null);
assert.equal(result('scai-shock-stage', {...stable, hypoperfusion: 1, support: 0}).score, null);
assert.equal(value(result('scai-shock-stage', {...stable, arrest: 1}), 'Cardiac arrest modifier'), 'Present');
assert.equal(value(result('scai-shock-stage', {...stable, lactate: 8}), 'Lactate >8 mmol/L'), undefined);
assert.equal(value(result('scai-shock-stage', {...stable, lactate: 8.1}), 'Lactate >8 mmol/L'), 'Documented');

const orbi = {age: 70, stroke: 0, arrest: 0, anterior: 0, delay: 90, killip: 0, hr: 90,
  sbp: 125, dbp: 80, glucose: 10, glucose_unit: 0, left_main: 0, timi: 0};
assert.equal(result('orbi-risk-score', orbi).score, 0);
assert.equal(result('orbi-risk-score', {...orbi, sbp: 124}).score, 4);
assert.equal(result('orbi-risk-score', {...orbi, sbp: 124, dbp: 79}).score, 0);
assert.equal(result('orbi-risk-score', {...orbi, glucose: 180, glucose_unit: 1}).score, 0);
assert.equal(result('orbi-risk-score', {...orbi, glucose: 181, glucose_unit: 1}).score, 3);
assert.equal(result('orbi-risk-score', {...orbi, age: 71, stroke: 1, arrest: 1, anterior: 1, delay: 91,
  killip: 6, hr: 91, sbp: 124, glucose: 11, left_main: 1, timi: 1}).score, 36);

const pa = {co_method: 0, co: 5, hr: 100, height: 180, weight: 80, sbp: 115, dbp: 70,
  pasp: 45, padp: 15, rap: 10, pcwp: 20};
const panel = result('pa-catheter-hemodynamics', pa);
for (const [label, expected] of [['Cardiac index', '2.50 L/min/m²'], ['Estimated MAP', '85.0 mmHg'],
  ['Estimated mean PA pressure', '25.0 mmHg'], ['SVR', '1200 dyn·s/cm⁵'],
  ['Pulmonary vascular resistance', '1.00 WU'], ['Diastolic pulmonary gradient', '-5.0 mmHg'],
  ['Pulmonary artery pulsatility index', '3.00'], ['RV stroke work index', '375 mmHg·mL/m²']]) {
  assert.equal(value(panel, label), expected);
}
const fick = {co_method: 1, hb: 12, sao2: 98, svo2: 70, vo2: 250};
assert.equal(value(result('pa-catheter-hemodynamics', fick), 'Cardiac output'), '5.55 L/min');
assert.equal(value(result('pa-catheter-hemodynamics', {...fick, vo2: null, height: 180, weight: 80}),
  'Estimated oxygen consumption'), '250.0 mL/min');
assert.equal(value(result('pa-catheter-hemodynamics', {...pa, rap: 0, pcwp: 0}),
  'Pulmonary artery pulsatility index'), undefined);
assert.match(validateClinicalTools2026('pa-catheter-hemodynamics', {...fick, svo2: 98}), /exceed/);

const apache = {temperature: 0, map: 0, hr: 0, rr: 0, oxygen_method: 0, pao2: 0,
  ph_method: 0, ph: 0, sodium: 0, potassium: 0, creatinine: 0, arf: 0, hct: 0,
  wbc: 0, gcs: 15, age: 0, chronic: 0};
assert.equal(result('apache-ii', apache).score, 0);
assert.equal(result('apache-ii', {...apache, creatinine: 3, arf: 1, gcs: 10}).score, 11);
assert.equal(result('apache-ii', {temperature: 4, map: 4, hr: 4, rr: 4, oxygen_method: 1, aado2: 4,
  ph_method: 1, hco3: 4, sodium: 4, potassium: 4, creatinine: 4, arf: 1, hct: 4, wbc: 4,
  gcs: 3, age: 6, chronic: 5}).score, 71);
assert.match(result('rsbi', {rr: 21, vt: 200}).category, /At or below/);
assert.match(result('rsbi', {rr: 21.01, vt: 200}).category, /Above/);
assert.equal(result('gcs', {eye: 4, verbal: 5, motor: 6}).score, 15);
assert.equal(result('gcs', {eye: 1, verbal: 1, motor: 1}).score, 3);
assert.equal(result('gcs', {eye: 1, verbal: 0, motor: 1}).score, undefined);
assert.equal(value(result('gcs', {eye: 1, verbal: 0, motor: 1}), 'Verbal response'), 'VNT');
const hasBled = Object.fromEntries(['hypertension', 'renal', 'liver', 'stroke', 'bleed', 'inr', 'elderly', 'drugs', 'alcohol']
  .map(key => [key, 1]));
assert.equal(result('has-bled', hasBled).score, 9);
assert.match(result('has-bled', {...hasBled, renal: 0, liver: 0, stroke: 0, bleed: 0, inr: 0, alcohol: 0}).category, /High/);
assert.equal(result('centor-mcisaac', {age: -1, fever: 0, no_cough: 0, nodes: 0, tonsils: 0}).score, -1);
assert.equal(result('centor-mcisaac', {age: 1, fever: 1, no_cough: 1, nodes: 1, tonsils: 1}).score, 5);
