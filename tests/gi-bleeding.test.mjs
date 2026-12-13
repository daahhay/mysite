import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {giBleeding, validateGiBleeding} from '../calculators/gi-bleeding.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/gi-bleeding.json', import.meta.url)));
assert.deepEqual(definitions.map(({slug}) => slug), Object.keys(giBleeding));
for (const definition of definitions) {
  for (const unit of definition.fields.filter(field => field.inline_with)) {
    assert.equal(definition.fields.find(field => field.id === unit.inline_with)?.type, 'number');
    assert.equal(unit.type, 'select');
    assert.equal(unit.options.length, 2);
  }
}

const run = (slug, values) => giBleeding[slug](values);
const contribution = (answer, label) => answer.rows.find(row => row.label === label).points;

const forrest = ['Ia', 'Ib', 'IIa', 'IIb', 'IIc', 'III'];
forrest.forEach((label, finding) => assert.equal(run('forrest-classification', {finding}).score, 'Forrest ' + label));

const pre = {age: 59, sbp: 100, sbp_unit: 0, hr: 99, comorbidity: 0};
const preRockall = v => run('rockall-pre-endoscopy', {...pre, ...v});
assert.equal(preRockall().score, 0);
assert.equal(preRockall().metrics[0].value, '0.2%');
assert.equal(preRockall({age: 60}).score, 1);
assert.equal(preRockall({age: 79}).score, 1);
assert.equal(preRockall({age: 80}).score, 2);
assert.equal(preRockall({hr: 100}).score, 1);
assert.equal(preRockall({hr: 100, sbp: 99.9}).score, 2);
assert.equal(preRockall({hr: 100, sbp: 100 / 7.50062, sbp_unit: 1}).score, 1);
assert.equal(preRockall({age: 80, sbp: 88, hr: 100, comorbidity: 3}).score, 7);
const fullRockall = run('rockall-complete', {...pre, age: 80, sbp: 88, hr: 100, comorbidity: 3, diagnosis: 2, stigmata: 2});
assert.equal(fullRockall.score, 11);
assert.deepEqual(fullRockall.metrics.map(item => item.value), ['41.1%', '41.8%']);
assert.equal(run('rockall-complete', {...pre, diagnosis: 0, stigmata: 0}).metrics[1].value, '4.9%');

const aims = {age: 65, sbp: 90.1, sbp_unit: 0, albumin: 3, albumin_unit: 0, inr: 1.5, mental: 0};
const mortality = v => run('aims65', {...aims, ...v});
assert.equal(mortality().score, 0);
assert.equal(mortality({age: 66}).score, 1);
assert.equal(mortality({sbp: 90}).score, 1);
assert.equal(mortality({sbp: 90 / 7.50062, sbp_unit: 1}).score, 1);
assert.equal(mortality({albumin: 29.9, albumin_unit: 1, inr: 1.51}).score, 2);
assert.equal(mortality({albumin: 30, albumin_unit: 1}).score, 0);
const maxAims = mortality({age: 66, albumin: 2.9, inr: 1.51, mental: 1, sbp: 90});
assert.equal(maxAims.score, 5);
assert.equal(maxAims.metrics[0].value, '24.5%');

const base = {female: 0, hb: 13, hb_unit: 0, urea: 6.49, urea_unit: 1,
  sbp: 110, sbp_unit: 0, hr: 99, melena: 0, syncope: 0, liver: 0, hf: 0};
const blatchford = v => run('glasgow-blatchford', {...base, ...v});
assert.equal(blatchford().score, 0);
for (const [urea, bun, points] of [[6.49, 18.17, 0], [6.5, 18.2, 2], [7.99, 22.37, 2], [8, 22.4, 3],
  [9.99, 27.97, 3], [10, 28, 4], [24.99, 69.97, 4], [25, 70, 6]]) {
  assert.equal(contribution(blatchford({urea}), 'Blood urea or BUN'), points);
  assert.equal(contribution(blatchford({urea: bun, urea_unit: 0}), 'Blood urea or BUN'), points);
}
for (const [female, hb, points] of [[0, 9.9, 6], [0, 10, 3], [0, 12, 1], [0, 13, 0], [1, 9.9, 6], [1, 10, 1], [1, 12, 0]]) {
  assert.equal(contribution(blatchford({female, hb}), 'Hemoglobin'), points);
  assert.equal(contribution(blatchford({female, hb: hb * 10, hb_unit: 1}), 'Hemoglobin'), points);
}
for (const [pressure, points] of [[89, 3], [90, 2], [100, 1], [110, 0]]) {
  assert.equal(contribution(blatchford({sbp: pressure}), 'Systolic blood pressure'), points);
  assert.equal(contribution(blatchford({sbp: pressure / 7.50062, sbp_unit: 1}), 'Systolic blood pressure'), points);
}
assert.equal(blatchford({melena: 1}).category, 'Very-low-risk score');
assert.equal(blatchford({syncope: 1}).category, 'Above the very-low-risk threshold');
assert.equal(blatchford({urea: 25, hb: 9.9, sbp: 89, hr: 100, melena: 1, syncope: 1, liver: 1, hf: 1}).score, 23);
assert.match(validateGiBleeding('aims65', {...aims, albumin: 30}), /albumin/);
assert.match(validateGiBleeding('glasgow-blatchford', {...base, hb: 130}), /hemoglobin/);
assert.match(validateGiBleeding('rockall-complete', {...pre, sbp_unit: 1}), /blood pressure/);
assert.equal(validateGiBleeding('glasgow-blatchford', base), '');

console.log('Verified Forrest, both Rockall scores, AIMS65, and Glasgow-Blatchford thresholds and unit equivalence.');
