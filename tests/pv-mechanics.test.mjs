import assert from 'node:assert/strict';
import {chenElastance, edpvrPressure, klotzEdpvr, KLOTZ_MAX_LVEDP} from '../calculators/pv-mechanics.mjs';

const close = (actual, expected, tolerance = 1e-10) => {
  assert.ok(Number.isFinite(actual) && Math.abs(actual / expected - 1) <= tolerance,
    `Expected ${expected}, got ${actual}`);
};

// Reference values computed independently from equations 2–3 using Python Decimal
// (60 significant digits, polynomial summed term by term).
const measurements = {
  sbp: 120, dbp: 80, esv: 50, strokeVolume: 70, ejectionFraction: 100 * 70 / 120,
  dopplerSV: 67, pep: 85, lvet: 260, hr: 75
};
const chen = chenElastance(measurements);
close(chen.timing, 0.24637681159420289855);
assert.equal(chen.systolicPeriod, 345);
close(chen.meanNormalizedElastance, 0.34989390258217054586);
close(chen.normalizedElastance, 0.38226017464463264593);
close(chen.ees, 1.51166485302655718503);
close(chen.v0, -21.44440765674310325898);
close(chen.eaToEes, 1.06633444263795676506);
close(chen.volumetricEaToEes, 1.02063439509633004656);
close(chen.ees * (measurements.esv - chen.v0), 108);
assert.deepEqual(chenElastance({...measurements, hr: undefined}), chen);

const secondChen = chenElastance({
  ...measurements, strokeVolume: 120, ejectionFraction: 100 * 120 / 170, dopplerSV: 120, pep: 100, lvet: 290
});
close(secondChen.ees, 0.90586050428795794286);
close(secondChen.v0, -69.22365473356436527276);
assert.equal(secondChen.volumetricEaToEes, secondChen.eaToEes);

for (const invalid of [
  {pep: 0}, {lvet: undefined}, {dopplerSV: null}, {dopplerSV: 0}, {hr: NaN},
  {pep: 500, lvet: 300}, {esv: -1}, {sbp: 80}, {ejectionFraction: 100},
  {dbp: 40, sbp: 280, pep: 200, lvet: 200} // The equation yields nonpositive Ees.
]) {
  assert.equal(chenElastance({...measurements, ...invalid}), null, JSON.stringify(invalid));
}

// Reference values from the 2006 paper's equations 5 and 8–11, computed
// independently with Python Decimal at 60 significant digits.
const klotz = klotzEdpvr({edv: 120, lvedp: 12});
close(klotz.v0, 63.36);
close(klotz.v30, 140.29473788125942516830);
close(klotz.beta, 5.86412041682482145706);
close(klotz.alpha, 7.70215139273457546741e-12);
close(edpvrPressure(klotz, 114), 8.88279797743811724796);
close(edpvrPressure(klotz, 120), 12);
close(edpvrPressure(klotz, klotz.v30), 30);
assert.equal(edpvrPressure(klotz, 0), 0);

const lowPressure = klotzEdpvr({edv: 290, lvedp: 0.5});
close(edpvrPressure(lowPressure, 290), 0.5);
const upperBound = klotzEdpvr({edv: 120, lvedp: KLOTZ_MAX_LVEDP});
close(edpvrPressure(upperBound, 120), KLOTZ_MAX_LVEDP);
for (const lvedp of [undefined, 0, -1, Infinity, 28.1, 28.2, 29.9, 30, 40]) {
  assert.equal(klotzEdpvr({edv: 120, lvedp}), null, String(lvedp));
}
assert.equal(klotzEdpvr({edv: -120, lvedp: 12}), null);
console.log('Passed Chen and Klotz numerical reference cases, domain checks and curve anchors.');
