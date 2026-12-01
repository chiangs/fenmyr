// The doc viewer's bars, selection bubble and menus take the look's own panel colour, and their words stay readable on it
// (#623). In each of the six looks a doc full of text is opened, its words are selected and "Myra, make this…" is opened.
// The toolbar, the bubble and the menu must then paint the same fill as the toolbar's flyouts (--m-shapepick-bg), and every
// word and number in them must meet the look's target over that fill: 4.5:1, or 7:1 in Clear and Lantern. Every failure
// is collected and reported once, with the look, the element and the numbers.
import assert from 'node:assert';
import { contrast, hexOf, type Rgb } from '../src/web/ui/color.ts';
import { longDocBoard } from './fixtures/boards.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

// an icon is not text, so it has the 3:1 that WCAG asks of one
const ICON = 3;

type Look = { name: string; settings: Record<string, unknown>; target: number };
// Clear and Lantern keep their default settings, which show their panels solid
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light', lightTheme: 'default' }, target: 4.5 },
  { name: 'Default dark', settings: { theme: 'dark', darkTheme: 'default' }, target: 4.5 },
  { name: 'Midsummer', settings: { theme: 'light', lightTheme: 'midsummer' }, target: 4.5 },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' }, target: 4.5 },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' }, target: 7 },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' }, target: 7 },
];

const board = longDocBoard();

type Paint = [number, number, number, number];
// one word or number a panel shows: the colour it is drawn in, and the backgrounds laid between the panel and it
type Ink = { label: string; colour: Paint; layers: Paint[] };
type Panel = { name: string; fill: Paint; inks: Ink[] };

// Runs in the page: what one panel paints and every word in it, each as the pixel the compositor would draw
function readPanel(selector: string): Panel | null {
  const root = document.querySelector<HTMLElement>(selector);
  if (!root?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
  const painted = (css: string) => window.__paint(css);
  const names = (e: Element) => `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}`;
  const inks: Ink[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    if (el instanceof HTMLButtonElement && el.disabled) continue;
    const own = [...el.childNodes].map(n => (n.nodeType === Node.TEXT_NODE ? (n.textContent ?? '') : '')).join('');
    const words = el instanceof HTMLInputElement ? el.value : own.trim();
    if (!words.trim()) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    // an element's opacity, and its ancestors' up to the panel, dims its ink
    let opacity = 1;
    const layers: Paint[] = [];
    for (let a: Element | null = el; a && a !== root; a = a.parentElement) {
      const s = getComputedStyle(a);
      opacity *= Number(s.opacity);
      const bg = painted(s.backgroundColor);
      if (bg[3] > 0) layers.unshift(bg);
    }
    const [r, g, b, alpha] = painted(getComputedStyle(el).color);
    const chain = names(el.parentElement ?? el);
    inks.push({
      label: `${chain} > ${names(el)} “${words.trim().slice(0, 24)}”`,
      colour: [r, g, b, alpha * opacity],
      layers,
    });
  }
  return { name: names(root), fill: painted(getComputedStyle(root).backgroundColor), inks };
}

const over = (top: Paint, below: Rgb): Rgb => {
  const [r, g, b, a] = top;
  return [r * a + below[0] * (1 - a), g * a + below[1] * (1 - a), b * a + below[2] * (1 - a)];
};
const rgbOf = ([r, g, b]: Paint): Rgb => [r, g, b];
const show = (c: Paint) => (c[3] === 1 ? hexOf(rgbOf(c)) : `${hexOf(rgbOf(c))} at ${c[3].toFixed(2)}`);

const failed: string[] = [];
const table: string[] = [];

for (const look of LOOKS) {
  const l = await launch({ boards: [board], open: board.id, settings: look.settings });
  const { page } = l;
  try {
    await installPaint(page);
    // on its icon, away from its title, which a double-click would edit
    await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
    await page.waitForSelector('.dv-prose p');
    await still(page);
    await page.locator('.dv-prose p').first().click();
    await page.keyboard.press('Control+a');
    await page.waitForFunction(() => document.querySelector('.dv-bubble')?.checkVisibility() === true);
    await still(page);

    const flyout = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = 'rgb(from var(--m-shapepick-bg) r g b / 1)';
      document.body.append(probe);
      const colour = window.__paint(getComputedStyle(probe).backgroundColor);
      probe.remove();
      return colour;
    });
    const bar = await page.evaluate(readPanel, '.dv-tools');
    const bubble = await page.evaluate(readPanel, '.dv-bubble');
    await page.locator('.dv-tools .dt-myra').click();
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
    await still(page);
    const menu = await page.evaluate(readPanel, '.dv-pop');
    assert(bar && bubble && menu, `${look.name}: the toolbar, the bubble and the menu are all open`);
    assert(
      menu.inks.some(i => i.label.includes('Myra, make this')),
      `${look.name}: it is Myra's menu that is open`,
    );

    const same = (a: Paint, b: Paint) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.5);
    for (const panel of [bar, bubble, menu]) {
      let worst = Infinity;
      let worstInk = '';
      for (const ink of panel.inks) {
        const ground = ink.layers.reduce<Rgb>((below, layer) => over(layer, below), rgbOf(panel.fill));
        const ratio = contrast(hexOf(over(ink.colour, ground)), hexOf(ground));
        if (ratio < worst) [worst, worstInk] = [ratio, ink.label];
        if (ratio < look.target)
          failed.push(
            `${look.name}: ${ink.label} is ${show(ink.colour)} on ${hexOf(ground)}, ${ratio.toFixed(2)}:1 where ${look.target}:1 is the target`,
          );
      }
      if (!same(panel.fill, flyout))
        failed.push(
          `${look.name}: ${panel.name} paints ${show(panel.fill)}, and the toolbar's flyouts paint ${show(flyout)}`,
        );
      table.push(
        `${look.name.padEnd(13)} ${panel.name.padEnd(24)} fill ${show(panel.fill)} flyouts ${show(flyout)} ${String(panel.inks.length).padStart(2)} words, least ${worst.toFixed(2)}:1 (${worstInk})`,
      );
    }

    // the page-mode button on a dark page is a dark pill, and its icon must show on it in every look
    await page.locator('#dvPageMode').click();
    await page.locator('.dp-page[data-page="dark"]').click();
    await still(page);
    const pageButton = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('#dvPageMode') ?? document.body);
      return { fill: window.__paint(s.backgroundColor), icon: window.__paint(s.color) };
    });
    const iconRatio = contrast(hexOf(over(pageButton.icon, rgbOf(pageButton.fill))), hexOf(rgbOf(pageButton.fill)));
    if (iconRatio < ICON)
      failed.push(
        `${look.name}: the page button's icon is ${show(pageButton.icon)} on ${show(pageButton.fill)}, ${iconRatio.toFixed(2)}:1 where ${ICON}:1 is the target`,
      );
    table.push(
      `${look.name.padEnd(13)} the page button on a dark page   fill ${show(pageButton.fill)} icon ${show(pageButton.icon)} ${iconRatio.toFixed(2)}:1`,
    );
    assert.deepStrictEqual(l.errors, [], `${look.name}: the page reported errors`);
  } finally {
    await l.close();
  }
}

console.log(table.join('\n'));
if (failed.length) {
  console.log(`\n${failed.length} problems:\n${failed.join('\n')}`);
  process.exit(1);
}
console.log('\nthe doc viewer’s bars, bubble and menu take every look’s panel colour, and their words meet its target');
