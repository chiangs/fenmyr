import assert from 'node:assert';
import type { Locator } from 'playwright';
import { columnFigures } from '../../src/kit/process/views/simColumnFigures.ts';
import { queueWords } from '../../src/kit/process/views/simQueue.ts';
import { sayOf } from '../../src/kit/process/views/simWords.ts';
import { quiet } from './settled.ts';
import type { Columns } from './simChanges.ts';
import { need, PHONE, type simWorld, WIDE } from './simWorld.ts';

// What the test of Simulate with changes tried does on the page: the keyboard through the panel's forms for each change, a watch
// on which columns are worked out and how long the page is held up, what Fenmyr is told to put on the board, and a look at the
// columns against what the engine gives for them, at the preview's width and at phone width.

type Seen = { gap: number; work: number; busy: string[] };
declare global {
  interface Window {
    __cols?: Seen;
    __put?: string[];
  }
}

export function changesPage(w: Awaited<ReturnType<typeof simWorld>>) {
  const { page, frame, text, texts, click, until, headline } = w;
  const panel = frame.locator('aside[aria-label="Try a change"]');
  const list = frame.locator('ul[aria-label="Changes side by side"]');
  const cols = list.locator('> li');
  const column = (name: string) => cols.filter({ has: frame.getByRole('heading', { name, exact: true }) });
  const names = () => texts(cols.locator('h3'));
  const settled = () =>
    until(
      async () =>
        (await frame.locator('[role="tabpanel"] [aria-busy="true"]').count()) === 0 &&
        !(await headline.first().innerText()).startsWith('Working'),
      'the columns are worked out',
      60000,
    );

  // the keyboard from the control it is on to the one wanted, and into a form's boxes
  const reach = async (to: Locator) => {
    for (let i = 0; i < 16 && !(await to.evaluate(x => x === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    assert.ok(await to.evaluate(x => x === document.activeElement), 'Tab reaches it');
  };
  const openForm = async (name: string) => {
    await panel.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
    const form = frame.getByRole('form', { name });
    await form.waitFor();
    return form;
  };
  const typeInto = async (field: Locator, words: string) => {
    await reach(field);
    await page.keyboard.press('Control+a');
    await page.keyboard.type(words);
  };
  const sent = async (form: Locator) => {
    await page.keyboard.press('Enter');
    await form.waitFor({ state: 'detached' });
  };
  const tryLegal = async () => {
    const form = await openForm('Change what someone takes on');
    await typeInto(form.getByLabel('Who', { exact: true }), 'Legal');
    await typeInto(form.getByLabel('How many'), '6');
    await sent(form);
  };
  const trySentBack = async () => {
    const form = await openForm('Change how often a choice is made');
    await typeInto(form.getByLabel('Choice', { exact: true }), 'Triage the idea: Send');
    await typeInto(form.getByLabel('How often (per cent)'), '15');
    await sent(form);
  };
  const tryLow = async () => {
    const form = await openForm('Send some cases a shorter way');
    await typeInto(form.getByLabel('Step', { exact: true }), 'Assess');
    await typeInto(form.getByLabel('Of those that'), 'Pass on');
    await typeInto(form.getByLabel('Go straight to'), 'Pilot approved');
    await typeInto(form.getByLabel('How many (per cent)'), '50');
    await typeInto(form.getByLabel('Name for this way'), 'Low risk');
    await sent(form);
  };
  const trySooner = async () => {
    const form = await openForm('Start a step sooner');
    await form.getByLabel('Step to start sooner').selectOption('legal');
    await form.getByLabel('Right after').selectOption('assessment');
    await click(form.getByRole('button', { name: 'Try this' }));
    await form.waitFor({ state: 'detached' });
  };

  // what the page watches while it works: the longest the page was held up, the longest it was at work, and the columns that were
  // ever being worked out
  const watch = () =>
    frame.locator('body').evaluate(() => {
      const seen: Seen = { gap: 0, work: 0, busy: [] };
      window.__cols = seen;
      let at = performance.now();
      const tick = () => {
        const now = performance.now();
        seen.gap = Math.max(seen.gap, now - at);
        at = now;
        setTimeout(tick, 0);
      };
      tick();
      let since: number | undefined;
      new MutationObserver(() => {
        const busy = document.querySelector('[role="tabpanel"] [aria-busy="true"]') !== null;
        if (busy) since ??= performance.now();
        else if (since !== undefined) {
          seen.work = Math.max(seen.work, performance.now() - since);
          since = undefined;
        }
        for (const li of document.querySelectorAll('ul[aria-label="Changes side by side"] > li[aria-busy="true"]')) {
          const name = li.querySelector('h3')?.textContent ?? '';
          if (!seen.busy.includes(name)) seen.busy.push(name);
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    });
  const seenNow = async () => {
    const got = await frame.locator('body').evaluate(() => window.__cols);
    assert.ok(got, 'the page is being watched');
    return got;
  };
  const resetSeen = () =>
    frame.locator('body').evaluate(() => {
      if (window.__cols) Object.assign(window.__cols, { gap: 0, work: 0, busy: [] });
    });

  // what Fenmyr is told to put on the board, by the kind of each change, taken before anything else hears it
  const listenForPuts = () =>
    page.evaluate(() => {
      window.__put = [];
      window.addEventListener(
        'message',
        e => {
          if (e.data?.type !== 'tries') return;
          window.__put?.push(JSON.stringify(e.data.tries.map((t: { try: unknown }) => t.try)));
          e.stopImmediatePropagation();
        },
        true,
      );
    });
  const puts = () => page.evaluate(() => window.__put ?? []);

  // the page's columns are the engine's: each with its words, its figures, how sure it is and where the queue went
  const expectColumns = async (got: Columns, hidden: string[], why: string) => {
    const shown = got.variants.filter(v => !hidden.includes(v.name));
    assert.deepStrictEqual(
      await names(),
      shown.map(v => v.name),
      `${why}: the columns`,
    );
    assert.strictEqual(await text(headline.first()), got.headline.text, `${why}: the headline`);
    for (const [at, v] of got.variants.entries()) {
      if (hidden.includes(v.name)) continue;
      const done = need(got.dones[at]);
      const fig = columnFigures(done, got.end, at === 0 ? undefined : got.now);
      const j = got.judged.find(x => x.variant.id === v.id);
      const parts = [
        v.said,
        v.was,
        fig.times?.range,
        fig.times?.middle,
        fig.times && `Slowest tenth take over ${fig.times.slow}`,
        fig.target && `${fig.target.label} ${fig.target.value}`,
        fig.reach,
        j?.sure.words,
        j ? queueWords(j.effect, done.flow) : `${sayOf(done).headline}.`,
      ].filter(p => p !== undefined && p !== '');
      const said = await text(column(v.name));
      for (const part of parts) assert.ok(said.includes(part ?? ''), `${why}: ${v.name} says “${part}” in “${said}”`);
      assert.strictEqual(
        await column(v.name).getByRole('button', { name: 'Put this one on the board' }).count(),
        v.kind === 'own' ? 1 : 0,
        `${why}: ${v.name} puts one on the board only when it is one change`,
      );
    }
  };

  // the results, the changes and What this assumes, read in one turn inside the page: read one by one from outside, the pane can
  // still be fitting the preview to its new width between two of them
  const placesNow = () =>
    frame.locator('body').evaluate(body => {
      const at = (selector: string) => {
        const r = body.querySelector(selector)?.getBoundingClientRect();
        return r && { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      return {
        results: at('[role="tabpanel"]'),
        rail: at('aside[aria-label="Try a change"]'),
        under: at('aside[aria-label="What this assumes"]'),
      };
    });

  // nothing sticks out or lies over another, and the results have the room they need beside the column of panels
  const layout = async (why: string, wide: boolean) => {
    // the charts take the width of their column a frame after it changes, so wait for that before looking
    const end = Date.now() + 5000;
    while (Date.now() < end && ((await w.outside()).length > 0 || (await w.sideways())))
      await quiet(page, { motion: false });
    assert.strictEqual(await w.sideways(), false, `${why}: nothing scrolls sideways`);
    assert.deepStrictEqual(await w.outside(), [], `${why}: nothing sticks out`);
    const boxes = await w.boxes(cols);
    assert.deepStrictEqual(
      boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            b => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5,
          )
          .map(b => `${a.id} and ${b.id}`),
      ),
      [],
      `${why}: no column lies over another`,
    );
    // the range a typical case's time falls in is the big figure of a column: where it doesn't fit on one line, it breaks
    // between its two figures and never inside one, whatever the system's font
    const split = await cols.evaluateAll(all =>
      all.flatMap(li =>
        [...li.querySelectorAll('[data-figure]')].some(
          part => new Set([...part.getClientRects()].map(r => Math.round(r.top))).size > 1,
        )
          ? [li.querySelector('h3')?.textContent]
          : [],
      ),
    );
    assert.deepStrictEqual(split, [], `${why}: no column's range breaks inside a figure`);
    const whole = await cols.evaluateAll(all =>
      all.flatMap(li => {
        const big = li.querySelector('.text-\\[22px\\]');
        return big?.textContent?.includes(' to ') && big.querySelectorAll('[data-figure]').length !== 2
          ? [li.querySelector('h3')?.textContent]
          : [];
      }),
    );
    assert.deepStrictEqual(whole, [], `${why}: a column's range is drawn as its two figures`);
    const { results, rail, under } = await placesNow();
    assert.ok(results && rail && under, `${why}: the results and both panels are on the page`);
    if (wide) {
      assert.ok(results.width >= 560, `${why}: the results have ${results.width} px`);
      assert.ok(rail.x >= results.x + results.width - 1, `${why}: the panels are beside the results`);
      assert.ok(under.y >= rail.y + rail.height - 1, `${why}: What this assumes is under the changes`);
      assert.ok(Math.abs(under.x - rail.x) <= 1 && Math.abs(under.width - rail.width) <= 1, `${why}: one column`);
    } else {
      assert.ok(rail.y >= results.y + results.height - 1, `${why}: the panels are under the results at this width`);
      assert.ok(
        boxes.every(b => b.right - b.left >= 280),
        `${why}: each column is wide enough to read`,
      );
    }
  };

  // the same page at phone width, looked at and put back
  const atPhone = async (name: string, why: string) => {
    await w.widthTo(PHONE);
    try {
      await layout(`${why} at phone width`, false);
      await w.shot(`${name}-${PHONE}`);
    } finally {
      await w.widthTo(WIDE);
    }
  };

  // the earlier version Fenmyr's bar has chosen to compare with, as the page is told of it; none goes back to comparing with nothing
  const compareWith = (label: string, flowText: string | null) =>
    page.evaluate(
      ({ label, flowText }) => {
        const win = document.querySelector<HTMLIFrameElement>('#pr-preview iframe')?.contentWindow;
        win?.postMessage({ fenmyrBaseline: true, label, flow: flowText, tweaks: '' }, '*');
      },
      { label, flowText },
    );

  return {
    panel,
    list,
    cols,
    column,
    settled,
    tryLegal,
    trySentBack,
    tryLow,
    trySooner,
    watch,
    seenNow,
    resetSeen,
    listenForPuts,
    compareWith,
    puts,
    expectColumns,
    layout,
    atPhone,
  };
}
