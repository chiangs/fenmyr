// The search field in Settings' title row. Closed it is a 96 px well 10 px from the close button; focused or filled its
// left edge is on the panel's centre line, and nothing else in the row or under it moves. It has no edge and no ring but the
// one a theme puts on every control, round the well. Ctrl+F and / reach it while Settings is on top, Esc empties it before
// it closes Settings, and closing Settings empties it.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 300, y: 200, w: 220, h: 120, body: 'A card' };
const l = await launch({
  boards: [{ id: 'b', name: 'B', cards: [note], links: [], tray: [] }],
  open: 'b',
  settings: { theme: 'light' },
});
const { page } = l;
const c = checks({ progress: true });

const openSettings = async () => {
  await page.click('#gearBtn');
  await still(page);
};
const settingsOpen = () => page.evaluate(() => !!document.querySelector('#settings.on'));
const value = () => page.locator('#setSearch').inputValue();
const focused = () => page.evaluate(() => document.activeElement?.id ?? '');
const blur = async () => {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await still(page);
};
const boxes = async () => {
  await still(page);
  return {
    panel: await rect(page, '#settings .set-panel'),
    field: await rect(page, '#settings .set-search'),
    close: await rect(page, '#setClose'),
    tabs: await rect(page, '#setTabs'),
    title: await rect(page, '#settings .set-head h2'),
  };
};
const near = (got: number, want: number, what: string) =>
  assert.ok(Math.abs(got - want) <= 1, `${what}: ${got}, not ${want}`);

// closed, focused and filled at the window's present width
async function opens(closedWidth: number) {
  await blur();
  const shut = await boxes();
  near(shut.field.width, closedWidth, 'the closed field’s width');
  near(shut.close.x - (shut.field.x + shut.field.width), 10, 'the room to the close button');
  const centre = shut.panel.x + shut.panel.width / 2;
  const open = async (how: string) => {
    const m = await boxes();
    near(m.field.x, centre, `${how}, the left edge and the panel’s centre line`);
    near(m.field.x + m.field.width, shut.field.x + shut.field.width, `${how}, the right edge`);
    for (const part of ['close', 'tabs', 'title'] as const) {
      near(m[part].x, shut[part].x, `${how}, ${part} moved sideways`);
      near(m[part].y, shut[part].y, `${how}, ${part} moved down`);
    }
  };
  await page.locator('#setSearch').focus();
  await open('focused');
  await page.keyboard.type('grid');
  await blur();
  await open('filled');
  await page.locator('#setSearch').fill('');
  await blur();
  near((await boxes()).field.width, closedWidth, 'left empty, the width');
}

// what the input and its well draw round themselves
const drawn = () =>
  page.evaluate(() => {
    const input = document.querySelector('#setSearch'),
      well = document.querySelector('#settings .set-search');
    if (!input || !well) throw new Error('no search field');
    const i = getComputedStyle(input),
      w = getComputedStyle(well),
      a = input.getBoundingClientRect(),
      b = well.getBoundingClientRect();
    return {
      edge: `${i.borderTopWidth} ${w.borderTopWidth}`,
      ring: i.outlineStyle === 'none' ? 'none' : i.outlineWidth,
      wellRing: w.outlineStyle,
      shadow: i.boxShadow,
      inset: w.boxShadow,
      fills: a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height,
    };
  });

try {
  await openSettings();

  await c.check('closed it is 96 px wide, and open its left edge is on the panel’s centre line', () => opens(96));

  await c.check('the key in the well is written as this computer writes it', async () => {
    assert.strictEqual(await page.locator('#setSearchKey').textContent(), 'Ctrl+F');
  });

  await c.check('it has no edge and no ring', async () => {
    // .kb on the body puts every field rule for a text input in reach of this one
    for (const knobs of [false, true]) {
      await page.evaluate(on => document.body.classList.toggle('kb', on), knobs);
      await page.locator('#setSearch').focus();
      await still(page);
      const d = await drawn();
      assert.deepStrictEqual(
        [d.edge, d.ring, d.wellRing, d.shadow],
        ['0px 0px', 'none', 'none', 'none'],
        `with .kb ${knobs}`,
      );
      assert.ok(d.inset.includes('inset'), `the well is pressed in, not ${d.inset}`);
    }
    await page.evaluate(() => document.body.classList.remove('kb'));
  });

  await c.check('it opens in 240 ms, and at once with motion off or reduced', async () => {
    const took = () =>
      page.evaluate(() => {
        const s = getComputedStyle(document.querySelector('#settings .set-search') ?? document.body);
        return `${s.transitionProperty} ${s.transitionDuration}`;
      });
    await page.evaluate(() => document.body.classList.remove('calm'));
    assert.strictEqual(await took(), 'width 0.24s');
    await page.evaluate(() => document.body.classList.add('calm'));
    assert.match(await took(), / 0s$/, 'with motion off');
    await page.evaluate(() => document.body.classList.remove('calm'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.match(await took(), / 0s$/, 'with reduced motion');
    await page.emulateMedia({ reducedMotion: null });
    await page.evaluate(() => document.body.classList.add('calm'));
  });

  await c.check('Ctrl+F focuses it and selects its words', async () => {
    await page.locator('#setSearch').fill('grid');
    await blur();
    await page.keyboard.press('Control+f');
    const selected = await page.evaluate(() => getSelection()?.toString() ?? '');
    assert.deepStrictEqual([await focused(), selected], ['setSearch', 'grid']);
    assert.ok(!(await page.locator('#findBar').isVisible()), 'Find did not open behind Settings');
  });

  await c.check('the first Esc empties it and keeps the focus, the next closes Settings', async () => {
    await page.locator('#setSearch').evaluate(e => {
      e.addEventListener('input', () => (e.dataset.heard = e instanceof HTMLInputElement ? e.value : ''), {
        once: true,
      });
    });
    await page.keyboard.press('Escape');
    assert.deepStrictEqual([await value(), await focused(), await settingsOpen()], ['', 'setSearch', true]);
    assert.strictEqual(await page.locator('#setSearch').getAttribute('data-heard'), '', 'emptying is heard as input');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#settings.on'));
  });

  await c.check('/ focuses it, but not while a name is being typed', async () => {
    await openSettings();
    await blur();
    await page.keyboard.press('/');
    assert.deepStrictEqual([await focused(), await value()], ['setSearch', '']);
    await page.locator('#setName').focus();
    await page.locator('#setName').fill('');
    await page.keyboard.type('a/b');
    assert.deepStrictEqual([await focused(), await page.locator('#setName').inputValue()], ['setName', 'a/b']);
    await page.locator('#setName').fill('');
  });

  await c.check('the clear button is named, shows only with words, and empties the field', async () => {
    const clear = page.locator('#setSearchClear');
    assert.ok(!(await clear.isVisible()), 'no button on an empty field');
    await page.locator('#setSearch').fill('grid');
    assert.deepStrictEqual(
      await clear.evaluate(b => [b.getAttribute('aria-label'), b.dataset.tip, b.hasAttribute('title')]),
      ['Clear search', 'Clear search', false],
    );
    assert.ok(!(await page.locator('#clrBtn').isVisible()), 'and it is the only one');
    await clear.click();
    assert.deepStrictEqual([await value(), await focused()], ['', 'setSearch']);
  });

  await c.check('closing Settings by the button or the backdrop empties it', async () => {
    await page.locator('#setSearch').fill('grid');
    await page.click('#setClose');
    await page.waitForFunction(() => !document.querySelector<HTMLInputElement>('#setSearch')?.value);
    await openSettings();
    await page.locator('#setSearch').fill('grid');
    await page.mouse.click(5, 450);
    await page.waitForFunction(() => !document.querySelector<HTMLInputElement>('#setSearch')?.value);
    assert.ok(!(await settingsOpen()), 'the backdrop closed Settings');
  });

  await c.check('with Licences over Settings its keys leave the field alone', async () => {
    await openSettings();
    await page.click('#setTabs [data-tab="about"]');
    await page.click('#openLicenses');
    // typed after, since words in the field put their results where About's button was
    await page.locator('#setSearch').fill('grid');
    await blur();
    await page.keyboard.press('Control+f');
    await page.keyboard.press('/');
    assert.notStrictEqual(await focused(), 'setSearch');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#licView.on'));
    assert.deepStrictEqual([await value(), await settingsOpen()], ['grid', true]);
    await page.locator('#setSearch').fill('');
    await page.click('#setClose');
  });

  await c.check('on the board Ctrl+F still opens Find', async () => {
    await blur();
    await page.keyboard.press('Control+f');
    // Find starts as /find in Myra's box
    await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>('#mcInput')?.value === '/find ');
    await page.locator('#mcInput').fill('');
    await blur();
  });

  await c.check('Clear rings the well, and not with Thicker focus ring off', async () => {
    await openSettings();
    await page.click('#setTabs [data-tab="appearance"]');
    await page.click('#themeLight [data-v="clear"]');
    await page.locator('#setSearch').focus();
    await still(page);
    const ringed = await drawn();
    assert.deepStrictEqual([ringed.ring, ringed.fills], ['3px', true]);
    await page.locator('#settings [data-set="thickFocus"]').click();
    await page.locator('#setSearch').focus();
    await still(page);
    assert.strictEqual((await drawn()).ring, 'none');
    await page.click('#themeLight [data-v="default"]');
  });

  await c.check('at 400 px it shows the glass alone, and opens to the centre line', async () => {
    await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(400, 900));
    await page.waitForFunction(() => innerWidth === 400 && document.body.classList.contains('phone'));
    if (!(await settingsOpen())) await openSettings();
    await opens(38);
    await blur();
    assert.strictEqual(await page.locator('#setSearchKey').evaluate(k => getComputedStyle(k).opacity), '0');
  });

  c.done();
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}
console.log('settingsField: ok');
