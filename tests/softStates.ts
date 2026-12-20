// The raised look's states are one rule for every list (#1041, DESIGN.md's Raised patterns): a row is flat at rest, takes a soft
// fill when it is pointed at and keeps every word it had readable on that fill, is raised in the accent's text colour when it is
// the chosen one and sunk when it is pressed. A row of small actions (+ Project, + Folder, + Board, and Home's two buttons) is
// flat text with no shadow to run into its neighbour's, and rises when it is pointed at. Hovering a Board colours row once made
// its hex vanish, and tests/buttonHover.ts could not see it: it reads only the element's own ink and fill, and a colour row is
// not a button. Fog (light) and Default (dark) are the two looks it opens.
import assert from 'node:assert';
import { contrast } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { hex, LOOKS, left, looks, open, right } from './support/patternKit.ts';
import { quiet, still } from './support/settled.ts';

const READS = 4.5;
const c = checks();

for (const look of LOOKS) {
  const l = await open(look.settings);
  const { page } = l;
  const rest = async () => {
    await page.mouse.move(700, 600);
    await quiet(page);
  };
  try {
    for (const [name, selector, nth] of [
      ['a board in the list', '#boards .board-row:not(.on)', 0],
      ['a folder in the list', '#boards .node-head', 1],
      ['a colour in Board colours', '#palette .pal', 1],
      ['a layer', '#layers .ly', 0],
    ] as const)
      await c.check(
        `${look.name}: ${name} is flat at rest, and pointed at it takes a fill every word reads on`,
        async () => {
          await rest();
          const at = await looks(page, selector, nth);
          assert.ok(at.words.length > 0, `${selector} says something`);
          assert.strictEqual(at.shadow, 'none', 'flat at rest');
          await page.locator(selector).nth(nth).hover();
          await quiet(page);
          const under = await looks(page, selector, nth);
          assert.notStrictEqual(hex(under.fill), hex(at.fill), 'the pointer shows');
          if (selector.includes('node-head'))
            // a folder's count gives its place to the buttons that act on it, which is a swap and not a loss
            assert.ok((await page.locator(selector).nth(nth).locator('.f-btn:visible').count()) > 0, 'its buttons');
          else {
            const kept = under.words.map(w => w.word);
            assert.deepStrictEqual(
              at.words.map(w => w.word).filter(w => !kept.includes(w)),
              [],
              'words that went when the row was pointed at',
            );
          }
          for (const w of under.words) {
            const ratio = contrast(hex(w.ink), hex(w.fill));
            assert.ok(
              ratio >= READS,
              `"${w.word}" is ${hex(w.ink)} on ${hex(w.fill)}, ${ratio.toFixed(2)}:1, needs ${READS}:1`,
            );
          }
          await rest();
        },
      );

    await c.check(
      `${look.name}: the chosen board is raised in the accent's text colour, and a row pressed is sunk`,
      async () => {
        await rest();
        const on = await looks(page, '#boards .board-row.on');
        assert.notStrictEqual(on.shadow, 'none', 'raised');
        assert.strictEqual(on.weight, '700');
        const accent = await page.evaluate(() =>
          window.__paint(getComputedStyle(document.body).getPropertyValue('--accent-text')),
        );
        assert.deepStrictEqual(on.ink, accent, "in the accent's text colour");
        const sunk = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.boxShadow = 'var(--inset-shadow)';
          document.body.append(probe);
          const shadow = getComputedStyle(probe).boxShadow;
          probe.remove();
          return shadow;
        });
        const cdp = await page.context().newCDPSession(page);
        try {
          await cdp.send('DOM.enable');
          await cdp.send('CSS.enable');
          const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
          for (const selector of [
            '#boards .board-row:not(.on)',
            '#boards .node-head',
            '#palette .pal',
            '#layers .ly',
          ]) {
            const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover', 'active'] });
            await still(page);
            const pressed = await looks(page, selector);
            await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
            await still(page);
            assert.strictEqual(pressed.shadow, sunk, `${selector} pressed`);
          }
        } finally {
          await cdp.detach();
        }
      },
    );

    await c.check(
      `${look.name}: + Project, + Folder and + Board are flat text in a row, and rise when pointed at`,
      async () => {
        await rest();
        const ids = ['#newProject', '#newFolder', '#newBoard'];
        for (const id of ids) assert.strictEqual((await looks(page, id)).shadow, 'none', `${id} at rest`);
        for (const [i, id] of ids.entries()) {
          const before = ids[i - 1];
          if (before === undefined) continue;
          const gap = (await left(page, id)) - (await right(page, before));
          assert.ok(gap >= 0, `${before} runs into ${id}: ${gap}px between`);
        }
        await page.hover('#newFolder');
        await quiet(page);
        assert.notStrictEqual((await looks(page, '#newFolder')).shadow, 'none', 'it rises');
        await rest();
      },
    );
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

{
  const l = await open(LOOKS[0].settings);
  try {
    await l.page.evaluate(() => window.__fenmyr.openHome());
    await still(l.page);
    await c.check("Fog light: Home's Import and Back to board are flat text, and rise when pointed at", async () => {
      for (const id of ['#homeImport', '#homeClose']) {
        assert.strictEqual((await looks(l.page, id)).shadow, 'none', `${id} at rest`);
        await l.page.hover(id);
        await quiet(l.page);
        assert.notStrictEqual((await looks(l.page, id)).shadow, 'none', `${id} pointed at`);
        await l.page.mouse.move(700, 600);
        await quiet(l.page);
      }
    });
  } finally {
    await l.close();
  }
}

c.done();
console.log('SOFT STATES OK');
