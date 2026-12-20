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
  GLASS_ON,
  LABEL_VAR,
  RING,
  RING_OFF,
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

// A panel's shadow, then a chip's: the light, a tight edge of it, the shade close in and its wide soft layer, and the faint bevel on
// the inside. Each is fitted to a reference's profile, and tests/shadowRoom.ts holds the room the columns keep to the widest reach.
const PANEL_SHADOW = [
  '-10px -10px 16px var(--lift-hi)',
  '-1px -1px 3px var(--lift-hi)',
  '1px 1px 6px var(--lift-lo)',
  '8px 8px 21px var(--lift-lo-soft)',
  'inset 1px 1px 1px var(--lift-rim)',
];
// What rests at the window's edges, in the well (the column widgets, the toolbar and its pickers, the selection, find and drawing
// bars), draws the panel's shade and its bevel without its light, so no glow spreads over the cards a pointer moves to under it;
// the raised controls inside them keep theirs
const REST_SHADOW = PANEL_SHADOW.filter(l => !l.includes('--lift-hi'));
// A chip's light reaches no further than its shade, so a small round button sits in the middle of its own glow
const CHIP_SHADOW = [
  '-2px -2px 3px var(--lift-hi)',
  '-1px -1px 1px var(--lift-hi)',
  '2px 2px 5px var(--lift-lo)',
  'inset 1px 1px 1px var(--chip-rim)',
];
// A round handle that moves along a track (a switch's knob, a slider's thumb) keeps a chip's shade and none of its light: the
// track it sits in is its own colour, so a light at the top left only bleeds into it, and the shade alone draws the disc.
const KNOB_SHADOW = ['2px 2px 5px var(--lift-lo)'];
// A surface that opens on top of other raised surfaces (a menu, Settings, a dialog, a popover) draws the shade alone, a little
// further down than across and wider, so it throws no light over the panel or the card under it. tests/floatRules.ts holds which
// surfaces rest on the board and may draw PANEL_SHADOW, and tests/floatPopups.ts that the popups draw this.
const FLOAT_SHADOW = ['2px 3px 8px var(--lift-lo)', '10px 16px 36px var(--lift-lo-soft)'];
// ...and is filled one step lighter than the panel under it (0.025 of OKLCH lightness), so it reads as above it in both modes. What
// rests on it is a step lighter with it: its chips, rows and wells and a chosen control, so each is as far from the popup as it
// is from a panel. The quiet hover (--blush) is not moved: it is a tint of the panel with the accent in it, so on a lighter
// popup it stands further from the fill in a light look and, in a dark one, still well clear of it. The floating rule that
// follows puts the lighter ones in place of the originals inside every popup, which is why each is a token of its own: a token
// that reads another is worked out where it is declared, not where it is used.
const lighter = (token: string) => `oklch(from var(--${token}) calc(l + .025) c h)`;
const FLOAT = [
  `--float-shadow: ${FLOAT_SHADOW.join(', ')}`,
  `--float-fill: ${lighter('raised-fill')}`,
  `--float-surface-2: ${lighter('surface-2')}`,
  `--float-inset: ${lighter('inset')}`,
  '--float-lit-hover: color-mix(in oklab, var(--float-fill) 60%, var(--lit-away))',
];

// A raised theme's surfaces are opaque, in the panel colour (--panel is the one a person chose, --surface the theme's), lit
// from the top left: --lift-hi and --lift-lo are the light and the shade (derived.ts). style.css reads the shadows with each
// surface's own look as the fallback. Every other theme sets them to `initial`, so that fallback is what it draws and no
// other theme's block can leak into it.
// A control that sinks into the panel (a switch's track, a slider's, a tab bar's) takes --inset-shadow, a gentler light and shade
// (--sink-hi and --sink-lo, derived.ts) turned inwards over a wash of the shade, and one that shows a state fills with --accent-fill: the accent, then its
// own shade that holds 3:1 on the panel (--accent-mark, derive.ts), so the state is never told by raised against pressed alone.
// A main action (and a chosen control that has to stand out) fills from the accent's glow, the accent mixed toward white as far as
// its label allows (--accent-glow, derive.ts), to the accent, and lifts on a shade of the accent's own colour (--accent-shadow,
// derivedModes.ts), with the label in --on-accent. Its hover darkens both ends by --accent-dim, the share of black the label still
// reads through (derive.ts). A chosen control among quiet ones is a raised piece in the panel's colour (derived.ts
// takes --lit-bg from --raised-fill), and under the pointer it moves toward --lit-away, away from its accent-coloured label.
// The roles read these through derived.ts, which keeps today's colours for the fallback.
// The raised look's shapes: one corner, and a radius for each thing that is nested in another. A well is a panel's colour pressed in
// with its rows in it, so a row's corner is the well's minus the well's padding, the way the segmented control's pill is, and a menu's
// is the row's plus the menu's own padding. A cell in a grid is a tile, with a radius of its own, anything of one line, and a circle, is fully
// round, and panels stacked in a column are one gap apart. DESIGN.md's Raised patterns table says which surface takes which, and
// tests/softPatterns.ts holds them.
const SHAPES = [
  '--corner: round',
  '--r-full: 999px',
  '--panel-r: 36px',
  '--menu-r: 22px',
  '--well-r: 28px',
  '--well-pad: 12px',
  '--row-r: calc(var(--well-r) - var(--well-pad))',
  '--cell-r: 12px',
  '--panel-gap: 18px',
  // the window is a well: a rim of the board's own colour this wide runs round it, and what rests at the window's edges (the
  // columns, the toolbar, the title, the hints, her pill) moves in by --frame-in so it rests inside the well, not on the rim
  '--frame: 10px',
  '--frame-in: 8px',
];
// The raised look's scrollbar is one pattern for everything that scrolls (DESIGN.md's Raised patterns): a thin pill in a gutter as wide
// as a well's padding, with no arrows and no track. The thumb is the soft ink at three strengths, faint at rest, clearer under the
// pointer and strongest while it is dragged, the last two holding 3:1 on the panel. The two choices the look leaves open are one token
// each: hidden until pointed at is `--scroll-thumb: transparent`, and the accent is `--scroll-ink: var(--accent-text)`. The track stops
// `--scroll-end` short of each end, and a container with a curve of its own to clear says so on its own track (style.css).
const SCROLL = [
  '--scroll-w: var(--well-pad)',
  '--scroll-pill: 4px',
  '--scroll-ink: var(--ink)',
  '--scroll-thumb: color-mix(in oklab, var(--scroll-ink) 30%, transparent)',
  '--scroll-thumb-hover: color-mix(in oklab, var(--scroll-ink) 60%, transparent)',
  '--scroll-thumb-drag: color-mix(in oklab, var(--scroll-ink) 80%, transparent)',
  '--scroll-end: 12px',
];
const RAISED = [
  ...SHAPES,
  ...SCROLL,
  `--raised-shadow: ${PANEL_SHADOW.join(', ')}`,
  `--rest-shadow: ${REST_SHADOW.join(', ')}`,
  `--raised-shadow-sm: ${CHIP_SHADOW.join(', ')}`,
  `--knob-shadow: ${KNOB_SHADOW.join(', ')}`,
  ...FLOAT,
  '--raised-fill: var(--panel, var(--surface))',
  '--inset-shadow: inset 3px 3px 3px var(--sink-lo), inset 5px 5px 7px var(--sink-lo), inset -3px -3px 6px var(--sink-hi), inset 0 0 0 999px var(--sink-wash)',
  '--accent-fill: linear-gradient(135deg, var(--pink-deep), var(--accent-mark))',
  '--action-fill: linear-gradient(135deg, var(--accent-glow), var(--pink-deep)) var(--pink-deep)',
  '--action-hover-fill: linear-gradient(135deg, color-mix(in oklab, var(--accent-glow), var(--shade) var(--accent-dim)), color-mix(in oklab, var(--pink-deep), var(--shade) var(--accent-dim))) color-mix(in oklab, var(--pink-deep), var(--shade) var(--accent-dim))',
  '--action-lift: -4px -4px 6px var(--lift-hi), -1px -1px 2px var(--lift-hi), 3px 4px 9px var(--accent-shadow)',
  '--action-label: var(--on-accent)',
  '--lit-hover: color-mix(in oklab, var(--raised-fill) 60%, var(--lit-away))',
];
const NOT_RAISED = [
  ...[...SHAPES, ...SCROLL].map(l => `${l.slice(0, l.indexOf(':'))}: initial`),
  '--raised-shadow: initial',
  '--rest-shadow: initial',
  '--raised-shadow-sm: initial',
  '--knob-shadow: initial',
  ...FLOAT.map(l => `${l.slice(0, l.indexOf(':'))}: initial`),
  '--raised-fill: initial',
  '--inset-shadow: initial',
  '--accent-fill: initial',
  '--action-fill: initial',
  '--action-hover-fill: initial',
  '--action-lift: initial',
  '--action-label: initial',
  '--lit-hover: initial',
];

// The glass a theme draws: how much of the surface's own fill shows and the highlight's three stops. `initial` leaves the blur
// to style.css: a raised Default has set it to none in the base block, and every theme's block applies to its body.
const glassOf = (t: Theme) => {
  const [sheen1, sheen2, sheen3] = t.glass.sheen;
  return [
    `--vitre-tint: ${t.glass.tint}%`,
    `--vitre-sheen-1: ${sheen1}%`,
    `--vitre-sheen-2: ${sheen2}%`,
    `--vitre-sheen-3: ${sheen3}%`,
    '--vitre-see-1: initial',
    '--vitre-see-2: initial',
  ];
};

function blockOf(t: Theme) {
  const lines = Object.entries(CSS_VARS).map(([key, name]) => `  ${name}: ${Reflect.get(t.tokens, key)};`);
  lines.push(`  ${LABEL_VAR}: ${t.labels ? 'block' : 'none'};`);
  // the card's edge, drawn in the border colour inside its frame, and how far a card's tilt is let through (0 sits straight)
  lines.push(`  --card-edge: ${t.outline ? 'inset 0 0 0 1.5px var(--border)' : '0 0 0 0 transparent'};`);
  lines.push('  --straight: 1;');
  // what kind of surface the theme draws, for the rules in style.css that only a raised look has (a style query on this)
  lines.push(`  --surface-kind: ${t.surface};`);
  // the glass, and how far the board behind is dimmed; a raised surface is opaque, so it takes the solid glass
  const raised = t.surface === 'raised';
  lines.push(
    ...(raised ? SOLID_GLASS : glassOf(t)).map(l => `  ${l};`),
    `  --vitre-dim: ${t.glass.dim};`,
    // :root has no --panel of a person's choice and none of --sink-hi, so the first theme's lines are written on <body> below
    ...(selectorOf(t) === ':root' ? [] : (raised ? RAISED : NOT_RAISED).map(l => `  ${l};`)),
  );
  if (t.barPill && selectorOf(t) !== ':root') lines.push(`  --m-selbar-pill: ${t.barPill};`);
  for (const [key, card] of Object.entries(t.tokens.cards))
    lines.push(...cardVars(key, card).map(([n, v]) => `  ${n}: ${v};`));
  return `${selectorOf(t)} {\n${lines.join('\n')}\n}`;
}

// Default light is :root, and a variable that reads --panel or --sink-hi is worked out where it is declared, which on <html>
// is before the person's panel colour and the board's light and shade are set on <body>. Its raised lines go on <body>
// instead, where any other theme's own block, which is more specific, still wins.
const rootRaised = (t: Theme) =>
  selectorOf(t) === ':root' && t.surface === 'raised' ? `body {\n${RAISED.map(l => `  ${l};`).join('\n')}\n}` : '';

// A theme's own <body>. Default has no class, so it is the body of its mode with none of the other themes' classes on it.
const bodyOf = (t: Theme) => {
  if (themeClass(t)) return selectorOf(t);
  const others = THEMES.filter(o => o.mode === t.mode && themeClass(o))
    .map(o => `:not(.${themeClass(o)})`)
    .join('');
  return `body${t.mode === 'dark' ? '.dark' : ':not(.dark)'}${others}`;
};

// The mode's own wash for a control on the selection bar is written on <body> by derivedBlock, which beats :root, so Default's
// own goes after it, on a selector that no other theme of its mode matches.
const rootBarPill = (t: Theme) =>
  selectorOf(t) === ':root' && t.barPill ? `${bodyOf(t)} {\n  --m-selbar-pill: ${t.barPill};\n}` : '';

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
// paints as an opaque panel does and costs no blur, unless Settings has chosen Glass for the panels.
const solidBlock = () => {
  const on = THEMES.filter(t => t.surface === 'solid').map(t => `${selectorOf(t)}:not(.${GLASS_ON})`);
  return on.length ? `${on.join(',\n')} {\n${SOLID_GLASS.map(l => `  ${l};`).join('\n')}\n}` : '';
};

// A raised theme with Glass chosen draws what the themes that are not raised do: every raised variable off together, whichever
// RAISED lists, and the theme's own glass in place of the solid one. A theme that shows its glass solid shows it again with
// Glass chosen, so all of them say what kind of surface they draw. More specific than the theme's block, so it wins.
const glassBlock = () =>
  THEMES.filter(t => t.surface !== 'glass')
    .map(t => {
      const lines = ['--surface-kind: glass', ...(t.surface === 'raised' ? [...NOT_RAISED, ...glassOf(t)] : [])];
      return `${bodyOf(t)}.${GLASS_ON} {\n${lines.map(l => `  ${l};`).join('\n')}\n}`;
    })
    .join('\n');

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
  // a theme's class is on <body> in both its modes, so a light one is told from its dark twin by .dark, and Default, which has
  // no class, is told from the themes of its mode that are not raised by leaving them out
  const own = (t: Theme) =>
      themeClass(t)
        ? `.${themeClass(t)}`
        : THEMES.filter(o => o.mode === t.mode && o.surface !== 'raised')
            .map(o => `:not(.${themeClass(o)})`)
            .join(''),
    // a raised theme with Glass chosen is drawn as glass, which has its own edge here and needs none of this one
    on = THEMES.filter(t => t.surface === 'raised').map(
      t => `body${t.mode === 'dark' ? '.dark' : ':not(.dark)'}${own(t)}:not(.${GLASS_ON})`,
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

// What opens over a panel (every popup in style.css that reads --float-shadow) and what is inside it: the panel's own fill, the
// rows and wells and the hover colour are each a step lighter there, as far from the popup as they are from a panel. Written here,
// from the table, because they are the theme's own colours, which style.css never defines.
const FLOATING = [
  '.row-menu',
  '.cover-menu',
  '.cpop',
  '.set-panel',
  '.ob-panel',
  '.tdlg',
  '.coach-card',
  '.clash-review',
  '.capture',
  '.docview',
  '.dv-bubble',
  '.dv-pop',
  '.sb-pop',
  '.tilt-pop',
  '.tag-pop',
  '.slash-menu',
  // the update bar and the clash bar: they open over the board's heading and the cards under it
  '.upbar',
  // her chat window, once it is open over the board and the right column
  '.m-chat',
  // a widget open beside a prototype board's rail, over the board and the toolbar
  '.rail-pop',
];
const floatBlock = () => {
  const lines = [
    '--raised-fill: var(--float-fill)',
    '--surface-2: var(--float-surface-2)',
    '--inset: var(--float-inset)',
    '--lit-bg: var(--float-fill)',
    '--lit-hover: var(--float-lit-hover)',
    '--lit-hover-bg: var(--float-lit-hover)',
  ];
  return `@container style(--surface-kind: raised) {\n${FLOATING.map(name => `  ${name}`).join(',\n')} {\n${lines.map(l => `    ${l};`).join('\n')}\n  }\n}`;
};

// A well with a fill of its own, not the panel's or the board's (a chosen tool's lit fill, a switch's accent), is pressed in with a
// light and a shade worked out from that fill, by the same formulas the board's wells take from --board, so its edges are its
// own colour lit and shaded rather than the board's grey laid over it. Each such well is listed here with the colour it is
// filled with, which style.css gives it as its background; tests/ownWells.ts fails on one that isn't, or that has its own fill
// and is not listed.
const OWN_WELLS: [selector: string, fill: string][] = [
  // a section with a colour of its own is a well of that colour; one left white is the panel's colour, as every well is
  ['body .card.section:not(.look-sketch, .c-white) .sec-glass', 'var(--sec-fill)'],
  // Myra's messages and message box are filled with her chat window's colour, which in a light look is lighter than the board
  ['body .m-chat :is(.mc-list, .mc-form)', 'var(--float-well)'],
  ['.tgl:checked', 'var(--pink-deep)'],
  ['.rail .rl-zoom[aria-expanded="true"]', 'var(--lit-bg)'],
  ['#drawbar .db-colors button.on::before', 'var(--sw)'],
  ['.sb-pop .sb-dots button.on', 'var(--sw)'],
];
const SINKS = ['--sink-hi', '--sink-lo', '--sink-wash'];
const ownWellBlock = () => {
  const sinks = (mode: 0 | 1) =>
    SINKS.map(name => {
      const e = DERIVED[name],
        v = Array.isArray(e) ? e[mode] : e;
      if (v === undefined) throw new Error(`no ${name} in derived.ts`);
      return `${name}: ${v.replaceAll('var(--board)', 'var(--well-fill)')}`;
    });
  const inset = RAISED.find(l => l.startsWith('--inset-shadow:'));
  if (!inset) throw new Error('no --inset-shadow in RAISED');
  const rule = (selector: string, lines: string[]) => `  ${selector} {\n${lines.map(l => `    ${l};`).join('\n')}\n  }`;
  const all = OWN_WELLS.map(([selector]) => selector);
  return `@container style(--surface-kind: raised) {\n${[
    ...OWN_WELLS.map(([selector, fill]) => rule(selector, [`--well-fill: ${fill}`])),
    rule(all.join(',\n  '), [...sinks(0), inset]),
    rule(all.map(selector => `body.dark ${selector}`).join(',\n  '), sinks(1)),
  ].join('\n')}\n}`;
};

const themesCss = () => {
  const blocks = [
    ...THEMES.flatMap(t => [blockOf(t), rootRaised(t)]),
    derivedBlock(),
    ...THEMES.map(rootBarPill),
    ringBlock(),
    straightBlock(),
    solidBlock(),
    glassBlock(),
    floatBlock(),
    ownWellBlock(),
    edgeBlock(),
  ];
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
