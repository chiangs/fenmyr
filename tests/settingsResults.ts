// The results of Settings' search, through the real field: the list in the tab's place, the tabs that fade, the mark the
// arrows and the pointer move, the four shortcuts and the rest, the ways a search ends, the names a screen reader gets, a
// phone's width, and the contrast of the marked letters in every look. Going to a result is tests/settingsChoose.ts.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { installPaint } from './support/paint.ts';
import { pixelAt, ratio } from './support/scrollKit.ts';
import { searchApp } from './support/settingsSearch.ts';
import { quiet, still } from './support/settled.ts';

declare global {
  interface Window {
    __reads: number;
  }
}

const l = await searchApp();
const { page, openSettings, find, state, focusedOn } = l;
const c = checks({ progress: true });
const names = () => page.locator('#setHitList .sr-name').allTextContents();
const headings = () => page.locator('#setHitList h3').allTextContents();
const faded = () => page.$$eval('#setTabs .no-hit', bs => bs.map(b => b.getAttribute('data-tab')));

try {
  await openSettings('layout');

  await c.check('the list takes the tab’s place, grouped by tab, each row its name and value', async () => {
    await find('colour');
    const s = await state();
    assert.deepStrictEqual([s.listed, s.sections, s.tab], [true, 0, null]);
    assert.deepStrictEqual(await headings(), ['Appearance', 'Layout', 'Board', 'Myra']);
    assert.deepStrictEqual(await names(), ['Colours', 'Board colours', 'New note colour', 'Her colour']);
    assert.strictEqual(await page.locator('.sr', { hasText: 'Board colours' }).locator('.sr-now').textContent(), 'On');
    assert.deepStrictEqual(await page.locator('#setHitList mark').allTextContents(), [
      'Colour',
      'colour',
      'colour',
      'colour',
    ]);
    assert.strictEqual(await page.locator('#setHitList small').count(), 0, 'no descriptions');
  });

  await c.check('a screen reader gets a combobox over a listbox, its groups named and the count said', async () => {
    const field = page.locator('#setSearch');
    for (const [name, value] of [
      ['role', 'combobox'],
      ['aria-expanded', 'true'],
      ['aria-controls', 'setHitList'],
      ['aria-autocomplete', 'list'],
    ])
      assert.strictEqual(await field.getAttribute(name ?? ''), value, name);
    const first = await field.getAttribute('aria-activedescendant');
    assert.strictEqual(await page.locator(`#${first}`).getAttribute('aria-selected'), 'true');
    assert.strictEqual(await page.locator('#setHitList').getAttribute('role'), 'listbox');
    assert.strictEqual(await page.getByRole('group', { name: 'Layout' }).getByRole('option').count(), 1);
    assert.strictEqual(await page.locator('#setHitCount').textContent(), '4 results');
    assert.strictEqual(await page.locator('#setHitCount').getAttribute('role'), 'status');
  });

  await c.check('the first result is marked, and Up and Down move the mark with the focus in the field', async () => {
    const at = async () => [(await state()).marked, (await state()).focus];
    assert.deepStrictEqual(await at(), ['Colours', 'setSearch']);
    await page.keyboard.press('ArrowUp');
    assert.deepStrictEqual(await at(), ['Colours', 'setSearch']);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    assert.deepStrictEqual(await at(), ['New note colour', 'setSearch']);
    await page.keyboard.press('ArrowUp');
    assert.deepStrictEqual(await at(), ['Board colours', 'setSearch']);
    const marked = await page.locator('.sr[aria-selected="true"]').getAttribute('id');
    assert.strictEqual(await page.locator('#setSearch').getAttribute('aria-activedescendant'), marked);
  });

  await c.check('the pointer moves the mark too', async () => {
    await page.locator('.sr', { hasText: 'Her colour' }).hover();
    assert.deepStrictEqual([(await state()).marked, (await state()).focus], ['Her colour', 'setSearch']);
  });

  await c.check('tabs with no hit fade, and a shortcut’s own tab counts', async () => {
    assert.deepStrictEqual(await faded(), ['general', 'connections', 'about']);
    await find('undo');
    assert.ok(!(await faded()).includes('board'), 'the Board tab has the shortcut');
    assert.deepStrictEqual(await headings(), ['Keyboard shortcuts']);
    assert.strictEqual(await page.locator('.sr .keycap').first().textContent(), 'Ctrl+Z');
  });

  await c.check('the index is read once as a search begins, not for each key', async () => {
    await page.fill('#setSearch', '');
    // reading it takes tab-off from each closed section and puts it back
    await page.evaluate(() => {
      window.__reads = 0;
      const body = document.querySelector('#settings .set-body');
      if (!body) return;
      new MutationObserver(all => {
        window.__reads += all.filter(m => m.target instanceof HTMLElement && m.target.matches('section')).length;
      }).observe(body, { subtree: true, attributeFilter: ['class'] });
    });
    await page.locator('#setSearch').focus();
    await page.keyboard.type('g');
    await still(page);
    const begun = await page.evaluate(() => window.__reads);
    assert.ok(begun > 0, 'the panel was read');
    await page.keyboard.type('rid');
    await still(page);
    assert.strictEqual(await page.evaluate(() => window.__reads), begun);
  });

  await c.check('every way of clearing brings back the tab that was open, at its top', async () => {
    const ways: [string, () => Promise<unknown>][] = [
      ['Esc', () => page.keyboard.press('Escape')],
      ['the clear button', () => page.click('#setSearchClear')],
      [
        'deleting the words',
        async () => {
          await page.keyboard.press('Control+a');
          await page.keyboard.press('Backspace');
        },
      ],
      [
        'closing Settings',
        async () => {
          await page.click('#setClose');
          await page.waitForFunction(() => !document.querySelector<HTMLInputElement>('#setSearch')?.value);
          await page.click('#gearBtn');
        },
      ],
    ];
    for (const [way, clear] of ways) {
      await openSettings('appearance');
      await page.evaluate(() => document.querySelector('#settings .set-body')?.scrollTo(0, 200));
      await find('colour');
      await clear();
      await quiet(page);
      const s = await state();
      assert.deepStrictEqual([s.words, s.listed, s.tab], ['', false, 'appearance'], way);
      assert.ok(s.sections > 0, way);
      assert.strictEqual(await page.evaluate(() => document.querySelector('#settings .set-body')?.scrollTop), 0, way);
      assert.deepStrictEqual(await faded(), [], way);
    }
  });

  await c.check('clicking a tab, or moving to one with the arrows, ends the search there', async () => {
    await openSettings('appearance');
    await find('colour');
    await page.click('#setTabs [data-tab="connections"]');
    let s = await state();
    assert.deepStrictEqual([s.words, s.listed, s.tab], ['', false, 'connections'], 'a faded tab');
    await find('colour');
    await page.locator('#setTabs [data-tab="general"]').focus();
    await page.keyboard.press('ArrowRight');
    s = await state();
    assert.deepStrictEqual([s.words, s.listed, s.tab], ['', false, 'appearance']);
  });

  await c.check('nothing found says so and nothing else', async () => {
    await openSettings();
    await find('zzz');
    assert.strictEqual((await page.locator('#setResults').innerText()).trim(), 'No settings found');
    assert.strictEqual(await page.locator('#setSearch').getAttribute('aria-expanded'), 'false');
    assert.strictEqual(await page.locator('#setSearch').getAttribute('aria-activedescendant'), null);
    assert.strictEqual(await page.locator('#setHitCount').textContent(), 'No settings found');
    assert.strictEqual((await faded()).length, 7);
    await page.keyboard.press('Enter');
    assert.strictEqual((await state()).words, 'zzz');
  });

  await c.check('four shortcuts show at first, and Tab reaches the button for the rest', async () => {
    await openSettings();
    await find('a');
    const shortcuts = () => page.getByRole('group', { name: 'Keyboard shortcuts' }).getByRole('option').count();
    assert.strictEqual(await shortcuts(), 4);
    const more = page.locator('#setMoreHits'),
      held = Number((await more.textContent())?.match(/^Show (\d+) more$/)?.[1]);
    assert.ok(held > 0);
    const options = await page.locator('#setHitList .sr').count();
    assert.strictEqual(await page.locator('#setHitCount').textContent(), `${options + held} results`);
    for (let i = 0; i < 4 && (await state()).focus !== 'set-link sr-more'; i++) await page.keyboard.press('Tab');
    assert.strictEqual(await focusedOn(), 'setMoreHits');
    await page.keyboard.press('Enter');
    assert.strictEqual(await shortcuts(), 4 + held);
    assert.ok(!(await more.isVisible()));
    assert.strictEqual(await focusedOn(), 'setSearch');
    const marked = await page.$$eval('#setHitList .sr', els =>
      els.findIndex(e => e.getAttribute('aria-selected') === 'true'),
    );
    assert.strictEqual(marked, options, 'the mark is on the first of the rest');
  });

  await c.check('the marked letters keep each look’s contrast, on a marked row and off it', async () => {
    await installPaint(page);
    const looks: [mode: string, theme: string, target: number][] = [
      ['light', 'default', 4.5],
      ['light', 'fog', 4.5],
      ['light', 'midsummer', 4.5],
      ['light', 'clear', 7],
      ['dark', 'default', 4.5],
      ['dark', 'fog', 4.5],
      ['dark', 'polar-night', 4.5],
      ['dark', 'lantern', 7],
    ];
    const low: string[] = [];
    for (const [mode, theme, target] of looks) {
      await openSettings('appearance');
      await page.click(`#settings [data-seg="theme"] [data-v="${mode}"]`);
      await page.click(`#theme${mode === 'dark' ? 'Dark' : 'Light'} [data-v="${theme}"]`);
      await find('colour');
      await quiet(page);
      const parts = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#setHitList .sr')].slice(0, 2).flatMap(row =>
          [row.querySelector<HTMLElement>('mark'), row.querySelector<HTMLElement>('.sr-now')].flatMap(el => {
            if (!el) return [];
            const box = el.getBoundingClientRect(),
              ink = window.__paint(getComputedStyle(el).color);
            // the words are taken out of the way, to read the colour behind them
            el.style.color = 'transparent';
            return [{ what: el.localName, ink, x: box.x + box.width / 2, y: box.y + box.height / 2 }];
          }),
        ),
      );
      // a colour that eases away would leave a letter under the pixel that is read
      await still(page);
      for (const { what, ink, x, y } of parts) {
        const got = ratio(ink, await pixelAt(page, x, y));
        if (got < target) low.push(`${mode} ${theme} ${what}: ${got.toFixed(2)}, under ${target}`);
      }
      await page.fill('#setSearch', '');
    }
    assert.deepStrictEqual(low, []);
    await openSettings('appearance');
    await page.click('#settings [data-seg="theme"] [data-v="light"]');
    await page.click('#themeLight [data-v="default"]');
  });

  await c.check('at 400 px the list does not scroll sideways', async () => {
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(400, 900));
    await page.waitForFunction(() => innerWidth === 400 && document.body.classList.contains('phone'));
    await openSettings();
    for (const words of ['a', 'the', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz']) {
      await find(words);
      const wide = await page.evaluate(() => {
        const body = document.querySelector('#settings .set-body');
        return body ? body.scrollWidth - body.clientWidth : -1;
      });
      assert.strictEqual(wide, 0, words);
    }
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('settingsResults: ok');
