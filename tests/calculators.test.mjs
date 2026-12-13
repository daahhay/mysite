import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculate, validate} from '../calculators/engine.mjs';
import './echo-hemodynamics.test.mjs';
import './pv-loop.test.mjs';
import './pv-mechanics.test.mjs';
import './pv-simulation.test.mjs';
import './ecg-syncope.test.mjs';
import './risk-models.test.mjs';
import './clinical-tools-2026.test.mjs';
import './acute-2026.test.mjs';
import './cardio-2026.test.mjs';
import './ecmo-calculators.test.mjs';
import './hf-prediction.test.mjs';
import './lab-conversions.test.mjs';
import './gi-bleeding.test.mjs';
import './bedside-screening.test.mjs';
const definitions=JSON.parse(readFileSync(new URL('../calculators/data.json',import.meta.url)));
const zero=slug=>Object.fromEntries(definitions.find(d=>d.slug===slug).fields.map(f=>[f.id,f.optional?null:f.options?(f.default ?? f.options[0].value):f.min]));
const score=(slug,v)=>calculate(slug,v).score;
let v={...zero('cha2ds2-vasc'),age:64};
assert.equal(score('cha2ds2-vasc',v),0);
assert.equal(score('cha2ds2-vasc',{...v,age:65}),1);
assert.equal(score('cha2ds2-vasc',{...v,age:74}),1);
assert.equal(score('cha2ds2-vasc',{...v,age:75,female:1,hf:1,htn:1,diabetes:1,stroke:1,vascular:1}),9);
v={age:60,bmi:30,af:0,htn2:0,pasp:35,ee:9};
assert.equal(score('h2fpef',v),0);
assert.equal(score('h2fpef',{age:61,bmi:30.1,af:1,htn2:1,pasp:35.1,ee:9.1}),9);
assert.match(calculate('h2fpef',{...v,bmi:31}).category,/Intermediate/);
assert.match(calculate('h2fpef',{...v,bmi:31,af:1,age:61}).category,/High/);
v={age:65,hr:74,vte:0,surgery:0,cancer:0,pain:0,hemoptysis:0,signs:0};
for(const slug of ['revised-geneva','simplified-geneva']) {
 const simple=slug==='simplified-geneva';
 assert.equal(score(slug,v),0);
 assert.equal(score(slug,{...v,hr:75}),simple?1:3);
 assert.equal(score(slug,{...v,hr:94}),simple?1:3);
 assert.equal(score(slug,{...v,hr:95}),simple?2:5);
 assert.equal(score(slug,{age:66,hr:95,vte:1,surgery:1,cancer:1,pain:1,hemoptysis:1,signs:1}),simple?9:22);
}
v={age:65,female:1,cancer:0,hf:0,lung:0,hr:109,sbp:100,rr:29,temp:36,mental:0,sat:90};
for(const [age,category] of [[65,'I'],[66,'II'],[85,'II'],[86,'III'],[105,'III'],[106,'IV'],[125,'IV'],[126,'V']]) {
 assert.equal(calculate('pesi',{...v,age}).category.split(' · ')[0],'Class '+category);
}
assert.equal(score('pesi',{...v,age:80,female:0,cancer:1,hf:1,lung:1,hr:110,sbp:99,rr:30,temp:35.9,mental:1,sat:89}),310);
v={age:80,cancer:0,cardiopulmonary:0,hr:109,sbp:100,sat:90};
assert.equal(score('spesi',v),0);
assert.equal(score('spesi',{age:81,cancer:1,cardiopulmonary:1,hr:110,sbp:99,sat:89}),6);
const aba=calculate('hfpef-aba',{age:70,bmi:30,af:0});
assert.ok(Math.abs(aba.logOdds-0.645199)<1e-9);
assert.ok(Math.abs(aba.score-65.592775658)<0.00001);
v={age:74,female:0,af:0,septal:7,lateral:10,ee:8,tr:2.8,gls:16,lavi:28,lvmi:115,rwt:.42,wall:11,nt:124,bnp:null};
assert.equal(score('hfa-peff',v),0);
assert.equal(calculate('hfa-peff',v).incomplete,false);
assert.equal(score('hfa-peff',{...v,septal:6.9}),2);
assert.equal(score('hfa-peff',{...v,age:75,septal:6.9}),0);
assert.equal(score('hfa-peff',{...v,ee:14.9}),1);
assert.equal(score('hfa-peff',{...v,ee:15}),2);
assert.equal(score('hfa-peff',{...v,lavi:34}),1);
assert.equal(score('hfa-peff',{...v,lavi:34.1}),2);
assert.equal(score('hfa-peff',{...v,af:1,lavi:40,nt:660}),2);
assert.equal(score('hfa-peff',{...v,af:1,lavi:40.1,nt:660.1}),4);
assert.equal(score('hfa-peff',{...v,lvmi:149,rwt:.43}),2);
assert.equal(score('hfa-peff',{...v,female:1,lvmi:122,rwt:.43}),2);
assert.equal(score('hfa-peff',{...v,ee:15,septal:4,tr:3,lavi:50,lvmi:160,rwt:.5,nt:1000,bnp:500}),6);
assert.equal(calculate('hfa-peff',{...v,septal:null}).incomplete,true);
assert.equal(score('hfa-peff',{...zero('hfa-peff'),ee:15}),2);
for(const definition of definitions) {
 assert.notEqual(validate(definition,{}),'');
 const values=zero(definition.slug);
 if(definition.slug==='hfa-peff') values.ee=8;
 if(definition.slug==='qtc') values.qt=350;
 assert.equal(validate(definition,values),'');
 if (definition.slug==='coapt') {
  assert.notEqual(validate(definition,{...values,egfr:2}),'');
  assert.notEqual(validate(definition,{...values,tr:4}),'');
  continue;
 }
 if (!definition.fields.some(field => field.id === 'age' && field.type === 'number')) continue;
 assert.notEqual(validate(definition,{...values,age:-1}),'');
 assert.notEqual(validate(definition,{...values,age:NaN}),'');
 assert.notEqual(validate(definition,{...values,age:60.5}),'');
}
assert.notEqual(validate(definitions.find(d=>d.slug==='hfpef-aba'),{age:70,bmi:30,af:null}),'');
console.log('Passed calculator threshold, domain, probability and validation checks.');

// Exercise every achievable H2FPEF total and its nomogram estimate.
const estimates=['<20%','≈23%','≈39%','≈56%','≈72%','≈83%','≈91%','≈95%','>95%','>95%'];
const seen=new Set();
for(let mask=0;mask<64;mask++){
 const result=calculate('h2fpef',{bmi:mask&1?31:30,af:mask&2?1:0,age:mask&4?61:60,htn2:mask&8?1:0,pasp:mask&16?36:35,ee:mask&32?10:9});
 assert.equal(result.estimatedProbability,estimates[result.score]);
 assert.equal(result.maximum,9);
 assert.equal(result.probability,undefined);
 seen.add(result.score);
}
assert.equal(seen.size,10);
console.log('Passed all H2FPEF probability conversions.');

// Check all baseline combinations against the source calculator's grouped rates.
const coapt=definitions.find(d=>d.slug==='coapt');
const referenceMedical=[[23.3,27.9,37],[23.3,48.4,51.9],[20.8,41.6,51.7],[33.8,44.3,60.6],[40.8,55,65.7],[59.4,83.1,89.2],[61,62.5,78.2],[62.6,75.9,80.4],[72.7,84.2,91.2]];
const referenceTeer=[[11.5,19.5,24.8],[14.5,35.6,40],[26.2,22.5,34.8],[25,27.2,39],[27.9,27.2,37.5],[28.8,45.1,57.8],[42.5,45.7,55.4],[48.5,57.3,72],[49,67.4,70.4]];
const totals=new Set();
function checkCoapt(index,values){
 if(index<coapt.fields.length){
  const f=coapt.fields[index];
  for(const option of f.options) checkCoapt(index+1,{...values,[f.id]:option.value});
  return;
 }
 assert.equal(validate(coapt,values),'');
 const expected=values.copd+values.af+(values.nyha>=2?1:0)+values.egfr+values.lvef+values.lvesd+values.rvsp+(values.tr>=1?2:0);
 const result=calculate('coapt',values);
 assert.equal(result.score,expected);
 assert.equal(result.maximum,15);
 const group=expected<3?0:expected>9?8:expected-2;
 assert.deepEqual(result.outcomes.map(o=>o.medical),referenceMedical[group]);
 assert.deepEqual(result.outcomes.map(o=>o.teer),referenceTeer[group]);
 assert.equal(result.scoreGroup,expected<3?'0–2':expected>9?'≥10':String(expected));
 totals.add(expected);
}
checkCoapt(0,{});
assert.equal(totals.size,16);
console.log('Passed COAPT inputs, all 16 scores and both treatment outcome tables.');

// Original InterTAK weights and consensus Figure 1 threshold; exercise all 128 patterns.
const intertak=definitions.find(d=>d.slug==='intertak');
const intertakKeys=['female','emotional','physical','no_st_depression','psychiatric','neurologic','qtc'];
const intertakWeights=[25,24,13,12,11,9,6];
const intertakSeen=new Set();
for(let mask=0;mask<128;mask++){
 const values=Object.fromEntries(intertakKeys.map((key,i)=>[key,(mask>>i)&1]));
 const expected=intertakWeights.reduce((sum,w,i)=>sum+(((mask>>i)&1)?w:0),0);
 const result=calculate('intertak',values);
 assert.equal(validate(intertak,values),'');
 assert.equal(result.score,expected);
 assert.equal(result.maximum,100);
 assert.equal(result.category,expected>70?'High probability of TTS':'Low/intermediate probability of TTS');
 intertakSeen.add(expected);
}
for(const n of [0,70,71,100]) assert.ok(intertakSeen.has(n));
for(const key of intertakKeys){
 const base=Object.fromEntries(intertakKeys.map(k=>[k,0]));
 for(const bad of [null,2,NaN]) assert.notEqual(validate(intertak,{...base,[key]:bad}),'');
}
assert.equal(calculate('intertak',{...zero('intertak'),no_st_depression:1}).score,12);
console.log('Passed all 128 InterTAK combinations, ECG direction and 70/71 boundary.');

const definitionFor = slug => definitions.find(definition => definition.slug === slug);
const result = (slug, inputs) => calculate(slug,{...zero(slug),...inputs});
const component = (answer,label) => answer.rows.find(item=>item.label===label).points;
assert.equal(new Set(definitions.map(d=>d.slug)).size, definitions.length);
assert.equal(result('heart',{history:2,ecg:2,age:65,risk:2,troponin:2}).score,10);
assert.equal(result('heart',{age:44}).score,0);
assert.equal(result('heart',{age:45}).score,1);
const gracePatient={age:70,hr:90,sbp:120,scr:1.2,scr_unit:0,killip:0,arrest:0,st:1,biomarker:1};
assert.equal(result('grace',gracePatient).score,176);
assert.equal(result('grace',gracePatient).metrics.length,2);
assert.equal(result('grace',{...gracePatient,scr:106.08,scr_unit:1}).score,176);
const qtPatient={hr:90,qt:400,qt_unit:0,speed:25,formula:0};
const qtResult = result('qtc',qtPatient);
assert.deepEqual(qtResult.metrics.map(m=>m.value),['489.9 ms','457.9 ms','451.3 ms','452.5 ms','466.7 ms']);
assert.deepEqual(result('qtc',{...qtPatient,qt:10,qt_unit:1}),qtResult);
assert.deepEqual(result('qtc',{...qtPatient,qt:20,qt_unit:1,speed:50}),qtResult);
assert.notEqual(validate(definitionFor('qtc'),{...qtPatient,hr:200}),'');
const dukePatient = {micro:1, fever:1, immune:1, vascular:1};
assert.match(result('duke-iscvid-2023',dukePatient).category,/Definite/);
assert.match(result('duke-iscvid-2023',{...dukePatient,immune:0}).category,/Possible/);
assert.match(result('duke-iscvid-2023',{pathology:1}).category,/Definite/);
assert.match(result('perc',{}).category,/does not apply/);
assert.equal(result('perc',{low:1}).category,'PERC negative');
assert.equal(result('perc',{low:1,age:1}).category,'PERC positive');
for (const [items,cutoff] of [[{},1000],[{likely:1},500]]) {
  assert.match(result('years',{...items,ddimer:cutoff-1}).category,/PE ruled out/);
  assert.match(result('years',{...items,ddimer:cutoff}).category,/PE not ruled out/);
}
assert.match(result('years',{pregnant:1,dvt:1,ultrasound:0,ddimer:0}).category,/ultrasound first/);
assert.match(result('years',{pregnant:1,dvt:1,ultrasound:2}).category,/DVT confirmed/);
assert.match(result('hestia',{hit:1}).category,/not met/);
assert.match(result('cpes',{troponin:1,bnp:1,rv:1,saddle:1,dvt:1,hr:1}).category,/Higher/);
const sofaPatient={pf:100,vent:1,platelets:20,gcs:6,bili_points:3,cv:3,cr_points:3,urine:199};
assert.equal(result('sofa',sofaPatient).score,19);
assert.equal(component(result('sofa',{...sofaPatient,pf:99}),'Respiratory'),4);
assert.equal(component(result('sofa',{...sofaPatient,pf:99,vent:0}),'Respiratory'),2);
assert.equal(component(result('sofa',{...sofaPatient,urine:600}),'Kidney'),3);
const sofa2Patient={oxygenation:0,ratio:75,support:1,platelets:50,brain:0,delirium:1,bili_points:3,cv:0,rrt:0,cr_points:0,urine:2};
assert.equal(result('sofa-2',sofa2Patient).score,14);
assert.equal(result('sofa-2',{...sofa2Patient,oxygenation:3,rrt:1}).score,20);
assert.equal(component(result('sofa-2',{...sofa2Patient,oxygenation:1,ratio:200}),'Respiratory'),3);
assert.equal(component(result('sofa-2',{...sofa2Patient,cr_points:3}),'Kidney'),3);
assert.equal(component(result('sofa-2',{...sofa2Patient,rrt:1,cr_points:null,urine:null}),'Kidney'),4);
assert.match(result('qsofa',{rr:1,sbp:1}).category,/Higher/);
const newsPatient={rr:14,sat:97,oxygen:0,temp:37.0,sbp:130,hr:75,mental:0};
assert.equal(result('news',newsPatient).score,0);
assert.equal(result('news2',{...newsPatient,scale:1}).score,0);
assert.equal(result('news2',{...newsPatient,scale:1,oxygen:1}).score,5);
assert.equal(result('news2',{...newsPatient,scale:1,oxygen:1,sat:92}).score,2);
assert.equal(result('mews',{sbp:70,hr:40,rr:14,temp:37,avpu:0}).score,5);
assert.equal(result('canadian-syncope',{vasovagal:1,diagnosis:1}).score,-3);
assert.equal(result('canadian-syncope',{heart:1,bp:1,troponin:1,axis:1,qrs:1,qtc:1,diagnosis:2}).score,11);
assert.equal(result('dutch-fh',{ldl:8}).category,'Probable FH');
assert.equal(result('dutch-fh',{ldl:8,family:1}).category,'Definite FH');
assert.equal(result('doac',{age:80,renal:2,platelet:3,bleed:1}).score,10);
assert.match(result('doac',{age:80,renal:2,platelet:3,bleed:1}).metrics[0].value,/12.4/);
const hcmPatient = {age:50,wall:20,la:40,lvot:0};
const hcmLow = result('hcm-risk-scd',hcmPatient);
assert.equal(hcmLow.score,'1.70%');
assert.match(hcmLow.detail,/≥15%.*LVEF <50%/);
assert.match(result('hcm-risk-scd',{...hcmPatient,family:1,syncope:1}).metrics[1].value,/IIb/);
assert.match(result('hcm-risk-scd',{...hcmPatient,family:1,syncope:1,nsvt:1}).metrics[1].value,/IIa/);
assert.equal(result('madrid-dcm',{family:1,voltage:1,myopathy:1}).metrics[0].value,'No participants scored 5');
assert.equal(result('madrid-dcm',{family:1,voltage:1,myopathy:1,lbbb:1}).metrics[0].value,'74.1%');
const renalPatient={age:65,female:0,scr:1.2,scr_unit:0,weight:75,cys:1.3};
const renalResult=result('egfr',renalPatient);
assert.equal(renalResult.score,'67.1');
assert.equal(renalResult.metrics[1].value,'65.1 mL/min');
assert.deepEqual(result('egfr',{...renalPatient,scr:106.08,scr_unit:1}),renalResult);
assert.notEqual(validate(definitionFor('egfr'),{...renalPatient,scr_unit:2}),'');
assert.notEqual(validate(definitionFor('grace'),{...gracePatient,scr_unit:2}),'');
assert.notEqual(validate(definitionFor('egfr'),{...renalPatient,scr:106.08}),'');
assert.match(result('stop-bang',{snore:1,tired:1,neck:1}).category,/High/);
assert.match(result('stop-bang',{snore:1,tired:1,observed:1}).category,/Intermediate/);

for (const definition of definitions.slice(-21)) {
  const values = zero(definition.slug);
  if (definition.slug === 'qtc') values.qt = 350;
  assert.equal(validate(definition,values),'');
  const output = calculate(definition.slug,values);
  assert.ok(output.category && Array.isArray(output.rows), definition.slug);
  assert.ok(!JSON.stringify(output).includes('NaN'), definition.slug);
}
console.log('Passed all 21 added calculator forms and reference cases.');

const pressureDefinitions = JSON.parse(readFileSync(new URL('../calculators/pressure-hemodynamics.json', import.meta.url)));
const pressureDefinition = slug => pressureDefinitions.find(definition => definition.slug === slug);
for (const [slug, inputs, expected] of [
  ['mean-arterial-pressure', {sbp: 120, dbp: 80}, '93.3'],
  ['papi', {pasp: 40, padp: 15, rap: 10}, '2.50'],
  ['diastolic-shock-index', {hr: 120, dbp: 50}, '2.40']
]) {
  assert.equal(validate(pressureDefinition(slug), inputs), '');
  assert.equal(calculate(slug, inputs).score, expected);
}
assert.match(validate(pressureDefinition('mean-arterial-pressure'), {sbp: 70, dbp: 80}), /Systolic blood pressure/);
assert.match(validate(pressureDefinition('papi'), {pasp: 20, padp: 25, rap: 10}), /systolic pressure/);
assert.ok(validate(pressureDefinition('papi'), {pasp: 40, padp: 15, rap: 0}));
assert.ok(validate(pressureDefinition('diastolic-shock-index'), {hr: 100, dbp: 0}));
const belowDsiCutoff = calculate('diastolic-shock-index', {hr: 99.9, dbp: 50});
assert.equal(belowDsiCutoff.score, '<2.00');
assert.match(belowDsiCutoff.category, /below the study cutoff/);
assert.match(calculate('diastolic-shock-index', {hr: 100, dbp: 50}).category, /Elevated DSI/);
assert.equal(calculate('papi', {pasp: 21, padp: 12, rap: 10}).metrics[0].value, 'At or below');
assert.equal(calculate('papi', {pasp: 30.5, padp: 12, rap: 10}).metrics[1].value, 'At or above');
console.log('Passed MAP, PAPi and DSI calculation and input checks.');
