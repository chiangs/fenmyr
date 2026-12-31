// Area values that differ between light and dark, folded out of `body.dark` rules in style.css: the rule now reads the
// token, and the token is one thing in light and another in dark. Colours and shadows are written as expressions of the core
// tokens, so a theme that sets those sets these too. The highlighter's blend is a plain keyword, picked by the mode and not
// by the theme, because multiply over a dark board turns a highlighter nearly black. tools/themes-css.ts writes them
// into web/themes.css with the rest of DERIVED.
export const MODE_DERIVED: Record<string, [light: string, dark: string]> = {
  // a panel, menu or popover raised off the board
  '--raised': ['var(--snow)', 'var(--surface)'],
  // a fill one step in from a raised one: rows, previews, tile art
  '--inset': ['color-mix(in oklab, var(--ink-faint) 8%, var(--surface))', 'var(--surface-2)'],
  // the fill of the button that does a view's main thing
  '--action-bg': ['var(--ink)', 'color-mix(in oklab, var(--ink) 88%, var(--ink-soft))'],
  // its label, which a raised look sets to the accent's own label (--action-label, themes-css.ts)
  '--action-ink': ['var(--action-label, var(--ink-inverse))', 'var(--action-label, var(--on-accent))'],
  // the shade a main action casts in a raised look: the accent in a light one, black in a dark one, where the accent's glow
  // would only look dirty
  '--accent-shadow': ['rgb(from var(--pink-deep) r g b / .35)', 'rgb(from var(--shade) r g b / .5)'],
  // what a chosen control moves toward under the pointer in a raised look: its label is the accent's text colour, so away
  // from it, to white on a light panel and to black on a dark one
  '--lit-away': ['var(--snow)', 'var(--shade)'],
  // the face a well in a popup is pressed into in a raised look. A light look has no wash, so the popup's own lighter fill is
  // the well. A dark look washes a well with the shade at a share, and over the popup's fill that wash paints a lighter, greyer
  // inside than every well in a panel has, so the well is the panel's fill and its inside is the same as theirs
  '--float-well': ['var(--float-fill)', 'var(--raised-fill)'],
  // every dropdown's fill, a select's and a button's that opens a list (DESIGN.md's Dropdown): the camera's, in each mode
  '--m-dropdown-bg': ['var(--dp-bg)', 'rgb(from var(--hilite) r g b / .07)'],
  // and under the pointer, a step toward the ink in a light look and toward the shade in a dark one, where a lighter fill
  // would take the light label below Lantern's 7:1
  '--m-dropdown-hover': [
    'color-mix(in oklab, var(--m-dropdown-bg), var(--ink) 8%)',
    'color-mix(in oklab, var(--m-dropdown-bg), var(--shade) 20%)',
  ],
  // and open, and open under the pointer: lit in a light look, where a body:not(.dark) rule reads the lit fill where it is
  // drawn (a popup's is a step lighter than the body's), and a wash of the light in a dark one, as the selection bar's lists
  // keep (#853)
  '--m-dropdown-open': ['var(--lit-bg)', 'rgb(from var(--hilite) r g b / .12)'],
  '--m-dropdown-open-hover': ['var(--lit-hover-bg)', 'rgb(from var(--hilite) r g b / .18)'],
  '--m-box-bg': ['rgb(from var(--hilite) r g b / .9)', 'rgb(from var(--pn-dark-box) r g b / .96)'],
  '--m-card-chip-bg': [
    'color-mix(in srgb, var(--panel, var(--snow)) 72%, var(--pink-deep) 28%)',
    'color-mix(in srgb, var(--panel, var(--dark-raised)) 72%, var(--pink-deep) 28%)',
  ],
  '--m-card-chip-hover-bg': [
    'color-mix(in srgb, var(--panel, var(--snow)) 56%, var(--pink-deep) 44%)',
    'color-mix(in srgb, var(--panel, var(--dark-raised)) 56%, var(--pink-deep) 44%)',
  ],
  '--m-card-frame-shadow': [
    '0 10px 30px rgba(var(--sh), calc(.10 * var(--sh-k))), 0 1px 3px rgb(from var(--shade) r g b / .04)',
    '0 10px 30px rgb(from var(--shade) r g b / .35)',
  ],
  '--m-card-section-sec-name-bg': ['rgb(from var(--hilite) r g b / .78)', 'rgb(from var(--hilite) r g b / .1)'],
  '--m-card-section-sec-name-shadow': [
    '0 2px 8px rgb(from var(--sec-shadow) r g b / .1), inset 0 0 0 1px rgb(from var(--hilite) r g b / .9)',
    'inset 0 0 0 1px rgb(from var(--hilite) r g b / .16)',
  ],
  '--m-card-sel-ring': [
    '0 0 0 3px rgb(from var(--hilite) r g b / .9), inset 0 0 0 2px rgb(from var(--hilite) r g b / .9), 0 4px 14px rgb(from var(--select) r g b / .18)',
    '0 0 0 3px rgb(from var(--dark-ring) r g b / .85), inset 0 0 0 2px rgb(from var(--dark-ring) r g b / .85), 0 4px 14px rgb(from var(--select) r g b / .25)',
  ],
  // how much lighter a splash starts than the card's colour: a light look's colours are deep, and read as flat without it
  '--m-splash-tip': ['.14', '0'],
  // the two contour lines beside a Splash card's colour: nearly the light's white in a light look, a wash of the ink in a dark one
  '--m-splash-line': ['color-mix(in oklab, var(--lift-hi) 85%, white)', 'rgb(from var(--ink) r g b / .28)'],
  '--m-clean-back-bg': ['rgb(from var(--hilite) r g b / .92)', 'rgb(from var(--clean-bg-2) r g b / .94)'],
  '--m-clean-back-ink': ['var(--ink, var(--vd-ink))', 'var(--clean-ink)'],
  '--m-clean-back-shadow': [
    '0 8px 24px rgba(var(--sh), calc(.16 * var(--sh-k))), 0 0 0 1px rgba(var(--sh), calc(.06 * var(--sh-k)))',
    '0 8px 24px rgb(from var(--shade) r g b / .4), 0 0 0 1px rgb(from var(--hilite) r g b / .06)',
  ],
  '--m-clr-btn-bg': ['rgb(from var(--shade) r g b / .08)', 'rgb(from var(--hilite) r g b / .14)'],
  '--m-clr-btn-hover-ink': ['var(--ink, var(--bd-ink))', 'var(--hilite)'],
  '--m-clr-btn-ink': ['var(--ink-soft, var(--clr-ink))', 'var(--clr-ink-2)'],
  '--m-coach-try-bg': ['var(--blush)', 'var(--coach-bg-2)'],
  '--m-coach-try-yay-bg': ['color-mix(in oklab, var(--ok) 16%, var(--surface))', 'var(--coach-bg-4)'],
  '--m-col-chip-bg': ['var(--set-chip)', 'rgb(from var(--hilite) r g b / .05)'],
  '--m-dbs-bub-bg': ['var(--snow)', 'var(--dbs-bg)'],
  '--m-dbs-bub-shadow': [
    '0 8px 24px rgba(var(--sh), calc(.2 * var(--sh-k)))',
    '0 8px 24px rgb(from var(--shade) r g b / .45)',
  ],
  '--m-dp-pdf-bg': ['var(--dp-bg)', 'rgb(from var(--hilite) r g b / .07)'],
  '--m-dt-a-bg': ['var(--ink)', 'var(--coll-ink)'],
  '--m-dt-b-ink': ['var(--ink-soft)', 'var(--dt-ink)'],
  '--m-dv-bubble-shadow': [
    '0 10px 28px rgb(from var(--dv-pop-shadow) r g b / .22), 0 0 0 1px rgba(var(--sh), calc(.06 * var(--sh-k)))',
    '0 10px 28px rgb(from var(--shade) r g b / .4), inset 0 0 0 1px rgb(from var(--hilite) r g b / .06)',
  ],
  // A dark page made of the look's own colours: its paper is the ink in a light look and the surface in a dark one, and its
  // words are the other. A pair, because a dark page can be chosen in a light look too. Soft words and the link read at 7:1.
  '--m-dv-dark-paper': ['var(--ink)', 'var(--surface)'],
  '--m-dv-dark-paper-ink': ['var(--surface)', 'var(--ink)'],
  '--m-dv-dark-paper-link': ['var(--accent-tint)', 'var(--accent-tint)'],
  '--m-dv-dark-paper-soft': [
    'color-mix(in oklab, var(--surface) 78%, var(--ink))',
    'color-mix(in oklab, var(--ink) 78%, var(--surface))',
  ],
  '--m-dv-dl-bg': ['var(--dv-btn)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-dv-dl-ink': ['var(--ink)', 'var(--dv-light-ink)'],
  '--m-dv-soft-bg': ['var(--dp-bg)', 'rgb(from var(--hilite) r g b / .07)'],
  '--m-dv-field-focus-bg': ['var(--snow)', 'rgb(from var(--hilite) r g b / .07)'],
  '--m-dv-field-ink': ['var(--ink)', 'var(--coll-ink)'],
  '--m-dv-hover-ink': ['var(--ink)', 'var(--hilite)'],
  '--m-dv-panel-ink': ['var(--ink)', 'var(--dv-light-ink)'],
  '--m-dv-pop-shadow': [
    '0 16px 40px rgb(from var(--dv-pop-shadow) r g b / .22), 0 0 0 1px rgba(var(--sh), calc(.06 * var(--sh-k)))',
    '0 10px 28px rgb(from var(--shade) r g b / .4), inset 0 0 0 1px rgb(from var(--hilite) r g b / .06)',
  ],
  '--m-dv-sep-bg': ['var(--dt-bg)', 'rgb(from var(--hilite) r g b / .1)'],
  '--m-dv-size-ring': ['inset 0 0 0 1px var(--dt-bg)', 'inset 0 0 0 1px rgb(from var(--hilite) r g b / .08)'],
  '--m-dv-tools-shadow': [
    '0 4px 16px rgba(var(--sh), calc(.1 * var(--sh-k))), inset 0 0 0 1px var(--dv-tools-edge)',
    '0 10px 28px rgb(from var(--shade) r g b / .4), inset 0 0 0 1px rgb(from var(--hilite) r g b / .06)',
  ],
  '--m-find-bar-fb-sep-bg': ['rgb(from var(--shade) r g b / .1)', 'rgb(from var(--hilite) r g b / .14)'],
  '--m-fname-bg': ['var(--snow)', 'var(--dark-line)'],
  '--m-fname-ink': ['currentcolor', 'var(--ink)'],
  '--m-gear-tip-bg': ['var(--ink)', 'var(--pn-dark-tip)'],
  '--m-hi-blend': ['multiply', 'normal'],
  '--m-home-bg': ['var(--bg, var(--pn-home))', 'var(--pn-dark-home)'],
  '--m-home-img': [
    'radial-gradient(var(--dot) 1.2px, transparent 1.2px)',
    'radial-gradient(var(--pn-dark-home-dot) 1.2px, transparent 1.2px)',
  ],
  '--m-lic-item-bg': ['var(--blush)', 'var(--surface-2)'],
  '--m-ly-n-bg': ['var(--snow)', 'var(--pn-dark-ink)'],
  '--m-ly-on-bg': ['var(--blush)', 'rgb(from var(--lf-shadow) r g b / .22)'],
  '--m-m-acts-button-bg': ['var(--ink)', 'var(--snow)'],
  '--m-m-acts-button-line': ['var(--ink)', 'var(--hilite)'],
  '--m-m-chat-bg': ['var(--snow)', 'rgb(from var(--chat-bg-6) r g b / .98)'],
  '--m-m-pill-bg': ['var(--snow)', 'rgb(from var(--chat-bg-4) r g b / .97)'],
  '--m-mc-form-bg': ['color-mix(in oklab, var(--snow) 4%, var(--surface-2))', 'var(--chat-bg-7)'],
  '--m-mc-msg-me-bg': ['color-mix(in oklab, var(--ink) 12%, var(--surface-2))', 'var(--chat-bg-3)'],
  '--m-mc-msg-me-ink': ['currentcolor', 'var(--hilite)'],
  '--m-news-li-bg': ['var(--news-bg)', 'rgb(from var(--hilite) r g b / .05)'],
  '--m-news-nw-e-bg': ['var(--snow)', 'var(--surface-2)'],
  '--m-ob-field-input-bg': ['var(--surface-2)', 'var(--ob-bg-4)'],
  '--m-ob-field-input-line': ['var(--ob-line-2)', 'var(--ob-line)'],
  // dark mode's main button is light with dark words, so its hover leans towards the words, not to a dark grey
  '--m-onboard-bg': ['rgb(from var(--onboard-bg) r g b / .55)', 'rgb(from var(--crop-shadow) r g b / .6)'],
  '--m-piece-pick-bg-2': [
    'color-mix(in oklab, var(--ink-faint) 12%, var(--snow))',
    'rgb(from var(--hilite) r g b / .08)',
  ],
  '--m-piece-pick-pk-cell-bg': ['color-mix(in oklab, var(--ink) 4%, transparent)', 'var(--surface-2)'],
  '--m-piece-pick-pk-tabs-bg': ['var(--snow)', 'var(--surface-2)'],
  '--m-piece-pick-shadow': [
    '0 12px 32px rgba(var(--sh), calc(.2 * var(--sh-k))), 0 0 0 1px rgba(var(--sh), calc(.06 * var(--sh-k)))',
    '0 12px 32px rgb(from var(--shade) r g b / .45)',
  ],
  '--m-pill-base': [
    '0 8px 26px rgba(var(--sh), calc(.14 * var(--sh-k)))',
    '0 8px 26px rgb(from var(--shade) r g b / .31)',
  ],
  '--m-place-hint-ink': ['var(--ink-inverse)', 'var(--au-bg-3)'],
  '--m-rm-sep-bg': ['color-mix(in oklab, var(--on-accent) 8%, var(--snow))', 'var(--set-dark-line)'],
  '--m-rz-grip-svg-path-fill': ['rgb(from var(--rz-bg) r g b / .18)', 'rgb(from var(--hilite) r g b / .18)'],
  '--m-sb-cases-button-on-ink': ['var(--ink)', 'var(--hilite)'],
  '--m-sb-dots-button-on-shadow': [
    '0 0 0 2px var(--snow), 0 0 0 3.5px var(--select)',
    '0 0 0 2px var(--hilite), 0 0 0 3.5px var(--select), inset 0 0 0 1px rgb(from var(--hilite) r g b / .3)',
  ],
  '--m-sb-dots-button-shadow': [
    'inset 0 0 0 1px rgb(from var(--shade) r g b / .12)',
    'inset 0 0 0 1px rgb(from var(--hilite) r g b / .3)',
  ],
  '--m-sb-glass-bg': [
    'linear-gradient(150deg, rgb(from var(--hilite) r g b / .9), rgb(from var(--sb-bg-6) r g b / .7))',
    'rgb(from var(--sb-shadow) r g b / .2)',
  ],
  '--m-sb-glass-hover-bg': ['var(--blush)', 'rgb(from var(--sb-shadow) r g b / .27)'],
  '--m-sb-glass-shadow': [
    'inset 0 0 0 1px rgb(from var(--sb-shadow) r g b / .35)',
    'inset 0 0 0 1px rgb(from var(--sb-shadow-3) r g b / .35)',
  ],
  '--m-sb-due-sd-chips-button-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-sb-pop-bg': ['var(--panel, var(--snow))', 'var(--sb-bg-8)'],
  '--m-sb-pop-shadow': [
    '0 16px 40px rgb(from var(--sb-shadow-2) r g b / .2), 0 0 0 1px rgb(from var(--shade) r g b / .05)',
    '0 16px 40px rgb(from var(--shade) r g b / .5), 0 0 0 1px rgb(from var(--hilite) r g b / .1)',
  ],
  '--m-sb-sprule-bg': ['rgb(from var(--shade) r g b / .06)', 'rgb(from var(--hilite) r g b / .1)'],
  '--m-sb-squig-sbc-chips-button-on-bg': ['var(--blush)', 'rgb(from var(--hilite) r g b / .14)'],
  '--m-sb-stroke-sbc-chips-button-on-bg': ['var(--blush)', 'rgb(from var(--hilite) r g b / .14)'],
  '--m-sb-stroke-sbc-chips-button-on-ink': ['var(--ink)', 'var(--hilite)'],
  '--m-sb-style-hover-bg': ['rgb(from var(--snow) r g b / .9)', 'var(--blush)'],
  '--m-sb-tipbub-bg': ['var(--ink)', 'var(--sb-bg-3)'],
  '--m-sb-tipbub-ink': ['color-mix(in oklab, var(--accent-wash) 8%, var(--surface))', 'var(--sb-ink-3)'],
  '--m-sbc-chips-button-bg': ['rgb(from var(--shade) r g b / .04)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-sbc-top-input-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-sbz-f-input-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-sbz-fontrow-bg': ['rgb(from var(--shade) r g b / .04)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-sec-shine': [
    'linear-gradient(180deg, rgb(from var(--hilite) r g b / .45), rgb(from var(--hilite) r g b / 0))',
    'linear-gradient(180deg, rgb(from var(--hilite) r g b / .05), rgb(from var(--hilite) r g b / 0))',
  ],
  '--m-selbar-bg': ['rgb(from var(--hilite) r g b / .55)', 'var(--surface)'],
  '--m-selbar-pill': ['rgba(128, 110, 92, .075)', 'rgb(from var(--hilite) r g b / .09)'],
  '--m-selbar-shadow': [
    'inset 0 1px 0 rgb(from var(--hilite) r g b / .95), inset 0 0 0 1px rgb(from var(--hilite) r g b / .6), 0 10px 30px rgb(from var(--sec-shadow) r g b / .16)',
    'inset 0 1px 0 rgb(from var(--hilite) r g b / .16), inset 0 0 0 1px rgb(from var(--hilite) r g b / .08), 0 10px 30px rgb(from var(--shade) r g b / .35)',
  ],
  '--m-set-feedback-bg': ['var(--set-feedback)', 'rgb(from var(--set-feedback-dark) r g b / .14)'],
  '--m-set-input-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-set-update-ready-bg': ['color-mix(in oklab, var(--ok) 16%, var(--surface))', 'var(--set-dark-ready)'],
  '--m-settings-bg': ['rgb(from var(--set-scrim) r g b / .18)', 'rgb(from var(--shade) r g b / .45)'],
  '--m-sh-body-tools-in-sheet-bg': ['transparent', 'var(--surface)'],
  '--m-sh-body-tools-in-sheet-button-bg': ['var(--tl-bg)', 'rgb(from var(--hilite) r g b / .05)'],
  '--m-sh-grab-i-bg': ['color-mix(in oklab, var(--dot) 84%, var(--snow))', 'var(--sh-bg-2)'],
  '--m-sh-panel-bg': ['var(--snow)', 'var(--sh-bg-6)'],
  '--m-sh-tabs-button-on-bg': ['var(--snow)', 'var(--sh-bg-3)'],
  '--m-sh-tabs-button-on-ink': ['var(--ink)', 'var(--hilite)'],
  // the surface of a popup with no dark rule of its own: the slash menu and the shared dialog
  '--m-popup-bg': ['var(--panel, var(--snow))', 'var(--surface)'],
  '--m-slash-menu-button-on-bg': ['rgb(from var(--shade) r g b / .06)', 'rgb(from var(--hilite) r g b / .1)'],
  // the shared slider's unset half of the track, and what a hover mixes the track toward
  '--m-slider-rest': ['rgb(from var(--shade) r g b / .1)', 'rgb(from var(--hilite) r g b / .14)'],
  '--m-slider-lift-to': ['var(--shade)', 'var(--hilite)'],
  '--m-sm-sig-ink': ['color-mix(in oklab, var(--accent-soft) 76%, var(--ink))', 'var(--web-ink)'],
  '--m-sp-body-bg': ['var(--snow)', 'var(--dark-raised)'],
  '--m-su-icon-bg': ['var(--snow)', 'var(--su-bg)'],
  '--m-svg-ico-ico-d-ink': ['currentcolor', 'var(--ink)'],
  '--m-tag-add-ta-in-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  // a note's label: dark in dark mode, with the theme's white on it. Inside a note --ink is the note's own dark ink, so the label can't read --ink there
  '--m-tag-bg': ['var(--snow)', 'var(--dark-line)'],
  '--m-tag-ink': ['currentcolor', 'var(--hilite)'],
  '--m-tag-pop-bg': ['var(--panel, var(--snow))', 'var(--surface)'],
  '--m-tbe-row-hover-bg': ['var(--dp-bg)', 'rgb(from var(--hilite) r g b / .06)'],
  '--m-tgl-lift': ['var(--shade)', 'var(--snow)'],
  '--m-tgl-off': ['color-mix(in oklab, var(--ink-soft) 80%, var(--surface))', 'var(--set-dark-knob)'],
  '--m-tile-cover-btn-bg': ['rgb(from var(--hilite) r g b / .92)', 'var(--surface-2)'],
  '--m-tile-cover-btn-shadow': [
    '0 4px 12px rgb(from var(--shade) r g b / .12)',
    '0 4px 12px rgb(from var(--shade) r g b / .35)',
  ],
  '--m-tilt-pop-bg': ['var(--panel, var(--snow))', 'var(--dbs-bg)'],
  '--m-tilt-pop-shadow': [
    '0 16px 40px rgb(from var(--dbs-shadow) r g b / .2), 0 0 0 1px rgb(from var(--shade) r g b / .05)',
    '0 16px 40px rgb(from var(--shade) r g b / .5), 0 0 0 1px rgb(from var(--hilite) r g b / .1)',
  ],
  '--m-timer-chip-bg': ['var(--snow)', 'rgb(from var(--clean-bg-2) r g b / .97)'],
  '--m-timer-chip-ink': ['var(--ink)', 'var(--hilite)'],
  '--m-tools-button-after-bg': ['var(--ink)', 'var(--sb-bg)'],
  '--m-tools-button-after-ink': ['var(--ink-inverse)', 'var(--sb-ink-2)'],
  '--m-top-covered-bg': ['var(--pn-top)', 'var(--surface)'],
  '--m-top-covered-phone-shadow': [
    '0 6px 18px rgba(var(--sh), calc(.1 * var(--sh-k)))',
    '0 6px 20px rgb(from var(--shade) r g b / .35)',
  ],
  '--m-top-covered-shadow': [
    '0 6px 20px rgba(var(--sh), calc(.12 * var(--sh-k)))',
    '0 6px 20px rgb(from var(--shade) r g b / .35)',
  ],
  '--m-tp-chips-button-bg': ['rgb(from var(--shade) r g b / .04)', 'rgb(from var(--hilite) r g b / .07)'],
  '--m-tp-chips-button-on-ink': ['var(--snow)', 'var(--hilite)'],
  '--m-tp-in-input-bg': ['rgb(from var(--shade) r g b / .05)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-tplpick-button-hover-tp-e-bg': ['var(--snow)', 'var(--ob-line)'],
  '--m-tplpick-shadow': [
    '0 10px 28px rgba(var(--sh), calc(.18 * var(--sh-k)))',
    '0 10px 28px rgb(from var(--shade) r g b / .45)',
  ],
  '--m-tplpick-tp-search-bg': ['var(--vd-bg)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-tray-bg': ['rgb(from var(--hilite) r g b / .82)', 'var(--surface)'],
  '--m-ub-link-ink': ['var(--ink-soft)', 'var(--ub-ink)'],
  '--m-upbar-bg': ['var(--snow)', 'var(--clean-bg-2)'],
  '--m-upbar-ink': ['var(--ink)', 'var(--clean-ink)'],
  '--m-upbar-shadow': [
    '0 10px 28px rgba(var(--sh), calc(.16 * var(--sh-k))), 0 0 0 1px rgba(var(--sh), calc(.07 * var(--sh-k)))',
    '0 10px 28px rgb(from var(--shade) r g b / .45), 0 0 0 1px rgb(from var(--hilite) r g b / .07)',
  ],
  '--m-usage-bg': ['var(--usage-bg)', 'rgb(from var(--hilite) r g b / .05)'],
  // unset in a light look, where a video's strip and transcript keep the card's own fill
  '--m-vd-paper': ['initial', 'var(--card-white)'],
  '--m-vd-bar-vd-txb-hover-bg': ['rgb(from var(--vd-bg) r g b / .9)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-vd-txt-acts-button-bg': ['var(--vd-bg)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-vd-txt-body-bg': ['var(--au-bg-2)', 'rgb(from var(--hilite) r g b / .05)'],
  '--m-vr-chip-bg': ['rgb(from var(--clean-bg) r g b / .1)', 'rgb(from var(--hilite) r g b / .08)'],
  '--m-vr-chip-hover-bg': ['rgb(from var(--clean-bg) r g b / .18)', 'rgb(from var(--hilite) r g b / .15)'],
  '--m-web-note-ink': ['var(--ink)', 'var(--web-ink)'],
  '--m-web-note-set-link-ink': ['var(--accent-text)', 'var(--set-link-on-dark)'],
  '--m-web-pill-bg': ['var(--blush)', 'var(--coach-bg-2)'],
  '--m-web-pill-ink': ['var(--web-ink-2)', 'var(--web-ink)'],
  '--m-wg-slot-bg': ['rgb(from var(--wg-bg) r g b / .25)', 'rgb(from var(--hilite) r g b / .04)'],
  '--m-wg-slot-on-bg': ['rgb(from var(--wg-bg) r g b / .7)', 'rgb(from var(--anim-shadow-2) r g b / .18)'],
  '--m-ws-mid-bg': ['var(--ws-bg)', 'var(--ws-bg-3)'],
  '--m-ws-mid-hover-bg': ['var(--ws-bg-2)', 'var(--ws-bg-4)'],
  '--m-ws-mid-ink': ['var(--ink)', 'var(--ink)'],
  '--m-ws-mid-shadow': [
    'inset 0 0 0 1px rgb(from var(--select) r g b / .15)',
    'inset 0 0 0 1px rgb(from var(--ws-shadow) r g b / .3)',
  ],
  '--m-x-bg': ['rgb(from var(--shade) r g b / .08)', 'rgb(from var(--hilite) r g b / .12)'],
};
