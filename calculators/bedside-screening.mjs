function scoreCriteria(values, criteria, maximum, interpret) {
  const rows = criteria.map(([key, label]) => ({label, points: values[key]}));
  const score = rows.reduce((total, item) => total + item.points, 0);
  return {score, maximum, rows, ...interpret(score)};
}

const heavenCriteria = [
  ['hypoxemia', 'Hypoxemia'],
  ['size', 'Extremes of size'],
  ['anatomy', 'Anatomic challenge'],
  ['fluid', 'Airway fluid'],
  ['anemia', 'Exsanguination or anemia'],
  ['neck', 'Limited neck mobility']
];
const fourAtCriteria = [
  ['alertness', 'Alertness'],
  ['amt4', 'Orientation (AMT4)'],
  ['attention', 'Attention'],
  ['change', 'Acute change or fluctuation']
];

export const bedsideScreening = {
  'heaven-criteria': input => scoreCriteria(input, heavenCriteria, 6, count => ({
    category: count ? `${count} airway risk ${count === 1 ? 'factor' : 'factors'} identified` : 'No HEAVEN criteria identified',
    detail: count
      ? 'A greater count was associated with a more difficult view and lower first-attempt success in emergency intubation cohorts. Consider the specific factors present when preparing the airway plan.'
      : 'A count of zero does not rule out a difficult airway. Use the full airway assessment.'
  })),
  '4at-delirium': input => scoreCriteria(input, fourAtCriteria, 12, points => {
    if (points >= 4) return {
      category: 'Possible delirium',
      detail: 'Possible delirium, with or without cognitive impairment. Follow up with a clinical assessment.'
    };
    if (points >= 1) return {
      category: 'Possible cognitive impairment',
      detail: 'Assess further if there is clinical concern about cognition or delirium.'
    };
    return {
      category: 'Delirium or severe cognitive impairment is unlikely',
      detail: 'A score of zero can miss delirium when information about acute changes is incomplete.'
    };
  })
};
