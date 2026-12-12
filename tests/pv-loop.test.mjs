import assert from 'node:assert/strict';
import {evaluatePvLoop} from '../calculators/pv-loop.mjs';
import {getPvPlotDomain, samplePvLoop} from '../calculators/pv-loop-chart.mjs';
import {analysisCsv, analysisText, exportPvAnalysis} from '../calculators/pv-exports.mjs';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `Expected ${expected}, got ${actual}`);
}

const input = {edv: 120, esv: 50, sbp: 120, dbp: 80, hr: 75, bsa: 1.8, lvedp: 12};
const {basic, loop, error} = evaluatePvLoop(input);
assert.equal(error, '');
assert.equal(basic.strokeVolume, 70);
close(basic.ejectionFraction, 100 * 70 / 120);
assert.equal(basic.esp, 108);
close(basic.ea, 108 / 70);
assert.equal(basic.cardiacOutput, 5.25);
close(basic.cardiacIndex, 5.25 / 1.8);
close(basic.svi, 70 / 1.8);
close(basic.edvi, 120 / 1.8);
close(basic.esvi, 50 / 1.8);

const partial = evaluatePvLoop({edv: 170, esv: 50, sbp: 120});
assert.equal(partial.loop, null);
assert.equal(partial.basic.strokeVolume, 120);
close(partial.basic.ejectionFraction, 100 * 120 / 170);
assert.equal(partial.basic.esp, 108);
assert.equal(partial.basic.ea, 0.9);
assert.equal(partial.basic.cardiacOutput, null);
assert.equal(partial.basic.lvedp, null);
assert.equal(evaluatePvLoop({}).basic, null);
assert.equal(evaluatePvLoop({edv: 120}).basic, null);

const withDoppler = evaluatePvLoop({...input, lvot_d: 20, lvot_vti: 20, e_lat: 10, e_sep: 8, e_vel: 90});
close(withDoppler.basic.dopplerSV, 20 * Math.PI);
close(withDoppler.basic.strokeVolumeDifference, 70 - 20 * Math.PI);
close(withDoppler.basic.pcwp, 14.3);
assert.equal(evaluatePvLoop({edv: 120, esv: 50, e_lat: 10, e_sep: 8, e_vel: 90}).basic.lvedp, null);

for (const invalid of [{edv: 0}, {esv: 0}, {esv: 120}, {esv: 121}, {edv: Infinity}, {esv: NaN}]) {
  const answer = evaluatePvLoop({...input, ...invalid});
  assert.equal(answer.basic, null);
  assert.equal(answer.loop, null);
  assert.ok(answer.error);
}
for (const invalid of [{sbp: 80}, {dbp: 0}, {sbp: -1}, {lvedp: 80}, {lvedp: -1}]) {
  const answer = evaluatePvLoop({...input, ...invalid});
  assert.equal(answer.basic.strokeVolume, 70);
  assert.equal(answer.loop, null);
  assert.ok(answer.error);
}
assert.equal(evaluatePvLoop({...input, lvedp: 0}).loop.lvedp, 0);
assert.ok(evaluatePvLoop({...input, sbp: 95, dbp: 90}).loop);

const extreme = evaluatePvLoop({...input, edv: 1400, esv: 1399.9, sbp: 280, dbp: 170}).loop;
for (const plotted of [loop, extreme]) {
  const points = samplePvLoop(plotted);
  assert.ok(points.length > 60);
  assert.ok(points.every(({volume, pressure}) => Number.isFinite(volume) && Number.isFinite(pressure)));
  const signedAreaTwice = points.slice(1).reduce((sum, {volume, pressure}, index) => {
    const {volume: lastVolume, pressure: lastPressure} = points[index];
    return sum + lastVolume * pressure - lastPressure * volume;
  }, 0);
  assert.ok(signedAreaTwice > 0, 'Loop is counterclockwise on pressure/volume axes');
  const domain = getPvPlotDomain(plotted);
  assert.ok(domain.volumeMin <= plotted.esv && domain.volumeMax >= plotted.edv);
  assert.ok(domain.pressureMax >= plotted.sbp);
}

const analysis = {
  mode: 'Advanced single-beat',
  rows: [{label: 'Estimated pressure', value: 108, unit: 'mmHg', status: 'Estimated', method: '0.9 × cuff SBP'}],
  notes: ['Text with comma, and "quotes".']
};
assert.match(analysisCsv(analysis), /"108","mmHg","Estimated","0\.9 × cuff SBP"/);
assert.match(analysisCsv(analysis), /"Text with comma, and ""quotes""\."/);
assert.match(analysisText(analysis), /108 mmHg \(Estimated\. 0\.9 × cuff SBP\)/);
let printCalled = false;
globalThis.window = {print: () => { printCalled = true; }};
try {
  await exportPvAnalysis('print', analysis);
  assert.ok(printCalled);
} finally {
  delete globalThis.window;
}
console.log('Passed basic PV verification cases, partial inputs, axis geometry and export formatting.');
