# Fenmyr design

This file holds the visual and product rules. For architecture and commands, see [CLAUDE.md](CLAUDE.md). The values below come from `web/style.css` and `src/web/core/base.ts`. If they disagree with this file, the code is correct, so fix this file.

## The feel

Fenmyr looks like a Nordic bog in summer: a putty-coloured board with a soft birch dot grid, panels raised from it and lit from the top left, and cards that tilt slightly. It should feel calm and made by hand, never like enterprise software.

## Colour

Fenmyr has eight themes, four for each mode: Default, Fog, Midsummer and Clear for light, and Default, Fog, Polar Night and Lantern for dark, which is the order Settings lists them in, with the two made for accessibility last. Each is one entry in `THEMES` in `src/web/settings/themes.ts`. The tables below show the Default theme.

Card colours have names people see and keys the code and board files use. Always show the name in the UI, and never show the key.

| Name | Key | Light | Dark |
|---|---|---|---|
| Snow | `white` | `#fffcf8` | `#3d362f` |
| Cloudberry | `butter` | `#ffe3bd` | `#e0bd8c` |
| Lingonberry | `pink` | `#ffd7d3` | `#e2b0ac` |
| Moss | `mint` | `#e2eed0` | `#bccba5` |
| Fjord | `sky` | `#d6e8fb` | `#aec5dc` |
| Heather | `lilac` | `#ece0ec` | `#cabbca` |
| Birch | `peach` | `#f1ebe2` | `#cdc6bb` |

Each theme sets its own seven fills. A card's fill is `var(--card-<key>)`, with `-ink`, `-soft`, `-faint` and `-link` for the text on it, a deep shade, `--k-<key>`, for a kanban column's dot, and the same shade held against the board, `--dot-<key>`, for the dot on a Grey card (Snow has neither). No two look alike for any kind of colour blindness, and dark mode dims them so they don't glare; `tests/themes.ts` checks both in every theme.

The interface takes every colour from a variable. Never write a new hex, `rgb()`/`rgba()` or `hsl()`/`hsla()` value into a rule:

- **Use the token:** `color: var(--ink-soft)`.
- **A shade or a transparency of a token** is made from it, so it changes with the theme: `color-mix(in oklab, var(--ink) 40%, transparent)`, or `rgb(from var(--ink) r g b / .4)`. Mix in `oklab` whenever neither side is a saturated colour (white, black, a warm grey, `transparent`): Chrome drops the hue of a colour with chroma under about 0.02, and an `oklch` mix with no hue on either side paints pink; `tests/greyMixes.ts` checks it.
- **A colour that's really new** becomes a token, with a name for what it's for, not what it looks like (see below for where).
- **Token values are hex.** Work out lightness and contrast in OKLCH, which is perceptually even; HSL isn't, so two HSL colours with the same lightness can differ a lot in contrast.

`npm run budget` counts raw colours in `web/style.css` and fails when the count rises; there are none. The colours come in three layers, and `web/themes.css` is written from all three by `node tools/themes-css.ts`, which `check:fast` checks:

- **Core tokens**, set per theme in `THEMES` (`src/web/settings/themes.ts`): a block of variables per theme, switched by the class on `<body>`. A theme chooses its board, panel, ink, accent, focus and card fills, and `derive()` (`src/web/settings/derive.ts`) works out the rest, such as the status colours (`--danger` and `--ok`) and each card's text and deep shade, moving them in lightness until they read at the contrast the theme promises. Don't define a core token in `style.css`.
- **Area colours**, written in `src/web/settings/derived.ts` as mixes of core tokens, so a theme that sets the core sets these too. A new one is a `color-mix()` there, not a hex in `style.css`.
- **Per-mode colours**, the `--m-` tokens in `src/web/settings/derivedModes.ts`, for an area colour that differs between light and dark. Each holds a light and a dark expression, which replaced a `body.dark` rule. Some `body.dark` rules are still in `style.css`, and #530 folds them. `npm run budget` prints how many on its `darkRules` line, and fails if the number rises.

The doc viewer's paper is four variables on `.docview`, `--paper`, `--paper-ink`, `--paper-soft` and `--paper-link`, and everything on the page reads only those. Auto is the theme's Snow card (`--card-white` and its inks), so it is light in the light themes and in Lantern and dark in Default dark and Polar Night. Light is the white page a download prints on, from `--print-paper`, `--print-ink`, `--print-soft` and `--print-link` in `derived.ts`, which `src/web/docs/pdf.ts` reads too, so the two can't drift apart. Dark is a dark page from the look's own `--ink` and `--surface` (the `--m-dv-dark-paper` tokens). `applyDocPage` adds `.paper-dark` whenever the paper that results is dark, for the few rules that are about a dark paper, such as the code block and the remapped inline colours. `tests/docColours.ts` holds every part of the page to the look's contrast target in all three.

The main variables:

| Variable | Value | Use |
|---|---|---|
| `--ink`, `--ink-soft`, `--ink-faint` | `#3b342d`, `#6b6156`, `#aca49c` | Text, from strongest to quietest. `--ink-faint` is for placeholders and decoration only |
| `--pink-deep` | `#e88a24` | The accent, as a fill. The name is older than the colour |
| `--accent-text` | `#a84f00` (dark mode `#eb8d28`) | The accent as text: links, counts. Reads at 4.5:1; a custom accent gets its own shade |
| `--on-accent` | `#2a1a10` (dark mode `#1d1410`) | Text on the accent fill |
| `--on-accent-soft` | `#3b342d` (varies by theme) | The ink on `--accent-soft`, the pale accent. Myra's send and stop button and the phone's Unsorted count wear the pair |
| `--tool-amber` | `#e88a24` | The fill of a tool's hover on Polar Night and when following Caelestia, where the accent isn't amber |
| `--dot` | `#d9d0c5` | The grid dots |
| `--select` | `#0087eb` | Selection handles and the focus ring, the one cold colour. It is each theme's `focus` colour, which Follow Caelestia takes from the desktop |
| `--on-select` | `#14110e` (varies by theme) | The label on `--select`: whichever of the theme's ink, its panel, white and a dark ink reads best on it, so a chosen chip holds the theme's target (4.5:1, 7:1 in Clear and Lantern) |
| `--border` | `#cdc2b5` | Dividers |
| `--danger`, `--ok` | `#b23f3d`, `#21763c` | Status colours |
| `--on-danger`, `--danger-fill`, `--danger-hover` | `#ffffff`, `#b23f3d`, `#9e2b2c` (worked out per theme) | What a destructive button wears: the label, the fill (`--danger` itself when the label holds the theme's target on it, else moved in lightness until it does) and the hover, one step further from the label, so the label gains contrast |
| `--sh` | `150, 95, 35` | The shadow colour, warm amber in light mode |

People can change the board, dots, panels and accent per light and dark mode, and Follow Caelestia can replace them. New UI must therefore read its colours from these variables and must work in all six themes, light and dark.

### Colour roles

A control takes its colour from one of these roles, and does not get a token of its own. A role is a few tokens that move together from look to look, so a label reads on its fill at rest and on hover in all six. Pick the role by what the control does. Make a new token only when no role fits, and say why in the pull request.

| Role | Rest | Hover | Label | In a raised look | For |
|---|---|---|---|---|---|
| Raised | `--raised` | none | `--ink` | `--raised-fill` lit by `--raised-shadow` (`--raised-shadow-sm` for a chip or tray item) | A panel, menu or popover lifted off the board: the find bar, a row menu, a Settings panel, a tray item |
| Inset | `--inset` | none | `--ink` | as it is, but what sinks into a panel takes the panel's fill and `--inset-shadow` | A fill one step in from a raised one: a list row under the pointer, tile art, a preview, a transcript |
| Main action | `--action-bg` | `--action-hover-bg` | `--action-ink` | `--action-paint`: the accent's gradient, from `--accent-glow` to the accent, with the label `--on-accent` and a lift, `--action-lift`, cast in `--accent-shadow` | The button that does a view's main thing: Settings' hot buttons, the doc's Back, the drawing bar's Done, Myra's send, the onboarding primary, the update bar's Update now |
| Danger | `--danger-fill` | `--danger-hover` | `--on-danger` | as it is | A destructive button, and the button that confirms it |
| Lit, soft | `--lit-bg` | `--lit-hover-bg` | `--ink` | a raised pill (`--raised-fill`, `--raised-shadow-sm`) with its label in `--accent-text` at weight 700 | A chosen or open control among quiet ones: the board you are on, a chip that is on |
| Lit, strong | `--action-bg` | `--action-hover-bg` | `--action-ink` | the Main action's gradient, with no lift | A chosen control that has to stand out: the selection bar's text and size choices, the phone's Add button |
| Quiet hover | none | `--blush` | unchanged | as it is | A chip, icon button, menu row or crumb that shows nothing until it is pointed at |

`--raised` and `--inset` differ by mode (they are in `MODE_DERIVED`); `--action-hover-bg` and `--lit-hover-bg` are mixed from the role's own fill, so a hovered fill can't match its label. Each role's tokens are in `src/web/settings/derivedModes.ts`, `derived.ts` and `derive.ts`.

A raised look (Default, Midsummer, Polar Night and Fog; see Surfaces below) draws the roles as the last column says. The roles' tokens read the variables a raised theme sets and fall back to the first columns where it sets none. *Raised* is a piece lit from the top left in the panel's colour. *Inset* is the same light and shade turned inwards (`--inset-shadow`), for what sinks into the panel: a switch's track, a slider's, a tab bar's and the tool in hand, whose icon is `--accent-text`. A main action is filled from `--accent-glow`, the accent mixed toward white as far as its label allows (30% at most), to the accent, and darkens by `--accent-dim` under the pointer, so the label holds the theme's text contrast across all of it (`derive()` works both out, `tests/accentGlow.ts` holds them). Glass turns it all off, and the roles keep their first columns.

The small round buttons in a panel's header (the gear and every minimise) are raised circles of 30 px. The Unsorted count is an accent badge (a main action's fill, 28 px, weight 800), the Layers count is `--accent-text`, and the Zoom percentage is bold `--accent-text` with no pill until it is pointed at. `tests/raisedRoles.ts` holds the lit pill, the tool in hand, a main action and these in four raised looks, and Clear and Default with Glass as they were.

Lists and text fields sink into the panel too. The board list, Unsorted, the Board colours swatches and the All projects button are wells (the panel colour with `--inset-shadow`, with the well radius and padding of Raised patterns): what is a row in one is flat, or a raised row of 38 px for an Unsorted idea, and the chosen board is the raised row. + Project, + Folder and + Board are flat text that rises when it is pointed at. A text field in a panel, a dialog or Settings is a well with a 1 px edge in `--field-edge` and nothing else round it, since the soft shade alone does not say where it ends; `derive()` works the edge out from the border with `readableShade` so it holds 3:1 on the panel (4.5:1 at AAA), a panel of your own colour gets its own in `applyColors()`, and a focused field takes the `--select` ring in its place. Myra's picture sits in a 48 px inset circle in her button, which is drawn only while she is in it (with her character off the button is as it was, and the circle fades while she is perched in the open chat), and her chat's field is a well like the others, with none of the accent's tint. The board heading's Saved mark is a 28 px inset pill with an accent dot, the keys at the bottom left and a section's name are small raised pills, a kanban or collection body and a section's body are wells (a kanban's columns lie flat in its one well), and Home's board tiles are raised with their art in a well. Home's page is the board's colour (`--board`), so the tiles and the panel rise out of one ground, and its Import and Back to board buttons are flat text that rises when it is pointed at, as + Project does. `tests/softWells.ts` holds the lists, a kanban and a field, `tests/softHome.ts` Home, `tests/softMyra.ts` her circle and `tests/fieldEdge.ts` the edge, and Clear, Lantern and Default with Glass draw all of it as they did.

The selection bar's buttons rest on a pill, a faint wash over the bar (`--m-selbar-pill`, one value for light and one for dark), and a quiet hover has to show against it. Clear's blush sat 0.010 OKLab from that wash, so a theme can set `barPill` in `src/web/settings/themes.ts` to give its own pill, and `tools/themes-css.ts` writes it over the mode's. Clear's is a darker wash of its ink, 0.06 from its blush. `tests/buttonHover.ts` holds the bar's labels and hovers to each look's target.

What is not a role, and stays as it is:

- The `--select` chips, the cold-blue chosen chips on the selection bar (line style, text type, box corners, note tilt). They are a selection, which wears the focus colour, and not a lit control. Their label, and any other text drawn on `--select`, is `--on-select`, not white.
- The segmented control and the switch, which share `--accent-soft` and `--on-accent-soft` (see their sections).
- Washes over pictures and cards, which take their colour from the card or picture under them.
- The selection bar's dark-mode washes (the open dropdown trigger, the size and Case lists, the alignment and weight chips). In the dark looks the lit fill reads weaker than the white wash against the rest of a popover list, so these keep their `body.dark` rules (#853).

`tests/buttonHover.ts` holds every control to its look's contrast target, at rest and on hover, in all six looks, and fails when a hover shows nothing. `tests/support/buttonHoverKnown.ts` lists the controls that still fall short and why, and fails on an entry that no longer does, so a change that fixes one has to remove its entry. `tools/token-check.ts` fails on a token nothing reads and on a `var()` of one nothing defines, so a role can't be left behind with copies of it.

## Accessibility

Clear and Lantern are made for accessibility. They hold AAA contrast, where the others hold AA, and they:

- **outline every card**, so a card's edge doesn't depend on its fill;
- **make the panels solid**, so the board doesn't show through the toolbar, the panels or any other glass surface (Settings → Appearance → Look → Panels is the choice that gives them the glass);
- **print each note's colour name** at its lower right, so colour isn't the only thing that tells notes apart;
- **sit cards straight**, whatever tilt they were given;
- **thicken the focus ring** around the control in use and a selected card.

The last three have switches under Settings → Appearance → Accessibility, which shows only with a theme that offers them. Every card also has an accessible name that includes its colour name, in every theme.

## Type

- **Figtree** is the interface and body font.
- **Shantell Sans** is the handwritten touch, for labels and small friendly moments only. Don't use it for anything people need to read at length.
- **Myra Mark** is a one-glyph font that draws ✦ as a small cloudberry. It comes first in both font stacks.

People can set a default font for board text and docs. Menus and panels keep Figtree.

## Shape and space

- Corners are squircles (`corner-shape: squircle`). Cards use 24 px, and buttons, labels and tooltips use `--pill-r` (12 px). A raised look (see Surfaces) draws every surface off the board with round corners instead and takes its radii from the table of Raised patterns; the cards and wire labels on the board stay squircles.
- A tooltip is `data-tip` on the control, never `title`, which draws the browser's own. One rule in `web/style.css` gives it its look. `data-tip-at` places it: below the control by default, or `below-end`, `above` or `above-end`, where `-end` ends level with the control's right edge. A surface colours it with `--tip-bg` and `--tip-ink`, and `--tip-delay` sets the wait. Give the control an `aria-label`, since Chrome reads the tooltip's text into a button's name. `tests/tips.ts` shows each one whole.
- Cards tilt up to 2° either way, unless Straight cards is on or Loose, tilted cards is off. Wireframe pieces, sections, screens and collections stay straight, as `src/shared/cardTypes.ts` records.
- The floating panels on each side are `--side` wide (232 px).
- Text stays sharp at every zoom step. Any new effect on cards must keep it sharp.

### Card style

Notes, checklists, docs and sections, and the notes in a kanban, are the cards that `src/shared/cardTypes.ts` marks `styled`. Settings → Appearance → On the board → Card style chooses how they sit on the board: Flat, as they have always sat and the default, Raised or Grey. It is stored as `cardStyle` and shows as a class on `<body>`, `cards-raised` or `cards-grey` and none for Flat, which `web/style.css` reads for the `.styled` cards. Alt+S (⌥S, found by `e.code`, since ⌥S types ß on a Mac) goes Flat, Raised, Grey and back by pressing the next option of the row, and says which in Myra's bubble. `SHORTCUTS` in `src/web/input/keymap.ts` holds the key, and Settings shows it in its shortcut list and beside the row's name from that line.

- **Raised** keeps the card's colour and swaps its drop shadow for the panels' light and shade, a pair between a panel's and a chip's: the light, a tight edge of it, the shade close in and a wide soft layer of it, and the bevel on the inside (`--lift-hi`, `--lift-lo`, `--lift-lo-soft` and `--lift-rim`, written out in `web/style.css`).
- **Grey** fills the paper with the panel's colour, gives the words the panel's inks, and shows the card's colour as a 10 px dot 13 px in from the top right. The dot is `--dot-<key>`, held 3:1 against the board (Snow's is a 1.5 px ring in the soft ink), and the words keep 28 px on the right for it. A doc is a pill that is always Snow, so in Grey its dot is a ring level with its words, and the marker that it holds words stays clear of the ring.
- A dragged card keeps its lift, and a picture of the board (`body.exporting`) is always drawn Flat. Clear and Lantern keep their outlined, straight cards, so they have no class and no row. In any raised look a kanban's header bar is a raised pill of 34 px and the counts on it and on its columns are raised pills of 20 px, whatever the card style is.

`tests/cardStyle.ts` reads each style in Default light and dark, and `tests/cardDots.ts` holds the dots to their target in every theme.

## Surfaces

A look draws its panels, menus and popovers one of three ways, and each theme in `THEMES` (`src/web/settings/themes.ts`) says which in `surface`: **Raised**, the default in Default, Midsummer, Polar Night and Fog, **Solid**, the default in Clear and Lantern, or **Glass**, which any theme draws when Settings → Appearance → Look → Panels is set to Glass. A raised theme offers Raised or Glass there, and Clear and Lantern offer Solid or Glass. The choice is stored as `glassPanels`, false by default so that the first choice is the theme's own surface, and an older saved Solid panels setting that was off loads as Glass. `tests/panelsChoice.ts` holds it.

Every theme's block in `web/themes.css` says what it draws in `--surface-kind` (`raised`, `solid` or `glass`, and `glass` where Glass is chosen). `web/style.css` asks it with `@container style(--surface-kind: raised)` for a structural change that only a raised look has, such as a switch's sunken track, so no theme is named there.

### Raised

A raised surface is opaque, filled with the panel's colour (`--raised-fill`) and lit from the top left: a light at the top left, `--lift-hi`, and a shade at the bottom right, `--lift-lo`. `derived.ts` works both out from the board's own colour (`--board`): the shade darker with its hue, and the light lit with its hue, so a warm board is lit warm and a navy one navy and no light is white or a grey haze. A light look gives the light more colour than the board has (the square root of its chroma, so a board that is nearly grey takes a faint tint and a grey one stays grey) and holds it 14 to 24 grey levels above the board; a dark look turns that round (see The recipe). A colour of your own, a board's background and Follow Caelestia are lit to match, and nothing writes a shadow colour by hand. A near-black or near-white board leaves the light or the shade little room, so the effect is softer there.

- **The recipe** was fitted to the edge profile of a reference ("Soft UI"), measured against its ground: a panel's shade is about 40 levels darker than the board right at its edge on a light board, and fades out over about 30 px, so it is a tight layer of `--lift-lo` close in and a wide layer of `--lift-lo-soft` (the same colour at 75%) over it; the light is a wide layer of `--lift-hi` and a tight edge of it. A chip's is the same in less room, with its light reaching no further than its shade (2 px against 2 px), so a small round button sits in the middle of its own glow rather than in a halo up to its top left; a card's is between the two. The bevel is `--lift-rim`, the light at 60%, 1 px inside the top left edge. `PANEL_SHADOW` and `CHIP_SHADOW` in `tools/themes-css.ts` hold the numbers, which a light and a dark theme share. The light and the shade they are drawn with differ, because the balance turns round on a dark ground: its shade can only reach black, so the shade carries the edge and the light is barely there. Two dark references, measured the same way, have a light of 7 to 9 grey levels at the edge in the ground's own hue, with no more colour than the ground, and a shade about twice that, so a dark look lights the board by 0.04 of lightness with a fifth more of its colour and shades it by 0.14 with half of its colour (about 8 and 18 grey levels painted at the edge, which `tests/softLight.ts` reads from the pixels). The first dark recipe lit it by 0.075 with two and a half times its colour; on a dark ground that is not light but a halo, an orange one round the brown Default board and a bluish one round Polar Night. The references have no bevel either, and on a card's pastel one shows as an outline in the shade's colour, so a dark look draws none on a panel or a card (`--lift-rim` is transparent). A chip keeps a faint one (`--chip-rim`, the light at 70%): a small round button drawn by its shade alone looks lower and further right than it is, and its icon off centre, and the light along its top left edge closes the circle, as the knobs in the references have. A near-black board has little room to shade, so its edge is softer there.
- **A well** (`--inset-shadow`) is deeper than a raised surface is high, fitted to the bar the reference calls Current block: a shade (`--sink-lo`) about 50 grey levels below the face right inside the top left edge, fading over about 12 px, a light (`--sink-hi`) a little above the face inside the bottom right, and in a dark look a wash of the shade at 24% (`--sink-wash`) over the whole inside, so the inside is a little darker than the face as the reference's is. A light look has no wash, because the row that is pointed at is filled a step below the panel (`--inset`) and a darker inside would leave it nothing to show against. All three work out from `--board` in `derived.ts`, so the light takes the board's hue like `--lift-hi` does, and a colour of your own or Follow Caelestia is pressed in to match. The chosen tool in hand, a pressed row and the Saved mark draw the same shadow.
- **Resting and floating.** A surface that rests on the board is lit as above: the column panels, the toolbar, Unsorted and its ideas, the drawing, find and selection bars, the heading over a prototype, Home's tiles, Myra's pill and the cards. So are the toolbar's pickers (shapes, templates, stamps and the stamp wheel, pieces), which open beside it and not over another raised surface. A surface that opens on top of those draws the shade alone, `--float-shadow` (`FLOAT_SHADOW` in `tools/themes-css.ts`: `2px 3px 8px` and `10px 16px 36px` of `--lift-lo` and `--lift-lo-soft`, with no light and no bevel), and is filled one step lighter than the panel, `--float-fill` (the panel's OKLCH lightness plus 0.025, in light and dark), so it throws no halo over the panel or card under it and still reads as above it. Those are every menu built on `#rowMenu` with the flyouts that open from it, the colour popover, the cover menu, Settings, onboarding, the dialogs that `showDialog()` opens, the tour's cards, the clash review, quick capture, the doc viewer with its bubble and menus, and the selection bar's, tilt, tag and slash popovers. A small control inside one (a chip, a switch, a segmented control's pill, a swatch) keeps its own small light, since it rests on the popup's surface, and takes that surface's fill with its rows and wells (`--surface-2`, `--inset`, `--lit-bg`), a step lighter with it, so each is as far from the popup as it is from a panel: `tools/themes-css.ts` writes that scope into `web/themes.css`, from its `FLOATING` list. The quiet hover (`--blush`) is not moved. Myra's chat window keeps the light it has. Both tokens are `initial` in Clear, Lantern and Glass, so a popup there draws the fallback it was written with. `tests/floatRules.ts` fails, naming the selector and the line, on a rule that gives the lit panel shadow to anything not in its table of resting surfaces, so a new popup cannot take the light by accident, and `tests/floatPopups.ts` opens the zoom menu, a card's menu, Settings, the colour popover and a selection bar popover in Default light, Polar Night and Fog dark and checks that each has a shade, no light and a fill lighter than the panel's.
- **A column of widgets keeps room for the shadows.** `.side` scrolls, so it clips what is painted past its padding. `--room` (32 px) is its padding, more than the widest shadow reaches, and its margin pulls the box out so the panels are where they were. The scrollbar's gutter is outside that room (the box is wider by `--scroll-w`), since a bar inside it would sit on a shadow. `tests/shadowRoom.ts` reads each panel's shadow and fails when a column's box reaches less far on any side, and `tests/columnEnds.ts` that the column runs to the window's bottom, that its last panel and shade are never cut off at 900 and 560 px tall with the last panel open and folded, and that the hints stay at the bottom left, under the left column's panels.
- **The variables** are `--raised-shadow` (a panel), `--raised-shadow-sm` (a chip or tray item), `--knob-shadow` (the shade alone, for a round handle on a track), `--float-shadow` and `--float-fill` (a popup, see Resting and floating), `--inset-shadow` (a deep shade and a faint light turned inwards, for what sinks into a panel, with `--sink-hi`, `--sink-lo` and `--sink-wash` its colours), `--accent-fill` (the accent's gradient for a control that shows a state) and the ones a main action and a chosen control read (`--action-fill`, `--action-hover-fill`, `--action-lift`, `--action-label` and `--lit-hover`; see Colour roles). A surface reads one with its own old look as the fallback, as in `var(--raised-shadow, <the shadow it had>)`, so a theme that sets none draws as it always did.
- **A new raised variable goes in `RAISED` and in `NOT_RAISED`** in `tools/themes-css.ts`. `RAISED` writes it into every raised theme's block, and `NOT_RAISED` sets it back to `initial` for a theme that is not raised and for Glass, so Glass turns it off together with the rest and no theme's block can leak into another. Default light's block is `:root`, where a variable that reads `--panel` or `--lift-hi` is worked out before the person's panel and the board's light and shade are set on `<body>`, so its raised lines are written on `<body>` after it.
- **More contrast asked for, reduced transparency or forced colours** give a raised surface a 1 px edge in `--border`, written by `tools/themes-css.ts` from the table, since a soft shadow no longer tells it from the board.
- **Glass chosen** sets every raised variable back to `initial` together, whatever `RAISED` lists, and takes the theme's own `glass` numbers, so a raised theme draws as the themes that are not raised do. The edge for more contrast is left out with it.

#### Raised patterns

A raised look has one set of shapes and states, written as tokens in `RAISED` (`tools/themes-css.ts`) and read by the rules at the end of `web/style.css`, so changing a decision is a change to one token. A surface takes its shape from what it is, never from a number of its own. The tokens are `initial` in Clear, Lantern and Glass, which keep their squircles and radii.

| Pattern | Token | Value | Rule |
|---|---|---|---|
| Corner shape | `--corner` | `round` | One corner for everything the look draws off the board: panels, wells, rows, pills, circles, menus and fields. Round is the corner of the reference and the only one a pill can be: a squircle with a radius of half its height is a boxy stadium. A card and a wire label reset it to a squircle, since they are the board's own, and the stylesheet never writes `corner-shape: squircle` except as the fallback in `var(--corner, squircle)`. |
| Panel | `--panel-r` | 36 px | A column widget, the Unsorted tray, the tools, Settings and the other dialogs, Myra's chat, the colour popover, the pickers and Home's tiles. About the well's radius plus the panel's 12 px of padding, less 4 px of air at the corner. |
| Menu | `--menu-r` | 22 px | A menu or a popover that holds rows directly (a row's menu, the selection bar's popovers, the board heading's plate): its row radius plus its 6 px of padding. |
| Well | `--well-r`, `--well-pad` | 28 px, 12 px | The board list, Unsorted, Board colours and the art on Home's tiles. One padding, so a row's shade (8 px at most, see below) stays 4 px clear of the well's rim, and a row sits as far in on the left as on the right. A row that is nested in a folder is indented by its tree on the left and keeps the same inset on the right. |
| Row | `--row-r` | the well's radius less its padding, 16 px | A row in a well, in a list (Layers, the folders) or in a menu, and a text field, which is a well one row high. It is concentric with the well, as the segmented control's pill is with its track. |
| Cell | `--cell-r` | 12 px | A cell in a grid or a row of cells: a tool in the toolbar, a shape in the shape picker, a stamp, a piece. A cell keeps a tile's shape, chosen or not, and is never a circle: a 40 by 38 cell with the toolbar's panel radius, or with the row's, would be one, so a cell has a radius of its own, the 12 px a button's corner was before the look went round. A panel or menu that holds only cells (the toolbar, the shape picker) is concentric with them, the cell radius plus its padding, so the chosen tool in a corner curves with the corner; the toolbar's padding is 8 px, the height it had, since a taller toolbar leaves a new prototype's welcome cards too small to read. One line of words, a count and an icon button on its own stay fully round. |
| Gap | `--panel-gap` | 18 px | The space between one panel and the next, down both columns of widgets: between the left column's panels, and between the tools and the panels under them on the right. It is more than the 10 px the left column had, so each panel's light and shade have room beside its neighbour's, less than the 24 px it was first, which set the panels apart more than a column of one group needs, and less than the 30 px the right column had by accident, when `.side`'s room added 20 px to the top of `#sideR`. Clear, Lantern and Glass keep their 10 px. |
| Column end | `--room` | the bottom of the window | Both columns run to the bottom of the window, so the panel at a column's end is never cut off by a box that stopped short of it. The shortcut hints stay fixed at the bottom left of the window, where they have always been, under the left column: a panel that reaches them is drawn over them. A column whose panels do not fit scrolls by the wheel or the touchpad, with no bar, since it lets a press through to the board between its panels and a bar on it could not be dragged. The hints' × is their own soft ink, and the hints come back with Settings → Board → Working on the board → Shortcut hints. Clear, Lantern and Glass keep the column stopping 190 px up. |
| Scrollbar | `--scroll-w`, `--scroll-pill`, `--scroll-ink`, `--scroll-thumb`, `--scroll-thumb-hover`, `--scroll-thumb-drag`, `--scroll-end` | a gutter of 12 px (the well's padding), a pill of 4 px, the soft ink at 30%, 60% and 80%, a track 12 px short of each end | Everything that scrolls has one bar: a thin pill, fully round, in a gutter as wide as a well's padding, with no arrows and no track, so it never sits against an edge and a well's inset is equal on the left and the right with or without it (`scrollbar-gutter: stable`, and the gutter is the padding where a well has one). It is the soft ink (`--scroll-ink`, `--ink`), faint at rest (about 1.7:1 on a light panel, enough to say there is more), clearer while the pointer is over what scrolls and strongest while it is dragged, the last two at 3:1 on the panel. The track stops `--scroll-end` short of each end, and a container with a round corner or a strip of its own says where its track ends on its own track, never with a custom property that what scrolls inside it would inherit: a panel's curve for Settings, the tab strip's 42 px for its top, the well's radius for Unsorted. The columns of panels draw no bar (Column end). Chromium draws these parts only while `scrollbar-width` is `auto`, so a raised look asks for it and the other looks keep the thin bar. Hover is a registered `--scroll-hot` that a hovered element sets to 1, since Chromium redraws a bar's parts only when the element's own style changes. **Two choices are one token each:** a bar that is hidden until the pointer is over it is `--scroll-thumb: transparent`, and a bar in the accent is `--scroll-ink: var(--accent-text)`. A scroller with `scrollbar-width: none` on purpose (the phone's bars and the doc viewer's tool row) keeps it. |
| Pill, button and circle | `--r-full` | 999 px | A control of one line (a button, a pill, a tab, a count, a key, Saved), the bars that are one line high (the selection bar, the drawing bar's strip on a phone, Find, Myra's button) and every icon button or avatar. One value for the pill and the circle, since a radius of half the height would have to be worked out for each, and 50% of a 40 by 38 button is an ellipse. In a raised look a button's `--pill-r` is `--r-full`, so a button that reads `var(--pill-r)` is round without a rule of its own. |
| Tab and segmented control | `--seg-r`, `--seg-pad` | `--r-full`, 3 px | Every row of tabs with one chosen is the segmented control (`segHtml` and `setSeg`, or the same markup in a picker): Settings' tab bar, the stamp picker's tabs and the Pieces picker's. The track is fully round and sunk in, the chosen option is a raised pill in it, and the pill's radius is the track's less its padding, so the curves stay concentric and the pill never sits outside its track. The pill slides in 260 ms on the switch's spring, the same everywhere, and does not slide in Calm or reduced motion. |
| Knob | `--knob-shadow` | `2px 2px 5px var(--lift-lo)` | A round handle that moves along a track (the switch's disc, the slider's thumb) keeps the shade of a chip and none of its light or bevel. The track it sits in is its own colour, so a light at the top left only bleeds into it, and the shade alone draws the disc. The switch keeps its check on the disc, in `--accent-text`, which holds 3:1 on the panel's colour. |
| Mode card | `--panel-r` | 36 px, 12 px of padding, 12 px between parts | The drawing bar and Wireframe's column, which stand in a column left of the tools, are panels like the others: the panel radius (not the pill, which a column of this height turns into a stadium), 12 px of padding and one gap of 12 px between their parts, which space tells apart, not rules. A phone's strip is one line and keeps its own shape. |
| Choice of tools | none (`--inset-shadow`, `--raised-shadow-sm`, `--accent-text`) | a track of 44 px, cells of 38 px | A few icon tools, one in hand, lie in a sunk pill track with 3 px of padding. A raised piece, the segmented control's, is under the one in hand and glides to the next in 260 ms (Calm and reduced motion: at once), whose icon is `--accent-text` and the others' `--seg-ink`. It is written in CSS for the drawing bar's four tools, since the component's own markup would draw them in every look. |
| Swatch | none (`--raised-fill`, `--accent-mark`, `--field-edge`) | a disc of 30 px, a dot of 18 px | A colour to pick is a raised disc in the panel's colour with the colour as a dot in it (the Board colours' look), and every swatch of a group is a cell of that one size. The one in hand is pressed in (`--inset-shadow`) with its dot ringed after 2 px of the panel's colour in a 2 px ring of `--accent-mark`, drawn inside its own disc, so it is told by shape and by colour and nothing is larger than another or moves. A dot has a 1 px edge in the shade, and the white one in `--field-edge`, so it reads on a light panel. The doc's colour swatches and Settings' note, cursor and Myra colours, which are plain discs, take the same gap and ring. The selection bar's dots keep `--select`, the selection's colour. |

A row's states are one rule in every list (Layers, the board list, Board colours, the folders, a menu):

| State | Draws |
|---|---|
| Rest | Flat: no fill and no shade. (An Unsorted idea is the exception, because it is a thing to pick up and not a row: it is raised at rest.) |
| Hover | A soft fill, `--inset` in a well or a list and `--blush` in a menu, and the words go to `--ink`. Every word that was drawn stays, and each reads at the look's contrast (4.5:1, or 7:1 in Clear and Lantern) on the filled row. A folder's count gives its place to the buttons that act on it. |
| Chosen or open | A raised piece (`--raised-shadow-sm`) with its words in `--accent-text` at weight 700 (the Lit, soft role). |
| Pressed | Sunk, `--inset-shadow`. |

A row of small actions (+ Project, + Folder and + Board, and Home's Import and Back to board) is flat text in `--ink-soft` with no fill and no shade, 32 px high, that rises to `--raised-shadow-sm` in the panel's colour when it is pointed at and sinks when it is pressed. Small raised pills were tried first, at 28 px with 10 px between them: a chip's shade reaches 7 to 8 px, so three of them in a 208 px panel touched one another and still competed with the chosen board's raised row above them. A row of them has no shade at rest to run into its neighbour's.

`tests/softPatterns.ts` holds all of this in Fog (light) and Default (dark), reading the tokens from the page: every well has the well radius and padding, every row the row radius with its inset, a raised row's shade stays clear of the well's rim, stacked panels are one `--panel-gap` apart in both columns, a cell of a grid is a tile and not a circle, every surface off the board has the one corner shape, rows are flat, filled and readable when pointed at and sunk when pressed, and a row of small actions has no shade at rest. `tests/softDraw.ts` holds the drawing bar's panel, tools, swatches and Done in the same two looks, with the glide, Settings' ring and Clear's bar as it was.

`tests/softScroll.ts` holds the scrollbar in the same two looks and Clear's as it was: every element that scrolls has the pill, no arrows and a track clear of its corners, the three colours are read off the painted pixels (a computed style answers `:hover` for a part that was never redrawn), Settings' track starts under its tab strip, and a list's rows keep their room when a bar appears. `tests/columnEnds.ts` holds the column's end and the hints.

`tests/softLight.ts` holds the light taking the board's hue and a well's depth, measured from the pixels the page paints, `tests/raisedSurface.ts` holds the surfaces, `tests/caelestiaRaised.ts` those under Follow Caelestia, and `tests/accentMark.ts`, `tests/accentGlow.ts` and `tests/fieldEdge.ts` the colours the raised look adds.

### Solid

Clear and Lantern show the glass solid (`surface: 'solid'`): the fill opaque, with no highlight and no blur, so it costs no blur. They are the themes made for people who find see-through or soft panels hard to read, and they outline every card too (see Accessibility). Panels set to Glass gives them the glass.

### Glass

Some surfaces on a desktop can show the board through them, blurred and lightly lit, like the header of fenmyr.com. Every theme draws them so once Panels is set to Glass. The surfaces are the toolbar, the panels in the side columns, the tray, the selection bar, Myra's button and her chat panel (all of it, behind the messages too, while it floats over the board), and what opens from the toolbar: the shape picker, the stamp wheel and the stamp picker, Templates, the drawing and Wireframe bars, and the Pieces panel. The board heading wears it too, as a plate while a card is under it, and is bare otherwise. So does the doc viewer's desk, the ground around its paper and behind its bar and word count, at half width and full page, and so does the bubble that floats over selected words. The paper and the doc's menus stay solid, and the formatting bar is a clear pill with its edge that sits on the desk's glass, not a second layer of it. The chat docked on a prototype board, the find bar, menus and other popovers stay solid, and so does everything on a phone.

- A surface opts in with the class `.vitre` and names its own fill in `--vitre-fill` (`--raised`, the fill of a panel, menu or popover raised off the board, for the toolbar, the flyouts, the drawing bar and the doc viewer's bars, bubble and menus; `--m-box-bg`, `--m-tray-bg` and `--m-selbar-bg` where the fill differs; each a light and dark fill in one token). Only the fill's colour counts, not its alpha, so every surface is tinted the same, and a solid one is opaque. `web/style.css` draws two layers behind its content: a blur of the board, then the fill tinted over it with a white highlight. Because the tint is the surface's own fill, it needs no dark-mode rule.
- The look is data. `glass` in each theme of `src/web/settings/themes.ts` holds `tint` (the percent of the fill kept), `sheen` (the highlight's three stops) and `dim` (how far the board behind is darkened, so a light card doesn't wash out the icons in dark mode). `tools/themes-css.ts` writes them as `--vitre-tint`, `--vitre-sheen-1` to `-3` and `--vitre-dim`. No selector names a theme.
- Reduced transparency, more contrast and forced colours make glass solid in every theme.
- Text on glass holds 4.5:1 and icons 3:1 in Default, Clear and Lantern with Glass chosen, over the bare board, the Snow, Cloudberry, Lingonberry and Fjord cards and a board in the look's own ink, with the highlight at its strongest and at none. `tests/glassContrast.ts` works out the glass from each look's `glass` numbers and fails with the surface, the element and the ratio. It holds the model to a painted pixel of the toolbar and of the doc viewer's desk beside its paper, over the bare board and a pink card, which also fails if something above the desk becomes a backdrop root. The paper's own words sit on an opaque fill and are left out. Lantern dims the board as far as the other dark looks (0.42), or light ink sits on mid-grey over a Snow card.
- Icons and labels on glass use `--vitre-ink`, which is `--ink`, or the light ink of a dark panel colour. `--ink-soft` and `--ink-faint` are too faint over a dark board, so the flyouts read it for theirs too. A control that is hovered or lit sits on its own pill and keeps its ink. The doc viewer reads it for the path in its bar, the word count and the buttons of the formatting bar and the bubble.
- A panel colour chosen in Settings does not reach the doc viewer or its bubble, which never took it; they keep their own fill.
- There is no ripple. A displacement filter inside `backdrop-filter` made typing on the 500-card board 43 to 61% slower in `tests/perf.ts`. Blur, tint and highlight cost nothing measurable.
- Mind the backdrop root. A glass layer sees only what is painted inside the nearest ancestor that has a `filter`, a `mask`, `will-change`, a `backdrop-filter` or an `opacity` below 1, and that includes the surface itself. Give such a thing to a parent of glass and it blurs nothing and shows a flat tint. So a surface never fades by its own opacity: the shape picker, the stamp wheel and picker, Templates, the Pieces panel and Myra's chat fade their two layers and their content, as the board heading's plate fades its layers, and the board is blurred from the first frame. A surface that fades takes `.vitre-fade` and sets `--vitre-shown` (0 or 1) and `--vitre-fade` (the time) where it set `opacity` and its transition. Its shadow stays on the surface, as every glass surface's does, so the blur takes it in at the edge: it names it `--vitre-shadow`, draws it only while open, and fades it over the same time. A phone has no glass and still fades by `opacity`. Only the selection bar's pause fades the bar itself, so its blur appears when the fade ends. The doc viewer slides in with `transform`, which is not a backdrop root, so nothing on it or above it may get a filter, a mask, `will-change` or an opacity below 1.

## Motion

Motion is CSS by default. Use a transition or an animation, on `transform` and `opacity` where you can, so the browser runs it off the main thread and one rule beside it can switch it off for Calm and for reduced motion.

Script is for three things: physics that keeps its velocity when something interrupts it, values that follow the pointer, and drawing on a canvas. New script motion starts from `src/web/ui/motion.ts`: `motionOff()` says when to jump straight to the end (Calm or reduced motion), and `frameLoop` waits out the tests' lag run. Script motion that moves or redraws something a person can press or read is named with `scriptMotion(name)` while it runs (`frameLoop` does it for you, from its second argument), so a test's `still()` waits for it as it waits for CSS; nothing checks that a new loop does, and `tests/stillScript.ts` covers the ones there are. A loop of your own, or a `.animate()` call, takes `// animates in JS: <why>` on the line above it, and the reason says what CSS can't do there. A frame that only waits to measure needs no comment. Enforced by the budget's `jsMotion` count, and `tools/jsMotion.ts` says which calls it counts.

Nothing repeats while nobody is looking. A repeating animation, a frame loop or a timer under a second either rests when the window is away (`src/web/ui/awayRests.ts` and a `body.away` rule) or says in `tools/idle-allowed.json` why it keeps going, and `src/web/ui/away.ts` is the one place that says when the window is away. Enforced by `tools/idle-check.ts` and `tests/idleScenes.ts`.

## Tools

Hovering or focusing a tool fills its icon in the accent at 55%. The tool in hand stays filled the same way, and pressing a tool fills it to 85%. Nothing moves or changes size, and the fill fades over 140 to 180 ms, or doesn't fade under Calm and reduced motion. On Polar Night and when following Caelestia the fill is amber (`--tool-amber`) and not the theme's accent, which there is mint or whatever the desktop chose.

The library's + and the zoom percentage are text, so they turn `--accent-text` on hover and focus. The zoom percentage mixes a share of `--ink` into it, so it still reads at 4.5:1 on its darker pill.

## Slider

Every slider in the app is one component. `sliderHtml` in `src/web/ui/slider.ts` writes a native range input inside a `.slider` wrapper, so the keys, focus and touch are the browser's and the look is the wrapper's CSS. The selection bar, the draw bar's size and a prototype's controls all use it, and the budget's `sliders` count fails on a `type="range"` or `role="slider"` anywhere else. `setSlider` moves one and sets what a screen reader says, and `startSliders` (called once at start-up) animates the press. The wrapper draws the track itself, as a fill, a gap, the handle and an unset half with a dot at its end, because a native track can't leave a gap round the handle.

- Colour follows the theme. The fill, handle and end dot read `--slider-active`, which is `--select` unless a caller sets it, and the unset half reads `--slider-rest`, which is `--m-slider-rest`, a tint of the ink that is 10% in light and 14% in dark. A caller changes its slider's colour by setting `--slider-active` on the wrapper or on something around it. The draw bar sets `--slider-active: var(--accent-soft)`, the fill its size slider always had. No selector names a theme.
- Sizes are variables with these defaults, and `body.phone` swaps in larger ones for a finger:

| Variable | Desktop | Phone | What it sets |
|---|---|---|---|
| `--slider-track-h` | 10px | 16px | Height of the track |
| `--slider-gap` | 3px | 4px | Space between the handle and each half |
| `--slider-handle-w` | 4px | 4px | Width of the handle at rest |
| `--slider-handle-h` | 28px | 44px | Height of the handle, which is also the height of the slider |
| `--slider-dot-min` | 1.5px | 2px | Radius of the end dot at the start of the track |
| `--slider-dot-max` | 3.5px | 6px | Radius of the end dot at the end of the track |
| `--slider-hover-lift` | 6% | 6% | How far a hovered slider moves toward the text colour |

- **Raised:** in a raised theme (see Surfaces) the track is one inset track, 14 px high and the panel colour with `--inset-shadow`, under the whole width, the part up to the handle is `--accent-fill` inset 3 px, and the handle is a raised disc 26 px across in the panel colour with `--knob-shadow` (the shade of a chip alone, as the switch's disc has), so there is no gap, no end dot and no `--slider-active`: the fill is the accent. `--slider-track-h` and `--slider-handle-w` (here 13 px, half the disc) still set the sizes, the press draws the disc in a tenth on the same spring, a hover tints it over 120 ms, and the focus ring, Mixed (no handle, no fill) and Disabled are as below. A split fill with a gap round the handle, and the end dot, were tried in the raised track and left out: the gap cuts a 14 px well into pieces and the dot is one more mark in it, and the continuous fill is what a soft slider looks like. `tests/softControls.ts` and `tests/softMotion.ts` hold it.
- **Rest:** the fill and handle in the active colour, the unset half in the rest colour, and the dot growing from its smallest to its largest as the handle moves along.
- **Hover:** both halves lift by `--slider-hover-lift` toward `--shade` in light and `--hilite` in dark.
- **Pressed:** the handle thins to half its width while it is held, then settles back with a small wobble. A held range input has no CSS state for this, so `startSliders` drives `--_press` from 0 to 1 with the spring the panel grips use.
- **Focus:** a keyboard focus draws a 2px `--select` ring 3px off the handle.
- **Mixed:** `data-state="mixed"` on the wrapper, for several cards that differ. There is no handle and no fill, the whole track is the unset half, the ring goes round the track, and a screen reader hears "Mixed".
- **Disabled:** `data-disabled` on the wrapper. The halves and handle drop to 38%, and hover and the pointer cursor go.
- **Reduced motion:** with `prefers-reduced-motion`, or with Moving stamps and wiggles turned off (the `calm` class on `<body>`), the colour changes are instant and the press jumps instead of springing.

A React prototype gets the same slider as `src/ui/Slider.tsx` and `src/ui/slider.css`, written by `src/host/protoSlider.ts` when a prototype is made and added at the next build of an older one. They are drawn from the same measures, without Fenmyr's tokens, and the press is a transition because a prototype has no spring. The builder is told to use `<Slider>` for every slider and to set `--slider-active` and `--slider-rest` in `src/styles.css` from the prototype's Design doc.

## Switch

Every switch is `<input type="checkbox" class="tgl">`, a track 40 by 24 with the handle inside it. The handle is 12 px across when off, 16 when on and 20 while it is pressed, on or off, and pressing a row's words presses its switch too. The off track is `--ink-faint` mixed into `--surface`, and its handle and edge are `--m-tgl-off`. The on track is `--accent-soft`, the handle `--tgl-on-handle` and the check `--tgl-check`. `derive()` works the last two out for each theme, so the handle reads at the theme's non-text contrast against the track and the check at 4.5:1 on the handle. Hovering lifts the track a little with `--m-tgl-lift`, and the handle keeps its colour. A disabled switch is at 38% and shows the pointer, not a hand.

In a raised theme the switch is a track 58 by 32 that sinks into the panel (the panel colour with `--inset-shadow`), the accent fills it when on, and the handle is a raised disc 28 px across in the panel colour with `--knob-shadow` (a chip's shade and none of its light), 2 px in from the edge, at that size on or off and drawn in to 25 px while pressed. The disc keeps the check on it, as every look has: `::before`, in `--accent-text`, which holds 3:1 on the disc. The track is drawn by the switch's own background, so both pseudo-elements are free for the disc and its check: the padding is 4 px, and the fill is a layer of `--accent-fill` in the content box, so it has the 12 px corners that are concentric with the track's 16. The fill grows with the disc, its width following the disc's travel on the same spring, so its end stays under the disc's middle (1.46 times the travel, since the fill grows 38 px as the disc moves 26), and a wash over the whole track lifts it on hover. The fill is the state's mark, not raised against pressed alone, so it ends in `--accent-mark`, the accent's own shade that holds 3:1 on the panel (`derive()` works it out, `tests/accentMark.ts` and `tests/themes.ts` hold it, and a custom accent is given its own in `accentOver`). Hovering tints the fill and the track with `--m-tgl-lift`. `tests/softControls.ts` holds it.

The handle (`::after`) and the check (`::before`) share one box, sized for the pressed handle and scaled down to the size the state needs, so the check can't leave the handle's centre. `tests/switch.ts` measures it.

The handle moves in 260 ms on a spring that peaks at 1.08, and grows or shrinks in the same time with no overshoot. The colours change over 0.2 s, and the check fades in over 0.15 s. In a raised theme the fill's width takes the handle's 260 ms and its spring. Calm and reduced motion turn all of it off, and the handle jumps. `tests/softMotion.ts` reads what a click leaves running and that each part runs to its end.

## Segmented control

Every choice among a few options is one component. `segHtml` in `src/web/ui/seg.ts` writes a `.seg` group of buttons, and `setSeg(group, value)` is the only place a choice changes: it sets `.on` and what a screen reader hears, and slides the pill to the option. Settings, the Settings tabs, the colour picker's format, the preview's device bar, a prototype's controls, the doc menus and the vault, new-prototype, template and update-channel choices all use it. Make every group with `segHtml` and `setSeg`; the budget's `segs` count fails on a `class="seg"` or `dp-seg` written anywhere else in `src/`. Markup drawn in one go calls `placeSegs(root)` after it is on the page, and `data-v` on each option is the value `setSeg` finds it by.

- **Corners:** the group is a squircle of 12 px with 3 px of padding, and the pill and the buttons are squircles of 9 px, so the curves stay concentric.
- **Colour:** the track is `--surface-2` and the pill `--accent-soft`. An option's label is `--seg-ink`, and the chosen one's is `--on-accent-soft`. `derive()` works `--seg-ink` out for each theme so the label reads at the theme's text contrast on the track, and `tests/segColours.ts` holds that. Hovering an option that is not chosen lifts it 6% toward `--m-tgl-lift`.
- **Raised:** in a raised theme the group is fully round (`--seg-r` is `--r-full`) and sinks into the panel (the panel colour with `--inset-shadow`), the pill is a raised piece in the panel colour with `--raised-shadow-sm`, and the chosen label is `--accent-text` at weight 700 beside the others' `--seg-ink` at 600, so the choice is told by the shape as well as the colour. The pill's radius, and each option's, is the group's less its padding, so the curves are concentric. Settings' tab bar is a seg and has the same look, and so are the stamp picker's tabs (`#spTabs`) and the Pieces picker's (`.pk-tabs`): they are written as `.seg` groups and placed with `setSeg`, so a raised look slides them as it slides every group. Every other look keeps the flat tabs those two had before, which a `@container not style(--surface-kind: raised)` block at the end of the Pieces picker's rules says. `tests/softControls.ts` holds it, and `tests/softPatterns.ts` that every group is concentric.
- **No edge:** the pill has no outline. The choice is marked twice already, by the fill and by the label's colour, and a third mark would only have to be redrawn on the move. The chosen label is at 4.5:1 or more on the pill in every theme, so the label alone still says which one it is.
- **Width:** buttons take the width of their words (`padding: 7px 12px`), `.sm` is the tighter group for bars and menus (`5px 9px`, 11.5 px), and `.fill` gives every option an equal share of the group's width.
- **Motion:** the pill is the group's `::before`, placed by `--_x` and `--_w` from the chosen button's `offsetLeft` and `offsetWidth`. It moves in 260 ms on the switch's spring, and its width follows the size curve, which has no overshoot. Width is not a `scale`, because a scale would stretch the squircle's corners. The switch overshoots by 8% of its move, but a pill that crosses a whole row of tabs would swing far past the end at that rate, so the overshoot is capped at 4 px: before each move `setSeg` draws the spring for that distance. One `ResizeObserver` watches every option button, because a group stretched to its column keeps its size while a font loads and its buttons grow; watching the group left the pill a few pixels off. A resize or a font loading puts the pill back with no transition, but only when it finds the pill off its option: the raised look bolds the chosen label, which resizes the buttons at every choice, and a resize that found the pill already sent to its option (as `setSeg` does, in the same frame) cut the slide off and made the pill jump. `tests/softMotion.ts` holds it.
- **Calm and reduced motion:** the pill jumps and the colours change at once, from one rule in the stylesheet.
- **Nothing chosen:** `setSeg(group, null)` hides the pill, as the device bar does at a width that is no device's. The group stays in the Tab order on its first option.
- **Keyboard:** the chosen option is the one in the Tab order, and Left and Right move the choice and wrap, with Home and End for the ends. The key clicks the new button, so each owner's own click handler stays the one path to a choice. A group is a `radiogroup` of `radio` buttons, and the Settings tabs are a `tablist` of `tab` buttons.

A React prototype gets the same control as `src/ui/Seg.tsx` and `src/ui/seg.css`, in the same way as the slider.

## Icons

Icons are Phosphor, plus Fenmyr's own in `tools/icons/custom.ts`. Ask for them by Fenmyr name with `Icon('note')`, never by pack name.

- **Regular** (outline) is the default everywhere.
- **Duotone** appears only in the tools panel, the bottom bar and Myra's chat header, and only if the person chooses it.

## Myra

Myra is a small pixel cloudberry on a 16 by 15 grid, drawn in `src/web/goo.ts`. She breathes, blinks and hops. People can make her calm (still) or calmest (still, with muted colours), and every new animation must respect both settings, as well as reduced motion. Her name, character and art are reserved, as [TRADEMARKS.md](TRADEMARKS.md) explains.

Her colour reaches the page as five variables on `<body>`: `--myra` (her body), `--myra-light` (a lighter shade), `--myra-deep` (her edge), `--on-myra-light` (the ink on that shade) and `--on-myra` (text on her body, such as the cursor's name tag). `applyColors` sets them from `myraPaint` in `src/web/settings/myraPaint.ts`, which reads the values in `MYRA_COLORS` in `settings.ts` and the theme's contrast target, and softens them under calmest. Read these variables, not her colour from settings.

Her bubbles, in the chat and by the dock, wear `--myra-light` with `--on-myra-light` text, in light and dark. Everything inside a bubble (links, code, buttons, the typing dots, the marks in a summary) comes from those two, so no dark-mode rule has to rescue it. Yours are neutral in light, a grey a little darker than the panel, so the two sides stay apart even when she is softened toward grey.

Her chat bubbles have one sharp corner, and it points at her. In the chat she sits above and to the left of the input, so it is the top left of her bubble. Yours keeps its sharp corner at the bottom right. Her bubble by the dock stays round: under a short line she sits left of it, and under a long one she sits below its right half, so no one corner points at her.

## Words

There are two voices, and each surface uses one of them.

**Myra's voice** is for what she says: chat, greetings, the tour and her bubbles. She speaks in the first person, warm with a dry, tart wit. She is brief, never gushing, and drops the wit when someone is having a hard time.

- Good: "Your memo is written out ✦ Want me to turn it into notes?"
- Too much: "Yay! I just finished writing out your amazing memo for you!"

**The neutral voice** is for everything else: menus, tooltips, settings, buttons and error messages. It is short and plain, and it says what the control does. It doesn't say "I", and it doesn't try to be charming.

- Good: "How big the tools at the top right are."
- Too much: "Pick how big your cute little tools should be ✦"

Rules for both:

- Use British English: colour, organise, grey.
- Use ✦ at most once in a message, at the end, and only in Myra's voice.
- Write one thought per sentence. Don't use long dashes, and avoid brackets inside sentences.
- Cut "just", "a little", "simply" and "easy" unless the sentence needs them.
- An error says what happened and what to do next.
- Use the tagline "Where ideas thrive." once per surface at most.
- Write keys the way they appear on the person's computer. Source text can say ⌘, and the app shows Ctrl on Linux.
