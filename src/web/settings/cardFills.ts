// The card colours every theme starts from: the pastels, the same colours dimmed for a dark board, and the deep marks.
// themes.ts builds each theme's cards from them.

// The card colours, keyed as boards store them; core/base.ts and activeTheme.ts read them from here. Lingonberry, Moss,
// Fjord and Heather were nudged apart (#251) so no two look alike for any kind of colour blindness.
export const PASTELS: Record<string, string> = {
  white: '#ffffff',
  pink: '#ffd7d3',
  butter: '#ffe3bd',
  mint: '#e2eed0',
  lilac: '#ece0ec',
  sky: '#d6e8fb',
  peach: '#f1ebe2',
};

// the same colours dimmed for a dark board, so they don't glare; Snow is a dark card there
export const DARK_FILLS: Record<string, string> = {
  white: '#38332d',
  pink: '#e2b0ac',
  butter: '#e0bd8c',
  mint: '#bccba5',
  lilac: '#cabbca',
  sky: '#aec5dc',
  peach: '#cdc6bb',
};

// the kanban dots and other deep marks as Default has always drawn them, the same in light and in dark
export const DEEP: Record<string, string> = {
  white: '#8f8576',
  pink: '#e8796b',
  butter: '#f0b04a',
  mint: '#7fb86a',
  lilac: '#a98ad6',
  sky: '#6fa3d6',
  peach: '#c9b49a',
};
