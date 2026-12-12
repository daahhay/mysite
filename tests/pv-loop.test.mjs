import assert from 'node:assert/strict';
import {evaluatePvLoop} from '../calculators/pv-loop.mjs';

const measurements = {edv: 150, esv: 60, lvedp: 12, sbp: 120, dbp: 80};
const hidden = {loop: null, error: ''};

assert.deepEqual(evaluatePvLoop({}), hidden);
assert.deepEqual(evaluatePvLoop({sbp: 120, dbp: 80}), hidden);
for (const key of Object.keys(measurements)) {
  for (const missing of [null, undefined]) {
    assert.deepEqual(evaluatePvLoop({...measurements, [key]: missing}), hidden, `Missing ${key}`);
  }
}

const complete = evaluatePvLoop(measurements);
assert.equal(complete.error, '');
assert.deepEqual(complete.loop, {
  ...measurements, esp: 108, strokeVolume: 90, ejectionFraction: 60
});
const zeroPressure = evaluatePvLoop({...measurements, lvedp: 0});
assert.equal(zeroPressure.error, '');
assert.equal(zeroPressure.loop.lvedp, 0);

const narrowPulse = evaluatePvLoop({...measurements, sbp: 95, dbp: 90});
assert.equal(narrowPulse.error, '');
assert.equal(narrowPulse.loop.esp, 85.5);

for (const invalid of [
  {edv: 0}, {esv: 0}, {esv: -2}, {esv: 150}, {esv: 151},
  {sbp: 80}, {sbp: 79}, {lvedp: 80}, {lvedp: 81},
  {sbp: 95, dbp: 90, lvedp: 85.5}, {edv: Infinity}, {esv: NaN}
]) {
  const answer = evaluatePvLoop({...measurements, ...invalid});
  assert.equal(answer.loop, null);
  assert.ok(answer.error, `Expected a correction message for ${Object.keys(invalid).join(', ')}`);
}
