const metric = (label, value, group) => ({label, value, group});
const row = (label, points) => ({label, points});
const total = rows => rows.reduce((sum, item) => sum + item.points, 0);
const dot = (coefficients, terms) => coefficients.reduce((sum, coefficient, index) => sum + coefficient * terms[index], 0);
const percentage = value => value.toFixed(1) + '%';

const regions = ['Low', 'Moderate', 'High', 'Very high'];

// SCORE2 and SCORE2-Diabetes supplements: male, then female, and low through very high.
const standardCalibration = [
  [[-.5699, .7476], [-.1565, .8009], [.3207, .9360], [.5836, .8294]],
  [[-.7380, .7019], [-.3143, .7701], [.5710, .9369], [.9412, .8329]]
];
const standardSurvival = [.9605, .9776];
const standardCoefficients = [
  [.3742, .6012, .2777, .1458, -.2698, -.0755, -.0255, -.0281, .0426],
  [.4648, .7744, .3131, .1002, -.2606, -.1088, -.0277, -.0226, .0613]
];
const diabetesCoefficients = [
  [.5368, .4774, .1322, .1102, -.1087, -.0672, -.0268, -.0181, .0095,
    .6457, -.0983, -.0998, .0955, -.0591, .0058, -.0134, .0115],
  [.6624, .6139, .1421, .1127, -.1568, -.1122, -.0167, -.0200, .0186,
    .8096, -.1272, -.1180, .1173, -.0640, .0062, -.0196, .0169]
];
const olderCalibration = [
  [[-.34, 1.19], [.01, 1.25], [.08, 1.15], [.05, .70]],
  [[-.52, 1.01], [-.10, 1.10], [.38, 1.09], [.38, .69]]
];
// SCORE2-OP is centered on the derivation cohort's mean linear predictor.
const olderSurvival = [.7576, .8082];
const olderMeanPredictor = [.0929, .229];
const olderCoefficients = [
  [.0634, .3524, .0094, .0850, -.3564, -.0247, -.0005, .0073, .0091, .4245, -.0174],
  [.0789, .4921, .0102, .0605, -.3040, -.0255, -.0004, -.0009, .0154, .6010, -.0107]
];

function cholesterol(values) {
  const divisor = values.chol_unit === 1 ? 38.67 : 1;
  return [values.tc / divisor, values.hdl / divisor];
}

function standardTerms(values, tc, hdl) {
  const age = (values.age - 60) / 5;
  const sbp = (values.sbp - 120) / 20;
  const totalCholesterol = tc - 6;
  const hdlCholesterol = (hdl - 1.3) / .5;
  return [age, values.smoking, sbp, totalCholesterol, hdlCholesterol,
    age * values.smoking, age * sbp, age * totalCholesterol, age * hdlCholesterol];
}

function riskAnswer(values, linearPredictor, survival, calibration, kind) {
  const [offset, scale] = calibration[values.female][values.region];
  const risk = -100 * Math.expm1(-Math.exp(offset + scale * (Math.log(-Math.log(survival[values.female])) + linearPredictor)));
  const [high, veryHigh] = values.age < 50 ? [2.5, 7.5] : values.age < 70 ? [5, 10] : [7.5, 15];
  const band = kind === 'diabetes'
    ? (risk < 5 ? 'Low' : risk < 10 ? 'Moderate' : risk < 20 ? 'High' : 'Very high')
    : (risk < high ? 'Low to moderate' : risk < veryHigh ? 'High' : 'Very high');
  const [tc, hdl] = cholesterol(values);
  return {
    score: percentage(risk), category: band + ' cardiovascular risk', rows: [],
    detail: 'Estimated 10-year risk of first fatal or nonfatal cardiovascular disease. Risk bands follow the ' +
      (kind === 'diabetes' ? '2023 ESC diabetes guideline.' : 'age-specific 2021 ESC prevention guideline.'),
    metrics: [
      metric('European calibration region', regions[values.region]),
      metric('Non-HDL cholesterol', (tc - hdl).toFixed(2) + ' mmol/L')
    ]
  };
}

function score2(values) {
  const terms = standardTerms(values, ...cholesterol(values));
  return riskAnswer(values, dot(standardCoefficients[values.female], terms), standardSurvival, standardCalibration, 'standard');
}

function score2Diabetes(values) {
  const terms = standardTerms(values, ...cholesterol(values));
  const [age] = terms;
  const hba1cIfcc = values.hba1c_unit === 1 ? (values.hba1c - 2.15) / .0915 : values.hba1c;
  const hba1c = (hba1cIfcc - 31) / 9.34;
  const logEgfr = (Math.log(values.egfr) - 4.5) / .15;
  terms.push(1, age, (values.diagnosis_age - 50) / 5, hba1c, logEgfr, logEgfr ** 2, age * hba1c, age * logEgfr);
  // Supplementary Methods Table 1 specifies these baselines in the clinical calculation.
  // The derivation cohort baselines reported elsewhere in the paper describe a different step.
  return riskAnswer(values, dot(diabetesCoefficients[values.female], terms), standardSurvival, standardCalibration, 'diabetes');
}

function score2Op(values) {
  const [tc, hdl] = cholesterol(values);
  const age = values.age - 73;
  const sbp = values.sbp - 150;
  const totalCholesterol = tc - 6;
  const hdlCholesterol = hdl - 1.4;
  const terms = [age, values.smoking, sbp, totalCholesterol, hdlCholesterol,
    age * values.smoking, age * sbp, age * totalCholesterol, age * hdlCholesterol, values.diabetes, age * values.diabetes];
  const predictor = dot(olderCoefficients[values.female], terms) - olderMeanPredictor[values.female];
  return riskAnswer(values, predictor, olderSurvival, olderCalibration, 'older');
}

function arvcRisk(values) {
  const lp = .488 * (1 - values.female) - .022 * values.age + .657 * values.syncope +
    .811 * values.nsvt + .170 * Math.log(Math.max(values.pvc, 1)) + .113 * values.twi - .025 * values.rvef;
  return {
    score: percentage(-100 * Math.expm1(Math.log(.8396) * Math.exp(lp))),
    category: 'Five-year risk of sustained ventricular arrhythmia', rows: [],
    detail: 'Estimate at diagnosis for definite ARVC without prior sustained ventricular arrhythmia. Interpret alongside ventricular function, genotype and electrophysiology assessment for shared ICD decisions.'
  };
}

// ESC 2024 chronic coronary syndromes guideline, Figure 4. Symptoms: 0–1, 2, 3 points.
// Within each age row: zero to one, two to three, and four to five risk factors.
const rfcl = [
  [
    [[1, 2, 5], [2, 4, 8], [4, 7, 12], [8, 12, 17], [15, 19, 24]],
    [[2, 4, 8], [3, 6, 12], [6, 11, 17], [12, 17, 25], [22, 27, 34]],
    [[9, 14, 22], [14, 20, 27], [21, 27, 33], [32, 35, 39], [44, 44, 45]]
  ],
  [
    [[0, 1, 2], [1, 1, 3], [1, 2, 5], [2, 4, 7], [4, 7, 11]],
    [[0, 1, 3], [1, 2, 5], [2, 3, 7], [3, 6, 11], [6, 10, 16]],
    [[2, 5, 10], [4, 7, 12], [6, 10, 15], [10, 14, 19], [16, 19, 23]]
  ]
];

function escRfCl(values) {
  const symptoms = values.dyspnea === 1 ? 2 : values.discomfort + values.stress + values.relief;
  const factors = values.family + values.smoking + values.lipids + values.hypertension + values.diabetes;
  const ageIndex = Math.min(4, Math.floor((values.age - 30) / 10));
  const risk = rfcl[values.female][Math.max(0, symptoms - 1)][ageIndex][Math.floor(factors / 2)];
  const band = risk <= 5 ? 'Very low' : risk <= 15 ? 'Low' : 'Moderate';
  return {
    score: risk + '%', category: band + ' clinical likelihood', rows: [],
    detail: 'Initial clinical likelihood of obstructive coronary artery disease in suspected chronic coronary syndrome. Adjust the estimate when other findings or coronary calcium warrant it.',
    metrics: [metric('Symptom points', symptoms), metric('Coronary risk factors', factors)]
  };
}

function abcdGene(values) {
  const rows = [
    row('Age >75 years', 4 * Number(values.age > 75)),
    row('BMI >30 kg/m²', 4 * Number(values.bmi > 30)),
    row('eGFR <60 mL/min/1.73 m²', 3 * Number(values.egfr < 60)),
    row('Diabetes mellitus', 3 * values.diabetes)
  ];
  const score = total(rows);
  if (values.lof === 3) {
    return {
      score, category: 'Clinical subtotal · genotype unknown', rows, incomplete: true,
      detail: 'The full ABCD-GENE score requires CYP2C19 genotyping. One loss-of-function allele adds 6 points and two add 24.'
    };
  }
  rows.push(row('CYP2C19 loss-of-function alleles', [0, 6, 24][values.lof]));
  return {
    score: total(rows), maximum: 38, rows,
    category: total(rows) >= 10 ? 'Elevated likelihood of high platelet reactivity' : 'Below the high platelet reactivity threshold',
    detail: 'The original score identified a threshold of 10 points in clopidogrel-treated patients. Interpret with the indication for antiplatelet therapy, genotype and bleeding risk.'
  };
}

function deltaTroponin(values) {
  const delta = values.repeat - values.initial;
  const signed = (number, decimal) => (number > 0 ? '+' : '') + Number(number.toFixed(decimal));
  const unit = values.unit === 1 ? 'ng/mL' : 'ng/L';
  const elevated = Math.max(values.initial, values.repeat) > values.cutoff;
  const metrics = [
    metric('Relative change from initial sample', values.initial ? signed(100 * delta / values.initial, 1) + '%' : 'Undefined at an initial value of zero'),
    metric('Direction', delta > 0 ? 'Rise' : delta < 0 ? 'Fall' : 'Unchanged'),
    metric('Time between samples', values.hours + ' h'),
    metric('Assay upper reference limit', values.cutoff + ' ' + unit)
  ];
  if (values.delta_cutoff != null) {
    const roundingError = Number.EPSILON * Math.max(values.initial, values.repeat);
    const meetsThreshold = Math.abs(delta) + roundingError >= values.delta_cutoff;
    metrics.push(metric('Entered absolute change threshold',
      (meetsThreshold ? 'Reached' : 'Below threshold') + ' · ' + values.delta_cutoff + ' ' + unit));
  }
  return {
    score: signed(delta, 8), unit: unit + ' absolute change', rows: [],
    category: elevated ? 'At least one sample exceeds the assay limit' : 'Neither sample exceeds the assay limit',
    detail: 'A value above the assay’s 99th percentile indicates myocardial injury. Assess a rise or fall with an assay-specific serial pathway. Myocardial infarction additionally requires clinical evidence of acute ischemia.',
    metrics
  };
}

function ntProbnp(values) {
  const acute = values.setting === 1;
  const ruleOut = acute ? 300 : 125;
  const ruleIn = values.age < 50 ? 450 : values.age <= 75 ? 900 : 1800;
  const level = values.nt;
  const metrics = [metric(acute ? 'Acute rule-out threshold' : 'Nonacute exclusion threshold', '<' + ruleOut + ' pg/mL')];
  if (acute) metrics.push(metric('Age-specific acute rule-in threshold', '≥' + ruleIn + ' pg/mL'));
  const detail = 'Interpret with symptoms and cardiac imaging. Obesity can lower NT-proBNP. Atrial fibrillation, age and renal dysfunction can raise it.';
  const category = level < ruleOut ? (acute ? 'Acute heart failure unlikely' : 'Chronic heart failure less likely') :
    !acute ? 'Above the nonacute exclusion threshold' :
    level >= ruleIn ? 'Above the age-specific acute rule-in threshold' : 'Acute diagnostic gray zone';
  return {score: level, unit: 'pg/mL', category, detail, rows: [], metrics};
}

const veryHighAcs = [
  ['pain', 'Recurrent or refractory ischemic chest pain'],
  ['hemodynamic', 'Hemodynamic instability'],
  ['shock', 'Cardiogenic shock'],
  ['hf', 'Acute heart failure clearly related to ACS'],
  ['arrhythmia', 'Life-threatening arrhythmia or cardiac arrest after presentation'],
  ['mechanical', 'Mechanical complication'],
  ['recurrent_ecg', 'Recurrent dynamic ECG changes, especially intermittent ST elevation']
];
const highAcs = [
  ['nstemi', 'Confirmed NSTEMI on a recommended high-sensitivity troponin algorithm'],
  ['dynamic_ecg', 'Dynamic ST-segment or T-wave changes'],
  ['transient_elevation', 'Transient ST-segment elevation'],
  ['grace', 'GRACE score >140']
];

function acsHighRisk(values) {
  const urgent = veryHighAcs.filter(([key]) => values[key]);
  const early = highAcs.filter(([key]) => values[key]);
  const metrics = [
    ...urgent.map(([, label]) => metric(label, 'Present', 'Very high-risk findings')),
    ...early.map(([, label]) => metric(label, 'Present', 'High-risk findings'))
  ];
  if (values.troponin_rise) metrics.push(metric('Marked troponin rise', 'Present', 'Other findings'));
  if (values.stemi) return {
    category: 'STEMI or equivalent documented',
    detail: 'Use the emergency reperfusion pathway for persistent ST elevation or an equivalent. The NSTE-ACS checklist does not determine reperfusion eligibility.',
    rows: [], metrics
  };
  if (urgent.length) return {
    category: 'Very high-risk NSTE-ACS features',
    detail: 'In suspected NSTE-ACS, the selected features meet ESC very high-risk criteria for an immediate invasive strategy.',
    rows: [], metrics
  };
  if (early.length) return {
    category: 'High-risk NSTE-ACS features',
    detail: 'ESC guidance recommends an inpatient invasive strategy for high-risk NSTE-ACS. Consider early angiography within 24 hours.',
    rows: [], metrics
  };
  return {
    category: values.troponin_rise ? 'Myocardial injury finding documented' : 'No listed high-risk features documented',
    detail: values.troponin_rise
      ? 'A marked troponin rise warrants assessment for myocardial injury and ischemia. Apply the validated serial assay pathway.'
      : 'Continue the ACS diagnostic pathway according to symptoms, serial ECG and troponin, and the overall clinical picture.',
    rows: [], metrics
  };
}

const paduaDomains = [
  'I · Morpho-functional ventricular abnormalities',
  'II · Structural myocardial abnormalities',
  'III · Repolarization',
  'IV · Depolarization',
  'V · Ventricular arrhythmias',
  'VI · Family history and genetics'
];

function paduaCriteria(values) {
  const rv = [values.rv_morphology, values.rv_tissue, values.rv_repolarization, values.rv_depolarization, values.rv_arrhythmia];
  const lv = [values.lv_morphology, values.lv_tissue, values.lv_repolarization, values.lv_depolarization, values.lv_arrhythmia];
  const family = Math.min(values.family, 2);
  const rvImaging = rv[0] || rv[1];
  const lvImaging = lv[0] || lv[1];
  if (!rvImaging && !lvImaging) return {
    category: 'Morpho-functional or structural criterion required',
    detail: 'At least one criterion in category I or II is required for an arrhythmogenic cardiomyopathy phenotype.', rows: []
  };
  if (!rvImaging) {
    const meetsAlvc = lv[1] === 2 && values.family === 3;
    return {
      category: meetsAlvc ? 'Isolated left-dominant ACM criteria met' : 'Isolated left-dominant ACM criteria incomplete',
      detail: 'When RV involvement is absent, diagnosis requires characteristic nonischemic LV late gadolinium enhancement and a pathogenic or likely pathogenic ACM-associated variant. Consider mimics.',
      rows: [], metrics: [
        metric('Characteristic LV late gadolinium enhancement', lv[1] === 2 ? 'Present' : 'Not documented'),
        metric('Pathogenic or likely pathogenic ACM-associated variant', values.family === 3 ? 'Present' : 'Not documented')
      ]
    };
  }
  const biventricular = Boolean(lvImaging);
  const eligible = rv.map((value, index) => biventricular ? Math.max(value, lv[index]) : value).concat(family);
  const major = eligible.filter(value => value === 2).length;
  const minor = eligible.filter(value => value === 1).length;
  const score = 2 * major + minor;
  const severity = score >= 4 ? 'Definite' : score === 3 ? 'Borderline' : score === 2 ? 'Possible' : 'Insufficient findings for';
  return {
    category: severity + ' ' + (biventricular ? 'biventricular ACM' : 'right-dominant ACM'),
    detail: 'The strongest finding in each category counts. Use full ECG, imaging, family and genetic review to exclude alternative causes of the phenotype.',
    rows: [],
    metrics: [
      metric('Major categories met', major),
      metric('Minor categories met', minor),
      ...eligible.flatMap((value, index) => value ? [metric(paduaDomains[index], value === 2 ? 'Major' : 'Minor', 'Qualifying categories')] : [])
    ]
  };
}

// Figure 5 reports five-year Kaplan–Meier estimates for the three registry groups.
const mcrsRiskGroups = {
  Low: {range: '-3 to -1', recurrence: '6.4%', interval: '3.1% to 9.7%'},
  Medium: {range: '0 to 1', recurrence: '13.6%', interval: '10.1% to 16.9%'},
  High: {range: '2 to 5', recurrence: '26.5%', interval: '20.3% to 32.3%'}
};

function mcrs(values) {
  const rows = [
    row('Heritable connective tissue disorder', values.ctd ? 2 : 0),
    row('Extracoronary vascular abnormality', values.eva === 1 ? 2 : 0),
    row('Diagnosed hyperlipidemia', values.hyperlipidemia ? 1 : 0),
    row('LAD involvement at first SCAD', values.lad ? -1 : 0),
    row('CABG at first SCAD', values.cabg ? -2 : 0)
  ];
  const score = total(rows);
  const risk = score < 0 ? 'Low' : score < 2 ? 'Medium' : 'High';
  const {range, recurrence, interval} = mcrsRiskGroups[risk];
  const evaNote = values.eva === 2 ? ' Unknown EVA status contributed 0 points, as in the published model.' : '';
  return {
    score, unit: 'points', category: risk + ' recurrence risk', mcrsRiskGroup: risk,
    detail: 'This group covers ' + range + ' points. The five-year estimate is for this registry group. The score requires external validation.' + evaNote,
    rows,
    metrics: [
      metric('Estimated 5-year SCAD recurrence', recurrence),
      metric('95% confidence interval', interval)
    ]
  };
}

export const cardio2026 = {
  score2,
  'score2-diabetes': score2Diabetes,
  'score2-op': score2Op,
  'padua-criteria': paduaCriteria,
  'arvc-risk': arvcRisk,
  'esc-rf-cl': escRfCl,
  'abcd-gene': abcdGene,
  'acs-high-risk': acsHighRisk,
  'delta-troponin': deltaTroponin,
  'nt-probnp': ntProbnp,
  mcrs
};

export function validateCardio2026(slug, values) {
  if (slug === 'score2' || slug === 'score2-op' || slug === 'score2-diabetes') {
    if (values.tc <= values.hdl) return 'Total cholesterol must exceed HDL cholesterol.';
    if (slug === 'score2-diabetes' && values.diagnosis_age > values.age) return 'Age at diabetes diagnosis cannot exceed current age.';
  }
  return '';
}
