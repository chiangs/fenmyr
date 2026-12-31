// The order of Settings, as DESIGN.md's rules for it give it: the tabs, each tab's sections and each section's rows. It reads
// web/index.html with no window, so rows that script draws (Myra's helpers, whisper.cpp, git and the vaults) are not in it.
// A new setting goes into the table where the rules put it.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { parseHTML } from 'linkedom';
import { checks } from './support/checks.ts';

// A section with no heading, as About's are, is named by its id or its last class.
type Section = [name: string, rows: string[]];
const ORDER: [tab: string, sections: Section[]][] = [
  [
    'general',
    [
      ['About you', ['Your name', 'Birthday']],
      ['Your boards', ['1 board']],
      ['Camera & microphone', ['Camera', 'Microphone']],
    ],
  ],
  [
    'appearance',
    [
      [
        'Look',
        [
          'Theme',
          'Light theme',
          'Dark theme',
          'Follow Caelestia',
          'Panels',
          'Colours',
          'Icon style',
          'Window buttons',
          'Matte finish',
        ],
      ],
      ['Cards and grid', ['Default font', 'Card style', 'Splash corner', 'Grid shape', 'Grid size']],
      ['Your cursor', ['Cursor colour', 'Cursor', 'Name tag']],
      ['Accessibility', ['Colour names', 'Thicker focus ring']],
    ],
  ],
  [
    'layout',
    [
      [
        'Widgets',
        [
          'Layers',
          'Board colours',
          'Unsorted',
          'Zoom',
          'Left side as a rail',
          'Right side as a rail',
          'Shortcut hints',
          'Arrange them',
        ],
      ],
      ['Toolbar', ['Icon size', 'Your tools']],
    ],
  ],
  [
    'board',
    [
      [
        'Working on the board',
        [
          'Snap to the grid',
          'New note colour',
          'Double-click to add a note',
          'Loose, tilted cards',
          'Moving stamps and wiggles',
        ],
      ],
      ['Keyboard shortcuts', []],
    ],
  ],
  [
    'myra',
    [
      ['What she can do', ["Myra's thinking (AI)", 'Skip plans', 'Let Myra search the web']],
      ['Local models', ['Ollama server']],
      ['How she talks', ['How chatty she is', 'Emojis in her replies', 'Say hi when I open the app']],
      ['Her chats', ['Remember chats', 'How many messages to keep', 'Saved chats']],
      ['How she looks', ['Her name', 'Her colour', 'Show her character', 'How lively she is']],
    ],
  ],
  [
    'connections',
    [
      ['Claude usage', []],
      ["Myra's helpers", []],
      ['Git and GitHub', []],
      ['Obsidian vaults', []],
      ['whisper.cpp', []],
    ],
  ],
  [
    'about',
    [
      ['set-about', []],
      ['setUpdate', ['Channel']],
      ['setAuto', ['Update automatically']],
      ['set-start', []],
      ['set-feedback', []],
      ['set-maker', []],
      ['set-lic', []],
    ],
  ],
];

const { document } = parseHTML(fs.readFileSync(path.resolve(import.meta.dirname, '../web/index.html'), 'utf8'));
const all = (root: Element | Document, selector: string): Element[] => [...root.querySelectorAll(selector)];

// the words of a row's first <b>, without the key shown beside them
function nameOf(row: Element) {
  const b = row.querySelector('b');
  if (!b) return null;
  const words = [...b.childNodes].filter(n => !('localName' in n && n.localName === 'kbd'));
  return words
    .map(n => n.textContent ?? '')
    .join('')
    .trim();
}
const rowsOf = (section: Element) => all(section, '.set-row, .tp-grp');
const nameOfSection = (section: Element) =>
  section.querySelector('h3')?.textContent ?? (section.id || [...section.classList].at(-1)) ?? '';
const sectionsOf = (tab: string) => all(document, `#settings section[data-tab="${tab}"]`);

const c = checks();

await c.check('the tabs, in order', () => {
  assert.deepStrictEqual(
    all(document, '#setTabs [data-tab]').map(t => t.getAttribute('data-tab')),
    ORDER.map(([tab]) => tab),
  );
});

await c.check('every section of Settings is on one of the tabs', () => {
  const held = ORDER.reduce((n, [tab]) => n + sectionsOf(tab).length, 0);
  assert.strictEqual(all(document, '#settings .set-body section').length, held);
});

for (const [tab, sections] of ORDER) {
  await c.check(`${tab}: its sections, in order`, () => {
    assert.deepStrictEqual(
      sectionsOf(tab).map(nameOfSection),
      sections.map(([name]) => name),
    );
  });
  for (const [name, rows] of sections)
    await c.check(`${tab}, ${name}: its rows, in order`, () => {
      const section = sectionsOf(tab).find(s => nameOfSection(s) === name);
      assert(section, `${tab} has no section ${name}`);
      assert.deepStrictEqual(
        rowsOf(section).flatMap(row => nameOf(row) ?? []),
        rows,
        `${tab}, ${name}`,
      );
    });
}

await c.check('the only rows with no name are the line under Skip plans and the one under Ollama server', () => {
  const nameless = all(document, '#settings .set-row').filter(row => nameOf(row) === null);
  assert.deepStrictEqual(
    nameless.map(row => row.id),
    ['skipNote', 'localNow'],
  );
  assert.deepStrictEqual(
    nameless.map(row => row.previousElementSibling && nameOf(row.previousElementSibling)),
    ['Skip plans', 'Ollama server'],
    'each comes directly after its row',
  );
});

c.done();
console.log('SETTINGS ORDER OK');
