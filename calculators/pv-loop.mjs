export function evaluatePvLoop({edv, esv, lvedp, sbp, dbp}) {
  const values = [edv, esv, lvedp, sbp, dbp];
  if (values.some(value => value == null || value === '')) return {loop: null, error: ''};
  const invalid = error => ({loop: null, error});
  if (!values.every(Number.isFinite)) return invalid('Check the five measurements used for the loop.');
  if (edv <= 0 || esv <= 0 || edv <= esv) {
    return invalid('Both LV volumes must be positive, with end-diastolic volume greater than end-systolic volume.');
  }
  if (dbp <= 0 || sbp <= dbp) return invalid('Systolic pressure must exceed a positive diastolic pressure to draw the loop.');
  const esp = 0.9 * sbp;
  if (lvedp < 0 || lvedp >= Math.min(dbp, esp)) {
    return invalid('This model needs a nonnegative LV end-diastolic pressure below both diastolic cuff pressure and estimated LV end-systolic pressure.');
  }
  const strokeVolume = edv - esv;
  return {
    loop: {edv, esv, lvedp, sbp, dbp, esp, strokeVolume, ejectionFraction: strokeVolume / edv * 100},
    error: ''
  };
}
