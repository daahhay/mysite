const csvCell = value => '"' + String(value).replaceAll('"', '""') + '"';

export function analysisCsv({mode, rows, notes}) {
  const lines = [
    ['Analysis', mode],
    ['Parameter', 'Value', 'Unit', 'Status', 'Method'],
    ...rows.map(({label, value, unit, status, method}) => [label, value, unit, status, method]),
    ...notes.map(note => ['Note', note])
  ];
  return '\ufeff' + lines.map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function analysisText({mode, rows, notes}) {
  return [
    'LV Pressure-Volume Analysis | ' + mode, '',
    ...rows.map(({label, value, unit, status, method}) =>
      `${label} - ${Number(value.toPrecision(6))}${unit ? ' ' + unit : ''} (${status}. ${method})`),
    '', ...notes
  ].join('\n');
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), {href: url, download: filename});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function svgAsset(svg, analysis) {
  const copy = svg.cloneNode(true);
  const {width, height} = svg.viewBox.baseVal;
  copy.setAttribute('width', width);
  copy.setAttribute('height', height);
  copy.removeAttribute('tabindex');
  for (const node of copy.querySelectorAll('[tabindex]')) node.removeAttribute('tabindex');
  const methods = document.createElementNS('http://www.w3.org/2000/svg', 'metadata');
  methods.textContent = analysisText(analysis);
  copy.append(methods);
  return new Blob([new XMLSerializer().serializeToString(copy)], {type: 'image/svg+xml;charset=utf-8'});
}

async function pngAsset(svg, blob, summary) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const {width, height} = svg.viewBox.baseVal;
    const scale = 4;
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    const context = canvas.getContext('2d');
    const wrap = (line, maxWidth) => {
      let current = '';
      const lines = [];
      for (const word of line.split(' ')) {
        const candidate = current ? current + ' ' + word : word;
        if (current && context.measureText(candidate).width > maxWidth) {
          lines.push(current);
          current = word;
        } else current = candidate;
      }
      return [...lines, current];
    };
    context.font = '12px Arial';
    const lines = summary.split('\n').flatMap(line => wrap(line, width - 40));
    canvas.height = (height + 30 + lines.length * 17) * scale;
    context.scale(scale, scale);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
    context.drawImage(image, 0, 0, width, height);
    context.font = '12px Arial';
    context.fillStyle = '#243f34';
    lines.forEach((line, index) => context.fillText(line, 20, height + 16 + index * 17));
    return await new Promise((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('PNG conversion failed.')), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportPvAnalysis(format, analysis, svg) {
  const filename = analysis.mode === 'Educational simulation' ? 'lv-pv-simulation' : 'lv-pv-analysis';
  if (format === 'copy') return navigator.clipboard.writeText(analysisText(analysis));
  if (format === 'print') return window.print();
  if (format === 'csv') return download(new Blob([analysisCsv(analysis)], {type: 'text/csv;charset=utf-8'}), filename + '.csv');
  const asset = svgAsset(svg, analysis);
  if (format === 'svg') return download(asset, filename + '.svg');
  if (format === 'png') return download(await pngAsset(svg, asset, analysisText(analysis)), filename + '.png');
}
