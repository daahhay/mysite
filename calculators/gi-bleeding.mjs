const row = (label, points) => ({label, points});
const metric = (label, value) => ({label, value});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const percent = value => value.toFixed(1) + '%';
const pressureThreshold = (mmHg, unit) => unit === 1 ? mmHg / 7.50062 : mmHg;

const forrestClasses = [
  ['Ia', 'Active spurting', 'Active bleeding is a high-risk stigma. Endoscopic hemostasis is recommended.'],
  ['Ib', 'Active oozing', 'Active bleeding is a high-risk stigma. Endoscopic hemostasis is recommended.'],
  ['IIa', 'Nonbleeding visible vessel', 'A visible vessel is a high-risk stigma. Endoscopic hemostasis is recommended.'],
  ['IIb', 'Adherent clot', 'ESGE suggests clot removal and treatment of the underlying stigma if indicated when the endoscopist can safely manage bleeding during removal.'],
  ['IIc', 'Flat pigmented spot', 'Low-risk stigma. ESGE recommends against treating this stigma with endoscopic hemostasis.'],
  ['III', 'Clean ulcer base', 'Low-risk stigma. ESGE recommends against endoscopic hemostasis for a clean base.']
];

function forrest(v) {
  const [classification, category, detail] = forrestClasses[v.finding];
  return {score: 'Forrest ' + classification, category, detail, rows: []};
}

// Rockall et al. 1996, Table IV(A) and IV(B). These are observed audit rates.
const initialMortality = [0.2, 2.4, 5.6, 11.0, 24.6, 39.6, 48.9, 50.0];
const completeMortality = [0, 0, 0.2, 2.9, 5.3, 10.8, 17.3, 27.0, 41.1];
const completeRebleeding = [4.9, 3.4, 5.3, 11.2, 14.1, 24.1, 32.9, 43.8, 41.8];

function rockall(v, postEndoscopy) {
  const agePoints = v.age >= 80 ? 2 : v.age >= 60 ? 1 : 0;
  const shockPoints = v.sbp < pressureThreshold(100, v.sbp_unit) ? 2 : v.hr >= 100 ? 1 : 0;
  const rows = [row('Age', agePoints), row('Hemodynamic presentation', shockPoints), row('Comorbidity', v.comorbidity)];
  if (postEndoscopy) {
    rows.push(row('Endoscopic diagnosis', v.diagnosis), row('Major bleeding stigmata', v.stigmata));
  }
  const score = sum(rows);
  if (!postEndoscopy) {
    return {
      score, rows, maximum: 7, category: 'Pre-endoscopy Rockall score',
      detail: 'The mortality rate comes from the 1993 UK audit and can differ from contemporary outcomes. A low admission Rockall score alone does not establish suitability for outpatient care.',
      metrics: [metric('Mortality in the original audit', percent(initialMortality[score]))]
    };
  }

  const band = Math.min(score, 8);
  return {
    score, rows, maximum: 11, category: 'Complete Rockall score',
    detail: 'These rates were observed in the 1993 UK audit. Scores ≥8 shared one outcome group. Individual risk depends on the cause of bleeding, clinical course and treatment.',
    metrics: [
      metric('Mortality in the original audit', percent(completeMortality[band])),
      metric('Rebleeding in the original audit', percent(completeRebleeding[band]))
    ]
  };
}

// Saltzman et al. 2011, observed in-hospital mortality in the validation cohort.
const aims65Mortality = [0.3, 1.2, 2.8, 8.5, 15.1, 24.5];

function aims65(v) {
  const rows = [
    row('Albumin <3.0 g/dL (30 g/L)', +(v.albumin < (v.albumin_unit === 1 ? 30 : 3))),
    row('INR >1.5', +(v.inr > 1.5)),
    row('Altered mental status', v.mental),
    row('Systolic blood pressure ≤90 mmHg', +(v.sbp <= pressureThreshold(90, v.sbp_unit))),
    row('Age >65 years', +(v.age > 65))
  ];
  const score = sum(rows);
  return {
    score, rows, maximum: 5, category: 'AIMS65 mortality score',
    detail: 'This percentage is in-hospital mortality observed in the original validation cohort. Interpreting the need for intervention requires separate assessment.',
    metrics: [metric('In-hospital mortality in validation cohort', percent(aims65Mortality[score]))]
  };
}

function gbs(v) {
  // The rounded clinical conversion is 2.8 mg/dL BUN per mmol/L urea.
  // Compare in the chosen reporting unit to preserve exact threshold inclusion.
  const [ureaStart, ureaSecond, ureaThird, ureaTop] = v.urea_unit === 1 ? [6.5, 8, 10, 25] : [18.2, 22.4, 28, 70];
  const hemoglobin = v.hb_unit === 1 ? v.hb : 10 * v.hb;
  const hemoglobinPoints = hemoglobin < 100 ? 6
    : v.female === 1 ? +(hemoglobin < 120)
    : hemoglobin < 120 ? 3 : +(hemoglobin < 130);
  const ureaPoints = v.urea >= ureaTop ? 6 : v.urea >= ureaThird ? 4 : v.urea >= ureaSecond ? 3 : v.urea >= ureaStart ? 2 : 0;
  const systolicPoints = v.sbp < pressureThreshold(90, v.sbp_unit) ? 3
    : v.sbp < pressureThreshold(100, v.sbp_unit) ? 2
    : +(v.sbp < pressureThreshold(110, v.sbp_unit));
  const rows = [
    row('Hemoglobin', hemoglobinPoints),
    row('Blood urea or BUN', ureaPoints),
    row('Systolic blood pressure', systolicPoints),
    row('Heart rate ≥100/min', +(v.hr >= 100)),
    row('Melena', v.melena),
    row('Syncope', 2 * v.syncope),
    row('Hepatic disease', 2 * v.liver),
    row('Heart failure', 2 * v.hf)
  ];
  const score = sum(rows);
  return {
    score, rows, maximum: 23, category: score <= 1 ? 'Very-low-risk score' : 'Above the very-low-risk threshold',
    detail: score <= 1
      ? 'This score meets the ACG and ESGE very-low-risk threshold. Clinical stability, other reasons for admission and access to follow-up matter when considering outpatient care.'
      : 'This score exceeds the guideline threshold for identifying very-low-risk patients. Overall assessment guides monitoring and treatment.'
  };
}

export const giBleeding = {
  'forrest-classification': forrest,
  'rockall-complete': v => rockall(v, true),
  'rockall-pre-endoscopy': v => rockall(v, false),
  'aims65': aims65,
  'glasgow-blatchford': gbs
};

export function validateGiBleeding(slug, v) {
  if (!Object.hasOwn(giBleeding, slug) || slug === 'forrest-classification') return '';
  if (v.sbp < pressureThreshold(10, v.sbp_unit) || v.sbp > pressureThreshold(350, v.sbp_unit)) {
    return 'Check systolic blood pressure and its selected unit.';
  }
  if (slug === 'aims65' && v.albumin > (v.albumin_unit === 1 ? 100 : 10)) {
    return 'Check albumin and its selected unit.';
  }
  if (slug === 'glasgow-blatchford') {
    if (v.hb > (v.hb_unit === 1 ? 300 : 30)) return 'Check hemoglobin and its selected unit.';
    if (v.urea > (v.urea_unit === 1 ? 180 : 504)) return 'Check blood urea or BUN and its selected unit.';
  }
  return '';
}
