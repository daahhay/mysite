import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {echoHemodynamics, validateEchoHemodynamics} from '../calculators/echo-hemodynamics.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/echo-hemodynamics.json', import.meta.url)));
assert.equal(definitions.length, 8);
assert.deepEqual(definitions.map(item => item.slug).sort(), Object.keys(echoHemodynamics).sort());

const values = answer => Object.fromEntries(answer.metrics.map(({label, value}) => [label, value]));
const echo = {lvot_d: 20, lvot_vti: 20, av_vti: 90, hr: 70, bsa: 1.8};
const ava = echoHemodynamics['aortic-valve-area'](echo);
assert.equal(ava.score, '0.70');
assert.equal(values(ava)['Indexed aortic valve area'], '0.39 cm²/m²');
assert.equal(values(ava)['Dimensionless velocity index'], '0.22');
assert.ok(!('Indexed aortic valve area' in values(echoHemodynamics['aortic-valve-area']({...echo, bsa: null}))));

const flow = echoHemodynamics['lvot-stroke-volume-cardiac-output'](echo);
assert.equal(flow.score, '4.40');
assert.equal(values(flow)['Stroke volume'], '62.83 mL/beat');
assert.equal(values(flow)['Cardiac index'], '2.44 L/min/m²');
assert.ok(!('Cardiac index' in values(echoHemodynamics['lvot-stroke-volume-cardiac-output']({...echo, bsa: null}))));

const lv = {lvidd: 50, ivsd: 10, pwd: 10, bsa: 1.8, female: 0};
const geometry = echoHemodynamics['lv-mass-geometry'];
assert.equal(geometry(lv).category, 'Normal geometry');
assert.equal(values(geometry(lv))['LV mass'], '181.98 g');
assert.equal(geometry({...lv, female: 1}).category, 'Eccentric hypertrophy');
assert.equal(geometry({...lv, pwd: 12, bsa: 2}).category, 'Concentric remodeling');
assert.equal(geometry({...lv, pwd: 12, bsa: 1.6}).category, 'Concentric hypertrophy');
assert.equal(values(geometry({...lv, pwd: 10.5}))['Relative wall thickness'], '0.42');
assert.equal(geometry({...lv, pwd: 10.5}).category, 'Normal geometry');

const fickInput = {weight: 80, height: 180, sao2: 100, svo2: 75, hgb: 15, hgb_unit: 0, hr: 70, older: 0};
const fick = echoHemodynamics['fick-cardiac-output'];
assert.equal(fick(fickInput).score, '4.98');
assert.equal(values(fick(fickInput))['Stroke volume'], '71.07 mL/beat');
assert.equal(fick({...fickInput, older: 1}).score, '4.38');
assert.deepEqual(fick({...fickInput, hgb: 150, hgb_unit: 1}), fick(fickInput));
assert.match(validateEchoHemodynamics('fick-cardiac-output', {...fickInput, svo2: 100}), /arterial oxygen saturation must exceed/i);
assert.match(validateEchoHemodynamics('fick-cardiac-output', {...fickInput, hgb: 150}), /hemoglobin/);
assert.equal(echoHemodynamics['cardiac-power-output']({map: 90, co: 5}).score, '1.00');
const rvLv = echoHemodynamics['rv-lv-ratio-echo'];
assert.equal(rvLv({rv: 44, lv: 40}).score, '1.100');
assert.match(rvLv({rv: 36, lv: 40}).category, /at or below/);
assert.match(rvLv({rv: 37, lv: 40}).category, /above 0.90/);
const coupling = echoHemodynamics['tapse-pasp-ratio'];
assert.equal(coupling({tapse: 15, pasp: 45}).score, '0.333');
assert.equal(values(coupling({tapse: 31, pasp: 100}))['Legacy comparison band'], 'Above 0.23 through 0.31 mm/mmHg');
assert.equal(values(coupling({tapse: 23, pasp: 100}))['Legacy comparison band'], 'At or below 0.23 mm/mmHg');

const summary = echoHemodynamics['echocardiography-hemodynamics'];
const summaryInput = {...echo, sbp: 120, dbp: 80, ivc_exp: 20, ivc_insp: 8, e_lat: 10, e_sep: 8, e_vel: 90, a_vel: 60};
// Values reproduced by the linked calculator for these synthetic measurements.
assert.deepEqual(values(summary(summaryInput)), {
  'Blood pressure': '120/80 mmHg',
  'Mean arterial pressure (MAP)': '93.33 mmHg',
  'Pulse pressure': '40.00 mmHg',
  'IVC collapsibility index': '60.00 %',
  'IVC distensibility index': '150.00 %',
  'Estimated right atrial pressure (RAP)': '3 mmHg',
  'LVOT cross-sectional area': '3.14 cm²',
  'Stroke volume (SV)': '62.83 mL',
  'Stroke volume index (SVi)': '34.91 mL/m²',
  'Cardiac output (CO)': '4.40 L/min',
  'Cardiac index (CI)': '2.44 L/min/m²',
  'Cardiac power output (CPO)': '0.91 W',
  'Cardiac power index (CPI)': '0.51 W/m²',
  'Reference CO at CI 2.2': '3.96 L/min',
  'Difference from reference CO': '-0.44 L/min',
  'Systemic vascular resistance (SVR)': '1643.09 dyn·s·cm⁻⁵',
  'Systemic vascular resistance index (SVRi)': '2957.55 dyn·s·cm⁻⁵·m²',
  'Average e′': '9.00 cm/s',
  'Mitral E velocity': '90.00 cm/s',
  'Mitral A velocity': '60.00 cm/s',
  'E/A ratio': '1.50',
  'E/e′ (septal)': '11.25',
  'E/e′ (lateral)': '9.00',
  'E/e′ (average)': '10.00',
  'Estimated pulmonary capillary wedge pressure (PCWP)': '14.30 mmHg'
});
const rap = overrides => values(summary({...summaryInput, ...overrides}))['Estimated right atrial pressure (RAP)'];
assert.equal(rap({ivc_exp: 21, ivc_insp: 10.5}), '3 mmHg');
assert.equal(rap({ivc_exp: 21, ivc_insp: 10.6}), '8 mmHg');
assert.equal(rap({ivc_exp: 22, ivc_insp: 11}), '8 mmHg');
assert.equal(rap({ivc_exp: 22, ivc_insp: 12}), '15 mmHg');
const absentWaves = values(summary({...summaryInput, ivc_insp: 0, a_vel: 0}));
assert.match(absentWaves['IVC distensibility index'], /Unavailable/);
assert.match(absentWaves['E/A ratio'], /Unavailable/);

assert.deepEqual(values(summary({})), {});
assert.deepEqual(values(summary({sbp: 120, dbp: null})), {});
assert.deepEqual(values(summary({sbp: 120, dbp: 80})), {
  'Blood pressure': '120/80 mmHg',
  'Mean arterial pressure (MAP)': '93.33 mmHg',
  'Pulse pressure': '40.00 mmHg'
});
assert.deepEqual(values(summary({lvot_d: 20})), {'LVOT cross-sectional area': '3.14 cm²'});
assert.deepEqual(values(summary({lvot_d: 20, lvot_vti: 20, hr: null, bsa: 1.8})), {
  'LVOT cross-sectional area': '3.14 cm²',
  'Stroke volume (SV)': '62.83 mL',
  'Stroke volume index (SVi)': '34.91 mL/m²',
  'Reference CO at CI 2.2': '3.96 L/min'
});
assert.deepEqual(values(summary({e_vel: 90, a_vel: null, e_sep: 8})), {
  'Mitral E velocity': '90.00 cm/s',
  'E/e′ (septal)': '11.25'
});
assert.deepEqual(values(summary({a_vel: 0})), {'Mitral A velocity': '0.00 cm/s'});
assert.deepEqual(values(summary({ivc_exp: 20, ivc_insp: null})), {});
assert.match(values(summary({ivc_exp: 20, ivc_insp: 0}))['IVC distensibility index'], /Unavailable/);
assert.deepEqual(values(summary({lvot_d: -20, lvot_vti: Infinity, bsa: 0, e_vel: '90', a_vel: -1})), {});
const inconsistent = values(summary({...summaryInput, sbp: 75, ivc_insp: 21}));
assert.equal(inconsistent['Cardiac output (CO)'], '4.40 L/min');
assert.equal(inconsistent['Estimated pulmonary capillary wedge pressure (PCWP)'], '14.30 mmHg');
for (const label of [
  'Blood pressure', 'Pulse pressure', 'Mean arterial pressure (MAP)', 'Estimated right atrial pressure (RAP)',
  'Cardiac power output (CPO)', 'Systemic vascular resistance (SVR)'
]) assert.ok(!(label in inconsistent), label);

assert.equal(validateEchoHemodynamics('echocardiography-hemodynamics', {sbp: null, dbp: 80}), '');
assert.equal(validateEchoHemodynamics('echocardiography-hemodynamics', {ivc_exp: null, ivc_insp: 8}), '');
assert.match(validateEchoHemodynamics('echocardiography-hemodynamics', {...summaryInput, sbp: 75}), /systolic pressure/i);
assert.match(validateEchoHemodynamics('echocardiography-hemodynamics', {...summaryInput, ivc_insp: 21}), /IVC diameter/);
console.log('Passed eight echo/hemodynamics calculators, including complete and partial composite outputs.');
