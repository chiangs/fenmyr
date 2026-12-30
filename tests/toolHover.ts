// A tool in the tools panel fills its icon in the theme's accent when the pointer is over it or it has keyboard focus
// (#607): 55%, 85% while pressed, and the tool in hand keeps the 55%. Nothing changes size or moves. The "+" of the
// library's New Project, Folder and Board pills and the Zoom percentage turn the accent text colour in the same way and
// stay readable on their pill. With motion off (body.calm) or reduced motion the fill appears at once, with no fade.
// Polar Night's accent is mint, a Caelestia scheme's can be any colour and the light Cranberry themes' is charcoal, so there
// the fill is Default's amber.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { pixelAt } from './support/glassInks.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { rect, still } from './support/settled.ts';

const HOVER = 0.55;
const PRESS = 0.85;
const TEXT = 4.5;

// fill: the token the fill is painted with, the theme's accent unless named; scheme: a Caelestia scheme to follow
type Look = { name: string; settings: Record<string, unknown>; text?: true; fill?: string; scheme?: string };
const LOOKS: Look[] = [
  // the tests start with motion off; this look turns it on, to see the fade
  { name: 'Default light', settings: { theme: 'light', lightTheme: 'default', motion: true }, text: true },
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' }, text: true },
  { name: 'Duotone', settings: { theme: 'light', lightTheme: 'default', iconStyle: 'duotone' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, text: true },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' }, text: true },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, fill: '--tool-amber' },
  { name: 'Cranberry Cream', settings: { theme: 'light', lightTheme: 'cranberry-cream' }, fill: '--tool-amber' },
  { name: 'Cranberry Jam', settings: { theme: 'light', lightTheme: 'cranberry-jam' }, fill: '--tool-amber' },
  { name: 'Pool light', settings: { theme: 'light', lightTheme: 'pool' }, fill: '--tool-amber' },
  {
    name: 'Caelestia',
    settings: { theme: 'dark', darkTheme: 'default', caelestia: true },
    fill: '--tool-amber',
    scheme: 'dark',
  },
];

// a state folder holding the scheme, as Caelestia writes it
const schemeState = (name: string) => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-toolhover-cae-'));
  fs.mkdirSync(path.join(state, 'caelestia'));
  fs.copyFileSync(
    path.join(import.meta.dirname, 'fixtures/caelestia', `${name}.json`),
    path.join(state, 'caelestia/scheme.json'),
  );
  return state;
};

type Fill = { opacity: number; fill: string; accent: string; animations: number };
type Tool = { id: string; lit: boolean };

const isFill = (v: unknown): v is Fill =>
  typeof v === 'object' &&
  v !== null &&
  'opacity' in v &&
  typeof v.opacity === 'number' &&
  'fill' in v &&
  typeof v.fill === 'string' &&
  'accent' in v &&
  typeof v.accent === 'string' &&
  'animations' in v &&
  typeof v.animations === 'number';

const BUTTON = (id: string) => (id === 'more' ? '#tbMore' : `#tools > [data-add="${id}"]`);
const rgbOf = ([r, g, b]: [number, number, number, number]): Rgb => [r, g, b];
const report: string[] = [];
const low: string[] = [];

for (const look of LOOKS) {
  const env = look.scheme ? { XDG_STATE_HOME: schemeState(look.scheme) } : undefined;
  const l = await launch({ settings: look.settings, env });
  const { page } = l;
  try {
    if (look.scheme) await page.waitForFunction(() => document.body.classList.contains('following-caelestia'));
    await installPaint(page);
    // ··· only shows when tools are tucked, and the panel hides it again whenever it fits; it is drawn the same way, so
    // show it to check it
    await page.addStyleTag({ content: '#tools #tbMore[hidden] { display: flex; }' });
    // an inactive tool (Vault note, with no vault connected) answers the pointer with nothing: tests/vaultTool.ts
    const tools: Tool[] = await page.evaluate(() => {
      return [...document.querySelectorAll<HTMLElement>('#tools > button')]
        .filter(b => b.checkVisibility() && b.getAttribute('aria-disabled') !== 'true')
        .map(b => ({ id: b.id === 'tbMore' ? 'more' : (b.dataset.add ?? ''), lit: b.classList.contains('on') }));
    });
    assert.ok(tools.length >= 10, `${look.name}: the tools panel shows its tools`);
    assert.ok(
      tools.some(t => t.lit),
      `${look.name}: one tool is in hand`,
    );

    const read = async (id: string): Promise<Fill> => {
      const got: unknown = await page.evaluate(sel => {
        const g = document.querySelector(`${sel} .ico-h`);
        if (!g) return null;
        const path = g.querySelector('path');
        return new Promise(done =>
          requestAnimationFrame(() =>
            done({
              opacity: Number(getComputedStyle(g).opacity),
              fill: path ? getComputedStyle(path).fill : '',
              accent: getComputedStyle(document.body).getPropertyValue('--pink-deep').trim(),
              animations: g.getAnimations().length,
            }),
          ),
        );
      }, BUTTON(id));
      if (!isFill(got)) throw new Error(`${look.name}: the ${id} tool has no .ico-h hover fill under its outline`);
      return got;
    };
    const centre = async (id: string) => {
      const r = await rect(page, BUTTON(id));
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    // the board's middle: nothing there is a tool, the panel or a tooltip
    const away = () => page.mouse.move(700, 500);
    const accent = async (css: string) => page.evaluate(c => window.__paint(c), css).then(p => hexOf(rgbOf(p)));
    // the canvas can't read var(), so a token's value is read off the page first
    const token = (name: string) =>
      page.evaluate(n => getComputedStyle(document.body).getPropertyValue(n).trim(), name).then(accent);
    const fillToken = look.fill ?? '--pink-deep';
    const accentHex = await token(fillToken);
    // where the fill is amber, the accent is something else, so the check can tell them apart
    if (look.fill)
      assert.notStrictEqual(await token('--pink-deep'), accentHex, `${look.name}: the accent is not amber`);
    await away();
    await still(page);

    // every tool in Default's two modes, a few and the tool in hand in the looks that only change the paint
    const checked = look.name.startsWith('Default') ? tools : tools.filter((t, i) => t.lit || t.id === 'more' || i < 3);
    const seen: number[] = [];
    for (const t of checked) {
      const label = `${look.name}, ${t.id}`;
      // at rest: nothing, except under the tool in hand
      const rest = await read(t.id);
      assert.strictEqual(rest.opacity, t.lit ? HOVER : 0, `${label}: its fill at rest`);

      const before = [await rect(page, BUTTON(t.id)), await rect(page, `${BUTTON(t.id)} svg`)];
      const at = await centre(t.id);
      await page.mouse.move(at.x, at.y);
      await still(page);
      const over = await read(t.id);
      assert.strictEqual(over.opacity, HOVER, `${label}: hovered, the fill is 55%`);
      assert.strictEqual(await accent(over.fill), accentHex, `${label}: the fill is ${fillToken}, not ${over.fill}`);
      assert.deepStrictEqual(
        [await rect(page, BUTTON(t.id)), await rect(page, `${BUTTON(t.id)} svg`)],
        before,
        `${label}: hovering moves or resizes nothing`,
      );

      await page.mouse.down();
      await still(page);
      const pressed = await read(t.id);
      assert.strictEqual(pressed.opacity, PRESS, `${label}: pressed, the fill deepens to 85%`);
      // leaving before the button comes up means the press is no click, so no tool is picked
      await away();
      await page.mouse.up();
      await still(page);
      assert.strictEqual(
        (await read(t.id)).opacity,
        t.lit ? HOVER : 0,
        `${label}: the fill goes when the pointer does`,
      );
      seen.push(over.opacity, pressed.opacity);

      // keyboard focus fills as hover does. A key first, so that focus() the page makes counts as the keyboard's.
      await page.keyboard.press('Shift');
      const focused = await page.evaluate(sel => {
        const b = document.querySelector<HTMLElement>(sel);
        b?.focus();
        return !!b?.matches(':focus-visible');
      }, BUTTON(t.id));
      assert.ok(focused, `${label}: the test reaches the tool with the keyboard`);
      await still(page);
      assert.strictEqual((await read(t.id)).opacity, HOVER, `${label}: focus-visible fills as hover does`);
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
      await still(page);
    }
    report.push(`${look.name}: hover ${HOVER}, press ${PRESS} on ${checked.length} tools`);

    // the fade: a tool fades in over 180 ms and out over 140 ms, unless motion is off
    const probe = tools.find(t => !t.lit)?.id ?? '';
    const fade = async () => {
      const at = await centre(probe);
      await page.mouse.move(at.x, at.y);
      const got = await read(probe);
      await away();
      return got;
    };
    if (look.name === 'Default light') {
      const mid = await fade();
      assert.ok(mid.animations > 0, 'hovering a tool starts a fade when motion is on');
      await still(page);
      const duration = await page.evaluate(sel => {
        const g = document.querySelector(`${sel} .ico-h`);
        return g ? getComputedStyle(g).transitionDuration : '';
      }, BUTTON(probe));
      assert.strictEqual(duration, '0.14s', 'and it fades out over 140 ms');
      const inDuration = await (async () => {
        const at = await centre(probe);
        await page.mouse.move(at.x, at.y);
        await still(page);
        return page.evaluate(sel => {
          const g = document.querySelector(`${sel} .ico-h`);
          return g ? getComputedStyle(g).transitionDuration : '';
        }, BUTTON(probe));
      })();
      assert.strictEqual(inDuration, '0.18s', 'and in over 180 ms');
      await away();
      await still(page);

      // no motion: with Settings' motion off, or the system's reduced motion, the fill is there at once
      await page.evaluate(() => document.body.classList.add('calm'));
      const calm = await fade();
      assert.deepStrictEqual([calm.opacity, calm.animations], [HOVER, 0], 'with motion off the fill appears at once');
      await page.evaluate(() => document.body.classList.remove('calm'));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await still(page);
      const reduced = await fade();
      assert.deepStrictEqual([reduced.opacity, reduced.animations], [HOVER, 0], 'so does reduced motion');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await still(page);
    }

    // the text buttons: the "+" of each pill and the zoom percentage turn the accent text colour, and stay readable
    if (look.text) {
      const accentText = await token('--accent-text');
      const zoomText = await accent(`color-mix(in oklab, ${accentText} 70%, ${await token('--ink')})`);
      const targets = [
        { name: '+ Project', button: '#newProject', text: '#newProject .plus', rest: 4, want: accentText },
        { name: '+ Folder', button: '#newFolder', text: '#newFolder .plus', rest: 4, want: accentText },
        { name: '+ Board', button: '#newBoard', text: '#newBoard .plus', rest: 4, want: accentText },
        // on its darker hover pill the plain accent text is 3.7:1 in Default light, so it takes a share of the ink
        { name: 'the zoom percentage', button: '#zoom', text: '#zoom', rest: 6, want: zoomText },
      ];
      for (const t of targets) {
        const label = `${look.name}, ${t.name}`;
        const colour = () =>
          page.evaluate(sel => {
            const e = document.querySelector(sel);
            return e ? getComputedStyle(e).color : '';
          }, t.text);
        const was = await colour();
        assert.notStrictEqual(
          await accent(was),
          t.want,
          `${label}: not in the accent colour before the pointer is on it`,
        );
        const box = await rect(page, t.button);
        const before = await rect(page, t.text);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await still(page);
        const now = await colour();
        assert.strictEqual(await accent(now), t.want, `${label}: hovered, its text is the accent text, not ${now}`);
        assert.deepStrictEqual(await rect(page, t.text), before, `${label}: nothing moves`);
        const back = rgbOf(await page.evaluate(c => window.__paint(c), now));
        const pill = await pixelAt(page, box.x + t.rest, box.y + box.height / 2);
        const ratio = contrast(hexOf(back), hexOf(pill));
        report.push(`${look.name}, ${t.name}: ${ratio.toFixed(2)}:1`);
        if (ratio < TEXT) low.push(`${label}: ${ratio.toFixed(2)}:1 on its pill, under ${TEXT}:1`);
        // keyboard focus too
        await away();
        await page.keyboard.press('Shift');
        await page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.focus(), t.button);
        await still(page);
        assert.strictEqual(await accent(await colour()), t.want, `${label}: focus turns it the accent too`);
        await page.evaluate(() =>
          document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null,
        );
        await still(page);
      }
    }
    assert.deepStrictEqual(l.errors, [], `${look.name}: no page errors`);
  } finally {
    await l.close();
  }
}

console.log(report.join('\n'));
assert.deepStrictEqual(low, [], 'the hovered text stays readable on its pill');
console.log('tool hover ok');
