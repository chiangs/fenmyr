// What the table of limits on the page's calls (src/web/hostTimeouts.ts) must keep true. `tsc` already fails an op with no
// line there, so what is checked here is what `tsc` can't: an op waits for ever only when it waits on a person, and no
// other op is given a limit so short that a slow disk or a busy host would fail it. No app runs here.
import assert from 'node:assert';
import { LOCAL_FIGURES } from '../src/shared/localFigures.ts';
import { rewriteFits, rewriteSeconds } from '../src/shared/localFit.ts';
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

// a rewrite on a local model is tried twice, and each try may take all of its own limits on the longest words that fit
{
  const { seconds, answer } = LOCAL_FIGURES.jobs.rewrite,
    longest = 'a'.repeat(Math.floor(answer * (1 - LOCAL_FIGURES.margin)) * LOCAL_FIGURES.charsPerToken),
    oneTry = seconds.load + seconds.first + rewriteSeconds(longest, LOCAL_FIGURES);
  assert.ok(rewriteFits(longest, longest, 1e6, LOCAL_FIGURES) && !rewriteFits('', `${longest}aaa`, 1e6, LOCAL_FIGURES));
  assert.ok(
    TIMEOUTS.rewrite !== 'none' && TIMEOUTS.rewrite >= 2 * oneTry * 1000,
    `two tries of ${oneTry} s each are longer than the page waits`,
  );
}
console.log('HOST TIMEOUTS OK');
