// The doc viewer's controls. In every look its bar has one way back to the board, "← Back to board", where it once also had
// a × that did the same, and Escape still closes it. In the raised looks Quote's row in the text style menu draws a quote's
// bar inside the row, straight, with the shape, hover and chosen fill of every other row: its bar was the row's left edge,
// bent round the row's round end. And in the raised looks the send button under "Myra, make this…" is the chat's own send
// button, its up arrow, size and colours, where it once was a ✦ that could not be seen on the orange; Clear keeps its ✦.
// In every look Enter in the field and a click on the button that shows both send.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { longDocBoard } from './fixtures/boards.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' }, raised: true },
  { name: 'Default dark', settings: { theme: 'dark' }, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, raised: false },
] as const;

const board = longDocBoard();

// on its icon, away from its title, which a double-click would edit
async function openDoc(page: Page) {
  await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
  await page.waitForSelector('#docview.on .dv-prose p');
  await still(page);
}

async function openPop(page: Page, button: string) {
  await page.locator(button).click();
  await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
  await still(page);
}

const fill = (page: Page, sel: string) => page.$eval(sel, el => getComputedStyle(el).backgroundColor);

const c = checks();
for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: board.id, settings: { keys: false, ...look.settings } });
  const { page } = l;
  try {
    await openDoc(page);

    await c.check(
      `${look.name}: the doc viewer's bar has one way back, Back to board, and Escape closes it too`,
      async () => {
        const buttons = await page.$$eval('.dv-bar button', bs =>
          bs.map(b => ({ id: b.id, words: b.textContent?.trim() ?? '', title: b.getAttribute('title') ?? '' })),
        );
        assert.deepStrictEqual(
          buttons.filter(b => b.words === '×' || /^close$/i.test(b.title)),
          [],
          'no second control that closes it',
        );
        assert.strictEqual(buttons[0]?.id, 'dvBack', 'Back to board comes first');
        await page.click('#dvBack');
        await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('on'));
        await still(page);
        await openDoc(page);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('on'));
        await still(page);
        await openDoc(page);
      },
    );

    if (look.raised)
      await c.check(
        `${look.name}: Quote's bar is straight inside its row, which is shaped and filled as every row`,
        async () => {
          await page.locator('.dv-prose p').first().click();
          await openPop(page, '.dv-tools .dt-style');
          const quote = '#dvPop .st-quote',
            body = '#dvPop .st-body',
            lead = '#dvPop .st-lead';
          const shape = await page.$eval(quote, el => {
            const s = getComputedStyle(el),
              bar = getComputedStyle(el, '::before');
            return {
              edge: s.borderLeftWidth,
              radius: s.borderRadius,
              corner: Math.min(Number.parseFloat(s.borderTopLeftRadius), el.getBoundingClientRect().height / 2),
              bar: {
                left: Number.parseFloat(bar.left),
                top: Number.parseFloat(bar.top),
                bottom: Number.parseFloat(bar.bottom),
                shown: bar.content !== 'none' && bar.position === 'absolute',
              },
            };
          });
          const bodyShape = await page.$eval(body, el => getComputedStyle(el).borderRadius);
          assert.strictEqual(shape.edge, '0px', 'its row has no coloured edge to bend');
          assert.strictEqual(shape.radius, bodyShape, "its row's corners are Body's");
          assert.ok(shape.bar.shown, 'it draws a bar');
          // each end of the bar, x in from the row's left and d in from its top or bottom, lies inside the round corner
          const r = shape.corner,
            inside = (x: number, d: number) => x >= r || d >= r || (r - x) ** 2 + (r - d) ** 2 <= r ** 2;
          assert.ok(
            inside(shape.bar.left, shape.bar.top) && inside(shape.bar.left, shape.bar.bottom),
            `the bar (left ${shape.bar.left}, ${shape.bar.top} to ${shape.bar.bottom}) lies inside the row's round end of ${r}px`,
          );
          // Lead, as Body is the chosen style and a chosen row pointed at keeps its own fill
          await page.hover(lead);
          await still(page);
          const leadHover = await fill(page, lead);
          await page.hover(quote);
          await still(page);
          assert.strictEqual(await fill(page, quote), leadHover, "pointed at, it takes a row's fill");
          await page.mouse.move(5, 5);
          await still(page);
          const chosen = await page.$eval(body, el => [
            el.classList.contains('on'),
            getComputedStyle(el).backgroundColor,
          ]);
          assert.strictEqual(chosen[0], true, 'Body is the chosen style');
          await page.$eval(quote, el => el.classList.add('on'));
          await still(page);
          assert.strictEqual(await fill(page, quote), chosen[1], "chosen, it takes the chosen row's fill");
          await page.$eval(quote, el => el.classList.remove('on'));
          await page.keyboard.press('Escape');
          await still(page);
        },
      );

    await c.check(`${look.name}: the bar over chosen words never covers the doc's toolbar`, async () => {
      // a line scrolled to the top of the page, right under the toolbar, leaves no room above it
      await page.evaluate(() => document.querySelectorAll('.dv-prose p')[3]?.scrollIntoView({ block: 'start' }));
      await still(page);
      await page
        .locator('.dv-prose p')
        .nth(3)
        .click({ position: { x: 4, y: 4 } });
      await page.keyboard.press('End');
      await page.keyboard.press('Shift+Home');
      await page.waitForFunction(() => document.querySelector('.dv-bubble')?.checkVisibility() === true);
      await still(page);
      const [tools, bar] = await page.evaluate(() =>
        ['dvTools', 'dvBubble'].map(id => document.getElementById(id)?.getBoundingClientRect().toJSON()),
      );
      assert.ok(tools && bar, 'both are on the page');
      assert.ok(bar.top >= tools.bottom, `the bar is under the toolbar (${bar.top} against ${tools.bottom})`);
      await page.evaluate(() => document.querySelector('.dv-prose p')?.scrollIntoView({ block: 'start' }));
      await still(page);
    });

    await c.check(`${look.name}: the send button under "Myra, make this…" is the chat's send button`, async () => {
      await page.locator('.dv-prose p').first().click();
      await page.keyboard.press('Control+a');
      await page.waitForFunction(() => document.querySelector('.dv-bubble')?.checkVisibility() === true);
      await still(page);
      await openPop(page, '.dv-tools .dt-myra');
      // the button that shows, and the chat's, each as it is drawn
      const looks = (shown: boolean) =>
        page.evaluate(shown => {
          const el = shown
            ? [...document.querySelectorAll('#dpAsk button')].filter(b => b.checkVisibility())
            : [document.getElementById('mcSend')];
          if (el.length !== 1 || !el[0]) return `${el.length} buttons show`;
          const s = getComputedStyle(el[0]);
          return {
            words: el[0].querySelector('.ms-go')?.textContent ?? el[0].textContent,
            label: el[0].getAttribute('aria-label'),
            ...Object.fromEntries(
              [
                'width',
                'height',
                'border-radius',
                'background-color',
                'color',
                'box-shadow',
                'font-size',
                'font-weight',
              ].map(k => [k, s.getPropertyValue(k)]),
            ),
          };
        }, shown);
      const ask = await looks(true);
      if (look.raised) assert.deepStrictEqual(ask, await looks(false));
      else
        assert.deepStrictEqual(
          [typeof ask === 'string' ? ask : ask.words, await page.$eval('#dpAsk .dp-go', b => b.checkVisibility())],
          ['✦', true],
          'outside the raised looks it is the ✦ it was',
        );
      // the app would ask Myra; this counts the form's sends and stops each before it gets there
      await page.evaluate(() =>
        document.addEventListener(
          'submit',
          e => {
            if (!(e.target instanceof HTMLFormElement) || e.target.id !== 'dpAsk') return;
            e.preventDefault();
            e.stopPropagation();
            Reflect.set(window, 'asks', Number(Reflect.get(window, 'asks') ?? 0) + 1);
          },
          { capture: true },
        ),
      );
      await page.fill('#dpAskIn', 'Make it rhyme');
      await page.press('#dpAskIn', 'Enter');
      await page.waitForFunction(() => Reflect.get(window, 'asks') === 1);
      await page.locator('#dpAsk button:visible').click();
      await page.waitForFunction(() => Reflect.get(window, 'asks') === 2);
      await page.keyboard.press('Escape');
      await still(page);
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();
console.log('DOC CONTROLS OK');
