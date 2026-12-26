// A computed box-shadow read as its layers, for panel.ts to draw along an outline that is no box. The browser writes a
// computed value one way (the colour first, then the lengths in px, then `inset`), whatever the stylesheet wrote.

export type Shade = { colour: string; x: number; y: number; blur: number; spread: number; inset: boolean };

// the layers are split at the commas outside a colour's brackets
const LAYERS = /,(?![^(]*\))/;
const COLOUR = /^(?:[a-z-]+\([^)]*\)|#[0-9a-f]+|[a-z]+)/i;

/** The layers of a computed box-shadow, the first (the top one) first. `none` has none. A negative spread, which shrinks a
 *  shadow and which no look uses, counts as none, so it is no larger than the box. */
export function shades(value: string): Shade[] {
  if (!value || value === 'none') return [];
  return value.split(LAYERS).flatMap((layer): Shade[] => {
    const text = layer.trim(),
      colour = COLOUR.exec(text)?.[0];
    if (!colour) return [];
    const [x = 0, y = 0, blur = 0, spread = 0] = (text.slice(colour.length).match(/-?[\d.]+(?:e-?\d+)?px/g) ?? []).map(
      Number.parseFloat,
    );
    return [{ colour, x, y, blur, spread: Math.max(0, spread), inset: /\binset\b/.test(text) }];
  });
}

/** How far past the box a set of layers is seen: the offset, the blur (about three standard deviations, which are half of
 *  it) and the spread, for the room an outer shadow needs round the outline. */
export const reach = (list: readonly Shade[]) =>
  Math.ceil(
    Math.max(
      0,
      ...list.filter(s => !s.inset).map(s => Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.5 + s.spread),
    ),
  );
