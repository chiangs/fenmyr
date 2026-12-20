// Every card part is called by the name in the parts table of src/shared/cardTypes.ts wherever the card shows it, and never
// by a retired phrase (#549). One of each kind of card from the board that tests/fixtures/boards.ts holds, in each state that
// names a part: selected, so the bar's buttons, tooltips and accessible names; typed in, so the field's accessible name,
// then emptied, so its ::before placeholder; and its label added from the bar. Layers and the card's own tooltips and
// accessible names are read too. A part with no field on the board is listed with the reason, so one added to the table
// later has to be accounted for. CSS can't read the table, so a placeholder is held against it here.
import assert from 'node:assert';
import { type CardType, hasPart, isCardType, labelOf, partsOf } from '../src/shared/cardTypes.ts';
import { everyOfflineCard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const called = (type: CardType, key: string) => {
  const name = partsOf(type).find(p => p.key === key)?.name;
  assert.ok(name, `${type} has no part ${key} in the table`);
  return name;
};

// A field typed in place. `placeholder` is what it shows when emptied: its name, unless this gives another or none. `lines`
// is whether Enter makes a new line in it, which its accessible name says. `named: false` is a field with no name.
type Edit = { part: string; under: string; placeholder?: string | null; lines?: true; named?: false };
type Spec = { id: string; edits: Edit[] };
const CARDS: Record<CardType, Spec[]> = {
  note: [
    {
      id: 'note',
      edits: [
        { part: 'title', under: '.note-title' },
        // an empty body invites typing rather than naming the part; its accessible name is still Body
        { part: 'body', under: '.note-body', placeholder: 'Type something…', lines: true },
      ],
    },
  ],
  // each item is one of the Items, which the table names in the plural, so a row says what it is and has no name
  checklist: [
    {
      id: 'todo',
      edits: [
        { part: 'title', under: '.checklist-title' },
        { part: 'items', under: 'li span', placeholder: 'New item', named: false },
      ],
    },
  ],
  bigTitle: [{ id: 'title', edits: [{ part: 'text', under: '.text', lines: true }] }],
  image: [{ id: 'image', edits: [] }],
  link: [
    { id: 'link', edits: [] },
    {
      id: 'weblink',
      edits: [
        { part: 'title', under: '.meta b' },
        { part: 'description', under: '.meta span' },
      ],
    },
  ],
  colour: [{ id: 'swatch', edits: [] }],
  collection: [
    { id: 'coll', edits: [{ part: 'name', under: '.collection-header .text' }] },
    { id: 'kanban', edits: [{ part: 'colNames', under: '.kb-h .text', placeholder: null }] },
  ],
  doc: [{ id: 'doc', edits: [{ part: 'title', under: '.text' }] }],
  canvas: [{ id: 'canvas', edits: [{ part: 'title', under: '.text' }] }],
  shape: [{ id: 'shape', edits: [{ part: 'text', under: '.text', placeholder: null, lines: true }] }],
  stamp: [{ id: 'stamp', edits: [] }],
  voiceMemo: [
    {
      id: 'audio',
      edits: [
        { part: 'title', under: '.memo-top .text', placeholder: null },
        { part: 'transcript', under: '.memo-tx', placeholder: null },
      ],
    },
  ],
  video: [{ id: 'video', edits: [] }],
  spotify: [{ id: 'spotify', edits: [] }],
  drawing: [{ id: 'ink', edits: [] }],
  screen: [{ id: 'frame', edits: [{ part: 'name', under: '.screen-name', placeholder: null }] }],
  section: [{ id: 'section', edits: [{ part: 'name', under: '.sec-name .text' }] }],
  box: [{ id: 'box', edits: [] }],
  text: [{ id: 'text', edits: [{ part: 'text', under: '.tx', lines: true }] }],
  icon: [{ id: 'icon', edits: [] }],
  font: [{ id: 'font', edits: [{ part: 'sample', under: '.fs-sample', placeholder: null, lines: true }] }],
  vaultNote: [{ id: 'vnote', edits: [] }],
  penShape: [{ id: 'path', edits: [] }],
  unknown: [{ id: 'unknown', edits: [] }],
};

// Parts that no field, button or tooltip on the board names, and why. Everything else in the table is read somewhere below.
const UNSEEN: Partial<Record<CardType, Record<string, string>>> = {
  link: { url: 'its box is read below, on the link with no address' },
  doc: { body: 'is written in the doc editor, which is not a card surface' },
  video: { title: 'shows only while a recording is saved', transcript: 'shows only once the video is written out' },
  spotify: {
    title: 'shown, not typed in place',
    description: 'not drawn on the card',
    by: 'read from Spotify’s page and not drawn on the card',
    album: 'read from Spotify’s page and not drawn on the card',
    released: 'read from Spotify’s page and not drawn on the card',
    seconds: 'read from Spotify’s page and not drawn on the card',
    genres: 'found by the song lookup and not drawn on the card',
    moodTags: 'found by the song lookup and not drawn on the card',
    about: 'found by the song lookup and not drawn on the card',
    lyricThemes: 'Myra’s reading of the lyrics, written by the song lookup’s re-read and not drawn on the card',
  },
  font: { font: 'the bar’s Font button is the picker every card that takes a font has, not this part' },
  vaultNote: { props: 'come from Obsidian and are drawn bare', excerpt: 'comes from Obsidian and is drawn bare' },
  box: { img: 'reads as the spot’s own text, in Layers as Image spot' },
  icon: { icon: 'the glyph is drawn, not named' },
};
// A tooltip on the card that names parts, which it says as the table does. `back` is a vault note turned over.
const TIPS: { type: CardType; id: string; under: string; parts: string[]; back?: true }[] = [
  { type: 'font', id: 'font', under: '.fs-sample', parts: ['sample'] },
  { type: 'vaultNote', id: 'vnote', under: '.vn-flip', parts: ['title', 'tags'], back: true },
];
// Parts the bar names with a button or a dropdown, read from the table: its id, and what its tooltip says
const BAR: Partial<Record<CardType, Record<string, [id: string, tip: (name: string) => string]>>> = {
  note: { tags: ['pop:tags', n => n], due: ['pop:due', n => n] },
  checklist: { due: ['pop:due', n => n] },
  doc: { tags: ['pop:tags', n => n] },
  colour: {
    name: ['sb:hidename', n => `Hide the ${n.toLowerCase()}`],
    hex: ['sb:hidehex', n => `Hide the ${n.toLowerCase()}`],
  },
  collection: {
    head: ['sb:head', n => `Hide the ${n.toLowerCase()}`],
    count: ['sb:count', n => `Show a ${n.toLowerCase()} of the cards`],
  },
};

// the phrases the parts table retired; what is left to say on a card surface is the name it gives
const RETIRED: { id: string; pattern: RegExp }[] = [
  { id: 'caption', pattern: /\bcaptions?\b/i },
  { id: 'picture', pattern: /\bpictures?\b/i },
  { id: 'due date', pattern: /\bdue dates?\b/i },
  { id: 'the words', pattern: /\bthe words\b/i },
];

const board = everyOfflineCard();
const at = (id: string, type: string, x: number, y: number, w: number, h: number, more = {}) => ({
  id,
  type,
  x,
  y,
  w,
  h,
  r: 0,
  color: 'white',
  ...more,
});
board.cards.push(
  at('video', 'video', 0, 1100, 360, 246, {}),
  at('spotify', 'spotify', 400, 1100, 300, 152, { title: 'A song' }),
  at('weblink', 'link', 760, 1100, 260, 210, { url: 'https://example.com', title: 'Example', desc: 'A description' }),
  at('unknown', 'hologram', 1060, 1100, 200, 120, {}),
);

const problems: string[] = [];
const scan = (where: string, strings: (string | null)[]) => {
  for (const s of strings)
    for (const { id, pattern } of RETIRED)
      if (s && pattern.test(s)) problems.push(`${where} says "${s}", which uses the retired word ${id}`);
};
const expect = (where: string, actual: unknown, want: unknown) => {
  if (actual !== want) problems.push(`${where}: ${JSON.stringify(actual)}, not ${JSON.stringify(want)}`);
};

const l = await launch({ boards: [board], open: 'every' });
const { page } = l;

// the bar's controls with their tooltips (the title, which the bar swaps for its own bubble once one is hovered) and names
const bar = () =>
  page.evaluate(() => {
    const idOf = (e: Element) =>
      e instanceof HTMLElement
        ? e.dataset.sb
          ? `sb:${e.dataset.sb}`
          : e.dataset.pop
            ? `pop:${e.dataset.pop}`
            : ''
        : '';
    return {
      heading: document.querySelector('#selbar .sb-label')?.textContent ?? null,
      controls: [...document.querySelectorAll('#selbar :is(button, input, .sb-tilt)')].map(e => ({
        id: idOf(e),
        tip: e.getAttribute('data-tt') ?? e.getAttribute('title'),
        name: e.getAttribute('aria-label'),
        text: e.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      })),
    };
  });
// what the card itself says in tooltips and names, and what Layers calls it
const around = (id: string) =>
  page.evaluate(id => {
    const card = document.querySelector(`#cards [data-id="${id}"]`),
      own = card ? [card, ...card.querySelectorAll('[title], [aria-label], [data-tip], [placeholder]')] : [];
    return {
      strings: own.flatMap(e => ['title', 'aria-label', 'data-tip', 'placeholder'].map(a => e.getAttribute(a))),
      layer: document.querySelector(`#layers .ly[data-key="${id}"] .ly-n`)?.textContent ?? null,
    };
  }, id);
// the field being typed in, emptied so that what shows when it is empty can be read
const typedIn = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || !el.isContentEditable) return null;
    const field = {
      role: el.getAttribute('role'),
      name: el.getAttribute('aria-label'),
      lines: el.getAttribute('aria-multiline'),
      was: el.textContent ?? '',
      placeholder: '',
    };
    el.replaceChildren();
    const shown = getComputedStyle(el, '::before').content;
    field.placeholder = shown.startsWith('"') ? shown.slice(1, -1) : shown;
    return field;
  });
const quit = () => page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
const select = async (id: string, heading: string) => {
  await page.evaluate(id => {
    window.__fenmyr.selectOnly([id]);
    window.__fenmyr.applyToolbar();
  }, id);
  await page.waitForFunction(h => document.querySelector('#selbar .sb-label')?.textContent === h, heading);
  await still(page);
};
const NONE = ['none', 'normal'];

// the controls the bar may have for a part, so a type that lacks the part is checked for not having one
const BAR_IDS = ['sb:label', ...Object.values(BAR).flatMap(b => Object.values(b).map(([id]) => id))];

try {
  await still(page);
  for (const type of Object.keys(CARDS)) {
    if (!isCardType(type)) throw new Error(`${type} is not a card type`);
    const specs = CARDS[type];
    const unseen = Object.keys(UNSEEN[type] ?? {});
    for (const key of unseen)
      if (!hasPart(type, key)) problems.push(`${type}: ${key} is listed as unseen but the table has no such part`);
    const read = new Set([
      ...specs.flatMap(s => s.edits.map(e => e.part)),
      ...Object.keys(BAR[type] ?? {}),
      ...(hasPart(type, 'label') ? ['label'] : []),
      ...TIPS.filter(t => t.type === type).flatMap(t => t.parts),
      ...unseen,
    ]);
    for (const p of partsOf(type))
      if (!read.has(p.key))
        problems.push(`${type}: the part ${p.key} is read nowhere and has no reason to be left out`);

    for (const [n, { id, edits }] of specs.entries()) {
      const at = `${type} ${id}`,
        heading = id === 'kanban' ? 'Kanban' : labelOf(type);

      // selected: the bar's heading, buttons and tooltips
      await select(id, heading);
      const { heading: shownHeading, controls } = await bar();
      const want = new Map<string, string>();
      if (hasPart(type, 'label')) want.set('sb:label', `Add a ${called(type, 'label').toLowerCase()}`);
      for (const [key, [barId, tip]] of Object.entries(BAR[type] ?? {})) want.set(barId, tip(called(type, key)));
      for (const [barId, tip] of want)
        expect(`${at}: the bar's ${barId}`, controls.find(c => c.id === barId)?.tip, tip);
      for (const barId of BAR_IDS)
        if (!want.has(barId) && controls.some(c => c.id === barId))
          problems.push(`${at}: the bar has ${barId}, for a part ${type} does not have`);
      const strings = [shownHeading, ...controls.flatMap(c => [c.tip, c.name, c.text])];
      scan(`${at}: the bar`, strings);
      // a note, a list or a doc has a Title, which is never called its name
      if (hasPart(type, 'title') && !hasPart(type, 'name'))
        for (const s of strings) if (s && /\bname\b/i.test(s)) problems.push(`${at}: the bar says "${s}", not Title`);
      const shown = await around(id);
      scan(`${at}: the card`, shown.strings);
      scan(`${at}: Layers`, [shown.layer]);

      // typed in: the field's name, and what it shows when it is empty
      for (const e of edits) {
        const name = called(type, e.part);
        await page.evaluate(([id, under]) => window.__fenmyr.startEdit(id, under), [id, e.under] as const);
        const f = await typedIn();
        const where = `${at}: the ${name} (${e.under})`;
        if (!f) {
          problems.push(`${where} can't be typed in`);
          continue;
        }
        expect(`${where}, its role`, f.role, e.named === false ? null : 'textbox');
        expect(`${where}, its accessible name`, f.name, e.named === false ? null : name);
        expect(`${where}, whether Enter makes a line`, f.lines, e.lines ? 'true' : null);
        const placeholder = e.placeholder === undefined ? name : e.placeholder,
          empty = `${where}, what shows when it is empty`;
        if (placeholder === null) expect(empty, NONE.includes(f.placeholder), true);
        else expect(empty, f.placeholder, placeholder);
        scan(where, [f.name, f.placeholder]);
        await quit();
      }

      // its label, added from the bar: it reads as a field named Label, and starts as the word itself
      if (n === 0 && hasPart(type, 'label')) {
        const label = called(type, 'label');
        await page.evaluate(() => document.querySelector<HTMLElement>('#selbar [data-sb="label"]')?.click());
        // An empty link's box takes the keyboard 20 ms after the card is drawn, and the Label has to keep it. This timer is
        // due later than that one, and timers run in the order they are due, so the box has had its turn when this ends.
        // sleeps on purpose: the Label is read once the address box's own 20 ms timer has run
        await page.evaluate(() => new Promise(done => setTimeout(done, 60)));
        const f = await typedIn();
        const where = `${at}: the ${label}`;
        if (!f) problems.push(`${where} can't be typed in`);
        else {
          expect(`${where}, its role`, f.role, 'textbox');
          expect(`${where}, its accessible name`, f.name, label);
          expect(`${where}, what it starts as`, f.was, label.toLowerCase());
          expect(`${where}, what shows when it is empty`, NONE.includes(f.placeholder), true);
        }
        await quit();
        await select(id, heading);
        await page.waitForFunction(() =>
          document.querySelector('#selbar [data-sb="label"]')?.getAttribute('title')?.startsWith('Remove'),
        );
        const again = (await bar()).controls.find(c => c.id === 'sb:label');
        expect(`${at}: the bar once it has one`, again?.tip, `Remove the ${label.toLowerCase()}`);
        scan(`${at}: the bar once it has one`, [again?.tip ?? null]);
        if (again?.tip && /\b(tag|pill)\b/i.test(again.tip))
          problems.push(`${at}: the label's button says "${again.tip}"`);
      }
    }
  }

  for (const { type, id, under, parts, back } of TIPS) {
    if (back)
      await page.evaluate(id => {
        const c = window.__fenmyr.board.cards.find(c => c.id === id);
        if (c?.type !== 'vaultNote') return;
        c.side = 'back';
        window.__fenmyr.renderCard(c);
      }, id);
    const tip = await page.evaluate(
      ([id, under]) => document.querySelector(`#cards [data-id="${id}"] ${under}`)?.getAttribute('title') ?? '',
      [id, under] as const,
    );
    for (const key of parts)
      if (!tip.toLowerCase().includes(called(type, key).toLowerCase()))
        problems.push(`${type}: the tooltip "${tip}" on ${under} does not say ${called(type, key)}`);
    scan(`${type}: the tooltip on ${under}`, [tip]);
  }

  // a link with no address yet asks for one in a box, which invites it rather than naming the part
  const box = await page.evaluate(() =>
    document.querySelector('#cards [data-id="link"] .link-in input')?.getAttribute('placeholder'),
  );
  expect('a link with no address: its box asks for', box, 'Add a link…');

  // a wire's Label button, and its field
  await page.evaluate(() => {
    window.__fenmyr.selectOnly([]);
    window.__fenmyr.selectWire('l1');
  });
  await page.waitForFunction(() => document.querySelector('#selbar [data-wb="label"]'));
  const wire = await page.evaluate(() => {
    const b = document.querySelector('#selbar [data-wb="label"]');
    return { text: b?.textContent ?? null, tip: b?.getAttribute('data-tt') ?? b?.getAttribute('title') ?? null };
  });
  expect('a wire: its label button', wire.text, 'Label');
  scan('a wire: its label button', [wire.text, wire.tip]);
  await page.evaluate(() => document.querySelector<HTMLElement>('#selbar [data-wb="label"]')?.click());
  expect(
    'a wire: its field',
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    'Wire label',
  );
  await quit();
  assert.deepStrictEqual(l.errors, [], 'the page raised no error');
} finally {
  await l.close();
}
assert.deepStrictEqual(problems, [], 'every part is called by its name, and by no retired phrase');
console.log('PART NAMES OK');
