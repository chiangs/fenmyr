// A new prototype, a process too, opens with every card on its board in view: Myra's stamp, her three notes, the rules and design docs,
// a process's example step, and any cards brought from another board, whole inside the board column and clear of the widgets, the tools, the mode
// card and the board's name, at the largest zoom that holds them. A column too narrow to hold them at a zoom that can
// be read folds the code column, which a new prototype has nothing in yet, to give the board its room.
import assert from 'node:assert';
import fs from 'node:fs';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-fit-');
const l = await launch({ claude: true });
const { page } = l;
const c = checks();
// The lag knob also delays style changes that have no transition. The app measures the stage and the panels over it
// the moment it opens the prototype, and the code column folds at once, so a delay on the columns, the stage or the
// panels would fit the cards to the board as it was before.
const CHANGES_AT_ONCE = '.pr-pane, .stage, .stage header.top, .side, .tools, .mode-card';
if (process.env.FENMYR_MOTION_DELAY)
  await page.addStyleTag({ content: `${CHANGES_AT_ONCE} { transition-delay: 0s !important; }` });

// the smallest zoom that can be read: src/web/proto/welcome.ts
const READABLE = 0.45;

type Box = { left: number; top: number; right: number; bottom: number };
type Look = {
  stage: Box;
  side: Box;
  panels: Box[];
  z: number;
  codeFolded: boolean;
  cards: { type: string; box: Box }[];
};

const look = (): Promise<Look> =>
  page.evaluate(() => {
    const box = (e: Element | null) => {
      const r = e?.getBoundingClientRect();
      return { left: r?.left ?? 0, top: r?.top ?? 0, right: r?.right ?? 0, bottom: r?.bottom ?? 0 };
    };
    return {
      stage: box(document.getElementById('stage')),
      side: box(document.getElementById('side')),
      panels: [
        document.getElementById('tools'),
        document.getElementById('modeCard'),
        document.querySelector('#stage header.top'),
      ]
        .filter(e => e?.checkVisibility())
        .map(box),
      z: window.__fenmyr.view.z,
      codeFolded: !!document.querySelector('[data-p="code"].folded'),
      cards: [...document.querySelectorAll('#cards .card')].map(c => ({
        type: ['note', 'stamp', 'doc', 'screen'].find(t => c.classList.contains(t)) ?? '',
        box: box(c),
      })),
    };
  });

// the room each note has under its words and its tag's chip, so a note neither cuts its words off nor leaves a gap
const room = (): Promise<number[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#cards .card.note')].map(n => {
      const body = n.querySelector<HTMLElement>('.card-content'),
        text = n.querySelector<HTMLElement>('.note-body');
      if (!body || !text) return NaN;
      // the chip sits at the bottom edge of the content, with a gap above it that its height here includes
      const chip = n.querySelector<HTMLElement>('.card-content > .ntags')?.offsetHeight ?? 0;
      return (
        body.clientHeight -
        (text.offsetTop + text.offsetHeight) -
        parseFloat(getComputedStyle(body).paddingBottom) -
        chip
      );
    }),
  );

const resize = async (width: number, height: number) => {
  await l.app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]?.setSize(s.width, s.height), {
    width,
    height,
  });
  await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
  await still(page);
};

// the dialog both ways of starting a prototype end at
const create = async (name: string) => {
  await page.fill('#npName', name);
  await page.click('#npOk');
  await page.waitForFunction(n => window.__fenmyr.curBoard()?.name === n, name);
  await still(page);
};
const newPrototype = async (name: string, kind: 'screens' | 'process' = 'screens') => {
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  if (kind === 'process') await page.click('#npWhat [data-v="process"]');
  await create(name);
};
// cards picked on a plain board, brought to a new prototype as Prototype this does
const prototypeFrom = async (name: string, ids: string[], from = 'plain') => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), from);
  await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, from);
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  // the bar stands aside while the wireframe pieces are out, so its button is pressed from the page
  await page.waitForSelector('[data-sb="prototype"]', { state: 'attached' });
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-sb="prototype"]')?.click());
  await create(name);
};

const union = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map(b => b.left)),
  top: Math.min(...boxes.map(b => b.top)),
  right: Math.max(...boxes.map(b => b.right)),
  bottom: Math.max(...boxes.map(b => b.bottom)),
});

// Every card whole inside the column and right of the widgets, and the zoom the largest that fits: 100%, or the cards
// fill most of the free width or height.
function assertAllInView(v: Look, what: string, count: number) {
  assert.strictEqual(v.cards.length, count, `${what}: the board has ${count} cards`);
  for (const c of v.cards) {
    const { left, top, right, bottom } = c.box;
    assert(left >= v.side.right, `${what}: a ${c.type} starts right of the widgets (${left} against ${v.side.right})`);
    assert(right <= v.stage.right, `${what}: a ${c.type} ends inside the column (${right} against ${v.stage.right})`);
    assert(top >= v.stage.top, `${what}: a ${c.type} starts below the column's top (${top} against ${v.stage.top})`);
    assert(
      bottom <= v.stage.bottom,
      `${what}: a ${c.type} ends above the column's bottom (${bottom} against ${v.stage.bottom})`,
    );
    for (const p of v.panels)
      assert(
        right <= p.left || left >= p.right || bottom <= p.top || top >= p.bottom,
        `${what}: a ${c.type} is clear of the panel at ${JSON.stringify(p)}`,
      );
  }
  // the room between the panels that border the cards: a panel above them bounds it at the top, one beside them at
  // the right
  const all = union(v.cards.map(c => c.box)),
    beside = (p: Box) => p.left < all.right && p.right > all.left,
    level = (p: Box) => p.top < all.bottom && p.bottom > all.top,
    roomTop = Math.max(v.stage.top, ...v.panels.filter(p => beside(p) && p.bottom <= all.top).map(p => p.bottom)),
    roomRight = Math.min(v.stage.right, ...v.panels.filter(p => level(p) && p.left >= all.right).map(p => p.left)),
    wide = (all.right - all.left) / (roomRight - v.side.right),
    tall = (all.bottom - all.top) / (v.stage.bottom - roomTop);
  assert(v.z <= 1, `${what}: never zoomed in past 100%`);
  assert(v.z === 1 || Math.max(wide, tall) > 0.8, `${what}: no smaller than it needs to be (${wide}, ${tall})`);
}

try {
  await page.evaluate(
    async ({ repo }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true },
          { id: 'fa', name: 'Planning', project: 'p1', open: true },
        ],
        order: {},
      });
      await window.Fenmyr.save({
        id: 'plain',
        name: 'Sketches',
        folder: 'fa',
        cards: ['a', 'b', 'c'].map((id, i) => ({
          id,
          type: 'screen',
          x: i * 433,
          y: 0,
          w: 393,
          h: 852,
          device: 'iPhone',
          radius: 44,
          name: `Screen ${id}`,
        })),
        wires: [],
        tray: [],
      });
      // two lanes of two steps joined by arrowed wires, which Prototype this brings to a process
      const lane = (id: string, x: number) => ({
        id,
        type: 'section' as const,
        x,
        y: 0,
        w: 420,
        h: 600,
        r: 0,
        color: 'white',
        name: id,
      });
      const step = (id: string, x: number, body: string) => ({
        id,
        type: 'note' as const,
        x,
        y: 90,
        w: 180,
        h: 76,
        r: 0,
        color: 'white',
        body,
      });
      await window.Fenmyr.save({
        id: 'rough',
        name: 'Rough process',
        folder: 'fa',
        cards: [
          lane('Sponsor', 0),
          lane('Contractor', 520),
          step('n1', 20, 'Ask'),
          step('n2', 220, 'Check'),
          step('n3', 540, 'Fill in'),
          step('n4', 740, 'Decide'),
        ],
        wires: [
          { id: 'w1', a: 'n1', b: 'n2', arrow: true },
          { id: 'w2', a: 'n2', b: 'n3', arrow: true },
          { id: 'w3', a: 'n3', b: 'n4', arrow: true },
        ],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
    },
    { repo },
  );

  // the stamp, three notes and two docs, and on a process board the two steps beside them too
  const NEW = 6,
    NEW_PROCESS = NEW + 2;

  // At the window every test opens in, the board's column is 342 px and the widgets cover nearly all of it, so the code
  // column folds and the cards fit the room that leaves, at a zoom that can be read.
  await newPrototype('Narrow');
  assert(
    (await room()).every(r => r >= 0 && r <= 24),
    `each of the notes holds its words with at most a line to spare (${await room()})`,
  );
  const narrow = await look();
  assert(narrow.codeFolded, 'a column with no room folds the code column');
  assertAllInView(narrow, 'a new prototype at 1440 x 900', NEW);
  assert(narrow.z >= READABLE, `at a zoom that can be read (${narrow.z})`);

  // a process board's notes are taller, and fit the same way: each holds its words, and every card is in view
  await newPrototype('Narrow process', 'process');
  assert(
    (await room()).every(r => r >= 0 && r <= 24),
    `each of a process board's notes holds its words with at most a line to spare (${await room()})`,
  );
  const processBoard = await look();
  assertAllInView(processBoard, 'a new process at 1440 x 900', NEW_PROCESS);
  assert(processBoard.z >= READABLE, `at a zoom that can be read (${processBoard.z})`);

  // a window with room for every column: a screens board keeps its code column open, and a process board's starts
  // folded, since its code is for checking a build and not for shaping the process
  await resize(2200, 900);
  await newPrototype('Room');
  await c.check('a screens board with room keeps its code column open', async () => {
    assert.strictEqual((await look()).codeFolded, false);
  });
  // a process's code is for checking a build, so its column starts folded even where there is room for it
  await newPrototype('Room process', 'process');
  await c.check('a process board starts with its code column folded', async () => {
    assert.strictEqual((await look()).codeFolded, true);
  });
  await c.check('and a column its person opens stays open when they come back to the board', async () => {
    await page.click('[data-p="code"] .pr-strip');
    await page.waitForFunction(() => !document.querySelector('[data-p="code"]')?.classList.contains('folded'));
    const id = await page.evaluate(() => window.__fenmyr.curBoard()?.id ?? '');
    await page.evaluate(() => window.__fenmyr.openBoard('plain'));
    await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'plain');
    await page.evaluate(id => window.__fenmyr.openBoard(id), id);
    await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
    await still(page);
    assert.strictEqual((await look()).codeFolded, false);
  });

  // a wide window and a short, narrower one, each with a column that has room
  for (const [width, height, screens] of [
    [2200, 900, ['a', 'b', 'c']],
    [1700, 700, ['a', 'b']],
  ] as const) {
    await resize(width, height);
    const size = `${width} x ${height}`;
    await newPrototype(`New ${size}`);
    assertAllInView(await look(), `a new prototype at ${size}`, NEW);
    // brought cards sit beside the notes, so they decide the zoom
    await prototypeFrom(`From screens ${size}`, [...screens]);
    const brought = await look();
    assertAllInView(brought, `a prototype made from ${screens.length} screens at ${size}`, NEW + screens.length);
    assert(
      brought.cards.filter(c => c.type === 'screen').length === screens.length,
      `${size}: the screens are on the board`,
    );
  }

  // a process made from a rough one: its sections and steps come beside Myra's notes and clear of the steps beside them, and
  // everything is in view
  await resize(2200, 900);
  await prototypeFrom('From a process', ['Sponsor', 'Contractor'], 'rough');
  const BROUGHT = ['Sponsor', 'Contractor', 'Ask', 'Check', 'Fill in', 'Decide'];
  assertAllInView(await look(), 'a process made from a rough one', NEW_PROCESS + BROUGHT.length);
  await c.check('what a process board brings overlaps neither Myra’s notes nor the steps beside them', async () => {
    const cards = await page.evaluate(() => window.__fenmyr.curBoard().cards.map(x => ({ ...x })));
    const said = (x: (typeof cards)[number]) => (x.type === 'section' ? x.name : x.type === 'note' ? x.body : '') ?? '';
    const [came, mine] = [cards.filter(x => BROUGHT.includes(said(x))), cards.filter(x => !BROUGHT.includes(said(x)))];
    assert.strictEqual(came.length, BROUGHT.length, 'all the brought cards are on the board');
    assert.strictEqual(mine.length, NEW_PROCESS, 'beside Myra’s own cards');
    for (const a of came)
      for (const b of mine)
        assert(
          a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h,
          `“${said(a)}” overlaps a ${b.type} of Myra’s at ${b.x},${b.y}`,
        );
  });
  assert.deepStrictEqual(l.errors, []);
  c.done();
  console.log('WELCOME FIT OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
