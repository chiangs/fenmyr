// Writes web/themes.css from the theme table in src/web/settings/themes.ts: one block of variables per theme, which is
// the only place the core colours are defined. A theme is applied by the class on <body>, so switching is one class
// change. The table is where a colour is chosen and where the contrast tests and the solver read it; this file is what
// the page reads.
//
//   node tools/themes-css.ts            writes web/themes.css
//   node tools/themes-css.ts --check    fails if the file on disk isn't what the table gives (part of check:fast)
import fs from 'node:fs';
import path from 'node:path';
import { DERIVED } from '../src/web/settings/derived.ts';
import {
  cardVars,
  LABEL_VAR,
  RING,
  RING_OFF,
  SOLID_OFF,
  STRAIGHT_OFF,
  THEMES,
  type Theme,
  themeClass,
} from '../src/web/settings/themes.ts';
import { CSS_VARS } from '../src/web/settings/themeVars.ts';

const FILE = path.resolve(import.meta.dirname, '..', 'web', 'themes.css');

// Default is :root and body.dark. Another theme is a class on <body>, written after them so it wins at the same weight,
// and a dark one also carries .dark so the rest of the stylesheet's dark rules still apply.
function selectorOf(t: Theme) {
  if (!themeClass(t)) return t.mode === 'dark' ? 'body.dark' : ':root';
  return `body.${t.mode === 'dark' ? 'dark.' : ''}${themeClass(t)}`;
}

// A theme that shows its glass solid keeps the surface's whole fill and drops the highlight and the blurs, so the surface
// paints as an opaque panel does and costs no blur.
const SOLID_GLASS = [
  '--vitre-tint: 100%',
  '--vitre-sheen-1: 0%',
  '--vitre-sheen-2: 0%',
  '--vitre-sheen-3: 0%',
  '--vitre-see-1: none',
  '--vitre-see-2: none',
];

// A raised theme's surfaces are opaque, in the panel colour (--panel is the one a person chose, --surface the theme's), lit
// from the top left: --raise-hi and --raise-lo are the light and the shade (derived.ts). style.css reads these three with each
// surface's own look as the fallback. Every other theme sets them to `initial`, so that fallback is what it draws and no
// other theme's block can leak into it.
const RAISED = [
  '--raised-shadow: -8px -8px 18px var(--raise-hi), 9px 10px 22px var(--raise-lo)',
  '--raised-shadow-sm: -3px -3px 7px var(--raise-hi), 4px 4px 9px var(--raise-lo)',
  '--raised-fill: var(--panel, var(--surface))',
];
const NOT_RAISED = ['--raised-shadow: initial', '--raised-shadow-sm: initial', '--raised-fill: initial'];

function blockOf(t: Theme) {
  const lines = Object.entries(CSS_VARS).map(([key, name]) => `  ${name}: ${Reflect.get(t.tokens, key)};`);
  lines.push(`  ${LABEL_VAR}: ${t.labels ? 'block' : 'none'};`);
  // the card's edge, drawn in the border colour inside its frame, and how far a card's tilt is let through (0 sits straight)
  lines.push(`  --card-edge: ${t.outline ? 'inset 0 0 0 1.5px var(--border)' : '0 0 0 0 transparent'};`);
  lines.push('  --straight: 1;');
  // the glass: how much of the surface's own fill shows, the highlight's three stops, and how far the board behind is dimmed;
  // a raised surface is opaque, so it takes the solid glass
  const [sheen1, sheen2, sheen3] = t.glass.sheen,
    raised = t.surface === 'raised';
  lines.push(
    ...(raised
      ? SOLID_GLASS.map(l => `  ${l};`)
      : [
          `  --vitre-tint: ${t.glass.tint}%;`,
          `  --vitre-sheen-1: ${sheen1}%;`,
          `  --vitre-sheen-2: ${sheen2}%;`,
          `  --vitre-sheen-3: ${sheen3}%;`,
        ]),
    `  --vitre-dim: ${t.glass.dim};`,
    ...(raised ? RAISED : NOT_RAISED).map(l => `  ${l};`),
  );
  if (t.barPill) lines.push(`  --m-selbar-pill: ${t.barPill};`);
  for (const [key, card] of Object.entries(t.tokens.cards))
    lines.push(...cardVars(key, card).map(([n, v]) => `  ${n}: ${v};`));
  return `${selectorOf(t)} {\n${lines.join('\n')}\n}`;
}

// The area colours made from the core ones. They sit on <body>, not :root: a variable is worked out where it is
// declared, so on <html> it would use the light core colours whatever theme or mode the page is in.
const derivedBlock = () => {
  const entries = Object.entries(DERIVED),
    light = entries.map(([name, e]) => `  ${name}: ${Array.isArray(e) ? e[0] : e};`).join('\n'),
    // a colour that keeps its old dark value is a constant there, so it can't be a mix
    dark = entries.flatMap(([name, e]) => (Array.isArray(e) ? [`  ${name}: ${e[1]};`] : [])).join('\n');
  return `body {\n${light}\n}\nbody.dark {\n${dark}\n}`;
};

// The thicker focus ring of a theme that asks for one, on every control, over the stylesheet's own `outline: none`, and the
// same weight on a selected card. It is written here, from the table, so no theme is named in style.css.
const ringBlock = () => {
  const on = THEMES.filter(t => t.ring).map(t => `${selectorOf(t)}:not(.${RING_OFF})`);
  const each = (suffix: string) => on.map(selector => `${selector} ${suffix}`).join(',\n');
  return on.length
    ? `${each(':focus-visible')} {\n  outline: ${RING.width} solid var(--select) !important;\n  outline-offset: ${RING.offset} !important;\n}\n${each('.card.sel::after')} {\n  border-width: ${RING.width};\n}`
    : '';
};

// A theme that sits its cards straight sets the tilt's share to 0 unless Settings has turned that off.
const straightBlock = () => {
  const on = THEMES.filter(t => t.straight).map(t => `${selectorOf(t)}:not(.${STRAIGHT_OFF})`);
  return on.length ? `${on.join(',\n')} {\n  --straight: 0;\n}` : '';
};

// A theme that shows its glass solid keeps the surface's whole fill and drops the highlight and the blurs, so the surface
// paints as an opaque panel does and costs no blur, unless Settings has turned Solid panels off.
const solidBlock = () => {
  const on = THEMES.filter(t => t.surface === 'solid').map(t => `${selectorOf(t)}:not(.${SOLID_OFF})`);
  return on.length ? `${on.join(',\n')} {\n${SOLID_GLASS.map(l => `  ${l};`).join('\n')}\n}` : '';
};

// Where transparency is reduced, more contrast is asked for or colours are forced, a raised surface has no soft shadow to
// tell it from the board, so it takes a 1 px edge in the border colour. A glass surface draws it on its own layer, which
// fades with the surface, and a phone's surface, which has no layers, on itself. It is written here, from the table, so no
// theme is named in style.css.
const EDGED = [
  '.row-menu',
  '.cpop',
  '.cover-menu',
  '.find-bar',
  '.set-panel',
  '.capture',
  '.coach-card',
  '.ob-panel',
  '.clash-review',
];
const edgeBlock = () => {
  // a theme's class is on <body> in both its modes, so a light one is told from its dark twin by .dark
  const on = THEMES.filter(t => t.surface === 'raised').map(
      t => `body${t.mode === 'dark' ? '.dark' : ':not(.dark)'}${themeClass(t) ? `.${themeClass(t)}` : ''}`,
    ),
    each = (tail: string) => on.map(selector => `${selector}${tail}`),
    selectors = [
      ...each(':not(.phone) .vitre::after'),
      ...each('.phone .vitre'),
      ...EDGED.flatMap(name => each(` ${name}`)),
    ];
  const rule = `${selectors.join(',\n')} {\n  outline: 1px solid var(--border);\n  outline-offset: -1px;\n}`;
  return on.length
    ? `@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {\n${rule}\n}`
    : '';
};

const themesCss = () => {
  const blocks = [...THEMES.map(blockOf), derivedBlock(), ringBlock(), straightBlock(), solidBlock(), edgeBlock()];
  return `/* Written by tools/themes-css.ts from src/web/settings/themes.ts. Change the table, not this file. */\n${blocks.filter(Boolean).join('\n')}\n`;
};

if (process.argv[2] === '--check') {
  if (!fs.existsSync(FILE) || fs.readFileSync(FILE, 'utf8') !== themesCss()) {
    console.error('web/themes.css is out of date. Run: node tools/themes-css.ts');
    process.exit(1);
  }
  console.log('themes.css matches the theme table');
} else {
  fs.writeFileSync(FILE, themesCss());
  console.log(`wrote ${path.relative(process.cwd(), FILE)}`);
}
