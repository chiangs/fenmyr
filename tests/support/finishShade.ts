// The formula a raised look's light or shade is worked out by, from `var(--board)`: derived.ts's, or in a light look the shade the
// matte finish has of its own (tools/themes-matte.ts).
import { DERIVED } from '../../src/web/settings/derived.ts';
import { MATTE_SHADE } from '../../tools/themes-matte.ts';

export const FINISHES = ['smooth', 'matte'] as const;
export type Finish = (typeof FINISHES)[number];

/** The formula for `name` in the light (0) or the dark (1) looks. */
export function shadeFormula(name: string, mode: 0 | 1, finish: Finish) {
  const own = finish === 'matte' && mode === 0 ? MATTE_SHADE[name] : undefined,
    e = own ?? DERIVED[name],
    formula = Array.isArray(e) ? e[mode] : e;
  if (typeof formula !== 'string') throw new Error(`no ${name} in derived.ts`);
  return formula;
}
