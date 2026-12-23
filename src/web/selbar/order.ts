// The order of the selection bar's groups and which of them tuck into ··· first, for every kind of card and for a wire.
// It imports nothing, so tests/barOrder.ts reads it in Node.

/** The sets a bar is made of, in the order it shows them. A bar shows the sets its selection has. */
export const SETS = ['name', 'arrange', 'colours', 'about', 'text', 'shape', 'does', 'end'] as const;
type SetName = (typeof SETS)[number];

type Row = {
  key: string;
  set: SetName;
  /** When the group tucks into ···: the highest first, the leftmost first among equals, and null never. */
  rank: number | null;
};

/** Every group, in the order the bar shows them. A new control takes its place by its row here. What is used most stays
 *  on the bar longest. */
export const ORDER = [
  // the name hides last, once nothing is left to tuck
  { key: 'name', set: 'name', rank: null },

  { key: 'arrange', set: 'arrange', rank: 0 },
  // what a wireframe piece's bar has beside the colours tucks before the rest of it, so the Pieces picker, which
  // narrows the bar, leaves the controls the bar had first
  { key: 'pieceAlign', set: 'arrange', rank: 7 },

  { key: 'colour', set: 'colours', rank: 1 },
  { key: 'iconColour', set: 'colours', rank: 7 },
  { key: 'fill', set: 'colours', rank: 1 },
  { key: 'textColour', set: 'colours', rank: 1 },
  { key: 'stroke', set: 'colours', rank: 1 },
  { key: 'wireColour', set: 'colours', rank: 0 },
  { key: 'wireWeight', set: 'colours', rank: 0 },
  { key: 'lineStyle', set: 'colours', rank: 1 },
  { key: 'opacity', set: 'colours', rank: 1 },

  { key: 'label', set: 'about', rank: 6 },
  { key: 'wireLabel', set: 'about', rank: 6 },
  { key: 'tags', set: 'about', rank: 3 },
  { key: 'due', set: 'about', rank: 3 },
  { key: 'changeIcon', set: 'about', rank: 7 },
  { key: 'colourCard', set: 'about', rank: 3 },
  { key: 'collectionHeader', set: 'about', rank: 3 },
  { key: 'renameSection', set: 'about', rank: 3 },

  { key: 'font', set: 'text', rank: 2 },
  { key: 'pieceFont', set: 'text', rank: 7 },
  { key: 'styles', set: 'text', rank: 1 },
  { key: 'lists', set: 'text', rank: 1 },
  { key: 'align', set: 'text', rank: 2 },
  { key: 'spacing', set: 'text', rank: 6 },
  { key: 'textSize', set: 'text', rank: 4 },
  { key: 'pieceType', set: 'text', rank: 7 },

  { key: 'size', set: 'shape', rank: 7 },
  { key: 'corners', set: 'shape', rank: 5 },
  { key: 'tilt', set: 'shape', rank: 5 },
  { key: 'wireKind', set: 'shape', rank: 1 },
  { key: 'wireShape', set: 'shape', rank: 1 },
  { key: 'wireDash', set: 'shape', rank: 2 },
  { key: 'wireArrows', set: 'shape', rank: 2 },

  { key: 'doc', set: 'does', rank: 3 },
  { key: 'canvas', set: 'does', rank: 3 },
  { key: 'vaultNote', set: 'does', rank: 3 },
  { key: 'spotify', set: 'does', rank: 3 },
  { key: 'link', set: 'does', rank: 3 },
  { key: 'crop', set: 'does', rank: 3 },
  { key: 'imageSpot', set: 'does', rank: 3 },
  // it opens and shuts the picker that narrows the bar, so it stays in reach
  { key: 'pieces', set: 'does', rank: null },
  { key: 'newSketch', set: 'does', rank: 9 },
  { key: 'newSection', set: 'does', rank: 9 },
  { key: 'prototype', set: 'does', rank: 9 },
  { key: 'grouping', set: 'does', rank: 8 },
  { key: 'removeSection', set: 'does', rank: 3 },
  { key: 'wireFlip', set: 'does', rank: 3 },
  { key: 'wireAuto', set: 'does', rank: 3 },
  { key: 'wireReset', set: 'does', rank: 3 },

  { key: 'moreAndDelete', set: 'end', rank: null },
  { key: 'wireMoreAndDelete', set: 'end', rank: null },
] as const satisfies readonly Row[];

export type BarKey = (typeof ORDER)[number]['key'];

/** When a group tucks into ···, or null when it never does. */
export const rankOf = (key: BarKey) => ORDER.find(r => r.key === key)?.rank ?? null;
