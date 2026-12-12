export const simulationControls = [
  {key: 'preload', label: 'Preload (LVEDV)', min: 70, max: 180, step: 1, unit: 'mL'},
  {key: 'afterload', label: 'Afterload (Ea)', min: 0.8, max: 2.6, step: 0.05, unit: 'mmHg/mL'},
  {key: 'contractility', label: 'Contractility (Ees)', min: 0.8, max: 4.8, step: 0.1, unit: 'mmHg/mL'},
  {key: 'compliance', label: 'LV compliance at 120 mL', min: 2.4, max: 10, step: 0.1, unit: 'mL/mmHg'},
  {key: 'hr', label: 'Heart rate', min: 40, max: 150, step: 1, unit: 'beats/min'}
];

const normal = {label: 'Normal LV function', preload: 125, afterload: 1.45, contractility: 2.5, compliance: 3.8, hr: 75};

export const simulationPresets = {
  normal,
  hfref: {...normal, label: 'HFrEF', preload: 165, afterload: 1.6, contractility: 0.9, compliance: 6, hr: 85},
  hfpef: {...normal, label: 'HFpEF', preload: 124, afterload: 1.8, contractility: 3.3, compliance: 2.4},
  'increased-afterload': {...normal, label: 'Increased afterload', afterload: 2.4},
  hypovolemia: {...normal, label: 'Hypovolemia', preload: 83, hr: 92},
  'increased-contractility': {...normal, label: 'Increased contractility', contractility: 4},
  'reduced-compliance': {...normal, label: 'Reduced ventricular compliance', compliance: 2.4}
};

export function simulatePvLoop(params) {
  const valid = simulationControls.every(({key, min, max}) => {
    const value = params?.[key];
    return Number.isFinite(value) && value >= min && value <= max;
  });
  if (!valid) return null;

  const {preload: edv, afterload: ea, contractility: ees, compliance, hr} = params;
  // Educational assumptions. V0 and the passive curve are fixed model choices.
  const v0 = 10;
  const referenceVolume = 120;
  const pressureAt = volume => Math.max(0, volume - v0) ** 3 /
    (3 * compliance * (referenceVolume - v0) ** 2);

  // The end-systolic point lies at the intersection of ESPVR and the arterial load line.
  const strokeVolume = ees * (edv - v0) / (ea + ees);
  const esv = edv - strokeVolume;
  const esp = ea * strokeVolume;
  const lvedp = pressureAt(edv);
  const mvoPressure = pressureAt(esv);
  // These model landmarks shape the schematic valve-opening pressure and ejection peak.
  const sbp = esp / 0.9;
  const dbp = 0.7 * esp + 0.3 * lvedp;

  return {
    loop: {edv, esv, lvedp, sbp, dbp, esp, strokeVolume, ejectionFraction: 100 * strokeVolume / edv, mvoPressure},
    espvr: {ees, v0},
    edpvr: {v0, pressureAt},
    ea,
    cardiacOutput: strokeVolume * hr / 1000
  };
}
