// Where a reading or a number came from says nothing when no card said it, as a role a rule names, rather than a "From"
// with no card after it (#1277): on the expense and leave fixtures, whose rules name roles, every reading Simulate asks
// about either names its cards or says nothing, inside Fenmyr and out.
import assert from 'node:assert';
import fs from 'node:fs';
import { readBackOf } from '../src/kit/process/views/readBack.ts';
import { fromWords } from '../src/kit/process/views/simFrom.ts';
import { flowCardIds } from '../src/shared/flowCards.ts';
import { checks } from './support/checks.ts';
import { readFlow } from './support/readFlow.ts';

const c = checks();
const fixture = (name: string): unknown => JSON.parse(fs.readFileSync(`tests/fixtures/flow/${name}.flow.json`, 'utf8'));

await c.check('a reading no card said has no words of where it came from', () => {
  const flow = readFlow(fixture('expense'));
  assert.equal(fromWords(flow, [], null), '');
  assert.equal(fromWords(flow, [], {}), '');
});

for (const name of ['expense', 'leave']) {
  await c.check(`no reading of the ${name} fixture ends in a "From" with nothing after it`, () => {
    const raw = fixture(name);
    const flow = readFlow(raw);
    const readings = readBackOf(flow);
    assert.ok(
      readings.some(r => r.cards.length === 0),
      'it has a reading no card said',
    );
    const names = Object.fromEntries(flowCardIds(raw).map(id => [id, { name: id, type: 'note' }]));
    for (const said of [null, names]) {
      for (const r of readings) {
        const words = fromWords(flow, r.cards, said);
        assert.ok(words === '' || /^From \S/.test(words), `${r.key}: “${words}”`);
        assert.equal(words === '', r.cards.length === 0, r.key);
      }
    }
  });
}

c.done();
