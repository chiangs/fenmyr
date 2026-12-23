// The prototype board's own tour. The first of each kind, screens and a process, offers it once, under Myra's line in the docked chat, and not
// again after a reload. Show me, /tour and Settings → About → Take the tour ✦ start it on a prototype board, and the core
// tour elsewhere. Its five steps each ring a seen element clear of the card, at 1440×900 and in windows where the board
// and code columns fold: a folded column opens for its step and folds back after, and one with no room even then has its
// strip ringed. Without Claude Code or her thinking the chat step says what's missing. It isn't a way out of onboarding.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype, showBoards, waitForBlank } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { endTour, ids, type Look, look, next, size, sound, startTour, using } from './support/tour.ts';

const failed: string[] = [];
const check = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
    console.log(`ok  ${name}`);
  } catch (e) {
    failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`FAIL  ${name}`);
  }
};

const STEPS = ['board', 'chat', 'preview', 'code', 'git'];
const PROCESS_STEPS = ['process-board', 'process-chat', 'process-preview', 'process-try', 'process-bar', 'process-git'];
const OFFER = 'Want a quick look around? It takes half a minute ✦';
const ASKED =
  'Ask for one thing at a time, like “build the sign-in screen from my wireframe”. The strip above shows what I’ll read. My note on the board says what I see and what I don’t.';
// Claude Code nowhere the app looks: not on PATH, and no login shell to find it
const PATH = (process.env.PATH ?? '')
  .split(':')
  .filter(p => !p.includes('.local/bin') && !p.includes('.claude') && !p.includes('nvm'))
  .join(':');

const begun = async (page: Page) => {
  await page.waitForFunction(() => !!document.getElementById('coachCard')?.dataset.step);
  await still(page);
};
const slashTour = async (page: Page) => {
  await page.fill('#mcInput', '/tour');
  await page.press('#mcInput', 'Enter');
  await begun(page);
};
// whether each folding column is folded, and its width
const columns = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      ['canvas', 'code'].map(p => {
        const el = document.querySelector(`[data-p="${p}"]`);
        return [
          p,
          { folded: !!el?.classList.contains('folded'), w: Math.round(el?.getBoundingClientRect().width ?? 0) },
        ];
      }),
    ),
  );
type Columns = Awaited<ReturnType<typeof columns>>;
type Seen = Look & { cols: Columns };

/** Walks the prototype tour from /tour with Continue, checking each step, with the columns as each step showed them. */
async function walkProto(page: Page, steps = STEPS): Promise<Seen[]> {
  await slashTour(page);
  const seen: Seen[] = [];
  for (let i = 0; i < steps.length + 2; i++) {
    const m = await look(page);
    if (!m.on) break;
    seen.push({ ...m, cols: await columns(page) });
    await next(page);
  }
  assert.ok(!(await look(page)).on, 'Continue on the last step ends the tour');
  seen.forEach((m, k) => {
    sound(m, k, seen.length);
  });
  assert.deepStrictEqual(ids(seen), steps);
  return seen;
}
const at = (seen: Seen[], id: string) => {
  const m = seen.find(s => s.id === id);
  if (!m) throw new Error(`no ${id} step`);
  return m;
};
const open = { folded: false },
  shut = { folded: true };
const cols = (c: Columns) => ({ canvas: { folded: c.canvas?.folded }, code: { folded: c.code?.folded } });

// a prototype as a person makes one: from the prototyping folder's +, which opens it with Myra's line that she made it
async function makePrototype(page: Page, repo: string) {
  await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    await window.__fenmyr.refreshBoards();
  }, repo);
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('#boards .node.folder.proto .node-head [data-a="add"]')?.click(),
  );
  await page.fill('#npName', 'Checkout');
  await page.click('#npOk');
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.name === 'Checkout');
  await page.waitForFunction(() => document.body.classList.contains('proto'));
}
const chatLines = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList > *')].map(e =>
      e.classList.contains('mc-offer') ? 'offer' : e.classList.contains('mc-empty') ? 'greeting' : 'line',
    ),
  );

await check('the first prototype made offers the tour once, under her line, and Show me starts it', async () => {
  const { repo } = freshRepo('fenmyr-ptour-');
  await using(await launch({ claude: true, tourOffer: true, settings: { ai: true } }), async (page, app) => {
    await size(app, page, 1440, 900);
    await makePrototype(page, repo);
    await page.waitForSelector('#mcList > .mc-offer');
    await still(page);
    const offer = page.locator('#mcList > .mc-offer');
    assert.strictEqual(await offer.evaluate(e => e.firstChild?.textContent), OFFER);
    assert.deepStrictEqual(await offer.locator('.m-acts button').allTextContents(), ['Show me', 'Not now']);
    // her line that she made it lands as the board opens; the offer stays under it
    await page.waitForFunction(() => document.querySelector('#mcList')?.textContent?.includes('Made “Checkout”'));
    assert.deepStrictEqual(await chatLines(page), ['line', 'offer'], 'the offer is under her line');
    await offer.locator('button', { hasText: 'Show me' }).click();
    await begun(page);
    const m = await look(page);
    assert.deepStrictEqual([m.id, m.counter], ['board', '1 of 5']);
    assert.ok(!(await offer.count()), 'the offer has gone');
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.id),
      'coachNext',
      'the keyboard is on Continue',
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
    // not after a reload, on this board or a new one
    await page.reload();
    await page.waitForFunction(() => window.__fenmyr?.curBoard()?.kind === 'prototype');
    await page.waitForFunction(() => !!document.querySelector('#mcList > *'));
    await still(page);
    assert.ok(!(await page.locator('.mc-offer').count()), 'not offered after a reload');
    await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
    await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'pb');
    await page.waitForSelector('#mcList > .mc-empty');
    assert.ok(!(await page.locator('.mc-offer').count()), 'nor on another prototype board');
  });
});

await check('an empty chat: the offer sits under her greeting, and Not now takes it away for good', async () => {
  await using(await launch({ claude: true, tourOffer: true, settings: { ai: true } }), async page => {
    const plain = await page.evaluate(() => window.__fenmyr.curBoard().id);
    await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
    await page.waitForSelector('#mcList > .mc-offer');
    assert.deepStrictEqual(await chatLines(page), ['greeting', 'offer']);
    await page.click('.mc-offer button:has-text("Not now")');
    assert.ok(!(await page.locator('.mc-offer').count()), 'Not now takes it away');
    assert.ok(!(await look(page)).on, 'and starts nothing');
    // another board and back: answered, it isn't drawn again
    await page.evaluate(id => window.__fenmyr.openBoard(id), plain);
    await page.evaluate(() => window.__fenmyr.openBoard('pb'));
    await page.waitForSelector('#mcList > .mc-empty');
    assert.ok(!(await page.locator('.mc-offer').count()), 'answered, it stays away');
  });
});

await check('unanswered, the offer waits on its board until she is written to', async () => {
  await using(await launch({ claude: true, tourOffer: true, settings: { ai: true } }), async page => {
    const plain = await page.evaluate(() => window.__fenmyr.curBoard().id);
    await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
    await page.waitForSelector('#mcList > .mc-offer');
    await page.evaluate(id => window.__fenmyr.openBoard(id), plain);
    await page.waitForFunction(() => !document.body.classList.contains('proto'));
    await page.evaluate(() => window.__fenmyr.openBoard('pb'));
    await page.waitForSelector('#mcList > .mc-offer');
    assert.deepStrictEqual(await chatLines(page), ['greeting', 'offer'], 'back on its board, it is still there');
    // a board appearing on disk has her say so in this chat: her line goes above the offer
    await page.evaluate(async () => {
      await window.Fenmyr.save({ id: 'arrived', name: 'Arrived', cards: [], wires: [], tray: [] });
      await window.__boardsChanged?.();
    });
    await page.waitForFunction(() => document.querySelector('#mcList')?.textContent?.includes('just showed up'));
    assert.deepStrictEqual(await chatLines(page), ['line', 'offer'], 'her new line is above the offer');
    await page.fill('#mcInput', '/help');
    await page.press('#mcInput', 'Enter');
    await page.waitForFunction(() => document.querySelector('#mcList')?.textContent?.includes('no thinking needed'));
    await still(page);
    assert.deepStrictEqual(await chatLines(page), ['line', 'line', 'line'], 'writing to her takes it away');
  });
});

for (const [w, h] of [
  [1440, 900],
  [1280, 800],
  [1100, 720],
] as const)
  await check(`at ${w}×${h}: five steps, each ringing a seen element clear of the card`, async () => {
    await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
      await size(app, page, w, h);
      await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
      await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
      await still(page);
      const before = cols(await columns(page));
      const seen = await walkProto(page);
      assert.strictEqual(at(seen, 'chat').text, ASKED);
      const after = cols(await columns(page));
      assert.deepStrictEqual(after, before, 'the columns are as they were once the tour ends');
      if (w === 1440) {
        assert.deepStrictEqual(before, { canvas: open, code: open }, 'nothing folds at 1440');
        return;
      }
      // the window folds the board column; its step opens it, making room by folding the code as its strip does
      assert.strictEqual(before.canvas.folded, true, `the board column is folded at ${w}`);
      const board = at(seen, 'board');
      assert.deepStrictEqual(cols(board.cols), { canvas: open, code: shut }, 'the board step opens its column');
      assert.ok((board.cols.canvas?.w ?? 0) > 280, `it is open, ${board.cols.canvas?.w} px`);
      assert.ok((board.target?.w ?? 0) > 280, 'and the ring is on the open column');
      assert.deepStrictEqual(cols(at(seen, 'chat').cols), before, 'and it folds back on the next step');
      const code = at(seen, 'code');
      if (w === 1280) {
        assert.deepStrictEqual(before.code, open, 'the code column fits at 1280');
        assert.deepStrictEqual(cols(code.cols), before, 'so its step changes nothing');
      } else {
        // no room for the code column even with the board folded: its folded strip is ringed
        assert.deepStrictEqual(before.code, shut, `the code column is folded at ${w}`);
        assert.deepStrictEqual(cols(code.cols), before, 'its step leaves it folded');
        assert.ok((code.target?.w ?? 99) < 40, `and rings its folded strip, ${code.target?.w} px wide`);
      }
    });
  });

for (const [w, h] of [
  [1440, 900],
  [1280, 800],
  [1100, 720],
] as const)
  await check(`a process at ${w}×${h}: its own six steps, with the code column left folded`, async () => {
    await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
      await size(app, page, w, h);
      await openPrototype(page, freshRepo('fenmyr-ptour-').repo, { kind: 'process' });
      await waitForBlank(page);
      await still(page);
      const before = cols(await columns(page));
      const seen = await walkProto(page, PROCESS_STEPS);
      for (const m of seen) assert.ok(m.cols.code?.folded, `the code column is folded at ${m.id}`);
      assert.deepStrictEqual(cols(at(seen, 'process-board').cols).canvas, open, 'the board step has its column open');
      assert.deepStrictEqual(cols(await columns(page)), before, 'the columns are as they were once the tour ends');
    });
  });

await check('each kind offers its own tour once: screens first, then a process, and neither again', async () => {
  await using(await launch({ claude: true, tourOffer: true, settings: { ai: true } }), async page => {
    const { repo } = freshRepo('fenmyr-ptour-');
    const offer = page.locator('#mcList > .mc-offer');
    const opened = async (id: string, kind?: 'process') => {
      await openPrototype(page, repo, { id, name: id, ...(kind ? { kind } : {}) });
      await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
      await page.waitForSelector('#mcList > .mc-empty');
      await still(page);
    };
    for (const [id, kind, first] of [
      ['screens1', undefined, 'board'],
      ['process1', 'process', 'process-board'],
    ] as const) {
      await opened(id, kind);
      await offer.locator('button', { hasText: 'Show me' }).click();
      await begun(page);
      assert.strictEqual((await look(page)).id, first, `Show me on ${id}`);
      await endTour(page);
    }
    await opened('screens2');
    assert.strictEqual(await offer.count(), 0, 'not on a second screens board');
    await opened('process2', 'process');
    assert.strictEqual(await offer.count(), 0, 'nor on a second process board');
  });
});

await check('a column folded by hand opens for its step and folds back after it, and when the tour ends', async () => {
  await using(await launch({ claude: true, settings: { ai: true } }), async (page, app) => {
    await size(app, page, 1440, 900);
    await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
    await page.click('[data-fold="code"]');
    await still(page);
    assert.deepStrictEqual(cols(await columns(page)), { canvas: open, code: shut });
    const seen = await walkProto(page);
    assert.deepStrictEqual(cols(at(seen, 'code').cols), { canvas: open, code: open }, 'the code step opens it');
    assert.ok((at(seen, 'code').target?.w ?? 0) > 200, 'and rings the open column');
    assert.deepStrictEqual(cols(at(seen, 'git').cols), { canvas: open, code: shut }, 'the next step folds it back');
    // ended on its step, the tour folds it back too
    await slashTour(page);
    while ((await look(page)).id !== 'code') await next(page);
    assert.deepStrictEqual(cols(await columns(page)), { canvas: open, code: open });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
    await still(page);
    assert.deepStrictEqual(cols(await columns(page)), { canvas: open, code: shut }, 'Esc folds it back');
  });
});

await check('/tour and Take the tour ✦ start the tour that fits the board; it ends with no offers', async () => {
  await using(await launch({ claude: true, settings: { ai: true } }), async page => {
    await page.evaluate(() => {
      const heard: string[] = [];
      Reflect.set(window, '__heard', heard);
      window.__fenmyr.afterOnboarding(e => heard.push(e.tour));
    });
    const plain = await page.evaluate(() => window.__fenmyr.curBoard().id);
    await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
    // the board's panes settle first, as a step whose target can't be seen yet is skipped
    await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
    await still(page);
    await slashTour(page);
    assert.deepStrictEqual([(await look(page)).id, (await look(page)).counter], ['board', '1 of 5']);
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.id),
      'coachNext',
      'the keyboard leaves her input for Continue',
    );
    for (let i = 0; i < 5 && (await look(page)).on; i++) await next(page);
    assert.ok(!(await look(page)).on, 'Done ✦ ends it');
    assert.strictEqual(
      await page.evaluate(() => document.getElementById('coachCard')?.dataset.step ?? null),
      null,
      'no step is left on the card once the tour ends',
    );
    await endTour(page);
    await showBoards(page);
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#redoTour');
    await begun(page);
    assert.strictEqual((await look(page)).id, 'board', 'Take the tour ✦ on a prototype board');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
    await still(page);
    const said = await page.evaluate(() => document.getElementById('mcList')?.textContent ?? '');
    assert.ok(!said.includes("You're ready"), 'she closes with no offers');
    assert.deepStrictEqual(
      await page.evaluate(() => Reflect.get(window, '__heard')),
      [],
      'finished or ended, it is not a way out of onboarding',
    );
    // on an ordinary board, the core tour
    await page.evaluate(id => window.__fenmyr.openBoard(id), plain);
    await page.waitForFunction(() => !document.body.classList.contains('proto'));
    await page.keyboard.press('m');
    await page.waitForFunction(() => document.getElementById('myra')?.classList.contains('chat'));
    await slashTour(page);
    assert.deepStrictEqual([(await look(page)).id, (await look(page)).counter], ['tools', '1 of 6']);
    await endTour(page);
    await startTour(page);
    assert.strictEqual((await look(page)).id, 'tools');
    await endTour(page);
  });
});

for (const [lacks, settings, env, line] of [
  ['thinking off', { ai: false }, {}, `${ASKED} My thinking is off, so turn it on in Settings → Myra before you ask.`],
  [
    'Claude Code missing',
    { ai: true },
    { PATH, SHELL: '/bin/sh' },
    `${ASKED} I can’t find Claude Code yet, so connect it in Settings → Connections before you ask.`,
  ],
] as const)
  await check(`${lacks}: the chat step says what's missing, and the rest of the tour shows`, async () => {
    await using(await launch({ settings, env }), async (page, app) => {
      await size(app, page, 1440, 900);
      await openPrototype(page, freshRepo('fenmyr-ptour-').repo);
      await page.frameLocator('#pr-preview iframe').locator('h1').waitFor({ timeout: 30000 });
      const seen = await walkProto(page);
      assert.strictEqual(at(seen, 'chat').text, line);
    });
  });

if (failed.length) {
  console.error(failed.join('\n'));
  process.exit(1);
}
console.log('PROTO TOUR OK');
