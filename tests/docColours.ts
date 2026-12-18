// The doc viewer's menus take the look's own panel colour, and their words stay readable on it (#623). In each of the six
// looks a doc full of text is opened, its words are selected and "Myra, make this…" is opened. The menu must then paint the
// same fill as the other popups (--float-fill in a raised look, --raised in the others), and every word and number in it must
// meet the look's target over that fill: 4.5:1, or 7:1 in Clear and Lantern. The formatting bar and the selection bubble sit on the doc's glass, so
// tests/glassContrast.ts holds their words to the glass. Every failure is collected and reported once, with the look, the
// element and the numbers.
// Then the paper (#623): in each look, with the page colour on Auto, Light and Dark, the title, the body, soft text, a link,
// code, a quote, a table header and the empty placeholders must meet the same target on the paper. Auto's paper is the
// look's Snow card, Light's is white, and Dark's is the look's own dark surface or ink.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { contrast, hexOf, luminance, type Rgb } from '../src/web/ui/color.ts';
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

type Node = { type: string; text?: string; marks?: Node[]; attrs?: Record<string, unknown>; content?: Node[] };
const T = (text: string, marks?: Node[]): Node => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const P = (kind: string | null, ...content: Node[]): Node => ({
  type: 'paragraph',
  ...(kind ? { attrs: { kind } } : {}),
  content,
});
// one of each thing that takes a colour from the paper
const PAPER_DOC: Node = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [T('A heading')],
    },
    P(
      null,
      T('Plain body words with a '),
      T('link', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
      T(' and some '),
      T('code', [{ type: 'code' }]),
      T('.'),
    ),
    P('lead', T('A lead paragraph, in the soft ink')),
    P('caption', T('A caption, in the soft ink')),
    { type: 'blockquote', content: [P(null, T('A quote'))] },
    { type: 'codeBlock', content: [T('let paper = 1')] },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [P(null, T('Head'))] },
            { type: 'tableHeader', content: [P(null, T('Head'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [P(null, T('Cell'))] },
            { type: 'tableCell', content: [P(null, T('Cell'))] },
          ],
        },
      ],
    },
  ],
};

type Part = { label: string; selector: string; pseudo: string };
const FILLED: Part[] = [
  { label: 'title', selector: '#dvTitle', pseudo: '' },
  { label: 'heading', selector: '.dv-prose h2', pseudo: '' },
  { label: 'body', selector: '.dv-prose p', pseudo: '' },
  { label: 'lead', selector: '.dv-prose p.p-lead', pseudo: '' },
  { label: 'caption', selector: '.dv-prose p.p-caption', pseudo: '' },
  { label: 'link', selector: '.dv-prose a', pseudo: '' },
  { label: 'inline code', selector: '.dv-prose p code', pseudo: '' },
  { label: 'quote', selector: '.dv-prose blockquote p', pseudo: '' },
  { label: 'code block', selector: '.dv-prose pre code', pseudo: '' },
  { label: 'table header', selector: '.dv-prose th p', pseudo: '' },
  { label: 'table cell', selector: '.dv-prose td p', pseudo: '' },
];
const EMPTY: Part[] = [
  { label: 'title placeholder', selector: '#dvTitle', pseudo: '::placeholder' },
  { label: 'body placeholder', selector: '.dv-prose p.is-editor-empty:first-child', pseudo: '::before' },
];

type PaperRead = { classes: string; sheet: Paint; inks: (Ink | { label: string; missing: true })[] };
// Runs in the page: the paper and each part's colour as pixels, with the backgrounds laid between the paper and the part
function readPaper(parts: Part[]): PaperRead {
  const painted = (css: string) => window.__paint(css);
  const sheet = document.querySelector<HTMLElement>('#dvSheet');
  const classes = document.querySelector('#docview')?.className ?? '';
  const inks: PaperRead['inks'] = [];
  for (const { label, selector, pseudo } of parts) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) {
      inks.push({ label, missing: true });
      continue;
    }
    let opacity = Number(getComputedStyle(el, pseudo || null).opacity);
    const layers: Paint[] = [];
    for (let a: Element | null = el; a && a !== sheet; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (a !== el) opacity *= Number(s.opacity);
      const bg = painted(s.backgroundColor);
      if (bg[3] > 0) layers.unshift(bg);
    }
    const [r, g, b, alpha] = painted(getComputedStyle(el, pseudo || null).color);
    inks.push({ label, colour: [r, g, b, alpha * opacity], layers });
  }
  return { classes, sheet: painted(sheet ? getComputedStyle(sheet).backgroundColor : 'transparent'), inks };
}

// what a colour looks like once painted, for a value written in CSS
const probe = (page: Page, css: string) =>
  page.evaluate(value => {
    const el = document.createElement('div');
    el.style.backgroundColor = value;
    document.body.append(el);
    const colour = window.__paint(getComputedStyle(el).backgroundColor);
    el.remove();
    return colour;
  }, css);

const MODES = ['auto', 'light', 'dark'] as const;
type Mode = (typeof MODES)[number];
const chooseMode = async (page: Page, mode: Mode) => {
  await page.locator('#dvPageMode').click();
  await page.locator(`.dp-page[data-page="${mode}"]`).click();
  await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() !== true);
  await still(page);
};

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
      // a raised look fills a popup a step lighter than a panel (--float-fill); the other looks use --raised
      probe.style.backgroundColor = 'rgb(from var(--float-fill, var(--raised)) r g b / 1)';
      document.body.append(probe);
      const colour = window.__paint(getComputedStyle(probe).backgroundColor);
      probe.remove();
      return colour;
    });
    await page.locator('.dv-tools .dt-myra').click();
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
    await still(page);
    const menu = await page.evaluate(readPanel, '.dv-pop');
    assert(menu, `${look.name}: the menu is open`);
    assert(
      menu.inks.some(i => i.label.includes('Myra, make this')),
      `${look.name}: it is Myra's menu that is open`,
    );

    const same = (a: Paint, b: Paint) => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.5);
    for (const panel of [menu]) {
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
          `${look.name}: ${panel.name} paints ${show(panel.fill)}, and the other popups paint ${show(flyout)}`,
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

    // the paper: each page colour on the same doc, then the same with nothing written, so the placeholders show
    const dark = look.settings.theme === 'dark';
    const wanted: Record<Mode, { name: string; paint: Paint }> = {
      auto: { name: "the look's Snow card", paint: await probe(page, 'var(--card-white)') },
      light: { name: 'white', paint: [255, 255, 255, 1] },
      dark: {
        name: dark ? "the look's surface" : "the look's ink",
        paint: await probe(page, dark ? 'var(--surface)' : 'var(--ink)'),
      },
    };
    await page.evaluate(doc => window.__fenmyr.docEditor().commands.setContent(doc), PAPER_DOC);
    await page.waitForSelector('.dv-prose pre code');
    for (const phase of ['written', 'empty'] as const) {
      if (phase === 'empty') {
        await page.evaluate(() => window.__fenmyr.docEditor().commands.clearContent());
        await page.locator('#dvTitle').fill('');
        await page.waitForSelector('.dv-prose p.is-editor-empty');
      }
      const parts = phase === 'written' ? FILLED : EMPTY;
      for (const mode of MODES) {
        await chooseMode(page, mode);
        const seen = await page.evaluate(readPaper, parts);
        const want = wanted[mode];
        const paper = rgbOf(seen.sheet);
        if (phase === 'written') {
          if (!same(seen.sheet, want.paint))
            failed.push(
              `${look.name}, ${mode}: the paper is ${show(seen.sheet)}, and ${want.name} is ${show(want.paint)}`,
            );
          // one class says the paper is dark, and the rules that depend on that read it
          const paperDark = luminance(hexOf(paper)) < 0.18;
          if (seen.classes.split(' ').includes('paper-dark') !== paperDark)
            failed.push(
              `${look.name}, ${mode}: the paper is ${show(seen.sheet)}, and the doc view says ${seen.classes}`,
            );
          // the text cursor is black on a light paper and amber on a dark one, in every look, and stands out on the paper
          const carets = await page.evaluate(() =>
            ['.dv-prose', '#dvTitle'].map((s): [string, Paint] => {
              const el = document.querySelector(s);
              return [s, el ? window.__paint(getComputedStyle(el).caretColor) : [0, 0, 0, 0]];
            }),
          );
          const caretWanted = await probe(page, paperDark ? 'var(--caret-amber)' : 'var(--shade)');
          for (const [where, caret] of carets) {
            const ratio = contrast(hexOf(rgbOf(caret)), hexOf(paper));
            if (!same(caret, caretWanted) || ratio < ICON)
              failed.push(
                `${look.name}, ${mode}: the cursor in ${where} is ${show(caret)} on ${show(seen.sheet)} (${ratio.toFixed(2)}:1), where it should be ${paperDark ? 'amber' : 'black'}, ${show(caretWanted)}`,
              );
          }
          table.push(`${look.name.padEnd(13)} ${mode.padEnd(5)} paper ${show(seen.sheet)}`);
        }
        let worst = Infinity;
        let worstInk = '';
        for (const ink of seen.inks) {
          if ('missing' in ink) {
            failed.push(`${look.name}, ${mode}: nothing on the page matches ${ink.label}`);
            continue;
          }
          const ground = ink.layers.reduce<Rgb>((below, layer) => over(layer, below), paper);
          const ratio = contrast(hexOf(over(ink.colour, ground)), hexOf(ground));
          if (ratio < worst) [worst, worstInk] = [ratio, ink.label];
          if (ratio < look.target)
            failed.push(
              `${look.name}, ${mode}: the ${ink.label} is ${show(ink.colour)} on ${hexOf(ground)}, ${ratio.toFixed(2)}:1 where ${look.target}:1 is the target`,
            );
        }
        table.push(
          `${look.name.padEnd(13)} ${mode.padEnd(5)} ${phase.padEnd(7)} ${String(seen.inks.length).padStart(2)} parts, least ${worst.toFixed(2)}:1 (${worstInk})`,
        );
      }
    }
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
console.log(
  '\nthe doc viewer’s menus take every look’s panel colour, and the words on its paper meet its target in every page colour',
);
