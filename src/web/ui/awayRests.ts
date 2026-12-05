// The repeating CSS animations that rest while nobody is looking, as one table. ui/away.ts reads it to find the animations
// to play out and hold when away comes on; tools/idle-check.ts reads it to know which `infinite` animations in
// web/style.css are covered, and checks that each entry's rules are in the stylesheet. It touches no page, so Node can import it.
// A repeating animation that isn't here has to be in tools/idle-allowed.json, with the reason it keeps going.
// Each entry needs `body.away` rules in web/style.css, one for each selector in its `rules` as written there, that set
// `animation-iteration-count: 0` and `animation-fill-mode: forwards`, so one that starts while away (a stamp added, a glow
// that ends) is drawn at rest. Without them only the animations that were running when away began would rest.

// the moving stamps and the birthday note's Myra. The pill's glow is three layers in it (the still shadow and the halo's
// two), whose animations are all named m-glow-, so it is those layers that the busy classes on the pill rule out: a
// timer ending or hurry means something, and keeps going.
const STAMP_IMG = '.card.stamp .st img, .sp-grid img, .ws-ring img, .card.note .nmyra';
const IDLE_GLOW = '.m-pill:not(.glow-red, .glow-green, .hurry) > :is(.m-still, .m-halo)';
const IDLE_PILL = '.m-pill:not(.glow-red, .glow-green, .hurry)';

export type Rest = {
  /** the keyframe name, whole or as the start of it */
  name: string;
  kind: 'name' | 'prefix';
  /** which elements rest; the same name on others keeps going. Without it, every element does */
  on?: string;
  /** the selectors of the `body.away` rules in web/style.css that draw a new one at rest */
  rules: readonly string[];
};

export const REST_WHILE_AWAY: readonly Rest[] = [
  { name: 'm-wobble', kind: 'name', rules: ['body.away .m-pill'] },
  {
    name: 'm-glow',
    kind: 'prefix',
    on: IDLE_GLOW,
    rules: [
      `body.away ${IDLE_PILL} .m-still`,
      `body.away ${IDLE_PILL} .m-halo::before`,
      `body.away ${IDLE_PILL} .m-halo::after`,
    ],
  },
  { name: 'mv-', kind: 'prefix', on: STAMP_IMG, rules: [`body.away :is(${STAMP_IMG})`] },
  { name: 'coach-pulse', kind: 'name', rules: ['body.away .coach-ring'] },
];

export const restFor = (animationName: string, table: readonly Rest[] = REST_WHILE_AWAY): Rest | undefined =>
  table.find(r => (r.kind === 'prefix' ? animationName.startsWith(r.name) : animationName === r.name));
