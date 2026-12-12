const svgNS = 'http://www.w3.org/2000/svg';
const format = new Intl.NumberFormat('en', {maximumFractionDigits: 2});

function svgElement(parent, tag, attributes, text) {
  const element = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function axisStep(range) {
  const target = range / 4;
  const scale = 10 ** Math.floor(Math.log10(target));
  return scale * [1, 2, 5, 10].find(step => step * scale >= target);
}

export function renderPvLoop({edv, esv, lvedp, sbp, dbp, esp, strokeVolume, ejectionFraction}) {
  const figure = document.createElement('figure');
  figure.className = 'pv-loop-chart result-metric-group';
  const heading = document.createElement('h3');
  heading.textContent = 'Estimated LV pressure–volume loop';
  figure.append(heading);

  const svg = svgElement(figure, 'svg', {
    viewBox: '0 0 360 248', role: 'img', 'aria-label': 'Left ventricular pressure plotted against volume through one cardiac cycle',
    fill: 'currentColor', 'font-family': 'Arial, sans-serif', 'font-size': 13
  });
  svgElement(svg, 'desc', {}, 'The loop runs counterclockwise through filling, isovolumic contraction, ejection and isovolumic relaxation. The volume and pressure values are listed below.');

  const left = 44, right = 341, top = 33, bottom = 196;
  const volumePadding = Math.max(strokeVolume * 0.12, 2);
  const xStep = axisStep(strokeVolume + 2 * volumePadding);
  const xMin = Math.max(0, Math.floor((esv - volumePadding) / xStep) * xStep);
  const xMax = Math.ceil((edv + volumePadding) / xStep) * xStep;
  const yStep = axisStep(sbp);
  const yMax = Math.ceil(sbp / yStep) * yStep;
  const x = volume => left + (volume - xMin) / (xMax - xMin) * (right - left);
  const y = pressure => bottom - pressure / yMax * (bottom - top);

  svgElement(svg, 'text', {x: left, y: 17}, 'LV pressure (mmHg)');
  svgElement(svg, 'text', {x: (left + right) / 2, y: 242, 'text-anchor': 'middle'}, 'LV volume (mL)');
  for (let p = 0; p <= yMax; p += yStep) {
    svgElement(svg, 'line', {x1: left, x2: right, y1: y(p), y2: y(p), stroke: 'currentColor', opacity: 0.15});
    svgElement(svg, 'text', {x: left - 6, y: y(p) + 4, 'text-anchor': 'end'}, format.format(p));
  }
  for (let v = xMin; v <= xMax; v += xStep) {
    svgElement(svg, 'line', {x1: x(v), x2: x(v), y1: bottom, y2: bottom + 4, stroke: 'currentColor'});
    svgElement(svg, 'text', {x: x(v), y: bottom + 20, 'text-anchor': 'middle'}, format.format(v));
  }
  svgElement(svg, 'path', {d: `M ${left} ${top} V ${bottom} H ${right}`, fill: 'none', stroke: 'currentColor'});

  const ed = x(edv), es = x(esv), width = ed - es;
  const peakX = ed - 0.45 * width;
  // The filling limb is illustrative. Only its end-diastolic point is supplied.
  const fillingStart = y(0.35 * lvedp);
  const cycle = [
    `M ${ed} ${y(lvedp)} V ${y(dbp)}`,
    `C ${ed - width * 0.08} ${y(dbp)} ${ed - width * 0.22} ${y(sbp)} ${peakX} ${y(sbp)}`,
    `C ${es + width * 0.33} ${y(sbp)} ${es + width * 0.08} ${y(esp)} ${es} ${y(esp)}`,
    `V ${fillingStart} C ${es + width * 0.5} ${fillingStart} ${ed - width * 0.18} ${fillingStart} ${ed} ${y(lvedp)} Z`
  ];
  svgElement(svg, 'path', {d: cycle.join(' '), 'fill-opacity': 0.07, stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linejoin': 'round'});
  // In narrow loops use the relaxation limb for the direction marker.
  const direction = width >= 22
    ? `M ${peakX + 5} ${y(sbp) - 4} l -6 4 6 4`
    : `M ${es - 4} ${(y(esp) + fillingStart) / 2 - 5} l 4 6 4 -6`;
  svgElement(svg, 'path', {d: direction, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linejoin': 'round'});
  for (const [cx, cy] of [[ed, y(lvedp)], [es, y(esp)]]) svgElement(svg, 'circle', {cx, cy, r: 3.5});

  const caption = document.createElement('figcaption');
  figure.append(caption);
  for (const [label, value] of [
    ['End diastole (volume · LVEDP)', `${format.format(edv)} mL · ${format.format(lvedp)} mmHg`],
    ['End systole (volume · est. pressure)', `${format.format(esv)} mL · ${format.format(esp)} mmHg`],
    ['Volumetric stroke volume', `${format.format(strokeVolume)} mL`],
    ['Volumetric ejection fraction', `${format.format(ejectionFraction)}%`]
  ]) {
    const row = document.createElement('div');
    row.className = 'breakdown-row result-metric';
    const name = document.createElement('span');
    name.textContent = label;
    const number = document.createElement('strong');
    number.textContent = value;
    row.append(name, number);
    caption.append(row);
  }
  const explanation = document.createElement('p');
  explanation.className = 'field-help';
  explanation.textContent = `The dots mark end diastole and end systole. Cuff pressures approximate LV pressure at aortic opening (${format.format(dbp)} mmHg) and at peak ejection (${format.format(sbp)} mmHg). End-systolic pressure is estimated as 90% of systolic pressure. The connecting curves illustrate the cardiac cycle. Significant valve regurgitation or outflow obstruction limits this model.`;
  caption.append(explanation);
  return figure;
}
