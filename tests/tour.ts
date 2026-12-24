// The tour on today's layouts: every step that shows rings a visible element, its card sits inside the window and clear
// of the ring, and the counter counts the steps that show. At three window sizes, on a phone, on a prototype board,
// with Unsorted in the left column, and while panels change mid-step. Each try-it is done for real, and the connect
// step's waits for a second card. A replayed setup has no first-board row. Back and the arrow keys move between steps,
// and ending the tour gives focus back. tests/tourEnd.ts has how it ends.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import {
  ALL,
  bare,
  box,
  endTour,
  ids,
  look,
  near,
  next,
  nice,
  overlaps,
  size,
  startTour,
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

// drags from the newest card's dot, which the connect step shows, to the middle of another card in sight
const wireUp = async (page: Page) => {
  const dot = await box(page, '#cards .card:last-child .knob'),
    to = await page.evaluate(() => {
      const coach = document.getElementById('coachCard')?.getBoundingClientRect();
      const cards = [...document.querySelectorAll('#cards .card:not(:last-child)')].map(c => c.getBoundingClientRect());
      const r = cards.find(
        b =>
          b.left > 0 &&
          b.top > 0 &&
          b.right < innerWidth &&
          b.bottom < innerHeight &&
          !(coach && b.left < coach.right && coach.left < b.right && b.top < coach.bottom && coach.top < b.bottom),
      );
      if (!r) throw new Error('no other card in sight');
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  await page.mouse.move(dot.x + dot.w / 2, dot.y + dot.h / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.mouse.up();
};
const leaveNote = async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.card.editing'));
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
    await check(`default layout at ${w}×${h}: the six steps show, in order`, async () => {
      await size(app, page, w, h);
      assert.deepStrictEqual(ids(await walk(page)), ALL);
    });

  await size(app, page, 1440, 900);
  await check('Unsorted minimised during the capture step: the ring shrinks to it', async () => {
    await toStep(page, 'capture');
    await page.click('#trayMin');
    await still(page);
    await page.waitForFunction(() => {
      const ring = document.getElementById('coachRing')?.getBoundingClientRect(),
        tray = document.getElementById('tray')?.getBoundingClientRect();
      return !!ring && !!tray && Math.abs(ring.height - tray.height - 16) < 1.5;
    });
    const m = await look(page),
      tray = await box(page, '#tray');
    assert.ok(tray.h < 120, `Unsorted is minimised to ${tray.h} px`);
    assert.ok(m.ring && near(m.ring.h, tray.h + 16) && near(m.ring.y, tray.y - 8), `ring ${JSON.stringify(m.ring)}`);
    assert.ok(m.tryShown, 'its try-it needs nothing in sight');
    await page.click('#trayMin');
    await still(page);
    await endTour(page);
  });

  await check('Ctrl+\\ during step 1: the tour moves to the next step whose target is seen', async () => {
    await startTour(page);
    assert.strictEqual((await look(page)).id, 'tools');
    await page.keyboard.press('Control+\\');
    await stepChange(page, 'tools');
    const m = await look(page);
    assert.strictEqual(m.id, 'connect', 'the cards are still in sight');
    assert.strictEqual(m.counter, '1 of 2', 'connect and the centred capture step are what shows');
    await next(page);
    const c = await look(page);
    assert.ok(c.id === 'capture' && !c.ring && c.dim, `Unsorted hidden: a centred capture card, ${JSON.stringify(c)}`);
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
    await leaveNote(page);
    assert.ok((await look(page)).on, 'Esc out of the note keeps the tour');
    const wire = await look(page);
    assert.strictEqual(wire.id, 'connect');
    // off the note, so its dot shows because the step shows it, not because of a hover
    const coach = await box(page, '#coachCard');
    await page.mouse.move(coach.x + 20, coach.y + 20);
    await still(page);
    const shown = await page.evaluate(() => {
      const knob = document.querySelector('#cards .card:last-child .knob');
      return knob && getComputedStyle(knob).opacity;
    });
    assert.strictEqual(shown, '1', 'the new note shows its dot with no hover');
    const dot = await box(page, '#cards .card:last-child .knob');
    assert.ok(wire.ring && near(wire.ring.w, dot.w + 16), "the ring is on the new note's dot");
    assert.ok(wire.tryShown, 'two cards or more: the try-it shows');
    await wireUp(page);
    await nice(page, 'connect');
    assert.strictEqual((await look(page)).id, 'capture');
    await page.keyboard.press('Control+k');
    await page.waitForFunction(() => document.getElementById('capInput')?.checkVisibility());
    await page.keyboard.type('Tour idea');
    await page.keyboard.press('Enter');
    await nice(page, 'capture');
    assert.strictEqual((await look(page)).id, 'boards');
    await next(page);
    assert.strictEqual((await look(page)).id, 'myra');
    await page.keyboard.press('m');
    await nice(page, 'myra');
    assert.strictEqual((await look(page)).id, 'settings');
    await page.waitForFunction(() => !document.getElementById('myra')?.classList.contains('chat'));
    await endTour(page);
  });

  await check('Back from step 3: step 2 with its text, ring and counter; ←/→ do the same', async () => {
    await startTour(page);
    const focused = () => page.evaluate(() => document.activeElement?.id ?? '');
    assert.strictEqual(await focused(), 'coachNext', 'the keyboard is on Continue');
    assert.ok(!(await page.locator('#coachBack').isVisible()), 'no Back on the first step');
    await next(page);
    const two = await look(page);
    assert.strictEqual(two.counter, '2 of 6');
    await next(page);
    assert.strictEqual((await look(page)).counter, '3 of 6');
    await page.click('#coachBack');
    await stepChange(page, 'capture');
    const back = await look(page);
    assert.deepStrictEqual([back.id, back.text, back.counter, back.ring], [two.id, two.text, two.counter, two.ring]);
    assert.strictEqual(await focused(), 'coachNext', 'and the keyboard is on Continue again');
    await page.keyboard.press('ArrowRight');
    await stepChange(page, 'connect');
    assert.strictEqual((await look(page)).counter, '3 of 6', '→ goes on');
    await page.keyboard.press('ArrowLeft');
    await stepChange(page, 'capture');
    assert.strictEqual((await look(page)).counter, '2 of 6', '← goes back');
    await page.keyboard.press('Enter');
    await stepChange(page, 'connect');
    assert.strictEqual((await look(page)).counter, '3 of 6', 'Enter goes on');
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
    // the panels are in closed sheets, so the cards and the centred capture step are left
    assert.ok(ids(seen).includes('capture'), 'the capture step shows');
  });
});

await check('Unsorted in the left column: its card sits right of the panel', async () => {
  await using(
    await launch({ settings: { layout: { left: ['tray', 'layers', 'colors'], right: ['zoom'] } } }),
    async page => {
      const seen = await walk(page);
      assert.deepStrictEqual(ids(seen), ALL);
      const m = seen.find(s => s.id === 'capture');
      assert.ok(m?.ring && m.target && m.target.x < 300, 'Unsorted is on the left');
      assert.ok(
        m.card.x >= m.ring.x + m.ring.w,
        `the card ${JSON.stringify(m.card)} is right of ${JSON.stringify(m.ring)}`,
      );
    },
  );
});

await check('both sides folded: the boards and Settings steps say what is behind the button they ring', async () => {
  await using(await launch(), async page => {
    const open = await walk(page);
    assert.ok(!open.some(m => /folded/.test(m.text)), 'with the sides open nothing is said to be folded');
    await page.keyboard.press('Alt+b');
    await still(page);
    const seen = await walk(page);
    assert.deepStrictEqual(ids(seen), ALL);
    for (const [id, what] of [
      ['boards', 'your boards are'],
      ['settings', 'Settings is'],
    ]) {
      const said = seen.find(m => m.id === id)?.text ?? '',
        usual = open.find(m => m.id === id)?.text;
      assert.strictEqual(said, `The side is folded, so ${what} behind this button. ${usual}`);
    }
    // and it is: the button they ring opens both
    await page.click('#rail [data-rail="boards"]');
    await still(page);
    for (const sel of ['#newProject', '#gearBtn']) assert.ok(await page.locator(sel).isVisible(), `${sel} is in it`);
  });
});

await check('one card: the connect step shows no try-it until a second card, then a wire finishes it', async () => {
  const one = {
    id: 'e',
    name: 'One note',
    cards: [{ id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'white', body: 'One note' }],
    wires: [],
    tray: [],
    view: { x: 500, y: 300, z: 1 },
  };
  await using(await launch({ boards: [one], open: 'e' }), async page => {
    await toStep(page, 'connect');
    const m = await look(page);
    assert.ok(!m.tryShown, `no try-it line, but "${m.tryText}"`);
    const spot = await bare(page);
    await page.mouse.dblclick(spot.x, spot.y);
    await page.waitForFunction(() => document.getElementById('coachTry')?.style.display !== 'none');
    await leaveNote(page);
    await still(page);
    assert.strictEqual((await look(page)).id, 'connect', 'a second card keeps the step');
    await wireUp(page);
    await nice(page, 'connect');
  });
});

await check('a new prototype board: Myra and connect are skipped, and no card covers its target', async () => {
  await using(await launch({ claude: true }), async (page, app) => {
    await size(app, page, 1440, 900);
    await openPrototype(page, freshRepo('fenmyr-tour-').repo);
    await page.waitForFunction(() => document.body.classList.contains('proto'));
    await still(page);
    const seen = await walk(page);
    // she is docked, so her pill is hidden, and a new prototype board has no card to wire yet
    assert.deepStrictEqual(
      ids(seen),
      ALL.filter(id => id !== 'myra' && id !== 'connect'),
    );
    for (const id of ['tools', 'capture']) {
      const m = seen.find(s => s.id === id);
      assert.ok(m?.target && !overlaps(m.card, m.target), `${id}: the card is off its target`);
    }
  });
});

await check('setup replayed from Settings → About: "Your first board" is not shown', async () => {
  await using(await launch(), async page => {
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#redoSetup');
    await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
    while (!(await page.locator('#onboard.last').count())) await page.click('#obNext');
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
