// What tools/sleep-migrate.ts writes into a test file: waitForTimeout becomes quiet(page) with its import, settle(page, ms)
// loses its ms, a sleep marked as the point of the test or with no page to wait on is left, and a sleep above an assertion
// about something that did not happen is held for review. Text in and out, so no window is started.
import assert from 'node:assert';
import { declaresQuiet, render, swappable } from '../tools/sleepSwap.ts';

const file = 'tests/x.ts';
const source = (...lines: string[]) => `${lines.join('\n')}\n`;
const swapAll = (text: string, level: 0 | 1 = 1) =>
  render(
    file,
    text,
    swappable(file, text).all.map(sleep => ({ sleep, level })),
  );

const withSettled = source(
  "import { launch, settle } from './support/launch.ts';",
  "import { still } from './support/settled.ts';",
  'await page.waitForTimeout(300);',
  'await settle(page, 400);',
  'await l.page.waitForTimeout(ms);',
);
assert.strictEqual(
  swapAll(withSettled),
  source(
    "import { launch, settle } from './support/launch.ts';",
    "import { quiet, still } from './support/settled.ts';",
    'await quiet(page);',
    'await settle(page);',
    'await quiet(l.page);',
  ),
  'quiet joins the import from settled.ts, a settle call loses its milliseconds, and the page it names stays',
);

assert.strictEqual(
  swapAll(withSettled, 0),
  source(
    "import { launch, settle } from './support/launch.ts';",
    "import { quiet, still } from './support/settled.ts';",
    'await quiet(page, { motion: false });',
    'await settle(page, { motion: false });',
    'await quiet(l.page, { motion: false });',
  ),
  'the lighter wait of each leaves motion out',
);

assert.strictEqual(
  swapAll(source("import { launch } from './support/launch.ts';", 'await page.waitForTimeout(300);')),
  source(
    "import { launch } from './support/launch.ts';",
    "import { quiet } from './support/settled.ts';",
    'await quiet(page);',
  ),
  'a file with no import from settled.ts gets one, after the last import',
);

assert.strictEqual(
  swapAll(source("import { launch, settle } from './support/launch.ts';", 'await settle(page, 400);')),
  source("import { launch, settle } from './support/launch.ts';", 'await settle(page);'),
  'a file with only settle sleeps gets no import',
);

const left = source(
  "import { launch } from './support/launch.ts';",
  '// sleeps on purpose: the chat saves 600 ms after the last key',
  'await page.waitForTimeout(700);',
  'await new Promise(r => setTimeout(r, 300));',
  'await T.wait(200);',
);
assert.strictEqual(swapAll(left), left, 'a sleep with a reason, a promise on setTimeout and T.wait are not touched');

const nothing = source(
  'await page.waitForTimeout(500);',
  "assert.strictEqual(await text(), 'a', 'the draft is not saved while typing');",
  'await page.waitForTimeout(500);',
  "assert.strictEqual(await text(), 'b', 'the draft is saved after the pause');",
);
const found = swappable(file, nothing);
assert.deepStrictEqual(
  [found.held.map(s => s.line), found.all.map(s => s.line)],
  [[1], [3]],
  'a sleep above an assertion about something that did not happen is held, one above a positive assertion is swapped',
);

assert.strictEqual(declaresQuiet(file, 'const quiet = () => {};'), true, 'a name quiet of the file’s own is found');
assert.strictEqual(
  declaresQuiet(file, "import { quiet } from './support/settled.ts';\nawait quiet(page);"),
  false,
  'and the import of the one from settled.ts is not',
);
