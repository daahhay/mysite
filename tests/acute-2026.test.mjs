import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {acute2026, validateAcute2026} from '../calculators/acute-2026.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/acute-2026.json', import.meta.url)));
assert.deepEqual(new Set(definitions.map(({slug}) => slug)), new Set(Object.keys(acute2026)));
assert.equal(definitions.length, 10);
const metric = (result, label) => result.metrics.find(item => item.label === label)?.value;
const baseline = slug => Object.fromEntries(definitions.find(tool => tool.slug === slug).fields.map(field =>
  [field.id, field.optional ? null : field.default ?? field.options?.[0]?.value ?? field.min]));

const neuroSlug = 'post-arrest-neuroprognostication';
const neuro = acute2026[neuroSlug];
const neuroPatient = {...baseline(neuroSlug), eligible:1};
assert.match(neuro({...neuroPatient, eligible:0}).category, /unmet/);
assert.match(neuro(neuroPatient).category, /indeterminate/);
assert.match(neuro({...neuroPatient, n20:1}).category, /indeterminate/);
assert.match(neuro({...neuroPatient, n20:1, reflexes:1}).category, /Poor neurological/);
assert.match(neuro({...neuroPatient, n20:1, reflexes:1, nse_good:1}).category, /Reassess/);
assert.match(neuro({...neuroPatient, motor_good:1}).category, /Good neurological/);
assert.match(neuro({...neuroPatient, eeg:2, motor_good:1}).category, /Favorable findings documented/);

const miracle = acute2026.miracle2;
const arrest = {...baseline('miracle2'), age:59, ph:7.2};
assert.equal(miracle(arrest).score, 0);
assert.equal(miracle({...arrest, age:60}).score, 1);
assert.equal(miracle({...arrest, age:80}).score, 1);
assert.equal(miracle({...arrest, age:81}).score, 3);
assert.equal(miracle({...arrest, ph:7.19}).score, 1);
assert.equal(metric(miracle({...arrest, age:81}), 'Observed outcome in the development cohort'), '55.4%');
assert.equal(miracle({...arrest, age:90, ph:7.1, unwitnessed:1, nonshockable:1, rhythms:1, epinephrine:1, pupil:1}).score, 10);

const goFar = acute2026['go-far'];
const goPatient = {...baseline('go-far'), age:69};
const outcome = 'Observed survival to discharge with CPC 1';
assert.equal(goFar({...goPatient, intact:1}).score, -15);
assert.equal(metric(goFar({...goPatient, intact:1}), outcome), '27.5%');
assert.equal(goFar({...goPatient, age:70}).score, 2);
assert.equal(goFar({...goPatient, age:75}).score, 5);
assert.equal(goFar({...goPatient, age:80}).score, 6);
assert.equal(goFar({...goPatient, age:85}).score, 11);
assert.equal(metric(goFar({...goPatient, trauma:1, renal:1}), outcome), '1.7%');
assert.equal(metric(goFar({...goPatient, trauma:1, stroke:1, hepatic:1}), outcome), '0.9%');

const pe = acute2026['pe-risk-class'];
const lowPe = {...baseline('pe-risk-class'), aha_symptoms:1};
const esc = result => metric(result, 'ESC 2019');
const aha = result => metric(result, 'AHA/ACC 2026');
assert.equal(esc(pe(lowPe)), 'Low risk');
assert.match(aha(pe(lowPe)), /^B1 /);
assert.match(aha(pe({...lowPe, aha_symptoms:0})), /^A /);
assert.match(aha(pe({...lowPe, clot:1})), /^B2 /);
assert.equal(esc(pe({...lowPe, troponin:1})), 'Intermediate-low risk');
assert.equal(esc(pe({...lowPe, rv:2, troponin:2})), 'Low clinical risk. Imaging or troponin pending.');
const highClinical = {...lowPe, esc_severity:1, aha_severity:1};
assert.match(aha(pe(highClinical)), /^C1 /);
assert.match(aha(pe({...highClinical, rv:1})), /^C2 /);
assert.match(aha(pe({...highClinical, rv:1, natriuretic:1})), /^C3 /);
assert.equal(esc(pe({...highClinical, rv:1, natriuretic:1})), 'Intermediate-low risk');
const highBiomarker = pe({...highClinical, rv:1, troponin:1, c_resp:1});
assert.equal(esc(highBiomarker), 'Intermediate-high risk');
assert.equal(metric(highBiomarker, 'AHA/ACC respiratory modifier'), 'C3R');
assert.match(aha(pe({...highClinical, rv:2, troponin:2, natriuretic:2})), /^C /);
assert.match(aha(pe({...lowPe, aha_circulation:1})), /^D1 /);
assert.match(aha(pe({...lowPe, aha_circulation:2})), /^D2 /);
assert.match(aha(pe({...lowPe, aha_circulation:3})), /^E1 /);
assert.match(aha(pe({...lowPe, aha_circulation:4})), /^E2 /);
assert.equal(esc(pe({...lowPe, esc_instability:1})), 'High risk');

const winter = acute2026['winters-formula'];
const standardAcid = {hco3:12, paco2:24, paco2_unit:0};
assert.equal(winter(standardAcid).score, '26.0');
assert.equal(metric(winter(standardAcid), 'Expected PaCO₂ range'), '24.0–28.0 mmHg');
assert.match(metric(winter(standardAcid), 'Respiratory response'), /Within/);
assert.match(metric(winter({...standardAcid, paco2:28.1}), 'Respiratory response'), /respiratory acidosis/);
assert.match(metric(winter({...standardAcid, paco2:23.9}), 'Respiratory response'), /respiratory alkalosis/);
assert.equal(metric(winter({...standardAcid, paco2:3.6, paco2_unit:1}), 'Measured PaCO₂'), '27.0 mmHg');
assert.match(validateAcute2026('winters-formula', {paco2:40, paco2_unit:1}), /unit/);

const gap = acute2026['serum-anion-gap'];
const electrolytes = {sodium:140, chloride:105, hco3:24, albumin:20, albumin_unit:1, gap_upper:12};
assert.equal(gap(electrolytes).score, '11.0');
assert.equal(metric(gap(electrolytes), 'Albumin-adjusted anion gap'), '16.0 mEq/L');
assert.equal(metric(gap(electrolytes), 'Comparison with the laboratory upper limit'), 'Above the upper limit');
assert.match(validateAcute2026('serum-anion-gap', {...electrolytes, albumin_unit:0}), /albumin/);

const abg = acute2026['abg-analyzer'];
const normal = {ph:7.40, paco2:40, paco2_unit:0, hco3:24, chronicity:2};
assert.match(abg(normal).category, /within reference ranges/);
assert.equal(abg({...normal, ...standardAcid, ph:7.32}).category, 'Metabolic acidosis');
assert.equal(abg({...normal, ph:7.23, paco2:50, hco3:20}).category, 'Combined respiratory and metabolic acidosis');
assert.equal(abg({...normal, ph:7.65}).category, 'Check the blood gas values');
assert.match(validateAcute2026('abg-analyzer', {...normal, sodium:140}), /both sodium and chloride/);

const gorlin = acute2026['gorlin-valve-area'];
const hemo = {valve:0, co:5, hr:75, systolic_period:0.3, diastolic_period:0.4, gradient:40};
assert.equal(gorlin(hemo).score, '0.79');
assert.equal(gorlin({...hemo, valve:1, gradient:10}).score, '1.40');
assert.match(validateAcute2026('gorlin-valve-area', {...hemo, systolic_period:0.8}), /shorter/);

const scap = acute2026.scap;
const pneumonia = baseline('scap');
assert.equal(scap(pneumonia).score, 0);
assert.equal(scap({...pneumonia, tachypnea:1}).score, 9);
assert.match(scap({...pneumonia, tachypnea:1}).category, /Below/);
assert.equal(scap({...pneumonia, age:1, imaging:1}).score, 10);
assert.match(scap({...pneumonia, age:1, imaging:1}).category, /Meets/);
assert.equal(scap(Object.fromEntries(Object.keys(pneumonia).map(key => [key, 1]))).score, 59);

const sic = acute2026.sic;
assert.equal(sic({platelets:150, inr:1.2, sofa:0}).score, 0);
assert.equal(sic({platelets:100, inr:1.4, sofa:16}).score, 4);
assert.match(sic({platelets:100, inr:1.4, sofa:16}).category, /unmet/);
assert.match(sic({platelets:100, inr:1.41, sofa:1}).category, /Meets/);
assert.equal(sic({platelets:99, inr:1.41, sofa:16}).score, 6);
