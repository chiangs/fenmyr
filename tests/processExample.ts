// A new process board shows how to fill in a step, on two real notes beside the one that says what to put on the board: what
// each part is for, and under it an example with its Label, Title and Body filled in. Both are tagged #ignore, so a build
// leaves each out until its tag is taken off. Myra's own notes start with the tag too, on a screens board as on a process board. A screens board has no example. Taking the tag off
// in the app puts the note among the cards a build is sent, and putting it back takes it out again. The selection bar's
// Label button says what the Label is for on a note of a process prototype, and nothing more on a screens prototype
// or an ordinary board.
import assert from 'node:assert';
import fs from 'node:fs';
import { PROCESS_EXAMPLE, PROCESS_KEY, PROCESS_NOTES, WELCOME_NOTES } from '../src/web/proto/welcomeWords.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

const { work, repo } = freshRepo('fenmyr-example-');
const l = await launch({ claude: true });
const { page } = l;
const c = checks();
// The lag knob also delays style changes that have no transition. A new prototype fits its cards to the board the moment
// it opens, with its code column folded at once, so a delay on the columns or the panels would fit them to the board as
// it was, under the widgets (as tests/welcomeFit.ts has it).
if (process.env.FENMYR_MOTION_DELAY)
  await page.addStyleTag({
    content: '.pr-pane, .stage, .stage header.top, .side, .tools, .mode-card { transition-delay: 0s !important; }',
  });

type Seen = {
  id: string;
  title?: string;
  label?: string;
  body?: string;
  tags?: string[];
  x: number;
  y: number;
  w: number;
};
const notes = (): Promise<Seen[]> =>
  page.evaluate(() =>
    window.__fenmyr
      .curBoard()
      .cards.flatMap(x =>
        x.type === 'note'
          ? [{ id: x.id, title: x.title, label: x.label, body: x.body, tags: x.tags, x: x.x, y: x.y, w: x.w }]
          : [],
      ),
  );
const byTitle = async (title: string) => {
  const found = (await notes()).find(n => n.title === title);
  assert.ok(found, `the board has a note titled “${title}”`);
  return found;
};
// what a build from nothing selected would take: how many cards it sends, as the estimate under the chat counts them
const sent = () =>
  page.evaluate(() => window.__fenmyr.buildUse([], 200_000).parts.find(p => p.kind === 'cards')?.count ?? 0);
const newPrototype = async (name: string, kind: 'screens' | 'process') => {
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  if (kind === 'process') await page.click('#npWhat [data-v="process"]');
  await page.fill('#npName', name);
  await page.click('#npOk');
  await page.waitForFunction(n => window.__fenmyr.curBoard()?.name === n, name);
  await still(page);
};
const select = async (id: string) => {
  await page.evaluate(id => {
    window.__fenmyr.selectOnly([id]);
    window.__fenmyr.applyToolbar();
  }, id);
  await still(page);
};
// the shared tooltip moves a button's title to data-tt once it has seen it
const labelTip = () =>
  page.evaluate(() => {
    const b = document.querySelector('#selbar [data-sb="label"]');
    return b?.getAttribute('data-tt') ?? b?.getAttribute('title') ?? null;
  });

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
        name: 'Plain',
        folder: 'fa',
        cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 140, body: 'A note' }],
        wires: [],
        tray: [],
      });
      await window.__fenmyr.refreshBoards();
    },
    { repo },
  );

  await newPrototype('Steps', 'process');
  await c.check('a new process board has the example step, with its Label, Title, Body and tag', async () => {
    const example = await byTitle(PROCESS_EXAMPLE.title);
    assert.deepStrictEqual(
      [example.label, example.body, example.tags, example.w],
      ['HR', 'Compares the details with our records, takes 3 days', ['ignore'], 220],
    );
  });
  await c.check('above it a card says what each part is for, in the part itself, and is tagged too', async () => {
    const key = await byTitle('What happens');
    assert.match(key.label ?? '', /^Who does it/);
    assert.match(key.body ?? '', /^The details, and how long it takes\./);
    assert.deepStrictEqual(key.tags, ['ignore']);
  });
  await c.check('they stand right of the note on what to put on the board, from its top down', async () => {
    const [key, example, beside] = [
      await byTitle(PROCESS_KEY.title),
      await byTitle(PROCESS_EXAMPLE.title),
      await byTitle('What to put on the board'),
    ];
    assert.deepStrictEqual([key.x, key.y], [beside.x + beside.w + 40, beside.y]);
    assert.deepStrictEqual([example.x, example.y], [key.x, key.y + PROCESS_KEY.h + 40]);
  });
  await c.check('it shows its Label and its tag’s chip, and no note is cut off', async () => {
    const example = await byTitle(PROCESS_EXAMPLE.title);
    const drawn = await page.evaluate(id => {
      const card = document.querySelector(`#cards .card[data-id="${id}"]`);
      return {
        label: card?.querySelector('.card-label')?.textContent,
        chips: [...(card?.querySelectorAll('.ntags i') ?? [])].map(i => i.firstChild?.textContent),
      };
    }, example.id);
    assert.deepStrictEqual(drawn, { label: 'HR', chips: ['#ignore'] });
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#cards .card.note .card-content')]
        .filter(b => b.scrollHeight > b.clientHeight + 1)
        .map(b => b.closest('.card')?.querySelector('.note-title')?.textContent),
    );
    assert.deepStrictEqual(cut, [], 'every note holds its words and its chip');
  });
  await c.check('all of Myra’s notes on it start tagged, and say what the tag does', async () => {
    const mine = (await notes()).filter(n => PROCESS_NOTES.some(p => p.title === n.title));
    assert.strictEqual(mine.length, PROCESS_NOTES.length);
    for (const n of mine) assert.deepStrictEqual(n.tags, ['ignore'], `“${n.title}” starts tagged`);
    assert.match(
      (await byTitle('What to put on the board')).body ?? '',
      /I skip notes and Docs tagged #ignore when I build\./,
    );
  });

  await c.check(
    'taking the example’s tag off puts it among what a build is sent, and putting it back takes it out',
    async () => {
      const example = await byTitle(PROCESS_EXAMPLE.title);
      const before = await sent();
      await select(example.id);
      await page.click(`#cards .card[data-id="${example.id}"] .nt-x`);
      await quiet(page, { motion: false });
      assert.strictEqual((await byTitle(PROCESS_EXAMPLE.title)).tags, undefined, 'the tag is gone from the card');
      assert.strictEqual(await sent(), before + 1, 'the build is sent the note');
      await page.evaluate(id => {
        const t = window.__fenmyr.curBoard().cards.find(x => x.id === id);
        if (t?.type === 'note') t.tags = ['Ignore'];
      }, example.id);
      assert.strictEqual(await sent(), before, 'and with the tag back, in any case, it is not');
    },
  );

  await c.check('the Label button says what the Label is for on a note of a process prototype', async () => {
    await select((await byTitle('What to put on the board')).id);
    assert.strictEqual(await labelTip(), 'Add a label: who does this step');
    await select((await byTitle('A new process? Let’s map it')).id);
    assert.strictEqual(await labelTip(), 'Remove the label', 'and says the same as ever once it has one');
  });

  await newPrototype('Screens', 'screens');
  await c.check('a new screens board has no example, and its notes start tagged too', async () => {
    const all = await notes();
    assert.deepStrictEqual(all.map(n => n.title).sort(), WELCOME_NOTES.map(n => n.title).sort());
    for (const n of all) assert.deepStrictEqual(n.tags, ['ignore']);
    assert.strictEqual(await sent(), 1, 'a build from nothing selected is sent only Myra’s stamp');
  });
  await c.check('and its Label button says only that', async () => {
    await select((await byTitle('What I see, and what I don’t')).id);
    assert.strictEqual(await labelTip(), 'Add a label');
  });

  await page.evaluate(() => window.__fenmyr.openBoard('plain'));
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'plain');
  await c.check('and so does an ordinary board’s', async () => {
    await select('n');
    assert.strictEqual(await labelTip(), 'Add a label');
  });
  assert.deepStrictEqual(l.errors, []);
  c.done();
  console.log('PROCESS EXAMPLE OK');
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
