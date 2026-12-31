// The theme tiles in Settings and in setup: the seven of a mode sit in one row, a narrow window wraps them with none cut off,
// no name breaks inside a word even when it is the chosen, bolder one, setup's step doesn't scroll, a ring marks
// the chosen tile where the look has no raised one, and a picture shows its theme whatever else is chosen.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

const c = checks(),
  note = { id: 'n', type: 'note', x: 0, y: 0, w: 200, h: 100, r: 0, text: 'x', color: 'butter' },
  boards = [{ id: 'b', name: 'B', cards: [note], links: [], tray: [] }];

/** For each group: how many tiles, in how many lines, the tiles that stick out of it, and the names that break in a word. */
const groups = (page: Page, picker: string) =>
  page.evaluate(id => {
    const lineTops = (el: Element) => new Set([...el.getClientRects()].map(r => Math.round(r.top)));
    return [...document.querySelectorAll(`${id} [role="radiogroup"]`)].map(group => {
      const tiles = [...group.querySelectorAll('.tp-row')],
        box = group.getBoundingClientRect(),
        broken = tiles.flatMap(tile => {
          const was = tile.getAttribute('aria-checked') ?? 'false',
            words = tile.querySelector('.tp-name')?.firstChild;
          if (!(words instanceof Text)) return ['a tile with no name'];
          tile.setAttribute('aria-checked', 'true');
          const edge = tile.getBoundingClientRect(),
            bad = [...words.data.matchAll(/\S+/g)].filter(m => {
              const word = document.createRange();
              word.setStart(words, m.index);
              word.setEnd(words, m.index + m[0].length);
              const at = word.getBoundingClientRect(),
                lines = new Set([...word.getClientRects()].map(r => Math.round(r.top))).size;
              return lines !== 1 || at.left < edge.left || at.right > edge.right;
            });
          tile.setAttribute('aria-checked', was);
          return bad.map(m => m[0]);
        });
      return {
        tiles: tiles.length,
        lines: new Set(tiles.flatMap(t => [...lineTops(t)])).size,
        out: tiles.filter(t => {
          const r = t.getBoundingClientRect();
          return r.left < box.left || r.right > box.right || r.bottom > box.bottom;
        }).length,
        broken,
      };
    });
  }, picker);

/** For each group: the tiles with a line round them in the accent's text colour, and those with a line in any other. */
const rings = async (page: Page, picker: string) => {
  await page.mouse.move(0, 0);
  await still(page);
  return page.evaluate(id => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--accent-text)';
    const accent = getComputedStyle(probe).color;
    probe.remove();
    return [...document.querySelectorAll(`${id} [role="radiogroup"]`)].map(group => {
      const ringed: Record<'accent' | 'other', string[]> = { accent: [], other: [] };
      for (const tile of group.querySelectorAll<HTMLElement>('.tp-row')) {
        const { borderTopWidth, borderTopColor } = getComputedStyle(tile);
        if (Number.parseFloat(borderTopWidth) === 0 || borderTopColor === 'rgba(0, 0, 0, 0)') continue;
        ringed[borderTopColor === accent ? 'accent' : 'other'].push(tile.dataset.v ?? '');
      }
      return ringed;
    });
  }, picker);
};
const ringOn = (v: string) => ({ accent: [v], other: [] });

/** What each part of every picture in Settings is drawn with, the accent's mark on the panel too. */
const drawn = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#themePick .lp, #themePick .lp i')].map(el => {
      const css = getComputedStyle(el),
        mark = getComputedStyle(el, '::after').backgroundColor;
      return [css.backgroundColor, css.backgroundImage, css.boxShadow, mark].join(' ');
    }),
  );

const openAppearance = async (page: Page) => {
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="appearance"]');
  await still(page);
};
const whole = { tiles: 7, lines: 1, out: 0, broken: [] };

for (const [name, settings, ringed] of [
  ['Fog', { theme: 'light', lightTheme: 'fog' }, null],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }, [ringOn('default'), ringOn('lantern')]],
  ['Glass', { theme: 'light', lightTheme: 'pool', glassPanels: true }, [ringOn('pool'), ringOn('default')]],
] as const) {
  const l = await launch({ boards, open: 'b', settings });
  await l.page.setViewportSize({ width: 1440, height: 960 });
  await openAppearance(l.page);
  await c.check(`${name}: seven tiles in one row for light and one for dark, every name whole`, async () => {
    assert.deepStrictEqual(await groups(l.page, '#themePick'), [whole, whole]);
  });
  if (ringed) {
    await c.check(`${name}: a ring in the accent's text colour marks the chosen tile and no other`, async () => {
      assert.deepStrictEqual(await rings(l.page, '#themePick'), ringed);
    });
  }
  await l.page.setViewportSize({ width: 480, height: 800 });
  await still(l.page);
  await c.check(`${name}: a narrow window wraps the tiles and cuts none off`, async () => {
    const two = { ...whole, lines: 2 };
    assert.deepStrictEqual(await groups(l.page, '#themePick'), [two, two]);
  });
  await l.close();
}

let plain: string[] = [];
{
  const l = await launch({ boards, open: 'b', settings: { theme: 'light', lightTheme: 'fog' } }),
    { page } = l;
  await openAppearance(page);
  plain = await drawn(page);
  await c.check('there is a picture in every tile', () => {
    assert.strictEqual(plain.length, 14 * 5, 'a board, a panel and three cards in each of the fourteen');
  });
  await c.check("the mark on each panel is its own theme's accent", async () => {
    const marks = await page.evaluate(() =>
      [...document.querySelectorAll('#themePick .lp')].map(picture => {
        const probe = picture.appendChild(document.createElement('b')),
          panel = picture.querySelector('.lp-panel');
        probe.style.color = 'var(--lp-accent)';
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return { accent, mark: panel ? getComputedStyle(panel, '::after').backgroundColor : '' };
      }),
    );
    assert.deepStrictEqual(
      marks.map(m => m.mark),
      marks.map(m => m.accent),
    );
    assert.ok(new Set(marks.map(m => m.mark)).size > 3, 'and the themes do not all share one');
  });
  await c.check(
    'Clear and Lantern outline the panel and the three cards in their ink, and no other theme does',
    async () => {
      const outlined = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('#themePick .lp')].flatMap(picture => {
          const probe = picture.appendChild(document.createElement('b'));
          probe.style.color = 'var(--lp-ink)';
          const ink = getComputedStyle(probe).color;
          probe.remove();
          const lines = [...picture.querySelectorAll('i')].filter(part => {
            const { boxShadow } = getComputedStyle(part);
            return boxShadow.startsWith(ink) && boxShadow.endsWith('inset');
          }).length;
          return lines ? [`${picture.closest('.tp-row')?.getAttribute('data-v')} ${lines}`] : [];
        }),
      );
      assert.deepStrictEqual(outlined, ['clear 4', 'lantern 4']);
    },
  );
  for (const [what, press] of [
    ['Card style', '#cardStyleSeg [data-v="splash"]'],
    ['Splash corner', '#splashCornerSeg [data-v="bottom"]'],
    ['Grid shape', '[data-gshape="none"]'],
    ['Matte finish', '#settings [data-set="matte"]'],
    ['Panels', '#panelsSeg [data-v="glass"]'],
    ['the theme in use', '#themeLight [data-v="pool"]'],
  ] as const) {
    await page.click(press);
    await still(page);
    await c.check(`${what} changes no picture`, async () => {
      assert.deepStrictEqual(await drawn(page), plain);
    });
  }
  await c.check('a dark theme can be chosen in light mode, which stays light', async () => {
    await page.click('#themeDark [data-v="moss"]');
    await still(page);
    const now = await page.evaluate(() => ({
      dark: document.body.classList.contains('dark'),
      chosen: document.querySelector('#themeDark [aria-checked="true"]')?.getAttribute('data-v'),
    }));
    assert.deepStrictEqual(now, { dark: false, chosen: 'moss' });
  });
  await l.close();
}

{
  const own = { light: { bg: '#112233', panel: '#223344', accent: '#445566' }, dark: {} },
    l = await launch({ boards, open: 'b', settings: { theme: 'light', lightTheme: 'fog', colors: own } }),
    { page } = l;
  await openAppearance(page);
  await c.check("a person's own colours are not in the pictures", async () => {
    assert.deepStrictEqual(await drawn(page), plain);
  });
  await l.app.context().addInitScript(() => localStorage.removeItem('fenmyr:onboarded'));
  await page.reload();
  await page.waitForFunction(() => document.getElementById('onboard')?.classList.contains('on'));
  await page.click('#obNext');
  await page.waitForFunction(() => document.querySelector('.ob-step.on[data-step="1"]'));
  for (const [width, height] of [
    [900, 520],
    [600, 700],
  ] as const) {
    await page.setViewportSize({ width, height });
    await still(page);
    await c.check(
      `setup at ${width} × ${height}: four tiles in a row, whole names, a ring on the chosen, no scroll`,
      async () => {
        const four = { ...whole, tiles: 4 };
        assert.deepStrictEqual(await groups(page, '#obThemes'), [four, four]);
        const more = await page.evaluate(() => {
          const panel = document.querySelector('#onboard .ob-panel');
          return panel ? panel.scrollHeight - panel.clientHeight : Number.NaN;
        });
        assert.ok(more <= 0, `${more} px more than its panel`);
        assert.deepStrictEqual(await rings(page, '#obThemes'), [ringOn('fog'), ringOn('default')], 'the ring');
      },
    );
  }
  await l.close();
}
{
  // Follow Caelestia with a scheme on this computer
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-tiles-'));
  fs.mkdirSync(path.join(state, 'caelestia'));
  fs.copyFileSync(
    path.join(import.meta.dirname, 'fixtures/caelestia/light.json'),
    path.join(state, 'caelestia/scheme.json'),
  );
  const settings = { theme: 'light', lightTheme: 'fog', caelestia: true },
    l = await launch({ boards, open: 'b', settings, env: { XDG_STATE_HOME: state } });
  await l.page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
  await openAppearance(l.page);
  await c.check("Caelestia's colours are not in the pictures", async () => {
    assert.deepStrictEqual(await drawn(l.page), plain);
  });
  await l.close();
  fs.rmSync(state, { recursive: true, force: true });
}
c.done();
