// Settings → Appearance → Your cursor → Name tag hides the name beside Fenmyr's cursor, even when a name has been given,
// and keeps the pointer itself. On, the tag shows the name, or You with none. The preview in Settings follows it, the
// choice is saved, and the switch is greyed out while Cursor is off, since then there is no Fenmyr cursor to tag.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 140, r: 0, title: 'A note' };
const board = { id: 'b', name: 'Tag', cards: [note], links: [], tray: [], view: { x: 300, y: 200, z: 1 } };
const l = await launch({ boards: [board], open: 'b' });
const { page } = l;

// the cursor on the page and its copy in Settings: the tag's words, whether the tag and its outline are drawn, and the
// pointer, with the switch and what was saved
const read = () =>
  page.evaluate(() => {
    const drawn = (el: Element | null | undefined) => !!el && getComputedStyle(el).display !== 'none',
      look = (cur: Element | null) => ({
        words: cur?.querySelector('.bub')?.textContent ?? null,
        tag: drawn(cur?.querySelector('.bub')),
        outline: drawn(cur?.querySelector('.tagbg')),
        pointer: drawn(cur?.querySelector('.tipv')),
      }),
      toggle = document.querySelector<HTMLInputElement>('#settings [data-set="cursorTag"]'),
      saved: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') || '{}');
    return {
      cursor: look(document.querySelector('body > .mcur')),
      preview: look(document.querySelector('#curPrev .mcur')),
      on: toggle?.checked ?? null,
      greyed: toggle?.disabled ?? null,
      saved: typeof saved === 'object' && saved !== null && 'cursorTag' in saved ? saved.cursorTag : 'missing',
    };
  });
const setName = (name: string) => page.fill('#setName', name).then(() => page.locator('#setName').blur());
const flip = (key: string) => page.click(`#settings label:has([data-set="${key}"])`);

const c = checks();
const { check } = c;
try {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');

  await check('the tag is on to start, and says You when no name has been given', async () => {
    const r = await read();
    assert.strictEqual(r.on, true, 'the switch starts on');
    for (const cur of [r.cursor, r.preview])
      assert.deepStrictEqual(cur, { words: 'You', tag: true, outline: true, pointer: true }, 'You, with its outline');
  });

  await check('off hides the tag and its outline, here and in the preview, and keeps the pointer', async () => {
    await flip('cursorTag');
    await page.waitForFunction(() => document.querySelector('body > .mcur .bub')?.textContent === '');
    const r = await read();
    for (const cur of [r.cursor, r.preview])
      assert.deepStrictEqual(
        cur,
        { words: '', tag: false, outline: false, pointer: true },
        'no tag, the pointer stays',
      );
    assert.strictEqual(r.saved, false, 'the choice is saved');
  });

  await check('a name given while it is off stays hidden, and shows once it is on', async () => {
    await page.click('#setTabs [data-tab="general"]');
    await setName('Robin');
    await page.click('#setTabs [data-tab="appearance"]');
    assert.deepStrictEqual((await read()).cursor.words, '', 'still hidden with a name');
    await flip('cursorTag');
    await page.waitForFunction(() => document.querySelector('body > .mcur .bub')?.textContent === 'Robin');
    const r = await read();
    for (const cur of [r.cursor, r.preview])
      assert.deepStrictEqual(cur, { words: 'Robin', tag: true, outline: true, pointer: true }, 'the name, outlined');
    assert.strictEqual(r.saved, true, 'on is saved');
  });

  await check('the switch is greyed out while Cursor is off, and comes back with it', async () => {
    await flip('fancyCursor');
    await page.waitForFunction(() => !document.querySelector<HTMLInputElement>('[data-set="fancyCursor"]')?.checked);
    const off = await read();
    assert.deepStrictEqual([off.greyed, off.on], [true, true], 'greyed, keeping its own choice');
    await flip('fancyCursor');
    await page.waitForFunction(() => !!document.querySelector<HTMLInputElement>('[data-set="fancyCursor"]')?.checked);
    assert.strictEqual((await read()).greyed, false, 'usable again');
  });
} finally {
  await l.close();
}
c.done();
