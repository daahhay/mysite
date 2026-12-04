const row = (label, points) => ({label, points});
const metric = (label, value) => ({label, value});
const total = rows => rows.reduce((sum, item) => sum + item.points, 0);

function euroscoreII(values) {
  // Nashef et al., Table 6. Age is 1 through age 60, then increases yearly.
  const rows = [
    row('Intercept', -5.324537),
    row('Age', Math.max(1, values.age - 59) * 0.0285181),
    row('Female sex', values.female * 0.2196434),
    row('Diabetes treated with insulin', values.diabetes * 0.3542749),
    row('Chronic pulmonary dysfunction', values.lung * 0.1886564),
    row('Poor mobility', values.mobility * 0.2407181),
    row('Creatinine clearance or dialysis', [0, 0.303553, 0.8592256, 0.6421508][values.renal]),
    row('Critical preoperative state', values.critical * 1.086517),
    row('NYHA class', [0, 0.1070545, 0.2958358, 0.5597929][values.nyha]),
    row('CCS class IV angina', values.angina * 0.2226147),
    row('Extracardiac arteriopathy', values.arteriopathy * 0.5360268),
    row('Prior cardiac surgery', values.redo * 1.118599),
    row('Active endocarditis', values.endocarditis * 0.6194522),
    row('LV function', [0, 0.3150652, 0.8084096, 0.9346919][values.lvef]),
    row('Recent myocardial infarction', values.mi * 0.1528943),
    row('Pulmonary artery systolic pressure', [0, 0.1788899, 0.3491475][values.pasp]),
    row('Urgency', [0, 0.3174673, 0.7039121, 1.362947][values.urgency]),
    row('Weight of procedure', [0, 0.0062118, 0.5521478, 0.9724533][values.procedure]),
    row('Thoracic aorta surgery', values.aorta * 0.6527205)
  ];
  const logOdds = total(rows);
  return {
    score: 100 / (1 + Math.exp(-logOdds)), probability: true, logOdds, rows,
    category: 'Estimated in-hospital mortality',
    detail: 'EuroSCORE II logistic estimate for major cardiac surgery. Use alongside the treating team’s assessment.'
  };
}

function euromacsRhf(values) {
  const rows = [
    row('RA / PCWP >0.54', 2 * values.ra_pcwp),
    row('Hemoglobin ≤10 g/dL', values.hgb),
    row('At least three IV inotropes', 2.5 * values.inotropes),
    row('INTERMACS profile 1–3', 2 * values.intermacs),
    row('Severe RV dysfunction', 2 * values.rv)
  ];
  const score = total(rows);
  const band = score <= 2 ? 0 : score <= 4 ? 1 : 2;
  return {
    score, maximum: 9.5, rows,
    category: ['Low risk', 'Intermediate risk', 'High risk'][band],
    detail: 'Observed early severe right heart failure after continuous-flow LVAD implantation, by original study risk group.',
    metrics: [
      metric('Derivation cohort', ['11.0%', '25.7%', '43.1%'][band]),
      metric('Validation cohort', ['12.5%', '27.8%', '42.4%'][band])
    ]
  };
}

function natriureticResponse(values) {
  const bsa = 0.007184 * values.height ** 0.725 * values.weight ** 0.425;
  const serumCreatinine = values.scr / (values.scr_unit === 1 ? 88.4 : 1);
  const urineCreatinine = values.ucr / (values.ucr_unit === 1 ? 88.4 : 1);
  const urine = values.egfr * (bsa / 1.73) * (serumCreatinine / urineCreatinine) * 60 * 3.25;
  const sodium = urine * values.unat / 1000;
  return {
    score: sodium.toFixed(1), unit: 'mmol over 6 hours', rows: [],
    category: sodium < 50 ? 'Poor predicted natriuretic response' : sodium < 100
      ? 'Suboptimal predicted natriuretic response' : 'Predicted output at least 100 mmol',
    detail: 'Six-hour sodium excretion after an IV loop diuretic dose. The study cutoffs were below 50 mmol and below 100 mmol.',
    metrics: [
      metric('Predicted six-hour urine volume', urine.toFixed(0) + ' mL'),
      metric('Body surface area (Du Bois)', bsa.toFixed(2) + ' m²')
    ]
  };
}

// Standard infusate sodium plus potassium concentrations in mmol/L.
const infusates = [
  ['5% sodium chloride', 856],
  ['3% sodium chloride', 513],
  ['2% sodium chloride', 341],
  ['0.9% sodium chloride', 154],
  ['Lactated Ringer’s', 134],
  ['0.45% sodium chloride', 77],
  ['0.2% sodium chloride', 34],
  ['Dextrose 5% in water', 0]
];

const isHyponatremic = sodium => sodium < 135;
const isHypernatremic = sodium => sodium > 145;
const hourlyCorrectionRate = ({rate, rate_unit}) => rate / (rate_unit === 1 ? 24 : 1);

function sodiumCorrection(values) {
  const bodyWater = values.weight * [[0.6, 0.6], [0.6, 0.5], [0.5, 0.45]][values.age_group][values.female];
  const metrics = [metric('Estimated total body water', bodyWater.toFixed(1) + ' L')];
  if (!isHyponatremic(values.sodium) && !isHypernatremic(values.sodium)) {
    return {category: 'Sodium within the usual reference range', detail: 'This model applies when serum sodium is below 135 or above 145 mmol/L.', rows: [], metrics};
  }
  const rising = isHyponatremic(values.sodium);
  const target = values.target ?? (rising ? 135 : 145);
  const hourlyRate = hourlyCorrectionRate(values);
  const change = target - values.sodium;
  metrics.push(
    metric('Calculation target', target + ' mmol/L'),
    metric('Desired correction', (rising ? '+' : '−') + hourlyRate.toFixed(3) + ' mmol/L/hour'),
    metric('Time at that correction rate', (Math.abs(change) / hourlyRate).toFixed(1) + ' hours')
  );
  for (const [label, concentration] of infusates) {
    // At or beyond the infusate's concentration, the target cannot be reached.
    if (rising ? concentration <= target : concentration >= target) continue;
    const changePerLiter = (concentration - values.sodium) / (bodyWater + 1);
    const initialRate = 1000 * hourlyRate / Math.abs(changePerLiter);
    const volumeToTarget = bodyWater * change / (concentration - target);
    metrics.push(
      metric(label + ' · estimated initial rate', initialRate.toFixed(1) + ' mL/hour'),
      metric(label + ' · estimated volume to target', volumeToTarget.toFixed(2) + ' L')
    );
  }
  return {
    category: rising ? 'Estimated correction for hyponatremia' : 'Estimated correction for hypernatremia',
    detail: 'Fluid estimates assume a closed system. Review fluid choice, target, rate and monitoring with the treating clinician. Actual change can differ substantially with ongoing losses or other intake.',
    rows: [], metrics
  };
}

function iabpShockII(values) {
  // Use the thresholds published for each unit in Pöss et al., Table 2.
  const glucoseThreshold = values.glucose_unit === 1 ? 10.6 : 191;
  const creatinineThreshold = values.scr_unit === 1 ? 132.6 : 1.5;
  const rows = [
    row('Age >73 years', Number(values.age > 73)),
    row('Prior stroke', 2 * values.stroke),
    row('Admission glucose >191 mg/dL (10.6 mmol/L)', Number(values.glucose > glucoseThreshold)),
    row('Admission creatinine >1.5 mg/dL (132.6 µmol/L)', Number(values.scr > creatinineThreshold)),
    row('Arterial lactate >5 mmol/L', 2 * Number(values.lactate > 5)),
    row('Final post-PCI TIMI flow <3', 2 * Number(values.timi < 3))
  ];
  const score = total(rows);
  const band = score <= 2 ? 0 : score <= 4 ? 1 : 2;
  return {
    score, maximum: 9, rows,
    category: ['Low risk', 'Intermediate risk', 'High risk'][band],
    detail: 'Observed mortality in the original derivation cohort with infarct-related cardiogenic shock.',
    metrics: [metric('Observed 30-day mortality', ['23.8%', '49.2%', '76.6%'][band])]
  };
}

function cardShock(values) {
  const rows = [
    row('Age >75 years', Number(values.age > 75)),
    row('Confusion at presentation', values.confusion),
    row('Previous MI or CABG', values.prior_mi_cabg),
    row('ACS as cause of shock', values.acs),
    row('LVEF <40%', Number(values.lvef < 40)),
    row('Admission lactate', values.lactate > 4 ? 2 : Number(values.lactate >= 2)),
    row('CKD-EPI eGFR', values.egfr < 30 ? 2 : Number(values.egfr <= 60))
  ];
  const score = total(rows);
  const band = score <= 3 ? 0 : score <= 5 ? 1 : 2;
  return {
    score, maximum: 9, rows,
    category: ['Low risk', 'Intermediate risk', 'High risk'][band],
    detail: 'Observed in-hospital outcomes in the original CardShock cohort, including ACS and non-ACS causes.',
    metrics: [metric('Observed in-hospital mortality', ['8.7%', '36%', '77%'][band])]
  };
}

export const riskModels = {
  'euroscore-ii': euroscoreII,
  'euromacs-rhf': euromacsRhf,
  'nrpe': natriureticResponse,
  'sodium-correction-rate': sodiumCorrection,
  'iabp-shock-ii': iabpShockII,
  'cardshock': cardShock
};

export function validateRiskModel(slug, values) {
  if (slug === 'iabp-shock-ii') {
    const [minGlucose, maxGlucose] = values.glucose_unit === 1 ? [0.05, 166.7] : [1, 3000];
    if (values.glucose < minGlucose || values.glucose > maxGlucose) {
      return 'Check the glucose value and unit. The supported range is 1–3,000 mg/dL or 0.05–166.7 mmol/L.';
    }
    const [minCreatinine, maxCreatinine] = values.scr_unit === 1 ? [4.42, 5304] : [0.05, 60];
    if (values.scr < minCreatinine || values.scr > maxCreatinine) {
      return 'Check the creatinine value and unit. The supported range is 0.05–60 mg/dL or 4.42–5,304 µmol/L.';
    }
    return '';
  }
  if (slug !== 'sodium-correction-rate') return '';
  if (hourlyCorrectionRate(values) > 2) {
    return 'Check the correction rate and unit. This calculator accepts up to 2 mmol/L/hour (48 mmol/L/day).';
  }
  if (values.target == null) return '';
  if (isHyponatremic(values.sodium) && (values.target <= values.sodium || values.target > 145)) {
    return 'Choose a sodium target above the measured sodium and at most 145 mmol/L.';
  }
  if (isHypernatremic(values.sodium) && (values.target >= values.sodium || values.target < 135)) {
    return 'Choose a sodium target below the measured sodium and at least 135 mmol/L.';
  }
  return '';
}
