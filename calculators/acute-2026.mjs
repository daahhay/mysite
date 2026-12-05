const row = (label, points) => ({label, points});
const metric = (label, value) => ({label, value});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const format = (value, units, digits = 1) => `${value.toFixed(digits)} ${units}`;
const mmHg = (value, unit) => unit === 1 ? value * 7.50062 : value;
const serumAlbumin = ({albumin, albumin_unit}) => albumin_unit === 1 ? albumin / 10 : albumin;

const neuroPredictors = {
  reflexes: 'Bilateral loss of both pupillary and corneal reflexes at ≥72 h',
  n20: 'Bilateral absence of SSEP N20 at ≥24 h',
  eeg: 'Highly malignant EEG after 24 h',
  nse: 'NSE >60 μg/L at 48 and/or 72 h',
  myoclonus: 'Status myoclonus within 72 h',
  imaging: 'Diffuse, extensive anoxic injury on brain CT or MRI'
};

const recoveryPredictors = {
  motor_good: 'Motor GCS 4 or 5 at 72–96 h',
  eeg_good: 'Continuous, normal-voltage EEG without discharges within 72 h',
  nse_good: 'NSE ≤17 μg/L within 72 h',
  mri_good: 'No diffusion changes on brain MRI at 2–7 days'
};

function neuroprognostication(v) {
  if (v.eligible !== 1) {
    return {
      category: 'Prognostication checklist criteria for assessment are unmet',
      detail: 'The algorithm applies to adults who remain unconscious at ≥72 hours after return of spontaneous circulation (ROSC), after major confounders are excluded.',
      rows: []
    };
  }
  const findings = ['Absent', 'Present', 'Not evaluated or uncertain'];
  const listFindings = (predictors, group) => Object.entries(predictors).map(([id, label]) =>
    ({label, value: findings[v[id]], group}));
  const score = Object.keys(neuroPredictors).filter(id => v[id] === 1).length;
  const favorable = Object.keys(recoveryPredictors).filter(id => v[id] === 1).length;
  const unknown = Object.keys(neuroPredictors).some(id => v[id] === 2);
  const metrics = [...listFindings(neuroPredictors, 'Unfavorable findings'), ...listFindings(recoveryPredictors, 'Favorable findings')];
  if (score > 0 && favorable > 0) {
    return {
      score, unit: 'poor-outcome predictors present', metrics, rows: [],
      category: 'Reassess before assigning prognosis',
      detail: 'Favorable and unfavorable findings coexist. Review the discordance and repeat assessments as appropriate.'
    };
  }
  if (score === 0 && favorable > 0) {
    return {
      score, unit: 'poor-outcome predictors present', metrics, rows: [],
      category: unknown ? 'Favorable findings documented' : 'Good neurological outcome is likely',
      detail: unknown
        ? 'Potential recovery is supported by one or more favorable findings. Review the unresolved unfavorable criteria and reassess.'
        : 'At least one favorable finding is present with no documented unfavorable finding. Continue multimodal assessment and observation.'
    };
  }
  return {
    score, unit: 'poor-outcome predictors present', metrics, rows: [],
    category: score >= 2 ? 'Poor neurological outcome is likely' : 'Neurological prognosis remains indeterminate',
    detail: score >= 2
      ? 'At least two predictors meet the 2025 ERC–ESICM criteria. Interpret the findings together and discuss prognosis separately from decisions about life-sustaining treatment.'
      : 'The 2025 ERC–ESICM algorithm requires at least two predictors of poor outcome. Consider repeat multimodal assessment and continued observation.'
  };
}

function miracle2(v) {
  const rows = [
    row('Age', v.age > 80 ? 3 : v.age >= 60 ? 1 : 0),
    row('Unwitnessed arrest', v.unwitnessed),
    row('Initial nonshockable rhythm', v.nonshockable),
    row('Changing arrest rhythms', v.rhythms),
    row('Any epinephrine during the arrest', 2 * v.epinephrine),
    row('Absent pupillary response at ROSC', v.pupil),
    row('Initial pH <7.20', Number(v.ph < 7.2))
  ];
  const score = sum(rows);
  const [category, observed] = score <= 2 ? ['Low risk group', '5.6%'] :
    score <= 4 ? ['Intermediate risk group', '55.4%'] : ['High risk group', '92.3%'];
  return {
    score, maximum: 10, rows, category,
    detail: 'Risk group for poor neurological outcome at six months, defined as a Cerebral Performance Category of 3–5. Interpret with the subsequent clinical course and delayed multimodal prognostication.',
    metrics: [metric('Observed outcome in the development cohort', observed)]
  };
}

function goFar(v) {
  const agePoints = v.age >= 85 ? 11 : v.age >= 80 ? 6 : v.age >= 75 ? 5 : v.age >= 70 ? 2 : 0;
  const rows = [
    row('Age', agePoints),
    row('Neurologically intact or minimal deficits on admission', -15 * v.intact),
    row('Major trauma', 10 * v.trauma),
    row('Acute stroke', 8 * v.stroke),
    row('Metastatic cancer or hematologic malignancy', 7 * v.cancer),
    row('Septicemia', 7 * v.sepsis),
    row('Medical noncardiac admission diagnosis', 7 * v.noncardiac),
    row('Hepatic insufficiency', 6 * v.hepatic),
    row('Admission from skilled nursing facility', 6 * v.nursing),
    row('Hypotension or hypoperfusion', 5 * v.hypotension),
    row('Renal insufficiency or dialysis', 4 * v.renal),
    row('Respiratory insufficiency', 4 * v.respiratory),
    row('Pneumonia', v.pneumonia)
  ];
  const score = sum(rows);
  const groups = [
    {minimum: 24, label: 'Very low (<1%)', observed: '0.9%'},
    {minimum: 14, label: 'Low (1–3%)', observed: '1.7%'},
    {minimum: -5, label: 'Average (>3–15%)', observed: '9.4%'},
    {minimum: -15, label: 'Above average (>15%)', observed: '27.5%'}
  ];
  const group = groups.find(({minimum}) => score >= minimum);
  return {
    score, rows,
    category: `${group.label} likelihood of a good outcome`,
    detail: 'The original GO-FAR score uses prearrest information to estimate survival to discharge with CPC 1 after adult in-hospital CPR. Observed outcomes describe the validation cohort.',
    metrics: [metric('Observed survival to discharge with CPC 1', group.observed)]
  };
}

function escRisk(v) {
  if (v.esc_instability === 1) return 'High risk';
  if (v.esc_instability === 2 || v.esc_severity === 2) return 'Insufficient information';
  if (v.esc_severity === 0) {
    if (v.rv === 1 || v.troponin === 1) return 'Intermediate-low risk';
    if (v.rv === 0 && v.troponin === 0) return 'Low risk';
    return 'Low clinical risk. Imaging or troponin pending.';
  }
  if (v.rv === 1 && v.troponin === 1) return 'Intermediate-high risk';
  if (v.rv === 0 || v.troponin === 0) return 'Intermediate-low risk';
  return 'Intermediate risk. Subcategory pending.';
}

const ahaCategories = {
  A: 'A · Incidental, asymptomatic PE',
  B: 'B · Symptomatic, low clinical severity. Clot location pending.',
  B1: 'B1 · Symptomatic, low clinical severity, subsegmental PE',
  B2: 'B2 · Symptomatic, low clinical severity, segmental or more proximal PE',
  C: 'C · Symptomatic, elevated clinical severity. RV or biomarker data pending.',
  C1: 'C1 · Elevated clinical severity, normal RV and biomarkers',
  C2: 'C2 · Elevated clinical severity, abnormal RV or biomarker',
  C3: 'C3 · Elevated clinical severity, abnormal RV and biomarker',
  D1: 'D1 · Transient hypotension without hypoperfusion',
  D2: 'D2 · Normotensive shock',
  E1: 'E1 · Cardiogenic shock with recurrent or persistent hypotension',
  E2: 'E2 · Refractory cardiogenic shock or cardiac arrest'
};

function ahaRisk(v) {
  if (v.aha_circulation >= 1 && v.aha_circulation <= 4) {
    return ['', 'D1', 'D2', 'E1', 'E2'][v.aha_circulation];
  }
  if (v.aha_circulation !== 0 || v.aha_symptoms === 2) return '';
  if (v.aha_symptoms === 0) return 'A';
  if (v.aha_severity === 0) return ['B1', 'B2', 'B'][v.clot];
  if (v.aha_severity !== 1) return '';
  const biomarker = v.troponin === 1 || v.natriuretic === 1 ? 1 :
    v.troponin === 0 || v.natriuretic === 0 ? 0 : 2;
  if (v.rv === 2 || biomarker === 2) return 'C';
  return 'C' + (1 + v.rv + biomarker);
}

function peRiskClass(v) {
  const aha = ahaRisk(v);
  const modifier = aha.startsWith('C') ? v.c_resp : aha.startsWith('D') ? v.d_resp : aha.startsWith('E') ? v.e_resp : null;
  const metrics = [
    metric('ESC 2019', escRisk(v)),
    metric('AHA/ACC 2026', ahaCategories[aha] || 'Insufficient information')
  ];
  if (modifier != null) {
    metrics.push(metric('AHA/ACC respiratory modifier', modifier === 1 ? `${aha}R` :
      modifier === 2 ? 'Respiratory assessment pending' : 'No respiratory modifier'));
  }
  return {
    category: 'Acute pulmonary embolism risk classification',
    detail: 'The ESC class estimates early mortality. The AHA/ACC category describes clinical severity and cardiopulmonary compromise. Both apply after confirmation of adult acute PE.',
    metrics, rows: []
  };
}

const expectedWinter = bicarbonate => 1.5 * bicarbonate + 8;
const within = (value, lower, upper) => value >= lower && value <= upper;

function compensation(paco2, expected, tolerance) {
  if (paco2 < expected - tolerance) return 'Lower than expected · concurrent respiratory alkalosis is possible';
  if (paco2 > expected + tolerance) return 'Higher than expected · concurrent respiratory acidosis is possible';
  return 'Within the expected compensation range';
}

function winters(v) {
  const expected = expectedWinter(v.hco3);
  const metrics = [metric('Expected PaCO₂ range', `${(expected - 2).toFixed(1)}–${(expected + 2).toFixed(1)} mmHg`)];
  if (v.paco2 != null) {
    const measured = mmHg(v.paco2, v.paco2_unit);
    metrics.push(metric('Measured PaCO₂', format(measured, 'mmHg')), metric('Respiratory response', compensation(measured, expected, 2)));
  }
  return {
    score: expected.toFixed(1), unit: 'mmHg', category: 'Expected PaCO₂ in metabolic acidosis',
    detail: 'Compare the measured PaCO₂ with the expected range when a primary metabolic acidosis is present.',
    metrics, rows: []
  };
}

function anionGaps(v) {
  const raw = v.sodium - v.chloride - v.hco3;
  const corrected = v.albumin == null ? null : raw + 2.5 * (4 - serumAlbumin(v));
  return {raw, corrected};
}

function anionGap(v) {
  const {raw, corrected} = anionGaps(v);
  const metrics = corrected == null ? [] : [metric('Albumin-adjusted anion gap', format(corrected, 'mEq/L'))];
  if (v.gap_upper != null) {
    const comparisonGap = corrected ?? raw;
    metrics.push(metric('Comparison with the laboratory upper limit', comparisonGap > v.gap_upper ? 'Above the upper limit' : 'At or below the upper limit'));
  }
  return {
    score: raw.toFixed(1), unit: 'mEq/L', category: 'Serum anion gap',
    detail: 'This calculation excludes potassium. Compare the result with your laboratory’s reference range for the same method.',
    metrics, rows: []
  };
}

function abgPattern(ph, paco2, hco3) {
  if (paco2 > 45 && hco3 < 22) return 'Combined respiratory and metabolic acidosis';
  if (paco2 < 35 && hco3 > 26) return 'Combined respiratory and metabolic alkalosis';
  if (ph >= 7.35 && ph <= 7.45) {
    const normal = within(paco2, 35, 45) && within(hco3, 22, 26);
    return normal ? 'pH, PaCO₂ and bicarbonate within reference ranges' :
      'Near-normal pH with abnormal PaCO₂ or bicarbonate';
  }
  if (ph < 7.35 && hco3 < 22) return 'Metabolic acidosis';
  if (ph < 7.35 && paco2 > 45) return 'Respiratory acidosis';
  if (ph > 7.45 && hco3 > 26) return 'Metabolic alkalosis';
  if (ph > 7.45 && paco2 < 35) return 'Respiratory alkalosis';
  return 'Borderline or atypical acid–base pattern';
}

function abg(v) {
  const paco2 = mmHg(v.paco2, v.paco2_unit);
  const expectedPH = 6.1 + Math.log10(v.hco3 / (0.03 * paco2));
  if (Math.abs(v.ph - expectedPH) > 0.06) {
    return {
      category: 'Check the blood gas values',
      detail: 'The entered pH, PaCO₂ and bicarbonate do not agree closely with the Henderson–Hasselbalch relationship. Check units, sample timing and whether bicarbonate came from the same blood gas.',
      metrics: [metric('Approximate pH implied by PaCO₂ and bicarbonate', expectedPH.toFixed(2))],
      rows: []
    };
  }

  const category = abgPattern(v.ph, paco2, v.hco3);
  const metrics = [
    metric('pH', v.ph < 7.35 ? 'Acidemia' : v.ph > 7.45 ? 'Alkalemia' : 'Within reference range'),
    metric('PaCO₂', format(paco2, 'mmHg')),
    metric('Bicarbonate', format(v.hco3, 'mEq/L'))
  ];
  if (category === 'Metabolic acidosis') {
    const expected = expectedWinter(v.hco3);
    metrics.push(metric('Winter’s expected PaCO₂', `${(expected - 2).toFixed(1)}–${(expected + 2).toFixed(1)} mmHg`),
      metric('Respiratory response', compensation(paco2, expected, 2)));
  } else if (category === 'Metabolic alkalosis') {
    const expected = 40 + 0.6 * (v.hco3 - 24);
    metrics.push(metric('Approximate expected PaCO₂', format(expected, 'mmHg')));
  } else if (category === 'Respiratory acidosis' || category === 'Respiratory alkalosis') {
    const delta = (paco2 - 40) / 10;
    const acidosis = category === 'Respiratory acidosis';
    const acute = 24 + delta * (acidosis ? 1 : 2);
    const chronic = 24 + delta * (acidosis ? 3.5 : 5);
    if (v.chronicity !== 1) metrics.push(metric('Approximate acute expected bicarbonate', format(acute, 'mEq/L')));
    if (v.chronicity !== 0) metrics.push(metric('Approximate chronic expected bicarbonate', format(chronic, 'mEq/L')));
  }
  if (v.sodium != null && v.chloride != null) {
    const {raw, corrected} = anionGaps(v);
    metrics.push(metric('Serum anion gap', format(raw, 'mEq/L')));
    if (corrected != null) metrics.push(metric('Albumin-adjusted anion gap', format(corrected, 'mEq/L')));
    if (v.gap_upper != null) {
      metrics.push(metric('Comparison with the laboratory upper limit', (corrected ?? raw) > v.gap_upper ? 'Above the upper limit' : 'At or below the upper limit'));
    }
  }
  return {
    category, metrics, rows: [],
    detail: 'Review the measured values, expected compensation and clinical time course together. A near-normal pH can occur with compensation or a mixed disturbance.'
  };
}

function gorlin(v) {
  const aortic = v.valve === 0;
  const valveName = aortic ? 'aortic' : 'mitral';
  const period = aortic ? v.systolic_period : v.diastolic_period;
  const secondsPerMinute = v.hr * period;
  const flow = 1000 * v.co / secondsPerMinute;
  const area = flow / (44.3 * (aortic ? 1 : 0.85) * Math.sqrt(v.gradient));
  const threshold = aortic ? 1 : 1.5;
  return {
    score: area.toFixed(2), unit: 'cm²', category: `Gorlin ${valveName} valve area`,
    detail: 'Low forward flow or substantial regurgitation can underestimate valve area. Interpret the result alongside gradient, flow and valve imaging.',
    metrics: [
      metric('Flow period', format(secondsPerMinute, 's/min')),
      metric('Flow while valve is open', format(flow, 'mL/s')),
      metric(`Area compared with the echo threshold of ≤${threshold.toFixed(1)} cm²`, area <= threshold ? 'At or below' : 'Above')
    ],
    rows: []
  };
}

function scap(v) {
  const rows = [
    row('Arterial pH <7.30', 13 * v.acidemia),
    row('Systolic pressure <90 mmHg', 11 * v.hypotension),
    row('Respiratory rate >30 breaths/min', 9 * v.tachypnea),
    row('BUN >30 mg/dL', 5 * v.bun),
    row('Altered mental status', 5 * v.mental),
    row('PaO₂ <54 mmHg or PaO₂/FiO₂ <250', 6 * v.oxygen),
    row('Age ≥80 years', 5 * v.age),
    row('Multilobar or bilateral chest X-ray findings', 5 * v.imaging)
  ];
  const score = sum(rows);
  return {
    score, maximum: 59, rows,
    category: score >= 10 ? 'Meets the SCAP severity threshold' : 'Below the SCAP severity threshold',
    detail: 'A score of at least 10 indicates higher risk for the development of severe community-acquired pneumonia in the original emergency department cohorts.'
  };
}

function sic(v) {
  const platelet = v.platelets < 100 ? 2 : v.platelets < 150 ? 1 : 0;
  const inr = v.inr > 1.4 ? 2 : v.inr > 1.2 ? 1 : 0;
  const sofa = Math.min(2, v.sofa);
  const rows = [row('Platelet count', platelet), row('PT-INR', inr), row('Four-organ SOFA', sofa)];
  const score = sum(rows);
  return {
    score, maximum: 6, rows,
    category: score >= 4 && platelet + inr > 2 ? 'Meets the original SIC criteria' : 'Original SIC criteria are unmet',
    detail: 'The original criteria require a total score of at least 4 and more than 2 points from platelets and PT-INR combined. Interpret in patients with sepsis.',
    metrics: [metric('Coagulation subtotal', `${platelet + inr} of 4`)]
  };
}

export function validateAcute2026(slug, v) {
  if (slug === 'gorlin-valve-area' && v.hr * (v.valve === 0 ? v.systolic_period : v.diastolic_period) >= 60) {
    return 'The valve flow period must be shorter than the full cardiac cycle (60 ÷ heart rate).';
  }
  if (slug === 'abg-analyzer') {
    if ((v.sodium == null) !== (v.chloride == null)) {
      return 'Enter both sodium and chloride to calculate the anion gap.';
    }
    if (v.sodium == null && (v.albumin != null || v.gap_upper != null)) {
      return 'Enter sodium and chloride to interpret the anion gap.';
    }
  }
  if (slug === 'abg-analyzer' || slug === 'winters-formula') {
    if (v.paco2 != null && !within(mmHg(v.paco2, v.paco2_unit), 5, 250)) {
      return 'Enter PaCO₂ between 5 and 250 mmHg (approximately 0.67 to 33.3 kPa). Check the selected unit.';
    }
  }
  if (slug === 'abg-analyzer' || slug === 'serum-anion-gap') {
    if (v.albumin != null && serumAlbumin(v) > 8) {
      return 'Enter albumin from 0 to 8 g/dL (0 to 80 g/L). Check the selected unit.';
    }
  }
  return '';
}

export const acute2026 = {
  'post-arrest-neuroprognostication': neuroprognostication,
  miracle2,
  'go-far': goFar,
  'pe-risk-class': peRiskClass,
  'abg-analyzer': abg,
  'winters-formula': winters,
  'serum-anion-gap': anionGap,
  'gorlin-valve-area': gorlin,
  scap,
  sic
};
