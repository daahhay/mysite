// Chen et al. JACC 2001. doi:10.1016/S0735-1097(01)01651-5, equations 2-3.
const chenCoefficients = [0.35695, -7.2266, 74.249, -307.39, 684.54, -856.92, 571.95, -159.1];

export function chenElastance({sbp, dbp, esv, strokeVolume, ejectionFraction, dopplerSV, pep, lvet, hr}) {
  if (![sbp, dbp, esv, strokeVolume, ejectionFraction, dopplerSV, pep, lvet]
    .every(value => Number.isFinite(value) && value > 0)) return null;
  if (dbp >= sbp || ejectionFraction >= 100) return null;

  const systolicPeriod = pep + lvet;
  // When heart rate is supplied, both intervals must fit within the same beat.
  if (!Number.isFinite(systolicPeriod) ||
    (hr != null && (!Number.isFinite(hr) || hr <= 0 || systolicPeriod >= 60000 / hr))) return null;

  const timing = pep / systolicPeriod;
  const meanNormalizedElastance = chenCoefficients.reduceRight((sum, coefficient) => sum * timing + coefficient, 0);
  const esp = 0.9 * sbp;
  const normalizedElastance = 0.0275 - 0.165 * (ejectionFraction / 100)
    + 0.3656 * (dbp / esp) + 0.515 * meanNormalizedElastance;
  if (normalizedElastance <= 0 || normalizedElastance >= 1) return null;

  const ees = (dbp - normalizedElastance * esp) / (dopplerSV * normalizedElastance);
  if (!Number.isFinite(ees) || ees <= 0) return null;

  const v0 = esv - esp / ees; // An extrapolated intercept may be negative.
  const dopplerEa = esp / dopplerSV;
  const eaToEes = dopplerEa / ees;
  const volumetricEaToEes = esp / strokeVolume / ees;
  if (![v0, dopplerEa, eaToEes, volumetricEaToEes].every(Number.isFinite)) return null;
  return {ees, v0, dopplerEa, eaToEes, volumetricEaToEes, timing, meanNormalizedElastance, normalizedElastance, systolicPeriod};
}

// Klotz et al. AJP Heart 2006. doi:10.1152/ajpheart.01240.2005, equations 5 and 8-11.
// The original V30 fit becomes unstable just above 28 mmHg
// (Lam et al. Circulation 2007, PMC2001291, Appendix).
export const KLOTZ_MAX_LVEDP = 28;

export function klotzEdpvr({edv, lvedp}) {
  if (!Number.isFinite(edv) || edv <= 0 ||
    !Number.isFinite(lvedp) || lvedp <= 0 || lvedp > KLOTZ_MAX_LVEDP) return null;

  const v0 = edv * (0.6 - 0.006 * lvedp);
  const v30 = v0 + (edv - v0) / (lvedp / 28.2) ** (1 / 2.79);
  const beta = Math.log(lvedp / 30) / Math.log(edv / v30);
  const alpha = 30 / v30 ** beta;
  if (![v30, alpha, beta].every(Number.isFinite) || v30 <= edv || beta <= 1 || alpha <= 0) return null;
  return {v0, v30, alpha, beta};
}

export function edpvrPressure({v30, beta}, volume) {
  // This scaled expression is numerically equivalent to alpha × volume^beta.
  return 30 * (volume / v30) ** beta;
}
