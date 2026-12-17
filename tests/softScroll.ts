// The raised look's scrollbar is one pattern, not a bar per surface (#1041, DESIGN.md's Raised patterns): everything that scrolls has
// the same thin pill in a gutter as wide as a well's padding, with no arrows and no track, faint at rest, clearer under the pointer
// and strongest dragged, and its track stops short of any round corner, under Settings' tab strip. Rows keep their room whether or
// not a bar is there. The tokens are read from the page, so a later decision that changes one is held to the rest without this test
// naming a number, and the colours are read off the screen as painted, since the page's computed style answers :hover for a part
// it never redrew. Clear keeps the thin bar it had. Fog (light) and Default dark are the two raised looks it opens.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { LOOKS, open, tokens } from './support/patternKit.ts';
import { over, pixelAt, ratio, type Scroller, scrollColours, scrollers } from './support/scrollKit.ts';
import { quiet, still } from './support/settled.ts';

let shut = async () => {};
const c = checks({ after: () => shut() });

for (const look of LOOKS) {
  const l = await open(look.settings);
  const { page } = l;
  // a check that fails halfway must not leave Settings open over the next
  shut = async () => {
    if (!(await page.evaluate(() => document.getElementById('settings')?.classList.contains('on')))) return;
    await page.evaluate(() => document.getElementById('setClose')?.click());
    await page.mouse.move(20, 20);
    await still(page);
  };
  try {
    const t = await tokens(page);

    await c.check(
      `${look.name}: every scrolling element draws the one scrollbar, and its track clears the corners`,
      async () => {
        const seen = new Map<string, Scroller>();
        const scan = async () => {
          for (const sc of await scrollers(page)) seen.set(sc.name, sc);
        };
        // what scrolls is on the page already (the columns, Unsorted, Layers); the rest is opened and read as it shows
        await scan();
        await page.click('#gearBtn');
        await page.waitForSelector('#settings .set-panel', { state: 'visible' });
        await page.click('#setTabs [data-tab="layout"]');
        await still(page);
        await scan();
        await page.click('#setClose');
        await still(page);
        await page.click('#mPill');
        await page.waitForSelector('#mcForm');
        await still(page);
        await scan();
        // a long menu, which scrolls itself, and then the chat is shut
        await page.click('#mcInput');
        await page.keyboard.type('/');
        await page.waitForSelector('.slash-menu', { state: 'visible' });
        await still(page);
        await scan();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await still(page);
        await page.click('#tools [data-add="tpl"]');
        await page.waitForSelector('#tplPick .tp-list', { state: 'visible' });
        await still(page);
        await scan();
        await page.keyboard.press('Escape');
        await still(page);
        await page.evaluate(() => window.__fenmyr.openHome());
        await still(page);
        await scan();
        await page.evaluate(() => document.getElementById('homeClose')?.click());
        await still(page);
        const colours = await scrollColours(page);
        const names = [...seen.keys()];
        for (const want of [
          '#side',
          '#sideR',
          '#trayList',
          '#layers',
          '.set-body',
          '#mcList',
          '.slash-menu',
          '.tp-list',
          '#home',
        ])
          assert.ok(
            names.some(n => n.includes(want)),
            `${want} was looked at (${names.join(' ')})`,
          );
        assert.strictEqual(t.scrollW, t.pad, 'the gutter is as wide as a well is padded');
        for (const sc of seen.values()) {
          assert.strictEqual(sc.scrollbarWidth, 'auto', `${sc.name}: the parts are drawn only while the width is auto`);
          assert.strictEqual(sc.bar, t.scrollW, `${sc.name}: the bar is the gutter`);
          assert.strictEqual(sc.button, 'none', `${sc.name}: no arrows`);
          assert.strictEqual(sc.trackFill, 0, `${sc.name}: no visible track`);
          assert.strictEqual(
            sc.thumb.border,
            (t.scrollW - t.pill) / 2,
            `${sc.name}: the thumb is ${t.pill}px wide to the eye`,
          );
          assert.strictEqual(sc.thumb.clip, 'padding-box', `${sc.name}: and only that much is filled`);
          assert.ok(sc.thumb.radius >= t.full, `${sc.name}: fully round`);
          for (const [i, v] of sc.thumb.fill.entries())
            assert.ok(
              Math.abs(v - (colours.rest[i] ?? 0)) <= 2,
              `${sc.name}: the soft ink at rest (${sc.thumb.fill} for ${colours.rest})`,
            );
          assert.ok(
            sc.ends.top >= sc.need.top,
            `${sc.name}: the track starts ${sc.ends.top}px in, ${sc.need.top} to clear a curve`,
          );
          assert.ok(
            sc.ends.bottom >= sc.need.bottom,
            `${sc.name}: the track ends ${sc.ends.bottom}px in, ${sc.need.bottom} to clear a curve`,
          );
        }
      },
    );

    await c.check(
      `${look.name}: the thumb is faint at rest, clearer under the pointer and strongest dragged, the last two 3:1`,
      async () => {
        await page.click('#gearBtn');
        await page.waitForSelector('#settings .set-panel', { state: 'visible' });
        await page.click('#setTabs [data-tab="layout"]');
        await still(page);
        const colours = await scrollColours(page);
        // where the thumb is with the body at its top: its middle, and a place beside it in the gutter that shows what is behind
        const at = await page.evaluate(() => {
          const el = document.querySelector('#settings .set-body');
          if (!el) throw new Error('no body');
          const s = getComputedStyle(el),
            track = getComputedStyle(el, '::-webkit-scrollbar-track'),
            from = Number.parseFloat(track.marginTop),
            room = el.clientHeight - from - Number.parseFloat(track.marginBottom),
            length = Math.max((room * el.clientHeight) / el.scrollHeight, 24);
          const r = el.getBoundingClientRect();
          return {
            x:
              r.right -
              Number.parseFloat(s.borderRightWidth) -
              Number.parseFloat(getComputedStyle(el, '::-webkit-scrollbar').width) / 2,
            y: r.top + Number.parseFloat(s.borderTopWidth) + from + length / 2,
          };
        });
        // as painted: the pixel of a screenshot, not the style the page computes, which answers :hover for a part it never redrew
        const painted = async (what: string, colour: readonly number[]) => {
          const [thumb, behind] = [
            await pixelAt(page, at.x, at.y),
            await pixelAt(page, at.x + t.scrollW / 2 - 2, at.y),
          ];
          const want = over(colour, behind);
          for (const [i, v] of want.entries())
            assert.ok(
              Math.abs(v - (thumb[i] ?? 0)) <= 6,
              `${what}: the thumb is painted ${thumb}, not ${want} (over ${behind})`,
            );
        };
        await page.mouse.move(20, 20);
        await quiet(page);
        await painted('at rest', colours.rest);
        // the pointer over a row of the body, not over the bar
        await page.mouse.move(700, 450);
        await quiet(page);
        await painted('under the pointer', colours.hover);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await quiet(page);
        try {
          await painted('dragged', colours.drag);
        } finally {
          await page.mouse.up();
        }
        const [rest, hover, drag] = [colours.rest, colours.hover, colours.drag].map(k =>
          ratio(over(k, colours.fill), colours.fill),
        );
        assert.ok((rest ?? 0) > 1.5 && (rest ?? 0) < (hover ?? 0), `faint but there at rest: ${rest}`);
        assert.ok((hover ?? 0) >= 3, `under the pointer it holds 3:1 on the panel: ${hover}`);
        assert.ok((drag ?? 0) > (hover ?? 0), `dragged it is the strongest: ${drag} against ${hover}`);
        await page.mouse.move(20, 20);
      },
    );

    await c.check(
      `${look.name}: Settings' track starts under the tab strip, and a row keeps its room with or without a bar`,
      async () => {
        await page.click('#gearBtn');
        await page.waitForSelector('#settings .set-panel', { state: 'visible' });
        await page.click('#setTabs [data-tab="general"]');
        await still(page);
        const read = () =>
          page.evaluate(() => {
            const body = document.querySelector('#settings .set-body'),
              band = document.querySelector('.set-tabs-band'),
              row = [...document.querySelectorAll('#settings .set-body .set-row')].find(r => r.checkVisibility());
            if (!body || !band || !row) throw new Error('no body, strip or row');
            const r = row.getBoundingClientRect();
            return {
              start: Number.parseFloat(getComputedStyle(body, '::-webkit-scrollbar-track').marginTop),
              strip: band.getBoundingClientRect().height,
              scrolls: body.scrollHeight > body.clientHeight,
              right: Math.round(r.right * 10) / 10,
              left: Math.round(r.left * 10) / 10,
            };
          });
        const withBar = await read();
        assert.strictEqual(withBar.start, withBar.strip, `the track starts under the ${withBar.strip}px strip`);
        // General is a few rows too tall, so with the last three taken away there is nothing to scroll
        const hide = (on: boolean) =>
          page.evaluate(want => {
            const rows = [...document.querySelectorAll<HTMLElement>('#settings .set-body .set-row')].filter(
              r => r.checkVisibility() || r.dataset.hid,
            );
            for (const r of rows.slice(-3)) {
              r.style.display = want ? 'none' : '';
              r.dataset.hid = want ? '1' : '';
            }
          }, on);
        await hide(true);
        await still(page);
        const without = await read();
        await hide(false);
        assert.ok(
          withBar.scrolls && !without.scrolls,
          `a tab with a bar and the same without: ${JSON.stringify([withBar, without])}`,
        );
        assert.strictEqual(without.right, withBar.right, 'a row ends where it did');
        assert.strictEqual(without.left, withBar.left, 'and starts where it did');
      },
    );

    await c.check(`${look.name}: rows keep their room when a list starts to scroll (Unsorted, Layers)`, async () => {
      const edges = () =>
        page.evaluate(() => {
          const of = (list: string, row: string) => {
            const l = document.querySelector(list)?.getBoundingClientRect(),
              r = document.querySelector(`${list} ${row}`)?.getBoundingClientRect();
            if (!l || !r) throw new Error(`no ${list} ${row}`);
            return [Math.round((r.left - l.left) * 10) / 10, Math.round((l.right - r.right) * 10) / 10];
          };
          const list = document.querySelector('#trayList');
          return {
            unsorted: of('#trayList', '.tray-item'),
            layers: of('#layers', '.ly'),
            scrolls: [list, document.querySelector('#layers')].map(e => !!e && e.scrollHeight > e.clientHeight),
          };
        });
      const few = await edges();
      await page.evaluate(() => {
        for (const [list, row] of [
          ['#trayList', '.tray-item'],
          ['#layers', '.ly'],
        ] as const) {
          const host = document.querySelector(list),
            one = host?.querySelector(row);
          if (!host || !one) throw new Error(`no ${list} ${row}`);
          for (let i = 0; i < 30; i++) host.append(one.cloneNode(true));
        }
      });
      await still(page);
      const many = await edges();
      assert.deepStrictEqual(few.scrolls, [false, false], 'at first neither scrolls');
      assert.deepStrictEqual(many.scrolls, [true, true], 'then both do');
      assert.deepStrictEqual(many.unsorted, few.unsorted, 'an idea in Unsorted keeps its place');
      assert.deepStrictEqual(many.layers, few.layers, 'and a layer in Layers');
      assert.strictEqual(
        many.unsorted[0],
        many.unsorted[1],
        'an idea is as far in on the right as on the left, bar and all',
      );
      await page.evaluate(() => {
        for (const [list, row] of [
          ['#trayList', '.tray-item'],
          ['#layers', '.ly'],
        ] as const)
          for (const el of [...document.querySelectorAll(`${list} ${row}`)].slice(-30)) el.remove();
      });
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    shut = async () => {};
    await l.close();
  }
}

// Clear keeps the bar it had
{
  const l = await open({ theme: 'light', lightTheme: 'clear' });
  try {
    await c.check('Clear: what scrolls keeps its thin bar, and none of the raised look is set', async () => {
      const { page } = l;
      await page.click('#gearBtn');
      await page.waitForSelector('#settings .set-panel', { state: 'visible' });
      const seen = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>('#settings .set-body');
        if (!body) throw new Error('no body');
        const s = getComputedStyle(body);
        return {
          width: s.scrollbarWidth,
          parts: getComputedStyle(body, '::-webkit-scrollbar').width,
          thumb: getComputedStyle(body, '::-webkit-scrollbar-thumb').borderLeftWidth,
          bar: body.scrollHeight > body.clientHeight ? body.offsetWidth - body.clientWidth : -1,
          tokens: ['--scroll-w', '--scroll-pill', '--scroll-thumb', '--scroll-end'].map(n =>
            getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
          ),
        };
      });
      await page.click('#setClose');
      await still(page);
      assert.strictEqual(seen.width, 'thin', 'the thin bar it had');
      assert.ok(seen.bar > 0 && seen.bar < 12, `drawn by the system, thinner than the raised gutter: ${seen.bar}`);
      assert.strictEqual(seen.parts, 'auto', 'with no parts of its own');
      assert.strictEqual(seen.thumb, '0px', 'and no pill');
      assert.deepStrictEqual(seen.tokens, ['', '', '', ''], 'the raised look sets no scrollbar token');
    });
  } finally {
    await l.close();
  }
}

c.done();
console.log('SOFT SCROLL OK');
