import {evaluatePvLoop} from './pv-loop.mjs';
import {renderPvLoop} from './pv-loop-chart.mjs';

const patientForm = document.getElementById('calculator-form');
const loopForm = document.getElementById('pv-loop-form');
const panel = document.getElementById('pv-loop-inputs');
const output = document.getElementById('pv-loop-output');
const error = document.getElementById('pv-loop-error');
const fields = [...loopForm.elements, patientForm.elements.sbp, patientForm.elements.dbp];

function update() {
  output.replaceChildren();
  output.hidden = true;
  error.textContent = '';
  if (fields.some(field => field.value === '' && !field.validity.badInput)) return;
  const invalid = fields.find(field => !field.validity.valid);
  if (invalid) {
    error.textContent = invalid.labels[0].textContent + '. ' + invalid.validationMessage;
    return;
  }
  const values = Object.fromEntries(fields.map(field => [field.name, field.valueAsNumber]));
  const result = evaluatePvLoop(values);
  if (result.loop) {
    output.append(renderPvLoop(result.loop));
    output.hidden = false;
  } else {
    error.textContent = result.error;
  }
}

for (const field of fields) field.addEventListener('input', update);
loopForm.addEventListener('submit', event => {
  event.preventDefault();
  update();
});
patientForm.addEventListener('reset', () => {
  loopForm.reset();
  requestAnimationFrame(update);
});
window.addEventListener('pageshow', update);
panel.hidden = false;
update();
