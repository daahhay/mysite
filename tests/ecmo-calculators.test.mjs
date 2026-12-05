import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ecmoCalculators, validateEcmoCalculator} from '../calculators/ecmo-calculators.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/ecmo-calculators.json', import.meta.url)));
assert.equal(definitions.length, 10);
assert.deepEqual(definitions.map(item => item.slug).sort(), Object.keys(ecmoCalculators).sort());

const result = (slug, values) => ecmoCalculators[slug](values);
const metric = (answer, label, group) =>
  answer.metrics.find(item => item.label === label && (group == null || item.group === group))?.value;

const vis = {dopamine: 4, dobutamine: 3, epinephrine: 0.1, milrinone: 0.5,
  vasopressin: 0.0004, norepinephrine: 0.2};
assert.equal(result('vasoactive-inotropic-score', vis).score, '46.00');
assert.equal(result('vasoactive-inotropic-score', {}).score, '0.00');

const save = {age: 38, weight: 65, myocarditis: 0, vtvf: 0, transplant: 0, congenital: 0,
  liver: 0, cns: 0, renal: 0, chronic_renal: 0, ventilated: 1, intubation: 10, pip: 20,
  arrest: 0, dbp: 40, pp: 20, hco3: 15};
assert.equal(result('save-score', save).score, 4);
assert.equal(result('save-score', {...save, age: 39, weight: 64.9}).score, 0);
assert.equal(result('save-score', {...save, intubation: 30, pip: 20.1}).score, -3);
assert.equal(result('save-score', {...save, ventilated: 0, intubation: null, pip: null}).incomplete, true);
assert.equal(metric(result('save-score', {...save, myocarditis: 1}), 'ELSO derivation cohort'), '75%');

const encourage = {age: 60, female: 0, bmi: 25, gcs: 6, creatinine: 150,
  creatinine_unit: 0, lactate: 2, lactate_unit: 0, quick: 50};
assert.equal(result('encourage-score', encourage).score, 8);
assert.equal(result('encourage-score', {...encourage, lactate: 8}).score, 8);
assert.equal(result('encourage-score', {...encourage, age: 61, female: 1, bmi: 25.1, gcs: 5,
  creatinine: 151, lactate: 8.1, quick: 49}).score, 45);
assert.equal(metric(result('encourage-score', {...encourage, lactate: 1.99}), 'Six-month survival'), '80%');

const oxygen = {mode: 0, hb: 10, hb_unit: 0, output: 5, sao2: 90, pao2: 60, pao2_unit: 0,
  flow: 4, pre_sat: 60, pre_po2: 40, pre_po2_unit: 0, post_sat: 100,
  post_po2: 400, post_po2_unit: 0, height: 180, height_unit: 0, weight: 80, weight_unit: 0};
const vv = result('ecmo-oxygen-delivery', oxygen);
assert.equal(vv.score, '612.0');
assert.equal(metric(vv, 'ECMO flow / total cardiac output'), '80.0%');
assert.equal(metric(vv, 'Systemic oxygen delivery index'), '306.0 mL/min/m²');
assert.equal(metric(vv, 'Oxygen transferred across membrane'), '257.6 mL/min');
const va = result('ecmo-oxygen-delivery', {...oxygen, mode: 1, output: 2});
assert.equal(va.score, '828.8');
assert.equal(metric(va, 'Estimated DO₂:VO₂'), '2.44');
assert.equal(result('ecmo-oxygen-delivery', {...oxygen, hb: 100, hb_unit: 1}).score, vv.score);
assert.match(validateEcmoCalculator('ecmo-oxygen-delivery', {...oxygen, output: 0}), /above zero/);

const rf = {venous_sat: 55, pre_sat: 70, post_sat: 100};
assert.equal(result('recirculation-fraction', rf).score, '33.3%');
assert.equal(result('recirculation-fraction', {...rf, pre_sat: 55}).score, '0.0%');
assert.match(validateEcmoCalculator('recirculation-fraction', {...rf, pre_sat: 54}), /between them/);
assert.match(validateEcmoCalculator('recirculation-fraction', {...rf, post_sat: 55}), /exceed/);
const flow = result('goal-ecmo-flow', {height: 180, weight: 80});
assert.equal(flow.score, '4.800');
assert.equal(metric(flow, '70% of calculated flow'), '3.36 L/min');
assert.equal(result('goal-ecmo-flow', {height: 180 / 2.54, height_unit: 1,
  weight: 80 / 0.45359237, weight_unit: 1}).score, flow.score);

const eolia = {pao2: 39, pao2_unit: 0, fio2: 80, ph: 7.30, paco2: 60, paco2_unit: 0,
  vent_days: 6, below_50_hours: 3.1, below_80_hours: 3.1, acidosis_hours: 0, low_tv: 1, peep: 1, prone: 1,
  max_rr: 1, plateau: 32, transplant: 0, no_exit: 0};
const eoliaScreen = values => metric(result('vv-ecmo-criteria', values), 'One of the assessed EOLIA entry pathways');
assert.equal(eoliaScreen(eolia), 'Met');
assert.equal(eoliaScreen({...eolia, below_50_hours: 3}), 'Not met');
assert.equal(eoliaScreen({...eolia, vent_days: 7}), 'Not met');
assert.equal(eoliaScreen({...eolia, pao2: 63.9, below_50_hours: 0, below_80_hours: 6}), 'Not met');
assert.equal(eoliaScreen({...eolia, pao2: 63.9, below_50_hours: 0, below_80_hours: 6.1}), 'Met');
assert.equal(eoliaScreen({...eolia, pao2: 64, below_80_hours: 6.1}), 'Not met');
assert.equal(eoliaScreen({...eolia, below_50_hours: 1, below_80_hours: 6.1}), 'Met');
assert.match(validateEcmoCalculator('vv-ecmo-criteria', {...eolia, below_80_hours: 0}), /include/);
assert.equal(eoliaScreen({...eolia, pao2: 64, ph: 7.24, acidosis_hours: 6.1}), 'Met');
assert.equal(eoliaScreen({...eolia, pao2: 64, ph: 7.25, acidosis_hours: 6.1}), 'Not met');
assert.match(result('vv-ecmo-criteria', {...eolia, no_exit: 1}).category, /Absolute contraindication/);

const vvWean = {intubated: 1, pao2: 70, pao2_unit: 0, fio2: 60, peep: 10, rr: 28, tv: 300,
  plateau: 28, height: 152.4, height_unit: 0, female: 0, gas_ok: 1, imaging: 1,
  challenge: 1, trial_hours: 2, trial_pao2: 70, trial_pao2_unit: 0, trial_ph: 1};
const weaning = result('vv-ecmo-weaning', vvWean);
assert.match(weaning.category, /screen met$/);
assert.equal(metric(weaning, 'Tidal volume per predicted weight'), '6.0 mL/kg');
assert.equal(metric(weaning, 'Off-sweep trial summary'), 'Listed conditions met');
assert.match(result('vv-ecmo-weaning', {...vvWean, tv: 301}).category, /unmet$/);
assert.match(result('vv-ecmo-weaning', {...vvWean, intubated: 0, o2_mode: 2, o2_flow: 40, o2_fio2: 30}).category, /screen met$/);
assert.match(result('vv-ecmo-weaning', {...vvWean, intubated: 0, o2_mode: 2, o2_flow: 41, o2_fio2: 30}).category, /unmet$/);

const vaWean = {flow: 1.5, map: 61, pp: 11, vti: 10, ef: 24, sprime: 6, low_drugs: 1};
assert.match(result('va-ecmo-weaning', vaWean).category, /borderline/);
assert.match(result('va-ecmo-weaning', {...vaWean, map: 60}).category, /absent/);
assert.equal(metric(result('va-ecmo-weaning', {...vaWean, vti: 13, ef: 26}), 'Hemodynamics and selected ELSO text markers'), 'Present');

const ecpr = {age: 65, setting: 0, witnessed: 1, rhythm: 0, cause: 0, no_flow: 2, cpr_minutes: 20,
  flow_minutes: 59, etco2: 12, temperature: 36, aortic_regurgitation: 0, shocks: 3,
  arrest_transport: 29, pao2: 75, lactate: 2, arrest_resources: 1, ems_als: 5,
  prague_arrival: 60, prague_resources: 1, bystander: 1, inception_start: 60};
for (const framework of ['ELSO 2021 example', 'ARREST', 'Prague OHCA', 'INCEPTION']) {
  assert.equal(metric(result('ecpr-candidacy', ecpr), 'Screen summary', framework), 'Displayed criteria met');
}
assert.equal(metric(result('ecpr-candidacy', {...ecpr, flow_minutes: 60, signs: 1}),
  'Expected arrest-to-flow <60 minutes', 'ELSO 2021 example'), 'Review exception with the ECMO team');
assert.equal(metric(result('ecpr-candidacy', {...ecpr, etco2: 9, pao2: 49}),
  'Fewer than two physiologic stopping criteria', 'ARREST'), 'Not met');
assert.equal(metric(result('ecpr-candidacy', {...ecpr, etco2: null, pao2: null, lactate: null}),
  'Fewer than two physiologic stopping criteria', 'ARREST'), 'Confirm');
assert.match(result('ecpr-candidacy', {...ecpr, temperature: 29.9}).category, /^Hypothermic/);
assert.equal(metric(result('ecpr-candidacy', {...ecpr, setting: 1}), 'Screen summary', 'ARREST'), undefined);
assert.match(validateEcmoCalculator('ecpr-candidacy', {...ecpr, flow_minutes: 20}), /shorter/);
