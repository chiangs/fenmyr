// Which settings match what someone types in Settings, and in what order, on a small made-up list: the ranks, two
// words, the wider search when nothing matches by name, both spellings, the letters marked and the groups.
import assert from 'node:assert';
import { type HitGroup, matchSettings, type SettingEntry, type SettingHit } from '../src/web/settings/settingsMatch.ts';
import { checks } from './support/checks.ts';

const entry = (name: string, more: Partial<SettingEntry> = {}): SettingEntry => ({
  id: name,
  name,
  tab: 'appearance',
  section: '',
  words: '',
  about: '',
  shortcut: false,
  ...more,
});

const found = (query: string, entries: SettingEntry[]) =>
  matchSettings(query, entries).flatMap((g: HitGroup) => g.hits.map((h: SettingHit) => h.entry.name));
const marksOf = (query: string, name: string, more: Partial<SettingEntry> = {}) =>
  matchSettings(query, [entry(name, more)])[0]?.hits[0]?.marks;

const c = checks();

await c.check('each way of matching ranks above the next', () => {
  // listed worst first, so the order of the list cannot pass for the order of the ranks
  const list = [entry('Theme', { words: 'mouse' }), entry('Famous'), entry('Remote mouse'), entry('Mouse speed')];
  assert.deepEqual(found('mou', list), ['Mouse speed', 'Remote mouse', 'Famous', 'Theme']);
});

await c.check('a run inside a name counts from three letters', () => {
  assert.deepEqual(found('mou', [entry('Famous')]), ['Famous']);
  assert.deepEqual(found('mo', [entry('Famous')]), []);
});

await c.check('an everyday word matches only from its start', () => {
  assert.deepEqual(found('scribe', [entry('whisper.cpp', { words: 'transcribe' })]), []);
});

await c.check('every word has to match, and the rank is their average', () => {
  const list = [entry('Card shadow'), entry('Big card grid'), entry('Grid card')];
  assert.deepEqual(found('card grid', list), ['Grid card', 'Big card grid']);
  assert.deepEqual(found('Grid, CARD!', list), ['Grid card', 'Big card grid']);
  // the average, so an everyday word pulls down a setting that matches the other word by name
  const mixed = [entry('Size', { words: 'grid card' }), entry('Big grid', { words: 'card' })];
  assert.deepEqual(found('grid card', mixed), ['Big grid', 'Size']);
});

await c.check('headings and descriptions count only when nothing matches by name or everyday word', () => {
  const font = entry('Default font', { section: 'Cards and grid', about: 'The lettering on new cards' });
  const snap = entry('Snap', { words: 'grid' });
  assert.deepEqual(found('grid', [font, entry('Grid size')]), ['Grid size']);
  assert.deepEqual(found('grid', [font, snap]), ['Snap']);
  assert.deepEqual(found('grid', [font]), ['Default font']);
  assert.deepEqual(found('lettering', [font]), ['Default font']);
});

await c.check('a heading ranks above a description, and a second word can come from either', () => {
  const list = [entry('One', { about: 'tilt' }), entry('Two', { section: 'Tilt' })];
  assert.deepEqual(found('tilt', list), ['Two', 'One']);
  assert.deepEqual(found('two tilt', list), ['Two']);
});

await c.check('color and gray read as colour and grey', () => {
  const list = [entry('Colours'), entry('Greyed cards')];
  assert.deepEqual(found('color', list), ['Colours']);
  assert.deepEqual(found('Colors', list), ['Colours']);
  assert.deepEqual(found('gray', list), ['Greyed cards']);
  assert.deepEqual(marksOf('color', 'Colours'), [[0, 6]]);
});

await c.check('a plural finds the singular, and marks only the letters that are there', () => {
  assert.deepEqual(found('fonts', [entry('Default font')]), ['Default font']);
  assert.deepEqual(found('colors', [entry('Colour names'), entry('Colours')]), ['Colour names', 'Colours']);
  assert.deepEqual(found('vaults', [entry('Notes', { words: 'vault' })]), ['Notes']);
  assert.deepEqual(marksOf('fonts', 'Default font'), [[8, 12]]);
  assert.deepEqual(found('as', [entry('Add a note')]), []);
});

await c.check("Myra's and whisper.cpp are found as typed", () => {
  const list = [entry("Myra's thinking"), entry('whisper.cpp'), entry('Camera')];
  assert.deepEqual(found("Myra's", list), ["Myra's thinking"]);
  assert.deepEqual(found('whisper.cpp', list), ['whisper.cpp']);
});

await c.check('the marks are places in the name as it is written', () => {
  assert.deepEqual(marksOf("myra's", "Myra's thinking"), [
    [0, 4],
    [5, 6],
  ]);
  assert.deepEqual(marksOf('cpp whisper', 'whisper.cpp'), [
    [0, 7],
    [8, 11],
  ]);
  // a letter that comes again is marked where it starts a word, and nowhere else
  assert.deepEqual(marksOf('s', 'Saved chats'), [[0, 1]]);
  assert.deepEqual(marksOf('c', 'Card colours'), [
    [0, 1],
    [5, 6],
  ]);
  assert.deepEqual(marksOf('mou', 'Famous'), [[2, 5]]);
  assert.deepEqual(marksOf('gr grid', 'Grid size'), [[0, 4]]);
  assert.deepEqual(marksOf('rid gri', 'Grid'), [[0, 4]]);
});

await c.check('an everyday word, a heading and a description mark nothing', () => {
  assert.deepEqual(marksOf('dark', 'Theme', { words: 'dark mode' }), []);
  assert.deepEqual(marksOf('look', 'Theme', { section: 'Look' }), []);
  assert.deepEqual(marksOf('night', 'Theme', { about: 'Day or night' }), []);
});

await c.check('ties keep the order the entries came in, within a group and between groups', () => {
  const list = [
    entry('Sound one', { tab: 'myra' }),
    entry('Sound two'),
    entry('Sound three', { tab: 'myra' }),
    entry('Sound four'),
  ];
  assert.deepEqual(
    matchSettings('sound', list).map(g => [g.tab, g.hits.map(h => h.entry.name)]),
    [
      ['myra', ['Sound one', 'Sound three']],
      ['appearance', ['Sound two', 'Sound four']],
    ],
  );
});

await c.check('a group goes by its best hit, and the shortcuts come last even with the best match', () => {
  const list = [
    entry('Zoom', { tab: 'board', shortcut: true }),
    entry('Board zoom', { tab: 'appearance' }),
    entry('Famous zoom', { tab: 'myra' }),
    entry('Zoom speed', { tab: 'myra' }),
    entry('Reset zoom', { tab: 'keys', shortcut: true }),
  ];
  assert.deepEqual(
    matchSettings('zoom', list).map(g => [g.tab, g.shortcuts, g.hits.map(h => h.entry.name)]),
    [
      ['myra', false, ['Zoom speed', 'Famous zoom']],
      ['appearance', false, ['Board zoom']],
      ['', true, ['Zoom', 'Reset zoom']],
    ],
  );
});

await c.check('every hit comes back, however many', () => {
  const list = Array.from({ length: 9 }, (_, i) => entry(`Zoom ${i}`, { shortcut: true }));
  assert.equal(found('zoom', list).length, 9);
});

await c.check('nothing typed, only punctuation and regex characters give no groups', () => {
  const list = [entry('Theme (dark)')];
  for (const query of ['', '   ', '...', '(', '\\', '[*+?^$|']) assert.deepEqual(matchSettings(query, list), [], query);
  assert.deepEqual(found('(dark\\', list), ['Theme (dark)']);
});

c.done();
