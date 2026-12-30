// The review of what the other computer changed on a board too (#518), in the app, from a board that keeps clashes: the
// bar says how many, Review takes them one at a time in words, Take is one Undo step, Keep drops the clash, Remove takes
// a card the other computer removed, Later hides the bar until the board opens again, and the board is saved without
// them once all are done. Each side of a note is drawn as it looks, and Keep both puts the other's beside it. A board the
// other computer took out of the project is one question, and Remove asks twice.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const l = await launch({});
const { page } = l;
const shots = process.env.CLASH_SHOTS;

const note = (id: string, x: number, ord: string, title: string, body: string) => ({
  id,
  type: 'note',
  x,
  y: 120,
  w: 220,
  h: 140,
  ord,
  title,
  body,
});
// in this computer's time, as the bar shows it
const at = new Date(2026, 11, 16, 13, 2).getTime();
const board = {
  id: 'clashed',
  name: 'Clashed',
  cards: [
    note('n1', 100, 'a1', 'Plan', 'here'),
    note('n2', 400, 'a2', 'Later', 'two'),
    note('n3', 700, 'a3', 'Gone', 'three'),
  ],
  wires: [],
  tray: [],
  clashes: [
    {
      kind: 'field',
      at: ['card', 'n1', 'body'],
      take: [{ path: ['card', 'n1', 'body'], was: 'here', now: 'there' }],
      when: at,
    },
    {
      kind: 'field',
      at: ['card', 'n2', 'title'],
      take: [{ path: ['card', 'n2', 'title'], was: 'Later', now: 'Later, there' }],
      when: at,
    },
    { kind: 'field', at: ['card', 'n2', 'x'], take: [{ path: ['card', 'n2', 'x'], was: 400, now: 900 }], when: at },
    { kind: 'droppedThere', at: ['card', 'n3'], take: [{ path: ['card', 'n3'], was: true, now: undefined }], when: at },
  ],
};

// the two sides differ only in how a shortcut is written, as a board a Mac and a Linux computer both edited once could
const keysBoard = {
  ...board,
  id: 'keys',
  name: 'Keys',
  cards: [note('k', 100, 'a1', '⌘K', 'Press ⌘K here')],
  clashes: [
    {
      kind: 'field',
      at: ['card', 'k', 'body'],
      take: [{ path: ['card', 'k', 'body'], was: 'Press ⌘K here', now: 'Press Ctrl+K here' }],
      when: at,
    },
  ],
};

const text = (id: string) => page.evaluate(id => document.getElementById(id)?.textContent ?? '', id);
const shown = (id: string) => page.evaluate(id => document.getElementById(id)?.hidden === false, id);
const cards = () =>
  page.evaluate(() =>
    (window.__fenmyr.curBoard()?.cards ?? []).map(c => [c.id, c.x, 'body' in c ? c.body : undefined] as const),
  );
const titleOf = (id: string) =>
  page.evaluate(id => {
    const card = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return card && 'title' in card ? card.title : undefined;
  }, id);
const press = async (selector: string) => {
  await page.click(selector);
  await quiet(page, { motion: false });
};
// each side's drawing, when it is shown: the kind of card and the words in its body
const drawn = () =>
  page.evaluate(() =>
    ['crOursCard', 'crTheirsCard'].map(id => {
      const box = document.getElementById(id),
        card = box?.querySelector('.card');
      return box?.hidden || !card ? null : [card.classList[1], card.querySelector('.note-body')?.textContent ?? null];
    }),
  );
const shot = async (name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

const c = checks();
try {
  await page.evaluate(async b => {
    await window.Fenmyr.save(JSON.parse(b));
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('clashed');
  }, JSON.stringify(board));
  await quiet(page, { motion: false });

  await c.check('the bar says how many changes need a look, and when they came', async () => {
    assert.ok(await shown('clashBar'));
    assert.strictEqual(
      await text('cbText'),
      'The other computer changed this board too, on 16 Dec at 13:02. 4 changes need you.',
    );
    await shot('bar');
  });

  await c.check('Review takes them one at a time, in words, with each side', async () => {
    await press('#cbReview');
    assert.ok(await shown('clashReview'));
    assert.deepStrictEqual(
      [await text('crCount'), await text('crWhat'), await text('crOurs'), await text('crTheirs')],
      ['1 of 4', '“Plan” · Body', 'here', 'there'],
    );
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), 'crKeep', 'the first choice has focus');
    assert.deepStrictEqual(
      await drawn(),
      [
        ['note', 'here'],
        ['note', 'there'],
      ],
      'each side is drawn as the note looks, with its own words',
    );
    assert.ok(await shown('crBoth'), 'and Keep both is offered');
    await shot('review');
  });

  await c.check('each Take puts the other computer’s words in as a step of its own', async () => {
    await page.click('#crTake');
    // the next at once, inside the time a change takes to settle into its undo step
    await page.click('#crTake');
    await quiet(page, { motion: false });
    assert.strictEqual(await titleOf('n2'), 'Later, there');
    assert.deepStrictEqual(await cards(), [
      ['n1', 100, 'there'],
      ['n2', 400, 'two'],
      ['n3', 700, 'three'],
    ]);
    assert.deepStrictEqual([await text('crCount'), await text('crWhat')], ['1 of 2', '“Later, there” · Place']);
    assert.ok(!(await shown('crSides')), 'a place has no words to show');
    await page.keyboard.press('Escape');
    await quiet(page, { motion: false });
    assert.ok(!(await shown('clashReview')), 'Esc closes the review');
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.id),
      'cbReview',
      'and focus goes back to Review',
    );
    await page.locator('#cards').click({ position: { x: 5, y: 5 }, force: true });
    await page.keyboard.press('Control+z');
    await quiet(page, { motion: false });
    assert.deepStrictEqual(
      [await titleOf('n2'), (await cards())[0]?.[2]],
      ['Later', 'there'],
      'one Undo takes back only the last choice',
    );
    await page.keyboard.press('Control+z');
    await quiet(page, { motion: false });
    assert.strictEqual((await cards())[0]?.[2], 'here', 'and the next, the one before');
    assert.strictEqual(
      await text('cbText'),
      'The other computer changed this board too, on 16 Dec at 13:02. 2 changes need you.',
    );
  });

  await c.check(
    'Keep leaves this computer’s place, and Remove takes away the card the other computer removed',
    async () => {
      await press('#cbReview');
      await press('#crShow');
      const picked = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#cards .sel')].map(e => e.dataset.id),
      );
      assert.deepStrictEqual(picked, ['n2'], 'Show on board picks it');
      assert.ok(!(await shown('crOursCard')) && !(await shown('crBoth')), 'a place is told, not drawn');
      await press('#crKeep');
      assert.deepStrictEqual(
        [await text('crCount'), await text('crWhat'), await text('crKeep'), await text('crTake')],
        ['', '“Gone”', 'Keep it', 'Remove it'],
      );
      await press('#crTake');
      assert.deepStrictEqual(await cards(), [
        ['n1', 100, 'here'],
        ['n2', 400, 'two'],
      ]);
      assert.ok(!(await shown('clashReview')) && !(await shown('clashBar')), 'with none left, both go');
      const saved = await page.evaluate(async () => (await window.Fenmyr.load('clashed'))?.clashes);
      assert.strictEqual(saved, undefined, 'and the board is saved without them');
    },
  );

  await c.check('Later hides the bar until the board opens again', async () => {
    await page.evaluate(async b => {
      await window.__fenmyr.openBoard('other');
      await window.Fenmyr.save(JSON.parse(b));
      await window.__fenmyr.openBoard('clashed');
    }, JSON.stringify(board));
    await quiet(page, { motion: false });
    await press('#cbLater');
    assert.ok(!(await shown('clashBar')));
    await page.evaluate(async () => {
      await window.__fenmyr.openBoard('other');
      await window.__fenmyr.openBoard('clashed');
    });
    await quiet(page, { motion: false });
    assert.ok(await shown('clashBar'));
  });

  await c.check('Keep this computer’s for all drops every one in one press', async () => {
    await press('#cbReview');
    await press('[data-cr="keepAll"]');
    assert.ok(!(await shown('clashBar')));
    assert.deepStrictEqual(await cards(), [
      ['n1', 100, 'here'],
      ['n2', 400, 'two'],
      ['n3', 700, 'three'],
    ]);
  });

  const removed = (id: string) => ({
    id,
    name: 'Old plans',
    cards: [note('n9', 100, 'a1', 'Old', 'kept')],
    wires: [],
    tray: [],
    clashes: [{ kind: 'removedThere', at: [], take: [], when: at }],
  });
  const openRemoved = async (id: string) => {
    await page.evaluate(
      async b => {
        await window.Fenmyr.save(JSON.parse(b));
        await window.__fenmyr.refreshBoards();
        await window.__fenmyr.openBoard(JSON.parse(b).id);
      },
      JSON.stringify(removed(id)),
    );
    await quiet(page, { motion: false });
  };

  await c.check('a board the other computer took out is one question, and Remove asks once more', async () => {
    await openRemoved('gone1');
    assert.strictEqual(
      await text('cbText'),
      'The other computer took this board out of the project, on 16 Dec at 13:02.',
    );
    await press('#cbReview');
    assert.deepStrictEqual(
      [await text('crWhat'), await text('crHow'), await text('crKeep'), await text('crTake')],
      ['This board', 'The other computer took this board out of the project.', 'Keep here', 'Remove here'],
    );
    await press('#crTake');
    assert.deepStrictEqual(
      [await text('crHow'), await text('crTake')],
      ['Remove “Old plans” from this computer too? This can’t be undone.', 'Remove'],
    );
    assert.ok(await page.evaluate(() => document.getElementById('crTake')?.classList.contains('danger')));
    await press('#crKeep');
    assert.ok(!(await shown('clashBar')), 'Keep here settles it');
    const saved = await page.evaluate(async () => {
      const b = await window.Fenmyr.load('gone1');
      return [b?.cards?.length, b?.clashes];
    });
    assert.deepStrictEqual(saved, [1, undefined], 'and the board stays, without the question');
  });

  await c.check('Remove, asked twice, takes the board from this computer and opens another', async () => {
    await openRemoved('gone2');
    await press('#cbReview');
    await press('#crTake');
    await press('#crTake');
    const after = await page.evaluate(async () => ({
      open: window.__fenmyr.curBoard()?.id,
      listed: (await window.Fenmyr.list()).some(b => b.id === 'gone2'),
    }));
    assert.notStrictEqual(after.open, 'gone2');
    assert.strictEqual(after.listed, false);
  });

  await c.check('Keep both puts the other computer’s note beside this computer’s, as one Undo step', async () => {
    const board = {
      id: 'both',
      name: 'Both',
      cards: [note('n5', 100, 'a1', 'Draft', 'mine')],
      wires: [],
      tray: [],
      clashes: [
        {
          kind: 'field',
          at: ['card', 'n5', 'title'],
          take: [{ path: ['card', 'n5', 'title'], was: 'Draft', now: 'Draft, there' }],
          when: at,
        },
        {
          kind: 'field',
          at: ['card', 'n5', 'body'],
          take: [{ path: ['card', 'n5', 'body'], was: 'draft', now: 'yours' }],
          when: at,
        },
      ],
    };
    await page.evaluate(async b => {
      await window.Fenmyr.save(JSON.parse(b));
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('both');
    }, JSON.stringify(board));
    await quiet(page, { motion: false });
    await press('#cbReview');
    await page.click('#crTake');
    // at once, inside the time the Take takes to settle into its undo step
    await press('#crBoth');
    const after = await page.evaluate(() =>
      (window.__fenmyr.curBoard()?.cards ?? []).map(c => ({
        id: c.id,
        type: c.type,
        x: c.x,
        y: c.y,
        body: 'body' in c ? c.body : undefined,
      })),
    );
    assert.strictEqual(after.length, 2, 'a card more');
    const [mine, copy] = after;
    assert.deepStrictEqual(mine, { id: 'n5', type: 'note', x: 100, y: 120, body: 'mine' }, 'this computer’s stays');
    assert.ok(copy && copy.id !== 'n5', 'the copy has an id of its own');
    assert.deepStrictEqual({ ...copy, id: '' }, { id: '', type: 'note', x: 344, y: 120, body: 'yours' }, 'beside it');
    assert.ok(!(await shown('clashBar')), 'and nothing waits');
    await page.locator('#cards').click({ position: { x: 5, y: 5 }, force: true });
    await page.keyboard.press('Control+z');
    await quiet(page, { motion: false });
    assert.deepStrictEqual(
      [(await cards()).map(([id]) => id), await titleOf('n5')],
      [['n5'], 'Draft, there'],
      'one Undo takes the copy away, and only the copy',
    );
  });

  await c.check('two sides that differ only in how a shortcut is written each read as they were written', async () => {
    await page.evaluate(async b => {
      await window.Fenmyr.save(JSON.parse(b));
      await window.__fenmyr.refreshBoards();
      await window.__fenmyr.openBoard('keys');
    }, JSON.stringify(keysBoard));
    await quiet(page, { motion: false });
    await press('#cbReview');
    const sides = ['Press ⌘K here', 'Press Ctrl+K here'];
    assert.deepStrictEqual([await text('crOurs'), await text('crTheirs')], sides, 'in words');
    assert.deepStrictEqual(
      (await drawn()).map(d => d?.[1]),
      sides,
      'and as the cards look',
    );
    assert.strictEqual(await text('crWhat'), '“⌘K” · Body', 'and the card is called by the name it draws');
  });
} finally {
  await l.close();
}
c.done();
