// The card colours every theme starts from: the pastels and the same colours dimmed for a dark board.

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
