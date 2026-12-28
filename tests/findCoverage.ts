// Find matches every word a card draws, and it never matches the app's own words. The words are read from the page (the text
// inside each card, and what sits in a field a card holds) and not from a list of fields, so a card that draws a word Find
// can't reach fails here and the failure names its type and the words. The words on a wire are read from the page the same
// way, so a wire that draws a word Find can't reach fails here too. EXAMPLES gives each card type a value for every field
// that draws text, and a new card type fails tsc until it has one. Nothing checks that a new text field is given a value there.
// Then each board of the demo project, web/demo/boards/, is opened and held to the same: whatever a person can read on
// it, Find can match.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type CardType, isCardType, sizeOf } from '../src/shared/cardTypes.ts';
import type { CardOf } from '../src/shared/model.ts';
import { MARKS_OUTERMOST_FIRST } from '../src/web/richtext/doc.ts';
import { demoBoards } from './support/demoBoards.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

type Example<T extends CardType> = Omit<CardOf<T>, 'id' | 'type' | 'x' | 'y' | 'w' | 'h'> & { w?: number; h?: number };
type Variant = { [T in CardType]: { id: string; type: T } & Example<T> }[CardType];

// Every word is made up (Zq…) so none can be found by chance on another card
const EXAMPLES = {
  note: { body: 'Zqnote words', title: 'Zqnotename', label: 'Zqnotelabel', tags: ['zqtag'], due: '2020-01-01' },
  checklist: {
    title: 'Zqchecklist',
    items: [{ t: 'Zqitemone', done: true }, { t: 'Zqitemtwo' }],
    label: 'Zqlistlabel',
    due: '2020-01-01',
  },
  bigTitle: { text: 'Zqtitle' },
  image: {
    src: 'stamps/myra-happy.png',
    label: 'Zqcaption',
    capture: { commit: 'abc1234def', device: 'Zqphone', width: 390, at: Date.UTC(2026, 10, 20, 9, 30) },
  },
  link: { url: 'https://zqsite.example/page', title: 'Zqlinktitle', description: 'Zqlinkdesc', label: 'Zqlinklabel' },
  colour: { hex: '#c0ffee', name: 'Zqcolour' },
  collection: {
    name: 'Zqcollection',
    kids: [],
    kanban: true,
    cols: 3,
    colNames: ['Zqtodo', 'Zqdoing', 'Zqdone'],
    colLimit: [0, 0, 0],
    colOf: {},
    w: 836,
    h: 300,
  },
  doc: { title: 'Zqdocname', body: '<p>Zqdocbody</p>', tags: ['zqdoctag'] },
  canvas: { title: 'Zqcanvas' },
  shape: { shape: 'rect', fill: 'blue', text: 'Zqshape' },
  stamp: { emoji: '⭐' },
  voiceMemo: { title: 'Zqmemo', transcript: 'Zqmemowords', dur: 12 },
  video: { title: 'Zqvideo', notIncluded: true },
  spotify: {
    title: 'Zqspotify',
    url: 'https://open.spotify.com/track/abcdefghij12',
    kind: 'track',
    sid: 'abcdefghij12',
  },
  drawing: {
    pts: [
      [0, 0],
      [50, 40],
    ],
    ow: 50,
    oh: 40,
  },
  screen: { name: 'Zqscreen' },
  section: { name: 'Zqsection' },
  box: { img: 'Zqboxwords' },
  text: { text: 'Zqloose' },
  icon: { icon: 'star' },
  font: { font: 'Figtree', sample: 'Zqsample' },
  vaultNote: { vault: 'v1', path: 'Zqvaultnote.md' },
  penShape: {
    pts: [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
      { x: 40, y: 60 },
    ],
    closed: true,
    ow: 80,
    oh: 60,
  },
  unknown: { original: {} },
} satisfies { [T in CardType]: Example<T> };

// Other faces of a type: a link that hasn't loaded, one with only an address, the back of a vault note, and a rich note,
// whose words have a mark inside one and a link whose address isn't drawn
const VARIANTS: Variant[] = [
  {
    id: 'note-rich',
    type: 'note',
    rich: true,
    body: 'fen**myr** <u>Zqunder</u> [Zqlabel](https://zqsite.example/page)\n- Zqpoint',
  },
  { id: 'link-draft', type: 'link', draft: 'zqdraft.example/typed' },
  { id: 'link-bare', type: 'link', url: 'https://zqbare.example/page' },
  { id: 'vnote-back', type: 'vaultNote', vault: 'v1', path: 'Zqvaultnote.md', side: 'back' },
];

// The app's own words, which Find never matches. A text node that is exactly one of these is left out, and the reason is
// why it isn't a word a person put on the board.
const CHROME: Record<string, string> = {
  'empty canvas': 'a canvas that holds no board says so',
  'Drop cards here':
    'what a collection with no cards says, as one on a demo board does while its cards wait in Unsorted',
  Aa: 'the font card’s specimen of its letters',
  'On your computer': 'where the font card got its font',
  'Video not included in this file': 'what a video left out of its zip says',
  'Needs a newer Fenmyr':
    'the placeholder for a card this build can’t read; tests/unknownCards.ts checks Find leaves it alone',
  "This card can't be shown here. It stays in the board as it was.": 'the same placeholder, which has no type to name',
  '0:12': 'an audio card’s length, worked out from its recording',
};
// How a shortcut written with the Mac's keys, ⌘K or ⌥T, is drawn on Linux and Windows (src/web/platform/osWords.ts). Find reads
// the words as they are stored, so typing ctrl+k finds nothing; that is the app's to mend, and a card that names a shortcut is
// held to what it stores. Lower case, as the words are compared.
const PC_KEYS = /^\(?(?:ctrl|alt|shift)\+\S*$/;
// Types whose example draws no words: pictures made of points, an icon, a stamp, and a placeholder that says only the app's own
const WORDLESS: CardType[] = ['stamp', 'drawing', 'icon', 'penShape', 'unknown'];
// Where the words aren't one a person wrote: buttons and what they do, and the count a column or collection keeps (a count
// would make "3" match every card that has one)
const NOT_WORDS = 'button, [data-act], .kb-n';
// What a note draws a mark or a link with: text split by one of these is still one word
const MARKS = [...MARKS_OUTERMOST_FIRST.map(m => m.tag), 'a'];

// A vault the board may read, with the one note the vault cards show
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-fc-'));
const vaultDir = path.join(data, 'vault');
fs.mkdirSync(vaultDir, { recursive: true });
fs.writeFileSync(
  path.join(vaultDir, 'Zqvaultnote.md'),
  '---\nzqstatus: zqdraft\ntags: [zqvaulttag]\n---\nZqexcerpt words from the vault.\n',
);
fs.mkdirSync(path.join(data, 'fenmyr'), { recursive: true });
fs.writeFileSync(
  path.join(data, 'fenmyr', 'vaults.json'),
  JSON.stringify({
    vaults: [{ id: 'v1', name: 'vault', path: vaultDir, obsidian: 'vault', off: [], obsidianFolder: false }],
  }),
);

const PER_ROW = 2400,
  GAP = 40;
let x = 0,
  y = 0,
  rowH = 0;
const place = (id: string, type: CardType, fields: Record<string, unknown>) => {
  const [w0, h0] = sizeOf(type),
    w = typeof fields.w === 'number' ? fields.w : w0,
    h = typeof fields.h === 'number' ? fields.h : h0;
  if (x + w > PER_ROW) {
    x = 0;
    y += rowH + GAP;
    rowH = 0;
  }
  const card = { r: 0, ...fields, id, type, x, y, w, h };
  x += w + GAP;
  rowH = Math.max(rowH, h);
  return card;
};
const cards = [
  ...Object.entries(EXAMPLES).flatMap(([type, fields]) =>
    isCardType(type) ? [place(`ex-${type}`, type, fields)] : [],
  ),
  ...VARIANTS.map(({ id, type, ...fields }) => place(id, type, fields)),
];
const board = {
  id: 'b1',
  name: 'Every card',
  cards,
  // a wire between two cards, with words on it, which Find must match as it does a card's
  links: [{ id: 'ex-wire', a: 'ex-note', b: 'ex-checklist', label: 'Zqwirewords here' }],
  tray: [],
  view: { x: 100, y: 100, z: 0.4 },
  vaultAccess: [{ vault: 'v1', folders: [''], ai: false, write: false, writeTo: '' }],
};

// the demo project's boards as their files hold them, each its own board, with no folder or board around it to find
const demo = demoBoards();

// The Spotify card plays Spotify's own page in a frame, whose errors count as the app's, and the words checked here are drawn
// outside it. The address never resolves, so that page never loads: a route set after launch is too late, as the board is
// open by then.
const l = await launch({
  boards: [board, ...demo.map(({ raw, id, name }) => ({ ...raw, id, name, folder: undefined, parent: undefined }))],
  open: 'b1',
  data,
  flags: ['--host-resolver-rules=MAP open.spotify.com ~NOTFOUND'],
});
try {
  const { page } = l;
  await page.evaluate(() => window.__fenmyr.refreshVaultNotes());
  await page.waitForFunction(n => document.querySelectorAll('#cards .card').length === n, cards.length);
  await still(page);

  // what each card draws, word by word: its text, minus the buttons and the app's own words, and what sits in its fields
  const drawnOnPage = () =>
    page.evaluate(
      ({ skip, marks }) => {
        // two pieces of text are one word when only a mark drawn in the line lies between them, as in fen**myr**. A vault
        // note's property name is an em too, but a flex item beside its value, and that is no mark.
        const upFrom = (n: Node) => {
          const up: Element[] = [];
          for (let e = n.parentElement; e; e = e.parentElement) up.push(e);
          return up;
        };
        const markBetween = (a: Node, b: Node) => {
          const up = upFrom(a),
            down = upFrom(b);
          const between = [...up.filter(e => !down.includes(e)), ...down.filter(e => !up.includes(e))];
          return (
            between.length > 0 &&
            between.every(e => marks.includes(e.localName) && getComputedStyle(e).display === 'inline')
          );
        };
        const onCards = [...document.querySelectorAll<HTMLElement>('#cards .card')].map(card => {
          const parts: string[] = [];
          const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          let prev: Node | null = null;
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            if (n.parentElement?.closest(skip)) {
              prev = null;
              continue;
            }
            if (prev && markBetween(prev, n)) parts[parts.length - 1] += n.textContent ?? '';
            else parts.push(n.textContent ?? '');
            prev = n;
          }
          // a link that hasn't loaded holds the address typed so far in a field
          for (const f of card.querySelectorAll('input, textarea')) {
            const typed = f instanceof HTMLTextAreaElement || (f instanceof HTMLInputElement && f.type === 'text');
            if (typed && f.value) parts.push(f.value);
          }
          return { id: card.dataset.id ?? '', nodes: parts.map(p => p.trim()).filter(Boolean) };
        });
        // the words on a wire are all it draws
        const onWires = [...document.querySelectorAll<HTMLElement>('.wire-label')].map(e => ({
          id: e.dataset.wire ?? '',
          nodes: [(e.textContent ?? '').trim()].filter(Boolean),
        }));
        return [...onCards, ...onWires];
      },
      { skip: NOT_WORDS, marks: MARKS },
    );

  const words = (nodes: string[]) => [
    ...new Set(
      nodes
        .filter(n => !Object.hasOwn(CHROME, n))
        .flatMap(n => n.toLowerCase().split(/\s+/))
        .filter(w => w && !PC_KEYS.test(w)),
    ),
  ];

  // Ctrl+F asks in Myra's chat, and sending it puts up the bar; from then on the field is typed into. A link that hasn't loaded
  // takes the focus when it is drawn, and Ctrl+F is not for a field. Opening another board puts the bar away.
  async function openFind() {
    await page.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
    );
    await page.keyboard.press('Control+f');
    await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
    await still(page);
    // filled, not typed: with every transition late, the chat's field is not yet where it can take the focus the page gave it
    await page.fill('#mcInput', '/find zq');
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.getElementById('findBar')?.checkVisibility());
  }
  await openFind();

  // The cards and the wires' words Find leaves lit for a query: the ones that match, and none when nothing does, for Find
  // dims nothing then. Find writes the count each time it runs, so emptying it first means it says when the answer is in.
  async function lit(query: string) {
    await page.evaluate(() => {
      const count = document.getElementById('fbCount');
      if (count) count.textContent = '';
    });
    await page.fill('#fbQ', query);
    await page.waitForFunction(() => document.getElementById('fbCount')?.textContent);
    return page.evaluate(() =>
      /^\d+ of \d+/.test(document.getElementById('fbCount')?.textContent ?? '')
        ? [...document.querySelectorAll('#cards .card:not(.dim), .wire-label:not(.dim)')].flatMap(e =>
            e instanceof HTMLElement ? (e.dataset.id ?? e.dataset.wire ?? []) : [],
          )
        : [],
    );
  }

  const asked = new Set<string>();
  // Every card and wire that draws a word Find can't match, as a line each. `typeOf` says what a card is, and nothing for a wire.
  async function gapsIn(drawn: Awaited<ReturnType<typeof drawnOnPage>>, typeOf: (id: string) => CardType | undefined) {
    const gaps: string[] = [];
    for (const { id, nodes } of drawn) {
      const type = typeOf(id),
        what = type ?? 'wire';
      const all = words(nodes);
      if (!all.length) {
        if (type && !WORDLESS.includes(type) && id === `ex-${type}`)
          gaps.push(`${type} (${id}) draws no words: give its example a value for each field that draws text`);
        continue;
      }
      // a card of this type with these very words was held to Find already, on this board or another
      const same = `${what}: ${all.join(' ')}`;
      if (asked.has(same)) continue;
      asked.add(same);
      if ((await lit(all.join(' '))).includes(id)) continue;
      const missed: string[] = [];
      for (const w of all) if (!(await lit(w)).includes(id)) missed.push(w);
      gaps.push(`${what} (${id}) draws ${missed.map(w => `“${w}”`).join(', ')} and Find can't match it`);
    }
    return gaps;
  }

  const drawn = await drawnOnPage();
  assert(
    drawn.some(d => d.id === 'ex-wire' && d.nodes.length),
    'the wire’s example draws words, or nothing below checks them',
  );
  const gaps = await gapsIn(drawn, id => cards.find(c => c.id === id)?.type);
  assert.strictEqual(gaps.length, 0, `Find misses words that cards and wires draw:\n  ${gaps.join('\n  ')}\n`);

  // the demo project's boards, each opened as the library opens one
  const missed: string[] = [];
  for (const b of demo) {
    await page.evaluate(id => window.__fenmyr.openBoard(id), b.id);
    await page.waitForFunction(
      ({ id, n }) => window.__fenmyr.curBoard()?.id === id && document.querySelectorAll('#cards .card').length === n,
      { id: b.id, n: b.cards.length },
    );
    await still(page);
    await openFind();
    const found = await gapsIn(await drawnOnPage(), id => b.cards.find(c => c.id === id)?.type);
    missed.push(...found.map(g => `${b.file}: ${g}`));
  }
  assert.strictEqual(missed.length, 0, `Find misses words on the demo project's boards:\n  ${missed.join('\n  ')}\n`);

  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('FIND COVERAGE OK');
} finally {
  await l.close();
  fs.rmSync(data, { recursive: true, force: true });
}
