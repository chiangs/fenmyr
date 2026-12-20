// A control on the selection bar is still readable while the pointer is on it. Hovering gives a control its own
// background, and a hover that paints white under light ink (or ink under a dark fill) hides the icon: it broke B I U S in
// every dark look when the bar took the glass's ink (#605). For a selected note, shape and wireframe screen, in Default
// light and dark, Polar Night, Clear, Lantern and dark with Follow Caelestia, each visible control is hovered, and the ink
// of its icons (3:1) and its words (4.5:1) is held against what is behind them: the control's own hovered background and
// those of the pills around it (a segmented control's chosen option on the group's pill), on the bar's opaque fill
// (--vitre-fill), as the glass tints it. A popover that is shut
// is not drawn, so it is not here, and a control with no pointer to hover (disabled) is left out.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright';
import { contrast } from '../src/web/ui/color.ts';
import { launch } from './support/launch.ts';
import { installPaint } from './support/paint.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  shape = { id: 's', type: 'shape', x: 300, y: 0, w: 160, h: 160, r: 0, shape: 'circle', fill: 'blue', text: 'Shape' },
  screen = { id: 'f', type: 'screen', x: 600, y: 0, w: 393, h: 852, device: 'iPhone', radius: 44, name: 'Pay' },
  board = { id: 'b', name: 'B', cards: [note, shape, screen], links: [], tray: [], view: { x: 100, y: 100, z: 0.6 } };
const SELECTED = [
  ['note', note.id],
  ['shape', shape.id],
  ['screen', screen.id],
] as const;

// a Caelestia scheme on disk, where the host reads it (tests/fixtures/caelestia is the one tests/caelestia.ts reads)
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-selbar-hover-'));
fs.mkdirSync(path.join(state, 'caelestia'));
fs.copyFileSync(
  path.join(import.meta.dirname, 'fixtures/caelestia/dark.json'),
  path.join(state, 'caelestia/scheme.json'),
);

type Look = { name: string; settings: Record<string, unknown>; env?: Record<string, string> };
const LOOKS: Look[] = [
  { name: 'Default light', settings: { theme: 'light' } },
  { name: 'Default dark', settings: { theme: 'dark' } },
  { name: 'Polar Night', settings: { theme: 'dark', darkTheme: 'polar-night' } },
  { name: 'Clear', settings: { theme: 'light', lightTheme: 'clear' } },
  { name: 'Lantern', settings: { theme: 'dark', darkTheme: 'lantern' } },
  { name: 'dark with Follow Caelestia', settings: { theme: 'dark', caelestia: true }, env: { XDG_STATE_HOME: state } },
];

const ICON = 3;
const TEXT = 4.5;
type Seen = { control: string; ink: { kind: 'icon' | 'text'; hex: string }[]; bg: string };

// Runs in the page, for the control the pointer is on: the colour of each icon and each run of words in it, and what
// they sit on, as pixels (window.__paint) so a colour-mix() or rgb(from …) reads like any other.
const read = (control: Locator): Promise<Seen> =>
  control.evaluate(el => {
    if (!el.matches(':hover')) throw new Error('the pointer is not on the control');
    const bar = el.closest('#selbar');
    if (!bar) throw new Error('not in the selection bar');
    type Px = [number, number, number, number];
    const over = ([r, g, b, a]: Px, [ur, ug, ub]: Px): Px => [
      r * a + ur * (1 - a),
      g * a + ug * (1 - a),
      b * a + ub * (1 - a),
      1,
    ];
    const hex = ([r, g, b]: Px) => `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
    // the bar's own tint at full strength: what the glass lays over the board
    const probe = document.createElement('i');
    bar.append(probe);
    probe.style.backgroundColor = 'rgb(from var(--vitre-fill) r g b / 1)';
    let bg = window.__paint(getComputedStyle(probe).backgroundColor);
    probe.remove();
    const chain: Element[] = [];
    for (let n: Element | null = el; n && n !== bar.parentElement; n = n.parentElement) chain.unshift(n);
    for (const n of chain) {
      bg = over(window.__paint(getComputedStyle(n).backgroundColor), bg);
      // a segmented control's chosen option sits on the group's pill, its ::before, drawn between the two
      if (n.matches('.seg') && el.matches('.seg > .on'))
        bg = over(window.__paint(getComputedStyle(n, '::before').backgroundColor), bg);
    }
    const ink: { kind: 'icon' | 'text'; hex: string }[] = [];
    for (const n of [el, ...el.querySelectorAll('*')]) {
      if (!n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const words = [...n.childNodes].some(c => c.nodeType === Node.TEXT_NODE && c.textContent?.trim());
      const kind = n instanceof SVGSVGElement ? 'icon' : words ? 'text' : null;
      if (!kind) continue;
      ink.push({ kind, hex: hex(over(window.__paint(getComputedStyle(n).color), bg)) });
    }
    const name = el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('data-sb') || el.className;
    return { control: name, ink, bg: hex(bg) };
  });

const failures: string[] = [];
for (const look of LOOKS) {
  const app = await launch({ boards: [board], open: 'b', settings: look.settings, env: look.env });
  try {
    const { page } = app;
    await installPaint(page);
    if (look.name.includes('Caelestia'))
      assert.ok(
        await page.evaluate(() => document.body.classList.contains('following-caelestia')),
        `${look.name}: the app follows the scheme`,
      );
    for (const [kind, id] of SELECTED) {
      await page.evaluate(id => window.__fenmyr.selectOnly([id]), id);
      await still(page);
      const controls = page.locator('#selbar button:visible:not(:disabled)');
      const count = await controls.count();
      assert.ok(count >= 3, `${look.name}, ${kind}: the bar has controls to hover (${count})`);
      for (let i = 0; i < count; i++) {
        const control = controls.nth(i);
        await control.hover();
        await still(page);
        const seen = await read(control);
        assert.ok(seen.ink.length > 0, `${look.name}, ${kind}: "${seen.control}" shows an icon or words`);
        for (const { kind: what, hex } of seen.ink) {
          const got = contrast(hex, seen.bg),
            need = what === 'icon' ? ICON : TEXT;
          if (got < need)
            failures.push(
              `${look.name}, ${kind}: the ${what} of "${seen.control}" is ${hex} on ${seen.bg} while hovered, ${got.toFixed(2)}:1 (needs ${need}:1)`,
            );
        }
      }
    }
  } finally {
    await app.close();
  }
}
fs.rmSync(state, { recursive: true, force: true });
assert.deepStrictEqual([...new Set(failures)], [], 'every hovered control on the selection bar is readable');
console.log(`selection bar hover: ${LOOKS.length} looks, ${SELECTED.length} selections each, all readable`);
