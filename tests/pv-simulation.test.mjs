import assert from 'node:assert/strict';
import {simulatePvLoop, simulationControls, simulationPresets} from '../calculators/pv-simulation.mjs';

const close = (actual, expected, tolerance = 1e-8) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, received ${actual}`);
};

function checkModel(inputs) {
  const model = simulatePvLoop(inputs);
  assert.ok(model);
  const {loop, espvr, edpvr, ea, cardiacOutput} = model;
  const {edv, esv, lvedp, sbp, dbp, esp, strokeVolume, ejectionFraction, mvoPressure} = loop;
  assert.ok(edv > esv && esv > espvr.v0 && espvr.v0 >= 0);
  assert.ok(0 < mvoPressure && mvoPressure < lvedp && lvedp < dbp && dbp < esp && esp < sbp);
  close(strokeVolume, edv - esv);
  close(ejectionFraction, 100 * (edv - esv) / edv);
  close(esp, espvr.ees * (esv - espvr.v0));
  close(esp, ea * (edv - esv));
  close(lvedp, edpvr.pressureAt(edv));
  close(mvoPressure, edpvr.pressureAt(esv));
  assert.equal(edpvr.pressureAt(edpvr.v0), 0);
  close(cardiacOutput, strokeVolume * inputs.hr / 1000);
  const dv = 0.01;
  close(2 * dv / (edpvr.pressureAt(120 + dv) - edpvr.pressureAt(120 - dv)), inputs.compliance, 1e-6);
  return model;
}

const presets = Object.fromEntries(
  Object.entries(simulationPresets).map(([slug, inputs]) => [slug, checkModel(inputs)])
);
assert.equal(Object.keys(presets).length, 7);
const normal = presets.normal;
close(normal.loop.strokeVolume, 72.7848101266);
close(normal.loop.esp, 105.5379746835);
assert.ok(presets.hfref.loop.ejectionFraction < presets.hfpef.loop.ejectionFraction);
assert.ok(presets.hfpef.loop.lvedp > normal.loop.lvedp);
assert.ok(presets['increased-afterload'].loop.strokeVolume < normal.loop.strokeVolume);
assert.ok(presets['increased-afterload'].loop.esp > normal.loop.esp);
assert.ok(presets.hypovolemia.loop.edv < normal.loop.edv);
assert.ok(presets.hypovolemia.loop.strokeVolume < normal.loop.strokeVolume);
assert.ok(presets['increased-contractility'].loop.strokeVolume > normal.loop.strokeVolume);
assert.ok(presets['reduced-compliance'].loop.lvedp > normal.loop.lvedp);
assert.equal(presets['reduced-compliance'].loop.strokeVolume, normal.loop.strokeVolume);

const faster = checkModel({...simulationPresets.normal, hr: 100});
assert.deepEqual(faster.loop, normal.loop);
assert.ok(faster.cardiacOutput > normal.cardiacOutput);

// Cover combinations of every slider minimum and maximum, not just each control in isolation.
const extremes = simulationControls.reduce(
  (inputs, {key, min, max}) => inputs.flatMap(input => [{...input, [key]: min}, {...input, [key]: max}]),
  [{}]
);
for (const params of extremes) checkModel(params);
assert.equal(simulatePvLoop(null), null);
for (const {key, min, max} of simulationControls) {
  for (const invalid of [null, undefined, NaN, Infinity, min - 1, max + 1]) {
    assert.equal(simulatePvLoop({...simulationPresets.normal, [key]: invalid}), null);
  }
}
