const metric = (label, value) => ({label, value});
const measurement = (label, value, unit = '') =>
  metric(label, unit ? `${value.toFixed(2)} ${unit}` : value.toFixed(2));
const result = (category, detail, metrics, score, unit) =>
  ({category, detail, metrics, score, unit, rows: []});
const groupMetrics = (group, metrics) => metrics.map(item => ({...item, group}));
const lvotArea = diameterMm => Math.PI * (diameterMm / 20) ** 2;
const cardiacPower = (map, output) => map * output / 451;

function aorticValveArea(v) {
  const area = lvotArea(v.lvot_d);
  const strokeVolume = area * v.lvot_vti;
  const ratio = v.lvot_vti / v.av_vti;
  const valveArea = area * ratio;
  const metrics = [
    measurement('LVOT cross-sectional area', area, 'cm²'),
    measurement('LVOT stroke volume', strokeVolume, 'mL'),
    measurement('Dimensionless velocity index', ratio)
  ];
  if (v.bsa != null) {
    metrics.push(measurement('Indexed aortic valve area', valveArea / v.bsa, 'cm²/m²'));
    metrics.push(measurement('Stroke volume index', strokeVolume / v.bsa, 'mL/m²'));
  }
  return result('Aortic valve area', 'Continuity-equation estimate. Assess stenosis severity with valve morphology, gradients, flow and Doppler signal quality.',
    metrics, valveArea.toFixed(2), 'cm²');
}

function lvMassGeometry(v) {
  const lv = v.lvidd / 10;
  const septum = v.ivsd / 10;
  const posteriorWall = v.pwd / 10;
  const mass = 0.8 * 1.04 * ((lv + septum + posteriorWall) ** 3 - lv ** 3) + 0.6;
  const indexed = mass / v.bsa;
  const rwt = 2 * v.pwd / v.lvidd;
  const elevatedMass = indexed > (v.female ? 95 : 115);
  const geometry = rwt > 0.42
    ? (elevatedMass ? 'Concentric hypertrophy' : 'Concentric remodeling')
    : (elevatedMass ? 'Eccentric hypertrophy' : 'Normal geometry');
  return result(geometry, 'Geometry classification combines sex-specific LV mass index with relative wall thickness.',
    [measurement('LV mass', mass, 'g'), measurement('Relative wall thickness', rwt)],
    indexed.toFixed(2), 'g/m² · LV mass index');
}

export function lvotFlow(v) {
  const area = lvotArea(v.lvot_d);
  const strokeVolume = area * v.lvot_vti;
  const output = strokeVolume * v.hr / 1000;
  return {area, strokeVolume, output};
}

function strokeVolume(v) {
  const {area, strokeVolume, output} = lvotFlow(v);
  const metrics = [
    measurement('LVOT cross-sectional area', area, 'cm²'),
    measurement('Stroke volume', strokeVolume, 'mL/beat')
  ];
  if (v.bsa != null) {
    metrics.push(measurement('Stroke volume index', strokeVolume / v.bsa, 'mL/m²'));
    metrics.push(measurement('Cardiac index', output / v.bsa, 'L/min/m²'));
  }
  return result('Doppler cardiac output', 'The calculation assumes a circular LVOT and uses forward flow at the LVOT.',
    metrics, output.toFixed(2), 'L/min');
}

export function mitralFilling(v) {
  const averageEPrime = (v.e_lat + v.e_sep) / 2;
  const averageRatio = v.e_vel / averageEPrime;
  return {averageEPrime, averageRatio, pcwp: 1.24 * averageRatio + 1.9};
}

function echoHemodynamicsSummary(v) {
  const positive = value => Number.isFinite(value) && value > 0 ? value : undefined;
  const nonnegative = value => value === 0 ? 0 : positive(value);
  const available = (label, value, unit) => Number.isFinite(value) ? measurement(label, value, unit) : null;
  const groups = [];
  const add = (group, ...metrics) => groups.push(...groupMetrics(group, metrics.filter(Boolean)));

  const sbp = positive(v.sbp);
  const dbp = positive(v.dbp);
  let map;
  if (sbp >= dbp) {
    map = (sbp + 2 * dbp) / 3;
    add('Arterial pressure',
      metric('Blood pressure', `${sbp}/${dbp} mmHg`),
      available('Mean arterial pressure (MAP)', map, 'mmHg'),
      available('Pulse pressure', sbp - dbp, 'mmHg'));
  }

  const expiration = positive(v.ivc_exp);
  const inspiration = nonnegative(v.ivc_insp);
  let rap;
  if (expiration >= inspiration) {
    const change = expiration - inspiration;
    const collapse = change / expiration;
    const smallIvc = expiration <= 21;
    rap = smallIvc && collapse >= 0.5 ? 3 : !smallIvc && collapse < 0.5 ? 15 : 8;
    add('Inferior vena cava and right atrial pressure',
      available('IVC collapsibility index', 100 * collapse, '%'),
      inspiration > 0
        ? available('IVC distensibility index', 100 * change / inspiration, '%')
        : metric('IVC distensibility index', 'Unavailable · zero inspiratory diameter'),
      metric('Estimated right atrial pressure (RAP)', `${rap} mmHg`));
  }

  const {area, strokeVolume, output} = lvotFlow({
    lvot_d: positive(v.lvot_d),
    lvot_vti: positive(v.lvot_vti),
    hr: positive(v.hr)
  });
  const bsa = positive(v.bsa);
  const cardiacIndex = output / bsa;
  const referenceOutput = 2.2 * bsa;
  const pressureGradient = map >= rap ? map - rap : undefined;
  add('Flow, power and resistance',
    available('LVOT cross-sectional area', area, 'cm²'),
    available('Stroke volume (SV)', strokeVolume, 'mL'),
    available('Stroke volume index (SVi)', strokeVolume / bsa, 'mL/m²'),
    available('Cardiac output (CO)', output, 'L/min'),
    available('Cardiac index (CI)', cardiacIndex, 'L/min/m²'),
    available('Cardiac power output (CPO)', cardiacPower(map, output), 'W'),
    available('Cardiac power index (CPI)', cardiacPower(map, cardiacIndex), 'W/m²'),
    available('Reference CO at CI 2.2', referenceOutput, 'L/min'),
    available('Difference from reference CO', referenceOutput - output, 'L/min'),
    available('Systemic vascular resistance (SVR)', pressureGradient * 80 / output, 'dyn·s·cm⁻⁵'),
    available('Systemic vascular resistance index (SVRi)', pressureGradient * 80 / cardiacIndex, 'dyn·s·cm⁻⁵·m²'));

  const eVelocity = positive(v.e_vel);
  const aVelocity = nonnegative(v.a_vel);
  const septal = positive(v.e_sep);
  const lateral = positive(v.e_lat);
  const {averageEPrime, averageRatio, pcwp} = mitralFilling({e_vel: eVelocity, e_sep: septal, e_lat: lateral});
  add('Mitral inflow and tissue Doppler',
    available('Average e′', averageEPrime, 'cm/s'),
    available('Mitral E velocity', eVelocity, 'cm/s'),
    available('Mitral A velocity', aVelocity, 'cm/s'),
    aVelocity === 0 && eVelocity !== undefined
      ? metric('E/A ratio', 'Unavailable · no measurable A wave')
      : available('E/A ratio', eVelocity / aVelocity),
    available('E/e′ (septal)', eVelocity / septal),
    available('E/e′ (lateral)', eVelocity / lateral),
    available('E/e′ (average)', averageRatio),
    available('Estimated pulmonary capillary wedge pressure (PCWP)', pcwp, 'mmHg'));

  return result('Doppler hemodynamic summary',
    'The reference cardiac output is an illustrative comparison. Estimated filling pressures and resistance depend on the quality of the input measurements and the clinical context.',
    groups);
}

function fickOutput(v) {
  const bsa = Math.sqrt(v.weight * v.height / 3600);
  const estimatedVo2 = bsa * (v.older ? 110 : 125);
  const hemoglobin = v.hgb_unit ? v.hgb / 10 : v.hgb;
  const oxygenDifference = 13.4 * hemoglobin * (v.sao2 - v.svo2) / 100;
  const output = estimatedVo2 / oxygenDifference;
  return result('Estimated cardiac output', 'Indirect Fick estimate using assumed resting oxygen consumption.',
    [measurement('Cardiac index', output / bsa, 'L/min/m²'),
      measurement('Stroke volume', output * 1000 / v.hr, 'mL/beat'),
      measurement('Body surface area', bsa, 'm²'),
      measurement('Assumed oxygen consumption', estimatedVo2, 'mL/min')],
    output.toFixed(2), 'L/min');
}

function rvLvRatio(v) {
  const ratio = v.rv / v.lv;
  const category = ratio >= 1 ? 'RV diameter at least as large as LV'
    : ratio > 0.9 ? 'RV/LV ratio above 0.90' : 'RV/LV ratio at or below 0.90';
  return result(category, 'Interpret with RV size, function and the full echocardiogram. In acute PE, the ratio helps assess RV dysfunction.',
    [], ratio.toFixed(3));
}

function tapsePaspRatio(v) {
  const ratio = v.tapse / v.pasp;
  const band = ratio > 0.31 ? 'Above 0.31 mm/mmHg'
    : ratio > 0.23 ? 'Above 0.23 through 0.31 mm/mmHg' : 'At or below 0.23 mm/mmHg';
  return result('TAPSE/PASP ratio',
    'Lower values indicate less longitudinal RV shortening relative to pulmonary arterial pressure. Legacy bands are descriptive. Reference ranges and prognostic thresholds vary by population.',
    [metric('Legacy comparison band', band)], ratio.toFixed(3), 'mm/mmHg');
}

export function validateEchoHemodynamics(slug, v) {
  if (slug === 'fick-cardiac-output') {
    if (v.sao2 <= v.svo2) return 'Arterial oxygen saturation must exceed mixed venous oxygen saturation.';
    const hemoglobin = v.hgb_unit ? v.hgb / 10 : v.hgb;
    if (hemoglobin < 1 || hemoglobin > 30) return 'Check the hemoglobin value and selected unit.';
  }
  if (slug === 'echocardiography-hemodynamics') {
    if ([v.sbp, v.dbp].every(Number.isFinite) && v.sbp < v.dbp) {
      return 'Systolic pressure must be at least as high as diastolic pressure.';
    }
    if ([v.ivc_insp, v.ivc_exp].every(Number.isFinite) && v.ivc_insp > v.ivc_exp) {
      return 'Enter the maximum IVC diameter at expiration and a smaller or equal diameter during spontaneous inspiration or sniff.';
    }
  }
  return '';
}

export const echoHemodynamics = {
  'aortic-valve-area': aorticValveArea,
  'lv-mass-geometry': lvMassGeometry,
  'lvot-stroke-volume-cardiac-output': strokeVolume,
  'echocardiography-hemodynamics': echoHemodynamicsSummary,
  'fick-cardiac-output': fickOutput,
  'cardiac-power-output': v => result('Cardiac power output',
    'Combines cardiac output and systemic arterial pressure. Interpret alongside other hemodynamic findings.',
    [], cardiacPower(v.map, v.co).toFixed(2), 'W'),
  'rv-lv-ratio-echo': rvLvRatio,
  'tapse-pasp-ratio': tapsePaspRatio
};
