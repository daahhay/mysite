import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ecgSyncope} from '../calculators/ecg-syncope.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/ecg-syncope.json', import.meta.url), 'utf8'));
assert.deepEqual(definitions.map(({slug}) => slug), Object.keys(ecgSyncope));

const addRs = ecgSyncope['add-rs'];
const noAorticFeatures = {condition: 0, pain: 0, exam: 0, ddimer: null};
assert.equal(addRs(noAorticFeatures).category, 'Low pretest risk');
assert.equal(addRs(noAorticFeatures).metrics.length, 0);
assert.equal(addRs({...noAorticFeatures, pain: 1, ddimer: 499.9}).metrics[1].value, 'Met');
assert.equal(addRs({...noAorticFeatures, pain: 1, ddimer: 500}).metrics[1].value, 'Not met');
const highAorticRisk = addRs({condition: 1, pain: 1, exam: 0, ddimer: 100});
assert.equal(highAorticRisk.score, 2);
assert.equal(highAorticRisk.category, 'High pretest risk');
assert.equal(highAorticRisk.metrics[1].value, 'Not met');

const sgarbossa = ecgSyncope['modified-sgarbossa'];
const noSTChanges = {elevation: 0, depression: 0, discordance: 0};
assert.equal(sgarbossa(noSTChanges).category, 'Modified Sgarbossa criteria not met');
for (const id of Object.keys(noSTChanges)) {
  assert.equal(sgarbossa({...noSTChanges, [id]: 1}).category, 'Modified Sgarbossa criteria met');
}

const shanghai = ecgSyncope['shanghai-brugada'];
assert.equal(shanghai({ecg: 0, history: 5, family: 2, genetics: 1}).score, null);
assert.equal(shanghai({ecg: 2, history: 0, family: 0, genetics: 0}).category, 'Possible Brugada syndrome');
assert.equal(shanghai({ecg: 2, history: 2, family: 0, genetics: 1}).score, 3.5);
assert.equal(shanghai({ecg: 2, history: 2, family: 0, genetics: 1}).category, 'Probable or definite Brugada syndrome');
assert.equal(shanghai({ecg: 3.5, history: 5, family: 2, genetics: 1}).score, 9);
for (const history of [3, 4]) {
  assert.equal(shanghai({ecg: 2, history, family: 0, genetics: 0}).score, 4);
}

const tisdale = ecgSyncope.tisdale;
const tisdaleBaseline = {age: 0, female: 0, loop: 0, potassium: 0, qtc: 0, mi: 0, sepsis: 0, hf: 0, medications: 0};
const tisdaleCases = [
  [{medications: 1}, 3, 'Low risk', '15%'],
  [{medications: 2}, 6, 'Low risk', '15%'],
  [{medications: 2, age: 1}, 7, 'Moderate risk', '37%'],
  [{medications: 2, age: 1, hf: 1}, 10, 'Moderate risk', '37%'],
  [{medications: 2, age: 1, hf: 1, loop: 1}, 11, 'High risk', '73%'],
  [{age: 1, female: 1, loop: 1, potassium: 1, qtc: 1, mi: 1, sepsis: 1, hf: 1, medications: 2}, 21, 'High risk', '73%']
];
for (const [changes, score, category, incidence] of tisdaleCases) {
  const result = tisdale({...tisdaleBaseline, ...changes});
  assert.equal(result.score, score);
  assert.equal(result.category, category);
  assert.equal(result.metrics[0].value, incidence);
}

const egsys = ecgSyncope.egsys;
const noSyncopeFeatures = {ecg_disease: 0, palpitations: 0, effort: 0, supine: 0, prodrome: 0, trigger: 0};
for (const [changes, score, incidence] of [
  [{prodrome: 1, trigger: 1}, -2, '2%'],
  [{effort: 1}, 3, '13%'],
  [{palpitations: 1}, 4, '33%'],
  [{effort: 1, supine: 1}, 5, '77%']
]) {
  const result = egsys({...noSyncopeFeatures, ...changes});
  assert.equal(result.score, score);
  assert.equal(result.metrics[0].value, incidence);
}

const boston = ecgSyncope['boston-syncope'];
const noBostonFindings = {acs: 0, conduction: 0, cardiac_history: 0, valvular: 0, family: 0, volume: 0, vitals: 0, cns: 0};
assert.equal(boston(noBostonFindings).category, 'Boston Syncope Criteria negative');
for (const id of Object.keys(noBostonFindings)) {
  assert.equal(boston({...noBostonFindings, [id]: 1}).category, 'Boston Syncope Criteria positive');
}

const fourTs = ecgSyncope['four-ts'];
for (const [input, score, category] of [
  [{platelets: 2, timing: 1, thrombosis: 0, other: 0}, 3, 'Low'],
  [{platelets: 2, timing: 2, thrombosis: 0, other: 0}, 4, 'Intermediate'],
  [{platelets: 2, timing: 2, thrombosis: 0, other: 1}, 5, 'Intermediate'],
  [{platelets: 2, timing: 2, thrombosis: 0, other: 2}, 6, 'High']
]) {
  const result = fourTs(input);
  assert.equal(result.score, score);
  assert.equal(result.category, category + ' pretest probability of HIT');
}

const plasmic = ecgSyncope.plasmic;
const plasmicHigh = {platelets: 1, hemolysis: 1, cancer: 0, transplant: 0, mcv: 1, inr: 1, creatinine: 1};
assert.equal(plasmic(plasmicHigh).score, 7);
assert.equal(plasmic({...plasmicHigh, cancer: 1}).metrics[0].value, '62–82%');
assert.equal(plasmic({...plasmicHigh, cancer: 1, transplant: 1}).metrics[0].value, '5–24%');
assert.equal(plasmic({...plasmicHigh, cancer: 1, transplant: 1, inr: 0}).metrics[0].value, '0–4%');

// Verify that every value offered by each form produces a finite score or an explicit rule-only result.
function* formValues(fields, current = {}, index = 0) {
  if (index === fields.length) {
    yield current;
    return;
  }
  const field = fields[index];
  for (const {value} of field.options ?? [{value: null}]) {
    yield* formValues(fields, {...current, [field.id]: value}, index + 1);
  }
}

for (const {slug, fields} of definitions) {
  for (const values of formValues(fields)) {
    const result = ecgSyncope[slug](values);
    assert.ok(result.score === null || Number.isFinite(result.score), slug);
    if (result.maximum != null) assert.ok(result.score <= result.maximum, slug);
    assert.ok(result.category, slug);
  }
}

console.log('Passed all 8 ECG, syncope, aortic and hematology tools.');
