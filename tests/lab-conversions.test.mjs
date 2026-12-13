import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {labConversions, validateLabConversions} from '../calculators/lab-conversions.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/lab-conversions.json', import.meta.url)));
assert.deepEqual(definitions.map(({slug}) => slug).sort(), Object.keys(labConversions).sort());
for (const definition of definitions) {
  assert.ok(definition.references.length > 0);
  for (const field of definition.fields.filter(field => field.type === 'number' && field.id !== 'age')) {
    const units = definition.fields.find(candidate => candidate.inline_with === field.id);
    assert.equal(units?.type, 'select', definition.slug + ' ' + field.id);
    assert.equal(units.options.length, 2);
  }
}

const sampson = labConversions['sampson-ldl-c'];
const martin = labConversions['martin-ldl-c'];
const lipid = {tc: 200, hdl: 50, tg: 150};
const lipidSi = {tc: 200 / 38.67, tc_unit: 1, hdl: 50 / 38.67, hdl_unit: 1, tg: 150 / 88.57, tg_unit: 1};
const values = answer => Object.fromEntries(answer.metrics.map(({label, value}) => [label, value]));
// Independently calculated with Python Decimal from the published coefficients.
assert.equal(values(sampson(lipid))['Original Sampson-NIH (2020)'], '123.4 mg/dL · 3.19 mmol/L');
assert.equal(values(sampson(lipid))['Modified Sampson-NIH (2025)'], '124.8 mg/dL · 3.23 mmol/L');
assert.deepEqual(sampson(lipidSi), sampson(lipid));
assert.equal(martin(lipid).score, '123.7');
assert.equal(values(martin(lipid))['Selected triglyceride-to-VLDL-C factor'], '5.7');
assert.deepEqual(martin(lipidSi), martin(lipid));
const factor = v => values(martin({...lipid, ...v}))['Selected triglyceride-to-VLDL-C factor'];
assert.equal(factor({tc: 149.99, tg: 49.99}), '3.5');
assert.equal(factor({tc: 150, tg: 49.99}), '3.4');
assert.equal(factor({tc: 150, tg: 50}), '3.9');
assert.equal(factor({tc: 150 / 38.67, tc_unit: 1, tg: 50 / 88.57, tg_unit: 1}), '3.9');
assert.equal(factor({tc: 280, tg: 399}), '5.9');
assert.equal(validateLabConversions('martin-ldl-c', {...lipid, tg: 7}), '');
assert.match(validateLabConversions('martin-ldl-c', {...lipid, tg: 400 / 88.57, tg_unit: 1}), /above|below 400/);
assert.match(validateLabConversions('martin-ldl-c', {...lipid, tg: 6.99}), /above|below 400/);
assert.match(validateLabConversions('sampson-ldl-c', {...lipid, tg: 800.1}), /up to 800/);
assert.equal(validateLabConversions('sampson-ldl-c', {...lipid, tg: 800 / 88.57, tg_unit: 1}), '');
assert.match(validateLabConversions('sampson-ldl-c', {...lipid, hdl: 201}), /total cholesterol above/);

const levothyroxine = labConversions['weight-based-levothyroxine'];
assert.equal(levothyroxine({weight: 70}).score, '112.0');
assert.deepEqual(levothyroxine({weight: 70 / 0.45359237, weight_unit: 1}), levothyroxine({weight: 70}));
assert.match(levothyroxine({weight: 130}).detail, /above 200 μg\/day/);

const aa = labConversions['aa-o2-gradient'];
const gas = {baro: 760, pao2: 80, paco2: 40, fio2: 21, age: 60};
const gasSi = {...gas, fio2: 0.21, fio2_unit: 1};
for (const key of ['baro', 'pao2', 'paco2']) {
  gasSi[key] *= 0.1333223684;
  gasSi[key + '_unit'] = 1;
}
assert.equal(aa(gas).score, '19.7');
assert.equal(values(aa(gas))['Approximate upper reference on room air'], '19.0 mmHg · 2.53 kPa');
assert.deepEqual(aa(gasSi), aa(gas));
assert.ok(!('Approximate upper reference on room air' in values(aa({...gas, fio2: 30}))));
assert.ok(!('Approximate upper reference on room air' in values(aa({...gas, age: null}))));
assert.match(validateLabConversions('aa-o2-gradient', {...gas, fio2: 0.5}), /FiO₂/);
assert.match(validateLabConversions('aa-o2-gradient', {...gas, pao2: 220}), /check the measured/i);

const lights = labConversions['lights-criteria'];
const pleural = {serum_protein: 7, fluid_protein: 3.5, serum_ldh: 250, fluid_ldh: 150, ldh_uln: 225};
const pleuralSi = {
  serum_protein: 70, fluid_protein: 35, serum_protein_unit: 1, fluid_protein_unit: 1,
  serum_ldh: 250 / 60, fluid_ldh: 150 / 60, ldh_uln: 225 / 60,
  serum_ldh_unit: 1, fluid_ldh_unit: 1, ldh_uln_unit: 1
};
assert.match(lights(pleural).category, /^Transudate/);
assert.deepEqual(lights(pleuralSi), lights(pleural));
for (const change of [{fluid_protein: 3.6}, {serum_ldh: 245}, {ldh_uln: 220}]) {
  const output = lights({...pleural, ...change});
  assert.match(output.category, /^Exudate/);
  assert.equal(output.metrics.filter(({value}) => value.endsWith(' · Met')).length, 1);
}

console.log('Passed lab calculator equations, SI conversions, and threshold checks.');
