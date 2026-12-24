// Approximate step coordinates read from the published Kaplan–Meier curves.
// Each pair gives years since first SCAD and percent recurrence-free.
// The five-year points use the complements of the published group estimates.
const curves = {
  Low: [
    [0, 100], [.2, 99], [.3, 98.5], [.5, 98], [.6, 97.5], [1.2, 97],
    [1.8, 96.5], [2.5, 96], [2.8, 95.5], [3, 95], [3.1, 94.5], [3.5, 94],
    [3.6, 93.6], [5, 93.6], [5.9, 93], [6.1, 92], [6.3, 90], [6.8, 89],
    [7, 88], [7.3, 86.5], [7.9, 84.5], [8.9, 82.5], [10, 79.5], [12.6, 79.5]
  ],
  Medium: [
    [0, 100], [.2, 97.5], [.4, 96], [.5, 95.5], [.8, 95], [.9, 94.5], [1.2, 93.5],
    [1.7, 92.5], [1.8, 92], [2.1, 91.5], [2.2, 91], [2.4, 90.5], [2.7, 90],
    [3.7, 89.5], [4.1, 89], [4.3, 87.5], [5, 86.4], [5.3, 86], [5.4, 85.5],
    [5.8, 84.5], [6.4, 84], [6.6, 83], [6.9, 81.5], [7, 80.5], [7.2, 79],
    [7.5, 78], [7.6, 77], [8.1, 76], [8.4, 75], [8.5, 74.5], [9, 73.5],
    [9.3, 72.5], [9.6, 72], [9.8, 70.5], [10.4, 69.5], [12.6, 69.5]
  ],
  High: [
    [0, 100], [.1, 98.5], [.2, 96], [.4, 95], [.5, 94.5], [.8, 94], [1, 93.5],
    [1.2, 92.5], [1.5, 92], [1.6, 91], [1.9, 90.5], [2.1, 89.5], [2.2, 88.5],
    [2.4, 87], [2.5, 86], [2.8, 85.5], [3, 85], [3.2, 82.5], [3.4, 82],
    [3.6, 80.5], [3.8, 79.5], [4, 77.5], [4.2, 76], [4.8, 75.5], [5, 73.5],
    [5.4, 71.5], [5.6, 71], [5.9, 70.5], [6.8, 69.5], [7.1, 68.5],
    [7.3, 67.5], [7.4, 65.5], [7.5, 64], [7.8, 62.5], [8.4, 61.5],
    [8.5, 59.5], [8.8, 58], [9, 56.5], [9.3, 53.5], [9.5, 48.5],
    [9.7, 47], [10, 43.5], [10.1, 43], [10.5, 41.5], [10.7, 40],
    [11.4, 38], [11.5, 34.5], [11.7, 33], [12.6, 33]
  ]
};

function svgElement(parent, tag, attributes, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text) element.textContent = text;
  parent.append(element);
  return element;
}

export function renderMcrsCurves(parent, selectedGroup) {
  const figure = document.createElement('figure');
  figure.className = 'mcrs-chart';
  const svg = svgElement(figure, 'svg', {
    viewBox: '0 0 360 218',
    role: 'img',
    'aria-label': 'SCAD recurrence-free survival by risk group. ' + selectedGroup + ' risk highlighted.',
    'aria-describedby': 'mcrs-chart-caption'
  });
  const left = 60;
  const right = 349;
  const top = 14;
  const bottom = 168;
  const x = years => left + years / 13 * (right - left);
  const y = percent => bottom - percent / 100 * (bottom - top);

  for (const percent of [0, 25, 50, 75, 100]) {
    const height = y(percent);
    svgElement(svg, 'line', {class: 'mcrs-gridline', x1: left, y1: height, x2: right, y2: height});
    svgElement(svg, 'text', {x: left - 8, y: height + 4, 'text-anchor': 'end'}, String(percent));
  }
  for (const years of [0, 3, 6, 9, 12]) {
    const position = x(years);
    svgElement(svg, 'line', {class: 'mcrs-axis', x1: position, y1: bottom, x2: position, y2: bottom + 4});
    svgElement(svg, 'text', {x: position, y: bottom + 18, 'text-anchor': 'middle'}, String(years));
  }
  svgElement(svg, 'path', {class: 'mcrs-axis', fill: 'none', d: `M${left} ${top}V${bottom}H${right}`});
  svgElement(svg, 'text', {x: (left + right) / 2, y: 210, 'text-anchor': 'middle'}, 'Years since first SCAD');
  svgElement(svg, 'text', {transform: `translate(15 ${(top + bottom) / 2}) rotate(-90)`, 'text-anchor': 'middle'}, 'Recurrence-free (%)');

  const groups = Object.keys(curves);
  const plotOrder = [...groups.filter(group => group !== selectedGroup), selectedGroup];
  for (const group of plotOrder) {
    const [start, ...steps] = curves[group];
    const path = `M${x(start[0])} ${y(start[1])}` + steps
      .map(([years, percent]) => `H${x(years).toFixed(2)}V${y(percent).toFixed(2)}`)
      .join('');
    svgElement(svg, 'path', {
      class: 'mcrs-curve',
      'data-risk-group': group,
      'data-selected': String(group === selectedGroup),
      d: path,
      fill: 'none'
    });
  }

  const legend = document.createElement('ul');
  legend.className = 'mcrs-legend';
  for (const group of groups) {
    const item = document.createElement('li');
    item.dataset.riskGroup = group;
    item.dataset.selected = String(group === selectedGroup);
    item.textContent = group + (group === selectedGroup ? ' (selected)' : '');
    legend.append(item);
  }
  const caption = document.createElement('figcaption');
  caption.id = 'mcrs-chart-caption';
  caption.textContent = 'Approximate Kaplan–Meier curves from the Mayo Clinic registry.';
  figure.append(legend, caption);
  parent.append(figure);
}
