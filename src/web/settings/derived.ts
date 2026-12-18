// Area colours written as mixes of the core tokens, so a theme that sets the core ones sets these too.
// tools/themes-css.ts writes them into web/themes.css as one block on <body>, where the theme's variables apply.
// Seeded by tools/colour-derive.ts; change an expression here, not in the CSS.

import { MODE_DERIVED } from './derivedModes.ts';

export const DERIVED: Record<string, string | [light: string, dark: string]> = {
  ...MODE_DERIVED,
  // the main action's hover fill, a fifth of the way from its fill to its label
  '--action-hover-bg': 'color-mix(in oklab, var(--action-bg) 80%, var(--action-ink))',
  // what a main action paints (#1041): a raised look's gradient where it has one, else the role's own fill, and the same for its
  // hover. A background takes it whole, a gradient with the accent behind it, so the fill a test reads is the accent's
  '--action-paint': 'var(--action-fill, var(--action-bg))',
  '--action-hover-paint': 'var(--action-hover-fill, var(--action-hover-bg))',
  // a chosen control's fill: the quiet hover's blush, held as its own name so a lit control reads the same in every area; a raised
  // look draws it as a piece of the panel lifted by its shadow, so it takes the panel's colour
  '--lit-bg': 'var(--raised-fill, var(--blush))',
  // a chosen control under the pointer: its fill one step deeper toward the ink, so the hover shows on it; a raised one is
  // already the panel's colour and takes a step away from its label instead
  '--lit-hover-bg': 'var(--lit-hover, color-mix(in oklab, var(--blush) 88%, var(--ink)))',
  // the theme's own ink, which a card's ink replaces inside the card; a dark panel inside a light card reads these
  '--ink-page': 'var(--ink)',
  '--ink-soft-page': 'var(--ink-soft)',
  '--ink-faint-page': 'var(--ink-faint)',
  '--anim-shadow-2': 'color-mix(in oklch, var(--accent-text) 44%, var(--accent-wash))',
  '--au-bg-2': [
    'color-mix(in oklab, var(--dot) 20%, var(--surface))',
    'color-mix(in oklab, var(--ink) 52%, var(--snow))',
  ],
  '--au-bg-3': 'var(--on-accent)',
  '--bd-bg': 'var(--surface-2)',
  '--bd-ink': ['var(--ink)', 'color-mix(in oklab, var(--dot) 96%, var(--snow))'],
  '--bd-ink-2': 'var(--ink)',
  '--body-bg': [
    'color-mix(in oklab, var(--ink-soft) 32%, var(--shade))',
    'color-mix(in oklab, var(--ink-faint) 28%, var(--shade))',
  ],
  '--butter-deep': 'color-mix(in oklch, var(--accent-soft) 92%, var(--accent-text))',
  '--bx-ink': [
    'color-mix(in oklab, var(--shade) 28%, var(--surface))',
    'color-mix(in oklab, var(--shade) 28%, var(--snow))',
  ],
  '--chat-bg': [
    'color-mix(in oklab, var(--shade) 72%, var(--surface))',
    'color-mix(in oklab, var(--shade) 72%, var(--snow))',
  ],
  '--chat-bg-10': 'var(--blush)',
  '--chat-bg-3': 'color-mix(in oklab, var(--blush) 84%, var(--ink))',
  '--chat-bg-4': 'var(--surface-2)',
  '--chat-bg-6': 'var(--surface-2)',
  '--chat-bg-7': 'var(--blush)',
  '--chat-ink-4': [
    'color-mix(in oklch, var(--accent-text) 92%, var(--accent-wash))',
    'color-mix(in oklab, var(--shade) 20%, var(--pink-deep))',
  ],
  '--chat-ink-5': 'var(--accent-tint)',
  '--clean-bg': 'var(--accent-deep)',
  '--clean-bg-2': 'var(--surface-2)',
  '--clean-ink': 'var(--ink)',
  '--clr-ink': [
    'color-mix(in oklab, var(--ink) 60%, var(--ink-faint))',
    'color-mix(in oklab, var(--ink-soft) 40%, var(--dot))',
  ],
  '--clr-ink-2': 'color-mix(in oklab, var(--ink-soft) 68%, var(--snow))',
  '--coach-bg-2': 'var(--blush)',
  '--coach-bg-4': 'color-mix(in oklab, var(--ok) 20%, var(--on-accent))',
  '--coll-ink': 'color-mix(in oklab, var(--ink) 88%, var(--ink-soft))',
  '--coral': '#e07a5f',
  '--cp-line': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 28%, var(--snow))'],
  '--cp-line-2': 'color-mix(in oklab, var(--ink-faint) 60%, var(--shade))',
  '--dark-line': 'color-mix(in oklab, var(--dot) 92%, var(--snow))',
  '--dark-raised': 'var(--surface-2)',
  '--dark-ring': 'color-mix(in oklab, var(--shade) 20%, var(--surface))',
  '--dark-snow': 'var(--card-white)',
  '--dbs-bg': 'var(--surface-2)',
  '--dbs-shadow': [
    'color-mix(in oklab, var(--accent-deep) 20%, var(--ink))',
    'color-mix(in oklab, var(--dot) 84%, var(--pink-deep))',
  ],
  '--dp-bg': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 16%, var(--snow))'],
  '--dt-bg': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-faint) 16%, var(--snow))'],
  '--dt-ink': 'var(--ink-soft)',
  '--dt-shadow': 'var(--pink-deep)',
  '--dv-btn': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 16%, var(--snow))'],
  '--dv-dark-ink': '#1d1a16',
  // the text cursor on a dark paper, in every theme: amber stands out on any dark page, where an accent can sink into it
  '--caret-amber': '#ffb000',
  // a tool's hover fill where the theme's accent isn't amber (Polar Night's mint, a Caelestia scheme's colour): Default's amber
  '--tool-amber': '#e88a24',
  '--dv-dark-pre': [
    'color-mix(in oklab, var(--ink) 60%, var(--shade))',
    'color-mix(in oklab, var(--surface-2) 72%, var(--shade))',
  ],
  '--dv-light-ink': 'color-mix(in oklab, var(--ink) 88%, var(--ink-soft))',
  '--dv-pop-shadow': [
    'color-mix(in oklab, var(--accent-soft) 16%, var(--ink))',
    'color-mix(in oklab, var(--blush) 84%, var(--accent-tint))',
  ],
  '--dv-pre': [
    'color-mix(in oklab, var(--ink-faint) 36%, var(--shade))',
    'color-mix(in oklab, var(--ink-faint) 44%, var(--shade))',
  ],
  '--dv-sheet-edge': [
    'color-mix(in oklab, var(--ink) 92%, var(--shade))',
    'color-mix(in oklab, var(--surface) 12%, var(--blush))',
  ],
  '--dv-sheet-shadow': [
    'color-mix(in oklab, var(--accent-soft) 28%, var(--ink))',
    'color-mix(in oklab, var(--blush) 72%, var(--accent-tint))',
  ],
  '--dv-tools-edge': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 28%, var(--snow))'],
  '--fb-ink': [
    'color-mix(in oklch, var(--accent-soft) 24%, var(--accent-text))',
    'color-mix(in oklab, var(--shade) 12%, var(--pink-deep))',
  ],
  '--hilite': 'var(--snow)',
  '--hub-shadow': [
    'color-mix(in oklch, var(--accent-text) 44%, var(--accent-wash))',
    'color-mix(in oklab, var(--ink-soft) 44%, var(--pink-deep))',
  ],
  '--ico-tint': ['var(--pink-deep)', 'color-mix(in oklab, var(--pink-deep) 48%, var(--accent-soft))'],
  '--kb-bg': 'var(--surface)',
  '--lf-shadow': 'color-mix(in oklab, var(--ink) 40%, var(--pink-deep))',
  '--lf-shadow-2': [
    'color-mix(in oklab, var(--accent-soft) 32%, var(--ink))',
    'color-mix(in oklab, var(--blush) 68%, var(--accent-tint))',
  ],
  // what a raised surface is lit and shaded with, stronger than the pair a well is pressed in with (--sink-hi and --sink-lo,
  // below). The light is the board's own colour lit, not white: its hue, and a chroma that grows with the board's. A light look
  // takes its square root, so a board that is nearly grey still takes a faint tint and a grey one stays grey, and holds the
  // light about 16 to 20 grey levels above the board. A dark look turns the balance round, as the dark references do: its shade
  // can only reach black, so the shade carries the edge and the light is a faint lift of the board with a fifth more of its
  // colour. Any more, or any more colour, is not light but a halo, and on a brown board an orange one. A dark look has no bevel
  // either, since the references have none and on a card's pastel it would show as an outline in the shade's colour
  '--lift-hi': [
    'oklch(from var(--board) calc(l + .07) calc(sqrt(c) * .22) h)',
    'oklch(from var(--board) calc(l + .04) calc(c * 1.2) h)',
  ],
  '--lift-lo': [
    'oklch(from var(--board) calc(l - .22) calc(c * 2) h)',
    'oklch(from var(--board) calc(l - .14) calc(c * .5) h)',
  ],
  // the shade's wide, soft layer, which lets the board through, and the light along the inside of a top left edge, a faint bevel
  '--lift-lo-soft': 'color-mix(in oklab, var(--lift-lo) 75%, transparent)',
  '--lift-rim': ['color-mix(in oklab, var(--lift-hi) 60%, transparent)', 'transparent'],
  // a chip's bevel: in a dark look a small round button is drawn by its shade alone, which puts the circle the eye sees below
  // and to the right of the button and its icon off centre, so a chip keeps a faint light along its top left edge there
  '--chip-rim': ['var(--lift-rim)', 'color-mix(in oklab, var(--lift-hi) 70%, transparent)'],
  '--link-line': [
    'color-mix(in oklch, var(--accent-text) 44%, var(--accent-wash))',
    'color-mix(in oklab, var(--ink-soft) 44%, var(--pink-deep))',
  ],
  '--mic-bg': [
    'color-mix(in oklab, var(--blush) 40%, var(--surface))',
    'color-mix(in oklab, var(--snow) 80%, var(--accent-wash))',
  ],
  '--mint': ['var(--card-mint)', 'color-mix(in oklab, var(--snow) 80%, var(--ok))'],
  '--news-bg': ['var(--surface)', 'color-mix(in oklab, var(--snow) 96%, var(--accent-deep))'],
  '--notecolors-bg': 'var(--accent-wash)',
  '--notecolors-bg-3': '#a8e6c3',
  '--notecolors-bg-4': [
    'color-mix(in oklab, var(--select) 40%, var(--surface))',
    'color-mix(in oklab, var(--snow) 60%, var(--select))',
  ],
  '--ob-bg-4': 'var(--dot)',
  '--ob-line': 'color-mix(in oklab, var(--ink-soft) 24%, var(--on-accent))',
  '--ob-line-2': [
    'color-mix(in oklab, var(--ink-faint) 16%, var(--surface-2))',
    'color-mix(in oklab, var(--ink-soft) 36%, var(--snow))',
  ],
  '--onboard-bg': ['var(--blush)', 'color-mix(in oklab, var(--snow) 76%, var(--accent-tint))'],
  '--pg-bg': [
    'color-mix(in oklab, var(--ink-soft) 48%, var(--shade))',
    'color-mix(in oklab, var(--surface-2) 92%, var(--shade))',
  ],
  '--pn-add-edge': ['var(--dot)', 'color-mix(in oklab, var(--ink-soft) 52%, var(--snow))'],
  '--pn-dark-add-edge': 'color-mix(in oklab, var(--dot) 76%, var(--ink-soft))',
  '--pn-dark-box': 'var(--surface)',
  '--pn-dark-home': 'color-mix(in oklab, var(--ink-faint) 28%, var(--shade))',
  '--pn-dark-home-dot': 'var(--dot)',
  '--pn-dark-ink': 'var(--on-accent)',
  '--pn-dark-tip': 'var(--ink)',
  '--pn-home': ['var(--surface)', 'color-mix(in oklab, var(--ink) 36%, var(--snow))'],
  '--pn-light-ink': 'color-mix(in oklab, var(--ink) 88%, var(--ink-soft))',
  '--pn-top': ['var(--surface)', 'color-mix(in oklab, var(--ink) 36%, var(--snow))'],
  '--pn-tree-line': [
    'color-mix(in oklab, var(--dot) 48%, var(--surface-2))',
    'color-mix(in oklab, var(--ink) 80%, var(--ink-soft))',
  ],
  // The white page a download prints on, and what the doc view's Light page shows, so the two can't drift apart. Fixed in
  // every theme: a light page in a dark theme can't be built from that theme's colours. The soft ink and the link meet 7:1,
  // the target of Clear and Lantern, on this white.
  '--print-ink': '#2b2630',
  '--print-link': '#8a3d00',
  '--print-paper': '#ffffff',
  '--print-soft': '#5a5460',
  '--proto-ink-2': [
    'color-mix(in oklab, var(--ink) 24%, var(--pink-deep))',
    'color-mix(in oklab, var(--accent-soft) 32%, var(--accent-deep))',
  ],
  '--rz-bg': ['var(--ink-soft)', 'color-mix(in oklab, var(--shade) 40%, var(--accent-wash))'],
  '--sb-bg': 'color-mix(in oklab, var(--ink) 88%, var(--ink-soft))',
  '--sb-bg-11': '#4d96ff',
  '--sb-bg-12': [
    'color-mix(in oklch, var(--blush) 40%, var(--pink-deep))',
    'color-mix(in oklab, var(--pink-deep) 32%, var(--accent-tint))',
  ],
  '--sb-bg-14': 'var(--accent-soft)',
  '--sb-bg-17': [
    'color-mix(in oklab, var(--select) 88%, var(--surface))',
    'color-mix(in oklab, var(--snow) 12%, var(--select))',
  ],
  '--sb-bg-2': ['var(--ink-soft)', 'color-mix(in oklab, var(--shade) 40%, var(--accent-wash))'],
  '--sb-bg-3': 'var(--ink)',
  '--sb-bg-4': ['color-mix(in oklch, var(--blush) 8%, var(--rec))', 'var(--rec)'],
  '--sb-bg-6': ['var(--blush)', 'color-mix(in oklab, var(--snow) 56%, var(--accent-wash))'],
  '--sb-bg-8': 'var(--surface-2)',
  '--sb-ink-2': 'var(--on-accent)',
  '--sb-ink-3': 'var(--dot)',
  '--sb-ink-4': 'color-mix(in oklab, var(--ink-soft) 44%, var(--shade))',
  '--sb-shadow': 'color-mix(in oklch, var(--accent-text) 8%, var(--accent-tint))',
  '--sb-shadow-2': [
    'color-mix(in oklab, var(--accent-deep) 20%, var(--ink))',
    'color-mix(in oklab, var(--dot) 84%, var(--pink-deep))',
  ],
  '--sb-shadow-3': 'color-mix(in oklab, var(--accent-tint) 80%, var(--ink))',
  '--sb-shadow-4': [
    'color-mix(in oklab, var(--shade) 72%, var(--surface-2))',
    'color-mix(in oklab, var(--surface) 92%, var(--select))',
  ],
  '--scrim': [
    'color-mix(in oklab, var(--ink-soft) 32%, var(--shade))',
    'color-mix(in oklab, var(--surface) 72%, var(--shade))',
  ],
  '--sec-edge': [
    'color-mix(in oklab, var(--accent-tint) 40%, var(--ink-soft))',
    'color-mix(in oklab, var(--surface) 36%, var(--accent-wash))',
  ],
  '--sec-shadow': [
    'color-mix(in oklab, var(--accent-text) 24%, var(--ink-soft))',
    'color-mix(in oklab, var(--blush) 56%, var(--accent-tint))',
  ],
  '--sec-tint': ['var(--card-butter)', 'color-mix(in oklab, var(--snow) 16%, var(--accent-wash))'],
  '--set-chip': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 12%, var(--snow))'],
  '--set-dark-input-edge': 'color-mix(in oklab, var(--dot) 92%, var(--snow))',
  '--set-dark-knob': 'color-mix(in oklab, var(--ink) 92%, var(--shade))',
  '--set-dark-line': 'color-mix(in oklab, var(--snow) 8%, var(--surface-2))',
  '--set-dark-ready': 'color-mix(in oklab, var(--ok) 20%, var(--on-accent))',
  '--set-feedback': [
    'color-mix(in oklab, var(--blush) 48%, var(--surface))',
    'color-mix(in oklab, var(--snow) 76%, var(--accent-wash))',
  ],
  '--set-feedback-dark': 'color-mix(in oklch, var(--accent-text) 16%, var(--accent-tint))',
  '--set-input': ['var(--surface-2)', 'color-mix(in oklab, var(--ink) 64%, var(--snow))'],
  '--set-input-edge': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 28%, var(--snow))'],
  '--set-line': ['var(--surface-2)', 'color-mix(in oklab, var(--ink) 96%, var(--ink-soft))'],
  '--set-link-on-dark': 'var(--accent-tint)',
  '--set-rand-1': 'var(--accent-wash)',
  '--set-rand-3': '#a8e6c3',
  '--set-rand-4': [
    'color-mix(in oklab, var(--select) 40%, var(--surface))',
    'color-mix(in oklab, var(--snow) 60%, var(--select))',
  ],
  '--set-scrim': [
    'color-mix(in oklab, var(--accent-text) 8%, var(--ink))',
    'color-mix(in oklab, var(--dot) 80%, var(--accent-deep))',
  ],
  '--sf-bg': 'var(--accent-soft)',
  '--sf-bg-2': 'color-mix(in oklch, var(--accent-soft) 92%, var(--accent-text))',
  '--sf-bg-3': [
    'color-mix(in oklch, var(--blush) 20%, var(--ok))',
    'color-mix(in oklab, var(--accent-tint) 24%, var(--ok))',
  ],
  '--sf-bg-4': [
    'color-mix(in oklab, var(--ink-faint) 44%, var(--select))',
    'color-mix(in oklab, var(--accent-soft) 28%, var(--select))',
  ],
  // what a well is pressed in with, fitted to the one in the reference ("Soft UI", its Current block bar): the shade just inside
  // the top left edge is about 50 grey levels below the face in a light look and fades over about 12 px; the light just inside
  // the bottom right is a little above the face; and a dark look washes the whole inside a little darker, the shade's own colour
  // over it at a share. A light look has no wash, since the row that is pointed at is filled only about 5 levels below the face
  // (--inset) and a darker inside would leave it nothing to show against. All three are read off the board's own colour
  // (applyColors sets --board), so a colour of your own, a board's background and Follow Caelestia are pressed in to match,
  // and the light takes the board's hue as --lift-hi does
  '--sink-hi': [
    'oklch(from var(--board) calc(l + .062) calc(sqrt(c) * .2) h)',
    'oklch(from var(--board) calc(l + .06) calc(sqrt(c) * .26) h)',
  ],
  '--sink-lo': [
    'oklch(from var(--board) calc(l - .152) calc(c * 2.3) h)',
    'oklch(from var(--board) calc(l - .15) calc(c * .75) h)',
  ],
  '--sink-wash': [
    'color-mix(in oklab, var(--sink-lo) 14%, transparent)',
    'color-mix(in oklab, var(--sink-lo) 24%, transparent)',
  ],
  '--sky': ['var(--card-sky)', 'color-mix(in oklab, var(--snow) 80%, var(--select))'],
  '--sky-deep': [
    'color-mix(in oklab, var(--ink-faint) 44%, var(--select))',
    'color-mix(in oklab, var(--accent-soft) 28%, var(--select))',
  ],
  '--su-bg': 'color-mix(in oklab, var(--dot) 92%, var(--snow))',
  '--sub-line': [
    'color-mix(in oklab, var(--dot) 48%, var(--surface-2))',
    'color-mix(in oklab, var(--ink) 80%, var(--ink-soft))',
  ],
  '--tl-bg': [
    'color-mix(in oklab, var(--surface) 52%, var(--surface-2))',
    'color-mix(in oklab, var(--snow) 96%, var(--accent-deep))',
  ],
  '--tplpick-ink': [
    'color-mix(in oklab, var(--blush) 44%, var(--ink))',
    'color-mix(in oklab, var(--ink-soft) 76%, var(--shade))',
  ],
  '--usage-bg': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 12%, var(--snow))'],
  '--vd-bg': ['var(--surface-2)', 'color-mix(in oklab, var(--ink-soft) 20%, var(--snow))'],
  '--vd-bg-2': [
    'color-mix(in oklab, var(--ink) 72%, var(--shade))',
    'color-mix(in oklab, var(--surface-2) 84%, var(--shade))',
  ],
  '--vd-ink-2': 'var(--accent-mid)',
  '--vn-bg': 'color-mix(in oklab, var(--ink-soft) 44%, var(--shade))',
  '--web-ink': 'var(--accent-tint)',
  '--web-ink-2': [
    'color-mix(in oklab, var(--accent-deep) 72%, var(--ink-faint))',
    'color-mix(in oklab, var(--ink-soft) 24%, var(--accent-deep))',
  ],
  '--wf-faint': [
    'color-mix(in oklab, var(--shade) 28%, var(--surface))',
    'color-mix(in oklab, var(--shade) 28%, var(--snow))',
  ],
  '--wf-ink': [
    'color-mix(in oklab, var(--shade) 72%, var(--surface-2))',
    'color-mix(in oklab, var(--surface) 92%, var(--select))',
  ],
  '--wg-bg': ['var(--blush)', 'color-mix(in oklab, var(--snow) 56%, var(--accent-wash))'],
  '--wg-shadow': [
    'color-mix(in oklab, var(--accent-text) 4%, var(--ink))',
    'color-mix(in oklab, var(--blush) 92%, var(--accent-deep))',
  ],
  '--wires-ink': 'color-mix(in oklab, var(--blush) 48%, var(--ink))',
  '--ws-bg': [
    'color-mix(in oklab, var(--select) 12%, var(--surface))',
    'color-mix(in oklab, var(--snow) 88%, var(--select))',
  ],
  '--ws-bg-2': [
    'color-mix(in oklab, var(--select) 20%, var(--surface))',
    'color-mix(in oklab, var(--snow) 80%, var(--select))',
  ],
  '--ws-bg-3': 'color-mix(in oklab, var(--select) 20%, var(--surface))',
  '--ws-bg-4': 'color-mix(in oklab, var(--select) 24%, var(--surface-2))',
  '--ws-shadow': 'color-mix(in oklab, var(--ink) 44%, var(--select))',
};
