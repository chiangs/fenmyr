// A bubble of Myra's that waits for a choice (said with no time, as the tour's end is) has a close button, which hides it
// and does nothing else; a timed bubble has none. The tour's end with thinking off is the waiting one here, and its Not
// now, which says a timed line, the timed one.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { apart, contrast, hexOf } from '../src/web/ui/color.ts';
import { appCopy } from './support/appCopy.ts';
import { checks } from './support/checks.ts';
import { installHoverProbe, type Paint } from './support/hoverProbe.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { quiet, still } from './support/settled.ts';
import { ending } from './support/tour.ts';

const release = appCopy('1.0.0');
const LOOKS = [
  { name: 'Default light', mode: 'light', theme: 'default' },
  { name: 'Default dark', mode: 'dark', theme: 'default' },
  { name: 'Midsummer', mode: 'light', theme: 'midsummer' },
  { name: 'Polar Night', mode: 'dark', theme: 'polar-night' },
  { name: 'Clear', mode: 'light', theme: 'clear' },
  { name: 'Lantern', mode: 'dark', theme: 'lantern' },
];
// what a picture alone must read at (WCAG's graphic), and how far the hovered fill must be from the resting one, in OKLab
const ICON = 3;
const SAME = 0.02;

const l = await launch({ dir: release.dir, settings: { ai: false, theme: 'light', lightTheme: 'default' } });
const { page } = l;
const c = checks();

const bubble = (p: Page) =>
  p.evaluate(() => {
    const el = (id: string) => {
      const e = document.getElementById(id);
      if (!e) throw new Error(`no #${id}`);
      return e;
    };
    const b = el('mBubble'),
      x = el('mClose'),
      r = x.getBoundingClientRect();
    return {
      on: b.classList.contains('on'),
      waits: b.classList.contains('waits'),
      text: el('mSay').textContent ?? '',
      offers: [...document.querySelectorAll('#mActs button')].map(o => o.textContent ?? ''),
      // what a person sees: drawn, and not hidden for the fade's end
      shown: getComputedStyle(x).display !== 'none' && getComputedStyle(x).visibility === 'visible' && r.width > 0,
      tag: x.tagName,
      name: x.getAttribute('aria-label'),
      tip: x.getAttribute('data-tip'),
      type: x.getAttribute('type'),
    };
  });
// the tour's end, with its two offers waiting for a choice. A check that leaves the bubble as it found it says so with
// keep(), and the next one reads the same bubble instead of walking the tour again.
let kept = false;
const keep = (yes: boolean) => {
  kept = yes;
};
const waiting = async (p: Page) => {
  if (kept) return;
  const end = await ending(p);
  assert.deepStrictEqual(end.offers, ['Set it up', 'Not now'], 'the tour ends on a bubble that waits');
  kept = true;
};
const said = (p: Page) => p.evaluate(() => window.__fenmyr.said().map(s => s.text));
const bubbleSays = (p: Page, words: string) =>
  p.waitForFunction(
    w =>
      document.getElementById('mBubble')?.classList.contains('on') &&
      document.getElementById('mSay')?.textContent === w,
    words,
  );
// a waiting bubble, then Not now, which says a timed line in its place
const timed = async (p: Page) => {
  await p.locator('#mActs button', { hasText: 'Not now' }).click();
  await bubbleSays(p, 'Click me whenever you want help ✦');
};

// marks the close button for the hover probe and reads its paint
async function mark(p: Page) {
  const buttons = await p.evaluate(() => window.__hover.collect('bubble', []));
  const b = buttons.find(x => x.id.includes('#mClose') || x.id.includes('mClose'));
  assert.ok(b, `the close button is among the buttons shown: ${buttons.map(x => x.id).join('; ')}`);
  return { i: b.i, rest: b.rest };
}
const paint = (p: Page, i: number) => p.evaluate(n => window.__hover.read(n), i);

try {
  await installPaint(page);
  await installHoverProbe(page);

  await c.check('a waiting bubble shows a close button, named Close, that is a button', async () => {
    await waiting(page);
    const b = await bubble(page);
    assert.ok(b.waits && b.shown, `a waiting bubble draws it: ${JSON.stringify(b)}`);
    assert.strictEqual(b.tag, 'BUTTON');
    assert.strictEqual(b.type, 'button', 'it submits nothing');
    assert.strictEqual(b.name, 'Close');
    assert.strictEqual(b.tip, 'Close', 'its tooltip is data-tip, not a title');
  });

  await c.check('it sits at the bubble’s top right, and neither its label nor its words run under it', async () => {
    await waiting(page);
    const m = await page.evaluate(() => {
      const box = (r: DOMRect) => ({ x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom });
      const rects = (id: string) => {
        const range = document.createRange();
        range.selectNodeContents(document.getElementById(id) ?? document.body);
        return [...range.getClientRects()].map(box);
      };
      const at = (id: string) => box((document.getElementById(id) ?? document.body).getBoundingClientRect());
      return {
        bubble: at('mBubble'),
        close: at('mClose'),
        label: rects('mBubble').find(r => r.h < 14 && r.w < 80) ?? null,
        words: rects('mSay'),
      };
    });
    const x = m.close;
    assert.ok(x.right <= m.bubble.right && x.y >= m.bubble.y, 'inside the bubble');
    assert.ok(m.bubble.right - x.right < 20 && x.y - m.bubble.y < 12, `at its top right, ${JSON.stringify(m)}`);
    assert.ok(m.words.length > 1, 'the words run over more than one line');
    for (const w of m.words)
      assert.ok(
        w.y >= x.bottom - 0.5 || w.right <= x.x || w.x >= x.right,
        `the words at ${JSON.stringify(w)} run under the button at ${JSON.stringify(x)}`,
      );
    assert.ok(m.label && m.label.right <= x.x, `the small label ${JSON.stringify(m.label)} ends before the button`);
    // level with the label: their middles are within a few pixels of each other
    assert.ok(Math.abs(m.label.y + m.label.h / 2 - (x.y + x.h / 2)) < 4, 'level with the label');
  });

  await c.check('it reads and shows a hover in every look, at rest and pointed at', async () => {
    await waiting(page);
    const sweep: string[] = [];
    for (const look of LOOKS) {
      await page.evaluate(({ mode, theme }) => {
        document.querySelector<HTMLElement>(`[data-seg="theme"] [data-v="${mode}"]`)?.click();
        document.querySelector<HTMLElement>(`#theme${mode === 'dark' ? 'Dark' : 'Light'} [data-v="${theme}"]`)?.click();
      }, look);
      await still(page);
      assert.ok((await bubble(page)).shown, `${look.name}: the bubble still waits`);
      await page.mouse.move(2, 2);
      await still(page);
      const rest = await mark(page);
      await page.hover('#mClose');
      await still(page);
      const hover = await paint(page, rest.i);
      const need = (name: string, p: Paint) => {
        const ratio = contrast(hexOf(p.ink), hexOf(p.fill));
        if (ratio < ICON)
          sweep.push(`${look.name}: ${name} ${hexOf(p.ink)} on ${hexOf(p.fill)} is ${ratio.toFixed(2)}:1`);
      };
      need('at rest', rest.rest);
      need('pointed at', hover);
      const moved =
        apart(hexOf(rest.rest.fill), hexOf(hover.fill), 'typical') >= SAME ||
        contrast(hexOf(rest.rest.fill), hexOf(hover.fill)) >= 1.15;
      if (!moved) sweep.push(`${look.name}: the hover shows nothing`);
    }
    assert.deepStrictEqual(sweep, []);
    await page.mouse.move(2, 2);
    await page.evaluate(() => {
      document.querySelector<HTMLElement>('[data-seg="theme"] [data-v="light"]')?.click();
      document.querySelector<HTMLElement>('#themeLight [data-v="default"]')?.click();
    });
    await still(page);
  });

  await c.check('Tab reaches it after the bubble’s choices', async () => {
    await waiting(page);
    await page.locator('#mActs button', { hasText: 'Not now' }).focus();
    await page.keyboard.press('Tab');
    assert.strictEqual(
      await page.evaluate(() => document.activeElement?.id ?? ''),
      'mClose',
      'Tab goes from the last choice to the close button',
    );
    await page.keyboard.press('Shift+Tab');
  });

  await c.check('a short waiting bubble keeps its label clear of the button', async () => {
    await waiting(page);
    // this check uses the bubble up
    keep(false);
    const m = await page.evaluate(() => {
      document.getElementById('mActs')?.replaceChildren();
      const say = document.getElementById('mSay');
      if (say) say.textContent = 'Hi';
      const range = document.createRange();
      const small = document.querySelector('#mBubble small');
      if (!small) throw new Error('no label');
      range.selectNodeContents(small);
      const label = range.getBoundingClientRect(),
        close = document.getElementById('mClose')?.getBoundingClientRect();
      return { label: label.right, close: close?.left ?? 0 };
    });
    assert.ok(m.label <= m.close, `the label ends at ${m.label}, the button starts at ${m.close}`);
  });

  await c.check('a timed bubble, said after a waiting one, shows no close button', async () => {
    await waiting(page);
    // this check uses the bubble up
    keep(false);
    await timed(page);
    const b = await bubble(page);
    assert.ok(b.on && !b.waits, `the timed line is shown and the bubble no longer waits: ${JSON.stringify(b)}`);
    assert.ok(!b.shown, 'so its close button is gone');
  });

  await c.check('a waiting bubble, said after a timed one, shows the close button again', async () => {
    await waiting(page);
    assert.ok((await bubble(page)).shown);
  });

  await c.check(
    'clicking it hides the bubble and runs nothing: no choice, no chat, no click on the bubble',
    async () => {
      await waiting(page);
      // this check uses the bubble up
      keep(false);
      const before = await said(page);
      await page.evaluate(() => {
        Reflect.set(window, '__bubbleClicks', 0);
        document.getElementById('mBubble')?.addEventListener('click', () => {
          Reflect.set(window, '__bubbleClicks', Number(Reflect.get(window, '__bubbleClicks')) + 1);
        });
      });
      await page.click('#mClose');
      await page.waitForFunction(() => !document.getElementById('mBubble')?.classList.contains('on'));
      await quiet(page);
      assert.deepStrictEqual(await said(page), before, 'she said nothing more');
      assert.strictEqual(
        await page.evaluate(() => Reflect.get(window, '__bubbleClicks')),
        0,
        'the bubble heard no click',
      );
      assert.ok(!(await page.locator('#myra.chat').count()), 'the chat stays closed');
      assert.ok(!(await page.locator('#settings.on').count()), 'and Set it up did not run');
      await page.locator('#mClose').waitFor({ state: 'hidden' });
    },
  );

  await c.check(
    'after closing, the next line shows the bubble again, with no close button if it is timed',
    async () => {
      await waiting(page);
      // this check uses the bubble up
      keep(false);
      await page.click('#mClose');
      await page.waitForFunction(() => !document.getElementById('mBubble')?.classList.contains('on'));
      // with nothing undone, redo has nothing to bring back and says so for a moment
      await page.keyboard.press('Control+Shift+z');
      await bubbleSays(page, 'Nothing to redo');
      const b = await bubble(page);
      assert.ok(b.on && !b.waits && !b.shown, `a timed line shows with no button: ${JSON.stringify(b)}`);
    },
  );

  await c.check('Enter on it closes the bubble', async () => {
    await waiting(page);
    // this check uses the bubble up
    keep(false);
    await page.locator('#mActs button', { hasText: 'Not now' }).focus();
    await page.keyboard.press('Tab');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id ?? ''), 'mClose', 'the key is on it');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('mBubble')?.classList.contains('on'));
    // the chat opening also takes the bubble away, so it is the chat and the choices that tell this from that
    assert.ok(!(await page.locator('#myra.chat').count()), 'the chat stays closed');
    assert.ok(!(await page.locator('#settings.on').count()), 'and no choice ran');
  });
} finally {
  await l.close();
  release.remove();
}
c.done();
console.log('BUBBLE CLOSE OK');
