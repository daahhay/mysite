import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hfPrediction, validateHfPrediction} from '../calculators/hf-prediction.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/hf-prediction.json', import.meta.url), 'utf8'));
assert.equal(definitions.length, 4);
assert.deepEqual(definitions.filter(d => d.external_url).map(d => d.slug), ['hf-risk-prediction', 'hfpef-phenomap']);
assert.deepEqual(definitions.filter(d => !d.external_url).map(d => d.slug), Object.keys(hfPrediction));

const point = (answer, label) => answer.rows.find(row => row.label === label).points;
const arterialConversion = 0.133322387415;

const ban = hfPrediction['ban-adhf'];
const banLow = {scr: 1.19, bun: 19.9, dbp: 60, ntprobnp: 4999, diuretic: 119.9, af: 0, htn: 0, recent_hf: 0};
assert.equal(ban(banLow).score, 0);
const banHigh = {scr: 1.6, bun: 40, dbp: 49, ntprobnp: 12001, diuretic: 250, af: 1, htn: 1, recent_hf: 1};
assert.equal(ban(banHigh).score, 26);
assert.equal(ban({...banHigh, ntprobnp: 12000}).score, 24);
const boundary = {scr: 1.2, bun: 20, dbp: 50, ntprobnp: 5000, diuretic: 120, af: 1, htn: 0, recent_hf: 0};
assert.equal(ban(boundary).score, 12);
assert.match(ban(boundary).category, /^Higher/);
assert.match(ban({...boundary, dbp: 60}).category, /^Lower/);
assert.deepEqual(ban(boundary), ban({
  ...boundary,
  scr: boundary.scr * 88.4, scr_unit: 1,
  bun: boundary.bun * 0.357, bun_unit: 1,
  dbp: boundary.dbp * arterialConversion, dbp_unit: 1,
  ntprobnp_unit: 1,
  diuretic: boundary.diuretic / 1000, diuretic_unit: 1
}));
assert.equal(validateHfPrediction('ban-adhf', banHigh), '');
assert.match(validateHfPrediction('ban-adhf', {...banHigh, scr: 145}), /creatinine/);
assert.match(validateHfPrediction('ban-adhf', {...banHigh, bun: 340, bun_unit: 1}), /urea/);

const watch = hfPrediction['watch-dm'];
const low = {age: 48, bmi: 23, sbp: 99, dbp: 80, glucose: 124, scr: 0.9, hdl: 60, qrs: 119, mi: 0, cabg: 0};
assert.equal(watch(low).score, 0);
assert.equal(watch(low).metrics[0].value, '1.1%');
const high = {age: 75, bmi: 40, sbp: 160, dbp: 59, glucose: 300, scr: 1.5, hdl: 29, qrs: 120, mi: 1, cabg: 1};
assert.equal(watch(high).score, 34);
assert.equal(watch(high).metrics[0].value, '17.4%');
assert.equal(point(watch({...low, dbp: 60}), 'Diastolic blood pressure'), 1);
assert.equal(point(watch({...low, dbp: 80}), 'Diastolic blood pressure'), 0);
for (const [age, points] of [[49,0],[50,1],[54,1],[55,2],[65,4],[74,5],[75,6],[90,6]]) {
  assert.equal(point(watch({...low, age}), 'Age'), points);
}
const typical = {...low, age: 60, bmi: 29, sbp: 139, dbp: 76, glucose: 150, scr: 1.0, hdl: 50, qrs: 90};
assert.equal(watch(typical).score, 10);
assert.equal(watch(typical).metrics[0].value, '4.7%');
assert.equal(watch({...typical, age: 55}).metrics[0].value, '3.6%');
assert.equal(watch({...typical, age: 65}).metrics[0].value, '9.2%');
assert.deepEqual(watch(typical), watch({
  ...typical,
  sbp: typical.sbp * arterialConversion, sbp_unit: 1,
  dbp: typical.dbp * arterialConversion, dbp_unit: 1,
  glucose: typical.glucose * 0.0555, glucose_unit: 1,
  scr: typical.scr * 88.4, scr_unit: 1,
  hdl: typical.hdl * 0.02586, hdl_unit: 1,
  qrs: typical.qrs / 1000, qrs_unit: 1
}));
assert.equal(validateHfPrediction('watch-dm', typical), '');
assert.match(validateHfPrediction('watch-dm', {...typical, sbp: 75}), /systolic/);
assert.match(validateHfPrediction('watch-dm', {...typical, glucose: 8}), /glucose/);
assert.match(validateHfPrediction('watch-dm', {...typical, hdl: 2, hdl_unit: 0, qrs: 1}), /QRS/);
console.log('Passed BAN-ADHF and WATCH-DM rules, equivalent units, and linked original models.');
