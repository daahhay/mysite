const svgNS = 'http://www.w3.org/2000/svg';
const format = new Intl.NumberFormat('en', {maximumFractionDigits: 2});
let chartCount = 0;

function svgElement(parent, tag, attributes = {}, text) {
  const element = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function axisStep(target) {
  const power = 10 ** Math.floor(Math.log10(target));
  return power * [1, 2, 2.5, 5, 10].find(step => step * power >= target);
}

export function getPvPlotDomain(loop, reference) {
  const low = Math.min(loop.esv, reference?.esv ?? loop.esv);
  const high = Math.max(loop.edv, reference?.edv ?? loop.edv);
  const padding = Math.max((high - low) * 0.13, high * 0.025, 3);
  const volumeStep = axisStep((high - low + 2 * padding) / 5);
  const pressure = Math.max(loop.sbp, reference?.sbp ?? loop.sbp);
  const pressureStep = axisStep(pressure / 4.5);
  return {
    volumeMin: Math.max(0, Math.floor((low - padding) / volumeStep) * volumeStep),
    volumeMax: Math.ceil((high + padding) / volumeStep) * volumeStep,
    volumeStep,
    pressureMax: Math.ceil(pressure * 1.14 / pressureStep) * pressureStep,
    pressureStep
  };
}

function valveEvents({esv, edv, esp, dbp, lvedp, mvoPressure}) {
  return [
    {code: 'MVO', label: 'Mitral valve opening', volume: esv, pressure: mvoPressure ?? lvedp * 0.35},
    {code: 'MVC', label: 'Mitral valve closure', volume: edv, pressure: lvedp},
    {code: 'AVO', label: 'Aortic valve opening', volume: edv, pressure: dbp},
    {code: 'AVC', label: 'Aortic valve closure', volume: esv, pressure: esp}
  ];
}

function loopPhases(loop, events = valveEvents(loop)) {
  const [mvo, mvc, avo, avc] = events.map(({volume, pressure}) => [volume, pressure]);
  const {edv, esv, lvedp, sbp, dbp, esp} = loop;
  const sv = edv - esv;
  const peak = [edv - 0.46 * sv, sbp];
  return [
    {label: 'Ventricular filling', between: 'MVO → MVC', curves: [[
      mvo, [esv + 0.48 * sv, mvo[1]], [edv - 0.2 * sv, mvo[1] + 0.24 * (lvedp - mvo[1])], mvc
    ]]},
    {label: 'Isovolumetric contraction', between: 'MVC → AVO', curves: [[mvc, avo]]},
    {label: 'Ventricular ejection', between: 'AVO → AVC', curves: [
      [avo, [edv - 0.08 * sv, dbp], [edv - 0.24 * sv, sbp], peak],
      [peak, [esv + 0.31 * sv, sbp], [esv + 0.08 * sv, esp], avc]
    ]},
    {label: 'Isovolumetric relaxation', between: 'AVC → MVO', curves: [[avc, mvo]]}
  ];
}

function curvePoint(points, t) {
  const s = 1 - t;
  const weights = points.length === 2 ? [s, t] : [s ** 3, 3 * s ** 2 * t, 3 * s * t ** 2, t ** 3];
  return [0, 1].map(axis => points.reduce((sum, point, index) => sum + weights[index] * point[axis], 0));
}

export function samplePvLoop(loop, samplesPerCurve = 24) {
  const curves = loopPhases(loop).flatMap(({curves}) => curves);
  return [
    {volume: curves[0][0][0], pressure: curves[0][0][1]},
    ...curves.flatMap(points => Array.from({length: samplesPerCurve}, (_, index) => {
      const [volume, pressure] = curvePoint(points, (index + 1) / samplesPerCurve);
      return {volume, pressure};
    }))
  ];
}

const SVG_STYLES = `
  .pv-paper { fill: #fffef9 }
  .pv-grid { stroke: #dbe4de }
  .pv-axis { stroke: #6e857a }
  .pv-svg-text { fill: #243f34 }
  .pv-schematic { stroke: #087b77; fill: #087b77 }
  .pv-espvr { stroke: #a83f4c }
  .pv-edpvr { stroke: #2265a9 }
  .pv-ea { stroke: #78539c }
  .pv-reference { stroke: #747a7c }
  .pv-valve-dot { fill: #fffef9; stroke: #087b77 }
  .pv-target { cursor: pointer }
  .pv-active .pv-valve-dot { fill: #087b77 }
  .pv-phase-highlight { stroke: #087b77; opacity: 0; pointer-events: none }
  .pv-active .pv-phase-highlight { opacity: 1 }
  .pv-valve-label { paint-order: stroke; stroke: #fffef9; stroke-width: 4; stroke-linejoin: round }
  @media (prefers-color-scheme: dark) {
    .pv-paper { fill: #1b2925 }
    .pv-grid { stroke: #3b514a }
    .pv-axis { stroke: #92aa9f }
    .pv-svg-text { fill: #edf4ed }
    .pv-schematic { stroke: #67d4c7; fill: #67d4c7 }
    .pv-espvr { stroke: #fa9aa6 }
    .pv-edpvr { stroke: #8ebaff }
    .pv-ea { stroke: #cca9f1 }
    .pv-reference { stroke: #b4c1bd }
    .pv-valve-dot { fill: #1b2925; stroke: #67d4c7 }
    .pv-active .pv-valve-dot { fill: #67d4c7 }
    .pv-phase-highlight { stroke: #67d4c7 }
    .pv-valve-label { stroke: #1b2925 }
  }
`;

export function renderPvLoop(loop, {espvr, edpvr, reference, simulation = false, lvedpSource} = {}) {
  const figure = document.createElement('figure');
  figure.className = 'pv-loop-chart';
  const title = simulation ? 'Illustrative LV pressure-volume loop' : 'Estimated LV pressure-volume loop';
  const id = 'pv-plot-' + ++chartCount;
  const svg = svgElement(figure, 'svg', {
    viewBox: '0 0 536 414', role: 'img', 'aria-labelledby': id + '-title ' + id + '-desc',
    'font-family': 'Arial, sans-serif', 'font-size': 15
  });
  svgElement(svg, 'title', {id: id + '-title'}, title);
  svgElement(svg, 'desc', {id: id + '-desc'},
    'Counterclockwise loop of ventricular filling, isovolumetric contraction, ventricular ejection and isovolumetric relaxation. Volume in mL and pressure in mmHg.');
  svgElement(svg, 'metadata', {}, JSON.stringify({
    status: simulation ? 'Educational simulation' : 'Model-based schematic',
    units: {volume: 'mL', pressure: 'mmHg', elastance: 'mmHg/mL'},
    edv: loop.edv, esv: loop.esv, lvedp: loop.lvedp, esp: loop.esp, sbp: loop.sbp, dbp: loop.dbp,
    lvedpSource: lvedpSource ?? (simulation ? 'Simulated' : 'Entered LVEDP'),
    estimatedFrom: simulation ? 'Illustrative model' : 'Cuff systolic and diastolic pressure',
    assumptions: 'Schematic connecting curves; no invasive pressure waveform or stroke-work measurement.',
    relationships: {
      ea: loop.esp / (loop.edv - loop.esv),
      ...(espvr && {espvr: {ees: espvr.ees, v0: espvr.v0}}),
      ...(edpvr && {edpvr: edpvr.method ?? 'Single-beat EDPVR estimate'}),
      ...(reference && {reference: 'Illustrative normal LV function'})
    }
  }));
  svgElement(svg, 'style', {}, SVG_STYLES);
  svgElement(svg, 'rect', {width: 536, height: 414, rx: 12, class: 'pv-paper'});
  const left = 63, right = 499, top = 56, bottom = 271;
  const {volumeMin, volumeMax, volumeStep, pressureMax, pressureStep} = getPvPlotDomain(loop, reference);
  const x = volume => left + (volume - volumeMin) / (volumeMax - volumeMin) * (right - left);
  const y = pressure => bottom - pressure / pressureMax * (bottom - top);
  const xy = ([volume, pressure]) => x(volume).toFixed(2) + ' ' + y(pressure).toFixed(2);
  const pathOf = curves => curves.map((points, index) => {
    const move = index ? '' : 'M ' + xy(points[0]) + ' ';
    return move + (points.length === 2 ? 'L ' : 'C ') + points.slice(1).map(xy).join(' ');
  }).join(' ');
  const lines = (parent, a, b, attrs) => svgElement(parent, 'line', {
    x1: x(a[0]), y1: y(a[1]), x2: x(b[0]), y2: y(b[1]), ...attrs
  });
  const label = (parent, value, x, y, attrs) =>
    svgElement(parent, 'text', {x, y, class: 'pv-svg-text', ...attrs}, value);

  label(svg, title, left, 25, {'font-size': 18, 'font-weight': 600});
  label(svg, 'LV pressure (mmHg)', left, 46, {'font-size': 13});
  label(svg, 'LV volume (mL)', (left + right) / 2, 317, {'text-anchor': 'middle'});
  for (let tick = 0; tick <= Math.round(pressureMax / pressureStep); tick++) {
    const pressure = tick * pressureStep;
    lines(svg, [volumeMin, pressure], [volumeMax, pressure], {class: 'pv-grid'});
    label(svg, format.format(pressure), left - 9, y(pressure) + 5, {'text-anchor': 'end'});
  }
  const ticks = Math.round((volumeMax - volumeMin) / volumeStep);
  for (let tick = 0; tick <= ticks; tick++) {
    const volume = volumeMin + tick * volumeStep;
    lines(svg, [volume, 0], [volume, pressureMax], {class: 'pv-grid'});
    label(svg, format.format(volume), x(volume), bottom + 23, {'text-anchor': 'middle'});
  }
  svgElement(svg, 'path', {d: `M ${left} ${top} V ${bottom} H ${right}`, fill: 'none', class: 'pv-axis'});

  const defs = svgElement(svg, 'defs');
  const clip = svgElement(defs, 'clipPath', {id: id + '-clip'});
  svgElement(clip, 'rect', {x: left, y: top, width: right - left, height: bottom - top});
  const plot = svgElement(svg, 'g', {'clip-path': `url(#${id}-clip)`});
  const events = valveEvents(loop);
  const phases = loopPhases(loop, events);
  const contour = pathOf(phases.flatMap(phase => phase.curves));
  const esPoint = [loop.esv, loop.esp];
  const dashAttrs = (series, dash) => ({
    class: 'pv-' + series, 'data-pv-series': series, 'stroke-width': 2.2,
    'stroke-dasharray': dash, 'stroke-linecap': 'round', fill: 'none'
  });
  const keys = [['schematic', 'PV loop']];
  if (reference) {
    svgElement(plot, 'path', {
      d: pathOf(loopPhases(reference).flatMap(phase => phase.curves)) + ' Z',
      ...dashAttrs('reference', '7 6')
    });
    keys.push(['reference', 'Normal reference', '7 6']);
  }
  svgElement(plot, 'path', {
    d: contour + ' Z', class: 'pv-schematic', 'data-pv-series': 'schematic',
    'stroke-width': 3, 'stroke-linejoin': 'round', 'fill-opacity': 0.12
  });
  lines(plot, esPoint, [loop.edv, 0], dashAttrs('ea', '6 4'));
  keys.push(['ea', 'Arterial elastance (Ea)', '6 4']);
  if (espvr) {
    const start = Math.max(volumeMin, espvr.v0);
    const finish = Math.min(volumeMax, espvr.v0 + pressureMax / espvr.ees);
    if (finish > start) {
      lines(plot, [start, espvr.ees * (start - espvr.v0)], [finish, espvr.ees * (finish - espvr.v0)], dashAttrs('espvr', '10 5'));
      keys.push(['espvr', 'ESPVR', '10 5']);
    }
  }
  if (edpvr) {
    const start = Math.max(volumeMin, edpvr.v0);
    const finish = Math.min(volumeMax, edpvr.maxVolume ?? volumeMax);
    if (start < finish) {
      const volumes = [
        ...Array.from({length: 61}, (_, index) => start + (finish - start) * index / 60),
        loop.edv
      ].sort((a, b) => a - b);
      const points = volumes.map(volume => [volume, edpvr.pressureAt(volume)]).filter(([, pressure]) => Number.isFinite(pressure));
      if (points.length >= 2) {
        svgElement(plot, 'path', {
          d: 'M ' + points.map(xy).join(' L '),
          ...dashAttrs('edpvr', '4 4')
        });
        keys.push(['edpvr', 'EDPVR', '4 4']);
      }
    }
  }
  // Redraw the contour edge above relationship curves so the cardiac cycle remains legible at crossings.
  svgElement(plot, 'path', {
    d: contour, class: 'pv-schematic', 'fill-opacity': 0, 'stroke-width': 2.5, 'pointer-events': 'none'
  });
  for (const [index, [series, value, dash]] of keys.entries()) {
    const keyX = index % 2 ? 276 : left;
    const keyY = 339 + Math.floor(index / 2) * 17;
    svgElement(svg, 'line', {
      x1: keyX, y1: keyY, x2: keyX + 24, y2: keyY,
      class: 'pv-' + series, 'stroke-width': 2.5, 'stroke-dasharray': dash ?? 'none'
    });
    label(svg, value, keyX + 31, keyY + 4, {'font-size': 13});
  }
  label(svg, simulation ? 'Educational simulation' : 'Schematic from volume landmarks and cuff pressure',
    left, 399, {'font-size': 13});

  const controls = document.createElement('figcaption');
  controls.className = 'pv-chart-interaction';
  figure.append(controls);
  const tooltip = document.createElement('p');
  tooltip.className = 'pv-chart-tooltip';
  tooltip.setAttribute('role', 'status');
  controls.append(tooltip);
  let pinned;
  let active;
  function show(target) {
    active?.marker.classList.remove('pv-active');
    active = target;
    active?.marker.classList.add('pv-active');
    tooltip.textContent = target?.text ?? 'Explore a phase or valve event to see its details.';
  }
  function addTarget(collection, marker, name, text) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.setAttribute('aria-pressed', 'false');
    collection.append(button);
    const target = {button, marker, text};
    for (const element of [button, marker]) {
      element.addEventListener('pointerenter', () => show(target));
      element.addEventListener('pointerleave', () => show(pinned));
      element.addEventListener('click', () => {
        pinned?.button.setAttribute('aria-pressed', 'false');
        pinned = pinned === target ? undefined : target;
        pinned?.button.setAttribute('aria-pressed', 'true');
        show(pinned);
      });
    }
    button.addEventListener('focus', () => show(target));
    button.addEventListener('blur', () => show(pinned));
    button.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        pinned?.button.setAttribute('aria-pressed', 'false');
        pinned = undefined;
        show();
      }
    });
    svgElement(marker, 'title', {}, text);
  }
  function controlGroup(name) {
    const group = document.createElement('div');
    group.className = 'pv-chart-point-buttons';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', name);
    controls.append(group);
    return group;
  }
  const phaseButtons = controlGroup('Cardiac cycle phases');
  for (const phase of phases) {
    const phasePlot = svgElement(plot, 'g', {class: 'pv-target'});
    const phasePath = pathOf(phase.curves);
    svgElement(phasePlot, 'path', {
      d: phasePath, fill: 'none', stroke: 'transparent', 'stroke-width': 16
    });
    svgElement(phasePlot, 'path', {
      d: phasePath, fill: 'none', class: 'pv-phase-highlight', 'stroke-width': 5
    });
    const firstCurve = phase.curves[0];
    const start = curvePoint(firstCurve, 0.46);
    const end = curvePoint(firstCurve, 0.54);
    const mid = curvePoint(firstCurve, 0.5);
    const dx = x(end[0]) - x(start[0]);
    const dy = y(end[1]) - y(start[1]);
    if (Math.hypot(dx, dy) >= 1.2) {
      const degrees = Math.atan2(dy, dx) * 180 / Math.PI;
      svgElement(phasePlot, 'path', {
        d: 'M -5 -5 L 0 0 L -5 5', transform: `translate(${xy(mid)}) rotate(${degrees})`,
        class: 'pv-schematic', 'fill-opacity': 0, 'stroke-width': 2.5, 'stroke-linecap': 'round',
        'stroke-linejoin': 'round', 'pointer-events': 'none'
      });
    }
    addTarget(phaseButtons, phasePlot, phase.label, phase.label + ' · ' + phase.between);
  }
  const eventButtons = controlGroup('Estimated valve events');
  const pressureSources = [
    'illustrative opening pressure',
    lvedpSource ?? (simulation ? 'simulated end-diastolic pressure' : 'entered LVEDP'),
    simulation ? 'simulated opening pressure' : 'approximated from diastolic cuff pressure',
    simulation ? 'simulated end-systolic pressure' : 'estimated as 0.9 × systolic cuff pressure'
  ];
  for (const [index, event] of events.entries()) {
    const rightSide = index === 1 || index === 2;
    const valvePlot = svgElement(svg, 'g', {class: 'pv-target'});
    const cx = x(event.volume), cy = y(event.pressure);
    svgElement(valvePlot, 'circle', {cx, cy, r: 11, fill: 'transparent'});
    svgElement(valvePlot, 'circle', {cx, cy, r: 4.6, class: 'pv-valve-dot', 'stroke-width': 2});
    // Offset high and low valve labels in opposite directions so adjacent events stay legible.
    const upperEvent = index >= 2;
    const anchor = rightSide ? 'start' : 'end';
    label(valvePlot, event.code, cx + (rightSide ? 8 : -8), cy + (upperEvent ? -7 : 15), {
      'text-anchor': anchor, 'font-size': 13, 'font-weight': 600, class: 'pv-svg-text pv-valve-label'
    });
    addTarget(eventButtons, valvePlot, event.code,
      event.label + ' · ' + format.format(event.volume) + ' mL · ' +
      format.format(event.pressure) + ' mmHg (' + pressureSources[index] + ').');
  }
  show();
  return figure;
}
