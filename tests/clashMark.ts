// The mark of a board that keeps clashes from the other computer (#1038), in the board list and on Home, and the
// tooltips of it and of a project's repo mark. A closed folder holding such a board is marked and an open one isn't;
// the board's own mark says how many changes wait, or that the other computer took it out; a click opens the board with
// its review; settling the clashes takes the mark away at once; and each tooltip says what its mark means, whole, in the
// shared tooltip, with the same words as the mark's name and no title.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo } from './support/prototype.ts';
import { quiet } from './support/settled.ts';
import { tipKit } from './support/tipSeen.ts';

const { repo } = freshRepo('fenmyr-clashmark-');
const at = new Date(2026, 11, 16, 13, 2).getTime();
const note = (id: string) => ({ id, type: 'note', x: 100, y: 100, w: 200, h: 120, title: id, body: 'here' });
const field = (card: string) => ({
  kind: 'field',
  at: ['card', card, 'body'],
  take: [{ path: ['card', card, 'body'], was: 'here', now: 'there' }],
  when: at,
});
const boards: Board[] = [
  { id: 'loose', name: 'Loose', cards: [], wires: [], tray: [] },
  {
    id: 'clashed',
    name: 'Clashed',
    folder: 'ideas',
    cards: [note('n1'), note('n2')],
    wires: [],
    tray: [],
    clashes: [field('n1'), field('n2')],
  },
  { id: 'calm', name: 'Calm', folder: 'ideas', cards: [], wires: [], tray: [] },
  {
    id: 'gone',
    name: 'Gone',
    folder: 'later',
    cards: [],
    wires: [],
    tray: [],
    clashes: [{ kind: 'removedThere', at: [], take: [], when: at }],
  },
];

const l = await launch();
const { page } = l;
const { seen } = tipKit(page);
const c = checks();
const row = (name: string) => page.locator('#boards .board-row', { hasText: name });
const folder = (name: string) => page.locator('#boards .node.folder', { hasText: name }).first();
// a mark's tooltip, its name and whether it keeps a title as well, when it shows
const markOf = async (selector: string) =>
  page.evaluate(selector => {
    const el = document.querySelector<HTMLElement>(selector);
    return el?.checkVisibility()
      ? { tip: el.dataset.tip ?? '', name: el.getAttribute('aria-label') ?? '', titled: el.hasAttribute('title') }
      : null;
  }, selector);
// the Ideas folder's mark, which lists the boards it stands for
const IDEAS = '#boards .node.folder .clash-mark[data-group][data-boards~="clashed"]';
try {
  await page.evaluate(
    async ({ boards, repo }) => {
      await window.Fenmyr.saveFolders({
        projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
        folders: [
          { id: 'ideas', name: 'Ideas', project: 'p1', open: false },
          { id: 'later', name: 'Later', project: 'p1', open: true },
        ],
        order: { ideas: ['clashed', 'calm'], later: ['gone'] },
      });
      for (const b of boards) await window.Fenmyr.save(b);
      await window.__fenmyr.refreshBoards();
      // a board outside the folders, so neither is opened to show the board in hand
      await window.__fenmyr.openBoard('loose');
    },
    { boards, repo },
  );
  await quiet(page, { motion: false });

  await c.check('a closed folder holding a board with clashes is marked, and says what the mark means', async () => {
    assert.deepStrictEqual(await markOf(IDEAS), {
      tip: 'Boards in here need a look\n1 board has changes from the other computer to review.',
      name: 'Boards in here need a look. 1 board has changes from the other computer to review.',
      titled: false,
    });
    assert.strictEqual(
      await folder('Later').locator('.node-head .clash-mark').isVisible(),
      false,
      'an open folder isn’t: its rows are',
    );
    await seen('a closed folder’s mark', IDEAS, {
      shot: 'clash-folder',
      at: 'below-start',
      surface: 'library',
      delay: '0.25s',
    });
  });

  await c.check('a board taken out on the other computer says so', async () => {
    assert.deepStrictEqual(await markOf('#boards .board-row [data-boards="gone"]'), {
      tip: 'The other computer took this board out of the project\nClick to keep it here or remove it.',
      name: 'The other computer took this board out of the project. Click to keep it here or remove it.',
      titled: false,
    });
    await seen('a board’s mark', '#boards .board-row [data-boards="gone"]', {
      shot: 'clash-board',
      at: 'below-start',
      surface: 'library',
      delay: '0.25s',
    });
  });

  await c.check('opened, the folder shows the board’s own mark, and a click on it opens the review', async () => {
    await folder('Ideas').locator('.node-head .fname').click();
    await quiet(page, { motion: false });
    assert.strictEqual(await folder('Ideas').locator('.node-head .clash-mark').isVisible(), false);
    assert.strictEqual(
      (await markOf('#boards .board-row [data-boards="clashed"]'))?.tip,
      'The other computer changed this board too\n2 changes need a look. Click to review them.',
    );
    assert.strictEqual(await row('Calm').locator('.clash-mark').isVisible(), false, 'a board without clashes isn’t');
    await row('Clashed').locator('.clash-mark').click();
    await page.locator('#clashReview').waitFor();
    assert.strictEqual(await page.evaluate(() => window.__fenmyr.curBoard()?.id), 'clashed');
  });

  await c.check('settling them takes the mark away at once', async () => {
    // read in the same turn as the click, before the list is drawn again from the saved board
    const left = await page.evaluate(() => {
      document.querySelector<HTMLElement>('#clashReview [data-cr="keepAll"]')?.click();
      return document
        .querySelector<HTMLElement>('#boards .board-row .clash-mark[data-boards="clashed"]')
        ?.checkVisibility();
    });
    assert.strictEqual(left, false);
    await quiet(page, { motion: false });
    assert.strictEqual(
      await row('Clashed').locator('.clash-mark').isVisible(),
      false,
      'nor once the list is drawn again',
    );
  });

  await c.check('a project’s repo mark says what it means, then what waits', async () => {
    fs.mkdirSync(path.join(repo, 'prototypes'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'prototypes', 'notes.md'), 'a file to commit');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const mark = '#boards .node.project .repo-mark';
    await page.locator(mark).waitFor();
    const got = await markOf(mark);
    assert.match(got?.tip ?? '', /^Waiting in this project’s repo\n.+ to commit\. Click to open the git bar\.$/);
    assert.strictEqual(got?.name, got?.tip.replace('\n', ': '));
    assert.strictEqual(got?.titled, false, 'no title as well');
    await seen('the repo mark', mark, { at: 'below-start', surface: 'library', delay: '0.25s', shot: 'repo' });
  });

  await c.check('Home counts the boards that need a look, and marks them', async () => {
    await page.evaluate(() => window.__fenmyr.openHome('all'));
    await quiet(page, { motion: false });
    assert.match(
      (await page.locator('#homeGrid .tile.project small').first().textContent()) ?? '',
      /· 1 needs a look$/,
      'the board taken out still waits',
    );
    await page.evaluate(() => window.__fenmyr.openHome('folder:later'));
    await quiet(page, { motion: false });
    assert.ok(
      await page.locator('#homeGrid .tile.board', { hasText: 'Gone' }).locator('.clash-mark').isVisible(),
      'and its card is marked',
    );
    await seen('a board card’s mark', '#homeGrid .tile.board .clash-mark', {
      at: 'below-start',
      surface: 'library',
      delay: '0.25s',
      shot: 'clash-tile',
    });
  });
} finally {
  await l.close();
}
c.done();
