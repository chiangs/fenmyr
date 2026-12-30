// Myra's chat in a raised look, floating on a board and docked on a prototype. Her message box and her messages are wells like the
// others. In a dark look a well is washed with the shade at a share, and over her chat window's lighter fill that wash painted a
// lighter, greyer inside than a panel's wells have, so both are pressed into the panel's fill there and their inside is the same
// pixels as the folder list's. A light look has no wash and keeps them in the chat window's own fill. The chat window's fill is
// as light as the light inside a well's bottom and right edges, so in a dark look those edges faded into it: a line outside them
// steps down from the light as the panel does round the folder list. The bubbles are lifted off the well by a popup's shade, and
// "Myra sees" grows instead of scrolling. Read off the painted pixels, since the colours only differ once the layers add up.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { contrast, hexOf } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { open, tokens } from './support/patternKit.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';
import { look, pixelAt } from './support/sliderProbe.ts';

type Colour = [number, number, number];

// the colour most of a well's inside is painted, 14 px in from its edges, past the shade and the light that fade in over 12
async function inside(page: Page, selector: string): Promise<Colour> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no ${selector}`);
  const area = { x: box.x + 14, y: box.y + 14, width: box.width - 28, height: box.height - 28 };
  const px = await look(page, area);
  const counts = new Map<string, number>();
  for (let y = Math.ceil(area.y); y < area.y + area.height - 1; y++)
    for (let x = Math.ceil(area.x); x < area.x + area.width - 1; x++) {
      const key = pixelAt(px, x, y).join(',');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  const [most = '0,0,0'] = [...counts].sort((a, b) => b[1] - a[1]).map(([key]) => key);
  const [r = 0, g = 0, b = 0] = most.split(',').map(Number);
  return [r, g, b];
}
const near = (a: readonly number[], b: readonly number[], by = 1) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= by);

// the last pixel inside a well's bottom edge and the first outside it, in the middle of the edge, and the same across its right
// edge, with the pixel 4 px further out, which is the fill round it
type Edge = { inner: Colour; outer: Colour; beyond: Colour };
async function edges(page: Page, selector: string): Promise<{ bottom: Edge; right: Edge }> {
  const r = await page.locator(selector).boundingBox();
  if (!r) throw new Error(`no ${selector}`);
  const bottom = Math.round(r.y + r.height),
    right = Math.round(r.x + r.width),
    midX = Math.round(r.x + r.width / 2),
    midY = Math.round(r.y + r.height / 2);
  const down = await look(page, { x: midX, y: bottom - 1, width: 1, height: 6 }),
    across = await look(page, { x: right - 1, y: midY, width: 6, height: 1 });
  const at = (px: Awaited<ReturnType<typeof look>>, x: number, y: number): Colour => {
    const [a = 0, b = 0, c = 0] = pixelAt(px, x, y);
    return [a, b, c];
  };
  return {
    bottom: { inner: at(down, midX, bottom - 1), outer: at(down, midX, bottom), beyond: at(down, midX, bottom + 4) },
    right: { inner: at(across, right - 1, midY), outer: at(across, right, midY), beyond: at(across, right + 4, midY) },
  };
}
const across = (e: Edge) => contrast(hexOf(e.inner), hexOf(e.outer));

// her messages, as a thread draws them: one of the person's, one of hers, and a build's block
const fillThread = (page: Page) =>
  page.evaluate(() => {
    const list = document.getElementById('mcList');
    if (!list) throw new Error('no list');
    list.innerHTML =
      '<div class="mc-msg me">Make the checkout form</div><div class="mc-msg myra">Writing it now.</div><div class="mc-msg myra bare">Built in 48 s</div>';
  });
// a popup's shade as the page resolves it inside her chat, to hold the bubbles to
const floatShadow = (page: Page) =>
  page.evaluate(() => {
    const el = document.createElement('div');
    el.style.boxShadow = 'var(--float-shadow)';
    document.getElementById('mChat')?.append(el);
    const v = getComputedStyle(el).boxShadow;
    el.remove();
    return v;
  });
const shadows = (page: Page) =>
  page.evaluate(() =>
    ['.mc-msg.me', '.mc-msg.myra:not(.bare)', '.mc-msg.bare'].map(
      s => getComputedStyle(document.querySelector(s) ?? document.body).boxShadow,
    ),
  );

// enough chips in "Myra sees" to wrap onto three lines or more, as cards, the repo's rules and design and pictures would
const CHIPS = [
  'Note · “Checkout form”',
  'Repo rules',
  'Repo design',
  '3 pictures',
  'Web',
  'Note · “Pay now”',
  'Brand.pdf',
  'Receipt',
];
const strip = (page: Page) =>
  page.evaluate(() => {
    const s = document.getElementById('mcSees'),
      list = document.getElementById('mcList');
    if (!s || !list) throw new Error('no strip');
    const tops = new Set([...s.children].map(c => Math.round(c.getBoundingClientRect().top)));
    return { height: s.clientHeight, scroll: s.scrollHeight, lines: tops.size, list: list.clientHeight };
  });
const growStrip = (page: Page) =>
  page.evaluate(words => {
    const s = document.getElementById('mcSees');
    const add = s?.querySelector('.mcs-add') ?? null;
    for (const w of words) {
      const chip = document.createElement('span');
      chip.className = 'mcs-chip added';
      chip.innerHTML = `<span class="mcs-t">${w}</span><button type="button" class="mcs-x">×</button>`;
      s?.insertBefore(chip, add);
    }
  }, CHIPS);

const c = checks();
for (const [name, settings, dark] of [
  ['Default light', { theme: 'light' }, false],
  ['Default dark', { theme: 'dark' }, true],
  ['Polar Night', { theme: 'dark', darkTheme: 'polar-night' }, true],
  ['Fog dark', { theme: 'dark', darkTheme: 'fog' }, true],
] as const) {
  // smooth, since the fills and edges are read from single pixels, which the matte finish's grain moves
  const l = await open({ ...settings, matte: false });
  const { page } = l;
  try {
    const t = await tokens(page);
    await page.click('#mPill');
    await page.waitForSelector('#mcForm');
    await page.mouse.move(700, 120);
    await still(page);
    const folders = await inside(page, '#boards'),
      folderEdges = await edges(page, '#boards'),
      box = await inside(page, '#mcForm'),
      list = await inside(page, '#mcList'),
      // the chat window's own fill, between the list and the message box
      chat = await (async () => {
        const f = await page.locator('#mcForm').boundingBox();
        if (!f) throw new Error('no form');
        const px = await look(page, { x: f.x + 40, y: f.y - 4, width: 1, height: 1 });
        return pixelAt(px, f.x + 40, f.y - 4);
      })();
    if (dark)
      await c.check(`${name}: her message box and her messages are painted inside as the folder list is`, () => {
        assert.ok(near(box, folders), `the message box ${box} and the folder list ${folders}`);
        assert.ok(near(list, folders), `the messages ${list} and the folder list ${folders}`);
      });
    else
      await c.check(`${name}: her message box and her messages are the chat window's own fill, with no wash`, () => {
        assert.ok(near(box, chat), `the message box ${box} and the chat window ${chat}`);
        assert.ok(near(list, chat), `the messages ${list} and the chat window ${chat}`);
        assert.ok(!near(box, folders), 'which is lighter than a panel, as a popup is');
      });

    await c.check(`${name}: her messages are a well, inset from the chat's sides as her message box is`, async () => {
      const g = await page.evaluate(() => {
        const rect = (id: string) => document.getElementById(id)?.getBoundingClientRect() ?? new DOMRect();
        const s = getComputedStyle(document.getElementById('mcList') ?? document.body);
        return {
          chat: rect('mChat'),
          list: rect('mcList'),
          form: rect('mcForm'),
          radius: Number.parseFloat(s.borderTopLeftRadius),
          shadow: s.boxShadow,
        };
      });
      assert.strictEqual(g.radius, t.well, 'a well is round by --well-r');
      assert.ok(g.shadow.includes('inset'), `and pressed in (${g.shadow})`);
      assert.ok(g.list.left - g.chat.left > 4, 'it stands in from the left');
      assert.strictEqual(
        Math.round(g.list.left - g.chat.left),
        Math.round(g.form.left - g.chat.left),
        'as far as the box',
      );
      assert.strictEqual(
        Math.round(g.chat.right - g.list.right),
        Math.round(g.chat.right - g.form.right),
        'on both sides',
      );
    });

    for (const [what, selector] of [
      ['her message box', '#mcForm'],
      ['her messages', '#mcList'],
    ] as const)
      await c.check(`${name}: the bottom and right edges of ${what} show as the folder list's do`, async () => {
        const e = await edges(page, selector);
        for (const side of ['bottom', 'right'] as const)
          if (dark) {
            const mine = across(e[side]),
              theirs = across(folderEdges[side]);
            assert.ok(theirs > 1.04, `the folder list's ${side} edge steps down ${theirs.toFixed(3)}:1`);
            assert.ok(
              mine >= theirs - 0.02,
              `${what}'s ${side} edge, ${e[side].inner} to ${e[side].outer}, is ${mine.toFixed(3)}:1 against the folder list's ${theirs.toFixed(3)}:1`,
            );
          } else
            assert.ok(
              near(e[side].outer, e[side].beyond),
              `nothing is drawn outside ${what}'s ${side} edge in a light look: ${e[side].outer} and ${e[side].beyond}`,
            );
      });

    await c.check(`${name}: the bubbles are lifted by a popup's shade, and a build's block lies flat`, async () => {
      await fillThread(page);
      await still(page);
      const want = await floatShadow(page),
        [me, myra, bare] = await shadows(page);
      assert.ok(want && want !== 'none', 'the popup shade resolves');
      assert.strictEqual(me, want, 'yours');
      assert.strictEqual(myra, want, 'hers');
      assert.strictEqual(bare, 'none', "a build's block");
    });

    await c.check(`${name}: "Myra sees" grows down as its chips wrap, and the messages give it the room`, async () => {
      const before = await strip(page);
      await growStrip(page);
      await still(page);
      const after = await strip(page);
      assert.ok(after.lines >= 3, `three lines of chips or more (${after.lines})`);
      assert.ok(after.scroll <= after.height, `it shows them all: ${after.scroll} px of chips in ${after.height}`);
      assert.ok(after.list < before.list, 'the messages are shorter for them');
    });

    await page.keyboard.press('Escape');
    await openPrototype(page, freshRepo('fenmyr-chatwell-').repo);
    await page.waitForSelector('#prGit', { state: 'visible', timeout: 8000 });
    await page.mouse.move(700, 120);
    await still(page);

    await c.check(
      `${name}: docked, the git bar has no rule above it, since the messages' well is its edge`,
      async () => {
        const rule = await page.evaluate(
          () => getComputedStyle(document.getElementById('prGit') ?? document.body).borderTopWidth,
        );
        assert.strictEqual(rule, '0px');
      },
    );

    if (dark)
      await c.check(
        `${name}: docked, the bottom and right edges of her message box show as the folder list's do`,
        async () => {
          const e = await edges(page, '#mcForm');
          for (const side of ['bottom', 'right'] as const) {
            const mine = across(e[side]),
              theirs = across(folderEdges[side]);
            assert.ok(
              mine >= theirs - 0.02,
              `${side}: ${mine.toFixed(3)}:1 against the folder list's ${theirs.toFixed(3)}:1`,
            );
          }
        },
      );

    await c.check(`${name}: docked at its narrowest, "Myra sees" shows every chip`, async () => {
      await page.evaluate(() =>
        document.querySelector<HTMLElement>('.pr-root')?.style.setProperty('--chat-w', '280px'),
      );
      await growStrip(page);
      await still(page);
      const after = await strip(page);
      assert.ok(after.lines >= 3, `three lines of chips or more (${after.lines})`);
      assert.ok(after.scroll <= after.height, `${after.scroll} px of chips in ${after.height}`);
      assert.ok(after.list > 0, 'and the messages keep some room');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}
c.done();
