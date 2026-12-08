// What the table of limits on the page's calls (src/web/hostTimeouts.ts) must keep true. `tsc` already fails an op with no
// line there, so what is checked here is what `tsc` can't: an op waits for ever only when it waits on a person, and no
// other op is given a limit so short that a slow disk or a busy host would fail it. No app runs here.
import assert from 'node:assert';
import { TIMEOUTS } from '../src/web/hostTimeouts.ts';

// each opens a dialog the person answers when they like, or copies what the person picked, so no limit judges it
const WAITS_ON_A_PERSON = ['docPDF', 'export', 'repoPick', 'saveFile', 'vaultPick', 'zipExport', 'zipImport'];

const entries = Object.entries(TIMEOUTS);
assert.deepStrictEqual(
  entries
    .filter(([, limit]) => limit === 'none')
    .map(([op]) => op)
    .sort(),
  WAITS_ON_A_PERSON,
  'an op has no limit only when it waits on a person: a new one is added to the list above with its reason beside it in hostTimeouts.ts',
);

for (const [op, limit] of entries) {
  if (limit === 'none') continue;
  assert.ok(Number.isInteger(limit) && limit >= 15_000, `${op} waits at least 15 s, not ${limit} ms`);
}
console.log('HOST TIMEOUTS OK');
