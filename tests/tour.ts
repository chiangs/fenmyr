// The tour on today's layouts: every step that shows rings a visible element, its card sits inside the window and clear
// of the ring, and the counter counts the steps that show. At three window sizes, on a phone, on a prototype board,
// with Unsorted in the left column, with Templates and Wireframe switched off, and while panels change mid-step. Each
// try-it is done for real. Without thinking Myra promises no building, and a replayed setup has no first-board row.
// Back and the arrow keys move between steps, and ending the tour gives focus back.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import {
  ALL,
  bare,
  box,
  ending,
  endTour,
  ids,
  look,
  near,
  next,
  nice,
  overlaps,
  size,
  startTour,
  status,
  stepChange,
  toStep,
  using,
  walk,
} from './support/tour.ts';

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

await using(await launch(), async (page, app) => {
  await check("the example board's notes teach with ideas and name Templates and its key", async () => {
    const said = await page.evaluate(() =>
      window.__fenmyr.curBoard().cards.flatMap(c => {
        const title = Reflect.get(c, 'title'),
          body = Reflect.get(c, 'body');
        return typeof title === 'string' && typeof body === 'string' ? [`${title}: ${body}`] : [];
      }),
    );

    assert.ok(
      said.includes(
        'Myra’s how-to: Hi, I’m Myra! This is a board: a place for ideas to grow. When an idea in Unsorted is ready for your attention, drag it onto the board, then group the rest into a plan. Or ask me to do it with you.',
      ),
      `the how-to, in ${JSON.stringify(said)}`,
    );
    assert.ok(
      said.includes(
        'Next: Try a template: Templates (Alt+T) in the tools has thinking tools, a Kanban and starter boards. Right-click anything to save your own.',
      ),
      'the template note, with the key as Linux spells it',
    );
  });

  for (const [w, h] of [
    [1440, 900],
    [1000, 720],
    [900, 520],
  ] as const)
    await check(`default layout at ${w}×${h}: every step shows`, async () => {
      await size(app, page, w, h);
      assert.deepStrictEqual(ids(await walk(page)), ALL);
    });

  await size(app, page, 1440, 900);
  await check('Unsorted minimised during its step: the ring shrinks to it and the try-it line hides', async () => {
    await toStep(page, 'unsorted');
    assert.ok((await look(page)).tryShown, 'the try-it shows while ideas are in sight');
    await page.click('#trayMin');
    await page.waitForFunction(() => document.getElementById('coachTry')?.style.display === 'none');
    await still(page);
    const m = await look(page),
      tray = await box(page, '#tray');
    assert.ok(tray.h < 120, `Unsorted is minimised to ${tray.h} px`);
    assert.ok(m.ring && near(m.ring.h, tray.h + 16) && near(m.ring.y, tray.y - 8), `ring ${JSON.stringify(m.ring)}`);
    assert.ok(!m.tryShown, 'no try-it line');
    await page.click('#trayMin');
    await page.waitForFunction(() => document.getElementById('coachTry')?.style.display !== 'none');
    await endTour(page);
  });

  await check('Ctrl+\\ during step 1: the tour moves to the next step whose target is seen', async () => {
    await startTour(page);
    assert.strictEqual((await look(page)).id, 'tools');
    await page.keyboard.press('Control+\\');
    await stepChange(page, 'tools');
    const m = await look(page);
    assert.strictEqual(m.id, 'capture', 'the centred capture step');
    assert.strictEqual(m.counter, '1 of 1', 'the only step left that shows');
    await page.keyboard.press('Control+\\');
    await page.waitForFunction(() => !document.body.classList.contains('clean'));
    await still(page);
    await endTour(page);
  });

  await check('each try-it done for real moves on after "Nice! ✦"', async () => {
    await startTour(page);
    const spot = await bare(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await nice(page, 'tools');
    // the new note is open for typing: leave it, and the tour's keys are the tour's again
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.card.editing'));
    assert.ok((await look(page)).on, 'Esc out of the note keeps the tour');
    if ((await look(page)).id === 'templates') await next(page);
    assert.strictEqual((await look(page)).id, 'capture');
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capInput')?.checkVisibility());
    await page.keyboard.type('Tour idea');
    await page.keyboard.press('Enter');
    await nice(page, 'capture');
    assert.strictEqual((await look(page)).id, 'unsorted');
    const item = await box(page, '#trayList .tray-item'),
      to = await bare(page);
    await page.mouse.move(item.x + item.w / 2, item.y + item.h / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 20 });
    await page.mouse.up();
    await nice(page, 'unsorted');
    await next(page);
    assert.strictEqual((await look(page)).id, 'wireframe');
    const w = await bare(page);
    await page.mouse.move(w.x, w.y);
    await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
    await page.keyboard.press('w');
    await page.mouse.down();
    await page.mouse.move(w.x + 200, w.y + 150, { steps: 10 });
    await page.mouse.up();
    await nice(page, 'wireframe');
    assert.strictEqual((await look(page)).id, 'myra');
    await endTour(page);
  });

  await check('Back from step 3: step 2 with its text, ring and counter; ←/→ do the same', async () => {
    await startTour(page);
    const focused = () => page.evaluate(() => document.activeElement?.id ?? '');
    assert.strictEqual(await focused(), 'coachNext', 'the keyboard is on Continue');
    assert.ok(!(await page.locator('#coachBack').isVisible()), 'no Back on the first step');
    await next(page);
    const two = await look(page);
    assert.strictEqual(two.counter, '2 of 8');
    await next(page);
    assert.strictEqual((await look(page)).counter, '3 of 8');
    await page.click('#coachBack');
    await stepChange(page, 'capture');
    const back = await look(page);
    assert.deepStrictEqual([back.id, back.text, back.counter, back.ring], [two.id, two.text, two.counter, two.ring]);
    assert.strictEqual(await focused(), 'coachNext', 'and the keyboard is on Continue again');
    await page.keyboard.press('ArrowRight');
    await stepChange(page, 'templates');
    assert.strictEqual((await look(page)).counter, '3 of 8', '→ goes on');
    await page.keyboard.press('ArrowLeft');
    await stepChange(page, 'capture');
    assert.strictEqual((await look(page)).counter, '2 of 8', '← goes back');
    await page.keyboard.press('Enter');
    await stepChange(page, 'templates');
    assert.strictEqual((await look(page)).counter, '3 of 8', 'Enter goes on');
    const aria = await page.evaluate(() => {
      const card = document.getElementById('coachCard'),
        text = document.getElementById('coachText');
      return [
        card?.getAttribute('role'),
        card?.getAttribute('aria-modal'),
        card?.getAttribute('aria-labelledby'),
        card?.getAttribute('aria-describedby'),
        text?.getAttribute('aria-live'),
      ];
    });
    assert.deepStrictEqual(aria, ['dialog', 'false', 'coachStep', 'coachText', 'polite']);
    await endTour(page);
  });

  await check('ending the tour from a step gives focus back to where it was', async () => {
    for (const how of ['End tour', 'Esc']) {
      await page.focus('#gearBtn');
      await startTour(page);
      await next(page);
      if (how === 'Esc') await page.keyboard.press('Escape');
      else await page.click('#coachSkip');
      await page.waitForFunction(() => !document.getElementById('coach')?.classList.contains('on'));
      assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'gearBtn', `after ${how}`);
    }
  });

  await check('640×800, the phone layout: no step rings nothing, and the tour ends cleanly', async () => {
    await size(app, page, 640, 800);
    await page.waitForFunction(() => document.body.classList.contains('phone'));
    await still(page);
    const seen = await walk(page);
    // the panels are in closed sheets, so only the centred capture step is left
    assert.ok(ids(seen).includes('capture'), 'the capture step shows');
  });
});

await check('Unsorted in the left column: its card sits right of the panel', async () => {
  await using(
    await launch({ settings: { layout: { left: ['tray', 'layers', 'colors'], right: ['zoom'] } } }),
    async page => {
      const seen = await walk(page);
      assert.deepStrictEqual(ids(seen), ALL);
      const m = seen.find(s => s.id === 'unsorted');
      assert.ok(m?.ring && m.target && m.target.x < 300, 'Unsorted is on the left');
      assert.ok(
        m.card.x >= m.ring.x + m.ring.w,
        `the card ${JSON.stringify(m.card)} is right of ${JSON.stringify(m.ring)}`,
      );
    },
  );
});

await check('Templates and Wireframe switched off: their steps are skipped, and the counter agrees', async () => {
  await using(await launch({ settings: { toolbar: { order: [], hidden: ['tpl', 'frame'] } } }), async page => {
    const seen = await walk(page);
    assert.deepStrictEqual(
      ids(seen),
      ALL.filter(id => id !== 'templates' && id !== 'wireframe'),
    );
    assert.strictEqual(seen.at(-1)?.counter, '6 of 6');
  });
});

await check('a board with nothing in Unsorted: the Unsorted step shows no try-it line', async () => {
  const empty = {
    id: 'e',
    name: 'Empty',
    cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: 'One note' }],
    wires: [],
    tray: [],
    view: { x: 0, y: 0, z: 1 },
  };
  await using(await launch({ boards: [empty], open: 'e' }), async page => {
    await toStep(page, 'capture');
    await next(page);
    const m = await look(page);
    assert.strictEqual(m.id, 'unsorted');
    assert.ok(!m.tryShown, `no try-it line, but "${m.tryText}"`);
  });
});

await check(
  'a prototype board: Templates and Wireframe ring ···, Myra is skipped, no card covers its target',
  async () => {
    await using(await launch({ claude: true }), async (page, app) => {
      await size(app, page, 1440, 900);
      await openPrototype(page, freshRepo('fenmyr-tour-').repo);
      await page.waitForFunction(() => document.body.classList.contains('proto'));
      await still(page);
      const seen = await walk(page);
      assert.deepStrictEqual(
        ids(seen),
        ALL.filter(id => id !== 'myra'),
      );
      for (const id of ['templates', 'wireframe'])
        assert.strictEqual(seen.find(s => s.id === id)?.targetId, 'tbMore', `${id} rings ···`);
      for (const id of ['tools', 'unsorted']) {
        const m = seen.find(s => s.id === id);
        assert.ok(m?.target && !overlaps(m.card, m.target), `${id}: the card is off its target`);
      }
    });
  },
);

const NO_THINKING = ['Tidy my notes', 'What can you do?', 'Add a template'];
const NO_BUILD = /\bbuild|landing page/i;
// Claude Code nowhere the app looks: not on PATH, and no login shell to find it
const PATH = (process.env.PATH ?? '')
  .split(':')
  .filter(p => !p.includes('.local/bin') && !p.includes('.claude') && !p.includes('nvm'))
  .join(':');

await check('thinking off: Myra promises no building, and offers what works without it', async () => {
  await using(await launch({ settings: { ai: false } }), async page => {
    await status(page, ['Thinking is off']);
    const end = await ending(page);
    assert.doesNotMatch(end.said, NO_BUILD);
    assert.strictEqual(
      end.said,
      "And that's me! Without my thinking I can still tidy notes, set timers, find things and add templates. Type / in my chat to see how.",
    );
    assert.strictEqual(end.words, "You're ready! Click me whenever you want help ✦");
    assert.deepStrictEqual(end.offers, NO_THINKING);
    await page.locator('#mActs button', { hasText: 'Add a template' }).click();
    await page.waitForFunction(() => {
      const box = document.getElementById('mcInput');
      return box instanceof HTMLTextAreaElement && box.value === '/template ';
    });
  });
});

await check('Claude Code missing: the same, plus the way to connect it', async () => {
  await using(await launch({ settings: { ai: true, name: 'Sam' }, env: { PATH, SHELL: '/bin/sh' } }), async page => {
    await status(page, ['Needs Claude Code']);
    const end = await ending(page);
    assert.doesNotMatch(end.said, NO_BUILD);
    assert.doesNotMatch(end.words, NO_BUILD);
    assert.strictEqual(end.words, "You're ready, Sam! Click me whenever you want help ✦");
    assert.deepStrictEqual(end.offers, [...NO_THINKING, 'Show me how to connect']);
    await page.locator('#mActs button', { hasText: 'What can you do?' }).click();
    await page.waitForFunction(() => /no thinking needed/.test(document.getElementById('mcList')?.textContent ?? ''));
  });
});

await check('thinking on with Claude Code: her step and offers are as before', async () => {
  await using(await launch({ claude: true, settings: { ai: true } }), async page => {
    await status(page, ['Ready', 'Offline']);
    const end = await ending(page);
    assert.match(end.said, /build screens and whole landing pages/);
    assert.deepStrictEqual(end.offers, ['Brainstorm with me', 'Build me a landing page']);
  });
});

await check('setup replayed from Settings → About: "Your first board" is not shown', async () => {
  await using(await launch(), async page => {
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#redoSetup');
    await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    for (let i = 0; i < 5; i++) await page.click('#obNext');
    await page.waitForFunction(() => document.querySelector('.ob-step[data-step="5"]')?.classList.contains('on'));
    await still(page);
    assert.ok(await page.locator('#obTour').isVisible(), 'the last step shows');
    assert.ok(!(await page.locator('#obFirstRow').isVisible()), 'and no first-board row');
  });
});

if (failed.length) {
  console.error(failed.join('\n'));
  process.exit(1);
}
console.log('TOUR OK');
