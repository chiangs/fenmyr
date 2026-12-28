// No word is drawn over the colour of a Splash card. A card's own colour is a hill in a corner, and the words step aside for it: a
// title and the first lines of a note, a list's title, a doc's. Each letter that shows is walked, on notes from 160 to 380 px
// wide with and without a title, at each text size, with words and with lines filled to their edge, with a label, tags and a Due, in a kanban, on lists and on docs, and the check
// fails when a letter's box is inside the hill's own path, which is read from the mask web/style.css cuts it with.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const WORDS =
  'the walkers meet at the car park by the bog road and take the path east until the hut then wait for the guide who brings the map and a flask of coffee for all of them '.repeat(
    2,
  );
const WIDTHS = [160, 200, 240, 300, 380];
const TITLE = 'The walk out and the way home again';
const DUE = '2099-01-01';

type Made = Record<string, unknown> & { id: string; w: number };
// one card of each width in a row, `y` down the board
const row = (name: string, y: number, h: number, more: Record<string, unknown>, widths = WIDTHS): Made[] =>
  widths.map((w, i) => ({
    id: `${name}-${w}`,
    x: widths.slice(0, i).reduce((a, b) => a + b + 40, 0),
    y,
    w,
    h,
    r: 0,
    color: 'mint',
    ...more,
  }));

const inColumn = (id: string, more: Record<string, unknown>): Made => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 220,
  h: 100,
  r: 0,
  color: 'pink',
  ...more,
});

const notes = [
  ...row('short', 0, 90, { type: 'note', body: WORDS.slice(0, 70) }),
  ...row('long', 250, 90, { type: 'note', body: WORDS.slice(0, 300) }),
  ...row('titled', 800, 90, { type: 'note', title: TITLE, body: WORDS.slice(0, 150) }),
  ...row('one-line-title', 1250, 90, { type: 'note', title: 'The way home', body: WORDS.slice(0, 150) }),
  ...row('all-parts', 1700, 90, {
    type: 'note',
    title: TITLE,
    body: WORDS.slice(0, 120),
    label: 'Pinned',
    tags: ['outdoors', 'saturday', 'coffee'],
    due: DUE,
  }),
];
const sized = [0.8, 1.4, 2].flatMap((fs, i) => [
  ...row(`size-${fs}`, i * 1500, 90, { type: 'note', body: WORDS.slice(0, 110), fs }),
  ...row(`size-${fs}-titled`, i * 1500 + 750, 90, { type: 'note', title: TITLE, body: WORDS.slice(0, 80), fs }),
]);
// Letters with a place to break after each, so every line runs as far right as the note lets it, at the widths where the last line
// came nearest the colour
const packed = (letters: number) => [...'nilt'.repeat(30)].slice(0, letters).join('\u200b');
const TIGHT = [160, 174, 193, 199, 223, 286];
const full = [0.8, 1, 1.4, 2].flatMap((fs, i) => [
  ...row(`full-${fs}`, i * 1500, 90, { type: 'note', body: packed(90), fs }, TIGHT),
  ...row(`full-${fs}-titled`, i * 1500 + 750, 90, { type: 'note', title: packed(44), body: packed(90), fs }, TIGHT),
]);
const others = [
  ...row('list', 0, 90, {
    type: 'checklist',
    title: 'What to pack for the walk',
    items: [0, 20, 44].map((o, k) => ({ t: WORDS.slice(o, o + 60 + k * 9), done: false })),
  }),
  ...row('doc', 700, 52, { type: 'doc', title: 'The walk out and the way home again in the rain', body: 'x' }),
  ...row('doc-short', 800, 52, { type: 'doc', title: 'The walk', body: 'x' }),
  {
    id: 'kb',
    type: 'collection',
    x: 0,
    y: 900,
    w: 800,
    h: 600,
    r: 0,
    name: 'This week',
    color: 'white',
    kanban: true,
    kids: ['k1', 'k2', 'k3'],
    colOf: { k1: 0, k2: 1, k3: 2 },
    cols: 3,
    colNames: ['To do', 'Doing', 'Done'],
  },
  inColumn('k1', { body: WORDS.slice(0, 60) }),
  inColumn('k2', { title: 'The way home', body: WORDS.slice(0, 60), tags: ['outdoors', 'saturday'] }),
  inColumn('k3', { body: 'In a column', due: DUE }),
];

type Struck = { cards: number; letters: number; hills: number; struck: string[] };
/** Fits each note and list to its words, as the app does while one is typed, and reads which of their letters are over the hill. */
const read = (page: Page): Promise<Struck> =>
  page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('no canvas');
    const struck = new Map<string, string>(),
      cards = [...document.querySelectorAll<HTMLElement>('#cards .card.styled')];
    let letters = 0,
      hills = 0;
    for (const card of cards) {
      const paper = card.querySelector<HTMLElement>(':scope > .card-paper'),
        content = card.querySelector<HTMLElement>(':scope > .card-content');
      if (!paper || !content) throw new Error('a card with no paper');
      if (!card.matches('.doc, .inside')) {
        card.style.height = 'auto';
        content.style.height = 'auto';
        const need = content.offsetHeight + 2;
        content.style.height = '';
        card.style.height = `${need}px`;
      }
      const hill = getComputedStyle(paper, '::before'),
        d = /<path d='([^']+)'/.exec(decodeURIComponent(hill.maskImage))?.[1];
      if (!d) continue;
      hills++;
      const path = new Path2D(d),
        w = Number.parseFloat(hill.width),
        h = Number.parseFloat(hill.height),
        box = paper.getBoundingClientRect(),
        zoom = box.width / paper.offsetWidth,
        // a place on the page in the mask's own 150 by 130
        left = Number.parseFloat(hill.left),
        top = Number.parseFloat(hill.top),
        over = (x: number, y: number) => {
          const px = (((x - box.left) / zoom - left) * 150) / w,
            py = (((y - box.top) / zoom - top) * 130) / h;
          // at the bottom the hill is turned upside down
          return ctx.isPointInPath(path, px, hill.scale === '1 -1' ? 130 - py : py);
        },
        clip = content.getBoundingClientRect(),
        walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const holder = n.parentElement,
          words = n.textContent ?? '';
        // a Due is drawn over the colour at the bottom right, on a fill of its own
        const chip = holder?.closest('.due');
        if (!holder || (chip && window.__paint(getComputedStyle(chip).backgroundColor)[3] === 1)) continue;
        // a title cut off at the end shows its letters up to the "…", which is drawn in the room it leaves
        const cut = holder.scrollWidth > holder.clientWidth && getComputedStyle(holder).textOverflow === 'ellipsis';
        let end = clip.right;
        if (cut) {
          ctx.font = getComputedStyle(holder).font;
          end = holder.getBoundingClientRect().right - ctx.measureText('…').width * zoom;
        }
        let last: DOMRect | null = null;
        const letter = (r: DOMRect, what: string) => {
          const pad = r.height * 0.2,
            shows = r.top + pad < clip.bottom && r.bottom - pad > clip.top;
          if (!shows) return;
          letters++;
          for (const x of [r.left, r.right])
            for (const y of [r.top + pad, r.bottom - pad])
              if (over(x, y) && !struck.has(card.dataset.id ?? '')) struck.set(card.dataset.id ?? '', what);
        };
        for (let i = 0; i < words.length; i++) {
          if (!words[i]?.trim()) continue;
          const range = document.createRange();
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          const r = range.getBoundingClientRect();
          if (!r.width || (cut && r.right > end)) continue;
          letter(r, words.slice(i, i + 12));
          last = r;
        }
        if (cut && last) letter(new DOMRect(last.right, last.top, ctx.measureText('…').width * zoom, last.height), '…');
      }
    }
    return { cards: cards.length, letters, hills, struck: [...struck].map(([id, what]) => `${id} at "${what}"`) };
  });

const c = checks();
const MODES = [
  { mode: 'light', settings: { theme: 'light', lightTheme: 'default' } },
  { mode: 'dark', settings: { theme: 'dark', darkTheme: 'default' } },
];
const BOARDS = { notes, sized, full, others };
for (const { mode, settings } of MODES)
  for (const corner of ['top', 'bottom'])
    for (const [name, cards] of Object.entries(BOARDS))
      await c.check(`${mode}, ${corner} right, ${name}`, async () => {
        const l = await launch({
          boards: [{ id: 'b', name: 'Words', v: BOARD_FORMAT, cards, links: [], tray: [] }],
          open: 'b',
          settings: { ...settings, cardStyle: 'splash', splashCorner: corner },
        });
        try {
          await installPaint(l.page);
          await still(l.page);
          const got = await read(l.page);
          assert.deepStrictEqual(got.struck, [], 'no letter is over the colour');
          assert.strictEqual(got.hills, got.cards, 'every card has a splash to read');
          assert.ok(got.cards === cards.length - (name === 'others' ? 1 : 0), `every card was read (${got.cards})`);
          assert.ok(got.letters > got.cards * 5, `their letters were read (${got.letters})`);
          assert.deepStrictEqual(l.errors, [], 'no page errors');
        } finally {
          await l.close();
        }
      });
await c.check(
  'a title that wraps keeps its lines, off the body in a full note and on the card beside Myra',
  async () => {
    const note = (id: string, x: number, more: object) => ({
      ...{ id, type: 'note', x, y: 0, w: 240, h: 130, r: 0, color: 'mint', title: TITLE, body: WORDS.slice(0, 300) },
      ...more,
    });
    const l = await launch({
      boards: [
        {
          id: 'b',
          name: 'Words',
          v: BOARD_FORMAT,
          cards: [note('full', 0, {}), note('myra', 300, { myra: true, title: `${TITLE} and once more` })],
          links: [],
          tray: [],
        },
      ],
      open: 'b',
      settings: { theme: 'light', cardStyle: 'splash' },
    });
    try {
      await still(l.page);
      const [full, myra] = await l.page.evaluate(() =>
        ['full', 'myra'].map(id => {
          const box = (sel: string) => {
            const el = document.querySelector(`#cards [data-id="${id}"] ${sel}`);
            if (!el) throw new Error(`${id} has no ${sel}`);
            const words = document.createRange();
            words.selectNodeContents(el);
            return words.getBoundingClientRect();
          };
          const paper = document.querySelector(`#cards [data-id="${id}"] .card-paper`)?.getBoundingClientRect();
          return { title: box('.note-title'), body: box('.note-body'), right: paper?.right ?? 0 };
        }),
      );
      assert.ok(full && full.title.bottom <= full.body.top + 1, `off the body: ${JSON.stringify(full)}`);
      assert.ok(myra && myra.title.right < myra.right, `on the card: ${JSON.stringify(myra)}`);
    } finally {
      await l.close();
    }
  },
);
await c.check('a note is typed in as ever, and its saved words have nothing of the room for the splash', async () => {
  const l = await launch({
    boards: [
      {
        id: 'b',
        name: 'Words',
        v: BOARD_FORMAT,
        cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 240, h: 120, r: 0, color: 'mint', body: 'one two' }],
        links: [],
        tray: [],
      },
    ],
    open: 'b',
    settings: { theme: 'light', cardStyle: 'splash' },
  });
  try {
    const { page } = l,
      body = () =>
        page.evaluate(() => {
          const note = window.__fenmyr.board.cards[0];
          return note?.type === 'note' ? note.body : undefined;
        }),
      float = () =>
        page.evaluate(() => {
          const el = document.querySelector('#cards [data-id="n"] .note-body');
          return el ? getComputedStyle(el, '::before').float : '';
        });
    await page.locator('#cards [data-id="n"] .note-body').dblclick();
    await page.waitForFunction(() => document.activeElement?.matches('.note-body[contenteditable="true"]'));
    await page.keyboard.press('Control+Home');
    await page.keyboard.type('zero ');
    assert.strictEqual(await body(), 'zero one two', 'the caret goes to the start, beside the room');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('three');
    assert.strictEqual(await body(), 'zero one two\nthree', 'and to the end');
    await page.keyboard.press('Control+a');
    assert.strictEqual(
      await page.evaluate(() => getSelection()?.toString()),
      'zero one two\nthree',
      'select all takes the words and nothing else',
    );
    assert.strictEqual(await float(), 'right', 'the room is there while it is typed in');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('new');
    assert.strictEqual(await body(), 'new', 'typing over them replaces them');
    await page.keyboard.press('Escape');
    await still(page);
    assert.strictEqual(await body(), 'new', 'and that is what is kept');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});
c.done();
console.log('splashWords ok');
