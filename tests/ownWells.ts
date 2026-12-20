// A well filled with a colour of its own is lit and shaded from that colour in a raised look, by the formulas derived.ts works
// the board's wells out with, and is listed in OWN_WELLS in tools/themes-own-fills.ts, which writes its rules. Each place such a
// well shows is opened in Fog light and Fog dark: a section with a colour, Myra's chat, a section's colour menu, the draw bar
// with a colour chosen, Settings with a switch on, and the rail's zoom menu on a prototype. Every well there whose fill differs
// from what it sits on has to be listed, every listed one has to be shaded from its own fill and not the board's, and every
// entry has to be found, so one that names nothing fails too. A well is an inset shadow of two or more soft layers, which tells
// it from a raised piece, whose one inset layer is the light on its rim.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { DERIVED } from '../src/web/settings/derived.ts';
import { OWN_WELLS } from '../tools/themes-own-fills.ts';
import { checks } from './support/checks.ts';
import { draw, pick } from './support/drawKit.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { quiet, still } from './support/settled.ts';

type Well = { name: string; listed: string; shade: number[][]; expected: number[] | null };

const board: Board = {
  id: 'b',
  name: 'B',
  cards: [
    { id: 's', type: 'section', x: 0, y: 0, w: 700, h: 500, name: 'S', color: 'butter' },
    { id: 'n', type: 'note', x: 60, y: 100, w: 220, h: 120, r: 0, color: 'white', text: 'n' },
  ],
  links: [],
  tray: [],
  view: { x: 300, y: 160, z: 1 },
};
const SELECTORS = OWN_WELLS.map(([selector]) => selector);

// every well on the page: its name, the entry it matches, the colours of its soft inset layers and the shade derived.ts would
// give it from its own fill, each as oklab numbers
const wells = (page: Page, mode: 0 | 1) => {
  const lo = DERIVED['--sink-lo'];
  const formula = Array.isArray(lo) ? lo[mode] : lo;
  if (!formula) throw new Error('no --sink-lo in derived.ts');
  return page.evaluate(
    ({ selectors, formula }) => {
      const probe = document.createElement('i');
      probe.style.setProperty('transition', 'none', 'important');
      document.body.append(probe);
      const lab = (colour: string) => {
        probe.style.color = '';
        probe.style.color = `oklab(from ${colour} l a b / alpha)`;
        return (getComputedStyle(probe).color.match(/-?[\d.]+/g) ?? []).map(Number);
      };
      const clear = (colour: string) => (lab(colour)[3] ?? 1) < 0.05;
      const below = (el: Element | null) => {
        for (let e = el; e; e = e.parentElement) {
          const bg = getComputedStyle(e).backgroundColor;
          if (!clear(bg)) return bg;
        }
        return '';
      };
      const out: Well[] = [];
      for (const el of document.querySelectorAll('*')) {
        if (!(el instanceof HTMLElement) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
          continue;
        for (const pseudo of [null, '::before', '::after'] as const) {
          const s = getComputedStyle(el, pseudo);
          if (pseudo && s.content === 'none') continue;
          const layers = s.boxShadow === 'none' ? [] : s.boxShadow.split(/,(?![^(]*\))/);
          const soft = layers
            .filter(l => /inset/.test(l))
            .map(l => {
              const colour = l.match(/(?:oklch|oklab|rgba?|color)\([^)]*\)/)?.[0] ?? '';
              const blur = Number.parseFloat(l.replace(colour, '').match(/-?[\d.]+px/g)?.[2] ?? '0');
              return { colour, blur };
            })
            .filter(l => l.blur > 0);
          if (soft.length < 2) continue;
          const own = s.getPropertyValue('--well-fill').trim();
          const fill = own || s.backgroundColor;
          const surface = below(pseudo ? el : el.parentElement);
          const listed = selectors.find(selector => {
            const [plain = '', after] = selector.split('::');
            return (after ? `::${after}` : null) === pseudo && el.matches(plain);
          });
          if (!listed && (clear(fill) || !surface || lab(fill).join() === lab(surface).join())) continue;
          const id = el.id ? `#${el.id}` : '';
          out.push({
            name: `${el.tagName.toLowerCase()}${id}.${[...el.classList].join('.')}${pseudo ?? ''}`,
            listed: listed ?? '',
            shade: soft.map(l => lab(l.colour)),
            expected: own ? lab(formula.replaceAll('var(--board)', own)) : null,
          });
        }
      }
      probe.remove();
      return out;
    },
    { selectors: SELECTORS, formula },
  );
};

// the places a well with its own fill shows, each opened from the one before
const SCENES: [string, (page: Page) => Promise<void>][] = [
  [
    'the board with Myra’s chat open',
    async page => {
      await page.click('#mPill');
      await page.waitForSelector('#mcForm');
      await still(page);
    },
  ],
  [
    'a section’s colour menu',
    async page => {
      await page.click('#mcClose');
      await quiet(page);
      await page.evaluate(() => window.__fenmyr.selectOnly(['s']));
      await page.click('#selbar [data-pop="color"]');
      await page.waitForSelector('#selbar .sb-pop-color .sb-dots button.on', { state: 'visible' });
      await still(page);
    },
  ],
  [
    'the draw bar with mint chosen',
    async page => {
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__fenmyr.selectOnly([]));
      await quiet(page);
      await draw(page);
      await pick(page, '#dbColors [data-ink="mint"]');
    },
  ],
  [
    'Settings with a switch on',
    async page => {
      await page.keyboard.press('Escape');
      await quiet(page);
      await page.click('#gearBtn');
      await page.click('#setTabs [data-tab="myra"]');
      await page.waitForSelector('#settings section[data-tab="myra"] .tgl:checked', { state: 'visible' });
      await still(page);
    },
  ],
  [
    'the rail’s zoom menu on a prototype',
    async page => {
      await page.keyboard.press('Escape');
      await quiet(page);
      await openPrototype(page, freshRepo('fenmyr-ownwells-').repo);
      await page.click('.rail .rl-zoom');
      await page.waitForSelector('.rail .rl-zoom[aria-expanded="true"]');
      await still(page);
    },
  ],
];

const near = (a: number[], b: number[]) => a.slice(0, 3).every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.01);
const c = checks();

for (const [look, mode, settings] of [
  ['Fog light', 0, { theme: 'light', lightTheme: 'fog' }],
  ['Fog dark', 1, { theme: 'dark', darkTheme: 'fog' }],
] as const) {
  const l = await launch({ boards: [board], open: 'b', settings: { keys: false, ...settings } });
  const seen = new Set<string>();
  try {
    for (const [scene, reach] of SCENES) {
      await reach(l.page);
      const found = await wells(l.page, mode);
      for (const w of found) if (w.listed) seen.add(w.listed);
      await c.check(`${look}, ${scene}: every well with a fill of its own is in OWN_WELLS`, () => {
        assert.deepStrictEqual(
          found.filter(w => !w.listed).map(w => w.name),
          [],
          'list it in tools/themes-own-fills.ts with its fill',
        );
      });
      await c.check(`${look}, ${scene}: each is shaded from its own fill, by derived.ts's formula`, () => {
        for (const w of found.filter(w => w.listed)) {
          assert.ok(w.expected, `${w.name} has its --well-fill`);
          assert.ok(
            w.shade.some(s => near(s, w.expected ?? [])),
            `${w.name}'s shade ${JSON.stringify(w.shade)} has none at ${JSON.stringify(w.expected)}`,
          );
        }
      });
    }
    await c.check(`${look}: every entry in OWN_WELLS was found`, () => {
      assert.deepStrictEqual(
        SELECTORS.filter(s => !seen.has(s)),
        [],
        'an entry names a well these scenes never show: open it here or take it out',
      );
    });
  } finally {
    await l.close();
  }
}
c.done();
