const cholesterolMgPerMmol = 38.67;
const triglycerideMgPerMmol = 88.57;
const kPaPerMmHg = 0.1333223684;
const kgPerPound = 0.45359237;

const metric = (label, value) => ({label, value});
const result = (category, detail, metrics, extra = {}) =>
  ({category, detail, metrics, rows: [], ...extra});

const inSelectedUnit = (v, id, factor) => v[id] * (v[id + '_unit'] === 1 ? factor : 1);
const cholesterol = (v, id) => inSelectedUnit(v, id, cholesterolMgPerMmol);
const pressure = (v, id) => inSelectedUnit(v, id, 1 / kPaPerMmHg);
const ldlValue = value => value < 0 ? 'Unavailable · negative estimate' :
  `${value.toFixed(1)} mg/dL · ${(value / cholesterolMgPerMmol).toFixed(2)} mmol/L`;

function lipids(v) {
  const total = cholesterol(v, 'tc');
  const hdl = cholesterol(v, 'hdl');
  return {total, hdl, nonHdl: total - hdl, tg: inSelectedUnit(v, 'tg', triglycerideMgPerMmol)};
}

function sampsonLdl(v) {
  const {total, hdl, nonHdl, tg} = lipids(v);
  const original = total / 0.948 - hdl / 0.971 - tg / 8.56 - tg * nonHdl / 2140 + tg ** 2 / 16100 - 9.44;
  const modified = nonHdl - tg / 8.37 - tg * nonHdl / 2640 + tg ** 2 / 17400;
  return result('Estimated LDL-C', 'The equations use the same lipid panel and can give different estimates. A negative calculated value requires review of the inputs and the measurement method.', [
    metric('Original Sampson-NIH (2020)', ldlValue(original)),
    metric('Modified Sampson-NIH (2025)', ldlValue(modified)),
    metric('Non-HDL-C', ldlValue(nonHdl))
  ]);
}

// Martin et al., JAMA 2013, Figure 2. Each row starts with the exclusive upper
// triglyceride cut-off (mg/dL). The six factors follow the non-HDL-C strata.
const martinFactors = [
  [50, 3.5, 3.4, 3.3, 3.3, 3.2, 3.1],
  [57, 4.0, 3.9, 3.7, 3.6, 3.6, 3.4],
  [62, 4.3, 4.1, 4.0, 3.9, 3.8, 3.6],
  [67, 4.5, 4.3, 4.1, 4.0, 3.9, 3.9],
  [72, 4.7, 4.4, 4.3, 4.2, 4.1, 3.9],
  [76, 4.8, 4.6, 4.4, 4.2, 4.2, 4.1],
  [80, 4.9, 4.6, 4.5, 4.3, 4.3, 4.2],
  [84, 5.0, 4.8, 4.6, 4.4, 4.3, 4.2],
  [88, 5.1, 4.8, 4.6, 4.5, 4.4, 4.3],
  [93, 5.2, 4.9, 4.7, 4.6, 4.4, 4.3],
  [97, 5.3, 5.0, 4.8, 4.7, 4.5, 4.4],
  [101, 5.4, 5.1, 4.8, 4.7, 4.5, 4.3],
  [106, 5.5, 5.2, 5.0, 4.7, 4.6, 4.5],
  [111, 5.6, 5.3, 5.0, 4.8, 4.6, 4.5],
  [116, 5.7, 5.4, 5.1, 4.9, 4.7, 4.5],
  [121, 5.8, 5.5, 5.2, 5.0, 4.8, 4.6],
  [127, 6.0, 5.5, 5.3, 5.0, 4.8, 4.6],
  [133, 6.1, 5.7, 5.3, 5.1, 4.9, 4.7],
  [139, 6.2, 5.8, 5.4, 5.2, 5.0, 4.7],
  [147, 6.3, 5.9, 5.6, 5.3, 5.0, 4.8],
  [155, 6.5, 6.0, 5.7, 5.4, 5.1, 4.8],
  [164, 6.7, 6.2, 5.8, 5.4, 5.2, 4.9],
  [174, 6.8, 6.3, 5.9, 5.5, 5.3, 5.0],
  [186, 7.0, 6.5, 6.0, 5.7, 5.4, 5.1],
  [202, 7.3, 6.7, 6.2, 5.8, 5.5, 5.2],
  [221, 7.6, 6.9, 6.4, 6.0, 5.6, 5.3],
  [248, 8.0, 7.2, 6.6, 6.2, 5.9, 5.4],
  [293, 8.5, 7.6, 7.0, 6.5, 6.1, 5.6],
  [400, 9.5, 8.3, 7.5, 7.0, 6.5, 5.9]
];
const nonHdlBands = [100, 130, 160, 190, 220, Infinity];
// Tolerance prevents floating-point noise after a unit conversion at exact cut-offs.
const lowerThan = (value, threshold) => value < threshold - 1e-10;

function martinLdl(v) {
  const {nonHdl, tg} = lipids(v);
  const tgBand = martinFactors.find(([max]) => lowerThan(tg, max));
  if (!tgBand || lowerThan(tg, 7)) {
    return result('Outside the triglyceride range', 'The original method is offered for triglycerides from 7 to below 400 mg/dL.', []);
  }
  const factor = tgBand[nonHdlBands.findIndex(max => lowerThan(nonHdl, max)) + 1];
  const vldl = tg / factor;
  const ldl = nonHdl - vldl;
  return result('Estimated LDL-C', 'The Martin-Hopkins method selects the triglyceride-to-VLDL-C factor for this lipid profile.', [
    metric('LDL-C in SI units', ldl < 0 ? 'Unavailable · negative estimate' : `${(ldl / cholesterolMgPerMmol).toFixed(2)} mmol/L`),
    metric('Non-HDL-C', ldlValue(nonHdl)),
    metric('Estimated VLDL-C', ldlValue(vldl)),
    metric('Selected triglyceride-to-VLDL-C factor', factor.toFixed(1))
  ], ldl < 0 ? {} : {score: ldl.toFixed(1), unit: 'mg/dL'});
}

function levothyroxine(v) {
  const kg = inSelectedUnit(v, 'weight', kgPerPound);
  const dose = 1.6 * kg;
  const detail = dose > 200
    ? 'Doses above 200 μg/day are seldom needed. Review the weight basis, indication, and monitored response before using this estimate.'
    : 'Use this estimate to inform clinician-directed dosing when full replacement is appropriate. Confirm dose strength and follow-up thyroid testing.';
  return result('Estimated full oral replacement dose', detail, [
    metric('Weight used', `${kg.toFixed(1)} kg`),
    metric('Dose factor', '1.6 μg/kg/day')
  ], {score: dose.toFixed(1), unit: 'μg/day (micrograms/day)'});
}

function oxygenPressures(v) {
  const fio2 = v.fio2_unit === 1 ? v.fio2 : v.fio2 / 100;
  const inspired = (pressure(v, 'baro') - 47) * fio2;
  return {fio2, inspired, arterial: pressure(v, 'pao2'), alveolar: inspired - pressure(v, 'paco2') / 0.8};
}

const dualPressure = value => `${value.toFixed(1)} mmHg · ${(value * kPaPerMmHg).toFixed(2)} kPa`;

function aaGradient(v) {
  const {fio2, arterial, alveolar} = oxygenPressures(v);
  const gradient = alveolar - arterial;
  const roomAir = Math.abs(fio2 - 0.21) < 0.000001;
  const expected = Number.isFinite(v.age) && roomAir ? v.age / 4 + 4 : null;
  const metrics = [
    metric('A-a O₂ gradient in SI units', `${(gradient * kPaPerMmHg).toFixed(2)} kPa`),
    metric('Estimated alveolar oxygen tension (PAO₂)', dualPressure(alveolar))
  ];
  if (expected != null) metrics.push(metric('Approximate upper reference on room air', dualPressure(expected)));
  const category = gradient < 0 ? 'Negative estimated gradient' :
    expected == null ? 'Estimated A-a O₂ gradient' :
    gradient > expected ? 'Above the room-air age reference' : 'Within the room-air age reference';
  const detail = gradient < 0 ? 'Review the arterial sample, FiO₂, barometric pressure, and respiratory quotient assumption.' :
    'The gradient reflects gas exchange. Interpret it with the inspired oxygen concentration and sampling conditions.';
  return result(category, detail, metrics, {score: gradient.toFixed(1), unit: 'mmHg'});
}

function lightsCriteria(v) {
  const serumProtein = inSelectedUnit(v, 'serum_protein', 0.1);
  const fluidProtein = inSelectedUnit(v, 'fluid_protein', 0.1);
  const serumLdh = inSelectedUnit(v, 'serum_ldh', 60);
  const fluidLdh = inSelectedUnit(v, 'fluid_ldh', 60);
  const ldhUln = inSelectedUnit(v, 'ldh_uln', 60);
  const proteinRatio = fluidProtein / serumProtein;
  const ldhRatio = fluidLdh / serumLdh;
  const ldhUlnRatio = fluidLdh / ldhUln;
  const checks = [
    ['Pleural-to-serum protein ratio >0.5', proteinRatio],
    ['Pleural-to-serum LDH ratio >0.6', ldhRatio],
    ['Pleural fluid LDH >two thirds of the serum reference limit', ldhUlnRatio]
  ];
  const cutoffs = [0.5, 0.6, 2 / 3];
  const metrics = checks.map(([label, value], index) =>
    metric(label, `${value.toFixed(3)} · ${lowerThan(cutoffs[index], value) ? 'Met' : 'Unmet'}`));
  const exudate = checks.some(([, value], index) => lowerThan(cutoffs[index], value));
  return result(exudate ? 'Exudate by Light’s criteria' : 'Transudate by Light’s criteria',
    'Any one criterion supports exudative classification. Interpret results alongside the likely cause and treatment history.', metrics);
}

export const labConversions = {
  'sampson-ldl-c': sampsonLdl,
  'martin-ldl-c': martinLdl,
  'weight-based-levothyroxine': levothyroxine,
  'aa-o2-gradient': aaGradient,
  'lights-criteria': lightsCriteria
};

export function validateLabConversions(slug, v) {
  if (slug === 'sampson-ldl-c' || slug === 'martin-ldl-c') {
    const {total, hdl, tg} = lipids(v);
    if (hdl >= total) return 'Enter total cholesterol above HDL-C after unit conversion.';
    if (slug === 'martin-ldl-c' && (lowerThan(tg, 7) || !lowerThan(tg, 400))) {
      return 'Use the original Martin-Hopkins equation for triglycerides from 7 to below 400 mg/dL (about 0.08 to below 4.52 mmol/L).';
    }
    if (slug === 'sampson-ldl-c' && lowerThan(800, tg)) {
      return 'These Sampson-NIH estimates are offered for triglycerides up to 800 mg/dL (about 9.03 mmol/L).';
    }
  }
  if (slug === 'weight-based-levothyroxine') {
    const kg = inSelectedUnit(v, 'weight', kgPerPound);
    if (kg < 20 || kg > 300) return 'Check the weight and selected unit. Enter a weight equivalent to 20 to 300 kg.';
  }
  if (slug === 'aa-o2-gradient') {
    const {fio2, inspired, arterial, alveolar} = oxygenPressures(v);
    const baro = pressure(v, 'baro');
    const paco2 = pressure(v, 'paco2');
    if (baro < 200 || baro > 1000 || paco2 > 200 || arterial > 800) {
      return 'Check the pressure values and whether each is entered in mmHg or kPa.';
    }
    if (fio2 < 0.21 || fio2 > 1) return 'Enter FiO₂ from 21% to 100% or 0.21 to 1.00 as a fraction.';
    if (alveolar <= 0 || arterial > inspired) return 'Check the measured gas tensions, FiO₂, and barometric pressure.';
  }
  return '';
}
