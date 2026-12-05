const row = (label, points) => ({label, points});
const metric = (label, value, group) => ({label, value, group});
const sum = rows => rows.reduce((total, item) => total + item.points, 0);
const present = value => Number.isFinite(value);
const mmHg = (pressure, unit) => pressure * (unit === 1 ? 7.50062 : 1);
const cm = (height, unit) => height * (unit === 1 ? 2.54 : 1);
const kg = (weight, unit) => weight * (unit === 1 ? 0.45359237 : 1);
const format = (number, unit, decimals = 1) => number.toFixed(decimals) + ' ' + unit;

function vis(v) {
  const rows = [
    row('Dopamine', v.dopamine ?? 0),
    row('Dobutamine', v.dobutamine ?? 0),
    row('Epinephrine', (v.epinephrine ?? 0) * 100),
    row('Milrinone', (v.milrinone ?? 0) * 10),
    row('Vasopressin', (v.vasopressin ?? 0) * 10000),
    row('Norepinephrine', (v.norepinephrine ?? 0) * 100)
  ];
  return {score: sum(rows).toFixed(2), category: 'Vasoactive-inotropic support',
    detail: 'The original six-drug sum quantifies support at the selected time. Clinical meaning depends on the population and time of assessment.', rows};
}

function save(v) {
  const age = v.age < 39 ? 7 : v.age <= 52 ? 4 : v.age <= 62 ? 3 : 0;
  const weight = v.weight < 65 ? 1 : v.weight < 90 ? 2 : 0;
  const intubation = v.intubation <= 10 ? 0 : v.intubation < 30 ? -2 : -4;
  const rows = [
    row('Score intercept', -6), row('Age', age), row('Weight', weight),
    row('Acute myocarditis', 3 * v.myocarditis), row('Refractory VT or VF', 2 * v.vtvf),
    row('After heart or lung transplantation', 3 * v.transplant),
    row('Congenital heart disease', -3 * v.congenital),
    row('Acute liver failure', -3 * v.liver), row('Acute CNS dysfunction', -3 * v.cns),
    row('Acute renal failure', -3 * v.renal), row('Chronic renal failure', -6 * v.chronic_renal),
    row('Duration of ventilation', intubation),
    row('Peak inspiratory pressure ≤20 cmH₂O', present(v.pip) && v.pip <= 20 ? 3 : 0),
    row('Pre-ECMO cardiac arrest', -2 * v.arrest),
    row('Diastolic pressure ≥40 mmHg', v.dbp >= 40 ? 3 : 0),
    row('Pulse pressure ≤20 mmHg', v.pp <= 20 ? -2 : 0),
    row('Bicarbonate ≤15 mmol/L', v.hco3 <= 15 ? -3 : 0)
  ];
  const score = sum(rows);
  if (!v.ventilated) {
    return {category: 'Peak inspiratory pressure unavailable', detail: 'The original score provides no PIP scoring rule for a patient who is not intubated.',
      rows: [], metrics: [metric('Score without PIP points', String(score)),
        metric('Possible score if PIP adds 3 points', String(score + 3))], incomplete: true};
  }
  const i = score > 5 ? 0 : score > 0 ? 1 : score >= -4 ? 2 : score >= -9 ? 3 : 4;
  return {score, category: 'SAVE class ' + ['I', 'II', 'III', 'IV', 'V'][i], rows,
    detail: 'Observed discharge survival among adults supported with VA-ECMO for refractory cardiogenic shock.',
    metrics: [metric('ELSO derivation cohort', ['75%', '58%', '42%', '30%', '18%'][i]),
      metric('Toronto validation cohort', ['No patients', '67% (n=9)', '78% (n=19)', '61% (n=23)', '29% (n=70)'][i])]};
}

function encourage(v) {
  const creatinine = v.creatinine * (v.creatinine_unit === 1 ? 88.4 : 1);
  const lactate = v.lactate / (v.lactate_unit === 1 ? 9.008 : 1);
  const rows = [row('Age >60', v.age > 60 ? 5 : 0), row('Female sex', v.female ? 7 : 0),
    row('BMI >25 kg/m²', v.bmi > 25 ? 6 : 0), row('Glasgow Coma Scale <6', v.gcs < 6 ? 6 : 0),
    row('Creatinine >150 µmol/L', creatinine > 150 ? 5 : 0),
    row('Arterial lactate', lactate > 8 ? 11 : lactate >= 2 ? 8 : 0),
    row('Prothrombin activity <50%', v.quick < 50 ? 5 : 0)];
  const score = sum(rows);
  const i = score <= 12 ? 0 : score <= 18 ? 1 : score <= 22 ? 2 : score <= 27 ? 3 : 4;
  return {score, maximum: 45, category: 'ENCOURAGE score', rows,
    detail: 'Observed six-month survival in the derivation cohort of adults with infarct-related cardiogenic shock treated with VA-ECMO.',
    metrics: [metric('Six-month survival', ['80%', '58%', '25%', '20%', '7%'][i])]};
}

const oxygenContent = (hb, sat, pressure) => 1.34 * hb * sat / 100 + 0.003 * pressure;

function oxygenDelivery(v) {
  const hb = v.hb / (v.hb_unit === 1 ? 10 : 1);
  const arterial = oxygenContent(hb, v.sao2, mmHg(v.pao2, v.pao2_unit));
  const pre = oxygenContent(hb, v.pre_sat, mmHg(v.pre_po2, v.pre_po2_unit));
  const post = oxygenContent(hb, v.post_sat, mmHg(v.post_po2, v.post_po2_unit));
  const membrane = 10 * v.flow * (post - pre);
  const va = v.mode === 1;
  const systemic = 10 * (va ? v.output * arterial + v.flow * post : v.output * arterial);
  const bsa = present(v.height) && present(v.weight) ? Math.sqrt(cm(v.height, v.height_unit) * kg(v.weight, v.weight_unit) / 3600) : null;
  const metrics = [
    metric(va ? 'Native arterial oxygen content' : 'Systemic arterial oxygen content', format(arterial, 'mL/dL', 2), 'Oxygen content'),
    metric('Pre-oxygenator oxygen content', format(pre, 'mL/dL', 2), 'Oxygen content'),
    metric('Post-oxygenator oxygen content', format(post, 'mL/dL', 2), 'Oxygen content'),
    metric('Oxygen transferred across membrane', format(membrane, 'mL/min'), 'Oxygen transport')
  ];
  if (bsa) {
    metrics.push(metric('Body surface area', format(bsa, 'm²', 2), 'Oxygen transport'));
    metrics.push(metric('Systemic oxygen delivery index', format(systemic / bsa, 'mL/min/m²'), 'Oxygen transport'));
    metrics.push(metric('Membrane oxygen transfer index', format(membrane / bsa, 'mL/min/m²'), 'Oxygen transport'));
    if (!va) metrics.push(metric('Indexed systemic delivery vs ELSO resting reference',
      systemic / bsa < 300 ? 'Below 300 mL/min/m²' : 'At least 300 mL/min/m²', 'Interpretation'));
  }
  if (va) {
    const mixed = systemic / (10 * (v.output + v.flow));
    const gradient = mixed - pre;
    metrics.push(metric('Flow-weighted arterial oxygen content', format(mixed, 'mL/dL', 2), 'VA-ECMO estimates'));
    metrics.push(metric('Estimated DO₂:VO₂', gradient > 0 ? (mixed / gradient).toFixed(2) : 'Unavailable with these samples', 'VA-ECMO estimates'));
    metrics.push(metric('Estimated oxygen consumption', gradient > 0 ? format(10 * gradient * (v.output + v.flow), 'mL/min') : 'Unavailable with these samples', 'VA-ECMO estimates'));
  } else {
    metrics.push(metric('ECMO flow / total cardiac output', (100 * v.flow / v.output).toFixed(1) + '%', 'VV-ECMO estimates'));
  }
  return {score: systemic.toFixed(1), unit: 'mL O₂/min', category: (va ? 'VA-ECMO' : 'VV-ECMO') + ' systemic oxygen delivery',
    detail: va ? 'Uses separate estimates for native and ECMO flow. Regional oxygenation may differ from this flow-weighted average.'
      : 'Uses total cardiac output. Tissue oxygen delivery depends on hemoglobin and blood flow as well as arterial saturation.',
    metrics, rows: []};
}

function recirculation(v) {
  const fraction = (v.pre_sat - v.venous_sat) / (v.post_sat - v.venous_sat);
  return {score: (100 * fraction).toFixed(1) + '%', category: 'Estimated VV-ECMO recirculation',
    detail: 'The estimate depends on a venous sample representative of mixed venous blood without returned circuit blood.',
    rows: [], metrics: [metric('Fraction of pump flow remaining after estimated recirculation',
      (100 * (1 - fraction)).toFixed(1) + '%')]};
}

function goalFlow(v) {
  const bsa = Math.round(100 * 0.007184 * cm(v.height, v.height_unit) ** 0.725 * kg(v.weight, v.weight_unit) ** 0.425) / 100;
  const goal = bsa * 2.4;
  return {score: goal.toFixed(3), unit: 'L/min', category: 'Estimated indexed ECMO flow',
    detail: 'An arithmetic estimate based on body size. Interpret with perfusion, oxygen delivery and the ECMO configuration.',
    rows: [], metrics: [metric('Du Bois body surface area', format(bsa, 'm²', 2)),
      metric('Assumed flow index', '2.4 L/min/m²'), metric('70% of calculated flow', format(0.7 * goal, 'L/min', 2))]};
}

const criteriaLabel = (label, met, group) => metric(label, met == null ? 'Confirm' : met ? 'Met' : 'Not met', group);

function vvCriteria(v) {
  const pao2 = mmHg(v.pao2, v.pao2_unit);
  const paco2 = mmHg(v.paco2, v.paco2_unit);
  const ratio = 100 * pao2 / v.fio2;
  const eoliaOxygen = v.fio2 >= 80 && !!v.low_tv && !!v.peep;
  const eolia50 = eoliaOxygen && ratio < 50 && v.below_50_hours > 3;
  const eolia80 = eoliaOxygen && ratio < 80 && v.below_80_hours > 6;
  const acidotic = v.ph < 7.25 && paco2 >= 60;
  const eoliaCO2 = acidotic && v.acidosis_hours > 6 && v.max_rr && v.plateau <= 32;
  const elsoO2 = ratio < 80 && v.low_tv && v.prone;
  const elsoCO2 = acidotic && v.max_rr && v.plateau <= 30;
  const eolia = v.vent_days < 7 && (eolia50 || eolia80 || eoliaCO2);
  const elso = elsoO2 || elsoCO2 || v.transplant;
  const metrics = [
    criteriaLabel('Invasive ventilation <7 days', v.vent_days < 7, 'EOLIA physiology screen'),
    criteriaLabel('P/F <50 for >3 h with prescribed ventilation', eolia50, 'EOLIA physiology screen'),
    criteriaLabel('P/F <80 for >6 h with prescribed ventilation', eolia80, 'EOLIA physiology screen'),
    criteriaLabel('Severe hypercapnic acidemia for >6 h with optimized ventilation', eoliaCO2, 'EOLIA physiology screen'),
    criteriaLabel('One of the assessed EOLIA entry pathways', eolia, 'EOLIA physiology screen'),
    criteriaLabel('Refractory hypoxemia after optimized care', elsoO2, 'ELSO 2021'),
    criteriaLabel('Refractory hypercapnic acidemia', elsoCO2, 'ELSO 2021'),
    criteriaLabel('Lung transplant bridge or primary graft dysfunction', !!v.transplant, 'ELSO 2021')
  ];
  if (v.no_exit) {
    metrics.push(metric('No expected recovery and no viable decannulation plan', 'Absolute contraindication', 'ELSO contraindications'));
  }
  const relative = [
    ['cns_bleed', 'CNS hemorrhage'], ['cns_injury', 'Significant CNS injury'],
    ['cns_disease', 'Irreversible incapacitating CNS disease'], ['bleeding', 'Systemic bleeding'],
    ['no_anticoag', 'Contraindication to anticoagulation'], ['immunosuppressed', 'Immunosuppression'],
    ['older', 'Older age'], ['prolonged_high', 'Prolonged ventilation on high settings']
  ];
  for (const [field, label] of relative) {
    if (v[field]) metrics.push(metric(label, 'Relative contraindication', 'ELSO contraindications'));
  }
  return {score: ratio.toFixed(1), unit: 'PaO₂ / FiO₂ (mmHg)', rows: [], metrics,
    category: v.no_exit ? 'Absolute contraindication documented' : elso || eolia ? 'Referral screen criteria present' : 'Assessed criteria not met',
    detail: 'The result summarizes selected EOLIA physiology and ELSO conditions. The trial had additional exclusions. Review reversibility, contraindications and goals of care with the ECMO team.'};
}

function vvWeaning(v) {
  const pao2 = mmHg(v.pao2, v.pao2_unit);
  const metrics = [];
  let ready = pao2 >= 70 && !!v.gas_ok && !!v.imaging;
  const group = 'ELSO trial readiness';
  metrics.push(criteriaLabel('PaO₂ ≥70 mmHg', pao2 >= 70, group),
    criteriaLabel('Acceptable blood gas and work of breathing', !!v.gas_ok, group),
    criteriaLabel('Improving chest radiograph', !!v.imaging, group));
  if (v.intubated) {
    const pbw = (v.female ? 45.5 : 50) + 0.91 * (cm(v.height, v.height_unit) - 152.4);
    const tv = v.tv / pbw;
    ready &&= v.fio2 <= 60 && v.peep <= 10 && v.rr <= 28 && tv <= 6 && v.plateau <= 28;
    metrics.push(criteriaLabel('FiO₂ ≤60%', v.fio2 <= 60, group), criteriaLabel('PEEP ≤10 cmH₂O', v.peep <= 10, group),
      criteriaLabel('Respiratory rate ≤28/min', v.rr <= 28, group), criteriaLabel('Tidal volume ≤6 mL/kg PBW', tv <= 6, group),
      criteriaLabel('Plateau pressure ≤28 cmH₂O', v.plateau <= 28, group),
      metric('Predicted body weight', format(pbw, 'kg'), 'Ventilator measurements'),
      metric('Tidal volume per predicted weight', format(tv, 'mL/kg'), 'Ventilator measurements'));
  } else {
    const support = v.o2_mode === 0 || (v.o2_mode === 1 && v.o2_flow <= 6)
      || (v.o2_mode === 2 && v.o2_flow <= 40 && v.o2_fio2 <= 30);
    ready &&= support;
    metrics.push(criteriaLabel('No more than moderate supplemental oxygen', support, group));
  }
  if (v.challenge) {
    const trialGroup = 'Off-sweep challenge';
    const trialPaO2 = mmHg(v.trial_pao2, v.trial_pao2_unit);
    const off = v.trial_hours >= 2 && trialPaO2 >= 70 && !!v.trial_ph;
    metrics.push(criteriaLabel('At least 2 hours off sweep gas', v.trial_hours >= 2, trialGroup),
      criteriaLabel('PaO₂ ≥70 mmHg off sweep', trialPaO2 >= 70, trialGroup),
      criteriaLabel('Acceptable pH and work of breathing off sweep', !!v.trial_ph, trialGroup),
      metric('Off-sweep trial summary', off ? 'Listed conditions met' : 'One or more conditions unmet', trialGroup));
  }
  return {category: ready ? 'Weaning-trial screen met' : 'Weaning-trial screen incomplete or unmet',
    detail: 'Distinguish readiness for a trial from an off-sweep result. Follow the center’s weaning and decannulation protocol.',
    rows: [], metrics};
}

function vaWeaning(v) {
  const lowFlow = v.flow >= 1 && v.flow <= 1.5;
  const circulation = v.map > 60 && v.pp > 10 && !!v.low_drugs;
  const supporting = lowFlow && circulation && v.vti >= 10 && v.ef > 20 && v.sprime >= 6;
  const elsoText = lowFlow && circulation && v.vti > 12 && v.ef >= 25 && v.sprime >= 6;
  const metrics = [
    criteriaLabel('Trial flow 1–1.5 L/min', lowFlow, 'Hemodynamic screen'),
    criteriaLabel('Mean arterial pressure >60 mmHg', v.map > 60, 'Hemodynamic screen'),
    criteriaLabel('Arterial pulse pressure >10 mmHg', v.pp > 10, 'Hemodynamic screen'),
    criteriaLabel('Minimal vasoactive support', !!v.low_drugs, 'Hemodynamic screen'),
    criteriaLabel('LVOT VTI ≥10 cm', v.vti >= 10, 'Aissaoui cohort markers'),
    criteriaLabel('LVEF >20%', v.ef > 20, 'Aissaoui cohort markers'),
    criteriaLabel('Lateral mitral annular S′ ≥6 cm/s', v.sprime >= 6, 'Aissaoui cohort markers'),
    criteriaLabel('LVOT VTI >12 cm and LVEF ≥25%', v.vti > 12 && v.ef >= 25, 'Selected ELSO text markers'),
    metric('Hemodynamics and selected ELSO text markers', elsoText ? 'Present' : 'One or more absent', 'Selected ELSO text markers')
  ];
  return {category: supporting ? v.ef <= 25 ? 'Study markers with borderline LVEF' : 'Study markers present' : 'One or more weaning markers absent',
    detail: 'This screen uses values recorded during a supervised low-flow assessment. Integrate biventricular function, perfusion, oxygenation and the full ECMO team assessment.',
    metrics, rows: []};
}

function ecpr(v) {
  const temperature = v.temperature_unit === 1 ? (v.temperature - 32) * 5 / 9 : v.temperature;
  if (present(v.temperature) && temperature < 30) {
    return {category: 'Hypothermic cardiac arrest pathway',
      detail: 'These normothermic arrest screens are outside their scope below 30 °C. Consult the ELSO accidental hypothermia guidance and locally approved pathway.',
      metrics: [metric('Core temperature', format(temperature, '°C'))], rows: []};
  }

  const metrics = [];
  function panel(name, checks) {
    const status = checks.some(([, met]) => met === false) ? 'Criteria outside this framework'
      : checks.some(([, met]) => met === null) ? 'Some criteria need confirmation' : 'Displayed criteria met';
    metrics.push(metric('Screen summary', status, name));
    for (const [label, met, missing] of checks) {
      metrics.push(met == null && missing ? metric(label, missing, name) : criteriaLabel(label, met, name));
    }
  }

  const etco2 = present(v.etco2) ? mmHg(v.etco2, v.etco2_unit) : null;
  const shockable = v.rhythm <= 1;
  const special = v.signs || v.intermittent_rosc || v.prearrest_hypothermia || v.young;
  panel('ELSO 2021 example', [
    ['Age <70 years', v.age < 70], ['Witnessed arrest', !!v.witnessed],
    ['No-flow <5 minutes', v.no_flow < 5], ['Initial VF, pulseless VT or PEA', v.rhythm !== 3],
    ['Expected arrest-to-flow <60 minutes', v.flow_minutes < 60 ? true : special ? null : false,
      'Review exception with the ECMO team'], ['End-tidal CO₂ >10 mmHg', etco2 == null ? null : etco2 > 10],
    ['No known limit on treatment or qualifying comorbidity', !v.dnr && !v.elso_comorbidity],
    ['Aortic valve competence', v.aortic_regurgitation === 0 ? true : v.aortic_regurgitation === 1 ? null : false],
  ]);
  if (v.signs || v.intermittent_rosc || v.recurrent_vf) {
    const findings = [v.signs && 'signs of life', v.intermittent_rosc && 'intermittent ROSC', v.recurrent_vf && 'recurrent VF'].filter(Boolean);
    metrics.push(metric('Favorable clinical findings', findings.join(', '), 'ELSO 2021 example'));
  }
  if (v.cpr_minutes < 10) {
    metrics.push(metric('Duration of conventional CPR', 'Under 10 minutes', 'ELSO 2021 example'));
  }

  if (v.setting === 1) {
    metrics.push(metric('ARREST, Prague OHCA and INCEPTION', 'Out-of-hospital populations', 'Trial comparisons'));
    return ecprResult(metrics);
  }

  const arrestHypoxemia = present(v.pao2) ? mmHg(v.pao2, v.pao2_unit) < 50
    : present(v.sao2) ? v.sao2 < 85 : null;
  const lactate = present(v.lactate) ? v.lactate / (v.lactate_unit === 1 ? 9.008 : 1) : null;
  const stop = [etco2 == null ? null : etco2 < 10, arrestHypoxemia, lactate == null ? null : lactate > 18];
  const abnormal = stop.filter(flag => flag === true).length;
  const unknown = stop.filter(flag => flag === null).length;
  const arrestPhysiology = abnormal >= 2 ? false : abnormal + unknown >= 2 ? null : true;

  panel('ARREST', [
    ['Age 18–75 years', v.age <= 75], ['Initial VF or pulseless VT', shockable],
    ['Refractory after ≥3 shocks', present(v.shocks) ? v.shocks >= 3 : null],
    ['Estimated scene transfer <30 minutes', present(v.arrest_transport) ? v.arrest_transport < 30 : null],
    ['Fewer than two physiologic stopping criteria', arrestPhysiology],
    ['Cause and known trial exclusions', [0, 5].includes(v.cause) && !v.dnr && !v.arrest_comorbidity &&
      !v.pregnancy && !v.nursing_home && !v.active_bleeding],
    ['Mechanical CPR device fit and cath lab availability', v.arrest_resources === 2 ? null : !!v.arrest_resources]
  ]);
  panel('Prague OHCA', [
    ['Age 18–65 years', v.age <= 65], ['Witnessed arrest of presumed cardiac cause', !!v.witnessed && v.cause === 0],
    ['≥5 min of advanced life support by EMS without sustained ROSC', present(v.ems_als) ? v.ems_als >= 5 : null],
    ['Cath lab arrival within 60 minutes of collapse', present(v.prague_arrival) ? v.prague_arrival <= 60 : null],
    ['No documented trial clinical exclusion', !v.dnr && !v.prague_comorbidity && !v.pregnancy && !v.bleeding_disorder &&
      !v.stroke && !v.cpc && !v.no_access && !v.irreversible_damage],
    ['ECPR team and ICU bed availability', v.prague_resources === 2 ? null : !!v.prague_resources]
  ]);
  panel('INCEPTION', [
    ['Age 18–70 years', v.age <= 70], ['Witnessed arrest with bystander CPR', !!v.witnessed && !!v.bystander],
    ['Initial shockable rhythm or AED shock', shockable || !!v.aed],
    ['No sustained ROSC after at least 15 min of CPR', v.cpr_minutes >= 15],
    ['Expected cannulation start within 60 minutes', present(v.inception_start) ? v.inception_start <= 60 : null],
    ['No documented trial clinical exclusion', v.cause !== 1 && !v.inception_hf && !v.inception_copd &&
      !v.inception_cancer && !v.dnr && !v.pregnancy && !v.cpc && !v.bypass_grafts]
  ]);
  return ecprResult(metrics);
}

function ecprResult(metrics) {
  return {category: 'Extracorporeal CPR screening comparison', rows: [], metrics,
    detail: 'ELSO gives an example for locally defined screening. The trial panels describe research enrollment. Assess local resources, clinical context and the patient’s goals of care.'};
}

export const ecmoCalculators = {
  'vasoactive-inotropic-score': vis,
  'save-score': save,
  'vv-ecmo-criteria': vvCriteria,
  'ecmo-oxygen-delivery': oxygenDelivery,
  'recirculation-fraction': recirculation,
  'vv-ecmo-weaning': vvWeaning,
  'va-ecmo-weaning': vaWeaning,
  'encourage-score': encourage,
  'goal-ecmo-flow': goalFlow,
  'ecpr-candidacy': ecpr
};

export function validateEcmoCalculator(slug, v) {
  if (slug === 'recirculation-fraction' && (v.post_sat <= v.venous_sat ||
    v.pre_sat < v.venous_sat || v.pre_sat > v.post_sat)) {
    return 'Post-oxygenator saturation must exceed venous saturation. Pre-oxygenator saturation must fall between them.';
  }
  if (slug === 'ecmo-oxygen-delivery' && v.mode === 0 && v.output <= 0) {
    return 'Enter a total cardiac output above zero for VV-ECMO.';
  }
  if (slug === 'ecmo-oxygen-delivery' && present(v.height) !== present(v.weight)) {
    return 'Enter both height and weight for indexed outputs, or leave both blank.';
  }
  if (slug === 'vv-ecmo-criteria' && v.below_50_hours > v.below_80_hours) {
    return 'Time with P/F <80 mmHg must include time with P/F <50 mmHg.';
  }
  if (['goal-ecmo-flow', 'ecmo-oxygen-delivery', 'vv-ecmo-weaning'].includes(slug)) {
    if (present(v.height) && (cm(v.height, v.height_unit) < 100 || cm(v.height, v.height_unit) > 250)) {
      return 'Enter an adult height from 100 to 250 cm, or its equivalent in inches.';
    }
    if (present(v.weight) && (kg(v.weight, v.weight_unit) < 20 || kg(v.weight, v.weight_unit) > 500)) {
      return 'Enter an adult weight from 20 to 500 kg, or its equivalent in pounds.';
    }
  }
  if (slug === 'ecpr-candidacy' && v.flow_minutes < v.no_flow + v.cpr_minutes) {
    return 'Estimated time from arrest to ECMO flow cannot be shorter than elapsed no-flow and CPR time.';
  }
  return '';
}
