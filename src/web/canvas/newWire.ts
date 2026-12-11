import type { Wire } from '../../shared/model.ts';
import { applyKind, kindOf } from '../../shared/wireKind.ts';
import { uid } from '../core/base.ts';
import { settings } from '../settings/settings.ts';

/** A wire between two cards that starts like the last one touched: its weight, colour and shape, and its kind with the
 *  look that goes with it, so a Flow wire is born with its arrowhead. */
export function newWire(a: string, b: string): Wire {
  const l: Wire = { id: uid(), a, b, ...(settings.wireStyle ?? {}) };
  applyKind(l, kindOf(l));
  return l;
}
