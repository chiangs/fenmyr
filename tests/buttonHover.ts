// Every visible button stays readable and shows a hover, in every look (#632). It walks the scenes of
// tools/dark-scenes.ts once, switches through the six looks inside each, and for each button it has not met in that look
// reads its fill and label at rest, forces :hover on it alone with the debugger, and reads them again. Two rules:
//   readable: the hovered label against the hovered fill holds the look's target (4.5, or 7 in Clear and Lantern), and 3
//     for a button of a picture alone;
//   visible: the fill, or the label, changes by 1.15:1 or more (the ratio tests/updateHover.ts asks of the update bar).
// What fails today is in KNOWN (tests/support/buttonHoverKnown.ts), so this lands green; a part that moves a group of
// buttons onto shared colours must take its entries out, and an entry that no longer fails fails the test.
//   FENMYR_HOVER_REPORT=file.json  writes every button's readings, for working out what an entry should say
import assert from 'node:assert';
import fs from 'node:fs';
import type { Page } from 'playwright';
import { apart, contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { sweepBoard } from '../tools/dark-board.ts';
import { prepare } from '../tools/dark-look.ts';
import { SCENES } from '../tools/dark-scenes.ts';
import { KNOWN, type Rule } from './support/buttonHoverKnown.ts';
import { checks } from './support/checks.ts';
import { type Button, installHoverProbe, type Paint } from './support/hoverProbe.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';

type Look = { name: string; mode: 'light' | 'dark'; theme: string; target: number };
const LOOKS: Look[] = [
  { name: 'Default light', mode: 'light', theme: 'default', target: 4.5 },
  { name: 'Default dark', mode: 'dark', theme: 'default', target: 4.5 },
  { name: 'Midsummer', mode: 'light', theme: 'midsummer', target: 4.5 },
  { name: 'Polar Night', mode: 'dark', theme: 'polar-night', target: 4.5 },
  { name: 'Clear', mode: 'light', theme: 'clear', target: 7 },
  { name: 'Lantern', mode: 'dark', theme: 'lantern', target: 7 },
];
// how far the hovered fill (or label) must be from the resting one, as a contrast ratio between the two, to read as a change
const CHANGE = 1.15;
// the distance in OKLab below which two colours read as one (src/web/ui/color.ts apart)
const SAME = 0.02;
// a button with no words, only a picture, is held to the contrast WCAG asks of a graphic
const ICON = 3;

type Failure = { key: string; rule: Rule; detail: string };
type Row = { look: string; key: string; kind: Button['kind']; rest: Paint; hover: Paint };

const ratio = (a: Rgb, b: Rgb) => contrast(hexOf(a), hexOf(b));

// a hover shows when the fill or the label moves by CHANGE as a contrast ratio or by SAME as a distance in OKLab (the
// ratio alone misses a pale wash on a pale ground: 1.07:1 between two creams is a clear tint), or when a border, a
// shadow, an outline, a filter, a transform, a gradient, an underline or the picture's own colours differ
const shows = (rest: Paint, hover: Paint) =>
  Math.max(ratio(rest.fill, hover.fill), ratio(rest.ink, hover.ink)) >= CHANGE ||
  Math.max(
    apart(hexOf(rest.fill), hexOf(hover.fill), 'typical'),
    apart(hexOf(rest.ink), hexOf(hover.ink), 'typical'),
  ) >= SAME ||
  rest.border !== hover.border ||
  rest.shadow !== hover.shadow ||
  rest.other !== hover.other;

function judge(look: Look, b: Button, hover: Paint): Failure[] {
  const out: Failure[] = [];
  const need = b.kind === 'text' ? look.target : b.kind === 'icon' ? ICON : 0;
  const read = ratio(hover.ink, hover.fill);
  if (need && read < need)
    out.push({
      key: b.key,
      rule: 'readable',
      detail: `hovered label ${hexOf(hover.ink)} on ${hexOf(hover.fill)} is ${read.toFixed(2)}:1, needs ${need}:1`,
    });
  if (!shows(b.rest, hover)) out.push({ key: b.key, rule: 'change', detail: 'hover changes nothing that shows' });
  return out;
}

// the theme's own controls, clicked as a person would, so a change goes the way Settings sends it (el.click() works with
// Settings closed)
const setLook = async (page: Page, look: Look) => {
  await page.evaluate(({ mode, theme }) => {
    document.querySelector<HTMLElement>(`[data-seg="theme"] [data-v="${mode}"]`)?.click();
    document.querySelector<HTMLElement>(`#theme${mode === 'dark' ? 'Dark' : 'Light'} [data-v="${theme}"]`)?.click();
  }, look);
  await still(page);
};

// a strip or a menu that draws a timer after the scene's last step would be met in this scene on one run and in the next on
// another, and its key names the scene: so the buttons shown must be the same for several frames in a row
const drawn = async (page: Page) => {
  for (let tries = 0; tries < 20; tries++) {
    await quiet(page);
    const before = await page.evaluate(() => window.__hover.shown());
    await page.evaluate(
      () =>
        new Promise<void>(done => {
          let n = 6;
          const tick = () => (--n > 0 ? requestAnimationFrame(tick) : done());
          requestAnimationFrame(tick);
        }),
    );
    if (before === (await page.evaluate(() => window.__hover.shown()))) return;
  }
  throw new Error('the buttons on the page keep changing');
};

const board = sweepBoard();
const l = await launch({
  boards: [board],
  open: board.id,
  settings: { theme: 'light', lightTheme: 'default' },
});
const { page } = l;
// where each look has met each button already, so it is hovered once, in the first scene that shows it
const met = new Map<string, Set<string>>(LOOKS.map(k => [k.name, new Set()]));
const failures = new Map<string, Failure[]>(LOOKS.map(k => [k.name, []]));
const rows: Row[] = [];
try {
  await prepare(page);
  await installHoverProbe(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');

  const sweep = async (look: Look, scene: string) => {
    const seen = met.get(look.name) ?? new Set();
    const buttons = await page.evaluate(({ name, skip }) => window.__hover.collect(name, skip), {
      name: scene,
      skip: [...seen],
    });
    if (!buttons.length) return 0;
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-hv]' });
    assert.strictEqual(nodeIds.length, buttons.length, `${scene}: the page marked ${buttons.length} buttons`);
    // every button at once: no rule of the stylesheet reads one button's hover to style another (checked against one at a
    // time, over every button of every look), and a call to the page for each is most of the test's time
    const ids = buttons.map((_, n) => nodeIds[n] ?? 0);
    for (const nodeId of ids) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    const hovers = await page.evaluate(
      list => list.map(i => window.__hover.read(i)),
      buttons.map(b => b.i),
    );
    // switching the style agent off drops every forced state at once, where clearing one by one is a call each
    await cdp.send('CSS.disable');
    await cdp.send('CSS.enable');
    for (const [n, b] of buttons.entries()) {
      const hover = hovers[n];
      assert.ok(hover);
      seen.add(b.id);
      failures.get(look.name)?.push(...judge(look, b, hover));
      rows.push({ look: look.name, key: b.key, kind: b.kind, rest: b.rest, hover });
    }
    return buttons.length;
  };

  const start = LOOKS[0];
  assert.ok(start);
  let now: Look = start;
  for (const scene of SCENES) {
    const view = await page.evaluate(() => ({ ...window.__fenmyr.view }));
    await scene.run(page);
    await drawn(page);
    // the buttons a scene adds are the same in every look, so a scene that adds none in the look the page is in is not
    // switched through the others
    const [first, ...others] = [now, ...LOOKS.filter(k => k !== now)];
    assert.ok(first);
    if ((await sweep(first, scene.name)) > 0)
      for (const look of others) {
        await setLook(page, look);
        now = look;
        await sweep(look, scene.name);
      }
    if (scene.done) await scene.done(page);
    // the phone layout fits the board to its narrow window, and leaving it does not fit it back: the next scene's card
    // would sit under the side panel
    await page.evaluate(v => {
      Object.assign(window.__fenmyr.view, v);
      window.__fenmyr.applyView();
    }, view);
    await quiet(page);
  }
  assert.deepStrictEqual(l.errors, [], 'no page errors');
} finally {
  await l.close();
}

const report = process.env.FENMYR_HOVER_REPORT;
if (report) fs.writeFileSync(report, `${JSON.stringify(rows, null, 1)}\n`);

const c = checks();
for (const look of LOOKS) {
  await c.check(look.name, () => {
    const found = failures.get(look.name) ?? [];
    const here = new Set(rows.filter(r => r.look === look.name).map(r => r.key));
    const mine = KNOWN.filter(k => k.looks === 'all' || k.looks.includes(look.name));
    const unexpected = found.filter(f => !mine.some(k => k.key === f.key && k.rule === f.rule));
    const stale = mine.filter(k => !found.some(f => f.key === k.key && f.rule === k.rule));
    const lines = [
      ...unexpected.map(f => `${f.key}: ${f.rule}: ${f.detail}`),
      ...stale.map(k =>
        here.has(k.key)
          ? `now passes (${k.rule}), remove it from KNOWN: ${k.key}`
          : `no scene shows it, remove it from KNOWN: ${k.key}`,
      ),
    ];
    assert.deepStrictEqual(lines, [], `${look.name}: ${lines.length} of ${here.size} buttons\n${lines.join('\n')}`);
  });
}
console.log(
  LOOKS.map(
    k => `${k.name}: ${rows.filter(r => r.look === k.name).length} buttons, ${failures.get(k.name)?.length} failures`,
  ).join('\n'),
);
c.done();
console.log('BUTTON HOVER OK');
