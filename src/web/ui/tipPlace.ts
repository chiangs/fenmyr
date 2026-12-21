// Where a shared tooltip's box goes: beside its control, on the side the tooltip asks for, clear of the zone it must not
// cover vertically and inside the window. The layer that draws tooltips calls this with the boxes it measured; it reads
// no page, so tests check it with numbers.

export type Box = { left: number; top: number; right: number; bottom: number };
export type TipAt = 'below' | 'below-start' | 'below-end' | 'above' | 'above-end';
export type Placed = { x: number; y: number; side: 'above' | 'below' };

const GAP = 8;
const MARGIN = 8;
const TIP_AT: readonly TipAt[] = ['below', 'below-start', 'below-end', 'above', 'above-end'];

function alignedX(control: Box, w: number, at: TipAt): number {
  if (at === 'below-start') return control.left;
  if (at === 'below-end' || at === 'above-end') return control.right - w;
  return (control.left + control.right) / 2 - w / 2;
}

// The edge is the box the tooltip clears vertically, which may be larger than the control. The horizontal place
// reads only the control, so a tooltip stays over its control while the zone moves it up or down.
// A tip wider than the window sits at the left margin, because the right limit then falls left of it.
export function placeTip(
  control: Box,
  edge: Box,
  tip: { w: number; h: number },
  at: TipAt,
  view: { w: number; h: number },
): Placed {
  const { w, h } = tip;
  const x = Math.max(MARGIN, Math.min(alignedX(control, w, at), view.w - w - MARGIN));
  const yBelow = edge.bottom + GAP;
  const yAbove = edge.top - GAP - h;
  const preferred = at.startsWith('above') ? 'above' : 'below';
  const other = preferred === 'above' ? 'below' : 'above';
  const fits = { below: yBelow + h <= view.h - MARGIN, above: yAbove >= MARGIN };
  // A tip that fits on neither side keeps the side it asked for, rather than picking one that clips just as much.
  const side = !fits[preferred] && fits[other] ? other : preferred;
  return { x, y: side === 'above' ? yAbove : yBelow, side };
}

// A value that is not one of the five falls back to below, the default placement.
export function parseTipAt(value: string | undefined): TipAt {
  return TIP_AT.find(t => t === value) ?? 'below';
}
