const row = (label, points) => ({label, points});
const milligramsPerDecilitre = (value, unit, siFactor) =>
  unit === 1 ? value / siFactor : value;
const pressureInMmHg = (value, unit) => unit === 1 ? value / 0.133322387415 : value;
const totalPoints = rows => rows.reduce((sum, item) => sum + item.points, 0);

function banAdhf(v) {
  const creatinine = milligramsPerDecilitre(v.scr, v.scr_unit, 88.4);
  const bun = milligramsPerDecilitre(v.bun, v.bun_unit, 0.357);
  const dbp = pressureInMmHg(v.dbp, v.dbp_unit);
  const diuretic = v.diuretic * (v.diuretic_unit === 1 ? 1000 : 1);
  // The published component weights sum to 26. The derivation study uses ≥12.
  const rows = [
    row('Blood urea nitrogen', bun >= 40 ? 3 : bun >= 20 ? 2 : 0),
    row('Serum creatinine', creatinine >= 1.6 ? 4 : creatinine >= 1.2 ? 2 : 0),
    row('NT-proBNP', v.ntprobnp > 12000 ? 4 : v.ntprobnp >= 5000 ? 2 : 0),
    row('Atrial fibrillation', 2 * v.af),
    row('Diastolic blood pressure', dbp < 50 ? 3 : dbp < 60 ? 1 : 0),
    row('Hypertension', 3 * v.htn),
    row('Home oral furosemide-equivalent dose', diuretic >= 250 ? 6 : diuretic >= 120 ? 3 : 0),
    row('Heart failure admission within the previous 12 months', v.recent_hf)
  ];
  const score = totalPoints(rows);
  return {
    score, maximum: 26, rows,
    category: score >= 12 ? 'Higher risk of low diuretic efficiency' : 'Lower risk of low diuretic efficiency',
    detail: 'The original study used 12 points to separate the risk groups. Actual response to diuretics must be measured during treatment.'
  };
}

function watchDm(v) {
  const sbp = pressureInMmHg(v.sbp, v.sbp_unit);
  const dbp = pressureInMmHg(v.dbp, v.dbp_unit);
  const glucose = milligramsPerDecilitre(v.glucose, v.glucose_unit, 0.0555);
  const creatinine = milligramsPerDecilitre(v.scr, v.scr_unit, 88.4);
  const hdl = milligramsPerDecilitre(v.hdl, v.hdl_unit, 0.02586);
  const qrs = v.qrs * (v.qrs_unit === 1 ? 1000 : 1);
  // Integer components and ACCORD risk strata from Segar et al., Figure 2.
  const rows = [
    row('Age', Math.min(6, Math.max(0, Math.floor((v.age - 45) / 5)))),
    row('Body mass index', v.bmi >= 40 ? 5 : v.bmi >= 35 ? 2 : v.bmi >= 25 ? 1 : 0),
    row('Systolic blood pressure', sbp >= 160 ? 3 : sbp >= 140 ? 2 : sbp >= 100 ? 1 : 0),
    row('Diastolic blood pressure', dbp < 60 ? 2 : dbp < 80 ? 1 : 0),
    row('Fasting plasma glucose', glucose >= 300 ? 3 : glucose >= 200 ? 2 : glucose >= 125 ? 1 : 0),
    row('Serum creatinine', creatinine >= 1.5 ? 5 : creatinine >= 1 ? 2 : 0),
    row('HDL cholesterol', hdl < 30 ? 2 : hdl < 60 ? 1 : 0),
    row('QRS duration', qrs >= 120 ? 3 : 0),
    row('Prior myocardial infarction', 3 * v.mi),
    row('Prior coronary artery bypass grafting', 2 * v.cabg)
  ];
  const score = totalPoints(rows);
  const group = score <= 7 ? 0 : score <= 9 ? 1 : score === 10 ? 2 : score <= 13 ? 3 : 4;
  return {
    score, rows,
    category: ['Very low risk', 'Low risk', 'Average risk', 'High risk', 'Very high risk'][group],
    detail: 'The percentage is the observed five-year heart failure risk for this score group in ACCORD. Baseline risk varies across populations.',
    metrics: [{label: '5-year heart failure risk in ACCORD', value: ['1.1%', '3.6%', '4.7%', '9.2%', '17.4%'][group]}]
  };
}

export const hfPrediction = {
  'ban-adhf': banAdhf,
  'watch-dm': watchDm
};

export function validateHfPrediction(slug, v) {
  if (!Object.hasOwn(hfPrediction, slug)) return '';
  const creatinine = milligramsPerDecilitre(v.scr, v.scr_unit, 88.4);
  const dbp = pressureInMmHg(v.dbp, v.dbp_unit);
  if (creatinine < 0.1 || creatinine > 35) return 'Check the creatinine value and selected unit.';
  if (dbp < 20 || dbp > 220) return 'Check the diastolic pressure and selected unit.';
  if (slug === 'ban-adhf') {
    const bun = milligramsPerDecilitre(v.bun, v.bun_unit, 0.357);
    const diuretic = v.diuretic * (v.diuretic_unit === 1 ? 1000 : 1);
    if (bun < 1 || bun > 350) return 'Check the blood urea nitrogen or urea value and selected unit.';
    if (diuretic > 2000) return 'Check the home furosemide-equivalent dose and selected unit.';
  }
  if (slug === 'watch-dm') {
    const sbp = pressureInMmHg(v.sbp, v.sbp_unit);
    const glucose = milligramsPerDecilitre(v.glucose, v.glucose_unit, 0.0555);
    const hdl = milligramsPerDecilitre(v.hdl, v.hdl_unit, 0.02586);
    const qrs = v.qrs * (v.qrs_unit === 1 ? 1000 : 1);
    if (sbp < 40 || sbp > 320 || sbp <= dbp) return 'Check the systolic pressure and confirm it exceeds diastolic pressure.';
    if (glucose < 10 || glucose > 2000) return 'Check the fasting glucose value and selected unit.';
    if (hdl < 1 || hdl > 200) return 'Check the HDL cholesterol value and selected unit.';
    if (qrs < 20 || qrs > 500) return 'Check the QRS duration and selected unit.';
  }
  return '';
}
