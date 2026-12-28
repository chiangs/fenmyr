---
name: fenmyr-colour
description: Change or add a colour, a token, a theme, or Follow Caelestia in Fenmyr. Use when touching web/style.css colours, src/web/settings/themes.ts, derived.ts, derivedModes.ts or themes.css, a body.dark rule, the colour or dark-fold tools, or anything that must follow a theme. Covers where each colour lives, the tools and the order to use them, the proof, and the mistakes already made.
---

# Colour work in Fenmyr

CLAUDE.md has the colour rule and its check. This has the colour tools with their flags, how the parts fit, and how to
change them without repeating a mistake.

## Colouring a control: which role?

Before you write a colour for a button, chip, row or panel, pick a role from the table under "Colour roles" in DESIGN.md:
Raised, Inset, Main action, Danger, Lit (soft or strong) or Quiet hover. Each role is a few tokens (rest, hover, label)
that hold the look's contrast target in all six looks, so a control that reads them needs no colour of its own. Make a new
token only when no role fits, and say why in the pull request. `--select` chips, the segmented control, the switch, washes
over pictures and cards and the selection bar's dark-mode washes are not roles and stay as DESIGN.md says.

`tests/buttonHover.ts` holds every control to the look's target at rest and on hover, and `tests/support/buttonHoverKnown.ts`
lists the ones that still fall short; fixing one means taking its entry out. Run the test with
`FENMYR_HOVER_REPORT=file.json`, once on the base and once on your branch, to write every button's readings (fill and label,
at rest and hovered, in each look), and compare the two files: it is how to see what a change moved, beyond what the
pictures show. `tools/token-check.ts` (part of `check:fast`) fails on a token nothing reads and on a `var()` of one
nothing defines, so a token you stop using goes in the same change.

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

Each tool's header in `tools/` gives the rest of its options.

1. `node tools/colour-convert.ts --map map.json --pairs pairs.json` moves raw colours in `web/style.css` onto variables
   of the same value, from a map of colour to token. `--include`/`--exclude` pick rules by selector, `--dry` changes
   nothing. Its header says how to write the map.
2. `node tools/colour-fit.ts --core tools/colour-core.json --apply --pairs pairs.json` says which area colours are the
   core tokens in disguise: each light and dark pair is matched to one core token or a mix of two, within a tolerance.
   It rewrites where a colour is *used*. `--prefix` picks the area tokens, so you can work area by area, and `--apply`
   rewrites the matched uses and drops the `body.dark` swaps they made redundant.
3. `node tools/colour-derive.ts --core tools/colour-core.json --apply --pairs pairs.json` rewrites what a token *is*: it
   turns area colours into mixes of the core tokens, so every use follows the theme. It fits each token in the mode it
   is used in, writes the expressions to `src/web/settings/derived.ts`, removes the old definitions from
   `web/style.css`, and lists what doesn't fit. It takes `--prefix` too.
4. `node tools/colour-compare.ts pairs.json` proves a conversion changed nothing: the running app computes the same
   colour from every old and new value in the pairs file, in light and dark mode. After `colour-fit` or `colour-derive`,
   run it with `--tolerance 0.02`. A pair can name the old dark value and the one mode it must hold in.
5. `node tools/themes-css.ts` writes `web/themes.css` from the theme table in `src/web/settings/themes.ts`: the core
   colours, one block per theme, applied by the class on `<body>`, and the derived area colours from `derived.ts` in a
   block on `<body>`. Change a colour in the tables, not in the CSS. `--check` fails when the file is out of date, and
   `check:fast` runs it.
6. `npm run visual`, then measure each changed state (see the pr-proof skill). `tests/themeAudit.ts` measures text contrast
   in every theme; `tests/greyMixes.ts` finds oklch mixes that would paint pink.

## Folding `body.dark` rules

A `body.dark` rule in `style.css` is the older way to give an area its dark value. A fold turns the rule into a per-mode
token and lowers the budget's `darkRules` count. Use the tools in this order:

1. `node tools/dark-survey.ts [--area name] [--status name]` counts the `body.dark` selectors in `web/style.css` by area
   and by what can be done: delete (the declaration never applies or repeats the light rule), clean (fold into a token,
   no rival), check (rivals named only by a tag or attribute) or blocked (no light twin, or a rival that shares a class
   or id and would win). `--area` and `--status` list each rule with its light twin and rivals. Its answers are leads,
   not proof: a hover rule and an on rule that fold together show each other as rivals, so prove a slice with a sweep
   or `dark-probe.ts`.
2. Save the stylesheet from before the fold with `git show origin/main:web/style.css > base.css`. Run `npm run build`,
   then `node tools/dark-sweep.ts snapshot before.json --css base.css [--lines a-b] [--match text] [--scenes words]
   [--looks words]`. For every `body.dark` rule in `base.css` it finds the elements in the scenes of
   `tools/dark-scenes.ts` (the selection bar and its popovers, the doc, Settings, Myra's chat, the library, the phone,
   the plan preview and more), forces the hover or focus the selector asks for, and records the colours the rule
   declares, in all six looks. `--scenes` and `--looks` run only those whose name has one of the words, to try a scene.
3. `node tools/dark-fold.ts plan` lists the rules it can fold and says why it skips the others. For each rule the survey
   finds a twin for, the light rule reads a new `--m-` token holding the light and dark value, and the dark rule goes. It
   skips a rule with a raw colour, a variable an element redefines, or an element no sweep scene shows, and says why.
   `apply [--sweep all.json] [--lines a-b] [--skip n] --manifest out.json` writes the tokens into `derivedModes.ts` and
   removes the dark rules. Then run `node tools/themes-css.ts` and `node tools/budget.ts --write`.
4. Build again, take a second snapshot with the same `base.css`, and run `node tools/dark-sweep.ts diff before.json
   after.json`. A value that moved means a rival rule now wins.
5. `dark-fold.ts mutate out.json` sets every new token to red in `themes.css`, so a sweep can show which are live. Sweep
   a third time. `verify` compares the red sweep with an earlier one and marks a folded rule `DEAD in dark` when its dark
   colours did not turn red. A rival always beats that rule, so delete the dark rule and keep the light one.
   `node tools/themes-css.ts` takes the red out.
6. A rule whose element no scene shows is BLIND, and the snapshot lists it and exits 1. Add a scene to `dark-scenes.ts`.
   For what no scene can reach, such as the range track's pseudo-element, add a step to `dark-probe.ts`:
   `node tools/dark-probe.ts snapshot out.json`, then `node tools/dark-probe.ts diff before.json after.json`. It reads
   the colours the running app computes for the folded elements (plain, hovered, selected) in Default and the four
   themes, light and dark, and lists any value that moved with its OKLab distance. Take the snapshot before and after,
   with `npm run build` each time; each fold adds its elements to the steps in the tool. The sweep is the same proof
   without writing a step per rule.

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
- **A role rule that loses to a more specific area rule.** The selection bar's resting pill (`--pill`) sat four classes
  deep, so it beat the quiet hover and the lit fill and the hover showed nothing (#858). If a control reads the role and
  still doesn't change, compare the specificity of the rule that sets its resting fill before you add `!important`.
- **`!important` area rules that beat a role.** The shared `body.dark` fill rule and the dark `.set-btn:hover` rule won
  over the role's hover until they were removed (#629, #839). A role needs the rule gone, not another `!important`; look
  for one on the same element and property with `dark-survey.ts`.
- **A hover that matches its rest in one look.** Clear's blush is 0.010 OKLab from the selection bar's pill, so a quiet
  hover there shows nothing even though the same rule shows in the other five. Measure the hover in every look, which
  the hover report and `buttonHover` do, and don't trust a look or two.
- **A rest fill that is mixed from blush moves when blush moves.** A lighter Polar Night blush would have widened some
  quiet hovers and narrowed others, because rest fills mixed from it moved too: `.mc-model`'s gap to its hover fell from
  0.039 OKLab to 0.037 or less (#858). Before you change a core token, search for the rules that mix from it and measure
  them after.

## Adding a theme

One entry in `THEMES` (`themes.ts`): the colours the theme chooses (board, panel, ink, accent, focus and the seven card fills), passed through `derive()`, which works out the rest at the theme's target. Run `node tools/themes-css.ts`.
`tests/themes.ts` checks its contrast and colour-blind separation, `tests/themesCss.ts` that the page computes it, and
`tests/themeAudit.ts` that no text is left behind. Its `glass` numbers are held by `tests/glassContrast.ts`, which reads text and icons on every glass surface. Add its four states to `tools/visual-groups.ts`.

Two things the tinted themes taught, held by `tests/tintedThemes.ts` with the tests named here:

- **A near-black accent can't show its hover.** A main action darkens by at most 10% under the pointer, and a colour
  that starts near black has nowhere to go: `#251613` failed `tests/accentGlow.ts`, which wants 1.15:1 between rest and
  hover. Nor may it be nearly grey: `#493934` passed that and failed `tests/greyMixes.ts`, since `isGrey()` starts under a
  chroma of 0.025. `#483731` passes both.
- **A fill of the ground's hue has to move off it.** On a coloured ground a card fill can be the ground's own colour, as
  Default's pink is on Cranberry Cream. Turn its hue until it is 0.02 or more away in OKLab for every kind of colour
  blindness, then run `tests/themes.ts`: lifting every fill to one lightness brought butter and peach within 0.003 of
  each other for tritan vision.
