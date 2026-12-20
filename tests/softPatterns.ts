// The raised look's shapes are one set of rules, not a radius per surface (#1041, DESIGN.md's Raised patterns): one corner, a
// panel radius, a well radius with one padding, and a row radius that is the well's less its padding, the same in every well, with
// a row's inset equal on both sides and room for its shade. A control of one line is fully round. The tokens are read from the
// page, so a later decision that changes one is held to the rest without this test naming a number. Fog (light) and Default (dark)
// are the two looks it opens; tests/softStates.ts holds how rows and buttons behave, and tests/softWells.ts holds Clear and Glass
// as they were.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { ROOT } from './support/launch.ts';
import { LOOKS, open, panelGaps, rowsIn, strayCorners, tokens } from './support/patternKit.ts';
import { quiet, still } from './support/settled.ts';

// how far inside a well's edge its own light and shade reach, which a raised row's shadow stays clear of
const RIM = 3;

const c = checks();

await c.check('web/style.css writes no corner-shape of its own: it is var(--corner, squircle), or round', () => {
  const css = fs.readFileSync(path.join(ROOT, 'web/style.css'), 'utf8');
  const bad = css.split('\n').flatMap((line, i) => (/corner-shape:\s*squircle/.test(line) ? [i + 1] : []));
  assert.deepStrictEqual(bad, [], `corner-shape: squircle on lines ${bad.join(', ')}: write var(--corner, squircle)`);
});

for (const look of LOOKS) {
  const l = await open(look.settings);
  const { page } = l;
  const rest = async () => {
    await page.mouse.move(700, 600);
    await quiet(page);
  };
  try {
    const t = await tokens(page);
    await c.check(`${look.name}: --corner is round, and the row is the well's radius less its padding`, () => {
      assert.strictEqual(t.corner, t.round, '--corner');
      assert.ok(t.panel > t.well && t.well > t.row && t.row > 0, JSON.stringify(t));
      assert.strictEqual(t.row, t.well - t.pad, 'a row is concentric with its well');
      assert.ok(t.full >= 100, 'fully round is a radius no height reaches');
      assert.ok(t.menu > t.row, 'a menu holds its rows');
    });

    await c.check(`${look.name}: every well has the well radius and padding, sunk in`, async () => {
      const wells = await page.evaluate(() =>
        ['#boards', '#trayList', '#palette'].map(sel => {
          const el = document.querySelector(sel);
          if (!el) throw new Error(`no ${sel}`);
          const s = getComputedStyle(el);
          // a well that scrolls keeps its room for the bar where its right padding would be, so the bar and the padding make the inset
          const bar = el instanceof HTMLElement ? el.offsetWidth - el.clientWidth - 2 * el.clientLeft : 0;
          return {
            sel,
            radius: Number.parseFloat(s.borderTopLeftRadius),
            pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft]
              .map(Number.parseFloat)
              .map((v, i) => (i === 1 ? v + bar : v)),
            inset: s.boxShadow.includes('inset'),
          };
        }),
      );
      for (const w of wells) {
        assert.strictEqual(w.radius, t.well, `${w.sel} radius`);
        assert.deepStrictEqual(w.pad, [t.pad, t.pad, t.pad, t.pad], `${w.sel} padding`);
        assert.ok(w.inset, `${w.sel} is sunk in`);
      }
    });

    for (const [well, row] of [
      ['#boards', '.board-row'],
      ['#boards', '.node-head'],
      ['#trayList', '.tray-item'],
      ['#palette', '.pal'],
    ] as const)
      await c.check(
        `${look.name}: every ${row} in ${well} has the row radius and the well's padding to its right`,
        async () => {
          const rows = await rowsIn(page, well, row);
          assert.ok(rows.length > 0, `${row} rows in ${well}`);
          for (const r of rows) {
            assert.strictEqual(r.radius, t.row, `${r.selector} radius`);
            assert.strictEqual(r.right, t.pad, `${r.selector} right inset`);
            // a row that is nested is indented by its tree, so it sits further in on the left and no less
            assert.ok(r.left >= t.pad, `${r.selector} left inset ${r.left}`);
          }
        },
      );

    await c.check(`${look.name}: a row that is not nested sits as far in on the left as on the right`, async () => {
      for (const [well, row] of [
        ['#trayList', '.tray-item'],
        ['#palette', '.pal'],
        ['#boards', ':scope > .board-row, :scope > .node.project > .node-head'],
      ] as const) {
        const rows = await rowsIn(page, well, row);
        assert.ok(rows.length > 0, `${row} in ${well}`);
        for (const r of rows)
          assert.strictEqual(r.left, r.right, `${r.selector}: ${r.left} on the left, ${r.right} on the right`);
      }
    });

    await c.check(
      `${look.name}: a raised row's shadow stays clear of its well's edge (Unsorted, the open board)`,
      async () => {
        for (const [well, row] of [
          ['#trayList', '.tray-item'],
          ['#boards', '.board-row.on'],
        ] as const) {
          const rows = await rowsIn(page, well, row);
          assert.ok(rows.length > 0, `${row} in ${well}`);
          for (const r of rows) {
            assert.ok(r.reachL > 0 && r.reachR > 0, `${r.selector} is raised`);
            // the well's own shading is about RIM deep, so a shadow that only just fits would run into it
            assert.ok(
              r.reachL + RIM <= r.left,
              `${r.selector}: the light reaches ${r.reachL}px, with ${r.left}px of room`,
            );
            assert.ok(
              r.reachR + RIM <= r.right,
              `${r.selector}: the shade reaches ${r.reachR}px, with ${r.right}px of room`,
            );
          }
        }
      },
    );

    await c.check(
      `${look.name}: panels take the panel radius, a menu the menu radius and its rows the row radius`,
      async () => {
        const panels = await page.evaluate(() =>
          ['#side > .box', '#tray', '.box[data-box="layers"]', '.box[data-box="colors"]', '#tools'].map(sel => {
            const el = document.querySelector(sel);
            if (!el) throw new Error(`no ${sel}`);
            const cs = getComputedStyle(el);
            return { sel, radius: Number.parseFloat(cs.borderTopLeftRadius), pad: Number.parseFloat(cs.paddingTop) };
          }),
        );
        for (const p of panels) {
          const want = p.sel === '#tools' ? t.cell + p.pad : t.panel; // the toolbar is concentric with its cells
          assert.strictEqual(p.radius, want, p.sel);
        }
        await page.locator('#boards .board-row').first().click({ button: 'right' });
        await page.waitForSelector('#rowMenu');
        const menu = await page.evaluate(() => {
          const radius = (sel: string) => {
            const el = document.querySelector(sel);
            if (!el) throw new Error(`no ${sel}`);
            return Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
          };
          return { menu: radius('#rowMenu'), item: radius('#rowMenu button') };
        });
        assert.deepStrictEqual(menu, { menu: t.menu, item: t.row });
        await page.keyboard.press('Escape');
        await rest();
      },
    );

    await c.check(`${look.name}: stacked panels are one --panel-gap apart, in both columns`, async () => {
      const gaps = await panelGaps(page);
      // the left column holds three panels and the right the tools, Unsorted and Zoom, so each has more than one gap to hold
      assert.ok(gaps.left.length >= 2 && gaps.right.length >= 2, JSON.stringify(gaps));
      assert.ok(
        t.gap > 10 && t.gap < 30,
        `the gap is more than the left column's old 10 px and less than the right's 30: ${t.gap}`,
      );
      assert.strictEqual(t.gap, 18, 'a little less than the 24 px it was first');
      assert.deepStrictEqual(
        [...gaps.left, ...gaps.right],
        [...gaps.left, ...gaps.right].map(() => t.gap),
        `left ${gaps.left}, right ${gaps.right}`,
      );
    });

    await c.check(
      `${look.name}: a cell in a grid is a tile of the cell radius, never a circle, in the toolbar and the pickers`,
      async () => {
        const cells = await page.evaluate(() => {
          // the stamp picker's grid and the Pieces panel are built when they open, so a cell of each is put where it would be
          const planted: HTMLElement[] = [];
          const plant = (parent: string, html: string) => {
            const host = document.querySelector(parent);
            if (!host) throw new Error(`no ${parent}`);
            host.insertAdjacentHTML('beforeend', html);
            const el = host.lastElementChild;
            if (el instanceof HTMLElement) planted.push(el);
          };
          plant('#stampPick', '<div class="sp-grid"><button type="button"></button></div>');
          plant('#piecePick', '<button type="button" class="pk-cell"></button>');
          plant('#piecePick', '<button type="button" class="pk-icon"></button>');
          const radius = (el: Element) => Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
          const out = [
            ...[...document.querySelectorAll('#tools > button')].map(el => ({ what: 'a tool', el })),
            ...[...document.querySelectorAll('.shapepick button')].map(el => ({ what: 'a shape', el })),
            { what: 'a stamp', el: planted[0]?.querySelector('button') },
            { what: 'a piece', el: planted[1] },
            { what: 'a piece icon', el: planted[2] },
          ].map(({ what, el }) => {
            if (!el) throw new Error(`no ${what}`);
            const r = el.getBoundingClientRect();
            return { what, radius: radius(el), w: r.width, h: r.height };
          });
          const pick = document.querySelector('.shapepick');
          const shapes = pick && {
            radius: radius(pick),
            pad: Number.parseFloat(getComputedStyle(pick).paddingLeft),
          };
          for (const el of planted) el.remove();
          return { cells: out, shapes };
        });
        for (const cell of cells.cells) {
          assert.strictEqual(cell.radius, t.cell, `${cell.what} is a tile of the cell radius`);
          // a cell as big as a tool or a shape is a circle at anything near half its width
          if (cell.w > 0) assert.ok(cell.radius < Math.min(cell.w, cell.h) * 0.4, `${cell.what} is not a circle`);
        }
        assert.ok(t.cell > 0 && t.cell < t.row, 'the cell radius is a tile, smaller than a row');
        // a small menu that holds only cells is concentric with them: the cell's radius and its own padding
        assert.strictEqual(cells.shapes?.radius, t.cell + (cells.shapes?.pad ?? 0), 'the shape picker is concentric');
      },
    );

    await c.check(`${look.name}: circles, pills and one-line bars are fully round`, async () => {
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        for (const sel of [
          '.box > header .mini',
          '#gearBtn',
          '#trayCount',
          '#homeBtn',
          '#saved',
          '#palette .pal > i',
          '#mPill',
        ]) {
          const el = document.querySelector(sel);
          if (!el) {
            out.push(`no ${sel}`);
            continue;
          }
          const r = el.getBoundingClientRect();
          const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius);
          if (radius < Math.min(r.width, r.height) / 2) out.push(`${sel} ${radius}px on ${r.width}x${r.height}`);
        }
        return out;
      });
      assert.deepStrictEqual(bad, []);
    });

    await c.check(`${look.name}: the theme rows in Settings have the row radius`, async () => {
      await page.click('#gearBtn');
      await page.waitForSelector('#settings .set-panel', { state: 'visible' });
      await page.click('#setTabs [data-tab="appearance"]');
      await still(page);
      const radii = await page.evaluate(() =>
        [...document.querySelectorAll('#themeLight .tp-row')].map(el =>
          Number.parseFloat(getComputedStyle(el).borderTopLeftRadius),
        ),
      );
      assert.ok(radii.length > 0, 'theme rows');
      assert.deepStrictEqual([...new Set(radii)], [t.row]);
      await page.click('#setClose');
      await still(page);
    });

    await c.check(
      `${look.name}: every tabbed control is a segmented control, fully round, with its pill concentric with its track`,
      async () => {
        // a group's track radius and padding, the radius of the pill it draws (::before) and of each option
        const groups = () =>
          page.evaluate(() =>
            [...document.querySelectorAll('.seg')]
              .filter(el => el.checkVisibility())
              .map(el => {
                const s = getComputedStyle(el),
                  pill = getComputedStyle(el, '::before'),
                  options = [...el.querySelectorAll('button')].map(b => getComputedStyle(b).borderTopLeftRadius);
                return {
                  name: el.id || el.getAttribute('aria-label') || el.className,
                  track: Number.parseFloat(s.borderTopLeftRadius),
                  pad: Number.parseFloat(s.paddingTop),
                  pill: Number.parseFloat(pill.borderTopLeftRadius),
                  options: [...new Set(options)].map(Number.parseFloat),
                };
              }),
          );
        const seen: string[] = [];
        const hold = (found: Awaited<ReturnType<typeof groups>>) => {
          for (const g of found) {
            seen.push(g.name);
            assert.strictEqual(g.track, t.full, `${g.name}: a control of one line is fully round`);
            assert.strictEqual(g.pill, g.track - g.pad, `${g.name}: the pill is the track's radius less its padding`);
            assert.deepStrictEqual(g.options, [g.pill], `${g.name}: and so is each option`);
          }
        };
        try {
          await page.click('#gearBtn');
          await page.waitForSelector('#settings .set-panel', { state: 'visible' });
          await page.click('#setTabs [data-tab="appearance"]');
          await still(page);
          hold(await groups());
          await page.click('#setClose');
          await still(page);
          // the stamp picker, and the Pieces picker, which is only shown while a screen has one open
          await page.evaluate(() => document.getElementById('stampWheel')?.classList.add('on'));
          await page.click('#wsMid', { force: true });
          await still(page);
          hold(await groups());
          await page.evaluate(() => {
            document.getElementById('stampPick')?.classList.remove('on');
            const pieces = document.getElementById('piecePick');
            if (!pieces) throw new Error('no Pieces picker');
            pieces.hidden = false;
          });
          await still(page);
          hold(await groups());
          await page.evaluate(() => {
            const pieces = document.getElementById('piecePick');
            if (pieces) pieces.hidden = true;
          });
        } finally {
          // a check that fails half way leaves nothing open for the next
          await page.evaluate(() => {
            document.getElementById('settings')?.classList.remove('on');
            document.getElementById('stampWheel')?.classList.remove('on');
            document.getElementById('stampPick')?.classList.remove('on');
            const pieces = document.getElementById('piecePick');
            if (pieces) pieces.hidden = true;
          });
          await still(page);
        }
        for (const tabs of ['setTabs', 'spTabs'])
          assert.ok(seen.includes(tabs), `the ${tabs} group was looked at (${seen.join(', ')})`);
        assert.ok(seen.includes('Show'), `and the Pieces picker's (${seen.join(', ')})`);
      },
    );

    await c.check(`${look.name}: every surface off the board has the one corner shape`, async () => {
      // the library, then Settings, Home and the chat, which are the other places the look draws surfaces
      const stray = [...(await strayCorners(page))];
      await page.click('#gearBtn');
      await page.waitForSelector('#settings .set-panel', { state: 'visible' });
      for (const tab of ['appearance', 'myra', 'board']) {
        await page.click(`#setTabs [data-tab="${tab}"]`);
        await still(page);
        stray.push(...(await strayCorners(page)));
      }
      await page.click('#setClose');
      await still(page);
      await page.evaluate(() => window.__fenmyr.openHome());
      await still(page);
      stray.push(...(await strayCorners(page)));
      await page.evaluate(() => document.getElementById('homeClose')?.click());
      await page.click('#mPill');
      await page.waitForSelector('#mcForm');
      await still(page);
      stray.push(...(await strayCorners(page)));
      assert.deepStrictEqual([...new Set(stray)], [], 'a surface drawn with the squircle');
    });
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
}

// Clear keeps the squircles and the radii it had, and the room between its panels: 10 px, and 30 px under the tools, as on main
{
  const l = await open({ theme: 'light', lightTheme: 'clear' });
  try {
    await c.check(
      'Clear: stacked panels are 10 px apart, and Unsorted 30 px under the tools, as they were',
      async () => {
        const gaps = await panelGaps(l.page);
        assert.deepStrictEqual([...gaps.left, ...gaps.right], [10, 10, 30, 10], JSON.stringify(gaps));
      },
    );

    await c.check('Clear: the corners are squircles and the radii are the ones it had', async () => {
      const seen = await l.page.evaluate(() => {
        const of = (sel: string) => {
          const el = document.querySelector(sel);
          if (!el) throw new Error(`no ${sel}`);
          const s = getComputedStyle(el);
          return `${s.borderTopLeftRadius} ${s.getPropertyValue('corner-shape')}`;
        };
        return {
          box: of('#side > .box'),
          row: of('#boards .board-row'),
          item: of('#trayList .tray-item'),
          tool: of('#tools > button.on'),
        };
      });
      assert.deepStrictEqual(seen, {
        box: '12px superellipse(2)',
        row: '14px superellipse(2)',
        item: '12px superellipse(2)',
        tool: '12px superellipse(2)',
      });
    });
  } finally {
    await l.close();
  }
}

c.done();
console.log('SOFT PATTERNS OK');
