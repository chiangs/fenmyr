// The drawing bar in the raised look (#1041, DESIGN.md's Raised patterns): on a computer it is a panel like the others, with the
// panel's radius, 12 px of padding and one 12 px gap between its parts, and nothing hanging over it. Its four tools lie in a sunk
// track with a raised piece under the one in hand, which glides to the next. Its colours are raised discs of one size on an even
// grid, each colour the whole disc, and the one in hand pressed in, shaded in its own colour, so choosing one moves nothing, and
// the white one has an edge that holds 3:1 on a light panel. Settings' colours are ringed when chosen. Clear keeps the bar it had. The tokens
// are read from the page, so a later decision that changes one is held to the rest. Fog (light) and Default (dark) are the two
// looks it opens, and tests/softPatterns.ts and tests/softStates.ts hold the other shapes and states.
import assert from 'node:assert';
import { contrast } from '../src/web/ui/color.ts';
import { checks } from './support/checks.ts';
import { draw, GAP, h, near, PAD, pick, reach, read, w } from './support/drawKit.ts';
import { hex, LOOKS, open, tokens } from './support/patternKit.ts';
import { quiet, still } from './support/settled.ts';

const c = checks();

for (const look of LOOKS) {
  const l = await open(look.settings);
  const { page } = l;
  try {
    const t = await tokens(page);
    await draw(page);

    await c.check(
      `${look.name}: the bar is a panel, with 12 px all round and between its parts, and nothing past it`,
      async () => {
        const r = await read(page);
        assert.strictEqual(r.bar.radius, t.panel, 'the panel radius');
        assert.deepStrictEqual(r.bar.pad, [PAD, PAD, PAD, PAD], 'the panel padding');
        const { done, tools, size, colours } = r.parts;
        const col = [done, tools, size, colours];
        for (const [a, b, name] of [
          [done, tools, 'Done and the tools'],
          [tools, size, 'the tools and the size'],
          [size, colours, 'the size and the colours'],
        ] as const)
          near(b.t - a.b, GAP, `the gap between ${name}`);
        near(done.t - r.bar.box.t, PAD, 'the first part sits one padding from the top');
        near(r.bar.box.b - colours.b, PAD, 'the last sits one padding from the bottom');
        for (const p of col) {
          assert.ok(
            p.l >= r.bar.box.l + PAD - 0.6 && p.r <= r.bar.box.r - PAD + 0.6,
            `a part sticks out: ${JSON.stringify(p)}`,
          );
        }
        const rules = await page.evaluate(() =>
          [...document.querySelectorAll('#drawbar .sb-sep')].some(s => s.checkVisibility()),
        );
        assert.ok(!rules, 'the parts are told apart by space, not by rules');
      },
    );

    await c.check(
      `${look.name}: Done is a pill of its own height that keeps its lift inside the panel's padding`,
      async () => {
        const r = await read(page);
        assert.strictEqual(r.done.height, 38, 'its own height');
        assert.ok(r.done.radius >= h(r.parts.done) / 2, 'fully round');
        assert.ok(
          w(r.parts.done) < w(r.parts.tools) * 0.6,
          `a pill, not a slab: ${w(r.parts.done)} of ${w(r.parts.tools)} px`,
        );
        assert.ok(r.done.lift.length > 0, 'it has the main action’s lift');
        // the side that faces the tools has the gap to give, and the three that face the panel's edge have the room they leave
        const room = {
          top: r.parts.done.t - r.bar.box.t,
          left: r.parts.done.l - r.bar.box.l,
          right: r.bar.box.r - r.parts.done.r,
        };
        for (const side of ['top', 'left', 'right'] as const)
          assert.ok(
            reach(r.done.lift, side) <= room[side],
            `the lift reaches ${reach(r.done.lift, side)} px ${side}, over ${room[side]} px of room`,
          );
      },
    );

    await c.check(
      `${look.name}: the tools lie in a sunk track and the raised piece is under the one in hand`,
      async () => {
        for (const tool of ['pen', 'marker', 'hi', 'eraser']) {
          await pick(page, `#drawbar [data-pen="${tool}"]`);
          const r = await read(page);
          assert.ok(r.track.radius >= h(r.parts.tools) / 2, 'a pill track');
          assert.ok(
            r.track.shadow.some(s => s.inset),
            'the track is sunk',
          );
          assert.ok(
            r.piece.shadow.some(s => !s.inset),
            'the piece is raised',
          );
          const on = r.tools.filter(b => b.on);
          assert.deepStrictEqual(
            on.map(b => b.tool),
            [tool],
            'one tool is in hand',
          );
          const chosen = on[0];
          assert.ok(chosen, `${tool} is in hand`);
          near(
            r.parts.tools.l + r.piece.left + r.piece.slide,
            chosen.box.l,
            `${tool}: the piece starts where its tool does`,
          );
          near(r.piece.width, w(chosen.box), `${tool}: and is as wide`);
          assert.strictEqual(hex(chosen.ink), hex(r.accentText), `${tool} is in the accent's text colour`);
          for (const other of r.tools.filter(b => !b.on))
            assert.notStrictEqual(hex(other.ink), hex(r.accentText), other.tool);
        }
      },
    );

    await c.check(
      `${look.name}: the colours are raised discs of one size on an even grid, and choosing one moves nothing`,
      async () => {
        await pick(page, '#drawbar [data-pen="pen"]');
        const before = await read(page);
        const cells = before.swatches;
        assert.strictEqual(cells.length, 8, 'eight inks');
        for (const s of cells) {
          near(w(s.box), 26, `${s.ink} width`, 0.01);
          near(h(s.box), 26, `${s.ink} height`, 0.01);
          assert.ok(s.radius >= 13, `${s.ink} is a circle`);
          assert.deepStrictEqual(s.fill, s.own, `${s.ink} is the whole disc`);
          if (s.on)
            assert.ok(s.disc.some(d => d.inset) && !s.disc.some(d => !d.inset), `${s.ink}, chosen, is pressed in`);
          else
            assert.ok(
              s.disc.some(d => !d.inset),
              `${s.ink} is raised`,
            );
        }
        assert.strictEqual(cells.filter(s => s.on).length, 1, 'one is chosen');
        const rows = [...new Set(cells.map(s => Math.round(s.box.t)))];
        assert.strictEqual(rows.length, 2, 'two rows');
        for (const row of rows) {
          const lefts = cells
            .filter(s => Math.round(s.box.t) === row)
            .map(s => s.box.l)
            .sort((a, b) => a - b);
          assert.strictEqual(lefts.length, 4, 'four in a row');
          const gaps = lefts.slice(1).map((x, i) => x - (lefts[i] ?? 0));
          near(Math.max(...gaps), Math.min(...gaps), 'the gaps along a row');
        }
        const columns = [0, 1, 2, 3].map(i => cells.filter((_, n) => n % 4 === i).map(s => Math.round(s.box.l)));
        for (const col of columns) assert.strictEqual(new Set(col).size, 1, 'the columns line up');
        await pick(page, '#dbColors [data-ink="mint"]');
        const after = await read(page);
        assert.deepStrictEqual(
          after.swatches.map(s => s.box),
          cells.map(s => s.box),
          'no swatch moved or changed size when another was chosen',
        );
        assert.deepStrictEqual(after.parts, before.parts, 'and no part of the bar did');
        assert.deepStrictEqual(
          after.swatches.filter(s => s.on).map(s => s.ink),
          ['mint'],
        );
      },
    );

    await c.check(`${look.name}: the chosen swatch is shaded in its own colour, not the board's`, async () => {
      for (const ink of ['mint', 'pink']) {
        await pick(page, `#dbColors [data-ink="${ink}"]`);
        const hues = await page.evaluate(ink => {
          const b = document.querySelector<HTMLElement>(`#dbColors [data-ink="${ink}"]`);
          if (!b) throw new Error(`no ${ink}`);
          const probe = document.createElement('i');
          probe.style.setProperty('transition', 'none', 'important');
          document.body.append(probe);
          const hue = (colour: string) => {
            probe.style.color = `oklch(from ${colour} l c h)`;
            return Number(getComputedStyle(probe).color.match(/oklch\([\d.]+ [\d.]+ ([\d.]+)/)?.[1] ?? Number.NaN);
          };
          const shade = getComputedStyle(b).boxShadow.match(/oklch\([^)]*\)|rgba?\([^)]*\)/)?.[0] ?? '';
          const out = { shade: hue(shade), own: hue(b.style.getPropertyValue('--sw')), board: hue('var(--sink-lo)') };
          probe.remove();
          return out;
        }, ink);
        const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
        assert.ok(apart(hues.shade, hues.own) < 20, `${ink}'s shade has its hue (${JSON.stringify(hues)})`);
        assert.ok(apart(hues.shade, hues.board) > 20, `and not the board's (${JSON.stringify(hues)})`);
      }
      await pick(page, '#dbColors [data-ink="ink"]');
    });

    await c.check(`${look.name}: the white swatch has an edge that holds 3:1 on the panel, chosen or not`, async () => {
      for (const chosen of ['white', 'mint']) {
        await pick(page, `#dbColors [data-ink="${chosen}"]`);
        const r = await read(page);
        const edge = r.swatches.find(s => s.ink === 'white')?.disc.find(s => s.inset);
        assert.ok(edge, `the white swatch has an edge while ${chosen} is chosen`);
        assert.strictEqual(hex(edge.colour), hex(r.edge), 'in the field edge’s colour');
        assert.ok(contrast(hex(r.edge), hex(r.panel)) >= 3, 'which holds 3:1 on the panel');
      }
      await pick(page, '#dbColors [data-ink="ink"]');
    });

    await page.keyboard.press('Escape');
    await still(page);
    await c.check(`${look.name}: a colour in Board colours is the whole raised disc, as a pen is`, async () => {
      const discs = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#palette .pal > i')].map(i => {
          const s = getComputedStyle(i);
          return {
            fill: s.backgroundColor,
            clip: s.backgroundClip,
            border: s.borderTopWidth,
            shadow: s.boxShadow,
            size: s.width,
          };
        }),
      );
      assert.ok(discs.length > 0, 'the board has saved colours');
      for (const d of discs) {
        assert.strictEqual(d.border, '0px', 'no rim of the panel round the colour');
        assert.strictEqual(d.clip, 'border-box', 'the colour reaches the edge');
        assert.strictEqual(d.size, '22px', 'a disc of 22 px');
        assert.ok(
          d.shadow.split(',').some(l => !l.includes('inset')),
          'raised, with a shadow outside',
        );
      }
    });
    await c.check(`${look.name}: Settings' colours are ringed the same way when chosen`, async () => {
      await page.click('#gearBtn');
      await page.waitForSelector('#settings .set-panel', { state: 'visible' });
      for (const tab of ['appearance', 'myra', 'board', 'general']) {
        await page.click(`#setTabs [data-tab="${tab}"]`);
        await still(page);
        if (await page.locator('#noteColors button.on').isVisible()) break;
      }
      const seen = await page.evaluate(() => {
        const el = document.querySelector('#noteColors button.on');
        if (!el) throw new Error('New note colour has none chosen');
        const body = getComputedStyle(document.body);
        const rings = getComputedStyle(el)
          .boxShadow.split(/,(?![^(]*\))/)
          .map(l => ({
            spread: Number.parseFloat((l.match(/-?[\d.]+px/g) ?? [])[3] ?? '0'),
            colour: window.__paint(l.replace(/-?[\d.]+px|inset/g, '').trim()),
          }));
        return {
          rings,
          // read where the colour sits: in Settings, a popup, the panel's colour is a step lighter
          panel: window.__paint(getComputedStyle(el).getPropertyValue('--raised-fill')),
          mark: window.__paint(body.getPropertyValue('--accent-mark')),
        };
      });
      assert.deepStrictEqual(
        seen.rings.map(r => r.spread),
        [2, 4],
        'the same gap and ring',
      );
      assert.strictEqual(hex(seen.rings[0]?.colour ?? []), hex(seen.panel), 'a gap in the panel’s colour');
      assert.strictEqual(hex(seen.rings[1]?.colour ?? []), hex(seen.mark), 'and a ring in the accent’s mark');
      await page.click('#setClose');
      await still(page);
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// the piece glides in 260 ms when motion is on, and jumps under Calm; the tests' own launch is calm, so this one turns motion on
{
  const l = await open({ theme: 'light', lightTheme: 'fog', motion: true });
  const { page } = l;
  try {
    await draw(page);
    await c.check(
      'the raised piece glides to the next tool with a transition, and a Calm window has none',
      async () => {
        const slide = () =>
          page.evaluate(() => {
            const track = document.querySelector('#drawbar .db-tools');
            const next = document.querySelector<HTMLElement>('#drawbar [data-pen="hi"]');
            if (!track || !next) throw new Error('no tools');
            const calm = document.body.classList.contains('calm');
            next.click();
            const moving = document
              .getAnimations()
              .filter((a): a is CSSTransition => a instanceof CSSTransition && a.transitionProperty === 'translate');
            const timing = moving.map(a => a.effect?.getComputedTiming().duration);
            return { calm, timing };
          });
        const glide = await slide();
        assert.strictEqual(glide.calm, false, 'motion is on');
        assert.deepStrictEqual(glide.timing, [260], 'one transition on translate, 260 ms');
        await still(page);
        await pick(page, '#drawbar [data-pen="pen"]');
        await page.evaluate(() => document.body.classList.add('calm'));
        await quiet(page);
        assert.deepStrictEqual((await slide()).timing, [], 'Calm moves it at once');
      },
    );
  } finally {
    await l.close();
  }
}

// Clear keeps the bar it had: a squircle of its own radius, the four tools its own items, flat swatches of 22 px
{
  const l = await open({ theme: 'light', lightTheme: 'clear' });
  try {
    await draw(l.page);
    await c.check('Clear: the drawing bar is as it was', async () => {
      const seen = await l.page.evaluate(() => {
        const px = (sel: string, prop: 'width' | 'height') => {
          const el = document.querySelector(sel);
          if (!el) throw new Error(`no ${sel}`);
          return getComputedStyle(el)[prop];
        };
        const bar = document.querySelector('#drawbar');
        if (!bar) throw new Error('no bar');
        const s = getComputedStyle(bar);
        return {
          bar: `${s.borderTopLeftRadius} ${s.getPropertyValue('corner-shape')} ${s.paddingTop} ${s.width}`,
          tools: getComputedStyle(document.querySelector('#drawbar .db-tools') ?? bar).display,
          swatch: `${px('#dbColors button', 'width')} ${px('#dbColors button', 'height')}`,
          rules: [...document.querySelectorAll('#drawbar .sb-sep')].every(r => r.checkVisibility()),
        };
      });
      assert.deepStrictEqual(seen, {
        bar: '12px superellipse(2) 10px 176px',
        tools: 'contents',
        swatch: '22px 22px',
        rules: true,
      });
    });
  } finally {
    await l.close();
  }
}

c.done();
console.log('SOFT DRAW OK');
