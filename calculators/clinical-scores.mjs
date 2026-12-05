const row = (label, points) => ({label, points});
const metric = (label, value) => ({label, value});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const points = (rows, maximum, category, detail, metrics = []) =>
  ({score: sum(rows), maximum, category, detail, rows, metrics});
const indicators = (values, fields) => fields.map(([id, label, weight = 1]) =>
  row(label, values[id] * weight));

const creatinine = ({scr, scr_unit}) => scr / [1, 88.4][scr_unit];
const measuredQt = v => v.qt_unit ? v.qt * 1000 / v.speed : v.qt;

export function validateClinicalInput(slug, input) {
  if (slug === 'qtc') {
    const qt = measuredQt(input);
    if (qt < 50 || qt > 1000 || qt >= 60000 / input.hr) {
      return 'Check the QT measurement and units. QT must be 50–1,000 ms and shorter than the R–R interval.';
    }
    if (qt + 154 * (1 - 60 / input.hr) <= 0) {
      return 'These inputs produce a nonpositive Framingham QTc. Check the measurement and heart rate.';
    }
  }
  if (slug === 'grace' || slug === 'egfr') {
    const mgdl = creatinine(input);
    if (mgdl < 0.05 || mgdl > 60) {
      return 'Check the creatinine value and unit. The supported range is 0.05–60 mg/dL or its equivalent.';
    }
  }
  if (slug === 'duke-iscvid-2023') {
    if (input.surgery && (input.imaging || input.pathology)) {
      return 'Review the surgical criterion. It applies without major imaging or subsequent histologic or microbiologic confirmation.';
    }
    if (input.alternative && (input.pathology || input.surgery)) {
      return 'Review the conflicting rejection and definite endocarditis findings.';
    }
  }
  if (slug === 'sofa-2' && input.oxygenation === 1 && input.ratio > 98 / 0.21) {
    return 'Check the SpO₂ / FiO₂ ratio. Enter FiO₂ as a fraction and use this measure only if saturation is below 98%.';
  }
  return '';
}

function heart(v) {
  const age = v.age >= 65 ? 2 : v.age >= 45 ? 1 : 0;
  const rows = [...indicators(v,[['history','History'],['ecg','ECG']]),
    row('Age',age), row('Risk factors',v.risk), row('Initial troponin',v.troponin)];
  const score = sum(rows);
  const [category, risk] = score <= 3 ? ['Low risk','1.7%']
    : score <= 6 ? ['Intermediate risk','16.6%'] : ['High risk','50.1%'];
  return points(rows,10,category,'Observed rates from the prospective validation cohort.',
    [metric('Six-week major adverse cardiac events',risk)]);
}

// GRACE point nomogram, AHA/ACC NSTE-ACS guideline Figure 2.
// Thresholds are the inclusive lower edge of the next bin.
const bin = (value, edges, scores) => scores[edges.filter(edge => value >= edge).length];

// Separate admission-to-six-month lookup from the archived GRACE investigators'
// web calculator, tied to the Fox 2006 model. Its point total uses different bands.
function graceSixMonth(v, scr) {
  const age = Math.max(35, Math.min(v.age, 90));
  const agePoints = 1.8 * (age - 35) + 0.1 * Math.max(0, Math.min(age, 75) - 65);
  const heart = bin(v.hr,[50,70,80,90,100,110,130,150,200],[0,0,1.35,3.9,6.35,8.9,12.85,18.85,34.37,34]);
  const sbp = bin(v.sbp,[80,100,110,120,130,140,160,180],[40,37.15,32.65,29.2,25.65,22.65,16.2,11.15,8]);
  const renal = bin(scr,[0.4,0.8,1.2,1.6,2,4],[0.975,3.975,6.975,9.95,12.95,20.965,28]);
  const score = agePoints + heart + sbp + renal + [0,15,29,44][v.killip] +
    17*v.st + 13*v.biomarker + 30*v.arrest;
  const anchors = [[6,0.2],[27,0.4],[39,0.6],[48,0.8],[55,1],[60,1.2],[65,1.4],[69,1.6],[73,1.8],[76,2],
    [88,3],[97,4],[104,5],[110,6],[115,7],[119,8],[123,9],[126,10],[129,11],[132,12],
    [134,13],[137,14],[139,15],[141,16],[143,17],[146,18],[147,19],[149,20],[150,21],[152,22],
    [153,23],[155,24],[156,25],[158,26],[159,27],[160,28],[162,29],[163,30],[174,40],[183,50],
    [191,60],[200,70],[208,80],[219,90],[240,99]];
  const anchor = anchors.find(([upper]) => score <= upper);
  return anchor ? '≈' + (anchor[1] * 80/91).toFixed(1) + '%' : '>91%';
}

function grace(v) {
  const scr = creatinine(v);
  const rows = [
    row('Age',bin(v.age,[30,40,50,60,70,80,90],[0,8,25,41,58,75,91,100])),
    row('Heart rate',bin(v.hr,[50,70,90,110,150,200],[0,3,9,15,24,38,46])),
    row('Systolic pressure',bin(v.sbp,[80,100,120,140,160,200],[58,53,43,34,24,10,0])),
    row('Creatinine',bin(scr,[0.4,0.8,1.2,1.6,2,4],[0,4,7,10,13,21,28])),
    row('Killip class',[0,20,39,59][v.killip]),
    ...indicators(v,[['arrest','Cardiac arrest',39],['st','ST deviation',28],['biomarker','Elevated cardiac biomarkers',14]])
  ];
  const score = sum(rows);
  const risks = [0.2,0.3,0.4,0.6,0.8,1.1,1.6,2.1,2.9,3.9,5.4,7.3,9.8,13,18,23,29,36,44,52];
  const lower = Math.floor((score - 60) / 10);
  const estimate = score <= 60 ? '≤0.2%' : score >= 250 ? '≥52%' :
    '≈' + (risks[lower] + (risks[lower+1] - risks[lower]) * (score % 10)/10).toFixed(1) + '%';
  return points(rows,null,'GRACE admission risk','The points shown are from the in-hospital nomogram. The six-month estimate uses the separate Fox model.',
    [metric('In-hospital mortality',estimate),metric('Mortality from admission to six months',graceSixMonth(v,scr))]);
}

function qtc(v) {
  const qt = measuredQt(v);
  const rr = 60 / v.hr;
  const metrics = [
    metric('Bazett', (qt / Math.sqrt(rr)).toFixed(1) + ' ms'),
    metric('Fridericia', (qt / Math.cbrt(rr)).toFixed(1) + ' ms'),
    metric('Framingham', (qt + 154 * (1 - rr)).toFixed(1) + ' ms'),
    metric('Hodges', (qt + 1.75 * (v.hr - 60)).toFixed(1) + ' ms'),
    metric('Rautaharju (QTcMod)', (qt * (120 + v.hr) / 180).toFixed(1) + ' ms')
  ];
  return {score:metrics[v.formula].value.replace(' ms',''), unit:'ms', category:metrics[v.formula].label,
    detail:'Measured QT ' + qt.toFixed(1) + ' ms. R–R interval ' + rr.toFixed(3) + ' s.',
    metrics, rows:[]};
}

function duke(v) {
  const major = v.micro + v.imaging + v.surgery;
  const minor = v.predisposition + v.fever + v.vascular + v.immune + v.minor_micro + v.minor_pet + v.exam;
  const definite = v.pathology || major >= 2 || (major === 1 && minor >= 3) || minor >= 5;
  const possible = (major === 1 && minor >= 1) || minor >= 3;
  const category = v.alternative ? 'Rejected by a formal criterion' : definite ? 'Definite endocarditis'
    : possible ? 'Possible endocarditis' : 'Does not meet possible or definite criteria';
  return {score:null,category,detail:'2023 Duke–ISCVID classification based on the findings entered.',
    metrics:[metric('Major domains',major),metric('Minor domains',minor),
      metric('Pathologic criteria',v.pathology ? 'Met' : 'Not met')],rows:[]};
}

function perc(v) {
  const rows = indicators(v,[['age','Age ≥50'],['hr','Pulse ≥100'],['sat','Room-air saturation <95%'],
    ['swelling','Unilateral leg swelling'],['hemoptysis','Hemoptysis'],['surgery','Recent surgery or trauma'],
    ['vte','Previous VTE'],['estrogen','Estrogen']]);
  if (!v.low) return {score:null,category:'PERC rule-out does not apply',
    detail:'Use a PE pathway appropriate to the patient’s pretest probability.',rows:[]};
  const positive = sum(rows) > 0;
  return points(rows,8,positive?'PERC positive':'PERC negative',
    positive?'One or more criteria are present. PERC cannot rule out PE.':
      'All eight criteria are negative in a patient with low pretest probability.');
}

function years(v) {
  const rows = indicators(v,[['dvt','Clinical signs of DVT'],['hemoptysis','Hemoptysis'],['likely','PE most likely']]);
  const threshold = sum(rows) ? 500 : 1000;
  if (v.pregnant && v.dvt && v.ultrasound !== 1) {
    return points(rows,3,v.ultrasound === 2 ? 'DVT confirmed' : 'Compression ultrasound first',
      v.ultrasound === 2 ? 'The pregnancy-adapted pathway treats documented VTE without requiring chest imaging to establish PE.' :
        'Complete ultrasound of the symptomatic leg before applying the D-dimer rule-out step.');
  }
  const category = v.ddimer == null ? 'D-dimer threshold' : v.ddimer < threshold
    ? 'PE ruled out by YEARS' : 'PE not ruled out by YEARS';
  return points(rows,3,category,
    'Apply the '+(v.pregnant?'pregnancy-adapted':'standard')+' YEARS pathway using FEU units.',
    [metric('Rule-out requires a D-dimer below',threshold.toLocaleString('en-US')+' ng/mL FEU')]);
}

function hestia(v) {
  const rows = indicators(v,[['unstable','Hemodynamic instability'],['reperfusion','Reperfusion needed'],
    ['bleeding','Bleeding risk'],['oxygen','Oxygen requirement'],['anticoag','PE during anticoagulation'],
    ['pain','IV analgesia'],['admission','Other reason for admission'],['renal','Low creatinine clearance'],
    ['liver','Severe liver impairment'],['pregnant','Pregnancy'],['hit','HIT history']]);
  return points(rows,11,sum(rows) ? 'Outpatient screen not met' : 'No Hestia exclusions',
    'Assess clinical stability, other barriers, access to treatment and reliable follow-up.');
}

function cpes(v) {
  const rows = indicators(v,[['troponin','Troponin'],['bnp','BNP'],['rv','RV dysfunction'],
    ['saddle','Saddle PE'],['dvt','Concomitant DVT'],['hr','Tachycardia']]);
  return points(rows,6,sum(rows) === 6 ? 'Higher risk of normotensive shock' : 'Lower score group',
    'A lower CPES score does not exclude shock. Assess perfusion and RV function directly.');
}

function sofa(v) {
  const resp = v.vent && v.pf < 100 ? 4 : v.vent && v.pf < 200 ? 3
    : v.pf < 300 ? 2 : v.pf < 400 ? 1 : 0;
  const coag = v.platelets < 20 ? 4 : v.platelets < 50 ? 3 : v.platelets < 100 ? 2 : v.platelets < 150 ? 1 : 0;
  const brain = v.gcs < 6 ? 4 : v.gcs < 10 ? 3 : v.gcs < 13 ? 2 : v.gcs < 15 ? 1 : 0;
  const urine = v.urine == null ? 0 : v.urine < 200 ? 4 : v.urine < 500 ? 3 : 0;
  return organScore(resp, coag, brain, v.bili_points, v.cv, Math.max(v.cr_points,urine), 'SOFA',
    v.urine == null ? 'The kidney score uses creatinine only because urine output was not entered.' : '');
}

function organScore(resp, coag, brain, liver, cv, renal, title, note = '') {
  return points([row('Respiratory',resp),row('Coagulation',coag),row('Neurologic',brain),
    row('Liver',liver),row('Cardiovascular',cv),row('Kidney',renal)],24,
    title+' organ dysfunction score','Higher totals represent greater organ dysfunction. '+note);
}

function sofa2(v) {
  const [four,three,two] = v.oxygenation === 1 ? [120,200,250] : [75,150,225];
  const resp = v.oxygenation >= 2 ? 4 : v.support && v.ratio <= four ? 4
    : v.support && v.ratio <= three ? 3 : v.ratio <= two ? 2 : v.ratio <= 300 ? 1 : 0;
  const coag = v.platelets <= 50 ? 4 : v.platelets <= 80 ? 3 : v.platelets <= 100 ? 2 : v.platelets <= 150 ? 1 : 0;
  const kidney = v.rrt ? 4 : Math.max(v.cr_points,v.urine);
  const cv = v.oxygenation === 3 ? 4 : v.cv;
  return organScore(resp,coag,Math.max(v.brain,v.delirium),v.bili_points,cv,kidney,'SOFA-2');
}

function qsofa(v) {
  const rows = indicators(v,[['rr','Respiratory rate'],['sbp','Systolic blood pressure'],['mental','Mental status']]);
  return points(rows,3,sum(rows)>=2?'Higher-risk findings':'Fewer than two findings',
    'Interpret in the context of suspected infection and clinical trajectory.');
}

function news(v, updated) {
  let saturation = v.sat <= 91 ? 3 : v.sat <= 93 ? 2 : v.sat <= 95 ? 1 : 0;
  if (updated && v.scale === 1) {
    saturation = v.sat <= 83 ? 3 : v.sat <= 85 ? 2 : v.sat <= 87 ? 1 :
      !v.oxygen || v.sat <= 92 ? 0 : v.sat <= 94 ? 1 : v.sat <= 96 ? 2 : 3;
  }
  const rows = [
    row('Respiratory rate',v.rr <= 8 || v.rr >= 25 ? 3 : v.rr <= 11 ? 1 : v.rr >= 21 ? 2 : 0),
    row('Oxygen saturation',saturation), row('Supplemental oxygen',2*v.oxygen),
    row('Temperature',v.temp <= 35 ? 3 : v.temp <= 36 ? 1 : v.temp >= 39.1 ? 2 : v.temp >= 38.1 ? 1 : 0),
    row('Systolic pressure',v.sbp <= 90 || v.sbp >= 220 ? 3 : v.sbp <= 100 ? 2 : v.sbp <= 110 ? 1 : 0),
    row('Pulse',v.hr <= 40 || v.hr >= 131 ? 3 : v.hr >= 111 ? 2 : v.hr <= 50 || v.hr >= 91 ? 1 : 0),
    row('Consciousness',3*v.mental)
  ];
  const score = sum(rows);
  const singleRed = rows.some(item => item.points === 3);
  const category = score >= 7 ? 'High aggregate score' : score >= 5 ? 'Medium aggregate score'
    : singleRed ? 'Single parameter scores 3' : 'Low aggregate score';
  return points(rows,20,category,updated ? 'Use the local NEWS2 response pathway. Respond to clinical concern at any score.' :
    'Archived 2012 score for research or comparison. Use NEWS2 for current RCP clinical scoring.');
}

function mews(v) {
  const rows = [
    row('Systolic pressure',v.sbp<=70 ? 3 : v.sbp<=80 || v.sbp>=200 ? 2 : v.sbp<=100 ? 1 : 0),
    row('Heart rate',v.hr>=130 ? 3 : v.hr<=40 || v.hr>=111 ? 2 : v.hr<=50 || v.hr>=101 ? 1 : 0),
    row('Respiratory rate',v.rr>=30 ? 3 : v.rr<9 || v.rr>=21 ? 2 : v.rr>=15 ? 1 : 0),
    row('Temperature',v.temp<35 || v.temp>=38.5 ? 2 : 0),row('AVPU',v.avpu)
  ];
  return points(rows,14,sum(rows)>=5?'Elevated MEWS':'Below the study threshold',
    'Interpret through the local escalation pathway and reassess changes over time.');
}

function syncope(v) {
  const rows = indicators(v,[['vasovagal','Vasovagal predisposition',-1],['heart','Heart disease'],
    ['bp','Extreme systolic BP',2],['troponin','Elevated troponin',2],['axis','Abnormal QRS axis'],
    ['qrs','QRS duration',1],['qtc','Prolonged QTc',2]]);
  rows.push(row('ED diagnosis',[0,-2,2][v.diagnosis]));
  const score = sum(rows);
  const [category,risk] = score <= -2 ? ['Very low risk','0.3%']
    : score <= 0 ? ['Low risk','0.7%'] : score <= 3 ? ['Medium risk','8.0%']
    : score <= 5 ? ['High risk','19.2%'] : ['Very high risk','51.3%'];
  return points(rows,null,category,'Observed outcome rate for this risk group in the external validation cohort.',
    [metric('30-day serious outcomes',risk)]);
}

function dutch(v) {
  const rows = indicators(v,[['family','Family history'],['history','Personal history'],['exam','Physical findings'],
    ['ldl','Untreated LDL-C'],['gene','Pathogenic variant',8]]);
  const score = sum(rows);
  return points(rows,26,score>8?'Definite FH':score>=6?'Probable FH':score>=3?'Possible FH':'Unlikely FH',
    'Clinical classification using the Dutch Lipid Clinic Network criteria.');
}

function doac(v) {
  const age = v.age >= 80 ? 5 : v.age >= 75 ? 4 : v.age >= 70 ? 3 : v.age >= 65 ? 2 : 0;
  const rows = [row('Age',age), ...indicators(v,[['renal','Kidney function'],['low_bmi','Underweight'],
    ['stroke','Stroke, TIA or embolism'],['dm','Diabetes'],['htn','Hypertension'],
    ['platelet','Antiplatelet therapy'],['nsaid','NSAID'],['bleed','Bleeding history',3],['liver','Liver disease',2]])];
  const score = Math.min(sum(rows),10);
  const risk = [0.3,0.4,0.6,0.8,1.2,1.8,2.7,4.0,5.8,8.5,12.4][score];
  const band = score<=3 ? 'Very low' : score<=5 ? 'Low' : score<=7 ? 'Moderate' : score<=9 ? 'High' : 'Very high';
  return {score,maximum:10,rows,category:band+' bleeding risk',
    detail:'One-year estimate from RE-LY. Observed rates varied across validation cohorts.',
    metrics:[metric('Estimated one-year major bleeding',risk.toFixed(1)+'%')]};
}

function hcm(v) {
  const index = 0.15939858*v.wall - 0.00294271*v.wall**2 + 0.0259082*v.la +
    0.00446131*v.lvot + 0.4583082*v.family + 0.82639195*v.nsvt +
    0.71650361*v.syncope - 0.01799934*v.age;
  const risk = -100 * Math.expm1(Math.log(0.998) * Math.exp(index));
  const [band, icd] = risk >= 6 ? ['≥6%', 'ICD should be considered (Class IIa, evidence B)']
    : risk >= 4 ? ['4% to <6%', 'ICD may be considered (Class IIb, evidence B)']
      : ['<4%', 'Low estimated risk. Discuss ICD if additional risk markers are present.'];
  const modifiers = risk < 4
    ? ' Extensive late gadolinium enhancement (≥15%) on cardiac MRI or LVEF <50% can inform shared decision-making (Class IIb, evidence C).'
    : '';
  return {score:risk.toFixed(2)+'%',category:'Estimated five-year SCD risk',
    detail:'The 2023 ESC recommendations apply to primary prevention. Discuss competing risks, device complications and patient preferences.' + modifiers,
    rows:[],metrics:[metric('ESC risk band',band),metric('Primary prevention ICD',icd)]};
}

function madrid(v) {
  const rows = indicators({...v,noHtn:1-v.htn,noLbbb:1-v.lbbb},
    [['family','Familial DCM'],['voltage','Low limb-lead voltage'],['myopathy','Skeletal myopathy'],
      ['noHtn','No hypertension'],['noLbbb','No LBBB']]);
  const score = sum(rows);
  const derivation = ['2.9%','16.0%','37.0%','58.8%','78.2%','100% (2 of 2)'];
  const validation = ['5.8%','8.9%','24.4%','52.0%','74.1%','No participants scored 5'];
  return points(rows,5,'Observed yield of a pathogenic or likely pathogenic variant',
    'These are proportions by score in the study cohorts, including small samples at the top score.',
    [metric('External validation cohort',validation[score]),metric('Derivation cohort',derivation[score])]);
}

function egfr(v) {
  const scr = creatinine(v);
  const ratio = scr / (v.female ? 0.7 : 0.9);
  const estimate = (x, exponent, positiveExponent) =>
    Math.min(x,1)**exponent * Math.max(x,1)**positiveExponent;
  const indexed = ' mL/min/1.73 m²';
  const eGFR = 142 * estimate(ratio,v.female ? -0.241 : -0.302,-1.2) *
    0.9938**v.age * (v.female ? 1.012 : 1);
  const metrics = [];
  if (v.cys != null) {
    const combined = 135 * estimate(ratio,v.female ? -0.219 : -0.144,-0.544) *
      estimate(v.cys/0.8,-0.323,-0.778) * 0.9961**v.age * (v.female ? 0.963 : 1);
    metrics.push(metric('CKD-EPI 2021 creatinine–cystatin C',combined.toFixed(1) + indexed));
  }
  if (v.weight != null) {
    const clearance = (140-v.age)*v.weight*(v.female?0.85:1)/(72*scr);
    metrics.push(metric('Cockcroft–Gault CrCl',clearance.toFixed(1)+' mL/min'));
  } else {
    metrics.push(metric('Cockcroft–Gault CrCl','Add weight to calculate'));
  }
  metrics.push(metric('Creatinine used',scr.toFixed(3)+' mg/dL'));
  return {score:eGFR.toFixed(1),unit:indexed.trim(),category:'CKD-EPI 2021 creatinine eGFR',
    detail:'Interpret indexed eGFR and creatinine clearance in the context of the clinical question.',
    metrics,rows:[]};
}

function stopBang(v) {
  const stop = indicators(v,[['snore','Snoring'],['tired','Tiredness'],['observed','Observed apneas'],['pressure','High blood pressure']]);
  const rows = [...stop,...indicators(v,[['bmi','BMI'],['age','Age'],['neck','Neck circumference'],['male','Male sex']])];
  const score = sum(rows);
  const high = score >= 5 || sum(stop) >= 2 && Boolean(v.bmi || v.neck || v.male);
  return points(rows,8,high?'High screening risk':score>=3?'Intermediate screening risk':'Low screening risk',
    'A screening result is interpreted alongside symptoms and sleep testing when indicated.');
}

export const clinicalScores = {
  heart, grace, qtc, 'duke-iscvid-2023':duke, perc, years, hestia, cpes,
  sofa, 'sofa-2':sofa2, qsofa, news:v=>news(v,false), news2:v=>news(v,true),
  mews, 'canadian-syncope':syncope, 'dutch-fh':dutch, doac, 'hcm-risk-scd':hcm,
  'madrid-dcm':madrid, egfr, 'stop-bang':stopBang
};
