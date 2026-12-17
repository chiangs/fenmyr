// Every promise a colour theme makes, with the weakest pair that tests it: text, focus, borders, status colours, card text
// and the kanban marks at the theme's target, and card colours that stay apart for every kind of colour blindness.
// tests/themes.ts runs them; a gap a theme is known to have is named in its knownGaps.
import { apart, contrast, mixOklab, type Vision } from '../ui/color.ts';
import { APART, NON_TEXT, TEXT } from './derive.ts';
import type { Theme } from './themes.ts';

export type CheckId =
  | 'text'
  | 'softText'
  | 'accentText'
  | 'accentMark'
  | 'accentGlow'
  | 'accentDim'
  | 'fieldEdge'
  | 'onAccent'
  | 'onAccentSoft'
  | 'focus'
  | 'onSelect'
  | 'status'
  | 'dangerFill'
  | 'dangerHover'
  | 'dangerHoverApart'
  | 'cardText'
  | 'cardLink'
  | 'deep'
  | 'cardsApart';

const VISIONS: Vision[] = ['typical', 'protan', 'deutan', 'tritan'];

export type Check = { id: CheckId; got: number; need: number; worst: string };

// every promise a theme makes, with the weakest pair it found
export function checksOf(t: Theme): Check[] {
  const {
      bg,
      panel,
      ink,
      inkSoft,
      accent,
      accentText,
      accentMark,
      accentGlow,
      accentDim,
      fieldEdge,
      onAccent,
      accentSoft,
      onAccentSoft,
      focus,
      onSelect,
      danger,
      ok,
      onDanger,
      dangerFill,
      dangerHover,
      cards,
    } = t.tokens,
    text = TEXT[t.target],
    weakest = (pairs: [string, number][]) => pairs.reduce((a, b) => (b[1] < a[1] ? b : a)),
    check = (id: CheckId, need: number, pairs: [string, number][]): Check => {
      const [worst, got] = weakest(pairs);
      return { id, got: Math.round(got * 1000) / 1000, need, worst };
    },
    fills = Object.entries(cards),
    pairsApart = VISIONS.flatMap(v =>
      fills.flatMap(([a, ca], i) =>
        fills.slice(i + 1).map(([b, cb]): [string, number] => [`${a}/${b} ${v}`, apart(ca.fill, cb.fill, v)]),
      ),
    );
  return [
    check('text', text, [
      ['ink on panel', contrast(ink, panel)],
      ['ink on board', contrast(ink, bg)],
    ]),
    check('softText', text, [
      ['quiet text on panel', contrast(inkSoft, panel)],
      ['quiet text on board', contrast(inkSoft, bg)],
    ]),
    check('accentText', text, [
      ['accent text on panel', contrast(accentText, panel)],
      ['accent text on board', contrast(accentText, bg)],
    ]),
    // the shade a raised look ends a switch's, a slider's and a chosen tab's fill in, so what shows a state holds 3:1 on the panel
    check('accentMark', NON_TEXT[t.target], [['accent mark on panel', contrast(accentMark, panel)]]),
    // a text field's edge in a raised look, the only boundary its soft inset shadow leaves a person to see
    check('fieldEdge', NON_TEXT[t.target], [['field edge on panel', contrast(fieldEdge, panel)]]),
    check('onAccent', text, [['text on accent', contrast(onAccent, accent)]]),
    // a main action in a raised look is filled from the accent to this lighter end, and its label reads on both
    check('accentGlow', text, [['text on the accent glow', contrast(onAccent, accentGlow)]]),
    // and it darkens under the pointer by the share its label allows
    check('accentDim', text, [
      [
        'text on the dimmed accent',
        contrast(onAccent, mixOklab(accent, '#000000', Number.parseFloat(accentDim) / 100)),
      ],
    ]),
    // Myra's send arrow and stop square are icons on it
    check('onAccentSoft', NON_TEXT[t.target], [['icon on the soft accent', contrast(onAccentSoft, accentSoft)]]),
    check('focus', NON_TEXT[t.target], [
      ['focus on board', contrast(focus, bg)],
      ['focus on panel', contrast(focus, panel)],
    ]),
    // the label of a chosen chip on the selection bar is drawn on the focus colour
    check('onSelect', text, [['text on the focus colour', contrast(onSelect, focus)]]),
    check(
      'status',
      text,
      Object.entries({ danger, ok }).flatMap(([k, c]): [string, number][] => [
        [`${k} on panel`, contrast(c, panel)],
        [`${k} on board`, contrast(c, bg)],
      ]),
    ),
    // a destructive button's label on its fill and on its hover (#632), which no theme is excused from
    check('dangerFill', text, [['text on danger fill', contrast(onDanger, dangerFill)]]),
    check('dangerHover', text, [['text on danger hover', contrast(onDanger, dangerHover)]]),
    check('dangerHoverApart', APART.aa, [['danger hover from its fill', apart(dangerFill, dangerHover, 'typical')]]),
    check(
      'cardText',
      text,
      fills.map(([k, c]) => [`text on ${k}`, contrast(c.ink, c.fill)]),
    ),
    check(
      'cardLink',
      text,
      fills.map(([k, c]) => [`link on ${k}`, contrast(c.link, c.fill)]),
    ),
    check(
      'deep',
      3,
      fills.map(([k, c]) => [`${k} deep on panel`, contrast(c.deep, panel)]),
    ),
    check('cardsApart', APART[t.target], pairsApart),
  ];
}
