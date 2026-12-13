import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bedsideScreening} from '../calculators/bedside-screening.mjs';

const definitions = JSON.parse(readFileSync(new URL('../calculators/bedside-screening.json', import.meta.url)));
for (const [index, definition] of definitions.entries()) {
  const {slug, fields} = definition;
  const choices = fields.reduce((prior, {id, options}) =>
    prior.flatMap(input => options.map(option => ({...input, [id]: option.value}))), [{}]);
  for (const values of choices) {
    const result = bedsideScreening[slug](values);
    const expected = Object.values(values).reduce((total, value) => total + value, 0);
    assert.equal(result.score, expected);
    assert.equal(result.maximum, index === 0 ? 6 : 12);
    assert.equal(result.rows.length, fields.length);
  }
}

const fourAt = bedsideScreening['4at-delirium'];
const normal = {alertness: 0, amt4: 0, attention: 0, change: 0};
assert.match(fourAt(normal).category, /unlikely/);
assert.equal(fourAt({...normal, amt4: 2, attention: 1}).category, 'Possible cognitive impairment');
assert.equal(fourAt({...normal, amt4: 2, attention: 2}).category, 'Possible delirium');
assert.equal(fourAt({...normal, change: 4}).score, 4);
console.log('Passed all HEAVEN and 4AT input combinations and 4AT interpretation boundaries.');
