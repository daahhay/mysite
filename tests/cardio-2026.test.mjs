import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cardio2026, validateCardio2026} from '../calculators/cardio-2026.mjs';
import {calculate, validate} from '../calculators/engine.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/cardio-2026.json', import.meta.url)));
assert.deepEqual(definitions.map(({slug}) => slug).sort(), Object.keys(cardio2026).sort());

const mcrsDefinition = definitions.find(({slug}) => slug === 'mcrs');
const mcrsBaseline = {ctd: 0, eva: 0, hyperlipidemia: 0, lad: 0, cabg: 0};
const mcrsCases = [
  [{lad: 1, cabg: 1}, -3, 'Low'],
  [{cabg: 1}, -2, 'Low'],
  [{lad: 1}, -1, 'Low'],
  [{}, 0, 'Medium'],
  [{hyperlipidemia: 1}, 1, 'Medium'],
  [{ctd: 1}, 2, 'High'],
  [{eva: 1}, 2, 'High'],
  [{ctd: 1, eva: 1, hyperlipidemia: 1}, 5, 'High'],
  [{ctd: 1, eva: 1, hyperlipidemia: 1, lad: 1, cabg: 1}, 2, 'High'],
  [{eva: 2, hyperlipidemia: 1}, 1, 'Medium']
];
const mcrsFiveYearEstimates = {
  Low: ['6.4%', '3.1% to 9.7%'],
  Medium: ['13.6%', '10.1% to 16.9%'],
  High: ['26.5%', '20.3% to 32.3%']
};
for (const [changes, points, group] of mcrsCases) {
  const input = {...mcrsBaseline, ...changes};
  assert.equal(validate(mcrsDefinition, input), '');
  const result = calculate('mcrs', input);
  assert.equal(result.score, points);
  assert.equal(result.category, group + ' recurrence risk');
  assert.deepEqual(result.metrics.map(({label}) => label), ['Estimated 5-year SCAD recurrence', '95% confidence interval']);
  assert.deepEqual(result.metrics.map(({value}) => value), mcrsFiveYearEstimates[group]);
}
assert.match(calculate('mcrs', {...mcrsBaseline, eva: 2}).detail, /Unknown EVA status contributed 0 points/);
assert.match(validate(mcrsDefinition, {...mcrsBaseline, eva: undefined}), /Complete/);
assert.match(validate(mcrsDefinition, {...mcrsBaseline, eva: 3}), /Choose/);

// Published SCORE2 and SCORE2-Diabetes worked examples.
const conventional = {age: 50, female: 0, smoking: 1, sbp: 140, tc: 5.5, hdl: 1.3, chol_unit: 0, region: 0};
assert.equal(cardio2026.score2(conventional).score, '5.9%');
assert.equal(cardio2026.score2({...conventional, region: 3}).score, '14.0%');
assert.equal(cardio2026.score2({...conventional, female: 1}).score, '4.2%');
assert.equal(cardio2026.score2({...conventional, female: 1, region: 3}).score, '13.7%');
assert.equal(cardio2026.score2({...conventional, tc: 5.5 * 38.67, hdl: 1.3 * 38.67, chol_unit: 1}).score, '5.9%');
assert.match(validateCardio2026('score2', {...conventional, tc: 1.3}), /must exceed/);

const diabetes = {...conventional, age: 60, smoking: 0, diagnosis_age: 60, hba1c: 50, hba1c_unit: 0, egfr: 90, region: 1};
assert.equal(cardio2026['score2-diabetes'](diabetes).score, '11.0%');
assert.equal(cardio2026['score2-diabetes']({...diabetes, female: 1}).score, '7.6%');
assert.equal(cardio2026['score2-diabetes']({...diabetes, diagnosis_age: 50, hba1c: 70, egfr: 60}).score, '17.2%');
assert.equal(cardio2026['score2-diabetes']({...diabetes, hba1c: 6.725, hba1c_unit: 1}).score, '11.0%');
assert.match(validateCardio2026('score2-diabetes', {...diabetes, diagnosis_age: 61}), /current age/);

// Individual input profile cross-checked against the published RiskScorescvd implementation.
const older = {age: 75, female: 1, smoking: 0, sbp: 150, tc: 5.8, hdl: 1.5, chol_unit: 0, diabetes: 0, region: 1};
assert.equal(cardio2026['score2-op'](older).score, '13.6%');
assert.equal(cardio2026['score2-op']({...older, tc: 5.8 * 38.67, hdl: 1.5 * 38.67, chol_unit: 1}).score, '13.6%');
assert.ok(parseFloat(cardio2026['score2-op']({...older, diabetes: 1}).score) > 13.6);

const rvRisk = {female: 0, age: 40, syncope: 0, nsvt: 1, pvc: 600, twi: 2, rvef: 45};
assert.equal(cardio2026['arvc-risk'](rvRisk).score, '27.5%');
assert.ok(parseFloat(cardio2026['arvc-risk']({...rvRisk, pvc: 0}).score) < 27.5);

const rfcl = {age: 45, female: 1, dyspnea: 0, discomfort: 1, stress: 1, relief: 1,
  family: 1, smoking: 1, lipids: 0, hypertension: 0, diabetes: 0};
assert.equal(cardio2026['esc-rf-cl'](rfcl).score, '7%');
assert.equal(cardio2026['esc-rf-cl']({...rfcl, dyspnea: 1}).score, '2%');
assert.equal(cardio2026['esc-rf-cl']({...rfcl, age: 80, female: 0, lipids: 1, hypertension: 1}).score, '45%');
assert.equal(cardio2026['esc-rf-cl']({...rfcl, age: 30, female: 1, discomfort: 0, stress: 0, relief: 0, family: 0, smoking: 0}).score, '0%');

const padua = {rv_morphology: 0, rv_tissue: 0, rv_repolarization: 0, rv_depolarization: 0, rv_arrhythmia: 0,
  lv_morphology: 0, lv_tissue: 0, lv_repolarization: 0, lv_depolarization: 0, lv_arrhythmia: 0, family: 0};
assert.match(cardio2026['padua-criteria']({...padua, rv_arrhythmia: 2, family: 3}).category, /criterion required/);
assert.match(cardio2026['padua-criteria']({...padua, rv_morphology: 1, rv_depolarization: 1}).category, /Possible right-dominant/);
assert.match(cardio2026['padua-criteria']({...padua, rv_morphology: 2, rv_depolarization: 1}).category, /Borderline right-dominant/);
assert.match(cardio2026['padua-criteria']({...padua, rv_morphology: 2, lv_morphology: 1, lv_tissue: 2}).category, /Definite biventricular/);
assert.match(cardio2026['padua-criteria']({...padua, lv_tissue: 2, family: 2}).category, /incomplete/);
assert.match(cardio2026['padua-criteria']({...padua, lv_tissue: 2, family: 3}).category, /criteria met/);

const abcd = {age: 75, bmi: 30, egfr: 60, diabetes: 0, lof: 0};
assert.equal(cardio2026['abcd-gene'](abcd).score, 0);
assert.equal(cardio2026['abcd-gene']({...abcd, age: 76, bmi: 31, egfr: 59, diabetes: 1, lof: 2}).score, 38);
assert.equal(cardio2026['abcd-gene']({...abcd, age: 76, lof: 1}).score, 10);
assert.match(cardio2026['abcd-gene']({...abcd, age: 76, lof: 1}).category, /^Elevated/);
assert.equal(cardio2026['abcd-gene']({...abcd, lof: 3}).incomplete, true);

const acute = {setting: 1, age: 49, nt: 299};
assert.equal(cardio2026['nt-probnp'](acute).category, 'Acute heart failure unlikely');
assert.match(cardio2026['nt-probnp']({...acute, nt: 300}).category, /gray zone/);
assert.match(cardio2026['nt-probnp']({...acute, nt: 450}).category, /rule-in/);
assert.match(cardio2026['nt-probnp']({...acute, age: 50, nt: 450}).category, /gray zone/);
assert.match(cardio2026['nt-probnp']({...acute, age: 75, nt: 900}).category, /rule-in/);
assert.match(cardio2026['nt-probnp']({...acute, age: 76, nt: 900}).category, /gray zone/);
assert.match(cardio2026['nt-probnp']({setting: 0, nt: 125}).category, /Above/);

const troponin = {initial: 10, repeat: 15, cutoff: 14, unit: 0, hours: 2};
assert.equal(cardio2026['delta-troponin'](troponin).score, '+5');
assert.equal(cardio2026['delta-troponin'](troponin).metrics[0].value, '+50%');
assert.match(cardio2026['delta-troponin']({ ...troponin, initial: 0 }).metrics[0].value, /Undefined/);
assert.equal(cardio2026['delta-troponin']({...troponin, initial: 15, repeat: 5}).score, '-10');
assert.match(cardio2026['delta-troponin']({...troponin, repeat: 14}).category, /^Neither/);
const smallDelta = {...troponin, initial: .010, repeat: .015, cutoff: .014, unit: 1};
assert.match(cardio2026['delta-troponin']({...smallDelta, delta_cutoff: .005}).metrics.at(-1).value, /^Reached/);
assert.match(cardio2026['delta-troponin']({...smallDelta, delta_cutoff: .0051}).metrics.at(-1).value, /^Below/);

assert.match(cardio2026['acs-high-risk']({shock: 1, grace: 1}).category, /^Very high-risk/);
assert.match(cardio2026['acs-high-risk']({grace: 1}).category, /^High-risk/);
assert.match(cardio2026['acs-high-risk']({stemi: 1, shock: 1}).category, /^STEMI/);
assert.match(cardio2026['acs-high-risk']({troponin_rise: 1}).category, /Myocardial injury/);
