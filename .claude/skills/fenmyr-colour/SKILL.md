---
name: fenmyr-colour
description: Change or add a colour, a token, a theme, or Follow Caelestia in Fenmyr. Use when touching web/style.css colours, src/web/settings/themes.ts, derived.ts, derivedModes.ts or themes.css, a body.dark rule, the colour or dark-fold tools, or anything that must follow a theme. Covers where each colour lives, the tools and the order to use them, the proof, and the mistakes already made.
---

# Colour work in Fenmyr

CLAUDE.md has the rules and the commands. This is how the parts fit and how to change them without repeating a mistake.

## Where a colour lives

- **Core tokens** (`--ink`, `--surface`, `--pink-deep`, `--card-<key>` and the rest in `tools/colour-core.json`) are set
  per theme in `src/web/settings/themes.ts`. `node tools/themes-css.ts` writes `web/themes.css` from it, one block per
  theme, applied by the class on `<body>` (`theme-<name>`, plus `dark`). Never define a core token in `style.css`;
  `tests/themesCss.ts` fails if you do, and `check:fast` fails if `themes.css` is out of date.
- **Derived colours** are area colours written as `color-mix()` of core tokens, in `src/web/settings/derived.ts`, put on
  `<body>` by `themes.css`. A new area colour is an expression there, not a hex in `style.css`. A colour that fits no mix
  is a constant in that table (a hex, or `[light, darkHex]`).
- **Per-mode tokens** (`--m-…`) are area values that differ between light and dark, in `MODE_DERIVED` in
  `src/web/settings/derivedModes.ts`. Each holds a light and a dark value and replaced a `body.dark` rule. `derived.ts`
  takes them in, and `themes.css` puts the light value on `body` and the dark one on `body.dark`. A colour that changes
  with the mode is one of these, never a new `body.dark` rule, which the budget's `darkRules` count fails on.
- **`derive()`** (`derive.ts`) fills in what a theme doesn't choose: variants of the accent, status colours, card links,
  solved against the theme's own panel and board. **Follow Caelestia** (`caelestia.ts`) is another source of the same
  inputs: the scheme's colours, held to the theme's contrast, with the theme's own where they fall short.
- **Runtime colours** (a custom accent, Caelestia) are set inline on `<body>` by `applyColors`, over the theme's.

## Tools, in the order you'd use them

1. `colour-fit.ts` rewrites where a colour is *used* onto a core token or a mix of two. `colour-derive.ts` rewrites what a
   token *is*. Both take `--prefix` to work area by area and `--apply --pairs pairs.json`.
2. `colour-compare.ts pairs.json --tolerance 0.02` proves it in the running app, in light and dark. A pair can name the old
   dark value and the one mode it must hold in.
3. `npm run visual`, then measure each changed state (see the pr-proof skill). `tests/themeAudit.ts` measures text contrast
   in every theme; `tests/greyMixes.ts` finds oklch mixes that would paint pink.

## Folding `body.dark` rules

A `body.dark` rule in `style.css` is the older way to give an area its dark value. A fold turns the rule into a per-mode
token and lowers the budget's `darkRules` count. CLAUDE.md gives each tool's options. Use them in this order:

1. `dark-survey.ts` sorts the rules by area into delete, clean, check and blocked. Its answers are leads, not proof.
2. Save the stylesheet from before the fold with `git show origin/main:web/style.css > base.css`. Run `npm run build`,
   then take a `dark-sweep.ts` snapshot with `--css base.css`. It records the colours of each rule's elements in the
   scenes of `dark-scenes.ts`, in all six looks.
3. `dark-fold.ts plan` lists the rules it can fold and says why it skips the others. `apply --manifest out.json` writes
   the tokens into `derivedModes.ts` and removes the dark rules. Then run `node tools/themes-css.ts` and
   `node tools/budget.ts --write`.
4. Build again, take a second snapshot with the same `base.css`, and diff the two. A value that moved means a rival rule
   now wins.
5. `dark-fold.ts mutate out.json` sets every new token to red in `themes.css`. Sweep a third time. `verify` compares
   the red sweep with an earlier one and marks a folded rule `DEAD in dark` when its dark colours did not turn red. A
   rival always beats that rule, so delete the dark rule and keep the light one. `node tools/themes-css.ts` takes the red
   out.
6. A rule whose element no scene shows is BLIND, and the snapshot lists it and exits 1. Add a scene to `dark-scenes.ts`.
   For what no scene can reach, such as the range track's pseudo-element, add a step to `dark-probe.ts`.

## Mistakes already made, and what now stops them

- **Card fills or the card ink used as a building block.** `--card-*` and `--on-pastel` look like surface colours in
  Default and are not in other themes. `colour-derive.ts --skip-core '^--(card-.*|on-pastel)$'`; `themeAudit` fails on the
  result.
- **A token defined again inside a part of the page** (`--paper-ink` in the doc view) has no one colour. The tools leave
  it alone.
- **Removing a `body.dark` rule** lets a more specific light rule win in dark. The tool keeps a dark declaration when another
  rule styles the same element and property.
- **A token whose name the renderer builds** (`--card-${key}`) looks unused. The tool keeps whole families.
- **A mix with no hue on either side** (white, black, warm greys, `transparent`) in `oklch` paints pink in Chrome. Write it
  in `oklab`. `tests/greyMixes.ts`.
- **Light-only tokens are still on screen in dark** where no dark rule beats them. Making them follow dark changes Default
  dark, so they keep their old dark value in the table until someone has looked.
- **Measuring a colour mid-fade.** Turn transitions off.

## Adding a theme

One entry in `THEMES` (`themes.ts`): the colours the theme chooses (board, panel, ink, accent, focus and the seven card fills), passed through `derive()`, which works out the rest at the theme's target. Run `node tools/themes-css.ts`.
`tests/themes.ts` checks its contrast and colour-blind separation, `tests/themesCss.ts` that the page computes it, and
`tests/themeAudit.ts` that no text is left behind. Its `glass` numbers are held by `tests/glassContrast.ts`, which reads text and icons on every glass surface. Add its four states to `tools/visual-diff.ts`.
