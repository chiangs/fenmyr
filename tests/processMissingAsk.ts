// Ask Myra what might be missing, under the gap in a process prototype's Time view: some of the time people say is on no card,
// so a button asks Myra to write the questions to ask the people who do each step, as a checklist on the board. On the client
// onboarding flow (a target of 7 days, people say 14 to 21, the slowest case takes 14.3) with its steps as notes and a
// section, and a stand-in Myra: the button is there only while time is missing, a double press by keyboard asks once, her
// chat has the person's own line and she is told the facts inside markers. Her answer lands outside the section with no
// wire, in one Undo, though it also asks to build, which is left undone. A build after it is sent the steps and not the
// checklist, and she is told which card it is, until Undo takes it away. A frame that sends the facts while a capture is
// shown, or more than 30 steps of them, asks nothing, and says why in the preview's log. TARGET_SHOTS names a folder for
// screenshots.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sitsIn } from '../src/shared/processSeed.ts';
import { GAP_LINE, GAP_TITLE } from '../src/shared/timeGap.ts';
import { buildStandIn } from './support/buildStandIn.ts';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { flowCards } from './support/flowCards.ts';
import { quiet } from './support/settled.ts';
import { targetWorld } from './support/targetWorld.ts';

const shots = process.env.TARGET_SHOTS;
const w = await targetWorld({ claude: true });
const { l, page, frame, text, until, planned, setBox, fromBox, toBox, goTo, headline, widthTo, shot } = w;
const standIn = buildStandIn(l);
const c = checks();

const BUTTON = 'Ask Myra what might be missing';
const NOTE = 'Myra writes questions for the people who do each step, as a checklist on the board.';
const button = () => frame.getByRole('button', { name: BUTTON });
const QUESTIONS = [
  'Host manager: how long does a request wait for you before you start on it?',
  'Host manager: when IT sends a request back, what is it usually missing?',
  'IT service desk: which details do you ask for that the request form does not have?',
  'Client: is the training link you are sent ever out of date?',
];

const { flow, cards, wires } = flowCards('onboarding');
const lane = { id: 'lane', type: 'section', x: -40, y: -40, w: 1300, h: 260, name: 'Host manager' } as const;
const board = { cards: [lane, ...cards], wires };
type Box = { x: number; y: number; w: number; h: number };
const onSome = (a: Box) =>
  [lane, ...cards].some(z => a.x < z.x + z.w && z.x < a.x + a.w && a.y < z.y + z.h && z.y < a.y + a.h);
const said = { target: w.TARGET, actual: w.ACTUAL };
const flowText = `${JSON.stringify({ ...flow, ...said }, null, 2)}\n`;

const current = () =>
  page.evaluate(() => {
    const b = window.__fenmyr.curBoard();
    return {
      ids: b.cards.map(x => x.id),
      wires: b.wires.map(x => x.id),
      questions: b.cards.filter(x => x.asks).map(x => x.id),
      made: b.cards.flatMap(x => (x.type === 'checklist' ? [x] : [])),
    };
  });
const chat = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('#mcList .mc-msg')].map(m => ({
      who: [...m.classList].find(x => x === 'me' || x === 'myra') ?? '',
      text: m.firstChild?.textContent ?? '',
    })),
  );
const mine = async () => (await chat()).filter(m => m.who === 'me' && m.text === GAP_LINE);
const gapMessages = () => page.evaluate(() => Number(Reflect.get(window, '__gap')));
// the ids of the cards a build's prompt lists, and the cards of the board it was sent
const sentIds = (prompt: string) => {
  const found = /\nTHE CARDS ON THE BOARD \([^\n]*\):\n([\s\S]*?)\n\nPICTURES OF THEM/.exec(prompt);
  assert(found, 'the prompt has its cards');
  const list: unknown = JSON.parse(found[1] ?? '');
  assert(Array.isArray(list), 'the cards are a list');
  return list.map(x => String(x.id)).toSorted();
};

try {
  await w.start();
  const srcDir = path.dirname(await w.open(flowText, board));
  await page.waitForFunction(() => document.getElementById('mChat')?.checkVisibility({ visibilityProperty: true }));
  await widthTo(w.WIDE);
  await goTo('Time', headline);
  await page.evaluate(() => {
    Reflect.set(window, '__gap', 0);
    addEventListener('message', e => {
      if (typeof e.data === 'object' && e.data?.type === 'gap')
        Reflect.set(window, '__gap', Reflect.get(window, '__gap') + 1);
    });
  });
  // the view on a point of the board, at 60%, in the middle of the board's column
  const lookAt = async (x: number, y: number) => {
    await page.evaluate(
      ({ x, y }) => {
        const st = document.querySelector('[data-p="canvas"]')?.getBoundingClientRect();
        const z = 0.6;
        Object.assign(window.__fenmyr.view, {
          x: (st?.width ?? 800) / 2 - x * z,
          y: (st?.height ?? 600) / 2 - y * z,
          z,
        });
        window.__fenmyr.applyView();
      },
      { x, y },
    );
    await quiet(page);
  };
  // looking at the middle of the process, where a new card of hers would otherwise land on its steps
  await lookAt(600, 300);
  const before = await current();

  await c.check(
    'the button, with its words under it, is under the gap while time is missing, and only then',
    async () => {
      assert.strictEqual(await button().count(), 1, 'a button');
      assert.strictEqual(await text(planned.getByText(NOTE)), NOTE, 'and the words under it');
      assert.strictEqual(
        await text(w.gap),
        'Up to 6.7 days aren’t on your map Even the slowest case here takes 14.3 days. Some steps take longer than the cards say, or something happens that no card mentions.',
      );
      // what people say is covered: the slowest case takes less than 2 days more than the 1 to 2 they say
      await setBox(fromBox, '1');
      await setBox(toBox, '2');
      await until(async () => (await text(w.gap)).startsWith('Your map covers'), 'the map covers the time');
      assert.strictEqual(await button().count(), 0, 'no button when the map covers it');
      assert.strictEqual(await planned.getByText(NOTE).count(), 0, 'nor words about one');
      await setBox(fromBox, '');
      await setBox(toBox, '');
      await until(async () => (await text(w.gap)).startsWith('Fill in how long'), 'no time is said');
      assert.strictEqual(await button().count(), 0, 'no button when no time is said');
      await setBox(fromBox, '14');
      await setBox(toBox, '21');
      await until(async () => (await text(w.gap)).startsWith('Up to 6.7 days'), 'the gap is back');
      assert.strictEqual(await button().count(), 1, 'and the button with it');
    },
  );

  // for looking at: the button at the width of a laptop and of a phone, scrolled to the end of the page, where it is
  const scrollTo = (to: 'end' | 'start') =>
    frame
      .locator('body')
      .evaluate((_, where) => window.scrollTo(0, where === 'end' ? document.documentElement.scrollHeight : 0), to);
  for (const width of [1200, 375]) {
    await widthTo(width);
    await scrollTo('end');
    await shot(`gap-button-${width}`);
    await scrollTo('start');
  }
  await widthTo(w.WIDE);

  await c.check('a button is named by its words, and has the primary look', async () => {
    assert.strictEqual(await button().textContent(), BUTTON);
    assert.match((await button().getAttribute('class')) ?? '', /bg-slate-900/);
  });

  // her answer: the questions as a checklist, which also asks to build and draws a wire, that she is told not to
  standIn.answer(
    {
      say: 'Here are the questions I would ask, grouped by who you would ask.',
      // on top of a step, where a person's own card would be, and she is not told where it goes
      add: [{ type: 'checklist', title: GAP_TITLE, items: QUESTIONS, x: 300, y: 0 }],
      build: { request: 'Build the onboarding process with these steps.' },
    },
    500,
  );
  const [asksBefore, buildsBefore] = [standIn.asks().length, standIn.builds().length];

  await c.check('pressed twice by keyboard, it asks once, and her chat has the person’s own line', async () => {
    await button().focus();
    await button().press('Enter');
    await button().press('Enter');
    await eventually(gapMessages, 2, { label: 'the preview sent the facts twice' });
    await until(async () => standIn.asks().length === asksBefore + 1, 'she is asked');
    assert.strictEqual((await mine()).length, 1, 'one line of the person’s in the chat');
    assert.ok(
      !(await chat()).some(m => m.text.includes('<<<') || m.text.includes('checklist')),
      'with none of the facts',
    );
    assert.match(await text(planned.getByText('Asked.')), /^Asked\./, 'and the button says it was asked');
    await quiet(page, { motion: false });
    assert.strictEqual(standIn.asks().length, asksBefore + 1, 'and still once');
  });

  await c.check('she is told the facts inside markers and what to write, and the cards the steps came from', () => {
    const prompt = standIn.asks()[asksBefore] ?? '';
    assert.ok(prompt.includes(`The person asked you: ${GAP_LINE}\n`));
    assert.strictEqual(prompt.split('<<<time facts:').length, 2, 'the facts start once');
    const inside = prompt.split('<<<time facts:\n')[1]?.split('\n>>>')[0] ?? '';
    for (const fact of [
      'Process: Client onboarding',
      'People say it takes: 14 to 21 days',
      'The slowest case on the map: With stale docs, 14.3 days',
      'Not on any card: up to 6.7 days',
      '2. Create account. Done by IT service desk. Took 2 days. Ran again.',
    ])
      assert.ok(inside.includes(fact), `the facts say: ${fact}`);
    assert.ok(inside.includes('From the cards: account.'), 'with the card a step came from, which is on the board');
    assert.ok(prompt.includes(`titled "${GAP_TITLE}"`) && prompt.includes('Change no other card, draw no wire'));
    assert.ok(!prompt.includes('hold questions the person is taking'), 'and none are yet told of as questions');
  });

  await c.check(
    'her checklist lands outside the section, with no wire, and the card is marked as questions',
    async () => {
      await until(async () => (await current()).made.length === 1, 'the checklist lands');
      const now = await current();
      const [made] = now.made;
      assert.strictEqual(made?.type === 'checklist' && made.title, GAP_TITLE);
      assert.deepStrictEqual(made?.type === 'checklist' && made.items?.map(i => i.t), QUESTIONS);
      assert.deepStrictEqual(now.wires, before.wires, 'no wire was drawn');
      assert.deepStrictEqual(
        now.ids.toSorted(),
        [...before.ids, made?.id ?? ''].toSorted(),
        'and no other card changed',
      );
      assert.ok(made && !sitsIn(lane, made), `it is outside the section: ${JSON.stringify(made && [made.x, made.y])}`);
      assert.ok(made && !onSome(made), 'and on no card, so it hides none of the process, though she put it on a step');
      const natural = await page.evaluate(() => {
        const el = [...document.querySelectorAll('.card.checklist')].find(e =>
          e.querySelector('.checklist-title')?.textContent?.startsWith('Questions'),
        );
        const body = el?.querySelector('.card-content');
        if (!(el instanceof HTMLElement) || !(body instanceof HTMLElement)) return 0;
        const was = el.style.height;
        el.style.height = 'auto';
        body.style.height = 'auto';
        const h = body.offsetHeight;
        el.style.height = was;
        body.style.height = '';
        return h;
      });
      assert.ok(
        made && made.h >= natural,
        `it is as tall as its questions need, to show them all: ${made?.h} of ${natural}`,
      );
      assert.ok(made && made.h <= natural + 60, `and not much taller: ${made?.h} of ${natural}`);
      assert.deepStrictEqual(now.questions, [made?.id], 'it is marked, and no other card is');
      await until(async () => (await chat()).some(m => m.text.startsWith('Here are the questions')), 'her line is in');
      assert.strictEqual(standIn.builds().length, buildsBefore, 'she asked to build, and it was not done');
    },
  );

  // for looking at: the board with her card, in a window wide enough to read it beside the preview
  if (shots) {
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2200, 1000));
    const [made] = (await current()).made;
    await lookAt((made?.x ?? 0) + 120, (made?.y ?? 0) + 150);
    await page.screenshot({ path: path.join(shots, 'gap-board-2200.png') });
  }
  await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1500, 2600));
  await quiet(page, { motion: false });

  await c.check('a build after it is sent the steps and not the checklist, even when it is selected', async () => {
    const [made] = (await current()).made;
    const { id = '' } = made ?? {};
    const build = async (selected: string[]) => {
      const n = standIn.builds().length;
      standIn.next({ files: { 'src/flow.json': flowText }, reply: `Built ${selected.length}.` });
      await page.evaluate(
        ({ ids }) => {
          window.__fenmyr.selectOnly(ids);
          return window.__fenmyr.applyMyra({ say: 'Writing it now.', build: { request: 'Build it.' } }, 'Build it.');
        },
        { ids: selected },
      );
      await eventually(() => standIn.builds().length, n + 1, { label: 'the build is sent to the builder' });
      await page.waitForFunction(
        t => [...document.querySelectorAll('#mcList .mc-msg')].some(m => m.firstChild?.textContent === t),
        `Built ${selected.length}.`,
      );
      await quiet(page, { motion: false });
      return standIn.builds()[n] ?? '';
    };
    const all = (await current()).ids.filter(x => x !== id && x !== 'lane').toSorted();
    // a copy to hand to someone is questions as well
    const only = (x: string) =>
      page.evaluate(y => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        window.__fenmyr.selectOnly([y]);
      }, x);
    await only(id);
    await page.keyboard.press('Control+d');
    await until(async () => (await current()).questions.length === 2, 'Ctrl+D copies the checklist with its mark');
    for (const selected of [[], [id]]) {
      const prompt = await build(selected);
      assert.deepStrictEqual(
        sentIds(prompt).filter(x => x !== 'lane'),
        all,
        `the cards sent, with ${selected.length} selected`,
      );
      for (const item of QUESTIONS) assert.ok(!prompt.includes(item), `none of its items are sent: ${item}`);
      assert.ok(!prompt.includes(GAP_TITLE), 'nor its title');
    }
    await only((await current()).questions.find(x => x !== id) ?? '');
    await page.keyboard.press('Delete');
    await until(async () => (await current()).made.length === 1, 'the copy is deleted');
    const file = JSON.parse(fs.readFileSync(path.join(srcDir, 'board.json'), 'utf8'));
    assert.ok(!file.cards.some((x: { id: string }) => x.id === id), 'src/board.json, as it was sent, has none either');
  });

  await c.check('she is told which card it is, as no step, until it is gone', async () => {
    const asked = async () => {
      const n = standIn.asks().length;
      standIn.answer({ say: 'ok' });
      await page.evaluate(() => window.__fenmyr.ask('Is the process right?'));
      await eventually(() => standIn.asks().length, n + 1, { label: 'Myra is asked' });
      return standIn.asks()[n] ?? '';
    };
    const [made] = (await current()).made;
    const told = await asked();
    assert.ok(told.includes(`The cards with this id "${made?.id}" hold questions the person is taking`), 'she is told');
    assert.ok(told.includes('they are not steps and not part of the process'));
    const reply = page.locator('#mcList .mc-msg', { hasText: 'Here are the questions' });
    await reply.locator('.m-acts button', { hasText: 'Undo' }).click();
    await until(async () => (await current()).made.length === 0, 'Undo takes the checklist away');
    const undone = await current();
    assert.deepStrictEqual(undone.ids.toSorted(), before.ids.toSorted(), 'and only it');
    assert.deepStrictEqual(undone.wires, before.wires);
    assert.ok(
      !(await asked()).includes('hold questions the person is taking'),
      'with it gone she is told nothing of it',
    );
  });

  // what the frame says is handled in the order it is said, so a line it logs after the facts is proof it has dealt with them
  const frameSays = async (...messages: object[]) => {
    const handle = await page.locator('#pr-preview iframe').elementHandle();
    const f = await handle?.contentFrame();
    assert.ok(f, 'the preview has a frame');
    await f.evaluate(all => {
      for (const m of all) parent.postMessage({ fenmyrPreview: true, ...m }, '*');
    }, messages);
  };
  const logs = (words: string) =>
    until(async () => (await page.locator('.pv-log').innerText()).includes(words), `the log says ${words}`);
  const step = { name: 'Check', who: 'Priya', hours: 3, cards: [], again: false, unseen: [] };
  const facts = (n: number) => ({
    process: 'P',
    actual: { from: 100, to: 200 },
    slowest: { name: 'K', hours: 50 },
    gap: { least: 50, most: 150 },
    steps: Array.from({ length: n }, () => step),
  });

  await c.check(
    'more than 30 steps from the frame are refused with a line in the preview log, and ask nothing',
    async () => {
      const [asks, lines] = [standIn.asks().length, (await mine()).length];
      standIn.answer({ say: 'Noted.', add: [{ type: 'checklist', title: GAP_TITLE, items: QUESTIONS.slice(0, 2) }] });
      await frameSays({ type: 'gap', gap: facts(31) });
      await logs('More than 30 steps');
      assert.deepStrictEqual([standIn.asks().length, (await mine()).length], [asks, lines], 'nothing was asked');
      await frameSays({ type: 'gap', gap: { nothing: 'of the sort' } });
      await logs('Fenmyr couldn’t read');
      assert.deepStrictEqual(
        [standIn.asks().length, (await mine()).length],
        [asks, lines],
        'nor was it for a gap it can’t read',
      );
      await frameSays({ type: 'gap', gap: facts(30) });
      await until(async () => standIn.asks().length === asks + 1, '30 are asked');
      await until(async () => (await current()).made.length === 1, 'and her checklist lands');
      const [second] = (await current()).made;
      assert.ok(second && !onSome(second), 'clear of the process, with no place from her, as the view is on it');
    },
  );

  await c.check('a frame that sends the facts while a capture is shown asks nothing', async () => {
    await eventually(async () => (await mine()).length, 2, { label: 'the last ask is answered' });
    await quiet(page, { motion: false });
    const git = (...a: string[]) =>
      execFileSync('git', ['-C', w.repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...a]);
    git('add', '-A');
    git('commit', '-qm', 'Onboarding');
    // the times typed above were never kept, and a capture waits for those, builds or no builds
    await page.click('.kb-reset');
    await page.click('[data-pv="capture"]');
    await page.waitForFunction(() => window.__fenmyr.curBoard().cards.some(x => x.type === 'image'));
    await page
      .locator('.card.image')
      .first()
      .evaluate(el => {
        const r = el.getBoundingClientRect(),
          at = { bubbles: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1 };
        el.dispatchEvent(new PointerEvent('pointerdown', at));
        el.dispatchEvent(new PointerEvent('pointerup', at));
      });
    await page.waitForFunction(() => !document.querySelector('.pv-then')?.hasAttribute('hidden'));
    const [asks, lines] = [standIn.asks().length, (await mine()).length];
    await frameSays({ type: 'gap', gap: facts(3) }, { type: 'console', level: 'log', text: 'after the facts' });
    await logs('after the facts');
    assert.deepStrictEqual([standIn.asks().length, (await mine()).length], [asks, lines], 'nothing was asked');
  });

  assert.deepStrictEqual(l.errors, []);
  c.done();
} finally {
  await w.close();
}
console.log('PROCESS MISSING ASK OK');
