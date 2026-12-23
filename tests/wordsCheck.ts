// tools/words-check.ts with no app: each list it reads from made-up markup, what counts as a change to one and what does
// not, that a list it can't read throws, and that the tool names what changed with the words to read, and passes once they
// are marked as read. The tool runs on a copy of words-read.json, never on the repo's own.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { changesSince, readLists, type Sources } from '../tools/wordsLists.ts';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const c = checks();

const PAGE = `<html><body>
<div id="onboard">
  <section class="ob-step" data-step="0"><h2>Hello</h2><p>Some <b>bold</b> words</p>
    <div class="ob-field"><span>Birthday? <small>Optional</small></span><select></select></div></section>
  <section class="ob-step" data-step="1"><h2>Looks</h2>
    <div class="set-row"><div><b>Theme</b><small>Light or dark</small></div><div role="radiogroup">
      <button role="radio">Light</button><button role="radio">Dark</button></div></div>
    <div class="tp-grp"><b>Light theme</b></div></section>
</div>
<div id="settings">
  <div id="setTabs"><button role="tab">General</button><button role="tab">Layout</button></div>
  <section><h3>Widgets</h3>
    <label class="set-row"><div><b>Layers <kbd>L</kbd></b><small>What is on the board</small></div></label>
    <label class="set-row"><div><b>Zoom</b></div></label></section>
  <section><h3>Toolbar</h3><div class="set-row"><div><b>Icon size</b></div></div></section>
</div></body></html>`;
const VIEWS = `const TABS: { id: Tab; label: string }[] = [
  { id: 'walk', label: 'Walk through' },
  { id: 'time', label: 'Time' },
];
const OTHER = [{ id: 'x', label: 'Not a view' }];`;
const PREVIEW =
  'el.innerHTML = `<div class="pv-bar">${devices}<span class="pv-w"></span><button class="pv-btn" data-pv="capture">${camera}</button>${waits}<button data-pv="open">Open</button></div><button data-pv="latest">Back</button>`;';
const WAS: Sources = { tools: [{ group: 'write' }, { group: 'draw' }], page: PAGE, views: VIEWS, preview: PREVIEW };
const read = readLists(WAS);

// puts `to` in place of `from` in one source, and fails when `from` isn't there to replace
const edited = (key: 'page' | 'views' | 'preview', from: string, to: string): Sources => {
  assert.ok(WAS[key].includes(from), `the made-up ${key} has ${from}`);
  return { ...WAS, [key]: WAS[key].replace(from, to) };
};
const changed = (now: Sources) => changesSince(read, readLists(now));

await c.check('each list is the names alone, in the order of the app', () =>
  assert.deepStrictEqual(read, {
    'Tool groups': ['write', 'draw'],
    'Settings tabs': ['General', 'Layout'],
    Widgets: ['Layers', 'Zoom'],
    Setup: ['Hello', 'Birthday?', 'Looks', 'Theme', 'Light', 'Dark', 'Light theme'],
    'Process views': ['Walk through', 'Time'],
    'Preview bar': ['devices', 'capture', 'waits', 'open'],
  }),
);

const ADDS: [list: string, name: string, now: Sources][] = [
  ['Tool groups', 'media', { ...WAS, tools: [...WAS.tools, { group: 'media' }] }],
  ['Settings tabs', 'Sound', edited('page', '<button role="tab">Layout', '<button role="tab">Sound</button>$&')],
  [
    'Widgets',
    'Clock',
    edited('page', '<label class="set-row"><div><b>Zoom', '<label class="set-row"><b>Clock</b></label>$&'),
  ],
  ['Setup', 'Sounds', edited('page', '<div class="tp-grp">', '<div class="set-row"><b>Sounds</b></div>$&')],
  ['Setup', 'System', edited('page', '<button role="radio">Dark', '<button role="radio">System</button>$&')],
  ['Process views', 'Cost', edited('views', "  { id: 'time'", "  { id: 'cost', label: 'Cost' },\n$&")],
  ['Preview bar', 'share', edited('preview', '<button data-pv="open">', '<button data-pv="share">Share</button>$&')],
  ['Preview bar', 'zoom', edited('preview', '${waits}', '${zoom}$&')],
];
for (const [list, name, now] of ADDS)
  await c.check(`a new name in ${list} is a change: ${name}`, () =>
    assert.deepStrictEqual(changed(now), [{ list, added: [name], gone: [] }]),
  );

await c.check('a renamed widget is one name gone and one new', () =>
  assert.deepStrictEqual(changed(edited('page', '<b>Zoom', '<b>Magnifier')), [
    { list: 'Widgets', added: ['Magnifier'], gone: ['Zoom'] },
  ]),
);

const QUIET: [what: string, now: Sources][] = [
  ['a tool added to a group', { ...WAS, tools: [...WAS.tools, { group: 'draw' }] }],
  ["a row's small print", edited('page', 'What is on the board', 'Everything there is')],
  ['a row in another section of Settings', edited('page', '<b>Icon size', '<b>Tool size')],
  ["setup's sentences", edited('page', 'Some <b>bold</b> words', 'Other <b>strong</b> words')],
  [
    'tabs in another order',
    edited('page', '>General</button><button role="tab">Layout', '>Layout</button><button role="tab">General'),
  ],
  ["a button's words in the preview", edited('preview', '>Open<', '>Open it<')],
];
for (const [what, now] of QUIET) await c.check(`no change: ${what}`, () => assert.deepStrictEqual(changed(now), []));

const UNREAD: [what: string, now: Sources, why: RegExp][] = [
  ['the tabs', edited('page', 'id="setTabs"', 'id="tabs"'), /^Error: Settings tabs: nothing found/],
  ['the widgets', edited('page', '<h3>Widgets', '<h3>Panels'), /^Error: Widgets: nothing found/],
  ['the views', edited('views', 'const TABS', 'const VIEWS'), /^Error: Process views: nothing found/],
  ['a view with no label', edited('views', "label: 'Time'", "words: 'Time'"), /a view has no label/],
  ['the bar', edited('preview', 'class="pv-bar"', 'class="bar"'), /^Error: Preview bar: nothing found/],
  [
    'a button of the bar with no data-pv',
    edited('preview', 'data-pv="open"', 'id="open"'),
    /Preview bar: a row has no name/,
  ],
  ['a row with no bold name', edited('page', '<b>Theme</b>', '<i>Theme</i>'), /Setup: a row has no name/],
];
for (const [what, now, why] of UNREAD) await c.check(`throws: ${what}`, () => assert.throws(() => readLists(now), why));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'words-check-'));
const file = path.join(tmp, 'words-read.json');
const own = fs.readFileSync(path.join(ROOT, 'tools', 'words-read.json'), 'utf8');
const tool = (...args: string[]) =>
  spawnSync(process.execPath, [path.join(ROOT, 'tools', 'words-check.ts'), '--file', file, ...args], {
    encoding: 'utf8',
  });

await c.check('the tool names what changed and the words to read, and passes once they are marked as read', () => {
  // as if Zoom were added since the last reading, and a Clock were taken out
  fs.writeFileSync(file, own.replace('"Zoom"', '"Clock"'));
  const failed = tool('--check');
  assert.strictEqual(failed.status, 1, failed.stderr);
  assert.match(failed.stderr, /Widgets: new "Zoom"\nWidgets: gone "Clock"\n {4}capture: Got an idea/);
  assert.match(failed.stderr, /node tools\/words-check\.ts --read/);
  assert.doesNotMatch(failed.stderr, /Settings tabs/, 'a list that did not change is not in it');
  assert.strictEqual(tool('--read').status, 0);
  assert.strictEqual(tool('--check').status, 0);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), own, 'and it writes the file as the repo keeps it');
});
fs.rmSync(tmp, { recursive: true, force: true });
c.done();
