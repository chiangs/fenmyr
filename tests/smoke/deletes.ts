import type { Page } from 'playwright';
import { savesQuiet } from '../support/saves.ts';
import { still } from '../support/settled.ts';
import type { Smoke } from './kit.ts';

const WAIT = 8000;

// The page has finished what an open or a delete began: the sidebar draws the board that is open, and after a delete
// no row still names what went. The row goes last, once the file is removed and the sidebar is drawn again. A wait that
// runs out is left to the check that reads the state, so it fails by name.
async function opened(page: Page, id: string, name: string) {
  await page
    .waitForFunction(
      a =>
        window.__fenmyr.board.id === a.id &&
        document.querySelector('#boards .board-row.on')?.textContent?.trim() === a.name,
      { id, name },
      { timeout: WAIT },
    )
    .catch(() => undefined);
  await still(page);
}

async function deleted(page: Page, gone: string, was = '') {
  await page
    .waitForFunction(
      ({ gone, was }) => {
        const shown = [...document.querySelectorAll('#boards .board-row, #boards .node-head')];
        const open = document.querySelector('#boards .board-row.on')?.textContent?.trim();
        const left = !was || (window.__fenmyr.board.id !== was && open === window.__fenmyr.board.name);
        return left && !shown.some(e => e.textContent?.includes(gone));
      },
      { gone, was },
      { timeout: WAIT },
    )
    .catch(() => undefined);
  await still(page);
}

// deleting a project, a folder or a board asks the same question: both lines, the name on the red button, cancel closes it
export async function deleteConfirm(t: Smoke) {
  const { page } = t;
  await page.evaluate(async () => {
    await Fenmyr.saveFolders({
      projects: [{ id: 'dp', name: 'Del project', color: 'pink', open: true }],
      folders: [{ id: 'df', name: 'Del folder', project: 'dp', open: true }],
    });
    await Fenmyr.save({ id: 'dbd', name: 'Del board', folder: 'df', cards: [], wires: [] });
    await window.__fenmyr.refreshBoards();
  });
  const asked = async (target: string) => {
    await page.locator(target).first().click({ button: 'right' });
    await page.locator('#rowMenu [data-m="del"]').click();
    await still(page);
    return page.evaluate(() => {
      const m = document.getElementById('rowMenu'),
        yes = m?.querySelector<HTMLElement>('[data-m="yes"]');
      return {
        question: m?.querySelector('.rm-q')?.textContent ?? '',
        sub: m?.querySelector('.rm-sub')?.textContent ?? '',
        label: yes?.textContent ?? '',
        red: yes ? getComputedStyle(yes).backgroundColor : '',
        // the colour --danger-fill computes to, read off a probe, as the page paints it
        want: (() => {
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.background = 'var(--danger-fill)';
          const c = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return c;
        })(),
        wide: (m?.getBoundingClientRect().width ?? 0) >= 340,
      };
    });
  };
  const project = await asked('.node.project > .node-head:has-text("Del project")');
  await page.locator('#rowMenu [data-m="no"]').click();
  const closed = (await page.locator('#rowMenu').count()) === 0;
  const folder = await asked('.node.folder > .node-head:has-text("Del folder")');
  await page.locator('#rowMenu [data-m="no"]').click();
  const board = await asked('.board-row:has-text("Del board")');
  // the one danger fill, which the menu's red button shares with Settings' (it had its own, 0.015 apart, until #251)
  const SUB = 'This can’t be undone.';
  t.checkAll('deleteConfirm', {
    project:
      project.question === 'Delete “Del project” and the 1 board inside it?' &&
      project.label === 'Delete “Del project”',
    folder:
      folder.question === 'Delete “Del folder” and the 1 board inside it?' && folder.label === 'Delete “Del folder”',
    board: board.question === 'Delete “Del board”?' && board.label === 'Delete “Del board”',
    secondLine: [project, folder, board].every(c => c.sub === SUB),
    red: [project, folder, board].every(c => c.red === c.want),
    wide: [project, folder, board].every(c => c.wide),
    cancelCloses: closed,
  });
  await page.locator('#rowMenu [data-m="yes"]').click();
  await deleted(page, 'Del board');
  t.checkAll('deleteConfirmDeletes', {
    gone: (await page.locator('.board-row:has-text("Del board")').count()) === 0,
  });
  await page.evaluate(async () => {
    await Fenmyr.saveFolders({ projects: [], folders: [] });
    await window.__fenmyr.refreshBoards();
  });
}

// deleting the board you are on: its neighbour opens, the deleted one is gone for good (even with an edit still waiting to save), and the last board leaves a fresh one
export async function deleteCurrent(t: Smoke) {
  const { page } = t;
  await page.evaluate(async () => {
    const boards: [string, string, string | undefined][] = [
      ['dc1', 'DC One', undefined],
      ['dc2', 'DC Two', undefined],
      ['dc3', 'DC Three', undefined],
      ['dca', 'DCF A', 'dcf'],
      ['dcb', 'DCF B', 'dcf'],
    ];
    for (const [id, name, folder] of boards)
      await Fenmyr.save({
        id,
        name,
        ...(folder ? { folder } : {}),
        cards: [],
        wires: [],
        tray: [],
        trayWires: [],
        palette: [],
      });
    await Fenmyr.saveFolders({ projects: [], folders: [{ id: 'dcf', name: 'DC folder', open: true }] });
    await window.__fenmyr.refreshBoards();
  });
  const rows = async (scope: string) =>
      (await page.locator(`${scope} .board-row`).allTextContents()).map(x => x.trim()),
    current = () => page.evaluate(() => window.__fenmyr.board.name),
    onDisk = (id: string) => page.evaluate(async id => (await Fenmyr.list()).some(b => b.id === id), id),
    // gone is the name on the row or folder that goes. The rows of scope are read in the same task as the click that
    // confirms, because the open board's autosave (400 ms after an edit) moves it to the top of the list, and a read
    // that waits for the click on a slow runner finds the list in the old order while the app uses the new one.
    del = async (target: string, gone: string, scope = '') => {
      const was = await page.evaluate(() => window.__fenmyr.board.id);
      await page.locator(target).first().click({ button: 'right' });
      await page.locator('#rowMenu [data-m="del"]').click();
      const listed = await page.evaluate(scope => {
        const names = [...document.querySelectorAll(`${scope} .board-row`)].map(e => e.textContent?.trim() ?? '');
        document.querySelector<HTMLElement>('#rowMenu [data-m="yes"]')?.click();
        return names;
      }, scope);
      await deleted(page, gone, was);
      return listed;
    };
  // 1) the open board, with an edit still waiting to save, among the loose boards: the next one down opens
  await page.evaluate(() => window.__fenmyr.openBoard('dc2'));
  await opened(page, 'dc2', 'DC Two');
  await page.evaluate(() => window.__fenmyr.newNote(0, 0));
  await page.keyboard.type('unsaved words');
  await page.keyboard.press('Escape');
  const loose = await del('.loose-zone .board-row:has-text("DC Two")', 'DC Two', '.loose-zone'),
    at = loose.indexOf('DC Two'),
    expected1 = loose[at + 1] ?? loose[at - 1];
  // The delete opens the next board first, which writes the edit that was waiting (nextBoard.ts), so nothing is left to
  // write. A save left waiting would write the deleted board back; this waits for it to land, and the disk is read after.
  await savesQuiet(page, 'the open board');
  const first = { now: await current(), disk: await onDisk('dc2'), rows: await rows('#boards') };
  // 2) the last board of a folder: the one above it opens
  const inFolder = await rows('.node.folder:has-text("DC folder")'),
    last = inFolder[inFolder.length - 1] ?? '',
    lastId = last === 'DCF A' ? 'dca' : 'dcb';
  await page.evaluate(id => window.__fenmyr.openBoard(id), lastId);
  await opened(page, lastId, last);
  await del(`.node.folder .board-row:has-text("${last}")`, last);
  const second = { now: await current(), expected: inFolder[inFolder.length - 2] };
  // 3) the folder the open board is in: the first board left in the sidebar opens
  await del('.node.folder > .node-head:has-text("DC folder")', 'DC folder');
  const remaining = await rows('#boards'),
    third = { now: await current(), expected: remaining[0] };
  t.checkAll('deleteCurrent', {
    nextDown: first.now === expected1,
    goneForGood: !first.disk && !first.rows.includes('DC Two'),
    upWhenLast: second.now === second.expected,
    folderDelete: third.now === third.expected && !remaining.includes('DCF A') && !remaining.includes('DCF B'),
  });
  await page.evaluate(async () => {
    for (const id of ['dc1', 'dc3']) await Fenmyr.remove(id);
    await Fenmyr.saveFolders({ projects: [], folders: [] });
    await window.__fenmyr.refreshBoards();
  });
}

// the last board: deleting it leaves a fresh one, and says so. Runs after everything else, because it empties the library.
export async function deleteLastBoard(t: Smoke) {
  const { page } = t;
  // Open the board first: leaving the one before writes its waiting save, which would bring it back if the others were
  // removed already, and leave two boards in the library.
  await page.evaluate(async () => {
    await Fenmyr.save({ id: 'dlast', name: 'Last one', cards: [], wires: [], tray: [], trayWires: [], palette: [] });
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('dlast');
  });
  await opened(page, 'dlast', 'Last one');
  await page.evaluate(async () => {
    for (const b of await Fenmyr.list()) if (b.id !== 'dlast') await Fenmyr.remove(b.id);
    await Fenmyr.saveFolders({ projects: [], folders: [] });
    await window.__fenmyr.refreshBoards();
  });
  await page.waitForFunction(() => document.querySelectorAll('#boards .board-row').length === 1, null, {
    timeout: WAIT,
  });
  await still(page);
  // an earlier check leaves Myra quiet, and a quiet Myra doesn't chirp
  await page.evaluate(() => window.__fenmyr.setGreet(false, 'normal'));
  const was = await page.evaluate(() => window.__fenmyr.board.id);
  await page.locator('.loose-zone .board-row').first().click({ button: 'right' });
  await page.locator('#rowMenu [data-m="del"]').click();
  await page.locator('#rowMenu [data-m="yes"]').click();
  await deleted(page, 'Last one', was);
  const after = await page.evaluate(async () => ({
    id: window.__fenmyr.board.id,
    name: window.__fenmyr.board.name,
    n: (await Fenmyr.list()).length,
    said: document.body.textContent?.includes('That was your last board') ?? false,
  }));
  t.checkAll('deleteLastBoard', {
    fresh: after.id !== was && after.name === 'My first board' && after.n === 1,
    says: after.said,
  });
}
