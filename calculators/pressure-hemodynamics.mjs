export function validatePressureHemodynamics(slug, values) {
  if (slug === 'mean-arterial-pressure' && values.sbp < values.dbp) {
    return 'Systolic blood pressure must be at least as high as diastolic blood pressure.';
  }
  if (slug === 'papi' && values.pasp < values.padp) {
    return 'Pulmonary artery systolic pressure must be at least as high as pulmonary artery diastolic pressure.';
  }
}

export const pressureHemodynamics = {
  'mean-arterial-pressure': ({sbp, dbp}) => ({
    score: ((sbp + 2 * dbp) / 3).toFixed(1),
    unit: 'mmHg',
    category: 'Estimated mean arterial pressure',
    detail: 'The calculation approximates time-averaged arterial pressure, which can differ from a measured waveform average.',
    rows: []
  }),
  papi: ({pasp, padp, rap}) => {
    const index = (pasp - padp) / rap;
    return {
      score: index.toFixed(2),
      category: 'Pulmonary artery pulsatility index',
      detail: 'Lower values are associated with right ventricular dysfunction in specific study populations. The cutoffs depend on the clinical setting.',
      metrics: [
        {label: 'Acute inferior MI study cutoff (≤0.90)', value: index <= 0.9 ? 'At or below' : 'Above'},
        {label: 'Pre-LVAD study cutoff (<1.85)', value: index < 1.85 ? 'Below' : 'At or above'}
      ],
      rows: []
    };
  },
  'diastolic-shock-index': ({hr, dbp}) => {
    const index = hr / dbp;
    const elevated = index >= 2;
    const rounded = index.toFixed(2);
    return {
      score: !elevated && rounded === '2.00' ? '<2.00' : rounded,
      category: elevated ? 'Elevated DSI (≥2.0)' : 'DSI below the study cutoff (<2.0)',
      detail: elevated
        ? 'This meets the high-DSI criterion in a study of vasopressor use in adults with hypotension and suspected infection. Interpret alongside lactate and clinical signs of hypoperfusion.'
        : 'This is below the study’s high-DSI cutoff. Septic shock is still possible. Interpret alongside lactate, blood pressure and the clinical course.',
      rows: []
    };
  }
};
