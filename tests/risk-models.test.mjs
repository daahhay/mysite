import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {riskModels, validateRiskModel} from '../calculators/risk-models.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/risk-models.json', import.meta.url), 'utf8'));
const metric = (result, label) => result.metrics.find(item => item.label === label)?.value;
const close = (sample, expected) => assert(Math.abs(sample - expected) < 1e-8, `${sample} != ${expected}`);

assert.deepEqual(definitions.map(({slug}) => slug), Object.keys(riskModels));
for (const definition of definitions) {
  const inputs = Object.fromEntries(definition.fields.map(field => [
    field.id, field.optional ? null : field.options ? field.options[0].value : field.min
  ]));
  if (definition.slug === 'iabp-shock-ii') inputs.glucose = 1;
  assert.equal(validateRiskModel(definition.slug, inputs), '');
  const result = riskModels[definition.slug](inputs);
  assert(result.category && result.detail);
  assert(result.rows.every(row => Number.isFinite(row.points)));
  assert(!JSON.stringify(result).includes('NaN'));
}

const euro = riskModels['euroscore-ii'];
const baseline = {
  age: 60, female: 0, diabetes: 0, lung: 0, mobility: 0, renal: 0, critical: 0,
  nyha: 0, angina: 0, arteriopathy: 0, redo: 0, endocarditis: 0, lvef: 0, mi: 0,
  pasp: 0, urgency: 0, procedure: 0, aorta: 0
};
close(euro(baseline).score, 0.498651559963);
assert.equal(euro({...baseline, age: 59}).score, euro(baseline).score);
close(euro({...baseline, age: 61}).logOdds, -5.2675008);
close(euro({...baseline, procedure: 1}).logOdds, -5.2898071);
close(euro({
  age: 75, female: 1, diabetes: 1, lung: 1, mobility: 1, renal: 2, critical: 1,
  nyha: 2, angina: 1, arteriopathy: 1, redo: 1, endocarditis: 1, lvef: 2, mi: 1,
  pasp: 2, urgency: 2, procedure: 2, aorta: 1
}).score, 98.357756801699);

const euromacs = riskModels['euromacs-rhf'];
const lvAdCandidate = {ra_pcwp: 1, hgb: 0, inotropes: 0, intermacs: 0, rv: 0};
assert.equal(metric(euromacs(lvAdCandidate), 'Validation cohort'), '12.5%');
assert.equal(metric(euromacs({...lvAdCandidate, rv: 1}), 'Validation cohort'), '27.8%');
assert.equal(metric(euromacs({...lvAdCandidate, inotropes: 1}), 'Validation cohort'), '42.4%');
assert.equal(euromacs({ra_pcwp: 1, hgb: 1, inotropes: 1, intermacs: 1, rv: 1}).score, 9.5);

const nrpe = riskModels.nrpe;
const urineSample = {egfr: 65, height: 170, weight: 75, scr: 1.2, scr_unit: 0, ucr: 75, ucr_unit: 0, unat: 150};
assert.equal(nrpe(urineSample).score, '32.8');
assert.equal(metric(nrpe(urineSample), 'Predicted six-hour urine volume'), '218 mL');
assert.equal(metric(nrpe(urineSample), 'Body surface area (Du Bois)'), '1.86 m²');
assert.deepEqual(nrpe({...urineSample, scr: 1.2 * 88.4, scr_unit: 1, ucr: 75 * 88.4, ucr_unit: 1}), nrpe(urineSample));
assert.equal(nrpe({...urineSample, ucr: 75 * 88.4, ucr_unit: 1}).score, '32.8');
assert.equal(nrpe({...urineSample, unat: 250}).category, 'Suboptimal predicted natriuretic response');
assert.equal(nrpe({...urineSample, unat: 500}).category, 'Predicted output at least 100 mmol');

const sodiumCorrection = riskModels['sodium-correction-rate'];
const lowSodium = {female: 0, age_group: 2, weight: 60, sodium: 120, rate: 0.5, rate_unit: 0, target: 125};
const highSodium = {female: 1, age_group: 2, weight: 60, sodium: 160, rate: 6, rate_unit: 1, target: 150};
assert.equal(metric(sodiumCorrection(lowSodium), '3% sodium chloride · estimated initial rate'), '39.4 mL/hour');
assert.equal(metric(sodiumCorrection(lowSodium), '3% sodium chloride · estimated volume to target'), '0.39 L');
assert.equal(metric(sodiumCorrection(lowSodium), '5% sodium chloride · estimated initial rate'), '21.1 mL/hour');
assert.equal(metric(sodiumCorrection(lowSodium), '2% sodium chloride · estimated initial rate'), '70.1 mL/hour');
assert.equal(metric(sodiumCorrection(lowSodium), 'Time at that correction rate'), '10.0 hours');
assert.equal(metric(sodiumCorrection(highSodium), 'Dextrose 5% in water · estimated initial rate'), '43.8 mL/hour');
assert.equal(metric(sodiumCorrection(highSodium), 'Dextrose 5% in water · estimated volume to target'), '1.80 L');
assert.equal(metric(sodiumCorrection(highSodium), '0.2% sodium chloride · estimated initial rate'), '55.6 mL/hour');
assert.equal(metric(sodiumCorrection(highSodium), '0.9% sodium chloride · estimated initial rate'), undefined);
assert.equal(metric(sodiumCorrection({...highSodium, target: null}), 'Calculation target'), '145 mmol/L');
assert.equal(metric(sodiumCorrection({...lowSodium, target: null}), 'Calculation target'), '135 mmol/L');
assert.equal(sodiumCorrection({...lowSodium, sodium: 140}).metrics.length, 1);
assert.match(validateRiskModel('sodium-correction-rate', {...lowSodium, target: 119}), /above/);
assert.match(validateRiskModel('sodium-correction-rate', {...highSodium, target: 165}), /below/);
assert.match(validateRiskModel('sodium-correction-rate', {...lowSodium, rate: 3}), /rate and unit/);
assert.equal(validateRiskModel('sodium-correction-rate', {...highSodium, rate: 48}), '');

const iabp = riskModels['iabp-shock-ii'];
const shock = {age: 73, stroke: 0, glucose: 191, scr: 1.5, lactate: 5, timi: 3};
assert.equal(iabp(shock).score, 0);
assert.equal(metric(iabp(shock), 'Observed 30-day mortality'), '23.8%');
assert.equal(metric(iabp({...shock, age: 74, stroke: 1}), 'Observed 30-day mortality'), '49.2%');
assert.equal(metric(iabp({...shock, age: 74, stroke: 1, timi: 2}), 'Observed 30-day mortality'), '76.6%');
assert.equal(iabp({age: 74, stroke: 1, glucose: 191.1, scr: 1.51, lactate: 5.1, timi: 2}).score, 9);
const shockSi = {...shock, glucose: 10.6, glucose_unit: 1, scr: 132.6, scr_unit: 1};
assert.deepEqual(iabp(shockSi), iabp(shock));
assert.equal(iabp({...shockSi, glucose: 10.61}).score, 1);
assert.equal(iabp({...shockSi, scr: 132.7}).score, 1);
assert.equal(iabp({...shockSi, glucose: 10.61, scr: 132.7}).score, 2);
assert.equal(iabp({...shockSi, glucose: 191, glucose_unit: 0, scr: 132.7}).score, 1);
assert.equal(validateRiskModel('iabp-shock-ii', shockSi), '');
assert.match(validateRiskModel('iabp-shock-ii', {...shockSi, glucose: 191}), /glucose value and unit/);
assert.match(validateRiskModel('iabp-shock-ii', {...shockSi, scr_unit: 0}), /creatinine value and unit/);

const cardShock = riskModels.cardshock;
const card = {age: 75, confusion: 0, prior_mi_cabg: 0, acs: 0, lvef: 40, lactate: 1.99, egfr: 60.1};
assert.equal(cardShock(card).score, 0);
assert.equal(metric(cardShock(card), 'Observed in-hospital mortality'), '8.7%');
assert.equal(cardShock({...card, lactate: 2, egfr: 60}).score, 2);
assert.equal(cardShock({...card, lactate: 4, egfr: 30}).score, 2);
assert.equal(metric(cardShock({...card, lactate: 4.1, egfr: 29.9}), 'Observed in-hospital mortality'), '36%');
assert.equal(metric(cardShock({...card, age: 76, lvef: 39.9, lactate: 4.1, egfr: 29.9}), 'Observed in-hospital mortality'), '77%');
assert.equal(cardShock({age: 76, confusion: 1, prior_mi_cabg: 1, acs: 1, lvef: 39.9, lactate: 4.1, egfr: 29.9}).score, 9);

console.log('Passed EuroSCORE II, EUROMACS-RHF, NRPE, sodium correction, IABP-SHOCK II and CardShock reference cases and thresholds.');
