// Settings in the raised look (#1041, DESIGN.md's Raised patterns): a secondary button is a raised pill of the popup's colour
// with no ring, beside the main actions, which keep the accent, and an info box is a well of the popup's colour,
// as the board list is, the Colours tiles are raised buttons with a row's radius and git's steps are marked in the accent. Clear keeps every one of
// them as it was. In every look a link is in the accent's text colour.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const LOOKS = [
  { name: 'Default light', settings: { theme: 'light' }, raised: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, raised: true },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, raised: false },
] as const;

// [the tab, the secondary buttons on it]
const SECONDARY: [string, string[]][] = [
  ['general', ['#revealBoards']],
  ['appearance', ['#defaultFontBtn']],
  ['layout', ['#tbReset', '#wgReset']],
  ['myra', ['#clearChats']],
  ['connections', ['#usReset']],
  ['about', ['#suCheck', '#redoSetup', '#addExample', '#copyDiagnostics']],
];
const MAIN = ['#usLimits', '#redoTour', '#sendFeedback'];
// [the tab, the info boxes on it], each a well in a raised look
const WELLS: [string, string[]][] = [
  ['connections', ['#usageCard']],
  ['about', ['#setUpdate', '.set-start:not(.set-feedback, .set-credit, .set-lic)', '.set-thanks', '.set-made']],
];

type Look = { fill: string; edge: string; edgeWidth: number; shadow: string; ink: string; radius: string };
const look = (page: Page, sel: string) =>
  page.evaluate((s): Look => {
    const el = document.querySelector(s);
    if (!el) throw new Error(`no ${s}`);
    const css = getComputedStyle(el);
    return {
      fill: window.__paint(css.backgroundColor).join(),
      edge: window.__paint(css.borderTopColor).join(),
      edgeWidth: Number.parseFloat(css.borderTopWidth),
      shadow: css.boxShadow,
      ink: window.__paint(css.color).join(),
      radius: css.borderTopLeftRadius,
    };
  }, sel);

const tab = async (page: Page, name: string) => {
  await page.click(`#setTabs [data-tab="${name}"]`);
  await still(page);
};

const c = checks();
for (const lk of LOOKS) {
  const l = await launch({ settings: { keys: false, ...lk.settings } });
  const { page } = l;
  await installPaint(page);
  try {
    await page.click('#gearBtn');
    await still(page);
    const panel = await page.evaluate(() => {
      const el = document.querySelector('#settings .set-panel');
      if (!el) throw new Error('no Settings');
      return window.__paint(getComputedStyle(el).backgroundColor).join();
    });

    await c.check(`${lk.name}: secondary buttons`, async () => {
      for (const [name, buttons] of SECONDARY) {
        await tab(page, name);
        for (const sel of buttons) {
          const b = await look(page, sel);
          const ringed = b.edgeWidth > 0 && !b.edge.endsWith(',0');
          if (!lk.raised) {
            assert.ok(ringed, `${sel} keeps its ring`);
            continue;
          }
          assert.ok(!ringed, `${sel} has no ring (${b.edge})`);
          assert.strictEqual(b.fill, panel, `${sel} is the popup's colour`);
          assert.notStrictEqual(b.shadow, 'none', `${sel} is raised`);
        }
      }
    });

    await c.check(`${lk.name}: main actions keep the accent`, async () => {
      for (const sel of MAIN) {
        await tab(page, sel === '#usLimits' ? 'connections' : 'about');
        const b = await page.evaluate(s => {
          const el = document.querySelector(s);
          if (!el) throw new Error(`no ${s}`);
          const accent = getComputedStyle(document.body).getPropertyValue('--pink-deep');
          return { fill: window.__paint(getComputedStyle(el).backgroundColor), accent: window.__paint(accent) };
        }, sel);
        if (lk.raised) assert.deepStrictEqual(b.fill, b.accent, `${sel} is filled with the accent`);
      }
    });

    await c.check(`${lk.name}: info boxes are wells`, async () => {
      const wellR = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--well-r').trim());
      for (const [name, boxes] of WELLS) {
        await tab(page, name);
        for (const sel of boxes) {
          const b = await look(page, `#settings ${sel}`);
          if (!lk.raised) {
            assert.doesNotMatch(b.shadow, /inset/, `${sel} stays a tinted card`);
            continue;
          }
          assert.match(b.shadow, /inset/, `${sel} is pressed in`);
          assert.strictEqual(b.fill, panel, `${sel} is the popup's colour`);
          assert.strictEqual(b.radius, wellR, `${sel} has a well's corners`);
        }
      }
    });

    await c.check(
      `${lk.name}: the feedback and the maker, and the credit and the licences, share one box only in a raised look`,
      async () => {
        await tab(page, 'about');
        const inner = await Promise.all(
          ['.set-feedback', '.set-maker', '.set-credit', '.set-lic'].map(s => look(page, `#settings ${s}`)),
        );
        for (const b of inner) {
          if (lk.raised) assert.doesNotMatch(b.shadow, /inset/, 'a box inside the shared well is flat');
          else assert.notStrictEqual(b.fill, panel, 'each stands apart as its own tinted card');
        }
      },
    );

    await c.check(`${lk.name}: Mochiboard's credit ends About`, async () => {
      await tab(page, 'about');
      const tops = await page.evaluate(() =>
        ['.set-lic', '.set-credit'].map(
          s => document.querySelector(`#settings ${s}`)?.getBoundingClientRect().top ?? 0,
        ),
      );
      const [lic = 0, credit = 0] = tops;
      if (lk.raised) assert.ok(lic < credit, `the licences (${lic}) sit above the credit (${credit})`);
      else assert.ok(credit < lic, 'the credit stays above the licences');
    });

    await c.check(`${lk.name}: git's setup steps`, async () => {
      await tab(page, 'connections');
      // three steps as src/web/repo/setup.ts writes them, one done and two to do, beside Git and GitHub's own
      const marks = await page.evaluate(() => {
        const at = document.getElementById('gitSetup')?.parentElement;
        if (!at) throw new Error('no Git and GitHub');
        const steps = (['done', 'todo', 'todo'] as const)
          .map(
            st =>
              `<div class="gs-step ${st}"><span class="gs-n">1</span><div class="gs-body"><b>A step</b></div></div>`,
          )
          .join('');
        at.insertAdjacentHTML('beforeend', `<div class="git-setup" id="gsProbe">${steps}</div>`);
        const css = getComputedStyle(document.body),
          paint = (c: string) => window.__paint(c).join();
        return {
          accent: paint(css.getPropertyValue('--accent-text')),
          select: paint(css.getPropertyValue('--select')),
          main: paint(css.getPropertyValue('--pink-deep')),
          soft: paint(css.getPropertyValue('--ink-soft')),
          steps: [...document.querySelectorAll('#gsProbe .gs-n')].map(n => {
            const s = getComputedStyle(n);
            return {
              fill: paint(s.backgroundColor),
              shadow: s.boxShadow,
              ink: paint(s.color),
            };
          }),
        };
      });
      const [done, now, later] = marks.steps;
      assert.ok(done && now && later);
      if (!lk.raised) {
        assert.strictEqual(done.fill, marks.select, "a done step's mark keeps the selection's blue");
        return;
      }
      assert.notStrictEqual(done.fill, marks.select, "a done step's mark is not the selection's blue");
      assert.strictEqual(done.fill, marks.main, "a done step's mark is the accent's fill");
      assert.strictEqual(now.ink, marks.accent, "the step to do now has its number in the accent's text colour");
      assert.notStrictEqual(now.shadow, later.shadow, 'the step to do now is raised out of the panel');
      assert.notStrictEqual(now.shadow, 'none', 'the step to do now is raised out of the panel');
      assert.match(later.shadow, /inset/, 'a step to do later is pressed in');
      assert.strictEqual(later.ink, marks.soft, 'a step to do later is in the soft ink');
    });

    await c.check(`${lk.name}: links are in the accent`, async () => {
      await tab(page, 'about');
      for (const sel of ['#aboutRelease', '#copyDetails']) {
        const ink = await page.evaluate(s => {
          const el = document.querySelector(s);
          if (!el) throw new Error(`no ${s}`);
          const css = getComputedStyle(document.body);
          return {
            link: window.__paint(getComputedStyle(el).color).join(),
            accent: window.__paint(css.getPropertyValue('--accent-text')).join(),
            select: window.__paint(css.getPropertyValue('--select')).join(),
          };
        }, sel);
        assert.notStrictEqual(ink.link, ink.select, `${sel} is not the selection's blue`);
        assert.strictEqual(ink.link, ink.accent, `${sel} is in the accent's text colour`);
      }
    });

    await c.check(`${lk.name}: the Colours tiles`, async () => {
      await tab(page, 'appearance');
      for (const col of ['bg', 'dot', 'panel', 'accent']) {
        const sel = `.col-chip[data-col="${col}"]`,
          b = await look(page, sel),
          parts = await page.locator(`${sel} > i, ${sel} > span`).count();
        assert.strictEqual(parts, 2, `${sel} keeps its colour's dot and its name`);
        if (!lk.raised) {
          assert.strictEqual(b.shadow, 'none', `${sel} stays a flat tile`);
          continue;
        }
        assert.strictEqual(b.fill, panel, `${sel} is the popup's colour`);
        assert.notStrictEqual(b.shadow, 'none', `${sel} is raised`);
        const corners = await page.evaluate(sel => {
          const el = document.querySelector(sel);
          if (!el) throw new Error(`no ${sel}`);
          const probe = document.createElement('i');
          probe.style.borderTopLeftRadius = 'var(--row-r)';
          el.append(probe);
          const row = getComputedStyle(probe).borderTopLeftRadius;
          probe.remove();
          return { radius: getComputedStyle(el).borderTopLeftRadius, row };
        }, sel);
        // it holds a swatch over its name, so it is a rounded square at a row's radius, as its swatch is, not a pill
        assert.strictEqual(corners.radius, corners.row, `${sel} has a row's radius`);
      }
    });
  } finally {
    await l.close();
  }
}
c.done();
