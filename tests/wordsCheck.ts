// tools/words-check.ts with no app: each list it reads from made-up markup, what counts as a change to one and what does
// not, that a list it can't read throws, and that the tool names what changed with the words to read, and passes once they
// are marked as read. The tool runs on a copy of words-read.json, never on the repo's own.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textOf } from '../src/web/app/tourPlan.ts';
import { TOUR } from '../src/web/app/tourSteps.ts';
import { PROCESS_CHAPTERS } from '../src/web/proto/learnProcess.ts';
import { SCREENS_CHAPTERS } from '../src/web/proto/learnScreens.ts';
import { changesSince, LISTS, readLists, type Sources, wordsOn } from '../tools/wordsLists.ts';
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
  <div id="setTabs"><button data-tab="general">General</button><button data-tab="layout">Layout</button></div>
  <section data-tab="layout"><h3>Widgets</h3>
    <label class="set-row"><div><b>Layers <kbd>L</kbd></b><small>What is on the board</small></div></label>
    <label class="set-row"><div><b>Zoom</b></div></label></section>
  <section data-tab="board"><h3>Board</h3><div class="set-row"><div><b>Snap</b></div></div></section>
</div></body></html>`;
const VIEWS = `const TABS: { id: Tab; label: string }[] = [
  { id: 'walk', label: 'Walk through' },
  { id: 'time', label: 'Time' },
];
const OTHER = [{ id: 'x', label: 'Not a view' }];`;
// variables put into the preview's template, as preview.ts writes them
const devices = '$' + '{devices}',
  camera = '$' + '{camera}',
  waits = '$' + '{waits}',
  zoom = '$' + '{zoom}',
  extraZoom = '$' + '{extra.zoom}';
const PREVIEW = `const DEVICES: Device[] = ['phone', 'desktop'];
const spec = '<button data-pv="spec">Put spec on board</button>';
el.innerHTML = '<div class="pv-bar">${devices}<span class="pv-w"></span><button class="pv-btn" data-pv="capture">${camera}</button>${waits}<button data-pv="open">Open</button></div><div class="pv-then"><button data-pv="latest">Back</button></div>';`;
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
    'Layout tab': ['Widgets', 'Layers', 'Zoom'],
    Setup: ['Hello', 'Birthday?', 'Looks', 'Theme', 'Theme: Light', 'Theme: Dark', 'Light theme'],
    'Process views': ['Walk through', 'Time'],
    'Preview bar': ['devices', 'waits', 'spec', 'capture', 'open', 'latest', 'phone', 'desktop'],
  }),
);

const ADDS: [list: string, name: string, now: Sources][] = [
  ['Tool groups', 'media', { ...WAS, tools: [...WAS.tools, { group: 'media' }] }],
  ['Settings tabs', 'Sound', edited('page', '<button data-tab="layout">', '<button data-tab="sound">Sound</button>$&')],
  [
    'Layout tab',
    'Clock',
    edited('page', '<label class="set-row"><div><b>Zoom', '<label class="set-row"><b>Clock</b></label>$&'),
  ],
  ['Setup', 'Sounds', edited('page', '<div class="tp-grp">', '<div class="set-row"><b>Sounds</b></div>$&')],
  ['Setup', 'Theme: System', edited('page', '<button role="radio">Dark', '<button role="radio">System</button>$&')],
  ['Setup', 'Theme (2)', edited('page', '<div class="tp-grp">', '<div class="set-row"><b>Theme</b></div>$&')],
  ['Setup', 'Light theme: Light', edited('page', '<b>Light theme</b>', '$&<button role="radio">Light</button>')],
  ['Layout tab', 'Clock', edited('page', '<label class="set-row"><div><b>Zoom', '<label><b>Clock</b></label>$&')],
  ['Process views', 'Cost', edited('views', "  { id: 'time'", "  { id: 'cost', label: 'Cost' },\n$&")],
  ['Preview bar', 'share', edited('preview', '<button data-pv="open">', '<button data-pv="share">Share</button>$&')],
  ['Preview bar', 'zoom', edited('preview', waits, `${zoom}$&`)],
  ['Preview bar', 'extra.zoom', edited('preview', waits, `${extraZoom}$&`)],
  ['Preview bar', 'export', edited('preview', '<button data-pv="spec">', '<button data-pv="export">Export</button>$&')],
  ['Preview bar', 'watch', edited('preview', "'phone', ", "$&'watch', ")],
];
for (const [list, name, now] of ADDS)
  await c.check(`a new name in ${list} is a change: ${name}`, () =>
    assert.deepStrictEqual(changed(now), [{ list, added: [name], gone: [] }]),
  );

await c.check('a renamed widget is one name gone and one new', () =>
  assert.deepStrictEqual(changed(edited('page', '<b>Zoom', '<b>Magnifier')), [
    { list: 'Layout tab', added: ['Magnifier'], gone: ['Zoom'] },
  ]),
);

const QUIET: [what: string, now: Sources][] = [
  ['a tool added to a group', { ...WAS, tools: [...WAS.tools, { group: 'draw' }] }],
  ["a row's small print", edited('page', 'What is on the board', 'Everything there is')],
  ['a row in another section of Settings', edited('page', '<b>Snap', '<b>Stick')],
  ["setup's sentences", edited('page', 'Some <b>bold</b> words', 'Other <b>strong</b> words')],
  [
    'tabs in another order',
    edited(
      'page',
      '>General</button><button data-tab="layout">Layout',
      '>Layout</button><button data-tab="general">General',
    ),
  ],
  ["a button's words in the preview", edited('preview', '>Open<', '>Open it<')],
];
for (const [what, now] of QUIET) await c.check(`no change: ${what}`, () => assert.deepStrictEqual(changed(now), []));

const UNREAD: [what: string, now: Sources, why: RegExp][] = [
  ['the tabs', edited('page', 'id="setTabs"', 'id="tabs"'), /^Error: Settings tabs: nothing found/],
  [
    'the Layout tab',
    edited('page', '<section data-tab="layout"', '<section data-tab="panels"'),
    /^Error: Layout tab: nothing found/,
  ],
  [
    'a view from elsewhere',
    edited('views', "  { id: 'time'", '  ...MORE,\n$&'),
    /Process views: can't read \.\.\.MORE/,
  ],
  ['a menu in the bar', edited('preview', waits, '<select></select>$&'), /Preview bar: can't read <select>/],
  ['a box in the bar', edited('preview', waits, '<div></div>$&'), /Preview bar: can't read <div>/],
  ['the views', edited('views', 'const TABS', 'const VIEWS'), /^Error: Process views: nothing found/],
  ['a view with no label', edited('views', "label: 'Time'", "words: 'Time'"), /Process views: can't read/],
  ['a device size from elsewhere', edited('preview', "'phone', ", '$&...MORE, '), /Preview bar: can't read \.\.\.MORE/],
  ['the bar', edited('preview', 'class="pv-bar"', 'class="bar"'), /Preview bar: found no name or markup/],
  [
    'a button of the bar with no data-pv',
    edited('preview', 'data-pv="open"', 'id="open"'),
    /Preview bar: found no name/,
  ],
  ['a row with no bold name', edited('page', '<b>Theme</b>', '<i>Theme</i>'), /Setup: found no name/],
];
for (const [what, now, why] of UNREAD) await c.check(`throws: ${what}`, () => assert.throws(() => readLists(now), why));

const STEPS = [{ id: 'tools', el: null, text: 'Four groups.' }];
await c.check('a list gives the words of its steps and of setup, and fails on a step that is not there', () => {
  assert.deepStrictEqual(wordsOn({ steps: ['tools'], setup: [2] }, STEPS, PAGE), [
    'tools: Four groups.',
    'setup 2: Looks · Light or dark',
  ]);
  assert.throws(() => wordsOn({ steps: ['gone'], setup: [] }, STEPS, PAGE), /names a step "gone"/);
  assert.throws(() => wordsOn({ steps: [], setup: [3] }, STEPS, PAGE), /setup has no step 3/);
});

// A step that says one of a list's names rests on it, so the list says so. These are names the words can't use by chance.
await c.check('each list names the steps that say its names', () => {
  const app = [...TOUR, ...[...SCREENS_CHAPTERS, ...PROCESS_CHAPTERS].flatMap(ch => ch.steps)];
  const missing = (list: string, says: RegExp) =>
    app
      .filter(st => says.test(textOf(st, { lacks: null, proto: true, controls: true })))
      .filter(st => !LISTS.find(l => l.name === list)?.steps.includes(st.id))
      .map(st => st.id);
  assert.deepStrictEqual(missing('Tool groups', /\bgroups\b/), []);
  assert.deepStrictEqual(missing('Settings tabs', /\bSettings has\b|\bfrom About\b/), []);
  assert.deepStrictEqual(missing('Layout tab', /\bUnsorted\b|\bLayout\b/), []);
  assert.deepStrictEqual(missing('Process views', /\b(Walk through|Cases|Roles|Spec)\b/), []);
  assert.deepStrictEqual(
    missing(
      'Preview bar',
      /\bPhone\b|\bPoint\b|\bcamera\b|Compare with|Put spec on board|Waits on board|Open in browser/,
    ),
    [],
  );
  assert.deepStrictEqual(
    LISTS.filter(l => l.name === 'Setup').flatMap(l => l.setup),
    [1, 2, 3, 4, 5],
  );
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'words-check-'));
const file = path.join(tmp, 'words-read.json');
const own = fs.readFileSync(path.join(ROOT, 'tools', 'words-read.json'), 'utf8');
const tool = (...args: string[]) =>
  spawnSync(process.execPath, [path.join(ROOT, 'tools', 'words-check.ts'), '--file', file, ...args], {
    encoding: 'utf8',
  });

await c.check('the tool names what changed and the words to read, and passes once they are marked as read', () => {
  // as if Zoom were added since the last reading, and a Clock were taken out
  fs.writeFileSync(file, own.replace('"Zoom"', '"Clock"').replace('"My colour"', '"My colour", "Hum"'));
  const failed = tool('--check');
  assert.strictEqual(failed.status, 1, failed.stderr);
  assert.match(failed.stderr, /Layout tab: new "Zoom"\nLayout tab: gone "Clock"\n {4}capture: Got an idea/);
  assert.match(failed.stderr, /Setup: gone "Hum"\n[\s\S]* {4}setup 4: How I talk .*Quiet talks only when you ask/);
  assert.match(failed.stderr, /node tools\/words-check\.ts --read/);
  assert.doesNotMatch(failed.stderr, /Settings tabs/, 'a list that did not change is not in it');
  assert.strictEqual(tool('--read').status, 0);
  assert.strictEqual(tool('--check').status, 0);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), own, 'and it writes the file as the repo keeps it');
});
fs.rmSync(tmp, { recursive: true, force: true });
c.done();
