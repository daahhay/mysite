const row = (label, points) => ({label, points});
const metric = (label, value) => ({label, value});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const contributions = (values, fields) => fields.map(([id, label, weight = 1]) =>
  row(label, values[id] * weight));

function addRs(v) {
  const rows = contributions(v, [
    ['condition', 'Predisposing conditions'],
    ['pain', 'Pain characteristics'],
    ['exam', 'Examination findings']
  ]);
  const score = sum(rows);
  const category = ['Low pretest risk', 'Moderate pretest risk', 'High pretest risk'][Math.min(score, 2)];
  const metrics = [];
  if (v.ddimer != null) {
    const negative = v.ddimer < 500;
    metrics.push(metric('D-dimer status', negative ? 'Below 500 ng/mL FEU' : 'At least 500 ng/mL FEU'));
    metrics.push(metric('ADvISED rule-out criteria', score <= 1 && negative ? 'Met' : 'Not met'));
  }
  const detail = score >= 2
    ? 'High-risk findings warrant urgent definitive evaluation for acute aortic syndrome.'
    : 'Clinical suspicion and the local diagnostic pathway determine whether D-dimer testing or imaging is appropriate.';
  return {score, maximum: 3, category, detail, rows, metrics};
}

function modifiedSgarbossa(v) {
  const criteria = [
    ['elevation', 'Concordant ST elevation'],
    ['depression', 'Anterior ST depression'],
    ['discordance', 'Excessive discordant ST elevation']
  ];
  const positive = criteria.some(([id]) => v[id] === 1);
  return {
    score: null,
    category: positive ? 'Modified Sgarbossa criteria met' : 'Modified Sgarbossa criteria not met',
    detail: positive
      ? 'In suspected acute coronary syndrome with LBBB, a positive finding supports acute coronary occlusion and warrants urgent assessment.'
      : 'A negative result cannot exclude acute coronary occlusion. Interpret serial ECGs and other findings in clinical context.',
    rows: [],
    metrics: criteria.map(([id, label]) => metric(label, v[id] === 1 ? 'Present' : 'Absent'))
  };
}

function shanghai(v) {
  const rows = [
    row('ECG', v.ecg),
    row('Clinical history', [0, 0.5, 1, 2, 2, 3][v.history]),
    row('Family history', v.family),
    row('Genetic finding', 0.5 * v.genetics)
  ];
  if (!v.ecg) {
    return {
      score: null, category: 'No qualifying ECG finding',
      detail: 'The Shanghai system requires one of the specified ECG patterns before assigning a diagnostic classification.',
      rows: [], metrics: []
    };
  }
  const score = sum(rows);
  return {
    score, maximum: 9, category: score >= 3.5 ? 'Probable or definite Brugada syndrome' : 'Possible Brugada syndrome',
    detail: 'The score supports diagnosis after excluding Brugada phenocopies. Assess arrhythmic risk separately.',
    rows
  };
}

function tisdale(v) {
  const rows = contributions(v, [
    ['age', 'Age ≥68 years'],
    ['female', 'Female sex'],
    ['loop', 'Loop diuretic'],
    ['potassium', 'Potassium ≤3.5 mEq/L', 2],
    ['qtc', 'Admission QTc ≥450 ms', 2],
    ['mi', 'Acute myocardial infarction', 2],
    ['sepsis', 'Sepsis', 3],
    ['hf', 'Heart failure', 3],
    ['medications', 'QTc-prolonging medications', 3]
  ]);
  const score = sum(rows);
  const band = score <= 6 ? 0 : score <= 10 ? 1 : 2;
  return {
    score, maximum: 21, category: ['Low risk', 'Moderate risk', 'High risk'][band],
    detail: 'The original cardiac care unit study measured QTc above 500 ms or an increase of more than 60 ms from baseline.',
    rows, metrics: [metric('Observed QTc prolongation in validation cohort', ['15%', '37%', '73%'][band])]
  };
}

function egsys(v) {
  const rows = contributions(v, [
    ['ecg_disease', 'Heart disease or abnormal ECG', 3],
    ['palpitations', 'Palpitations before syncope', 4],
    ['effort', 'Syncope during exertion', 3],
    ['supine', 'Supine syncope', 2],
    ['prodrome', 'Autonomic prodrome', -1],
    ['trigger', 'Predisposing triggers', -1]
  ]);
  const score = sum(rows);
  const band = score < 3 ? 0 : score === 3 ? 1 : score === 4 ? 2 : 3;
  return {
    score, category: score < 3 ? 'Lower likelihood of cardiac syncope' : 'Raises suspicion for cardiac syncope',
    detail: 'The rates are group observations from the original EGSYS validation cohort, using a screening threshold of 3 points.',
    rows, metrics: [metric('Cardiac cause in validation cohort', ['2%', '13%', '33%', '77%'][band])]
  };
}

function bostonSyncope(v) {
  const domains = [
    ['acs', 'Acute coronary syndrome findings'],
    ['conduction', 'Conduction disease findings'],
    ['cardiac_history', 'Concerning cardiac history'],
    ['valvular', 'Valvular disease'],
    ['family', 'Family history'],
    ['volume', 'Volume depletion'],
    ['vitals', 'Persistent abnormal vital signs'],
    ['cns', 'Primary central nervous system event']
  ];
  const positives = domains.filter(([id]) => v[id] === 1);
  return {
    score: null, category: positives.length ? 'Boston Syncope Criteria positive' : 'Boston Syncope Criteria negative',
    detail: positives.length
      ? 'At least one domain raises concern for an adverse outcome or a critical intervention within 30 days.'
      : 'No risk findings were entered. Base disposition on the full evaluation and local pathways.',
    rows: [], metrics: [metric('Positive domains', positives.length ? positives.map(([, label]) => label).join(', ') : 'None')]
  };
}

function fourTs(v) {
  const rows = contributions(v, [
    ['platelets', 'Thrombocytopenia'],
    ['timing', 'Timing of platelet decline'],
    ['thrombosis', 'Thrombosis or associated findings'],
    ['other', 'Other explanations']
  ]);
  const score = sum(rows);
  const band = score <= 3 ? 'Low' : score <= 5 ? 'Intermediate' : 'High';
  return {
    score, maximum: 8, category: band + ' pretest probability of HIT',
    detail: 'Reassess the score if the platelet trajectory, exposure history or other clinical findings change.',
    rows
  };
}

function plasmic(v) {
  const rows = [
    row('Platelets <30 × 10⁹/L', v.platelets),
    row('Evidence of hemolysis', v.hemolysis),
    row('No active cancer', 1 - v.cancer),
    row('No transplant history', 1 - v.transplant),
    row('MCV <90 fL', v.mcv),
    row('INR <1.5', v.inr),
    row('Creatinine <2.0 mg/dL', v.creatinine)
  ];
  const score = sum(rows);
  const band = score <= 4 ? 0 : score === 5 ? 1 : 2;
  return {
    score, maximum: 7,
    category: ['Low', 'Intermediate', 'High'][band] + ' risk of severe ADAMTS13 deficiency',
    detail: 'Interpret in adults with thrombotic microangiopathy. Use ADAMTS13 activity and clinical assessment to establish the diagnosis.',
    rows, metrics: [metric('Observed severe deficiency across study cohorts', ['0–4%', '5–24%', '62–82%'][band])]
  };
}

export const ecgSyncope = {
  'add-rs': addRs,
  'modified-sgarbossa': modifiedSgarbossa,
  'shanghai-brugada': shanghai,
  'tisdale': tisdale,
  'egsys': egsys,
  'boston-syncope': bostonSyncope,
  'four-ts': fourTs,
  'plasmic': plasmic
};
