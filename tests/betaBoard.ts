// The Beta testing board in the app. A beta build makes it once when onboarding ends, by any of its four exits (the tour
// finished, the tour ended, I'll explore on my own, Skip setup), in a Beta project and without opening it: a second exit
// makes none, a deleted board does not come back and a release build makes none. Myra's closing line after the finished
// tour offers it first, and after the other exits she says she made it. The beta's news card opens it, or makes it first.
// The stable 1.1.0's news card offers the demo project, so it never offers the board.
// Templates → Plan → Beta testing adds it on any build, with the This build note filled in. Every board has ids of its own,
// and one exported as a zip comes back with every card.
// The beta and the release are each the real app run from a copy of this folder whose package.json says so
// (tests/support/appCopy.ts), so the test holds whether this folder says 1.1.0-beta.1 or a stable version.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import file from '../src/web/content/betaBoard.json' with { type: 'json' };
import { thisBuildLine } from '../src/web/content/betaBoard.ts';
import { appCopy } from './support/appCopy.ts';
import { type Launched, launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { still } from './support/settled.ts';
import { ending, look, next, startTour, toStep } from './support/tour.ts';
import { dialogsAnswer } from './support/zipKit.ts';
import { exportRow, importFromHome, readBoards, saidSaved } from './support/zipUi.ts';

const failed: string[] = [];
// a word after the file name runs only the checks with it in their name
const only = process.argv[2] ?? '';
const check = async (name: string, f: () => Promise<void>) => {
  if (!name.includes(only)) return;
  try {
    await f();
    console.log(`ok  ${name}`);
  } catch (e) {
    failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`FAIL  ${name}`);
  }
};

const BETA = '1.1.0-beta.1';
// a version with no prerelease part; the folder itself is a beta until the first stable release
const RELEASE = '1.0.0';
const NAME = 'Beta testing';
const CARDS = file.cards.length + file.tray.length;
const MADE = 'I made you a Beta testing board in the Beta project ✦';
const OPEN = 'Open the Beta testing board';

// the real app, run as the beta or as a release: a copy of this folder whose package.json says so
async function app(version: string, f: (l: Launched) => Promise<void>, more: Parameters<typeof launch>[0] = {}) {
  const copy = appCopy(version);
  const l = await launch({ dir: copy.dir, ...more });
  try {
    await f(l);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
    copy.remove();
  }
}

// the ways out of onboarding, as a person takes each
const toSetup = async (page: Page) => {
  await page.evaluate(() => window.__fenmyr.openSetup());
  await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
};
const toLast = async (page: Page) => {
  while (!(await page.evaluate(() => document.getElementById('onboard')?.classList.contains('last'))))
    await page.click('#obNext');
};
const EXITS: Record<string, (page: Page) => Promise<void>> = {
  'the tour finished': async page => {
    await startTour(page);
    for (let i = 0; i < 8 && (await look(page)).on; i++) await next(page);
  },
  'the tour ended': async page => {
    await toStep(page, 'connect');
    await page.click('#coachSkip');
  },
  "I'll explore on my own": async page => {
    await toSetup(page);
    await toLast(page);
    await page.click('#obExplore');
  },
  'Skip setup': async page => {
    await toSetup(page);
    await page.click('#obSkip');
  },
};
// the board is made, or left alone, by the time this returns
const idle = (page: Page) => page.evaluate(() => window.__fenmyr.betaBoardIdle());
const leave = async (page: Page, how: string) => {
  await EXITS[how]?.(page);
  await idle(page);
  await still(page);
};

// what the library holds of the beta's board: the boards called that, the projects called Beta, and where each board sits
async function held(page: Page) {
  const s = await stored(page);
  const boards = s.boards.filter(b => b.name === NAME);
  const projects = s.projects.filter(p => p.name === 'Beta');
  const projectOf = (b: { folder?: string | null }) => s.folders.find(f => f.id === b.folder)?.project;
  return { boards, projects, inBeta: boards.map(b => projects.some(p => p.id === projectOf(b))) };
}
const cardsOf = (page: Page, id: string) => page.evaluate(async i => (await Fenmyr.load(i))?.cards ?? [], id);
const colourOf = (page: Page, id: string) => page.evaluate(async i => (await Fenmyr.load(i))?.color, id);
const sees = (page: Page) =>
  page.evaluate(() => ({ id: window.__fenmyr.curBoard().id, name: window.__fenmyr.curBoard().name }));
const offers = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('#mActs button')].map(b => b.textContent ?? ''));
const bubbleHolds = (page: Page, text: string) =>
  page.waitForFunction(
    t =>
      document.getElementById('mBubble')?.classList.contains('on') &&
      document.getElementById('mSay')?.textContent === t,
    text,
  );
const opened = async (page: Page, id: string) => {
  await page.waitForFunction(i => window.__fenmyr.curBoard().id === i, id);
  await still(page);
};
const thisBuild = async (page: Page, id: string) => {
  const note = (await cardsOf(page, id)).find(c => c.type === 'note' && c.title === 'This build');
  return note?.type === 'note' ? note.body : undefined;
};
const expectedLine = async (page: Page, channel: 'stable' | 'beta') =>
  thisBuildLine(await page.evaluate(() => Fenmyr.appBuild()), channel);
// the person leaves the board and deletes it
const deleteBoard = async (page: Page, id: string, goTo: string) => {
  await page.evaluate(
    async ([gone, to]) => {
      await window.__fenmyr.openBoard(to ?? '');
      await Fenmyr.remove(gone ?? '');
      await window.__fenmyr.refreshBoards();
    },
    [id, goTo],
  );
};

for (const how of Object.keys(EXITS)) {
  await check(`a beta build makes the board once when onboarding ends with ${how}`, async () => {
    await app(BETA, async ({ page }) => {
      const home = (await sees(page)).id;
      await leave(page, how);
      const one = await held(page);
      assert.strictEqual(one.boards.length, 1, 'one board');
      assert.deepStrictEqual(one.inBeta, [true], 'in a project called Beta');
      assert.strictEqual(one.projects.length, 1, 'which is the only one');
      const id = one.boards[0]?.id ?? '';
      assert.strictEqual((await cardsOf(page, id)).length, CARDS, 'with every card of the file');
      // a new board's colour is random, so each of the four exits would pick Fjord only one time in six without it
      assert.strictEqual(await colourOf(page, id), 'sky', 'always Fjord');
      assert.strictEqual(await thisBuild(page, id), await expectedLine(page, 'beta'), 'and This build filled in');
      assert.match((await thisBuild(page, id)) ?? '', /^Fenmyr 1\.1\.0-beta\.1 · Commit 0123456 · Channel: Beta · /);
      assert.strictEqual((await sees(page)).id, home, 'the board it made is not opened');
      if (how !== 'the tour finished') {
        await bubbleHolds(page, MADE);
        assert.deepStrictEqual(await offers(page), ['Open it'], 'she says she made it, and offers it');
        await page.locator('#mActs button', { hasText: 'Open it' }).click();
        await opened(page, id);
        assert.strictEqual((await sees(page)).name, NAME);
        // the board is too big to read whole, so it opens on its first section
        assert.ok((await page.evaluate(() => window.__fenmyr.view.z)) > 0.5, 'close enough to read');
      }
      // another way out, and the same one again, make nothing more
      for (const again of [how, 'Skip setup']) {
        await leave(page, again);
        assert.strictEqual((await held(page)).boards.length, 1, `${again} again makes no second board`);
      }
      // a board that was deleted does not come back
      await deleteBoard(page, id, home);
      assert.strictEqual((await held(page)).boards.length, 0, 'it is deleted');
      await leave(page, how);
      assert.strictEqual((await held(page)).boards.length, 0, 'and an exit does not make it again');
    });
  });
}

await check("the finished tour's closing line offers the board first and Open it opens it", async () => {
  for (const [thinking, rest] of [
    [false, ['Set it up', 'Not now']],
    [true, ['Brainstorm with me', 'Build me a landing page']],
  ] as const) {
    await app(
      BETA,
      async ({ page }) => {
        const end = await ending(page);
        assert.deepStrictEqual(end.offers, [OPEN, ...rest], `thinking ${thinking ? 'on' : 'off'}: hers follow it`);
        assert.ok(end.words.startsWith("You're ready"), 'her line is as it was');
        await idle(page);
        const [board] = (await held(page)).boards;
        assert.ok(board, 'the board is made by then');
        await page.locator('#mActs button', { hasText: OPEN }).click();
        await opened(page, board.id);
        assert.strictEqual((await sees(page)).name, NAME);
        assert.strictEqual((await held(page)).boards.length, 1, 'and opening it makes no other');
      },
      thinking ? { claude: true, settings: { ai: true } } : { settings: { ai: false } },
    );
  }
});

await check('a release build makes no board and her closing line is as it was', async () => {
  await app(
    RELEASE,
    async ({ page }) => {
      for (const how of Object.keys(EXITS)) {
        await leave(page, how);
        const none = await held(page);
        assert.deepStrictEqual([none.boards.length, none.projects.length], [0, 0], `${how}: nothing made`);
      }
      await ending(page);
      assert.deepStrictEqual(await offers(page), ['Set it up', 'Not now']);
    },
    { settings: { ai: false } },
  );
});

await check('the beta’s news card opens the board, making it in the Beta project if there is none', async () => {
  await app(BETA, async ({ page }) => {
    const home = (await sees(page)).id;
    const card = (seen: string) =>
      page.evaluate(async s => {
        localStorage.setItem('fenmyr:newsSeen', s);
        document.getElementById('news')?.classList.remove('on');
        await window.__fenmyr.maybeNews();
        return {
          on: document.getElementById('news')?.classList.contains('on'),
          button: document.getElementById('newsTry')?.textContent,
        };
      }, seen);
    const press = async () => {
      await page.click('#newsTry');
      await idle(page);
      await still(page);
    };
    assert.deepStrictEqual(
      await card('1.0.0'),
      { on: true, button: OPEN },
      'coming from 1.0.0 the card has the button',
    );
    assert.strictEqual((await held(page)).boards.length, 0, 'nothing is made until it is pressed');
    await press();
    const first = await held(page);
    assert.deepStrictEqual([first.boards.length, first.inBeta], [1, [true]], 'one board, in the Beta project');
    const id = first.boards[0]?.id ?? '';
    await opened(page, id);
    assert.strictEqual(await thisBuild(page, id), await expectedLine(page, 'beta'));
    // pressed again it opens that board and makes no other
    await page.evaluate(h => window.__fenmyr.openBoard(h), home);
    await card('1.0.0');
    await press();
    await opened(page, id);
    assert.strictEqual((await held(page)).boards.length, 1, 'still one');
    // deleted, it is the button that asks for it, so it is made again
    await deleteBoard(page, id, home);
    await card('1.0.0');
    await press();
    const again = await held(page);
    assert.deepStrictEqual([again.boards.length, again.projects.length], [1, 1], 'a new one, in the same project');
    assert.notStrictEqual(again.boards[0]?.id, id);
    await opened(page, again.boards[0]?.id ?? '');
  });
});

await check('the stable 1.1.0’s news card offers the demo project, so it never offers the beta’s board', async () => {
  await app('1.1.0', async ({ page }) => {
    const card = (seen: string) =>
      page.evaluate(async s => {
        localStorage.setItem('fenmyr:newsSeen', s);
        document.getElementById('news')?.classList.remove('on');
        await window.__fenmyr.maybeNews();
        const ok = document.getElementById('newsOk')?.getBoundingClientRect(),
          panel = document.querySelector('#news .ob-panel')?.getBoundingClientRect();
        return {
          on: document.getElementById('news')?.classList.contains('on'),
          button: [document.getElementById('newsTry')?.hidden, document.getElementById('newsTry')?.textContent],
          okOnRight: !!ok && !!panel && panel.right - ok.right < ok.left - panel.left,
        };
      }, seen);
    assert.deepStrictEqual(
      await card('1.0.0'),
      { on: true, button: [false, 'Add the demo project'], okOnRight: true },
      'coming from 1.0.0 the card shows the beta’s news, with the demo project’s button and Love it on the right',
    );
    assert.strictEqual((await card('1.1.0-beta.4')).on, true, 'coming from the last beta the demo project is new');
  });
});

await check('Templates → Plan → Beta testing adds the board on a release build, with ids of its own', async () => {
  await app(RELEASE, async ({ page }) => {
    const home = (await sees(page)).id;
    await page.click('#tools [data-add="tpl"]');
    const group = await page.evaluate(() => {
      const row = document.querySelector('#tplPick [data-starter="Beta testing"]');
      const near = [...(row?.parentElement?.children ?? [])];
      const above = near.slice(0, row ? near.indexOf(row) : 0);
      return above.findLast(e => !e.hasAttribute('data-starter'))?.textContent;
    });
    assert.strictEqual(group, 'Plan', 'it is in the Plan group');
    const add = async (not: string) => {
      await page.evaluate(() => document.querySelector<HTMLElement>('#tplPick [data-starter="Beta testing"]')?.click());
      await page.waitForFunction(
        i => window.__fenmyr.curBoard().name === 'Beta testing' && window.__fenmyr.curBoard().id !== i,
        not,
      );
      await still(page);
      return (await sees(page)).id;
    };
    const one = await add(home);
    const first = await cardsOf(page, one);
    assert.strictEqual(first.length, CARDS);
    assert.strictEqual(
      await thisBuild(page, one),
      await expectedLine(page, 'stable'),
      'This build says the release it is',
    );
    assert.match((await thisBuild(page, one)) ?? '', /^Fenmyr 1\.0\.0 · Commit 0123456 · Channel: Stable · /);
    // a second one shares no id with the first
    const two = await add(one);
    const ids = new Set(first.map(c => c.id));
    const second = await cardsOf(page, two);
    assert.strictEqual(second.length, CARDS);
    assert.deepStrictEqual(
      second.filter(c => ids.has(c.id)).map(c => c.id),
      [],
      'no card of the second board has an id of the first',
    );
  });
});

await check('a board exported as a zip comes back with every card', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-beta-'));
  try {
    await app(BETA, async ({ page, data, app: electron }) => {
      await leave(page, 'Skip setup');
      const [one] = (await held(page)).boards;
      const id = one?.id ?? '';
      await page.locator('#mActs button', { hasText: 'Open it' }).click();
      await opened(page, id);
      const zip = path.join(out, `${NAME}.fenmyr.zip`);
      await dialogsAnswer(electron, zip, null);
      const dialog = await exportRow(page, NAME);
      await dialog.ok();
      await saidSaved(page, NAME);
      await importFromHome(electron, page, zip, NAME);
      const boards = readBoards(data).filter(b => b.name === NAME);
      assert.strictEqual(boards.length, 2, 'the original and the copy');
      const types = (b: Record<string, unknown>) =>
        (Array.isArray(b.cards) ? b.cards : []).map(c => String(Reflect.get(Object(c), 'type'))).sort();
      const [a, b] = boards;
      assert.ok(a && b);
      assert.strictEqual(types(b).length, CARDS, 'every card is there');
      assert.deepStrictEqual(types(a), types(b), 'of the same kinds');
    });
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

if (failed.length) {
  console.error(failed.join('\n'));
  process.exit(1);
}
console.log('BETA BOARD OK');
