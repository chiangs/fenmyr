// Fenmyr draws the window's dots itself where the window has no title bar: on Linux and on Windows. The html element's
// class says which system it is (web/boot.js), so this switches it and compares what is drawn: Windows gets what Linux
// gets, and a Mac, which has its own buttons, gets no dots. The strip that drags the window differs: tests/windowDrag.ts.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';

const c = checks();
const DRAWN = [
  '.win-ctl',
  '.win-ctl .wc-close',
  '.win-ctl .wc-min',
  '.win-ctl .wc-max',
  '.win-ctl .wc-close svg',
  '.win-only',
  '#side',
  '.tools',
  '#sideR',
];
type System = 'linux' | 'windows' | 'mac';

for (const [look, theme] of [
  ['the raised look', 'default'],
  ['a flat look', 'clear'],
] as const) {
  const l = await launch({ settings: { winButtons: true, theme: 'light', lightTheme: theme } });
  const { page } = l;
  // every computed style and the box of each part, as `system` draws them
  const drawn = async (system: System, buttons = true) => {
    await page.evaluate(
      ([now, on]) => {
        const html = document.documentElement;
        html.classList.remove('linux', 'windows', 'mac');
        html.classList.add(now);
        html.classList.toggle('no-win-buttons', !on);
      },
      [system, buttons] as const,
    );
    await still(page);
    return page.evaluate(
      selectors =>
        selectors.map(selector => {
          const e = document.querySelector(selector);
          if (!e) throw new Error(`nothing is ${selector}`);
          const { x, y, width, height } = e.getBoundingClientRect(),
            css = getComputedStyle(e);
          return {
            selector,
            box: { x, y, width, height },
            // and where the columns start, which a folded one places its panels by
            css: Object.fromEntries(
              [...css, '--tools-t']
                .filter(name => name !== 'app-region') // what the strip leaves to click: tests/windowDrag.ts
                .map(name => [name, css.getPropertyValue(name)]),
            ),
          };
        }),
      DRAWN,
    );
  };
  const display = (parts: Awaited<ReturnType<typeof drawn>>, selector: string) =>
    parts.find(p => p.selector === selector)?.css.display;
  try {
    await c.check(`${look}: Windows draws the dots as Linux does`, async () => {
      const linux = await drawn('linux');
      assert.strictEqual(display(linux, '.win-ctl'), 'flex', 'Linux draws the dots');
      assert.strictEqual(display(linux, '.win-only'), 'flex', 'and lists Window buttons in Settings');
      assert.deepStrictEqual(await drawn('windows'), linux);
    });
    await c.check(`${look}: and under the pointer`, async () => {
      await drawn('linux');
      const { x, y, width, height } = await rect(page, '.win-ctl .wc-close');
      await page.mouse.move(x + width / 2, y + height / 2);
      const linux = await drawn('linux');
      assert.strictEqual(linux.find(p => p.selector.endsWith('svg'))?.css.opacity, '1', 'Linux shows the signs');
      assert.deepStrictEqual(await drawn('windows'), linux);
    });
    await c.check(`${look}: with Window buttons off, the dots go and the columns move up, on both`, async () => {
      const linux = await drawn('linux', false);
      assert.strictEqual(display(linux, '.win-ctl'), 'none');
      assert.deepStrictEqual(await drawn('windows', false), linux);
    });
    await c.check(`${look}: in the phone layout the board's name sits beside the dots`, async () => {
      await page.setViewportSize({ width: 640, height: 800 });
      await page.waitForFunction(() => document.body.classList.contains('phone'));
      for (const system of ['linux', 'windows'] as const) {
        await drawn(system);
        const dots = await rect(page, '.win-ctl'),
          bar = await rect(page, '.top');
        assert.ok(bar.x >= dots.x + dots.width, `${system}: the bar starts at ${bar.x}, under the dots`);
        await drawn(system, false);
        assert.strictEqual((await rect(page, '.top')).x, 14, `${system}: with no dots it has the whole width`);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForFunction(() => !document.body.classList.contains('phone'));
    });
    await c.check(`${look}: a Mac keeps its strip and gets no dots`, async () => {
      const mac = await drawn('mac');
      assert.strictEqual(display(mac, '.win-ctl'), 'none');
      assert.strictEqual(display(mac, '.win-only'), 'none');
      const { x, width } = await rect(page, '.win-drag');
      assert.deepStrictEqual([x, width], [76, 156]);
    });
  } finally {
    await l.close();
  }
}
c.done();
