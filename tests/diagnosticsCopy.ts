// Settings → About → Copy diagnostics in the real app. The button copies the build and the end of the host's log, says
// "Copied" for a moment, and reads the same on the clipboard as the host wrote it: the home folder is ~, and what a note
// on the board says is nowhere in it. A copy that fails says so and leaves the clipboard alone, and in a browser, which
// has no host and no log, neither the button nor the line about it is there.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { detailsText } from '../src/shared/buildStamp.ts';
import { checks } from './support/checks.ts';
import { untilLine } from './support/hostLogFile.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

// a note's words, which the log must never hold: they are in the board and in an error that quotes them
const SECRET = 'SECRET NOTE TEXT 8830';
const note = { id: 'n1', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, color: 'butter', name: 'Plan', text: SECRET };
const l = await launch({
  boards: [{ id: 'diag', name: 'Diagnostics', color: 'mint', cards: [note] }],
  open: 'diag',
  pageErrors: {
    allow: /^Unexpected token 'S', "SECRET NOT"/,
    why: 'the test parses the note’s words as JSON on the page on purpose, so the log holds an error that quotes them',
  },
});
const { page, app, data } = l;
const c = checks();
const button = '#copyDiagnostics';
const clipboard = () => app.evaluate(({ clipboard }) => clipboard.readText());
const labelNow = () => page.textContent(button);
const labelIs = (label: string) =>
  page.waitForFunction(([sel, words]) => document.querySelector(sel ?? '')?.textContent === words, [button, label]);

// the log has a line for the page's error with the note's words in it, and one that names a path under the home folder
// (the log scrubs its own words, so this is the last pass over the text)
await untilLine(data, 'the start line', x => x.kind === 'start');
await page.evaluate(secret => {
  setTimeout(() => JSON.parse(secret), 0);
}, SECRET);
await untilLine(data, 'the page error', x => x.kind === 'page-error');
fs.appendFileSync(
  path.join(data, 'fenmyr', 'logs', 'fenmyr.log'),
  `${JSON.stringify({ t: '2026-12-07T10:00:00.000Z', kind: 'by-hand', where: `${data}/boards/diag.json` })}\n`,
);

await page.click('#gearBtn');
await page.click('#setTabs [data-tab="about"]');
await still(page);

await c.check('the button sits with Send feedback, in the same section', async () => {
  const section = await rect(page, '.set-feedback');
  const box = await rect(page, button);
  const send = await rect(page, '#sendFeedback');
  assert.strictEqual(await labelNow(), 'Copy diagnostics');
  assert(box.x >= section.x && box.x + box.width <= section.x + section.width, 'inside the section across');
  assert(box.y >= section.y && box.y + box.height <= section.y + section.height, 'and down');
  assert(send.y < box.y && Math.abs(send.x - box.x) < 2, 'under Send feedback');
  assert.match((await page.textContent('.set-feedback small')) ?? '', /Copy diagnostics copies the version/);
});

await c.check('it copies the build and the end of the log, and says Copied for a moment', async () => {
  const build = await page.evaluate(() => Fenmyr.appBuild());
  await app.evaluate(({ clipboard }) => clipboard.writeText('before'));
  await page.click(button);
  await labelIs('Copied');
  const copied = await clipboard();
  assert(copied.startsWith(detailsText(build)), 'it begins with what Copy details copies');
  assert.match(copied, /\nCopied at \d{4}-\d\d-\d\dT[\d:.]+Z\n/, 'and says when it was copied');
  assert.match(copied, /\nLog, \d+ lines?, newest last\n```\n\{"t":"/, 'then the log in a fence');
  assert(copied.endsWith('\n```\n'), 'the fence closes the text');
  assert(copied.includes('"kind":"start"') && copied.includes(`"version":"${build.version}"`), 'with the start line');
  assert(copied.includes('"kind":"page-error"'), 'and the page error since');
  await labelIs('Copy diagnostics');
});

await c.check('the home folder is ~, and no note reaches the text', async () => {
  const copied = await clipboard();
  assert(!copied.includes(data), 'the home folder is not in it');
  assert(copied.includes('"where":"~/boards/diag.json"'), 'it is ~ where the log named it');
  for (const leak of [SECRET, 'SECRET', 'Plan']) assert(!copied.includes(leak), `${leak} is in the copied text`);
  // the lines are the log's own, in order, with the home folder as ~ and nothing else changed
  const lines = copied.split('\n```\n')[1]?.split('\n').filter(Boolean) ?? [];
  const file = fs
    .readFileSync(path.join(data, 'fenmyr', 'logs', 'fenmyr.log'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => line.replaceAll(data, '~'));
  const from = file.indexOf(lines[0] ?? '');
  assert(from >= 0 && lines.length > 3, `${lines.length} lines, the first at ${from} in the file`);
  assert.deepStrictEqual(lines, file.slice(from, from + lines.length));
});

await c.check('a copy that fails says so, and the clipboard keeps what it had', async () => {
  await app.evaluate(({ clipboard }) => clipboard.writeText('kept'));
  await page.evaluate(() => {
    Fenmyr.diagnostics = () => Promise.reject(new Error('no log'));
  });
  await page.click(button);
  await labelIs('Couldn’t copy');
  assert.strictEqual(await clipboard(), 'kept');
  await labelIs('Copy diagnostics');
});

await c.check('in a browser, there is no button and no line about it', async () => {
  await page.evaluate(() => document.body.classList.add('web'));
  const shown = await page.evaluate(() =>
    ['#copyDiagnostics', '.set-feedback small .native-only'].map(s => {
      const el = document.querySelector(s);
      return el ? getComputedStyle(el).display : 'missing';
    }),
  );
  assert.deepStrictEqual(shown, ['none', 'none']);
  await page.evaluate(() => document.body.classList.remove('web'));
});

await l.close();
c.done();
console.log('DIAGNOSTICS COPY OK');
