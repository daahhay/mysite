import {lvotFlow, mitralFilling} from './echo-hemodynamics.mjs?v=pv-analysis-2';

const positive = value => Number.isFinite(value) && value > 0;
const supplied = value => value != null && value !== '';

export function evaluatePvLoop({edv, esv, lvedp, sbp, dbp, hr, bsa, lvot_d, lvot_vti, e_lat, e_sep, e_vel}) {
  if (!supplied(edv) || !supplied(esv)) return {basic: null, loop: null, error: ''};
  if (!positive(edv) || !positive(esv) || esv >= edv) {
    return {basic: null, loop: null, error: 'Enter positive LV volumes, with end-diastolic volume greater than end-systolic volume.'};
  }

  const strokeVolume = edv - esv;
  const ejectionFraction = strokeVolume / edv * 100;
  const hasBP = positive(sbp) && (!supplied(dbp) || (positive(dbp) && dbp < sbp));
  const esp = hasBP ? 0.9 * sbp : null;
  const cardiacOutput = positive(hr) ? strokeVolume * hr / 1000 : null;
  const indexed = positive(bsa);
  const dopplerSV = positive(lvot_d) && positive(lvot_vti)
    ? lvotFlow({lvot_d, lvot_vti, hr}).strokeVolume : null;
  const filling = [e_lat, e_sep, e_vel].every(positive) ? mitralFilling({e_lat, e_sep, e_vel}) : null;
  const basic = {
    edv, esv, strokeVolume, ejectionFraction, esp,
    ea: esp === null ? null : esp / strokeVolume,
    lvedp: Number.isFinite(lvedp) && lvedp >= 0 ? lvedp : null,
    cardiacOutput,
    cardiacIndex: indexed && cardiacOutput !== null ? cardiacOutput / bsa : null,
    edvi: indexed ? edv / bsa : null,
    esvi: indexed ? esv / bsa : null,
    svi: indexed ? strokeVolume / bsa : null,
    dopplerSV,
    strokeVolumeDifference: dopplerSV === null ? null : strokeVolume - dopplerSV,
    averageRatio: filling?.averageRatio ?? null,
    pcwp: filling?.pcwp ?? null
  };

  let error = '';
  if ((supplied(sbp) || supplied(dbp)) && !hasBP && (supplied(sbp) || !positive(dbp))) {
    error = 'For pressure-dependent results, enter positive cuff pressures with systolic pressure above diastolic pressure.';
  } else if (supplied(lvedp) && (basic.lvedp === null ||
      (esp !== null && positive(dbp) && lvedp >= Math.min(dbp, esp)))) {
    error = 'To draw a four-phase loop, LVEDP must be nonnegative and below both diastolic cuff pressure and estimated end-systolic pressure.';
  }
  const loop = !error && esp !== null && positive(dbp) && basic.lvedp !== null
    ? {edv, esv, lvedp, sbp, dbp, esp, strokeVolume, ejectionFraction} : null;
  return {basic, loop, error};
}
