// Settings, Appearance, Cards and grid, Card style: how a note, a list, a section and a kanban's cards sit on the board. Flat is
// how cards have always been drawn, Raised lifts each in its own colour, and Splash lifts it in the panel's colour with its own
// colour a dot at the top right. Clear and Lantern keep their outlined cards and have no row, and a picture of the
// board is always drawn Flat. A doc is one of the cards: a pill that is always Snow. The cards are read as they paint: the paper's
// fill and shadows, the dot's box, and every part of a note's, a list's and a doc's words against what is behind it.
import assert from 'node:assert';
import { contrast } from '../src/web/ui/color.ts';
import {
  docInSplash,
  flatDrawn,
  has,
  hex,
  LIGHT,
  type Look,
  lifted,
  look,
  MODES,
  open,
  parts,
  same,
} from './support/cardLook.ts';
import { checks } from './support/checks.ts';
import { still } from './support/settled.ts';

// a doc has no colour of its own: its paper is Snow, which is a different variable in dark
const DOC_FILL = { light: '--snow', dark: '--dark-snow' } as const;

const c = checks();

await c.check('Card style is a row of Flat, Raised and Splash, with Flat chosen to begin with', async () => {
  const l = await open({ theme: 'light' });
  try {
    const { page } = l;
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="appearance"]');
    const row = page.locator('#settings #cardStyleRow');
    assert.strictEqual(await row.isVisible(), true, 'the row shows on Appearance');
    // the key that cycles it is beside the name (tests/cardStyleKey.ts), so the name is the words before it
    assert.strictEqual(
      await row.locator('b').evaluate(b => b.firstChild?.textContent?.trim()),
      'Card style',
      'it is named Card style',
    );
    assert.strictEqual(
      await row.locator('small').innerText(),
      'How notes, lists, sections and kanbans sit on the board',
      'and says what it is for',
    );
    const group = page.locator('#settings [data-seg="cardStyle"]');
    assert.deepStrictEqual(await group.locator('button').allInnerTexts(), ['Flat', 'Raised', 'Splash'], 'its options');
    assert.deepStrictEqual(await group.locator('button.on').allInnerTexts(), ['Flat'], 'Flat is chosen');
    const after = await page.evaluate(
      () => document.querySelector('#defaultFontBtn')?.closest('.set-row')?.nextElementSibling?.id,
    );
    assert.strictEqual(after, 'cardStyleRow', 'it follows Default font');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check(
  'Flat draws a note, a list, a doc and a kanban note as cards always were, in light and dark',
  async () => {
    for (const { mode, settings } of MODES) {
      const l = await open(settings);
      try {
        for (const [id, colour] of [
          ['n1', '--card-butter'],
          ['l1', '--card-mint'],
          ['k1', '--card-pink'],
          ['d1', DOC_FILL[mode]],
        ] as const) {
          const got = await look(l.page, id, colour);
          flatDrawn(got, `${mode} ${id}`);
          // Snow is dark in dark mode, so only the colours are told from the panel
          same(got.fill, got.cardColour, `${mode} ${id} keeps its colour`);
        }
      } finally {
        await l.close();
      }
    }
  },
);

await c.check('Raised lifts the card off the board in its own colour, in light and dark', async () => {
  for (const { mode, settings } of MODES) {
    const l = await open({ ...settings, cardStyle: 'raised' });
    try {
      const { page } = l;
      for (const [id, colour] of [
        ['n1', '--card-butter'],
        ['l1', '--card-mint'],
        ['k1', '--card-pink'],
        ['d1', DOC_FILL[mode]],
      ] as const) {
        const got = await look(page, id, colour);
        assert.deepStrictEqual(got.classes, ['cards-raised'], `${mode} ${id}: <body> says Raised`);
        lifted(got, `${mode} ${id}`);
        same(got.fill, got.cardColour, `${mode} ${id} keeps its colour`);
        assert.strictEqual(got.dot, null, `${mode} ${id}: no dot`);
      }
      // a card in hand keeps its lift
      await page.evaluate(() => document.querySelector('#cards [data-id="n1"]')?.classList.add('dragging'));
      const held = await look(page, 'n1', '--card-butter');
      assert.ok(
        held.shadows.some(s => s.offsets.join() === '0,24,50'),
        `${mode}: a dragged card keeps its lift`,
      );
      assert.ok(!has(held, LIGHT), `${mode}: and has none of the raised light`);
      // a doc that a card is dragged over keeps its ring, round the lifted paper
      await page.evaluate(() => document.querySelector('#cards [data-id="d1"]')?.classList.add('drop-in'));
      const over = await look(page, 'd1', DOC_FILL[mode]);
      lifted(over, `${mode} a doc a card is over`);
      const ring = await page.evaluate(() => {
        const paper = document.querySelector('#cards [data-id="d1"] > .card-paper');
        return paper ? getComputedStyle(paper).boxShadow : '';
      });
      assert.ok(ring.includes('3px 0px 0px') || /0px 0px 0px 3px/.test(ring), `${mode}: with its 3 px ring (${ring})`);
      // what is not a note, a list or a section is not drawn raised
      const picture = await page.evaluate(() => {
        const paper = document.querySelector('#cards [data-id="im"] > .card-paper');
        return paper ? getComputedStyle(paper).boxShadow : '';
      });
      assert.ok(!picture.includes('-7px -7px 11px'), `${mode}: a picture is left as it was`);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  }
});

await c.check('Splash lifts it in the panel colour with its colour as a dot, in light and dark', async () => {
  for (const { mode, settings } of MODES) {
    const l = await open({ ...settings, cardStyle: 'splash' });
    try {
      const { page } = l;
      for (const [id, colour, dotColour] of [
        ['n1', '--card-butter', '--dot-butter'],
        ['l1', '--card-mint', '--dot-mint'],
        ['k1', '--card-pink', '--dot-pink'],
      ] as const) {
        const got = await look(page, id, colour);
        assert.deepStrictEqual(got.classes, ['cards-splash'], `${mode} ${id}: <body> says Splash`);
        lifted(got, `${mode} ${id}`);
        same(got.fill, got.panel, `${mode} ${id} is the panel's colour`);
        assert.ok(got.dot, `${mode} ${id}: has a dot`);
        assert.deepStrictEqual(
          [got.dot.w, got.dot.h, got.dot.top, got.dot.right, got.dot.radius],
          ['10px', '10px', '13px', '13px', '50%'],
          `${mode} ${id}: the dot is 10 px, 13 px in from the top right`,
        );
        const want = await page.evaluate(
          n => window.__paint(getComputedStyle(document.body).getPropertyValue(n)),
          dotColour,
        );
        same(got.dot.fill, want, `${mode} ${id} dot is ${dotColour}`);
        same(got.ink, got.panelInk, `${mode} ${id}: its words are the panel's`);
      }
      await docInSplash(page, mode, DOC_FILL[mode]);
      // Snow's dot is a ring with nothing inside
      const snow = await look(page, 'n2', '--card-white');
      assert.ok(snow.dot, `${mode}: a Snow card has a dot`);
      assert.strictEqual(snow.dot.fill[3], 0, `${mode}: a ring, not a fill`);
      assert.ok(snow.dot.ring.includes('inset') && snow.dot.ring.includes('1.5px'), `${mode}: drawn 1.5 px wide`);
      // a section has no paper, so its name's own dot takes the colour
      const [sectionDot, skyDot] = await page.evaluate(() => {
        const name = document.querySelector('#cards [data-id="s1"] .sec-name');
        if (!name) throw new Error('no section name');
        return [
          window.__paint(getComputedStyle(name, '::before').backgroundColor),
          window.__paint(getComputedStyle(document.body).getPropertyValue('--dot-sky')),
        ] as const;
      });
      same(sectionDot, skyDot, `${mode}: the section's dot is --dot-sky`);
      // the colour's name stays in the card's accessible name
      const names = await page.evaluate(() =>
        document.querySelector('#cards [data-id="n1"]')?.getAttribute('aria-label'),
      );
      assert.match(names ?? '', /^Note, \S+: A title/, `${mode}: the note's name says its colour`);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  }
});

await c.check(
  'Splash keeps every part of a note, a list and a doc that draws words at 4.5:1, in light and dark',
  async () => {
    const NOTE = {
      title: '.note-title',
      body: '.note-body',
      link: '.note-body a',
      tag: '.ntags i',
      due: '.due',
      label: '.card-label',
    };
    const LIST = { title: '.checklist-title', item: 'li:not(.done) span' };
    // a doc's icon is a graphic, held to the non-text 3:1
    const DOC = { title: '.pill .text', icon: '.cic' };
    for (const { mode, settings } of MODES) {
      const l = await open({ ...settings, cardStyle: 'splash' });
      try {
        const { page } = l;
        await page.evaluate(() => {
          const body = document.querySelector('#cards [data-id="n1"] .note-body');
          if (body) body.innerHTML = 'Some words with <a href="https://example.com">a link</a>';
        });
        for (const [id, selectors] of [
          ['n1', NOTE],
          ['l1', LIST],
          ['d1', DOC],
        ] as const) {
          for (const { part, fg, bg } of await parts(page, id, selectors)) {
            const got = contrast(hex(fg), hex(bg)),
              need = part === 'icon' ? 3 : 4.5;
            assert.ok(
              got >= need,
              `${mode} ${id} ${part}: ${hex(fg)} on ${hex(bg)} is ${got.toFixed(2)}:1, under ${need}`,
            );
          }
        }
      } finally {
        await l.close();
      }
    }
  },
);

await c.check(
  'Clear has no row and draws Flat whatever is chosen, and the choice comes back with Default',
  async () => {
    for (const [theme, key, name, rowName] of [
      ['light', 'lightTheme', 'clear', 'Clear'],
      ['dark', 'darkTheme', 'lantern', 'Lantern'],
    ] as const) {
      const l = await open({ theme, [key]: name, cardStyle: 'splash' });
      try {
        const { page } = l;
        flatDrawn(await look(page, 'n1', '--card-butter'), rowName);
        const edge = await page.evaluate(() => {
          const paper = document.querySelector('#cards [data-id="n1"] > .card-paper');
          return paper ? getComputedStyle(paper).boxShadow : '';
        });
        assert.ok(edge.includes('1.5px'), `${rowName}: its cards keep the 1.5 px outline (${edge})`);
        await page.click('#gearBtn');
        await page.click('#setTabs [data-tab="appearance"]');
        assert.strictEqual(
          await page.locator('#settings #cardStyleRow').isVisible(),
          false,
          `${rowName}: no Card style row`,
        );
        assert.strictEqual(
          (await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'))).cardStyle,
          'splash',
          `${rowName}: the choice is kept for the themes that offer it`,
        );
        await page.click(`#theme${theme === 'light' ? 'Light' : 'Dark'} [data-v="default"]`);
        assert.strictEqual(
          await page.locator('#settings #cardStyleRow').isVisible(),
          true,
          'Default has the row again',
        );
        assert.deepStrictEqual(
          await page.locator('#settings [data-seg="cardStyle"] button.on').allInnerTexts(),
          ['Splash'],
          'with Splash still chosen',
        );
        assert.deepStrictEqual((await look(page, 'n1', '--card-butter')).classes, ['cards-splash'], 'and drawn');
        assert.deepStrictEqual(l.errors, [], 'no page errors');
      } finally {
        await l.close();
      }
    }
  },
);

await c.check('a picture of the board draws Flat whatever is chosen, and the style comes back after', async () => {
  const flat = await open({ theme: 'light' });
  let wanted: Look;
  try {
    wanted = await look(flat.page, 'n1', '--card-butter');
  } finally {
    await flat.close();
  }
  for (const style of ['raised', 'splash']) {
    const l = await open({ theme: 'light', cardStyle: style });
    try {
      const { page } = l;
      // the export asks the host for the picture only once the board is set for it, so what the page draws then is read there
      await page.evaluate(() => {
        const f = window.Fenmyr,
          real = f.exportRect;
        f.exportRect = async () => {
          const paper = document.querySelector('#cards [data-id="n1"] > .card-paper'),
            css = paper ? getComputedStyle(paper) : null,
            before = paper ? getComputedStyle(paper, '::before') : null;
          document.body.dataset.exportLook = JSON.stringify({
            exporting: document.body.classList.contains('exporting'),
            shadow: css?.boxShadow,
            fill: css ? window.__paint(css.backgroundColor) : null,
            dot: before?.content,
            padding: paper?.nextElementSibling ? getComputedStyle(paper.nextElementSibling).paddingRight : null,
            doc: (() => {
              const docPaper = document.querySelector('#cards [data-id="d1"] > .card-paper');
              return docPaper
                ? {
                    shadow: getComputedStyle(docPaper).boxShadow,
                    dot: getComputedStyle(docPaper, '::before').content,
                    padding: getComputedStyle(docPaper.nextElementSibling ?? docPaper).paddingRight,
                  }
                : null;
            })(),
          });
          f.exportRect = real;
          return '';
        };
      });
      await page.mouse.click(900, 770, { button: 'right' });
      await page.locator('#rowMenu button', { hasText: 'Export board as image' }).click();
      await page.waitForFunction(() => document.body.dataset.exportLook !== undefined);
      const during = await page.evaluate(() => JSON.parse(document.body.dataset.exportLook ?? 'null'));
      assert.strictEqual(during.exporting, true, `${style}: the picture is taken while exporting`);
      assert.ok(
        !during.shadow.includes('-7px -7px 11px'),
        `${style}: no raised light in the picture (${during.shadow})`,
      );
      same(during.fill, wanted.cardColour, `${style}: the card is in its own colour in the picture`);
      assert.ok(during.dot === 'none' || during.dot === 'normal', `${style}: no dot in the picture (${during.dot})`);
      assert.strictEqual(during.padding, '18px', `${style}: the words have the room Flat gives them`);
      assert.ok(during.doc, `${style}: the doc is on the board in the picture`);
      assert.ok(
        !during.doc.shadow.includes('-6px -6px 14px'),
        `${style}: a doc has no raised light in the picture (${during.doc.shadow})`,
      );
      assert.ok(during.doc.dot === 'none' || during.doc.dot === 'normal', `${style}: nor a dot (${during.doc.dot})`);
      assert.strictEqual(during.doc.padding, '0px', `${style}: and the room Flat gives its words`);
      await still(l.page);
      const back = await look(page, 'n1', '--card-butter');
      assert.deepStrictEqual(back.classes, [`cards-${style}`], `${style}: the style is back once it is saved`);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  }
});

await c.check('the choice is kept, and a start from what was saved draws it; an unknown value is Flat', async () => {
  const first = await open({ theme: 'light' });
  let kept: Record<string, unknown>;
  try {
    const { page } = first;
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="appearance"]');
    await page.click('#settings [data-seg="cardStyle"] [data-v="splash"]');
    assert.deepStrictEqual((await look(page, 'n1', '--card-butter')).classes, ['cards-splash'], 'Splash draws at once');
    kept = await page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'));
    assert.strictEqual(kept.cardStyle, 'splash', 'and is saved');
    await page.click('#settings [data-seg="cardStyle"] [data-v="flat"]');
    flatDrawn(await look(page, 'n1', '--card-butter'), 'Flat chosen again');
  } finally {
    await first.close();
  }
  // the launcher writes the settings it is given at every load, so a second start from what the first one saved stands for a reload
  const again = await open(kept);
  try {
    const { page } = again;
    assert.deepStrictEqual(
      (await look(page, 'n1', '--card-butter')).classes,
      ['cards-splash'],
      'Splash is drawn after a start',
    );
    await page.click('#gearBtn');
    await page.click('#setTabs [data-tab="appearance"]');
    assert.deepStrictEqual(
      await page.locator('#settings [data-seg="cardStyle"] button.on').allInnerTexts(),
      ['Splash'],
      'and chosen in Settings',
    );
  } finally {
    await again.close();
  }
  // a value no longer offered, which Splash was once stored as
  const odd = await open({ theme: 'light', cardStyle: 'grey' });
  try {
    flatDrawn(await look(odd.page, 'n1', '--card-butter'), 'an unknown style (grey)');
    assert.strictEqual(
      (await odd.page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') || '{}'))).cardStyle,
      'flat',
      'is read as Flat',
    );
  } finally {
    await odd.close();
  }
});

c.done();
console.log('cardStyle ok');
