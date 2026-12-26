// A first run ends with the demo project. Show me around, I'll explore, Skip setup and Esc each leave the demo project,
// no other board, and Start here open, with the tour or Myra's "Have fun" coming after it and not before. Empty keeps its
// way: one empty "My first board" and no project. The example board is deleted only when nothing on it was touched, before
// setup ends or while the demo is being added; a library with other boards is never given the demo; when adding fails the
// example board stays open and Myra says so and nothing else. Claude Code being there changes none of it. The button in
// Settings → About adds the demo project in an app that is already set up.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { readManifest } from '../src/shared/fenmyrZip.ts';
import { parseBoard } from '../src/shared/model.ts';
import { appCopy } from './support/appCopy.ts';
import { checks } from './support/checks.ts';
import { type Launched, launch } from './support/launch.ts';
import { stored } from './support/library.ts';
import { heardLine, saidLike, saidLines } from './support/said.ts';
import { quiet, still } from './support/settled.ts';
import { ALL, ids, size, walk } from './support/tour.ts';

const c = checks();

// the boards the demo project is made of, by name, in the order a list of them comes: they are what a first run is left
// with, so the test holds as boards are added to the demo
const DEMO_FILES = path.join(import.meta.dirname, '..', 'web', 'demo');
const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(DEMO_FILES, file), 'utf8'));
const listed = readManifest(readJson('manifest.json'));
if (!listed.ok) throw new Error('the demo manifest does not read');
const DEMO = listed.value.boards.map(id => parseBoard(readJson(`boards/${id}.json`))?.name ?? '').sort();
assert.ok(DEMO.includes('Start here'), 'the demo has Start here');
const FAILED = "I couldn't add the demo project.";
const HAVE_FUN = /^Have fun/;

// The real app run as a release, whose onboarding makes nothing else, so the test holds whichever version this folder says;
// a beta is the other version a check names.
const RELEASE = '1.0.0';
async function using(options: Parameters<typeof launch>[0], f: (l: Launched) => Promise<void>, version = RELEASE) {
  const copy = appCopy(version);
  const l = await launch({ dir: copy.dir, ...options });
  try {
    await f(l);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
    copy.remove();
  }
}

// A first run, as a fresh profile meets it: the board its first start made, and setup over it
async function firstRun(l: Launched) {
  await l.app.context().addInitScript(() => localStorage.removeItem('fenmyr:onboarded'));
  await l.page.reload();
  await l.page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
  await still(l.page);
}

const lastStep = async (page: Page) => {
  while (!(await page.locator('#onboard.last').count())) await page.click('#obNext');
};

// the ways out of setup, each from the step it is on
const ENDINGS: [name: string, end: (page: Page) => Promise<void>][] = [
  [
    'Show me around',
    async page => {
      await lastStep(page);
      await page.click('#obTour');
    },
  ],
  [
    "I'll explore on my own",
    async page => {
      await lastStep(page);
      await page.click('#obExplore');
    },
  ],
  ['Skip setup', page => page.click('#obSkip')],
  ['Esc', page => page.keyboard.press('Escape')],
];

// what the person is left with
const outcome = async (page: Page) => {
  const s = await stored(page);
  return {
    projects: s.projects.map(p => p.name),
    boards: s.boards.map(b => b.name).sort(),
    open: await page.evaluate(() => window.__fenmyr.curBoard().name),
    noDemo: await page.evaluate(() => window.__fenmyr.demoProjectId() === null),
  };
};

// the demo is in, Start here is open and the page has stopped
const landed = async (page: Page) => {
  await page.waitForFunction(
    () => window.__fenmyr.demoProjectId() !== null && window.__fenmyr.curBoard().name === 'Start here',
  );
  await quiet(page);
};

// every card of the open board is inside the window, which a board fitted to it is and one at its starting view may not be
const inSight = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#cards .card')].every(card => {
      const r = card.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    }),
  );

// what Myra or the tour is doing once the demo is in: the tour's card, or her closing line, which is said with Start here
// open
async function after(page: Page, tour: boolean) {
  if (tour) {
    await page.waitForFunction(() => document.getElementById('coach')?.classList.contains('on'));
    return {
      tour: await page.evaluate(() => document.getElementById('coachCard')?.dataset.step),
      board: await openName(page),
    };
  }
  await heardLine(page, 0, HAVE_FUN);
  return { tour: undefined, board: await openName(page) };
}
const openName = (page: Page) => page.evaluate(() => window.__fenmyr.curBoard().name);

for (const [name, end] of ENDINGS)
  await c.check(`${name} leaves the demo project and Start here, and no example board`, () =>
    using({}, async l => {
      await firstRun(l);
      const had = await outcome(l.page);
      assert.deepStrictEqual(had.boards, ['My first board'], 'setup opened over the example board');
      assert.deepStrictEqual(had.projects, [], 'with no project');
      await end(l.page);
      await landed(l.page);
      const got = await outcome(l.page);
      assert.deepStrictEqual(
        [got.projects, got.boards, got.open, got.noDemo],
        [['Demo project'], DEMO, 'Start here', false],
        'the demo project, its boards and nothing else, with Start here open',
      );
      assert.ok(await inSight(l.page), 'Start here is fitted to the window');
      const then = await after(l.page, name === 'Show me around');
      assert.strictEqual(then.board, 'Start here', 'the tour or her line comes once Start here is open');
      assert.strictEqual(
        then.tour,
        name === 'Show me around' ? 'tools' : undefined,
        'the tour starts at its first step',
      );
      assert.strictEqual(
        await l.page.evaluate(() => document.getElementById('onboard')?.classList.contains('on')),
        false,
        'setup is closed',
      );
    }),
  );

await c.check('Empty leaves one empty My first board and no project', () =>
  using({}, async l => {
    await firstRun(l);
    await lastStep(l.page);
    await l.page.click('#obFirst [data-v="empty"]');
    await l.page.click('#obExplore');
    await heardLine(l.page, 0, HAVE_FUN);
    await quiet(l.page);
    assert.deepStrictEqual(
      await l.page.evaluate(() => ({
        name: window.__fenmyr.curBoard().name,
        cards: window.__fenmyr.curBoard().cards.length,
      })),
      { name: 'My first board', cards: 0 },
    );
    const got = await outcome(l.page);
    assert.deepStrictEqual([got.projects, got.boards, got.noDemo], [[], ['My first board'], true]);
  }),
);

await c.check('the row asks Start with, offers Demo project and Empty, and starts on Demo project', () =>
  using({}, async l => {
    await firstRun(l);
    await lastStep(l.page);
    const row = await l.page.evaluate(() => {
      const el = document.getElementById('obFirstRow');
      return {
        name: el?.querySelector('b')?.textContent,
        small: el?.querySelector('small')?.textContent,
        label: document.getElementById('obFirst')?.getAttribute('aria-label'),
        choices: [...(el?.querySelectorAll('[data-v]') ?? [])].map(b => [
          b.getAttribute('data-v'),
          b.textContent,
          b.getAttribute('aria-checked'),
        ]),
      };
    });
    assert.deepStrictEqual(row, {
      name: 'Start with',
      small: 'The demo project to look around in, or a clean start',
      label: 'Start with',
      choices: [
        ['demo', 'Demo project', 'true'],
        ['empty', 'Empty', 'false'],
      ],
    });
  }),
);

await c.check('an example board changed before setup ends is kept beside the demo', () =>
  using({}, async l => {
    await firstRun(l);
    // a card moved, which the page does not save by itself here: what setup compares is the board in memory
    await l.page.evaluate(() => {
      const card = window.__fenmyr.curBoard().cards[0];
      if (!card) throw new Error('the example has a card');
      card.x += 40;
    });
    await l.page.click('#obSkip');
    await landed(l.page);
    const got = await outcome(l.page);
    assert.deepStrictEqual(
      [got.projects, got.boards, got.open],
      [['Demo project'], ['My first board', ...DEMO].sort(), 'Start here'],
    );
  }),
);

await c.check('one changed while the demo is being added is kept too', () =>
  using({}, async l => {
    await firstRun(l);
    // the demo's files arrive late, so the board can be changed once setup has closed and before the demo is in
    await l.page.evaluate(() => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        // sleeps on purpose: the network's own delay, which leaves the board open and changeable while the demo is added
        if (url.startsWith('demo/')) await new Promise(r => setTimeout(r, 600));
        return real(input, init);
      };
    });
    await l.page.click('#obSkip');
    await l.page.waitForFunction(() => !document.getElementById('onboard')?.classList.contains('on'));
    assert.strictEqual(await l.page.evaluate(() => window.__fenmyr.demoProjectId()), null, 'the demo is not in yet');
    await l.page.evaluate(() => {
      const card = window.__fenmyr.curBoard().cards[0];
      if (!card) throw new Error('the example has a card');
      card.x += 40;
    });
    await landed(l.page);
    const got = await outcome(l.page);
    assert.deepStrictEqual(got.boards, ['My first board', ...DEMO].sort());
  }),
);

await c.check('setup replayed from Settings never adds the demo', () =>
  using({}, async l => {
    await l.page.evaluate(() => window.__fenmyr.openSetup());
    await l.page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    await l.page.click('#obSkip');
    await heardLine(l.page, 0, HAVE_FUN);
    await quiet(l.page);
    const got = await outcome(l.page);
    assert.deepStrictEqual(
      [got.projects, got.boards, got.open, got.noDemo],
      [[], ['My first board'], 'My first board', true],
    );
  }),
);

await c.check('with other boards in the library the demo is never added, and nothing is deleted', () => {
  const board = (id: string, name: string) => ({
    id,
    name,
    cards: [{ id: `${id}-n`, type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: name }],
    wires: [],
    tray: [],
    view: { x: 300, y: 200, z: 1 },
  });
  return using({ boards: [board('mine', 'Mine'), board('first', 'My first board')], open: 'first' }, async l => {
    await firstRun(l);
    await l.page.click('#obSkip');
    await heardLine(l.page, 0, HAVE_FUN);
    await quiet(l.page);
    const got = await outcome(l.page);
    assert.deepStrictEqual(
      [got.projects, got.boards, got.open, got.noDemo],
      [[], ['Mine', 'My first board'], 'My first board', true],
    );
  });
});

await c.check('when adding fails the example board stays open and Myra says only that', () =>
  using({}, async l => {
    await firstRun(l);
    await l.page.evaluate(() => {
      const real = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        return url.startsWith('demo/') ? new Response('', { status: 404 }) : real(input, init);
      };
    });
    await l.page.click('#obSkip');
    await heardLine(l.page, 0, FAILED);
    await quiet(l.page);
    const got = await outcome(l.page);
    assert.deepStrictEqual(
      [got.projects, got.boards, got.open, got.noDemo],
      [[], ['My first board'], 'My first board', true],
    );
    assert.deepStrictEqual(await saidLike(l.page, 0, HAVE_FUN), [], 'her failure line is not talked over');
    assert.deepStrictEqual(
      (await saidLines(l.page)).map(s => s.text),
      [FAILED],
    );
  }),
);

await c.check('Claude Code being there changes none of it', async () => {
  const skip = (claude: boolean) =>
    using({ claude }, async l => {
      await firstRun(l);
      await l.page.click('#obSkip');
      await landed(l.page);
      await heardLine(l.page, 0, HAVE_FUN);
      ran[String(claude)] = await outcome(l.page);
    });
  const ran: Record<string, unknown> = {};
  await skip(false);
  await skip(true);
  assert.deepStrictEqual(ran.true, ran.false, 'the same with it and without');
  assert.deepStrictEqual(ran.false, {
    projects: ['Demo project'],
    boards: DEMO,
    open: 'Start here',
    noDemo: false,
  });
});

await c.check('Settings → About adds the demo project, opens Start here and keeps the boards it has', () =>
  using({}, async l => {
    const { page } = l;
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    assert.strictEqual(await page.locator('#addExample').textContent(), 'Add the demo project');
    await page.click('#addExample');
    await landed(page);
    const got = await outcome(page);
    assert.deepStrictEqual(
      [got.projects, got.boards, got.open],
      [['Demo project'], ['My first board', ...DEMO].sort(), 'Start here'],
    );
    assert.strictEqual(
      await page.evaluate(() => document.getElementById('settings')?.classList.contains('on')),
      false,
      'Settings is shut',
    );
  }),
);

await c.check('the tour shows every step on Start here, each ringing what it names', () =>
  using({}, async l => {
    const { page } = l;
    await size(l.app, page, 1440, 900);
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#addExample');
    await landed(page);
    assert.deepStrictEqual(ids(await walk(page)), ALL);
  }),
);

await c.check('on a beta build the Beta testing board is still made, once the demo is in', () =>
  using(
    {},
    async l => {
      await firstRun(l);
      await l.page.click('#obSkip');
      await landed(l.page);
      await heardLine(l.page, 0, 'I made you a Beta testing board in the Beta project');
      await quiet(l.page);
      const got = await outcome(l.page);
      assert.deepStrictEqual(
        [got.projects.sort(), got.boards, got.open],
        [['Beta', 'Demo project'], ['Beta testing', ...DEMO].sort(), 'Start here'],
        'the demo and the beta board, and nothing of the example board',
      );
    },
    '1.1.0-beta.1',
  ),
);

c.done();
console.log('DEMO START OK');
